package com.waseem.civiclens.network;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.waseem.civiclens.models.ClassificationResult;
import com.waseem.civiclens.utils.Constants;

import java.io.IOException;
import java.util.concurrent.TimeUnit;

import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

/**
 * Local AI Vision Client connecting to the CivicLens backend analyze endpoint.
 */
public class LocalAiVisionClient {
    private static final String TAG = "LocalAiVisionClient";

    private final OkHttpClient client;
    private final Handler mainHandler;
    private final Context appContext;

    public interface ClassificationCallback {
        void onSuccess(ClassificationResult result);
        void onError(String errorMsg);
    }

    public LocalAiVisionClient(Context context) {
        this.appContext = context != null ? context.getApplicationContext() : null;
        this.client = new OkHttpClient.Builder()
                .connectTimeout(30, TimeUnit.SECONDS)
                .writeTimeout(60, TimeUnit.SECONDS)
                .readTimeout(90, TimeUnit.SECONDS)
                .build();
        this.mainHandler = new Handler(Looper.getMainLooper());
    }

    public LocalAiVisionClient() {
        this(null);
    }

    public void classifyCivicIssue(String imageBase64, ClassificationCallback callback) {
        if (imageBase64 == null || imageBase64.trim().isEmpty()) {
            mainHandler.post(() -> callback.onError("AI unavailable — please fill in manually"));
            return;
        }

        String requestUrl = Constants.getBaseUrl(appContext) + Constants.ANALYZE_ENDPOINT;

        try {
            JsonObject jsonPayload = new JsonObject();
            jsonPayload.addProperty("imageBase64", imageBase64);

            RequestBody body = RequestBody.create(
                    jsonPayload.toString(),
                    MediaType.parse("application/json; charset=utf-8")
            );

            Request request = new Request.Builder()
                    .url(requestUrl)
                    .post(body)
                    .build();

            client.newCall(request).enqueue(new Callback() {
                @Override
                public void onFailure(Call call, IOException e) {
                    Log.e(TAG, "Backend analyze request failed: " + e.getMessage());
                    mainHandler.post(() -> callback.onError("AI unavailable — please fill in manually"));
                }

                @Override
                public void onResponse(Call call, Response response) throws IOException {
                    if (!response.isSuccessful()) {
                        Log.e(TAG, "Backend error HTTP status: " + response.code());
                        mainHandler.post(() -> callback.onError("AI unavailable — please fill in manually"));
                        return;
                    }

                    try {
                        String bodyString = response.body() != null ? response.body().string() : "";
                        JsonObject parsedObj = JsonParser.parseString(bodyString).getAsJsonObject();

                        boolean success = parsedObj.has("success") && parsedObj.get("success").getAsBoolean();
                        String category = parsedObj.has("category") && !parsedObj.get("category").isJsonNull()
                                ? parsedObj.get("category").getAsString()
                                : "needs_review";

                        if (!success || "needs_review".equalsIgnoreCase(category)) {
                            String err = parsedObj.has("message") && !parsedObj.get("message").isJsonNull()
                                    ? parsedObj.get("message").getAsString()
                                    : "AI unavailable — please fill in manually";
                            mainHandler.post(() -> callback.onError(err));
                            return;
                        }

                        String severity = parsedObj.has("severity") && !parsedObj.get("severity").isJsonNull()
                                ? parsedObj.get("severity").getAsString()
                                : "HIGH";

                        String title = parsedObj.has("title") && !parsedObj.get("title").isJsonNull()
                                ? parsedObj.get("title").getAsString()
                                : (category + " Identified");

                        String description = parsedObj.has("description") && !parsedObj.get("description").isJsonNull()
                                ? parsedObj.get("description").getAsString()
                                : "";

                        String formalLetter = parsedObj.has("formalLetter") && !parsedObj.get("formalLetter").isJsonNull()
                                ? parsedObj.get("formalLetter").getAsString()
                                : (parsedObj.has("technicalDetails") && !parsedObj.get("technicalDetails").isJsonNull()
                                        ? parsedObj.get("technicalDetails").getAsString()
                                        : description);

                        String department = parsedObj.has("suggestedDepartment") && !parsedObj.get("suggestedDepartment").isJsonNull()
                                ? parsedObj.get("suggestedDepartment").getAsString()
                                : "";

                        double confidence = parsedObj.has("confidence") && !parsedObj.get("confidence").isJsonNull()
                                ? parsedObj.get("confidence").getAsDouble()
                                : 0.0;

                        ClassificationResult result = new ClassificationResult(
                                category,
                                severity,
                                title,
                                description,
                                department,
                                confidence,
                                "LOCAL_AI_VISION"
                        );
                        result.setFormalLetter(formalLetter);
                        result.setTechnicalDetails(formalLetter);

                        mainHandler.post(() -> callback.onSuccess(result));
                    } catch (Exception e) {
                        Log.e(TAG, "Error parsing backend response: " + e.getMessage());
                        mainHandler.post(() -> callback.onError("AI unavailable — please fill in manually"));
                    }
                }
            });

        } catch (Exception e) {
            Log.e(TAG, "Error creating backend request: " + e.getMessage());
            mainHandler.post(() -> callback.onError("AI unavailable — please fill in manually"));
        }
    }

    public void classifyCivicIssue(String imageBase64, String ignoredKey, ClassificationCallback callback) {
        classifyCivicIssue(imageBase64, callback);
    }
}
