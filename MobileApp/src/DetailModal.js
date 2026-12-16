import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  Image,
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

function resolveImageUri(report, fieldUrl, fieldBase64) {
  if (report?.[fieldBase64] && String(report[fieldBase64]).startsWith('data:')) {
    return report[fieldBase64];
  }
  const u = report?.[fieldUrl];
  if (!u) return null;
  if (String(u).startsWith('http') || String(u).startsWith('data:')) return u;
  return `${getServerUrl()}${u.startsWith('/') ? '' : '/'}${u}`;
}

export default function DetailModal({ report, user, onClose, onUpdated }) {
  const [commentText, setCommentText] = useState('');
  const [showLetter, setShowLetter] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!report) return null;

  const archived = isTicketArchived(report);
  const currentStage = String(report.status || 'FILED').toUpperCase();
  const stageIdx = Math.max(0, LIFECYCLE_STAGES.indexOf(currentStage));
  const isOwner = user?.email && report.userEmail && user.email.toLowerCase() === report.userEmail.toLowerCase();
  const canWithdraw = isOwner && !isTicketLockedForWithdraw(report);
  const canAcknowledge = !archived && currentStage === 'RESOLVED';

  const beforeImg = resolveImageUri(report, 'imageUrl', 'imageBase64');
  const afterImg = resolveImageUri(report, 'afterImageUrl', 'afterImageBase64');

  const doAction = async (path, method = 'POST', body = {}) => {
    setBusy(true);
    try {
      await apiRequest(path, { method, body, token: user?.citizenToken });
      onUpdated();
    } catch (err) {
      Alert.alert('Action Failed', err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleSendComment = async () => {
    if (!commentText.trim()) return;
    await doAction(`/api/reports/${report.id}/comments`, 'POST', {
      authorName: user?.name || user?.email || 'Citizen',
      authorEmail: user?.email,
      authorRole: 'CITIZEN',
      message: commentText.trim(),
    });
    setCommentText('');
  };

  return (
    <Modal visible={Boolean(report)} animationType="slide" onRequestClose={onClose}>
      <ScrollView style={styles.container} contentContainerStyle={{ padding: 18, paddingTop: 48, paddingBottom: 40 }}>
        <View style={styles.topBar}>
          <Text style={styles.heading}>
            {archived ? '🗂️ Cleared Ticket Record' : '📋 Complaint Docket Ticket'}
          </Text>
          <TouchableOpacity onPress={onClose}><Text style={styles.closeBtn}>✕ Close</Text></TouchableOpacity>
        </View>

        <View style={styles.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
            <Text style={[styles.badge, { color: getSeverityColor(report.severity) }]}>
              ● {report.severity || 'MEDIUM'}
            </Text>
            <Text style={styles.stageBadge}>{archived ? 'CLEARED & ARCHIVED' : currentStage}</Text>
          </View>
          <Text style={styles.title}>{report.title}</Text>
          <Text style={styles.meta}>🆔 {report.id}</Text>
          <Text style={styles.meta}>📂 {report.issueCategory || report.category}</Text>
          <Text style={styles.meta}>📍 {report.address || 'Location pinned'}</Text>

          {report.description ? (
            <>
              <TouchableOpacity onPress={() => setShowLetter(!showLetter)} style={styles.letterToggle}>
                <Text style={{ color: COLORS.accent, fontWeight: '700', fontSize: 12.5 }}>
                  {showLetter ? '📄 Hide Formal Complaint Letter ▲' : '📄 View Formal Complaint Letter ▼'}
                </Text>
              </TouchableOpacity>
              {showLetter && <Text style={styles.desc}>{report.description}</Text>}
            </>
          ) : null}

          {beforeImg ? (
            <>
              <Text style={styles.subLabel}>Before Evidence</Text>
              <Image source={{ uri: beforeImg }} style={styles.photo} />
            </>
          ) : null}

          {afterImg ? (
            <>
              <Text style={styles.subLabel}>After-Fix Proof</Text>
              <Image source={{ uri: afterImg }} style={styles.photo} />
            </>
          ) : null}

          {report.aiProofAudit ? (
            <View style={styles.auditBox}>
              <Text style={{ color: COLORS.success, fontWeight: '800', fontSize: 12 }}>
                🤖 AI Proof Audit ({Math.round((report.aiProofAudit.confidence || 0) * 100)}%)
              </Text>
              <Text style={{ color: COLORS.textSecondary, fontSize: 12.5, marginTop: 3 }}>
                {report.aiProofAudit.summary}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Lifecycle */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Transparent Issue Lifecycle</Text>
          <View style={styles.stageRow}>
            {LIFECYCLE_STAGES.map((st, idx) => (
              <View key={st} style={[styles.stagePill, (archived || idx <= stageIdx) && styles.stagePillDone]}>
                <Text style={[styles.stagePillText, (archived || idx <= stageIdx) && { color: '#FFF' }]}>
                  {idx + 1}. {st.replace('_', ' ')}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* Actions (only on active tickets; cleared tickets are read-only) */}
        {!archived && (
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.actionBtn, { backgroundColor: COLORS.primary }]}
              disabled={busy}
              onPress={() => doAction(`/api/reports/${report.id}/upvote`, 'POST', { userEmail: user?.email })}
            >
              <Text style={styles.actionText}>👍 Upvote ({report.upvotes || 0})</Text>
            </TouchableOpacity>

            {canAcknowledge && (
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: COLORS.secondary }]}
                disabled={busy}
                onPress={() => doAction(`/api/reports/${report.id}/acknowledge`, 'POST', { citizenEmail: user?.email })}
              >
                <Text style={styles.actionText}>✅ Acknowledge Clearance</Text>
              </TouchableOpacity>
            )}

            {canWithdraw && (
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: COLORS.danger }]}
                disabled={busy}
                onPress={() =>
                  Alert.alert('Withdraw Issue?', 'Remove this ticket before a Government Fixer activates it?', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Withdraw',
                      style: 'destructive',
                      onPress: () => doAction(`/api/reports/${report.id}`, 'DELETE', { userEmail: user?.email }).then(onClose),
                    },
                  ])
                }
              >
                <Text style={styles.actionText}>🗑️ Withdraw</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Comments */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>💬 Citizen & Officer Thread ({(report.comments || []).length})</Text>
          {(report.comments || []).length === 0 ? (
            <Text style={styles.meta}>No comments yet.</Text>
          ) : (
            (report.comments || []).map((c, idx) => (
              <View key={idx} style={styles.commentBox}>
                <Text style={styles.commentAuthor}>{c.authorName || 'User'} ({c.authorRole || 'CITIZEN'})</Text>
                <Text style={styles.commentBody}>{c.text}</Text>
              </View>
            ))
          )}
          {!archived && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                value={commentText}
                onChangeText={setCommentText}
                placeholder="Write a comment..."
                placeholderTextColor={COLORS.textMuted}
              />
              <TouchableOpacity style={styles.sendBtn} onPress={handleSendComment} disabled={busy}>
                <Text style={{ color: '#FFF', fontWeight: '700' }}>Send</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  heading: { color: COLORS.textPrimary, fontSize: 19, fontWeight: '800' },
  closeBtn: { color: COLORS.accent, fontWeight: '700', fontSize: 15 },
  card: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 15, marginBottom: 12 },
  badge: { fontWeight: '800', fontSize: 12 },
  stageBadge: { backgroundColor: COLORS.cardAlt, color: COLORS.accent, fontWeight: '700', fontSize: 11, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  title: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '800', marginBottom: 6 },
  meta: { color: COLORS.textMuted, fontSize: 12.5, marginBottom: 3 },
  letterToggle: { marginTop: 10, paddingVertical: 8, paddingHorizontal: 10, backgroundColor: COLORS.cardAlt, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border },
  desc: { color: COLORS.textSecondary, fontSize: 13, marginTop: 8, lineHeight: 19 },
  subLabel: { color: COLORS.accent, fontWeight: '700', fontSize: 12, marginTop: 12, marginBottom: 6 },
  photo: { width: '100%', height: 180, borderRadius: 10 },
  auditBox: { marginTop: 10, backgroundColor: COLORS.cardAlt, borderColor: COLORS.success, borderWidth: 1, borderRadius: 10, padding: 10 },
  sectionTitle: { color: COLORS.textPrimary, fontWeight: '800', fontSize: 14.5, marginBottom: 10 },
  stageRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stagePill: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  stagePillDone: { backgroundColor: COLORS.secondary, borderColor: COLORS.secondary },
  stagePillText: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  actionBtn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 11 },
  actionText: { color: '#FFF', fontWeight: '800', fontSize: 13 },
  commentBox: { backgroundColor: COLORS.cardAlt, borderRadius: 8, padding: 10, marginBottom: 6 },
  commentAuthor: { color: COLORS.accent, fontSize: 11.5, fontWeight: '700', marginBottom: 2 },
  commentBody: { color: COLORS.textPrimary, fontSize: 13 },
  input: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, color: COLORS.textPrimary, paddingHorizontal: 12, paddingVertical: 9 },
  sendBtn: { backgroundColor: COLORS.primary, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
});
