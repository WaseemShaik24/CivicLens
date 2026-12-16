package com.waseem.civiclens.ui.report;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.text.TextUtils;
import android.view.View;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import com.google.firebase.auth.FirebaseUser;

import com.waseem.civiclens.databinding.ActivityNewReportBinding;
import com.waseem.civiclens.models.CivicReport;
import com.waseem.civiclens.models.ClassificationResult;
import com.waseem.civiclens.network.LocalAiVisionClient;
import com.waseem.civiclens.ui.location.LocationPickerActivity;
import com.waseem.civiclens.utils.FirebaseHelper;
import com.waseem.civiclens.utils.ImageUtils;
import com.waseem.civiclens.utils.LocationHelper;

public class NewReportActivity extends AppCompatActivity {

    private ActivityNewReportBinding binding;
    private LocalAiVisionClient localAiVisionClient;
    private FirebaseHelper firebaseHelper;
    private FusedLocationProviderClient fusedLocationClient;

    private Bitmap capturedBitmap;
    private String imageBase64;
    private double currentLat = 13.0827;
    private double currentLng = 80.2707;
    private String currentAddress = "Anna Salai, Mount Road, T. Nagar, Chennai, Tamil Nadu, India";

    private ActivityResultLauncher<Intent> cameraLauncher;
    private ActivityResultLauncher<Intent> galleryLauncher;
    private ActivityResultLauncher<Intent> locationPickerLauncher;
    private ActivityResultLauncher<Intent> voiceLauncher;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        binding = ActivityNewReportBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());

        localAiVisionClient = new LocalAiVisionClient(this);
        firebaseHelper = new FirebaseHelper();
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this);

        setupActivityLaunchers();
        fetchCurrentDeviceLocation();

        binding.btnTakePhoto.setOnClickListener(v -> checkCameraPermissionAndLaunch());
        binding.btnPickGallery.setOnClickListener(v -> launchGallery());
        binding.btnAnalyzeGemini.setOnClickListener(v -> analyzePhotoWithLocalAi());
        binding.btnVoiceIntake.setOnClickListener(v -> startVoiceComplaintIntake());
        binding.btnChangeLocation.setOnClickListener(v -> launchLocationPicker());
        binding.btnSubmitReport.setOnClickListener(v -> submitComplaintReport());

        binding.chipGroupReportCat.setOnCheckedStateChangeListener((group, checkedIds) -> {
            if (!checkedIds.isEmpty()) {
                com.google.android.material.chip.Chip chip = findViewById(checkedIds.get(0));
                if (chip != null) binding.etCategory.setText(chip.getText().toString());
            }
        });
    }

    private void setupActivityLaunchers() {
        cameraLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                        Bundle extras = result.getData().getExtras();
                        if (extras != null && extras.get("data") instanceof Bitmap) {
                            capturedBitmap = (Bitmap) extras.get("data");
                            displaySelectedPhoto();
                        }
                    }
                });

        galleryLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                        Uri uri = result.getData().getData();
                        if (uri != null) {
                            capturedBitmap = ImageUtils.getBitmapFromUri(this, uri);
                            displaySelectedPhoto();
                        }
                    }
                });

        locationPickerLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                        currentLat = result.getData().getDoubleExtra("lat", currentLat);
                        currentLng = result.getData().getDoubleExtra("lng", currentLng);
                        currentAddress = result.getData().getStringExtra("address");
                        binding.tvSelectedAddress.setText(currentAddress);
                    }
                });

        voiceLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                        java.util.ArrayList<String> matches = result.getData()
                                .getStringArrayListExtra(android.speech.RecognizerIntent.EXTRA_RESULTS);
                        if (matches != null && !matches.isEmpty()) {
                            structureVoiceComplaint(matches.get(0));
                        }
                    }
                });
    }

    private void startVoiceComplaintIntake() {
        Intent intent = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(android.speech.RecognizerIntent.EXTRA_PROMPT, "Describe the civic issue...");
        try {
            voiceLauncher.launch(intent);
        } catch (Exception e) {
            Toast.makeText(this, "Speech recognition not available on this device", Toast.LENGTH_SHORT).show();
        }
    }

    private void structureVoiceComplaint(String transcript) {
        binding.pbAnalyzing.setVisibility(View.VISIBLE);
        binding.tvAnalysisStatus.setVisibility(View.VISIBLE);
        binding.tvAnalysisStatus.setText("Structuring voice complaint with CivicLens AI...");
        com.google.gson.JsonObject body = new com.google.gson.JsonObject();
        body.addProperty("transcript", transcript);
        com.waseem.civiclens.network.CivicApiClient.post(this, "/api/ai/voice-structure", body, null,
                new com.waseem.civiclens.network.CivicApiClient.ApiCallback() {
                    @Override
                    public void onSuccess(int code, String rawBody, com.google.gson.JsonElement parsed) {
                        binding.pbAnalyzing.setVisibility(View.GONE);
                        binding.tvAnalysisStatus.setVisibility(View.GONE);
                        if (parsed != null && parsed.isJsonObject()) {
                            com.google.gson.JsonObject o = parsed.getAsJsonObject();
                            if (o.has("category") && !o.get("category").isJsonNull()) binding.etCategory.setText(o.get("category").getAsString());
                            if (o.has("severity") && !o.get("severity").isJsonNull()) binding.etSeverity.setText(o.get("severity").getAsString());
                            if (o.has("title") && !o.get("title").isJsonNull()) binding.etReportTitle.setText(o.get("title").getAsString());
                            if (o.has("description") && !o.get("description").isJsonNull()) binding.etDescription.setText(o.get("description").getAsString());
                            if (o.has("suggestedDepartment") && !o.get("suggestedDepartment").isJsonNull()) binding.etDepartment.setText(o.get("suggestedDepartment").getAsString());
                            Toast.makeText(NewReportActivity.this, "Voice complaint structured!", Toast.LENGTH_SHORT).show();
                        }
                    }

                    @Override
                    public void onError(String errorMessage) {
                        binding.pbAnalyzing.setVisibility(View.GONE);
                        binding.tvAnalysisStatus.setVisibility(View.GONE);
                        binding.etDescription.setText(transcript);
                        Toast.makeText(NewReportActivity.this, "Voice structured locally: " + errorMessage, Toast.LENGTH_SHORT).show();
                    }
                });
    }

    private void checkCameraPermissionAndLaunch() {
        if (ActivityCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.CAMERA}, 101);
            return;
        }
        Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        cameraLauncher.launch(intent);
    }

    private void launchGallery() {
        Intent intent = new Intent(Intent.ACTION_PICK, MediaStore.Images.Media.EXTERNAL_CONTENT_URI);
        galleryLauncher.launch(intent);
    }

    private void displaySelectedPhoto() {
        if (capturedBitmap != null) {
            binding.ivReportPhoto.setImageBitmap(capturedBitmap);
            binding.layoutPhotoPlaceholder.setVisibility(View.GONE);
            imageBase64 = ImageUtils.bitmapToBase64(capturedBitmap);
        }
    }

    private void analyzePhotoWithLocalAi() {
        if (imageBase64 == null || imageBase64.isEmpty()) {
            Toast.makeText(this, "Please take or pick a photo evidence first!", Toast.LENGTH_SHORT).show();
            return;
        }

        binding.pbAnalyzing.setVisibility(View.VISIBLE);
        binding.tvAnalysisStatus.setVisibility(View.VISIBLE);
        binding.btnAnalyzeGemini.setEnabled(false);

        localAiVisionClient.classifyCivicIssue(imageBase64, new LocalAiVisionClient.ClassificationCallback() {
            @Override
            public void onSuccess(ClassificationResult result) {
                binding.pbAnalyzing.setVisibility(View.GONE);
                binding.tvAnalysisStatus.setVisibility(View.GONE);
                binding.btnAnalyzeGemini.setEnabled(true);

                binding.etCategory.setText(result.getCategory());
                binding.etSeverity.setText(result.getSeverity());
                String letterText = result.getFormalLetter() != null && !result.getFormalLetter().trim().isEmpty()
                        ? result.getFormalLetter()
                        : (result.getTechnicalDetails() != null && !result.getTechnicalDetails().trim().isEmpty()
                                ? result.getTechnicalDetails()
                                : (result.getDescription() != null ? result.getDescription() : ""));
                binding.etDescription.setText(letterText);
                binding.etDepartment.setText(result.getSuggestedDepartment());

                Toast.makeText(NewReportActivity.this, "AI Analysis Complete (" + Math.round(result.getConfidenceScore() * 100) + "% confidence)", Toast.LENGTH_SHORT).show();
            }

            @Override
            public void onError(String errorMsg) {
                binding.pbAnalyzing.setVisibility(View.GONE);
                binding.tvAnalysisStatus.setVisibility(View.GONE);
                binding.btnAnalyzeGemini.setEnabled(true);

                // Leave form fields empty on failure
                binding.etCategory.setText("");
                binding.etSeverity.setText("");
                binding.etReportTitle.setText("");
                binding.etDescription.setText("");
                binding.etDepartment.setText("");

                Toast.makeText(NewReportActivity.this, "AI unavailable — please fill in manually", Toast.LENGTH_LONG).show();
            }
        });
    }

    private void analyzePhotoWithGemini() {
        analyzePhotoWithLocalAi();
    }

    private void fetchCurrentDeviceLocation() {
        if (ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED &&
            ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 102);
            return;
        }

        fusedLocationClient.getLastLocation().addOnSuccessListener(this, location -> {
            if (location != null) {
                applyDetectedLocation(location.getLatitude(), location.getLongitude());
            } else {
                if (ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                        ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                    fusedLocationClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
                            .addOnSuccessListener(this, freshLoc -> {
                                if (freshLoc != null) {
                                    applyDetectedLocation(freshLoc.getLatitude(), freshLoc.getLongitude());
                                } else {
                                    binding.tvSelectedAddress.setText(currentAddress);
                                }
                            });
                } else {
                    binding.tvSelectedAddress.setText(currentAddress);
                }
            }
        });
    }

    private void applyDetectedLocation(double lat, double lng) {
        currentLat = lat;
        currentLng = lng;
        LocationHelper.getAddressFromCoordinates(this, currentLat, currentLng, address -> runOnUiThread(() -> {
            currentAddress = address;
            binding.tvSelectedAddress.setText(address);
        }));
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 102 && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            fetchCurrentDeviceLocation();
        }
    }

    private void launchLocationPicker() {
        Intent intent = new Intent(this, LocationPickerActivity.class);
        intent.putExtra("lat", currentLat);
        intent.putExtra("lng", currentLng);
        locationPickerLauncher.launch(intent);
    }

    private void submitComplaintReport() {
        String category = binding.etCategory.getText() != null ? binding.etCategory.getText().toString().trim() : "";
        String severity = binding.etSeverity.getText() != null ? binding.etSeverity.getText().toString().trim() : "";
        String title = binding.etReportTitle.getText() != null ? binding.etReportTitle.getText().toString().trim() : "";
        String description = binding.etDescription.getText() != null ? binding.etDescription.getText().toString().trim() : "";
        String department = binding.etDepartment.getText() != null ? binding.etDepartment.getText().toString().trim() : "";

        if (TextUtils.isEmpty(title)) title = !TextUtils.isEmpty(category) ? category : "Civic Infrastructure Issue";
        if (TextUtils.isEmpty(category)) category = "General Civic Issue";
        if (TextUtils.isEmpty(severity)) severity = "MEDIUM";
        if (TextUtils.isEmpty(department)) department = "Department of Public Works";

        com.waseem.civiclens.utils.SessionManager sm = new com.waseem.civiclens.utils.SessionManager(this);
        String userEmail = sm.isCitizenLoggedIn() ? sm.getCitizenEmail() : "citizen@civiclens.org";
        String userId = userEmail;

        CivicReport report = CivicReport.createNew(
                userId, userEmail, category, severity, title, description,
                department, imageBase64, currentLat, currentLng, currentAddress
        );

        binding.btnSubmitReport.setEnabled(false);

        com.google.gson.JsonObject payload = new com.google.gson.JsonObject();
        payload.addProperty("id", report.getTicketNumber());
        payload.addProperty("userEmail", userEmail);
        payload.addProperty("title", title);
        payload.addProperty("category", category);
        payload.addProperty("categoryName", category);
        payload.addProperty("severity", severity);
        payload.addProperty("description", description);
        payload.addProperty("department", department);
        payload.addProperty("address", currentAddress);
        payload.addProperty("latitude", currentLat);
        payload.addProperty("longitude", currentLng);
        if (imageBase64 != null && !imageBase64.isEmpty()) {
            payload.addProperty("img", "data:image/jpeg;base64," + imageBase64);
        }

        com.waseem.civiclens.network.CivicApiClient.post(this, "/api/reports", payload, sm.getCitizenToken(),
                new com.waseem.civiclens.network.CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, com.google.gson.JsonElement parsed) {
                firebaseHelper.submitReport(report, new FirebaseHelper.ReportCallback() {
                    @Override public void onSuccess() {}
                    @Override public void onError(String e) {}
                });
                Toast.makeText(NewReportActivity.this, "Complaint Successfully Filed!", Toast.LENGTH_SHORT).show();
                Intent intent = new Intent(NewReportActivity.this, ComplaintDetailActivity.class);
                intent.putExtra("report_data", report);
                startActivity(intent);
                finish();
            }

            @Override
            public void onError(String errorMessage) {
                binding.btnSubmitReport.setEnabled(true);
                Toast.makeText(NewReportActivity.this, "Submission error: " + errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }
}
