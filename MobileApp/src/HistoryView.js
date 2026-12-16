import React, { useState } from 'react';
import { View, Text, TouchableOpacity, Image, Share, StyleSheet } from 'react-native';
import { COLORS, LIFECYCLE_STAGES, getSeverityColor } from './theme';
import { getServerUrl } from './api';

function resolveImg(raw = '') {
  if (!raw) return '';
  if (raw.startsWith('http') || raw.startsWith('data:')) return raw;
  return `${getServerUrl()}${raw}`;
}

export default function HistoryView({ historyList = [] }) {
  const [selected, setSelected] = useState(null);

  const shareLetter = async (report) => {
    try {
      await Share.share({
        title: `CivicLens Archived Ticket ${report.id}`,
        message: `${report.id} — ${report.title}\nLocation: ${report.address}\n\n${report.description || ''}`,
      });
    } catch {}
  };

  const renderDetail = (r) => {
    const al = r.fixerAllowance;
    const acks = Array.isArray(r.clearanceAcknowledgements) ? r.clearanceAcknowledgements : [];
    const lat = Number(r.latitude ?? r.lat ?? 13.0827).toFixed(4);
    const lng = Number(r.longitude ?? r.lng ?? 80.2707).toFixed(4);
    const beforeUri = resolveImg(r.img || r.beforeImg);
    const afterUri = resolveImg(r.afterImg);
    const curStageIdx = Math.max(0, LIFECYCLE_STAGES.indexOf(String(r.status || 'RESOLVED').toUpperCase()));

    return (
      <View style={styles.detailCard}>
        <View style={styles.detailHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.detailId}>{r.id}</Text>
            <Text style={styles.detailTitle}>{r.title}</Text>
          </View>
          <View style={styles.immutablePill}>
            <Text style={styles.immutableText}>🔒 IMMUTABLE HISTORY</Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
          <TouchableOpacity style={styles.actionBtn} onPress={() => shareLetter(r)}>
            <Text style={styles.actionBtnText}>📋 Share Letter</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.closeBtn} onPress={() => setSelected(null)}>
            <Text style={styles.closeBtnText}>✕ Close Details</Text>
          </TouchableOpacity>
        </View>

        {/* Metadata Grid */}
        <View style={styles.metaGrid}>
          <View style={styles.metaCell}>
            <Text style={styles.metaLbl}>CATEGORY</Text>
            <Text style={styles.metaVal}>{r.categoryName || r.issueCategory || r.category}</Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaLbl}>SEVERITY</Text>
            <Text style={[styles.metaVal, { color: getSeverityColor(r.severity) }]}>{r.severity || 'HIGH'}</Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaLbl}>DEPARTMENT</Text>
            <Text style={styles.metaVal}>{r.department || 'Municipal Corp'}</Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaLbl}>LOCATION &amp; GPS</Text>
            <Text style={styles.metaVal}>{r.address}</Text>
            <Text style={{ color: '#2DD4BF', fontSize: 10.5, marginTop: 2 }}>📍 {lat}° N, {lng}° E</Text>
          </View>
        </View>

        {/* 5-Stage Lifecycle Stepper */}
        <View style={styles.stepperRow}>
          {LIFECYCLE_STAGES.map((st, idx) => {
            const done = idx <= curStageIdx;
            return (
              <View key={st} style={[styles.stepPill, done && styles.stepPillDone]}>
                <Text style={[styles.stepText, done && { color: '#34D399' }]}>
                  {done ? '✓ ' : ''}{st.replace(/_/g, ' ')}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Before / After Proof */}
        {(beforeUri || afterUri) && (
          <View style={styles.baRow}>
            {Boolean(beforeUri) && (
              <View style={styles.baCol}>
                <Image source={{ uri: beforeUri }} style={styles.baImg} />
                <Text style={[styles.baLabel, { color: '#FCA5A5' }]}>BEFORE (Reported Issue)</Text>
              </View>
            )}
            {Boolean(afterUri) && (
              <View style={styles.baCol}>
                <Image source={{ uri: afterUri }} style={styles.baImg} />
                <Text style={[styles.baLabel, { color: '#34D399' }]}>AFTER (Clearance Proof)</Text>
              </View>
            )}
          </View>
        )}

        {/* Fixer Allowance */}
        {al && (
          <View style={styles.allowanceBox}>
            <Text style={styles.allowanceTitle}>💳 Credited Gov Tariff: ₹{al.amount} ({al.status})</Text>
            <Text style={styles.allowanceSub}>
              Fixer: {al.officerName || 'Municipal Officer'} ({al.badgeId || 'GCC'}) • {al.type || ''}
              {al.creditRef ? ` • Ref: ${al.creditRef}` : ''}
            </Text>
          </View>
        )}

        {/* Community Acknowledgements */}
        {acks.length > 0 && (
          <View style={{ marginBottom: 10 }}>
            <Text style={styles.ackHeader}>🛡️ Community Clearance Acknowledgements ({acks.length})</Text>
            {acks.map((a, i) => (
              <View key={i} style={styles.ackRow}>
                <Text style={styles.ackText}>
                  ✅ {a.voterEmail || 'Citizen'} — {a.verdict === 'cleared' ? 'Confirmed Cleared' : a.verdict}
                </Text>
              </View>
            ))}
          </View>
        )}

        {Boolean(r.description) && (
          <View style={styles.descBox}>
            <Text style={styles.metaLbl}>FORMAL COMPLAINT RECORD</Text>
            <Text style={styles.descText}>{r.description}</Text>
          </View>
        )}
      </View>
    );
  };

  return (
    <View>
      {/* Header & Count Badge */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.pageTitle}>Cleared Ticket History (Immutable Archive)</Text>
          <Text style={styles.pageSub}>
            Issues resolved by a Government Fixer and acknowledged by Citizens. Archived tickets are permanently read-only.
          </Text>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countBadgeText}>
            {historyList.length} Archived Ticket{historyList.length === 1 ? '' : 's'}
          </Text>
        </View>
      </View>

      {selected && renderDetail(selected)}

      {historyList.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={{ fontSize: 40, marginBottom: 8 }}>📚</Text>
          <Text style={styles.emptyTitle}>No Cleared Tickets in History Yet</Text>
          <Text style={styles.emptySub}>
            Once a Government Fixer resolves an issue and a Citizen acknowledges clearance, the ticket moves here as an immutable record.
          </Text>
        </View>
      ) : (
        historyList.map((r) => {
          const thumbUri = resolveImg(r.afterImg || r.img);
          const al = r.fixerAllowance;
          return (
            <TouchableOpacity key={r.id} style={styles.card} onPress={() => setSelected(r)}>
              <View style={styles.imgWrap}>
                {thumbUri ? (
                  <Image source={{ uri: thumbUri }} style={styles.cardImg} />
                ) : (
                  <View style={[styles.cardImg, { backgroundColor: COLORS.cardAlt, alignItems: 'center', justifyContent: 'center' }]}>
                    <Text style={{ color: COLORS.textMuted }}>📚 Archived Proof</Text>
                  </View>
                )}
                <View style={styles.clearedBadge}>
                  <Text style={styles.clearedBadgeText}>✓ CLEARED BY BOTH SIDES</Text>
                </View>
                <View style={styles.lockBadge}>
                  <Text style={styles.lockBadgeText}>🔒 IMMUTABLE HISTORY</Text>
                </View>
              </View>

              <Text style={styles.catLabel}>{(r.categoryName || r.issueCategory || r.category || 'CIVIC ISSUE').toUpperCase()}</Text>
              <Text style={styles.cardTitle}>{r.title}</Text>
              <Text style={styles.meta}>📍 {r.address}</Text>

              {al && (
                <View style={styles.creditPill}>
                  <Text style={styles.creditText}>
                    💳 Credited ₹{al.amount} to {al.officerName || 'Fixer'} ({al.creditRef || al.status})
                  </Text>
                </View>
              )}

              <View style={styles.cardFooter}>
                <Text style={styles.footerId}>{r.id}</Text>
                <Text style={styles.footerLock}>🔒 Read-Only Record</Text>
              </View>
            </TouchableOpacity>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 12 },
  pageTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '800' },
  pageSub: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 3, lineHeight: 16 },
  countBadge: { backgroundColor: 'rgba(16,185,129,0.14)', borderColor: 'rgba(16,185,129,0.4)', borderWidth: 1, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  countBadgeText: { color: '#34D399', fontSize: 11, fontWeight: '800' },
  emptyBox: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderStyle: 'dashed', borderRadius: 14, padding: 28, alignItems: 'center' },
  emptyTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '800', marginBottom: 6 },
  emptySub: { color: COLORS.textMuted, fontSize: 12, textAlign: 'center', lineHeight: 17 },
  card: { backgroundColor: COLORS.card, borderColor: 'rgba(52,211,153,0.38)', borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 12 },
  imgWrap: { position: 'relative', marginBottom: 10 },
  cardImg: { width: '100%', height: 160, borderRadius: 10 },
  clearedBadge: { position: 'absolute', top: 8, left: 8, backgroundColor: 'rgba(16,185,129,0.9)', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  clearedBadgeText: { color: '#FFF', fontSize: 10, fontWeight: '800' },
  lockBadge: { position: 'absolute', bottom: 8, right: 8, backgroundColor: 'rgba(15,23,42,0.88)', borderColor: 'rgba(52,211,153,0.45)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
  lockBadgeText: { color: '#34D399', fontSize: 10, fontWeight: '800' },
  catLabel: { color: '#34D399', fontSize: 11, fontWeight: '800' },
  cardTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '800', marginTop: 3 },
  meta: { color: COLORS.textMuted, fontSize: 12, marginTop: 3 },
  creditPill: { marginTop: 8, backgroundColor: 'rgba(16,185,129,0.1)', borderColor: 'rgba(16,185,129,0.3)', borderWidth: 1, borderRadius: 8, padding: 6 },
  creditText: { color: '#34D399', fontSize: 11, fontWeight: '700' },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: COLORS.border },
  footerId: { color: COLORS.accent, fontWeight: '800', fontSize: 12 },
  footerLock: { color: COLORS.textMuted, fontSize: 11.5, fontWeight: '700' },
  detailCard: { backgroundColor: '#0B1628', borderColor: 'rgba(52,211,153,0.45)', borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 14 },
  detailHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 10 },
  detailId: { color: COLORS.accent, fontSize: 12, fontWeight: '800' },
  detailTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '800', marginTop: 2 },
  immutablePill: { backgroundColor: 'rgba(16,185,129,0.18)', borderColor: 'rgba(16,185,129,0.4)', borderWidth: 1, borderRadius: 14, paddingHorizontal: 8, paddingVertical: 4 },
  immutableText: { color: '#34D399', fontSize: 10, fontWeight: '800' },
  actionBtn: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  actionBtnText: { color: COLORS.accent, fontSize: 12, fontWeight: '800' },
  closeBtn: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  closeBtnText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, backgroundColor: COLORS.cardAlt, borderRadius: 10, padding: 10, marginBottom: 10 },
  metaCell: { width: '48%' },
  metaLbl: { color: COLORS.textMuted, fontSize: 9.5, fontWeight: '800' },
  metaVal: { color: COLORS.textPrimary, fontSize: 12, fontWeight: '700', marginTop: 2 },
  stepperRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
  stepPill: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  stepPillDone: { borderColor: 'rgba(52,211,153,0.45)', backgroundColor: 'rgba(16,185,129,0.1)' },
  stepText: { color: COLORS.textMuted, fontSize: 10.5, fontWeight: '700' },
  baRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  baCol: { flex: 1 },
  baImg: { width: '100%', height: 120, borderRadius: 8 },
  baLabel: { fontSize: 10.5, fontWeight: '800', marginTop: 4, textAlign: 'center' },
  allowanceBox: { backgroundColor: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.35)', borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 10 },
  allowanceTitle: { color: '#34D399', fontSize: 12.5, fontWeight: '800' },
  allowanceSub: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  ackHeader: { color: '#34D399', fontSize: 12, fontWeight: '800', marginBottom: 6 },
  ackRow: { backgroundColor: COLORS.cardAlt, borderRadius: 8, padding: 8, marginBottom: 4 },
  ackText: { color: COLORS.textSecondary, fontSize: 11.5 },
  descBox: { backgroundColor: COLORS.cardAlt, borderRadius: 10, padding: 10 },
  descText: { color: COLORS.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 4 },
});
