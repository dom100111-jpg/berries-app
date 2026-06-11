// app/company-stack/transport/trip/[requestId].tsx
// BERRIES LIVE TRIP SESSION
// One map, floating cards, driver preview inside trip, no request-preview screen

import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import * as Location from "expo-location";
import { SafeAreaView } from "react-native-safe-area-context";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import * as Speech from "expo-speech";
import { Audio } from "expo-av";

import { supabase } from "../../../../src/lib/supabase";
import ConversationHelper, { PickedMedia } from "../../../../src/components/ConversationHelper";
import TransportLiveMap, {
  TransportLiveMapRef,
} from "../../../../src/components/transport/TransportLiveMapCore";
import { BerriesNavigationEngine } from "../../../../src/BerriesNavigation";
import {
  BerriesGpsPosition,
  BerriesLatLng,
  BerriesNavigationSnapshot,
  BerriesRoute,
} from "../../../../src/BerriesNavigation/NavigationTypes";
import { useBerriesMapNavigation } from "../../../../src/BerriesMap/useBerriesMapNavigation";

type Point = { latitude: number; longitude: number };

type RequestRow = {
  id: string;
  customer_user_id?: string | null;
  request_type?: string | null;
  requested_vehicle_type?: string | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  dropoff_latitude?: number | null;
  dropoff_longitude?: number | null;
  pickup_lat?: number | null;
  pickup_lng?: number | null;
  dropoff_lat?: number | null;
  dropoff_lng?: number | null;
  note?: string | null;
  status?: string | null;
  provider_id?: string | null;
  accepted_provider_id?: string | null;
  vehicle_id?: string | null;
  accepted_vehicle_id?: string | null;
  estimated_fare?: number | null;
  estimated_currency?: string | null;
  payment_method?: string | null;
  payment_status?: string | null;
  accepted_at?: string | null;
  arrived_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProviderRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  phone?: string | null;
};

type VehicleRow = {
  id: string;
  provider_id?: string | null;
  vehicle_type?: string | null;
  make?: string | null;
  model?: string | null;
  color?: string | null;
  plate_number?: string | null;
  is_active?: boolean | null;
};

type LiveLocationRow = {
  id?: string;
  provider_id: string;
  request_id?: string | null;
  lat?: number | null;
  lng?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  heading?: number | null;
  speed?: number | null;
  accuracy?: number | null;
  updated_at?: string | null;
};

type MessageRow = {
  id: string;
  request_id: string;
  sender_user_id: string;
  message_text?: string | null;
  translated_text?: string | null;
  created_at?: string | null;
  message_type?: string | null;
  attachment_url?: string | null;
  attachment_type?: string | null;
  attachment_name?: string | null;
};

const CHAT_BUCKET = "transport-chat-files";

const DEFAULT_POINT: Point = {
  latitude: 24.1477,
  longitude: 120.6736,
};

function getPoint(lat?: number | null, lng?: number | null): Point | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null;
  return { latitude: lat, longitude: lng };
}

function getPickupPoint(request?: RequestRow | null): Point | null {
  return (
    getPoint(request?.pickup_latitude, request?.pickup_longitude) ||
    getPoint(request?.pickup_lat, request?.pickup_lng)
  );
}

function getDropoffPoint(request?: RequestRow | null): Point | null {
  return (
    getPoint(request?.dropoff_latitude, request?.dropoff_longitude) ||
    getPoint(request?.dropoff_lat, request?.dropoff_lng)
  );
}

function getLivePoint(row?: LiveLocationRow | null): Point | null {
  return getPoint(row?.latitude, row?.longitude) || getPoint(row?.lat, row?.lng);
}

function toBerriesLatLng(point: Point): BerriesLatLng {
  return { latitude: point.latitude, longitude: point.longitude };
}

function toGpsPosition(
  point: Point,
  heading?: number | null,
  speed?: number | null,
  accuracy?: number | null
): BerriesGpsPosition {
  return {
    latitude: point.latitude,
    longitude: point.longitude,
    heading: heading ?? null,
    speed: speed ?? null,
    accuracy: accuracy ?? null,
    timestamp: Date.now(),
  };
}

function distanceKm(a: Point, b: Point) {
  const r = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;

  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);

  return r * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function etaFromKm(km?: number | null) {
  if (km === null || km === undefined || !Number.isFinite(km)) return "--";
  const minutes = Math.max(1, Math.round((km / 30) * 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}

function formatKm(km?: number | null) {
  if (km === null || km === undefined || !Number.isFinite(km)) return "--";
  if (km < 1) return `${Math.max(1, Math.round(km * 1000))} m`;
  return `${km.toFixed(1)} km`;
}

function money(value?: number | null, currency?: string | null) {
  if (value === null || value === undefined) return "Fare not calculated";

  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 0,
    }).format(Number(value));
  } catch {
    return `${currency || ""} ${Number(value).toFixed(0)}`.trim();
  }
}

function shortAddress(value?: string | null) {
  if (!value) return "Road ahead";
  return value.split(",")[0]?.trim() || value;
}

function isPickedUpStatus(status?: string | null) {
  const safe = String(status || "").toLowerCase();
  return (
    safe.includes("picked_up") ||
    safe.includes("pickup_done") ||
    safe.includes("in_progress") ||
    safe.includes("on_trip") ||
    safe.includes("to_dropoff")
  );
}

function isArrivedStatus(status?: string | null) {
  return String(status || "").toLowerCase().includes("arrived");
}

function isCompleteStatus(status?: string | null) {
  return String(status || "").toLowerCase().includes("complete");
}

function isCancelledStatus(status?: string | null) {
  return String(status || "").toLowerCase().includes("cancel");
}

function isOpenStatus(status?: string | null) {
  const safe = String(status || "open").toLowerCase();
  return safe === "open" || safe === "pending" || safe === "searching";
}

function secondsSince(value?: string | null) {
  if (!value) return 999999;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return 999999;
  return Math.floor((Date.now() - time) / 1000);
}

function canCustomerCancel(request?: RequestRow | null) {
  if (!request) return false;
  if (isCompleteStatus(request.status)) return false;
  if (isCancelledStatus(request.status)) return false;
  if (isPickedUpStatus(request.status)) return false;

  const acceptedProviderId = request.accepted_provider_id || request.provider_id || "";
  if (!acceptedProviderId) return true;

  const acceptedAt = request.accepted_at || request.updated_at || request.created_at;
  return secondsSince(acceptedAt) <= 180;
}

function createFallbackRoute(origin: Point, destination: Point): BerriesRoute {
  const km = distanceKm(origin, destination);
  const meters = km * 1000;
  const seconds = Math.max(60, Math.round((km / 35) * 3600));

  return {
    coords: [origin, destination],
    remainingCoords: [origin, destination],
    traveledCoords: [],
    origin,
    destination,
    distanceText: `${km.toFixed(1)} km`,
    durationText: etaFromKm(km),
    distanceMeters: meters,
    durationSeconds: seconds,
    trafficDelaySeconds: 0,
    provider: Platform.OS === "ios" ? "apple_fallback" : "fallback",
    steps: [],
  } as BerriesRoute;
}

async function getCurrentPoint(): Promise<Point> {
  const permission = await Location.requestForegroundPermissionsAsync();

  if (!permission.granted) {
    throw new Error("Please allow location access for navigation.");
  }

  const current = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.BestForNavigation,
  });

  return {
    latitude: current.coords.latitude,
    longitude: current.coords.longitude,
  };
}

async function saveLiveLocation(
  providerId: string,
  requestId: string,
  point: Point,
  heading?: number | null,
  speed?: number | null,
  accuracy?: number | null
) {
  const payload = {
    provider_id: providerId,
    request_id: requestId,
    lat: point.latitude,
    lng: point.longitude,
    latitude: point.latitude,
    longitude: point.longitude,
    heading: heading || 0,
    speed: speed || 0,
    accuracy: accuracy || null,
    updated_at: new Date().toISOString(),
  };

  const { data: existing, error: findError } = await supabase
    .from("transport_live_locations")
    .select("id")
    .eq("provider_id", providerId)
    .eq("request_id", requestId)
    .maybeSingle();

  if (findError) throw findError;

  if (existing?.id) {
    const { error } = await supabase
      .from("transport_live_locations")
      .update(payload)
      .eq("id", existing.id);

    if (error) throw error;
    return;
  }

  const { error } = await supabase
    .from("transport_live_locations")
    .insert(payload);

  if (error) throw error;
}

function shortCommand(text?: string | null) {
  const raw = String(text || "").toLowerCase();

  if (raw.includes("left")) return "Turn Left";
  if (raw.includes("right")) return "Turn Right";
  if (raw.includes("merge")) return "Merge";
  if (raw.includes("exit")) return "Take Exit";
  if (raw.includes("arrive") || raw.includes("destination")) return "Destination Ahead";
  if (raw.includes("keep")) return raw.includes("left") ? "Keep Left" : "Keep Right";

  return "Continue";
}

function maneuverLabel(text?: string | null) {
  const raw = String(text || "").toLowerCase();

  if (raw.includes("u-turn") || raw.includes("uturn")) return "U-TURN";
  if (raw.includes("left")) return "LEFT";
  if (raw.includes("right")) return "RIGHT";
  if (raw.includes("merge")) return "MERGE";
  if (raw.includes("exit")) return "EXIT";
  if (raw.includes("arrive") || raw.includes("destination")) return "END";
  if (raw.includes("keep")) return raw.includes("left") ? "KEEP LEFT" : "KEEP RIGHT";

  return "ROAD";
}

export default function TransportTripScreen() {
  const params = useLocalSearchParams<{ requestId?: string }>();
  const requestId = String(params.requestId || "");

  const mapRef = useRef<TransportLiveMapRef | null>(null);
  const navRef = useRef(new BerriesNavigationEngine());
  const watcherRef = useRef<Location.LocationSubscription | null>(null);
  const completedRedirectRef = useRef(false);
  const lastRouteTargetKeyRef = useRef("");
  const lastSpokenRef = useRef("");
  const lastSpokenAtRef = useRef(0);
  const listRef = useRef<FlatList<MessageRow>>(null);
  const lastRerouteAtRef = useRef(0);
  const reroutingRef = useRef(false);

  const [loading, setLoading] = useState(true);
  const [request, setRequest] = useState<RequestRow | null>(null);
  const [provider, setProvider] = useState<ProviderRow | null>(null);
  const [vehicle, setVehicle] = useState<VehicleRow | null>(null);
  const [currentProvider, setCurrentProvider] = useState<ProviderRow | null>(null);
  const [isDriver, setIsDriver] = useState(false);

  const [driverPoint, setDriverPoint] = useState<Point | null>(null);
  const [driverHeading, setDriverHeading] = useState(0);
  const [driverSpeed, setDriverSpeed] = useState(0);
  const [driverAccuracy, setDriverAccuracy] = useState<number | null>(null);

  const [currentUserId, setCurrentUserId] = useState("");
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [originalText, setOriginalText] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [sending, setSending] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [cancelReasonOpen, setCancelReasonOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");

  const [followingDriver, setFollowingDriver] = useState(true);
  const [navigationStarted, setNavigationStarted] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [muted, setMuted] = useState(false);
  const [activeRoute, setActiveRoute] = useState<BerriesRoute | null>(null);
  const [navSnapshot, setNavSnapshot] = useState<BerriesNavigationSnapshot | null>(null);
  const [requestCardOpen, setRequestCardOpen] = useState(true);

  const pickupPoint = useMemo(() => getPickupPoint(request), [request]);
  const dropoffPoint = useMemo(() => getDropoffPoint(request), [request]);

  const acceptedProviderId = useMemo(
    () => request?.accepted_provider_id || request?.provider_id || "",
    [request?.accepted_provider_id, request?.provider_id]
  );

  const requestOpen = useMemo(
    () => isOpenStatus(request?.status) && !acceptedProviderId,
    [request?.status, acceptedProviderId]
  );

  const tripPickedUp = useMemo(() => isPickedUpStatus(request?.status), [request?.status]);
  const tripArrived = useMemo(() => isArrivedStatus(request?.status), [request?.status]);
  const tripComplete = useMemo(() => isCompleteStatus(request?.status), [request?.status]);
  const tripCancelled = useMemo(() => isCancelledStatus(request?.status), [request?.status]);

  const routeTarget = useMemo(() => {
    if (tripPickedUp) return dropoffPoint;
    return pickupPoint;
  }, [tripPickedUp, pickupPoint, dropoffPoint]);

  const berriesMap = useBerriesMapNavigation({
    requestId,
    providerId: acceptedProviderId || currentProvider?.id || null,
    role: isDriver ? "driver" : "customer",
  });

  const berriesMapRef = useRef(berriesMap);

  useEffect(() => {
    berriesMapRef.current = berriesMap;
  }, [berriesMap]);

  const distanceToTarget = useMemo(() => {
    if (!driverPoint || !routeTarget) return null;
    return distanceKm(driverPoint, routeTarget);
  }, [driverPoint, routeTarget]);

  const etaToTarget = useMemo(() => etaFromKm(distanceToTarget), [distanceToTarget]);

  const routeCoords = useMemo(() => {
    if (navSnapshot?.remainingRouteCoords?.length) return navSnapshot.remainingRouteCoords;
    if (activeRoute?.remainingCoords?.length) return activeRoute.remainingCoords;
    if (activeRoute?.coords?.length) return activeRoute.coords;
    if (driverPoint && routeTarget) return [driverPoint, routeTarget];
    if (pickupPoint && dropoffPoint) return [pickupPoint, dropoffPoint];
    return [];
  }, [navSnapshot, activeRoute, driverPoint, routeTarget, pickupPoint, dropoffPoint]);

  const title = useMemo(() => {
    if (requestOpen && isDriver) return "New Request";
    if (requestOpen && !isDriver) return "Searching";
    if (tripCancelled) return "Trip Cancelled";
    if (tripComplete) return "Trip Completed";
    if (tripPickedUp) return isDriver ? "Navigate to Drop-off" : "On Trip";
    if (tripArrived) return isDriver ? "Arrived at Pickup" : "Driver Arrived";
    return isDriver ? "Navigate to Pickup" : "Driver Coming";
  }, [requestOpen, isDriver, tripCancelled, tripComplete, tripPickedUp, tripArrived]);

  const navigationInstruction = useMemo(() => {
    if (tripCancelled) return "Trip cancelled";
    if (tripComplete) return "Trip completed";
    if (requestOpen && isDriver) return "Preview request";
    if (requestOpen && !isDriver) return "Finding driver";
    if (navSnapshot?.instruction && isDriver) return shortCommand(navSnapshot.instruction);
    if (tripPickedUp) return isDriver ? "Continue" : "On the way";
    if (tripArrived) return isDriver ? "Arrived" : "Driver arrived";
    return isDriver ? "Continue" : "Driver coming";
  }, [
    tripCancelled,
    tripComplete,
    requestOpen,
    isDriver,
    navSnapshot?.instruction,
    tripPickedUp,
    tripArrived,
  ]);

  const topLabel = useMemo(() => {
    return maneuverLabel(navSnapshot?.instruction || navigationInstruction);
  }, [navSnapshot?.instruction, navigationInstruction]);

  const roadName = useMemo(() => {
    if (tripPickedUp) return shortAddress(request?.dropoff_address);
    return shortAddress(request?.pickup_address);
  }, [tripPickedUp, request?.dropoff_address, request?.pickup_address]);

  const nextLine = useMemo(() => {
    if (requestOpen) return isDriver ? "Tap Accept to start" : "Waiting for driver";
    if (tripPickedUp) return "Then arrive";
    if (tripArrived) return "Then pick up";
    return "Then continue";
  }, [requestOpen, isDriver, tripPickedUp, tripArrived]);

  const showLiveActions = !tripComplete && !tripCancelled;

  const laneVisuals = useMemo(() => {
    try {
      if (!navSnapshot?.currentStep) return [];
      return navRef.current.lane.getLaneVisuals(navSnapshot.currentStep);
    } catch {
      return [];
    }
  }, [navSnapshot?.currentStep]);

  const mapCars = useMemo(() => {
    if (!driverPoint) return [];

    return [
      {
        id: acceptedProviderId || currentProvider?.id || "driver",
        point: driverPoint,
        heading: driverHeading,
        title: provider?.full_name || "Berries Driver",
        description: etaToTarget,
        active: true,
      },
    ];
  }, [
    driverPoint,
    driverHeading,
    acceptedProviderId,
    currentProvider?.id,
    provider?.full_name,
    etaToTarget,
  ]);

  useEffect(() => {
    async function prepareVoice() {
      try {
        await Audio.setAudioModeAsync({
          playsInSilentModeIOS: true,
          staysActiveInBackground: false,
          shouldDuckAndroid: true,
          playThroughEarpieceAndroid: false,
        });
      } catch (error) {
        console.log("VOICE PREPARE ERROR", error);
      }
    }

    prepareVoice();

    return () => {
      Speech.stop();
    };
  }, []);

  const stopWatcher = useCallback(() => {
    if (watcherRef.current) {
      watcherRef.current.remove();
      watcherRef.current = null;
    }
  }, []);

  const stopNavigationCleanly = useCallback(() => {
    stopWatcher();

    try {
      navRef.current.navigation.stop();
    } catch {}

    setNavigationStarted(false);
    setFollowingDriver(false);
  }, [stopWatcher]);

  const followCamera = useCallback((point: Point, target: Point, force = false) => {
    setFollowingDriver(true);
    mapRef.current?.followCar(point, target);
  }, []);

  const previewCamera = useCallback((origin: Point, destination: Point) => {
    mapRef.current?.focusRoute(origin, destination);
  }, []);

  const buildPlainRoute = useCallback(async (origin: Point, destination: Point) => {
    try {
      const route = await navRef.current.route.buildRoute(
        toBerriesLatLng(origin),
        toBerriesLatLng(destination)
      );

      setActiveRoute(route);
      return route;
    } catch (error) {
      console.log("ROAD ROUTE FAILED", error);

      const fallback = createFallbackRoute(origin, destination);
      setActiveRoute(fallback);
      return fallback;
    }
  }, []);

  const buildAndStartEngineRoute = useCallback(
    async (origin: Point, destination: Point) => {
      const route = await buildPlainRoute(origin, destination);

      try {
        await navRef.current.navigation.start(route);

        const snapshot = navRef.current.navigation.update(
          toGpsPosition(origin, driverHeading, driverSpeed, driverAccuracy)
        );

        setNavSnapshot(snapshot);
      } catch (error) {
        console.log("BERRIES NAV ENGINE START ERROR", error);
        setNavSnapshot(null);
      }

      return route;
    },
    [buildPlainRoute, driverHeading, driverSpeed, driverAccuracy]
  );

  async function speakDriverInstruction(text?: string | null) {
    if (!isDriver) return;
    if (muted) return;

    const clean = shortCommand(text || "").trim();
    if (!clean) return;

    const now = Date.now();

    if (clean === lastSpokenRef.current && now - lastSpokenAtRef.current < 8000) {
      return;
    }

    lastSpokenRef.current = clean;
    lastSpokenAtRef.current = now;

    try {
      await berriesMapRef.current.speakAndLog({
        message: clean,
        language: "en-US",
        latitude: driverPoint?.latitude ?? null,
        longitude: driverPoint?.longitude ?? null,
      });
    } catch {}

    try {
      Speech.stop();

      setTimeout(() => {
        Speech.speak(clean, {
          language: "en-US",
          pitch: 1,
          rate: Platform.OS === "ios" ? 0.5 : 0.9,
        });
      }, 150);
    } catch (error) {
      console.log("VOICE SPEAK ERROR", error);
    }
  }

  const updateEngineWithPosition = useCallback(
    async (
      point: Point,
      heading?: number | null,
      speed?: number | null,
      accuracy?: number | null
    ) => {
      if (!routeTarget) return;

      try {
        if (!navRef.current.navigation.isNavigating()) {
          if (!activeRoute || !isDriver) return;
          await navRef.current.navigation.start(activeRoute);
        }

        const gps = toGpsPosition(point, heading, speed, accuracy);
        const snapshot = navRef.current.navigation.update(gps);
        setNavSnapshot(snapshot);

        const now = Date.now();

        if (
          isDriver &&
          activeRoute &&
          navRef.current.shouldReroute(gps, activeRoute) &&
          now - lastRerouteAtRef.current > 3000 &&
          !reroutingRef.current
        ) {
          reroutingRef.current = true;
          lastRerouteAtRef.current = now;

          try {
            await speakDriverInstruction("Rerouting");

            const newRoute = await navRef.current.route.reroute(
              toBerriesLatLng(point),
              toBerriesLatLng(routeTarget)
            );

            setActiveRoute(newRoute);
            await navRef.current.navigation.start(newRoute);

            const nextSnapshot = navRef.current.navigation.update(gps);
            setNavSnapshot(nextSnapshot);

            setNavigationStarted(true);
            setFollowingDriver(true);

            await berriesMapRef.current.startRoute({
              routeMode: "reroute",
              origin: point,
              destination: routeTarget,
              routePolyline: newRoute.coords || [],
              distanceMeters: newRoute.distanceMeters ?? null,
              durationSeconds: newRoute.durationSeconds ?? null,
              trafficDelaySeconds: newRoute.trafficDelaySeconds ?? 0,
            });
          } catch (error) {
            console.log("REROUTE ERROR", error);
          } finally {
            reroutingRef.current = false;
          }
        }
      } catch (error) {
        console.log("BERRIES NAV ENGINE UPDATE ERROR", error);
      }
    },
    [routeTarget, activeRoute, isDriver]
  );

  const startDriverWatcher = useCallback(
    async (providerId: string, activeRequestId: string) => {
      stopWatcher();

      const firstPoint = await getCurrentPoint();

      setDriverPoint(firstPoint);
      setDriverHeading(0);
      setDriverSpeed(0);
      setDriverAccuracy(null);

      await saveLiveLocation(providerId, activeRequestId, firstPoint, 0, 0, null);

      try {
        await berriesMapRef.current.updateMyPosition({
          latitude: firstPoint.latitude,
          longitude: firstPoint.longitude,
          heading: 0,
          speed: 0,
          accuracy: null,
        });
      } catch {}

      const watcher = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          distanceInterval: 3,
          timeInterval: 1200,
        },
        async (location) => {
          try {
            const nextPoint: Point = {
              latitude: location.coords.latitude,
              longitude: location.coords.longitude,
            };

            const heading = location.coords.heading ?? 0;
            const speed = location.coords.speed ?? 0;
            const accuracy = location.coords.accuracy ?? null;

            setDriverPoint(nextPoint);
            setDriverHeading(heading);
            setDriverSpeed(speed);
            setDriverAccuracy(accuracy);

            await updateEngineWithPosition(nextPoint, heading, speed, accuracy);

            await saveLiveLocation(
              providerId,
              activeRequestId,
              nextPoint,
              heading,
              speed,
              accuracy
            );

            try {
              await berriesMapRef.current.updateMyPosition({
                latitude: nextPoint.latitude,
                longitude: nextPoint.longitude,
                heading,
                speed,
                accuracy,
              });
            } catch {}
          } catch (error) {
            console.log("TRIP LOCATION SAVE ERROR", error);
          }
        }
      );

      watcherRef.current = watcher;
    },
    [stopWatcher, updateEngineWithPosition]
  );

  const loadData = useCallback(async () => {
    try {
      if (!requestId) {
        Alert.alert("Trip error", "Missing request ID.");
        setLoading(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        setLoading(false);
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      const { data: requestRow, error: requestError } = await supabase
        .from("transport_requests")
        .select("*")
        .eq("id", requestId)
        .maybeSingle();

      if (requestError) throw requestError;
      if (!requestRow) throw new Error("Transport request not found.");

      const safeRequest = requestRow as RequestRow;
      setRequest(safeRequest);

      const { data: myProviderRow } = await supabase
        .from("transport_provider_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      const myProvider = (myProviderRow as ProviderRow) || null;
      setCurrentProvider(myProvider);

      const safeAcceptedProviderId =
        safeRequest.accepted_provider_id || safeRequest.provider_id || "";

      const userIsDriver =
        !!myProvider?.id &&
        (!!safeAcceptedProviderId
          ? myProvider.id === safeAcceptedProviderId
          : isOpenStatus(safeRequest.status));

      setIsDriver(userIsDriver);

      const providerIdToLoad = safeAcceptedProviderId || myProvider?.id || "";

      if (providerIdToLoad) {
        const { data: providerRow } = await supabase
          .from("transport_provider_profiles")
          .select("*")
          .eq("id", providerIdToLoad)
          .maybeSingle();

        setProvider((providerRow as ProviderRow) || null);

        const vehicleId = safeRequest.accepted_vehicle_id || safeRequest.vehicle_id || "";

        let vehicleQuery = supabase.from("transport_vehicles").select("*");

        vehicleQuery = vehicleId
          ? vehicleQuery.eq("id", vehicleId)
          : vehicleQuery.eq("provider_id", providerIdToLoad);

        const { data: vehicleRow } = await vehicleQuery
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        setVehicle((vehicleRow as VehicleRow) || null);
      }

      let livePoint: Point | null = null;
      let liveHeading = 0;
      let liveSpeed = 0;
      let liveAccuracy: number | null = null;

      if (safeAcceptedProviderId) {
        const { data: liveRow } = await supabase
          .from("transport_live_locations")
          .select("*")
          .eq("provider_id", safeAcceptedProviderId)
          .eq("request_id", requestId)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        const safeLive = (liveRow as LiveLocationRow) || null;

        livePoint = getLivePoint(safeLive);
        liveHeading = Number(safeLive?.heading || 0);
        liveSpeed = Number(safeLive?.speed || 0);
        liveAccuracy = safeLive?.accuracy ?? null;
      }

      if (userIsDriver) {
        try {
          const permission = await Location.requestForegroundPermissionsAsync();

          if (permission.granted) {
            const current = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.BestForNavigation,
            });

            livePoint = {
              latitude: current.coords.latitude,
              longitude: current.coords.longitude,
            };

            liveHeading = current.coords.heading ?? 0;
            liveSpeed = current.coords.speed ?? 0;
            liveAccuracy = current.coords.accuracy ?? null;
          }
        } catch {}
      }

      if (livePoint) {
        setDriverPoint(livePoint);
        setDriverHeading(liveHeading);
        setDriverSpeed(liveSpeed);
        setDriverAccuracy(liveAccuracy);
      }

      const pickup = getPickupPoint(safeRequest);
      const dropoff = getDropoffPoint(safeRequest);
      const target = isPickedUpStatus(safeRequest.status) ? dropoff : pickup;

      setTimeout(() => {
        const firstPoint = livePoint || pickup || dropoff || DEFAULT_POINT;
        mapRef.current?.focusPoint(firstPoint, 15);
      }, 350);

      if (userIsDriver && isOpenStatus(safeRequest.status) && pickup && dropoff) {
        await buildPlainRoute(pickup, dropoff);
        setTimeout(() => previewCamera(pickup, dropoff), 650);
      } else if (livePoint && target) {
        const route = await buildAndStartEngineRoute(livePoint, target);
        setActiveRoute(route);
        setNavigationStarted(true);
        setFollowingDriver(true);

        if (safeAcceptedProviderId && userIsDriver) {
          try {
            await startDriverWatcher(safeAcceptedProviderId, requestId);
          } catch (error) {
            console.log("START DRIVER WATCHER ERROR", error);
          }
        }

        setTimeout(() => followCamera(livePoint, target, true), 650);
      } else if (pickup && dropoff) {
        await buildPlainRoute(pickup, dropoff);
        setTimeout(() => previewCamera(pickup, dropoff), 650);
      }
    } catch (error: any) {
      Alert.alert("Trip error", error?.message || "Could not load trip.");
    }
  }, [
    requestId,
    buildPlainRoute,
    buildAndStartEngineRoute,
    previewCamera,
    followCamera,
    startDriverWatcher,
  ]);

  useEffect(() => {
    let mounted = true;

    async function run() {
      await loadData();
      if (mounted) setLoading(false);
    }

    run();

    return () => {
      mounted = false;
      stopNavigationCleanly();
    };
  }, [requestId]);

  useEffect(() => {
    async function refreshRouteWhenStatusChanges() {
      try {
        if (!driverPoint || !routeTarget) return;
        if (tripComplete || tripCancelled) return;

        const key = `${tripPickedUp ? "dropoff" : "pickup"}-${routeTarget.latitude}-${
          routeTarget.longitude
        }`;

        if (lastRouteTargetKeyRef.current === key && activeRoute) return;

        lastRouteTargetKeyRef.current = key;

        const route = await buildAndStartEngineRoute(driverPoint, routeTarget);
        setActiveRoute(route);

        if (isDriver && acceptedProviderId) {
          try {
            await berriesMapRef.current.startRoute({
              routeMode: tripPickedUp ? "dropoff" : "pickup",
              origin: driverPoint,
              destination: routeTarget,
              routePolyline: route.coords || [],
              distanceMeters: route.distanceMeters ?? null,
              durationSeconds: route.durationSeconds ?? null,
              trafficDelaySeconds: 0,
            });
          } catch {}
        }

        followCamera(driverPoint, routeTarget, true);
      } catch (error) {
        console.log("REFRESH ROUTE ERROR", error);
      }
    }

    refreshRouteWhenStatusChanges();
  }, [
    driverPoint?.latitude,
    driverPoint?.longitude,
    routeTarget?.latitude,
    routeTarget?.longitude,
    tripPickedUp,
    tripComplete,
    tripCancelled,
    isDriver,
    acceptedProviderId,
    activeRoute,
    buildAndStartEngineRoute,
    followCamera,
  ]);

  useEffect(() => {
    if (!isDriver) return;
    if (!navigationStarted) return;
    if (!followingDriver) return;
    if (!driverPoint) return;
    if (!routeTarget) return;
    if (tripComplete || tripCancelled) return;

    followCamera(driverPoint, routeTarget);
  }, [
    isDriver,
    navigationStarted,
    followingDriver,
    driverPoint?.latitude,
    driverPoint?.longitude,
    routeTarget?.latitude,
    routeTarget?.longitude,
    tripComplete,
    tripCancelled,
    followCamera,
  ]);

  useEffect(() => {
    if (!isDriver) return;
    if (!navigationStarted) return;
    if (tripComplete || tripCancelled) return;

    const instruction =
      navSnapshot?.spokenInstruction || navSnapshot?.instruction || navigationInstruction;

    speakDriverInstruction(instruction);
  }, [
    isDriver,
    navigationStarted,
    tripComplete,
    tripCancelled,
    navigationInstruction,
    navSnapshot?.spokenInstruction,
    navSnapshot?.instruction,
  ]);

  useEffect(() => {
    if (!requestId) return;

    const requestChannel = supabase
      .channel(`transport-trip-request-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "transport_requests",
          filter: `id=eq.${requestId}`,
        },
        async (payload) => {
          const next = payload.new as RequestRow;

          setRequest(next);

          if (isCompleteStatus(next.status) && !completedRedirectRef.current) {
            completedRedirectRef.current = true;
            stopNavigationCleanly();

            if (isDriver) {
              router.replace("/company-stack/transport/provider-dashboard");
            } else {
              router.replace(`/company-stack/transport/completed/${requestId}`);
            }
          }

          if (isCancelledStatus(next.status) && !completedRedirectRef.current) {
            completedRedirectRef.current = true;
            stopNavigationCleanly();
            router.replace("/company-stack/transport");
          }
        }
      )
      .subscribe();

    const liveChannel = supabase
      .channel(`transport-trip-live-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "transport_live_locations",
          filter: `request_id=eq.${requestId}`,
        },
        async (payload) => {
          const next = payload.new as LiveLocationRow;
          const point = getLivePoint(next);
          if (!point) return;

          const heading = Number(next.heading || 0);
          const speed = Number(next.speed || 0);
          const accuracy = next.accuracy ?? null;

          setDriverPoint(point);
          setDriverHeading(heading);
          setDriverSpeed(speed);
          setDriverAccuracy(accuracy);

          await updateEngineWithPosition(point, heading, speed, accuracy);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(requestChannel);
      supabase.removeChannel(liveChannel);
    };
  }, [requestId, stopNavigationCleanly, updateEngineWithPosition, isDriver]);

  useEffect(() => {
    if (!requestId) return;

    async function loadMessages() {
      const { data, error } = await supabase
        .from("transport_request_messages")
        .select("*")
        .eq("request_id", requestId)
        .order("created_at", { ascending: true });

      if (!error) {
        setMessages((data as MessageRow[]) || []);
      }
    }

    loadMessages();

    const messageChannel = supabase
      .channel(`trip-chat-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "transport_request_messages",
          filter: `request_id=eq.${requestId}`,
        },
        (payload) => {
          const next = payload.new as MessageRow;

          setMessages((prev) => {
            if (prev.some((item) => item.id === next.id)) return prev;
            return [...prev, next];
          });

          setTimeout(() => {
            listRef.current?.scrollToEnd({ animated: true });
          }, 150);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(messageChannel);
    };
  }, [requestId]);

  async function playAudio(url?: string | null) {
    try {
      if (!url) return;

      await Audio.setAudioModeAsync({
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
      });

      const { sound } = await Audio.Sound.createAsync({ uri: url }, { shouldPlay: true });

      sound.setOnPlaybackStatusUpdate((status) => {
        if (!status.isLoaded) return;
        if (status.didJustFinish) sound.unloadAsync();
      });
    } catch {
      Alert.alert("Audio failed", "Could not play this voice note.");
    }
  }

  async function acceptOpenRequest() {
    try {
      if (!request || !currentProvider) return;

      setAccepting(true);

      const now = new Date().toISOString();

      const { error } = await supabase
        .from("transport_requests")
        .update({
          status: "assigned",
          provider_id: currentProvider.id,
          accepted_provider_id: currentProvider.id,
          vehicle_id: vehicle?.id || null,
          accepted_vehicle_id: vehicle?.id || null,
          accepted_at: now,
          updated_at: now,
        })
        .eq("id", request.id)
        .eq("status", "open");

      if (error) throw error;

      setRequest((prev) =>
        prev
          ? {
              ...prev,
              status: "assigned",
              provider_id: currentProvider.id,
              accepted_provider_id: currentProvider.id,
              vehicle_id: vehicle?.id || null,
              accepted_vehicle_id: vehicle?.id || null,
              accepted_at: now,
            }
          : prev
      );

      if (pickupPoint) {
        const firstPoint = await getCurrentPoint();

        setDriverPoint(firstPoint);

        await startDriverWatcher(currentProvider.id, request.id);

        const route = await buildAndStartEngineRoute(firstPoint, pickupPoint);

        setActiveRoute(route);
        setNavigationStarted(true);
        setFollowingDriver(true);
        setRequestCardOpen(true);

        await speakDriverInstruction("Continue");

        try {
          await berriesMapRef.current.startRoute({
            routeMode: "pickup",
            origin: firstPoint,
            destination: pickupPoint,
            routePolyline: route.coords || [],
            distanceMeters: route.distanceMeters ?? null,
            durationSeconds: route.durationSeconds ?? null,
            trafficDelaySeconds: 0,
          });
        } catch {}

        followCamera(firstPoint, pickupPoint, true);
      }
    } catch (error: any) {
      Alert.alert("Accept failed", error?.message || "Could not accept request.");
    } finally {
      setAccepting(false);
    }
  }

  function recenterNavigation() {
    if (!driverPoint || !routeTarget) {
      const point = pickupPoint || dropoffPoint || DEFAULT_POINT;
      mapRef.current?.focusPoint(point, 15);
      return;
    }

    setFollowingDriver(true);
    followCamera(driverPoint, routeTarget, true);
  }

  async function updateTripStatus(nextStatus: string) {
    try {
      if (!request) return;

      setUpdatingStatus(true);

      const now = new Date().toISOString();

      const { error } = await supabase
        .from("transport_requests")
        .update({
          status: nextStatus,
          updated_at: now,
          ...(nextStatus === "arrived" ? { arrived_at: now } : {}),
          ...(nextStatus === "picked_up" ? { started_at: now } : {}),
          ...(nextStatus === "completed" ? { completed_at: now } : {}),
        })
        .eq("id", request.id);

      if (error) throw error;

      setRequest((prev) => (prev ? { ...prev, status: nextStatus } : prev));

      if (nextStatus === "picked_up") {
        lastRouteTargetKeyRef.current = "";

        if (driverPoint && dropoffPoint && isDriver) {
          const route = await buildAndStartEngineRoute(driverPoint, dropoffPoint);

          setActiveRoute(route);
          setNavigationStarted(true);
          setFollowingDriver(true);

          try {
            await berriesMapRef.current.startRoute({
              routeMode: "dropoff",
              origin: driverPoint,
              destination: dropoffPoint,
              routePolyline: route.coords || [],
              distanceMeters: route.distanceMeters ?? null,
              durationSeconds: route.durationSeconds ?? null,
              trafficDelaySeconds: 0,
            });
          } catch {}

          followCamera(driverPoint, dropoffPoint, true);
        }
      }

      if (nextStatus === "completed") {
        try {
          await supabase.rpc("complete_transport_trip_wallet", {
            p_request_id: request.id,
          });
        } catch {}

        try {
          await berriesMapRef.current.finishRoute();
        } catch {}

        stopNavigationCleanly();

        if (isDriver) {
          router.replace("/company-stack/transport/provider-dashboard");
        } else {
          router.replace(`/company-stack/transport/completed/${request.id}`);
        }
      }
    } catch (error: any) {
      Alert.alert("Update failed", error?.message || "Could not update trip.");
    } finally {
      setUpdatingStatus(false);
    }
  }

  async function cancelTripWithReason(reasonText: string) {
    try {
      if (!request) return;

      const reason = String(reasonText || "").trim();

      if (!reason) {
        Alert.alert("Reason required", "Please write why you want to cancel.");
        return;
      }

      if (!isDriver && !canCustomerCancel(request)) {
        Alert.alert(
          "Cancel locked",
          "The driver is already coming. You can no longer cancel this trip."
        );
        return;
      }

      setUpdatingStatus(true);

      const now = new Date().toISOString();

      const { error } = await supabase
        .from("transport_requests")
        .update({
          status: "cancelled",
          cancelled_by_user_id: currentUserId,
          cancelled_by_role: isDriver ? "driver" : "customer",
          cancelled_at: now,
          cancel_reason: reason,
          updated_at: now,
        } as any)
        .eq("id", request.id);

      if (error) throw error;

      stopNavigationCleanly();

      router.replace(
        isDriver ? "/company-stack/transport/provider-dashboard" : "/company-stack/transport"
      );
    } catch (error: any) {
      Alert.alert("Cancel failed", error?.message || "Could not cancel trip.");
    } finally {
      setUpdatingStatus(false);
      setCancelReasonOpen(false);
      setCancelReason("");
    }
  }

  function cancelTrip() {
    setCancelReasonOpen(true);
  }

  function callProvider() {
    const phone = String(provider?.phone || "").trim();

    if (!phone) {
      Alert.alert("No phone", "Driver phone number is not available.");
      return;
    }

    Linking.openURL(`tel:${phone}`).catch(() => {
      Alert.alert("Call failed", "Could not open phone dialer.");
    });
  }

  async function sendMessage(text: string, translated?: string) {
    try {
      const cleanText = String(text || "").trim();

      if (!cleanText || !requestId || !currentUserId) return;

      setSending(true);

      const { data, error } = await supabase
        .from("transport_request_messages")
        .insert({
          request_id: requestId,
          sender_user_id: currentUserId,
          message_text: cleanText,
          translated_text: translated || null,
          message_type: "text",
        })
        .select("*")
        .single();

      if (error) throw error;

      if (data) {
        setMessages((prev) =>
          prev.some((item) => item.id === (data as MessageRow).id)
            ? prev
            : [...prev, data as MessageRow]
        );
      }

      setOriginalText("");
      setTranslatedText("");

      setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 150);
    } catch (error: any) {
      Alert.alert("Send failed", error?.message || "Could not send message.");
    } finally {
      setSending(false);
    }
  }

  async function sendMediaMessage(media: PickedMedia) {
    try {
      if (!requestId || !currentUserId) return;

      setSending(true);

      const ext =
        media.name?.split(".").pop()?.toLowerCase() ||
        media.mimeType?.split("/").pop() ||
        "bin";

      const fileName = media.name || `${media.kind}-${Date.now()}.${ext}`;
      const filePath = `${requestId}/${currentUserId}/${Date.now()}-${fileName}`;

      const base64 = await FileSystem.readAsStringAsync(media.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const { error: uploadError } = await supabase.storage
        .from(CHAT_BUCKET)
        .upload(filePath, decode(base64), {
          contentType: media.mimeType || "application/octet-stream",
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = supabase.storage.from(CHAT_BUCKET).getPublicUrl(filePath);

      const { data, error } = await supabase
        .from("transport_request_messages")
        .insert({
          request_id: requestId,
          sender_user_id: currentUserId,
          message_text:
            media.kind === "audio"
              ? "Voice note"
              : media.kind === "photo"
                ? "Photo"
                : media.kind === "video"
                  ? "Video"
                  : media.name || "Attachment",
          message_type: media.kind,
          attachment_url: publicData.publicUrl,
          attachment_type: media.mimeType || media.kind,
          attachment_name: fileName,
        })
        .select("*")
        .single();

      if (error) throw error;

      if (data) {
        setMessages((prev) =>
          prev.some((item) => item.id === (data as MessageRow).id)
            ? prev
            : [...prev, data as MessageRow]
        );
      }
    } catch (error: any) {
      Alert.alert("Media failed", error?.message || "Could not send this file.");
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#3556a8" />
        <Text style={styles.loadingText}>Loading trip...</Text>
      </SafeAreaView>
    );
  }

  if (!request) {
    return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.emptyTitle}>Trip not found</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <TransportLiveMap
        ref={mapRef}
        styleMode="dark"
        initialPoint={driverPoint || pickupPoint || DEFAULT_POINT}
        pickupPoint={pickupPoint}
        dropoffPoint={dropoffPoint}
        activeRoute={routeCoords}
        cars={mapCars}
        showUserLocation
        showCompass={false}
        onPanDrag={() => setFollowingDriver(false)}
      />

      <View style={styles.topGlass}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backArrow}>‹</Text>
        </Pressable>

        <View style={styles.turnArrowBox}>
          <Text style={styles.turnArrow}>{topLabel}</Text>
        </View>

        <View style={styles.turnTextBox}>
          <Text style={styles.turnTitle}>{navigationInstruction}</Text>

          <View style={styles.turnDistanceRow}>
            <Text style={styles.turnDistance}>
              {distanceToTarget ? formatKm(distanceToTarget) : "--"}
            </Text>

            <Text style={styles.roadName} numberOfLines={1}>
              {roadName}
            </Text>
          </View>

          <Text style={styles.nextTurn}>{nextLine}</Text>
        </View>
      </View>

      <View style={styles.rightControls}>
        <Pressable onPress={recenterNavigation} style={styles.roundControl}>
          <Text style={styles.roundControlText}>🧭</Text>
        </Pressable>

        <Pressable onPress={() => setChatOpen(true)} style={styles.roundControl}>
          <Text style={styles.roundControlText}>⌕</Text>
        </Pressable>

        <Pressable onPress={() => setMuted((v) => !v)} style={styles.roundControl}>
          <Text style={styles.roundControlText}>{muted ? "🔇" : "🔊"}</Text>
        </Pressable>
      </View>

      {!followingDriver && showLiveActions ? (
        <Pressable onPress={recenterNavigation} style={styles.recenterButton}>
          <Text style={styles.recenterText}>▲ Recenter</Text>
        </Pressable>
      ) : null}

      {laneVisuals.length ? (
        <View style={styles.laneGuide}>
          {laneVisuals.map((lane) => (
            <View
              key={lane.index}
              style={[styles.laneArrowBox, lane.active && styles.laneArrowBoxActive]}
            >
              <Text style={[styles.laneArrow, lane.active && styles.laneArrowActive]}>
                {lane.arrow}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {!requestCardOpen ? (
        <Pressable onPress={() => setRequestCardOpen(true)} style={styles.foldedCard}>
          <Text style={styles.foldedText}>•••</Text>
        </Pressable>
      ) : (
        <View style={styles.bottomNavCard}>
          <View style={styles.cardHeaderRow}>
            <View>
              <Text style={styles.cardMini}>{isDriver ? "DRIVER SESSION" : "CUSTOMER SESSION"}</Text>
              <Text style={styles.bigEta}>{etaToTarget || "--"}</Text>
              <Text style={styles.bottomSub}>
                {distanceToTarget ? `${formatKm(distanceToTarget)} remaining` : title}
              </Text>
            </View>

            <View style={styles.headerRightBox}>
              <Pressable onPress={() => setRequestCardOpen(false)} style={styles.closeCardButton}>
                <Text style={styles.closeCardText}>×</Text>
              </Pressable>

              <View style={styles.farePill}>
                <Text style={styles.farePillText}>
                  {money(request.estimated_fare, request.estimated_currency)}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.divider} />

          {requestOpen ? (
            <View style={styles.requestPreviewBox}>
              <Text style={styles.previewTitle}>
                {isDriver ? "New ride request" : "Searching for a driver"}
              </Text>
              <Text style={styles.previewLine} numberOfLines={1}>
                Pickup: {request.pickup_address || "Pickup location"}
              </Text>
              <Text style={styles.previewLine} numberOfLines={1}>
                Drop-off: {request.dropoff_address || "Destination"}
              </Text>
              {!!request.note ? (
                <Text style={styles.previewNote} numberOfLines={2}>
                  Note: {request.note}
                </Text>
              ) : null}
            </View>
          ) : (
            <View style={styles.tripInfoRow}>
              <View style={styles.tripInfoBox}>
                <Text style={styles.tripLabel}>Status</Text>
                <Text style={styles.tripValue}>
                  {(request.status || "open").replace(/_/g, " ").toUpperCase()}
                </Text>
              </View>

              <View style={styles.tripInfoBox}>
                <Text style={styles.tripLabel}>Vehicle</Text>
                <Text style={styles.tripValue} numberOfLines={1}>
                  {vehicle
                    ? `${vehicle.color || ""} ${vehicle.make || "Vehicle"} ${
                        vehicle.model || ""
                      }`
                    : "Vehicle"}
                </Text>
                <Text style={styles.tripSmall} numberOfLines={1}>
                  {vehicle?.plate_number || "No plate"}
                </Text>
              </View>
            </View>
          )}

          <View style={styles.actionRow}>
            <Pressable onPress={() => setChatOpen(true)} style={styles.secondaryButton}>
              <Text style={styles.secondaryText}>Chat</Text>
            </Pressable>

            {!requestOpen && showLiveActions ? (
              <Pressable onPress={callProvider} style={styles.secondaryButton}>
                <Text style={styles.secondaryText}>Call</Text>
              </Pressable>
            ) : null}

            {isDriver && requestOpen ? (
              <Pressable
                disabled={accepting}
                onPress={acceptOpenRequest}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryText}>{accepting ? "Accepting..." : "Accept"}</Text>
              </Pressable>
            ) : null}

            {isDriver && !requestOpen && !tripPickedUp ? (
              <>
                <Pressable
                  disabled={updatingStatus}
                  onPress={() => updateTripStatus("arrived")}
                  style={styles.arrivedButton}
                >
                  <Text style={styles.arrivedText}>Arrived</Text>
                </Pressable>

                <Pressable
                  disabled={updatingStatus}
                  onPress={() => updateTripStatus("picked_up")}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryText}>Picked up</Text>
                </Pressable>
              </>
            ) : null}

            {isDriver && tripPickedUp ? (
              <Pressable
                disabled={updatingStatus}
                onPress={() => updateTripStatus("completed")}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryText}>Drop off</Text>
              </Pressable>
            ) : null}

            {showLiveActions ? (
              <Pressable disabled={updatingStatus} onPress={cancelTrip} style={styles.exitButton}>
                <Text style={styles.exitText}>Exit</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      )}

      {cancelReasonOpen ? (
        <View style={styles.cancelOverlay}>
          <View style={styles.cancelBox}>
            <Text style={styles.cancelTitle}>Cancel trip</Text>
            <Text style={styles.cancelSub}>Please write the reason.</Text>

            <TextInput
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder="Reason..."
              placeholderTextColor="#94a3b8"
              style={styles.cancelInput}
              multiline
            />

            <View style={styles.cancelActionRow}>
              <Pressable
                onPress={() => {
                  setCancelReasonOpen(false);
                  setCancelReason("");
                }}
                style={styles.cancelNoButton}
              >
                <Text style={styles.cancelNoText}>No</Text>
              </Pressable>

              <Pressable
                onPress={() => cancelTripWithReason(cancelReason)}
                style={styles.cancelYesButton}
              >
                <Text style={styles.cancelYesText}>Submit</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}

      {chatOpen ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
          style={styles.tripChatKeyboard}
        >
          <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
            <View style={styles.tripChatOverlay}>
              <View style={styles.tripChatHeader}>
                <Text style={styles.tripChatTitle}>Transport Chat</Text>

                <Pressable onPress={() => setChatOpen(false)} style={styles.tripChatClose}>
                  <Text style={styles.tripChatCloseText}>Back to map</Text>
                </Pressable>
              </View>

              <KeyboardAvoidingView
                style={styles.tripChatBody}
                behavior={Platform.OS === "ios" ? "padding" : undefined}
              >
                <FlatList
                  ref={listRef}
                  data={messages}
                  keyExtractor={(item) => item.id}
                  contentContainerStyle={styles.chatMessages}
                  renderItem={({ item }) => {
                    const mine = item.sender_user_id === currentUserId;

                    return (
                      <View
                        style={[
                          styles.chatRow,
                          mine ? styles.chatRowMine : styles.chatRowOther,
                        ]}
                      >
                        <View
                          style={[
                            styles.chatBubble,
                            mine ? styles.chatBubbleMine : styles.chatBubbleOther,
                          ]}
                        >
                          {item.message_type === "photo" && item.attachment_url ? (
                            <Image
                              source={{ uri: item.attachment_url }}
                              style={styles.chatImage}
                            />
                          ) : item.message_type === "audio" && item.attachment_url ? (
                            <Pressable
                              onPress={() => playAudio(item.attachment_url)}
                              style={styles.audioBubble}
                            >
                              <Text style={styles.audioText}>▶ Voice note</Text>
                            </Pressable>
                          ) : item.attachment_url ? (
                            <Pressable
                              onPress={() => Linking.openURL(item.attachment_url || "")}
                              style={styles.fileBubble}
                            >
                              <Text style={styles.fileText}>
                                📎 {item.attachment_name || "Open file"}
                              </Text>
                            </Pressable>
                          ) : (
                            <Text style={[styles.chatText, mine && styles.chatTextMine]}>
                              {item.message_text}
                            </Text>
                          )}

                          {!!item.translated_text ? (
                            <Text
                              style={[
                                styles.chatTranslated,
                                mine && styles.chatTranslatedMine,
                              ]}
                            >
                              {item.translated_text}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                    );
                  }}
                  onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
                />

                <ConversationHelper
                  originalValue={originalText}
                  onOriginalChange={setOriginalText}
                  translatedValue={translatedText}
                  onTranslatedChange={setTranslatedText}
                  originalPlaceholder="Message..."
                  translatedPlaceholder="Translation..."
                  disabled={sending}
                  initialTargetLang="en"
                  onSendOriginal={(text: string) => sendMessage(text)}
                  onSendTranslation={(text: string) => sendMessage(originalText, text)}
                  showTopControls
                  onPickMedia={sendMediaMessage}
                />
              </KeyboardAvoidingView>
            </View>
          </TouchableWithoutFeedback>
        </KeyboardAvoidingView>
      ) : null}
    </SafeAreaView>
  );
}

const GLASS = "rgba(15, 23, 42, 0.82)";

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#020617" },

  center: {
    flex: 1,
    backgroundColor: "#f7fbff",
    alignItems: "center",
    justifyContent: "center",
  },

  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "800",
  },

  emptyTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#0f172a",
  },

  topGlass: {
    position: "absolute",
    top: Platform.OS === "ios" ? 58 : 28,
    left: 14,
    right: 14,
    minHeight: 116,
    borderRadius: 26,
    backgroundColor: GLASS,
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
  },

  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },

  backArrow: {
    color: "#ffffff",
    fontSize: 31,
    fontWeight: "500",
    marginTop: -4,
  },

  turnArrowBox: {
    width: 66,
    height: 76,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
    paddingHorizontal: 4,
  },

  turnArrow: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
    textAlign: "center",
  },

  turnTextBox: { flex: 1 },

  turnTitle: {
    color: "#ffffff",
    fontSize: 27,
    fontWeight: "900",
  },

  turnDistanceRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
  },

  turnDistance: {
    color: "#ffffff",
    fontSize: 21,
    fontWeight: "900",
    marginRight: 10,
  },

  roadName: {
    flex: 1,
    color: "#cbd5e1",
    fontSize: 14,
    fontWeight: "800",
  },

  nextTurn: {
    marginTop: 6,
    color: "#93c5fd",
    fontSize: 13,
    fontWeight: "900",
  },

  rightControls: {
    position: "absolute",
    right: 15,
    top: Platform.OS === "ios" ? 194 : 164,
    gap: 12,
  },

  roundControl: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: GLASS,
    alignItems: "center",
    justifyContent: "center",
  },

  roundControlText: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "900",
  },

  recenterButton: {
    position: "absolute",
    alignSelf: "center",
    bottom: 284,
    backgroundColor: GLASS,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },

  recenterText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },

  laneGuide: {
    position: "absolute",
    alignSelf: "center",
    top: Platform.OS === "ios" ? 184 : 154,
    flexDirection: "row",
    gap: 6,
    backgroundColor: GLASS,
    borderRadius: 18,
    padding: 8,
  },

  laneArrowBox: {
    width: 36,
    height: 46,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },

  laneArrowBoxActive: {
    backgroundColor: "#2563eb",
  },

  laneArrow: {
    fontSize: 24,
    fontWeight: "900",
    color: "#cbd5e1",
  },

  laneArrowActive: {
    color: "#ffffff",
  },

  foldedCard: {
    position: "absolute",
    right: 18,
    bottom: Platform.OS === "ios" ? 28 : 18,
    width: 58,
    height: 48,
    borderRadius: 24,
    backgroundColor: GLASS,
    alignItems: "center",
    justifyContent: "center",
  },

  foldedText: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "900",
    marginTop: -6,
  },

  bottomNavCard: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: Platform.OS === "ios" ? 24 : 14,
    borderRadius: 28,
    backgroundColor: GLASS,
    padding: 15,
  },

  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },

  cardMini: {
    color: "#93c5fd",
    fontSize: 10,
    fontWeight: "900",
    marginBottom: 2,
  },

  headerRightBox: {
    alignItems: "flex-end",
    gap: 8,
  },

  closeCardButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },

  closeCardText: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
    marginTop: -2,
  },

  bigEta: {
    color: "#ffffff",
    fontSize: 29,
    fontWeight: "900",
  },

  bottomSub: {
    color: "#cbd5e1",
    fontSize: 13,
    fontWeight: "800",
    marginTop: 2,
  },

  farePill: {
    backgroundColor: "#ffffff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },

  farePillText: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "900",
  },

  divider: {
    height: 1,
    backgroundColor: "rgba(255,255,255,0.14)",
    marginVertical: 12,
  },

  requestPreviewBox: {
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.1)",
    padding: 12,
  },

  previewTitle: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 8,
  },

  previewLine: {
    color: "#dbeafe",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 3,
  },

  previewNote: {
    color: "#fde68a",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 8,
  },

  tripInfoRow: {
    flexDirection: "row",
    gap: 10,
  },

  tripInfoBox: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.1)",
    padding: 10,
  },

  tripLabel: {
    color: "#93c5fd",
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
  },

  tripValue: {
    marginTop: 4,
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },

  tripSmall: {
    marginTop: 2,
    color: "#cbd5e1",
    fontSize: 11,
    fontWeight: "800",
  },

  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 14,
  },

  secondaryButton: {
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },

  secondaryText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },

  primaryButton: {
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: "#2563eb",
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },

  primaryText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },

  arrivedButton: {
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: "rgba(34,197,94,0.22)",
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },

  arrivedText: {
    color: "#bbf7d0",
    fontSize: 13,
    fontWeight: "900",
  },

  exitButton: {
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: "rgba(248,113,113,0.18)",
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },

  exitText: {
    color: "#fecaca",
    fontSize: 13,
    fontWeight: "900",
  },

  cancelOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
  },

  cancelBox: {
    width: "88%",
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 18,
  },

  cancelTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#0f172a",
  },

  cancelSub: {
    marginTop: 6,
    color: "#64748b",
  },

  cancelInput: {
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 14,
    minHeight: 100,
    marginTop: 12,
    padding: 12,
    textAlignVertical: "top",
  },

  cancelActionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 14,
  },

  cancelNoButton: {
    paddingHorizontal: 18,
    paddingVertical: 12,
  },

  cancelNoText: {
    color: "#64748b",
    fontWeight: "900",
  },

  cancelYesButton: {
    backgroundColor: "#dc2626",
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },

  cancelYesText: {
    color: "#ffffff",
    fontWeight: "900",
  },

  tripChatKeyboard: {
    ...StyleSheet.absoluteFillObject,
  },

  tripChatOverlay: {
    flex: 1,
    backgroundColor: "#ffffff",
  },

  tripChatHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },

  tripChatTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#0f172a",
  },

  tripChatClose: {
    backgroundColor: "#eff6ff",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },

  tripChatCloseText: {
    color: "#3556a8",
    fontWeight: "900",
  },

  tripChatBody: {
    flex: 1,
  },

  chatMessages: {
    padding: 12,
  },

  chatRow: {
    marginBottom: 10,
  },

  chatRowMine: {
    alignItems: "flex-end",
  },

  chatRowOther: {
    alignItems: "flex-start",
  },

  chatBubble: {
    maxWidth: "82%",
    borderRadius: 18,
    padding: 12,
  },

  chatBubbleMine: {
    backgroundColor: "#3556a8",
  },

  chatBubbleOther: {
    backgroundColor: "#e2e8f0",
  },

  chatText: {
    color: "#0f172a",
  },

  chatTextMine: {
    color: "#ffffff",
  },

  chatTranslated: {
    marginTop: 6,
    fontSize: 12,
    color: "#475569",
  },

  chatTranslatedMine: {
    color: "#dbeafe",
  },

  chatImage: {
    width: 220,
    height: 220,
    borderRadius: 14,
  },

  audioBubble: {
    paddingVertical: 8,
  },

  audioText: {
    color: "#3556a8",
    fontWeight: "900",
  },

  fileBubble: {
    paddingVertical: 8,
  },

  fileText: {
    color: "#3556a8",
    fontWeight: "900",
  },
});