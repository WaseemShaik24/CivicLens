package com.waseem.civiclens.network;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.waseem.civiclens.utils.Constants;
import com.waseem.civiclens.utils.SessionManager;

import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

public class CivicApiClient {
    private static final MediaType JSON = MediaType.get("application/json; charset=utf-8");
    private static final OkHttpClient CLIENT = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build();
    private static final ExecutorService EXEC = Executors.newCachedThreadPool();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());

    public interface ApiCallback {
        void onSuccess(int code, String rawBody, JsonElement parsed);
        void onError(String errorMessage);
    }

    public static void get(Context ctx, String path, String bearerToken, ApiCallback cb) {
        Request.Builder rb = new Request.Builder().url(Constants.getBaseUrl(ctx) + path).get();
        if (bearerToken != null && !bearerToken.isEmpty()) {
            rb.header("Authorization", "Bearer " + bearerToken);
        }
        execute(ctx, rb.build(), bearerToken, cb);
    }

    public static void post(Context ctx, String path, JsonObject body, String bearerToken, ApiCallback cb) {
        RequestBody rbBody = RequestBody.create(body != null ? body.toString() : "{}", JSON);
        Request.Builder rb = new Request.Builder().url(Constants.getBaseUrl(ctx) + path).post(rbBody);
        if (bearerToken != null && !bearerToken.isEmpty()) {
            rb.header("Authorization", "Bearer " + bearerToken);
        }
        execute(ctx, rb.build(), bearerToken, cb);
    }

    public static void put(Context ctx, String path, JsonObject body, String bearerToken, ApiCallback cb) {
        RequestBody rbBody = RequestBody.create(body != null ? body.toString() : "{}", JSON);
        Request.Builder rb = new Request.Builder().url(Constants.getBaseUrl(ctx) + path).put(rbBody);
        if (bearerToken != null && !bearerToken.isEmpty()) {
            rb.header("Authorization", "Bearer " + bearerToken);
        }
        execute(ctx, rb.build(), bearerToken, cb);
    }

    public static void delete(Context ctx, String path, JsonObject body, String bearerToken, ApiCallback cb) {
        Request.Builder rb = new Request.Builder().url(Constants.getBaseUrl(ctx) + path);
        if (body != null) {
            rb.delete(RequestBody.create(body.toString(), JSON));
        } else {
            rb.delete();
        }
        if (bearerToken != null && !bearerToken.isEmpty()) {
            rb.header("Authorization", "Bearer " + bearerToken);
        }
        execute(ctx, rb.build(), bearerToken, cb);
    }

    private static void execute(Context ctx, Request req, String bearerToken, ApiCallback cb) {
        EXEC.execute(() -> {
            try (Response res = CLIENT.newCall(req).execute()) {
                String raw = res.body() != null ? res.body().string() : "{}";
                JsonElement el = null;
                try {
                    el = JsonParser.parseString(raw);
                } catch (Exception ignored) {}

                if (res.isSuccessful()) {
                    JsonElement finalEl = el;
                    int code = res.code();
                    MAIN.post(() -> { if (cb != null) cb.onSuccess(code, raw, finalEl); });
                } else {
                    if (res.code() == 401 && bearerToken != null && !bearerToken.isEmpty() && ctx != null) {
                        SessionManager sm = new SessionManager(ctx);
                        if (bearerToken.equals(sm.getFixerToken())) sm.clearFixerSession();
                        else if (bearerToken.equals(sm.getCitizenToken())) sm.clearCitizenSession();
                    }
                    String errMsg = "HTTP " + res.code();
                    if (el != null && el.isJsonObject() && el.getAsJsonObject().has("error")) {
                        errMsg = el.getAsJsonObject().get("error").getAsString();
                    }
                    String finalErr = errMsg;
                    MAIN.post(() -> { if (cb != null) cb.onError(finalErr); });
                }
            } catch (IOException e) {
                MAIN.post(() -> {
                    if (cb != null) cb.onError("Server unreachable (" + e.getMessage() + ")");
                });
            }
        });
    }
}
