package com.waseem.civiclens.models;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.io.Serializable;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

public class CivicReport implements Serializable {
    private String reportId;
    private String ticketNumber;
    private String userId;
    private String userEmail;
    private String title;
    private String issueCategory;
    private String severity;
    private String description;
    private String suggestedDepartment;
    private String imageBase64;
    private String imageUrl;
    private String afterImgUrl;
    private double latitude;
    private double longitude;
    private String address;
    private String status;            // FILED, VERIFICATION_NEEDED, ACTIVE, ACTION_SEEN, RESOLVED
    private long timestamp;

    private boolean communityCleared;
    private boolean lockedInHistory;
    private int upvotes;
    private List<String> upvotedBy = new ArrayList<>();

    private String fixerName;
    private String fixerEmail;
    private String fixerBadgeId;
    private String fixerNotes;

    private int allowanceAmount;
    private String allowanceStatus;
    private String allowanceRateBasis;
    private String allowanceCreditRef;

    private String aiProofSummary;
    private double aiProofConfidence;
    private boolean aiProofVerified;

    private String rawCommentsJson = "[]";
    private String rawAcksJson = "[]";
    private String rawAuditJson = "[]";

    public CivicReport() {}

    public static CivicReport createNew(String userId, String userEmail, String issueCategory,
                                        String severity, String title, String description,
                                        String suggestedDepartment, String imageBase64,
                                        double latitude, double longitude, String address) {
        CivicReport report = new CivicReport();
        report.reportId = UUID.randomUUID().toString();
        String uniqueHash = String.format("%05d", (int) (10000 + Math.random() * 90000));
        report.ticketNumber = "GCC-2026-CH-" + uniqueHash;
        report.userId = userId != null ? userId : "guest_user";
        report.userEmail = userEmail != null ? userEmail : "citizen@civiclens.org";
        report.issueCategory = issueCategory;
        report.severity = severity;
        report.title = title;
        report.description = description;
        report.suggestedDepartment = suggestedDepartment;
        report.imageBase64 = imageBase64;
        report.latitude = latitude;
        report.longitude = longitude;
        report.address = address != null ? address : "Coordinates: " + String.format("%.4f, %.4f", latitude, longitude);
        report.status = "FILED";
        report.upvotes = 1;
        report.timestamp = System.currentTimeMillis();
        return report;
    }

    public static CivicReport fromServerJson(JsonObject obj) {
        CivicReport r = new CivicReport();
        r.reportId = getStr(obj, "id", UUID.randomUUID().toString());
        r.ticketNumber = r.reportId;
        r.userEmail = getStr(obj, "userEmail", "citizen@civiclens.org");
        r.title = getStr(obj, "title", "Civic Issue");
        r.issueCategory = getStr(obj, "categoryName", getStr(obj, "category", "Potholes"));
        r.severity = getStr(obj, "severity", "HIGH").toUpperCase();
        r.description = getStr(obj, "description", "");
        r.suggestedDepartment = getStr(obj, "department", "Greater Chennai Corporation (GCC)");
        r.address = getStr(obj, "address", "Chennai, India");
        r.imageUrl = getStr(obj, "img", getStr(obj, "photoUrl", ""));
        r.afterImgUrl = getStr(obj, "afterImg", "");
        r.latitude = getDouble(obj, "latitude", getDouble(obj, "lat", 13.0827));
        r.longitude = getDouble(obj, "longitude", getDouble(obj, "lng", 80.2707));
        r.status = getStr(obj, "status", "FILED").toUpperCase();
        r.timestamp = getLong(obj, "timestamp", System.currentTimeMillis());

        r.communityCleared = obj.has("communityCleared") && !obj.get("communityCleared").isJsonNull()
                && obj.get("communityCleared").getAsBoolean();
        r.lockedInHistory = obj.has("lockedInHistory") && !obj.get("lockedInHistory").isJsonNull()
                && obj.get("lockedInHistory").getAsBoolean();
        r.upvotes = obj.has("upvotes") && !obj.get("upvotes").isJsonNull()
                ? obj.get("upvotes").getAsInt() : 1;

        if (obj.has("upvotedBy") && obj.get("upvotedBy").isJsonArray()) {
            JsonArray arr = obj.getAsJsonArray("upvotedBy");
            for (JsonElement e : arr) {
                if (e.isJsonPrimitive()) r.upvotedBy.add(e.getAsString());
            }
        }

        if (obj.has("fixer") && obj.get("fixer").isJsonObject()) {
            JsonObject f = obj.getAsJsonObject("fixer");
            r.fixerName = getStr(f, "name", "");
            r.fixerEmail = getStr(f, "email", "");
            r.fixerBadgeId = getStr(f, "badgeId", "");
            r.fixerNotes = getStr(f, "notes", "");
        }

        if (obj.has("fixerAllowance") && obj.get("fixerAllowance").isJsonObject()) {
            JsonObject al = obj.getAsJsonObject("fixerAllowance");
            r.allowanceAmount = al.has("amount") && !al.get("amount").isJsonNull() ? al.get("amount").getAsInt() : 0;
            r.allowanceStatus = getStr(al, "status", "");
            r.allowanceRateBasis = getStr(al, "type", "");
            r.allowanceCreditRef = getStr(al, "creditRef", "");
        }

        if (obj.has("aiProofAudit") && obj.get("aiProofAudit").isJsonObject()) {
            JsonObject au = obj.getAsJsonObject("aiProofAudit");
            r.aiProofSummary = getStr(au, "summary", "");
            r.aiProofConfidence = getDouble(au, "confidence", 0.8);
            r.aiProofVerified = !au.has("verified") || au.get("verified").getAsBoolean();
        }

        if (obj.has("comments") && obj.get("comments").isJsonArray()) {
            r.rawCommentsJson = obj.getAsJsonArray("comments").toString();
        }
        if (obj.has("clearanceAcknowledgements") && obj.get("clearanceAcknowledgements").isJsonArray()) {
            r.rawAcksJson = obj.getAsJsonArray("clearanceAcknowledgements").toString();
        }
        if (obj.has("auditTrail") && obj.get("auditTrail").isJsonArray()) {
            r.rawAuditJson = obj.getAsJsonArray("auditTrail").toString();
        }
        return r;
    }

    private static String getStr(JsonObject o, String key, String def) {
        return o.has(key) && !o.get(key).isJsonNull() ? o.get(key).getAsString() : def;
    }

    private static double getDouble(JsonObject o, String key, double def) {
        try {
            return o.has(key) && !o.get(key).isJsonNull() ? o.get(key).getAsDouble() : def;
        } catch (Exception e) {
            return def;
        }
    }

    private static long getLong(JsonObject o, String key, long def) {
        try {
            return o.has(key) && !o.get(key).isJsonNull() ? o.get(key).getAsLong() : def;
        } catch (Exception e) {
            return def;
        }
    }

    public boolean isInHistory() {
        return communityCleared || lockedInHistory;
    }

    public boolean canWithdraw() {
        if (isInHistory()) return false;
        String s = status != null ? status.toUpperCase() : "FILED";
        return "FILED".equals(s) || "VERIFICATION_NEEDED".equals(s);
    }

    public boolean canAcknowledgeClearance() {
        if (isInHistory()) return false;
        return "RESOLVED".equalsIgnoreCase(status);
    }

    // Getters and Setters
    public String getReportId() { return reportId; }
    public void setReportId(String reportId) { this.reportId = reportId; }
    public String getTicketNumber() { return ticketNumber; }
    public void setTicketNumber(String ticketNumber) { this.ticketNumber = ticketNumber; }
    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }
    public String getUserEmail() { return userEmail; }
    public void setUserEmail(String userEmail) { this.userEmail = userEmail; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getIssueCategory() { return issueCategory; }
    public void setIssueCategory(String issueCategory) { this.issueCategory = issueCategory; }
    public String getSeverity() { return severity; }
    public void setSeverity(String severity) { this.severity = severity; }
    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getSuggestedDepartment() { return suggestedDepartment; }
    public void setSuggestedDepartment(String suggestedDepartment) { this.suggestedDepartment = suggestedDepartment; }
    public String getImageBase64() { return imageBase64; }
    public void setImageBase64(String imageBase64) { this.imageBase64 = imageBase64; }
    public String getImageUrl() { return imageUrl; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }
    public String getAfterImgUrl() { return afterImgUrl; }
    public void setAfterImgUrl(String afterImgUrl) { this.afterImgUrl = afterImgUrl; }
    public double getLatitude() { return latitude; }
    public void setLatitude(double latitude) { this.latitude = latitude; }
    public double getLongitude() { return longitude; }
    public void setLongitude(double longitude) { this.longitude = longitude; }
    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public long getTimestamp() { return timestamp; }
    public void setTimestamp(long timestamp) { this.timestamp = timestamp; }
    public boolean isCommunityCleared() { return communityCleared; }
    public void setCommunityCleared(boolean communityCleared) { this.communityCleared = communityCleared; }
    public boolean isLockedInHistory() { return lockedInHistory; }
    public void setLockedInHistory(boolean lockedInHistory) { this.lockedInHistory = lockedInHistory; }
    public int getUpvotes() { return upvotes; }
    public void setUpvotes(int upvotes) { this.upvotes = upvotes; }
    public List<String> getUpvotedBy() { return upvotedBy; }
    public String getFixerName() { return fixerName; }
    public String getFixerEmail() { return fixerEmail; }
    public String getFixerBadgeId() { return fixerBadgeId; }
    public String getFixerNotes() { return fixerNotes; }
    public int getAllowanceAmount() { return allowanceAmount; }
    public String getAllowanceStatus() { return allowanceStatus; }
    public String getAllowanceRateBasis() { return allowanceRateBasis; }
    public String getAllowanceCreditRef() { return allowanceCreditRef; }
    public String getAiProofSummary() { return aiProofSummary; }
    public double getAiProofConfidence() { return aiProofConfidence; }
    public boolean isAiProofVerified() { return aiProofVerified; }
    public String getRawCommentsJson() { return rawCommentsJson; }
    public String getRawAcksJson() { return rawAcksJson; }
    public String getRawAuditJson() { return rawAuditJson; }
}
