// private-teacher/admin/live-monitor.tsx - Private Teacher Live Monitor
// CCTV-style control room map for active private teachers.
// Brown parchment map style matching Berries control room standard.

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
import CityBoundaryOverlay from "../../../../../src/components/berries-services/CityBoundaryOverlay";
import { applyAdminScopeToQuery, useServiceAdmin } from "../../../../../src/lib/admin-guard";

const BROWN = "#7c4a21";
const TAN = "#f3ead7";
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

// ── Types ──────────────────────────────────────────────────────────
type TeacherLocationRow = {
  id: string;
  teacher_id: string;
  location?: any;
  heading?: number | null;
  speed?: number | null;
  updated_at?: string | null;
};

type TeacherProfileRow = {
  id: string;
  user_id?: string | null;
  full_name: string | null;
  display_name: string | null;
  phone?: string | null;
};

type RegistrationScopeRow = {
  id: string;
  user_id?: string | null;
  city?: string | null;
  country_code?: string | null;
};

type MonitorEntry = {
  id: string;
  teacher_id: string;
  latitude: number;
  longitude: number;
  heading: number;
  speed: number;
  updated_at: string | null;
  provider_name: string;
  phone: string | null;
  city: string | null;
  countryCode: string | null;
};

// ── Helpers ────────────────────────────────────────────────────────
function validCoord(lat: number, lng: number) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

function agoText(v?: string | null) {
  if (!v) return "No update";
  const diff = Math.max(0, Date.now() - new Date(v).getTime());
  const sec = Math.round(diff / 1000);
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.round(min / 60)}h ago`;
}

function isOffline(updatedAt?: string | null) {
  if (!updatedAt) return true;
  return Date.now() - new Date(updatedAt).getTime() > 30_000;
}

/** Parse PostGIS EWKT string like "SRID=4326;POINT(120.6736 24.1477)" */
function parsePostGISPoint(raw: any): { lat: number; lng: number } | null {
  if (!raw) return null;
  try {
    const str: string = typeof raw === "string" ? raw : JSON.stringify(raw);
    const match = str.match(/POINT\s*\(\s*([-\d.]+)\s+([-\d.]+)\s*\)/i);
    if (match) {
      const lng = Number(match[1]);
      const lat = Number(match[2]);
      if (validCoord(lat, lng)) return { lat, lng };
    }
    // GeoJSON fallback
    if (typeof raw === "object" && raw?.coordinates?.length === 2) {
      const [lng, lat] = raw.coordinates;
      if (validCoord(lat, lng)) return { lat, lng };
    }
  } catch {}
  return null;
}

// ── Component ──────────────────────────────────────────────────────
export default function PrivateTeacherLiveMonitor() {
  const adminScope = useServiceAdmin("private-teacher");
  const mapRef = useRef<MapView | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [entries, setEntries] = useState<MonitorEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // ── Data loading ────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    try {
      // Query PostGIS live locations joined with teacher profiles
      const { data: locRows, error: locErr } = await supabase
        .from("berries_teacher_live_locations")
        .select("id, teacher_id, location, heading, speed, updated_at")
        .order("updated_at", { ascending: false })
        .limit(100);

      if (locErr) throw locErr;

      const liveData = (locRows || []) as TeacherLocationRow[];

      // Get teacher profile names
      const teacherIds = [...new Set(liveData.map((r) => r.teacher_id).filter(Boolean))];
      let profileMap = new Map<string, TeacherProfileRow>();
      const registrationMap = new Map<string, RegistrationScopeRow>();

      if (teacherIds.length) {
        const { data: profiles } = await supabase
          .from("berries_teacher_profiles")
          .select("id, user_id, full_name, display_name, phone")
          .in("id", teacherIds);
        (profiles || []).forEach((p: any) => profileMap.set(p.id, p));

        const userIds = [...new Set((profiles || []).map((p: any) => p.user_id).filter(Boolean))];
        if (userIds.length) {
          let registrationQuery = supabase
            .from("berries_provider_registrations")
            .select("id,user_id,city,country_code")
            .eq("service_type", "private-teacher")
            .eq("verification_status", "approved")
            .in("user_id", userIds);
          registrationQuery = applyAdminScopeToQuery(registrationQuery, adminScope);
          const { data: registrations } = await registrationQuery;
          (registrations || []).forEach((registration: any) => {
            if (registration.user_id) registrationMap.set(registration.user_id, registration);
          });
        }
      }

      const parsed: MonitorEntry[] = [];
      for (const row of liveData) {
        const point = parsePostGISPoint(row.location);
        if (!point) continue;
        const profile = profileMap.get(row.teacher_id);
        const registration = profile?.user_id ? registrationMap.get(profile.user_id) : null;
        if (!registration) continue;
        parsed.push({
          id: row.id,
          teacher_id: row.teacher_id,
          latitude: point.lat,
          longitude: point.lng,
          heading: Number(row.heading || 0),
          speed: Number(row.speed || 0),
          updated_at: row.updated_at || null,
          provider_name: profile?.display_name || profile?.full_name || "Teacher",
          phone: profile?.phone || null,
          city: registration.city || null,
          countryCode: registration.country_code || null,
        });
      }

      setEntries(parsed);
    } catch (e: any) {
      Alert.alert("Live Monitor", e?.message || "Could not load live data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [adminScope]);

  // ── Realtime subscription ───────────────────────────────────────
  useEffect(() => {
    loadData();

    const channel = supabase
      .channel("private-teacher-admin-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_teacher_live_locations" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel).catch(() => {});
    };
  }, [loadData]);

  // ── Derived data ────────────────────────────────────────────────
  const activeCount = useMemo(() => entries.length, [entries]);
  const onlineCount = useMemo(() => entries.filter((e) => !isOffline(e.updated_at)).length, [entries]);
  const offlineCount = useMemo(() => entries.filter((e) => isOffline(e.updated_at)).length, [entries]);
  const selectedEntry = useMemo(
    () => entries.find((e) => e.id === selectedId) || null,
    [entries, selectedId],
  );

  const focusEntry = useCallback(
    (entry: MonitorEntry) => {
      setSelectedId(entry.id);
      if (mapRef.current) {
        mapRef.current.animateCamera(
          {
            center: { latitude: entry.latitude, longitude: entry.longitude },
            pitch: 38,
            heading: entry.heading || 0,
            zoom: 15,
          },
          { duration: 700 },
        );
      }
    },
    [],
  );

  const callTeacher = useCallback((entry: MonitorEntry) => {
    if (!entry.phone) {
      Alert.alert("Phone", "Teacher phone is not available.");
      return;
    }
    Linking.openURL(`tel:${entry.phone}`);
  }, []);

  // ── Loading ─────────────────────────────────────────────────────
  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={GREEN} />
        <Text style={styles.loadingText}>Opening Berries control room...</Text>
      </SafeAreaView>
    );
  }

  // ── Render ──────────────────────────────────────────────────────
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
        <CityBoundaryOverlay
          countryCode={adminScope.countryCode}
          city={adminScope.isCityAdmin ? adminScope.city : null}
          cityNames={adminScope.isCountryAdmin ? entries.map((entry) => entry.city) : []}
        />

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
              <View
                style={[
                  styles.marker,
                  offline && styles.markerOffline,
                  selected && styles.markerSelected,
                ]}
              >
                <MaterialCommunityIcons name="school" size={18} color="#fff" />
              </View>
            </Marker>
          );
        })}
      </MapView>

      {/* ── Header ──────────────────────────────────────────────── */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color="#ffffff" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Private Teacher Control</Text>
          <Text style={styles.headerSub}>Live teacher CCTV monitor</Text>
        </View>
        <Pressable
          style={styles.refreshBtn}
          onPress={() => {
            setRefreshing(true);
            loadData();
          }}
        >
          <MaterialCommunityIcons name="refresh" size={18} color="#ffffff" />
        </Pressable>
      </View>

      {/* ── Stats row ───────────────────────────────────────────── */}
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

      {/* ── Selected detail card ────────────────────────────────── */}
      {selectedEntry && (
        <View style={styles.popCard}>
          <View style={styles.popHeader}>
            <View>
              <Text style={styles.popTitle}>{selectedEntry.provider_name}</Text>
              <Text style={styles.popSub}>Last update: {agoText(selectedEntry.updated_at)}</Text>
            </View>
            <Pressable onPress={() => setSelectedId(null)}>
              <MaterialCommunityIcons name="close" size={18} color={MUTED} />
            </Pressable>
          </View>

          <View style={styles.infoGrid}>
            <Text style={styles.infoText}>
              Speed: {Number(selectedEntry.speed || 0).toFixed(1)} km/h
            </Text>
            <Text style={styles.infoText}>
              Heading: {Number(selectedEntry.heading || 0).toFixed(0)}°
            </Text>
            <Text style={styles.infoText}>
              Lat: {Number(selectedEntry.latitude).toFixed(5)} · Lng: {Number(selectedEntry.longitude).toFixed(5)}
            </Text>
          </View>

          <View style={styles.actionRow}>
            <Pressable style={styles.greenBtn} onPress={() => callTeacher(selectedEntry)}>
              <MaterialCommunityIcons name="phone" size={14} color="#ffffff" />
              <Text style={styles.greenBtnText}>Call Teacher</Text>
            </Pressable>
            <Pressable style={styles.ghostBtn} onPress={() => focusEntry(selectedEntry)}>
              <Text style={styles.ghostBtnText}>Focus</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* ── Bottom list panel ───────────────────────────────────── */}
      <View style={styles.bottomPanel}>
        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
          showsVerticalScrollIndicator={false}
        >
          {entries.length === 0 ? (
            <Text style={styles.emptyText}>No active teachers right now.</Text>
          ) : (
            entries.map((e) => {
              const offline = isOffline(e.updated_at);
              const statusColor = offline ? RED : GREEN;
              return (
                <Pressable
                  key={e.id}
                  style={[styles.listItem, selectedId === e.id && styles.listItemActive]}
                  onPress={() => focusEntry(e)}
                >
                  <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.listTitle}>{e.provider_name}</Text>
                    <Text style={styles.listSub}>
                      {agoText(e.updated_at)} · {Number(e.speed || 0).toFixed(1)} km/h
                    </Text>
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

// ── Styles ─────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#2b2119" },
  center: {
    flex: 1,
    backgroundColor: "#2b2119",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: { marginTop: 8, color: "#fff7ed", fontSize: 11, fontWeight: "800" },
  map: { ...StyleSheet.absoluteFillObject },

  header: {
    position: "absolute",
    top: Platform.OS === "ios" ? 56 : 24,
    left: 12,
    right: 12,
    backgroundColor: "rgba(43,33,25,0.90)",
    borderRadius: 22,
    padding: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderWidth: 1,
    borderColor: "rgba(250,204,21,0.20)",
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { color: "#fff7ed", fontSize: 16, fontWeight: "900" },
  headerSub: { color: "#d6c2a4", fontSize: 10, fontWeight: "800" },

  statsRow: {
    position: "absolute",
    top: Platform.OS === "ios" ? 125 : 94,
    left: 12,
    right: 12,
    flexDirection: "row",
    gap: 7,
  },
  statPill: {
    flex: 1,
    borderRadius: 16,
    backgroundColor: "rgba(43,33,25,0.86)",
    paddingVertical: 8,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  statValue: { color: "#fff7ed", fontSize: 15, fontWeight: "900" },
  statLabel: { color: "#d6c2a4", fontSize: 8, fontWeight: "900" },

  marker: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "#ffffff",
  },
  markerOffline: { backgroundColor: RED },
  markerSelected: { width: 46, height: 46, borderRadius: 23, backgroundColor: "#15803d" },

  popCard: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 210,
    backgroundColor: "rgba(255,251,235,0.96)",
    borderRadius: 22,
    padding: 12,
    borderWidth: 1,
    borderColor: "#d6b982",
  },
  popHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  popTitle: { color: TEXT, fontSize: 14, fontWeight: "900" },
  popSub: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  infoGrid: { marginTop: 10, gap: 3 },
  infoText: { color: "#334155", fontSize: 10, fontWeight: "800" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  greenBtn: {
    flex: 1.4,
    borderRadius: 999,
    backgroundColor: GREEN,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  greenBtnText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  ghostBtn: {
    flex: 1,
    borderRadius: 999,
    backgroundColor: "#f3e7cf",
    paddingVertical: 9,
    alignItems: "center",
  },
  ghostBtnText: { color: BROWN, fontSize: 10, fontWeight: "900" },

  bottomPanel: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: Platform.OS === "ios" ? 18 : 10,
    height: 190,
    backgroundColor: "rgba(255,251,235,0.96)",
    borderRadius: 24,
    padding: 10,
    borderWidth: 1,
    borderColor: "#d6b982",
  },
  list: { flex: 1 },
  listContent: { paddingBottom: 12, gap: 7 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", textAlign: "center", marginTop: 25 },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: "#fffaf0",
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: "#ead7b2",
  },
  listItemActive: { borderColor: GREEN, borderWidth: 2 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  listTitle: { color: TEXT, fontSize: 11, fontWeight: "900" },
  listSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
});
