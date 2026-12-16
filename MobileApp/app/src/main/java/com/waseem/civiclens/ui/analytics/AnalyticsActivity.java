package com.waseem.civiclens.ui.analytics;

import android.graphics.Color;
import android.os.Bundle;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;

import com.google.android.material.card.MaterialCardView;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.waseem.civiclens.databinding.ActivityAnalyticsBinding;
import com.waseem.civiclens.network.CivicApiClient;

public class AnalyticsActivity extends AppCompatActivity {
    private ActivityAnalyticsBinding binding;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        binding = ActivityAnalyticsBinding.inflate(getLayoutInflater());
        setContentView(binding.getRoot());

        binding.toolbarAnalytics.setNavigationOnClickListener(v -> finish());
        binding.swipeAnalytics.setOnRefreshListener(this::loadAnalytics);
        loadAnalytics();
    }

    private void loadAnalytics() {
        binding.swipeAnalytics.setRefreshing(true);
        CivicApiClient.get(this, "/api/analytics", null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                binding.swipeAnalytics.setRefreshing(false);
                if (parsed == null || !parsed.isJsonObject()) return;
                JsonObject root = parsed.getAsJsonObject();

                if (root.has("transparency") && root.get("transparency").isJsonObject()) {
                    JsonObject t = root.getAsJsonObject("transparency");
                    int trust = getInt(t, "trustScore");
                    int clearedPct = getInt(t, "communityVerifiedPct");
                    int proofPct = getInt(t, "proofBackedPct");
                    int disbursed = getInt(t, "totalDisbursedInr");
                    binding.tvTransparencySummary.setText(
                            "Trust & Transparency Score: " + trust + "%\n" +
                            "Community-Verified Clearance: " + clearedPct + "%\n" +
                            "Proof-Backed Closures: " + proofPct + "%\n" +
                            "Approved Fixer Allowances: ₹" + disbursed
                    );
                }

                binding.llClustersList.removeAllViews();
                if (root.has("clusters") && root.get("clusters").isJsonArray()) {
                    JsonArray arr = root.getAsJsonArray("clusters");
                    for (JsonElement el : arr) {
                        if (el.isJsonObject()) addClusterCard(el.getAsJsonObject());
                    }
                }

                binding.llDeptsList.removeAllViews();
                if (root.has("departments") && root.get("departments").isJsonArray()) {
                    JsonArray arr = root.getAsJsonArray("departments");
                    for (JsonElement el : arr) {
                        if (el.isJsonObject()) addDeptCard(el.getAsJsonObject());
                    }
                }
            }

            @Override
            public void onError(String errorMessage) {
                binding.swipeAnalytics.setRefreshing(false);
                Toast.makeText(AnalyticsActivity.this, errorMessage, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void addClusterCard(JsonObject c) {
        String title = getStr(c, "title", getStr(c, "category", "Cluster"));
        String risk = getStr(c, "riskLevel", "LOW");
        int riskScore = getInt(c, "riskScore");
        String insight = getStr(c, "rootCauseInsight", "");
        int count = getInt(c, "issueCount");

        addInfoCard(binding.llClustersList,
                title + "  [" + risk + " • " + riskScore + "/100]",
                count + " issue(s) • " + insight);
    }

    private void addDeptCard(JsonObject d) {
        String dept = getStr(d, "department", "GCC");
        String grade = getStr(d, "slaGrade", "B");
        String coaching = getStr(d, "coachingInsight", "");
        int total = getInt(d, "totalTickets");
        int cleared = getInt(d, "clearedCount");

        addInfoCard(binding.llDeptsList,
                dept + "  [SLA Grade: " + grade + "]",
                "Total: " + total + " • Cleared: " + cleared + "\n💡 " + coaching);
    }

    private void addInfoCard(LinearLayout parent, String title, String subtitle) {
        MaterialCardView card = new MaterialCardView(this);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = 14;
        card.setLayoutParams(lp);
        card.setRadius(20f);
        card.setCardBackgroundColor(Color.parseColor("#1E293B"));

        LinearLayout inner = new LinearLayout(this);
        inner.setOrientation(LinearLayout.VERTICAL);
        inner.setPadding(28, 22, 28, 22);

        TextView tv1 = new TextView(this);
        tv1.setText(title);
        tv1.setTextSize(14.5f);
        tv1.setTextColor(Color.parseColor("#F8FAFC"));
        tv1.setTypeface(null, android.graphics.Typeface.BOLD);

        TextView tv2 = new TextView(this);
        tv2.setText(subtitle);
        tv2.setTextSize(12.5f);
        tv2.setTextColor(Color.parseColor("#94A3B8"));

        inner.addView(tv1);
        inner.addView(tv2);
        card.addView(inner);
        parent.addView(card);
    }

    private int getInt(JsonObject o, String k) {
        return o.has(k) && !o.get(k).isJsonNull() ? o.get(k).getAsInt() : 0;
    }

    private String getStr(JsonObject o, String k, String def) {
        return o.has(k) && !o.get(k).isJsonNull() ? o.get(k).getAsString() : def;
    }
}
