package com.waseem.civiclens.ui.fixer;

import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;

import com.google.android.material.button.MaterialButton;
import com.google.android.material.card.MaterialCardView;
import com.google.android.material.tabs.TabLayout;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.waseem.civiclens.data.SseEventManager;
import com.waseem.civiclens.databinding.ActivityFixerPortalBinding;
import com.waseem.civiclens.models.CivicReport;
import com.waseem.civiclens.network.CivicApiClient;
import com.waseem.civiclens.utils.SessionManager;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class FixerPortalActivity extends AppCompatActivity {
    private static final List<String> STAGES = Arrays.asList(
            "FILED", "VERIFICATION_NEEDED", "ACTIVE", "ACTION_SEEN", "RESOLVED"
    );
    private static final List<String> STAGE_LABELS = Arrays.asList(
            "1. Filed", "2. Verify", "3. Active", "4. Action Seen", "5. Resolved"
    );

    private ActivityFixerPortalBinding binding;
    private SessionManager session;
    private int currentTab = 0;

    private final List<CivicReport> allReports = new ArrayList<>();
    private JsonArray ledgerArray = new JsonArray();
    private int allowanceBalance = 0;
    private JsonObject rateCardObj = null;

    private String queueSearchQuery = "";
    private String queueStageFilter = "all";
    private String queueSevFilter = "all";
    private final Set<String> expandedLetters = new HashSet<>();
    private final Map<String, String> commentDrafts = new HashMap<>();

    private String pendingProofReportId = null;
    private String pendingProofBase64 = null;

    private final SseEventManager.EventListener sseListener = eventType -> {
        if (!isFinishing() && session != null && session.isFixerLoggedIn()) {
            loadFixerWorkspaceData();
        }
    };

    private final ActivityResultLauncher<String> officerAvatarPicker = registerForActivityResult(
            new ActivityResultContracts.GetContent(),
            uri -> {
                if (uri != null && session.isFixerLoggedIn()) {
                    String b64 = uriToBase64(uri);
                    if (b64 != null) {
                        JsonObject body = new JsonObject();
                        body.addProperty("avatar", b64);
                        CivicApiClient.put(this, "/api/auth/fixer-profile", body, session.getFixerToken(),
                                new CivicApiClient.ApiCallback() {
                                    @Override
                                    public void onSuccess(int code, String rawBody, JsonElement parsed) {
                                        Toast.makeText(FixerPortalActivity.this, "Officer avatar updated!", Toast.LENGTH_SHORT).show();
                                        renderOfficerProfileTab();
                                    }
                                    @Override
                                    public void onError(String e) { Toast.makeText(FixerPortalActivity.this, e, Toast.LENGTH_SHORT).show(); }
                                });
                    }
                }
            }
    );

    private final ActivityResultLauncher<String> proofPicker = registerForActivityResult(
            new ActivityResultContracts.GetContent(),
            uri -> {
                if (uri != null && pendingProofReportId != null) {
                    pendingProofBase64 = uriToBase64(uri);
                    Toast.makeText(this, "After-fix proof photo attached for " + pendingProofReportId, Toast.LENGTH_SHORT).show();
                }
            }
    );

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        session = new SessionManager(this);
        binding = ActivityFixerPortalBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());

        binding.toolbarFixer.setNavigationOnClickListener(v -> finish());

        binding.btnModeFixerLogin.setOnClickListener(v -> switchAuthMode("login"));
        binding.btnModeFixerReg.setOnClickListener(v -> switchAuthMode("register"));
        binding.tvFixerForgot.setOnClickListener(v -> switchAuthMode("forgot"));
        binding.btnFixerBackToLogin.setOnClickListener(v -> switchAuthMode("login"));

        binding.btnFixerLogin.setOnClickListener(v -> handleFixerLogin());
        binding.btnFixerRegister.setOnClickListener(v -> handleFixerRegister());
        binding.btnFixerSendOtp.setOnClickListener(v -> requestFixerOtp());
        binding.btnFixerConfirmReset.setOnClickListener(v -> confirmFixerReset());

        binding.tabLayoutFixer.addOnTabSelectedListener(new TabLayout.OnTabSelectedListener() {
            @Override
            public void onTabSelected(TabLayout.Tab tab) {
                currentTab = tab.getPosition();
                renderCurrentTab();
            }
            @Override public void onTabUnselected(TabLayout.Tab tab) {}
            @Override public void onTabReselected(TabLayout.Tab tab) { renderCurrentTab(); }
        });

        binding.swipeFixer.setOnRefreshListener(this::loadFixerWorkspaceData);
        SseEventManager.getInstance().start(this);
        SseEventManager.getInstance().addListener(sseListener);
        renderPortalView();
    }

    @Override
    protected void onDestroy() {
        SseEventManager.getInstance().removeListener(sseListener);
        super.onDestroy();
    }

    private void switchAuthMode(String mode) {
        binding.panelFixerLogin.setVisibility("login".equals(mode) ? View.VISIBLE : View.GONE);
        binding.panelFixerReg.setVisibility("register".equals(mode) ? View.VISIBLE : View.GONE);
        binding.panelFixerForgot.setVisibility("forgot".equals(mode) ? View.VISIBLE : View.GONE);
        if ("forgot".equals(mode)) {
            binding.panelFixerForgotStep2.setVisibility(View.GONE);
        }
    }

    private void renderPortalView() {
        if (session.isFixerLoggedIn()) {
            binding.scrollFixerAuth.setVisibility(View.GONE);
            binding.layoutFixerWorkspace.setVisibility(View.VISIBLE);
            loadFixerWorkspaceData();
        } else {
            binding.scrollFixerAuth.setVisibility(View.VISIBLE);
            binding.layoutFixerWorkspace.setVisibility(View.GONE);
        }
    }

    private void handleFixerLogin() {
        String email = getText(binding.etFixerLoginEmail);
        String pass = getText(binding.etFixerLoginPass);
        if (email.isEmpty() || pass.isEmpty()) {
            Toast.makeText(this, "Municipal email and password are required.", Toast.LENGTH_SHORT).show();
            return;
        }
        JsonObject body = new JsonObject();
        body.addProperty("email", email);
        body.addProperty("password", pass);
        CivicApiClient.post(this, "/api/auth/fixer-login", body, null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                if (parsed != null && parsed.isJsonObject()) {
                    JsonObject o = parsed.getAsJsonObject();
                    String token = o.get("fixerToken").getAsString();
                    JsonObject f = o.getAsJsonObject("fixer");
                    session.saveFixerSession(token, f.get("email").getAsString(),
                            f.get("officerName").getAsString(), f.get("badgeId").getAsString(),
                            f.get("department").getAsString());
                    renderPortalView();
                }
            }

            @Override
            public void onError(String errorMessage) {
                Toast.makeText(FixerPortalActivity.this, errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void handleFixerRegister() {
        String name = getText(binding.etFixerRegName);
        String email = getText(binding.etFixerRegEmail);
        String badge = getText(binding.etFixerRegBadge);
        String pass = getText(binding.etFixerRegPass);
        String confirm = getText(binding.etFixerRegConfirmPass);
        String key = getText(binding.etFixerRegAccessCode);

        if (pass.length() < 4 || !pass.equals(confirm)) {
            Toast.makeText(this, "Passwords must match (min 4 chars).", Toast.LENGTH_SHORT).show();
            return;
        }
        JsonObject body = new JsonObject();
        body.addProperty("name", name);
        body.addProperty("email", email);
        body.addProperty("badgeId", badge);
        body.addProperty("password", pass);
        body.addProperty("accessCode", key);

        CivicApiClient.post(this, "/api/auth/fixer-register", body, null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                if (parsed != null && parsed.isJsonObject()) {
                    JsonObject o = parsed.getAsJsonObject();
                    String token = o.get("fixerToken").getAsString();
                    JsonObject f = o.getAsJsonObject("fixer");
                    session.saveFixerSession(token, f.get("email").getAsString(),
                            f.get("officerName").getAsString(), f.get("badgeId").getAsString(),
                            f.get("department").getAsString());
                    renderPortalView();
                }
            }

            @Override
            public void onError(String errorMessage) {
                Toast.makeText(FixerPortalActivity.this, errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void requestFixerOtp() {
        String email = getText(binding.etFixerForgotEmail);
        String badge = getText(binding.etFixerForgotBadge);
        String key = getText(binding.etFixerForgotAccessKey);
        JsonObject body = new JsonObject();
        body.addProperty("email", email);
        body.addProperty("badgeId", badge);
        body.addProperty("accessCode", key);

        CivicApiClient.post(this, "/api/auth/fixer-forgot-password", body, null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                binding.panelFixerForgotStep2.setVisibility(View.VISIBLE);
                binding.tvFixerForgotStatus.setText("✅ Verification code sent to " + email);
            }

            @Override
            public void onError(String errorMessage) {
                Toast.makeText(FixerPortalActivity.this, errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void confirmFixerReset() {
        String email = getText(binding.etFixerForgotEmail);
        String otp = getText(binding.etFixerForgotOtp);
        String newPass = getText(binding.etFixerForgotNewPass);
        JsonObject body = new JsonObject();
        body.addProperty("email", email);
        body.addProperty("resetCode", otp);
        body.addProperty("newPassword", newPass);

        CivicApiClient.post(this, "/api/auth/fixer-reset-password", body, null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                Toast.makeText(FixerPortalActivity.this, "Officer password reset! Sign in now.", Toast.LENGTH_LONG).show();
                binding.etFixerLoginEmail.setText(email);
                switchAuthMode("login");
            }

            @Override
            public void onError(String errorMessage) {
                Toast.makeText(FixerPortalActivity.this, errorMessage, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void loadFixerWorkspaceData() {
        binding.swipeFixer.setRefreshing(true);
        CivicApiClient.get(this, "/api/auth/fixer-balance", session.getFixerToken(), new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                if (parsed != null && parsed.isJsonObject()) {
                    JsonObject o = parsed.getAsJsonObject();
                    allowanceBalance = o.has("allowanceBalance") ? o.get("allowanceBalance").getAsInt() : 0;
                    ledgerArray = o.has("allowanceLedger") && o.get("allowanceLedger").isJsonArray()
                            ? o.getAsJsonArray("allowanceLedger") : new JsonArray();
                }
                updateSummaryBanner();
            }

            @Override
            public void onError(String errorMessage) {}
        });

        CivicApiClient.get(this, "/api/rates", null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                if (parsed != null && parsed.isJsonObject() && parsed.getAsJsonObject().has("rates")) {
                    rateCardObj = parsed.getAsJsonObject().getAsJsonObject("rates");
                }
            }
            @Override public void onError(String e) {}
        });

        CivicApiClient.get(this, "/api/reports", null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                binding.swipeFixer.setRefreshing(false);
                allReports.clear();
                if (parsed != null && parsed.isJsonArray()) {
                    for (JsonElement el : parsed.getAsJsonArray()) {
                        if (el.isJsonObject()) allReports.add(CivicReport.fromServerJson(el.getAsJsonObject()));
                    }
                }
                updateSummaryBanner();
                renderCurrentTab();
            }

            @Override
            public void onError(String errorMessage) {
                binding.swipeFixer.setRefreshing(false);
                Toast.makeText(FixerPortalActivity.this, errorMessage, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void updateSummaryBanner() {
        int pendingAck = 0;
        int clearedCount = 0;
        for (CivicReport r : allReports) {
            if (r.isInHistory()) clearedCount++;
            else if ("RESOLVED".equalsIgnoreCase(r.getStatus())) pendingAck += r.getAllowanceAmount();
        }
        binding.tvFixerHeaderSummary.setText("🛡️ " + session.getFixerName() + " (" + session.getFixerBadge() +
                ") • Credited: ₹" + allowanceBalance + " • Pending Ack: ₹" + pendingAck +
                " • Cleared: " + clearedCount + "/" + allReports.size());
    }

    private void renderCurrentTab() {
        binding.llFixerTabContent.removeAllViews();
        switch (currentTab) {
            case 0: renderQueueTab(); break;
            case 1: renderHistoryTab(); break;
            case 2: renderLedgerTab(); break;
            case 3: renderRatesTab(); break;
            case 4: renderOfficerLeaderboardTab(); break;
            case 5: renderOfficerProfileTab(); break;
        }
    }

    private long getRemainingSlaHours(CivicReport r) {
        String sev = r.getSeverity() != null ? r.getSeverity().toUpperCase() : "MEDIUM";
        long limit = sev.contains("CRITICAL") ? 24 : (sev.contains("HIGH") ? 48 : (sev.contains("LOW") ? 120 : 72));
        long elapsed = Math.max(0, (System.currentTimeMillis() - r.getTimestamp()) / 3600000L);
        return limit - elapsed;
    }

    private void renderQueueTab() {
        // Queue Search & Filters Toolbar
        MaterialCardView filterCard = makeCard();
        LinearLayout filterCol = makeColumn();
        EditText etSearch = new EditText(this);
        etSearch.setHint("🔍 Search queue by ticket ID, street, category, or reporter...");
        etSearch.setTextColor(Color.parseColor("#F8FAFC"));
        etSearch.setHintTextColor(Color.parseColor("#94A3B8"));
        etSearch.setText(queueSearchQuery);
        etSearch.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) { queueSearchQuery = s.toString().trim().toLowerCase(); }
            @Override public void afterTextChanged(Editable s) {}
        });

        LinearLayout spRow = new LinearLayout(this);
        spRow.setOrientation(LinearLayout.HORIZONTAL);
        String[] stageOpts = {"all", "FILED", "VERIFICATION_NEEDED", "ACTIVE", "ACTION_SEEN", "RESOLVED"};
        Spinner spStage = new Spinner(this);
        spStage.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        spStage.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item,
                new String[]{"All Stages", "1. Filed", "2. Verify", "3. Active", "4. Action Seen", "5. Resolved"}));
        for (int i = 0; i < stageOpts.length; i++) if (stageOpts[i].equals(queueStageFilter)) spStage.setSelection(i);
        spStage.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> p, View v, int pos, long id) {
                if (!stageOpts[pos].equals(queueStageFilter)) { queueStageFilter = stageOpts[pos]; renderCurrentTab(); }
            }
            @Override public void onNothingSelected(AdapterView<?> p) {}
        });

        String[] sevOpts = {"all", "CRITICAL", "HIGH", "MEDIUM", "LOW"};
        Spinner spSev = new Spinner(this);
        spSev.setLayoutParams(new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        spSev.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item,
                new String[]{"All Severities", "CRITICAL", "HIGH", "MEDIUM", "LOW"}));
        for (int i = 0; i < sevOpts.length; i++) if (sevOpts[i].equals(queueSevFilter)) spSev.setSelection(i);
        spSev.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> p, View v, int pos, long id) {
                if (!sevOpts[pos].equals(queueSevFilter)) { queueSevFilter = sevOpts[pos]; renderCurrentTab(); }
            }
            @Override public void onNothingSelected(AdapterView<?> p) {}
        });

        MaterialButton btnApplySearch = new MaterialButton(this);
        btnApplySearch.setText("Filter");
        btnApplySearch.setOnClickListener(v -> renderCurrentTab());

        spRow.addView(spStage);
        spRow.addView(spSev);
        filterCol.addView(etSearch);
        filterCol.addView(spRow);
        filterCol.addView(btnApplySearch);
        filterCard.addView(filterCol);
        binding.llFixerTabContent.addView(filterCard);

        List<CivicReport> active = new ArrayList<>();
        for (CivicReport r : allReports) {
            if (r.isInHistory()) continue;
            if (!"all".equals(queueStageFilter) && !queueStageFilter.equalsIgnoreCase(r.getStatus())) continue;
            if (!"all".equals(queueSevFilter) && !queueSevFilter.equalsIgnoreCase(r.getSeverity())) continue;
            if (!queueSearchQuery.isEmpty()) {
                String hay = (r.getTicketNumber() + " " + r.getTitle() + " " + r.getAddress() + " " + r.getUserEmail()).toLowerCase();
                if (!hay.contains(queueSearchQuery)) continue;
            }
            active.add(r);
        }
        Collections.sort(active, (a, b) -> Long.compare(getRemainingSlaHours(a), getRemainingSlaHours(b)));

        if (active.isEmpty()) {
            addSimpleCard("🚧 Active Queue Empty", "No active open civic issues match your queue filters.");
            return;
        }

        for (CivicReport r : active) {
            MaterialCardView card = makeCard();
            LinearLayout inner = makeColumn();

            long rem = getRemainingSlaHours(r);
            String slaText = "RESOLVED".equalsIgnoreCase(r.getStatus())
                    ? "✓ Repair Submitted (Awaiting Citizen Ack)"
                    : (rem < 0 ? "⏰ OVERDUE (+" + Math.abs(rem) + "h)" : "⏳ SLA: " + rem + "h left");

            addLabel(inner, r.getTicketNumber() + " • " + r.getTitle(), 15.5f, true, "#F8FAFC");
            addLabel(inner, slaText + " • " + r.getSeverity() + " • 📍 " + r.getAddress(), 12.5f, false, rem < 0 ? "#FCA5A5" : "#38BDF8");

            // Expand/Collapse Official Complaint Letter
            boolean expanded = expandedLetters.contains(r.getTicketNumber());
            MaterialButton btnLetter = new MaterialButton(this);
            btnLetter.setText(expanded ? "▲ Collapse Official Letter" : "▼ Expand Official Letter");
            btnLetter.setOnClickListener(v -> {
                if (expandedLetters.contains(r.getTicketNumber())) expandedLetters.remove(r.getTicketNumber());
                else expandedLetters.add(r.getTicketNumber());
                renderCurrentTab();
            });
            inner.addView(btnLetter);
            if (expanded) {
                addLabel(inner, r.getDescription(), 12f, false, "#CBD5E1");
            }

            // 5 Forward-Only Lifecycle Stage Buttons
            String curStage = r.getStatus() != null ? r.getStatus().toUpperCase() : "FILED";
            int curIdx = Math.max(0, STAGES.indexOf(curStage));

            LinearLayout btnRow = new LinearLayout(this);
            btnRow.setOrientation(LinearLayout.HORIZONTAL);
            btnRow.setPadding(0, 12, 0, 10);

            EditText etNotes = new EditText(this);
            etNotes.setHint("Field Dispatch Notes...");
            etNotes.setTextColor(Color.parseColor("#F8FAFC"));
            etNotes.setHintTextColor(Color.parseColor("#94A3B8"));
            etNotes.setText(r.getFixerNotes());

            for (int i = 0; i < STAGES.size(); i++) {
                final String targetStage = STAGES.get(i);
                MaterialButton b = new MaterialButton(this);
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
                lp.setMarginEnd(4);
                b.setLayoutParams(lp);
                b.setTextSize(10f);
                b.setPadding(4, 4, 4, 4);

                if (i < curIdx) {
                    b.setText("✓ " + (i + 1));
                    b.setEnabled(false);
                } else if (i == curIdx) {
                    b.setText("● " + (i + 1));
                    b.setEnabled(false);
                    b.setBackgroundColor(Color.parseColor("#10B981"));
                } else {
                    b.setText("→ " + STAGE_LABELS.get(i));
                    b.setOnClickListener(v -> updateTicketStatus(r.getTicketNumber(), targetStage, etNotes.getText().toString()));
                }
                btnRow.addView(b);
            }
            inner.addView(btnRow);
            inner.addView(etNotes);

            LinearLayout proofRow = new LinearLayout(this);
            proofRow.setOrientation(LinearLayout.HORIZONTAL);
            MaterialButton btnPickProof = new MaterialButton(this);
            btnPickProof.setText("📷 Attach After-Fix Photo");
            btnPickProof.setOnClickListener(v -> {
                pendingProofReportId = r.getTicketNumber();
                proofPicker.launch("image/*");
            });
            MaterialButton btnSaveNotes = new MaterialButton(this);
            btnSaveNotes.setText("📎 Save Proof / Notes");
            btnSaveNotes.setOnClickListener(v -> updateTicketStatus(r.getTicketNumber(), curStage, etNotes.getText().toString()));
            proofRow.addView(btnPickProof);
            proofRow.addView(btnSaveNotes);
            inner.addView(proofRow);

            if (r.getAiProofSummary() != null && !r.getAiProofSummary().isEmpty()) {
                boolean verified = r.getAiProofConfidence() >= 0.5;
                String prefix = verified ? "🤖 AI Proof Audit Verified (" : "⚠️ AI Proof Audit Needs Resubmission (";
                String hex = verified ? "#34D399" : "#F87171";
                addLabel(inner, prefix + Math.round(r.getAiProofConfidence() * 100) + "%): " + r.getAiProofSummary(), 12f, false, hex);
            }

            // Existing Two-Way Comments + Draft Preservation
            StringBuilder cmtText = new StringBuilder();
            try {
                JsonArray cmts = JsonParser.parseString(r.getRawCommentsJson()).getAsJsonArray();
                for (JsonElement ce : cmts) {
                    JsonObject co = ce.getAsJsonObject();
                    String role = co.has("role") ? co.get("role").getAsString() : "citizen";
                    String au = co.has("authorName") ? co.get("authorName").getAsString() : "User";
                    String ms = co.has("message") ? co.get("message").getAsString() : "";
                    cmtText.append("fixer".equals(role) ? "🛡️ " : "👤 ").append(au).append(": ").append(ms).append("\n");
                }
            } catch (Exception ignored) {}
            if (cmtText.length() > 0) {
                addLabel(inner, "💬 Thread:\n" + cmtText.toString().trim(), 12f, false, "#CBD5E1");
            }

            EditText etComment = new EditText(this);
            etComment.setHint("Ask citizen for landmark details or post repair update...");
            etComment.setTextColor(Color.parseColor("#F8FAFC"));
            etComment.setHintTextColor(Color.parseColor("#94A3B8"));
            if (commentDrafts.containsKey(r.getTicketNumber())) {
                etComment.setText(commentDrafts.get(r.getTicketNumber()));
            }
            etComment.addTextChangedListener(new TextWatcher() {
                @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
                @Override public void onTextChanged(CharSequence s, int a, int b, int c) { commentDrafts.put(r.getTicketNumber(), s.toString()); }
                @Override public void afterTextChanged(Editable s) {}
            });

            Button btnComment = new Button(this);
            btnComment.setText("Send");
            btnComment.setOnClickListener(v -> {
                String msg = etComment.getText().toString().trim();
                if (msg.isEmpty()) return;
                JsonObject body = new JsonObject();
                body.addProperty("message", msg);
                CivicApiClient.post(this, "/api/reports/" + r.getTicketNumber() + "/comments", body, session.getFixerToken(),
                        new CivicApiClient.ApiCallback() {
                            @Override
                            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                                commentDrafts.remove(r.getTicketNumber());
                                loadFixerWorkspaceData();
                            }
                            @Override public void onError(String e) { Toast.makeText(FixerPortalActivity.this, e, Toast.LENGTH_SHORT).show(); }
                        });
            });
            inner.addView(etComment);
            inner.addView(btnComment);

            card.addView(inner);
            binding.llFixerTabContent.addView(card);
        }
    }

    private void updateTicketStatus(String ticketId, String stage, String notes) {
        JsonObject body = new JsonObject();
        body.addProperty("status", stage);
        body.addProperty("fixerNotes", notes != null ? notes : "");
        if (ticketId.equals(pendingProofReportId) && pendingProofBase64 != null) {
            body.addProperty("afterImg", pendingProofBase64);
            pendingProofBase64 = null;
            pendingProofReportId = null;
        }
        CivicApiClient.post(this, "/api/reports/" + ticketId + "/status", body, session.getFixerToken(),
                new CivicApiClient.ApiCallback() {
                    @Override
                    public void onSuccess(int code, String rawBody, JsonElement parsed) {
                        Toast.makeText(FixerPortalActivity.this, "Updated " + ticketId + " -> " + stage, Toast.LENGTH_SHORT).show();
                        loadFixerWorkspaceData();
                    }
                    @Override
                    public void onError(String errorMessage) {
                        Toast.makeText(FixerPortalActivity.this, errorMessage, Toast.LENGTH_LONG).show();
                    }
                });
    }

    private void renderHistoryTab() {
        int count = 0;
        for (CivicReport r : allReports) {
            if (r.isInHistory()) {
                count++;
                addSimpleCard("🔒 " + r.getTicketNumber() + " — " + r.getTitle(),
                        "Credited ₹" + r.getAllowanceAmount() + " (" + r.getAllowanceCreditRef() + ")\n📍 " + r.getAddress());
            }
        }
        if (count == 0) addSimpleCard("📚 Cleared Ticket History (Read-Only Archive)", "No archived tickets yet.");
    }

    private void renderLedgerTab() {
        addSimpleCard("💳 Credited Balance: ₹" + allowanceBalance,
                ledgerArray.size() + " credit transaction(s) recorded.");
        for (JsonElement el : ledgerArray) {
            if (!el.isJsonObject()) continue;
            JsonObject item = el.getAsJsonObject();
            addSimpleCard(item.get("reportId").getAsString() + " — +₹" + item.get("amount").getAsInt(),
                    item.get("rateBasis").getAsString() + " • Ref: " + item.get("creditRef").getAsString());
        }
        if (ledgerArray.size() > 0) {
            MaterialButton btnShare = new MaterialButton(this);
            btnShare.setText("📥 Export Ledger CSV");
            btnShare.setOnClickListener(v -> {
                StringBuilder csv = new StringBuilder("Report ID,Title,Amount,Rate Basis,Credit Ref,Credited At\n");
                for (JsonElement el : ledgerArray) {
                    if (!el.isJsonObject()) continue;
                    JsonObject o = el.getAsJsonObject();
                    csv.append(o.get("reportId").getAsString()).append(",")
                       .append("\"").append(o.has("title") ? o.get("title").getAsString() : "").append("\",")
                       .append(o.get("amount").getAsInt()).append(",")
                       .append("\"").append(o.get("rateBasis").getAsString()).append("\",")
                       .append(o.get("creditRef").getAsString()).append(",")
                       .append(o.get("creditedAt").getAsString()).append("\n");
                }
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("text/csv");
                i.putExtra(Intent.EXTRA_TEXT, csv.toString());
                startActivity(Intent.createChooser(i, "Export Ledger CSV"));
            });
            binding.llFixerTabContent.addView(btnShare);
        }
    }

    private void renderRatesTab() {
        if (rateCardObj == null) {
            addSimpleCard("📋 Gov Rate Card", "Loading official INR tariff table...");
            return;
        }
        for (String key : rateCardObj.keySet()) {
            JsonObject row = rateCardObj.getAsJsonObject(key);
            addSimpleCard(row.get("label").getAsString(),
                    "LOW: ₹" + row.get("LOW").getAsInt() +
                    " • MEDIUM: ₹" + row.get("MEDIUM").getAsInt() +
                    " • HIGH: ₹" + row.get("HIGH").getAsInt() +
                    " • CRITICAL: ₹" + row.get("CRITICAL").getAsInt());
        }
    }

    private void renderOfficerLeaderboardTab() {
        CivicApiClient.get(this, "/api/fixer/leaderboard", null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                if (binding == null || currentTab != 4 || parsed == null || !parsed.isJsonObject()) return;
                binding.llFixerTabContent.removeAllViews();
                JsonArray arr = parsed.getAsJsonObject().getAsJsonArray("officers");
                for (JsonElement el : arr) {
                    JsonObject o = el.getAsJsonObject();
                    int place = o.get("place").getAsInt();
                    String medal = place == 1 ? "🥇 #1" : (place == 2 ? "🥈 #2" : (place == 3 ? "🥉 #3" : "#" + place));
                    addSimpleCard(medal + " " + o.get("officerName").getAsString() + " (" + o.get("badgeId").getAsString() + ")",
                            "⭐ " + o.get("rank").getAsString() + " • " + o.get("clearedCount").getAsInt() + " cleared • ₹" + o.get("totalEarned").getAsInt());
                }
            }
            @Override public void onError(String e) {}
        });
    }

    private void renderOfficerProfileTab() {
        CivicApiClient.get(this, "/api/auth/fixer-profile", session.getFixerToken(), new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                if (binding == null || currentTab != 5 || parsed == null || !parsed.isJsonObject()) return;
                binding.llFixerTabContent.removeAllViews();
                JsonObject p = parsed.getAsJsonObject().getAsJsonObject("profile");
                JsonObject s = parsed.getAsJsonObject().getAsJsonObject("stats");

                addSimpleCard("🛡️ " + p.get("officerName").getAsString() + " (" + p.get("badgeId").getAsString() + ")",
                        "⭐ " + s.get("rank").getAsString() + " (" + s.get("rankScore").getAsInt() + " pts)\n" +
                        s.get("ticketsHandled").getAsInt() + " Handled • " + s.get("clearedAndCredited").getAsInt() + " Cleared • ₹" + s.get("totalEarned").getAsInt() + " Earned");

                MaterialCardView formCard = makeCard();
                LinearLayout form = makeColumn();
                EditText etName = new EditText(FixerPortalActivity.this);
                etName.setHint("Officer Name");
                etName.setTextColor(Color.parseColor("#F8FAFC"));
                etName.setText(p.get("officerName").getAsString());

                EditText etPhone = new EditText(FixerPortalActivity.this);
                etPhone.setHint("Field Contact / Dispatch Mobile");
                etPhone.setTextColor(Color.parseColor("#F8FAFC"));
                etPhone.setText(p.get("phone").getAsString());

                LinearLayout avatarRow = new LinearLayout(FixerPortalActivity.this);
                avatarRow.setOrientation(LinearLayout.HORIZONTAL);
                MaterialButton btnAvatar = new MaterialButton(FixerPortalActivity.this);
                btnAvatar.setText("📷 Change Officer Photo");
                btnAvatar.setOnClickListener(v -> officerAvatarPicker.launch("image/*"));
                MaterialButton btnRmAvatar = new MaterialButton(FixerPortalActivity.this);
                btnRmAvatar.setText("🗑️ Remove");
                btnRmAvatar.setOnClickListener(v -> {
                    JsonObject body = new JsonObject();
                    body.addProperty("avatar", "");
                    CivicApiClient.put(FixerPortalActivity.this, "/api/auth/fixer-profile", body, session.getFixerToken(),
                            new CivicApiClient.ApiCallback() {
                                @Override
                                public void onSuccess(int code, String rawBody, JsonElement parsed) {
                                    Toast.makeText(FixerPortalActivity.this, "Avatar removed", Toast.LENGTH_SHORT).show();
                                    renderOfficerProfileTab();
                                }
                                @Override public void onError(String e) {}
                            });
                });
                avatarRow.addView(btnAvatar);
                avatarRow.addView(btnRmAvatar);
                form.addView(avatarRow);

                EditText etZone = new EditText(FixerPortalActivity.this);
                etZone.setHint("Patrol Zone / Service Ward");
                etZone.setTextColor(Color.parseColor("#F8FAFC"));
                etZone.setText(p.get("serviceZone").getAsString());

                MaterialButton btnAutoZone = new MaterialButton(FixerPortalActivity.this);
                btnAutoZone.setText("📍 Auto-Detect Patrol Zone");
                btnAutoZone.setOnClickListener(v -> {
                    if (androidx.core.app.ActivityCompat.checkSelfPermission(FixerPortalActivity.this,
                            android.Manifest.permission.ACCESS_FINE_LOCATION) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        androidx.core.app.ActivityCompat.requestPermissions(FixerPortalActivity.this,
                                new String[]{android.Manifest.permission.ACCESS_FINE_LOCATION}, 401);
                        return;
                    }
                    com.google.android.gms.location.LocationServices.getFusedLocationProviderClient(FixerPortalActivity.this)
                            .getCurrentLocation(com.google.android.gms.location.Priority.PRIORITY_HIGH_ACCURACY, null)
                            .addOnSuccessListener(loc -> {
                                if (loc != null) {
                                    com.waseem.civiclens.utils.LocationHelper.getAddressFromCoordinates(
                                            FixerPortalActivity.this, loc.getLatitude(), loc.getLongitude(),
                                            addr -> runOnUiThread(() -> etZone.setText(addr)));
                                } else {
                                    Toast.makeText(FixerPortalActivity.this, "GPS unavailable", Toast.LENGTH_SHORT).show();
                                }
                            });
                });
                form.addView(btnAutoZone);

                EditText etSpec = new EditText(FixerPortalActivity.this);
                etSpec.setHint("Primary Crew Capability / Equipment");
                etSpec.setTextColor(Color.parseColor("#F8FAFC"));
                etSpec.setText(p.has("specialization") ? p.get("specialization").getAsString() : "");

                EditText etBio = new EditText(FixerPortalActivity.this);
                etBio.setHint("Officer Dispatch Bio");
                etBio.setTextColor(Color.parseColor("#F8FAFC"));
                etBio.setText(p.has("bio") ? p.get("bio").getAsString() : "");

                Spinner spDuty = new Spinner(FixerPortalActivity.this);
                ArrayAdapter<String> dutyAdapter = new ArrayAdapter<>(FixerPortalActivity.this,
                        android.R.layout.simple_spinner_dropdown_item, new String[]{"ON_DUTY", "ON_FIELD", "OFF_DUTY"});
                spDuty.setAdapter(dutyAdapter);
                String curDuty = p.get("onDutyStatus").getAsString();
                for (int i = 0; i < 3; i++) if (dutyAdapter.getItem(i).equals(curDuty)) spDuty.setSelection(i);

                Switch swNewAlerts = new Switch(FixerPortalActivity.this);
                swNewAlerts.setText("New Filed Civic Issue Alerts");
                swNewAlerts.setTextColor(Color.parseColor("#CBD5E1"));
                Switch swCreditAlerts = new Switch(FixerPortalActivity.this);
                swCreditAlerts.setText("Citizen Clearance & Account Credit Alerts");
                swCreditAlerts.setTextColor(Color.parseColor("#CBD5E1"));
                if (p.has("notifications") && p.get("notifications").isJsonObject()) {
                    JsonObject n = p.getAsJsonObject("notifications");
                    swNewAlerts.setChecked(!n.has("newTicketAlerts") || n.get("newTicketAlerts").getAsBoolean());
                    swCreditAlerts.setChecked(!n.has("creditAlerts") || n.get("creditAlerts").getAsBoolean());
                }

                MaterialButton btnSave = new MaterialButton(FixerPortalActivity.this);
                btnSave.setText("💾 Save Officer Profile");
                btnSave.setOnClickListener(v -> {
                    JsonObject notifs = new JsonObject();
                    notifs.addProperty("newTicketAlerts", swNewAlerts.isChecked());
                    notifs.addProperty("creditAlerts", swCreditAlerts.isChecked());

                    JsonObject body = new JsonObject();
                    body.addProperty("officerName", etName.getText().toString().trim());
                    body.addProperty("phone", etPhone.getText().toString().trim());
                    body.addProperty("serviceZone", etZone.getText().toString().trim());
                    body.addProperty("specialization", etSpec.getText().toString().trim());
                    body.addProperty("bio", etBio.getText().toString().trim());
                    body.addProperty("onDutyStatus", spDuty.getSelectedItem().toString());
                    body.add("notifications", notifs);

                    CivicApiClient.put(FixerPortalActivity.this, "/api/auth/fixer-profile", body, session.getFixerToken(),
                            new CivicApiClient.ApiCallback() {
                                @Override
                                public void onSuccess(int code, String rawBody, JsonElement parsed) {
                                    Toast.makeText(FixerPortalActivity.this, "Officer profile saved!", Toast.LENGTH_SHORT).show();
                                    loadFixerWorkspaceData();
                                }
                                @Override
                                public void onError(String e) { Toast.makeText(FixerPortalActivity.this, e, Toast.LENGTH_LONG).show(); }
                            });
                });

                // Change Officer Password Card
                EditText etCurPw = new EditText(FixerPortalActivity.this);
                etCurPw.setHint("Current Officer Password");
                etCurPw.setTextColor(Color.parseColor("#F8FAFC"));
                EditText etNewPw = new EditText(FixerPortalActivity.this);
                etNewPw.setHint("New Password (min 6 chars)");
                etNewPw.setTextColor(Color.parseColor("#F8FAFC"));
                MaterialButton btnPw = new MaterialButton(FixerPortalActivity.this);
                btnPw.setText("🔑 Update Officer Password");
                btnPw.setOnClickListener(v -> {
                    JsonObject pwBody = new JsonObject();
                    pwBody.addProperty("currentPassword", etCurPw.getText().toString());
                    pwBody.addProperty("newPassword", etNewPw.getText().toString());
                    CivicApiClient.post(FixerPortalActivity.this, "/api/auth/fixer-change-password", pwBody, session.getFixerToken(),
                            new CivicApiClient.ApiCallback() {
                                @Override
                                public void onSuccess(int code, String rawBody, JsonElement parsed) {
                                    etCurPw.setText(""); etNewPw.setText("");
                                    Toast.makeText(FixerPortalActivity.this, "Officer password updated!", Toast.LENGTH_SHORT).show();
                                }
                                @Override public void onError(String e) { Toast.makeText(FixerPortalActivity.this, e, Toast.LENGTH_LONG).show(); }
                            });
                });

                MaterialButton btnLogout = new MaterialButton(FixerPortalActivity.this);
                btnLogout.setText("🚪 Sign Out Fixer");
                btnLogout.setBackgroundColor(Color.parseColor("#EF4444"));
                btnLogout.setOnClickListener(v -> {
                    session.clearFixerSession();
                    renderPortalView();
                });

                form.addView(etName);
                form.addView(etPhone);
                form.addView(etZone);
                form.addView(etSpec);
                form.addView(etBio);
                form.addView(spDuty);
                form.addView(swNewAlerts);
                form.addView(swCreditAlerts);
                form.addView(btnSave);
                form.addView(etCurPw);
                form.addView(etNewPw);
                form.addView(btnPw);
                form.addView(btnLogout);
                formCard.addView(form);
                binding.llFixerTabContent.addView(formCard);
            }
            @Override public void onError(String e) {}
        });
    }

    private MaterialCardView makeCard() {
        MaterialCardView card = new MaterialCardView(this);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = 18;
        card.setLayoutParams(lp);
        card.setRadius(24f);
        card.setStrokeWidth(2);
        card.setStrokeColor(Color.parseColor("#334155"));
        card.setCardBackgroundColor(Color.parseColor("#1E293B"));
        return card;
    }

    private LinearLayout makeColumn() {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(30, 24, 30, 24);
        return col;
    }

    private void addLabel(LinearLayout parent, String text, float sizeSp, boolean bold, String hex) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextSize(sizeSp);
        tv.setTextColor(Color.parseColor(hex));
        if (bold) tv.setTypeface(null, android.graphics.Typeface.BOLD);
        parent.addView(tv);
    }

    private void addSimpleCard(String title, String body) {
        MaterialCardView card = makeCard();
        LinearLayout col = makeColumn();
        addLabel(col, title, 15f, true, "#F8FAFC");
        addLabel(col, body, 13f, false, "#94A3B8");
        card.addView(col);
        binding.llFixerTabContent.addView(card);
    }

    private String getText(EditText et) {
        return et.getText() != null ? et.getText().toString().trim() : "";
    }

    private String uriToBase64(Uri uri) {
        try (InputStream is = getContentResolver().openInputStream(uri)) {
            Bitmap bmp = BitmapFactory.decodeStream(is);
            if (bmp == null) return null;
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, 80, baos);
            return "data:image/jpeg;base64," + Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
        } catch (Exception e) {
            return null;
        }
    }
}
