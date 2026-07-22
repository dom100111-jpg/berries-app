// app/company-stack/berries-services/ride/provider/dashboard.tsx
// ENTERPRISE EDITION v5.1 - FULL DRIVER LAYER (Production Ready)
// FIXED: Realtime subscription, Driver online/offline state, Camera controls, Ride Request handling.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Location from "expo-location";
import MapView, {
  Circle,
  Marker,
  Polyline,
  PROVIDER_GOOGLE,
  Region,
} from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";
import { Vibration } from "react-native";

import { supabase } from "../../../../../src/lib/supabase";
import { BERRIES_DRIVER_MAP_STYLE } from "../../../../../src/BerriesMap/BerriesMapStyles";
import { BerriesLiveNavigationSession } from "../../../../../src/BerriesNavigation/BerriesLiveNavigationSession";
import { BerriesCameraDirector } from "../../../../../src/BerriesNavigation/BerriesCameraDirector";
import {
  BerriesMapLayerManager,
  BerriesMapRenderPackage,
} from "../../../../../src/BerriesNavigation/BerriesMapLayerManager";
import {
  actionSegmentsForSnapshot,
  distanceKm,
  smoothDisplayRoute,
} from "../../../../../src/BerriesNavigation/RouteGeometry";
import { BerriesLatLng } from "../../../../../src/BerriesNavigation/NavigationTypes";
import { BerriesVoiceAssistant } from "../../../../../src/BerriesNavigation/BerriesVoiceAssistant";
import { GoogleMapsInstructionCard } from "../components/GoogleMapsInstructionCard";
import {
  ACTIVE_RIDE_QUERY_STATUSES,
  getNextAction as getRideNextAction,
  isActiveTripStatus,
  isDriverNavigationStatus,
  isPassengerPickedUpStatus,
  isTerminalTripStatus,
  normalizeRidePhase,
} from "../../../../../src/services/RideStateEngine";
import {
  BerriesProviderDebtStatus,
} from "../../../../../src/lib/berriesProviderAccess";
import { useRideStore, RidePaymentMethod, RideTrip } from "../../../../../src/store/useRideStore";
import { getTripService, TripStatus } from "../../../../../src/services/TripService";

// --- ENTERPRISE: Kalman Filter Implementation ---
class KalmanFilter {
  private Q: number;
  private R: number;
  private P: number;
  private K: number;
  private X: number;

  constructor(processNoise = 0.05, measurementNoise = 0.5) {
    this.Q = processNoise;
    this.R = measurementNoise;
    this.P = 1;
    this.K = 0;
    this.X = 0;
  }

  update(measurement: number): number {
    this.P = this.P + this.Q;
    this.K = this.P / (this.P + this.R);
    this.X = this.X + this.K * (measurement - this.X);
    this.P = (1 - this.K) * this.P;
    return this.X;
  }

  reset(value: number) {
    this.X = value;
    this.P = 1;
  }
}

// --- ENTERPRISE: Dead Reckoning Engine ---
class DeadReckoningEngine {
  private lastPosition: BerriesLatLng | null = null;
  private lastHeading: number = 0;
  private lastSpeed: number = 0;
  private lastTimestamp: number = 0;

  update(position: BerriesLatLng, heading: number, speed: number, timestamp: number): BerriesLatLng {
    if (!this.lastPosition || this.lastTimestamp === 0) {
      this.lastPosition = position;
      this.lastHeading = heading;
      this.lastSpeed = speed;
      this.lastTimestamp = timestamp;
      return position;
    }

    const dt = (timestamp - this.lastTimestamp) / 1000;
    if (dt <= 0 || dt > 5) {
      this.lastPosition = position;
      this.lastHeading = heading;
      this.lastSpeed = speed;
      this.lastTimestamp = timestamp;
      return position;
    }

    const distance = this.lastSpeed * dt;
    const predicted = this.movePoint(this.lastPosition, this.lastHeading, distance);
    const blended = {
      latitude: predicted.latitude * 0.7 + position.latitude * 0.3,
      longitude: predicted.longitude * 0.7 + position.longitude * 0.3,
    };

    this.lastPosition = blended;
    this.lastHeading = heading;
    this.lastSpeed = speed;
    this.lastTimestamp = timestamp;
    return blended;
  }

  private movePoint(start: BerriesLatLng, heading: number, meters: number): BerriesLatLng {
    const EARTH_METERS = 6371000;
    const brng = (heading * Math.PI) / 180;
    const lat1 = (start.latitude * Math.PI) / 180;
    const lon1 = (start.longitude * Math.PI) / 180;
    const angular = meters / EARTH_METERS;

    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(angular) +
        Math.cos(lat1) * Math.sin(angular) * Math.cos(brng),
    );
    const lon2 =
      lon1 +
      Math.atan2(
        Math.sin(brng) * Math.sin(angular) * Math.cos(lat1),
        Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
      );

    return {
      latitude: (lat2 * 180) / Math.PI,
      longitude: (lon2 * 180) / Math.PI,
    };
  }

  reset(position: BerriesLatLng, heading: number, speed: number, timestamp: number) {
    this.lastPosition = position;
    this.lastHeading = heading;
    this.lastSpeed = speed;
    this.lastTimestamp = timestamp;
  }
}

// --- UTILITIES ---

const BUCKET = "transport-verifications";
const BLUE = "#0f67ff";

// Single enterprise route palette. The dashboard is the final map owner, so no
// hidden renderer/default colour can recolour the mounted route.
const DRIVER_ROUTE_COLORS = {
  glow: "rgba(42, 117, 175, 0.28)",
  edge: "rgba(255, 255, 255, 0.96)",
  body: "#8CCAF0",
  lane: "#BFE5FA",
  maneuver: "#FFFFFF",
} as const;
const NAV_ROUTE = "#C89B5B"; // light-brown route center
const NAV_ROUTE_BODY = "#DDBF91"; // light-brown route body
const NAV_ROUTE_GLOW = "rgba(107,76,38,0.40)"; // brown route shadow
const NAV_ROUTE_EDGE = "#F4E4C7"; // pale-brown route edge
const NAV_ROUTE_DASH: number[] = [12, 14];
const DARK = "#020617";
const TEXT = "#ffffff";
const MUTED = "#cbd5e1";
const BORDER = "rgba(255,255,255,0.16)";
const GLASS_DARK = "rgba(15,23,42,0.84)";
const CARD_GLASS = "rgba(15,23,42,0.76)";
const CARD_SOFT = "rgba(255,255,255,0.10)";
const NEARBY_RADIUS_KM = 100;
const REQUEST_VISIBLE_MINUTES = 30;
const REQUEST_EXPIRY_SECONDS = 30; // Auto-expiry countdown
const ACTIVE_TRIP_STALE_MS = 12 * 60 * 60 * 1000;
const REQUEST_POLL_INTERVAL_MS = 9000;
const CAMERA_REFRESH_MS = 650;
const isDev = typeof __DEV__ !== "undefined" ? __DEV__ : false;

type TabKey = "home" | "vehicle" | "wallet" | "incoming" | "trips" | "settings";
type Point = { latitude: number; longitude: number };

type ProviderProfile = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_area?: string | null;
  city?: string | null;
  country_code?: string | null;
  is_available?: boolean | null;
  verification_status?: string | null;
  can_receive_jobs?: boolean | null;
  approved_at?: string | null;
};

type DriverWalletRow = {
  id: string;
  provider_id?: string | null;
  balance?: number | null;
  debt_balance?: number | null;
  currency?: string | null;
  is_blocked?: boolean | null;
  blocked_reason?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type DriverVerificationRow = {
  id: string;
  user_id: string;
  selfie_url?: string | null;
};

type VehicleRow = {
  id: string;
  provider_id?: string | null;
  vehicle_type?: string | null;
  make?: string | null;
  model?: string | null;
  color?: string | null;
  plate_number?: string | null;
  seats?: number | null;
  is_active?: boolean | null;
  vehicle_verification_status?: string | null;
  vehicle_front_photo_url?: string | null;
};

type RideRequestRow = {
  id: string;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  pickup_lat?: number | null;
  pickup_lng?: number | null;
  dropoff_lat?: number | null;
  dropoff_lng?: number | null;
  estimated_fare?: number | null;
  fare?: number | null;
  total_amount?: number | null;
  currency?: string | null;
  estimated_currency?: string | null;
  status?: string | null;
  provider_id?: string | null;
  driver_id?: string | null;
  accepted_provider_id?: string | null;
  accepted_vehicle_id?: string | null;
  vehicle_id?: string | null;
  accepted_at?: string | null;
  arrived_at?: string | null;
  picked_up_at?: string | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  distance_km?: number | null;
  payment_method?: string | null;
  rider_id?: string | null;
  customer_user_id?: string | null;
  rider_name?: string | null;
  rider_phone?: string | null;
  country_code?: string | null;
  city?: string | null;
};

type ManeuverInfo = {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  road: string;
  distance: string;
  laneText: string;
  laneIcons?: (keyof typeof MaterialCommunityIcons.glyphMap)[];
  nextRoadName?: string | null;
};

type SignedUrlMap = Record<string, string>;

function regionToZoom(region?: Region | null) {
  if (!region?.longitudeDelta || !Number.isFinite(region.longitudeDelta)) {
    return 16;
  }
  return Math.max(3, Math.min(21, Math.log2(360 / region.longitudeDelta)));
}

function makeRegion(point: Point | null): Region {
  const safePoint = point || {
    latitude: 24.1477,
    longitude: 120.6736,
  };

  return {
    latitude: safePoint.latitude,
    longitude: safePoint.longitude,
    latitudeDelta: 0.012,
    longitudeDelta: 0.012,
  };
}

function cleanPath(path?: string | null) {
  if (!path) return "";
  let finalPath = String(path).trim();
  if (finalPath.startsWith("http://") || finalPath.startsWith("https://")) {
    const signedMarker = `/storage/v1/object/sign/${BUCKET}/`;
    const publicMarker = `/storage/v1/object/public/${BUCKET}/`;
    if (finalPath.includes(signedMarker)) {
      finalPath = finalPath.split(signedMarker)[1]?.split("?")[0] || "";
    } else if (finalPath.includes(publicMarker)) {
      finalPath = finalPath.split(publicMarker)[1]?.split("?")[0] || "";
    } else {
      return finalPath;
    }
  }
  if (finalPath.startsWith(`${BUCKET}/`))
    finalPath = finalPath.replace(`${BUCKET}/`, "");
  return decodeURIComponent(finalPath);
}

async function getSignedUrl(path?: string | null) {
  const finalPath = cleanPath(path);
  if (!finalPath) return "";
  if (finalPath.startsWith("http://") || finalPath.startsWith("https://"))
    return finalPath;
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(finalPath, 60 * 30);
  if (error) return "";
  return data?.signedUrl || "";
}

function getPoint(lat?: number | null, lng?: number | null): Point | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null;
  return { latitude: lat, longitude: lng };
}

function getPickupPoint(request?: any | null) {
  return (
    getPoint(request?.pickup_lat, request?.pickup_lng) ||
    getPoint(request?.pickupLocation?.latitude, request?.pickupLocation?.longitude)
  );
}
function getDropoffPoint(request?: any | null) {
  return (
    getPoint(request?.dropoff_lat, request?.dropoff_lng) ||
    getPoint(request?.dropoffLocation?.latitude, request?.dropoffLocation?.longitude)
  );
}

function isRideRequestRow(value: RideRequestRow | RideTrip | null | undefined): value is RideRequestRow {
  return !!value && ("pickup_address" in value || "dropoff_address" in value);
}

function getRideAddress(
  value: RideRequestRow | RideTrip | null | undefined,
  kind: "pickup" | "dropoff",
): string {
  if (!value) return "";
  if (isRideRequestRow(value)) {
    return kind === "pickup"
      ? value.pickup_address || ""
      : value.dropoff_address || "";
  }
  // RideTrip intentionally stores lifecycle data only. Addresses live on the request row.
  return "";
}

function money(value?: number | null, currency?: string | null) {
  if (value === null || value === undefined) return "--";
  const code = String(currency || "")
    .trim()
    .toUpperCase();
  return code
    ? `${code} ${Math.round(Number(value)).toLocaleString()}`
    : Math.round(Number(value)).toLocaleString();
}

function formatDate(value?: string | null) {
  if (!value) return "No date";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "No date";
  return d.toLocaleDateString();
}

function formatKm(km?: number | null) {
  if (km === null || km === undefined || !Number.isFinite(km)) return "--";
  if (km < 1) return `${Math.max(1, Math.round(km * 1000))} m`;
  return `${km.toFixed(1)} km`;
}

function etaFromKm(km?: number | null) {
  if (km === null || km === undefined || !Number.isFinite(km)) return "--";
  const minutes = Math.max(1, Math.round((km / 30) * 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}

function formatMeters(value?: number | null) {
  const meters = Number(value || 0);
  if (!Number.isFinite(meters) || meters <= 0) return "--";
  if (meters < 1000) return `${Math.max(5, Math.round(meters / 5) * 5)} m`;
  const km = meters / 1000;
  return `${km.toFixed(km < 10 ? 1 : 0)} km`;
}

function statusColor(status?: string | null) {
  const s = String(status || "pending").toLowerCase();
  if (s === "approved" || s === "active") return "#bbf7d0";
  if (s === "rejected" || s === "suspended") return "#fecaca";
  return "#fde68a";
}

function statusBg(status?: string | null) {
  const s = String(status || "pending").toLowerCase();
  if (s === "approved" || s === "active") return "rgba(22,163,74,0.22)";
  if (s === "rejected" || s === "suspended") return "rgba(220,38,38,0.22)";
  return "rgba(245,158,11,0.22)";
}

function vehicleIsApproved(vehicle?: VehicleRow | null) {
  return (
    vehicle?.vehicle_verification_status === "approved" ||
    vehicle?.is_active === true
  );
}

function normalizeNavigationIcon(value?: string | null): keyof typeof MaterialCommunityIcons.glyphMap {
  const safeValue = String(value || "arrow-up-bold");
  return (safeValue.startsWith("shield:") ? "arrow-up-bold" : safeValue) as keyof typeof MaterialCommunityIcons.glyphMap;
}

function isRecommendedLaneIcon(value?: string | null) {
  const icon = String(value || "").toLowerCase();
  return !!icon && icon !== "minus" && icon !== "arrow-up-thin";
}

function isOpenRequest(status?: string | null) {
  return normalizeRidePhase(status) === "searching";
}

function normalizeScope(value?: string | null) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+(city|county|district)$/i, "");
}

function normalizeCountryScope(value?: string | null) {
  const clean = String(value || "").trim().toLowerCase();
  if (!clean) return "";

  const compact = clean.replace(/[^a-z]/g, "");
  const aliases: Record<string, string> = {
    tw: "TW",
    twn: "TW",
    taiwan: "TW",
    taiwanprovinceofchina: "TW",
    us: "US",
    usa: "US",
    unitedstates: "US",
    unitedstatesofamerica: "US",
    uk: "GB",
    gb: "GB",
    gbr: "GB",
    unitedkingdom: "GB",
  };

  return aliases[compact] || clean.toUpperCase();
}

function requestMatchesProviderScope(request: RideRequestRow, provider?: ProviderProfile | null) {
  if (!provider) return false;

  const providerCountry = normalizeCountryScope(provider.country_code);
  const requestCountry = normalizeCountryScope(request.country_code);
  if (providerCountry && requestCountry && providerCountry !== requestCountry) return false;

  const providerCity = normalizeScope(provider.city || provider.service_area);
  const requestCity = normalizeScope(request.city);
  if (
    requestCity &&
    providerCity &&
    requestCity !== providerCity &&
    !requestCity.includes(providerCity) &&
    !providerCity.includes(requestCity)
  ) {
    // Reverse geocoding often stores district/neighborhood on requests while
    // driver profiles store the municipality. Distance remains the hard guard.
    return true;
  }

  return true;
}

function requestAgeMinutes(request: RideRequestRow) {
  const raw = request.created_at || request.updated_at;
  if (!raw) return 0;
  const time = new Date(raw).getTime();
  if (!Number.isFinite(time)) return 0;
  return (Date.now() - time) / 60000;
}

function isFreshOpenRequest(request: RideRequestRow) {
  if (!isOpenRequest(request.status)) return false;
  if (request.accepted_provider_id || request.provider_id || request.driver_id) {
    return false;
  }
  return requestAgeMinutes(request) <= REQUEST_VISIBLE_MINUTES;
}

function shouldKeepIncomingRequest(request: RideRequestRow) {
  return isFreshOpenRequest(request) && !request.accepted_provider_id && !request.provider_id && !request.driver_id;
}

function devWarn(...args: any[]) {
  if (isDev) console.warn(...args);
}

function getReadableErrorMessage(error: any, fallback: string) {
  const message =
    error?.message ||
    error?.error_description ||
    error?.details ||
    error?.hint ||
    "";

  if (typeof message === "string" && message.trim()) {
    return message.trim();
  }

  const status = Number(error?.status || error?.statusCode || 0);
  if (Number.isFinite(status) && status >= 400) {
    return `Server returned ${status}. Please try again in a moment.`;
  }

  return fallback;
}

async function getCurrentDriverPoint() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted)
    throw new Error("Please allow location access to go online.");
  const current = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.High,
  });
  return {
    point: {
      latitude: current.coords.latitude,
      longitude: current.coords.longitude,
    },
    heading: current.coords.heading || 0,
    speed: current.coords.speed || 0,
    accuracy: current.coords.accuracy || null,
  };
}

function getLiveLocationRequestId(item: any): string | null {
  if (!item) return null;
  if (typeof item.request_id === "string" && item.request_id) return item.request_id;
  if (typeof item.requestId === "string" && item.requestId) return item.requestId;
  if (typeof item.id === "string" && item.id) return item.id;
  return null;
}

function getRideItemUpdatedAt(item: any): string | null {
  return (
    item?.updated_at ||
    item?.created_at ||
    item?.lastUpdatedAt ||
    item?.startedAt ||
    null
  );
}

function getRideItemProviderId(item: any): string | null {
  return (
    item?.provider_id ||
    item?.driver_id ||
    item?.accepted_provider_id ||
    item?.providerId ||
    null
  );
}

function rideItemBelongsToProvider(item: any, providerId?: string | null) {
  if (!item || !providerId) return false;
  return getRideItemProviderId(item) === providerId;
}

function isStaleActiveRideItem(item: any) {
  if (!item || !isActiveTripStatus(item.status)) return false;
  const rawDate = getRideItemUpdatedAt(item);
  if (!rawDate) return false;
  const time = new Date(rawDate).getTime();
  if (!Number.isFinite(time)) return false;
  return Date.now() - time > ACTIVE_TRIP_STALE_MS;
}

function isUsableActiveRideItem(item: any, providerId?: string | null) {
  return (
    !!item &&
    isActiveTripStatus(item.status) &&
    rideItemBelongsToProvider(item, providerId) &&
    !isStaleActiveRideItem(item)
  );
}

async function validateRequestId(requestId?: string | null) {
  if (!requestId) return null;

  const { data, error } = await supabase
    .from("berries_ride_requests")
    .select("id")
    .eq("id", requestId)
    .maybeSingle();

  if (error) {
    devWarn("[Provider] Could not validate request_id:", requestId, error.message || error);
    return null;
  }

  if (!data?.id) {
    devWarn("[Provider] request_id is not valid, dropping it from live location payload:", requestId);
  }

  return data?.id || null;
}

async function insertWithRetry(
  table: string,
  payload: any,
  maxRetries: number = 3,
): Promise<{ data: any | null; error: any | null }> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const { data, error } = await supabase
        .from(table)
        .insert(payload);

      if (error) {
        const invalidRequestFk =
          error.code === "23503" &&
          table === "transport_live_locations" &&
          payload?.request_id;

        if (invalidRequestFk) {
          devWarn("[Provider] Invalid request_id on live location insert:", payload.request_id);
          const safePayload = { ...payload };
          delete safePayload.request_id;

          const { error: safeError } = await supabase.from("transport_live_locations").insert(safePayload);
          if (!safeError) {
            return { data: null, error: null };
          }

          devWarn("[Provider] Retry insert without request_id failed:", safeError);
        }

        devWarn(`[Attempt ${attempt}/${maxRetries}] Insert error:`, error);
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
          continue;
        }
        return { data: null, error };
      }

      return { data, error: null };
    } catch (catchError) {
      devWarn(`[Attempt ${attempt}/${maxRetries}] Connection error:`, catchError);
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      }
    }
  }
  return { data: null, error: "All retry attempts failed" };
}

async function updateWithRetry(
  table: string,
  payload: any,
  filterKey: string,
  filterId: string,
  maxRetries: number = 3
) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const { data, error } = await supabase
        .from(table)
        .update(payload)
        .eq(filterKey, filterId);

      if (error) {
        devWarn(`[Attempt ${attempt}/${maxRetries}] Update error:`, error);
        if (attempt < maxRetries) {
          await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
          continue;
        }
        return { error };
      }

      return { data, error: null };
    } catch (error) {
      devWarn(`[Attempt ${attempt}/${maxRetries}] Connection error:`, error);
      if (attempt < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }
  }
  return { error: "All retry attempts failed" };
}

async function saveProviderLiveLocation(
  providerId: string,
  point: Point,
  heading?: number | null,
  speed?: number | null,
  requestId?: string | null,
  accuracy?: number | null,
) {
  try {
    if (!Number.isFinite(point.latitude) || !Number.isFinite(point.longitude)) {
      devWarn("[Provider] Skipping invalid live location:", point);
      return;
    }

    const safeRequestId = await validateRequestId(requestId || null);
    const payload = {
      provider_id: providerId,
      driver_id: providerId,
      request_id: safeRequestId,
      latitude: point.latitude,
      longitude: point.longitude,
      lat: point.latitude,
      lng: point.longitude,
      heading: heading || 0,
      speed: speed || 0,
      accuracy: accuracy || null,
      updated_at: new Date().toISOString(),
    };

    // Try upsert first
    const { error } = await supabase
      .from("transport_live_locations")
      .upsert(payload, { 
        onConflict: "provider_id,request_id",
        ignoreDuplicates: false 
      });

    if (error) {
      // If upsert fails, check if record exists
      const { data: existing } = await supabase
        .from("transport_live_locations")
        .select("id")
        .eq("provider_id", providerId)
        .eq("request_id", requestId || null)
        .maybeSingle();

      if (existing?.id) {
        // Record exists - UPDATE it with retry
        const updatePayload = {
          latitude: point.latitude,
          longitude: point.longitude,
          lat: point.latitude,
          lng: point.longitude,
          heading: heading || 0,
          speed: speed || 0,
          accuracy: accuracy || null,
          updated_at: new Date().toISOString(),
        };

        const { error: updateError } = await updateWithRetry(
          "transport_live_locations",
          updatePayload,
          "id",
          existing.id,
          3
        );

        if (updateError) {
          devWarn("Update failed after all retries:", updateError);
        }
      } else {
        // Record doesn't exist - INSERT it with retry
        const { error: insertError } = await insertWithRetry(
          "transport_live_locations",
          payload,
          3
        );

        if (insertError) {
          devWarn("Insert failed after all retries:", insertError);
        }
      }
    }
  } catch (error) {
    devWarn("Save location error:", error);
  }
}

function normalizeHeadingValue(value?: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return ((value % 360) + 360) % 360;
}

function headingDelta(from: number, to: number) {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

function smoothHeadingValue(previous: number, next: number, factor = 0.24) {
  const from = normalizeHeadingValue(previous);
  const to = normalizeHeadingValue(next);
  return normalizeHeadingValue(from + headingDelta(from, to) * factor);
}
function routeKey(point: Point | null | undefined): string {
  if (!point) return "";
  return `${point.latitude.toFixed(6)},${point.longitude.toFixed(6)}`;
}

function pointDistanceMeters(a: Point, b: Point) {
  const earth = 6371000;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return earth * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

function bearingBetweenPoints(a: Point, b: Point) {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return normalizeHeadingValue((Math.atan2(y, x) * 180) / Math.PI);
}


function destinationPoint(
  origin: Point,
  bearingDegrees: number,
  distanceMetersValue: number,
): Point {
  const earthRadiusMeters = 6371000;
  const angularDistance = distanceMetersValue / earthRadiusMeters;
  const bearingRadians = (bearingDegrees * Math.PI) / 180;
  const latitude1 = (origin.latitude * Math.PI) / 180;
  const longitude1 = (origin.longitude * Math.PI) / 180;

  const latitude2 = Math.asin(
    Math.sin(latitude1) * Math.cos(angularDistance) +
      Math.cos(latitude1) * Math.sin(angularDistance) * Math.cos(bearingRadians),
  );
  const longitude2 = longitude1 + Math.atan2(
    Math.sin(bearingRadians) * Math.sin(angularDistance) * Math.cos(latitude1),
    Math.cos(angularDistance) - Math.sin(latitude1) * Math.sin(latitude2),
  );

  return {
    latitude: (latitude2 * 180) / Math.PI,
    longitude: (longitude2 * 180) / Math.PI,
  };
}

function maneuverArrowHead(
  coordinates: Point[],
  wingLengthMeters = 13,
): { left: Point[]; right: Point[] } | null {
  if (coordinates.length < 2) return null;
  const tip = coordinates[coordinates.length - 1];
  let previousIndex = coordinates.length - 2;
  while (previousIndex > 0 && pointDistanceMeters(coordinates[previousIndex], tip) < 4) {
    previousIndex -= 1;
  }
  const travelHeading = bearingBetweenPoints(coordinates[previousIndex], tip);
  return {
    left: [destinationPoint(tip, travelHeading + 145, wingLengthMeters), tip],
    right: [destinationPoint(tip, travelHeading - 145, wingLengthMeters), tip],
  };
}

function projectPointToSegmentKm(point: Point, start: Point, end: Point) {
  const latScale = 111320;
  const lngScale = 111320 * Math.cos((point.latitude * Math.PI) / 180);
  const px = point.longitude * lngScale;
  const py = point.latitude * latScale;
  const ax = start.longitude * lngScale;
  const ay = start.latitude * latScale;
  const bx = end.longitude * lngScale;
  const by = end.latitude * latScale;
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSq = dx * dx + dy * dy;
  if (!lengthSq) return distanceKm(point, start);
  const t = Math.max(
    0,
    Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq),
  );
  const projected: Point = {
    latitude: (ay + t * dy) / latScale,
    longitude: (ax + t * dx) / lngScale,
  };
  return distanceKm(point, projected);
}

// --- ENTERPRISE: Ride Request Handler (Pure React Native Vibration + Countdown) ---
// 100% build-safe. No external dependencies. Zero native code.

class RideRequestHandler {
  private countdownTimer: ReturnType<typeof setTimeout> | null = null;
  private expirySeconds: number;
  private onExpire: (() => void) | null = null;

  constructor(expirySeconds = REQUEST_EXPIRY_SECONDS) {
    this.expirySeconds = expirySeconds;
  }

  // Pure React Native Vibration
  notify() {
    try {
      // 3 strong vibration bursts
      Vibration.vibrate([300, 100, 300, 100, 300]);
    } catch (error) {
      devWarn("[RideRequestHandler] Vibration failed:", error);
    }
  }

  startCountdown(onTick: (seconds: number) => void, onExpire: () => void) {
    this.stopCountdown();
    this.onExpire = onExpire;
    let seconds = this.expirySeconds;
    
    onTick(seconds);
    
    this.countdownTimer = setInterval(() => {
      seconds -= 1;
      onTick(seconds);

      if (seconds <= 0) {
        this.stopCountdown();
        if (this.onExpire) {
          this.onExpire();
        }
      }
    }, 1000);
  }

  stopCountdown() {
    if (this.countdownTimer) {
      clearInterval(this.countdownTimer);
      this.countdownTimer = null;
    }
  }

  cleanup() {
    this.stopCountdown();
  }
}

// --- MAIN COMPONENT ---

export default function RideProviderDashboard() {
  const readableGpsSpeed = useCallback((
    locationSpeed?: number | null,
    previous?: { point: Point; timestamp: number } | null,
    point?: Point | null,
    timestamp?: number,
  ) => {
    if (
      typeof locationSpeed === "number" &&
      Number.isFinite(locationSpeed) &&
      locationSpeed > 0
    ) {
      return locationSpeed;
    }

    if (!previous || !point || !timestamp || timestamp <= previous.timestamp)
      return 0;

    const seconds = (timestamp - previous.timestamp) / 1000;
    if (seconds <= 0) return 0;

    const meters = distanceKm(previous.point, point) * 1000;
    const derived = meters / seconds;

    if (!Number.isFinite(derived) || derived < 0) return 0;
    return Math.min(45, derived);
  }, []);

  // --- ENTERPRISE: Kalman Filter Instances ---
  const latFilterRef = useRef(new KalmanFilter(0.05, 0.5));
  const lngFilterRef = useRef(new KalmanFilter(0.05, 0.5));

  // --- ENTERPRISE: Dead Reckoning Engine ---
  const deadReckoningRef = useRef(new DeadReckoningEngine());

  // --- ENTERPRISE: Ride Request Handler ---
  const requestHandlerRef = useRef<RideRequestHandler | null>(null);

  const locationWatcherRef = useRef<Location.LocationSubscription | null>(null);
  const locationWatchRequestIdRef = useRef<string | null>(null);
  const initialLoadStartedRef = useRef(false);
  const initialFocusDoneRef = useRef(false);
  const providerRef = useRef<ProviderProfile | null>(null);
  const driverPointRef = useRef<Point | null>(null);
  const lastVisibleDriverPointRef = useRef<Point | null>(null);
  const targetPointRef = useRef<Point | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);
  const activeTripRef = useRef<any>(null);
  const declinedRequestIdsRef = useRef<Record<string, boolean>>({});
  const notifiedRequestIdsRef = useRef<Record<string, boolean>>({});
  const dashboardY = useRef(new Animated.Value(0)).current;
  const dashboardOpacity = useRef(new Animated.Value(1)).current;
  const dashboardOpenRef = useRef(true);
  const followDriverRef = useRef(true);
  // ✅ FIX: Use BerriesLiveNavigationSession to wrap the engine with reroute cooldowns,
  // microtask batching, and proper state synchronization.
  const liveSessionRef = useRef(new BerriesLiveNavigationSession());
  const navigationEngineRef = useRef(liveSessionRef.current.getEngine());
  const voiceAssistantRef = useRef(
    new BerriesVoiceAssistant({ enabled: true, rate: 0.98, language: "en-US" }),
  );
  const cameraDirectorRef = useRef(new BerriesCameraDirector());
  const layerManagerRef = useRef(new BerriesMapLayerManager());
  const motionEngineRef = useRef(navigationEngineRef.current.motion);
  const signEngineRef = useRef(navigationEngineRef.current.sign);
  const navigationControlsEngineRef = useRef(navigationEngineRef.current.controls);
  const carAnchorEngineRef = useRef(navigationEngineRef.current.carAnchor);
  const routeRendererRef = useRef(navigationEngineRef.current.routeRenderer);
  const navigationRouteRef = useRef<any>(null);
  const navigationSnapshotRef = useRef<any>(null);
  const navigationStartedRef = useRef(false);
  const routeBuildLockRef = useRef(false);
  const routeBuildGenerationRef = useRef(0);
  const navigationCameraRef = useRef<typeof navigationCamera | null>(null);
  const fitCameraToPointsRef = useRef<typeof fitCameraToPoints | null>(null);
  const currentNavigationTargetRef = useRef<string | null>(null);
  const lastRerouteAtRef = useRef(0);
  const statusLockRef = useRef(false);
  const _panResumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cameraWatchdogTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastCameraFollowAtRef = useRef(0);
  const cameraAnimationUntilRef = useRef(0);
  const lastCameraFollowPointRef = useRef<Point | null>(null);
  const lastCameraFollowHeadingRef = useRef(0);
  const rawDriverPointRef = useRef<Point | null>(null);
  const lastGpsSampleRef = useRef<{ point: Point; timestamp: number } | null>(
    null,
  );
  const smoothedDriverPointRef = useRef<Point | null>(null);
  const smoothedHeadingRef = useRef(0);
  const smoothedSpeedRef = useRef(0);

  const mapRef = useRef<MapView | null>(null);
  const [mapLayers, setMapLayers] = useState<BerriesMapRenderPackage>(
    layerManagerRef.current.getRenderPackage(),
  );
  const lastLayerPackageKeyRef = useRef("");

  // --- ENTERPRISE: Batch Location Updates ---
  const locationBatchRef = useRef<{
    point: Point;
    heading: number;
    speed: number;
    accuracy: number | null;
    timestamp: number;
  } | null>(null);
  const batchTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const locationProcessingRef = useRef(false);

  // --- ENTERPRISE: Zustand Store Hook ---
  const {
    status: rideStatus,
    currentTrip: storeTrip,
    incomingRequests: storeRequests,
    isOnline: storeIsOnline,
    isNavigating: storeIsNavigating,
    setStatus: setRideStatus,
    setOnline: setRideOnline,
    setNavigating: setRideNavigating,
    addIncomingRequest: addRideRequest,
    removeIncomingRequest: removeRideRequest,
    clearIncomingRequests: clearRideRequests,
    setActiveRequestId: setRideActiveRequestId,
    rollback: rollbackRideState,
    clearFinishedTrip: clearFinishedRideStore,
  } = useRideStore();

  // --- ENTERPRISE: Driver Earnings (Live Update) ---
  const [driverEarnings, setDriverEarnings] = useState({
    total: 0,
    today: 0,
    week: 0,
    month: 0,
    currency: "TWD",
    lastUpdated: new Date().toISOString(),
  });

  const [dashboardOpen, setDashboardOpen] = useState(true);
  const [dashboardMounted, setDashboardMounted] = useState(true);
  const [tab, setTab] = useState<TabKey>("home");
  const [loading, setLoading] = useState(false);
  const [gpsWaitExpired, setGpsWaitExpired] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savingOnline, setSavingOnline] = useState(false);
  const [acceptingId, setAcceptingId] = useState("");
  const [statusSaving, setStatusSaving] = useState("");
  const [gpsReady, setGpsReady] = useState(true);
  const [requestCountdown, setRequestCountdown] = useState<number | null>(null);

  const [provider, setProvider] = useState<ProviderProfile | null>(null);
  const [wallet, setWallet] = useState<DriverWalletRow | null>(null);
  const [providerDebt, setProviderDebt] =
    useState<BerriesProviderDebtStatus | null>(null);
  const [verification, setVerification] =
    useState<DriverVerificationRow | null>(null);
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  
  // Local state for requests and trips (synced with store)
  const [localRequests, setLocalRequests] = useState<RideRequestRow[]>([]);
  const [localTrips, setLocalTrips] = useState<RideRequestRow[]>([]);
  const localRequestsRef = useRef<RideRequestRow[]>([]);

  const [navigationStarted, setNavigationStarted] = useState(false);
  const [navigationRoute, setNavigationRoute] = useState<any>(null);
  const [navigationSnapshot, setNavigationSnapshot] = useState<any>(null);
  const [driverVoiceEnabled, setDriverVoiceEnabled] = useState(true);
  const [routeChoices, setRouteChoices] = useState<any[]>([]);
  const [pendingNavigationRoute, setPendingNavigationRoute] = useState<any>(null);
  const [pendingNavigationDestinationName, setPendingNavigationDestinationName] = useState<string | null>(null);
  const [routeChoiceLoading, setRouteChoiceLoading] = useState(false);
  const [mapZoom, setMapZoom] = useState(16);
  const [routePulse, setRoutePulse] = useState(false);
  const [followingDriver, setFollowingDriver] = useState(true);
  const [cameraControl, setCameraControl] = useState<any>(null);
  const [navigationControls, setNavigationControls] = useState<any>(
    navigationControlsEngineRef.current.getState(),
  );
  const [carAnchor, setCarAnchor] = useState<any>(null);
  const carAnchorRef = useRef<any>(null);

  const [signedUrls, setSignedUrls] = useState<SignedUrlMap>({});
  const [driverPoint, setDriverPoint] = useState<Point | null>(null);
  // Native MapView location events are the same source used by the blue GPS dot.
  // Keep this source independent from trip/session cleanup so completing a ride
  // can never remove the driver's visible GPS/car marker.
  const [nativeMapGpsPoint, setNativeMapGpsPoint] = useState<Point | null>(null);
  const [nativeMapGpsHeading, setNativeMapGpsHeading] = useState<number | null>(null);
  const [driverCarRenderEpoch, setDriverCarRenderEpoch] = useState(0);
  // Incremented after a completed-trip confirmation to fully remount MapView
  // and create a clean dashboard GPS/car session.
  const [dashboardSessionEpoch, setDashboardSessionEpoch] = useState(0);
  const nativeMapGpsPointRef = useRef<Point | null>(null);
  const nativeMapGpsHeadingRef = useRef<number | null>(null);
  const nativeLocationRenderAtRef = useRef(0);

  // The visible car is pinned to the native blue-dot coordinate first. The
  // application GPS watcher remains only as a fallback when the native map has
  // not emitted its first location event yet.
  const driverMarkerPoint: Point | null =
    nativeMapGpsPoint || driverPoint || driverPointRef.current || lastVisibleDriverPointRef.current || null;

  const [driverHeading, setDriverHeading] = useState(0);
  const [completionOpen, setCompletionOpen] = useState(false);
  const completionOpenRef = useRef(false);
  const completionRequestIdRef = useRef<string | null>(null);
  const [completedTrip, setCompletedTrip] = useState<RideRequestRow | null>(
    null,
  );
  const [confirmingPayment, setConfirmingPayment] = useState(false);

  const { height: SCREEN_HEIGHT } = Dimensions.get("window");

  useEffect(() => {
    providerRef.current = provider;
  }, [provider]);
  useEffect(() => {
    driverPointRef.current = driverPoint;
    if (driverPoint) lastVisibleDriverPointRef.current = driverPoint;
  }, [driverPoint]);
  useEffect(() => {
    completionOpenRef.current = completionOpen;
  }, [completionOpen]);
  useEffect(() => {
    localRequestsRef.current = localRequests;
  }, [localRequests]);

  useEffect(() => {
    const manager = layerManagerRef.current;
    manager.registerLayer({
      id: "driver-route",
      owner: "driver-dashboard",
      kind: "route",
      priority: 20,
    });
    manager.registerLayer({
      id: "driver-trip-pins",
      owner: "driver-dashboard",
      kind: "pickup",
      priority: 40,
    });
    manager.registerLayer({
      id: "driver-maneuver-arrows",
      owner: "driver-dashboard",
      kind: "custom",
      priority: 60,
    });
    manager.registerLayer({
      id: "driver-car",
      owner: "driver-dashboard",
      kind: "driver",
      priority: 70,
    });
    const unsubscribe = manager.subscribe((nextPackage) => {
      const key = mapRenderPackageKey(nextPackage);
      if (lastLayerPackageKeyRef.current === key) return;
      lastLayerPackageKeyRef.current = key;
      setMapLayers(nextPackage);
    });
    return () => {
      unsubscribe();
      manager.removeByOwner("driver-dashboard");
    };
  }, []);
  useEffect(() => {
    navigationSnapshotRef.current = navigationSnapshot;
  }, [navigationSnapshot]);
  useEffect(() => {
    return () => {
      voiceAssistantRef.current.stop();
    };
  }, []);
  useEffect(() => {
    const assistant = voiceAssistantRef.current;
    assistant.setEnabled(driverVoiceEnabled);
    if (!driverVoiceEnabled) return;
    if (navigationStarted && navigationSnapshot?.isNavigating) {
      assistant.processSnapshot(navigationSnapshot);
    }
  }, [driverVoiceEnabled, navigationStarted, navigationSnapshot]);
  useEffect(() => {
    carAnchorRef.current = carAnchor;
  }, [carAnchor]);

  // ✅ FIX #5: Subscribe to live session state for proper synchronization
  useEffect(() => {
    const session = liveSessionRef.current;
    const unsubscribe = session.subscribe((sessionState) => {
      if (sessionState.snapshot && navigationStartedRef.current) {
        setNavigationSnapshot(sessionState.snapshot);
      }
      if (sessionState.phase === 'rerouting') {
        setRoutePulse(true);
      } else if (sessionState.phase === 'navigating') {
        setRoutePulse(false);
        followDriverRef.current = true;
        setFollowingDriver(true);
      }
      if (sessionState.route) {
        navigationRouteRef.current = sessionState.route;
        setNavigationRoute(sessionState.route);
      }
    });
    return () => unsubscribe();
  }, []);

  function mapRenderPackageKey(renderPackage: BerriesMapRenderPackage) {
    return JSON.stringify({
      layers: renderPackage.visibleLayerIds,
      exclusive: renderPackage.exclusiveLayerId,
      markers: renderPackage.markers.map((marker) => [
        marker.id,
        marker.kind,
        marker.coordinate?.latitude,
        marker.coordinate?.longitude,
        marker.heading,
        (marker as any).isNavigating,
        marker.visible,
      ]),
      polylines: renderPackage.polylines.map((line) => [
        line.id,
        line.kind,
        line.coordinates.length,
        line.coordinates[0]?.latitude,
        line.coordinates[0]?.longitude,
        line.coordinates[line.coordinates.length - 1]?.latitude,
        line.coordinates[line.coordinates.length - 1]?.longitude,
        line.strokeWidth,
        line.strokeColor,
        JSON.stringify(line.lineDashPattern || []),
      ]),
      polygons: renderPackage.polygons.map((polygon) => [
        polygon.id,
        polygon.coordinates.length,
        polygon.visible,
      ]),
    });
  }

  const debtAmount = Number(
    providerDebt?.debt_balance ?? wallet?.debt_balance ?? 0,
  );
  const debtDate = providerDebt?.blocked_at
    ? new Date(providerDebt.blocked_at)
    : wallet?.created_at
      ? new Date(wallet.created_at)
      : null;
  const daysInDebt =
    debtDate && Number.isFinite(debtDate.getTime())
      ? Math.max(
          0,
          Math.floor((Date.now() - debtDate.getTime()) / (1000 * 60 * 60 * 24)),
        )
      : 0;
  const debtStage = String(providerDebt?.block_stage || "none");
  const requestBlocked =
    debtAmount > 0 &&
    (debtStage === "request_blocked" ||
      debtStage === "dashboard_blocked" ||
      debtStage === "removed_as_provider" ||
      providerDebt?.is_blocked === true ||
      wallet?.is_blocked === true);
  const dashboardBlocked =
    debtAmount > 0 &&
    (debtStage === "dashboard_blocked" || debtStage === "removed_as_provider");
  const providerRemovedByDebt =
    debtAmount > 0 && debtStage === "removed_as_provider";
  const providerAccessBlocked =
    requestBlocked || dashboardBlocked || providerRemovedByDebt;

  const openDebtWallet = useCallback(() => {
    if (!provider?.id) {
      router.push(
        "/company-stack/berries-services/provider-debt-payment" as any,
      );
      return;
    }
    router.push({
      pathname: "/company-stack/berries-services/provider-debt-payment" as any,
      params: {
        providerId: provider.id,
        serviceType: "ride",
      },
    });
  }, [provider?.id]);

  const activeVehicle = useMemo(
    () => vehicles.find((v) => v.is_active) || vehicles[0] || null,
    [vehicles],
  );

  // --- ENTERPRISE: Trip Service Initialization ---
  const tripService = useMemo(() => {
    if (provider?.id && activeVehicle?.id) {
      return getTripService(provider.id, activeVehicle.id);
    }
    return null;
  }, [provider?.id, activeVehicle?.id]);

  const approved =
    provider?.verification_status === "approved" &&
    provider?.can_receive_jobs === true;
  const readyToWork = approved && vehicleIsApproved(activeVehicle);

  const resolvedActiveTrip = useMemo(() => {
    const activeLocalTrip =
      localTrips
        .filter((trip) => isUsableActiveRideItem(trip, provider?.id))
        .sort((a, b) => {
          const bTime = new Date(getRideItemUpdatedAt(b) || 0).getTime();
          const aTime = new Date(getRideItemUpdatedAt(a) || 0).getTime();
          return bTime - aTime;
        })[0] || null;

    // Prefer the canonical TripService/store trip. The public request row keeps
    // `picked_up` while the trip itself is already `driver_to_dropoff`; choosing
    // the request row here made the Complete button send picked_up -> completed.
    if (isUsableActiveRideItem(storeTrip, provider?.id)) return storeTrip;
    if (activeLocalTrip) return activeLocalTrip;

    return null;
  }, [storeTrip, localTrips, provider?.id]);
  const activeTrip = resolvedActiveTrip;
  const activeTripRequestId = useMemo(
    () => getLiveLocationRequestId(activeTrip),
    [activeTrip],
  );

  useEffect(() => {
    activeTripRef.current = activeTrip;
  }, [activeTrip]);

  useEffect(() => {
    if (!storeTrip || !provider?.id) return;
    if (isUsableActiveRideItem(storeTrip, provider.id)) return;

    clearFinishedRideStore();
    activeRequestIdRef.current = null;
    cleanupFinishedNavigation();
  }, [
    storeTrip?.id,
    storeTrip?.status,
    (storeTrip as any)?.lastUpdatedAt,
    provider?.id,
    clearFinishedRideStore,
  ]);

  useEffect(() => {
    if (!tripService || !provider?.id || !activeVehicle?.id) return;

    tripService.initialize(provider.id, activeVehicle.id);

    if (!activeTripRequestId) return;

    let cancelled = false;
    (async () => {
      const hydrated = await tripService.ensureActiveTripFromRequest(activeTripRequestId);
      if (!cancelled && hydrated) {
        setRideActiveRequestId(hydrated.requestId || activeTripRequestId);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tripService, provider?.id, activeVehicle?.id, activeTripRequestId, activeTrip?.status]);

  const mapRequest =
    activeTrip || (providerAccessBlocked ? null : localRequests[0]) || null;
  const pickupPoint = useMemo(() => getPickupPoint(mapRequest), [mapRequest]);
  const dropoffPoint = useMemo(() => getDropoffPoint(mapRequest), [mapRequest]);

  const targetPoint = useMemo(() => {
    if (!activeTrip) return pickupPoint;
    return isPassengerPickedUpStatus(activeTrip.status) ? dropoffPoint : pickupPoint;
  }, [activeTrip, pickupPoint, dropoffPoint]);

  useEffect(() => {
    targetPointRef.current = targetPoint;
  }, [targetPoint]);

  const distanceToTarget = useMemo(() => {
    const point = carAnchor?.navigationPosition || driverPoint;
    if (!point || !targetPoint) return null;
    return distanceKm(point, targetPoint);
  }, [carAnchor?.navigationPosition, driverPoint, targetPoint]);

  const maneuverInfo = useMemo(() => {
  const fallbackPlaceName = isPassengerPickedUpStatus(activeTrip?.status)
    ? getRideAddress(activeTrip as RideRequestRow | RideTrip | null, "dropoff")
    : getRideAddress(activeTrip as RideRequestRow | RideTrip | null, "pickup");
    
  const sign = signEngineRef.current.getCurrentSign({
    snapshot: navigationSnapshot,
    route: navigationRoute,
    currentPoint: carAnchor?.navigationPosition || driverPoint,
    targetPoint,
    fallbackPlaceName,
    fallbackDistanceKm: distanceToTarget,
    heading: carAnchor?.heading ?? driverHeading,
  });
  return {
    sign: sign.kind,
    icon: normalizeNavigationIcon(sign.icon),
    title: sign.primaryText,
    road: sign.roadName,
    roadShield: sign.roadShield,
    distance: sign.distanceText,
    laneText: sign.laneText,
    laneIcons: (sign.laneIcons?.length ? sign.laneIcons : [sign.icon]).map(normalizeNavigationIcon),
    nextIcon: sign.nextIcon ? normalizeNavigationIcon(sign.nextIcon) : null,
    nextSign: sign.nextKind,
    nextInstruction: sign.nextText,
    nextDistance: sign.nextDistanceText,
    nextRoadName: sign.nextRoadName,
  };
}, [navigationSnapshot, navigationRoute, carAnchor?.navigationPosition, carAnchor?.heading, driverPoint, targetPoint, activeTrip, distanceToTarget, driverHeading]);

  const activeTripDistanceKm = useMemo(() => {
    if (!pickupPoint || !dropoffPoint) return null;
    return distanceKm(pickupPoint, dropoffPoint);
  }, [pickupPoint, dropoffPoint]);

  const tripRoute = useMemo(() => {
    if (navigationRoute?.provider === "fallback" || navigationRoute?.provider === "mock") return [];
    if (navigationRoute?.coords?.length > 1) return navigationRoute.coords;
    if (navigationRoute?.remainingCoords?.length > 1) return navigationRoute.remainingCoords;
    return [];
  }, [navigationRoute]);

  const renderedRoute = useMemo(() => {
    return routeRendererRef.current.renderRoute({
      route: navigationRoute,
      routeCoords: tripRoute,
      // The displayed route must begin at the same fixed point as the car: raw phone GPS.
      // Road matching may calculate progress but may never move the route origin ahead of the car.
      anchorPosition: driverPoint || driverMarkerPoint,
      zoom: mapZoom,
      trafficLevel: navigationRoute?.trafficLevel,
      showTraveledRoute: false,
    });
  }, [navigationRoute, tripRoute, carAnchor?.routeStartPosition, carAnchor?.markerPosition, driverMarkerPoint, driverPoint, mapZoom]);

  const splitRoute = useMemo(() => {
    if (navigationRoute?.provider === "fallback" || navigationRoute?.provider === "mock") {
      return {
        traveled: [],
        remaining: [],
        strokes: renderedRoute.strokes,
        colors: renderedRoute.colors,
      };
    }
    if (renderedRoute.remaining.length > 1) {
      return {
        traveled: renderedRoute.traveled,
        remaining: renderedRoute.remaining,
        strokes: renderedRoute.strokes,
        colors: renderedRoute.colors,
      };
    }
    return {
      traveled: [],
      remaining: tripRoute,
      strokes: renderedRoute.strokes,
      colors: renderedRoute.colors,
    };
  }, [navigationRoute?.provider, renderedRoute, tripRoute]);

  const activeTripStatus = normalizeRidePhase(activeTrip?.status);

  useEffect(() => {
    const manager = layerManagerRef.current;
    const routeMayRender =
      navigationStarted &&
      navigationStartedRef.current &&
      !!navigationRouteRef.current &&
      !isTerminalTripStatus(activeTripStatus);

    if (!routeMayRender) {
      manager.clearLayer("driver-route");
      manager.clearLayer("driver-maneuver-arrows");
      manager.setPolylines("driver-route", []);
      manager.setMarkers("driver-maneuver-arrows", []);
      setMapLayers(manager.getRenderPackage());
      return;
    }

    const remainingRoute = splitRoute.remaining;
    const smoothedRoute = smoothDisplayRoute(remainingRoute, 32, 8);
    // Visually join the route to the driver's exact GPS/car point. Never leave a gap
    // or begin the route from a road-snapped point ahead of the vehicle.
    const gpsOrigin = driverPointRef.current || driverMarkerPoint;
    const displayRoute = gpsOrigin && smoothedRoute.length
      ? [gpsOrigin, ...smoothedRoute.filter((point, index) =>
          index > 0 || distanceKm(gpsOrigin, point) > 0.003
        )]
      : smoothedRoute;
    const laneWidth = Math.max(Math.min(splitRoute.strokes.lane, 7), 5);
    const bodyWidth = laneWidth + 1;
    const edgeWidth = bodyWidth + 2;
    const glowWidth = edgeWidth + 4;
    const actionSegments = navigationStarted
      ? actionSegmentsForSnapshot(displayRoute, navigationSnapshot, 72, 58)
      : [];
    const yellowDash = routePulse ? [4, 18] : NAV_ROUTE_DASH;

    manager.setPolylines(
      "driver-route",
      displayRoute.length > 1
        ? [
            {
              id: "driver-route-shadow-outline",
              kind: "glow",
              coordinates: displayRoute,
              strokeWidth: glowWidth,
              strokeColor: DRIVER_ROUTE_COLORS.glow,
              zIndex: 18,
            },
            {
              id: "driver-route-white-border",
              kind: "glow",
              coordinates: displayRoute,
              strokeWidth: edgeWidth,
              strokeColor: DRIVER_ROUTE_COLORS.edge,
              zIndex: 19,
            },
            {
              id: "driver-route-glass-body",
              kind: "lane",
              coordinates: displayRoute,
              strokeWidth: bodyWidth,
              strokeColor: DRIVER_ROUTE_COLORS.body,
              zIndex: 20,
            },
            {
              id: "driver-route-yellow-dash",
              kind: "center",
              coordinates: displayRoute,
              strokeWidth: Math.max(laneWidth * 0.45, 3),
              strokeColor: DRIVER_ROUTE_COLORS.lane,
              lineDashPattern: yellowDash,
              zIndex: 21,
            },
            {
              id: "driver-route-glass-sheen",
              kind: "custom" as const,
              coordinates: displayRoute,
              strokeWidth: Math.max(laneWidth * 0.22, 2),
              strokeColor: "rgba(255,255,255,0.38)",
              lineDashPattern: [3, 18],
              zIndex: 22,
            },
            ...actionSegments.flatMap((segment) => {
              // The maneuver sign must completely cover the light-brown route.
              // Draw a wider blue foundation and then a crisp blue maneuver road/sign on top.
              const signBaseWidth = Math.max(glowWidth + 3, laneWidth + 8);
              const signWidth = Math.max(edgeWidth + 2, laneWidth + 5);
              const arrowHead = maneuverArrowHead(
                segment.coordinates,
                Math.max(14, laneWidth * 2.65),
              );

              const maneuverLine = (id: string, coordinates: Point[], width: number, zIndex: number) => ({
                id,
                kind: "maneuver-sign" as const,
                coordinates,
                strokeWidth: width,
                strokeColor: DRIVER_ROUTE_COLORS.maneuver,
                zIndex,
              });

              return [
                maneuverLine(
                  `driver-action-road-sign-base-${segment.id}`,
                  segment.coordinates,
                  signBaseWidth,
                  29,
                ),
                maneuverLine(
                  `driver-action-road-sign-${segment.id}`,
                  segment.coordinates,
                  signWidth,
                  30,
                ),
                ...(arrowHead
                  ? [
                      maneuverLine(
                        `driver-action-road-sign-left-base-${segment.id}`,
                        arrowHead.left,
                        signBaseWidth,
                        30,
                      ),
                      maneuverLine(
                        `driver-action-road-sign-right-base-${segment.id}`,
                        arrowHead.right,
                        signBaseWidth,
                        30,
                      ),
                      maneuverLine(
                        `driver-action-road-sign-left-${segment.id}`,
                        arrowHead.left,
                        signWidth,
                        31,
                      ),
                      maneuverLine(
                        `driver-action-road-sign-right-${segment.id}`,
                        arrowHead.right,
                        signWidth,
                        31,
                      ),
                    ]
                  : []),
              ];
            }),
          ]
        : [],
    );

    // The maneuver sign is the route geometry itself, including its arrowhead.
    // A generic icon would lose the real left/right/merge/exit/U-turn shape.
    manager.setMarkers("driver-maneuver-arrows", []);
  }, [
    navigationStarted,
    navigationRoute,
    activeTripStatus,
    navigationSnapshot,
    routePulse,
    splitRoute.remaining,
    splitRoute.strokes.lane,
  ]);

  useEffect(() => {
    if (!splitRoute.remaining.length) return;
    const timer = setInterval(() => setRoutePulse((value) => !value), 650);
    return () => clearInterval(timer);
  }, [splitRoute.remaining.length]);

  // The car always uses the real GPS/travel heading. React Native Maps applies
  // Marker rotation in map coordinates when `flat` is enabled. The navigation
  // camera uses the same heading as its bearing, so the car appears upright on
  // screen while the map and route rotate beneath it. Never force this to 0: that
  // would lock the car to map north and make it swing with the map.
  const displayedCarHeading = normalizeHeadingValue(
    nativeMapGpsHeading ?? carAnchor?.heading ?? driverHeading ?? 0,
  );

  useEffect(() => {
    const manager = layerManagerRef.current;

    manager.setMarkers("driver-trip-pins", [
      ...(pickupPoint
        ? [
            {
              id: "driver-pickup",
              kind: "pickup",
              coordinate: pickupPoint,
              title: "Pickup",
              zIndex: 40,
            },
          ]
        : []),
      ...(dropoffPoint
        ? [
            {
              id: "driver-dropoff",
              kind: "dropoff",
              coordinate: dropoffPoint,
              title: "Drop-off",
              zIndex: 41,
            },
          ]
        : []),
    ]);

    // The driver's own GPS marker is rendered once, directly by MapView below.
    // Route/status layer rebuilds must never own or remove the GPS marker.
    manager.setMarkers("driver-car", []);
  }, [
    pickupPoint,
    dropoffPoint,
    driverMarkerPoint,
    driverHeading,
    navigationStarted,
  ]);

  const getSafeRouteStrokeColor = useCallback((line: any) => {
    // Keep route colours, while maneuver overlays remain high-contrast white.
    return line?.strokeColor || DRIVER_ROUTE_COLORS.body;
  }, []);

  const renderMapPolyline = useCallback((line: any) => (
    <Polyline
      key={[
        "route-diagnostic-v3",
        line.id,
        line.kind || "route",
        getSafeRouteStrokeColor(line),
        line.strokeWidth || 6,
        JSON.stringify(line.lineDashPattern || []),
      ].join("-")}
      coordinates={line.coordinates}
              strokeWidth={line.strokeWidth || 6}
              strokeColor={getSafeRouteStrokeColor(line)}
              lineDashPattern={line.lineDashPattern}
              lineCap="round"
      lineJoin="round"
      zIndex={line.zIndex || 1}
    />
  ), [getSafeRouteStrokeColor]);
   const renderMapMarker = useCallback((marker: any) => {
    if (!marker?.coordinate) return null;

    if (marker.kind === "pickup") {
      return (
        <Marker 
          key={`marker-${marker.id}-pickup`}
          coordinate={marker.coordinate} 
          title={marker.title || "Pickup"} 
          zIndex={marker.zIndex || 40}
          tracksViewChanges={false}
        >
          <View style={styles.pickupPin}>
            <MaterialCommunityIcons name="map-marker" size={17} color="#ffffff" />
          </View>
        </Marker>
      );
    }

    if (marker.kind === "dropoff") {
      return (
        <Marker 
          key={`marker-${marker.id}-dropoff`}
          coordinate={marker.coordinate} 
          title={marker.title || "Drop-off"} 
          zIndex={marker.zIndex || 41}
          tracksViewChanges={false}
        >
          <View style={styles.dropPin}>
            <MaterialCommunityIcons name="flag-checkered" size={16} color="#ffffff" />
          </View>
        </Marker>
      );
    }


    if (marker.kind === "nearby_driver" || marker.kind === "live_driver") {
      if (marker.kind === "live_driver") {
        return (
          <Marker
            key={`marker-${marker.id}-driver`}
            coordinate={marker.coordinate}
            title={marker.title || "Driver"}
            description={marker.description || undefined}
            anchor={marker.anchor || { x: 0.5, y: 0.5 }}
            flat
            rotation={marker.kind === "live_driver" ? 0 : marker.heading || 0}
            zIndex={marker.zIndex || 70}
            tracksViewChanges={false}
          >
            <Image
              source={require("../../../../../assets/images/berries-car-top-transparent.png")}
              resizeMode="contain"
              style={styles.liveDriverCarImage}
            />
          </Marker>
        );
      }

      let imageSource;
      let markerSize = styles.carImage;
      const markerContainerStyle =
        marker.kind === "nearby_driver"
          ? [styles.driverMapMarkerWrap, styles.driverMapMarkerWrapIdle]
          : marker.kind === "live_driver" && marker.isNavigating
            ? [styles.driverMapMarkerWrap, styles.driverMapMarkerWrapActive]
            : [styles.driverMapMarkerWrap, styles.driverMapMarkerWrapDefault];

      if (marker.kind === "nearby_driver") {
        imageSource = require("../../../../../assets/images/berries-car-idle-transparent.png");
        markerSize = styles.carImageIdle;
      }

      return (
        <Marker
          key={`marker-${marker.id}-driver`}
          coordinate={marker.coordinate}
          title={marker.title || "Driver"}
          description={marker.description || undefined}
          anchor={marker.anchor || { x: 0.5, y: 0.5 }}
          flat
          rotation={marker.kind === "live_driver" ? 0 : marker.heading || 0}
          zIndex={marker.zIndex || 70}
          tracksViewChanges={false}
        >
          <View style={markerContainerStyle}>
            <Image
              source={imageSource}
              resizeMode="contain"
              style={markerSize}
            />
          </View>
        </Marker>
      );
    }

    return (
      <Marker 
        key={`marker-${marker.id}-default`}
        coordinate={marker.coordinate} 
        title={marker.title || undefined} 
        zIndex={marker.zIndex || 1} 
        tracksViewChanges={false}
      />
    );
  }, []);
  const completedTrips = useMemo(() => {
    return localTrips.filter((t) => normalizeRidePhase(t.status) === "completed");
  }, [localTrips]);

  const driverBalance = useMemo(() => {
    return completedTrips.reduce(
      (sum, t) => sum + Number(t.estimated_fare || 0) * 0.8,
      0,
    );
  }, [completedTrips]);

  const selfieUrl = useMemo(
    () => signedUrls[cleanPath(verification?.selfie_url)] || "",
    [signedUrls, verification?.selfie_url],
  );
  const vehicleUrl = useMemo(
    () => signedUrls[cleanPath(activeVehicle?.vehicle_front_photo_url)] || "",
    [signedUrls, activeVehicle?.vehicle_front_photo_url],
  );
  const nextTripAction = useMemo(
    () => {
      const action = getRideNextAction(activeTrip?.status);
      return action ? { label: action.label, nextStatus: action.nextPhase } : null;
    },
    [activeTrip?.status],
  );
  const showCancelTripAction = nextTripAction?.nextStatus !== "completed";

  const fitCameraToPoints = useCallback(
    (owner: string, coords: Point[], padding: { top: number; left: number; right: number; bottom: number }) => {
      const cleanCoords = coords.filter(
        (point) => Number.isFinite(point?.latitude) && Number.isFinite(point?.longitude),
      );
      if (!cleanCoords.length) return false;
      const director = cameraDirectorRef.current;
      director.getPaddingProvider().update(owner, padding);
      director.removeRulesByOwner(owner);
      director.addRule({
        id: `${owner}-bounds`,
        owner,
        boundingLocations: cleanCoords,
        priority: 100,
        active: true,
      });
      return director.fitActiveRules(true);
    },
    [],
  );

  // Reveal/focus always starts from the real phone GPS. Recenter is not required
  // to make the driver visible; it is only a recovery action after manual panning.
  const focusMap = useCallback(() => {
    setTimeout(() => {
      const point = driverPointRef.current || driverPoint;
      if (!point) return;

      followDriverRef.current = true;
      setFollowingDriver(true);
      navigationControlsEngineRef.current.recenter();
      cameraDirectorRef.current.recenter();
      liveSessionRef.current?.recenter();

      const heading =
        smoothedHeadingRef.current ??
        carAnchorRef.current?.heading ??
        driverHeading ??
        0;

      navigationCameraRef.current?.(point, heading, 550, true);
    }, 120);
  }, [driverPoint, driverHeading]);

  const navigationCamera = useCallback(
    (point: Point, heading: number, duration = 850, force = false) => {
      const anchor = carAnchorRef.current;
      // The camera follows the real phone GPS. Route anchoring is only for route progress.
      const cameraPosition = point;
      const cameraRoute = anchor?.remainingRouteCoords?.length > 1
        ? anchor.remainingRouteCoords
        : splitRoute.remaining.length > 1
          ? splitRoute.remaining
          : tripRoute;
      const cameraInput = {
        position: cameraPosition,
        heading: normalizeHeadingValue(heading),
        speedMps: smoothedSpeedRef.current || 0,
        distanceToNextManeuverMeters:
          navigationSnapshotRef.current?.distanceToStepMeters ??
          null,
        distanceToDestinationMeters:
          navigationSnapshotRef.current?.distanceToDestinationMeters ?? null,
        routeCoords: cameraRoute,
        isNavigating: navigationStartedRef.current,
        userZoom: navigationControlsEngineRef.current.getPreferredZoom(mapZoom),
        nextManeuverText:
          navigationSnapshotRef.current?.currentStep?.instruction ||
          navigationSnapshotRef.current?.currentInstruction?.instruction ||
          navigationSnapshotRef.current?.instruction ||
          null,
      };
      const controls = navigationControlsEngineRef.current.getState();
      setNavigationControls(controls);
      if (controls.mode === "free" && !force) return;

      const camera = navigationEngineRef.current.cameraControl.getCamera(cameraInput);
      // The car/GPS is the camera focus point. The map bearing and zoom may change,
      // but the camera must not project the driver toward a screen edge.
      const safeCamera = {
        ...camera,
        // Keep the GPS/car lower in the viewport by centering the camera ahead
        // of the driver. The marker remains at the raw phone coordinate.
        center: camera.center || cameraPosition,
        carAnchor: camera.carAnchor || { x: 0.5, y: 0.72 },
      };
      const animationDuration = force ? 500 : camera.durationMs || duration;
      cameraDirectorRef.current.animateCamera(safeCamera, animationDuration);
      const now = Date.now();
      cameraAnimationUntilRef.current = now + animationDuration + 120;
      lastCameraFollowAtRef.current = now;
      lastCameraFollowPointRef.current = cameraPosition;
      lastCameraFollowHeadingRef.current = normalizeHeadingValue(heading);
      setCameraControl(safeCamera);
    },
    [mapZoom, splitRoute.remaining, tripRoute],
  );

  const followDriverCameraFromUpdate = useCallback((update: any, force = false) => {
    if (!followDriverRef.current) return;

    // Never accept a road-snapped camera center from the route engine.
    // The raw phone GPS is the car; the camera rotates/moves the map beneath it.
    const point = driverPointRef.current;
    if (!point) return;
    if (!force && !navigationEngineRef.current.shouldAnimateCamera(CAMERA_REFRESH_MS)) return;

    const heading =
      smoothedHeadingRef.current ||
      update?.motion?.heading ||
      driverHeading ||
      0;

    // Match the client camera: continuously feed the engine, but let its cadence
    // and smoothing decide whether the map needs to move or can rest.
    navigationCamera(point, heading, force ? 450 : 650, force);
  }, [driverHeading, navigationCamera]);

  const recenterMap = () => {
    followDriverRef.current = true;
    setFollowingDriver(true);
    const controls = navigationEngineRef.current.recenter();
    setNavigationControls(controls);
    // ✅ FIX #2 / #3: Also recenter camera director and live session
    cameraDirectorRef.current.recenter();
    if (liveSessionRef.current) {
      liveSessionRef.current.recenter();
    }
    const point = driverPointRef.current || driverMarkerPoint;
    if (!point) return;

    navigationCamera(
      point,
      smoothedHeadingRef.current || driverHeading || 0,
      850,
      true,
    );
  };

  const toggleDriverVoice = () => {
    setDriverVoiceEnabled((current) => {
      const next = !current;
      voiceAssistantRef.current.setEnabled(next);
      if (next && navigationSnapshotRef.current?.isNavigating) {
        voiceAssistantRef.current.speakCurrentInstruction(navigationSnapshotRef.current);
      }
      return next;
    });
  };

  const toggleCompass = () => {
    followDriverRef.current = true;
    const controls = navigationEngineRef.current.toggleCompass();
    setNavigationControls(controls);
    const anchor = carAnchorRef.current;
    const point =
      anchor?.markerPosition ||
      driverPointRef.current ||
      driverMarkerPoint;
    if (!point) return;
    navigationCamera(point, anchor?.heading ?? driverHeading, 750, true);
  };

  const toggleOverview = () => {
    followDriverRef.current = true;
    const controls = navigationEngineRef.current.toggleOverview();
    setNavigationControls(controls);
    const anchor = carAnchorRef.current;
    const point = anchor?.markerPosition || driverPoint;
    if (!point) return;
    navigationCamera(point, anchor?.heading ?? driverHeading, 900, true);
  };

  const zoomNavigationIn = () => {
    const controls = navigationControlsEngineRef.current.zoomIn(mapZoom);
    setNavigationControls(controls);
    const anchor = carAnchorRef.current;
    const point = anchor?.markerPosition || driverPoint;
    if (!point) return;
    navigationCamera(point, anchor?.heading ?? driverHeading, 650, true);
  };

  const zoomNavigationOut = () => {
    const controls = navigationControlsEngineRef.current.zoomOut(mapZoom);
    setNavigationControls(controls);
    const anchor = carAnchorRef.current;
    const point = anchor?.markerPosition || driverPoint;
    if (!point) return;
    navigationCamera(point, anchor?.heading ?? driverHeading, 700, true);
  };

  useEffect(() => {
    const targetKey = targetPoint
      ? `${activeTrip?.id || "preview"}:${normalizeRidePhase(activeTrip?.status)}:${targetPoint.latitude.toFixed(6)},${targetPoint.longitude.toFixed(6)}`
      : null;
    if (isTerminalTripStatus(activeTrip?.status)) {
      cleanupFinishedNavigation();
      return;
    }
    if (!activeTrip || !targetPoint || !provider?.id) return;
    if (currentNavigationTargetRef.current === targetKey && navigationRouteRef.current?.coords?.length > 1) return;

    // A status change can arrive while the previous route request is still in flight.
    // Never let an older pickup-route response overwrite the newer drop-off route.
    const buildGeneration = ++routeBuildGenerationRef.current;
    routeBuildLockRef.current = true;
    (async () => {
      try {
        const start = driverPointRef.current || driverPoint;
        if (!start) return;
        const route = await navigationEngineRef.current.buildRoute(start, targetPoint);
        if (buildGeneration !== routeBuildGenerationRef.current) return;
        const latestTarget = targetPointRef.current;
        if (!latestTarget || !targetPoint || routeKey(latestTarget) !== routeKey(targetPoint)) return;
        if (route?.coords?.length > 1) {
          if (!isRoadNavigationRoute(route)) {
            clearRejectedRoute(route);
            return;
          }
          currentNavigationTargetRef.current = targetKey;
          navigationRouteRef.current = route;
          setNavigationRoute(route);
          const shouldNavigate = isDriverNavigationStatus(activeTrip?.status);
          setNavigationStarted(shouldNavigate);
          navigationStartedRef.current = shouldNavigate;
          if (shouldNavigate) {
            followDriverRef.current = true;
            const didStart = await startSilentNavigation(route);
            setNavigationStarted(didStart);
            navigationStartedRef.current = didStart;
            if (didStart) {
              navigationCamera(start, driverHeading, 600, true);
            }
          } else {
            followDriverRef.current = false;
            const controls = navigationControlsEngineRef.current.onUserGesture();
            setNavigationControls({ ...controls, showRecenter: true, isFollowing: false });
            setTimeout(() => {
              navigationCamera(start, driverHeading, 650, true);
            }, 220);
          }
        }
      } catch {
      } finally {
        if (buildGeneration === routeBuildGenerationRef.current) {
          routeBuildLockRef.current = false;
        }
      }
    })();
  }, [activeTrip?.id, activeTrip?.status, targetPoint, provider?.id, driverPoint, driverHeading]);

  // Keep callback refs in sync so route-building effect always reads latest
  useEffect(() => {
    navigationCameraRef.current = navigationCamera;
  }, [navigationCamera]);

  useEffect(() => {
    fitCameraToPointsRef.current = fitCameraToPoints;
  }, [fitCameraToPoints]);

  const closeDashboard = useCallback(() => {
    dashboardOpenRef.current = false;
    setDashboardOpen(false);
    Animated.parallel([
      Animated.timing(dashboardOpacity, {
        toValue: 0,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(dashboardY, {
        toValue: -SCREEN_HEIGHT,
        duration: 220,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setDashboardMounted(false);
    });
    focusMap();
  }, [SCREEN_HEIGHT, dashboardOpacity, dashboardY, focusMap]);

  const closeSheetSmall = useCallback(() => {
    closeDashboard();
  }, [closeDashboard]);

  const openDashboard = useCallback(() => {
    dashboardOpenRef.current = true;
    setDashboardMounted(true);
    setDashboardOpen(true);
    dashboardY.setValue(-SCREEN_HEIGHT);
    dashboardOpacity.setValue(0);
    Animated.parallel([
      Animated.timing(dashboardOpacity, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.spring(dashboardY, {
        toValue: 0,
        useNativeDriver: true,
        friction: 10,
        tension: 80,
      }),
    ]).start();
  }, [SCREEN_HEIGHT, dashboardOpacity, dashboardY]);

  const stopLiveLocationWatch = useCallback(() => {
    if (locationWatcherRef.current) {
      locationWatcherRef.current.remove();
      locationWatcherRef.current = null;
      locationWatchRequestIdRef.current = null;
    }
    if (batchTimerRef.current) {
      clearInterval(batchTimerRef.current);
      batchTimerRef.current = null;
    }
    locationBatchRef.current = null;
  }, []);

  function isRoadNavigationRoute(route: any) {
    const providerName = String(route?.provider || "");
    return (
      providerName === "google_routes" ||
      providerName === "google_directions" ||
      providerName === "google_navigation_sdk"
    );
  }

  function clearRejectedRoute(route?: any) {
    navigationRouteRef.current = null;
    setNavigationRoute(null);
    setNavigationStarted(false);
    navigationStartedRef.current = false;
    setRouteChoices([]);
    setPendingNavigationRoute(null);
    setPendingNavigationDestinationName(null);
    currentNavigationTargetRef.current = null;
    navigationEngineRef.current.stopNavigation?.();
    layerManagerRef.current.clearLayer("driver-route");
    layerManagerRef.current.setPolylines("driver-route", []);
    setMapLayers(layerManagerRef.current.getRenderPackage());
    const reason = String(route?.etaReason || route?.provider || "").trim();
    if (reason) {
      devWarn("[RideDriver] Rejected non-road route:", reason);
    }
  }

  async function startSilentNavigation(route: any) {
    const engine: any = navigationEngineRef.current as any;
    if (!isRoadNavigationRoute(route)) {
      clearRejectedRoute(route);
      Alert.alert(
        "Road route unavailable",
        route?.etaReason ||
          "Google road routing did not return a drivable route. Check that Google Routes API or Directions API is enabled for this key.",
      );
      return false;
    }
    // ✅ FIX #1: Use live session for proper reroute cooldowns, microtask batching,
    // and camera transitions. The session wraps the engine with safeguards.
    const liveSession = liveSessionRef.current;
    liveSession.configure?.({
      voiceEnabled: driverVoiceEnabled,
      idleNavigationEnabled: false,
      minUpdateIntervalMs: 450,
      rerouteAfterOffRouteMs: 1800,
      rerouteCooldownMs: 7000,
    });
    await liveSession.start(route);
    return true;
  }

  function cleanupFinishedNavigation() {
    // Invalidate every navigation owner before React can run another render effect.
    navigationStartedRef.current = false;
    navigationRouteRef.current = null;
    navigationSnapshotRef.current = null;
    currentNavigationTargetRef.current = null;

    setNavigationStarted(false);
    setNavigationRoute(null);
    setNavigationSnapshot(null);
    setRouteChoices([]);
    setPendingNavigationRoute(null);
    setPendingNavigationDestinationName(null);
    setCameraControl(null);
    setCarAnchor(null);
    setRoutePulse(false);

    try {
      liveSessionRef.current.stop?.();
      navigationEngineRef.current.stopNavigation?.();
      (navigationEngineRef.current as any).stop?.();
      carAnchorEngineRef.current.reset?.();
      navigationControlsEngineRef.current.reset?.();

      const manager = layerManagerRef.current;
      manager.clearLayer("driver-route");
      manager.clearLayer("driver-maneuver-arrows");
      manager.setPolylines("driver-route", []);
      manager.setMarkers("driver-maneuver-arrows", []);
      setMapLayers(manager.getRenderPackage());
    } catch (error) {
      devWarn("[RideDriver] Navigation cleanup failed", error);
    }
  }

  // --- ENTERPRISE: Process location update with Kalman Filter + Dead Reckoning ---
  const processLocationUpdate = useCallback(async (
    location: Location.LocationObject,
    providerId: string,
    requestId?: string | null,
  ) => {
    const accuracy = location.coords.accuracy || null;
    if (accuracy !== null && accuracy > 500) return;

    const rawPoint: Point = {
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
    };
    const timestamp = location.timestamp || Date.now();

    // The phone GPS coordinate is the visible car coordinate. Do not project or
    // dead-reckon the marker onto a nearby road. Route matching is guidance only.
    const reportedHeading = typeof location.coords.heading === "number" && location.coords.heading >= 0
      ? normalizeHeadingValue(location.coords.heading)
      : null;
    const gpsSpeed = readableGpsSpeed(location.coords.speed, lastGpsSampleRef.current, rawPoint, timestamp);
    const gpsPoint = rawPoint;
    const previousGpsPoint = lastGpsSampleRef.current?.point || driverPointRef.current;
    const movementHeading = previousGpsPoint && pointDistanceMeters(previousGpsPoint, gpsPoint) >= 1.2
      ? bearingBetweenPoints(previousGpsPoint, gpsPoint)
      : null;
    // At driving speed, movement bearing is usually more stable than a noisy or
    // temporarily stale compass heading. Route bearing is the final fallback.
    const gpsHeading = gpsSpeed > 1.2
      ? (movementHeading ?? reportedHeading)
      : (reportedHeading ?? movementHeading);

    const hasActiveTripWriter =
      !!tripService &&
      !!activeRequestIdRef.current &&
      tripService.isTripActive();

    // Update refs
    rawDriverPointRef.current = gpsPoint;
    lastGpsSampleRef.current = { point: gpsPoint, timestamp };

    // Update smoothing refs
    smoothedDriverPointRef.current = gpsPoint;
    smoothedHeadingRef.current = gpsHeading ?? smoothedHeadingRef.current;
    smoothedSpeedRef.current = gpsSpeed;

    // Process navigation. BerriesLiveNavigationSession is the sole owner of
    // automatic rerouting; the engine only computes navigation state.
    const navigationPosition = {
      latitude: gpsPoint.latitude,
      longitude: gpsPoint.longitude,
      heading: gpsHeading,
      speed: gpsSpeed,
      accuracy,
      timestamp,
    };
    const engineUpdate = navigationStartedRef.current
      ? liveSessionRef.current.updatePosition(navigationPosition).lastUpdate ||
        navigationEngineRef.current.updateNavigation(navigationPosition)
      : navigationEngineRef.current.updateNavigation(navigationPosition);

    const motion = engineUpdate.motion;
    const anchor = engineUpdate.anchor;
    const engineSnapshot = engineUpdate.snapshot;
    const rerouteJustHappened = !!engineUpdate.rerouteJustHappened;

    // Preserve route progress from the engine, but force the visible/navigation
    // marker back to the real phone GPS coordinate. Heading smoothing belongs to
    // the navigation engine; the dashboard must not smooth it a second time.
    const engineHeading = normalizeHeadingValue(
      anchor.heading ?? anchor.routeBearing ?? gpsHeading ?? smoothedHeadingRef.current ?? 0,
    );
    smoothedHeadingRef.current = engineHeading;
    const gpsHeadingForMap = engineHeading;
    const gpsAnchor = {
      ...anchor,
      markerPosition: gpsPoint,
      navigationPosition: gpsPoint,
      heading: engineHeading,
    };
    carAnchorRef.current = gpsAnchor;
    setCarAnchor(gpsAnchor);
    setDriverPoint(gpsPoint);
    setDriverHeading(gpsHeadingForMap);
    driverPointRef.current = gpsPoint;

    // Never block the visual GPS/camera loop on a network write.
    if (hasActiveTripWriter && tripService) {
      void tripService.updateDriverLocation(
        gpsPoint,
        gpsHeadingForMap,
        gpsSpeed,
      ).catch((error) => devWarn("Driver location write failed", error));
    }

    locationBatchRef.current = {
      point: gpsPoint,
      heading: gpsHeadingForMap,
      speed: gpsSpeed,
      accuracy,
      timestamp,
    };

    if (!gpsReady) setGpsReady(true);

    // Navigation snapshot
    if (navigationStartedRef.current && navigationRouteRef.current && targetPointRef.current) {
      setNavigationSnapshot(engineSnapshot);
      if (rerouteJustHappened) {
        const latestRoute =
          (engineSnapshot as any)?.route ||
          (navigationEngineRef.current as any).getRoute?.() ||
          navigationRouteRef.current;
        if (latestRoute) {
          const nextRoute = {
            ...latestRoute,
            remainingCoords:
              anchor.remainingRouteCoords?.length > 1
                ? anchor.remainingRouteCoords
                : latestRoute.remainingCoords || latestRoute.coords || [],
            traveledCoords: anchor.traveledRouteCoords || [],
          };
          navigationRouteRef.current = nextRoute;
          setNavigationRoute(nextRoute);
        }
        // Preserve the driver's camera choice during rerouting. If the driver
        // manually explored the map, remain in free mode until Recenter is pressed.
        if (followDriverRef.current) {
          const camPt = driverPointRef.current;
          if (camPt) {
            navigationCamera(
              camPt,
              smoothedHeadingRef.current || driverHeading || 0,
              600,
              true,
            );
          }
        }
      } else if (anchor.remainingRouteCoords?.length > 1) {
        setNavigationRoute((prev: any) =>
          prev ? { ...prev, remainingCoords: anchor.remainingRouteCoords, traveledCoords: anchor.traveledRouteCoords } : prev
        );
      }
    }

    // Camera follow
    if (followDriverRef.current && navigationStartedRef.current) {
      followDriverCameraFromUpdate(engineUpdate, rerouteJustHappened);
    }
  }, [followDriverCameraFromUpdate, mapZoom, gpsReady, tripService, activeRequestIdRef, readableGpsSpeed, latFilterRef, lngFilterRef, deadReckoningRef, smoothedHeadingRef, smoothedSpeedRef, navigationStartedRef, navigationEngineRef, navigationRouteRef, targetPointRef, navigationSnapshotRef, followDriverRef]);

  // Client-style camera guardian: keep checking that the phone GPS/car is in a
  // valid navigation view. It animates only when movement, heading, or stale
  // camera state requires correction; otherwise it rests and waits for motion.
  useEffect(() => {
    if (cameraWatchdogTimerRef.current) {
      clearInterval(cameraWatchdogTimerRef.current);
      cameraWatchdogTimerRef.current = null;
    }

    cameraWatchdogTimerRef.current = setInterval(() => {
      if (!followDriverRef.current) return;
      if (Date.now() < cameraAnimationUntilRef.current) return;

      const point = driverPointRef.current;
      if (!point) return;

      const heading = normalizeHeadingValue(
        smoothedHeadingRef.current || driverHeading || 0,
      );
      const previousPoint = lastCameraFollowPointRef.current;
      const movedMeters = previousPoint
        ? pointDistanceMeters(previousPoint, point)
        : Number.POSITIVE_INFINITY;
      const turnedDegrees = Math.abs(
        headingDelta(lastCameraFollowHeadingRef.current, heading),
      );
      const staleMs = Date.now() - lastCameraFollowAtRef.current;

      const navigationNeedsRecovery =
        navigationStartedRef.current && staleMs > 2600;
      const dashboardNeedsInitialPosition =
        !navigationStartedRef.current && staleMs > 2200;
      const viewChanged = movedMeters > 1.2 || turnedDegrees > 2.5;

      if (!viewChanged && !navigationNeedsRecovery && !dashboardNeedsInitialPosition) {
        return;
      }

      navigationCamera(
        point,
        heading,
        navigationNeedsRecovery ? 500 : 650,
        navigationNeedsRecovery || dashboardNeedsInitialPosition,
      );
    }, 700);

    return () => {
      if (cameraWatchdogTimerRef.current) {
        clearInterval(cameraWatchdogTimerRef.current);
        cameraWatchdogTimerRef.current = null;
      }
    };
  }, [driverHeading, navigationCamera]);

  // --- ENTERPRISE: Batch sender (every 5 seconds) ---
  const startBatchSender = useCallback((providerId: string, requestId?: string | null) => {
    if (batchTimerRef.current) return;

    batchTimerRef.current = setInterval(async () => {
      const batch = locationBatchRef.current;
      if (!batch || !providerId) return;

      await saveProviderLiveLocation(
        providerId,
        batch.point,
        batch.heading,
        batch.speed,
        requestId || null,
        batch.accuracy,
      );

      // Clear batch after sending
      locationBatchRef.current = null;
    }, requestId ? 7000 : 15000);
  }, []);

  const startLiveLocationWatch = useCallback(
    async (providerId: string, requestId?: string | null) => {
      stopLiveLocationWatch();
      activeRequestIdRef.current = requestId || null;
      locationWatchRequestIdRef.current = requestId || null;

      try {
        const first = await getCurrentDriverPoint();
        
        latFilterRef.current.reset(first.point.latitude);
        lngFilterRef.current.reset(first.point.longitude);
        deadReckoningRef.current.reset(first.point, first.heading, first.speed, Date.now());

        const firstUpdate = navigationEngineRef.current.updateNavigation({
          latitude: first.point.latitude,
          longitude: first.point.longitude,
          heading: first.heading,
          speed: first.speed,
          accuracy: first.accuracy,
          timestamp: Date.now(),
        });

        const firstAnchor = firstUpdate.anchor;
        navigationSnapshotRef.current = firstUpdate.snapshot;
        setNavigationSnapshot(firstUpdate.snapshot);

        // The dashboard car is always the raw phone GPS point. A stopped
        // navigation engine can return an empty/stale projected marker anchor,
        // which was making the car disappear after completion or app opening.
        const dashboardAnchor = {
          ...firstAnchor,
          markerPosition: first.point,
          navigationPosition: first.point,
          heading: first.heading ?? firstAnchor?.heading ?? 0,
        };
        carAnchorRef.current = dashboardAnchor;
        setCarAnchor(dashboardAnchor);
        setDriverPoint(first.point);
        setDriverHeading(dashboardAnchor.heading);
        driverPointRef.current = first.point;
        lastVisibleDriverPointRef.current = first.point;
        setGpsReady(true);


        await saveProviderLiveLocation(
          providerId,
          first.point,
          first.heading,
          first.speed,
          requestId || null,
          first.accuracy,
        );

      } catch {
        setGpsReady(true);
      }

    const watcher = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: requestId ? 750 : 1200,
          distanceInterval: requestId ? 1 : 2,
          mayShowUserSettingsDialog: true,
        },
        async (location) => {
          const currentProvider = providerRef.current;
          if (!currentProvider?.id) return;

          if (locationProcessingRef.current) return;

          locationProcessingRef.current = true;
          try {
            await processLocationUpdate(location, currentProvider.id, requestId || null);
          } finally {
            locationProcessingRef.current = false;
          }
        },
      );

      locationWatcherRef.current = watcher;

      startBatchSender(providerId, requestId || null);
    },
    [processLocationUpdate, startBatchSender, stopLiveLocationWatch],
  );

  const loadImages = useCallback(
    async (
      verificationRow: DriverVerificationRow | null,
      vehicleList: VehicleRow[],
    ) => {
      const paths = [
        verificationRow?.selfie_url,
        ...vehicleList.map((v) => v.vehicle_front_photo_url),
      ]
        .map(cleanPath)
        .filter(Boolean);
      const next: SignedUrlMap = {};
      await Promise.all(
        paths.map(async (path) => {
          const url = await getSignedUrl(path);
          if (url) next[path] = url;
        }),
      );
      setSignedUrls(next);
    },
    [],
  );

  const loadNearbyRequests = useCallback(
    async (currentProvider: ProviderProfile) => {
      if (!currentProvider.is_available) {
        setLocalRequests([]);
        return;
      }
      const { data: declinedRows } = await supabase
        .from("berries_ride_driver_declines")
        .select("request_id")
        .eq("provider_id", currentProvider.id);
      const declinedIds = new Set(
        (declinedRows || []).map((row: any) => row.request_id),
      );
      let currentPoint = driverPointRef.current;
      if (!currentPoint) {
        const current = await getCurrentDriverPoint();
        currentPoint = current.point;
        driverPointRef.current = current.point;
        setDriverPoint(current.point);
        setDriverHeading(current.heading);
        await saveProviderLiveLocation(
          currentProvider.id,
          current.point,
          current.heading,
          current.speed,
          activeRequestIdRef.current,
          current.accuracy,
        );
      }
      const freshSince = new Date(
        Date.now() - REQUEST_VISIBLE_MINUTES * 60 * 1000,
      ).toISOString();
      const buildRequestQuery = () =>
        supabase
          .from("berries_ride_requests")
          .select("*")
          .in("status", ["open", "searching"])
          .is("accepted_provider_id", null)
          .is("provider_id", null)
          .is("driver_id", null)
          .gte("created_at", freshSince)
          .order("created_at", { ascending: false })
          .limit(100);

      const { data, error } = await buildRequestQuery();

      if (error) {
        devWarn("[DriverDashboard] Could not load nearby ride requests:", error);
        setLocalRequests([]);
        return;
      }
      const nearby = ((data || []) as RideRequestRow[])
        .map((request) => {
          if (!requestMatchesProviderScope(request, currentProvider)) return null;
          if (!isFreshOpenRequest(request)) return null;
          const pickup = getPoint(request.pickup_lat, request.pickup_lng);
          if (!pickup || !currentPoint) return null;
          const km = distanceKm(currentPoint, pickup);
          if (km > NEARBY_RADIUS_KM) return null;
          return { ...request, distance_km: km };
        })
        .filter(Boolean) as RideRequestRow[];
      const visibleNearby = nearby.filter(
        (request) =>
          !declinedRequestIdsRef.current[request.id] &&
          !declinedIds.has(request.id) &&
          shouldKeepIncomingRequest(request),
      );
      visibleNearby.sort(
        (a, b) => Number(a.distance_km || 999) - Number(b.distance_km || 999),
      );
      const previousIds = new Set(localRequestsRef.current.map((request) => request.id));
      const newlyVisibleRequest = visibleNearby.find(
        (request) =>
          !previousIds.has(request.id) &&
          !notifiedRequestIdsRef.current[request.id],
      );

      if (newlyVisibleRequest) {
        notifiedRequestIdsRef.current[newlyVisibleRequest.id] = true;
        addRideRequest({
          id: newlyVisibleRequest.id,
          pickupAddress: newlyVisibleRequest.pickup_address || "",
          dropoffAddress: newlyVisibleRequest.dropoff_address || "",
          pickupLocation: {
            latitude: newlyVisibleRequest.pickup_lat || 0,
            longitude: newlyVisibleRequest.pickup_lng || 0,
          },
          dropoffLocation: {
            latitude: newlyVisibleRequest.dropoff_lat || 0,
            longitude: newlyVisibleRequest.dropoff_lng || 0,
          },
          estimatedFare: newlyVisibleRequest.estimated_fare || 0,
          currency:
            newlyVisibleRequest.currency ||
            newlyVisibleRequest.estimated_currency ||
            "TWD",
          distanceKm: Number(newlyVisibleRequest.distance_km || 0),
          paymentMethod:
            (newlyVisibleRequest.payment_method as RidePaymentMethod) ||
            "cash",
          riderId:
            newlyVisibleRequest.rider_id ||
            newlyVisibleRequest.customer_user_id ||
            "",
          createdAt: newlyVisibleRequest.created_at || new Date().toISOString(),
        });

        if (!requestHandlerRef.current) {
          requestHandlerRef.current = new RideRequestHandler();
        }
        const handler = requestHandlerRef.current;
        handler.notify();
        handler.startCountdown(
          (seconds) => setRequestCountdown(seconds),
          () => {
            declinedRequestIdsRef.current[newlyVisibleRequest.id] = true;
            setLocalRequests((prev) =>
              prev.filter((item) => item.id !== newlyVisibleRequest.id),
            );
            removeRideRequest(newlyVisibleRequest.id);
            setRequestCountdown(null);
          },
        );
      }

      setLocalRequests(visibleNearby);
    },
    [addRideRequest, removeRideRequest],
  );

  const loadWallet = useCallback(async (providerId: string) => {
    const { data, error } = await supabase
      .from("transport_driver_wallets")
      .select("*")
      .eq("provider_id", providerId)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) {
      devWarn("[DriverDashboard] Could not load driver wallet:", error);
      setWallet(null);
      return null;
    }
    const nextWallet = ((data || [])[0] || null) as DriverWalletRow | null;
    setWallet(nextWallet);
    return nextWallet;
  }, []);

  // --- ENTERPRISE: Load Driver Earnings ---
  const loadDriverEarnings = useCallback(async (providerId: string) => {
    try {
      // Get today's earnings
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      const { data: trips, error } = await supabase
        .from("berries_ride_requests")
        .select("estimated_fare, currency, completed_at")
        .or(`provider_id.eq.${providerId},driver_id.eq.${providerId},accepted_provider_id.eq.${providerId}`)
        .eq("status", "completed")
        .gte("completed_at", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString())
        .order("completed_at", { ascending: false });

      if (error) throw error;

      const now = Date.now();
      const todayStart = new Date().setHours(0, 0, 0, 0);
      const weekStart = new Date();
      weekStart.setDate(weekStart.getDate() - weekStart.getDay());
      weekStart.setHours(0, 0, 0, 0);
      const monthStart = new Date();
      monthStart.setDate(1);
      monthStart.setHours(0, 0, 0, 0);

      let total = 0, todayTotal = 0, weekTotal = 0, monthTotal = 0;
      let currency = "TWD";

      (trips || []).forEach((trip) => {
        const fare = Number(trip.estimated_fare || 0) * 0.8;
        currency = trip.currency || currency;
        total += fare;

        const completedAt = new Date(trip.completed_at || 0).getTime();
        if (completedAt >= todayStart) todayTotal += fare;
        if (completedAt >= weekStart.getTime()) weekTotal += fare;
        if (completedAt >= monthStart.getTime()) monthTotal += fare;
      });

      setDriverEarnings({
        total,
        today: todayTotal,
        week: weekTotal,
        month: monthTotal,
        currency,
        lastUpdated: new Date().toISOString(),
      });
    } catch (error) {
      devWarn("[DriverEarnings] Failed to load earnings:", error);
    }
  }, []);

  const loadDriverTrips = useCallback(
    async (providerId: string) => {
      const { data, error } = await supabase
        .from("berries_ride_requests")
        .select("*")
        .or(`provider_id.eq.${providerId},driver_id.eq.${providerId},accepted_provider_id.eq.${providerId}`)
        .in("status", [...ACTIVE_RIDE_QUERY_STATUSES, "completed", "cancelled"])
        .order("updated_at", { ascending: false })
        .limit(40);

      if (error) {
        devWarn("[DriverDashboard] Could not load driver trips:", error);
        setLocalTrips([]);
        return [];
      }

      const rows = ((data || []) as RideRequestRow[]).filter((trip) => {
        if (isTerminalTripStatus(trip.status)) return true;
        return isUsableActiveRideItem(trip, providerId);
      });

      setLocalTrips(rows);

      const activeRow =
        rows.find((trip) => isUsableActiveRideItem(trip, providerId)) || null;
      const activeRequestId = getLiveLocationRequestId(activeRow);
      activeRequestIdRef.current = activeRequestId;
      setRideActiveRequestId(activeRequestId);

      if (!activeRow && storeTrip) {
        clearFinishedRideStore();
      }

      return rows;
    },
    [clearFinishedRideStore, setRideActiveRequestId, storeTrip],
  );

  const loadData = useCallback(
    async (showLoader = true) => {
      try {
        // Get the current user
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        const user = authData.user;
        if (!user) {
          router.replace("/auth/login" as any);
          return;
        }

        // Get the provider profile
        const { data: providerRow, error: providerError } = await supabase
          .from("transport_provider_profiles")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle();

        if (providerError) throw providerError;
        if (!providerRow) {
          setProvider(null);
          setWallet(null);
          return;
        }

        const safeProvider = providerRow as ProviderProfile;
        setProvider(safeProvider);
        providerRef.current = safeProvider;

        await loadWallet(safeProvider.id);

        // Load vehicle images
        const { data: vehicleRows, error: vehicleError } = await supabase
          .from("transport_vehicles")
          .select("*")
          .eq("provider_id", safeProvider.id)
          .order("created_at", { ascending: false });

        if (vehicleError) {
          devWarn("[DriverDashboard] Could not load vehicles:", vehicleError);
        }

        const safeVehicles = (vehicleRows || []) as VehicleRow[];
        setVehicles(safeVehicles);

        try {
          await loadImages(null, safeVehicles);
        } catch (imageError) {
          devWarn("[DriverDashboard] Could not load vehicle images:", imageError);
        }

        // Load driver earnings
        await loadDriverEarnings(safeProvider.id);

        const loadedTrips = await loadDriverTrips(safeProvider.id);
        const activeLoadedTrip =
          loadedTrips.find((trip) =>
            isUsableActiveRideItem(trip, safeProvider.id),
          ) || null;
        const liveRequestId = getLiveLocationRequestId(activeLoadedTrip);

        // The driver's own GPS car must stay visible whenever this dashboard is open.
        // Online/offline only controls receiving requests.
        if (!providerAccessBlocked) {
          try {
            if (!locationWatcherRef.current || locationWatchRequestIdRef.current !== (liveRequestId || null)) {
              await startLiveLocationWatch(safeProvider.id, liveRequestId);
            }
          } catch (watchError) {
            devWarn("[DriverDashboard] Could not start live location watch:", watchError);
          }
        }

        if (safeProvider.is_available && !providerAccessBlocked) {
          if (activeLoadedTrip) {
            setLocalRequests([]);
            clearRideRequests();
          } else {
            try {
              await loadNearbyRequests(safeProvider);
            } catch (nearbyError) {
              devWarn("[DriverDashboard] Could not load nearby requests:", nearbyError);
              setLocalRequests([]);
            }
          }
        } else {
          setLocalRequests([]);
          clearRideRequests();
          if (safeProvider.is_available && providerAccessBlocked) {
            await supabase
              .from("transport_provider_profiles")
              .update({
                is_available: false,
                updated_at: new Date().toISOString(),
              })
              .eq("id", safeProvider.id);
            setProvider({ ...safeProvider, is_available: false });
            providerRef.current = { ...safeProvider, is_available: false };
          }
        }
      } catch (error: any) {
        Alert.alert(
          "Dashboard error",
          getReadableErrorMessage(error, "Could not load driver dashboard."),
        );
      } finally {
        setRefreshing(false);
      }
    },
    [
      loadImages,
      loadNearbyRequests,
      loadWallet,
      startLiveLocationWatch,
      stopLiveLocationWatch,
      clearRideRequests,
      loadDriverEarnings,
      loadDriverTrips,
      providerAccessBlocked,
    ],
  );

  const loadDataRef = useRef(loadData);
  useEffect(() => {
    loadDataRef.current = loadData;
  }, [loadData]);

  useEffect(() => {
    if (initialLoadStartedRef.current) return;
    initialLoadStartedRef.current = true;
    loadDataRef.current(false);
    return () => stopLiveLocationWatch();
  }, [stopLiveLocationWatch]);

  // Position the driver automatically as soon as the dashboard has a GPS fix.
  // This must not depend on having a trip or an incoming request.
  useEffect(() => {
    if (initialFocusDoneRef.current) return;
    if (!driverPoint || !provider?.id) return;
    initialFocusDoneRef.current = true;
    setTimeout(() => focusMap(), 350);
  }, [driverPoint, provider?.id, focusMap]);


  useEffect(() => {
    if (!provider?.id || !provider.is_available || providerAccessBlocked) {
      // 🚨 Wrap state updates in a setTimeout to prevent React warnings
      setTimeout(() => {
        setLocalRequests([]);
        clearRideRequests();
      }, 0);
      return;
    }

    // 🚨 Define the handler INSIDE the useEffect to capture the latest state
    const handleNewRequest = (nextRow: RideRequestRow) => {
      if (!nextRow?.id) return;
      if (!requestMatchesProviderScope(nextRow, provider)) return;
      
      // Check if already in list
      setLocalRequests((prev) => {
        const exists = prev.some((item) => item.id === nextRow.id);
        if (exists) return prev;
        
        const point = getPickupPoint(nextRow);
        const current = driverPointRef.current;
        if (!point || !current) return prev;
        
        const km = distanceKm(current, point);
        if (km > NEARBY_RADIUS_KM) return prev;
        
        const withDistance = { ...nextRow, distance_km: km };
        const without = prev.filter((item) => item.id !== nextRow.id);
        const next = [withDistance, ...without];
        next.sort((a, b) => Number(a.distance_km || 999) - Number(b.distance_km || 999));
        return next;
      });

      // Add to Zustand store
      addRideRequest({
        id: nextRow.id,
        pickupAddress: nextRow.pickup_address || "",
        dropoffAddress: nextRow.dropoff_address || "",
        pickupLocation: { latitude: nextRow.pickup_lat || 0, longitude: nextRow.pickup_lng || 0 },
        dropoffLocation: { latitude: nextRow.dropoff_lat || 0, longitude: nextRow.dropoff_lng || 0 },
        estimatedFare: nextRow.estimated_fare || 0,
        currency: nextRow.currency || nextRow.estimated_currency || "TWD",
        distanceKm: 0,
        paymentMethod: (nextRow.payment_method as RidePaymentMethod) || "cash",
        riderId: nextRow.rider_id || "",
        createdAt: nextRow.created_at || new Date().toISOString(),
      });

      // Trigger vibration + countdown
      if (!requestHandlerRef.current) {
        requestHandlerRef.current = new RideRequestHandler();
      }
      if (!notifiedRequestIdsRef.current[nextRow.id]) {
        notifiedRequestIdsRef.current[nextRow.id] = true;
        const handler = requestHandlerRef.current;
        handler.notify();
        handler.startCountdown(
          (seconds) => setRequestCountdown(seconds),
          () => {
            declinedRequestIdsRef.current[nextRow.id] = true;
            setLocalRequests((prev) => prev.filter((item) => item.id !== nextRow.id));
            removeRideRequest(nextRow.id);
            setRequestCountdown(null);
          }
        );
      }
    };

    const channel = supabase
      .channel(`berries-provider-dashboard-live-${provider.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_ride_requests" },
        (payload) => {
          const eventType = payload.eventType;
          const nextRow = payload.new as RideRequestRow | null;
          const oldRow = payload.old as RideRequestRow | null;
          const row = nextRow || oldRow;
          if (!row?.id) return;

          if (eventType === "DELETE") {
            setLocalRequests((prev) => prev.filter((item) => item.id !== row.id));
            setLocalTrips((prev) => prev.filter((item) => item.id !== row.id));
            removeRideRequest(row.id);
            return;
          }

          if (!nextRow) return;

          const belongsToThisDriver =
            nextRow.provider_id === provider.id ||
            nextRow.driver_id === provider.id ||
            nextRow.accepted_provider_id === provider.id;

          if (belongsToThisDriver) {
            setLocalTrips((prev) => {
              const without = prev.filter((item) => item.id !== nextRow.id);
              return [{ ...nextRow }, ...without];
            });
            setLocalRequests((prev) => prev.filter((item) => item.id !== nextRow.id));
            if (requestHandlerRef.current) {
              requestHandlerRef.current.stopCountdown();
            }
            setRequestCountdown(null);
            if (isActiveTripStatus(nextRow.status)) {
              activeRequestIdRef.current = nextRow.id;
            }
            if (isTerminalTripStatus(nextRow.status) && activeRequestIdRef.current === nextRow.id) {
              activeRequestIdRef.current = null;
            }
            return;
          }

          if (providerAccessBlocked) {
            setLocalRequests([]);
            clearRideRequests();
            return;
          }

          // 🚨 Call the handler for new open requests
          if (shouldKeepIncomingRequest(nextRow)) {
            handleNewRequest(nextRow);
            return;
          }

          if (requestHandlerRef.current) {
            requestHandlerRef.current.stopCountdown();
          }
          setRequestCountdown(null);
          setLocalRequests((prev) => prev.filter((item) => item.id !== nextRow.id));
        }
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setTimeout(() => {
            loadDataRef.current(false).catch(() => {});
          }, 1200);
        }
      });

    return () => {
      if (requestHandlerRef.current) {
        requestHandlerRef.current.stopCountdown();
      }
      supabase.removeChannel(channel);
    };
  }, [
    provider?.id,
    provider?.city,
    provider?.country_code,
    provider?.service_area,
    provider?.is_available,
    providerAccessBlocked,
    removeRideRequest,
    clearRideRequests,
    addRideRequest,
  ]);

  useEffect(() => {
    if (
      !provider?.id ||
      !provider.is_available ||
      providerAccessBlocked ||
      !!activeTrip
    ) {
      return;
    }

    let cancelled = false;

    const pollRequests = async () => {
      if (cancelled || !providerRef.current?.id || activeRequestIdRef.current) return;
      await loadNearbyRequests(providerRef.current);
    };

    pollRequests().catch((error) => {
      devWarn("[DriverDashboard] Request poll failed:", error);
    });

    const timer = setInterval(() => {
      pollRequests().catch((error) => {
        devWarn("[DriverDashboard] Request poll failed:", error);
      });
    }, REQUEST_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [
    provider?.id,
    provider?.is_available,
    providerAccessBlocked,
    activeTrip?.id,
    loadNearbyRequests,
  ]);

  useEffect(() => {
    if (!provider?.id || providerAccessBlocked) return;
    const watchRequestId = getLiveLocationRequestId(activeTrip) || null;
    if (locationWatcherRef.current && locationWatchRequestIdRef.current === watchRequestId) return;
    activeRequestIdRef.current = watchRequestId;
    startLiveLocationWatch(provider.id, watchRequestId).catch((error) => {
      devWarn("[DriverDashboard] GPS watcher restart failed:", error);
    });
  }, [
    activeTrip,
    provider?.id,
    provider?.is_available,
    providerAccessBlocked,
    startLiveLocationWatch,
  ]);

  // --- ENTERPRISE: Listen for Trip Events ---
  useEffect(() => {
    if (!tripService) return;

    const unsubscribe = tripService.on((event) => {
      if (event.type === "eta_updated") {
        return;
      }
      
      if (event.type === "fare_updated") {
        return;
      }
      
      if (event.type === "completed") {
        const eventTrip = event.trip as any;
        const visibleTrip = activeTripRef.current;
        const requestId = String(
          eventTrip?.requestId || getLiveLocationRequestId(visibleTrip) || "",
        );
        cleanupFinishedNavigation();
        activeRequestIdRef.current = null;
        if (provider?.id) {
          startLiveLocationWatch(provider.id, null).catch(() => {});
        }
        if (completionOpenRef.current) return;
        const completionTrip = {
          ...(visibleTrip || {}),
          ...eventTrip,
          id: requestId,
          estimated_fare:
            visibleTrip?.estimated_fare ??
            eventTrip?.estimatedFare ??
            eventTrip?.fareDetails?.totalFare ??
            0,
          estimated_currency:
            visibleTrip?.estimated_currency ??
            eventTrip?.currency ??
            eventTrip?.fareDetails?.currency ??
            "TWD",
        };
        completionRequestIdRef.current = requestId || completionRequestIdRef.current;
        completionOpenRef.current = true;
        setCompletedTrip(completionTrip);
        setCompletionOpen(true);
      }
      
      if (event.type === "cancelled") {
        cleanupFinishedNavigation();
        activeRequestIdRef.current = null;
        if (provider?.id) {
          startLiveLocationWatch(provider.id, null).catch(() => {});
        }
        openDashboard();
        setTab("incoming");
      }
    });

    return unsubscribe;
  }, [tripService, provider?.id, provider?.is_available, startLiveLocationWatch]);

  // --- ENTERPRISE: Auto-refresh earnings every 30 seconds ---
  useEffect(() => {
    if (!provider?.id) return;

    const earningsTimer = setInterval(() => {
      loadDriverEarnings(provider.id);
    }, 30000);

    return () => clearInterval(earningsTimer);
  }, [provider?.id, loadDriverEarnings]);

  useEffect(() => {
    if (!dashboardBlocked || !provider?.id) return;
    setLocalRequests([]);
    clearRideRequests();
    stopLiveLocationWatch();
    supabase
      .from("transport_provider_profiles")
      .update({
        is_available: false,
        can_receive_jobs: false,
        updated_at: new Date().toISOString(),
      })
      .eq("id", provider.id)
      .then(() => {
        router.replace({
          pathname:
            "/company-stack/berries-services/provider-debt-payment" as any,
          params: {
            providerId: provider.id,
            serviceType: "ride",
          },
        });
      });
  }, [dashboardBlocked, provider?.id, stopLiveLocationWatch, clearRideRequests]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData(false);
  }, [loadData]);

  async function toggleOnline() {
    try {
      if (!provider) return;
      if (!approved) {
        Alert.alert("Approval required", "Your driver profile must be approved before going online.");
        return;
      }
      if (!vehicleIsApproved(activeVehicle)) {
        Alert.alert("Vehicle required", "Your vehicle must be approved before going online.");
        return;
      }
      if (!provider.is_available && providerAccessBlocked) {
        setLocalRequests([]);
        clearRideRequests();
        openDebtWallet();
        return;
      }
      
      setSavingOnline(true);
      const nextValue = !provider.is_available;
      
      if (nextValue) {
        // 🚨 Get the driver's current location
        const current = await getCurrentDriverPoint();
        setDriverPoint(current.point);
        setDriverHeading(current.heading);
        driverPointRef.current = current.point;
        
        // 🚨 Save the location to Supabase
        await saveProviderLiveLocation(
          provider.id,
          current.point,
          current.heading,
          current.speed,
          activeRequestIdRef.current,
          current.accuracy
        );
        
        // 🚨 CRITICAL: Update the provider profile with location + accepting rides
        const { error } = await supabase
          .from("transport_provider_profiles")
          .update({
            is_available: true,
            is_accepting_rides: true,
            current_lat: current.point.latitude,
            current_lng: current.point.longitude,
            current_heading: current.heading || 0,
            updated_at: new Date().toISOString()
          })
          .eq("id", provider.id);
          
        if (error) {
          devWarn("Online update error:", error);
          throw error;
        }
        
        setRideOnline(true);
        
        // 🚨 Start watching the location
        await startLiveLocationWatch(provider.id, activeTripRequestId);
        await loadNearbyRequests({ ...provider, is_available: true });
        setTab("incoming");
        
        Alert.alert("Online", "You are now visible to riders!");
      } else {
        // 🚨 Go offline
        stopLiveLocationWatch();
        setLocalRequests([]);
        clearRideRequests();
        activeRequestIdRef.current = null;
        setRideOnline(false);
        
        const { error } = await supabase
          .from("transport_provider_profiles")
          .update({
            is_available: false,
            is_accepting_rides: false,
            updated_at: new Date().toISOString()
          })
          .eq("id", provider.id);
          
        if (error) {
          devWarn("Offline update error:", error);
          throw error;
        }
      }
      
      const nextProvider = { ...provider, is_available: nextValue };
      setProvider(nextProvider);
      providerRef.current = nextProvider;
      
    } catch (error: any) {
      Alert.alert("Online update failed", error?.message || "Could not update online status.");
    } finally {
      setSavingOnline(false);
    }
  }

  async function acceptRequest(request: RideRequestRow) {
    try {
      if (!provider) return;
      // A stale incoming-request render must never restart the lifecycle while a
      // trip is already active (for example after Arrived while realtime settles).
      // This also prevents an accidental Pick Up tap from being interpreted as
      // Accept and sending arrived -> driver_to_pickup.
      if (activeTripRef.current || tripService?.isTripActive()) return;
      if (acceptingId) return;
      if (!readyToWork) {
        Alert.alert(
          "Not ready",
          "Your profile and vehicle must be approved first.",
        );
        return;
      }
      if (providerAccessBlocked) {
        setLocalRequests([]);
        clearRideRequests();
        openDebtWallet();
        return;
      }
      
      // Stop countdown if active
      if (requestHandlerRef.current) {
        requestHandlerRef.current.stopCountdown();
        setRequestCountdown(null);
      }
      
      setAcceptingId(request.id);
      const current = await getCurrentDriverPoint();
      setDriverPoint(current.point);
      setDriverHeading(current.heading);
      driverPointRef.current = current.point;
      await saveProviderLiveLocation(
        provider.id,
        current.point,
        current.heading,
        current.speed,
        request.id,
        current.accuracy,
      );
      
      // Use TripService to accept the trip
      if (!tripService) {
        throw new Error("Trip service not initialized");
      }
      
      const riderId = request.rider_id || request.customer_user_id || "";
      const trip = await tripService.acceptTrip(
        request.id,
        request.pickup_address || "",
        request.dropoff_address || "",
        { latitude: request.pickup_lat || 0, longitude: request.pickup_lng || 0 },
        { latitude: request.dropoff_lat || 0, longitude: request.dropoff_lng || 0 },
        request.estimated_fare || 0,
        request.currency || request.estimated_currency || "TWD",
        (request.payment_method as RidePaymentMethod) || "cash",
        riderId,
        request.rider_name || "",
        request.rider_phone || ""
      );
      
      activeRequestIdRef.current = request.id;
      await startLiveLocationWatch(provider.id, request.id);
      await tripService.updateTripStatus(
        "driver_to_pickup" as TripStatus,
        "Driver started navigation to pickup",
      );
      
      const pickup = getPickupPoint(request);
      if (pickup) {
        const route = await navigationEngineRef.current.buildRoute(
          current.point,
          pickup,
        );
        if (!isRoadNavigationRoute(route)) {
          clearRejectedRoute(route);
        } else {
          navigationRouteRef.current = route;
          setNavigationRoute(route);
          await activateNavigationRoute(route, request.pickup_address || "pickup address");
        }
      }
      setLocalRequests((prev) => prev.filter((item) => item.id !== request.id));
      setLocalTrips((prev) => [
        {
          ...(request as RideRequestRow),
          status: "driver_to_pickup",
          updated_at: new Date().toISOString(),
        },
        ...prev.filter((item) => item.id !== request.id),
      ]);
      setRideActiveRequestId(request.id);
      closeDashboard();
    } catch (error: any) {
      Alert.alert(
        "Accept failed",
        error?.message || "Could not accept this request.",
      );
    } finally {
      setAcceptingId("");
    }
  }

  async function cancelNearbyRequest(request: RideRequestRow) {
    try {
      if (!provider) return;
      declinedRequestIdsRef.current[request.id] = true;
      setLocalRequests((prev) => prev.filter((item) => item.id !== request.id));
      removeRideRequest(request.id);
      try {
        await supabase.from("berries_ride_driver_declines").upsert(
          {
            request_id: request.id,
            provider_id: provider.id,
            service_type: "ride",
            reason: "Driver declined nearby request",
            created_at: new Date().toISOString(),
          },
          { onConflict: "request_id,provider_id" },
        );
      } catch {}
      try {
        await supabase.rpc("berries_driver_decline_ride", {
          p_request_id: request.id,
          p_provider_id: provider.id,
        });
      } catch {}
      await loadNearbyRequests(provider);
    } catch (error: any) {
      Alert.alert(
        "Cancel failed",
        error?.message || "Could not cancel this nearby request.",
      );
    }
  }

  async function startNavigationMode(
    destination?: Point | null,
    destinationName?: string | null,
    options?: { autoActivate?: boolean },
  ) {
    const finalTarget = destination || targetPoint;
    const currentPoint = driverPointRef.current || driverPoint;
    if (!currentPoint || !finalTarget) return;

    const route = await navigationEngineRef.current.buildRoute(
      currentPoint,
      finalTarget,
    );

    if (!isRoadNavigationRoute(route)) {
      clearRejectedRoute(route);
      Alert.alert(
        "Road route unavailable",
        route?.etaReason ||
          "Google did not return a drivable route for this trip. Please check the Google Routes/Directions API setup.",
      );
      return;
    }

    const choices = navigationEngineRef.current.getRouteChoices(route);
    navigationRouteRef.current = route;
    setNavigationRoute(route);
    setRouteChoices(choices);
    setPendingNavigationRoute(route);
    setPendingNavigationDestinationName(destinationName || null);

    if (options?.autoActivate || choices.length <= 1) {
      await activateNavigationRoute(route, destinationName || null);
    }
  }

  async function activateNavigationRoute(route: any, destinationName?: string | null) {
    if (!route) return;
    const currentPoint = driverPointRef.current || driverPoint;

    setRouteChoiceLoading(true);
    setRouteChoices([]);
    setPendingNavigationRoute(null);
    setPendingNavigationDestinationName(null);
    navigationRouteRef.current = route;
    setNavigationRoute(route);
    setNavigationStarted(true);
    navigationStartedRef.current = true;
    followDriverRef.current = true;
    setFollowingDriver(true);

    try {
      const didStart = await startSilentNavigation(route);
      setNavigationStarted(didStart);
      navigationStartedRef.current = didStart;
      if (didStart && currentPoint) {
        const firstUpdate = (navigationEngineRef.current as any).updateNavigation?.({
          latitude: currentPoint.latitude,
          longitude: currentPoint.longitude,
          heading: driverHeading,
          speed: smoothedSpeedRef.current || 0,
          timestamp: Date.now(),
        });
        if (firstUpdate?.snapshot) {
          navigationSnapshotRef.current = firstUpdate.snapshot;
          setNavigationSnapshot(firstUpdate.snapshot);
          if (driverVoiceEnabled) {
            voiceAssistantRef.current.setEnabled(true);
            voiceAssistantRef.current.speakCurrentInstruction(firstUpdate.snapshot);
          }
        }
        cameraDirectorRef.current.applyNavigationCamera(
          {
            position: currentPoint,
            heading: driverHeading,
            speedMps: smoothedSpeedRef.current || 0,
            distanceToNextManeuverMeters:
              firstUpdate?.snapshot?.distanceToStepMeters ??
              null,
            distanceToDestinationMeters:
              firstUpdate?.snapshot?.distanceToDestinationMeters ??
              route.distanceMeters ??
              null,
            routeCoords:
              firstUpdate?.snapshot?.remainingRouteCoords?.length > 1
                ? firstUpdate.snapshot.remainingRouteCoords
                : route.coords || [],
            isNavigating: true,
            userZoom: 17.65,
          },
          true,
        );
      }
    } finally {
      setRouteChoiceLoading(false);
    }
  }

  async function activatePendingNavigationRoute() {
    if (!pendingNavigationRoute) return;
    await activateNavigationRoute(pendingNavigationRoute, pendingNavigationDestinationName);
  }

  async function chooseRouteAlternative(alternativeId: string) {
    if (!pendingNavigationRoute || routeChoiceLoading) return;
    setRouteChoiceLoading(true);
    const baseRoute = pendingNavigationRoute;
    const selectedRoute =
      alternativeId === "primary"
        ? baseRoute
        : (navigationEngineRef.current as any).routeBuilder.selectRouteAlternative(
            baseRoute,
            alternativeId,
          );

    await activateNavigationRoute(selectedRoute, pendingNavigationDestinationName);
  }

  async function startNavigationForTripStatus(
    status: string,
    trip: RideRequestRow | RideTrip,
  ) {
    const rideStatus = normalizeRidePhase(status);
    if (rideStatus === "driver_to_pickup") {
      const pickup = getPickupPoint(trip);
      const address = getRideAddress(trip, "pickup") || "pickup address";
      if (pickup) await startNavigationMode(pickup, address, { autoActivate: true });
    }
    if (
      rideStatus === "picked_up" ||
      rideStatus === "driver_to_dropoff"
    ) {
      const dropoff = getDropoffPoint(trip);
      const address = getRideAddress(trip, "dropoff") || "destination";
      if (dropoff) await startNavigationMode(dropoff, address, { autoActivate: true });
    }
  }

  async function updateTripStatus(nextStatus: string) {
    try {
      if (!activeTrip || statusLockRef.current) return;
      statusLockRef.current = true;
      const requestedStatus = normalizeRidePhase(nextStatus);
      setStatusSaving(requestedStatus);
      const currentStatus = normalizeRidePhase(activeTrip.status);

      // Re-tap of the same status — navigation handled reactively by
      // the useEffect watching activeTrip?.status / targetPoint changes.
      if (currentStatus === requestedStatus) {
        return;
      }

      // TripService owns transition validation and persistence. The dashboard
      // only sends intent and displays the committed trip state.
      if (!tripService) {
        throw new Error("Trip service not initialized");
      }

      if (requestedStatus === "completed" && currentStatus === "picked_up") {
        // Realtime request rows intentionally may still display picked_up while
        // TripService is entering drop-off navigation. Bridge the hidden phase
        // before completion so the database never receives picked_up -> completed.
        await tripService.updateTripStatus(
          "driver_to_dropoff" as TripStatus,
          "Drop-off navigation confirmed before completion",
        );
        await tripService.updateTripStatus(
          "completed" as TripStatus,
          "Driver completed trip",
        );
      } else if (requestedStatus === "picked_up") {
        // One driver action owns the whole pickup hand-off. Persist pickup first,
        // then immediately enter drop-off navigation. There is no extra Start or
        // Navigate-to-dropoff button in the UI.
        await tripService.advancePickupToDropoff(
          "Passenger picked up; drop-off navigation started",
        );
      } else {
        await tripService.updateTripStatus(
          requestedStatus as TripStatus,
          `Driver updated status to ${requestedStatus}`,
        );
      }

      const committedStatus = requestedStatus === "picked_up"
        ? "driver_to_dropoff"
        : requestedStatus;

      // iOS can cache a custom marker view as an empty bitmap when the ride phase
      // changes. Re-mount the same GPS-owned marker without changing its position.
      if (committedStatus === "arrived" || committedStatus === "driver_to_dropoff") {
        setDriverCarRenderEpoch((value) => value + 1);
      }

      if (committedStatus === "completed" || committedStatus === "cancelled") {
        cleanupFinishedNavigation();
        activeRequestIdRef.current = null;
      }
      const now = new Date().toISOString();
      const localRequestId = activeTripRequestId || activeTrip.id;
      setLocalTrips((prev) =>
        prev.map((trip) =>
          trip.id === localRequestId
            ? {
                ...trip,
                status: committedStatus,
                updated_at: now,
                ...(committedStatus === "arrived" ? { arrived_at: now } : {}),
                ...(committedStatus === "driver_to_dropoff" ? { picked_up_at: now } : {}),
                ...(committedStatus === "completed" ? { completed_at: now } : {}),
                ...(committedStatus === "cancelled" ? { cancelled_at: now } : {}),
              }
            : trip,
        ),
      );
      
      // Navigation is now driven reactively by the useEffect on
      // activeTrip?.status -> targetPoint changes. No direct call here.
    } catch (error: any) {
      Alert.alert(
        "Trip update failed",
        error?.message || "Could not update trip.",
      );
    } finally {
      statusLockRef.current = false;
      setStatusSaving("");
    }
  }

  async function confirmCompletionPayment() {
    try {
      if (!completedTrip || !provider) return;
      setConfirmingPayment(true);

      const completedRequestId = completedTrip.id;
      const { data, error } = await supabase.rpc(
        "berries_driver_confirm_payment",
        {
          p_request_id: completedRequestId,
          p_provider_id: provider.id,
        },
      );
      if (error) throw error;

      const finalTrip = data as RideRequestRow;

      // Close the confirmation UI first.
      setCompletionOpen(false);
      completionOpenRef.current = false;
      completionRequestIdRef.current = null;
      setCompletedTrip(null);

      // Dispose every owner from the completed trip before creating the next
      // dashboard session. This intentionally behaves like reopening the screen.
      stopLiveLocationWatch();
      cleanupFinishedNavigation();
      activeTripRef.current = null;
      activeRequestIdRef.current = null;
      locationWatchRequestIdRef.current = null;
      targetPointRef.current = null;
      currentNavigationTargetRef.current = null;
      routeBuildGenerationRef.current += 1;
      routeBuildLockRef.current = false;
      statusLockRef.current = false;
      locationProcessingRef.current = false;
      locationBatchRef.current = null;

      clearFinishedRideStore();
      setRideActiveRequestId(null);
      setLocalTrips((prev) =>
        prev.map((trip) =>
          trip.id === completedRequestId
            ? { ...trip, ...finalTrip, status: "completed" }
            : trip,
        ),
      );

      // Clear cached native marker/map values. The remounted MapView will emit a
      // fresh native blue-dot event and the car will be rebuilt from that source.
      nativeMapGpsPointRef.current = null;
      nativeMapGpsHeadingRef.current = null;
      nativeLocationRenderAtRef.current = 0;
      rawDriverPointRef.current = null;
      smoothedDriverPointRef.current = null;
      lastGpsSampleRef.current = null;
      lastCameraFollowPointRef.current = null;
      lastCameraFollowAtRef.current = 0;
      initialFocusDoneRef.current = false;
      setNativeMapGpsPoint(null);
      setNativeMapGpsHeading(null);
      setDriverPoint(null);
      setCarAnchor(null);
      carAnchorRef.current = null;
      driverPointRef.current = null;

      followDriverRef.current = true;
      setFollowingDriver(true);
      navigationControlsEngineRef.current.recenter();
      cameraDirectorRef.current.recenter();

      // Force both the native map and the custom car marker to mount as a brand
      // new dashboard session rather than reusing the completed trip session.
      setDriverCarRenderEpoch((value) => value + 1);
      setDashboardSessionEpoch((value) => value + 1);
      setTab("home");
      closeDashboard();

      // Acquire a fresh GPS fix before starting the new long-running watcher, so
      // the car is visible immediately instead of waiting for the next callback.
      const fresh = await getCurrentDriverPoint();
      driverPointRef.current = fresh.point;
      lastVisibleDriverPointRef.current = fresh.point;
      nativeMapGpsPointRef.current = fresh.point;
      nativeMapGpsHeadingRef.current = normalizeHeadingValue(fresh.heading);
      smoothedHeadingRef.current = normalizeHeadingValue(fresh.heading);
      smoothedSpeedRef.current = fresh.speed || 0;
      setDriverPoint(fresh.point);
      setDriverHeading(normalizeHeadingValue(fresh.heading));
      setNativeMapGpsPoint(fresh.point);
      setNativeMapGpsHeading(normalizeHeadingValue(fresh.heading));
      setGpsReady(true);

      await startLiveLocationWatch(provider.id, null);
      await loadNearbyRequests(provider);

      // The new MapView also calls focusMap from onMapReady. This delayed call
      // covers devices where the GPS watcher becomes ready after map mounting.
      setTimeout(() => focusMap(), 350);
    } catch (error: any) {
      Alert.alert(
        "Payment failed",
        error?.message || "Could not confirm payment.",
      );
    } finally {
      setConfirmingPayment(false);
    }
  }

  if (!provider) {
    return (
      <SafeAreaView style={styles.safePlain}>
        <Header
          title="Driver Dashboard"
          subtitle="Register to drive"
          onToggleDashboard={() => router.back()}
          toggleIcon="chevron-left"
        />
        <View style={styles.emptyPage}>
          <MaterialCommunityIcons
            name="account-tie-outline"
            size={34}
            color={BLUE}
          />
          <Text style={styles.emptyTitle}>No driver profile</Text>
          <Text style={styles.emptyText}>
            Create your driver profile before receiving ride requests.
          </Text>
          <Pressable
            style={styles.primaryBtn}
            onPress={() =>
              router.push(
                "/company-stack/berries-services/ride/provider/register" as any,
              )
            }
          >
            <Text style={styles.primaryText}>Register driver profile</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (
    debtAmount > 0 &&
    (requestBlocked || dashboardBlocked || providerRemovedByDebt)
  ) {
    return (
      <SafeAreaView style={styles.safePlain}>
        <Header
          title="Provider Payment"
          subtitle="Debt payment required"
          onToggleDashboard={() =>
            router.replace("/company-stack/berries-services/ride" as any)
          }
          toggleIcon="chevron-left"
        />
        <View style={styles.emptyPage}>
          <MaterialCommunityIcons
            name="account-lock"
            size={40}
            color="#ef4444"
          />
          <Text style={styles.emptyTitle}>Provider access blocked</Text>
          <Text style={styles.emptyText}>
            Your ride provider account has an unpaid Berries platform debt. Pay
            or submit proof to unlock your dashboard and receive requests again.
          </Text>
          <Text style={styles.debtBigAmount}>
            {money(
              debtAmount,
              providerDebt?.currency || wallet?.currency || "TWD",
            )}
          </Text>
          <Pressable style={styles.primaryBtn} onPress={openDebtWallet}>
            <Text style={styles.primaryText}>Open Payment Screen</Text>
          </Pressable>
          <Pressable
            style={styles.secondaryBtn}
            onPress={() =>
              router.replace("/company-stack/berries-services/ride" as any)
            }
          >
            <Text style={styles.secondaryText}>Use Berries as customer</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <MapView
        key={`driver-dashboard-map-session-${dashboardSessionEpoch}`}
        ref={(ref) => {
          mapRef.current = ref;
          cameraDirectorRef.current.attachMap(ref as any);
        }}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialRegion={makeRegion(pickupPoint)}
        showsUserLocation={true}
        onUserLocationChange={(event: any) => {
          const coordinate = event?.nativeEvent?.coordinate;
          const latitude = Number(coordinate?.latitude);
          const longitude = Number(coordinate?.longitude);
          if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return;

          const nativePoint = { latitude, longitude } as Point;
          nativeMapGpsPointRef.current = nativePoint;
          lastVisibleDriverPointRef.current = nativePoint;

          const rawHeading = Number(coordinate?.heading);
          const normalizedHeading =
            Number.isFinite(rawHeading) && rawHeading >= 0
              ? ((rawHeading % 360) + 360) % 360
              : null;
          if (normalizedHeading != null) {
            nativeMapGpsHeadingRef.current = normalizedHeading;
          }

          // Native location events can arrive many times per second. Updating
          // React state on every event forces the entire MapView to redraw and
          // causes visible freezing/jumping. Limit visual state updates while
          // retaining the newest native coordinate in refs.
          const now = Date.now();
          if (now - nativeLocationRenderAtRef.current >= 250) {
            nativeLocationRenderAtRef.current = now;
            setNativeMapGpsPoint(nativeMapGpsPointRef.current);
            if (nativeMapGpsHeadingRef.current != null) {
              setNativeMapGpsHeading(nativeMapGpsHeadingRef.current);
            }
          }
        }}
        showsCompass={false}
        showsMyLocationButton={false}
        toolbarEnabled={false}
        rotateEnabled
        mapType="standard"
        customMapStyle={BERRIES_DRIVER_MAP_STYLE}
        showsBuildings={false}
        pitchEnabled
        loadingEnabled
        onMapReady={focusMap}
        moveOnMarkerPress={false}
        onPress={closeSheetSmall}
        onPanDrag={() => {
          // ✅ FIX #2 / #3: Mark free mode but camera director handles the gesture state.
          // The followDriverRef is gated — but recenterMap() and reroutes will restore it.
          followDriverRef.current = false;
          cameraDirectorRef.current.onUserGesture();
          navigationControlsEngineRef.current.onUserGesture();
          navigationEngineRef.current.onUserGesture();
          if (liveSessionRef.current) {
            liveSessionRef.current.onUserGesture();
          }
          setFollowingDriver(false);
          // Stay in free camera mode until the driver explicitly presses Recenter.
          if (_panResumeTimerRef.current) {
            clearTimeout(_panResumeTimerRef.current);
            _panResumeTimerRef.current = null;
          }
        }}
      >
        {/* 🚨 Wrap the polylines and markers in a safe fragment */}
        <>
          {mapLayers.polylines.map(renderMapPolyline)}
          {dropoffPoint && isPassengerPickedUpStatus(activeTrip?.status) ? (
            <Circle
              center={dropoffPoint}
              radius={80}
              strokeColor="rgba(22,163,74,0.72)"
              fillColor="rgba(34,197,94,0.16)"
              strokeWidth={2}
              zIndex={18}
            />
          ) : null}
          {mapLayers.markers.map(renderMapMarker)}
          {driverMarkerPoint ? (
            <Marker
              key={`driver-gps-car-overlay-${driverCarRenderEpoch}`}
              coordinate={driverMarkerPoint}
              anchor={{ x: 0.5, y: 0.5 }}
              flat
              rotation={displayedCarHeading}
              zIndex={9999}
              tracksViewChanges
            >
              <View
                style={styles.driverGpsCarOverlay}
                pointerEvents="none"
                collapsable={false}
              >
                <Image
                  source={require("../../../../../assets/images/berries-car-top-transparent.png")}
                  resizeMode="contain"
                  style={styles.driverGpsCarOverlayImage}
                />
              </View>
            </Marker>
          ) : null}
        </>
      </MapView>

      {!gpsReady && !driverPoint ? (
        <View style={styles.gpsWarningCard} pointerEvents="none">
          <MaterialCommunityIcons
            name="crosshairs-question"
            size={16}
            color="#ffffff"
          />
          <Text style={styles.gpsWarningText}>
            GPS is still warming up. Dashboard is open.
          </Text>
        </View>
      ) : null}

      {/* 🚨 Driver Navigation Instruction Card - Google Maps Style */}
      {navigationStarted && navigationSnapshot?.isNavigating ? (
        <GoogleMapsInstructionCard
          visible={navigationStarted && !!navigationSnapshot}
          sign={maneuverInfo.sign}
          distance={maneuverInfo.distance}
          instruction={maneuverInfo.title}
          roadName={maneuverInfo.road}
          roadShield={maneuverInfo.roadShield}
          laneGuidance={maneuverInfo.laneIcons}
          laneText={maneuverInfo.laneText}
          nextInstruction={maneuverInfo.nextInstruction || maneuverInfo.nextRoadName || undefined}
          nextDistance={maneuverInfo.nextDistance || undefined}
          nextSign={maneuverInfo.nextSign}
        />
      ) : null}

      {/* ENTERPRISE: Request Countdown Overlay */}
      {requestCountdown !== null && requestCountdown > 0 && (
        <View style={styles.countdownOverlay} pointerEvents="none">
          <View style={styles.countdownCard}>
            <Text style={styles.countdownTitle}>Request Expires In</Text>
            <Text style={styles.countdownNumber}>{requestCountdown}</Text>
            <Text style={styles.countdownUnit}>seconds</Text>
          </View>
        </View>
      )}

      <View style={styles.cameraControlsStack}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={driverVoiceEnabled ? "Mute voice directions" : "Hear voice directions"}
          style={[
            styles.cameraControlButton,
            driverVoiceEnabled ? styles.cameraControlButtonActive : null,
          ]}
          hitSlop={10}
          onPress={toggleDriverVoice}
        >
          <MaterialCommunityIcons
            name={driverVoiceEnabled ? "microphone" : "microphone-off"}
            size={21}
            color="#fff"
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Toggle map compass"
          style={[
            styles.cameraControlButton,
            navigationControls?.bearingMode === "north"
              ? styles.cameraControlButtonActive
              : null,
          ]}
          hitSlop={10}
          onPress={toggleCompass}
        >
          <MaterialCommunityIcons
            name={(navigationControls?.bearingMode || cameraControl?.bearingMode) === "north" ? "compass" : "navigation-variant"}
            size={21}
            color="#fff"
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Recenter driver map"
          style={styles.cameraControlButtonPrimary}
          hitSlop={12}
          onPress={recenterMap}
        >
          <MaterialCommunityIcons name="crosshairs-gps" size={22} color="#fff" />
        </Pressable>
      </View>

      {routeChoices.length > 1 && !navigationStarted ? (
        <View style={styles.routeChoiceOverlay}>
          <View style={styles.routeChoicePanel}>
            <Text style={styles.routeChoiceTitle}>Choose one of 3 routes</Text>
            <Text style={styles.routeChoiceSubtitle} numberOfLines={2}>
              Review the available route options, traffic, and distance before you start.
            </Text>
            {routeChoices.map((choice) => (
              <Pressable
                key={choice.id}
                style={[
                  styles.routeChoiceOption,
                  choice.id === "primary" ? styles.routeChoiceOptionPrimary : null,
                ]}
                disabled={routeChoiceLoading}
                onPress={() => chooseRouteAlternative(choice.id)}
              >
                <View style={styles.routeChoiceRow}>
                  <View>
                    <Text style={styles.routeChoiceName}>{choice.summary}</Text>
                    <Text style={styles.routeChoiceMeta} numberOfLines={1}>
                      {choice.distanceText} • {choice.durationText}
                    </Text>
                  </View>
                  <Text style={styles.routeChoiceBadge}>
                    {choice.trafficDelaySeconds > 0
                      ? `+${Math.round(choice.trafficDelaySeconds / 60)} min`
                      : "Best"}
                  </Text>
                </View>
              </Pressable>
            ))}
            <Pressable
              style={[styles.routeChoiceButton, routeChoiceLoading ? { opacity: 0.7 } : null]}
              disabled={routeChoiceLoading}
              onPress={() => chooseRouteAlternative("primary")}
            >
              <Text style={styles.routeChoiceButtonText}>
                {routeChoiceLoading ? "Starting navigation..." : "Navigate fastest route"}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {!dashboardOpen ? (
        <>
          <Pressable style={styles.openBubble} onPress={openDashboard}>
            <MaterialCommunityIcons name="close" size={28} color="#ffffff" />
          </Pressable>
          <View style={activeTrip ? styles.mapActionOnlyCard : styles.mapBottomCard}>
            {!activeTrip ? (
              <View style={styles.mapBottomTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.mapMini}>INCOMING REQUESTS</Text>
                  <Text style={styles.mapBig}>{`${localRequests.length} nearby`}</Text>
                  <Text style={styles.mapAddress}>
                    {localRequests[0]?.pickup_address || "Waiting for requests"}
                  </Text>
                </View>
               <Text style={styles.mapMoney}>
  {money(
    mapRequest 
      ? ('estimated_fare' in mapRequest 
          ? mapRequest.estimated_fare 
          : 'fareAmount' in mapRequest 
            ? mapRequest.fareAmount 
            : 0)
      : 0,
    mapRequest 
      ? ('estimated_currency' in mapRequest 
          ? mapRequest.estimated_currency 
          : 'currency' in mapRequest 
            ? mapRequest.currency 
            : 'TWD')
      : 'TWD',
  )}
</Text>
              </View>
            ) : null}
            {activeTrip ? (
              <>
                <View style={styles.tripQuickActions}>
                  {nextTripAction ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={nextTripAction.label}
                      hitSlop={{ top: 18, bottom: 18, left: 14, right: 14 }}
                      style={[
                        nextTripAction.nextStatus === "arrived"
                          ? styles.tripArrivedBtn
                          : nextTripAction.nextStatus === "completed"
                            ? styles.tripCompleteBtn
                            : styles.tripStartBtn,
                        statusSaving ? styles.tripActionSaving : null,
                      ]}
                      disabled={!!statusSaving}
                      onPress={() =>
                        updateTripStatus(nextTripAction.nextStatus)
                      }
                    >
                      <Text style={styles.tripSmallText}>
                        {statusSaving === nextTripAction.nextStatus
                          ? "Updating…"
                          : nextTripAction.label}
                      </Text>
                    </Pressable>
                  ) : null}
                  {showCancelTripAction ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Cancel trip"
                      hitSlop={{ top: 18, bottom: 18, left: 14, right: 14 }}
                      style={[
                        styles.tripSmallBtnDanger,
                        statusSaving ? styles.tripActionSaving : null,
                      ]}
                      disabled={!!statusSaving}
                      onPress={() => updateTripStatus("cancelled")}
                    >
                      <Text style={styles.tripSmallText}>
                        {statusSaving === "cancelled" ? "Cancelling…" : "Cancel"}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </>
            ) : !providerAccessBlocked && localRequests[0] ? (
              <View style={styles.mapRequestActions}>
                <Pressable
                  style={[
                    styles.mapAcceptBtn,
                    { flex: 1 },
                    acceptingId ? { opacity: 0.65 } : null,
                  ]}
                  disabled={!!acceptingId}
                  onPress={() => acceptRequest(localRequests[0])}
                >
                  <Text style={styles.mapAcceptText}>
                    {"Accept"}
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.mapCancelBtn,
                    acceptingId ? { opacity: 0.65 } : null,
                  ]}
                  disabled={!!acceptingId}
                  onPress={() => cancelNearbyRequest(localRequests[0])}
                >
                  <Text style={styles.mapCancelText}>Cancel</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </>
      ) : null}

      {dashboardMounted ? (
        <Animated.View
          pointerEvents={dashboardOpen ? "auto" : "none"}
          style={[
            styles.dashboardSheet,
            {
              opacity: dashboardOpacity,
              transform: [{ translateY: dashboardY }],
            },
          ]}
        >
          <Header
            title="Driver Dashboard"
            subtitle={displayName(provider)}
            onToggleDashboard={closeDashboard}
            toggleIcon="dots-horizontal"
          />
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor="#ffffff"
              />
            }
          >
            <View style={styles.profileCard}>
              {selfieUrl ? (
                <Image source={{ uri: selfieUrl }} style={styles.avatar} />
              ) : (
                <View style={styles.avatarIcon}>
                  <MaterialCommunityIcons
                    name="account-tie-outline"
                    size={24}
                    color="#ffffff"
                  />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{displayName(provider)}</Text>
                <Text style={styles.sub}>
                  {provider.phone || provider.email || "No contact saved"}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: statusBg(provider.verification_status) },
                ]}
              >
                <Text
                  style={[
                    styles.statusBadgeText,
                    { color: statusColor(provider.verification_status) },
                  ]}
                >
                  {provider.verification_status || "pending"}
                </Text>
              </View>
            </View>

            <View style={styles.grid}>
              <Summary
                icon="shield-check-outline"
                label="Approved"
                value={approved ? "Yes" : "No"}
              />
              <Summary
                icon="car-outline"
                label="Vehicle"
                value={vehicleIsApproved(activeVehicle) ? "Ready" : "Pending"}
              />
              <Summary
                icon="map-marker-radius-outline"
                label="Online"
                value={provider.is_available ? "On" : "Off"}
              />
              <Summary
                icon="clipboard-text-outline"
                label="Trips"
                value={localTrips.length}
              />
            </View>

            <View style={styles.onlineRow}>
              <Pressable
                style={[
                  styles.onlineBtn,
                  provider.is_available ? styles.offlineBtn : null,
                  providerAccessBlocked && !provider.is_available
                    ? styles.disabledBtn
                    : null,
                ]}
                disabled={
                  savingOnline ||
                  (providerAccessBlocked && !provider.is_available)
                }
                onPress={toggleOnline}
              >
                <MaterialCommunityIcons
                  name={
                    provider.is_available
                      ? "toggle-switch"
                      : "toggle-switch-off-outline"
                  }
                  size={22}
                  color="#ffffff"
                />
                <Text style={styles.onlineText}>
                  {savingOnline
                    ? "Updating..."
                    : provider.is_available
                      ? "Go Offline"
                      : "Go Online"}
                </Text>
              </Pressable>
              <Pressable style={styles.mapBtn} onPress={closeDashboard}>
                <MaterialCommunityIcons
                  name="map-marker-path"
                  size={17}
                  color="#ffffff"
                />
                <Text style={styles.mapBtnText}>Map</Text>
              </Pressable>
            </View>

            {/* ENTERPRISE: Driver Earnings Card */}
            <View style={styles.earningsCard}>
              <View style={styles.earningsHeader}>
                <MaterialCommunityIcons name="cash-multiple" size={20} color="#93c5fd" />
                <Text style={styles.earningsTitle}>Driver Earnings</Text>
                <Text style={styles.earningsTime}>
                  Updated {new Date(driverEarnings.lastUpdated).toLocaleTimeString()}
                </Text>
              </View>
              <Text style={styles.earningsTotal}>
                {money(driverEarnings.total, driverEarnings.currency)}
              </Text>
              <View style={styles.earningsBreakdown}>
                <View style={styles.earningsItem}>
                  <Text style={styles.earningsLabel}>Today</Text>
                  <Text style={styles.earningsValue}>{money(driverEarnings.today, driverEarnings.currency)}</Text>
                </View>
                <View style={styles.earningsItem}>
                  <Text style={styles.earningsLabel}>This Week</Text>
                  <Text style={styles.earningsValue}>{money(driverEarnings.week, driverEarnings.currency)}</Text>
                </View>
                <View style={styles.earningsItem}>
                  <Text style={styles.earningsLabel}>This Month</Text>
                  <Text style={styles.earningsValue}>{money(driverEarnings.month, driverEarnings.currency)}</Text>
                </View>
              </View>
            </View>

            {debtAmount > 0 ? (
              <View
                style={
                  dashboardBlocked
                    ? styles.debtLockCard
                    : requestBlocked
                      ? styles.debtBlockCard
                      : styles.debtWarningCard
                }
              >
                <MaterialCommunityIcons
                  name={
                    dashboardBlocked
                      ? "account-cancel"
                      : requestBlocked
                        ? "account-lock"
                        : "alert-circle"
                  }
                  size={18}
                  color="#ffffff"
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.debtCardTitle}>
                    {dashboardBlocked
                      ? "Provider payment required"
                      : requestBlocked
                        ? "Requests blocked"
                        : "Payment warning"}
                  </Text>
                  <Text style={styles.debtCardText}>
                    {dashboardBlocked
                      ? "Pay your Berries platform debt to unlock this provider dashboard."
                      : requestBlocked
                        ? "Pay your Berries platform debt to receive requests again."
                        : "You have platform debt. Please pay before it blocks incoming requests."}
                  </Text>
                </View>
                <Pressable style={styles.payDebtBtn} onPress={openDebtWallet}>
                  <Text style={styles.payDebtText}>Pay</Text>
                </Pressable>
              </View>
            ) : null}

            {localRequests.length > 0 && !activeTrip ? (
              <Pressable
                style={styles.incomingFloatCard}
                onPress={closeDashboard}
              >
                <MaterialCommunityIcons
                  name="bell-ring-outline"
                  size={18}
                  color="#ffffff"
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.incomingTitle}>Incoming request</Text>
                  <Text style={styles.incomingSub} numberOfLines={1}>
                    {localRequests[0].pickup_address || "Pickup"} •{" "}
                    {formatKm(localRequests[0].distance_km)}
                  </Text>
                </View>
                <Text style={styles.incomingMoney}>
                  {money(
                    localRequests[0].estimated_fare,
                    localRequests[0].estimated_currency || localRequests[0].currency,
                  )}
                </Text>
              </Pressable>
            ) : null}

            {!readyToWork ? (
              <View style={styles.notice}>
                <MaterialCommunityIcons
                  name="information-outline"
                  size={17}
                  color="#93c5fd"
                />
                <Text style={styles.noticeText}>
                  Complete driver approval and vehicle approval before receiving
                  ride requests.
                </Text>
              </View>
            ) : null}

            <TabBar active={tab} onChange={setTab} />

            {tab === "home" ? <HomeTab provider={provider} /> : null}
            {tab === "vehicle" ? (
              <VehicleTab vehicle={activeVehicle} vehicleUrl={vehicleUrl} />
            ) : null}
            {tab === "wallet" ? (
              <WalletTab
                balance={driverBalance}
                completed={completedTrips.length}
                currency={
                  completedTrips[0]?.currency ||
                  completedTrips[0]?.estimated_currency ||
                  ""
                }
              />
            ) : null}
            {tab === "incoming" ? (
              <RequestsTab
                provider={provider}
                approved={readyToWork}
                requests={localRequests}
                acceptingId={acceptingId}
                onAccept={acceptRequest}
                onCancel={cancelNearbyRequest}
                requestBlocked={requestBlocked}
                debtAmount={debtAmount}
                debtCurrency={wallet?.currency || ""}
                daysInDebt={daysInDebt}
                onPayDebt={openDebtWallet}
              />
            ) : null}
            {tab === "trips" ? (
              <TripsTab trips={localTrips} onOpenTrip={closeDashboard} />
            ) : null}
            {tab === "settings" ? <SettingsTab /> : null}

            <View style={{ height: 24 }} />
          </ScrollView>
        </Animated.View>
      ) : null}

      {completionOpen && completedTrip ? (
        <View style={styles.completionOverlay}>
          <View style={styles.completionCard}>
            <View style={styles.completionIcon}>
              <MaterialCommunityIcons name="check-bold" size={30} color="#ffffff" />
            </View>
            <Text style={styles.completionTitle}>Trip Completed</Text>
            <Text style={styles.completionSub}>
              Confirm payment to close this trip.
            </Text>
            <View style={styles.completionRow}>
              <Text style={styles.completionLabel}>Fare</Text>
              <Text style={styles.completionValue}>
                {money(
                  completedTrip.estimated_fare,
                  completedTrip.estimated_currency || completedTrip.currency,
                )}
              </Text>
            </View>
            <View style={styles.completionRow}>
              <Text style={styles.completionLabel}>Driver earning</Text>
              <Text style={styles.completionValue}>
                {money(
                  Number(completedTrip.estimated_fare || 0) * 0.8,
                  completedTrip.estimated_currency || completedTrip.currency,
                )}
              </Text>
            </View>
            <View style={styles.completionRow}>
              <Text style={styles.completionLabel}>Platform commission</Text>
              <Text style={styles.completionValue}>
                {money(
                  Number(completedTrip.estimated_fare || 0) * 0.2,
                  completedTrip.estimated_currency || completedTrip.currency,
                )}
              </Text>
            </View>
            <Pressable
              style={[
                styles.confirmPaymentBtn,
                confirmingPayment && { opacity: 0.6 },
              ]}
              disabled={confirmingPayment}
              onPress={confirmCompletionPayment}
            >
              {confirmingPayment ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.confirmPaymentText}>Confirm Payment</Text>
              )}
            </Pressable>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

// --- HELPERS (displayName, Header, Summary, Tabs, etc.) ---

function displayName(provider?: ProviderProfile | null) {
  return provider?.display_name || provider?.full_name || "Driver";
}

function Header({
  title,
  subtitle,
  onToggleDashboard,
  toggleIcon,
}: {
  title: string;
  subtitle: string;
  onToggleDashboard: () => void;
  toggleIcon: keyof typeof MaterialCommunityIcons.glyphMap;
}) {
  return (
    <View style={styles.header}>
      <Pressable
        style={styles.backBtn}
        onPress={() =>
          router.replace("/company-stack/berries-services/ride" as any)
        }
      >
        <MaterialCommunityIcons name="arrow-left" size={22} color="#ffffff" />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle}>{title}</Text>
        <Text style={styles.headerSub}>{subtitle}</Text>
      </View>
      <Pressable style={styles.backBtn} onPress={onToggleDashboard}>
        <MaterialCommunityIcons name={toggleIcon} size={22} color="#ffffff" />
      </Pressable>
    </View>
  );
}

function Summary({
  icon,
  label,
  value,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.summaryCard}>
      <MaterialCommunityIcons name={icon} size={17} color="#93c5fd" />
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function TabBar({
  active,
  onChange,
}: {
  active: TabKey;
  onChange: (tab: TabKey) => void;
}) {
  const tabs: {
    key: TabKey;
    label: string;
    icon: keyof typeof MaterialCommunityIcons.glyphMap;
  }[] = [
    { key: "home", label: "Home", icon: "view-dashboard-outline" },
    { key: "vehicle", label: "Vehicle", icon: "car-outline" },
    { key: "wallet", label: "Wallet", icon: "wallet-outline" },
    { key: "incoming", label: "Incoming", icon: "clipboard-text-outline" },
    { key: "trips", label: "Trips", icon: "history" },
    { key: "settings", label: "Settings", icon: "cog-outline" },
  ];
  return (
    <View style={styles.tabs}>
      {tabs.map((item) => {
        const selected = active === item.key;
        return (
          <Pressable
            key={item.key}
            style={[styles.tabBtn, selected && styles.tabBtnActive]}
            onPress={() => onChange(item.key)}
          >
            <MaterialCommunityIcons
              name={item.icon}
              size={15}
              color={selected ? "#ffffff" : "#94a3b8"}
            />
            <Text style={[styles.tabText, selected && styles.tabTextActive]}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function HomeTab({ provider }: { provider: ProviderProfile }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Driver Profile</Text>
      <InfoRow label="Name" value={displayName(provider)} />
      <InfoRow label="Phone" value={provider.phone || "Not saved"} />
      <InfoRow
        label="Service Area"
        value={provider.service_area || "Not saved"}
      />
      <InfoRow label="Approved At" value={formatDate(provider.approved_at)} />
    </View>
  );
}

function VehicleTab({
  vehicle,
  vehicleUrl,
}: {
  vehicle: VehicleRow | null;
  vehicleUrl: string;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Vehicle</Text>
      {!vehicle ? (
        <>
          <Text style={styles.emptyText}>No vehicle registered yet.</Text>
          <Pressable
            style={styles.primaryBtn}
            onPress={() =>
              router.push(
                "/company-stack/berries-services/ride/provider/vehicle-register" as any,
              )
            }
          >
            <Text style={styles.primaryText}>Register vehicle</Text>
          </Pressable>
        </>
      ) : (
        <>
          {vehicleUrl ? (
            <Image source={{ uri: vehicleUrl }} style={styles.vehicleImage} />
          ) : null}
          <InfoRow
            label="Vehicle"
            value={`${vehicle.make || "Vehicle"} ${vehicle.model || ""}`}
          />
          <InfoRow label="Plate" value={vehicle.plate_number || "Not saved"} />
          <InfoRow label="Type" value={vehicle.vehicle_type || "Not saved"} />
          <InfoRow label="Seats" value={vehicle.seats || "Not saved"} />
          <InfoRow
            label="Status"
            value={vehicle.vehicle_verification_status || "pending"}
          />
        </>
      )}
    </View>
  );
}

function WalletTab({
  balance,
  completed,
  currency,
}: {
  balance: number;
  completed: number;
  currency?: string | null;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Driver Wallet</Text>
      <View style={styles.walletCard}>
        <Text style={styles.walletLabel}>Estimated balance</Text>
        <Text style={styles.walletValue}>{money(balance, currency)}</Text>
        <Text style={styles.walletSub}>From completed ride earnings</Text>
      </View>
      <InfoRow label="Completed Trips" value={completed} />
    </View>
  );
}

function RequestsTab({
  provider,
  approved,
  requests,
  acceptingId,
  onAccept,
  onCancel,
  requestBlocked,
  debtAmount,
  debtCurrency,
  daysInDebt,
  onPayDebt,
}: {
  provider: ProviderProfile;
  approved: boolean;
  requests: RideRequestRow[];
  acceptingId: string;
  onAccept: (request: RideRequestRow) => void;
  onCancel: (request: RideRequestRow) => void;
  requestBlocked: boolean;
  debtAmount: number;
  debtCurrency: string;
  daysInDebt: number;
  onPayDebt: () => void;
}) {
  if (!approved) {
    return (
      <View style={styles.section}>
        <Text style={styles.emptyText}>
          Approval is required before receiving requests.
        </Text>
      </View>
    );
  }
  if (requestBlocked) {
    return (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Incoming Requests</Text>
        <Text style={styles.emptyText}>
          Incoming requests are blocked because your Berries platform debt is
          unpaid for {daysInDebt} days.
        </Text>
        <Text style={styles.debtInlineText}>
          Debt: {money(debtAmount, debtCurrency)}
        </Text>
        <Pressable style={styles.primaryBtn} onPress={onPayDebt}>
          <Text style={styles.primaryText}>Pay Platform Debt</Text>
        </Pressable>
      </View>
    );
  }
  if (!provider.is_available) {
    return (
      <View style={styles.section}>
        <Text style={styles.emptyText}>
          Go online to see nearby ride requests.
        </Text>
      </View>
    );
  }
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Incoming Requests</Text>
      {requests.length === 0 ? (
        <Text style={styles.emptyText}>No nearby requests right now.</Text>
      ) : (
        requests.map((request) => (
          <View key={request.id} style={styles.requestCard}>
            <Text style={styles.cardTitle}>Ride Request</Text>
            <Text style={styles.cardText} numberOfLines={2}>
              {request.pickup_address || "Pickup"} to{" "}
              {request.dropoff_address || "Destination"}
            </Text>
            <Text style={styles.cardText}>
              {request.distance_km
                ? `${request.distance_km.toFixed(1)} km away`
                : "Distance not available"}
            </Text>
            <Text style={styles.cardMoney}>
              {money(
                request.estimated_fare,
                request.estimated_currency || request.currency,
              )}
            </Text>
            <View style={styles.requestActionRow}>
              <Pressable
                style={[
                  styles.acceptBtn,
                  { flex: 1 },
                  (acceptingId === request.id || requestBlocked) && {
                    opacity: 0.65,
                  },
                ]}
                onPress={() => onAccept(request)}
                disabled={!!acceptingId || requestBlocked}
              >
                <Text style={styles.acceptText}>Accept</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.cancelRequestBtn,
                  acceptingId ? { opacity: 0.65 } : null,
                ]}
                onPress={() => onCancel(request)}
                disabled={!!acceptingId}
              >
                <Text style={styles.cancelRequestText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        ))
      )}
    </View>
  );
}

function TripsTab({
  trips,
  onOpenTrip,
}: {
  trips: RideRequestRow[];
  onOpenTrip: () => void;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Trips</Text>
      {trips.length === 0 ? (
        <Text style={styles.emptyText}>No trips yet.</Text>
      ) : (
        trips.slice(0, 8).map((trip) => (
          <Pressable key={trip.id} style={styles.tripRow} onPress={onOpenTrip}>
            <MaterialCommunityIcons
              name="map-marker-path"
              size={17}
              color="#93c5fd"
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>{trip.status || "Trip"}</Text>
              <Text style={styles.cardText} numberOfLines={1}>
                {trip.pickup_address || "Pickup"} to{" "}
                {trip.dropoff_address || "Destination"}
              </Text>
            </View>
            <MaterialCommunityIcons
              name="chevron-right"
              size={18}
              color="#94a3b8"
            />
          </Pressable>
        ))
      )}
    </View>
  );
}

function SettingsTab() {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>Settings</Text>
      <ActionRow
        icon="account-cog-outline"
        text="Driver profile settings"
        onPress={() => {}}
      />
      <ActionRow icon="car-cog" text="Vehicle settings" onPress={() => {}} />
      <ActionRow
        icon="bell-outline"
        text="Notifications"
        onPress={() => router.push("/company-stack/berries-services/notifications" as any)}
      />
      <ActionRow
        icon="shield-check-outline"
        text="Verification status"
        onPress={() => {}}
      />
      <ActionRow icon="logout" text="Go offline" onPress={() => {}} />
    </View>
  );
}

function ActionRow({
  icon,
  text,
  onPress,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  text: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.smallAction} onPress={onPress}>
      <MaterialCommunityIcons name={icon} size={16} color="#93c5fd" />
      <Text style={styles.smallActionText}>{text}</Text>
      <MaterialCommunityIcons name="chevron-right" size={16} color="#94a3b8" />
    </Pressable>
  );
}

function InfoRow({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

// --- STYLES (Kept exactly as you had them) ---

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: DARK },
  safePlain: { flex: 1, backgroundColor: DARK },
  map: { ...StyleSheet.absoluteFillObject, backgroundColor: "#073555" },

  dashboardSheet: {
    position: "absolute",
    left: 10,
    right: 10,
    top: Platform.OS === "ios" ? 48 : 24,
    bottom: 12,
    borderRadius: 28,
    overflow: "hidden",
    backgroundColor: CARD_GLASS,
    borderWidth: 1,
    borderColor: BORDER,
    zIndex: 30,
    elevation: 30,
  },

  openBubble: {
    position: "absolute",
    top: Platform.OS === "ios" ? 58 : 28,
    right: 16,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: GLASS_DARK,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 50,
    elevation: 50,
  },

  mapBottomCard: {
    position: "absolute",
    left: 28,
    right: 28,
    bottom: 12,
    borderRadius: 18,
    backgroundColor: "rgba(15,23,42,0.68)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
    paddingHorizontal: 9,
    paddingTop: 7,
    paddingBottom: 7,
    zIndex: 40,
    elevation: 40,
  },
  mapActionOnlyCard: {
    position: "absolute",
    left: 28,
    right: 28,
    bottom: Platform.OS === "ios" ? 26 : 18,
    zIndex: 220,
    elevation: 220,
  },
  routeChoiceOverlay: {
    position: "absolute",
    left: 16,
    right: 16,
    top: Platform.OS === "ios" ? 88 : 68,
    borderRadius: 22,
    backgroundColor: "rgba(15,23,42,0.96)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
    padding: 16,
    zIndex: 60,
    elevation: 60,
  },
  routeChoicePanel: {
    flexDirection: "column",
    gap: 12,
  },
  routeChoiceTitle: {
    color: "#f8fafc",
    fontSize: 16,
    fontWeight: "900",
  },
  routeChoiceSubtitle: {
    color: "#cbd5e1",
    fontSize: 12,
    lineHeight: 18,
  },
  routeChoiceOption: {
    borderRadius: 16,
    backgroundColor: "rgba(30,41,59,0.90)",
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.18)",
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  routeChoiceOptionPrimary: {
    borderColor: "#7dd3fc",
  },
  routeChoiceRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  routeChoiceName: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },
  routeChoiceMeta: {
    color: "#94a3b8",
    fontSize: 11,
    marginTop: 4,
  },
  routeChoiceBadge: {
    color: "#93c5fd",
    fontSize: 11,
    fontWeight: "900",
  },
  routeChoiceButton: {
    marginTop: 4,
    borderRadius: 999,
    backgroundColor: "#2563eb",
    paddingVertical: 13,
    alignItems: "center",
  },
  routeChoiceButtonText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },
  mapBottomTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },
  tripStatsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 4,
    minHeight: 34,
  },
  tripStatItem: {
    flex: 1,
    alignItems: "center",
  },
  tripStatValue: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },
  tripStatLabel: {
    marginTop: 0,
    color: "#cbd5e1",
    fontSize: 7,
    fontWeight: "800",
  },
  tripStatDivider: {
    width: 1,
    height: 24,
    backgroundColor: "rgba(255,255,255,0.16)",
  },
  mapMini: { color: "#93c5fd", fontSize: 8, fontWeight: "900" },
  mapBig: { marginTop: 1, color: "#ffffff", fontSize: 16, fontWeight: "900" },
  mapMoney: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  mapAddress: {
    marginTop: 1,
    color: "#e5e7eb",
    fontSize: 8,
    fontWeight: "800",
  },
  mapRequestActions: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  mapAcceptBtn: {
    marginTop: 12,
    minHeight: 42,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  mapCancelBtn: {
    borderRadius: 999,
    minHeight: 40,
    paddingHorizontal: 16,
    backgroundColor: "rgba(239,68,68,0.18)",
    borderWidth: 1,
    borderColor: "rgba(248,113,113,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  mapCancelText: {
    color: "#fecaca",
    fontSize: 11,
    fontWeight: "900",
  },
  mapAcceptText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },

  laneSignsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 3,
  },
  maneuverCompactIconBox: {
    width: 0,
    height: 0,
  },
  maneuverCompactTextWrap: { minWidth: 0 },
  maneuverCompactDistance: {
    color: "#ffffff",
    fontSize: 19,
    fontWeight: "900",
    lineHeight: 23,
  },
  maneuverCompactTitle: {
    marginTop: 0,
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
  },
  maneuverCompactRoad: {
    marginTop: 0,
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },

  maneuverCard: {
    marginTop: 10,
    borderRadius: 22,
    backgroundColor: "rgba(15,23,42,0.88)",
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  maneuverIconBox: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  maneuverDistance: { color: "#93c5fd", fontSize: 10, fontWeight: "900" },
  maneuverTitle: {
    marginTop: 2,
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "900",
  },
  maneuverRoad: {
    marginTop: 2,
    color: "#cbd5e1",
    fontSize: 10,
    fontWeight: "800",
  },
  laneRow: { marginTop: 8, flexDirection: "row", gap: 5 },
  laneMuted: {
    flex: 1,
    height: 5,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  laneActive: {
    flex: 1,
    height: 5,
    borderRadius: 999,
    backgroundColor: BLUE,
  },
  laneText: { marginTop: 5, color: "#e5e7eb", fontSize: 9, fontWeight: "800" },

  tripQuickActions: {
    marginTop: 7,
    flexDirection: "row",
    gap: 7,
    position: "relative",
    zIndex: 230,
    elevation: 230,
  },
  tripArrivedBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: 999,
    backgroundColor: "#f59e0b",
    borderWidth: 1,
    borderColor: "#fcd34d",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 231,
    elevation: 231,
  },
  tripStartBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: 999,
    backgroundColor: "#0891b2",
    borderWidth: 1,
    borderColor: "#67e8f9",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 231,
    elevation: 231,
  },
  tripCompleteBtn: {
    flex: 1,
    minHeight: 56,
    borderRadius: 999,
    backgroundColor: "#16a34a",
    borderWidth: 1,
    borderColor: "#86efac",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 231,
    elevation: 231,
  },
  tripSmallBtnDanger: {
    flex: 1,
    minHeight: 56,
    borderRadius: 999,
    backgroundColor: "#dc2626",
    borderWidth: 1,
    borderColor: "#fca5a5",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 231,
    elevation: 231,
  },
  tripActionSaving: { opacity: 0.72 },
  tripSmallText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },

  driverGpsDotOuter: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(15,103,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.85)",
  },
  driverGpsDotInner: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: BLUE,
    borderWidth: 2,
    borderColor: "#ffffff",
  },

  // Small car drawn directly over the same raw GPS coordinate as the native
  // blue location dot. Its rotation follows the live GPS/travel heading while
  // the camera applies the same bearing to the map, keeping the route ahead.
  driverGpsCarOverlay: {
    // Match the client live-driver car footprint. This also covers the native
    // white GPS accuracy halo while keeping showsUserLocation enabled as the
    // authoritative location source.
    width: 52,
    height: 68,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
  },
  driverGpsCarOverlayImage: {
    width: 44,
    height: 60,
    resizeMode: "contain",
  },

  driverCarMarkerShell: {
    width: 88,
    height: 88,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 9999,
    elevation: 9999,
  },
  driverCarImage: {
    width: 48,
    height: 66,
    resizeMode: "contain",
  },
  driverMapMarkerWrap: {
    width: 58,
    height: 74,
    borderRadius: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
    borderWidth: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  driverMapMarkerWrapDefault: {
    backgroundColor: "transparent",
  },
  driverMapMarkerWrapIdle: {
    backgroundColor: "transparent",
  },
  driverMapMarkerWrapActive: {
    backgroundColor: "transparent",
  },
  carImage: {
    width: 44,
    height: 60,
    resizeMode: "contain",
  },
  carImageIdle: {
    width: 40,
    height: 56,
    resizeMode: "contain",
  },
  carImageNavigation: {
    width: 46,
    height: 64,
    resizeMode: "contain",
  },
  liveDriverCarImage: {
    width: 46,
    height: 64,
    resizeMode: "contain",
  },
  driverFixedCarWrap: {
    position: "absolute",
    left: "50%",
    bottom: 214,
    width: 54,
    height: 82,
    marginLeft: -27,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 80,
    elevation: 80,
  },
  driverFixedCarImage: {
    width: 48,
    height: 74,
    resizeMode: "contain",
  },
  pickupPin: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#16a34a",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  dropPin: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#111827",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  routeTurnArrowWrap: {
    width: 34,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#020617",
    shadowOpacity: 0.72,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 8,
  },
  maneuverTurnPin: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    borderWidth: 2,
    borderColor: "#0f172a",
    alignItems: "center",
    justifyContent: "center",
  },
  requestPin: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#f97316",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },

  maneuverThenRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 2,
  },
  maneuverThenText: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 10,
    fontWeight: "700",
    marginRight: 4,
  },
  maneuverThenRoad: {
    color: "#FFFFFF",
    fontSize: 11,
    fontWeight: "700",
    marginLeft: 4,
    flex: 1,
  },

  header: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "rgba(15,23,42,0.64)",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: CARD_SOFT,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 15, fontWeight: "900", color: TEXT },
  headerSub: { marginTop: 1, fontSize: 10, fontWeight: "700", color: MUTED },
  content: { padding: 12 },

  profileCard: {
    backgroundColor: CARD_SOFT,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: CARD_SOFT,
  },
  avatarIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: CARD_SOFT,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { fontSize: 13, fontWeight: "900", color: TEXT },
  sub: { marginTop: 2, fontSize: 9, fontWeight: "700", color: MUTED },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  statusBadgeText: {
    fontSize: 9,
    fontWeight: "900",
    textTransform: "capitalize",
  },

  grid: { marginTop: 10, flexDirection: "row", flexWrap: "wrap", gap: 10 },
  summaryCard: {
    width: "48%",
    backgroundColor: CARD_SOFT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
  },
  summaryValue: { marginTop: 7, fontSize: 13, fontWeight: "900", color: TEXT },
  summaryLabel: { marginTop: 1, fontSize: 9, fontWeight: "700", color: MUTED },

  onlineRow: { marginTop: 10, flexDirection: "row", gap: 8 },
  onlineBtn: {
    flex: 1,
    backgroundColor: BLUE,
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  offlineBtn: { backgroundColor: "rgba(255,255,255,0.12)" },
  onlineText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  mapBtn: {
    width: 76,
    backgroundColor: "rgba(255,255,255,0.12)",
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  mapBtnText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },

  debtWarningCard: {
    marginTop: 10,
    backgroundColor: "rgba(245,158,11,0.92)",
    borderRadius: 18,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  debtBlockCard: {
    marginTop: 10,
    backgroundColor: "rgba(239,68,68,0.94)",
    borderRadius: 18,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  debtLockCard: {
    marginTop: 10,
    backgroundColor: "rgba(127,29,29,0.96)",
    borderRadius: 18,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  debtCardTitle: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
  debtCardText: {
    marginTop: 2,
    color: "#fff7ed",
    fontSize: 9,
    lineHeight: 13,
    fontWeight: "800",
  },
  payDebtBtn: {
    backgroundColor: "rgba(255,255,255,0.20)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  payDebtText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  disabledBtn: { opacity: 0.5 },
  debtInlineText: {
    marginTop: 8,
    color: "#fca5a5",
    fontSize: 11,
    fontWeight: "900",
  },

  incomingFloatCard: {
    marginTop: 10,
    backgroundColor: "rgba(249,115,22,0.78)",
    borderRadius: 18,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  incomingTitle: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  incomingSub: {
    marginTop: 2,
    color: "#ffedd5",
    fontSize: 9,
    fontWeight: "700",
  },
  incomingMoney: { color: "#ffffff", fontSize: 11, fontWeight: "900" },

  notice: {
    marginTop: 10,
    backgroundColor: CARD_SOFT,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    flexDirection: "row",
    gap: 7,
  },
  noticeText: {
    flex: 1,
    fontSize: 10,
    lineHeight: 15,
    fontWeight: "700",
    color: MUTED,
  },

  tabs: {
    marginTop: 10,
    backgroundColor: CARD_SOFT,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 6,
    flexDirection: "row",
  },
  tabBtn: {
    flex: 1,
    alignItems: "center",
    borderRadius: 14,
    paddingVertical: 8,
  },
  tabBtnActive: { backgroundColor: "rgba(255,255,255,0.14)" },
  tabText: { marginTop: 2, fontSize: 7.5, fontWeight: "800", color: "#94a3b8" },
  tabTextActive: { color: "#ffffff" },

  section: {
    marginTop: 10,
    backgroundColor: CARD_SOFT,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: TEXT,
    marginBottom: 8,
  },
  infoRow: {
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingVertical: 9,
    flexDirection: "row",
    gap: 10,
  },
  infoLabel: { width: 95, fontSize: 9, fontWeight: "800", color: MUTED },
  infoValue: { flex: 1, fontSize: 10, fontWeight: "900", color: TEXT },

  smallAction: {
    marginTop: 8,
    backgroundColor: CARD_SOFT,
    borderRadius: 14,
    padding: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  smallActionText: {
    flex: 1,
    fontSize: 10,
    fontWeight: "900",
    color: "#93c5fd",
  },
  vehicleImage: {
    width: "100%",
    height: 150,
    borderRadius: 16,
    backgroundColor: CARD_SOFT,
    marginBottom: 10,
  },
  walletCard: {
    backgroundColor: BLUE,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  walletLabel: { fontSize: 10, fontWeight: "800", color: "#dbeafe" },
  walletValue: {
    marginTop: 5,
    fontSize: 20,
    fontWeight: "900",
    color: "#ffffff",
  },
  walletSub: { marginTop: 4, fontSize: 9, fontWeight: "700", color: "#dbeafe" },

  requestCard: {
    marginTop: 8,
    backgroundColor: CARD_SOFT,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 15,
    padding: 11,
  },
  cardTitle: {
    fontSize: 11,
    fontWeight: "900",
    color: TEXT,
    textTransform: "capitalize",
  },
  cardText: {
    marginTop: 3,
    fontSize: 9,
    lineHeight: 13,
    fontWeight: "700",
    color: MUTED,
  },
  cardMoney: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: "900",
    color: "#93c5fd",
  },
  requestActionRow: {
    marginTop: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  acceptBtn: {
    backgroundColor: BLUE,
    borderRadius: 999,
    minHeight: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  acceptText: { fontSize: 10, fontWeight: "900", color: "#ffffff" },
  cancelRequestBtn: {
    minHeight: 36,
    borderRadius: 999,
    paddingHorizontal: 16,
    backgroundColor: "rgba(239,68,68,0.18)",
    borderWidth: 1,
    borderColor: "rgba(248,113,113,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelRequestText: {
    color: "#fecaca",
    fontSize: 10,
    fontWeight: "900",
  },
  tripRow: {
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: CARD_SOFT,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },

  gpsWarningCard: {
    position: "absolute",
    top: 110,
    left: 14,
    right: 14,
    backgroundColor: "rgba(15,23,42,0.86)",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    zIndex: 50,
  },
  gpsWarningText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
    flex: 1,
  },
  cameraControlsStack: {
    position: "absolute",
    right: 14,
    bottom: 136,
    alignItems: "center",
    gap: 10,
    zIndex: 100,
    elevation: 100,
  },
  cameraControlButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(15,23,42,0.90)",
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
    justifyContent: "center",
  },
  cameraControlButtonActive: {
    backgroundColor: "rgba(14,116,144,0.96)",
    borderColor: "#67e8f9",
  },
  cameraControlButtonMini: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(15,23,42,0.86)",
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
    justifyContent: "center",
  },
  cameraControlButtonPrimary: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(15,23,42,0.96)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.28)",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyPage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 22,
  },
  emptyTitle: { marginTop: 8, fontSize: 14, fontWeight: "900", color: TEXT },
  emptyText: {
    marginTop: 4,
    fontSize: 10,
    lineHeight: 15,
    fontWeight: "700",
    color: MUTED,
  },

  debtBigAmount: {
    color: "#ef4444",
    fontSize: 28,
    fontWeight: "900",
    marginTop: 16,
    marginBottom: 6,
  },
  secondaryBtn: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: "#334155",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryText: {
    color: "#cbd5e1",
    fontSize: 10,
    fontWeight: "900",
  },

  primaryBtn: {
    marginTop: 14,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignSelf: "flex-start",
  },
  primaryText: { fontSize: 10, fontWeight: "900", color: "#ffffff" },

  completionOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(2,6,23,0.72)",
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
    zIndex: 200,
    elevation: 200,
  },
  completionCard: {
    width: "100%",
    borderRadius: 26,
    backgroundColor: "#0f172a",
    borderWidth: 1,
    borderColor: BORDER,
    padding: 18,
  },
  completionIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#16a34a",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  completionTitle: {
    marginTop: 12,
    textAlign: "center",
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
  },
  completionSub: {
    marginTop: 4,
    textAlign: "center",
    color: MUTED,
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 14,
  },
  completionRow: {
    borderTopWidth: 1,
    borderTopColor: BORDER,
    paddingVertical: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  gpsLoadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 30,
  },
  gpsLoadingTitle: {
    marginTop: 14,
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
  },
  gpsLoadingText: {
    marginTop: 8,
    color: "#cbd5e1",
    fontSize: 10,
    fontWeight: "700",
    textAlign: "center",
  },
  completionLabel: { color: MUTED, fontSize: 10, fontWeight: "800" },
  completionValue: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
  confirmPaymentBtn: {
    marginTop: 14,
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmPaymentText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },

  // --- NEW STYLES ---
  countdownOverlay: {
    position: "absolute",
    top: 120,
    left: 0,
    right: 0,
    alignItems: "center",
    zIndex: 200,
    elevation: 200,
  },
  countdownCard: {
    backgroundColor: "rgba(239,68,68,0.92)",
    borderRadius: 20,
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.20)",
    alignItems: "center",
  },
  countdownTitle: {
    color: "#fecaca",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
  },
  countdownNumber: {
    color: "#ffffff",
    fontSize: 48,
    fontWeight: "900",
    marginTop: 4,
  },
  countdownUnit: {
    color: "#fecaca",
    fontSize: 10,
    fontWeight: "800",
    marginTop: -4,
  },

  earningsCard: {
    marginTop: 10,
    backgroundColor: "rgba(15,103,255,0.18)",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.25)",
    padding: 12,
  },
  earningsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  earningsTitle: {
    flex: 1,
    color: "#93c5fd",
    fontSize: 12,
    fontWeight: "900",
  },
  earningsTime: {
    color: "#94a3b8",
    fontSize: 8,
    fontWeight: "700",
  },
  earningsTotal: {
    marginTop: 8,
    color: "#ffffff",
    fontSize: 28,
    fontWeight: "900",
  },
  earningsBreakdown: {
    marginTop: 12,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  earningsItem: {
    alignItems: "center",
  },
  earningsLabel: {
    color: "#94a3b8",
    fontSize: 8,
    fontWeight: "800",
  },
  earningsValue: {
    marginTop: 4,
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },
});
