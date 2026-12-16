import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Switch,
  Image,
  Alert,
  Modal,
  Share,
  StyleSheet,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { COLORS } from './theme';
import { apiRequest, getServerUrl } from './api';

export default function ProfileView({
  citizenUser,
  profilePayload,
  myReports,
  myRankPlace,
  tier,
  myPoints,
  onRefresh,
  onNavigateTab,
  onOpenReport,
  onSignOut,
}) {
  const prof = profilePayload?.profile || {};
  const stats = profilePayload?.stats || {};

  const [name, setName] = useState(prof.name || citizenUser?.name || '');
  const [phone, setPhone] = useState(prof.phone || '');
  const [wardZone, setWardZone] = useState(prof.wardZone || '');
  const [bio, setBio] = useState(prof.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(prof.avatar || '');

  const [pushBrowser, setPushBrowser] = useState(Boolean(prof.notifications?.pushBrowser));
  const [lifecycleAlerts, setLifecycleAlerts] = useState(prof.notifications?.lifecycleAlerts !== false);
  const [nearbyRadiusKm, setNearbyRadiusKm] = useState(Number(prof.notifications?.nearbyRadiusKm) || 3);
  const [anonymousByDefault, setAnonymousByDefault] = useState(Boolean(prof.notifications?.anonymousByDefault));

  const [themePref, setThemePref] = useState(prof.preferences?.theme || 'dark');
  const [mapLayerPref, setMapLayerPref] = useState(prof.preferences?.defaultMapLayer || 'streets');

  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showCur, setShowCur] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConf, setShowConf] = useState(false);

  const [saving, setSaving] = useState(false);
  const [detectingWard, setDetectingWard] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  useEffect(() => {
    setName(prof.name || citizenUser?.name || '');
    setPhone(prof.phone || '');
    setWardZone(prof.wardZone || '');
    setBio(prof.bio || '');
    setAvatarUrl(prof.avatar || '');
    if (prof.notifications) {
      setPushBrowser(Boolean(prof.notifications.pushBrowser));
      setLifecycleAlerts(prof.notifications.lifecycleAlerts !== false);
      setNearbyRadiusKm(Number(prof.notifications.nearbyRadiusKm) || 3);
      setAnonymousByDefault(Boolean(prof.notifications.anonymousByDefault));
    }
    if (prof.preferences) {
      setThemePref(prof.preferences.theme || 'dark');
      setMapLayerPref(prof.preferences.defaultMapLayer || 'streets');
    }
  }, [profilePayload]);

  const saveProfileToServer = async (overrides = {}, silent = false) => {
    setSaving(true);
    try {
      const payload = {
        email: citizenUser?.email,
        name: overrides.name ?? name,
        phone: overrides.phone ?? phone,
        wardZone: overrides.wardZone ?? wardZone,
        bio: overrides.bio ?? bio,
        notifications: {
          pushBrowser: overrides.pushBrowser ?? pushBrowser,
          lifecycleAlerts: overrides.lifecycleAlerts ?? lifecycleAlerts,
          nearbyRadiusKm: overrides.nearbyRadiusKm ?? nearbyRadiusKm,
          anonymousByDefault: overrides.anonymousByDefault ?? anonymousByDefault,
        },
        preferences: {
          theme: overrides.themePref ?? themePref,
          defaultMapLayer: overrides.mapLayerPref ?? mapLayerPref,
        },
      };
      if (Object.prototype.hasOwnProperty.call(overrides, 'avatar')) {
        payload.avatar = overrides.avatar;
      }
      await apiRequest('/api/auth/profile', { method: 'PUT', body: payload, token: citizenUser?.citizenToken });
      if (!silent) Alert.alert('Saved', 'Citizen profile & preferences updated.');
      onRefresh?.(true);
    } catch (err) {
      Alert.alert('Save Failed', err.message);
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
      const dataUrl = `data:image/jpeg;base64,${res.assets[0].base64}`;
      await saveProfileToServer({ avatar: dataUrl }, false);
    }
  };

  const handleRemoveAvatar = () => {
    Alert.alert('Remove Photo', 'Remove your profile avatar?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => saveProfileToServer({ avatar: '' }, false) },
    ]);
  };

  const handleDetectWard = async () => {
    setDetectingWard(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('GPS Permission', 'Allow location permission to auto-detect your ward.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const rev = await apiRequest(`/api/location/reverse?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}`);
      const detected = rev?.area || rev?.address || `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`;
      setWardZone(detected);
    } catch (err) {
      Alert.alert('GPS Error', err.message);
    } finally {
      setDetectingWard(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (!newPass || newPass.length < 6) {
      Alert.alert('Invalid Password', 'New password must be at least 6 characters.');
      return;
    }
    if (newPass !== confirmPass) {
      Alert.alert('Mismatch', 'New password and confirmation do not match.');
      return;
    }
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        token: citizenUser?.citizenToken,
        body: { email: citizenUser?.email, currentPassword: curPass, newPassword: newPass },
      });
      setCurPass('');
      setNewPass('');
      setConfirmPass('');
      Alert.alert('Success', 'Password updated successfully.');
    } catch (err) {
      Alert.alert('Password Update Failed', err.message);
    }
  };

  const handleExportJson = async () => {
    try {
      const json = JSON.stringify({
        exportedAt: new Date().toISOString(),
        citizen: citizenUser?.email,
        stats,
        reports: myReports,
      }, null, 2);
      await Share.share({ title: 'CivicLens My Reports (JSON)', message: json });
    } catch (err) {
      Alert.alert('Export Error', err.message);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') {
      Alert.alert('Confirmation Required', 'Type DELETE in uppercase to permanently remove your account.');
      return;
    }
    try {
      await apiRequest('/api/auth/profile', {
        method: 'DELETE',
        token: citizenUser?.citizenToken,
        body: { email: citizenUser?.email, confirmText: 'DELETE' },
      });
      setShowDeleteModal(false);
      onSignOut?.();
    } catch (err) {
      Alert.alert('Delete Failed', err.message);
    }
  };

  const points = stats.points ?? myPoints ?? 0;
  const nextPts = stats.nextTierPoints ?? 50;
  const pct = Math.min(100, Math.max(6, Math.round((points / Math.max(1, nextPts)) * 100)));
  const memberYear = prof.createdAt ? new Date(prof.createdAt).getFullYear() : 2026;
  const providersLabel = Array.isArray(prof.providers) && prof.providers.includes('google') ? '🔗 Google Account' : '🔐 Password Account';
  const resolvedAvatar = avatarUrl
    ? (avatarUrl.startsWith('http') || avatarUrl.startsWith('data:') ? avatarUrl : `${getServerUrl()}${avatarUrl}`)
    : '';

  return (
    <View>
      {/* Header & Live Sync Pill */}
      <View style={styles.hubHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.hubTitle}>Citizen Profile &amp; Account Hub</Text>
          <Text style={styles.hubSub}>Real-time identity, neighborhood alerts &amp; civic impact analytics</Text>
        </View>
        <View style={styles.syncPill}>
          <Text style={styles.syncPillText}>🟢 Live Synced</Text>
        </View>
      </View>

      {/* SECTION 0: REAL-TIME PROFILE HERO BANNER */}
      <View style={styles.card}>
        <View style={styles.heroRow}>
          <View style={styles.avatarWrap}>
            {resolvedAvatar ? (
              <Image source={{ uri: resolvedAvatar }} style={styles.avatarImg} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={{ fontSize: 30 }}>👤</Text>
              </View>
            )}
            <View style={styles.onlineDot} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroName}>{name || 'Citizen Reporter'}</Text>
            <Text style={styles.heroEmail}>{citizenUser?.email}</Text>
            <View style={styles.badgeRow}>
              <View style={styles.tierPill}>
                <Text style={styles.tierPillText}>{tier?.icon || '🌱'} {stats.tier || tier?.name || 'Civic Starter'}</Text>
              </View>
              <TouchableOpacity style={styles.rankPill} onPress={() => onNavigateTab?.('ranking')}>
                <Text style={styles.rankPillText}>🏆 Rank #{myRankPlace || 1}</Text>
              </TouchableOpacity>
              <View style={styles.metaPill}>
                <Text style={styles.metaPillText}>{providersLabel}</Text>
              </View>
              <View style={styles.metaPill}>
                <Text style={styles.metaPillText}>📅 Member {memberYear}</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <TouchableOpacity style={styles.photoBtn} onPress={handleChangePhoto}>
            <Text style={styles.photoBtnText}>📷 Change Photo</Text>
          </TouchableOpacity>
          {Boolean(resolvedAvatar) && (
            <TouchableOpacity style={styles.removePhotoBtn} onPress={handleRemoveAvatar}>
              <Text style={styles.removePhotoText}>🗑️ Remove</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={{ marginTop: 14 }}>
          <View style={styles.rowBetween}>
            <Text style={styles.progressLabel}>Civic Reputation Progress</Text>
            <Text style={styles.progressPts}>{points} / {nextPts} pts to next tier</Text>
          </View>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${pct}%` }]} />
          </View>
        </View>
      </View>

      {/* SECTION 1: REAL-TIME CIVIC IMPACT */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>📊 Real-Time Civic Impact</Text>
            <Text style={styles.sectionSub}>Updates automatically as issues are filed, fixed, and cleared</Text>
          </View>
          <TouchableOpacity style={styles.smallSyncBtn} onPress={() => onRefresh?.(false)}>
            <Text style={styles.smallSyncText}>🔄 Sync</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.statsGrid}>
          <View style={[styles.statBox, { borderColor: 'rgba(56,189,248,0.35)' }]}>
            <Text style={[styles.statVal, { color: COLORS.accent }]}>{stats.reported ?? myReports.length}</Text>
            <Text style={styles.statLbl}>REPORTS FILED</Text>
          </View>
          <View style={[styles.statBox, { borderColor: 'rgba(52,211,153,0.35)' }]}>
            <Text style={[styles.statVal, { color: '#34D399' }]}>{stats.cleared ?? 0}</Text>
            <Text style={styles.statLbl}>CLEARED &amp; ARCHIVED</Text>
          </View>
          <View style={[styles.statBox, { borderColor: 'rgba(245,158,11,0.35)' }]}>
            <Text style={[styles.statVal, { color: '#FBBF24' }]}>{stats.active ?? 0}</Text>
            <Text style={styles.statLbl}>ACTIVE / OPEN</Text>
          </View>
          <View style={[styles.statBox, { borderColor: 'rgba(167,139,250,0.35)' }]}>
            <Text style={[styles.statVal, { color: '#C4B5FD' }]}>{(stats.acksGiven ?? 0) + (stats.upvotesGiven ?? 0)}</Text>
            <Text style={styles.statLbl}>ACKS &amp; UPVOTES</Text>
          </View>
        </View>
      </View>

      {/* SECTION 2: PERSONAL & NEIGHBORHOOD DETAILS */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>👤 Personal &amp; Neighborhood Details</Text>
        <Text style={styles.sectionSub}>Saved to your Citizen account database for faster ticket filing &amp; alerts</Text>

        <Text style={styles.fieldLabel}>Citizen Display Name</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Waseem Shaik" placeholderTextColor={COLORS.textMuted} />

        <Text style={styles.fieldLabel}>Registered Email (Read-only)</Text>
        <TextInput style={[styles.input, { opacity: 0.65 }]} value={citizenUser?.email || ''} editable={false} />

        <Text style={styles.fieldLabel}>Mobile / SMS Alert Number</Text>
        <TextInput style={styles.input} value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" placeholderTextColor={COLORS.textMuted} keyboardType="phone-pad" />

        <Text style={styles.fieldLabel}>Home Ward / Neighborhood Zone</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
          <TextInput style={[styles.input, { flex: 1, marginBottom: 0 }]} value={wardZone} onChangeText={setWardZone} placeholder="e.g. Poonamallee / T. Nagar, Chennai" placeholderTextColor={COLORS.textMuted} />
          <TouchableOpacity style={styles.gpsBtn} onPress={handleDetectWard} disabled={detectingWard}>
            <Text style={styles.gpsBtnText}>{detectingWard ? '...' : '📍 GPS'}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.fieldLabel}>Civic Bio / Community Role</Text>
        <TextInput style={styles.input} value={bio} onChangeText={setBio} maxLength={240} placeholder="e.g. Daily commuter & neighborhood road safety volunteer" placeholderTextColor={COLORS.textMuted} />

        <TouchableOpacity style={styles.primaryBtn} onPress={() => saveProfileToServer({}, false)} disabled={saving}>
          <Text style={styles.primaryBtnText}>{saving ? 'Saving...' : '💾 Save Profile Changes'}</Text>
        </TouchableOpacity>
      </View>

      {/* SECTION 3: REAL-TIME NOTIFICATIONS & PRIVACY */}
      <View style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sectionTitle}>🔔 Real-Time Notifications &amp; Privacy</Text>
            <Text style={styles.sectionSub}>Live alerts when your tickets move stages</Text>
          </View>
          <TouchableOpacity
            style={styles.testAlertBtn}
            onPress={() => Alert.alert('🔔 CivicLens Live Alert', 'Real-time ticket lifecycle notifications are active for your account.')}
          >
            <Text style={styles.testAlertText}>🔔 Test Live Alert</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.toggleRow}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.toggleTitle}>Push Notifications</Text>
            <Text style={styles.toggleSub}>Popup alerts when a Government Fixer updates or resolves an issue</Text>
          </View>
          <Switch
            value={pushBrowser}
            onValueChange={(v) => { setPushBrowser(v); saveProfileToServer({ pushBrowser: v }, true); }}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.toggleTitle}>Ticket Lifecycle Status Alerts</Text>
            <Text style={styles.toggleSub}>Instant notifications on Active, Action Seen, and Resolved transitions</Text>
          </View>
          <Switch
            value={lifecycleAlerts}
            onValueChange={(v) => { setLifecycleAlerts(v); saveProfileToServer({ lifecycleAlerts: v }, true); }}
          />
        </View>

        <View style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border }}>
          <Text style={styles.toggleTitle}>Nearby Civic Hazard Watch Radius</Text>
          <Text style={styles.toggleSub}>Notify when new critical hazards are reported near your area</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            {[1, 3, 5, 10].map((km) => {
              const active = nearbyRadiusKm === km;
              return (
                <TouchableOpacity
                  key={km}
                  style={[styles.radiusChip, active && styles.radiusChipActive]}
                  onPress={() => { setNearbyRadiusKm(km); saveProfileToServer({ nearbyRadiusKm: km }, true); }}
                >
                  <Text style={[styles.radiusText, active && { color: COLORS.accent }]}>{km} km</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        <View style={[styles.toggleRow, { borderBottomWidth: 0 }]}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <Text style={styles.toggleTitle}>Default Anonymous Identity on Public Feed</Text>
            <Text style={styles.toggleSub}>Hide display name on public feed cards while keeping audit logs verified</Text>
          </View>
          <Switch
            value={anonymousByDefault}
            onValueChange={(v) => { setAnonymousByDefault(v); saveProfileToServer({ anonymousByDefault: v }, true); }}
          />
        </View>
      </View>

      {/* SECTION 4: MY RECENT ACTIVITY */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>📋 My Recent Activity</Text>
        <Text style={styles.sectionSub}>Tap any item to open it in Complaint Docket</Text>
        {myReports.length === 0 ? (
          <Text style={styles.sectionSub}>No reports filed from this account yet.</Text>
        ) : (
          myReports.slice(0, 4).map((r) => (
            <TouchableOpacity key={r.id} style={styles.activityItem} onPress={() => onOpenReport?.(r)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.activityTitle}>{r.title || r.category}</Text>
                <Text style={styles.activityMeta}>{r.id} • {r.status}</Text>
              </View>
              <Text style={{ color: COLORS.accent, fontWeight: '800', fontSize: 12 }}>Open →</Text>
            </TouchableOpacity>
          ))
        )}
      </View>

      {/* SECTION 5: SECURITY & PASSWORD */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>🔐 Security &amp; Password</Text>
        <Text style={styles.sectionSub}>Update your Citizen account sign-in password</Text>

        <Text style={styles.fieldLabel}>Current Password</Text>
        <View style={styles.secretRow}>
          <TextInput style={[styles.input, { flex: 1, marginBottom: 0 }]} value={curPass} onChangeText={setCurPass} secureTextEntry={!showCur} placeholder="Current password (blank if Google-only)" placeholderTextColor={COLORS.textMuted} />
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

        <TouchableOpacity style={styles.primaryBtn} onPress={handleUpdatePassword}>
          <Text style={styles.primaryBtnText}>🔑 Update Password</Text>
        </TouchableOpacity>
      </View>

      {/* SECTION 6: APP PREFERENCES */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>⚙️ App Preferences</Text>
        <Text style={styles.fieldLabel}>Theme Mode</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
          {[{ id: 'dark', label: '🌙 Dark Theme' }, { id: 'light', label: '☀️ Light Theme' }].map((opt) => (
            <TouchableOpacity
              key={opt.id}
              style={[styles.radiusChip, themePref === opt.id && styles.radiusChipActive]}
              onPress={() => { setThemePref(opt.id); saveProfileToServer({ themePref: opt.id }, true); }}
            >
              <Text style={[styles.radiusText, themePref === opt.id && { color: COLORS.accent }]}>{opt.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.fieldLabel}>Default Map Layer</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[
            { id: 'streets', label: '🗺️ Street Map' },
            { id: 'satellite', label: '🛰️ Satellite' },
            { id: 'dark', label: '🌃 Dark Canvas' },
          ].map((opt) => (
            <TouchableOpacity
              key={opt.id}
              style={[styles.radiusChip, mapLayerPref === opt.id && styles.radiusChipActive]}
              onPress={() => { setMapLayerPref(opt.id); saveProfileToServer({ mapLayerPref: opt.id }, true); }}
            >
              <Text style={[styles.radiusText, mapLayerPref === opt.id && { color: COLORS.accent }]}>{opt.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* SECTION 7: PRIVACY & DATA MANAGEMENT */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>🔒 Privacy &amp; Data Management</Text>
        <Text style={styles.sectionSub}>Export a complete JSON snapshot of all reports, geotags, and audit metadata filed from this account.</Text>
        <TouchableOpacity style={styles.photoBtn} onPress={handleExportJson}>
          <Text style={styles.photoBtnText}>📥 Download My Reports (JSON)</Text>
        </TouchableOpacity>
      </View>

      {/* SECTION 8: DANGER ZONE */}
      <View style={styles.dangerCard}>
        <Text style={[styles.sectionTitle, { color: '#FCA5A5' }]}>⚠️ Danger Zone</Text>
        <View style={styles.dangerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Sign Out of Account</Text>
            <Text style={styles.toggleSub}>End your active citizen reporting session on this device</Text>
          </View>
          <TouchableOpacity style={styles.signOutBtn} onPress={onSignOut}>
            <Text style={styles.signOutText}>🚪 Sign Out</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.dangerRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.toggleTitle, { color: '#EF4444' }]}>Delete Citizen Account</Text>
            <Text style={styles.toggleSub}>Permanently delete your Citizen account credentials</Text>
          </View>
          <TouchableOpacity style={styles.deleteBtn} onPress={() => setShowDeleteModal(true)}>
            <Text style={styles.signOutText}>🗑️ Delete Account</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ABOUT FOOTER */}
      <View style={styles.footer}>
        <Text style={styles.footerTitle}>CivicLens v1.0.0</Text>
        <Text style={styles.footerSub}>AI-Powered Municipal Infrastructure Auditor</Text>
      </View>

      <Modal visible={showDeleteModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={[styles.sectionTitle, { color: '#FCA5A5' }]}>Confirm Account Deletion</Text>
            <Text style={[styles.sectionSub, { marginTop: 6 }]}>Type DELETE to permanently remove your Citizen account:</Text>
            <TextInput
              style={[styles.input, { marginTop: 10 }]}
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              placeholder="DELETE"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="characters"
            />
            <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
              <TouchableOpacity style={styles.radiusChip} onPress={() => setShowDeleteModal(false)}>
                <Text style={styles.radiusText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.deleteBtn} onPress={handleDeleteAccount}>
                <Text style={styles.signOutText}>Delete Permanently</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  hubHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8 },
  hubTitle: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '800' },
  hubSub: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2 },
  syncPill: { backgroundColor: 'rgba(16,185,129,0.14)', borderColor: 'rgba(16,185,129,0.35)', borderWidth: 1, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5 },
  syncPillText: { color: '#34D399', fontSize: 11, fontWeight: '800' },
  card: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarWrap: { position: 'relative' },
  avatarImg: { width: 72, height: 72, borderRadius: 36, borderWidth: 2, borderColor: COLORS.accent },
  avatarFallback: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#0E2A47', borderWidth: 2, borderColor: COLORS.accent, alignItems: 'center', justifyContent: 'center' },
  onlineDot: { position: 'absolute', right: 2, bottom: 2, width: 14, height: 14, borderRadius: 7, backgroundColor: '#10B981', borderWidth: 2, borderColor: COLORS.card },
  heroName: { color: COLORS.textPrimary, fontSize: 17, fontWeight: '800' },
  heroEmail: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  tierPill: { backgroundColor: 'rgba(56,189,248,0.14)', borderColor: 'rgba(56,189,248,0.35)', borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  tierPillText: { color: COLORS.accent, fontSize: 11, fontWeight: '800' },
  rankPill: { backgroundColor: 'rgba(251,191,36,0.12)', borderColor: 'rgba(251,191,36,0.4)', borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  rankPillText: { color: '#FDE68A', fontSize: 11, fontWeight: '800' },
  metaPill: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 3 },
  metaPillText: { color: COLORS.textSecondary, fontSize: 10.5, fontWeight: '700' },
  photoBtn: { backgroundColor: 'rgba(56,189,248,0.16)', borderColor: 'rgba(56,189,248,0.4)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, alignSelf: 'flex-start' },
  photoBtnText: { color: COLORS.accent, fontSize: 12.5, fontWeight: '800' },
  removePhotoBtn: { backgroundColor: 'rgba(239,68,68,0.15)', borderColor: 'rgba(239,68,68,0.35)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  removePhotoText: { color: '#FCA5A5', fontSize: 12.5, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  progressPts: { color: COLORS.accent, fontSize: 12, fontWeight: '800' },
  progressTrack: { height: 8, backgroundColor: COLORS.cardAlt, borderRadius: 6, marginTop: 6, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: COLORS.accent, borderRadius: 6 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8 },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 15.5, fontWeight: '800' },
  sectionSub: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2, marginBottom: 10 },
  smallSyncBtn: { backgroundColor: 'rgba(56,189,248,0.12)', borderColor: 'rgba(56,189,248,0.3)', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
  smallSyncText: { color: COLORS.accent, fontSize: 11.5, fontWeight: '800' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  statBox: { width: '48%', backgroundColor: COLORS.cardAlt, borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' },
  statVal: { fontSize: 22, fontWeight: '800' },
  statLbl: { color: COLORS.textMuted, fontSize: 10, fontWeight: '800', marginTop: 4 },
  fieldLabel: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700', marginBottom: 4, marginTop: 4 },
  input: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, color: COLORS.textPrimary, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 },
  gpsBtn: { backgroundColor: 'rgba(56,189,248,0.14)', borderColor: 'rgba(56,189,248,0.35)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center' },
  gpsBtnText: { color: COLORS.accent, fontWeight: '800', fontSize: 12 },
  primaryBtn: { backgroundColor: COLORS.secondary, borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 6 },
  primaryBtnText: { color: '#FFF', fontWeight: '800', fontSize: 13.5 },
  testAlertBtn: { backgroundColor: 'rgba(16,185,129,0.14)', borderColor: 'rgba(16,185,129,0.35)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  testAlertText: { color: '#34D399', fontSize: 11.5, fontWeight: '800' },
  toggleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  toggleTitle: { color: COLORS.textPrimary, fontSize: 13.5, fontWeight: '700' },
  toggleSub: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2 },
  radiusChip: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  radiusChipActive: { borderColor: COLORS.accent, backgroundColor: '#0E2A47' },
  radiusText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '700' },
  activityItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 8 },
  activityTitle: { color: COLORS.textPrimary, fontSize: 13, fontWeight: '700' },
  activityMeta: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  secretRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  eyeBtn: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center' },
  dangerCard: { backgroundColor: 'rgba(239,68,68,0.05)', borderColor: 'rgba(239,68,68,0.35)', borderWidth: 1, borderRadius: 14, padding: 14, marginBottom: 12 },
  dangerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(239,68,68,0.15)' },
  signOutBtn: { backgroundColor: 'rgba(239,68,68,0.2)', borderColor: 'rgba(239,68,68,0.45)', borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  deleteBtn: { backgroundColor: '#DC2626', borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  signOutText: { color: '#FFF', fontWeight: '800', fontSize: 12 },
  footer: { alignItems: 'center', paddingVertical: 16 },
  footerTitle: { color: COLORS.textSecondary, fontWeight: '800', fontSize: 13 },
  footerSub: { color: COLORS.textMuted, fontSize: 11.5, marginTop: 2 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: COLORS.card, borderColor: 'rgba(239,68,68,0.45)', borderWidth: 1, borderRadius: 16, padding: 18 },
});
