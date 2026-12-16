package com.waseem.civiclens.utils;

import android.content.Context;
import android.content.SharedPreferences;

public class SessionManager {
    private static final String PREFS = "civiclens_mobile_prefs";

    private static final String KEY_CITIZEN_EMAIL = "citizen_email";
    private static final String KEY_CITIZEN_NAME = "citizen_name";
    private static final String KEY_CITIZEN_TOKEN = "citizen_token";
    private static final String KEY_CITIZEN_WARD = "citizen_ward";
    private static final String KEY_CITIZEN_PHONE = "citizen_phone";
    private static final String KEY_CITIZEN_BIO = "citizen_bio";

    private static final String KEY_FIXER_TOKEN = "fixer_token";
    private static final String KEY_FIXER_EMAIL = "fixer_email";
    private static final String KEY_FIXER_NAME = "fixer_name";
    private static final String KEY_FIXER_BADGE = "fixer_badge";
    private static final String KEY_FIXER_DEPT = "fixer_dept";

    private static final String KEY_SERVER_URL = "server_url";

    private final SharedPreferences prefs;

    public SessionManager(Context ctx) {
        this.prefs = ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    // ---- Citizen Session ----
    public void saveCitizenSession(String email, String name, String token) {
        prefs.edit()
                .putString(KEY_CITIZEN_EMAIL, email != null ? email.trim().toLowerCase() : "")
                .putString(KEY_CITIZEN_NAME, name != null ? name.trim() : "")
                .putString(KEY_CITIZEN_TOKEN, token != null ? token : "")
                .apply();
    }

    public boolean isCitizenLoggedIn() {
        String email = getCitizenEmail();
        return email != null && !email.trim().isEmpty();
    }

    public String getCitizenEmail() {
        return prefs.getString(KEY_CITIZEN_EMAIL, "");
    }

    public String getCitizenName() {
        String n = prefs.getString(KEY_CITIZEN_NAME, "");
        if (!n.isEmpty()) return n;
        String e = getCitizenEmail();
        return e.contains("@") ? e.substring(0, e.indexOf('@')) : "Citizen";
    }

    public String getCitizenToken() {
        return prefs.getString(KEY_CITIZEN_TOKEN, "");
    }

    public void updateCitizenDetails(String name, String phone, String ward, String bio) {
        prefs.edit()
                .putString(KEY_CITIZEN_NAME, name != null ? name : "")
                .putString(KEY_CITIZEN_PHONE, phone != null ? phone : "")
                .putString(KEY_CITIZEN_WARD, ward != null ? ward : "")
                .putString(KEY_CITIZEN_BIO, bio != null ? bio : "")
                .apply();
    }

    public String getCitizenPhone() { return prefs.getString(KEY_CITIZEN_PHONE, ""); }
    public String getCitizenWard() { return prefs.getString(KEY_CITIZEN_WARD, ""); }
    public String getCitizenBio() { return prefs.getString(KEY_CITIZEN_BIO, ""); }

    public void clearCitizenSession() {
        prefs.edit()
                .remove(KEY_CITIZEN_EMAIL)
                .remove(KEY_CITIZEN_NAME)
                .remove(KEY_CITIZEN_TOKEN)
                .remove(KEY_CITIZEN_PHONE)
                .remove(KEY_CITIZEN_WARD)
                .remove(KEY_CITIZEN_BIO)
                .apply();
    }

    // ---- Gov Fixer Session (strictly separate) ----
    public void saveFixerSession(String token, String email, String name, String badgeId, String dept) {
        prefs.edit()
                .putString(KEY_FIXER_TOKEN, token != null ? token : "")
                .putString(KEY_FIXER_EMAIL, email != null ? email.trim().toLowerCase() : "")
                .putString(KEY_FIXER_NAME, name != null ? name : "Municipal Officer")
                .putString(KEY_FIXER_BADGE, badgeId != null ? badgeId : "GCC-FIX-101")
                .putString(KEY_FIXER_DEPT, dept != null ? dept : "Municipal Field Operations")
                .apply();
    }

    public boolean isFixerLoggedIn() {
        String t = getFixerToken();
        return t != null && !t.isEmpty();
    }

    public String getFixerToken() { return prefs.getString(KEY_FIXER_TOKEN, ""); }
    public String getFixerEmail() { return prefs.getString(KEY_FIXER_EMAIL, ""); }
    public String getFixerName() { return prefs.getString(KEY_FIXER_NAME, "Municipal Officer"); }
    public String getFixerBadge() { return prefs.getString(KEY_FIXER_BADGE, "GCC-FIX-101"); }
    public String getFixerDept() { return prefs.getString(KEY_FIXER_DEPT, "Municipal Field Operations"); }

    public void clearFixerSession() {
        prefs.edit()
                .remove(KEY_FIXER_TOKEN)
                .remove(KEY_FIXER_EMAIL)
                .remove(KEY_FIXER_NAME)
                .remove(KEY_FIXER_BADGE)
                .remove(KEY_FIXER_DEPT)
                .apply();
    }

    // ---- Server URL Config ----
    public void setServerUrl(String url) {
        prefs.edit().putString(KEY_SERVER_URL, url != null ? url.trim() : Constants.BASE_URL).apply();
    }

    public String getServerUrl() {
        return prefs.getString(KEY_SERVER_URL, Constants.BASE_URL);
    }
}
