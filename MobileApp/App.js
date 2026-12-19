import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  RefreshControl,
  Switch,
  Alert,
  Image,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AuthScreen from './src/AuthScreen';
import ReportModal from './src/ReportModal';
import DetailModal from './src/DetailModal';
import FixerPortal from './src/FixerPortal';
import IssueMapView from './src/IssueMapView';
import AnalyticsView from './src/AnalyticsView';
import DocketView from './src/DocketView';
import ProfileView from './src/ProfileView';
import RankingView from './src/RankingView';
import HistoryView from './src/HistoryView';
import { COLORS, CATEGORIES, LIFECYCLE_STAGES, getSeverityColor, getCivicTier, isTicketArchived } from './src/theme';
import { apiRequest, getServerUrl } from './src/api';

const CITIZEN_TABS = [
  { id: 'feed', label: 'Feed', icon: '📰' },
  { id: 'map', label: 'Map', icon: '🗺️' },
  { id: 'docket', label: 'Docket', icon: '📋' },
  { id: 'history', label: 'History', icon: '🗂️' },
  { id: 'analytics', label: 'Analytics', icon: '📊' },
  { id: 'ranking', label: 'Ranking', icon: '🏆' },
  { id: 'profile', label: 'Profile', icon: '👤' },
];

export default function App() {
  const [citizenUser, setCitizenUser] = useState(null);
  const [officerUser, setOfficerUser] = useState(null);
  const [activeTab, setActiveTab] = useState('feed');

  const [reports, setReports] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [leaderboardData, setLeaderboardData] = useState(null);
  const [profileData, setProfileData] = useState(null);
  const [analyticsData, setAnalyticsData] = useState(null);
  const [riskZones, setRiskZones] = useState([]);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('All');
  const [stageFilter, setStageFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('recent'); // recent | upvotes | severity
  const [showReportModal, setShowReportModal] = useState(false);
  const [selectedReport, setSelectedReport] = useState(null);
  const [docketReport, setDocketReport] = useState(null);

  const [editPhone, setEditPhone] = useState('');
  const [editWard, setEditWard] = useState('');
  const [editBio, setEditBio] = useState('');
  const [pushAlerts, setPushAlerts] = useState(true);
  const [lifecycleAlerts, setLifecycleAlerts] = useState(true);

  useEffect(() => {
    if (!citizenUser) return;
    loadDashboardData();
    const timer = setInterval(() => {
      loadDashboardData(true);
    }, 5000);
    return () => clearInterval(timer);
  }, [citizenUser]);

  useEffect(() => {
    if (citizenUser && (activeTab === 'analytics' || activeTab === 'docket' || activeTab === 'ranking' || activeTab === 'profile')) {
      loadDashboardData(true);
    }
  }, [activeTab]);

  const loadDashboardData = async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const email = citizenUser?.email ? encodeURIComponent(citizenUser.email) : '';
      let profileAuthError = null;
      const [repRes, leadRes, anaRes, profRes] = await Promise.all([
        apiRequest('/api/reports').catch(() => []),
        apiRequest(`/api/community/leaderboard${email ? `?email=${email}` : ''}`).catch(() => ({ members: [] })),
        apiRequest('/api/analytics').catch(() => ({ riskZones: [] })),
        email
          ? apiRequest(`/api/auth/profile?email=${email}`, { token: citizenUser?.citizenToken }).catch((err) => {
              profileAuthError = err;
              return null;
            })
          : Promise.resolve(null),
      ]);

      if (profileAuthError && /token|sign in|401|expired/i.test(String(profileAuthError.message || ''))) {
        setCitizenUser(null);
        setProfileData(null);
        if (!silent) {
          Alert.alert('Session Expired', 'Please sign in again to sync your Citizen profile.');
        }
        return;
      }

      const list = Array.isArray(repRes) ? repRes : [];
      setReports(list);
      if (selectedReport) {
        const updated = list.find((r) => r.id === selectedReport.id);
        if (updated) setSelectedReport(updated);
      }
      if (docketReport) {
        const updatedD = list.find((r) => r.id === docketReport.id);
        if (updatedD) setDocketReport(updatedD);
      }

      const members = Array.isArray(leadRes?.members)
        ? leadRes.members
        : Array.isArray(leadRes?.leaderboard)
        ? leadRes.leaderboard
        : [];
      setLeaderboard(members);
      setLeaderboardData(leadRes || null);
      setAnalyticsData(anaRes || null);
      setRiskZones(Array.isArray(anaRes?.riskZones) ? anaRes.riskZones : []);

      if (profRes) {
        const p = profRes.profile || profRes;
        setProfileData(profRes);
        setEditPhone(p.phone || '');
        setEditWard(p.wardZone || p.ward || '');
        setEditBio(p.bio || '');
        if (p.preferences) {
          if (typeof p.preferences.pushAlerts === 'boolean') setPushAlerts(p.preferences.pushAlerts);
          if (typeof p.preferences.lifecycleAlerts === 'boolean') setLifecycleAlerts(p.preferences.lifecycleAlerts);
        }
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleQuickUpvote = async (report) => {
    try {
      await apiRequest(`/api/reports/${report.id}/upvote`, {
        method: 'POST',
        body: { userEmail: citizenUser?.email },
      });
      loadDashboardData();
    } catch (err) {
      Alert.alert('Upvote Failed', err.message);
    }
  };

  const handleQuickAcknowledge = async (report) => {
    try {
      await apiRequest(`/api/reports/${report.id}/acknowledge`, {
        method: 'POST',
        body: { citizenEmail: citizenUser?.email },
      });
      Alert.alert('Cleared!', 'Ticket acknowledged and moved to Ticket History.');
      loadDashboardData();
    } catch (err) {
      Alert.alert('Acknowledge Failed', err.message);
    }
  };

  const saveCitizenProfile = async () => {
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PUT',
        token: citizenUser?.citizenToken,
        body: {
          email: citizenUser?.email,
          phone: editPhone.trim(),
          wardZone: editWard.trim(),
          bio: editBio.trim(),
          preferences: { pushAlerts, lifecycleAlerts },
        },
      });
      Alert.alert('Saved', 'Citizen profile & preferences updated!');
      loadDashboardData();
    } catch (err) {
      Alert.alert('Save Failed', err.message);
    }
  };

  if (officerUser) {
    return (
      <>
        <StatusBar style="light" />
        <FixerPortal
          officer={officerUser.fixer || officerUser.officer || officerUser}
          fixerToken={officerUser.fixerToken}
          onLogout={() => setOfficerUser(null)}
        />
      </>
    );
  }

  if (!citizenUser) {
    return (
      <>
        <StatusBar style="light" />
        <AuthScreen
          onCitizenAuth={(res) => setCitizenUser(res.user ? { ...res.user, citizenToken: res.citizenToken } : res)}
          onFixerAuth={(res) => setOfficerUser(res)}
        />
      </>
    );
  }

  const sevRank = (s = '') => {
    const u = String(s).toUpperCase();
    if (u.includes('CRITICAL')) return 4;
    if (u.includes('HIGH')) return 3;
    if (u.includes('MEDIUM')) return 2;
    return 1;
  };

  const matchesCategory = (r, sel) => {
    if (!sel || sel === 'All') return true;
    const hay = `${r.category || ''} ${r.categoryName || ''} ${r.issueCategory || ''} ${r.title || ''}`.toLowerCase();
    if (sel === 'Open Manholes') return hay.includes('manhole') || hay.includes('drain');
    if (sel === 'Potholes') return hay.includes('pothole') || hay.includes('road');
    if (sel === 'Waste & Trash') return hay.includes('waste') || hay.includes('trash') || hay.includes('garbage') || hay.includes('dump');
    if (sel === 'Streetlights') return hay.includes('streetlight') || hay.includes('light') || hay.includes('lamp');
    if (sel === 'Water Leaks') return hay.includes('water') || hay.includes('leak') || hay.includes('clogging') || hay.includes('flood');
    return hay.includes(sel.toLowerCase());
  };

  const activeFeed = reports
    .filter((r) => {
      if (isTicketArchived(r)) return false;
      if (!matchesCategory(r, selectedCat)) return false;
      if (stageFilter !== 'ALL' && String(r.status || 'FILED').toUpperCase() !== stageFilter) return false;
      if (search.trim()) {
        const hay = `${r.title || ''} ${r.address || ''} ${r.issueCategory || ''} ${r.id || ''}`.toLowerCase();
        if (!hay.includes(search.toLowerCase())) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'upvotes') return (b.upvotes || 0) - (a.upvotes || 0);
      if (sortBy === 'severity') return sevRank(b.severity) - sevRank(a.severity);
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });

  const historyList = reports.filter((r) => isTicketArchived(r));
  const myPoints = profileData?.points ?? profileData?.stats?.points ?? citizenUser?.points ?? 0;
  const tier = getCivicTier(myPoints);

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* Top Header */}
      <View style={styles.topHeader}>
        <View>
          <Text style={styles.brandTitle}>🔍 CivicLens</Text>
          <Text style={styles.brandSub}>
            {activeTab === 'feed' && 'Community Infrastructure Feed'}
            {activeTab === 'map' && 'Geotagged Civic Issue Map'}
            {activeTab === 'docket' && 'Complaint Docket Ticket'}
            {activeTab === 'history' && 'Ticket History'}
            {activeTab === 'analytics' && 'AI Analytics & Clusters'}
            {activeTab === 'ranking' && 'Community Ranking'}
            {activeTab === 'profile' && 'Profile & Settings'}
          </Text>
        </View>
        <TouchableOpacity style={styles.newBtn} onPress={() => setShowReportModal(true)}>
          <Text style={styles.newBtnText}>+ Report New Issue</Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'map' ? (
        <IssueMapView
          reports={activeFeed}
          riskZones={riskZones}
          onSelectReport={(r) => { setDocketReport(r); setActiveTab('docket'); }}
        />
      ) : (
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 14, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadDashboardData} tintColor={COLORS.accent} />}
      >
        {activeTab === 'feed' && (
          <>
            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={setSearch}
              placeholder="Search complaints, streets, or ticket ID..."
              placeholderTextColor={COLORS.textMuted}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }} contentContainerStyle={{ gap: 8 }}>
              {CATEGORIES.map((c) => (
                <TouchableOpacity key={c} style={[styles.chip, selectedCat === c && styles.chipActive]} onPress={() => setSelectedCat(c)}>
                  <Text style={[styles.chipText, selectedCat === c && { color: '#FFF' }]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
              {['recent', 'upvotes', 'severity'].map((s) => (
                <TouchableOpacity key={s} style={[styles.sortChip, sortBy === s && styles.sortChipActive]} onPress={() => setSortBy(s)}>
                  <Text style={{ color: sortBy === s ? '#FFF' : COLORS.textMuted, fontSize: 11, fontWeight: '700' }}>
                    {s === 'recent' ? '🕒 Most Recent' : s === 'upvotes' ? '👍 Most Upvoted' : '🔥 Highest Severity'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {activeFeed.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>No Active Complaints</Text>
                <Text style={styles.emptySub}>No active issues match your filters. Cleared tickets move automatically to Ticket History.</Text>
              </View>
            ) : (
              activeFeed.map((r) => {
                const imgUri = r.imageBase64 || (r.imageUrl ? `${getServerUrl()}${r.imageUrl}` : null);
                const isResolved = String(r.status || '').toUpperCase() === 'RESOLVED';
                return (
                  <TouchableOpacity key={r.id} style={styles.card} onPress={() => { setDocketReport(r); setActiveTab('docket'); }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
                      <Text style={{ color: getSeverityColor(r.severity), fontWeight: '800', fontSize: 11.5 }}>● {r.severity || 'MEDIUM'}</Text>
                      <Text style={styles.stageTag}>{r.status || 'FILED'}</Text>
                    </View>
                    <Text style={styles.cardTitle}>{r.title}</Text>
                    <Text style={styles.meta}>📂 {r.issueCategory || r.category}</Text>
                    <Text style={styles.meta}>📍 {r.address || 'Pinned location'}</Text>
                    {imgUri ? <Image source={{ uri: imgUri }} style={styles.feedThumb} /> : null}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10, flexWrap: 'wrap', gap: 6 }}>
                      <TouchableOpacity style={styles.upvoteBtn} onPress={() => handleQuickUpvote(r)}>
                        <Text style={{ color: COLORS.accent, fontWeight: '800', fontSize: 12.5 }}>👍 Upvote ({r.upvotes || 0})</Text>
                      </TouchableOpacity>
                      {isResolved && (
                        <TouchableOpacity style={[styles.upvoteBtn, { borderColor: COLORS.secondary }]} onPress={() => handleQuickAcknowledge(r)}>
                          <Text style={{ color: COLORS.success, fontWeight: '800', fontSize: 12.5 }}>✅ Acknowledge</Text>
                        </TouchableOpacity>
                      )}
                      <Text style={{ color: COLORS.textMuted, fontSize: 12 }}>💬 {(r.comments || []).length} • Open →</Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </>
        )}

        {activeTab === 'docket' && (
          <DocketView
            activeReports={reports.filter((r) => !isTicketArchived(r))}
            selectedReport={docketReport}
            onSelectReport={(r) => setDocketReport(r)}
            user={citizenUser}
            onUpdated={loadDashboardData}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView analytics={analyticsData} />
        )}

        {activeTab === 'history' && (
          <HistoryView historyList={historyList} />
        )}

        {activeTab === 'ranking' && (
          <RankingView leaderboardData={leaderboardData} onRefresh={loadDashboardData} />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            citizenUser={citizenUser}
            profilePayload={profileData}
            myReports={reports.filter((r) => String(r.userEmail || '').toLowerCase() === String(citizenUser?.email || '').toLowerCase())}
            myRankPlace={
              Math.max(
                1,
                leaderboard.findIndex((m) => String(m.email || '').toLowerCase() === String(citizenUser?.email || '').toLowerCase()) + 1
              )
            }
            tier={tier}
            myPoints={myPoints}
            onRefresh={loadDashboardData}
            onNavigateTab={setActiveTab}
            onOpenReport={(r) => { setDocketReport(r); setActiveTab('docket'); }}
            onSignOut={() => setCitizenUser(null)}
          />
        )}
      </ScrollView>
      )}

      {/* Bottom 5-Tab Navigation */}
      <View style={styles.bottomNav}>
        {CITIZEN_TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <TouchableOpacity key={t.id} style={styles.navItem} onPress={() => setActiveTab(t.id)}>
              <Text style={{ fontSize: 18 }}>{t.icon}</Text>
              <Text style={[styles.navLabel, active && { color: COLORS.accent, fontWeight: '800' }]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ReportModal
        visible={showReportModal}
        user={citizenUser}
        onClose={() => setShowReportModal(false)}
        onSubmitted={loadDashboardData}
      />

      <DetailModal
        report={selectedReport}
        user={citizenUser}
        onClose={() => setSelectedReport(null)}
        onUpdated={loadDashboardData}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg, paddingTop: 44 },
  topHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  brandTitle: { color: COLORS.textPrimary, fontSize: 20, fontWeight: '800' },
  brandSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  newBtn: { backgroundColor: COLORS.secondary, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  newBtnText: { color: '#FFF', fontWeight: '800', fontSize: 12.5 },
  searchInput: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, color: COLORS.textPrimary, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 },
  chip: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6 },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.accent },
  chipText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  sortChip: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  sortChipActive: { backgroundColor: COLORS.secondary, borderColor: COLORS.secondary },
  card: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  cardTitle: { color: COLORS.textPrimary, fontSize: 15.5, fontWeight: '800', marginBottom: 4 },
  meta: { color: COLORS.textMuted, fontSize: 12.5, marginTop: 2 },
  feedThumb: { width: '100%', height: 160, borderRadius: 10, marginTop: 8 },
  stageTag: { backgroundColor: COLORS.cardAlt, color: COLORS.accent, fontSize: 11, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  upvoteBtn: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  emptyCard: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 26, alignItems: 'center', marginTop: 12 },
  emptyTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '800', marginBottom: 6 },
  emptySub: { color: COLORS.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  fieldLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700', marginTop: 6, marginBottom: 4 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  switchLabel: { color: COLORS.textSecondary, fontSize: 14, fontWeight: '600' },
  logoutBtn: { backgroundColor: COLORS.danger, borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 8 },
  bottomNav: { flexDirection: 'row', backgroundColor: COLORS.card, borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 8, paddingBottom: 16 },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  navLabel: { color: COLORS.textMuted, fontSize: 11, marginTop: 2, fontWeight: '600' },
});
