package com.waseem.civiclens.ui.auth;

import android.content.Intent;
import android.os.Bundle;
import android.text.TextUtils;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.waseem.civiclens.databinding.ActivityRegisterBinding;
import com.waseem.civiclens.network.CivicApiClient;
import com.waseem.civiclens.ui.main.MainActivity;
import com.waseem.civiclens.utils.SessionManager;

public class RegisterActivity extends AppCompatActivity {
    private ActivityRegisterBinding binding;
    private SessionManager session;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        session = new SessionManager(this);
        binding = ActivityRegisterBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());

        binding.btnSubmitRegister.setOnClickListener(v -> handleRegister());
    }

    private void handleRegister() {
        String name = binding.etName.getText() != null ? binding.etName.getText().toString().trim() : "";
        String email = binding.etRegEmail.getText() != null ? binding.etRegEmail.getText().toString().trim() : "";
        String password = binding.etRegPassword.getText() != null ? binding.etRegPassword.getText().toString() : "";
        String confirm = binding.etRegConfirmPassword.getText() != null ? binding.etRegConfirmPassword.getText().toString() : "";

        if (TextUtils.isEmpty(name)) {
            binding.etName.setError("Name required");
            return;
        }
        if (TextUtils.isEmpty(email)) {
            binding.etRegEmail.setError("Email required");
            return;
        }
        if (password.length() < 6) {
            binding.etRegPassword.setError("Minimum 6 characters");
            return;
        }
        if (!password.equals(confirm)) {
            binding.etRegConfirmPassword.setError("Passwords do not match");
            return;
        }

        binding.btnSubmitRegister.setEnabled(false);
        binding.btnSubmitRegister.setText("Creating account...");

        JsonObject body = new JsonObject();
        body.addProperty("name", name);
        body.addProperty("email", email);
        body.addProperty("password", password);

        CivicApiClient.post(this, "/api/auth/register", body, null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                binding.btnSubmitRegister.setEnabled(true);
                binding.btnSubmitRegister.setText("Create Account");
                if (parsed != null && parsed.isJsonObject()) {
                    JsonObject o = parsed.getAsJsonObject();
                    String token = o.has("citizenToken") ? o.get("citizenToken").getAsString() : "";
                    JsonObject user = o.has("user") && o.get("user").isJsonObject() ? o.getAsJsonObject("user") : null;
                    String uEmail = user != null && user.has("email") ? user.get("email").getAsString() : email;
                    String uName = user != null && user.has("name") ? user.get("name").getAsString() : name;
                    session.saveCitizenSession(uEmail, uName, token);
                    Toast.makeText(RegisterActivity.this, "Account created!", Toast.LENGTH_SHORT).show();
                    Intent intent = new Intent(RegisterActivity.this, MainActivity.class);
                    intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                    startActivity(intent);
                    finish();
                }
            }

            @Override
            public void onError(String errorMessage) {
                binding.btnSubmitRegister.setEnabled(true);
                binding.btnSubmitRegister.setText("Create Account");
                Toast.makeText(RegisterActivity.this, errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }
}
