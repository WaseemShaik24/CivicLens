package com.waseem.civiclens.utils;

import android.content.Context;
import android.location.Address;
import android.location.Geocoder;

import org.json.JSONArray;
import org.json.JSONObject;

import java.net.URLEncoder;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

public class LocationHelper {

    public interface AddressCallback {
        void onAddressFound(String address);
    }

    public interface SearchCallback {
        void onLocationFound(double lat, double lng, String displayAddress);
        void onSearchFailed(String error);
    }

    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(8, TimeUnit.SECONDS)
            .build();

    public static void getAddressFromCoordinates(Context context, double lat, double lng, AddressCallback callback) {
        new Thread(() -> {
            // 1. Try Android native Geocoder first
            try {
                if (Geocoder.isPresent()) {
                    Geocoder geocoder = new Geocoder(context, Locale.getDefault());
                    List<Address> addresses = geocoder.getFromLocation(lat, lng, 1);
                    if (addresses != null && !addresses.isEmpty()) {
                        Address address = addresses.get(0);
                        StringBuilder sb = new StringBuilder();
                        if (address.getMaxAddressLineIndex() >= 0) {
                            sb.append(address.getAddressLine(0));
                        } else {
                            if (address.getFeatureName() != null) sb.append(address.getFeatureName()).append(", ");
                            if (address.getThoroughfare() != null) sb.append(address.getThoroughfare()).append(", ");
                            if (address.getLocality() != null) sb.append(address.getLocality()).append(", ");
                            if (address.getAdminArea() != null) sb.append(address.getAdminArea());
                        }
                        String finalAddress = sb.toString().trim();
                        if (finalAddress.endsWith(",")) finalAddress = finalAddress.substring(0, finalAddress.length() - 1);
                        if (!finalAddress.isEmpty()) {
                            callback.onAddressFound(finalAddress);
                            return;
                        }
                    }
                }
            } catch (Exception ignored) {
            }

            // 2. Fallback to OpenStreetMap Nominatim reverse geocoding (works without Google Maps API key)
            try {
                String url = String.format(Locale.US,
                        "https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=%.6f&lon=%.6f", lat, lng);
                Request req = new Request.Builder()
                        .url(url)
                        .header("User-Agent", "CivicLens-Android/1.0")
                        .build();
                try (Response resp = HTTP.newCall(req).execute()) {
                    if (resp.isSuccessful() && resp.body() != null) {
                        JSONObject json = new JSONObject(resp.body().string());
                        String displayName = json.optString("display_name", "").trim();
                        if (!displayName.isEmpty()) {
                            callback.onAddressFound(displayName);
                            return;
                        }
                    }
                }
            } catch (Exception ignored) {
            }

            callback.onAddressFound(String.format(Locale.US, "GPS: %.5f, %.5f", lat, lng));
        }).start();
    }

    public static void searchAddress(String query, SearchCallback callback) {
        new Thread(() -> {
            try {
                String encoded = URLEncoder.encode(query.trim(), "UTF-8");
                String url = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + encoded;
                Request req = new Request.Builder()
                        .url(url)
                        .header("User-Agent", "CivicLens-Android/1.0")
                        .build();
                try (Response resp = HTTP.newCall(req).execute()) {
                    if (resp.isSuccessful() && resp.body() != null) {
                        JSONArray arr = new JSONArray(resp.body().string());
                        if (arr.length() > 0) {
                            JSONObject first = arr.getJSONObject(0);
                            double lat = Double.parseDouble(first.getString("lat"));
                            double lng = Double.parseDouble(first.getString("lon"));
                            String display = first.optString("display_name", query.trim());
                            callback.onLocationFound(lat, lng, display);
                            return;
                        }
                    }
                }
                callback.onSearchFailed("No matching location found");
            } catch (Exception e) {
                callback.onSearchFailed("Search failed: " + e.getMessage());
            }
        }).start();
    }
}
