package com.waseem.civiclens.models;

public class ClassificationResult {
    private String category;          // e.g. Open Manholes, Potholes, Waste, Streetlights, Water Leaks
    private String severity;          // LOW, MEDIUM, HIGH, CRITICAL
    private String title;             // Defect Headline
    private String description;       // Defect Description
    private String summary;           // Clear citizen summary
    private String technicalDetails;  // Engineering/inspection details
    private String formalLetter;      // Full formal municipal complaint letter
    private String suggestedDepartment;// Municipal authority to route to
    private double confidenceScore;   // 0.0 - 1.0
    private String customModelClass;  // Fine-tuned dataset model detected class
    private double customModelConfidence;
    private double aiConfidence;
    private String engineMode;        // LOCAL_AI_ENGINE

    public ClassificationResult() {
        this.engineMode = "LOCAL_AI_ENGINE";
    }

    public ClassificationResult(String category, String severity, String summary,
                                String technicalDetails, String suggestedDepartment, double confidenceScore) {
        this.category = category;
        this.severity = severity;
        this.summary = summary;
        this.title = summary;
        this.description = technicalDetails;
        this.technicalDetails = technicalDetails;
        this.suggestedDepartment = suggestedDepartment;
        this.confidenceScore = confidenceScore;
        this.aiConfidence = confidenceScore;
        this.engineMode = "LOCAL_AI_ENGINE";
    }

    public ClassificationResult(String category, String severity, String title, String description,
                                String suggestedDepartment, double confidenceScore, String engineMode) {
        this.category = category;
        this.severity = severity;
        this.title = title;
        this.description = description;
        this.summary = title;
        this.technicalDetails = description;
        this.suggestedDepartment = suggestedDepartment;
        this.confidenceScore = confidenceScore;
        this.aiConfidence = confidenceScore;
        this.engineMode = engineMode;
    }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getSeverity() { return severity; }
    public void setSeverity(String severity) { this.severity = severity; }

    public String getTitle() { return title != null ? title : summary; }
    public void setTitle(String title) { this.title = title; }

    public String getDescription() { return description != null ? description : technicalDetails; }
    public void setDescription(String description) { this.description = description; }

    public String getSummary() { return summary != null ? summary : title; }
    public void setSummary(String summary) { this.summary = summary; }

    public String getTechnicalDetails() { return technicalDetails != null ? technicalDetails : description; }
    public void setTechnicalDetails(String technicalDetails) { this.technicalDetails = technicalDetails; }

    public String getFormalLetter() {
        if (formalLetter != null && !formalLetter.trim().isEmpty()) {
            return formalLetter;
        }
        if (technicalDetails != null && !technicalDetails.trim().isEmpty()) {
            return technicalDetails;
        }
        return description != null ? description : "";
    }
    public void setFormalLetter(String formalLetter) { this.formalLetter = formalLetter; }

    public String getSuggestedDepartment() { return suggestedDepartment; }
    public void setSuggestedDepartment(String suggestedDepartment) { this.suggestedDepartment = suggestedDepartment; }

    public double getConfidenceScore() { return confidenceScore; }
    public void setConfidenceScore(double confidenceScore) { this.confidenceScore = confidenceScore; }

    public String getCustomModelClass() { return customModelClass; }
    public void setCustomModelClass(String customModelClass) { this.customModelClass = customModelClass; }

    public double getCustomModelConfidence() { return customModelConfidence; }
    public void setCustomModelConfidence(double customModelConfidence) { this.customModelConfidence = customModelConfidence; }

    public double getAiConfidence() { return aiConfidence; }
    public void setAiConfidence(double aiConfidence) { this.aiConfidence = aiConfidence; }

    public double getGeminiConfidence() { return aiConfidence; }
    public void setGeminiConfidence(double geminiConfidence) { this.aiConfidence = geminiConfidence; }

    public String getEngineMode() { return engineMode; }
    public void setEngineMode(String engineMode) { this.engineMode = engineMode; }
}
