// Tools: Generate brown-map live monitors for all Berries services
// Run: node tools/generate_live_monitors.js

const fs = require("fs");
const path = require("path");

const SERVICES = [
  {
    slug: "ambulance",
    icon: "ambulance",
    title: "Ambulance Control",
    subtitle: "Live ambulance CCTV monitor",
    empty: "No active ambulances right now.",
    color: "#ef4444",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "babysitting",
    icon: "baby-face-outline",
    title: "Babysitting Control",
    subtitle: "Live babysitter CCTV monitor",
    empty: "No active babysitters right now.",
    color: "#f59e0b",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "bus",
    icon: "bus",
    title: "Bus Control",
    subtitle: "Live bus CCTV monitor",
    empty: "No active buses right now.",
    color: "#0891b2",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "cleaning",
    icon: "broom",
    title: "Cleaning Control",
    subtitle: "Live cleaner CCTV monitor",
    empty: "No active cleaners right now.",
    color: "#14b8a6",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "delivery",
    icon: "truck-delivery-outline",
    title: "Delivery Control",
    subtitle: "Live delivery CCTV monitor",
    empty: "No active delivery riders right now.",
    color: "#0f67ff",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "education",
    icon: "school-outline",
    title: "Education Control",
    subtitle: "Live educator CCTV monitor",
    empty: "No active educators right now.",
    color: "#8b5cf6",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "electrician",
    icon: "lightning-bolt-outline",
    title: "Electrician Control",
    subtitle: "Live electrician CCTV monitor",
    empty: "No active electricians right now.",
    color: "#7c3aed",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "gardening",
    icon: "flower-outline",
    title: "Gardening Control",
    subtitle: "Live gardener CCTV monitor",
    empty: "No active gardeners right now.",
    color: "#22c55e",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "logistics",
    icon: "warehouse",
    title: "Logistics Control",
    subtitle: "Live logistics CCTV monitor",
    empty: "No active logistics providers right now.",
    color: "#7c3aed",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "mechanic",
    icon: "wrench-outline",
    title: "Mechanic Control",
    subtitle: "Live mechanic CCTV monitor",
    empty: "No active mechanics right now.",
    color: "#8b5cf6",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "motorcycle",
    icon: "motorbike",
    title: "Motorcycle Control",
    subtitle: "Live motorcycle CCTV monitor",
    empty: "No active motorcycles right now.",
    color: "#ea580c",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "nursing",
    icon: "needle",
    title: "Nursing Control",
    subtitle: "Live nurse CCTV monitor",
    empty: "No active nurses right now.",
    color: "#0f67ff",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "towing",
    icon: "tow-truck",
    title: "Towing Control",
    subtitle: "Live tow truck CCTV monitor",
    empty: "No active tow trucks right now.",
    color: "#f59e0b",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
  {
    slug: "truck",
    icon: "truck-outline",
    title: "Truck Control",
    subtitle: "Live truck CCTV monitor",
    empty: "No active trucks right now.",
    color: "#475569",
    table: "berries_global_live_monitor",
    keyField: "provider_id",
    profileTable: "berries_provider_registrations",
    profileKey: "id",
  },
];

const TEMPLATE = (svc) => `// ${svc.slug}/admin/live-monitor.tsx - ${svc.title}
// CCTV-style brown parchment control room map for active ${svc.slug} providers.
// Only shows ${svc.slug} service providers. Brown map matching Berries control room standard.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../../src/lib/supabase";

const BROWN = "#7c4a21";
const TEXT = "#111827";
const MUTED = "#64748b";
const GREEN = "#22c55e";
const RED = "#ef4444";
const YELLOW = "#f59e0b";

// ── Brown parchment map style ──────────────────────────────────────
const CONTROL_ROOM_MAP_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#efe1c5" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#5b3a1f" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#f8f0df" }] },
  { featureType: "administrative", elementType: "geometry.stroke", stylers: [{ color: "#c9a36a" }] },
  { featureType: "landscape.natural", elementType: "geometry", stylers: [{ color: "#e7d3ad" }] },
  { featureType: "poi", elementType: "geometry", stylers: [{ color: "#d8c39b" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#b7c08b" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#b67b43" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#7c4a21" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#9f5f2f" }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#5a3018" }] },
  { featureType: "transit", elementType: "geometry", stylers: [{ color: "#c59a63" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#9db5b7" }] },
];

// ── Service config ────────────────────────────────────────────────
const SERVICE = "${svc.slug}";
const ICON = "${svc.icon}" as const;
const TITLE = "${svc.title}";
const SUBTITLE = "${svc.subtitle}";
const EMPTY = "${svc.empty}";

// ── Types ──────────────────────────────────────────────────────────
type LiveRow = {
  id: string;
  provider_id: string;
  provider_name?: string | null;
  latitude: number;
  longitude: number;
  heading: number | null;
  speed?: number | null;
  status?: string | null;
  city?: string | null;
  updated_at: string | null;
};

type ProfileRow = {
  id: string;
  full_name: string | null;
  display_name: string | null;
  phone: string | null;
};

type MonitorEntry = {
  id: string;
  providerId: string;
  latitude: number;
  longitude: number;
  heading: number;
  speed: number;
  updated_at: string | null;
  provider_name: string;
  phone: string | null;
  city: string | null;
  status: string | null;
};

// ── Helpers ────────────────────────────────────────────────────────
function validCoord(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

function agoText(v?: string | null) {
  if (!v) return "No update";
  const diff = Math.max(0, Date.now() - new Date(v).getTime());
  const sec = Math.round(diff / 1000);
  if (sec < 60) return \`\${sec}s ago\`;
  const min = Math.round(sec / 60);
  if (min < 60) return \`\${min}m ago\`;
  return \`\${Math.round(min / 60)}h ago\`;
}

function isOffline(updatedAt?: string | null) {
  if (!updatedAt) return true;
  return Date.now() - new Date(updatedAt).getTime() > 60_000;
}

// ── Component ──────────────────────────────────────────────────────
export default function ${svc.slug.charAt(0).toUpperCase() + svc.slug.slice(1)}LiveMonitor() {
  const mapRef = useRef<MapView | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [entries, setEntries] = useState<MonitorEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      // ── Primary: query global live monitor filtered by this service ──
      const { data: liveRows, error: liveErr } = await supabase
        .from("${svc.table}")
        .select("*")
        .eq("service_type", SERVICE)
        .order("updated_at", { ascending: false })
        .limit(200);

      if (liveErr) throw liveErr;

      const liveData = ((liveRows || []) as LiveRow[]).filter(
        (r) => validCoord(Number(r.latitude), Number(r.longitude))
      );

      const providerIds = [...new Set(liveData.map((r) => r.provider_id).filter(Boolean))];
      const profileMap = new Map<string, ProfileRow>();

      if (providerIds.length) {
        // ── Try service-specific profile table first, then fallback to generic ──
        const { data: profiles } = await supabase
          .from("${svc.profileTable}")
          .select("id, full_name, display_name, phone")
          .in("${svc.profileKey}", providerIds);
        (profiles || []).forEach((p: any) => profileMap.set(p.id, p));
      }

      const parsed: MonitorEntry[] = liveData.map((row) => {
        const profile = profileMap.get(row.provider_id);
        return {
          id: row.id,
          providerId: row.provider_id,
          latitude: Number(row.latitude),
          longitude: Number(row.longitude),
          heading: Number(row.heading || 0),
          speed: Number(row.speed || 0),
          updated_at: row.updated_at || null,
          provider_name: row.provider_name || profile?.display_name || profile?.full_name || "Provider",
          phone: profile?.phone || null,
          city: row.city || null,
          status: row.status || null,
        };
      });

      setEntries(parsed);
    } catch (e: any) {
      Alert.alert("Live Monitor", e?.message || "Could not load live data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // ── Realtime subscription ───────────────────────────────────────
  useEffect(() => {
    loadData();

    const channel = supabase
      .channel(\`\${SERVICE}-admin-live\`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "${svc.table}" },
        (payload) => {
          // Only trigger reload for this service type
          const row = payload.new || payload.old;
          if (row && row.service_type === SERVICE) {
            loadData();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel).catch(() => {});
    };
  }, [loadData]);

  const activeCount = useMemo(() => entries.length, [entries]);
  const onlineCount = useMemo(() => entries.filter((e) => !isOffline(e.updated_at)).length, [entries]);
  const offlineCount = useMemo(() => entries.filter((e) => isOffline(e.updated_at)).length, [entries]);
  const selectedEntry = useMemo(() => entries.find((e) => e.id === selectedId) || null, [entries, selectedId]);

  const focusEntry = useCallback((entry: MonitorEntry) => {
    setSelectedId(entry.id);
    mapRef.current?.animateCamera(
      { center: { latitude: entry.latitude, longitude: entry.longitude }, pitch: 38, heading: entry.heading, zoom: 15 },
      { duration: 700 },
    );
  }, []);

  const callProvider = useCallback((entry: MonitorEntry) => {
    if (!entry.phone) { Alert.alert("Phone", "Provider phone is not available."); return; }
    Linking.openURL(\`tel:\${entry.phone}\`);
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={GREEN} />
        <Text style={styles.loadingText}>Opening Berries control room...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <MapView
        ref={mapRef}
        style={styles.map}
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        initialRegion={{ latitude: 24.1477, longitude: 120.6736, latitudeDelta: 0.08, longitudeDelta: 0.08 }}
        customMapStyle={CONTROL_ROOM_MAP_STYLE}
        showsUserLocation={false}
        showsCompass
      >
        {entries.map((e) => {
          const offline = isOffline(e.updated_at);
          const selected = e.id === selectedId;
          return (
            <Marker
              key={e.id}
              coordinate={{ latitude: e.latitude, longitude: e.longitude }}
              rotation={e.heading}
              onPress={() => focusEntry(e)}
            >
              <View style={[styles.marker, offline && styles.markerOffline, selected && styles.markerSelected]}>
                <MaterialCommunityIcons name={ICON} size={18} color="#fff" />
              </View>
            </Marker>
          );
        })}
      </MapView>

      {/* Header */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color="#ffffff" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{TITLE}</Text>
          <Text style={styles.headerSub}>{SUBTITLE}</Text>
        </View>
        <Pressable style={styles.refreshBtn} onPress={() => { setRefreshing(true); loadData(); }}>
          <MaterialCommunityIcons name="refresh" size={18} color="#ffffff" />
        </Pressable>
      </View>

      {/* Stats */}
      <View style={styles.statsRow}>
        <View style={styles.statPill}>
          <Text style={styles.statValue}>{activeCount}</Text>
          <Text style={styles.statLabel}>Live</Text>
        </View>
        <View style={styles.statPill}>
          <Text style={[styles.statValue, { color: GREEN }]}>{onlineCount}</Text>
          <Text style={styles.statLabel}>Online</Text>
        </View>
        <View style={styles.statPill}>
          <Text style={[styles.statValue, { color: RED }]}>{offlineCount}</Text>
          <Text style={styles.statLabel}>Offline</Text>
        </View>
      </View>

      {/* Selected detail card */}
      {selectedEntry && (
        <View style={styles.popCard}>
          <View style={styles.popHeader}>
            <View>
              <Text style={styles.popTitle}>{selectedEntry.provider_name}</Text>
              <Text style={styles.popSub}>Last: {agoText(selectedEntry.updated_at)}</Text>
            </View>
            <Pressable onPress={() => setSelectedId(null)}>
              <MaterialCommunityIcons name="close" size={18} color={MUTED} />
            </Pressable>
          </View>

          <View style={styles.infoGrid}>
            <Text style={styles.infoText}>Status: {selectedEntry.status || "active"}</Text>
            <Text style={styles.infoText}>Speed: {Number(selectedEntry.speed || 0).toFixed(1)} km/h</Text>
            <Text style={styles.infoText}>Heading: {Number(selectedEntry.heading || 0).toFixed(0)}°</Text>
            {selectedEntry.city ? <Text style={styles.infoText}>City: {selectedEntry.city}</Text> : null}
          </View>

          <View style={styles.actionRow}>
            <Pressable style={styles.greenBtn} onPress={() => callProvider(selectedEntry)}>
              <MaterialCommunityIcons name="phone" size={14} color="#ffffff" />
              <Text style={styles.greenBtnText}>Call</Text>
            </Pressable>
            <Pressable style={styles.ghostBtn} onPress={() => focusEntry(selectedEntry)}>
              <Text style={styles.ghostBtnText}>Focus</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Bottom list */}
      <View style={styles.bottomPanel}>
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
          showsVerticalScrollIndicator={false}
        >
          {entries.length === 0 ? (
            <Text style={styles.emptyText}>{EMPTY}</Text>
          ) : (
            entries.map((e) => {
              const offline = isOffline(e.updated_at);
              return (
                <Pressable
                  key={e.id}
                  style={[styles.listItem, selectedId === e.id && styles.listItemActive]}
                  onPress={() => focusEntry(e)}
                >
                  <View style={[styles.statusDot, { backgroundColor: offline ? RED : GREEN }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{e.provider_name}</Text>
                    <Text style={styles.listSub}>{agoText(e.updated_at)} · {e.city || "Unknown"}</Text>
                  </View>
                  <MaterialCommunityIcons name="crosshairs-gps" size={18} color={BROWN} />
                </Pressable>
              );
            })
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#2b2119" },
  center: { flex: 1, backgroundColor: "#2b2119", alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 8, color: "#fff7ed", fontSize: 11, fontWeight: "800" },
  map: { ...StyleSheet.absoluteFillObject },
  header: { position: "absolute", top: Platform.OS === "ios" ? 56 : 24, left: 12, right: 12, backgroundColor: "rgba(43,33,25,0.90)", borderRadius: 22, padding: 11, flexDirection: "row", alignItems: "center", gap: 9, borderWidth: 1, borderColor: "rgba(250,204,21,0.20)" },
  backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.12)", alignItems: "center", justifyContent: "center" },
  refreshBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: GREEN, alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#fff7ed", fontSize: 16, fontWeight: "900" },
  headerSub: { color: "#d6c2a4", fontSize: 10, fontWeight: "800" },
  statsRow: { position: "absolute", top: Platform.OS === "ios" ? 125 : 94, left: 12, right: 12, flexDirection: "row", gap: 7 },
  statPill: { flex: 1, borderRadius: 16, backgroundColor: "rgba(43,33,25,0.86)", paddingVertical: 8, alignItems: "center", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)" },
  statValue: { color: "#fff7ed", fontSize: 15, fontWeight: "900" },
  statLabel: { color: "#d6c2a4", fontSize: 8, fontWeight: "900" },
  marker: { width: 38, height: 38, borderRadius: 19, backgroundColor: GREEN, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "#ffffff" },
  markerOffline: { backgroundColor: RED },
  markerSelected: { width: 46, height: 46, borderRadius: 23, backgroundColor: "#15803d" },
  popCard: { position: "absolute", left: 12, right: 12, bottom: 210, backgroundColor: "rgba(255,251,235,0.96)", borderRadius: 22, padding: 12, borderWidth: 1, borderColor: "#d6b982" },
  popHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  popTitle: { color: TEXT, fontSize: 14, fontWeight: "900" },
  popSub: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  infoGrid: { marginTop: 10, gap: 3 },
  infoText: { color: "#334155", fontSize: 10, fontWeight: "800" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  greenBtn: { flex: 1.4, borderRadius: 999, backgroundColor: GREEN, paddingVertical: 9, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 5 },
  greenBtnText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  ghostBtn: { flex: 1, borderRadius: 999, backgroundColor: "#f3e7cf", paddingVertical: 9, alignItems: "center" },
  ghostBtnText: { color: BROWN, fontSize: 10, fontWeight: "900" },
  bottomPanel: { position: "absolute", left: 12, right: 12, bottom: Platform.OS === "ios" ? 18 : 10, height: 190, backgroundColor: "rgba(255,251,235,0.96)", borderRadius: 24, padding: 10, borderWidth: 1, borderColor: "#d6b982" },
  list: { flex: 1 },
  listContent: { paddingBottom: 12, gap: 7 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", textAlign: "center", marginTop: 25 },
  listItem: { flexDirection: "row", alignItems: "center", gap: 9, backgroundColor: "#fffaf0", borderRadius: 16, padding: 10, borderWidth: 1, borderColor: "#ead7b2" },
  listItemActive: { borderColor: GREEN, borderWidth: 2 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  listTitle: { color: TEXT, fontSize: 11, fontWeight: "900" },
  listSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
});
`;

const BASE_DIR = path.join(__dirname, "..", "app", "company-stack", "berries-services");

SERVICES.forEach((svc) => {
  const dir = path.join(BASE_DIR, svc.slug, "admin");
  const filepath = path.join(dir, "live-monitor.tsx");

  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const content = TEMPLATE(svc);
  fs.writeFileSync(filepath, content, "utf-8");
  console.log(`✅ Generated: ${filepath}`);
});

console.log(`\n🎉 Done! Generated ${SERVICES.length} brown-map live monitors.`);