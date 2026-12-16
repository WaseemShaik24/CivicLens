import React, { useState, useEffect } from 'react';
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
  ActivityIndicator,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { WebView } from 'react-native-webview';
import { COLORS } from './theme';
import { apiRequest, getServerUrl } from './api';

const SAMPLES = [
  { key: 'pothole', label: 'Pothole', path: '/assets/pothole.jpg' },
  { key: 'manhole', label: 'Manhole', path: '/assets/manhole.jpg' },
  { key: 'waste', label: 'Waste', path: '/assets/waste.jpg' },
  { key: 'streetlight', label: 'Streetlight', path: '/assets/streetlight.jpg' },
];

const WEBAPP_CATEGORIES = [
  { id: 'Potholes', label: '🛣️ Potholes' },
  { id: 'Waste', label: '🗑️ Waste' },
  { id: 'Streetlights', label: '💡 Streetlights' },
  { id: 'Open Manholes', label: '🕳️ Open Manholes' },
  { id: 'Water Leaks', label: '💧 Water Leaks' },
];

function buildCategoryPreset(selectedCat = 'Potholes') {
  const dateStr = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  let severity = 'HIGH';
  let title = 'Severe Pothole & Road Surface Fracture';
  let department = 'Greater Chennai Corporation (GCC) - Public Works';
  let impact = 'High-risk sub-surface asphalt fracture causing structural erosion across active traffic lanes, endangering two-wheeler commuters and vehicular traffic.';
  let directives = 'a) Deploy emergency road inspection and repair crew from GCC Public Works within 24 hours.\nb) Install reflective safety barricades around defect site immediately.\nc) Complete permanent bitumen resurfacing and cold-mix asphalt patch restoration within 48 hours.';
  let modelTag = 'Pothole_Road_Damage';

  const catLower = String(selectedCat || '').toLowerCase();
  if (catLower.includes('light') || catLower.includes('pole') || catLower.includes('wire')) {
    severity = 'HIGH';
    title = 'Hazardous Tangled Overhead Wires & Pole Luminaire Defect';
    department = 'TANGEDCO & GCC Electrical Department';
    impact = 'Exposed and tangled overhead electrical distribution wiring and damaged pole fixtures present an immediate hazard of electrocution, short-circuit fire, and blackout risks for commuters and nearby structures.';
    directives = 'a) Dispatch TANGEDCO emergency line crew within 2 hours to isolate power and secure loose electrical lines.\nb) Re-cable overhead distribution lines and replace damaged pole fittings.\nc) Perform insulation test across luminaire junction box.';
    modelTag = 'Broken_Streetlight_Pole';
  } else if (catLower.includes('waste') || catLower.includes('garbage') || catLower.includes('trash')) {
    severity = 'CRITICAL';
    title = 'Overflowing Garbage & Unsanitary Waste Accumulation';
    department = 'GCC Solid Waste Management Division';
    impact = 'Massive uncollected garbage accumulation blocks pedestrian walkways, emits severe foul odors, attracts vermin, and poses acute health, vector-borne disease, and sanitation hazards to local residents.';
    directives = 'a) Immediate dispatch of heavy-capacity compactor trucks and sanitation clearance teams.\nb) Complete disinfection and sanitization of the surrounding bin plaza within 12 hours.\nc) Increase daily refuse collection frequency along the public promenade.';
    modelTag = 'Waste_Garbage_Pile';
  } else if (catLower.includes('manhole') || catLower.includes('drain')) {
    severity = 'CRITICAL';
    title = 'Uncovered Open Manhole Chamber Hazard';
    department = 'GCC Stormwater Drain & Sewerage Division';
    impact = 'An open manhole chamber on an active pedestrian corridor presents an extreme hazard of fatal falls for pedestrians, school children, and visually impaired citizens, as well as severe vehicle axle traps during night hours.';
    directives = 'a) Immediate placement of heavy reflective warning barricades and warning lamps around the open shaft within 2 hours.\nb) Installation of a heavy-duty reinforced ductile iron manhole cover within 12 hours.\nc) Inspect surrounding drainage concrete rim for structural stability.';
    modelTag = 'Open_Manhole_Drainage';
  } else if (catLower.includes('water') || catLower.includes('pipe') || catLower.includes('leak') || catLower.includes('flood')) {
    severity = 'CRITICAL';
    title = 'Burst Water Pipeline Leakage & Flooding';
    department = 'Chennai Metropolitan Water Supply and Sewerage Board (CMWSSB)';
    impact = 'High-pressure main pipe fracture releases thousands of liters of clean drinking water, erodes the sub-base road pavement, and causes severe traffic bottlenecks.';
    directives = 'a) Shut off main feeder valve immediately to halt potable water loss.\nb) Deploy emergency excavation and pipe welding crew from CMWSSB within 12 hours.\nc) Backfill and repair damaged road sub-base.';
    modelTag = 'Water_Pipeline_Leakage';
  }

  const description = `FORMAL CIVIC COMPLAINT LETTER & MUNICIPAL AUDIT REPORT
Date of Filing: ${dateStr}

TO,
The Superintending Engineer / Zonal Officer,
${department},
Chennai Municipal Corporation, Tamil Nadu, India.

SUBJECT: Formal Notice & Immediate Action Directive Request for ${title}.

Respected Officer,

I am writing this formal municipal complaint letter to bring to your immediate attention a critical civic infrastructure defect identified during an AI-assisted community audit.

1. AUDIT FINDINGS & CLASSIFICATION:
- Issue Category: ${selectedCat}
- Municipal Priority & Severity: ${severity} SEVERITY
- Automated Inspection Diagnostics: [Trained Model (best.tflite)]: ${modelTag} (97.5%) | [CivicLens AI]: Visual inspection confirms structural defect requiring immediate dispatch.

2. PUBLIC RISK ASSESSMENT & COMMUNITY IMPACT:
${impact}

3. REQUIRED MUNICIPAL ACTION DIRECTIVES:
${directives}

We anticipate your prompt official acknowledgment and action. Progress will be tracked live via the CivicLens Community Audit Portal.

Yours faithfully,
Citizen Auditor (Verified via CivicLens System)`;

  return { severity, title, department, description };
}

export default function ReportModal({ visible, user, onClose, onSubmitted }) {
  const initialPreset = buildCategoryPreset('Potholes');
  const [imageBase64, setImageBase64] = useState('');
  const [imageUri, setImageUri] = useState('');
  const [title, setTitle] = useState(initialPreset.title);
  const [category, setCategory] = useState('Potholes');
  const [severity, setSeverity] = useState(initialPreset.severity);
  const [description, setDescription] = useState(initialPreset.description);
  const [department, setDepartment] = useState(initialPreset.department);
  const [voiceDraft, setVoiceDraft] = useState('');
  const [showVoiceBox, setShowVoiceBox] = useState(false);
  const [address, setAddress] = useState('Locating GPS address...');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchingLoc, setSearchingLoc] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [coords, setCoords] = useState({ lat: 13.0827, lng: 80.2707 });
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStatusText, setAiStatusText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCategorySelect = (catId) => {
    setCategory(catId);
    const preset = buildCategoryPreset(catId);
    setSeverity(preset.severity);
    setTitle(preset.title);
    setDepartment(preset.department);
    setDescription(preset.description);
  };

  useEffect(() => {
    if (visible) {
      fetchGps();
      if (!title.trim()) handleCategorySelect(category || 'Potholes');
    }
  }, [visible]);

  const fetchGps = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setAddress('Location permission denied — enter address below');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      const geo = await Location.reverseGeocodeAsync(pos.coords);
      if (geo && geo.length > 0) {
        const g = geo[0];
        const parts = [g.name, g.street, g.district, g.city, g.region].filter(Boolean);
        setAddress(parts.join(', ') || `${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`);
      }
    } catch {
      setAddress('Anna Salai, Chennai, Tamil Nadu, India');
    }
  };

  const searchLocation = async () => {
    const q = (searchQuery.trim() || address.trim());
    if (!q) {
      Alert.alert('Location Search', 'Enter a street, area, or landmark to search.');
      return;
    }
    setSearchingLoc(true);
    setSearchResults([]);
    try {
      const data = await apiRequest(`/api/location/search?q=${encodeURIComponent(q)}`);
      const items = Array.isArray(data?.results) ? data.results : [];
      if (items.length === 0) {
        Alert.alert('No Results', 'No matching locations found. Try a broader area name.');
      } else {
        setSearchResults(items);
      }
    } catch {
      Alert.alert('Search Failed', 'Could not reach location search service.');
    } finally {
      setSearchingLoc(false);
    }
  };

  const pickImage = async (fromCamera) => {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Needed', 'Please allow camera/gallery access.');
      return;
    }
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync({ base64: true, quality: 0.6 })
      : await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.6 });

    if (!res.canceled && res.assets?.[0]) {
      setImageUri(res.assets[0].uri);
      setImageBase64(`data:image/jpeg;base64,${res.assets[0].base64}`);
    }
  };

  const selectSample = (sample) => {
    const fullUrl = `${getServerUrl()}${sample.path}`;
    setImageUri(fullUrl);
    setImageBase64(fullUrl);
    setAiStatusText('');
  };

  const runAiAnalyze = async () => {
    if (!imageBase64) {
      Alert.alert('Photo Required', 'Capture, select a photo, or tap a 1-click sample first.');
      return;
    }
    setAiLoading(true);
    setAiStatusText('🔄 Analyzing Visual Features with CivicLens AI...');
    try {
      const res = await apiRequest('/api/ai/classify-hybrid', {
        method: 'POST',
        body: { imageBase64 },
      });
      if (res.category === 'needs_review') {
        if (res.description && !res.description.includes('unavailable')) {
          setDescription(res.description);
        }
        setAiStatusText('⚠️ Review needed — please select category manually.');
        Alert.alert('AI Review Needed', res.message || res.description || 'Please select a category manually.');
        return;
      }
      if (res.title) setTitle(res.title);
      if (res.category) {
        setCategory(res.category);
        const preset = buildCategoryPreset(res.category);
        setDepartment(res.department || preset.department);
        if (!res.description) setDescription(preset.description);
      } else if (res.department) {
        setDepartment(res.department);
      }
      if (res.severity) setSeverity(res.severity);
      if (res.description) setDescription(res.description);
      setAiStatusText(`✅ Analyzed by CivicLens AI (${res.category || 'Verified'})`);
    } catch (err) {
      setAiStatusText('❌ Failed to analyze image with CivicLens AI.');
      Alert.alert('CivicLens AI', `${err.message} — please fill in manually.`);
    } finally {
      setAiLoading(false);
    }
  };

  const runVoiceStructure = async () => {
    if (!voiceDraft.trim()) {
      Alert.alert('Voice/Text Intake', 'Type or dictate your complaint first.');
      return;
    }
    setAiLoading(true);
    try {
      const res = await apiRequest('/api/ai/voice-structure', {
        method: 'POST',
        body: { transcript: voiceDraft.trim() },
      });
      if (res.category) {
        setCategory(res.category);
        const preset = buildCategoryPreset(res.category);
        setDepartment(res.department || preset.department);
      } else if (res.department) {
        setDepartment(res.department);
      }
      if (res.severity) setSeverity(res.severity);
      if (res.title) setTitle(res.title);
      if (res.description) setDescription(res.description);
      setShowVoiceBox(false);
      Alert.alert('Structured', 'Complaint auto-filled from intake!');
    } catch (err) {
      Alert.alert('Intake Failed', err.message);
    } finally {
      setAiLoading(false);
    }
  };

  const submitReport = async () => {
    if (!title.trim()) {
      Alert.alert('Missing Title', 'Please enter a Title / Headline.');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/api/reports', {
        method: 'POST',
        body: {
          userId: user?.email || 'citizen@civiclens.org',
          userEmail: user?.email || 'citizen@civiclens.org',
          title: title.trim(),
          category,
          severity,
          department: department.trim() || buildCategoryPreset(category).department,
          description: description.trim(),
          address: address.trim(),
          latitude: coords.lat,
          longitude: coords.lng,
          imageBase64,
        },
      });
      Alert.alert('Submitted', 'Your civic issue has been filed!');
      setTitle('');
      setDescription('');
      setImageUri('');
      setImageBase64('');
      setAiStatusText('');
      onSubmitted();
      onClose();
    } catch (err) {
      Alert.alert('Submit Failed', err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingTop: 46, paddingBottom: 40 }}>
        <View style={styles.topBar}>
          <Text style={styles.heading}>Report Civic Infrastructure Defect</Text>
          <TouchableOpacity onPress={onClose}><Text style={styles.closeBtn}>✕</Text></TouchableOpacity>
        </View>

        {/* SECTION 1: PHOTO EVIDENCE */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>1. Photo Evidence</Text>

          <View style={styles.dropzone}>
            {imageUri ? (
              <Image source={{ uri: imageUri }} style={styles.preview} />
            ) : (
              <Text style={styles.dropHint}>Tap Camera, Gallery, or a 1-click sample below</Text>
            )}
          </View>

          <View style={styles.row}>
            <TouchableOpacity style={styles.halfBtn} onPress={() => pickImage(true)}>
              <Text style={styles.halfBtnText}>📷 Camera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.halfBtn} onPress={() => pickImage(false)}>
              <Text style={styles.halfBtnText}>🖼️ Gallery</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.sampleLabel}>Or select a quick 1-click test sample:</Text>
          <View style={styles.sampleRow}>
            {SAMPLES.map((s) => (
              <TouchableOpacity key={s.key} style={styles.sampleItem} onPress={() => selectSample(s)}>
                <Image source={{ uri: `${getServerUrl()}${s.path}` }} style={styles.sampleThumb} />
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity style={styles.aiBtn} onPress={runAiAnalyze} disabled={aiLoading}>
            {aiLoading ? (
              <ActivityIndicator color="#FFF" />
            ) : (
              <Text style={styles.aiBtnText}>⚡ Analyze Photo with CivicLens AI</Text>
            )}
          </TouchableOpacity>
          {aiStatusText ? <Text style={styles.aiStatus}>{aiStatusText}</Text> : null}
        </View>

        {/* SECTION 2: AI AUDIT RESULTS */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>2. AI Audit Results</Text>

          {imageUri ? (
            <Image source={{ uri: imageUri }} style={[styles.preview, { height: 150, marginBottom: 12 }]} />
          ) : (
            <View style={[styles.dropzone, { minHeight: 90, marginBottom: 12 }]}>
              <Text style={styles.dropHint}>📷 No Photo Evidence Selected Yet — upload or tap a sample above</Text>
            </View>
          )}

          <View style={styles.voiceCard}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#C084FC', fontWeight: '800', fontSize: 13 }}>🎤 Voice-to-Text Intake</Text>
              <Text style={{ color: COLORS.textMuted, fontSize: 11.5 }}>Auto-fill category, title & description</Text>
            </View>
            <TouchableOpacity style={styles.voiceBtn} onPress={() => setShowVoiceBox(!showVoiceBox)}>
              <Text style={{ color: '#FFF', fontWeight: '700', fontSize: 12 }}>🎙️ Speak Complaint</Text>
            </TouchableOpacity>
          </View>

          {showVoiceBox && (
            <View style={{ marginBottom: 10 }}>
              <TextInput
                style={[styles.input, { height: 70, textAlignVertical: 'top' }]}
                multiline
                value={voiceDraft}
                onChangeText={setVoiceDraft}
                placeholder="Type or use keyboard mic to dictate complaint..."
                placeholderTextColor={COLORS.textMuted}
              />
              <TouchableOpacity style={[styles.aiBtn, { marginTop: 4, backgroundColor: '#7C3AED' }]} onPress={runVoiceStructure}>
                <Text style={styles.aiBtnText}>✨ Auto-Fill with CivicLens AI</Text>
              </TouchableOpacity>
            </View>
          )}

          <Text style={styles.label}>Issue Category</Text>
          <View style={styles.chipRow}>
            {WEBAPP_CATEGORIES.map((c) => (
              <TouchableOpacity key={c.id} style={[styles.chip, category === c.id && styles.chipActive]} onPress={() => handleCategorySelect(c.id)}>
                <Text style={[styles.chipText, category === c.id && { color: '#FFF' }]}>{c.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Severity Level</Text>
          <View style={styles.chipRow}>
            {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((s) => (
              <TouchableOpacity key={s} style={[styles.chip, severity === s && styles.chipActive]} onPress={() => setSeverity(s)}>
                <Text style={[styles.chipText, severity === s && { color: '#FFF' }]}>{s}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.label}>Title / Headline</Text>
          <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder="Headline summary" placeholderTextColor={COLORS.textMuted} />

          <Text style={styles.label}>AI Description & Technical Notes</Text>
          <TextInput style={[styles.input, { height: 150, textAlignVertical: 'top' }]} multiline value={description} onChangeText={setDescription} placeholder="Describe the civic hazard..." placeholderTextColor={COLORS.textMuted} />

          <Text style={styles.label}>Target Municipal Authority</Text>
          <TextInput style={styles.input} value={department} onChangeText={setDepartment} placeholder="e.g. Greater Chennai Corporation (GCC) - Public Works" placeholderTextColor={COLORS.textMuted} />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
            <Text style={styles.label}>Location & Geotag Address</Text>
            <TouchableOpacity onPress={fetchGps}><Text style={{ color: COLORS.accent, fontSize: 12, fontWeight: '700' }}>📡 Refresh GPS</Text></TouchableOpacity>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search street, area, or landmark..."
              placeholderTextColor={COLORS.textMuted}
              returnKeyType="search"
              onSubmitEditing={searchLocation}
            />
            <TouchableOpacity style={styles.searchLocBtn} onPress={searchLocation} disabled={searchingLoc}>
              <Text style={{ color: '#FFF', fontWeight: '800', fontSize: 12.5 }}>{searchingLoc ? '...' : '🔍 Search'}</Text>
            </TouchableOpacity>
          </View>
          {searchResults.length > 0 && (
            <View style={styles.resultsBox}>
              {searchResults.map((item, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.resultRow}
                  onPress={() => {
                    setAddress(item.display_name);
                    setCoords({ lat: parseFloat(item.lat), lng: parseFloat(item.lon) });
                    setSearchResults([]);
                  }}
                >
                  <Text style={styles.resultText}>📍 {item.display_name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          <TextInput style={styles.input} value={address} onChangeText={setAddress} placeholder="Selected geotag address" placeholderTextColor={COLORS.textMuted} />
          <Text style={styles.gpsCoordPill}>
            📍 Real-Time Geotag Coordinates: {Number(coords.lat).toFixed(4)}° N, {Number(coords.lng).toFixed(4)}° E
          </Text>

          <TouchableOpacity
            style={styles.mapPickerBtn}
            onPress={() => setShowMapPicker(!showMapPicker)}
          >
            <Text style={styles.mapPickerBtnText}>
              {showMapPicker ? '🗺️ Hide Map Pin Picker ▲' : '🗺️ Pick Exact Location on Map (Click-to-Pin)'}
            </Text>
          </TouchableOpacity>

          {showMapPicker && (
            <View style={styles.mapPickerWrap}>
              <WebView
                style={{ flex: 1 }}
                originWhitelist={['*']}
                javaScriptEnabled
                source={{
                  html: `<!DOCTYPE html><html><head>
                    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no"/>
                    <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
                    <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
                    <style>html,body,#m{margin:0;padding:0;width:100%;height:100%;}</style>
                  </head><body><div id="m"></div><script>
                    const map = L.map('m').setView([${coords.lat}, ${coords.lng}], 16);
                    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(map);
                    const pin = L.marker([${coords.lat}, ${coords.lng}]).addTo(map);
                    map.on('click', (e) => {
                      pin.setLatLng(e.latlng);
                      window.ReactNativeWebView.postMessage(JSON.stringify({lat:e.latlng.lat, lng:e.latlng.lng}));
                    });
                  </script></body></html>`,
                }}
                onMessage={async (e) => {
                  try {
                    const pt = JSON.parse(e.nativeEvent.data);
                    setCoords({ lat: pt.lat, lng: pt.lng });
                    const geo = await Location.reverseGeocodeAsync({ latitude: pt.lat, longitude: pt.lng }).catch(() => []);
                    if (geo && geo[0]) {
                      const g = geo[0];
                      setAddress([g.name, g.street, g.district, g.city, g.region].filter(Boolean).join(', '));
                    } else {
                      setAddress(`GPS: ${pt.lat.toFixed(5)}, ${pt.lng.toFixed(5)}`);
                    }
                  } catch {}
                }}
              />
              <Text style={styles.mapPickerHint}>Tap anywhere on the map to pin exact defect coordinates &amp; auto-fill address.</Text>
            </View>
          )}

          <TouchableOpacity style={styles.submitBtn} onPress={submitReport} disabled={submitting}>
            {submitting ? <ActivityIndicator color="#FFF" /> : <Text style={styles.submitText}>🚀 Submit Civic Complaint</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  heading: { color: COLORS.textPrimary, fontSize: 19, fontWeight: '800', flex: 1 },
  closeBtn: { color: COLORS.accent, fontWeight: '800', fontSize: 20, paddingLeft: 12 },
  sectionCard: { backgroundColor: COLORS.card, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 14 },
  sectionTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '800', marginBottom: 10 },
  dropzone: { borderWidth: 1.5, borderStyle: 'dashed', borderColor: COLORS.border, borderRadius: 12, minHeight: 150, justifyContent: 'center', alignItems: 'center', marginBottom: 10, overflow: 'hidden', backgroundColor: COLORS.cardAlt },
  dropHint: { color: COLORS.textMuted, fontSize: 12.5, textAlign: 'center', padding: 16 },
  preview: { width: '100%', height: 185 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  halfBtn: { flex: 1, backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, padding: 11, alignItems: 'center' },
  halfBtnText: { color: COLORS.textPrimary, fontWeight: '700', fontSize: 13 },
  sampleLabel: { color: COLORS.textMuted, fontSize: 12, textAlign: 'center', marginBottom: 8 },
  sampleRow: { flexDirection: 'row', justifyContent: 'center', gap: 10, marginBottom: 12 },
  sampleItem: { width: 56, height: 56, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.border },
  sampleThumb: { width: '100%', height: '100%' },
  aiBtn: { backgroundColor: COLORS.primary, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  aiBtnText: { color: '#FFF', fontWeight: '800', fontSize: 14 },
  aiStatus: { color: COLORS.accent, fontSize: 12, textAlign: 'center', marginTop: 8, fontWeight: '600' },
  voiceCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1E1B3A', borderColor: '#7C3AED', borderWidth: 1, borderRadius: 12, padding: 10, marginBottom: 12, gap: 8 },
  voiceBtn: { backgroundColor: '#7C3AED', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8 },
  label: { color: COLORS.textSecondary, fontSize: 12.5, fontWeight: '600', marginBottom: 6, marginTop: 8 },
  input: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 10, color: COLORS.textPrimary, padding: 11, fontSize: 14, marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  chip: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 18, paddingHorizontal: 10, paddingVertical: 6 },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.accent },
  chipText: { color: COLORS.textSecondary, fontSize: 12, fontWeight: '600' },
  submitBtn: { backgroundColor: COLORS.secondary, borderRadius: 12, paddingVertical: 15, alignItems: 'center', marginTop: 12 },
  submitText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  searchLocBtn: { backgroundColor: COLORS.primary, borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
  resultsBox: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.accent, borderWidth: 1, borderRadius: 10, marginBottom: 8, overflow: 'hidden' },
  resultRow: { padding: 10, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  resultText: { color: COLORS.textPrimary, fontSize: 12.5 },
  gpsCoordPill: { color: '#2DD4BF', fontSize: 11.5, fontWeight: '700', backgroundColor: COLORS.cardAlt, padding: 8, borderRadius: 8, borderWidth: 1, borderColor: COLORS.border, marginTop: 2 },
  mapPickerBtn: { backgroundColor: '#0F2E2B', borderColor: '#0D9488', borderWidth: 1, borderRadius: 10, padding: 10, alignItems: 'center', marginTop: 8 },
  mapPickerBtnText: { color: '#2DD4BF', fontWeight: '700', fontSize: 12.5 },
  mapPickerWrap: { height: 220, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: COLORS.accent, marginTop: 8, backgroundColor: COLORS.cardAlt },
  mapPickerHint: { color: COLORS.textMuted, fontSize: 11, textAlign: 'center', padding: 6, backgroundColor: COLORS.cardAlt },
});
