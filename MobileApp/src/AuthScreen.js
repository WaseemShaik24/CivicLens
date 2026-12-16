import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
} from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import { COLORS } from './theme';
import { apiRequest, getServerUrl, setServerUrl } from './api';

WebBrowser.maybeCompleteAuthSession();

// 1. Web Client ID (Firebase Console -> Authentication -> Sign-in method -> Google -> Web SDK configuration)
const GOOGLE_WEB_CLIENT_ID = '1082190081834-8ufipgogmvhk9lka16e9en5i5oddoogu.apps.googleusercontent.com';
// 2. Android Client ID for Expo Go (Google Cloud Console -> Credentials -> Create OAuth client ID -> Android -> Package name: host.exp.exponent)
const GOOGLE_ANDROID_CLIENT_ID = '1082190081834-4ribg2lso73edgne1k582h16o42rua18.apps.googleusercontent.com';

export default function AuthScreen({ onCitizenAuth, onFixerAuth }) {
  const [portal, setPortal] = useState('citizen'); // 'citizen' | 'fixer'
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'forgot'
  const [serverInput, setServerInput] = useState(getServerUrl());
  const [showServerEdit, setShowServerEdit] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [badgeId, setBadgeId] = useState('');
  const [authKey, setAuthKey] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);

  const [showPass, setShowPass] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [loading, setLoading] = useState(false);

  const isFixer = portal === 'fixer';

  const handleSaveServer = () => {
    setServerUrl(serverInput);
    setShowServerEdit(false);
    Alert.alert('Server Updated', `Connected to ${getServerUrl()}`);
  };

  const handleGooglePress = async () => {
    setLoading(true);
    try {
      const rawRedirect = makeRedirectUri({ path: 'auth' });
      const returnUrl = rawRedirect.startsWith('exp://') ? rawRedirect : 'exp://192.168.1.13:8081/--/auth';
      const authUrl = `https://civiclens-92e4c.web.app/mobile-google-auth.html?redirect=${encodeURIComponent(returnUrl)}`;
      const result = await WebBrowser.openAuthSessionAsync(authUrl, returnUrl);
      if (result.type === 'success' && result.url) {
        const queryStr = result.url.includes('?') ? result.url.split('?')[1].split('#')[0] : '';
        const qp = {};
        queryStr.split('&').forEach((pair) => {
          const [k, v] = pair.split('=');
          if (k) qp[decodeURIComponent(k)] = decodeURIComponent((v || '').replace(/\+/g, ' '));
        });
        const gEmail = qp.email ? String(qp.email) : '';
        if (!gEmail) throw new Error('Google sign-in did not return an email address.');
        const res = await apiRequest('/api/auth/sync-user', {
          method: 'POST',
          body: {
            uid: qp.uid ? String(qp.uid) : undefined,
            email: gEmail,
            name: qp.name ? String(qp.name) : gEmail.split('@')[0],
            provider: 'google',
          },
        });
        onCitizenAuth(res);
      } else if (result.type !== 'cancel' && result.type !== 'dismiss') {
        Alert.alert('Google Sign-In', 'Sign-in was not completed.');
      }
    } catch (err) {
      Alert.alert('Google Sign-In Failed', err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!email.trim()) {
      Alert.alert('Validation', 'Please enter your email address.');
      return;
    }
    setLoading(true);
    try {
      if (mode === 'login') {
        if (!password) throw new Error('Please enter your password.');
        const endpoint = isFixer ? '/api/auth/fixer-login' : '/api/auth/login';
        const res = await apiRequest(endpoint, {
          method: 'POST',
          body: { email: email.trim(), password },
        });
        if (isFixer) onFixerAuth(res);
        else onCitizenAuth(res);
      } else if (mode === 'register') {
        if (!name.trim()) throw new Error('Please enter your full name.');
        if (password.length < 4) throw new Error('Password must be at least 4 characters.');
        if (password !== confirmPassword) throw new Error('Passwords do not match.');
        const endpoint = isFixer ? '/api/auth/fixer-register' : '/api/auth/register';
        const body = isFixer
          ? {
            name: name.trim(),
            email: email.trim(),
            password,
            badgeId: badgeId.trim(),
            accessCode: authKey.trim(),
          }
          : { name: name.trim(), email: email.trim(), password };
        const res = await apiRequest(endpoint, { method: 'POST', body });
        if (isFixer) onFixerAuth(res);
        else onCitizenAuth(res);
      } else if (mode === 'forgot') {
        if (!otpSent) {
          const endpoint = isFixer ? '/api/auth/fixer-forgot-password' : '/api/auth/forgot-password';
          const body = isFixer
            ? { email: email.trim(), badgeId: badgeId.trim(), accessCode: authKey.trim() }
            : { email: email.trim() };
          await apiRequest(endpoint, { method: 'POST', body });
          setOtpSent(true);
          Alert.alert('Code Sent', 'Check your registered email inbox for the 6-digit verification code.');
        } else {
          if (!otpCode.trim()) throw new Error('Enter the 6-digit verification code.');
          if (password !== confirmPassword) throw new Error('Passwords do not match.');
          const endpoint = isFixer ? '/api/auth/fixer-reset-password' : '/api/auth/reset-password';
          await apiRequest(endpoint, {
            method: 'POST',
            body: { email: email.trim(), code: otpCode.trim(), newPassword: password },
          });
          Alert.alert('Success', 'Password reset! You can now sign in.');
          setMode('login');
          setOtpSent(false);
          setOtpCode('');
        }
      }
    } catch (err) {
      Alert.alert('Authentication Error', err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.logo}>🔍 CivicLens</Text>
        <Text style={styles.subtitle}>AI Infrastructure Auditor & Complaint System</Text>
      </View>

      <TouchableOpacity style={styles.serverPill} onPress={() => setShowServerEdit(!showServerEdit)}>
        <Text style={styles.serverText}>⚙️ Server: {getServerUrl()} (Tap to edit)</Text>
      </TouchableOpacity>

      {showServerEdit && (
        <View style={styles.card}>
          <Text style={styles.label}>Backend Server URL</Text>
          <TextInput
            style={styles.input}
            value={serverInput}
            onChangeText={setServerInput}
            placeholder="http://10.119.73.185:3000"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
          />
          <TouchableOpacity style={[styles.btn, { backgroundColor: COLORS.secondary }]} onPress={handleSaveServer}>
            <Text style={styles.btnText}>Save Server URL</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Portal Switcher */}
      <View style={styles.portalRow}>
        <TouchableOpacity
          style={[styles.portalBtn, !isFixer && styles.portalBtnActive]}
          onPress={() => { setPortal('citizen'); setMode('login'); setOtpSent(false); }}
        >
          <Text style={[styles.portalText, !isFixer && styles.portalTextActive]}>👤 Citizen Portal</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.portalBtn, isFixer && styles.portalBtnFixer]}
          onPress={() => { setPortal('fixer'); setMode('login'); setOtpSent(false); }}
        >
          <Text style={[styles.portalText, isFixer && styles.portalTextActive]}>🛡️ Gov Fixer Portal</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          {isFixer
            ? mode === 'login' ? 'Municipal Officer Sign-In' : mode === 'register' ? 'Register Officer Account' : 'Reset Municipal Officer Password'
            : mode === 'login' ? 'Welcome Back' : mode === 'register' ? 'Create Citizen Account' : 'Reset Password'}
        </Text>

        {mode === 'register' && (
          <>
            <Text style={styles.label}>Full Name</Text>
            <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="Enter your name" placeholderTextColor={COLORS.textMuted} />
          </>
        )}

        <Text style={styles.label}>{isFixer ? 'Municipal Officer Email' : 'Email Address'}</Text>
        <TextInput
          style={styles.input}
          value={email}
          onChangeText={setEmail}
          placeholder={isFixer ? 'officer@gcc.gov.in' : 'citizen@civiclens.org'}
          placeholderTextColor={COLORS.textMuted}
          autoCapitalize="none"
          keyboardType="email-address"
        />

        {isFixer && (mode === 'register' || mode === 'forgot') && (
          <>
            <Text style={styles.label}>Officer Badge ID</Text>
            <TextInput style={styles.input} value={badgeId} onChangeText={setBadgeId} placeholder="e.g. GCC-FIX-001" placeholderTextColor={COLORS.textMuted} autoCapitalize="characters" />

            <Text style={styles.label}>Municipal Authorization Key</Text>
            <View style={styles.passRow}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                value={authKey}
                onChangeText={setAuthKey}
                placeholder="GOV-FIXER-2026"
                placeholderTextColor={COLORS.textMuted}
                secureTextEntry={!showKey}
              />
              <TouchableOpacity style={styles.eyeBtn} onPress={() => setShowKey(!showKey)}>
                <Text style={styles.eyeText}>{showKey ? '🙈' : '👁️'}</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {mode === 'forgot' && otpSent && (
          <>
            <Text style={styles.label}>6-Digit Verification Code</Text>
            <TextInput style={styles.input} value={otpCode} onChangeText={setOtpCode} placeholder="Enter 6-digit code" placeholderTextColor={COLORS.textMuted} keyboardType="number-pad" />
          </>
        )}

        {(mode !== 'forgot' || otpSent) && (
          <>
            <Text style={styles.label}>{mode === 'forgot' ? 'New Password' : 'Password'}</Text>
            <View style={styles.passRow}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                value={password}
                onChangeText={setPassword}
                placeholder="Enter password"
                placeholderTextColor={COLORS.textMuted}
                secureTextEntry={!showPass}
              />
              <TouchableOpacity style={styles.eyeBtn} onPress={() => setShowPass(!showPass)}>
                <Text style={styles.eyeText}>{showPass ? '🙈' : '👁️'}</Text>
              </TouchableOpacity>
            </View>
          </>
        )}

        {(mode === 'register' || (mode === 'forgot' && otpSent)) && (
          <>
            <Text style={styles.label}>Confirm Password</Text>
            <TextInput
              style={styles.input}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter password"
              placeholderTextColor={COLORS.textMuted}
              secureTextEntry={!showPass}
            />
          </>
        )}

        <TouchableOpacity
          style={[styles.btn, { backgroundColor: isFixer ? COLORS.warning : COLORS.primary }]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <Text style={[styles.btnText, isFixer && { color: '#0F172A' }]}>
              {mode === 'login'
                ? isFixer ? '🛡️ Sign In to Gov Fixer Portal' : 'Sign In to CivicLens'
                : mode === 'register'
                  ? 'Create Account'
                  : otpSent ? 'Reset Password' : 'Send Verification Code'}
            </Text>
          )}
        </TouchableOpacity>

        {!isFixer && mode === 'login' && (
          <>
            <Text style={styles.orText}>────────  OR  ────────</Text>
            <TouchableOpacity style={styles.googleBtn} onPress={handleGooglePress}>
              <Text style={styles.googleBtnText}>G   Sign in with Google</Text>
            </TouchableOpacity>
          </>
        )}

        <View style={styles.linksRow}>
          <TouchableOpacity onPress={() => { setMode(mode === 'register' ? 'login' : 'register'); setOtpSent(false); }}>
            <Text style={styles.linkText}>{mode === 'register' ? 'Already have an account? Sign In' : 'Create Account'}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => { setMode(mode === 'forgot' ? 'login' : 'forgot'); setOtpSent(false); }}>
            <Text style={styles.linkText}>{mode === 'forgot' ? '← Back to Sign In' : 'Forgot Password?'}</Text>
          </TouchableOpacity>
        </View>
      </View>

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 20, paddingTop: 56, paddingBottom: 40 },
  header: { alignItems: 'center', marginBottom: 16 },
  logo: { fontSize: 30, fontWeight: '800', color: COLORS.textPrimary },
  subtitle: { fontSize: 13, color: COLORS.textMuted, marginTop: 4 },
  serverPill: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 14, alignItems: 'center' },
  serverText: { color: COLORS.accent, fontSize: 12, fontWeight: '600' },
  portalRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  portalBtn: { flex: 1, backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'center' },
  portalBtnActive: { backgroundColor: COLORS.primary, borderColor: COLORS.accent },
  portalBtnFixer: { backgroundColor: COLORS.warning, borderColor: COLORS.warning },
  portalText: { color: COLORS.textSecondary, fontWeight: '700', fontSize: 13 },
  portalTextActive: { color: '#FFFFFF' },
  card: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: 18, marginBottom: 14 },
  cardTitle: { color: COLORS.textPrimary, fontSize: 19, fontWeight: '800', marginBottom: 14 },
  label: { color: COLORS.textSecondary, fontSize: 12.5, fontWeight: '600', marginBottom: 6, marginTop: 8 },
  input: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, color: COLORS.textPrimary, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 8 },
  passRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  eyeBtn: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, padding: 10 },
  eyeText: { fontSize: 16 },
  btn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginTop: 14 },
  btnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14.5 },
  orText: { color: COLORS.textMuted, textAlign: 'center', marginVertical: 12, fontSize: 12, fontWeight: '700' },
  googleBtn: { backgroundColor: '#FFFFFF', borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  googleBtnText: { color: '#0F172A', fontWeight: '800', fontSize: 14.5 },
  linksRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  linkText: { color: COLORS.accent, fontSize: 12.5, fontWeight: '600' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: 18 },
});
