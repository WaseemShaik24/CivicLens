package com.waseem.civiclens.data;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import com.waseem.civiclens.utils.Constants;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArraySet;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;

/**
 * Connects to WebApp/Backend /api/events Server-Sent Events (SSE) stream
 * so Android Citizen & Officer screens receive real-time cross-platform updates.
 */
public class SseEventManager {

    public interface EventListener {
        void onServerEvent(String eventType);
    }

    private static final SseEventManager INSTANCE = new SseEventManager();
    private final Set<EventListener> listeners = new CopyOnWriteArraySet<>();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final OkHttpClient sseClient = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .build();

    private volatile boolean running = false;
    private Context appContext;

    private SseEventManager() {}

    public static SseEventManager getInstance() {
        return INSTANCE;
    }

    public synchronized void start(Context ctx) {
        this.appContext = ctx.getApplicationContext();
        if (running) return;
        running = true;
        executor.execute(this::listenLoop);
    }

    public synchronized void stop() {
        running = false;
    }

    public void addListener(EventListener listener) {
        if (listener != null) listeners.add(listener);
    }

    public void removeListener(EventListener listener) {
        if (listener != null) listeners.remove(listener);
    }

    private void listenLoop() {
        int backoffMs = 2000;
        while (running && appContext != null) {
            String url = Constants.getBaseUrl(appContext) + "/api/events";
            Request req = new Request.Builder()
                    .url(url)
                    .header("Accept", "text/event-stream")
                    .build();
            try (Response resp = sseClient.newCall(req).execute()) {
                if (resp.isSuccessful() && resp.body() != null) {
                    backoffMs = 2000;
                    BufferedReader reader = new BufferedReader(new InputStreamReader(resp.body().byteStream()));
                    String line;
                    String currentEvent = "message";
                    while (running && (line = reader.readLine()) != null) {
                        if (line.startsWith("event:")) {
                            currentEvent = line.substring(6).trim();
                        } else if (line.startsWith("data:")) {
                            String ev = currentEvent;
                            if (!"connected".equals(ev) && !"ping".equals(ev)) {
                                mainHandler.post(() -> {
                                    for (EventListener l : listeners) l.onServerEvent(ev);
                                });
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
            }

            if (!running) break;
            try {
                Thread.sleep(backoffMs);
            } catch (InterruptedException ignored) {
                break;
            }
            backoffMs = Math.min(20000, backoffMs * 2);
        }
        running = false;
    }
}
