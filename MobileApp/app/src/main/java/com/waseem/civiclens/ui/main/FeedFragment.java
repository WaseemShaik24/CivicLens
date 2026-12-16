package com.waseem.civiclens.ui.main;

import android.app.AlertDialog;
import android.content.Intent;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.EditText;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.LinearLayoutManager;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.waseem.civiclens.R;
import com.waseem.civiclens.data.CivicRepository;
import com.waseem.civiclens.data.SseEventManager;
import com.waseem.civiclens.databinding.FragmentFeedBinding;
import com.waseem.civiclens.models.CivicReport;
import com.waseem.civiclens.network.CivicApiClient;
import com.waseem.civiclens.ui.report.ComplaintDetailActivity;
import com.waseem.civiclens.utils.SessionManager;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

public class FeedFragment extends Fragment {

    private FragmentFeedBinding binding;
    private ReportAdapter adapter;
    private final List<CivicReport> allReports = new ArrayList<>();
    private SessionManager session;
    private final SseEventManager.EventListener sseListener = eventType -> {
        if (isAdded() && binding != null) loadReports();
    };

    private static final String[] STAGE_KEYS = {
            "all", "FILED", "VERIFICATION_NEEDED", "ACTIVE", "ACTION_SEEN", "RESOLVED"
    };
    private static final String[] STAGE_LABELS = {
            "All Stages", "1. Filed (Reported)", "2. Verification Needed", "3. Active", "4. Action Seen", "5. Resolved / Cleared"
    };
    private static final String[] SORT_LABELS = {
            "🕒 Most Recent", "👍 Most Upvoted", "🔥 Highest Severity"
    };

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentFeedBinding.inflate(inflater, container, false);
        return binding.getRoot();
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);
        session = new SessionManager(requireContext());

        setupRecyclerView();
        setupFiltersAndToolbar();

        binding.swipeRefresh.setOnRefreshListener(this::loadReports);
        SseEventManager.getInstance().addListener(sseListener);
        loadReports();
    }

    @Override
    public void onDestroyView() {
        SseEventManager.getInstance().removeListener(sseListener);
        super.onDestroyView();
        binding = null;
    }

    @Override
    public void onResume() {
        super.onResume();
        loadReports();
    }

    private void setupRecyclerView() {
        adapter = new ReportAdapter(report -> {
            Intent intent = new Intent(requireContext(), ComplaintDetailActivity.class);
            intent.putExtra("report_data", report);
            startActivity(intent);
        });
        adapter.setActionListener(new ReportAdapter.OnCardActionListener() {
            @Override
            public void onUpvote(CivicReport report) {
                toggleUpvote(report);
            }

            @Override
            public void onAcknowledge(CivicReport report) {
                openAckDialog(report);
            }
        });
        binding.rvReports.setLayoutManager(new LinearLayoutManager(requireContext()));
        binding.rvReports.setAdapter(adapter);
    }

    private void setupFiltersAndToolbar() {
        binding.chipGroupCategory.setOnCheckedChangeListener((group, checkedId) -> applyFilters());

        binding.etFeedSearch.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { applyFilters(); }
            @Override public void afterTextChanged(Editable s) {}
        });

        ArrayAdapter<String> stageAdapter = new ArrayAdapter<>(requireContext(),
                android.R.layout.simple_spinner_dropdown_item, STAGE_LABELS);
        binding.spFeedStage.setAdapter(stageAdapter);

        ArrayAdapter<String> sortAdapter = new ArrayAdapter<>(requireContext(),
                android.R.layout.simple_spinner_dropdown_item, SORT_LABELS);
        binding.spFeedSort.setAdapter(sortAdapter);

        AdapterView.OnItemSelectedListener listener = new AdapterView.OnItemSelectedListener() {
            @Override public void onItemSelected(AdapterView<?> parent, View view, int pos, long id) { applyFilters(); }
            @Override public void onNothingSelected(AdapterView<?> parent) {}
        };
        binding.spFeedStage.setOnItemSelectedListener(listener);
        binding.spFeedSort.setOnItemSelectedListener(listener);
    }

    public void loadReports() {
        if (binding == null) return;
        binding.swipeRefresh.setRefreshing(true);
        CivicRepository.fetchReports(requireContext(), (reports, fromOfflineCache, errorIfOffline) -> {
            if (binding == null) return;
            binding.swipeRefresh.setRefreshing(false);
            allReports.clear();
            int clearedCount = 0;
            int totalUpvotes = 0;
            for (CivicReport r : reports) {
                totalUpvotes += r.getUpvotes();
                if (r.isInHistory()) clearedCount++;
                else allReports.add(r);
            }
            binding.tvFeedOverviewStats.setText(
                    "Active: " + allReports.size() + " • Cleared: " + clearedCount + " • Upvotes: " + totalUpvotes
            );
            applyFilters();
            if (fromOfflineCache && errorIfOffline != null) {
                Toast.makeText(requireContext(), "Offline cache (read-only): " + errorIfOffline, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void applyFilters() {
        if (binding == null) return;
        int checkedChipId = binding.chipGroupCategory.getCheckedChipId();
        String catTarget = "";
        if (checkedChipId == R.id.chipManholes) catTarget = "manhole";
        else if (checkedChipId == R.id.chipPotholes) catTarget = "pothole";
        else if (checkedChipId == R.id.chipWaste) catTarget = "waste";
        else if (checkedChipId == R.id.chipLights) catTarget = "streetlight";
        else if (checkedChipId == R.id.chipLeaks) catTarget = "water";

        String query = binding.etFeedSearch.getText() != null
                ? binding.etFeedSearch.getText().toString().trim().toLowerCase() : "";
        int stagePos = binding.spFeedStage.getSelectedItemPosition();
        String stageFilter = (stagePos >= 0 && stagePos < STAGE_KEYS.length) ? STAGE_KEYS[stagePos] : "all";

        List<CivicReport> filtered = new ArrayList<>();
        for (CivicReport report : allReports) {
            if (!catTarget.isEmpty()) {
                String cat = report.getIssueCategory() != null ? report.getIssueCategory().toLowerCase() : "";
                if (!cat.contains(catTarget)) continue;
            }
            if (!"all".equals(stageFilter)) {
                String st = report.getStatus() != null ? report.getStatus().toUpperCase() : "FILED";
                if (!stageFilter.equals(st)) continue;
            }
            if (!query.isEmpty()) {
                String hay = (report.getTicketNumber() + " " + report.getTitle() + " " +
                        report.getAddress() + " " + report.getSuggestedDepartment()).toLowerCase();
                if (!hay.contains(query)) continue;
            }
            filtered.add(report);
        }

        int sortPos = binding.spFeedSort.getSelectedItemPosition();
        if (sortPos == 1) {
            Collections.sort(filtered, (a, b) -> Integer.compare(b.getUpvotes(), a.getUpvotes()));
        } else if (sortPos == 2) {
            Collections.sort(filtered, (a, b) -> Integer.compare(sevRank(b.getSeverity()), sevRank(a.getSeverity())));
        } else {
            Collections.sort(filtered, (a, b) -> Long.compare(b.getTimestamp(), a.getTimestamp()));
        }

        adapter.setReports(filtered);
        binding.tvEmptyFeed.setVisibility(filtered.isEmpty() ? View.VISIBLE : View.GONE);
    }

    private int sevRank(String sev) {
        if (sev == null) return 2;
        String s = sev.toUpperCase();
        if (s.contains("CRITICAL")) return 4;
        if (s.contains("HIGH")) return 3;
        if (s.contains("MEDIUM")) return 2;
        return 1;
    }

    private void toggleUpvote(CivicReport report) {
        JsonObject body = new JsonObject();
        body.addProperty("userEmail", session.getCitizenEmail());
        CivicApiClient.post(requireContext(), "/api/reports/" + report.getTicketNumber() + "/upvote",
                body, session.getCitizenToken(), new CivicApiClient.ApiCallback() {
                    @Override public void onSuccess(int code, String rawBody, JsonElement parsed) { loadReports(); }
                    @Override public void onError(String e) { Toast.makeText(requireContext(), e, Toast.LENGTH_SHORT).show(); }
                });
    }

    private void openAckDialog(CivicReport report) {
        EditText et = new EditText(requireContext());
        et.setText("Verified on-site: civic issue has been cleared.");
        new AlertDialog.Builder(requireContext())
                .setTitle("Verify Issue Clearance")
                .setMessage("Confirm whether " + report.getTicketNumber() + " is cleared:")
                .setView(et)
                .setNeutralButton("Still Unresolved", (d, w) -> sendAck(report, "still_present", et.getText().toString()))
                .setPositiveButton("Confirm Cleared", (d, w) -> sendAck(report, "cleared", et.getText().toString()))
                .show();
    }

    private void sendAck(CivicReport report, String verdict, String comment) {
        JsonObject body = new JsonObject();
        body.addProperty("voterEmail", session.getCitizenEmail());
        body.addProperty("voterName", session.getCitizenName());
        body.addProperty("verdict", verdict);
        body.addProperty("comment", comment);
        CivicApiClient.post(requireContext(), "/api/reports/" + report.getTicketNumber() + "/acknowledge",
                body, session.getCitizenToken(), new CivicApiClient.ApiCallback() {
                    @Override
                    public void onSuccess(int code, String rawBody, JsonElement parsed) {
                        Toast.makeText(requireContext(),
                                "cleared".equals(verdict) ? "Cleared & archived to History!" : "Disputed and reopened.",
                                Toast.LENGTH_LONG).show();
                        loadReports();
                    }
                    @Override
                    public void onError(String e) { Toast.makeText(requireContext(), e, Toast.LENGTH_LONG).show(); }
                });
    }
}
