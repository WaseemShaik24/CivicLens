import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { COLORS } from './theme';

function riskColor(level = '') {
  const l = String(level).toUpperCase();
  if (l === 'HIGH') return '#EF4444';
  if (l === 'MEDIUM') return '#F59E0B';
  return '#10B981';
}

export default function AnalyticsView({ analytics }) {
  const t = analytics?.transparency || {};
  const clusters = Array.isArray(analytics?.clusters) ? analytics.clusters : [];
  const depts = Array.isArray(analytics?.departmentCoaching)
    ? analytics.departmentCoaching
    : Array.isArray(analytics?.departments)
    ? analytics.departments
    : [];

  return (
    <View>
      {/* 4 KPI Cards (2x2 Grid matching WebApp) */}
      <View style={styles.kpiGrid}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>TRUST &amp; TRANSPARENCY SCORE</Text>
          <Text style={[styles.kpiVal, { color: COLORS.accent }]}>{t.trustScore ?? 0}%</Text>
          <Text style={styles.kpiSub}>Composite public accountability index</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>COMMUNITY-VERIFIED CLEARANCE</Text>
          <Text style={[styles.kpiVal, { color: '#34D399' }]}>{t.communityAckRate ?? 0}%</Text>
          <Text style={styles.kpiSub}>
            {t.communityClearedCount ?? 0} of {t.resolvedCount ?? 0} resolved tickets acked
          </Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>PROOF-BACKED CLOSURES</Text>
          <Text style={[styles.kpiVal, { color: '#C084FC' }]}>{t.proofBackedRate ?? 0}%</Text>
          <Text style={styles.kpiSub}>Before/After evidence attached</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>CREDITED FIXER ALLOWANCES</Text>
          <Text style={[styles.kpiVal, { color: COLORS.warning }]}>
            ₹{Number(t.totalAllowancesDisbursed ?? 0).toLocaleString()}
          </Text>
          <Text style={styles.kpiSub}>₹{Number(t.totalAllowancesPending ?? 0).toLocaleString()} pending citizen ack</Text>
        </View>
      </View>

      {/* Root-Cause Clustering & Risk Zone Forecast */}
      <View style={styles.sectionBox}>
        <Text style={styles.sectionTitle}>🧩 Root-Cause Clustering &amp; Risk Zone Forecast</Text>
        <Text style={styles.sectionSub}>Groups spatially proximate complaints (≤ 1.8 km) to expose systemic failures</Text>

        {clusters.length === 0 ? (
          <Text style={styles.emptyText}>No active clusters detected yet.</Text>
        ) : (
          clusters.map((c, idx) => {
            const rc = riskColor(c.riskLevel);
            return (
              <View key={c.clusterId || idx} style={styles.clusterCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.clusterId}>{c.clusterId}</Text>
                  <View style={[styles.riskPill, { borderColor: rc }]}>
                    <Text style={[styles.riskText, { color: rc }]}>
                      {c.riskLevel} RISK ({c.riskScore}/100)
                    </Text>
                  </View>
                </View>
                <Text style={styles.clusterTitle}>
                  {c.categoryLabel || c.category} — {c.areaLabel}
                </Text>
                <Text style={styles.clusterDesc}>{c.rootCauseHypothesis}</Text>
                <Text style={styles.clusterMeta}>
                  Issues in cluster: {c.count} ({c.unresolvedCount} open) • GPS: {c.centerLat}, {c.centerLng}
                </Text>
              </View>
            );
          })
        )}
      </View>

      {/* Department Performance & Coaching Reports */}
      <View style={styles.sectionBox}>
        <Text style={styles.sectionTitle}>🏛️ Department Performance &amp; Coaching Reports</Text>
        <Text style={styles.sectionSub}>SLA grades, community-verified clearance rate &amp; fixer disbursements</Text>

        {depts.length === 0 ? (
          <Text style={styles.emptyText}>No department metrics available yet.</Text>
        ) : (
          depts.map((d, idx) => (
            <View key={idx} style={styles.clusterCard}>
              <View style={styles.rowBetween}>
                <Text style={[styles.clusterTitle, { flex: 1, marginRight: 8 }]}>{d.department}</Text>
                <View style={styles.slaPill}>
                  <Text style={styles.slaText}>SLA Grade: {d.slaGrade || 'A'}</Text>
                </View>
              </View>
              <Text style={styles.clusterMeta}>
                Total: {d.total ?? 0} • Open: {d.open ?? 0} • Action Seen: {d.actionSeen ?? 0} • Cleared: {d.resolved ?? d.cleared ?? 0}
              </Text>
              {(d.coachingAdvice || d.coachingInsight) ? (
                <View style={styles.insightBox}>
                  <Text style={styles.insightText}>💡 Coaching Insight: {d.coachingAdvice || d.coachingInsight}</Text>
                </View>
              ) : null}
            </View>
          ))
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  kpiCard: { width: '48%', backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 12 },
  kpiLabel: { color: COLORS.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  kpiVal: { fontSize: 24, fontWeight: '800', marginVertical: 4 },
  kpiSub: { color: COLORS.textMuted, fontSize: 11 },
  sectionBox: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 14 },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '800' },
  sectionSub: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2, marginBottom: 12 },
  emptyText: { color: COLORS.textMuted, fontSize: 13 },
  clusterCard: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  clusterId: { color: COLORS.accent, fontSize: 11, fontWeight: '800' },
  riskPill: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 },
  riskText: { fontSize: 10.5, fontWeight: '800' },
  clusterTitle: { color: COLORS.textPrimary, fontSize: 14.5, fontWeight: '800', marginBottom: 4 },
  clusterDesc: { color: COLORS.textSecondary, fontSize: 12.5, lineHeight: 18 },
  clusterMeta: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 6 },
  slaPill: { backgroundColor: '#0E2A47', borderColor: COLORS.accent, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  slaText: { color: COLORS.accent, fontSize: 11, fontWeight: '800' },
  insightBox: { backgroundColor: '#0F223A', borderColor: '#1E40AF', borderWidth: 1, borderRadius: 8, padding: 9, marginTop: 8 },
  insightText: { color: COLORS.textSecondary, fontSize: 12, lineHeight: 17 },
});
