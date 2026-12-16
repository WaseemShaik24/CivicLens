package com.waseem.civiclens.ui.main;

import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;

import com.bumptech.glide.Glide;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.waseem.civiclens.databinding.FragmentProfileBinding;
import com.waseem.civiclens.network.CivicApiClient;
import com.waseem.civiclens.ui.auth.LoginActivity;
import com.waseem.civiclens.utils.Constants;
import com.waseem.civiclens.utils.SessionManager;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.URLEncoder;

public class ProfileFragment extends Fragment {
    private FragmentProfileBinding binding;
    private SessionManager session;

    private final ActivityResultLauncher<String> avatarPicker = registerForActivityResult(
            new ActivityResultContracts.GetContent(),
            uri -> {
                if (uri != null) {
                    String b64 = uriToBase64(uri);
                    if (b64 != null) uploadAvatar(b64);
                }
            }
    );

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentProfileBinding.inflate(inflater, container, false);
        return binding.getRoot();
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);
        session = new SessionManager(requireContext());

        binding.tvProfileName.setText(session.getCitizenName());
        binding.tvProfileEmail.setText(session.getCitizenEmail());
        binding.etProfName.setText(session.getCitizenName());
        binding.etServerUrl.setText(session.getServerUrl());

        binding.btnChangeAvatar.setOnClickListener(v -> avatarPicker.launch("image/*"));
        binding.btnRemoveAvatar.setOnClickListener(v -> uploadAvatar(""));
        binding.btnSaveProfile.setOnClickListener(v -> saveProfile(false));
        binding.swPushAlerts.setOnCheckedChangeListener((b, c) -> saveProfile(true));
        binding.swLifecycleAlerts.setOnCheckedChangeListener((b, c) -> saveProfile(true));
        binding.swAnonDefault.setOnCheckedChangeListener((b, c) -> saveProfile(true));
        binding.btnExportMyReports.setOnClickListener(v -> exportMyReports());
        binding.btnChangePassword.setOnClickListener(v -> changePassword());
        binding.btnSaveServerUrl.setOnClickListener(v -> {
            String url = binding.etServerUrl.getText() != null ? binding.etServerUrl.getText().toString().trim() : "";
            session.setServerUrl(url);
            Toast.makeText(requireContext(), "Server URL updated.", Toast.LENGTH_SHORT).show();
            loadProfileFromServer();
        });
        binding.btnCitizenSignOut.setOnClickListener(v -> signOut());
        binding.btnDeleteCitizenAccount.setOnClickListener(v -> promptDeleteAccount());

        loadProfileFromServer();
    }

    private void loadProfileFromServer() {
        String email = session.getCitizenEmail();
        String q = "";
        try { q = "?email=" + URLEncoder.encode(email, "UTF-8"); } catch (Exception ignored) {}

        CivicApiClient.get(requireContext(), "/api/auth/profile" + q, session.getCitizenToken(), new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                if (binding == null || parsed == null || !parsed.isJsonObject()) return;
                JsonObject root = parsed.getAsJsonObject();
                if (root.has("profile") && root.get("profile").isJsonObject()) {
                    JsonObject p = root.getAsJsonObject("profile");
                    String name = getStr(p, "name", session.getCitizenName());
                    String phone = getStr(p, "phone", "");
                    String ward = getStr(p, "wardZone", "");
                    String bio = getStr(p, "bio", "");
                    String avatar = getStr(p, "avatar", "");

                    binding.tvProfileName.setText(name);
                    binding.etProfName.setText(name);
                    binding.etProfPhone.setText(phone);
                    binding.etProfWard.setText(ward);
                    binding.etProfBio.setText(bio);
                    session.updateCitizenDetails(name, phone, ward, bio);

                    if (!avatar.isEmpty()) {
                        String full = avatar.startsWith("http") || avatar.startsWith("data:")
                                ? avatar : Constants.getBaseUrl(requireContext()) + avatar;
                        Glide.with(requireContext()).load(full).into(binding.ivProfileAvatar);
                        binding.btnRemoveAvatar.setVisibility(View.VISIBLE);
                    } else {
                        binding.ivProfileAvatar.setImageResource(android.R.drawable.ic_menu_myplaces);
                        binding.btnRemoveAvatar.setVisibility(View.GONE);
                    }

                    if (p.has("notifications") && p.get("notifications").isJsonObject()) {
                        JsonObject n = p.getAsJsonObject("notifications");
                        binding.swPushAlerts.setChecked(n.has("pushBrowser") && n.get("pushBrowser").getAsBoolean());
                        binding.swLifecycleAlerts.setChecked(!n.has("lifecycleAlerts") || n.get("lifecycleAlerts").getAsBoolean());
                        binding.swAnonDefault.setChecked(n.has("anonymousByDefault") && n.get("anonymousByDefault").getAsBoolean());
                    }
                }
                if (root.has("stats") && root.get("stats").isJsonObject()) {
                    JsonObject s = root.getAsJsonObject("stats");
                    String tier = getStr(s, "tier", "Civic Starter");
                    int pts = getInt(s, "points");
                    int nextPts = Math.max(1, getInt(s, "nextTierPoints"));
                    int reported = getInt(s, "reported");
                    int cleared = getInt(s, "cleared");
                    int active = getInt(s, "active");
                    int acks = getInt(s, "acksGiven") + getInt(s, "upvotesGiven");
                    binding.tvProfileTierRank.setText("🏅 " + tier + " • " + pts + " pts");
                    binding.tvProfileStats.setText(reported + " Reported • " + cleared + " Cleared • " + active + " Open • " + acks + " Acks & Upvotes");
                    binding.pbReputation.setProgress(Math.max(8, Math.min(100, (pts * 100) / nextPts)));
                }
            }

            @Override
            public void onError(String errorMessage) {}
        });
    }

    private void uploadAvatar(String avatarDataOrEmpty) {
        JsonObject body = new JsonObject();
        body.addProperty("email", session.getCitizenEmail());
        body.addProperty("avatar", avatarDataOrEmpty);
        CivicApiClient.put(requireContext(), "/api/auth/profile", body, session.getCitizenToken(), new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                loadProfileFromServer();
                Toast.makeText(requireContext(),
                        avatarDataOrEmpty.isEmpty() ? "Avatar removed." : "Avatar updated!", Toast.LENGTH_SHORT).show();
            }
            @Override public void onError(String e) { Toast.makeText(requireContext(), e, Toast.LENGTH_SHORT).show(); }
        });
    }

    private void saveProfile(boolean silent) {
        if (binding == null) return;
        String name = getText(binding.etProfName);
        String phone = getText(binding.etProfPhone);
        String ward = getText(binding.etProfWard);
        String bio = getText(binding.etProfBio);

        JsonObject notifs = new JsonObject();
        notifs.addProperty("pushBrowser", binding.swPushAlerts.isChecked());
        notifs.addProperty("lifecycleAlerts", binding.swLifecycleAlerts.isChecked());
        notifs.addProperty("anonymousByDefault", binding.swAnonDefault.isChecked());

        JsonObject body = new JsonObject();
        body.addProperty("email", session.getCitizenEmail());
        body.addProperty("name", name);
        body.addProperty("phone", phone);
        body.addProperty("wardZone", ward);
        body.addProperty("bio", bio);
        body.add("notifications", notifs);

        CivicApiClient.put(requireContext(), "/api/auth/profile", body, session.getCitizenToken(), new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                session.updateCitizenDetails(name, phone, ward, bio);
                if (binding != null) binding.tvProfileName.setText(name);
                if (!silent) Toast.makeText(requireContext(), "Profile saved!", Toast.LENGTH_SHORT).show();
            }

            @Override
            public void onError(String errorMessage) {
                if (!silent) Toast.makeText(requireContext(), errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void exportMyReports() {
        String myEmail = session.getCitizenEmail().toLowerCase();
        CivicApiClient.get(requireContext(), "/api/reports", null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                JsonArray mine = new JsonArray();
                if (parsed != null && parsed.isJsonArray()) {
                    for (JsonElement el : parsed.getAsJsonArray()) {
                        if (el.isJsonObject()) {
                            JsonObject o = el.getAsJsonObject();
                            String em = o.has("userEmail") && !o.get("userEmail").isJsonNull()
                                    ? o.get("userEmail").getAsString().toLowerCase() : "";
                            if (myEmail.equals(em)) mine.add(o);
                        }
                    }
                }
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("text/plain");
                i.putExtra(Intent.EXTRA_SUBJECT, "CivicLens My Reports JSON");
                i.putExtra(Intent.EXTRA_TEXT, mine.toString());
                startActivity(Intent.createChooser(i, "Export My Reports (JSON)"));
            }
            @Override public void onError(String e) { Toast.makeText(requireContext(), e, Toast.LENGTH_SHORT).show(); }
        });
    }

    private void changePassword() {
        String cur = getText(binding.etProfCurPass);
        String next = getText(binding.etProfNewPass);
        if (next.length() < 6) {
            binding.etProfNewPass.setError("Minimum 6 characters");
            return;
        }
        JsonObject body = new JsonObject();
        body.addProperty("email", session.getCitizenEmail());
        body.addProperty("currentPassword", cur);
        body.addProperty("newPassword", next);

        CivicApiClient.post(requireContext(), "/api/auth/change-password", body, session.getCitizenToken(), new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                binding.etProfCurPass.setText("");
                binding.etProfNewPass.setText("");
                Toast.makeText(requireContext(), "Password updated!", Toast.LENGTH_SHORT).show();
            }

            @Override
            public void onError(String errorMessage) {
                Toast.makeText(requireContext(), errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void signOut() {
        session.clearCitizenSession();
        Intent intent = new Intent(requireContext(), LoginActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        startActivity(intent);
        requireActivity().finish();
    }

    private void promptDeleteAccount() {
        EditText input = new EditText(requireContext());
        input.setHint("Type DELETE to confirm");
        new AlertDialog.Builder(requireContext())
                .setTitle("Delete Citizen Account")
                .setMessage("This permanently removes your Citizen credentials.")
                .setView(input)
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Delete", (d, w) -> {
                    String txt = input.getText().toString().trim();
                    if (!"DELETE".equalsIgnoreCase(txt)) return;
                    JsonObject body = new JsonObject();
                    body.addProperty("email", session.getCitizenEmail());
                    body.addProperty("confirmText", "DELETE");
                    CivicApiClient.delete(requireContext(), "/api/auth/profile", body, session.getCitizenToken(), new CivicApiClient.ApiCallback() {
                        @Override public void onSuccess(int code, String rawBody, JsonElement parsed) { signOut(); }
                        @Override public void onError(String errorMessage) { Toast.makeText(requireContext(), errorMessage, Toast.LENGTH_LONG).show(); }
                    });
                })
                .show();
    }

    private String uriToBase64(Uri uri) {
        try (InputStream is = requireContext().getContentResolver().openInputStream(uri)) {
            Bitmap bmp = BitmapFactory.decodeStream(is);
            if (bmp == null) return null;
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, 75, baos);
            return "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        }
    }

    private String getText(android.widget.EditText et) { return et.getText() != null ? et.getText().toString().trim() : ""; }
    private String getStr(JsonObject o, String k, String def) { return o.has(k) && !o.get(k).isJsonNull() ? o.get(k).getAsString() : def; }
    private int getInt(JsonObject o, String k) { return o.has(k) && !o.get(k).isJsonNull() ? o.get(k).getAsInt() : 0; }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        binding = null;
    }
}
