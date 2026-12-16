package com.waseem.civiclens.ui.location;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.view.inputmethod.EditorInfo;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import com.waseem.civiclens.databinding.ActivityLocationPickerBinding;
import com.waseem.civiclens.utils.LocationHelper;

public class LocationPickerActivity extends AppCompatActivity {

    private ActivityLocationPickerBinding binding;
    private FusedLocationProviderClient fusedLocationClient;
    private double currentLat = 13.0827;
    private double currentLng = 80.2707;
    private String currentAddress = "Locating address...";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        binding = ActivityLocationPickerBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());

        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this);

        if (getIntent().hasExtra("lat")) {
            currentLat = getIntent().getDoubleExtra("lat", 13.0827);
            currentLng = getIntent().getDoubleExtra("lng", 80.2707);
        }

        binding.mapViewPicker.setCenterAndZoom(currentLat, currentLng, 16.0);
        reverseGeocodeNow(currentLat, currentLng);

        binding.mapViewPicker.setOnCameraIdleListener((lat, lng, zoom) -> {
            currentLat = lat;
            currentLng = lng;
            reverseGeocodeNow(lat, lng);
        });

        binding.btnSearchAddress.setOnClickListener(v -> performAddressSearch());
        binding.etSearchAddress.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_SEARCH) {
                performAddressSearch();
                return true;
            }
            return false;
        });

        binding.btnUseMyGps.setOnClickListener(v -> snapToCurrentGps());

        binding.btnConfirmLocation.setOnClickListener(v -> {
            Intent data = new Intent();
            data.putExtra("lat", currentLat);
            data.putExtra("lng", currentLng);
            data.putExtra("address", currentAddress);
            setResult(RESULT_OK, data);
            finish();
        });
    }

    private void reverseGeocodeNow(double lat, double lng) {
        if (binding != null) binding.tvPickerAddress.setText("Locating address...");
        LocationHelper.getAddressFromCoordinates(this, lat, lng, address -> runOnUiThread(() -> {
            currentAddress = address;
            if (binding != null) binding.tvPickerAddress.setText(address);
        }));
    }

    private void performAddressSearch() {
        String q = binding.etSearchAddress.getText() != null ? binding.etSearchAddress.getText().toString().trim() : "";
        if (q.isEmpty()) return;
        binding.tvPickerAddress.setText("Searching \"" + q + "\"...");
        LocationHelper.searchAddress(q, new LocationHelper.SearchCallback() {
            @Override
            public void onLocationFound(double lat, double lng, String displayAddress) {
                runOnUiThread(() -> {
                    if (binding == null) return;
                    currentLat = lat;
                    currentLng = lng;
                    currentAddress = displayAddress;
                    binding.tvPickerAddress.setText(displayAddress);
                    binding.mapViewPicker.setCenterAndZoom(lat, lng, 16.5);
                });
            }

            @Override
            public void onSearchFailed(String error) {
                runOnUiThread(() -> {
                    if (binding != null) {
                        Toast.makeText(LocationPickerActivity.this, error, Toast.LENGTH_SHORT).show();
                        reverseGeocodeNow(currentLat, currentLng);
                    }
                });
            }
        });
    }

    private void snapToCurrentGps() {
        if (ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED &&
                ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this,
                    new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 201);
            return;
        }
        binding.tvPickerAddress.setText("Acquiring GPS fix...");
        fusedLocationClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
                .addOnSuccessListener(this, location -> {
                    if (location != null) {
                        currentLat = location.getLatitude();
                        currentLng = location.getLongitude();
                        binding.mapViewPicker.setCenterAndZoom(currentLat, currentLng, 16.8);
                        reverseGeocodeNow(currentLat, currentLng);
                    } else {
                        Toast.makeText(this, "GPS signal unavailable — drag map or search address", Toast.LENGTH_SHORT).show();
                        reverseGeocodeNow(currentLat, currentLng);
                    }
                });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == 201 && grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
            snapToCurrentGps();
        }
    }
}
