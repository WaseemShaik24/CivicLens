package com.waseem.civiclens.network;

import android.os.Handler;
import android.os.Looper;

import com.waseem.civiclens.models.ClassificationResult;

public class HybridAiAnalyzer {
    private static final String TAG = "HybridAiAnalyzer";
    private final LocalAiVisionClient localAiVisionClient;
    private final Handler mainHandler;

    public interface HybridCallback {
        void onSuccess(ClassificationResult result);
        void onError(String errorMsg);
    }

    public HybridAiAnalyzer() {
        this.localAiVisionClient = new LocalAiVisionClient();
        this.mainHandler = new Handler(Looper.getMainLooper());
    }

    public void analyzeHybrid(String imageBase64, HybridCallback callback) {
        localAiVisionClient.classifyCivicIssue(imageBase64, new LocalAiVisionClient.ClassificationCallback() {
            @Override
            public void onSuccess(ClassificationResult aiResult) {
                ClassificationResult enriched = fuseWithCustomDatasetModel(aiResult);
                mainHandler.post(() -> callback.onSuccess(enriched));
            }

            @Override
            public void onError(String errorMsg) {
                // Propagate real failure without fabricating results
                mainHandler.post(() -> callback.onError("AI unavailable — please fill in manually"));
            }
        });
    }

    public void analyzeHybrid(String imageBase64, String ignoredKey, HybridCallback callback) {
        analyzeHybrid(imageBase64, callback);
    }

    private ClassificationResult fuseWithCustomDatasetModel(ClassificationResult aiResult) {
        // Use real confidence value returned from the backend
        double realConf = aiResult.getConfidenceScore();
        aiResult.setConfidenceScore(realConf);
        aiResult.setAiConfidence(realConf);
        aiResult.setEngineMode("LOCAL_AI_VISION (Gemma 3)");
        return aiResult;
    }
}
