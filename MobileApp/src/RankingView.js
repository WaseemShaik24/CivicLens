import React from 'react';
import { View, Text, TouchableOpacity, Image, StyleSheet } from 'react-native';
import { COLORS } from './theme';
import { getServerUrl } from './api';

const FALLBACK_TIERS = [
  { icon: '🌱', name: 'Civic Starter', label: '0–49 pts', color: '#94A3B8' },
  { icon: '🛡️', name: 'Neighborhood Guardian', label: '50–149 pts', color: '#34D399' },
  { icon: '🧭', name: 'Civic Scout', label: '150–299 pts', color: '#38BDF8' },
  { icon: '🔍', name: 'City Auditor', label: '300–549 pts', color: '#A78BFA' },
  { icon: '⚡', name: 'Metro Sentinel', label: '550–999 pts', color: '#F59E0B' },
  { icon: '👑', name: 'Civic Champion', label: '1000+ pts', color: '#FBBF24' },
];

function AvatarBadge({ member, size = 44 }) {
  const raw = member?.avatar || '';
  const uri = raw
    ? (raw.startsWith('http') || raw.startsWith('data:') ? raw : `${getServerUrl()}${raw}`)
    : '';
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: COLORS.accent }}
      />
    );
  }
  const initial = String(member?.name || member?.email || 'C').trim().charAt(0).toUpperCase();
  return (
    <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={{ color: '#FFF', fontWeight: '800', fontSize: Math.round(size * 0.42) }}>{initial}</Text>
    </View>
  );
}

export default function RankingView({ leaderboardData, onRefresh }) {
  const members = Array.isArray(leaderboardData?.members) ? leaderboardData.members : [];
  const tiers = Array.isArray(leaderboardData?.tiers) && leaderboardData.tiers.length > 0
    ? leaderboardData.tiers
    : FALLBACK_TIERS;
  const totalMembers = leaderboardData?.totalMembers || members.length;
  const me = leaderboardData?.currentUser || null;
  const top3 = members.slice(0, 3);
  const medals = ['🥇 #1 Place', '🥈 #2 Place', '🥉 #3 Place'];

  return (
    <View>
      {/* Header + Refresh Button */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.pageTitle}>🏆 Community Citizen Ranking &amp; Leaderboard</Text>
          <Text style={styles.pageSub}>
            Earn Civic Reputation points by reporting defects, confirming issues, and acknowledging clearances
          </Text>
        </View>
        <TouchableOpacity style={styles.refreshBtn} onPress={() => onRefresh?.(false)}>
          <Text style={styles.refreshBtnText}>🔄 Refresh</Text>
        </TouchableOpacity>
      </View>

      {/* Your Current Community Place Hero Card */}
      <View style={styles.heroCard}>
        {me ? (
          <View style={styles.heroRow}>
            <AvatarBadge member={me} size={58} />
            <View style={{ flex: 1 }}>
              <Text style={styles.heroEyebrow}>YOUR CURRENT COMMUNITY PLACE</Text>
              <Text style={styles.heroPlace}>
                #{me.place} of {totalMembers} • {me.tierIcon} {me.tier}
              </Text>
              <Text style={styles.heroMeta}>
                {me.name} • {me.reported ?? 0} Reports • {me.cleared ?? 0} Cleared • {me.acksGiven ?? 0} Clearances Acked
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.heroPts}>{me.points ?? 0} pts</Text>
              <Text style={styles.heroNext}>
                {me.nextTier ? `${me.pointsToNext} pts to ${me.nextTier}` : 'Top Tier!'}
              </Text>
            </View>
          </View>
        ) : (
          <Text style={styles.pageSub}>
            Report an issue or confirm a clearance to claim your place on the CivicLens Community Leaderboard!
          </Text>
        )}
      </View>

      {/* Civic Rank Tiers & Points Guide */}
      <View style={styles.card}>
        <Text style={styles.cardTitle}>🎖️ Civic Rank Tiers &amp; Points Guide</Text>
        <Text style={styles.pointsGuide}>+25 Report • +30 Cleared • +20 Clearance Ack • +5 Upvote</Text>
        <View style={styles.tiersGrid}>
          {tiers.map((t, idx) => (
            <View key={idx} style={[styles.tierCard, { borderColor: `${t.color || COLORS.accent}55` }]}>
              <Text style={{ fontSize: 22 }}>{t.icon}</Text>
              <Text style={[styles.tierName, { color: t.color || COLORS.accent }]}>{t.name}</Text>
              <Text style={styles.tierRange}>{t.label}</Text>
            </View>
          ))}
        </View>
      </View>

      {/* Top 3 Podium */}
      {top3.length > 0 && (
        <View style={styles.podiumWrap}>
          {top3.map((m, i) => (
            <View
              key={m.email || i}
              style={[
                styles.podiumCard,
                i === 0 && { borderColor: 'rgba(251,191,36,0.55)' },
              ]}
            >
              <Text style={[styles.medalText, { color: i === 0 ? '#FBBF24' : '#CBD5E1' }]}>
                {medals[i]}
              </Text>
              <AvatarBadge member={m} size={52} />
              <Text style={styles.podiumName} numberOfLines={1}>
                {m.name} {m.isCurrentUser ? '(You)' : ''}
              </Text>
              <Text style={styles.podiumWard} numberOfLines={1}>
                📍 {m.wardZone || 'Community Zone'}
              </Text>
              <View style={[styles.tierPill, { borderColor: `${m.tierColor || COLORS.accent}66` }]}>
                <Text style={[styles.tierPillText, { color: m.tierColor || COLORS.accent }]}>
                  {m.tierIcon} {m.tier}
                </Text>
              </View>
              <Text style={styles.podiumPts}>{m.points ?? 0} pts</Text>
              <Text style={styles.podiumStats}>
                {m.reported ?? 0} filed • {m.cleared ?? 0} cleared • {m.acksGiven ?? 0} acks
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* All Community Members by Rank */}
      <View style={styles.card}>
        <View style={styles.listHeader}>
          <Text style={styles.cardTitle}>📋 All Community Members by Rank</Text>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>
              {totalMembers} {totalMembers === 1 ? 'Citizen' : 'Citizens'}
            </Text>
          </View>
        </View>

        {members.length === 0 ? (
          <Text style={styles.pageSub}>No community citizens ranked yet.</Text>
        ) : (
          members.map((m, idx) => (
            <View key={m.email || idx} style={[styles.rankRow, m.isCurrentUser && styles.rankRowMe]}>
              <Text style={[styles.placeNum, (m.place || idx + 1) <= 3 && { color: '#FBBF24' }]}>
                #{m.place || idx + 1}
              </Text>
              <AvatarBadge member={m} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.rowName} numberOfLines={1}>{m.name}</Text>
                  {m.isCurrentUser && (
                    <View style={styles.youBadge}><Text style={styles.youText}>YOU</Text></View>
                  )}
                  <Text style={[styles.rowTier, { color: m.tierColor || COLORS.accent }]}>
                    {m.tierIcon} {m.tier}
                  </Text>
                </View>
                <Text style={styles.rowMeta} numberOfLines={2}>
                  {m.maskedEmail || ''} • 📍 {m.wardZone || 'Citywide'} • {m.reported ?? 0} filed • {m.cleared ?? 0} cleared • {m.acksGiven ?? 0} acks
                </Text>
              </View>
              <Text style={styles.rowPts}>{m.points ?? 0} pts</Text>
            </View>
          ))
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, marginBottom: 12 },
  pageTitle: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '800' },
  pageSub: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 3, lineHeight: 16 },
  refreshBtn: { backgroundColor: 'rgba(251,191,36,0.16)', borderColor: 'rgba(251,191,36,0.45)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  refreshBtnText: { color: '#FDE68A', fontSize: 11.5, fontWeight: '800' },
  heroCard: { backgroundColor: '#0E223A', borderColor: 'rgba(56,189,248,0.35)', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heroEyebrow: { color: '#FDE68A', fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  heroPlace: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '800', marginTop: 2 },
  heroMeta: { color: COLORS.textMuted, fontSize: 11, marginTop: 3 },
  heroPts: { color: COLORS.accent, fontSize: 18, fontWeight: '800' },
  heroNext: { color: '#34D399', fontSize: 10.5, fontWeight: '700', marginTop: 2, textAlign: 'right' },
  card: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  cardTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '800' },
  pointsGuide: { color: COLORS.textMuted, fontSize: 11, marginTop: 3, marginBottom: 10 },
  tiersGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tierCard: { width: '48%', backgroundColor: COLORS.cardAlt, borderWidth: 1, borderRadius: 12, padding: 10, alignItems: 'center' },
  tierName: { fontSize: 12.5, fontWeight: '800', marginTop: 4, textAlign: 'center' },
  tierRange: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  podiumWrap: { gap: 10, marginBottom: 12 },
  podiumCard: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 14, alignItems: 'center' },
  medalText: { fontSize: 13, fontWeight: '800', marginBottom: 8 },
  podiumName: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '800', marginTop: 8 },
  podiumWard: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2 },
  tierPill: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, marginTop: 8, backgroundColor: COLORS.cardAlt },
  tierPillText: { fontSize: 11.5, fontWeight: '800' },
  podiumPts: { color: COLORS.accent, fontSize: 18, fontWeight: '800', marginTop: 8 },
  podiumStats: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 },
  countBadge: { backgroundColor: 'rgba(56,189,248,0.12)', borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4 },
  countBadgeText: { color: COLORS.accent, fontSize: 11, fontWeight: '800' },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 12, padding: 10, marginBottom: 8 },
  rankRowMe: { borderColor: COLORS.accent, backgroundColor: '#0E223A' },
  placeNum: { minWidth: 28, textAlign: 'center', fontWeight: '800', fontSize: 13.5, color: COLORS.textMuted },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  rowName: { color: COLORS.textPrimary, fontSize: 13.5, fontWeight: '800' },
  youBadge: { backgroundColor: 'rgba(56,189,248,0.2)', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  youText: { color: COLORS.accent, fontSize: 9.5, fontWeight: '800' },
  rowTier: { fontSize: 11, fontWeight: '700' },
  rowMeta: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  rowPts: { color: COLORS.accent, fontWeight: '800', fontSize: 13.5 },
  avatarFallback: { backgroundColor: '#1E3A8A', borderWidth: 1.5, borderColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' },
});
