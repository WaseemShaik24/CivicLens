import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Switch,
  Image,
  Alert,
  StyleSheet,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { COLORS } from './theme';
import { apiRequest, getServerUrl } from './api';

export default function FixerProfileView({
  officer,
  fixerToken,
  profilePayload,
  onRefresh,
  onLogout,
}) {
  const prof = profilePayload?.profile || profilePayload || officer || {};
  const stats = profilePayload?.stats || {};

  const [officerName, setOfficerName] = useState(prof.officerName || prof.name || officer?.officerName || '');
  const [phone, setPhone] = useState(prof.phone || '');
  const [serviceZone, setServiceZone] = useState(prof.serviceZone || 'Chennai Metro Zone');
  const [specialization, setSpecialization] = useState(prof.specialization || '');
  const [bio, setBio] = useState(prof.bio || '');
  const [dutyStatus, setDutyStatus] = useState(prof.onDutyStatus || 'ON_DUTY');
  const [avatarUrl, setAvatarUrl] = useState(prof.avatar || '');

  const [newTicketAlerts, setNewTicketAlerts] = useState(prof.notifications?.newTicketAlerts !== false);
  const [creditAlerts, setCreditAlerts] = useState(prof.notifications?.creditAlerts !== false);

  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showCur, setShowCur] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConf, setShowConf] = useState(false);

  const [saving, setSaving] = useState(false);
  const [detectingZone, setDetectingZone] = useState(false);

  useEffect(() => {
    const p = profilePayload?.profile || profilePayload || officer || {};
    setOfficerName(p.officerName || p.name || officer?.officerName || '');
    setPhone(p.phone || '');
    setServiceZone(p.serviceZone || 'Chennai Metro Zone');
    setSpecialization(p.specialization || '');
    setBio(p.bio || '');
    setDutyStatus(p.onDutyStatus || 'ON_DUTY');
    setAvatarUrl(p.avatar || '');
    if (p.notifications) {
      setNewTicketAlerts(p.notifications.newTicketAlerts !== false);
      setCreditAlerts(p.notifications.creditAlerts !== false);
    }
  }, [profilePayload]);

  const saveOfficerProfile = async (overrides = {}, silent = false) => {
    setSaving(true);
    try {
      const payload = {
        officerName: overrides.officerName ?? officerName.trim(),
        phone: overrides.phone ?? phone.trim(),
        serviceZone: overrides.serviceZone ?? serviceZone.trim(),
        specialization: overrides.specialization ?? specialization.trim(),
        bio: overrides.bio ?? bio.trim(),
        onDutyStatus: overrides.onDutyStatus ?? dutyStatus,
        notifications: {
          newTicketAlerts: overrides.newTicketAlerts ?? newTicketAlerts,
          creditAlerts: overrides.creditAlerts ?? creditAlerts,
        },
      };
      if (Object.prototype.hasOwnProperty.call(overrides, 'avatar')) {
        payload.avatar = overrides.avatar;
      }
      await apiRequest('/api/auth/fixer-profile', {
        method: 'PUT',
        token: fixerToken,
        body: payload,
      });
      if (!silent) Alert.alert('Profile Saved', 'Municipal Officer profile updated.');
      onRefresh?.(true);
    } catch (err) {
      Alert.alert('Update Failed', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleChangePhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Required', 'Allow photo library access to upload an avatar.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
      base64: true,
    });
    if (!res.canceled && res.assets?.[0]?.base64) {
      await saveOfficerProfile({ avatar: `data:image/jpeg;base64,${res.assets[0].base64}` }, false);
    }
  };

  const handleDetectZone = async () => {
    setDetectingZone(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('GPS Permission', 'Allow location permission to auto-detect your patrol zone.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const rev = await apiRequest(`/api/location/reverse?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}`);
      const detected = rev?.area || rev?.address || `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`;
      setServiceZone(detected);
    } catch (err) {
      Alert.alert('GPS Error', err.message);
    } finally {
      setDetectingZone(false);
    }
  };

  const handleChangePassword = async () => {
    if (!curPass || !newPass || newPass.length < 6) {
      Alert.alert('Invalid Password', 'Enter current password and a new password (min 6 chars).');
      return;
    }
    if (newPass !== confirmPass) {
      Alert.alert('Mismatch', 'New password and confirmation do not match.');
      return;
    }
    try {
      await apiRequest('/api/auth/fixer-change-password', {
        method: 'POST',
        token: fixerToken,
        body: { currentPassword: curPass, newPassword: newPass },
      });
      setCurPass('');
      setNewPass('');
      setConfirmPass('');
      Alert.alert('Updated', 'Officer password updated successfully.');
    } catch (err) {
      Alert.alert('Password Error', err.message);
    }
  };

  const resolvedAvatar = avatarUrl
    ? (avatarUrl.startsWith('http') || avatarUrl.startsWith('data:') ? avatarUrl : `${getServerUrl()}${avatarUrl}`)
    : '';
  const dutyLabel = dutyStatus === 'ON_FIELD' ? '🟡 IN FIELD' : dutyStatus === 'OFF_DUTY' ? '⚫ OFF DUTY' : '🟢 ON DUTY';
  const rankPoints = stats.rankScore ?? stats.points ?? stats.score ?? 0;
  const nextRankPts = stats.nextRankScore ?? stats.nextRankPoints ?? 40;
  const pct = Math.min(100, Math.max(8, Math.round((rankPoints / Math.max(1, nextRankPts)) * 100)));
  const badgeId = prof.badgeId || officer?.badgeId || 'GCC-FIX-101';
  const joinedYear = prof.createdAt ? new Date(prof.createdAt).getFullYear() : 2026;

  return (
    <View>
      {/* Officer Hero Banner */}
      <View style={styles.heroCard}>
        <View style={styles.heroRow}>
          <View style={{ position: 'relative' }}>
            {resolvedAvatar ? (
              <Image source={{ uri: resolvedAvatar }} style={styles.avatarImg} />
            ) : (
              <View style={styles.avatarFallback}><Text style={{ fontSize: 28 }}>🛡️</Text></View>
            )}
            <View style={[styles.onlineDot, dutyStatus === 'OFF_DUTY' && { backgroundColor: '#64748B' }]} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroName}>{officerName || 'Municipal Field Officer'}</Text>
            <Text style={styles.heroEmail}>{prof.email || officer?.email}</Text>
            <View style={styles.badgeRow}>
              <View style={styles.badgePill}><Text style={styles.badgeText}>🪪 {badgeId}</Text></View>
              <View style={styles.metaPill}><Text style={styles.metaText}>⭐ {stats.rank || 'Field Officer'}</Text></View>
              <View style={styles.dutyPill}><Text style={styles.dutyText}>{dutyLabel}</Text></View>
              <View style={styles.metaPill}><Text style={styles.metaText}>📅 Joined {joinedYear}</Text></View>
            </View>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <TouchableOpacity style={styles.photoBtn} onPress={handleChangePhoto}>
            <Text style={styles.photoBtnText}>📷 Change Photo</Text>
          </TouchableOpacity>
          {Boolean(resolvedAvatar) && (
            <TouchableOpacity style={styles.removeBtn} onPress={() => saveOfficerProfile({ avatar: '' }, false)}>
              <Text style={styles.removeText}>🗑️ Remove</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={{ marginTop: 14 }}>
          <View style={styles.rowBetween}>
            <Text style={styles.progressLbl}>Municipal Service Rank Progress</Text>
            <Text style={styles.progressPts}>{rankPoints} / {nextRankPts} pts</Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${pct}%` }]} />
          </View>
        </View>
      </View>

      {/* Real-Time Field Performance */}
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>📊 Real-Time Field Performance</Text>
            <Text style={styles.sectionSub}>Live metrics across your dispatched civic repairs</Text>
          </View>
          <TouchableOpacity style={styles.syncBtn} onPress={() => onRefresh?.(false)}>
            <Text style={styles.syncText}>🔄 Sync</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.statsGrid}>
          <View style={[styles.statBox, { borderColor: 'rgba(56,189,248,0.3)' }]}>
            <Text style={[styles.statVal, { color: COLORS.accent }]}>{stats.ticketsHandled ?? 0}</Text>
            <Text style={styles.statLbl}>TICKETS HANDLED</Text>
          </View>
          <View style={[styles.statBox, { borderColor: 'rgba(52,211,153,0.3)' }]}>
            <Text style={[styles.statVal, { color: '#34D399' }]}>{stats.clearedAndCredited ?? stats.clearedCount ?? 0}</Text>
            <Text style={styles.statLbl}>CLEARED &amp; CREDITED</Text>
          </View>
          <View style={[styles.statBox, { borderColor: 'rgba(245,158,11,0.3)' }]}>
            <Text style={[styles.statVal, { color: '#FBBF24' }]}>{stats.activeAssigned ?? stats.activeCount ?? 0}</Text>
            <Text style={styles.statLbl}>IN PROGRESS / ACK</Text>
          </View>
          <View style={[styles.statBox, { borderColor: 'rgba(16,185,129,0.35)' }]}>
            <Text style={[styles.statVal, { color: '#34D399' }]}>₹{stats.totalEarned ?? 0}</Text>
            <Text style={styles.statLbl}>CREDITED BALANCE</Text>
          </View>
        </View>
      </View>

      {/* Officer Identity & Patrol Details */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>🪪 Officer Identity &amp; Patrol Details</Text>
        <Text style={styles.sectionSub}>Saved directly to your municipal Fixer database record</Text>

        <Text style={styles.fieldLabel}>Officer Full Name</Text>
        <TextInput style={styles.input} value={officerName} onChangeText={setOfficerName} placeholder="Er. Karthik R." placeholderTextColor={COLORS.textMuted} />

        <Text style={styles.fieldLabel}>Official Badge ID (Read-only)</Text>
        <TextInput style={[styles.input, { opacity: 0.65 }]} value={badgeId} editable={false} />

        <Text style={styles.fieldLabel}>Municipal Email (Read-only)</Text>
        <TextInput style={[styles.input, { opacity: 0.65 }]} value={prof.email || officer?.email || ''} editable={false} />

        <Text style={styles.fieldLabel}>Field Duty Status</Text>
        <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10, flexWrap: 'wrap' }}>
          {[
            { id: 'ON_DUTY', label: '🟢 On Duty' },
            { id: 'ON_FIELD', label: '🟡 In Field' },
            { id: 'OFF_DUTY', label: '⚫ Off Duty' },
          ].map((d) => (
            <TouchableOpacity
              key={d.id}
              style={[styles.dutyChip, dutyStatus === d.id && styles.dutyChipActive]}
              onPress={() => { setDutyStatus(d.id); saveOfficerProfile({ onDutyStatus: d.id }, true); }}
            >
              <Text style={[styles.dutyChipText, dutyStatus === d.id && { color: COLORS.accent }]}>{d.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.fieldLabel}>Field Contact / Dispatch Mobile</Text>
        <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" placeholderTextColor={COLORS.textMuted} keyboardType="phone-pad" />

        <Text style={styles.fieldLabel}>Patrol Zone / Service Ward</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
          <TextInput style={[styles.input, { flex: 1, marginBottom: 0 }]} value={serviceZone} onChangeText={setServiceZone} placeholder="e.g. Zone 10 Chennai" placeholderTextColor={COLORS.textMuted} />
          <TouchableOpacity style={styles.gpsBtn} onPress={handleDetectZone} disabled={detectingZone}>
            <Text style={styles.gpsBtnText}>{detectingZone ? '...' : '📍 GPS'}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.fieldLabel}>Primary Crew Capability / Equipment</Text>
        <TextInput style={styles.input} value={specialization} onChangeText={setSpecialization} placeholder="Road Patching, Manhole Covers, Waste & Streetlights" placeholderTextColor={COLORS.textMuted} />

        <Text style={styles.fieldLabel}>Officer Dispatch Bio</Text>
        <TextInput style={styles.input} value={bio} onChangeText={setBio} maxLength={240} placeholder="Rapid-response municipal field crew" placeholderTextColor={COLORS.textMuted} />

        <TouchableOpacity style={styles.primaryBtn} onPress={() => saveOfficerProfile({}, false)} disabled={saving}>
          <Text style={styles.primaryBtnText}>{saving ? 'Saving...' : '💾 Save Officer Profile'}</Text>
        </TouchableOpacity>
      </View>

      {/* Real-Time Dispatch Notifications */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>🔔 Real-Time Dispatch Notifications</Text>
        <Text style={styles.sectionSub}>Instant alerts when citizens file issues or credit your allowance account</Text>

        <View style={styles.toggleRow}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.toggleTitle}>New Filed Civic Issue Alerts</Text>
            <Text style={styles.toggleSub}>Show live dispatch notice whenever a citizen submits a new ticket</Text>
          </View>
          <Switch value={newTicketAlerts} onValueChange={(v) => { setNewTicketAlerts(v); saveOfficerProfile({ newTicketAlerts: v }, true); }} />
        </View>

        <View style={[styles.toggleRow, { borderBottomWidth: 0 }]}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.toggleTitle}>Citizen Clearance &amp; Account Credit Alerts</Text>
            <Text style={styles.toggleSub}>Notify immediately when a citizen confirms clearance and sanctions credit</Text>
          </View>
          <Switch value={creditAlerts} onValueChange={(v) => { setCreditAlerts(v); saveOfficerProfile({ creditAlerts: v }, true); }} />
        </View>
      </View>

      {/* Officer Security & Password */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>🔐 Officer Security &amp; Password</Text>
        <Text style={styles.sectionSub}>Update your Municipal Officer sign-in password</Text>

        <Text style={styles.fieldLabel}>Current Officer Password</Text>
        <View style={styles.secretRow}>
          <TextInput style={[styles.input, { flex: 1, marginBottom: 0 }]} value={curPass} onChangeText={setCurPass} secureTextEntry={!showCur} placeholder="Enter current password" placeholderTextColor={COLORS.textMuted} />
          <TouchableOpacity style={styles.eyeBtn} onPress={() => setShowCur(!showCur)}><Text>{showCur ? '🙈' : '👁️'}</Text></TouchableOpacity>
        </View>

        <Text style={styles.fieldLabel}>New Password (min 6 chars)</Text>
        <View style={styles.secretRow}>
          <TextInput style={[styles.input, { flex: 1, marginBottom: 0 }]} value={newPass} onChangeText={setNewPass} secureTextEntry={!showNew} placeholder="Enter new password" placeholderTextColor={COLORS.textMuted} />
          <TouchableOpacity style={styles.eyeBtn} onPress={() => setShowNew(!showNew)}><Text>{showNew ? '🙈' : '👁️'}</Text></TouchableOpacity>
        </View>

        <Text style={styles.fieldLabel}>Confirm New Password</Text>
        <View style={styles.secretRow}>
          <TextInput style={[styles.input, { flex: 1, marginBottom: 0 }]} value={confirmPass} onChangeText={setConfirmPass} secureTextEntry={!showConf} placeholder="Re-enter new password" placeholderTextColor={COLORS.textMuted} />
          <TouchableOpacity style={styles.eyeBtn} onPress={() => setShowConf(!showConf)}><Text>{showConf ? '🙈' : '👁️'}</Text></TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.primaryBtn} onPress={handleChangePassword}>
          <Text style={styles.primaryBtnText}>🔑 Update Officer Password</Text>
        </TouchableOpacity>
      </View>

      {/* End Municipal Fixer Session */}
      <View style={styles.dangerCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.toggleTitle}>End Municipal Fixer Session</Text>
          <Text style={styles.toggleSub}>Sign out of Gov Fixer Portal on this device</Text>
        </View>
        <TouchableOpacity style={styles.signOutBtn} onPress={onLogout}>
          <Text style={styles.signOutText}>🚪 Sign Out</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heroCard: { backgroundColor: '#0E223A', borderColor: 'rgba(251,191,36,0.35)', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarImg: { width: 70, height: 70, borderRadius: 35, borderWidth: 2, borderColor: '#FBBF24' },
  avatarFallback: { width: 70, height: 70, borderRadius: 35, backgroundColor: '#78350F', borderWidth: 2, borderColor: '#FBBF24', alignItems: 'center', justifyContent: 'center' },
  onlineDot: { position: 'absolute', right: 2, bottom: 2, width: 14, height: 14, borderRadius: 7, backgroundColor: '#10B981', borderWidth: 2, borderColor: '#0E223A' },
  heroName: { color: COLORS.textPrimary, fontSize: 16.5, fontWeight: '800' },
  heroEmail: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  badgePill: { backgroundColor: 'rgba(56,189,248,0.14)', borderColor: 'rgba(56,189,248,0.35)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { color: COLORS.accent, fontSize: 10.5, fontWeight: '800' },
  metaPill: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  metaText: { color: COLORS.textSecondary, fontSize: 10.5, fontWeight: '700' },
  dutyPill: { backgroundColor: 'rgba(52,211,153,0.12)', borderColor: 'rgba(52,211,153,0.4)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 7, paddingVertical: 2 },
  dutyText: { color: '#34D399', fontSize: 10.5, fontWeight: '800' },
  photoBtn: { backgroundColor: 'rgba(56,189,248,0.16)', borderColor: 'rgba(56,189,248,0.4)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  photoBtnText: { color: COLORS.accent, fontSize: 12, fontWeight: '800' },
  removeBtn: { backgroundColor: 'rgba(239,68,68,0.15)', borderColor: 'rgba(239,68,68,0.35)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  removeText: { color: '#FCA5A5', fontSize: 12, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  progressLbl: { color: COLORS.textSecondary, fontSize: 11.5, fontWeight: '700' },
  progressPts: { color: '#FBBF24', fontSize: 11.5, fontWeight: '800' },
  progressTrack: { height: 8, backgroundColor: COLORS.cardAlt, borderRadius: 6, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#F59E0B', borderRadius: 6 },
  card: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 15, fontWeight: '800' },
  sectionSub: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2, marginBottom: 10 },
  syncBtn: { backgroundColor: 'rgba(56,189,248,0.12)', borderColor: 'rgba(56,189,248,0.3)', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  syncText: { color: COLORS.accent, fontSize: 11.5, fontWeight: '800' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statBox: { width: '48%', backgroundColor: COLORS.cardAlt, borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' },
  statVal: { fontSize: 21, fontWeight: '800' },
  statLbl: { color: COLORS.textMuted, fontSize: 9.5, fontWeight: '800', marginTop: 4 },
  fieldLabel: { color: COLORS.textSecondary, fontSize: 11.5, fontWeight: '700', marginBottom: 4, marginTop: 4 },
  input: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, color: COLORS.textPrimary, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 },
  dutyChip: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  dutyChipActive: { borderColor: COLORS.accent, backgroundColor: '#0E2A47' },
  dutyChipText: { color: COLORS.textSecondary, fontSize: 11.5, fontWeight: '700' },
  gpsBtn: { backgroundColor: 'rgba(56,189,248,0.14)', borderColor: 'rgba(56,189,248,0.35)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center' },
  gpsBtnText: { color: COLORS.accent, fontWeight: '800', fontSize: 12 },
  primaryBtn: { backgroundColor: COLORS.secondary, borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 6 },
  primaryBtnText: { color: '#FFF', fontWeight: '800', fontSize: 13.5 },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  toggleTitle: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '700' },
  toggleSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  secretRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  eyeBtn: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center' },
  dangerCard: { backgroundColor: 'rgba(239,68,68,0.05)', borderColor: 'rgba(239,68,68,0.35)', borderWidth: 1, borderRadius: 14, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  signOutBtn: { backgroundColor: 'rgba(239,68,68,0.2)', borderColor: 'rgba(239,68,68,0.45)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 9 },
  signOutText: { color: '#FCA5A5', fontWeight: '800', fontSize: 12 },
});
