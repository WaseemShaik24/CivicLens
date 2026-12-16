package com.waseem.civiclens.ui.main;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.core.app.ActivityCompat;
import androidx.fragment.app.Fragment;

import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.waseem.civiclens.R;
import com.waseem.civiclens.data.CivicRepository;
import com.waseem.civiclens.data.SseEventManager;
import com.waseem.civiclens.databinding.FragmentMapBinding;
import com.waseem.civiclens.models.CivicReport;
import com.waseem.civiclens.network.CivicApiClient;
import com.waseem.civiclens.ui.report.ComplaintDetailActivity;
import com.waseem.civiclens.ui.views.OsmMapView;

import java.util.ArrayList;
import java.util.List;

public class MapFragment extends Fragment {

    private FragmentMapBinding binding;
    private final List<CivicReport> activeReports = new ArrayList<>();
    private boolean heatmapEnabled = false;
    private int mapTypeIdx = 0;
    private FusedLocationProviderClient fusedLocationClient;
    private final SseEventManager.EventListener sseListener = eventType -> {
        if (isAdded() && binding != null) loadMapMarkers();
    };

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentMapBinding.inflate(inflater, container, false);
        return binding.getRoot();
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);

        fusedLocationClient = LocationServices.getFusedLocationProviderClient(requireContext());
        binding.mapView.setCenterAndZoom(13.0827, 80.2707, 12.5);
        binding.mapView.setOnMarkerClickListener(marker -> {
            if (marker.tag instanceof CivicReport) {
                Intent intent = new Intent(requireContext(), ComplaintDetailActivity.class);
                intent.putExtra("report_data", (CivicReport) marker.tag);
                startActivity(intent);
            }
        });

        binding.chipGroupMapCat.setOnCheckedChangeListener((g, id) -> renderMarkers());
        binding.btnMapMyLocation.setOnClickListener(v -> centerOnUserGps());
        binding.btnMapLayer.setText("🗺️ Streets");
        binding.btnMapLayer.setOnClickListener(v -> cycleMapLayer());
        binding.btnMapHeatmap.setOnClickListener(v -> {
            heatmapEnabled = !heatmapEnabled;
            binding.btnMapHeatmap.setText(heatmapEnabled ? "🔥 Heatmap: ON" : "🔥 Heatmap: OFF");
            renderMarkers();
        });

        SseEventManager.getInstance().addListener(sseListener);
        loadMapMarkers();
    }

    private void centerOnUserGps() {
        if (ActivityCompat.checkSelfPermission(requireContext(), Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED &&
                ActivityCompat.checkSelfPermission(requireContext(), Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 301);
            return;
        }
        fusedLocationClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
                .addOnSuccessListener(loc -> {
                    if (loc != null && binding != null) {
                        binding.mapView.setCenterAndZoom(loc.getLatitude(), loc.getLongitude(), 16.0);
                    } else if (isAdded()) {
                        Toast.makeText(requireContext(), "GPS location unavailable", Toast.LENGTH_SHORT).show();
                    }
                });
    }

    private void cycleMapLayer() {
        if (binding == null) return;
        mapTypeIdx = (mapTypeIdx + 1) % 3;
        binding.mapView.setLayerType(mapTypeIdx);
        if (mapTypeIdx == OsmMapView.LAYER_STREETS) {
            binding.btnMapLayer.setText("🗺️ Streets");
        } else if (mapTypeIdx == OsmMapView.LAYER_SATELLITE) {
            binding.btnMapLayer.setText("🛰️ Satellite");
        } else {
            binding.btnMapLayer.setText("⛰️ Terrain");
        }
    }

    private void loadMapMarkers() {
        if (!isAdded() || binding == null) return;
        CivicRepository.fetchReports(requireContext(), (reports, fromOfflineCache, errorIfOffline) -> {
            if (!isAdded() || binding == null) return;
            activeReports.clear();
            for (CivicReport r : reports) {
                if (!r.isInHistory()) activeReports.add(r);
            }
            renderMarkers();
        });
    }

    private void renderMarkers() {
        if (!isAdded() || binding == null) return;

        int checkedId = binding.chipGroupMapCat.getCheckedChipId();
        String catTarget = "";
        if (checkedId == R.id.chipMapManholes) catTarget = "manhole";
        else if (checkedId == R.id.chipMapPotholes) catTarget = "pothole";
        else if (checkedId == R.id.chipMapWaste) catTarget = "waste";
        else if (checkedId == R.id.chipMapLights) catTarget = "streetlight";
        else if (checkedId == R.id.chipMapLeaks) catTarget = "water";

        List<OsmMapView.MapMarker> markers = new ArrayList<>();
        List<double[]> coords = new ArrayList<>();

        for (CivicReport report : activeReports) {
            if (!catTarget.isEmpty()) {
                String cat = report.getIssueCategory() != null ? report.getIssueCategory().toLowerCase() : "";
                if (!cat.contains(catTarget)) continue;
            }
            if (report.getLatitude() != 0.0 || report.getLongitude() != 0.0) {
                int color = Color.parseColor("#38BDF8");
                String sev = report.getSeverity() != null ? report.getSeverity().toUpperCase() : "MEDIUM";
                if (sev.contains("CRITICAL")) color = Color.parseColor("#EF4444");
                else if (sev.contains("HIGH")) color = Color.parseColor("#F59E0B");
                else if (sev.contains("LOW")) color = Color.parseColor("#10B981");

                markers.add(new OsmMapView.MapMarker(
                        report.getLatitude(),
                        report.getLongitude(),
                        report.getTitle(),
                        report.getIssueCategory() + " • " + report.getStatus() + " • 👍 " + report.getUpvotes(),
                        color,
                        report
                ));
                coords.add(new double[]{report.getLatitude(), report.getLongitude()});
            }
        }

        binding.tvMapStats.setText("📍 " + markers.size() + (markers.size() == 1 ? " Issue Mapped" : " Issues Mapped"));
        binding.mapView.setOverlays(markers, null);

        if (!coords.isEmpty()) {
            binding.mapView.fitBounds(coords);
        } else {
            binding.mapView.setCenterAndZoom(13.0827, 80.2707, 12.5);
        }

        if (heatmapEnabled) {
            renderRiskHeatmapOverlay();
        }
    }

    private void renderRiskHeatmapOverlay() {
        CivicApiClient.get(requireContext(), "/api/analytics", null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                if (!isAdded() || binding == null || !heatmapEnabled || parsed == null || !parsed.isJsonObject()) return;
                JsonObject root = parsed.getAsJsonObject();
                if (!root.has("riskZones") || !root.get("riskZones").isJsonArray()) return;
                List<OsmMapView.MapCircle> circles = new ArrayList<>();
                for (JsonElement el : root.getAsJsonArray("riskZones")) {
                    if (!el.isJsonObject()) continue;
                    JsonObject z = el.getAsJsonObject();
                    double lat = z.get("lat").getAsDouble();
                    double lng = z.get("lng").getAsDouble();
                    double intensity = z.has("intensity") ? z.get("intensity").getAsDouble() : 0.6;
                    int fill = intensity >= 0.75
                            ? Color.argb(70, 239, 68, 68)
                            : Color.argb(60, 245, 158, 11);
                    circles.add(new OsmMapView.MapCircle(lat, lng, 400 + intensity * 400, fill));
                }
                binding.mapView.addCircles(circles);
            }

            @Override
            public void onError(String errorMessage) {}
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        if (binding != null) loadMapMarkers();
    }

    @Override
    public void onDestroyView() {
        SseEventManager.getInstance().removeListener(sseListener);
        super.onDestroyView();
        binding = null;
    }
}
