package com.waseem.civiclens.ui.main;

import android.graphics.Color;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;

import com.google.android.material.card.MaterialCardView;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.waseem.civiclens.databinding.FragmentRankingBinding;
import com.waseem.civiclens.network.CivicApiClient;
import com.waseem.civiclens.utils.SessionManager;

import java.net.URLEncoder;

public class RankingFragment extends Fragment {
    private FragmentRankingBinding binding;

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentRankingBinding.inflate(inflater, container, false);
        return binding.getRoot();
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);
        binding.swipeRanking.setOnRefreshListener(this::loadLeaderboard);
        loadLeaderboard();
    }

    private void loadLeaderboard() {
        binding.swipeRanking.setRefreshing(true);
        String email = new SessionManager(requireContext()).getCitizenEmail();
        String q = "";
        try {
            q = "?email=" + URLEncoder.encode(email, "UTF-8");
        } catch (Exception ignored) {}

        CivicApiClient.get(requireContext(), "/api/community/leaderboard" + q, null, new CivicApiClient.ApiCallback() {
            @Override
            public void onSuccess(int code, String rawBody, JsonElement parsed) {
                if (binding == null) return;
                binding.swipeRanking.setRefreshing(false);
                if (parsed == null || !parsed.isJsonObject()) return;
                JsonObject root = parsed.getAsJsonObject();

                int total = root.has("totalMembers") ? root.get("totalMembers").getAsInt() : 0;
                if (root.has("currentUser") && root.get("currentUser").isJsonObject()) {
                    JsonObject me = root.getAsJsonObject("currentUser");
                    int place = me.get("place").getAsInt();
                    int pts = me.get("points").getAsInt();
                    String tier = me.get("tier").getAsString();
                    String icon = me.get("tierIcon").getAsString();
                    int toNext = me.has("pointsToNext") ? me.get("pointsToNext").getAsInt() : 0;
                    String nextTier = me.has("nextTier") && !me.get("nextTier").isJsonNull() ? me.get("nextTier").getAsString() : null;
                    binding.tvMyRankHeadline.setText("#" + place + " of " + total + " • " + icon + " " + tier + " (" + pts + " pts)");
                    binding.tvMyRankSub.setText(nextTier != null ? (toNext + " pts needed for " + nextTier) : "Top Civic Tier Reached!");
                } else {
                    binding.tvMyRankHeadline.setText(total + " Active Community Citizens");
                }

                binding.llLeaderboardRows.removeAllViews();
                if (root.has("members") && root.get("members").isJsonArray()) {
                    JsonArray arr = root.getAsJsonArray("members");
                    for (JsonElement el : arr) {
                        if (el.isJsonObject()) {
                            addMemberCard(el.getAsJsonObject());
                        }
                    }
                }
            }

            @Override
            public void onError(String errorMessage) {
                if (binding == null) return;
                binding.swipeRanking.setRefreshing(false);
                Toast.makeText(requireContext(), errorMessage, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void addMemberCard(JsonObject m) {
        int place = m.get("place").getAsInt();
        String name = m.get("name").getAsString();
        String tierIcon = m.get("tierIcon").getAsString();
        String tier = m.get("tier").getAsString();
        String ward = m.get("wardZone").getAsString();
        int pts = m.get("points").getAsInt();
        int filed = m.get("reported").getAsInt();
        int cleared = m.get("cleared").getAsInt();
        boolean isMe = m.has("isCurrentUser") && m.get("isCurrentUser").getAsBoolean();

        MaterialCardView card = new MaterialCardView(requireContext());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.bottomMargin = 16;
        card.setLayoutParams(lp);
        card.setRadius(24f);
        card.setCardElevation(isMe ? 6f : 2f);
        card.setCardBackgroundColor(isMe ? Color.parseColor("#1E3A5F") : Color.parseColor("#1E293B"));

        LinearLayout inner = new LinearLayout(requireContext());
        inner.setOrientation(LinearLayout.VERTICAL);
        inner.setPadding(32, 24, 32, 24);

        String medal = place == 1 ? "🥇 #1" : (place == 2 ? "🥈 #2" : (place == 3 ? "🥉 #3" : "#" + place));
        TextView tvTitle = new TextView(requireContext());
        tvTitle.setText(medal + "  " + name + (isMe ? " (YOU)" : "") + "  —  " + pts + " pts");
        tvTitle.setTextSize(15f);
        tvTitle.setTextColor(Color.parseColor("#F8FAFC"));
        tvTitle.setTypeface(null, android.graphics.Typeface.BOLD);

        TextView tvSub = new TextView(requireContext());
        tvSub.setText(tierIcon + " " + tier + " • 📍 " + ward + " • " + filed + " filed • " + cleared + " cleared");
        tvSub.setTextSize(12.5f);
        tvSub.setTextColor(Color.parseColor("#94A3B8"));

        inner.addView(tvTitle);
        inner.addView(tvSub);
        card.addView(inner);
        binding.llLeaderboardRows.addView(card);
    }

    @Override
    public void onDestroyView() {
        super.onDestroyView();
        binding = null;
    }
}
