package com.waseem.civiclens.ui.report;

import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.view.View;
import android.widget.EditText;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;

import com.bumptech.glide.Glide;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.waseem.civiclens.R;
import com.waseem.civiclens.databinding.ActivityComplaintDetailBinding;
import com.waseem.civiclens.models.CivicReport;
import com.waseem.civiclens.network.CivicApiClient;
import com.waseem.civiclens.utils.Constants;
import com.waseem.civiclens.utils.ImageUtils;
import com.waseem.civiclens.utils.ReportPdfGenerator;
import com.waseem.civiclens.utils.SessionManager;

import java.util.Date;

public class ComplaintDetailActivity extends AppCompatActivity {

    private ActivityComplaintDetailBinding binding;
    private CivicReport report;
    private SessionManager session;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        binding = ActivityComplaintDetailBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());
        session = new SessionManager(this);

        if (getIntent().hasExtra("report_data")) {
            report = (CivicReport) getIntent().getSerializableExtra("report_data");
        }

        if (report == null) {
            Toast.makeText(this, "Unable to load complaint report details.", Toast.LENGTH_SHORT).show();
            finish();
            return;
        }

        bindReportDetails();

        binding.btnShareReport.setOnClickListener(v -> shareComplaintDetails());
        binding.btnExportPdf.setOnClickListener(v -> ReportPdfGenerator.generateAndOpenPdf(this, report));
        binding.btnUpvoteTicket.setOnClickListener(v -> toggleUpvote());
        binding.btnWithdrawTicket.setOnClickListener(v -> confirmWithdraw());
        binding.btnAckClearance.setOnClickListener(v -> openClearanceAckDialog());
        binding.btnSendTicketComment.setOnClickListener(v -> sendComment());
    }

    private void bindReportDetails() {
        binding.tvTicketId.setText("TICKET #" + report.getTicketNumber());
        binding.tvDetailTitle.setText(report.getTitle());
        binding.tvDepartmentTag.setText("Routed to: " + (report.getSuggestedDepartment() != null ? report.getSuggestedDepartment() : "Public Works"));

        String st = report.isInHistory() ? "CLEARED & ARCHIVED" : (report.getStatus() != null ? report.getStatus() : "FILED");
        binding.tvDetailStatus.setText("STATUS: " + st);

        String dateStr = DateFormat.format("MMMM dd, yyyy - hh:mm a", new Date(report.getTimestamp())).toString();
        binding.tvDetailDate.setText(dateStr);

        binding.tvDetailCategory.setText("Category: " + report.getIssueCategory());
        binding.tvDetailSeverity.setText("Severity: " + report.getSeverity());
        binding.tvDetailDescription.setText(report.getDescription());
        binding.tvDetailAddress.setText(report.getAddress());

        String severity = report.getSeverity() != null ? report.getSeverity().toUpperCase() : "MEDIUM";
        if (severity.contains("CRITICAL")) {
            binding.tvDetailSeverity.setTextColor(ContextCompat.getColor(this, R.color.severity_critical));
        } else if (severity.contains("HIGH")) {
            binding.tvDetailSeverity.setTextColor(ContextCompat.getColor(this, R.color.severity_high));
        } else if (severity.contains("LOW")) {
            binding.tvDetailSeverity.setTextColor(ContextCompat.getColor(this, R.color.severity_low));
        } else {
            binding.tvDetailSeverity.setTextColor(ContextCompat.getColor(this, R.color.severity_medium));
        }

        String imgUrl = report.getImageUrl();
        if (imgUrl != null && !imgUrl.isEmpty() && !imgUrl.startsWith("data:")) {
            String fullUrl = imgUrl.startsWith("http") ? imgUrl : Constants.getBaseUrl(this) + imgUrl;
            Glide.with(this).load(fullUrl).placeholder(android.R.drawable.ic_menu_gallery).into(binding.ivDetailPhoto);
        } else if (report.getImageBase64() != null && !report.getImageBase64().isEmpty()) {
            Bitmap bitmap = ImageUtils.base64ToBitmap(report.getImageBase64());
            if (bitmap != null) binding.ivDetailPhoto.setImageBitmap(bitmap);
        }

        if (report.getAfterImgUrl() != null && !report.getAfterImgUrl().isEmpty()) {
            String fullAfter = report.getAfterImgUrl().startsWith("http")
                    ? report.getAfterImgUrl()
                    : Constants.getBaseUrl(this) + report.getAfterImgUrl();
            binding.ivAfterPhoto.setVisibility(View.VISIBLE);
            Glide.with(this).load(fullAfter).into(binding.ivAfterPhoto);
        } else {
            binding.ivAfterPhoto.setVisibility(View.GONE);
        }

        binding.tvLifecycleStepper.setText("Current Stage: " + st + "  (1. Filed ➔ 2. Verify ➔ 3. Active ➔ 4. Action ➔ 5. Cleared)");

        if (report.getAllowanceAmount() > 0) {
            binding.tvAllowanceBanner.setVisibility(View.VISIBLE);
            binding.tvAllowanceBanner.setText("💰 Gov Tariff: ₹" + report.getAllowanceAmount() + " (" + report.getAllowanceStatus() + ")");
        } else {
            binding.tvAllowanceBanner.setVisibility(View.GONE);
        }

        if (report.getAiProofSummary() != null && !report.getAiProofSummary().isEmpty()) {
            binding.tvAiProofBanner.setVisibility(View.VISIBLE);
            binding.tvAiProofBanner.setText("🤖 AI Proof Audit (" + Math.round(report.getAiProofConfidence() * 100) + "%): " + report.getAiProofSummary());
        } else {
            binding.tvAiProofBanner.setVisibility(View.GONE);
        }

        binding.btnUpvoteTicket.setText("👍 Upvote (" + report.getUpvotes() + ")");
        binding.btnUpvoteTicket.setEnabled(!report.isInHistory());

        boolean withdrawOk = report.canWithdraw();
        binding.btnWithdrawTicket.setEnabled(withdrawOk);
        binding.btnWithdrawTicket.setText(withdrawOk ? "🗑️ Withdraw" : "🔒 Locked");

        boolean ackOk = report.canAcknowledgeClearance();
        binding.btnAckClearance.setEnabled(ackOk);
        binding.btnAckClearance.setText(report.isInHistory()
                ? "✓ Cleared & Archived (Read-Only)"
                : (ackOk ? "✅ Acknowledge Clearance" : "⏳ Ack Enabled After Fixer Resolves"));

        renderComments();
    }

    private void renderComments() {
        try {
            JsonArray arr = JsonParser.parseString(report.getRawCommentsJson()).getAsJsonArray();
            if (arr.size() == 0) {
                binding.tvTicketComments.setText("No comments yet.");
                return;
            }
            StringBuilder sb = new StringBuilder();
            for (JsonElement el : arr) {
                if (!el.isJsonObject()) continue;
                JsonObject c = el.getAsJsonObject();
                String role = c.has("role") ? c.get("role").getAsString() : "citizen";
                String author = c.has("authorName") ? c.get("authorName").getAsString() : "Citizen";
                String msg = c.has("message") ? c.get("message").getAsString() : "";
                sb.append("fixer".equals(role) ? "🛡️ " : "👤 ").append(author).append(": ").append(msg).append("\n");
            }
            binding.tvTicketComments.setText(sb.toString().trim());
        } catch (Exception e) {
            binding.tvTicketComments.setText("No comments yet.");
        }
    }

    private void toggleUpvote() {
        JsonObject body = new JsonObject();
        body.addProperty("userEmail", session.getCitizenEmail());
        CivicApiClient.post(this, "/api/reports/" + report.getTicketNumber() + "/upvote", body, session.getCitizenToken(),
                new CivicApiClient.ApiCallback() {
                    @Override
                    public void onSuccess(int code, String rawBody, JsonElement parsed) {
                        if (parsed != null && parsed.isJsonObject() && parsed.getAsJsonObject().has("report")) {
                            report = CivicReport.fromServerJson(parsed.getAsJsonObject().getAsJsonObject("report"));
                            bindReportDetails();
                        }
                    }

                    @Override
                    public void onError(String errorMessage) {
                        Toast.makeText(ComplaintDetailActivity.this, errorMessage, Toast.LENGTH_SHORT).show();
                    }
                });
    }

    private void confirmWithdraw() {
        new AlertDialog.Builder(this)
                .setTitle("Withdraw Ticket?")
                .setMessage("Withdraw " + report.getTicketNumber() + " permanently?")
                .setNegativeButton("Cancel", null)
                .setPositiveButton("Withdraw", (d, w) ->
                        CivicApiClient.delete(this, "/api/reports/" + report.getTicketNumber(), null, session.getCitizenToken(),
                                new CivicApiClient.ApiCallback() {
                                    @Override
                                    public void onSuccess(int code, String rawBody, JsonElement parsed) {
                                        Toast.makeText(ComplaintDetailActivity.this, "Ticket withdrawn.", Toast.LENGTH_SHORT).show();
                                        finish();
                                    }

                                    @Override
                                    public void onError(String errorMessage) {
                                        Toast.makeText(ComplaintDetailActivity.this, errorMessage, Toast.LENGTH_LONG).show();
                                    }
                                }))
                .show();
    }

    private void openClearanceAckDialog() {
        EditText etComment = new EditText(this);
        etComment.setText("Verified on-site: civic issue has been cleared.");
        new AlertDialog.Builder(this)
                .setTitle("Verify Issue Clearance")
                .setMessage("Confirm whether the repair is genuinely cleared:")
                .setView(etComment)
                .setNeutralButton("Still Unresolved", (d, w) -> submitAck("still_present", etComment.getText().toString()))
                .setPositiveButton("Confirm Cleared", (d, w) -> submitAck("cleared", etComment.getText().toString()))
                .show();
    }

    private void submitAck(String verdict, String comment) {
        JsonObject body = new JsonObject();
        body.addProperty("voterEmail", session.getCitizenEmail());
        body.addProperty("voterName", session.getCitizenName());
        body.addProperty("verdict", verdict);
        body.addProperty("comment", comment);

        CivicApiClient.post(this, "/api/reports/" + report.getTicketNumber() + "/acknowledge", body, session.getCitizenToken(),
                new CivicApiClient.ApiCallback() {
                    @Override
                    public void onSuccess(int code, String rawBody, JsonElement parsed) {
                        if (parsed != null && parsed.isJsonObject() && parsed.getAsJsonObject().has("report")) {
                            report = CivicReport.fromServerJson(parsed.getAsJsonObject().getAsJsonObject("report"));
                            bindReportDetails();
                        }
                        Toast.makeText(ComplaintDetailActivity.this,
                                "cleared".equals(verdict) ? "Clearance confirmed & archived!" : "Disputed and reopened.",
                                Toast.LENGTH_LONG).show();
                    }

                    @Override
                    public void onError(String errorMessage) {
                        Toast.makeText(ComplaintDetailActivity.this, errorMessage, Toast.LENGTH_LONG).show();
                    }
                });
    }

    private void sendComment() {
        String msg = binding.etTicketComment.getText() != null ? binding.etTicketComment.getText().toString().trim() : "";
        if (msg.isEmpty()) return;

        JsonObject body = new JsonObject();
        body.addProperty("message", msg);
        body.addProperty("authorName", session.getCitizenName());
        body.addProperty("authorEmail", session.getCitizenEmail());

        CivicApiClient.post(this, "/api/reports/" + report.getTicketNumber() + "/comments", body, session.getCitizenToken(),
                new CivicApiClient.ApiCallback() {
                    @Override
                    public void onSuccess(int code, String rawBody, JsonElement parsed) {
                        binding.etTicketComment.setText("");
                        if (parsed != null && parsed.isJsonObject() && parsed.getAsJsonObject().has("report")) {
                            report = CivicReport.fromServerJson(parsed.getAsJsonObject().getAsJsonObject("report"));
                            bindReportDetails();
                        }
                    }

                    @Override
                    public void onError(String errorMessage) {
                        Toast.makeText(ComplaintDetailActivity.this, errorMessage, Toast.LENGTH_SHORT).show();
                    }
                });
    }

    private void shareComplaintDetails() {
        String shareBody = "CivicLens Official Complaint Docket\n" +
                "Ticket #: " + report.getTicketNumber() + "\n" +
                "Issue: " + report.getTitle() + "\n" +
                "Category: " + report.getIssueCategory() + " (" + report.getSeverity() + " Severity)\n" +
                "Location: " + report.getAddress() + "\n" +
                "Status: " + report.getStatus() + "\n\n" +
                report.getDescription();

        Intent shareIntent = new Intent(Intent.ACTION_SEND);
        shareIntent.setType("text/plain");
        shareIntent.putExtra(Intent.EXTRA_SUBJECT, "CivicLens Complaint: " + report.getTicketNumber());
        shareIntent.putExtra(Intent.EXTRA_TEXT, shareBody);
        startActivity(Intent.createChooser(shareIntent, "Share Official Complaint via"));
    }
}
