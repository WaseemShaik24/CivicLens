import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
  Share,
  StyleSheet,
  Alert,
} from 'react-native';
import {
  COLORS,
  LIFECYCLE_STAGES,
  getSeverityColor,
  isTicketArchived,
  isTicketLockedForWithdraw,
} from './theme';
import { apiRequest, getServerUrl } from './api';

function resolveImageUri(report, ...fields) {
  for (const f of fields) {
    const val = report?.[f];
    if (!val) continue;
    const s = String(val);
    if (s.startsWith('http') || s.startsWith('data:')) return s;
    return `${getServerUrl()}${s.startsWith('/') ? '' : '/'}${s}`;
  }
  return null;
}

export default function DocketView({ activeReports = [], selectedReport, onSelectReport, user, onUpdated }) {
  const [commentText, setCommentText] = useState('');
  const [busy, setBusy] = useState(false);

  const report = (selectedReport && !isTicketArchived(selectedReport))
    ? selectedReport
    : activeReports[0] || null;

  if (!report) {
    return (
      <View style={styles.emptyCard}>
        <Text style={{ fontSize: 38, marginBottom: 8 }}>📜</Text>
        <Text style={styles.emptyTitle}>No Active Docket Selected</Text>
        <Text style={styles.emptySub}>
          No active complaints are currently open. File a new issue or open Ticket History to view cleared records.
        </Text>
      </View>
    );
  }

  const currentStage = String(report.status || 'FILED').toUpperCase();
  const stageIdx = Math.max(0, LIFECYCLE_STAGES.indexOf(currentStage));
  const isOwner = user?.email && report.userEmail && user.email.toLowerCase() === report.userEmail.toLowerCase();
  const canWithdraw = isOwner && !isTicketLockedForWithdraw(report);
  const canAcknowledge = currentStage === 'RESOLVED';

  const beforeImg = resolveImageUri(report, 'img', 'imageUrl', 'imageBase64', 'beforeImg');
  const afterImg = resolveImageUri(report, 'afterImg', 'afterImageUrl', 'afterImageBase64');
  const lat = Number(report.latitude ?? report.lat ?? 13.0827).toFixed(4);
  const lng = Number(report.longitude ?? report.lng ?? 80.2707).toFixed(4);
  const al = report.fixerAllowance;
  const acks = Array.isArray(report.clearanceAcknowledgements) ? report.clearanceAcknowledgements : [];
  const dept = report.department || 'Greater Chennai Corporation (GCC)';
  const catLabel = report.categoryName || report.issueCategory || report.category || 'Civic Infrastructure';

  const doAction = async (path, method = 'POST', body = {}) => {
    setBusy(true);
    try {
      await apiRequest(path, { method, body, token: user?.citizenToken });
      onUpdated?.();
    } catch (err) {
      Alert.alert('Action Failed', err.message);
    } finally {
      setBusy(false);
    }
  };

  const shareOfficialLetter = async () => {
    const letter = [
      `CIVICLENS — OFFICIAL MUNICIPAL COMPLAINT DOCKET`,
      `Docket ID: ${report.id}`,
      `Category: ${catLabel} | Severity: ${report.severity || 'HIGH'}`,
      `Department: ${dept}`,
      `Location: ${report.address || 'Pinned location'} (GPS: ${lat}° N, ${lng}° E)`,
      ``,
      `To: The Municipal Commissioner, ${dept}`,
      `Subject: Urgent Civic Defect Report — ${report.title}`,
      ``,
      report.description || report.title,
      ``,
      `Yours faithfully,`,
      `${user?.name || user?.email || 'Concerned Citizen'}`,
      `Tracking Docket Ticket: ${report.id}`,
    ].join('\n');
    try {
      await Share.share({ title: `Official Complaint Docket ${report.id}`, message: letter });
    } catch {}
  };

  return (
    <View>
      {/* Page Title */}
      <View style={{ marginBottom: 12 }}>
        <Text style={styles.pageTitle}>Official Municipal Complaint Docket Ticket</Text>
        <Text style={styles.pageSub}>Real-time lifecycle tracking, photographic evidence &amp; formal municipal letter</Text>
      </View>

      {/* Active Complaint Tickets Registry Bar */}
      <View style={styles.registryCard}>
        <View style={styles.registryHeader}>
          <Text style={styles.registryTitle}>📋 Active Complaint Tickets Registry</Text>
          <View style={styles.countPill}>
            <Text style={styles.countPillText}>
              {activeReports.length} Ticket{activeReports.length === 1 ? '' : 's'}
            </Text>
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
          {activeReports.map((r) => {
            const active = r.id === report.id;
            return (
              <TouchableOpacity
                key={r.id}
                style={[styles.regTicketCard, active && styles.regTicketCardActive]}
                onPress={() => onSelectReport(r)}
              >
                <Text style={styles.regTicketId}>{r.id}</Text>
                <Text style={styles.regTicketTitle} numberOfLines={1}>{r.title}</Text>
                <Text style={styles.regTicketStage}>{String(r.status || 'FILED').toUpperCase()}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Official Docket Paper Card */}
      <View style={styles.docketPaper}>
        {/* Municipal Seal Header */}
        <View style={styles.sealHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sealBrand}>CIVICLENS</Text>
            <Text style={styles.sealSub}>Municipal Infrastructure Audit &amp; Public Grievance Docket</Text>
          </View>
          <View style={styles.ticketIdBadge}>
            <Text style={styles.ticketIdText}>{report.id}</Text>
          </View>
        </View>

        <View style={styles.timestampRow}>
          <Text style={styles.timestampText}>
            📅 {report.createdAt ? new Date(report.createdAt).toLocaleString() : 'Live Docket'}
          </Text>
          {canWithdraw && (
            <TouchableOpacity
              style={styles.withdrawPill}
              disabled={busy}
              onPress={() =>
                Alert.alert('Withdraw Issue?', 'Remove this filed complaint permanently?', [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Withdraw', style: 'destructive', onPress: () => doAction(`/api/reports/${report.id}`, 'DELETE', { userEmail: user?.email }) },
                ])
              }
            >
              <Text style={styles.withdrawPillText}>🗑️ Withdraw</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* 2x2 Metadata Grid matching WebApp */}
        <View style={styles.metaGrid}>
          <View style={styles.metaCell}>
            <Text style={styles.metaLbl}>CATEGORY</Text>
            <Text style={styles.metaVal}>{catLabel}</Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaLbl}>SEVERITY</Text>
            <Text style={[styles.metaVal, { color: getSeverityColor(report.severity) }]}>
              {String(report.severity || 'HIGH').toUpperCase()} SEVERITY
            </Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaLbl}>DEPARTMENT</Text>
            <Text style={styles.metaVal}>{dept}</Text>
          </View>
          <View style={styles.metaCell}>
            <Text style={styles.metaLbl}>LOCATION &amp; GPS</Text>
            <Text style={styles.metaVal}>{report.address || 'Pinned location'}</Text>
            <Text style={styles.gpsText}>📍 GPS: {lat}° N, {lng}° E</Text>
          </View>
        </View>

        {/* Transparent Issue Lifecycle & Clearance Proof */}
        <View style={styles.lifecycleBox}>
          <View style={styles.lifecycleHeader}>
            <Text style={styles.lifecycleTitle}>Transparent Issue Lifecycle &amp; Clearance Proof</Text>
            <View style={styles.stageBadge}>
              <Text style={styles.stageBadgeText}>STAGE: {currentStage}</Text>
            </View>
          </View>

          <View style={styles.stepperRow}>
            {LIFECYCLE_STAGES.map((st, idx) => {
              const done = idx <= stageIdx;
              const current = idx === stageIdx;
              return (
                <View key={st} style={[styles.stepItem, done && styles.stepDone, current && styles.stepCurrent]}>
                  <Text style={[styles.stepText, done && { color: COLORS.textPrimary }]}>
                    {idx + 1}. {st.replace(/_/g, ' ')}
                  </Text>
                </View>
              );
            })}
          </View>

          {/* Before / After Proof Photos */}
          {(beforeImg || afterImg) && (
            <View style={styles.baRow}>
              {beforeImg && (
                <View style={styles.baCol}>
                  <Image source={{ uri: beforeImg }} style={styles.baImg} />
                  <Text style={[styles.baLabel, { color: '#FCA5A5' }]}>BEFORE (Reported Issue)</Text>
                </View>
              )}
              {afterImg && (
                <View style={styles.baCol}>
                  <Image source={{ uri: afterImg }} style={styles.baImg} />
                  <Text style={[styles.baLabel, { color: '#34D399' }]}>AFTER (Clearance Proof)</Text>
                </View>
              )}
            </View>
          )}

          {/* Fixer Allowance */}
          {al && (
            <View style={styles.allowanceBox}>
              <Text style={styles.allowanceTitle}>💰 Gov Tariff: ₹{al.amount} • {al.status}</Text>
              <Text style={styles.allowanceSub}>
                Officer: {al.officerName || 'Municipal Fixer'} {al.badgeId ? `(${al.badgeId})` : ''}
              </Text>
            </View>
          )}

          {/* Acknowledgements */}
          {acks.length > 0 && (
            <View style={{ marginTop: 8 }}>
              <Text style={styles.ackTitle}>🛡️ Community Clearance Acknowledgements ({acks.length})</Text>
              {acks.map((a, i) => (
                <Text key={i} style={styles.ackLine}>• {a.voterEmail || 'Citizen'}: {a.verdict}</Text>
              ))}
            </View>
          )}

          {/* Lifecycle Action Buttons */}
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={styles.upvoteBtn}
              disabled={busy}
              onPress={() => doAction(`/api/reports/${report.id}/upvote`, 'POST', { userEmail: user?.email })}
            >
              <Text style={styles.upvoteText}>👍 Upvote ({report.upvotes || 0})</Text>
            </TouchableOpacity>
            {canAcknowledge && (
              <TouchableOpacity
                style={styles.ackBtn}
                disabled={busy}
                onPress={() =>
                  doAction(`/api/reports/${report.id}/acknowledge-clearance`, 'POST', {
                    voterEmail: user?.email,
                    verdict: 'cleared',
                  })
                }
              >
                <Text style={styles.ackBtnText}>✅ Acknowledge Clearance</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Official Formal Complaint Letter */}
        <View style={styles.letterBox}>
          <Text style={styles.letterHeading}>FORMAL CIVIC COMPLAINT LETTER &amp; MUNICIPAL AUDIT REPORT</Text>
          <Text style={styles.letterBody}>
            {`To:\nThe Municipal Commissioner,\n${dept}\n\nSubject: Urgent Civic Infrastructure Defect — ${report.title}\n\nDear Sir/Madam,\n\n${report.description || 'Please inspect and remediate the documented civic defect at the geotagged location below.'}`}
          </Text>

          {beforeImg && (
            <View style={styles.evidenceBox}>
              <Image source={{ uri: beforeImg }} style={styles.evidenceImg} />
              <Text style={styles.evidenceCaption}>Photo Evidence</Text>
              <Text style={styles.evidenceGeo}>📍 GPS Geotag: {lat}° N, {lng}° E</Text>
            </View>
          )}

          <Text style={styles.letterBody}>
            {`Yours faithfully,\n${user?.name || user?.email || 'Concerned Citizen'}\nTracking Docket Ticket: ${report.id}`}
          </Text>
        </View>

        {/* AI Proof Audit */}
        {report.aiProofAudit && (
          <View style={styles.auditBox}>
            <Text style={styles.auditTitle}>🤖 AI Proof Audit ({report.aiProofAudit.verdict || 'VERIFIED'})</Text>
            <Text style={styles.auditText}>
              Confidence: {report.aiProofAudit.confidence ?? '--'}% — {report.aiProofAudit.reasoning || ''}
            </Text>
          </View>
        )}

        {/* Citizen & Officer Thread */}
        <View style={styles.threadBox}>
          <Text style={styles.threadTitle}>💬 Citizen &amp; Officer Thread ({(report.comments || []).length})</Text>
          {(report.comments || []).length === 0 ? (
            <Text style={styles.emptySub}>No messages yet. Add a landmark tip or reply below.</Text>
          ) : (
            (report.comments || []).map((c, idx) => (
              <View key={idx} style={styles.commentBubble}>
                <Text style={styles.commentAuthor}>
                  {c.authorName || c.author || 'Citizen'} {c.role === 'officer' ? '🛠️ Officer' : '👤'}
                </Text>
                <Text style={styles.commentBody}>{c.text || c.message}</Text>
              </View>
            ))
          )}
          <View style={styles.commentInputRow}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              value={commentText}
              onChangeText={setCommentText}
              placeholder="Add a landmark tip, update, or reply to the field officer..."
              placeholderTextColor={COLORS.textMuted}
            />
            <TouchableOpacity
              style={styles.sendBtn}
              disabled={busy || !commentText.trim()}
              onPress={async () => {
                const msg = commentText.trim();
                setCommentText('');
                await doAction(`/api/reports/${report.id}/comments`, 'POST', {
                  authorName: user?.name || user?.email || 'Citizen',
                  authorEmail: user?.email,
                  role: 'citizen',
                  message: msg,
                });
              }}
            >
              <Text style={styles.sendBtnText}>Send</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Bottom Share Official Letter Button */}
        <TouchableOpacity style={styles.shareBtn} onPress={shareOfficialLetter}>
          <Text style={styles.shareBtnText}>📄 Share / Export Official Complaint Letter</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pageTitle: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '800' },
  pageSub: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2 },
  emptyCard: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: 28, alignItems: 'center' },
  emptyTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '800', marginBottom: 6 },
  emptySub: { color: COLORS.textMuted, fontSize: 12.5, textAlign: 'center', lineHeight: 18 },
  registryCard: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 14 },
  registryHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  registryTitle: { color: COLORS.textPrimary, fontSize: 13.5, fontWeight: '800' },
  countPill: { backgroundColor: 'rgba(56,189,248,0.18)', borderColor: 'rgba(56,189,248,0.4)', borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 2 },
  countPillText: { color: COLORS.accent, fontSize: 11, fontWeight: '800' },
  regTicketCard: { width: 170, backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, padding: 10 },
  regTicketCardActive: { borderColor: COLORS.accent, backgroundColor: '#0E2A47' },
  regTicketId: { color: COLORS.accent, fontSize: 11, fontWeight: '800' },
  regTicketTitle: { color: COLORS.textPrimary, fontSize: 12.5, fontWeight: '700', marginTop: 2 },
  regTicketStage: { color: '#34D399', fontSize: 10, fontWeight: '800', marginTop: 4 },
  docketPaper: { backgroundColor: '#0B1628', borderColor: 'rgba(56,189,248,0.35)', borderWidth: 1, borderRadius: 18, padding: 14, marginBottom: 16 },
  sealHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingBottom: 10 },
  sealBrand: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '900', letterSpacing: 1 },
  sealSub: { color: COLORS.accent, fontSize: 11, fontWeight: '700', marginTop: 2 },
  ticketIdBadge: { backgroundColor: '#0284C7', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  ticketIdText: { color: '#FFF', fontSize: 11.5, fontWeight: '800' },
  timestampRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, marginBottom: 12 },
  timestampText: { color: COLORS.textMuted, fontSize: 11 },
  withdrawPill: { backgroundColor: 'rgba(239,68,68,0.18)', borderColor: 'rgba(239,68,68,0.45)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  withdrawPillText: { color: '#FCA5A5', fontSize: 11, fontWeight: '800' },
  metaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, backgroundColor: COLORS.cardAlt, borderRadius: 12, padding: 10, marginBottom: 12 },
  metaCell: { width: '48%' },
  metaLbl: { color: COLORS.textMuted, fontSize: 9.5, fontWeight: '800' },
  metaVal: { color: COLORS.textPrimary, fontSize: 12.5, fontWeight: '700', marginTop: 2 },
  gpsText: { color: '#2DD4BF', fontSize: 11, fontWeight: '700', marginTop: 2 },
  lifecycleBox: { backgroundColor: 'rgba(30,41,59,0.55)', borderColor: 'rgba(56,189,248,0.25)', borderWidth: 1, borderRadius: 14, padding: 12, marginBottom: 12 },
  lifecycleHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 },
  lifecycleTitle: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '800', flex: 1 },
  stageBadge: { backgroundColor: 'rgba(56,189,248,0.15)', borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  stageBadgeText: { color: COLORS.accent, fontSize: 10, fontWeight: '800' },
  stepperRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  stepItem: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  stepDone: { borderColor: COLORS.secondary, backgroundColor: '#0D3331' },
  stepCurrent: { borderColor: COLORS.accent, borderWidth: 1.5 },
  stepText: { color: COLORS.textMuted, fontSize: 10.5, fontWeight: '700' },
  baRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  baCol: { flex: 1 },
  baImg: { width: '100%', height: 130, borderRadius: 8 },
  baLabel: { fontSize: 10.5, fontWeight: '800', marginTop: 4, textAlign: 'center' },
  allowanceBox: { marginTop: 10, backgroundColor: 'rgba(16,185,129,0.1)', borderColor: 'rgba(16,185,129,0.35)', borderWidth: 1, borderRadius: 10, padding: 9 },
  allowanceTitle: { color: '#34D399', fontSize: 12, fontWeight: '800' },
  allowanceSub: { color: COLORS.textSecondary, fontSize: 11, marginTop: 2 },
  ackTitle: { color: '#34D399', fontSize: 11.5, fontWeight: '800', marginBottom: 4 },
  ackLine: { color: COLORS.textSecondary, fontSize: 11 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  upvoteBtn: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  upvoteText: { color: COLORS.accent, fontWeight: '800', fontSize: 12 },
  ackBtn: { backgroundColor: 'rgba(16,185,129,0.2)', borderColor: 'rgba(16,185,129,0.5)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  ackBtnText: { color: '#34D399', fontWeight: '800', fontSize: 12 },
  letterBox: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 12 },
  letterHeading: { color: COLORS.accent, fontSize: 11, fontWeight: '800', marginBottom: 8 },
  letterBody: { color: COLORS.textSecondary, fontSize: 12.5, lineHeight: 19 },
  evidenceBox: { marginVertical: 12, backgroundColor: 'rgba(30,41,59,0.5)', borderColor: 'rgba(56,189,248,0.3)', borderWidth: 1, borderStyle: 'dashed', borderRadius: 10, padding: 10, alignItems: 'center' },
  evidenceImg: { width: '100%', height: 180, borderRadius: 8 },
  evidenceCaption: { color: COLORS.accent, fontSize: 12, fontWeight: '800', marginTop: 6 },
  evidenceGeo: { color: '#2DD4BF', fontSize: 11, fontWeight: '700', marginTop: 2 },
  auditBox: { backgroundColor: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.35)', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 12 },
  auditTitle: { color: '#34D399', fontSize: 12.5, fontWeight: '800' },
  auditText: { color: COLORS.textSecondary, fontSize: 12, marginTop: 4 },
  threadBox: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 12 },
  threadTitle: { color: COLORS.textPrimary, fontSize: 13.5, fontWeight: '800', marginBottom: 8 },
  commentBubble: { backgroundColor: COLORS.cardAlt, borderRadius: 10, padding: 9, marginBottom: 6 },
  commentAuthor: { color: COLORS.accent, fontSize: 11, fontWeight: '800' },
  commentBody: { color: COLORS.textPrimary, fontSize: 12.5, marginTop: 2 },
  commentInputRow: { flexDirection: 'row', gap: 8, marginTop: 8, alignItems: 'center' },
  input: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, color: COLORS.textPrimary, paddingHorizontal: 10, paddingVertical: 8 },
  sendBtn: { backgroundColor: COLORS.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  sendBtnText: { color: '#FFF', fontWeight: '800', fontSize: 12.5 },
  shareBtn: { backgroundColor: COLORS.secondary, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  shareBtnText: { color: '#FFF', fontWeight: '800', fontSize: 13.5 },
});
