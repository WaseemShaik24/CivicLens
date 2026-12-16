import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  RefreshControl,
  Image,
  Share,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { COLORS, LIFECYCLE_STAGES, getSeverityColor, isTicketArchived } from './theme';
import { apiRequest, getServerUrl } from './api';
import FixerProfileView from './FixerProfileView';

const TABS = [
  { id: 'queue', label: '🚧 Active Queue' },
  { id: 'history', label: '📚 Cleared History' },
  { id: 'ledger', label: '💳 Credit Ledger' },
  { id: 'rates', label: '📋 Gov Rate Card' },
  { id: 'leaders', label: '🏆 Leaderboard' },
  { id: 'profile', label: '👮 Officer Profile' },
];

function resolveImg(report, ...fields) {
  for (const f of fields) {
    const val = report?.[f];
    if (!val) continue;
    const s = String(val);
    if (s.startsWith('http') || s.startsWith('data:')) return s;
    return `${getServerUrl()}${s.startsWith('/') ? '' : '/'}${s}`;
  }
  return null;
}

function getSlaInfo(r) {
  const st = String(r.status || 'FILED').toUpperCase();
  if (st === 'RESOLVED') {
    return { label: '✓ Repair Submitted', overdue: false, remainH: 999 };
  }
  const sev = String(r.severity || 'MEDIUM').toUpperCase();
  const slaHours = sev === 'CRITICAL' ? 24 : (sev === 'HIGH' ? 48 : (sev === 'LOW' ? 120 : 72));
  const rawTs = r.timestamp ?? r.createdAt;
  const createdMs = typeof rawTs === 'number' ? rawTs : (Date.parse(rawTs) || Date.now());
  const elapsedH = Math.max(0, (Date.now() - createdMs) / 3600000);
  const remainH = Math.round(slaHours - elapsedH);
  if (remainH < 0) return { label: `⏰ OVERDUE (+${Math.abs(remainH)}h)`, overdue: true, remainH };
  return { label: `⏳ SLA: ${remainH}h left`, overdue: false, remainH };
}

function getSanctionedRate(r, rateList) {
  const hay = `${r.categoryName || ''} ${r.issueCategory || ''} ${r.category || ''}`.toLowerCase();
  let key = 'pothole';
  if (hay.includes('manhole') || hay.includes('drain')) key = 'manhole';
  else if (hay.includes('waste') || hay.includes('trash') || hay.includes('garbage')) key = 'waste';
  else if (hay.includes('light') || hay.includes('pole') || hay.includes('wire')) key = 'streetlight';
  else if (hay.includes('water') || hay.includes('leak') || hay.includes('flood')) key = 'water';
  const tier = rateList.find((rt) => rt.key === key) || rateList[0];
  if (!tier) return null;
  const sev = String(r.severity || 'HIGH').toUpperCase();
  return { amount: tier[sev] ?? tier.HIGH ?? 0, basis: `${tier.label || key} • ${sev}` };
}

export default function FixerPortal({ officer, fixerToken, onLogout }) {
  const [tab, setTab] = useState('queue');
  const [reports, setReports] = useState([]);
  const [rates, setRates] = useState([]);
  const [leaders, setLeaders] = useState([]);
  const [balanceInfo, setBalanceInfo] = useState({ totalBalance: 0, pendingBalance: 0, transactions: [] });
  const [profilePayload, setProfilePayload] = useState(null);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [severityFilter, setSeverityFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('sla'); // sla | recent | upvotes
  const [expandedLetters, setExpandedLetters] = useState({});
  const [refreshing, setRefreshing] = useState(false);
  const [commentDrafts, setCommentDrafts] = useState({});

  useEffect(() => {
    loadAll();
    const timer = setInterval(() => loadAll(true), 5000);
    return () => clearInterval(timer);
  }, []);

  const loadAll = async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const [repRes, rateRes, leadRes, balRes, profRes] = await Promise.all([
        apiRequest('/api/reports').catch(() => []),
        apiRequest('/api/rates').catch(() => ({ rates: {} })),
        apiRequest('/api/fixer/leaderboard').catch(() => ({ officers: [] })),
        apiRequest('/api/auth/fixer-balance', { token: fixerToken }).catch(() => ({})),
        apiRequest('/api/auth/fixer-profile', { token: fixerToken }).catch(() => null),
      ]);

      setReports(Array.isArray(repRes) ? repRes : []);

      const rateObj = rateRes?.rates || {};
      const rateList = Array.isArray(rateObj)
        ? rateObj
        : Object.entries(rateObj).map(([key, val]) => ({ key, ...val }));
      setRates(rateList);

      const officerList = Array.isArray(leadRes?.officers)
        ? leadRes.officers
        : Array.isArray(leadRes?.leaderboard)
        ? leadRes.leaderboard
        : [];
      setLeaders(officerList);

      if (balRes) {
        setBalanceInfo({
          totalBalance: balRes.allowanceBalance ?? balRes.clearedBalance ?? balRes.totalEarned ?? 0,
          pendingBalance: balRes.pendingBalance ?? 0,
          transactions: Array.isArray(balRes.allowanceLedger)
            ? balRes.allowanceLedger
            : Array.isArray(balRes.ledger)
            ? balRes.ledger
            : Array.isArray(balRes.transactions)
            ? balRes.transactions
            : [],
        });
      }

      if (profRes) setProfilePayload(profRes);
    } finally {
      setRefreshing(false);
    }
  };

  const prof = profilePayload?.profile || profilePayload || officer || {};
  const officerEmail = prof.email || officer?.email;
  const officerName = prof.officerName || prof.name || officer?.officerName || officer?.name || 'Municipal Officer';
  const badgeId = prof.badgeId || officer?.badgeId || 'GCC-FIX-101';
  const dutyStatus = prof.onDutyStatus || 'ON_DUTY';

  const advanceStage = async (report, nextStage) => {
    try {
      await apiRequest(`/api/reports/${report.id}/status`, {
        method: 'POST',
        token: fixerToken,
        body: { status: nextStage, officerEmail, officerName, badgeId },
      });
      loadAll(true);
    } catch (err) {
      Alert.alert('Lifecycle Error', err.message);
    }
  };

  const uploadProof = (report) => {
    Alert.alert('Upload After-Repair Proof', 'Choose image source for AI Proof Audit & Resolution:', [
      { text: 'Cancel', style: 'cancel' },
      { text: '📷 Camera', onPress: () => pickAndUploadProof(report, true) },
      { text: '🖼️ Gallery', onPress: () => pickAndUploadProof(report, false) },
    ]);
  };

  const pickAndUploadProof = async (report, fromCamera) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Needed', 'Please allow camera/photo access.');
      return;
    }
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.6 })
      : await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.6 });
    if (res.canceled || !res.assets?.[0]) return;

    try {
      await apiRequest(`/api/reports/${report.id}/status`, {
        method: 'POST',
        token: fixerToken,
        body: {
          status: 'RESOLVED',
          afterImageBase64: `data:image/jpeg;base64,${res.assets[0].base64}`,
          officerEmail,
          officerName,
          badgeId,
        },
      });
      Alert.alert('Proof Uploaded', 'After-fix photo submitted & ticket marked RESOLVED.');
      loadAll(true);
    } catch (err) {
      Alert.alert('Upload Failed', err.message);
    }
  };

  const sendComment = async (report) => {
    const txt = (commentDrafts[report.id] || '').trim();
    if (!txt) return;
    try {
      await apiRequest(`/api/reports/${report.id}/comments`, {
        method: 'POST',
        token: fixerToken,
        body: {
          authorName: `${officerName} (${badgeId})`,
          authorRole: 'OFFICER',
          role: 'fixer',
          message: txt,
        },
      });
      setCommentDrafts((prev) => ({ ...prev, [report.id]: '' }));
      loadAll(true);
    } catch (err) {
      Alert.alert('Comment Failed', err.message);
    }
  };

  const exportLedgerCsv = async () => {
    const txs = balanceInfo.transactions || [];
    const rows = [
      'TicketID,Category,Status,Amount_INR,CreditRef,Timestamp',
      ...txs.map((t) =>
        [t.reportId || '', `"${t.category || t.title || ''}"`, t.status || 'CREDITED', t.amount || 0, t.creditRef || '', t.creditedAt || ''].join(',')
      ),
    ];
    try {
      await Share.share({ title: 'CivicLens Officer Credit Ledger CSV', message: rows.join('\n') });
    } catch {}
  };

  const activeList = reports
    .filter((r) => {
      if (isTicketArchived(r)) return false;
      if (stageFilter !== 'ALL' && String(r.status || 'FILED').toUpperCase() !== stageFilter) return false;
      if (severityFilter !== 'ALL' && String(r.severity || 'HIGH').toUpperCase() !== severityFilter) return false;
      if (search.trim()) {
        const hay = `${r.title || ''} ${r.address || ''} ${r.issueCategory || ''} ${r.categoryName || ''} ${r.id || ''}`.toLowerCase();
        if (!hay.includes(search.toLowerCase())) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'upvotes') return (b.upvotes || 0) - (a.upvotes || 0);
      if (sortBy === 'recent') return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      return getSlaInfo(a).remainH - getSlaInfo(b).remainH;
    });

  const clearedList = reports.filter((r) => isTicketArchived(r));

  let pendingAmt = 0;
  let heldAmt = 0;
  let communityClearedCount = 0;
  reports.forEach((r) => {
    if (r.communityCleared) communityClearedCount++;
    if (r.fixerAllowance && typeof r.fixerAllowance.amount === 'number') {
      if (r.fixerAllowance.status === 'HELD_DISPUTED') heldAmt += r.fixerAllowance.amount;
      else if (r.fixerAllowance.status === 'PENDING_COMMUNITY_ACK' || r.fixerAllowance.status === 'IN_PROGRESS') pendingAmt += r.fixerAllowance.amount;
    }
  });

  return (
    <View style={styles.container}>
      {/* Console Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>🛡️ Field Dispatch &amp; Allowance Console</Text>
          <Text style={styles.sub}>
            {officerName} • {badgeId} • {dutyStatus === 'ON_FIELD' ? '🟡 In Field' : dutyStatus === 'OFF_DUTY' ? '⚫ Off Duty' : '🟢 On Duty'}
          </Text>
        </View>
        <TouchableOpacity style={styles.refreshBtn} onPress={() => loadAll(false)}>
          <Text style={styles.refreshBtnText}>🔄</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.logoutBtn} onPress={onLogout}>
          <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 11.5 }}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      {/* 6 Feature Tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabStrip} contentContainerStyle={{ paddingHorizontal: 14, gap: 8 }}>
        {TABS.map((t) => (
          <TouchableOpacity key={t.id} style={[styles.tabPill, tab === t.id && styles.tabPillActive]} onPress={() => setTab(t.id)}>
            <Text style={[styles.tabText, tab === t.id && { color: '#0F172A', fontWeight: '800' }]}>
              {t.label}
              {t.id === 'queue' ? ` (${activeList.length})` : t.id === 'history' ? ` (${clearedList.length})` : t.id === 'ledger' ? ` (${(balanceInfo.transactions || []).length})` : ''}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 14, paddingBottom: 36 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadAll(false)} tintColor={COLORS.accent} />}
      >
        {/* Top 4 KPI Summary Cards (matching WebApp fixerAllowanceSummary) */}
        <View style={styles.kpiGrid}>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>MY CREDITED ACCOUNT BALANCE</Text>
            <Text style={[styles.kpiVal, { color: '#34D399' }]}>₹{Number(balanceInfo.totalBalance || 0).toLocaleString('en-IN')}</Text>
            <Text style={styles.kpiSub}>Added when citizens ack clearance</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>PENDING CITIZEN ACK</Text>
            <Text style={[styles.kpiVal, { color: COLORS.warning }]}>₹{Number(pendingAmt).toLocaleString('en-IN')}</Text>
            <Text style={styles.kpiSub}>Awaiting citizen clearance confirm</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>HELD / DISPUTED</Text>
            <Text style={[styles.kpiVal, { color: '#F87171' }]}>₹{Number(heldAmt).toLocaleString('en-IN')}</Text>
            <Text style={styles.kpiSub}>Reopened by community members</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={styles.kpiLabel}>COMMUNITY-VERIFIED FIXES</Text>
            <Text style={[styles.kpiVal, { color: COLORS.accent }]}>{communityClearedCount} / {reports.length}</Text>
            <Text style={styles.kpiSub}>Issues cleared with citizen sign-off</Text>
          </View>
        </View>

        {/* FEATURE 1: ACTIVE ISSUE QUEUE */}
        {tab === 'queue' && (
          <>
            <Text style={styles.sectionHeader}>🚧 Active Civic Infrastructure Tickets</Text>
            <Text style={styles.sectionSub}>Tap any future stage button to advance forward (no going back).</Text>

            <TextInput
              style={styles.input}
              value={search}
              onChangeText={setSearch}
              placeholder="🔍 Search queue by ticket ID, street, category..."
              placeholderTextColor={COLORS.textMuted}
            />

            {/* Stage Filter Chips */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }} contentContainerStyle={{ gap: 6 }}>
              {['ALL', ...LIFECYCLE_STAGES].map((st) => (
                <TouchableOpacity key={st} style={[styles.filterChip, stageFilter === st && styles.filterChipActive]} onPress={() => setStageFilter(st)}>
                  <Text style={[styles.filterText, stageFilter === st && { color: '#FFF' }]}>{st}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {/* Severity + Sort Row */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }} contentContainerStyle={{ gap: 6 }}>
              {['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW'].map((sv) => (
                <TouchableOpacity key={sv} style={[styles.filterChip, severityFilter === sv && styles.sevChipActive]} onPress={() => setSeverityFilter(sv)}>
                  <Text style={[styles.filterText, severityFilter === sv && { color: '#FDE68A' }]}>{sv === 'ALL' ? 'All Severities' : sv}</Text>
                </TouchableOpacity>
              ))}
              {[
                { id: 'sla', label: '⏰ SLA Priority' },
                { id: 'recent', label: '🕒 Recent' },
                { id: 'upvotes', label: '👍 Upvoted' },
              ].map((s) => (
                <TouchableOpacity key={s.id} style={[styles.filterChip, sortBy === s.id && styles.filterChipActive]} onPress={() => setSortBy(s.id)}>
                  <Text style={[styles.filterText, sortBy === s.id && { color: '#FFF' }]}>{s.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {activeList.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>No Active Tickets in Queue</Text>
                <Text style={styles.meta}>All matching tickets are cleared or archived in Cleared History.</Text>
              </View>
            ) : (
              activeList.map((r) => {
                const curStage = String(r.status || 'FILED').toUpperCase();
                const curIdx = Math.max(0, LIFECYCLE_STAGES.indexOf(curStage));
                const showLetter = Boolean(expandedLetters[r.id]);
                const beforeUri = resolveImg(r, 'img', 'imageUrl', 'imageBase64');
                const afterUri = resolveImg(r, 'afterImg', 'afterImageUrl', 'afterImageBase64');
                const sla = getSlaInfo(r);
                const rate = getSanctionedRate(r, rates);

                return (
                  <View key={r.id} style={styles.card}>
                    <View style={styles.badgeLine}>
                      <Text style={{ color: getSeverityColor(r.severity), fontWeight: '800', fontSize: 11.5 }}>{r.severity || 'HIGH'}</Text>
                      <Text style={[styles.slaPill, sla.overdue && styles.slaOverdue]}>{sla.label}</Text>
                      <Text style={{ color: COLORS.accent, fontWeight: '800', fontSize: 11.5 }}>{curStage}</Text>
                    </View>

                    <Text style={styles.cardTitle}>{r.title}</Text>
                    <Text style={styles.meta}>🆔 {r.id} • 📂 {r.categoryName || r.issueCategory || r.category}</Text>
                    <Text style={styles.meta}>📍 {r.address || 'Pinned location'}</Text>

                    {rate && (
                      <View style={styles.tariffPill}>
                        <Text style={styles.tariffText}>💰 Sanctioned Gov Tariff: ₹{rate.amount} ({rate.basis})</Text>
                      </View>
                    )}

                    {(beforeUri || afterUri) && (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                        {beforeUri && <Image source={{ uri: beforeUri }} style={[styles.thumb, { flex: 1, marginTop: 0 }]} />}
                        {afterUri && <Image source={{ uri: afterUri }} style={[styles.thumb, { flex: 1, marginTop: 0 }]} />}
                      </View>
                    )}

                    {r.aiProofAudit && (
                      <View style={styles.auditBox}>
                        <Text style={styles.auditTitle}>🤖 AI Proof Audit ({r.aiProofAudit.verdict || 'CHECKED'})</Text>
                        <Text style={styles.auditText}>
                          Confidence: {r.aiProofAudit.confidence ?? '--'}% — {r.aiProofAudit.reasoning || ''}
                        </Text>
                      </View>
                    )}

                    {r.description ? (
                      <>
                        <TouchableOpacity style={styles.letterToggle} onPress={() => setExpandedLetters((p) => ({ ...p, [r.id]: !p[r.id] }))}>
                          <Text style={{ color: COLORS.accent, fontWeight: '700', fontSize: 12 }}>
                            {showLetter ? '📄 Hide Official Complaint Letter ▲' : '📄 View Official Complaint Letter ▼'}
                          </Text>
                        </TouchableOpacity>
                        {showLetter && <Text style={styles.letterBody}>{r.description}</Text>}
                      </>
                    ) : null}

                    <Text style={styles.stageLabel}>5-Stage Forward Lifecycle</Text>
                    <View style={styles.stageGrid}>
                      {LIFECYCLE_STAGES.map((st, idx) => {
                        const passed = idx <= curIdx;
                        const isNext = idx === curIdx + 1;
                        return (
                          <TouchableOpacity
                            key={st}
                            disabled={!isNext}
                            onPress={() => advanceStage(r, st)}
                            style={[
                              styles.stageBtn,
                              passed && { backgroundColor: COLORS.secondary, borderColor: COLORS.secondary },
                              isNext && { backgroundColor: COLORS.primary, borderColor: COLORS.accent },
                            ]}
                          >
                            <Text style={styles.stageBtnText}>{idx + 1}. {st.replace(/_/g, ' ')}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    <TouchableOpacity style={styles.proofBtn} onPress={() => uploadProof(r)}>
                      <Text style={{ color: '#0F172A', fontWeight: '800', fontSize: 12.5 }}>📸 Upload After-Fix Proof &amp; Resolve</Text>
                    </TouchableOpacity>

                    {(r.comments || []).length > 0 && (
                      <View style={{ marginTop: 10 }}>
                        <Text style={{ color: COLORS.textSecondary, fontSize: 11.5, fontWeight: '700', marginBottom: 4 }}>
                          💬 Citizen &amp; Officer Thread ({r.comments.length})
                        </Text>
                        {r.comments.map((c, i) => (
                          <View key={i} style={styles.commentBox}>
                            <Text style={{ color: COLORS.accent, fontSize: 11, fontWeight: '700' }}>{c.authorName || c.author} ({c.authorRole || c.role || 'user'})</Text>
                            <Text style={{ color: COLORS.textPrimary, fontSize: 12.5 }}>{c.text || c.message}</Text>
                          </View>
                        ))}
                      </View>
                    )}

                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                      <TextInput
                        style={[styles.input, { flex: 1, marginBottom: 0 }]}
                        value={commentDrafts[r.id] || ''}
                        onChangeText={(txt) => setCommentDrafts((p) => ({ ...p, [r.id]: txt }))}
                        placeholder="Ask citizen for landmark details or post repair update..."
                        placeholderTextColor={COLORS.textMuted}
                      />
                      <TouchableOpacity style={styles.sendBtn} onPress={() => sendComment(r)}>
                        <Text style={{ color: '#FFF', fontWeight: '700' }}>Send</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}

        {/* FEATURE 2: CLEARED TICKET HISTORY */}
        {tab === 'history' && (
          <>
            <Text style={styles.sectionHeader}>📚 Cleared Ticket History (Read-Only Archive)</Text>
            <Text style={styles.sectionSub}>Tickets resolved by Fixer and acknowledged by Citizens move here permanently.</Text>
            {clearedList.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>No Cleared Tickets Yet</Text>
                <Text style={styles.meta}>Tickets acknowledged by citizens move here automatically.</Text>
              </View>
            ) : (
              clearedList.map((r) => {
                const beforeUri = resolveImg(r, 'img', 'imageUrl');
                const afterUri = resolveImg(r, 'afterImg', 'afterImageUrl');
                return (
                  <View key={r.id} style={[styles.card, { borderColor: 'rgba(52,211,153,0.35)' }]}>
                    <View style={styles.badgeLine}>
                      <Text style={{ color: '#34D399', fontWeight: '800', fontSize: 11 }}>✓ CLEARED BY BOTH SIDES</Text>
                      <Text style={{ color: COLORS.textMuted, fontSize: 11, fontWeight: '700' }}>🔒 Read-Only</Text>
                    </View>
                    <Text style={styles.cardTitle}>{r.title}</Text>
                    <Text style={styles.meta}>🆔 {r.id} • 📂 {r.categoryName || r.issueCategory || r.category}</Text>
                    <Text style={styles.meta}>📍 {r.address}</Text>
                    {(beforeUri || afterUri) && (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                        {beforeUri && <Image source={{ uri: beforeUri }} style={[styles.thumb, { flex: 1, marginTop: 0, height: 110 }]} />}
                        {afterUri && <Image source={{ uri: afterUri }} style={[styles.thumb, { flex: 1, marginTop: 0, height: 110 }]} />}
                      </View>
                    )}
                    {r.fixerAllowance?.amount ? (
                      <View style={styles.tariffPill}>
                        <Text style={styles.tariffText}>
                          💰 Allowance Credited: ₹{r.fixerAllowance.amount} ({r.fixerAllowance.creditRef || r.fixerAllowance.status})
                        </Text>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </>
        )}

        {/* FEATURE 3: CREDIT LEDGER */}
        {tab === 'ledger' && (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionHeader}>💳 My Allowance Account Credit Ledger</Text>
                <Text style={styles.sectionSub}>Sanctioned amounts credited when citizens acknowledge clearance.</Text>
              </View>
              <TouchableOpacity style={styles.csvBtn} onPress={exportLedgerCsv}>
                <Text style={styles.csvBtnText}>📥 Export CSV</Text>
              </TouchableOpacity>
            </View>

            {(balanceInfo.transactions || []).length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.meta}>No ledger entries recorded yet.</Text>
              </View>
            ) : (
              balanceInfo.transactions.map((tx, idx) => (
                <View key={idx} style={styles.card}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={[styles.cardTitle, { flex: 1 }]}>{tx.category || tx.title || tx.reportId}</Text>
                    <Text style={{ color: '#34D399', fontWeight: '800', fontSize: 16 }}>+₹{tx.amount || 0}</Text>
                  </View>
                  <Text style={styles.meta}>
                    Ticket: {tx.reportId || '—'} • Status: {tx.status || 'CREDITED'} {tx.creditRef ? `• Ref: ${tx.creditRef}` : ''}
                  </Text>
                </View>
              ))
            )}
          </>
        )}

        {/* FEATURE 4: OFFICIAL GOV RATE CARD */}
        {tab === 'rates' && (
          <>
            <Text style={styles.sectionHeader}>📋 Official Server-Enforced Municipal Rate Card (INR)</Text>
            <Text style={styles.sectionSub}>Fixed tariff per category and severity, credited once a citizen confirms clearance.</Text>
            {rates.map((rt, idx) => (
              <View key={idx} style={styles.card}>
                <Text style={styles.cardTitle}>{rt.label || rt.key}</Text>
                <View style={styles.rateGrid}>
                  <Text style={styles.rateItem}>LOW: ₹{rt.LOW}</Text>
                  <Text style={styles.rateItem}>MEDIUM: ₹{rt.MEDIUM}</Text>
                  <Text style={[styles.rateItem, { color: COLORS.warning }]}>HIGH: ₹{rt.HIGH}</Text>
                  <Text style={[styles.rateItem, { color: COLORS.danger }]}>CRITICAL: ₹{rt.CRITICAL}</Text>
                </View>
              </View>
            ))}
          </>
        )}

        {/* FEATURE 5: OFFICER LEADERBOARD */}
        {tab === 'leaders' && (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionHeader}>🏆 Municipal Officer Leaderboard &amp; Top Fixers</Text>
                <Text style={styles.sectionSub}>Ranked by community-verified clearances &amp; sanctioned allowance earned.</Text>
              </View>
              <TouchableOpacity style={styles.refreshRankBtn} onPress={() => loadAll(false)}>
                <Text style={{ color: '#FDE68A', fontWeight: '800', fontSize: 11.5 }}>🔄 Refresh</Text>
              </TouchableOpacity>
            </View>

            {leaders.map((l, idx) => {
              const isMe = officerEmail && l.email && officerEmail.toLowerCase() === l.email.toLowerCase();
              return (
                <View key={idx} style={[styles.card, isMe && { borderColor: '#FBBF24', backgroundColor: '#0E223A' }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={styles.cardTitle}>
                      #{l.place || idx + 1} {l.officerName || l.email} {isMe ? '(You)' : ''}
                    </Text>
                    <Text style={{ color: COLORS.warning, fontWeight: '800' }}>{l.score || 0} pts</Text>
                  </View>
                  <Text style={styles.meta}>
                    {l.rank || 'Field Officer'} • Badge: {l.badgeId || 'GCC'} • Zone: {l.serviceZone || 'Metro'}
                  </Text>
                  <Text style={{ color: '#34D399', fontSize: 12.5, fontWeight: '700', marginTop: 4 }}>
                    Cleared: {l.clearedCount || 0} / {l.ticketsHandled || 0} • Earned: ₹{l.totalEarned || 0}
                  </Text>
                </View>
              );
            })}
          </>
        )}

        {/* FEATURE 6: OFFICER PROFILE */}
        {tab === 'profile' && (
          <FixerProfileView
            officer={officer}
            fixerToken={fixerToken}
            profilePayload={profilePayload}
            onRefresh={loadAll}
            onLogout={onLogout}
          />
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg, paddingTop: 44 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  title: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '800' },
  sub: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2 },
  refreshBtn: { backgroundColor: 'rgba(56,189,248,0.16)', borderColor: 'rgba(56,189,248,0.4)', borderWidth: 1, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 8 },
  refreshBtnText: { color: COLORS.accent, fontWeight: '800', fontSize: 13 },
  logoutBtn: { backgroundColor: COLORS.danger, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 8 },
  tabStrip: { maxHeight: 50, borderBottomWidth: 1, borderBottomColor: COLORS.border, paddingVertical: 8 },
  tabPill: { backgroundColor: COLORS.card, borderRadius: 20, paddingHorizontal: 13, paddingVertical: 7, borderWidth: 1, borderColor: COLORS.border },
  tabPillActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  tabText: { color: COLORS.textSecondary, fontSize: 12.5, fontWeight: '700' },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  kpiCard: { width: '48%', backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 12, padding: 11 },
  kpiLabel: { color: COLORS.textMuted, fontSize: 9.5, fontWeight: '800' },
  kpiVal: { fontSize: 21, fontWeight: '800', marginVertical: 3 },
  kpiSub: { color: COLORS.textMuted, fontSize: 10.5 },
  sectionHeader: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '800' },
  sectionSub: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2, marginBottom: 10 },
  input: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, color: COLORS.textPrimary, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 },
  filterChip: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, paddingHorizontal: 11, paddingVertical: 6 },
  filterChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.accent },
  sevChipActive: { backgroundColor: '#78350F', borderColor: COLORS.warning },
  filterText: { color: COLORS.textSecondary, fontSize: 11.5, fontWeight: '700' },
  card: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  badgeLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 6 },
  slaPill: { backgroundColor: 'rgba(56,189,248,0.14)', color: COLORS.accent, fontSize: 10.5, fontWeight: '800', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
  slaOverdue: { backgroundColor: 'rgba(239,68,68,0.2)', color: '#FCA5A5' },
  cardTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '800', marginBottom: 4 },
  meta: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  tariffPill: { marginTop: 8, backgroundColor: 'rgba(16,185,129,0.1)', borderColor: 'rgba(16,185,129,0.35)', borderWidth: 1, borderRadius: 8, padding: 7 },
  tariffText: { color: '#34D399', fontSize: 11.5, fontWeight: '800' },
  thumb: { width: '100%', height: 150, borderRadius: 10, marginTop: 10 },
  auditBox: { marginTop: 10, backgroundColor: 'rgba(16,185,129,0.08)', borderColor: 'rgba(16,185,129,0.35)', borderWidth: 1, borderRadius: 10, padding: 10 },
  auditTitle: { color: '#34D399', fontSize: 12, fontWeight: '800' },
  auditText: { color: COLORS.textSecondary, fontSize: 11.5, marginTop: 3 },
  letterToggle: { marginTop: 10, paddingVertical: 6 },
  letterBody: { backgroundColor: COLORS.cardAlt, color: COLORS.textSecondary, fontSize: 12, padding: 10, borderRadius: 8, lineHeight: 18 },
  stageLabel: { color: COLORS.textSecondary, fontWeight: '700', fontSize: 12, marginTop: 12, marginBottom: 6 },
  stageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stageBtn: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6 },
  stageBtnText: { color: '#FFF', fontSize: 11, fontWeight: '700' },
  proofBtn: { backgroundColor: COLORS.warning, borderRadius: 10, padding: 11, alignItems: 'center', marginTop: 12 },
  commentBox: { backgroundColor: COLORS.cardAlt, padding: 8, borderRadius: 8, marginBottom: 4 },
  sendBtn: { backgroundColor: COLORS.primary, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
  csvBtn: { backgroundColor: 'rgba(52,211,153,0.16)', borderColor: 'rgba(52,211,153,0.45)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  csvBtnText: { color: '#34D399', fontWeight: '800', fontSize: 11.5 },
  refreshRankBtn: { backgroundColor: 'rgba(251,191,36,0.16)', borderColor: 'rgba(251,191,36,0.45)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  rateGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  rateItem: { color: COLORS.textSecondary, fontWeight: '700', fontSize: 13, width: '45%' },
});
