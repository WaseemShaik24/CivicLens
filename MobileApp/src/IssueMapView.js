import React, { useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet, Alert } from 'react-native';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import { COLORS, CATEGORIES, getSeverityColor, isTicketArchived } from './theme';
import { getServerUrl } from './api';

const MAP_LAYERS = [
  { id: 'streets', label: '🗺️ Streets', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' },
  { id: 'satellite', label: '🛰️ Satellite', url: 'https://mt0.google.com/vt/lyrs=y&hl=en&x={x}&y={y}&z={z}' },
  { id: 'dark', label: '🌃 Dark Canvas', url: 'https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png' },
  { id: 'osm', label: '🛣️ OSM Standard', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png' },
];

function matchesMapCategory(r, sel) {
  if (!sel || sel === 'All') return true;
  const hay = `${r.category || ''} ${r.categoryName || ''} ${r.issueCategory || ''} ${r.title || ''}`.toLowerCase();
  if (sel === 'Open Manholes') return hay.includes('manhole') || hay.includes('drain');
  if (sel === 'Potholes') return hay.includes('pothole') || hay.includes('road');
  if (sel === 'Waste & Trash') return hay.includes('waste') || hay.includes('trash') || hay.includes('garbage') || hay.includes('dump');
  if (sel === 'Streetlights') return hay.includes('streetlight') || hay.includes('light') || hay.includes('lamp');
  if (sel === 'Water Leaks') return hay.includes('water') || hay.includes('leak') || hay.includes('clogging') || hay.includes('flood');
  return hay.includes(sel.toLowerCase());
}

export default function IssueMapView({ reports = [], riskZones = [], onSelectReport }) {
  const webRef = useRef(null);
  const [selectedCat, setSelectedCat] = useState('All');
  const [layerIdx, setLayerIdx] = useState(0);
  const [heatmapOn, setHeatmapOn] = useState(false);

  const filtered = useMemo(() => {
    return reports.filter((r) => {
      if (isTicketArchived(r)) return false;
      if (!r.latitude && !r.longitude) return false;
      return matchesMapCategory(r, selectedCat);
    });
  }, [reports, selectedCat]);

  const recenterToUser = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Location Permission', 'Allow location access to recenter on your GPS position.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      webRef.current?.injectJavaScript(`
        if (window._civicMap) {
          window._civicMap.setView([${pos.coords.latitude}, ${pos.coords.longitude}], 15);
          if (window._userPin) window._civicMap.removeLayer(window._userPin);
          window._userPin = L.circleMarker([${pos.coords.latitude}, ${pos.coords.longitude}], {
            radius: 8, color: '#38bdf8', fillColor: '#38bdf8', fillOpacity: 0.9, weight: 3
          }).addTo(window._civicMap).bindPopup('📍 You are here').openPopup();
        }
        true;
      `);
    } catch {
      Alert.alert('GPS Error', 'Could not read current GPS coordinates.');
    }
  };

  const html = useMemo(() => {
    const serverBase = getServerUrl();
    const markersJson = JSON.stringify(
      filtered.map((r) => {
        const rawImg = r.img || r.imageUrl || '';
        const imgUrl = rawImg
          ? (String(rawImg).startsWith('http') || String(rawImg).startsWith('data:') ? rawImg : `${serverBase}${rawImg.startsWith('/') ? '' : '/'}${rawImg}`)
          : '';
        return {
          id: r.id,
          lat: Number(r.latitude) || 13.0827,
          lng: Number(r.longitude) || 80.2707,
          title: r.title || 'Civic Issue',
          category: r.categoryName || r.issueCategory || r.category || '',
          severity: r.severity || 'HIGH',
          address: r.address || 'Pinned location',
          status: r.status || 'FILED',
          upvotes: r.upvotes || 0,
          imgUrl,
          color: getSeverityColor(r.severity),
        };
      })
    );
    const zonesJson = JSON.stringify(heatmapOn ? riskZones : []);
    const tileUrl = MAP_LAYERS[layerIdx].url;

    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #0f172a; }
    .leaflet-popup-content-wrapper { background: #0f172a; color: #f8fafc; border: 1px solid #334155; border-radius: 12px; width: 230px; }
    .leaflet-popup-tip { background: #0f172a; }
    .pop-img { width: 100%; height: 96px; object-fit: cover; border-radius: 8px; margin-bottom: 6px; }
    .pop-sev { font-size: 10px; font-weight: 800; padding: 2px 7px; border-radius: 8px; display: inline-block; margin-bottom: 4px; color: #fff; }
    .pop-title { font-weight: 800; font-size: 13px; margin-bottom: 3px; }
    .pop-meta { font-size: 11px; color: #94a3b8; margin-bottom: 4px; }
    .pop-gps { font-size: 10.5px; color: #2dd4bf; font-family: monospace; margin-bottom: 6px; }
    .open-btn { background: #2563eb; color: #fff; border: none; padding: 7px 10px; border-radius: 8px; font-weight: 800; width: 100%; font-size: 12px; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const map = L.map('map').setView([13.0827, 80.2707], 12);
    window._civicMap = map;
    L.tileLayer('${tileUrl}', { maxZoom: 19 }).addTo(map);

    const zones = ${zonesJson};
    zones.forEach(z => {
      L.circle([z.lat, z.lng], {
        radius: 400 + (z.intensity || 0.6) * 400,
        color: 'transparent',
        fillColor: (z.intensity || 0) >= 0.75 ? '#ef4444' : '#f59e0b',
        fillOpacity: 0.32
      }).addTo(map);
    });

    const markers = ${markersJson};
    const bounds = [];
    markers.forEach(m => {
      bounds.push([m.lat, m.lng]);
      const pin = L.circleMarker([m.lat, m.lng], {
        radius: 9,
        color: '#ffffff',
        weight: 2,
        fillColor: m.color,
        fillOpacity: 0.95
      }).addTo(map);
      const safeTitle = String(m.title).replace(/</g, '&lt;');
      const safeAddr = String(m.address).replace(/</g, '&lt;');
      const imgHtml = m.imgUrl ? '<img class="pop-img" src="' + m.imgUrl + '" />' : '';
      pin.bindPopup(
        imgHtml +
        '<span class="pop-sev" style="background:' + m.color + '">' + m.severity + ' • ' + m.status + '</span>' +
        '<div class="pop-title">' + safeTitle + '</div>' +
        '<div class="pop-meta">📍 ' + safeAddr + '</div>' +
        '<div class="pop-gps">GPS: ' + Number(m.lat).toFixed(4) + '° N, ' + Number(m.lng).toFixed(4) + '° E • 👍 ' + m.upvotes + '</div>' +
        '<button class="open-btn" onclick="window.ReactNativeWebView.postMessage(\\'' + m.id + '\\')">Open Docket →</button>'
      );
    });
    if (bounds.length === 1) map.setView(bounds[0], 15);
    else if (bounds.length > 1) map.fitBounds(bounds, { padding: [36, 36] });
  </script>
</body>
</html>`;
  }, [filtered, layerIdx, heatmapOn, riskZones]);

  return (
    <View style={styles.wrapper}>
      {/* WebApp-Parity Header & Controls */}
      <View style={styles.controlsCard}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.pageTitle}>Geotagged Civic Issue Map</Text>
            <Text style={styles.pageSub}>Live Google / OpenStreetMap tiles with defect pins &amp; GPS</Text>
          </View>
          <View style={styles.countBadge}>
            <Text style={styles.countText}>📍 {filtered.length} Issues Mapped</Text>
          </View>
        </View>

        <View style={styles.toolRow}>
          <TouchableOpacity style={styles.toolBtn} onPress={() => setLayerIdx((layerIdx + 1) % MAP_LAYERS.length)}>
            <Text style={styles.toolText}>{MAP_LAYERS[layerIdx].label}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.recenterBtn} onPress={recenterToUser}>
            <Text style={styles.recenterText}>🎯 Recenter</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.heatBtn, heatmapOn && styles.heatBtnOn]}
            onPress={() => setHeatmapOn(!heatmapOn)}
          >
            <Text style={styles.heatText}>{heatmapOn ? '🔥 Risk Heatmap: ON' : '🔥 Risk Heatmap: OFF'}</Text>
          </TouchableOpacity>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginTop: 8 }}>
          {CATEGORIES.map((c) => (
            <TouchableOpacity key={c} style={[styles.chip, selectedCat === c && styles.chipActive]} onPress={() => setSelectedCat(c)}>
              <Text style={[styles.chipText, selectedCat === c && { color: '#FFF' }]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <WebView
        ref={webRef}
        style={styles.webview}
        originWhitelist={['*']}
        source={{ html }}
        javaScriptEnabled
        onMessage={(e) => {
          const id = e.nativeEvent.data;
          const found = reports.find((r) => String(r.id) === String(id));
          if (found && onSelectReport) onSelectReport(found);
        }}
      />

      <View style={styles.footerHint}>
        <Text style={styles.footerHintText}>
          💡 Tap any map marker pin to inspect issue photo, GPS coordinates, severity, and ticket docket.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, backgroundColor: COLORS.bg },
  controlsCard: { backgroundColor: COLORS.card, borderBottomWidth: 1, borderBottomColor: COLORS.border, padding: 12 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 },
  pageTitle: { color: COLORS.textPrimary, fontSize: 16, fontWeight: '800' },
  pageSub: { color: COLORS.textMuted, fontSize: 11, marginTop: 1 },
  countBadge: { backgroundColor: 'rgba(56,189,248,0.12)', borderColor: 'rgba(56,189,248,0.35)', borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 4 },
  countText: { color: COLORS.accent, fontWeight: '800', fontSize: 11.5 },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  toolBtn: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  toolText: { color: COLORS.textPrimary, fontSize: 11.5, fontWeight: '700' },
  recenterBtn: { backgroundColor: 'rgba(56,189,248,0.15)', borderColor: 'rgba(56,189,248,0.35)', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  recenterText: { color: COLORS.accent, fontSize: 11.5, fontWeight: '800' },
  heatBtn: { backgroundColor: 'rgba(244,63,94,0.12)', borderColor: 'rgba(244,63,94,0.35)', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  heatBtnOn: { backgroundColor: 'rgba(244,63,94,0.28)', borderColor: '#F43F5E' },
  heatText: { color: '#FDA4AF', fontSize: 11.5, fontWeight: '800' },
  chip: { backgroundColor: COLORS.cardAlt, borderColor: COLORS.border, borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 5 },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.accent },
  chipText: { color: COLORS.textSecondary, fontSize: 11.5, fontWeight: '700' },
  webview: { flex: 1 },
  footerHint: { backgroundColor: COLORS.card, borderTopWidth: 1, borderTopColor: COLORS.border, paddingVertical: 6, paddingHorizontal: 12 },
  footerHintText: { color: COLORS.textMuted, fontSize: 11, textAlign: 'center' },
});
