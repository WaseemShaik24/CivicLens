package com.waseem.civiclens.ui.auth;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.View;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.waseem.civiclens.databinding.ActivityLoginBinding;
import com.waseem.civiclens.network.CivicApiClient;
import com.waseem.civiclens.ui.fixer.FixerPortalActivity;
import com.waseem.civiclens.ui.main.MainActivity;
import com.waseem.civiclens.utils.SessionManager;

public class LoginActivity extends AppCompatActivity {
    private ActivityLoginBinding binding;
    private SessionManager session;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        session = new SessionManager(this);

        if (session.isCitizenLoggedIn()) {
            navigateToMain();
            return;
        }

        binding = ActivityLoginBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());

        binding.btnLogin.setOnClickListener(v -> handleLogin());
        binding.btnGoogleSignIn.setOnClickListener(v -> launchGoogleSignIn());
        binding.btnRegister.setOnClickListener(v -> startActivity(new Intent(this, RegisterActivity.class)));
        binding.btnFixerPortal.setOnClickListener(v -> startActivity(new Intent(this, FixerPortalActivity.class)));
        binding.tvServerUrl.setOnClickListener(v -> showServerUrlDialog());

        binding.tvForgotPassword.setOnClickListener(v -> showForgotPanel(true));
        binding.btnBackToLogin.setOnClickListener(v -> showForgotPanel(false));
        binding.btnSendResetCode.setOnClickListener(v -> requestResetCode());
        binding.btnConfirmResetPass.setOnClickListener(v -> confirmResetPassword());

        updateServerUrlDisplay();
        handleGoogleRedirectIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleGoogleRedirectIntent(intent);
    }

    private void launchGoogleSignIn() {
        String url = "https://civiclens-92e4c.web.app/mobile-google-auth.html?redirect=" + Uri.encode("civiclens://auth");
        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
    }

    private void handleGoogleRedirectIntent(Intent intent) {
        if (intent == null || intent.getData() == null) return;
        Uri data = intent.getData();
        if (!"civiclens".equals(data.getScheme()) || !"auth".equals(data.getHost())) return;
        String gEmail = data.getQueryParameter("email");
        String gUid = data.getQueryParameter("uid");
        String gName = data.getQueryParameter("name");
        if (gEmail == null || gEmail.trim().isEmpty()) return;

        JsonObject body = new JsonObject();
        if (gUid != null) body.addProperty("uid", gUid);
        body.addProperty("email", gEmail.trim());
        body.addProperty("name", gName != null && !gName.trim().isEmpty() ? gName.trim() : gEmail.split("@")[0]);
        body.addProperty("provider", "google");

        CivicApiClient.post(this, "/api/auth/sync-user", body, null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                if (parsed != null && parsed.isJsonObject()) {
                    JsonObject o = parsed.getAsJsonObject();
                    String token = o.has("citizenToken") && !o.get("citizenToken").isJsonNull() ? o.get("citizenToken").getAsString() : "";
                    JsonObject user = o.has("user") && o.get("user").isJsonObject() ? o.getAsJsonObject("user") : null;
                    String uEmail = user != null && user.has("email") ? user.get("email").getAsString() : gEmail;
                    String uName = user != null && user.has("name") ? user.get("name").getAsString() : "";
                    session.saveCitizenSession(uEmail, uName, token);
                    Toast.makeText(LoginActivity.this, "Signed in with Google!", Toast.LENGTH_SHORT).show();
                    navigateToMain();
                }
            }

            @Override
            public void onError(String errorMessage) {
                Toast.makeText(LoginActivity.this, "Google sync error: " + errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void updateServerUrlDisplay() {
        binding.tvServerUrl.setText("⚙️ Server: " + session.getServerUrl() + " (Tap to change)");
    }

    private void showServerUrlDialog() {
        android.widget.EditText input = new android.widget.EditText(this);
        input.setHint("e.g. http://192.168.1.50:3000");
        input.setText(session.getServerUrl());
        input.setPadding(40, 30, 40, 30);

        new androidx.appcompat.app.AlertDialog.Builder(this)
                .setTitle("Configure Server URL")
                .setMessage("When running on a physical phone, enter your computer's local Wi-Fi IP address (e.g. http://192.168.x.x:3000). Both phone and PC must be on the same Wi-Fi network.")
                .setView(input)
                .setPositiveButton("Save", (d, w) -> {
                    String url = input.getText().toString().trim();
                    if (!url.isEmpty()) {
                        session.setServerUrl(url);
                        updateServerUrlDisplay();
                        Toast.makeText(this, "Server URL updated!", Toast.LENGTH_SHORT).show();
                    }
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void showForgotPanel(boolean show) {
        binding.panelLogin.setVisibility(show ? View.GONE : View.VISIBLE);
        binding.panelForgot.setVisibility(show ? View.VISIBLE : View.GONE);
        if (show) {
            binding.panelForgotStep2.setVisibility(View.GONE);
            String typed = binding.etEmail.getText() != null ? binding.etEmail.getText().toString().trim() : "";
            if (!typed.isEmpty()) binding.etForgotEmail.setText(typed);
        }
    }

    private void handleLogin() {
        String email = binding.etEmail.getText() != null ? binding.etEmail.getText().toString().trim() : "";
        String password = binding.etPassword.getText() != null ? binding.etPassword.getText().toString().trim() : "";

        if (TextUtils.isEmpty(email)) {
            binding.etEmail.setError("Email required");
            return;
        }
        if (TextUtils.isEmpty(password)) {
            binding.etPassword.setError("Password required");
            return;
        }

        binding.btnLogin.setEnabled(false);
        binding.btnLogin.setText("Signing in...");

        JsonObject body = new JsonObject();
        body.addProperty("email", email);
        body.addProperty("password", password);

        CivicApiClient.post(this, "/api/auth/login", body, null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                binding.btnLogin.setEnabled(true);
                binding.btnLogin.setText("Sign In");
                if (parsed != null && parsed.isJsonObject()) {
                    JsonObject o = parsed.getAsJsonObject();
                    String token = o.has("citizenToken") ? o.get("citizenToken").getAsString()
                            : (o.has("token") ? o.get("token").getAsString() : "");
                    JsonObject user = o.has("user") && o.get("user").isJsonObject() ? o.getAsJsonObject("user") : null;
                    String uEmail = user != null && user.has("email") ? user.get("email").getAsString() : email;
                    String uName = user != null && user.has("name") ? user.get("name").getAsString() : "";
                    session.saveCitizenSession(uEmail, uName, token);
                    Toast.makeText(LoginActivity.this, "Welcome back!", Toast.LENGTH_SHORT).show();
                    navigateToMain();
                }
            }

            @Override
            public void onError(String errorMessage) {
                binding.btnLogin.setEnabled(true);
                binding.btnLogin.setText("Sign In");
                if (errorMessage != null && errorMessage.contains("Server unreachable")) {
                    showServerUrlDialog();
                }
                Toast.makeText(LoginActivity.this, errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void requestResetCode() {
        String email = binding.etForgotEmail.getText() != null ? binding.etForgotEmail.getText().toString().trim() : "";
        if (TextUtils.isEmpty(email)) {
            binding.etForgotEmail.setError("Enter registered email");
            return;
        }
        binding.btnSendResetCode.setEnabled(false);
        binding.btnSendResetCode.setText("Sending code...");

        JsonObject body = new JsonObject();
        body.addProperty("email", email);

        CivicApiClient.post(this, "/api/auth/forgot-password", body, null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                binding.btnSendResetCode.setEnabled(true);
                binding.btnSendResetCode.setText("📩 Send Verification Code");
                binding.panelForgotStep2.setVisibility(View.VISIBLE);
                binding.tvForgotStatus.setText("✅ 6-digit verification code sent to " + email + ". Check your inbox.");
            }

            @Override
            public void onError(String errorMessage) {
                binding.btnSendResetCode.setEnabled(true);
                binding.btnSendResetCode.setText("📩 Send Verification Code");
                Toast.makeText(LoginActivity.this, errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void confirmResetPassword() {
        String email = binding.etForgotEmail.getText() != null ? binding.etForgotEmail.getText().toString().trim() : "";
        String code = binding.etResetCode.getText() != null ? binding.etResetCode.getText().toString().trim() : "";
        String newPass = binding.etResetNewPass.getText() != null ? binding.etResetNewPass.getText().toString() : "";
        String confirmPass = binding.etResetConfirmPass.getText() != null ? binding.etResetConfirmPass.getText().toString() : "";

        if (code.length() != 6) {
            binding.etResetCode.setError("Enter 6-digit code");
            return;
        }
        if (newPass.length() < 6) {
            binding.etResetNewPass.setError("Minimum 6 characters");
            return;
        }
        if (!newPass.equals(confirmPass)) {
            binding.etResetConfirmPass.setError("Passwords do not match");
            return;
        }

        JsonObject body = new JsonObject();
        body.addProperty("email", email);
        body.addProperty("resetCode", code);
        body.addProperty("newPassword", newPass);

        CivicApiClient.post(this, "/api/auth/reset-password", body, null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                Toast.makeText(LoginActivity.this, "Password reset! Sign in now.", Toast.LENGTH_LONG).show();
                binding.etEmail.setText(email);
                showForgotPanel(false);
            }

            @Override
            public void onError(String errorMessage) {
                Toast.makeText(LoginActivity.this, errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void navigateToMain() {
        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        startActivity(intent);
        finish();
    }
}
