package com.waseem.civiclens.ui.main;

import android.app.AlertDialog;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.LinearLayoutManager;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.waseem.civiclens.data.CivicRepository;
import com.waseem.civiclens.data.SseEventManager;
import com.waseem.civiclens.databinding.FragmentHistoryBinding;
import com.waseem.civiclens.models.CivicReport;
import com.waseem.civiclens.ui.report.ComplaintDetailActivity;

import java.util.ArrayList;
import java.util.List;

public class HistoryFragment extends Fragment {
    private FragmentHistoryBinding binding;
    private final List<CivicReport> historyList = new ArrayList<>();
    private ReportAdapter adapter;
    private final SseEventManager.EventListener sseListener = eventType -> {
        if (isAdded() && binding != null) loadHistory();
    };

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        binding = FragmentHistoryBinding.inflate(inflater, container, false);
        return binding.getRoot();
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        super.onViewCreated(view, savedInstanceState);

        adapter = new ReportAdapter(requireContext(), historyList, report -> {
            android.content.Intent intent = new android.content.Intent(requireContext(), ComplaintDetailActivity.class);
            intent.putExtra("report_data", report);
            startActivity(intent);
        });
        binding.rvHistory.setLayoutManager(new LinearLayoutManager(requireContext()));
        binding.rvHistory.setAdapter(adapter);

        binding.swipeHistory.setOnRefreshListener(this::loadHistory);
        SseEventManager.getInstance().addListener(sseListener);
        loadHistory();
    }

    private void loadHistory() {
        binding.swipeHistory.setRefreshing(true);
        CivicRepository.fetchReports(requireContext(), (reports, fromOfflineCache, errorIfOffline) -> {
            if (binding == null) return;
            binding.swipeHistory.setRefreshing(false);
            historyList.clear();
            for (CivicReport r : reports) {
                if (r.isInHistory()) historyList.add(r);
            }
            adapter.notifyDataSetChanged();
            binding.tvHistoryCount.setText(historyList.size() + " Archived Tickets (Immutable Read-Only)");
            binding.tvEmptyHistory.setVisibility(historyList.isEmpty() ? View.VISIBLE : View.GONE);
            if (fromOfflineCache && errorIfOffline != null) {
                Toast.makeText(requireContext(), "Offline cache: " + errorIfOffline, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void showReadOnlyHistoryDialog(CivicReport r) {
        StringBuilder sb = new StringBuilder();
        sb.append("Ticket: ").append(r.getTicketNumber()).append("\n");
        sb.append("Status: Cleared by Both Sides (Read-Only)\n");
        sb.append("Category: ").append(r.getIssueCategory()).append(" • ").append(r.getSeverity()).append("\n");
        sb.append("Location: ").append(r.getAddress()).append("\n");
        if (r.getAllowanceAmount() > 0) {
            sb.append("Credited Tariff: ₹").append(r.getAllowanceAmount())
              .append(" (").append(r.getAllowanceCreditRef()).append(")\n");
        }
        sb.append("\n--- Official Complaint Letter ---\n").append(r.getDescription());

        new AlertDialog.Builder(requireContext())
                .setTitle("🔒 " + r.getTitle())
                .setMessage(sb.toString())
                .setPositiveButton("Close", null)
                .show();
    }

    @Override
    public void onDestroyView() {
        SseEventManager.getInstance().removeListener(sseListener);
        super.onDestroyView();
        binding = null;
    }
}
