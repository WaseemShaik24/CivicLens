package com.waseem.civiclens.ui.main;

import android.content.Context;
import android.graphics.Bitmap;
import android.text.format.DateUtils;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;

import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.recyclerview.widget.RecyclerView;

import com.bumptech.glide.Glide;
import com.waseem.civiclens.R;
import com.waseem.civiclens.databinding.ItemCivicReportBinding;
import com.waseem.civiclens.models.CivicReport;
import com.waseem.civiclens.utils.Constants;
import com.waseem.civiclens.utils.ImageUtils;

import java.util.ArrayList;
import java.util.List;

public class ReportAdapter extends RecyclerView.Adapter<ReportAdapter.ReportViewHolder> {

    private List<CivicReport> reports = new ArrayList<>();
    private final OnReportClickListener clickListener;
    private OnCardActionListener actionListener;

    public interface OnReportClickListener {
        void onReportClick(CivicReport report);
    }

    public interface OnCardActionListener {
        void onUpvote(CivicReport report);
        void onAcknowledge(CivicReport report);
    }

    public ReportAdapter(OnReportClickListener clickListener) {
        this.clickListener = clickListener;
    }

    public ReportAdapter(Context ignored, List<CivicReport> initialReports, OnReportClickListener clickListener) {
        this.reports = initialReports != null ? initialReports : new ArrayList<>();
        this.clickListener = clickListener;
    }

    public void setActionListener(OnCardActionListener listener) {
        this.actionListener = listener;
    }

    public void setReports(List<CivicReport> newReports) {
        this.reports = newReports != null ? newReports : new ArrayList<>();
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public ReportViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        ItemCivicReportBinding binding = ItemCivicReportBinding.inflate(
                LayoutInflater.from(parent.getContext()), parent, false
        );
        return new ReportViewHolder(binding);
    }

    @Override
    public void onBindViewHolder(@NonNull ReportViewHolder holder, int position) {
        holder.bind(reports.get(position));
    }

    @Override
    public int getItemCount() {
        return reports.size();
    }

    class ReportViewHolder extends RecyclerView.ViewHolder {
        private final ItemCivicReportBinding binding;

        public ReportViewHolder(ItemCivicReportBinding binding) {
            super(binding.getRoot());
            this.binding = binding;
        }

        public void bind(CivicReport report) {
            binding.tvTitle.setText(report.getTitle());
            binding.tvCategory.setText(report.getIssueCategory());
            binding.tvAddress.setText(report.getAddress());
            binding.tvTicketNumber.setText("TICKET #" + report.getTicketNumber());

            String severity = report.getSeverity() != null ? report.getSeverity().toUpperCase() : "MEDIUM";
            binding.tvSeverityBadge.setText(severity + " SEVERITY");
            if (severity.contains("CRITICAL")) {
                binding.tvSeverityBadge.setBackgroundColor(ContextCompat.getColor(itemView.getContext(), R.color.severity_critical));
            } else if (severity.contains("HIGH")) {
                binding.tvSeverityBadge.setBackgroundColor(ContextCompat.getColor(itemView.getContext(), R.color.severity_high));
            } else if (severity.contains("LOW")) {
                binding.tvSeverityBadge.setBackgroundColor(ContextCompat.getColor(itemView.getContext(), R.color.severity_low));
            } else {
                binding.tvSeverityBadge.setBackgroundColor(ContextCompat.getColor(itemView.getContext(), R.color.severity_medium));
            }

            String status = report.isInHistory() ? "CLEARED (HISTORY)" : (report.getStatus() != null ? report.getStatus() : "FILED");
            binding.tvStatusBadge.setText("STAGE: " + status);

            CharSequence timeAgo = DateUtils.getRelativeTimeSpanString(
                    report.getTimestamp(), System.currentTimeMillis(), DateUtils.MINUTE_IN_MILLIS
            );
            binding.tvDate.setText(timeAgo);

            String imgUrl = report.getImageUrl();
            if (imgUrl != null && !imgUrl.isEmpty() && !imgUrl.startsWith("data:")) {
                String fullUrl = imgUrl.startsWith("http") ? imgUrl : Constants.getBaseUrl(itemView.getContext()) + imgUrl;
                Glide.with(itemView.getContext())
                        .load(fullUrl)
                        .placeholder(android.R.drawable.ic_menu_gallery)
                        .error(android.R.drawable.ic_menu_gallery)
                        .into(binding.ivReportImage);
            } else if (report.getImageBase64() != null && !report.getImageBase64().isEmpty()) {
                Bitmap bitmap = ImageUtils.base64ToBitmap(report.getImageBase64());
                if (bitmap != null) {
                    binding.ivReportImage.setImageBitmap(bitmap);
                } else {
                    binding.ivReportImage.setImageResource(android.R.drawable.ic_menu_gallery);
                }
            } else {
                binding.ivReportImage.setImageResource(android.R.drawable.ic_menu_gallery);
            }

            if (report.isInHistory() || actionListener == null) {
                binding.llCardQuickActions.setVisibility(View.GONE);
            } else {
                binding.llCardQuickActions.setVisibility(View.VISIBLE);
                binding.btnCardUpvote.setText("👍 " + report.getUpvotes());
                binding.btnCardUpvote.setOnClickListener(v -> actionListener.onUpvote(report));

                if (report.canAcknowledgeClearance()) {
                    binding.btnCardAck.setVisibility(View.VISIBLE);
                    binding.btnCardAck.setOnClickListener(v -> actionListener.onAcknowledge(report));
                } else {
                    binding.btnCardAck.setVisibility(View.GONE);
                }
            }

            itemView.setOnClickListener(v -> {
                if (clickListener != null) clickListener.onReportClick(report);
            });
        }
    }
}
