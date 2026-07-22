// app/company-stack/berries-services/plumbing/provider/dashboard.tsx
// PLUMBER DASHBOARD — PHASE 2 MAP-CENTRIC
// Full-screen map + live location + offer markers + route + bottom action panel.
// Mirrors the ride provider dashboard pattern adapted for single-destination plumbing.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Location from "expo-location";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, Region } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";
import { plumbingService } from "../../../../../src/services/PlumbingService";
import {
  getPhaseLabel,
  getProviderAction,
  isTerminal,
  type JobPhase,
} from "../../../../../src/services/PlumbingStateEngine";
import type {
  PlumbingRequestRow,
  PlumbingOfferRow,
  PlumbingMessageRow,
} from "../../../../../src/services/PlumbingService";
import { RouteEngine } from "../../../../../src/BerriesNavigation/RouteEngine";
import { BerriesLatLng } from "../../../../../src/BerriesNavigation/NavigationTypes";
import { BERRIES_DRIVER_MAP_STYLE } from "../../../../../src/BerriesMap/BerriesMapStyles";

const BLUE = "#0f67ff";
const TEXT = "#ffffff";
const MUTED = "#cbd5e1";
const DARK = "#020617";
const GLASS = "rgba(15,23,42,0.84)";
const CARD = "rgba(15,23,42,0.76)";
const BORDER = "rgba(255,255,255,0.16)";
const GREEN = "#10b981";
const RED = "#ef4444";
const AMBER = "#f59e0b";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");
const PANEL_PEEK = 180;
const PANEL_MAX = SCREEN_HEIGHT * 0.55;

// ── Types ────────────────────────────────────────────────────────────
type ProviderProfile = {
  id: string;
  user_id: string;
  full_name: string | null;
  display_name: string | null;
  phone: string | null;
  profile_photo_url: string | null;
  service_radius_km: number;
  is_available: boolean;
  is_verified: boolean;
  rating_avg: number;
  rating_count: number;
};

type Point = { latitude: number; longitude: number };

// ── Helpers ──────────────────────────────────────────────────────────
function pointFrom(lat?: number | null, lng?: number | null): Point | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { latitude: lat, longitude: lng };
}

function distanceKm(a: Point, b: Point): number {
  const r = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  return r * 2 * Math.atan2(
    Math.sqrt(
      Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2),
    ),
    Math.sqrt(1 - Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2)),
  );
}

function statusColor(phase: JobPhase): string {
  const map: Record<string, string> = {
    open: AMBER, accepted: BLUE, scheduled: BLUE, provider_en_route: BLUE, provider_arrived: BLUE, in_progress: GREEN,
    provider_completed: "#6366f1", customer_confirmed: GREEN, rated: "#84cc16",
    cancelled: RED, expired: "#9ca3af", disputed: "#f97316",
  };
  return map[phase] || "#9ca3af";
}

function urgencyBadge(urgency: string) {
  const map: Record<string, { color: string; bg: string; label: string }> = {
    low: { color: GREEN, bg: "#ecfdf5", label: "Low" },
    normal: { color: BLUE, bg: "#eff6ff", label: "Normal" },
    urgent: { color: AMBER, bg: "#fffbeb", label: "Urgent" },
    emergency: { color: RED, bg: "#fef2f2", label: "Emergency" },
  };
  return map[urgency] || map.normal;
}

// ── MAIN COMPONENT ───────────────────────────────────────────────────
export default function PlumbingProviderDashboard() {
  // Core state
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingOnline, setSavingOnline] = useState(false);
  const [driverPoint, setDriverPoint] = useState<Point | null>(null);
  const [driverHeading, setDriverHeading] = useState(0);

  // Map
  const mapRef = useRef<MapView>(null);
  const [followDriver, setFollowDriver] = useState(true);

  // Offers
  const [offers, setOffers] = useState<PlumbingOfferRow[]>([]);
  const [offerRequests, setOfferRequests] = useState<PlumbingRequestRow[]>([]);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [decliningId, setDecliningId] = useState<string | null>(null);

  // Active job
  const [activeJob, setActiveJob] = useState<PlumbingRequestRow | null>(null);
  const [actingJob, setActingJob] = useState(false);

  // Route
  const routeEngineRef = useRef(new RouteEngine());
  const [routeCoords, setRouteCoords] = useState<Point[]>([]);
  const [routeDistance, setRouteDistance] = useState<string>("—");
  const [routeDuration, setRouteDuration] = useState<string>("—");
  const [buildingRoute, setBuildingRoute] = useState(false);

  // Messages
  const [messages, setMessages] = useState<PlumbingMessageRow[]>([]);
  const [newMessage, setNewMessage] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  // Panel
  const [panelExpanded, setPanelExpanded] = useState(false);
  const [panelTab, setPanelTab] = useState<"job" | "chat">("job");

  // Earnings
  const [pastJobs, setPastJobs] = useState<PlumbingRequestRow[]>([]);

  // Refs
  const locationWatcherRef = useRef<Location.LocationSubscription | null>(null);
  const profileRef = useRef<ProviderProfile | null>(null);
  const lastRouteBuildRef = useRef<string>("");

  useEffect(() => { profileRef.current = profile; }, [profile]);

  // ── Location ────────────────────────────────────────────────────────
  const startLocationWatch = useCallback(async (providerId: string) => {
    stopLocationWatch();
    try {
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation });
      const point = { latitude: current.coords.latitude, longitude: current.coords.longitude };
      setDriverPoint(point);
      setDriverHeading(current.coords.heading || 0);
      await saveLiveLocation(providerId, point, current.coords.heading, current.coords.accuracy);
    } catch { /* GPS denied */ }

    const watcher = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 5000, distanceInterval: 15 },
      async (loc) => {
        const point = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
        setDriverPoint(point);
        setDriverHeading(loc.coords.heading || 0);
        await saveLiveLocation(providerId, point, loc.coords.heading, loc.coords.accuracy);
      },
    );
    locationWatcherRef.current = watcher;
  }, []);

  const stopLocationWatch = useCallback(() => {
    if (locationWatcherRef.current) { locationWatcherRef.current.remove(); locationWatcherRef.current = null; }
  }, []);

  const saveLiveLocation = async (pid: string, point: Point, heading?: number | null, accuracy?: number | null) => {
    try {
      const { data: auth } = await supabase.auth.getUser();
      await supabase.from("plumbing_live_locations").upsert({
        provider_id: pid, user_id: auth.user?.id,
        latitude: point.latitude, longitude: point.longitude,
        heading: heading || 0, accuracy: accuracy || null,
        is_online: true, updated_at: new Date().toISOString(),
      }, { onConflict: "provider_id" });
    } catch { /* silent */ }
  };

  // ── Route building ──────────────────────────────────────────────────
  const buildRoute = useCallback(async (origin: Point, destination: Point) => {
    const key = `${origin.latitude.toFixed(4)},${origin.longitude.toFixed(4)}->${destination.latitude.toFixed(4)},${destination.longitude.toFixed(4)}`;
    if (lastRouteBuildRef.current === key) return;
    lastRouteBuildRef.current = key;

    try {
      setBuildingRoute(true);
      const route = await routeEngineRef.current.buildRoute(
        origin as BerriesLatLng,
        destination as BerriesLatLng,
        { alternatives: false },
      );
      if (route?.coords) {
        setRouteCoords(route.coords as Point[]);
        setRouteDistance(route.distanceText);
        setRouteDuration(route.durationText);
      }
    } catch {
      setRouteCoords([origin, destination]);
      const km = distanceKm(origin, destination);
      setRouteDistance(`${km.toFixed(1)} km`);
      setRouteDuration(`${Math.max(1, Math.round((km / 30) * 60))} min`);
    } finally {
      setBuildingRoute(false);
    }
  }, []);

  const clearRoute = useCallback(() => {
    setRouteCoords([]);
    setRouteDistance("—");
    setRouteDuration("—");
    lastRouteBuildRef.current = "";
  }, []);

  // ── Load profile ────────────────────────────────────────────────────
  const loadProfile = useCallback(async (showLoader = true) => {
    try {
      if (showLoader) setLoading(true);
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) { router.replace("/auth/login" as any); return; }

      const { data: row } = await supabase.from("plumbing_provider_profiles")
        .select("*").eq("user_id", userId).maybeSingle();
      if (!row) { router.replace("/company-stack/berries-services/plumbing/provider/register" as any); return; }

      const prof = row as ProviderProfile;
      setProfile(prof);

      if (prof.is_available && !locationWatcherRef.current) startLocationWatch(prof.id);

      const { data: activeRows } = await supabase.from("plumbing_requests").select("*")
        .eq("provider_id", prof.id)
        .not("status", "in", '("rated","cancelled","expired")')
        .order("created_at", { ascending: false }).limit(1);
      const active = (activeRows?.[0] as PlumbingRequestRow) || null;
      setActiveJob(active);
      if (active?.id) {
        const msgs = await plumbingService.getMessagesForRequest(active.id);
        setMessages(msgs);
      }

      if (prof.is_available) await loadOffers(prof);

      const { data: pastRows } = await supabase.from("plumbing_requests").select("*")
        .eq("provider_id", prof.id).in("status", ["rated", "cancelled", "expired"])
        .order("updated_at", { ascending: false }).limit(20);
      setPastJobs((pastRows || []) as PlumbingRequestRow[]);
    } catch (e: any) {
      if (showLoader) Alert.alert("Load error", e?.message || "Could not load dashboard.");
    } finally { setLoading(false); }
  }, [startLocationWatch]);

  const loadOffers = useCallback(async (prof: ProviderProfile) => {
    try {
      const { data } = await supabase.from("plumbing_request_offers")
        .select("*, plumbing_requests(*)").eq("provider_id", prof.id)
        .eq("status", "sent").order("sent_at", { ascending: false }).limit(30);
      const offs: PlumbingOfferRow[] = [];
      const reqs: PlumbingRequestRow[] = [];
      for (const row of data || []) {
        offs.push({
          id: row.id, request_id: row.request_id, provider_id: row.provider_id,
          status: row.status, distance_km: row.distance_km,
          sent_at: row.sent_at, opened_at: row.opened_at, accepted_at: row.accepted_at, expired_at: row.expired_at,
        });
        if (row.plumbing_requests) reqs.push(row.plumbing_requests as PlumbingRequestRow);
      }
      setOffers(offs); setOfferRequests(reqs);
    } catch { /* silent */ }
  }, []);

  // ── Realtime ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!profile?.id) return;
    const channel = supabase.channel(`plumbing-provider-${profile.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "plumbing_request_offers", filter: `provider_id=eq.${profile.id}` },
        async (payload) => {
          const offer = payload.new as PlumbingOfferRow;
          if (offer?.status === "sent") {
            const { data: req } = await supabase.from("plumbing_requests").select("*").eq("id", offer.request_id).maybeSingle();
            if (req) {
              setOffers((prev) => prev.some(o => o.id === offer.id) ? prev : [offer, ...prev]);
              setOfferRequests((prev) => prev.some(r => r.id === req.id) ? prev : [req as PlumbingRequestRow, ...prev]);
            }
          }
        }).subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [profile?.id]);

  useEffect(() => {
    if (!activeJob?.id) return;
    const sub = plumbingService.subscribeToRequest(activeJob.id, (row) => {
      setActiveJob(row);
      if (isTerminal(row.status as JobPhase)) loadProfile(false);
    });
    return () => sub.unsubscribe();
  }, [activeJob?.id, loadProfile]);

  useEffect(() => {
    if (!activeJob?.id) return;
    const sub = plumbingService.subscribeToMessages(activeJob.id, (msg) => {
      setMessages((prev) => prev.some(m => m.id === msg.id) ? prev : [...prev, msg]);
    });
    return () => sub.unsubscribe();
  }, [activeJob?.id]);

  // Build route when we have both driver and job points
  const jobDest = useMemo(() => pointFrom(activeJob?.latitude, activeJob?.longitude), [activeJob]);
  useEffect(() => {
    if (!driverPoint || !jobDest || isTerminal(activeJob?.status as JobPhase)) { clearRoute(); return; }
    buildRoute(driverPoint, jobDest);
  }, [driverPoint, jobDest, activeJob?.status, buildRoute, clearRoute]);

  useEffect(() => { loadProfile(true); return () => stopLocationWatch(); }, []);

  // ── Map region ──────────────────────────────────────────────────────
  const initialRegion = useMemo<Region>(() => {
    const p = driverPoint || { latitude: 24.1477, longitude: 120.6736 };
    return { latitude: p.latitude, longitude: p.longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 };
  }, []);

  const fitMap = useCallback(() => {
    const coords: Point[] = [driverPoint, jobDest].filter(Boolean) as Point[];
    if (coords.length >= 2) mapRef.current?.fitToCoordinates(coords, {
      edgePadding: { top: 80, right: 50, bottom: PANEL_PEEK + 40, left: 50 }, animated: true,
    });
  }, [driverPoint, jobDest]);

  // Follow driver when no route
  useEffect(() => {
    if (!followDriver || !driverPoint) return;
    if (routeCoords.length > 0) return;
    mapRef.current?.animateCamera({ center: driverPoint, heading: driverHeading, pitch: 40, zoom: 16 }, { duration: 800 });
  }, [driverPoint, driverHeading, followDriver, routeCoords]);

  // ── Actions ─────────────────────────────────────────────────────────
  const toggleOnline = useCallback(async () => {
    if (!profile) return;
    try {
      setSavingOnline(true);
      const nextValue = !profile.is_available;
      if (nextValue) {
        const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.BestForNavigation });
        const point = { latitude: current.coords.latitude, longitude: current.coords.longitude };
        setDriverPoint(point); setDriverHeading(current.coords.heading || 0);
        await saveLiveLocation(profile.id, point, current.coords.heading, current.coords.accuracy);
        await supabase.from("plumbing_provider_profiles").update({ is_available: true, updated_at: new Date().toISOString() }).eq("id", profile.id);
        startLocationWatch(profile.id);
        const nextProf = { ...profile, is_available: true };
        setProfile(nextProf);
        await loadOffers(nextProf);
      } else {
        stopLocationWatch();
        await supabase.from("plumbing_live_locations").update({ is_online: false, updated_at: new Date().toISOString() }).eq("provider_id", profile.id);
        await supabase.from("plumbing_provider_profiles").update({ is_available: false, updated_at: new Date().toISOString() }).eq("id", profile.id);
        setOffers([]); setOfferRequests([]); clearRoute();
        setProfile({ ...profile, is_available: false });
      }
    } catch (e: any) { Alert.alert("Toggle failed", e?.message || "Could not change online status."); }
    finally { setSavingOnline(false); }
  }, [profile, startLocationWatch, stopLocationWatch, loadOffers, clearRoute]);

  const acceptOffer = useCallback(async (requestId: string) => {
    if (!profile || acceptingId) return;
    try {
      setAcceptingId(requestId);
      await plumbingService.openOffer(requestId, profile.id);
      const updated = await plumbingService.acceptRequest(requestId, profile.id);
      setActiveJob(updated);
      setOffers([]); setOfferRequests([]);
      const msgs = await plumbingService.getMessagesForRequest(requestId);
      setMessages(msgs);
      setPanelTab("job");
      setPanelExpanded(true);
    } catch (e: any) {
      Alert.alert("Accept failed", e?.message || "The job may have been taken by another plumber.");
      loadOffers(profile);
    } finally { setAcceptingId(null); }
  }, [profile, acceptingId, loadOffers]);

  const declineOffer = useCallback(async (offerId: string, requestId: string) => {
    if (!profile || decliningId) return;
    try {
      setDecliningId(offerId);
      await supabase.from("plumbing_request_offers").update({ status: "declined" }).eq("id", offerId);
      setOffers((prev) => prev.filter(o => o.id !== offerId));
      setOfferRequests((prev) => prev.filter(r => r.id !== requestId));
    } catch { /* silent */ }
    finally { setDecliningId(null); }
  }, [profile, decliningId]);

  const doAction = useCallback(async () => {
    if (!activeJob || !profile || actingJob) return;
    const phase = activeJob.status as JobPhase;
    const action = getProviderAction(phase);
    if (!action) return;
    try {
      setActingJob(true);
      // Handle "accept" (accept job)
      if (action.nextPhase === "accepted") {
        const updated = await plumbingService.acceptRequest(activeJob.id, profile.id);
        setActiveJob(updated);
      }
      // Handle "on my way"
      else if (action.nextPhase === "provider_en_route") {
        const updated = await plumbingService.providerEnRoute(activeJob.id, profile.id);
        setActiveJob(updated);
      }
      // Handle "arrived"
      else if (action.nextPhase === "provider_arrived") {
        const updated = await plumbingService.providerArrived(activeJob.id, profile.id);
        setActiveJob(updated);
      }
      // Handle "start"
      else if (action.nextPhase === "in_progress") {
        const updated = await plumbingService.startService(activeJob.id, profile.id);
        setActiveJob(updated);
      }
      // Handle "complete"
      else if (action.nextPhase === "provider_completed") {
        Alert.alert("Mark Service Complete?", "The customer will be notified and asked to confirm.", [
          { text: "Cancel", style: "cancel" },
          { text: "Mark Complete", onPress: async () => {
            const result = await plumbingService.completeProvider(activeJob.id, profile.id);
            setActiveJob(result);
            clearRoute();
          }},
        ]);
      }
    } catch (e: any) { Alert.alert("Action failed", e?.message || "Could not perform this action."); }
    finally { setActingJob(false); }
  }, [activeJob, profile, actingJob, clearRoute]);

  const sendMessage = useCallback(async () => {
    const text = newMessage.trim();
    if (!text || !activeJob?.id || sendingMsg) return;
    try { setSendingMsg(true); await plumbingService.sendMessage(activeJob.id, text); setNewMessage(""); Keyboard.dismiss(); }
    catch { /* silent */ }
    finally { setSendingMsg(false); }
  }, [newMessage, activeJob?.id, sendingMsg]);

  // ── Derived ─────────────────────────────────────────────────────────
  const isOnline = profile?.is_available === true;
  const isVerified = profile?.is_verified === true;
  const jobPhase = (activeJob?.status as JobPhase) || null;
  const providerAction = jobPhase ? getProviderAction(jobPhase) : null;
  const showChat = jobPhase && ["accepted", "scheduled", "provider_en_route", "provider_arrived", "in_progress", "provider_completed"].includes(jobPhase);

  const offerPins = useMemo(() => offerRequests.map(req => ({
    id: req.id,
    point: pointFrom(req.latitude, req.longitude),
    urgency: req.urgency,
    problemType: req.problem_type,
  })).filter(p => p.point), [offerRequests]);

  // ── Loading ─────────────────────────────────────────────────────────
  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loadingWrap}><ActivityIndicator size="large" color={BLUE} /></View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loadingWrap}>
          <Text style={{ color: MUTED, marginBottom: 12 }}>No provider profile found</Text>
          <Pressable style={styles.registerLink} onPress={() => router.push("/company-stack/berries-services/plumbing/provider/register" as any)}>
            <Text style={styles.registerLinkText}>Register as Plumber</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ── RENDER ──────────────────────────────────────────────────────────
  return (
    <View style={styles.safe}>
      {/* ── MAP ────────────────────────────────────────────────────── */}
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        customMapStyle={BERRIES_DRIVER_MAP_STYLE}
        initialRegion={initialRegion}
        showsCompass={false}
        showsUserLocation={false}
        showsMyLocationButton={false}
        onRegionChangeComplete={() => setFollowDriver(false)}
        zoomEnabled
        rotateEnabled
        scrollEnabled
        pitchEnabled
      >
        {/* Driver Marker */}
        {driverPoint && (
          <Marker
            coordinate={driverPoint}
            title={profile.display_name || "You"}
            description={isOnline ? "Online" : "Offline"}
            rotation={driverHeading}
            anchor={{ x: 0.5, y: 0.5 }}
            flat
            zIndex={100}
          >
            <View style={styles.driverPin}>
              <View style={styles.driverDot} />
            </View>
          </Marker>
        )}

        {/* Job Destination Marker */}
        {jobDest && (
          <Marker coordinate={jobDest} title="Job Location" zIndex={90}>
            <View style={styles.destPin}>
              <View style={styles.destPinInner}>
                <MaterialCommunityIcons name="wrench" size={14} color="#fff" />
              </View>
              <View style={styles.destPinTail} />
            </View>
          </Marker>
        )}

        {/* Offer Pins */}
        {offerPins.map((pin) => (
          <Marker
            key={pin.id}
            coordinate={pin.point!}
            title={pin.problemType || "Plumbing Request"}
            zIndex={50}
          >
            <View style={[styles.offerPin, { backgroundColor: urgencyBadge(pin.urgency).color }]}>
              <Text style={styles.offerPinText}>$</Text>
            </View>
          </Marker>
        ))}

        {/* Route Polyline */}
        {routeCoords.length > 1 && (
          <Polyline
            coordinates={routeCoords}
            strokeWidth={5}
            strokeColor={BLUE}
            lineCap="round"
            lineJoin="round"
            zIndex={10}
          />
        )}
      </MapView>

      {/* ── TOP BAR ─────────────────────────────────────────────────── */}
      <SafeAreaView>
        <View style={styles.topBar}>
          <Pressable style={styles.topBtn} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={24} color="#fff" />
          </Pressable>

          <View style={styles.topCenter}>
            <Text style={styles.topName} numberOfLines={1}>
              {profile.display_name || profile.full_name || "Plumber"}
            </Text>
            {isOnline && (
              <View style={styles.topRouteInfo}>
                <MaterialCommunityIcons name="map-marker-distance" size={12} color={MUTED} />
                <Text style={styles.topRouteText}>
                  {activeJob ? `${routeDistance} • ${routeDuration}` : "Waiting for jobs"}
                </Text>
                {buildingRoute && <ActivityIndicator size="small" color={BLUE} />}
              </View>
            )}
          </View>

          <Pressable
            style={[styles.onlineBtn, isOnline ? styles.onlineBtnOn : styles.onlineBtnOff]}
            onPress={toggleOnline}
            disabled={savingOnline || !isVerified}
          >
            {savingOnline ? <ActivityIndicator size="small" color="#fff" /> : (
              <>
                <View style={[styles.onlineDot, { backgroundColor: isOnline ? "#fff" : MUTED }]} />
                <Text style={[styles.onlineLabel, isOnline && { color: "#fff" }]}>{isOnline ? "On" : "Off"}</Text>
              </>
            )}
          </Pressable>
        </View>
      </SafeAreaView>

      {/* ── RECENTER BUTTON ─────────────────────────────────────────── */}
      {!followDriver && driverPoint && (
        <Pressable style={styles.recenterBtn} onPress={() => { setFollowDriver(true); fitMap(); }}>
          <MaterialCommunityIcons name="crosshairs-gps" size={20} color={BLUE} />
        </Pressable>
      )}

      {/* ── BOTTOM PANEL ────────────────────────────────────────────── */}
      <View style={[styles.panel, { height: panelExpanded ? PANEL_MAX : PANEL_PEEK }]}>
        <Pressable style={styles.panelHandle} onPress={() => setPanelExpanded(!panelExpanded)}>
          <View style={styles.handleBar} />
        </Pressable>

        {/* Panel Header */}
        {activeJob ? (
          <View style={styles.panelHeader}>
            <View style={[styles.phaseBadge, { backgroundColor: statusColor(jobPhase!) + "30" }]}>
              <View style={[styles.phaseDot, { backgroundColor: statusColor(jobPhase!) }]} />
              <Text style={[styles.phaseLabel, { color: statusColor(jobPhase!) }]}>{getPhaseLabel(jobPhase!)}</Text>
            </View>
            <Text style={styles.panelTitle} numberOfLines={1}>{activeJob.problem_type || "Plumbing job"}</Text>
            {activeJob.address && <Text style={styles.panelAddress} numberOfLines={1}>📍 {activeJob.address}</Text>}
            <Text style={styles.panelDistance}>{routeDistance} • {routeDuration}</Text>

            {providerAction && (
              <Pressable style={[styles.actionBtn, actingJob && { opacity: 0.55 }]} onPress={doAction} disabled={actingJob}>
                {actingJob ? <ActivityIndicator color="#fff" /> : (
                  <>
                    <MaterialCommunityIcons
                      name={
                        providerAction.nextPhase === "provider_en_route" ? "car" :
                        providerAction.nextPhase === "provider_arrived" ? "map-marker-check" :
                        providerAction.nextPhase === "in_progress" ? "play-circle" :
                        providerAction.nextPhase === "provider_completed" ? "check-circle" :
                        "check-circle"
                      }
                      size={22} color="#fff"
                    />
                    <Text style={styles.actionLabel}>{providerAction.label}</Text>
                  </>
                )}
              </Pressable>
            )}
          </View>
        ) : isOnline ? (
          <View style={styles.panelHeader}>
            <View style={styles.waitingRow}>
              <View style={styles.pulsingDot} />
              <Text style={styles.waitingText}>Listening for new plumbing requests…</Text>
            </View>
            {offers.length > 0 && (
              <Text style={styles.offerCountText}>{offers.length} new job{offers.length > 1 ? "s" : ""} nearby</Text>
            )}
          </View>
        ) : (
          <View style={styles.panelHeader}>
            <Text style={styles.offlineTitle}>You're offline</Text>
            <Text style={styles.offlineSub}>Go online to receive plumbing requests nearby.</Text>
          </View>
        )}

        {/* Panel Tab Bar (expanded + active job) */}
        {panelExpanded && activeJob && (
          <View style={styles.panelTabs}>
            {(["job", "chat"] as const).map((t) => (
              <Pressable key={t} style={styles.panelTab} onPress={() => setPanelTab(t)}>
                <Text style={[styles.panelTabText, panelTab === t && styles.panelTabActive]}>
                  {t === "job" ? "Job Details" : "Messages"}
                </Text>
                {panelTab === t && <View style={styles.panelTabLine} />}
              </Pressable>
            ))}
          </View>
        )}

        {/* Panel Body (expanded) */}
        {panelExpanded && (
          <ScrollView style={styles.panelBody} contentContainerStyle={styles.panelBodyContent} keyboardShouldPersistTaps="handled">
            {activeJob && panelTab === "job" && (
              <>
                <Text style={styles.detailLabel}>Problem Type</Text>
                <Text style={styles.detailValue}>{activeJob.problem_type || "—"}</Text>
                <Text style={styles.detailLabel}>Description</Text>
                <Text style={styles.detailValue}>{activeJob.description || "No description provided"}</Text>
                <Text style={styles.detailLabel}>Address</Text>
                <Text style={styles.detailValue}>{activeJob.address || "—"}</Text>
                <Text style={styles.detailLabel}>Urgency</Text>
                <Text style={[styles.detailValue, { color: urgencyBadge(activeJob.urgency).color }]}>
                  {urgencyBadge(activeJob.urgency).label}
                </Text>
                {activeJob.preferred_date && (
                  <>
                    <Text style={styles.detailLabel}>Preferred Date</Text>
                    <Text style={styles.detailValue}>{activeJob.preferred_date}{activeJob.preferred_time ? ` at ${activeJob.preferred_time}` : ""}</Text>
                  </>
                )}
              </>
            )}

            {activeJob && panelTab === "chat" && showChat && (
              <>
                {messages.length === 0 && (
                  <Text style={styles.chatEmpty}>No messages yet. Say hello!</Text>
                )}
                {messages.map((msg) => (
                  <View key={msg.id} style={[styles.chatBubble, msg.is_system && styles.chatBubbleSys]}>
                    <Text style={[styles.chatText, msg.is_system && styles.chatTextSys]}>{msg.message}</Text>
                    <Text style={styles.chatTime}>{new Date(msg.created_at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}</Text>
                  </View>
                ))}
              </>
            )}

            {/* Offers shown when NO active job */}
            {!activeJob && offers.map((offer) => {
              const req = offerRequests.find(r => r.id === offer.request_id);
              if (!req) return null;
              return (
                <View key={offer.id} style={styles.offerCard}>
                  <View style={styles.offerCardTop}>
                    <View style={[styles.urgencyBadge, { backgroundColor: urgencyBadge(req.urgency).bg }]}>
                      <Text style={[styles.urgencyText, { color: urgencyBadge(req.urgency).color }]}>{urgencyBadge(req.urgency).label}</Text>
                    </View>
                    {offer.distance_km != null && (
                      <Text style={styles.offerDist}>{offer.distance_km.toFixed(1)} km</Text>
                    )}
                  </View>
                  <Text style={styles.offerProblem}>{req.problem_type || "Plumbing job"}</Text>
                  {req.address && <Text style={styles.offerAddr} numberOfLines={1}>📍 {req.address}</Text>}
                  {req.description && <Text style={styles.offerDesc} numberOfLines={2}>{req.description}</Text>}
                  <View style={styles.offerActions}>
                    <Pressable style={styles.btnDecline} onPress={() => declineOffer(offer.id, req.id)} disabled={decliningId === offer.id}>
                      {decliningId === offer.id ? <ActivityIndicator size="small" color={MUTED} /> : <Text style={styles.btnDeclineText}>Decline</Text>}
                    </Pressable>
                    <Pressable style={styles.btnAccept} onPress={() => acceptOffer(req.id)} disabled={acceptingId === req.id}>
                      {acceptingId === req.id ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.btnAcceptText}>Accept Job</Text>}
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}

        {/* Chat input footer */}
        {panelExpanded && activeJob && panelTab === "chat" && showChat && (
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <View style={styles.chatFooter}>
              <TextInput
                value={newMessage}
                onChangeText={setNewMessage}
                placeholder="Type a message…"
                placeholderTextColor="#64748b"
                style={styles.chatInput}
                multiline
              />
              <Pressable style={[styles.sendBtn, (!newMessage.trim() || sendingMsg) && { opacity: 0.4 }]} onPress={sendMessage} disabled={!newMessage.trim() || sendingMsg}>
                {sendingMsg ? <ActivityIndicator size="small" color="#fff" /> : <MaterialCommunityIcons name="send" size={18} color="#fff" />}
              </Pressable>
            </View>
          </KeyboardAvoidingView>
        )}
      </View>
    </View>
  );
}

// ── STYLES ────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#020617" },
  loadingWrap: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#020617" },

  // Top bar (positioned with SafeAreaView)
  topBar: {
    flexDirection: "row", alignItems: "center", gap: 10,
    marginHorizontal: 14, marginTop: 8,
    backgroundColor: GLASS, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 8,
    borderWidth: 1, borderColor: BORDER,
  },
  topBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  topCenter: { flex: 1, alignItems: "center" },
  topName: { fontSize: 15, fontWeight: "900", color: TEXT },
  topRouteInfo: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  topRouteText: { fontSize: 11, fontWeight: "700", color: MUTED },
  onlineBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  onlineBtnOn: { backgroundColor: GREEN },
  onlineBtnOff: { backgroundColor: "rgba(255,255,255,0.12)" },
  onlineDot: { width: 8, height: 8, borderRadius: 4 },
  onlineLabel: { fontSize: 12, fontWeight: "900", color: MUTED },

  // Recenter button
  recenterBtn: {
    position: "absolute", top: Platform.OS === "ios" ? 150 : 120, right: 16,
    width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff",
    alignItems: "center", justifyContent: "center",
    shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 6, elevation: 5,
  },

  // Driver pin
  driverPin: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(15,103,255,0.25)",
    alignItems: "center", justifyContent: "center",
  },
  driverDot: {
    width: 14, height: 14, borderRadius: 7, backgroundColor: BLUE,
    borderWidth: 2.5, borderColor: "#fff",
  },

  // Destination pin
  destPin: { alignItems: "center" },
  destPinInner: {
    width: 38, height: 38, borderRadius: 19, backgroundColor: GREEN,
    alignItems: "center", justifyContent: "center",
    borderWidth: 3, borderColor: "#fff",
  },
  destPinTail: { width: 4, height: 12, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, backgroundColor: GREEN, marginTop: -2 },

  // Offer pin
  offerPin: {
    width: 30, height: 30, borderRadius: 15,
    alignItems: "center", justifyContent: "center",
    borderWidth: 2.5, borderColor: "#fff",
  },
  offerPinText: { fontSize: 11, fontWeight: "900", color: "#fff" },

  // Bottom panel
  panel: {
    position: "absolute", bottom: 0, left: 0, right: 0,
    backgroundColor: CARD, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderWidth: 1, borderColor: BORDER, borderBottomWidth: 0,
  },
  panelHandle: { alignItems: "center", paddingVertical: 10 },
  handleBar: { width: 40, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.3)" },

  panelHeader: { paddingHorizontal: 18, paddingBottom: 14 },
  phaseBadge: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, marginBottom: 6 },
  phaseDot: { width: 7, height: 7, borderRadius: 4 },
  phaseLabel: { fontSize: 10, fontWeight: "900" },
  panelTitle: { fontSize: 17, fontWeight: "900", color: TEXT, marginBottom: 2 },
  panelAddress: { fontSize: 12, fontWeight: "700", color: MUTED, marginBottom: 2 },
  panelDistance: { fontSize: 12, fontWeight: "800", color: BLUE },

  actionBtn: {
    minHeight: 50, borderRadius: 999, backgroundColor: BLUE,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, marginTop: 12,
  },
  actionLabel: { color: "#fff", fontSize: 16, fontWeight: "900" },

  waitingRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  pulsingDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: GREEN },
  waitingText: { fontSize: 14, fontWeight: "800", color: MUTED },
  offerCountText: { marginTop: 6, fontSize: 12, fontWeight: "900", color: BLUE },
  offlineTitle: { fontSize: 16, fontWeight: "900", color: TEXT },
  offlineSub: { fontSize: 12, fontWeight: "700", color: MUTED, marginTop: 4 },

  panelTabs: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: BORDER },
  panelTab: { flex: 1, alignItems: "center", paddingVertical: 12 },
  panelTabText: { fontSize: 13, fontWeight: "800", color: MUTED },
  panelTabActive: { color: BLUE },
  panelTabLine: { position: "absolute", bottom: 0, height: 3, width: "40%", backgroundColor: BLUE, borderRadius: 2 },

  panelBody: { flex: 1 },
  panelBodyContent: { padding: 16, paddingBottom: 30 },

  detailLabel: { fontSize: 10, fontWeight: "900", color: MUTED, marginTop: 14, textTransform: "uppercase", letterSpacing: 1 },
  detailValue: { fontSize: 13, fontWeight: "700", color: TEXT, marginTop: 4 },

  // Offer cards
  offerCard: { backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 14, marginBottom: 10 },
  offerCardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  urgencyBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  urgencyText: { fontSize: 9, fontWeight: "900" },
  offerDist: { fontSize: 11, fontWeight: "900", color: BLUE },
  offerProblem: { fontSize: 14, fontWeight: "900", color: TEXT, marginBottom: 4 },
  offerAddr: { fontSize: 11, fontWeight: "700", color: MUTED, marginBottom: 2 },
  offerDesc: { fontSize: 11, fontWeight: "600", color: "#94a3b8", marginBottom: 10 },
  offerActions: { flexDirection: "row", gap: 10, marginTop: 4 },
  btnDecline: { flex: 1, minHeight: 42, borderRadius: 999, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: BORDER },
  btnDeclineText: { fontSize: 13, fontWeight: "900", color: MUTED },
  btnAccept: { flex: 2, minHeight: 42, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: BLUE },
  btnAcceptText: { color: "#fff", fontSize: 14, fontWeight: "900" },

  // Chat
  chatEmpty: { fontSize: 12, fontWeight: "700", color: MUTED, textAlign: "center", paddingVertical: 30 },
  chatBubble: { alignSelf: "flex-start", maxWidth: "80%", borderRadius: 14, backgroundColor: "rgba(15,103,255,0.2)", paddingHorizontal: 14, paddingVertical: 10, marginBottom: 8 },
  chatBubbleSys: { alignSelf: "center", backgroundColor: "rgba(255,255,255,0.08)" },
  chatText: { fontSize: 13, fontWeight: "700", color: TEXT },
  chatTextSys: { color: MUTED, fontSize: 11, fontStyle: "italic" },
  chatTime: { fontSize: 9, fontWeight: "600", color: MUTED, marginTop: 4 },
  chatFooter: { flexDirection: "row", gap: 8, alignItems: "flex-end", paddingHorizontal: 12, paddingVertical: 10, paddingBottom: Platform.OS === "ios" ? 28 : 14, borderTopWidth: 1, borderTopColor: BORDER },
  chatInput: { flex: 1, minHeight: 40, maxHeight: 80, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.1)", paddingHorizontal: 14, paddingVertical: 8, fontSize: 13, fontWeight: "700", color: TEXT },
  sendBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },

  registerLink: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, backgroundColor: "rgba(15,103,255,0.2)" },
  registerLinkText: { color: BLUE, fontSize: 13, fontWeight: "900" },
});