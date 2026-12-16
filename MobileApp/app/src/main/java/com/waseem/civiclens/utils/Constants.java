package com.waseem.civiclens.utils;

import android.content.Context;

public final class Constants {
    private Constants() {}

    /**
     * Default CivicLens Backend Base URL.
     * "http://192.168.1.13:3000" maps to your host PC from physical Wi-Fi devices.
     */
    public static final String BASE_URL = "http://192.168.1.13:3000";

    public static final String ANALYZE_ENDPOINT = "/api/ai/classify-hybrid";

    public static String getBaseUrl(Context ctx) {
        if (ctx == null) return BASE_URL;
        String saved = new SessionManager(ctx).getServerUrl();
        if (saved == null || saved.trim().isEmpty()) return BASE_URL;
        return saved.trim().replaceAll("/+$", "");
    }
}
