package com.waseem.civiclens.data;

import android.content.Context;
import android.content.SharedPreferences;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.waseem.civiclens.models.CivicReport;
import com.waseem.civiclens.network.CivicApiClient;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Centralized repository bridging UI components with CivicApiClient, SSE updates,
 * read-only offline report caching, and duplicate-mutation prevention.
 */
public class CivicRepository {

    public interface ReportsCallback {
        void onResult(List<CivicReport> reports, boolean fromOfflineCache, String errorIfOffline);
    }

    private static final String CACHE_PREFS = "civiclens_offline_cache";
    private static final String KEY_REPORTS_JSON = "cached_reports_json";
    private static final Set<String> inFlightKeys = new HashSet<>();

    public static void fetchReports(Context ctx, ReportsCallback cb) {
        CivicApiClient.get(ctx, "/api/reports", null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                if (parsed != null && parsed.isJsonArray()) {
                    ctx.getApplicationContext()
                            .getSharedPreferences(CACHE_PREFS, Context.MODE_PRIVATE)
                            .edit()
                            .putString(KEY_REPORTS_JSON, rawBody)
                            .apply();
                }
                List<CivicReport> list = parseReportsArray(parsed);
                if (cb != null) cb.onResult(list, false, null);
            }

            @Override
            public void onError(String errorMessage) {
                String cached = ctx.getApplicationContext()
                        .getSharedPreferences(CACHE_PREFS, Context.MODE_PRIVATE)
                        .getString(KEY_REPORTS_JSON, "[]");
                JsonElement el = null;
                try {
                    el = JsonParser.parseString(cached);
                } catch (Exception ignored) {}
                List<CivicReport> fallback = parseReportsArray(el);
                if (cb != null) cb.onResult(fallback, true, errorMessage);
            }
        });
    }

    public static boolean acquireMutationLock(String key) {
        synchronized (inFlightKeys) {
            if (inFlightKeys.contains(key)) return false;
            inFlightKeys.add(key);
            return true;
        }
    }

    public static void releaseMutationLock(String key) {
        synchronized (inFlightKeys) {
            inFlightKeys.remove(key);
        }
    }

    public static void postMutation(Context ctx, String lockKey, String path, JsonObject body, String token, CivicApiClient.ApiCallback cb) {
        if (!acquireMutationLock(lockKey)) return;
        CivicApiClient.post(ctx, path, body, token, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                releaseMutationLock(lockKey);
                if (cb != null) cb.onSuccess(code, rawBody, parsed);
            }

            @Override
            public void onError(String errorMessage) {
                releaseMutationLock(lockKey);
                if (cb != null) cb.onError(errorMessage);
            }
        });
    }

    private static List<CivicReport> parseReportsArray(JsonElement parsed) {
        List<CivicReport> out = new ArrayList<>();
        if (parsed != null && parsed.isJsonArray()) {
            JsonArray arr = parsed.getAsJsonArray();
            for (JsonElement el : arr) {
                if (el.isJsonObject()) {
                    out.add(CivicReport.fromServerJson(el.getAsJsonObject()));
                }
            }
        }
        return out;
    }
}
