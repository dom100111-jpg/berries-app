// app/company-stack/berries-services/plumbing/tracking.tsx
// CUSTOMER PLUMBING TRACKING SCREEN — MAP-CENTRIC V2
// Full-screen dark map, provider live tracking, chat with ConversationHelper,
// foldable notebook for job items/notes, media/audio sharing.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, Region } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";
import { Audio } from "expo-av";

import { supabase } from "../../../../src/lib/supabase";
import { plumbingService, type PlumbingRequestRow, type PlumbingMessageRow, type PlumbingOfferRow } from "../../../../src/services/PlumbingService";
import { usePlumbingStore } from "../../../../src/store/usePlumbingStore";
import {
  getPhaseLabel,
  getCustomerAction,
  isTerminal,
  type JobPhase,
} from "../../../../src/services/PlumbingStateEngine";
import { BERRIES_DRIVER_MAP_STYLE } from "../../../../src/BerriesMap/BerriesMapStyles";
import { RouteEngine } from "../../../../src/BerriesNavigation/RouteEngine";
import { BerriesLatLng } from "../../../../src/BerriesNavigation/NavigationTypes";
import ConversationHelper, { type PickedMedia, readUriAsBase64Safe } from "../../../../src/components/ConversationHelper";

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
const PANEL_MAX = SCREEN_HEIGHT * 0.58;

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
    open: AMBER, accepted: BLUE, scheduled: BLUE,
    provider_en_route: BLUE, provider_arrived: BLUE,
    in_progress: GREEN, provider_completed: "#6366f1",
    customer_confirmed: GREEN, rated: "#84cc16",
    cancelled: RED, expired: "#9ca3af", disputed: "#f97316",
  };
  return map[phase] || "#9ca3af";
}

function statusProgressSteps(phase: JobPhase) {
  const all: JobPhase[] = [
    "open", "accepted", "provider_en_route", "provider_arrived",
    "in_progress", "provider_completed", "customer_confirmed", "rated",
  ];
  const idx = all.indexOf(phase);
  return all.map((p, i) => ({
    label: getPhaseLabel(p),
    done: i < idx,
    current: i === idx,
  }));
}

// ── Provider Status Badge ────────────────────────────────────────────
function ProviderStatusBar({ phase }: { phase: JobPhase }) {
  const messages: Record<string, { icon: string; text: string; bg: string }> = {
    open: { icon: "magnify", text: "Looking for a plumber…", bg: AMBER + "30" },
    accepted: { icon: "account-check", text: "Plumber accepted your request", bg: BLUE + "30" },
    scheduled: { icon: "calendar-check", text: "Service scheduled", bg: BLUE + "30" },
    provider_en_route: { icon: "car", text: "Plumber is on the way!", bg: BLUE + "30" },
    provider_arrived: { icon: "map-marker-check", text: "Plumber has arrived", bg: GREEN + "30" },
    in_progress: { icon: "hammer-wrench", text: "Service in progress", bg: GREEN + "30" },
    provider_completed: { icon: "check-circle", text: "Service completed — please confirm", bg: "#6366f1" + "30" },
    customer_confirmed: { icon: "check-all", text: "Confirmed — please rate", bg: GREEN + "30" },
    rated: { icon: "star", text: "Rated — job complete!", bg: "#84cc16" + "30" },
    cancelled: { icon: "close-circle", text: "Cancelled", bg: RED + "30" },
    expired: { icon: "timer-off", text: "Expired", bg: "#9ca3af" + "30" },
    disputed: { icon: "alert-circle", text: "Disputed", bg: "#f97316" + "30" },
  };
  const info = messages[phase] || messages.open;
  return (
    <View style={[statusStyles.bar, { backgroundColor: info.bg }]}>
      <MaterialCommunityIcons name={info.icon as any} size={18} color={statusColor(phase)} />
      <Text style={[statusStyles.text, { color: statusColor(phase) }]}>{info.text}</Text>
    </View>
  );
}

const statusStyles = StyleSheet.create({
  bar: {
    flexDirection: "row", alignItems: "center", gap: 8,
    paddingHorizontal: 14, paddingVertical: 12,
    borderRadius: 14, marginHorizontal: 14, marginTop: 10,
  },
  text: { fontSize: 13, fontWeight: "900", flex: 1 },
});

// ── MAIN COMPONENT ───────────────────────────────────────────────────
export default function PlumbingTrackingScreen() {
  const params = useLocalSearchParams<{ requestId?: string }>();
  const requestId = params.requestId || "";

  const [request, setRequest] = useState<PlumbingRequestRow | null>(null);
  const [messages, setMessages] = useState<PlumbingMessageRow[]>([]);
  const [offers, setOffers] = useState<PlumbingOfferRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [acting, setActing] = useState(false);
  const [rating, setRating] = useState(5);
  const [ratingComment, setRatingComment] = useState("");
  const [submittingRating, setSubmittingRating] = useState(false);

  // Map state
  const mapRef = useRef<MapView>(null);
  const [customerPoint, setCustomerPoint] = useState<Point | null>(null);
  const [providerPoint, setProviderPoint] = useState<Point | null>(null);
  const [providerHeading, setProviderHeading] = useState(0);
  const [followCustomer, setFollowCustomer] = useState(true);

  // Route
  const routeEngineRef = useRef(new RouteEngine());
  const [routeCoords, setRouteCoords] = useState<Point[]>([]);
  const [routeDistance, setRouteDistance] = useState("—");
  const [routeDuration, setRouteDuration] = useState("—");
  const [buildingRoute, setBuildingRoute] = useState(false);
  const lastRouteBuildRef = useRef("");

  // Panel
  const [panelExpanded, setPanelExpanded] = useState(false);
  const [activeTab, setActiveTab] = useState<"job" | "chat" | "notes">("job");

  // Notebook (foldable job notes)
  const [notebookItems, setNotebookItems] = useState<string[]>([]);
  const [newNoteItem, setNewNoteItem] = useState("");
  const [notebookExpanded, setNotebookExpanded] = useState(false);

  // Media viewer
  const [viewingMedia, setViewingMedia] = useState<{ url: string; type: "image" | "video" } | null>(null);
  const [audioPlayer, setAudioPlayer] = useState<Audio.Sound | null>(null);

  const scrollRef = useRef<ScrollView>(null);
  const store = usePlumbingStore();
  const providerId = request?.provider_id;

  // ── Load data ──────────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    if (!requestId) return;
    try {
      setLoading(true);
      const [req, msgs, offs] = await Promise.all([
        plumbingService.getRequestById(requestId),
        plumbingService.getMessagesForRequest(requestId),
        plumbingService.getOffersForRequest(requestId),
      ]);
      if (req) {
        setRequest(req);
        const cp = pointFrom(req.latitude, req.longitude);
        if (cp) setCustomerPoint(cp);
      }
      setMessages(msgs || []);
      setOffers(offs || []);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, [requestId]);

  useEffect(() => { loadData(); }, [loadData]);

  // ── Subscribe to provider live location ───────────────────────────
  useEffect(() => {
    if (!providerId) return;
    const channel = supabase
      .channel(`plumbing-tracking-live-${providerId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "plumbing_live_locations", filter: `provider_id=eq.${providerId}` },
        (payload) => {
          const row = (payload.eventType === "DELETE" ? null : payload.new) as any;
          if (row?.latitude && row?.longitude && row?.is_online) {
            setProviderPoint({ latitude: row.latitude, longitude: row.longitude });
            if (row.heading != null) setProviderHeading(row.heading);
          }
        },
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [providerId]);

  // ── Realtime request + messages ────────────────────────────────────
  useEffect(() => {
    if (!requestId) return;
    const reqSub = plumbingService.subscribeToRequest(requestId, (row) => {
      setRequest(row);
      const cp = pointFrom(row.latitude, row.longitude);
      if (cp) setCustomerPoint(cp);
    });
    const msgSub = plumbingService.subscribeToMessages(requestId, (msg) => {
      setMessages((prev) => prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]);
    });
    return () => { reqSub.unsubscribe(); msgSub.unsubscribe(); };
  }, [requestId]);

  // ── Build route from provider → customer ──────────────────────────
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
    } finally { setBuildingRoute(false); }
  }, []);

  useEffect(() => {
    if (!providerPoint || !customerPoint) { setRouteCoords([]); return; }
    const phase = (request?.status as JobPhase) || "open";
    if (isTerminal(phase)) { setRouteCoords([]); return; }
    buildRoute(providerPoint, customerPoint);
  }, [providerPoint, customerPoint, request?.status, buildRoute]);

  // ── Map region ─────────────────────────────────────────────────────
  const initialRegion = useMemo<Region>(() => {
    const p = customerPoint || { latitude: 24.1477, longitude: 120.6736 };
    return { latitude: p.latitude, longitude: p.longitude, latitudeDelta: 0.02, longitudeDelta: 0.02 };
  }, [customerPoint]);

  // ── Auto-scroll messages ──────────────────────────────────────────
  useEffect(() => {
    if (messages.length > 0 && activeTab === "chat") {
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 150);
    }
  }, [messages.length, activeTab]);

  // ── Audio playback cleanup ────────────────────────────────────────
  useEffect(() => {
    return () => { try { audioPlayer?.unloadAsync(); } catch {} };
  }, [audioPlayer]);

  // ── Send text message ─────────────────────────────────────────────
  const sendText = useCallback(async (text: string) => {
    if (!requestId || !text.trim() || sendingMsg) return;
    try { setSendingMsg(true); await plumbingService.sendMessage(requestId, text.trim()); }
    catch (e: any) { Alert.alert("Failed", e?.message || "Could not send."); }
    finally { setSendingMsg(false); }
  }, [requestId, sendingMsg]);

  // ── Handle picked media ───────────────────────────────────────────
  const handlePickedMedia = useCallback(async (media: PickedMedia) => {
    if (!requestId) return;
    try {
      const { base64 } = await readUriAsBase64Safe(media.uri);
      const mimeType = media.mimeType || (media.kind === "photo" ? "image/jpeg" : media.kind === "video" ? "video/mp4" : media.kind === "audio" ? "audio/m4a" : "application/octet-stream");
      const fileName = media.name || `media-${Date.now()}.${media.kind === "photo" ? "jpg" : media.kind === "video" ? "mp4" : media.kind === "audio" ? "m4a" : "bin"}`;
      await plumbingService.sendMediaMessage(requestId, base64, fileName, mimeType, "");
    } catch (e: any) { Alert.alert("Upload failed", e?.message || "Could not send media."); }
  }, [requestId]);

  // ── Customer actions ──────────────────────────────────────────────
  const confirmCompletion = useCallback(async () => {
    if (!requestId || acting) return;
    const phase = (request?.status as JobPhase) || "open";
    const action = getCustomerAction(phase);
    if (!action || action.nextPhase !== "customer_confirmed") return;
    Alert.alert("Confirm completion?", "Is the plumbing service fully complete and satisfactory?", [
      { text: "Not yet", style: "cancel" },
      { text: "Yes, Done!", onPress: async () => {
        try { setActing(true); const updated = await plumbingService.confirmCustomer(requestId); setRequest(updated); }
        catch (e: any) { Alert.alert("Error", e?.message || "Could not confirm."); }
        finally { setActing(false); }
      }},
    ]);
  }, [requestId, acting, request?.status]);

  const rateProvider = useCallback(async () => {
    if (!requestId || submittingRating) return;
    try { setSubmittingRating(true); await plumbingService.rateProvider(requestId, rating, ratingComment.trim() || undefined);
      Alert.alert("Thanks!", "Your rating has been submitted.", [{ text: "OK", onPress: () => router.back() }]);
    } catch (e: any) { Alert.alert("Rating failed", e?.message || "Could not submit."); }
    finally { setSubmittingRating(false); }
  }, [requestId, rating, ratingComment, submittingRating]);

  const cancelRequest = useCallback(async () => {
    if (!requestId || acting) return;
    Alert.alert("Cancel request?", "This will notify the plumber and close the request.", [
      { text: "Keep", style: "cancel" },
      { text: "Cancel Request", style: "destructive", onPress: async () => {
        try { setActing(true); const updated = await plumbingService.cancelRequest(requestId); setRequest(updated); }
        catch (e: any) { Alert.alert("Error", e?.message || "Could not cancel."); }
        finally { setActing(false); }
      }},
    ]);
  }, [requestId, acting]);

  // ── Play audio message ────────────────────────────────────────────
  const playAudio = useCallback(async (url: string) => {
    try {
      if (audioPlayer) { await audioPlayer.unloadAsync(); setAudioPlayer(null); }
      const { sound } = await Audio.Sound.createAsync({ uri: url }, { shouldPlay: true });
      setAudioPlayer(sound);
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) { sound.unloadAsync(); setAudioPlayer(null); }
      });
    } catch (e: any) { Alert.alert("Audio", "Could not play voice note."); }
  }, [audioPlayer]);

  // ── Notebook actions ──────────────────────────────────────────────
  const addNoteItem = useCallback(() => {
    const text = newNoteItem.trim();
    if (!text) return;
    setNotebookItems((prev) => [...prev, text]);
    setNewNoteItem("");
  }, [newNoteItem]);

  const removeNoteItem = useCallback((index: number) => {
    setNotebookItems((prev) => prev.filter((_, i) => i !== index));
  }, []);

  // ── Derived ────────────────────────────────────────────────────────
  const phase: JobPhase = (request?.status as JobPhase) || "open";
  const customerAction = getCustomerAction(phase);
  const isCancellable = ["open", "accepted", "scheduled", "provider_en_route"].includes(phase);
  const showChat = ["accepted", "scheduled", "provider_en_route", "provider_arrived", "in_progress", "provider_completed"].includes(phase);
  const showRating = phase === "customer_confirmed";

  // ── Empty / Loading states ─────────────────────────────────────────
  if (!requestId) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerWrap}><Text style={styles.emptyTitle}>No request ID provided.</Text>
          <Pressable style={styles.backLink} onPress={() => router.back()}><Text style={styles.backLinkText}>Go back</Text></Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerWrap}><ActivityIndicator size="large" color={BLUE} /></View>
      </SafeAreaView>
    );
  }

  if (!request) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.centerWrap}><MaterialCommunityIcons name="alert-circle-outline" size={48} color={MUTED} />
          <Text style={styles.emptyTitle}>Request not found</Text>
          <Pressable style={styles.backLink} onPress={() => router.back()}><Text style={styles.backLinkText}>Go back</Text></Pressable>
        </View>
      </SafeAreaView>
    );
  }

  // ── RENDER ─────────────────────────────────────────────────────────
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
        zoomEnabled
        rotateEnabled
        scrollEnabled
        pitchEnabled
      >
        {/* Customer Location Marker */}
        {customerPoint && (
          <Marker coordinate={customerPoint} title="Your Location" anchor={{ x: 0.5, y: 0.5 }} zIndex={90}>
            <View style={styles.customerPin}>
              <View style={styles.customerPinInner}>
                <MaterialCommunityIcons name="home" size={14} color="#fff" />
              </View>
            </View>
          </Marker>
        )}

        {/* Provider Location Marker */}
        {providerPoint && (
          <Marker coordinate={providerPoint} title="Plumber" rotation={providerHeading} anchor={{ x: 0.5, y: 0.5 }} zIndex={100}>
            <View style={styles.providerPin}>
              <View style={styles.providerDot} />
            </View>
          </Marker>
        )}

        {/* Route Polyline */}
        {routeCoords.length > 1 && (
          <Polyline coordinates={routeCoords} strokeWidth={5} strokeColor={BLUE} lineCap="round" lineJoin="round" zIndex={10} />
        )}
      </MapView>

      {/* ── TOP BAR ─────────────────────────────────────────────────── */}
      <SafeAreaView>
        <View style={styles.topBar}>
          <Pressable style={styles.topBtn} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={24} color="#fff" />
          </Pressable>
          <View style={styles.topCenter}>
            <Text style={styles.topTitle} numberOfLines={1}>
              {request.problem_type || "Plumbing Request"}
            </Text>
            {providerPoint && customerPoint && (
              <Text style={styles.topRouteText}>{routeDistance} • {routeDuration}</Text>
            )}
          </View>
          <View style={styles.topBtn} />
        </View>
      </SafeAreaView>

      {/* ── PROVIDER STATUS BAR ─────────────────────────────────────── */}
      <ProviderStatusBar phase={phase} />

      {/* ── BOTTOM PANEL ────────────────────────────────────────────── */}
      <View style={[styles.panel, { height: panelExpanded ? PANEL_MAX : PANEL_PEEK }]}>
        <Pressable style={styles.panelHandle} onPress={() => setPanelExpanded(!panelExpanded)}>
          <View style={styles.handleBar} />
        </Pressable>

        {/* Panel Tabs */}
        <View style={styles.panelTabs}>
          {(["job", "chat", "notes"] as const).map((tab) => (
            <Pressable key={tab} style={styles.panelTab} onPress={() => { setActiveTab(tab); setPanelExpanded(true); }}>
              <MaterialCommunityIcons
                name={tab === "job" ? "clipboard-text" : tab === "chat" ? "chat" : "notebook"}
                size={18}
                color={activeTab === tab ? BLUE : MUTED}
              />
              <Text style={[styles.panelTabText, activeTab === tab && styles.panelTabActive]}>
                {tab === "job" ? "Details" : tab === "chat" ? "Chat" : "Notes"}
              </Text>
              {activeTab === tab && <View style={styles.panelTabLine} />}
            </Pressable>
          ))}
        </View>

        {/* Panel Body */}
        <ScrollView ref={scrollRef} style={styles.panelBody} contentContainerStyle={styles.panelBodyContent} keyboardShouldPersistTaps="handled">
          {/* ── JOB DETAILS TAB ────────────────────────────────────── */}
          {activeTab === "job" && (
            <>
              {/* Progress Steps */}
              <Text style={styles.sectionLabel}>Progress</Text>
              <View style={styles.progressCard}>
                {statusProgressSteps(phase).map((step, i) => (
                  <View key={step.label} style={styles.progressStep}>
                    <View style={[styles.progressDot, step.done && styles.progressDotDone, step.current && styles.progressDotCurrent]}>
                      {step.done ? (
                        <MaterialCommunityIcons name="check" size={12} color="#fff" />
                      ) : step.current ? (
                        <MaterialCommunityIcons name="circle-medium" size={12} color="#fff" />
                      ) : (
                        <View style={styles.progressDotEmpty} />
                      )}
                    </View>
                    <Text style={[styles.progressLabel, (step.done || step.current) && styles.progressLabelActive]}>{step.label}</Text>
                    {i < statusProgressSteps(phase).length - 1 && (
                      <View style={[styles.progressLine, step.done && styles.progressLineDone]} />
                    )}
                  </View>
                ))}
              </View>

              {/* Details */}
              <Text style={styles.sectionLabel}>Job Details</Text>
              <View style={styles.detailCard}>
                <DetailRow icon="map-marker" label="Address" value={request.address || "—"} />
                <DetailRow icon="clock-outline" label="Urgency" value={request.urgency?.toUpperCase() || "NORMAL"} />
                {request.preferred_date && (
                  <DetailRow icon="calendar" label="Preferred" value={[request.preferred_date, request.preferred_time].filter(Boolean).join(" ")} />
                )}
                <DetailRow icon="text-box-outline" label="Problem" value={request.description || request.problem_type || "—"} />
              </View>

              {/* Offers (while open) */}
              {phase === "open" && offers.length > 0 && (
                <>
                  <Text style={styles.sectionLabel}>Plumbers Notified ({offers.length})</Text>
                  {offers.slice(0, 5).map((offer) => (
                    <View key={offer.id} style={styles.offerRow}>
                      <MaterialCommunityIcons name={offer.status === "accepted" ? "account-check" : "eye-outline"} size={16} color={BLUE} />
                      <Text style={styles.offerText}>{offer.status === "sent" ? "Offer sent" : offer.status === "opened" ? "Viewed" : offer.status}</Text>
                      {offer.distance_km != null && <Text style={styles.offerDist}>{offer.distance_km.toFixed(1)} km</Text>}
                    </View>
                  ))}
                </>
              )}

              {/* Rating */}
              {showRating && (
                <>
                  <Text style={styles.sectionLabel}>Rate Your Plumber</Text>
                  <View style={styles.ratingCard}>
                    <View style={styles.ratingStars}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Pressable key={star} onPress={() => setRating(star)} hitSlop={10}>
                          <MaterialCommunityIcons name={star <= rating ? "star" : "star-outline"} size={36} color={star <= rating ? AMBER : MUTED} />
                        </Pressable>
                      ))}
                    </View>
                    <TextInput style={styles.ratingInput} placeholder="Add a comment (optional)" placeholderTextColor="#64748b" value={ratingComment} onChangeText={setRatingComment} multiline />
                    <Pressable style={[styles.ratingBtn, submittingRating && { opacity: 0.55 }]} onPress={rateProvider} disabled={submittingRating}>
                      {submittingRating ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.ratingBtnText}>Submit Rating</Text>}
                    </Pressable>
                  </View>
                </>
              )}

              {/* Terminal states */}
              {isTerminal(phase) && phase !== "customer_confirmed" && phase !== "rated" && (
                <View style={styles.terminalRow}>
                  <MaterialCommunityIcons name="information" size={18} color={MUTED} />
                  <Text style={styles.terminalText}>This request is {getPhaseLabel(phase).toLowerCase()}.</Text>
                </View>
              )}
            </>
          )}

          {/* ── CHAT TAB ───────────────────────────────────────────── */}
          {activeTab === "chat" && showChat && (
            <View style={styles.chatContainer}>
              {messages.length === 0 && (
                <Text style={styles.chatEmpty}>No messages yet. Say hello to your plumber!</Text>
              )}
              {messages.map((msg) => {
                const hasMedia = !!msg.image_url;
                const isAudio = hasMedia && (msg.image_url?.endsWith(".m4a") || msg.image_url?.includes("audio"));
                const isImage = hasMedia && !isAudio && (msg.image_url?.match(/\.(jpg|jpeg|png|webp|gif)(\?|$)/i) || msg.message?.startsWith("📷"));
                return (
                  <View key={msg.id} style={[styles.chatBubble, msg.is_system && styles.chatBubbleSys]}>
                    {/* Image */}
                    {isImage && msg.image_url && (
                      <Pressable onPress={() => setViewingMedia({ url: msg.image_url!, type: "image" })}>
                        <Image source={{ uri: msg.image_url }} style={styles.chatImage} resizeMode="cover" />
                      </Pressable>
                    )}
                    {/* Audio */}
                    {isAudio && msg.image_url && (
                      <Pressable style={styles.audioBtn} onPress={() => playAudio(msg.image_url!)}>
                        <MaterialCommunityIcons name="play-circle" size={24} color={BLUE} />
                        <Text style={styles.audioBtnText}>Play voice note</Text>
                      </Pressable>
                    )}
                    {/* Document */}
                    {hasMedia && !isImage && !isAudio && msg.image_url && (
                      <Pressable style={styles.docRow}>
                        <MaterialCommunityIcons name="file-document" size={18} color={BLUE} />
                        <Text style={styles.docText} numberOfLines={1}>{msg.message || "Document"}</Text>
                      </Pressable>
                    )}
                    {/* Text */}
                    {!hasMedia && (
                      <Text style={[styles.chatText, msg.is_system && styles.chatTextSys]}>{msg.message}</Text>
                    )}
                    {!hasMedia && msg.message && !isAudio && !isImage && msg.image_url && (
                      <Text style={[styles.chatText, msg.is_system && styles.chatTextSys]}>{msg.message}</Text>
                    )}
                    <Text style={styles.chatTime}>{new Date(msg.created_at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {/* ── NOTES TAB ──────────────────────────────────────────── */}
          {activeTab === "notes" && (
            <View>
              <Pressable style={styles.notebookHeader} onPress={() => setNotebookExpanded(!notebookExpanded)}>
                <MaterialCommunityIcons name={notebookExpanded ? "chevron-down" : "chevron-right"} size={20} color={TEXT} />
                <Text style={styles.notebookTitle}>Job Notes / Checklist</Text>
                <Text style={styles.notebookCount}>{notebookItems.length} item{notebookItems.length !== 1 ? "s" : ""}</Text>
              </Pressable>

              {notebookExpanded && (
                <View style={styles.notebookBody}>
                  {notebookItems.map((item, i) => (
                    <View key={i} style={styles.noteItemRow}>
                      <MaterialCommunityIcons name="checkbox-blank-outline" size={18} color={MUTED} />
                      <Text style={styles.noteItemText}>{item}</Text>
                      <Pressable onPress={() => removeNoteItem(i)} hitSlop={10}>
                        <MaterialCommunityIcons name="close-circle" size={16} color={RED} />
                      </Pressable>
                    </View>
                  ))}
                  {notebookItems.length === 0 && (
                    <Text style={styles.noteEmpty}>No items yet. Add parts lists, gate codes, or notes for the plumber.</Text>
                  )}
                  <View style={styles.noteAddRow}>
                    <TextInput
                      style={styles.noteInput}
                      value={newNoteItem}
                      onChangeText={setNewNoteItem}
                      placeholder="Add an item… (e.g. Gate code: 1234)"
                      placeholderTextColor="#64748b"
                      onSubmitEditing={addNoteItem}
                    />
                    <Pressable style={styles.noteAddBtn} onPress={addNoteItem}>
                      <MaterialCommunityIcons name="plus" size={20} color="#fff" />
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          )}

          <View style={{ height: 180 }} />
        </ScrollView>
      </View>

      {/* ── FOOTER ───────────────────────────────────────────────────── */}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}>
        <View style={styles.footer}>
          {/* ConversationHelper for chat (without top translator controls) */}
          {activeTab === "chat" && showChat && (
            <ConversationHelper
              originalValue=""
              onOriginalChange={() => {}}
              onSendOriginal={sendText}
              onPickMedia={handlePickedMedia}
              showTopControls={false}
            />
          )}

          {/* Customer action button */}
          {customerAction && (
            <Pressable style={[styles.actionBtn, acting && { opacity: 0.55 }]} onPress={confirmCompletion} disabled={acting}>
              {acting ? <ActivityIndicator color="#fff" size="small" /> : (
                <>
                  <MaterialCommunityIcons name="check-circle" size={20} color="#fff" />
                  <Text style={styles.actionText}>{customerAction.label}</Text>
                </>
              )}
            </Pressable>
          )}

          {/* Cancel */}
          {isCancellable && (
            <Pressable style={styles.cancelBtn} onPress={cancelRequest} disabled={acting}>
              <Text style={styles.cancelText}>Cancel Request</Text>
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* ── MEDIA VIEWER MODAL ───────────────────────────────────────── */}
      {viewingMedia && (
        <Pressable style={styles.mediaModal} onPress={() => setViewingMedia(null)}>
          <Pressable style={styles.mediaModalClose} onPress={() => setViewingMedia(null)}>
            <MaterialCommunityIcons name="close" size={28} color="#fff" />
          </Pressable>
          {viewingMedia.type === "image" && (
            <Image source={{ uri: viewingMedia.url }} style={styles.mediaFull} resizeMode="contain" />
          )}
        </Pressable>
      )}
    </View>
  );
}

// ── Detail Row Helper ─────────────────────────────────────────────────
function DetailRow({ icon, label, value }: { icon: keyof typeof MaterialCommunityIcons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <MaterialCommunityIcons name={icon} size={14} color={MUTED} />
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue} numberOfLines={2}>{value}</Text>
    </View>
  );
}

// ── STYLES ────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: DARK },
  centerWrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 30, backgroundColor: DARK },

  // Top bar
  topBar: {
    flexDirection: "row", alignItems: "center", marginHorizontal: 14, marginTop: 8,
    backgroundColor: GLASS, borderRadius: 18, paddingHorizontal: 8, paddingVertical: 6,
    borderWidth: 1, borderColor: BORDER,
  },
  topBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  topCenter: { flex: 1, alignItems: "center" },
  topTitle: { fontSize: 15, fontWeight: "900", color: TEXT },
  topRouteText: { fontSize: 11, fontWeight: "800", color: BLUE, marginTop: 1 },

  // Map pins
  customerPin: { alignItems: "center" },
  customerPinInner: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: GREEN,
    alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "#fff",
  },
  providerPin: {
    width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(15,103,255,0.25)",
    alignItems: "center", justifyContent: "center",
  },
  providerDot: { width: 14, height: 14, borderRadius: 7, backgroundColor: BLUE, borderWidth: 2.5, borderColor: "#fff" },

  // Panel
  panel: {
    position: "absolute", bottom: 0, left: 0, right: 0,
    backgroundColor: CARD, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderWidth: 1, borderColor: BORDER, borderBottomWidth: 0,
  },
  panelHandle: { alignItems: "center", paddingVertical: 10 },
  handleBar: { width: 40, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.3)" },

  panelTabs: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: BORDER },
  panelTab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12 },
  panelTabText: { fontSize: 12, fontWeight: "800", color: MUTED },
  panelTabActive: { color: BLUE },
  panelTabLine: { position: "absolute", bottom: 0, height: 3, width: "60%", backgroundColor: BLUE, borderRadius: 2 },

  panelBody: { flex: 1 },
  panelBodyContent: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 30 },

  sectionLabel: { fontSize: 11, fontWeight: "900", color: MUTED, marginTop: 16, marginBottom: 8, textTransform: "uppercase", letterSpacing: 1 },

  // Progress
  progressCard: {
    backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 14,
    borderWidth: 1, borderColor: BORDER, padding: 14,
  },
  progressStep: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 4 },
  progressDot: { width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" },
  progressDotDone: { backgroundColor: GREEN },
  progressDotCurrent: { backgroundColor: BLUE },
  progressDotEmpty: { width: 6, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.3)" },
  progressLabel: { flex: 1, fontSize: 11, fontWeight: "700", color: MUTED },
  progressLabelActive: { color: TEXT, fontWeight: "900" },
  progressLine: { position: "absolute", left: 11, top: 28, width: 2, height: 14, backgroundColor: "rgba(255,255,255,0.1)" },
  progressLineDone: { backgroundColor: GREEN },

  // Details
  detailCard: { backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 14, borderWidth: 1, borderColor: BORDER, padding: 14, gap: 8 },
  detailRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  detailLabel: { width: 70, fontSize: 10, fontWeight: "800", color: MUTED },
  detailValue: { flex: 1, fontSize: 12, fontWeight: "700", color: TEXT },

  // Offers
  offerRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 10, paddingHorizontal: 14, backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 14, marginBottom: 6 },
  offerText: { flex: 1, fontSize: 11, fontWeight: "700", color: TEXT },
  offerDist: { fontSize: 10, fontWeight: "900", color: BLUE },

  // Rating
  ratingCard: { backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 14, borderWidth: 1, borderColor: BORDER, padding: 16, alignItems: "center" },
  ratingStars: { flexDirection: "row", gap: 6, marginBottom: 12 },
  ratingInput: { width: "100%", minHeight: 50, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "rgba(255,255,255,0.06)", padding: 10, fontSize: 12, fontWeight: "700", color: TEXT, textAlignVertical: "top", marginBottom: 12 },
  ratingBtn: { width: "100%", minHeight: 44, borderRadius: 999, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  ratingBtnText: { color: "#fff", fontSize: 13, fontWeight: "900" },

  // Terminal
  terminalRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16, padding: 14, backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 14 },
  terminalText: { fontSize: 12, fontWeight: "700", color: MUTED },

  // Chat
  chatContainer: { minHeight: 120 },
  chatEmpty: { fontSize: 11, fontWeight: "700", color: MUTED, textAlign: "center", paddingVertical: 30 },
  chatBubble: { alignSelf: "flex-start", maxWidth: "85%", borderRadius: 14, backgroundColor: "rgba(15,103,255,0.2)", paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8 },
  chatBubbleSys: { alignSelf: "center", backgroundColor: "rgba(255,255,255,0.08)" },
  chatText: { fontSize: 13, fontWeight: "700", color: TEXT },
  chatTextSys: { color: MUTED, fontSize: 11, fontStyle: "italic" },
  chatTime: { fontSize: 8, fontWeight: "600", color: MUTED, marginTop: 4 },
  chatImage: { width: 180, height: 140, borderRadius: 10, marginBottom: 4 },
  audioBtn: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  audioBtnText: { fontSize: 12, fontWeight: "800", color: BLUE },
  docRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 },
  docText: { fontSize: 12, fontWeight: "700", color: BLUE, flex: 1 },

  // Notebook
  notebookHeader: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 12 },
  notebookTitle: { flex: 1, fontSize: 14, fontWeight: "800", color: TEXT },
  notebookCount: { fontSize: 11, fontWeight: "700", color: MUTED },
  notebookBody: {
    backgroundColor: "rgba(255,255,255,0.06)", borderRadius: 14,
    borderWidth: 1, borderColor: BORDER, padding: 12,
  },
  noteItemRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: BORDER },
  noteItemText: { flex: 1, fontSize: 12, fontWeight: "700", color: TEXT },
  noteEmpty: { fontSize: 11, fontWeight: "600", color: MUTED, textAlign: "center", paddingVertical: 20 },
  noteAddRow: { flexDirection: "row", gap: 8, marginTop: 12, alignItems: "center" },
  noteInput: { flex: 1, minHeight: 40, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.08)", paddingHorizontal: 14, paddingVertical: 8, fontSize: 12, fontWeight: "700", color: TEXT },
  noteAddBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },

  // Footer
  footer: { paddingHorizontal: 12, paddingVertical: 10, paddingBottom: Platform.OS === "ios" ? 30 : 14, borderTopWidth: 1, borderTopColor: BORDER, backgroundColor: CARD },
  actionBtn: { minHeight: 48, borderRadius: 999, backgroundColor: BLUE, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 6 },
  actionText: { color: "#fff", fontSize: 14, fontWeight: "900" },
  cancelBtn: { minHeight: 40, borderRadius: 999, alignItems: "center", justifyContent: "center", marginTop: 4 },
  cancelText: { color: RED, fontSize: 12, fontWeight: "900" },

  // Media modal
  mediaModal: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: "rgba(0,0,0,0.92)", justifyContent: "center", alignItems: "center",
  },
  mediaModalClose: { position: "absolute", top: 60, right: 20, zIndex: 10, padding: 10 },
  mediaFull: { width: "100%", height: "70%" },

  // Empty
  emptyTitle: { fontSize: 16, fontWeight: "900", color: TEXT, textAlign: "center", marginTop: 14 },
  backLink: { marginTop: 14, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, backgroundColor: "rgba(15,103,255,0.2)" },
  backLinkText: { color: BLUE, fontSize: 12, fontWeight: "900" },
});