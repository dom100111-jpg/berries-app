// app/company-stack/berries-services/ride/provider/dashboard.tsx
// ENTERPRISE EDITION v5.1 - FULL DRIVER LAYER (Production Ready)
// FIXED: Realtime subscription, Driver online/offline state, Camera controls, Ride Request handling.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import * as Speech from "expo-speech";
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
  Marker,
  Polyline,
  PROVIDER_GOOGLE,
  Region,
} from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";
import { Vibration } from "react-native";

import { supabase } from "../../../../../src/lib/supabase";
import { BERRIES_DRIVER_MAP_STYLE } from "../../../../../src/BerriesMap/BerriesMapStyles";
import { BerriesNavigationEngine } from "../../../../../src/BerriesNavigation/BerriesNavigationEngine";
import { BerriesRouteRenderer } from "../../../../../src/BerriesNavigation/BerriesRouteRenderer";
import { BerriesCameraDirector } from "../../../../../src/BerriesNavigation/BerriesCameraDirector";
import {
  BerriesMapLayerManager,
  BerriesMapRenderPackage,
} from "../../../../../src/BerriesNavigation/BerriesMapLayerManager";
import { BerriesLatLng } from "../../../../../src/BerriesNavigation/NavigationTypes";
import {
  checkBerriesProviderAccess,
  BerriesProviderDebtStatus,
} from "../../../../../src/lib/berriesProviderAccess";
import { useRideStore, RideStatus, RidePaymentMethod, RideRequest } from "../../../../../src/store/useRideStore";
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

// --- NATIVE MAP CONTROLLER ---
class BerriesMapUIController {
  private mapRef: any = null;
  private markerRef: any = null;
  private routeLineRef: any = null;
  private routeRenderer = new BerriesRouteRenderer();
  private lastMarkerPosition: BerriesLatLng | null = null;
  private lastRouteCoords: BerriesLatLng[] | null = null;

  attachMap(map: any, marker: any, routeLine: any) {
    this.mapRef = map;
    this.markerRef = marker;
    this.routeLineRef = routeLine;
  }

  updateRoute(routeCoords: BerriesLatLng[], zoom: number) {
    if (!this.routeLineRef || !routeCoords || routeCoords.length < 2) return;
    if (this.lastRouteCoords && this.arraysEqual(this.lastRouteCoords, routeCoords)) return;
    
    const render = this.routeRenderer.renderRoute({
      routeCoords,
      zoom,
    });
    
    this.routeLineRef.setNativeProps({
      coordinates: render.remaining,
      strokeWidth: render.strokes.lane,
      strokeColor: render.colors.lane,
    });
    
    this.lastRouteCoords = routeCoords;
  }

  updateMarker(coordinate: BerriesLatLng, heading: number) {
    if (!this.markerRef || !coordinate) return;
    if (this.lastMarkerPosition) {
      const dist = this.distanceMeters(this.lastMarkerPosition, coordinate);
      if (dist < 1) return;
    }
    
    this.markerRef.setNativeProps({
      coordinate: { 
        latitude: coordinate.latitude, 
        longitude: coordinate.longitude 
      },
      rotation: heading,
    });
    
    this.lastMarkerPosition = coordinate;
  }

  private distanceMeters(a: BerriesLatLng, b: BerriesLatLng) {
    const EARTH_METERS = 6371000;
    const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
    const dLon = ((b.longitude - a.longitude) * Math.PI) / 180;
    const lat1 = (a.latitude * Math.PI) / 180;
    const lat2 = (b.latitude * Math.PI) / 180;
    const h =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return EARTH_METERS * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }

  private arraysEqual(a: BerriesLatLng[], b: BerriesLatLng[]) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i].latitude !== b[i].latitude || a[i].longitude !== b[i].longitude) {
        return false;
      }
    }
    return true;
  }
}

// --- UTILITIES ---

const BUCKET = "transport-verifications";
const BLUE = "#0f67ff";
const DARK = "#020617";
const TEXT = "#ffffff";
const MUTED = "#cbd5e1";
const BORDER = "rgba(255,255,255,0.16)";
const GLASS_DARK = "rgba(15,23,42,0.84)";
const CARD_GLASS = "rgba(15,23,42,0.76)";
const CARD_SOFT = "rgba(255,255,255,0.10)";
const NEARBY_RADIUS_KM = 25;
const REQUEST_VISIBLE_MINUTES = 30;
const REQUEST_EXPIRY_SECONDS = 30; // Auto-expiry countdown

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
};

type ManeuverInfo = {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  road: string;
  distance: string;
  laneText: string;
  laneIcons?: (keyof typeof MaterialCommunityIcons.glyphMap)[];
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

function getPickupPoint(request?: RideRequestRow | null) {
  return getPoint(request?.pickup_lat, request?.pickup_lng);
}
function getDropoffPoint(request?: RideRequestRow | null) {
  return getPoint(request?.dropoff_lat, request?.dropoff_lng);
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

function formatDurationFromSeconds(value?: number | null) {
  const seconds = Number(value || 0);
  if (!Number.isFinite(seconds) || seconds <= 0) return "--";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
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

function normalizeStatus(status?: string | null) {
  return String(status || "")
    .toLowerCase()
    .trim();
}

function isOpenRequest(status?: string | null) {
  const s = normalizeStatus(status);
  return s === "open" || s === "searching";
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

function isFinishedStatus(status?: string | null) {
  const s = normalizeStatus(status);
  return (
    s === "completed" ||
    s === "cancelled" ||
    s.includes("complete") ||
    s.includes("cancel")
  );
}

function isActiveTripStatus(status?: string | null) {
  const s = normalizeStatus(status);
  return (
    !isFinishedStatus(s) &&
    [
      "accepted",
      "assigned",
      "driver_to_pickup",
      "arrived",
      "picked_up",
      "in_progress",
      "to_dropoff",
      "on_trip",
    ].includes(s)
  );
}

function isPickedUp(status?: string | null) {
  const s = normalizeStatus(status);
  return (
    s === "picked_up" ||
    s === "in_progress" ||
    s === "to_dropoff" ||
    s === "on_trip"
  );
}

function isDriverNavigationStatus(status?: string | null) {
  const s = normalizeStatus(status);
  return (
    s === "driver_to_pickup" ||
    s === "picked_up" ||
    s === "in_progress" ||
    s === "to_dropoff" ||
    s === "on_trip"
  );
}

function getNextAction(status?: string | null) {
  const s = normalizeStatus(status);
  if (s === "accepted" || s === "assigned") {
    return { label: "Start", nextStatus: "driver_to_pickup" };
  }
  if (s === "driver_to_pickup") {
    return { label: "Arrived", nextStatus: "arrived" };
  }
  if (s === "arrived") {
    return { label: "Pick Up", nextStatus: "picked_up" };
  }
  if (isPickedUp(s)) {
    return { label: "Complete", nextStatus: "completed" };
  }
  return null;
}

async function getCurrentDriverPoint() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted)
    throw new Error("Please allow location access to go online.");
  const current = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.BestForNavigation,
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

async function validateRequestId(requestId?: string | null) {
  if (!requestId) return null;

  const { data, error } = await supabase
    .from("berries_ride_requests")
    .select("id")
    .eq("id", requestId)
    .maybeSingle();

  if (error) {
    console.warn("[Provider] Could not validate request_id:", requestId, error.message || error);
    return null;
  }

  if (!data?.id) {
    console.warn("[Provider] request_id is not valid, dropping it from live location payload:", requestId);
  }

  return data?.id || null;
}

// ✅ ADD THIS HELPER FUNCTION BEFORE saveProviderLiveLocation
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
          console.warn("[Provider] Invalid request_id on live location insert:", payload.request_id);
          const safePayload = { ...payload };
          delete safePayload.request_id;

          const { error: safeError } = await supabase.from("transport_live_locations").insert(safePayload);
          if (!safeError) {
            console.log("[Provider] Live location inserted without invalid request_id. It will be associated when the request exists.");
            return { data: null, error: null };
          }

          console.error("[Provider] Retry insert without request_id failed:", safeError);
        }

        console.error(`[Attempt ${attempt}/${maxRetries}] Insert error:`, error);
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
          continue;
        }
        return { data: null, error };
      }

      console.log("✅ Insert successful on attempt", attempt);
      return { data, error: null };
    } catch (catchError) {
      console.error(`[Attempt ${attempt}/${maxRetries}] Connection error:`, catchError);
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
        console.error(`[Attempt ${attempt}/${maxRetries}] Update error:`, error);
        if (attempt < maxRetries) {
          await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
          continue;
        }
        return { error };
      }

      console.log("✅ Update successful on attempt", attempt);
      return { data, error: null };
    } catch (error) {
      console.error(`[Attempt ${attempt}/${maxRetries}] Connection error:`, error);
      if (attempt < maxRetries) {
        await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
      }
    }
  }
  return { error: "All retry attempts failed" };
}

// ✅ MAIN FUNCTION - REPLACE THE OLD ONE WITH THIS
async function saveProviderLiveLocation(
  providerId: string,
  point: Point,
  heading?: number | null,
  speed?: number | null,
  requestId?: string | null,
  accuracy?: number | null,
) {
  try {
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
      console.log("Upsert failed, trying update/insert fallback...");
      
      // If upsert fails, check if record exists
      const { data: existing } = await supabase
        .from("transport_live_locations")
        .select("id")
        .eq("provider_id", providerId)
        .eq("request_id", requestId || null)
        .maybeSingle();

      if (existing?.id) {
        // Record exists - UPDATE it with retry
        console.log("Found existing record, updating...");
        
        const updatePayload = {
          latitude: point.latitude,
          longitude: point.longitude,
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
          console.error("Update failed after all retries:", updateError);
        } else {
          console.log("Location updated successfully");
        }
      } else {
        // Record doesn't exist - INSERT it with retry
        console.log("No existing record, inserting new one...");
        
        const { error: insertError } = await insertWithRetry(
          "transport_live_locations",
          payload,
          3
        );

        if (insertError) {
          console.error("Insert failed after all retries:", insertError);
        } else {
          console.log("Location inserted successfully");
        }
      }
    } else {
      console.log("Location upserted successfully");
    }
  } catch (error) {
    console.error("Save location error:", error);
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
      console.log("[RideRequestHandler] 🔔 New request! (Vibration delivered)");
    } catch (error) {
      console.warn("[RideRequestHandler] Vibration failed:", error);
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
  // Helper function for GPS speed
  function readableGpsSpeed(
    locationSpeed?: number | null,
    previous?: { point: Point; timestamp: number } | null,
    point?: Point | null,
    timestamp?: number,
  ) {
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
  }

  // --- ENTERPRISE: Kalman Filter Instances ---
  const latFilterRef = useRef(new KalmanFilter(0.05, 0.5));
  const lngFilterRef = useRef(new KalmanFilter(0.05, 0.5));

  // --- ENTERPRISE: Dead Reckoning Engine ---
  const deadReckoningRef = useRef(new DeadReckoningEngine());

  // --- ENTERPRISE: Ride Request Handler ---
  const requestHandlerRef = useRef<RideRequestHandler | null>(null);

  const locationWatcherRef = useRef<Location.LocationSubscription | null>(null);
  const providerRef = useRef<ProviderProfile | null>(null);
  const driverPointRef = useRef<Point | null>(null);
  const targetPointRef = useRef<Point | null>(null);
  const activeRequestIdRef = useRef<string | null>(null);
  const declinedRequestIdsRef = useRef<Record<string, boolean>>({});
  const dashboardY = useRef(new Animated.Value(0)).current;
  const dashboardOpacity = useRef(new Animated.Value(1)).current;
  const dashboardOpenRef = useRef(true);
  const followDriverRef = useRef(true);
  const navigationEngineRef = useRef(new BerriesNavigationEngine());
  const cameraDirectorRef = useRef(new BerriesCameraDirector());
  const layerManagerRef = useRef(new BerriesMapLayerManager());
  const motionEngineRef = useRef(navigationEngineRef.current.motion);
  const instructionEngineRef = useRef(navigationEngineRef.current.instruction);
  const signEngineRef = useRef(navigationEngineRef.current.sign);
  const cameraControlEngineRef = useRef(cameraDirectorRef.current.getCameraControl());
  const navigationControlsEngineRef = useRef(navigationEngineRef.current.controls);
  const carAnchorEngineRef = useRef(navigationEngineRef.current.carAnchor);
  const routeRendererRef = useRef(navigationEngineRef.current.routeRenderer);
  const navigationRouteRef = useRef<any>(null);
  const navigationSnapshotRef = useRef<any>(null);
  const navigationStartedRef = useRef(false);
  const routeBuildLockRef = useRef(false);
  const currentNavigationTargetRef = useRef<string | null>(null);
  const spokenMarksRef = useRef<Record<string, boolean>>({});
  const lastVoiceTextRef = useRef("");
  const lastRerouteAtRef = useRef(0);
  const statusLockRef = useRef(false);
  const rawDriverPointRef = useRef<Point | null>(null);
  const lastGpsSampleRef = useRef<{ point: Point; timestamp: number } | null>(
    null,
  );
  const smoothedDriverPointRef = useRef<Point | null>(null);
  const smoothedHeadingRef = useRef(0);
  const smoothedSpeedRef = useRef(0);

  // --- NATIVE CONTROLLER REFS ---
  const mapControllerRef = useRef(new BerriesMapUIController());
  const mapRef = useRef<MapView>(null);
  const routeLineRef = useRef<React.ElementRef<typeof Polyline>>(null);
  const markerRef = useRef<React.ElementRef<typeof Marker>>(null);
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

  const [navigationStarted, setNavigationStarted] = useState(false);
  const [navigationRoute, setNavigationRoute] = useState<any>(null);
  const [navigationSnapshot, setNavigationSnapshot] = useState<any>(null);
  const [routeChoices, setRouteChoices] = useState<any[]>([]);
  const [pendingNavigationRoute, setPendingNavigationRoute] = useState<any>(null);
  const [pendingNavigationDestinationName, setPendingNavigationDestinationName] = useState<string | null>(null);
  const [routeChoiceLoading, setRouteChoiceLoading] = useState(false);
  const [mapZoom, setMapZoom] = useState(16);
  const [followingDriver, setFollowingDriver] = useState(true);
  const [cameraControl, setCameraControl] = useState<any>(null);
  const [navigationControls, setNavigationControls] = useState<any>(
    navigationControlsEngineRef.current.getState(),
  );
  const [carAnchor, setCarAnchor] = useState<any>(null);
  const carAnchorRef = useRef<any>(null);

  const [signedUrls, setSignedUrls] = useState<SignedUrlMap>({});
  const [driverPoint, setDriverPoint] = useState<Point | null>(null);
    const safeDriverPoint: Point = driverPoint || {
    latitude: 24.1477,
    longitude: 120.6736,
  };
  const driverMarkerPoint: Point =
    carAnchor?.markerPosition ||
    carAnchor?.navigationPosition ||
    driverPoint ||
    safeDriverPoint;

  const [driverHeading, setDriverHeading] = useState(0);
  const [completionOpen, setCompletionOpen] = useState(false);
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
  }, [driverPoint]);

  useEffect(() => {
    const manager = layerManagerRef.current;
    const unsubscribe = manager.subscribe((nextPackage) => {
      const key = mapRenderPackageKey(nextPackage);
      if (lastLayerPackageKeyRef.current === key) return;
      lastLayerPackageKeyRef.current = key;
      setMapLayers(nextPackage);
    });
    return unsubscribe;
  }, []);
  useEffect(() => {
    navigationSnapshotRef.current = navigationSnapshot;
  }, [navigationSnapshot]);
  useEffect(() => {
    carAnchorRef.current = carAnchor;
  }, [carAnchor]);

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
    // First try from store
    if (storeTrip) return storeTrip;

    // Fallback to local trips
    return (
      localTrips
        .filter((trip) => isActiveTripStatus(trip.status))
        .filter((trip) => {
          const id = provider?.id;
          if (!id) return false;
          return (
            trip.provider_id === id ||
            trip.driver_id === id ||
            trip.accepted_provider_id === id
          );
        })
        .sort((a, b) => {
          const bTime = new Date(b.updated_at || b.created_at || 0).getTime();
          const aTime = new Date(a.updated_at || a.created_at || 0).getTime();
          return bTime - aTime;
        })[0] || null
    );
  }, [storeTrip, localTrips, provider?.id]);
  const activeTrip = resolvedActiveTrip;

  useEffect(() => {
    if (!tripService || !provider?.id || !activeVehicle?.id) return;

    tripService.initialize(provider.id, activeVehicle.id);

    if (!activeTrip?.id) return;

    let cancelled = false;
    (async () => {
      const hydrated = await tripService.ensureActiveTripFromRequest(activeTrip.id);
      if (!cancelled && hydrated) {
        setRideStatus(hydrated.status as RideStatus);
        setRideActiveRequestId(hydrated.requestId || activeTrip.id);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tripService, provider?.id, activeVehicle?.id, activeTrip?.id, activeTrip?.status]);

  const mapRequest =
    activeTrip || (providerAccessBlocked ? null : localRequests[0]) || null;
  const pickupPoint = useMemo(() => getPickupPoint(mapRequest), [mapRequest]);
  const dropoffPoint = useMemo(() => getDropoffPoint(mapRequest), [mapRequest]);

  const targetPoint = useMemo(() => {
    if (!activeTrip) return pickupPoint;
    return isPickedUp(activeTrip.status) ? dropoffPoint : pickupPoint;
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
  // Handle both RideRequestRow and RideTrip types
  const isRideRequest = activeTrip && 'pickup_address' in activeTrip;
  const isRideTrip = activeTrip && 'pickupAddress' in activeTrip;
  
  const fallbackPlaceName = isPickedUp(activeTrip?.status)
    ? isRideRequest ? (activeTrip as any)?.dropoff_address : isRideTrip ? (activeTrip as any)?.dropoffAddress : ''
    : isRideRequest ? (activeTrip as any)?.pickup_address : isRideTrip ? (activeTrip as any)?.pickupAddress : '';
    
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
    icon: sign.icon as keyof typeof MaterialCommunityIcons.glyphMap,
    title: sign.primaryText,
    road: sign.roadShield ? `${sign.roadShield}  ${sign.roadName}` : sign.roadName,
    distance: sign.distanceText,
    laneText: sign.laneText,
    laneIcons: sign.laneIcons as (keyof typeof MaterialCommunityIcons.glyphMap)[],
    nextIcon: sign.nextIcon as keyof typeof MaterialCommunityIcons.glyphMap | null,
    nextRoadName: sign.nextRoadName,
  };
}, [navigationSnapshot, navigationRoute, carAnchor?.navigationPosition, carAnchor?.heading, driverPoint, targetPoint, activeTrip, distanceToTarget, driverHeading]);
  const idleNavigationInfo = navigationSnapshot?.idleNavigation || null;
  const showIdleCruiseMode =
    !dashboardOpen &&
    !!activeTrip &&
    idleNavigationInfo?.displayMode === "idle_cruise";
  const showIdleMiniMapMode =
    !dashboardOpen &&
    !!activeTrip &&
    idleNavigationInfo?.displayMode === "idle_minimap";

  const activeTripDistanceKm = useMemo(() => {
    if (!pickupPoint || !dropoffPoint) return null;
    return distanceKm(pickupPoint, dropoffPoint);
  }, [pickupPoint, dropoffPoint]);

  const tripRoute = useMemo(() => {
    if (navigationRoute?.coords?.length > 1) return navigationRoute.coords;
    if (navigationRoute?.remainingCoords?.length > 1) return navigationRoute.remainingCoords;
    return [];
  }, [navigationRoute]);

  const renderedRoute = useMemo(() => {
    return routeRendererRef.current.renderRoute({
      route: navigationRoute,
      routeCoords: tripRoute,
      anchorPosition:
        carAnchor?.routeStartPosition ||
        carAnchor?.markerPosition ||
        driverMarkerPoint ||
        driverPoint,
      zoom: mapZoom,
      trafficLevel: navigationRoute?.trafficLevel,
      showTraveledRoute: false,
    });
  }, [navigationRoute, tripRoute, carAnchor?.routeStartPosition, carAnchor?.markerPosition, driverMarkerPoint, driverPoint, mapZoom]);

  const splitRoute = useMemo(() => {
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
  }, [renderedRoute, tripRoute]);

  const activeTripStatus = normalizeStatus(activeTrip?.status);
  const useNavigationCar =
    navigationStarted ||
    isDriverNavigationStatus(activeTripStatus);

  const attachMapRefs = useCallback(() => {
    if (mapRef.current && markerRef.current && routeLineRef.current) {
      mapControllerRef.current.attachMap(mapRef.current, markerRef.current, routeLineRef.current);
    }
  }, []);

  useEffect(() => {
    attachMapRefs();
  }, [attachMapRefs, mapRef.current, markerRef.current, routeLineRef.current]);

  const renderMapPolyline = useCallback((line: any) => (
    <Polyline
      key={line.id}
      coordinates={line.coordinates}
      strokeWidth={line.strokeWidth || 6}
      strokeColor={line.strokeColor || BLUE}
      lineCap="round"
      lineJoin="round"
      zIndex={line.zIndex || 1}
    />
  ), []);
   const renderMapMarker = useCallback((marker: any) => {
    if (!marker?.coordinate) return null;

    if (marker.kind === "pickup") {
      return (
        <Marker 
          key={`marker-${marker.id}-pickup`}
          coordinate={marker.coordinate} 
          title={marker.title || "Pickup"} 
          zIndex={marker.zIndex || 40}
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
        >
          <View style={styles.dropPin}>
            <MaterialCommunityIcons name="flag-checkered" size={16} color="#ffffff" />
          </View>
        </Marker>
      );
    }

    if (marker.kind === "nearby_driver" || marker.kind === "live_driver") {
      let imageSource;
      let markerSize = styles.carImage;
      const markerContainerStyle =
        marker.kind === "nearby_driver"
          ? [styles.driverMapMarkerWrap, styles.driverMapMarkerWrapIdle]
          : marker.kind === "live_driver" && marker.isNavigating
            ? [styles.driverMapMarkerWrap, styles.driverMapMarkerWrapActive]
            : [styles.driverMapMarkerWrap, styles.driverMapMarkerWrapDefault];

      if (marker.kind === "nearby_driver") {
        imageSource = require("../../../../../assets/images/berries-car-idle.png");
        markerSize = styles.carImageIdle;
      } else if (marker.kind === "live_driver" && marker.isNavigating) {
        imageSource = require("../../../../../assets/images/berries-car-navigation.png");
        markerSize = styles.carImageNavigation;
      } else {
        imageSource = require("../../../../../assets/images/berries-car-top.png");
        markerSize = styles.carImage;
      }

      return (
        <Marker
          key={`marker-${marker.id}-driver`}
          coordinate={marker.coordinate}
          title={marker.title || "Driver"}
          description={marker.description || undefined}
          anchor={marker.anchor || { x: 0.5, y: 0.5 }}
          flat
          rotation={marker.heading || 0}
          zIndex={marker.zIndex || 70}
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
      />
    );
  }, []);
  const completedTrips = useMemo(() => {
    return localTrips.filter((t) => normalizeStatus(t.status) === "completed");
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
    () => getNextAction(activeTrip?.status),
    [activeTrip?.status],
  );

  const driverCarMarkerAnchor = useNavigationCar
    ? { x: 0.5, y: 0.5 }
    : { x: 0.42, y: 0.28 };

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

  const focusMap = useCallback(() => {
    setTimeout(() => {
      const anchor = carAnchorRef.current;
      const point = anchor?.cameraAnchorPosition || anchor?.markerPosition || driverPointRef.current;
      if (navigationStartedRef.current && point) {
        navigationCamera(point, anchor?.heading ?? smoothedHeadingRef.current ?? driverHeading, 850, false);
        return;
      }
      const coords = [point, pickupPoint, dropoffPoint].filter(Boolean) as Point[];
      if (coords.length >= 2) {
        fitCameraToPoints("provider-dashboard", coords, {
          top: 125,
          left: 45,
          right: 45,
          bottom: 170,
        });
      } else if (point) {
        cameraDirectorRef.current.applyNavigationCamera(
          {
            position: point,
            heading: 0,
            speedMps: 0,
            isNavigating: false,
            routeCoords: [],
            userZoom: 15.8,
          },
          true,
        );
      }
    }, 180);
  }, [pickupPoint, dropoffPoint, driverHeading, fitCameraToPoints]);

  const navigationCamera = useCallback(
    (point: Point, heading: number, duration = 850, force = false) => {
      const anchor = carAnchorRef.current;
      const cameraPosition = anchor?.cameraAnchorPosition || anchor?.markerPosition || point;
      const cameraRoute = anchor?.remainingRouteCoords?.length > 1
        ? anchor.remainingRouteCoords
        : splitRoute.remaining.length > 1
          ? splitRoute.remaining
          : tripRoute;
      const camera = cameraControlEngineRef.current.getCamera({
        position: cameraPosition,
        heading: anchor?.heading ?? heading,
        speedMps: smoothedSpeedRef.current || 0,
        distanceToNextManeuverMeters:
          navigationSnapshotRef.current?.distanceToNextManeuverMeters ??
          navigationSnapshotRef.current?.distanceToStepMeters ??
          null,
        distanceToDestinationMeters:
          navigationSnapshotRef.current?.distanceToDestinationMeters ?? null,
        routeCoords: cameraRoute,
        isNavigating: navigationStartedRef.current,
        userZoom: navigationControlsEngineRef.current.getPreferredZoom(mapZoom),
      });
      const controls = navigationControlsEngineRef.current.getState();
      setNavigationControls(controls);
      if (controls.bearingMode === "north") {
        camera.heading = 0;
      }
      if (controls.mode === "overview") {
        camera.mode = "overview";
        camera.zoom = navigationControlsEngineRef.current.getPreferredZoom(camera.zoom || mapZoom);
        camera.pitch = Math.min(camera.pitch || 60, 54);
      }
      setCameraControl(camera);
      if ((camera.mode === "free" || navigationControlsEngineRef.current.getState().mode === "free") && !force) return;
      if (!force && !cameraControlEngineRef.current.shouldAnimateCamera(650)) return;
      cameraDirectorRef.current.applyNavigationCamera(
        {
          position: cameraPosition,
          heading: camera.heading,
          speedMps: smoothedSpeedRef.current || 0,
          distanceToNextManeuverMeters:
            navigationSnapshotRef.current?.distanceToNextManeuverMeters ??
            navigationSnapshotRef.current?.distanceToStepMeters ??
            null,
          distanceToDestinationMeters:
            navigationSnapshotRef.current?.distanceToDestinationMeters ?? null,
          routeCoords: cameraRoute,
          isNavigating: navigationStartedRef.current,
          userZoom: camera.zoom,
        },
        force,
      );
    },
    [mapZoom, splitRoute.remaining, tripRoute],
  );

  const returnFromIdleNavigation = useCallback(() => {
    navigationEngineRef.current.onUserGesture();
    navigationControlsEngineRef.current.recenter();
    cameraControlEngineRef.current.recenter();
    setNavigationSnapshot((prev: any) =>
      prev
        ? {
            ...prev,
            displayMode: "normal",
            idleNavigation: {
              ...(prev.idleNavigation || {}),
              active: false,
              displayMode: "normal",
              blackScreen: false,
              showMinimap: false,
              dimMap: false,
            },
          }
        : prev,
    );
    const anchor = carAnchorRef.current;
    const point = anchor?.cameraAnchorPosition || anchor?.markerPosition || driverPointRef.current;
    if (point) {
      navigationCamera(point, anchor?.heading ?? smoothedHeadingRef.current ?? driverHeading, 700, true);
    }
  }, [driverHeading, navigationCamera]);

  const recenterMap = () => {
    followDriverRef.current = true;
    const controls = navigationControlsEngineRef.current.recenter();
    setNavigationControls(controls);
    cameraControlEngineRef.current.recenter();
    const anchor = carAnchorRef.current;
    const point = anchor?.cameraAnchorPosition || anchor?.markerPosition || driverPoint;
    if (!point) return;
    
    // Force the camera to animate immediately (bypassing the timer)
    cameraDirectorRef.current.animateCamera(
      {
        center: point,
        heading: anchor?.heading ?? driverHeading,
        pitch: 68,
        zoom: 17.25,
      },
      500 // Fast animation
    );
  };

  const toggleCompass = () => {
    followDriverRef.current = true;
    const controls = navigationControlsEngineRef.current.toggleCompass();
    setNavigationControls(controls);
    cameraControlEngineRef.current.toggleCompass();
    const anchor = carAnchorRef.current;
    const point = anchor?.cameraAnchorPosition || anchor?.markerPosition || driverPoint;
    if (!point) return;
    navigationCamera(point, anchor?.heading ?? driverHeading, 750, true);
  };

  const toggleOverview = () => {
    followDriverRef.current = true;
    const controls = navigationControlsEngineRef.current.toggleOverview();
    setNavigationControls(controls);
    cameraControlEngineRef.current.toggleOverview();
    const anchor = carAnchorRef.current;
    const point = anchor?.cameraAnchorPosition || anchor?.markerPosition || driverPoint;
    if (!point) return;
    navigationCamera(point, anchor?.heading ?? driverHeading, 900, true);
  };

  const zoomNavigationIn = () => {
    const controls = navigationControlsEngineRef.current.zoomIn(mapZoom);
    setNavigationControls(controls);
    const anchor = carAnchorRef.current;
    const point = anchor?.cameraAnchorPosition || anchor?.markerPosition || driverPoint;
    if (!point) return;
    navigationCamera(point, anchor?.heading ?? driverHeading, 650, true);
  };

  const zoomNavigationOut = () => {
    const controls = navigationControlsEngineRef.current.zoomOut(mapZoom);
    setNavigationControls(controls);
    const anchor = carAnchorRef.current;
    const point = anchor?.cameraAnchorPosition || anchor?.markerPosition || driverPoint;
    if (!point) return;
    navigationCamera(point, anchor?.heading ?? driverHeading, 700, true);
  };

  useEffect(() => {
    const targetKey = targetPoint
      ? `${activeTrip?.id || "preview"}:${normalizeStatus(activeTrip?.status)}:${targetPoint.latitude.toFixed(6)},${targetPoint.longitude.toFixed(6)}`
      : null;
    if (isFinishedStatus(activeTrip?.status)) {
      cleanupFinishedNavigation();
      return;
    }
    if (!activeTrip || !targetPoint || !provider?.id) return;
    if (currentNavigationTargetRef.current === targetKey && navigationRouteRef.current?.coords?.length > 1) return;
    if (routeBuildLockRef.current) return;
    routeBuildLockRef.current = true;
    (async () => {
      try {
        const start = driverPointRef.current || driverPoint || safeDriverPoint;
        const route = await navigationEngineRef.current.buildRoute(start, targetPoint);
        if (route?.coords?.length > 1) {
          currentNavigationTargetRef.current = targetKey;
          navigationRouteRef.current = route;
          setNavigationRoute(route);
          const shouldNavigate = isDriverNavigationStatus(activeTrip?.status);
          setNavigationStarted(shouldNavigate);
          navigationStartedRef.current = shouldNavigate;
          if (shouldNavigate) {
            followDriverRef.current = true;
            await startSilentNavigation(route);
            navigationCamera(start, driverHeading, 600, true);
          } else {
            followDriverRef.current = false;
            const controls = navigationControlsEngineRef.current.onUserGesture();
            setNavigationControls({ ...controls, showRecenter: true, isFollowing: false });
            setTimeout(() => {
              fitCameraToPoints("provider-route-preview", route.coords, {
                top: 135,
                left: 45,
                right: 45,
                bottom: 175,
              });
            }, 220);
          }
        }
      } catch {
      } finally {
        routeBuildLockRef.current = false;
      }
    })();
  }, [activeTrip?.id, activeTrip?.status, targetPoint, provider?.id, driverPoint, driverHeading, navigationCamera, fitCameraToPoints]);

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
    }
    if (batchTimerRef.current) {
      clearInterval(batchTimerRef.current);
      batchTimerRef.current = null;
    }
    locationBatchRef.current = null;
  }, []);

  function speakNavigation(text: string) {
    const clean = text.trim();
    if (!clean) return;
    if (lastVoiceTextRef.current === clean) return;
    lastVoiceTextRef.current = clean;
    Speech.stop();
    Speech.speak(clean, {
      language: "en-US",
      pitch: 1.05,
      rate: 1.0,
    });
  }

  function cleanVoiceTurnText(value?: string | null) {
    const text = String(value || "").toLowerCase();
    if (text.includes("arriv") || text.includes("destination")) return "your destination is ahead";
    if (text.includes("u-turn") || text.includes("uturn")) return "make a U turn";
    if (text.includes("sharp left")) return "make a sharp left";
    if (text.includes("sharp right")) return "make a sharp right";
    if (text.includes("slight left")) return "turn slightly left";
    if (text.includes("slight right")) return "turn slightly right";
    if (text.includes("keep left")) return "keep left";
    if (text.includes("keep right")) return "keep right";
    if (text.includes("merge left")) return "merge left";
    if (text.includes("merge right") || text.includes("merge")) return "merge right";
    if (text.includes("exit")) return text.includes("left") ? "take the exit on the left" : "take the exit on the right";
    if (text.includes("roundabout")) return "enter the roundabout";
    if (text.includes("left")) return "turn left";
    if (text.includes("right")) return "turn right";
    return "continue straight";
  }

  function makeBerriesVoiceInstruction(input: {
    distanceMeters?: number | null;
    instruction?: string | null;
    nextInstruction?: string | null;
    remainingToDestinationMeters?: number | null;
  }) {
    const meters = Number(input.distanceMeters || 0);
    const remaining = Number(input.remainingToDestinationMeters || 0);
    const turn = cleanVoiceTurnText(input.instruction);
    const nextTurn = input.nextInstruction ? cleanVoiceTurnText(input.nextInstruction) : "";
    if (remaining > 0 && remaining <= 180) {
      if (turn.includes("left")) return "Turn left, then your destination will be on the left.";
      if (turn.includes("right")) return "Turn right, then your destination will be on the right.";
      return "Your destination is ahead.";
    }
    const distanceText =
      meters >= 950
        ? `In ${Math.max(1, Math.round(meters / 1000))} kilometer${Math.round(meters / 1000) > 1 ? "s" : ""}`
        : `In ${Math.max(20, Math.round(meters / 10) * 10)} meters`;
    if (nextTurn && nextTurn !== turn && meters <= 250) {
      return `${distanceText}, ${turn}. Then ${nextTurn}.`;
    }
    return `${distanceText}, ${turn}.`;
  }

  async function startSilentNavigation(route: any) {
    const engine: any = navigationEngineRef.current as any;
    try {
      if (engine?.navigation?.start) {
        await engine.navigation.start(route, { voiceEnabled: false, silent: true });
      } else if (engine?.start) {
        await engine.start(route, { voiceEnabled: false, silent: true });
      }
      engine?.camera?.startFollowing?.();
    } finally {
      Speech.stop();
    }
  }

  function cleanupFinishedNavigation() {
    navigationStartedRef.current = false;
    setNavigationStarted(false);
    navigationRouteRef.current = null;
    navigationSnapshotRef.current = null;
    currentNavigationTargetRef.current = null;
    setNavigationRoute(null);
    setNavigationSnapshot(null);
    setRouteChoices([]);
    setPendingNavigationRoute(null);
    setPendingNavigationDestinationName(null);
    setCameraControl(null);
    setCarAnchor(null);
    spokenMarksRef.current = {};
    lastVoiceTextRef.current = "";
    try {
      Speech.stop();
      navigationEngineRef.current.stopNavigation?.();
      (navigationEngineRef.current as any).stop?.();
      carAnchorEngineRef.current.reset?.();
      navigationControlsEngineRef.current.reset?.();
    } catch {}
  }

  function headingNameFromBearing(degrees?: number | null) {
    const value = Number.isFinite(Number(degrees)) ? Number(degrees) : 0;
    const directions = [
      "north",
      "northeast",
      "east",
      "southeast",
      "south",
      "southwest",
      "west",
      "northwest",
    ];
    const index = Math.round((((value % 360) + 360) % 360) / 45) % 8;
    return directions[index];
  }

  function speakHeadingTo(fromPoint: Point, toPoint: Point, placeName?: string | null) {
    speakNavigation("Start navigation. Follow the route.");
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

    // Apply Kalman Filter
    const smoothedLat = latFilterRef.current.update(rawPoint.latitude);
    const smoothedLng = lngFilterRef.current.update(rawPoint.longitude);
    const filteredPoint: Point = { latitude: smoothedLat, longitude: smoothedLng };

    // Apply Dead Reckoning
    const gpsHeading = typeof location.coords.heading === "number" && location.coords.heading >= 0
      ? location.coords.heading
      : null;
    const gpsSpeed = readableGpsSpeed(location.coords.speed, lastGpsSampleRef.current, filteredPoint, timestamp);
    
    const deadReckonedPoint = deadReckoningRef.current.update(
      filteredPoint,
      gpsHeading ?? smoothedHeadingRef.current,
      gpsSpeed,
      timestamp
    );

    // 🚨 LOG: Verify the driver is getting location updates
    console.log("[Driver] Location update:", deadReckonedPoint);

    // Send location to TripService
    if (tripService && activeRequestIdRef.current) {
      await tripService.updateDriverLocation(
        deadReckonedPoint,
        smoothedHeadingRef.current,
        gpsSpeed
      );
    }

    // Update refs
    rawDriverPointRef.current = deadReckonedPoint;
    lastGpsSampleRef.current = { point: deadReckonedPoint, timestamp };

    // Update smoothing refs
    smoothedDriverPointRef.current = deadReckonedPoint;
    smoothedHeadingRef.current = gpsHeading ?? smoothedHeadingRef.current;
    smoothedSpeedRef.current = gpsSpeed;

    // Update native map
    mapControllerRef.current.updateMarker(deadReckonedPoint, smoothedHeadingRef.current);

    // Batch location update (send every 5 seconds)
    locationBatchRef.current = {
      point: deadReckonedPoint,
      heading: smoothedHeadingRef.current,
      speed: gpsSpeed,
      accuracy,
      timestamp,
    };

    // Process navigation
    const engineUpdate = navigationStartedRef.current
      ? await navigationEngineRef.current.updateAndMaybeReroute({
          latitude: deadReckonedPoint.latitude,
          longitude: deadReckonedPoint.longitude,
          heading: gpsHeading,
          speed: gpsSpeed,
          accuracy,
          timestamp,
        })
      : navigationEngineRef.current.updateNavigation({
          latitude: deadReckonedPoint.latitude,
          longitude: deadReckonedPoint.longitude,
          heading: gpsHeading,
          speed: gpsSpeed,
          accuracy,
          timestamp,
        });

    const motion = engineUpdate.motion;
    const anchor = engineUpdate.anchor;
    const engineSnapshot = engineUpdate.snapshot;

    carAnchorRef.current = anchor;
    setCarAnchor(anchor);
    setDriverPoint(deadReckonedPoint);
    setDriverHeading(anchor.heading);
    driverPointRef.current = deadReckonedPoint;

    if (!gpsReady) setGpsReady(true);

    // Update route natively
    if (engineSnapshot.remainingRouteCoords) {
      mapControllerRef.current.updateRoute(engineSnapshot.remainingRouteCoords, mapZoom);
    }

    // Navigation snapshot
    if (navigationStartedRef.current && navigationRouteRef.current && targetPointRef.current) {
      setNavigationSnapshot(engineSnapshot);
      if (anchor.remainingRouteCoords?.length > 1) {
        setNavigationRoute((prev: any) =>
          prev ? { ...prev, remainingCoords: anchor.remainingRouteCoords, traveledCoords: anchor.traveledRouteCoords } : prev
        );
      }
    }

    // Camera follow
    if (followDriverRef.current && navigationStartedRef.current) {
      navigationCamera(deadReckonedPoint, anchor.heading, 850);
    }
  }, [navigationCamera, mapZoom, gpsReady, tripService, activeRequestIdRef, readableGpsSpeed, latFilterRef, lngFilterRef, deadReckoningRef, smoothedHeadingRef, smoothedSpeedRef, mapControllerRef, navigationStartedRef, navigationEngineRef, navigationRouteRef, targetPointRef, navigationSnapshotRef, followDriverRef]);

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
    }, 5000);
  }, []);

  const startLiveLocationWatch = useCallback(
    async (providerId: string, requestId?: string | null) => {
      stopLiveLocationWatch();
      activeRequestIdRef.current = requestId || null;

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
        setCarAnchor(firstAnchor);
        setDriverPoint(firstAnchor.markerPosition);
        setDriverHeading(firstAnchor.heading);
        driverPointRef.current = firstAnchor.markerPosition;
        setGpsReady(true);

        mapControllerRef.current.updateMarker(firstAnchor.markerPosition, firstAnchor.heading);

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
        if (!driverPointRef.current) {
          driverPointRef.current = safeDriverPoint;
          setDriverPoint(safeDriverPoint);
        }
      }

      const watcher = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 1000,
          distanceInterval: 2,
          mayShowUserSettingsDialog: true,
        },
        async (location) => {
          const currentProvider = providerRef.current;
          if (!currentProvider?.id) return;

          await processLocationUpdate(location, currentProvider.id, requestId || null);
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
      const { data, error } = await supabase
        .from("berries_ride_requests")
        .select("*")
        .in("status", ["open", "searching"])
        .is("accepted_provider_id", null)
        .is("provider_id", null)
        .is("driver_id", null)
        .gte("created_at", freshSince)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      const nearby = ((data || []) as RideRequestRow[])
        .map((request) => {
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
      setLocalRequests(visibleNearby);
    },
    [],
  );

  const loadWallet = useCallback(async (providerId: string) => {
    const { data, error } = await supabase
      .from("transport_driver_wallets")
      .select("*")
      .eq("provider_id", providerId)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw error;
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
      console.warn("[DriverEarnings] Failed to load earnings:", error);
    }
  }, []);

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

        console.log("[Driver] Provider profile loaded:", safeProvider);

        // Load wallet
        const safeWallet = await loadWallet(safeProvider.id);

        // Load vehicle images
        const { data: vehicleRows } = await supabase
          .from("transport_vehicles")
          .select("*")
          .eq("provider_id", safeProvider.id)
          .order("created_at", { ascending: false });

        const safeVehicles = (vehicleRows || []) as VehicleRow[];
        setVehicles(safeVehicles);

        await loadImages(null, safeVehicles);

        // Load driver earnings
        await loadDriverEarnings(safeProvider.id);

        // Load nearby requests if online
        if (safeProvider.is_available && !providerAccessBlocked) {
          if (!locationWatcherRef.current) {
            await startLiveLocationWatch(safeProvider.id, activeTrip?.id || null);
          }
          await loadNearbyRequests(safeProvider);
        } else {
          setLocalRequests([]);
          clearRideRequests();
          stopLiveLocationWatch();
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
        Alert.alert("Dashboard error", error?.message || "Could not load driver dashboard.");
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
      providerAccessBlocked,
      activeTrip?.id,
    ],
  );

  useEffect(() => {
    loadData(false);
    return () => stopLiveLocationWatch();
  }, [loadData, stopLiveLocationWatch]);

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
      const handler = requestHandlerRef.current;
      handler.notify();
      handler.startCountdown(
        (seconds) => setRequestCountdown(seconds),
        () => {
          setLocalRequests((prev) => prev.filter((item) => item.id !== nextRow.id));
          removeRideRequest(nextRow.id);
          setRequestCountdown(null);
          Alert.alert("Request expired", "The ride request has expired.");
        }
      );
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
            if (isFinishedStatus(nextRow.status) && activeRequestIdRef.current === nextRow.id) {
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
            loadData(false).catch(() => {});
          }, 1200);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [
    provider?.id,
    provider?.is_available,
    providerAccessBlocked,
    loadData,
    removeRideRequest,
    clearRideRequests,
    addRideRequest,
    removeRideRequest,
    // 🚨 Add these to ensure the handler is recreated when they change
    driverPointRef.current,
    NEARBY_RADIUS_KM,
  ]);

  useEffect(() => {
    const watchRequestId = getLiveLocationRequestId(activeTrip);
    if (!watchRequestId || !provider?.id || !provider.is_available) return;
    if (activeRequestIdRef.current === watchRequestId) return;
    activeRequestIdRef.current = watchRequestId;
    if (locationWatcherRef.current) {
      startLiveLocationWatch(provider.id, watchRequestId).catch(() => {});
    }
  }, [
    activeTrip,
    provider?.id,
    provider?.is_available,
    startLiveLocationWatch,
  ]);

  // --- ENTERPRISE: Listen for Trip Events ---
  useEffect(() => {
    if (!tripService) return;

    const unsubscribe = tripService.on((event) => {
      console.log("[TripService] Event:", event.type);
      
      if (event.type === "eta_updated") {
        // Update UI with new ETA
        console.log("New ETA:", event.trip.eta);
      }
      
      if (event.type === "fare_updated") {
        // Update UI with new fare
        console.log("New fare:", event.trip.fareDetails);
      }
      
      if (event.type === "completed") {
        console.log("Trip completed!");
        // Handle completion
        setCompletedTrip(event.trip as any);
        setCompletionOpen(true);
      }
      
      if (event.type === "cancelled") {
        console.log("Trip cancelled:", event.reason);
        // Handle cancellation
        openDashboard();
        setTab("incoming");
      }
    });

    return unsubscribe;
  }, [tripService]);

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
          console.error("Online update error:", error);
          throw error;
        }
        
        setRideOnline(true);
        
        // 🚨 Start watching the location
        await startLiveLocationWatch(provider.id, activeTrip?.id || null);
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
          console.error("Offline update error:", error);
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
      
      const pickup = getPickupPoint(request);
      if (pickup) {
        const route = await navigationEngineRef.current.buildRoute(
          current.point,
          pickup,
        );
        navigationRouteRef.current = route;
        setNavigationRoute(route);
        setNavigationStarted(false);
        navigationStartedRef.current = false;
        followDriverRef.current = false;
        const controls = navigationControlsEngineRef.current.onUserGesture();
        setNavigationControls({ ...controls, showRecenter: true, isFollowing: false });
        setTimeout(() => {
          fitCameraToPoints("provider-route-preview", route.coords, {
            top: 135,
            left: 45,
            right: 45,
            bottom: 175,
          });
        }, 220);
      }
      setLocalRequests((prev) => prev.filter((item) => item.id !== request.id));
      setLocalTrips((prev) => [
        request as RideRequestRow,
        ...prev.filter((item) => item.id !== request.id),
      ]);
      setRideActiveRequestId(request.id);
      setRideStatus("accepted");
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

  async function startNavigationMode(destination?: Point | null, destinationName?: string | null) {
    spokenMarksRef.current = {};
    lastVoiceTextRef.current = "";
    const finalTarget = destination || targetPoint;
    const currentPoint = driverPointRef.current || driverPoint;
    if (!currentPoint || !finalTarget) return;

    const route = await navigationEngineRef.current.buildRoute(
      currentPoint,
      finalTarget,
    );

    const choices = navigationEngineRef.current.getRouteChoices(route);
    navigationRouteRef.current = route;
    setNavigationRoute(route);
    setRouteChoices(choices);
    setPendingNavigationRoute(route);
    setPendingNavigationDestinationName(destinationName || null);

    if (choices.length <= 1) {
      await activatePendingNavigationRoute();
    }
  }

  async function activatePendingNavigationRoute() {
    if (!pendingNavigationRoute) return;
    const route = pendingNavigationRoute;
    const currentPoint = driverPointRef.current || driverPoint;
    const destinationName = pendingNavigationDestinationName;

    setRouteChoiceLoading(true);
    setRouteChoices([]);
    setPendingNavigationRoute(null);
    setPendingNavigationDestinationName(null);
    navigationRouteRef.current = route;
    setNavigationRoute(route);
    setNavigationStarted(true);
    navigationStartedRef.current = true;
    followDriverRef.current = true;

    try {
      await startSilentNavigation(route);
      if (currentPoint) {
        navigationCamera(currentPoint, driverHeading, 600);
      }
      if (currentPoint) {
        speakHeadingTo(currentPoint, route.destination, destinationName);
      }
    } finally {
      setRouteChoiceLoading(false);
    }
  }

  async function chooseRouteAlternative(alternativeId: string) {
    if (!pendingNavigationRoute) return;
    setRouteChoiceLoading(true);
    const baseRoute = pendingNavigationRoute;
    const selectedRoute =
      alternativeId === "primary"
        ? baseRoute
        : (navigationEngineRef.current as any).routeBuilder.selectRouteAlternative(
            baseRoute,
            alternativeId,
          );

    setRouteChoices([]);
    setPendingNavigationRoute(selectedRoute);
    await activatePendingNavigationRoute();
  }

  async function updateTripStatus(nextStatus: string) {
    try {
      if (!activeTrip || statusLockRef.current) return;
      statusLockRef.current = true;
      setStatusSaving(nextStatus);
      const currentStatus = normalizeStatus(activeTrip.status);
      const allowed =
        nextStatus === "driver_to_pickup"
          ? ["accepted", "assigned"]
          : nextStatus === "arrived"
            ? ["driver_to_pickup", "accepted", "assigned"]
            : nextStatus === "picked_up"
              ? ["arrived"]
              : nextStatus === "completed"
                ? ["picked_up", "in_progress", "to_dropoff", "on_trip"]
                : nextStatus === "cancelled"
                  ? [
                      "open",
                      "searching",
                      "accepted",
                      "assigned",
                      "driver_to_pickup",
                      "arrived",
                      "picked_up",
                      "in_progress",
                      "to_dropoff",
                    ]
                  : [];
      if (allowed.length && !allowed.includes(currentStatus)) {
        Alert.alert(
          "Trip status",
          "This trip has already moved to another step.",
        );
        return;
      }

      // Use TripService to update status
      if (!tripService) {
        throw new Error("Trip service not initialized");
      }

      const updatedTrip = await tripService.updateTripStatus(
        nextStatus as TripStatus,
        `Driver updated status to ${nextStatus}`
      );

      setLocalTrips((prev) =>
        prev.map((trip) => (trip.id === activeTrip.id ? updatedTrip as any : trip)),
      );
      setRideStatus(nextStatus as RideStatus);
      
      if (nextStatus === "driver_to_pickup") {
        const pickup = getPickupPoint(activeTrip as RideRequestRow);
        const address = (activeTrip as RideRequestRow)?.pickup_address || "pickup address";
        if (pickup) await startNavigationMode(pickup, address);
      }
      if (nextStatus === "arrived") {}
      if (nextStatus === "picked_up") {
        const dropoff = getDropoffPoint(activeTrip as RideRequestRow);
        const address = (activeTrip as RideRequestRow)?.dropoff_address || "destination";
        if (dropoff) await startNavigationMode(dropoff, address);
      }
      if (nextStatus === "completed" || nextStatus === "cancelled") {
        cleanupFinishedNavigation();
        activeRequestIdRef.current = null;
        if (provider?.id && provider.is_available) {
          await startLiveLocationWatch(provider.id, null);
        }
        if (nextStatus === "completed") {
          setCompletedTrip(activeTrip as RideRequestRow);
          setCompletionOpen(true);
        } else {
          openDashboard();
          setTab("incoming");
        }
      }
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
      const fare = Number(completedTrip.estimated_fare || 0);
      const paymentMethod = String(
        completedTrip.payment_method || "cash",
      ).toLowerCase();
      const { data, error } = await supabase.rpc(
        "berries_driver_confirm_payment",
        {
          p_request_id: completedTrip.id,
          p_provider_id: provider.id,
        },
      );
      if (error) throw error;
      const finalTrip = data as RideRequestRow;
      setCompletionOpen(false);
      setCompletedTrip(null);
      setLocalTrips((prev) =>
        prev.map((trip) => (trip.id === completedTrip.id ? finalTrip : trip)),
      );
      setRideStatus("completed");
      activeRequestIdRef.current = null;
      setNavigationStarted(false);
      navigationStartedRef.current = false;
      setNavigationRoute(null);
      navigationRouteRef.current = null;
      setNavigationSnapshot(null);
      await loadNearbyRequests(provider);
      setTab("incoming");
      openDashboard();
      router.replace({
        pathname: "/company-stack/berries-services/ride/complete" as any,
        params: {
          requestId: completedTrip.id,
          serviceType: "ride",
          providerId: provider.id,
          customerId: String((completedTrip as any).customer_user_id || (completedTrip as any).customer_id || (completedTrip as any).user_id || ""),
          fare: String(completedTrip.estimated_fare || completedTrip.fare || completedTrip.total_amount || ""),
          currency: String(completedTrip.estimated_currency || completedTrip.currency || ""),
          returnTo: "/company-stack/berries-services/ride/provider/dashboard",
        },
      } as any);
    } catch (error: any) {
      Alert.alert(
        "Payment failed",
        error?.message || "Could not confirm payment.",
      );
    } finally {
      setConfirmingPayment(false);
    }
  }

  useEffect(() => {
    if (!navigationStarted || !navigationSnapshot) return;
    const distance = Number(
      navigationSnapshot.distanceToNextManeuverMeters || 0,
    );
    const instruction = String(
      navigationSnapshot.nextInstruction ||
        navigationSnapshot.instruction ||
        navigationSnapshot.currentInstruction?.instruction ||
        navigationSnapshot.currentStep?.instruction ||
        "",
    ).trim();
    const nextInstruction = String(
      navigationSnapshot.nextStep?.instruction ||
        navigationSnapshot.followingInstruction ||
        "",
    ).trim();
    const remainingToDestinationMeters = Number(
      navigationSnapshot.remainingDistanceMeters ||
        navigationSnapshot.distanceToDestinationMeters ||
        0,
    );
    if (!instruction || !distance) return;
    const marks = [
      {
        key: "1000",
        meters: 1000,
        text: makeBerriesVoiceInstruction({
          distanceMeters: 1000,
          instruction,
          nextInstruction,
          remainingToDestinationMeters,
        }),
      },
      {
        key: "500",
        meters: 500,
        text: makeBerriesVoiceInstruction({
          distanceMeters: 500,
          instruction,
          nextInstruction,
          remainingToDestinationMeters,
        }),
      },
      {
        key: "100",
        meters: 100,
        text: makeBerriesVoiceInstruction({
          distanceMeters: 100,
          instruction,
          nextInstruction,
          remainingToDestinationMeters,
        }),
      },
      { key: "now", meters: 35, text: cleanVoiceTurnText(instruction) },
    ];
    for (const mark of marks) {
      const speakKey = `${navigationSnapshot.stepIndex || 0}-${mark.key}`;
      if (distance <= mark.meters && !spokenMarksRef.current[speakKey]) {
        spokenMarksRef.current[speakKey] = true;
        speakNavigation(mark.text);
        break;
      }
    }
  }, [navigationStarted, navigationSnapshot]);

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
        ref={(ref) => {
          cameraDirectorRef.current.attachMap(ref as any);
        }}
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialRegion={makeRegion(pickupPoint)}
        showsUserLocation
        showsCompass={false}
        showsMyLocationButton={false}
        mapType="standard"
        customMapStyle={BERRIES_DRIVER_MAP_STYLE}
        onPress={closeSheetSmall}
        onPanDrag={() => {
          followDriverRef.current = false;
          cameraDirectorRef.current.onUserGesture();
          navigationEngineRef.current.onUserGesture();
          setFollowingDriver(false);
        }}
      >
        {/* 🚨 Wrap the polylines and markers in a safe fragment */}
        <>
          {mapLayers.polylines.map(renderMapPolyline)}
          {mapLayers.markers.map(renderMapMarker)}
        </>
      </MapView>

      {!gpsReady && !driverPoint ? (
        <View style={styles.gpsWarningCard}>
          <MaterialCommunityIcons
            name="crosshairs-question"s
            size={16}
            color="#ffffff"
          />
          <Text style={styles.gpsWarningText}>
            GPS is still warming up. Dashboard is open.
          </Text>
        </View>
      ) : null}

      {/* ENTERPRISE: Request Countdown Overlay */}
      {requestCountdown !== null && requestCountdown > 0 && (
        <View style={styles.countdownOverlay}>
          <View style={styles.countdownCard}>
            <Text style={styles.countdownTitle}>Request Expires In</Text>
            <Text style={styles.countdownNumber}>{requestCountdown}</Text>
            <Text style={styles.countdownUnit}>seconds</Text>
          </View>
        </View>
      )}

      <View style={styles.cameraControlsStack}>
        <Pressable style={styles.cameraControlButton} hitSlop={10} onPress={toggleCompass}>
          <MaterialCommunityIcons
            name={(navigationControls?.bearingMode || cameraControl?.bearingMode) === "north" ? "compass" : "navigation-variant"}
            size={21}
            color="#fff"
          />
        </Pressable>
        {(navigationControls?.showRecenter || cameraControl?.showRecenter || !followDriverRef.current) ? (
          <Pressable style={styles.cameraControlButtonPrimary} hitSlop={12} onPress={recenterMap}>
            <MaterialCommunityIcons name="crosshairs-gps" size={22} color="#fff" />
          </Pressable>
        ) : null}
      </View>

      {routeChoices.length > 1 && !navigationStarted ? (
        <View style={styles.routeChoiceOverlay}>
          <View style={styles.routeChoicePanel}>
            <Text style={styles.routeChoiceTitle}>Choose your route</Text>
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
                {routeChoiceLoading ? "Starting route…" : "Start fastest route"}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {showIdleCruiseMode ? (
        <Pressable style={styles.driverIdleOverlay} onPress={returnFromIdleNavigation}>
          <Text style={styles.driverIdleLabel}>BERRIES DRIVER SAFETY MODE</Text>
          <View style={styles.driverIdleIconShell}>
            <MaterialCommunityIcons name={maneuverInfo.icon} size={64} color="#ffffff" />
          </View>
          <Text style={styles.driverIdleDistance}>{maneuverInfo.distance}</Text>
          <Text style={styles.driverIdleTitle} numberOfLines={2}>{maneuverInfo.title}</Text>
          <Text style={styles.driverIdleRoad} numberOfLines={1}>{maneuverInfo.road}</Text>
          <View style={styles.driverIdleStatsRow}>
            <View style={styles.driverIdleStatBox}>
              <Text style={styles.driverIdleStatValue}>
                {idleNavigationInfo?.etaText || formatDurationFromSeconds(navigationSnapshot?.remainingDurationSeconds)}
              </Text>
              <Text style={styles.driverIdleStatLabel}>ETA</Text>
            </View>
            <View style={styles.driverIdleStatDivider} />
            <View style={styles.driverIdleStatBox}>
              <Text style={styles.driverIdleStatValue}>
                {idleNavigationInfo?.remainingText || formatMeters(navigationSnapshot?.remainingDistanceMeters)}
              </Text>
              <Text style={styles.driverIdleStatLabel}>Remaining</Text>
            </View>
          </View>
          <View style={styles.driverIdleLaneRow}>
            {(maneuverInfo.laneIcons?.length ? maneuverInfo.laneIcons : [maneuverInfo.icon]).map((iconName, index) => (
              <View key={`${String(iconName)}-${index}`} style={[styles.driverIdleLaneBox, index === 0 && styles.driverIdleLaneActive]}>
                <MaterialCommunityIcons
                  name={iconName}
                  size={20}
                  color={index === 0 ? "#ffffff" : "#94a3b8"}
                />
              </View>
            ))}
          </View>
          <Text style={styles.driverIdleHint}>Tap anywhere to return to full map</Text>
        </Pressable>
      ) : null}

      {showIdleMiniMapMode ? (
        <Pressable style={styles.driverMiniMapPopup} onPress={returnFromIdleNavigation}>
          <View style={styles.driverMiniMapHeader}>
            <MaterialCommunityIcons name="map-marker-path" size={15} color="#bfdbfe" />
            <Text style={styles.driverMiniMapLabel}>Maneuver soon</Text>
          </View>
          <View style={styles.driverMiniMapContent}>
            <View style={styles.driverMiniMapSign}>
              <MaterialCommunityIcons name={maneuverInfo.icon} size={32} color="#ffffff" />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.driverMiniMapDistance}>{maneuverInfo.distance}</Text>
              <Text style={styles.driverMiniMapRoad} numberOfLines={1}>{maneuverInfo.road}</Text>
              <Text style={styles.driverMiniMapLane} numberOfLines={1}>{maneuverInfo.laneText}</Text>
            </View>
          </View>
        </Pressable>
      ) : null}

      {activeTrip && !showIdleCruiseMode ? (
        <View style={styles.mapManeuverTopLeft}>
          <View style={styles.laneSignsRow}>
            {(maneuverInfo.laneIcons?.length ? maneuverInfo.laneIcons : [maneuverInfo.icon]).map((iconName, index) => (
              <MaterialCommunityIcons
                key={`${String(iconName)}-${index}`}
                name={iconName}
                size={index === 0 ? 27 : 23}
                color={index === 0 ? "#ffffff" : "rgba(255,255,255,0.72)"}
              />
            ))}
          </View>

          <View style={styles.maneuverCompactTextWrap}>
            <Text style={styles.maneuverCompactDistance}>{maneuverInfo.distance}</Text>
            
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
              {maneuverInfo.icon.startsWith("shield:") ? (
                <View style={styles.roadShield}>
                  <Text style={styles.shieldText}>
                    {maneuverInfo.icon.replace("shield:", "")}
                  </Text>
                </View>
              ) : (
                <MaterialCommunityIcons 
                  name={maneuverInfo.icon as any} 
                  size={22} 
                  color="#ffffff" 
                  style={{ marginRight: 6 }}
                />
              )}
              <Text style={styles.maneuverCompactRoad} numberOfLines={1}>
                {maneuverInfo.road}
              </Text>
            </View>

            {maneuverInfo.nextIcon && maneuverInfo.nextRoadName ? (
              <View style={styles.maneuverThenRow}>
                <Text style={styles.maneuverThenText}>Then</Text>
                <MaterialCommunityIcons name={maneuverInfo.nextIcon} size={13} color="rgba(255,255,255,0.82)" />
                <Text style={styles.maneuverThenRoad} numberOfLines={1}>{maneuverInfo.nextRoadName}</Text>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      {!dashboardOpen ? (
        <>
          <Pressable style={styles.openBubble} onPress={openDashboard}>
            <MaterialCommunityIcons name="close" size={28} color="#ffffff" />
          </Pressable>
          <View style={styles.mapBottomCard}>
            {activeTrip ? (
              <View style={styles.tripStatsRow}>
                <View style={styles.tripStatItem}>
                  <Text style={styles.tripStatValue}>{etaFromKm(distanceToTarget)}</Text>
                  <Text style={styles.tripStatLabel}>Arrival</Text>
                </View>
                <View style={styles.tripStatDivider} />
                <View style={styles.tripStatItem}>
                  <Text style={styles.tripStatValue}>{etaFromKm(distanceToTarget).replace(" min", "")}</Text>
                  <Text style={styles.tripStatLabel}>Minutes</Text>
                </View>
                <View style={styles.tripStatDivider} />
                <View style={styles.tripStatItem}>
                  <Text style={styles.tripStatValue}>{formatKm(distanceToTarget)}</Text>
                  <Text style={styles.tripStatLabel}>Distance</Text>
                </View>
              </View>
            ) : (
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
            )}
            {activeTrip ? (
              <>
                <View style={styles.tripQuickActions}>
                  {nextTripAction ? (
                    <Pressable
                      style={[
                        nextTripAction.nextStatus === "arrived"
                          ? styles.tripArrivedBtn
                          : nextTripAction.nextStatus === "completed"
                            ? styles.tripCompleteBtn
                            : styles.tripStartBtn,
                        statusSaving ? { opacity: 0.6 } : null,
                      ]}
                      disabled={!!statusSaving}
                      onPress={() =>
                        updateTripStatus(nextTripAction.nextStatus)
                      }
                    >
                      <Text style={styles.tripSmallText}>
                        {nextTripAction.label}
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    style={[
                      styles.tripSmallBtnDanger,
                      statusSaving ? { opacity: 0.6 } : null,
                    ]}
                    disabled={!!statusSaving}
                    onPress={() => updateTripStatus("cancelled")}
                  >
                    <Text style={styles.tripSmallText}>
                      {"Cancel"}
                    </Text>
                  </Pressable>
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

            {activeTrip ? (
              <View style={styles.activeTripCard}>
                <View style={styles.activeTripIcon}>
                  <MaterialCommunityIcons
                    name="navigation-variant-outline"
                    size={18}
                    color="#ffffff"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.activeTripTitle}>
                    Active Trip • {activeTrip.status}
                  </Text>   
                  <Text style={styles.activeTripSub} numberOfLines={1}>
                    {String(
                      'pickup_address' in activeTrip
                        ? activeTrip.pickup_address ?? 'Pickup'
                        : 'pickupAddress' in activeTrip
                          ? activeTrip.pickupAddress ?? 'Pickup'
                          : 'Pickup',
                    )} to{' '}
                    {String(
                      'dropoff_address' in activeTrip
                        ? activeTrip.dropoff_address ?? 'Destination'
                        : 'dropoffAddress' in activeTrip
                          ? activeTrip.dropoffAddress ?? 'Destination'
                          : 'Destination',
                    )}
                  </Text>
                  <View style={styles.tripQuickActions}>
                    {nextTripAction ? (
                      <Pressable
                        style={[
                          nextTripAction.nextStatus === "arrived"
                            ? styles.tripArrivedBtn
                            : nextTripAction.nextStatus === "completed"
                              ? styles.tripCompleteBtn
                              : styles.tripStartBtn,
                          statusSaving ? { opacity: 0.6 } : null,
                        ]}
                        disabled={!!statusSaving}
                        onPress={() =>
                          updateTripStatus(nextTripAction.nextStatus)
                        }
                      >
                        <Text style={styles.tripSmallText}>
                          {nextTripAction.label}
                        </Text>
                      </Pressable>
                    ) : null}
                    <Pressable
                      style={[
                        styles.tripSmallBtnDanger,
                        statusSaving ? { opacity: 0.6 } : null,
                      ]}
                      disabled={!!statusSaving}
                      onPress={() => updateTripStatus("cancelled")}
                    >
                      <Text style={styles.tripSmallText}>
                        {"Cancel"}
                      </Text>
                    </Pressable>
                  </View>
                </View>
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
              <MaterialCommunityIcons name="check" size={30} color="#ffffff" />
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
      <ActionRow icon="bell-outline" text="Notifications" onPress={() => {}} />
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
  map: { ...StyleSheet.absoluteFillObject },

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

  mapManeuverTopLeft: {
    position: "absolute",
    top: Platform.OS === "ios" ? 62 : 34,
    left: 12,
    width: 178,
    minHeight: 78,
    borderRadius: 18,
    backgroundColor: "rgba(37,99,235,0.72)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
    paddingHorizontal: 10,
    paddingVertical: 8,
    zIndex: 48,
    elevation: 48,
  },
  driverMiniMapPopup: {
    position: "absolute",
    top: Platform.OS === "ios" ? 154 : 126,
    left: 12,
    right: 74,
    borderRadius: 20,
    backgroundColor: "rgba(15,23,42,0.88)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.28)",
    padding: 10,
    zIndex: 49,
    elevation: 49,
  },
  roadShield: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "#1e40af",
    borderWidth: 2,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  shieldText: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
  },
  driverMiniMapHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 7,
  },
  driverMiniMapLabel: {
    color: "#bfdbfe",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },
  driverMiniMapContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  driverMiniMapSign: {
    width: 50,
    height: 50,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  driverMiniMapDistance: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "900",
  },
  driverMiniMapRoad: {
    marginTop: 1,
    color: "#e5e7eb",
    fontSize: 11,
    fontWeight: "900",
  },
  driverMiniMapLane: {
    marginTop: 2,
    color: "#93c5fd",
    fontSize: 9,
    fontWeight: "900",
  },
  driverIdleOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#020617",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 26,
    zIndex: 120,
    elevation: 120,
  },
  driverIdleLabel: {
    color: "#93c5fd",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginBottom: 24,
  },
  driverIdleIconShell: {
    width: 118,
    height: 118,
    borderRadius: 59,
    backgroundColor: "rgba(15,103,255,0.90)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
  },
  driverIdleDistance: {
    marginTop: 22,
    color: "#ffffff",
    fontSize: 46,
    fontWeight: "900",
    letterSpacing: -1,
  },
  driverIdleTitle: {
    marginTop: 4,
    color: "#ffffff",
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "900",
    textAlign: "center",
  },
  driverIdleRoad: {
    marginTop: 8,
    color: "#cbd5e1",
    fontSize: 14,
    fontWeight: "900",
    textAlign: "center",
  },
  driverIdleStatsRow: {
    marginTop: 22,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.07)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  driverIdleStatBox: {
    minWidth: 96,
    alignItems: "center",
  },
  driverIdleStatValue: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
  driverIdleStatLabel: {
    marginTop: 2,
    color: "#94a3b8",
    fontSize: 9,
    fontWeight: "900",
  },
  driverIdleStatDivider: {
    width: 1,
    height: 34,
    backgroundColor: "rgba(255,255,255,0.14)",
    marginHorizontal: 10,
  },
  driverIdleLaneRow: {
    marginTop: 18,
    flexDirection: "row",
    gap: 8,
  },
  driverIdleLaneBox: {
    width: 36,
    height: 32,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  driverIdleLaneActive: {
    backgroundColor: "rgba(15,103,255,0.82)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.55)",
  },
  driverIdleHint: {
    position: "absolute",
    bottom: Platform.OS === "ios" ? 42 : 30,
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "800",
  },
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
  },
  tripArrivedBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 999,
    backgroundColor: "rgba(245,158,11,0.85)",
    alignItems: "center",
    justifyContent: "center",
  },
  tripStartBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 999,
    backgroundColor: "rgba(59,130,246,0.85)",
    alignItems: "center",
    justifyContent: "center",
  },
  tripCompleteBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 999,
    backgroundColor: "rgba(34,197,94,0.85)",
    alignItems: "center",
    justifyContent: "center",
  },
  tripSmallBtnDanger: {
    flex: 1,
    minHeight: 36,
    borderRadius: 999,
    backgroundColor: "rgba(220,38,38,0.85)",
    alignItems: "center",
    justifyContent: "center",
  },
  tripSmallText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },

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

  driverCarMarkerShell: {
    width: 88,
    height: 88,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 9999,
    elevation: 9999,
  },
  driverCarImage: {
    width: 82,
    height: 82,
    resizeMode: "contain",
  },
  driverMapMarkerWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.95)",
    shadowColor: "#0f172a",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.24,
    shadowRadius: 10,
    elevation: 10,
  },
  driverMapMarkerWrapDefault: {
    backgroundColor: "rgba(255,255,255,0.92)",
  },
  driverMapMarkerWrapIdle: {
    backgroundColor: "rgba(248,250,252,0.96)",
  },
  driverMapMarkerWrapActive: {
    backgroundColor: "rgba(219,234,254,0.98)",
    borderColor: "rgba(59,130,246,0.9)",
  },
  carImage: {
    width: 54,
    height: 54,
    resizeMode: "contain",
  },
  carImageIdle: {
    width: 44,
    height: 44,
    resizeMode: "contain",
  },
  carImageNavigation: {
    width: 62,
    height: 62,
    resizeMode: "contain",
  },
  driverFixedCarWrap: {
    position: "absolute",
    left: "50%",
    bottom: 214,
    width: 78,
    height: 118,
    marginLeft: -39,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 80,
    elevation: 80,
  },
  driverFixedCarImage: {
    width: 70,
    height: 108,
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

  activeTripCard: {
    marginTop: 10,
    backgroundColor: "rgba(15,103,255,0.75)",
    borderRadius: 18,
    padding: 12,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  activeTripIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  activeTripTitle: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  activeTripSub: {
    marginTop: 2,
    color: "#dbeafe",
    fontSize: 9,
    fontWeight: "700",
  },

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