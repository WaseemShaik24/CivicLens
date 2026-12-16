package com.waseem.civiclens.ui.views;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.util.LruCache;
import android.view.GestureDetector;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.View;

import androidx.annotation.Nullable;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/**
 * Pure native Android Slippy-Map View rendering OpenStreetMap / Esri Satellite / OpenTopoMap
 * tiles directly on Canvas via OkHttp, requiring zero external map SDK keys.
 */
public class OsmMapView extends View {

    public static final int LAYER_STREETS = 0;
    public static final int LAYER_SATELLITE = 1;
    public static final int LAYER_TERRAIN = 2;

    public static class MapMarker {
        public final double lat;
        public final double lng;
        public final String title;
        public final String snippet;
        public final int color;
        public final Object tag;

        public MapMarker(double lat, double lng, String title, String snippet, int color, Object tag) {
            this.lat = lat;
            this.lng = lng;
            this.title = title != null ? title : "Civic Issue";
            this.snippet = snippet != null ? snippet : "";
            this.color = color;
            this.tag = tag;
        }
    }

    public static class MapCircle {
        public final double lat;
        public final double lng;
        public final double radiusMeters;
        public final int fillColor;

        public MapCircle(double lat, double lng, double radiusMeters, int fillColor) {
            this.lat = lat;
            this.lng = lng;
            this.radiusMeters = radiusMeters;
            this.fillColor = fillColor;
        }
    }

    public interface OnCameraIdleListener {
        void onCameraIdle(double lat, double lng, double zoom);
    }

    public interface OnMarkerClickListener {
        void onMarkerInfoClick(MapMarker marker);
    }

    private double centerLat = 13.0827;
    private double centerLng = 80.2707;
    private double zoom = 13.0;
    private int layerType = LAYER_STREETS;

    private final List<MapMarker> markers = new ArrayList<>();
    private final List<MapCircle> circles = new ArrayList<>();
    private MapMarker selectedMarker = null;
    private RectF selectedCalloutRect = null;

    private OnCameraIdleListener cameraIdleListener;
    private OnMarkerClickListener markerClickListener;

    private final LruCache<String, Bitmap> tileCache = new LruCache<>(140);
    private final Set<String> inFlightTiles = Collections.synchronizedSet(new HashSet<>());
    private final ExecutorService tileExecutor = Executors.newFixedThreadPool(4);
    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
            .connectTimeout(8, TimeUnit.SECONDS)
            .readTimeout(8, TimeUnit.SECONDS)
            .build();

    private final Paint bgPaint = new Paint();
    private final Paint gridPaint = new Paint();
    private final Paint tilePaint = new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint markerFillPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint markerStrokePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint circlePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint calloutBgPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint calloutBorderPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint calloutTitlePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint calloutSubPaint = new Paint(Paint.ANTI_ALIAS_FLAG);

    private final GestureDetector gestureDetector;
    private final ScaleGestureDetector scaleDetector;
    private final Runnable notifyIdleRunnable = () -> {
        if (cameraIdleListener != null) {
            cameraIdleListener.onCameraIdle(centerLat, centerLng, zoom);
        }
    };

    public OsmMapView(Context context) {
        this(context, null);
    }

    public OsmMapView(Context context, @Nullable AttributeSet attrs) {
        super(context, attrs);
        bgPaint.setColor(Color.parseColor("#0F172A"));
        gridPaint.setColor(Color.parseColor("#1E293B"));
        gridPaint.setStrokeWidth(2f);

        markerStrokePaint.setColor(Color.WHITE);
        markerStrokePaint.setStyle(Paint.Style.STROKE);
        markerStrokePaint.setStrokeWidth(5f);

        circlePaint.setStyle(Paint.Style.FILL);

        calloutBgPaint.setColor(Color.parseColor("#1E293B"));
        calloutBorderPaint.setColor(Color.parseColor("#38BDF8"));
        calloutBorderPaint.setStyle(Paint.Style.STROKE);
        calloutBorderPaint.setStrokeWidth(3f);

        calloutTitlePaint.setColor(Color.parseColor("#F8FAFC"));
        calloutTitlePaint.setTextSize(34f);
        calloutTitlePaint.setFakeBoldText(true);

        calloutSubPaint.setColor(Color.parseColor("#94A3B8"));
        calloutSubPaint.setTextSize(26f);

        gestureDetector = new GestureDetector(context, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onDown(MotionEvent e) {
                return true;
            }

            @Override
            public boolean onScroll(MotionEvent e1, MotionEvent e2, float distanceX, float distanceY) {
                panBy(distanceX, distanceY);
                return true;
            }

            @Override
            public boolean onDoubleTap(MotionEvent e) {
                setCenterAndZoom(centerLat, centerLng, Math.min(18.5, zoom + 1.0));
                scheduleIdleCallback();
                return true;
            }

            @Override
            public boolean onSingleTapConfirmed(MotionEvent e) {
                return handleTap(e.getX(), e.getY());
            }
        });

        scaleDetector = new ScaleGestureDetector(context, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            @Override
            public boolean onScale(ScaleGestureDetector detector) {
                double delta = Math.log(detector.getScaleFactor()) / Math.log(2.0);
                zoom = Math.max(3.0, Math.min(18.5, zoom + delta));
                invalidate();
                scheduleIdleCallback();
                return true;
            }
        });
    }

    public void setLayerType(int layerType) {
        this.layerType = layerType;
        invalidate();
    }

    public void setOnCameraIdleListener(OnCameraIdleListener listener) {
        this.cameraIdleListener = listener;
    }

    public void setOnMarkerClickListener(OnMarkerClickListener listener) {
        this.markerClickListener = listener;
    }

    public void setCenterAndZoom(double lat, double lng, double zoom) {
        this.centerLat = Math.max(-85.0, Math.min(85.0, lat));
        this.centerLng = lng;
        this.zoom = Math.max(3.0, Math.min(18.5, zoom));
        invalidate();
    }

    public double getCenterLat() { return centerLat; }
    public double getCenterLng() { return centerLng; }

    public void zoomBy(double delta) {
        setCenterAndZoom(centerLat, centerLng, zoom + delta);
        scheduleIdleCallback();
    }

    public void setOverlays(List<MapMarker> newMarkers, List<MapCircle> newCircles) {
        markers.clear();
        if (newMarkers != null) markers.addAll(newMarkers);
        circles.clear();
        if (newCircles != null) circles.addAll(newCircles);
        selectedMarker = null;
        selectedCalloutRect = null;
        invalidate();
    }

    public void addCircles(List<MapCircle> extraCircles) {
        if (extraCircles != null) circles.addAll(extraCircles);
        invalidate();
    }

    public void fitBounds(List<double[]> coords) {
        if (coords == null || coords.isEmpty()) return;
        if (coords.size() == 1) {
            setCenterAndZoom(coords.get(0)[0], coords.get(0)[1], 15.0);
            return;
        }
        double minLat = 90, maxLat = -90, minLng = 180, maxLng = -180;
        for (double[] c : coords) {
            minLat = Math.min(minLat, c[0]);
            maxLat = Math.max(maxLat, c[0]);
            minLng = Math.min(minLng, c[1]);
            maxLng = Math.max(maxLng, c[1]);
        }
        double midLat = (minLat + maxLat) / 2.0;
        double midLng = (minLng + maxLng) / 2.0;
        double span = Math.max(maxLat - minLat, maxLng - minLng);
        double targetZoom = 14.0;
        if (span > 0.5) targetZoom = 9.5;
        else if (span > 0.2) targetZoom = 11.0;
        else if (span > 0.08) targetZoom = 12.2;
        else if (span > 0.03) targetZoom = 13.4;
        setCenterAndZoom(midLat, midLng, targetZoom);
    }

    private void panBy(float dx, float dy) {
        double worldPx = 256.0 * Math.pow(2.0, zoom);
        double cx = lngToWorldX(centerLng, worldPx) + dx;
        double cy = latToWorldY(centerLat, worldPx) + dy;
        centerLng = worldXToLng(cx, worldPx);
        centerLat = Math.max(-85.0, Math.min(85.0, worldYToLat(cy, worldPx)));
        invalidate();
        scheduleIdleCallback();
    }

    private void scheduleIdleCallback() {
        removeCallbacks(notifyIdleRunnable);
        postDelayed(notifyIdleRunnable, 400);
    }

    private boolean handleTap(float tapX, float tapY) {
        if (selectedMarker != null && selectedCalloutRect != null && selectedCalloutRect.contains(tapX, tapY)) {
            if (markerClickListener != null) markerClickListener.onMarkerInfoClick(selectedMarker);
            return true;
        }

        double worldPx = 256.0 * Math.pow(2.0, zoom);
        double centerX = lngToWorldX(centerLng, worldPx);
        double centerY = latToWorldY(centerLat, worldPx);
        float halfW = getWidth() / 2f;
        float halfH = getHeight() / 2f;

        MapMarker hit = null;
        float bestDist = 64f;
        for (MapMarker m : markers) {
            float sx = (float) (lngToWorldX(m.lng, worldPx) - centerX + halfW);
            float sy = (float) (latToWorldY(m.lat, worldPx) - centerY + halfH);
            float dist = (float) Math.hypot(tapX - sx, tapY - sy);
            if (dist < bestDist) {
                bestDist = dist;
                hit = m;
            }
        }

        if (hit != null) {
            if (hit == selectedMarker && markerClickListener != null) {
                markerClickListener.onMarkerInfoClick(hit);
            } else {
                selectedMarker = hit;
                invalidate();
            }
            return true;
        }

        if (selectedMarker != null) {
            selectedMarker = null;
            selectedCalloutRect = null;
            invalidate();
        }
        return false;
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        boolean s = scaleDetector.onTouchEvent(event);
        boolean g = gestureDetector.onTouchEvent(event);
        return s || g || super.onTouchEvent(event);
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        int w = getWidth();
        int h = getHeight();
        canvas.drawRect(0, 0, w, h, bgPaint);

        int tileZ = Math.max(2, Math.min(18, (int) Math.floor(zoom)));
        double scaleFactor = Math.pow(2.0, zoom - tileZ);
        double tileDrawSize = 256.0 * scaleFactor;
        int maxTiles = 1 << tileZ;
        double tileWorldPx = 256.0 * maxTiles;

        double centerTileWorldX = lngToWorldX(centerLng, tileWorldPx);
        double centerTileWorldY = latToWorldY(centerLat, tileWorldPx);

        double viewLeftWorld = centerTileWorldX - (w / 2.0) / scaleFactor;
        double viewTopWorld = centerTileWorldY - (h / 2.0) / scaleFactor;
        double viewRightWorld = centerTileWorldX + (w / 2.0) / scaleFactor;
        double viewBottomWorld = centerTileWorldY + (h / 2.0) / scaleFactor;

        int minTileX = (int) Math.floor(viewLeftWorld / 256.0);
        int maxTileX = (int) Math.floor(viewRightWorld / 256.0);
        int minTileY = Math.max(0, (int) Math.floor(viewTopWorld / 256.0));
        int maxTileY = Math.min(maxTiles - 1, (int) Math.floor(viewBottomWorld / 256.0));

        Rect srcRect = new Rect(0, 0, 256, 256);
        RectF dstRect = new RectF();

        for (int tx = minTileX; tx <= maxTileX; tx++) {
            int wrappedX = ((tx % maxTiles) + maxTiles) % maxTiles;
            for (int ty = minTileY; ty <= maxTileY; ty++) {
                float left = (float) ((tx * 256.0 - viewLeftWorld) * scaleFactor);
                float top = (float) ((ty * 256.0 - viewTopWorld) * scaleFactor);
                dstRect.set(left, top, (float) (left + tileDrawSize + 1), (float) (top + tileDrawSize + 1));

                String key = layerType + "/" + tileZ + "/" + wrappedX + "/" + ty;
                Bitmap bmp = tileCache.get(key);
                if (bmp != null && !bmp.isRecycled()) {
                    canvas.drawBitmap(bmp, srcRect, dstRect, tilePaint);
                } else {
                    canvas.drawRect(dstRect, gridPaint);
                    fetchTileAsync(key, layerType, tileZ, wrappedX, ty);
                }
            }
        }

        double worldPx = 256.0 * Math.pow(2.0, zoom);
        double cx = lngToWorldX(centerLng, worldPx);
        double cy = latToWorldY(centerLat, worldPx);
        float halfW = w / 2f;
        float halfH = h / 2f;

        // Draw Risk Heatmap circles
        double metersPerPx = 156543.03392 * Math.cos(Math.toRadians(centerLat)) / Math.pow(2.0, zoom);
        for (MapCircle c : circles) {
            float sx = (float) (lngToWorldX(c.lng, worldPx) - cx + halfW);
            float sy = (float) (latToWorldY(c.lat, worldPx) - cy + halfH);
            float rPx = (float) (c.radiusMeters / Math.max(0.1, metersPerPx));
            circlePaint.setColor(c.fillColor);
            canvas.drawCircle(sx, sy, rPx, circlePaint);
        }

        // Draw Markers
        for (MapMarker m : markers) {
            float sx = (float) (lngToWorldX(m.lng, worldPx) - cx + halfW);
            float sy = (float) (latToWorldY(m.lat, worldPx) - cy + halfH);
            float radius = (m == selectedMarker) ? 24f : 18f;
            markerFillPaint.setColor(m.color);
            canvas.drawCircle(sx, sy, radius, markerFillPaint);
            canvas.drawCircle(sx, sy, radius, markerStrokePaint);
        }

        // Draw Selected Marker Info Callout
        if (selectedMarker != null) {
            float sx = (float) (lngToWorldX(selectedMarker.lng, worldPx) - cx + halfW);
            float sy = (float) (latToWorldY(selectedMarker.lat, worldPx) - cy + halfH);

            String title = selectedMarker.title.length() > 32
                    ? selectedMarker.title.substring(0, 30) + "…"
                    : selectedMarker.title;
            String sub = selectedMarker.snippet.length() > 42
                    ? selectedMarker.snippet.substring(0, 40) + "…"
                    : selectedMarker.snippet;

            float textW = Math.max(calloutTitlePaint.measureText(title), calloutSubPaint.measureText(sub));
            float boxW = Math.max(320f, textW + 48f);
            float boxH = 128f;
            float left = Math.max(16f, Math.min(w - boxW - 16f, sx - boxW / 2f));
            float top = Math.max(16f, sy - boxH - 36f);

            selectedCalloutRect = new RectF(left, top, left + boxW, top + boxH);
            canvas.drawRoundRect(selectedCalloutRect, 20f, 20f, calloutBgPaint);
            canvas.drawRoundRect(selectedCalloutRect, 20f, 20f, calloutBorderPaint);
            canvas.drawText(title, left + 22f, top + 46f, calloutTitlePaint);
            canvas.drawText(sub, left + 22f, top + 84f, calloutSubPaint);
            canvas.drawText("Tap to open docket →", left + 22f, top + 114f, calloutBorderPaint);
        }
    }

    private void fetchTileAsync(String key, int layer, int z, int x, int y) {
        if (!inFlightTiles.add(key)) return;
        tileExecutor.execute(() -> {
            try {
                String url;
                if (layer == LAYER_SATELLITE) {
                    url = String.format(Locale.US,
                            "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/%d/%d/%d",
                            z, y, x);
                } else if (layer == LAYER_TERRAIN) {
                    url = String.format(Locale.US,
                            "https://tile.opentopomap.org/%d/%d/%d.png", z, x, y);
                } else {
                    url = String.format(Locale.US,
                            "https://tile.openstreetmap.org/%d/%d/%d.png", z, x, y);
                }

                Request req = new Request.Builder()
                        .url(url)
                        .header("User-Agent", "CivicLens-Android/1.0")
                        .build();
                try (Response resp = HTTP.newCall(req).execute()) {
                    if (resp.isSuccessful() && resp.body() != null) {
                        try (InputStream is = resp.body().byteStream()) {
                            Bitmap bmp = BitmapFactory.decodeStream(is);
                            if (bmp != null) {
                                tileCache.put(key, bmp);
                                postInvalidate();
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
            } finally {
                inFlightTiles.remove(key);
            }
        });
    }

    private static double lngToWorldX(double lng, double worldPx) {
        return ((lng + 180.0) / 360.0) * worldPx;
    }

    private static double latToWorldY(double lat, double worldPx) {
        double sinLat = Math.sin(Math.toRadians(lat));
        double norm = 0.5 - Math.log((1.0 + sinLat) / (1.0 - sinLat)) / (4.0 * Math.PI);
        return norm * worldPx;
    }

    private static double worldXToLng(double x, double worldPx) {
        return (x / worldPx) * 360.0 - 180.0;
    }

    private static double worldYToLat(double y, double worldPx) {
        double n = Math.PI - 2.0 * Math.PI * (y / worldPx);
        return Math.toDegrees(Math.atan(Math.sinh(n)));
    }
}
