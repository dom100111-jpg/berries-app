// app/company-stack/berries-services/ride/request.tsx
// ENTERPRISE EDITION v2.0 - FULL GOOGLE MAPS-STYLE NAVIGATION
// Includes: Flat navigation map, diagnostic routes, turn-by-turn signs, lane guidance.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import * as Location from "expo-location";
import Constants from "expo-constants";
import MapView, { Circle, Marker, Polyline, PROVIDER_GOOGLE, Region } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";

import BerriesLoadingScreen from "../../../../src/components/BerriesLoadingScreen";
import { BERRIES_DRIVER_MAP_STYLE } from "../../../../src/BerriesMap/BerriesMapStyles";
import { BerriesPlaceResult, searchBerriesPlaces } from "../../../../src/BerriesMap/BerriesPlaceSearch";
import {
  BerriesCameraDirector,
  BerriesMapLayerManager,
  BerriesMapRenderPackage,
  BerriesNavigationEngine,
} from "../../../../src/BerriesNavigation";
import { BerriesVoiceAssistant } from "../../../../src/BerriesNavigation/BerriesVoiceAssistant";
import {
  actionSegmentsForSnapshot,
  distanceKm,
  distanceMeters,
  smoothDisplayRoute,
} from "../../../../src/BerriesNavigation/RouteGeometry";
import { supabase } from "../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const NAV_ROUTE = "rgba(250,204,21,0.96)";
const NAV_ROUTE_BODY = "rgba(255,255,255,0.22)";
const NAV_ROUTE_GLOW = "rgba(2,6,23,0.50)";
const NAV_ROUTE_EDGE = "rgba(255,255,255,0.94)";
const NAV_ROUTE_DASH: number[] = [12, 14];
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GLASS = "rgba(255,255,255,0.96)";
const SERVICE_TYPE = "ride";
const CAR_IMAGE = require("../../../../assets/images/berries-car-top-transparent.png");

const isDev = typeof __DEV__ !== "undefined" ? __DEV__ : false;
function devLog(...args: any[]) {
  if (isDev) console.log(...args);
}
function devWarn(...args: any[]) {
  if (isDev) console.warn(...args);
}

const GOOGLE_MAPS_API_KEY =
  Constants.expoConfig?.extra?.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
  process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ||
  "";

const DEFAULT_SEARCH_REGION = "Taiwan";
const STALE_REQUEST_TTL_MS = 30_000;
const LIVE_DRIVER_STALE_MS = 5 * 60 * 1000;
const PROVIDER_LOCATION_STALE_MS = 30 * 60 * 1000;
const MAX_ROUTE_FIT_KM = 18;
const CITY_MAP_ZOOM = 12.8;
const DEFAULT_MAP_POINT: Point = { latitude: 23.6978, longitude: 120.9605 };

const ROUTE_OFF_METERS = 65;
const ROUTE_SNAP_METERS = 45;
const ROUTE_REFRESH_METERS = 120;
const ROUTE_REFRESH_MS = 12000;
const CAMERA_REFRESH_MS = 650;

type Point = { latitude: number; longitude: number };
type RideStep = "pickup" | "dropoff" | "choose";
type VehicleType = "x" | "xl" | "xxl" | "comfort" | "pet" | "truck";
type PaymentMethod = "cash" | "card";
type RideMode = "request" | "searching" | "driver_coming" | "arrived" | "on_trip" | "completed" | "cancelled";

type PricingRow = {
  base_fare?: number | string | null;
  price_per_km?: number | string | null;
  price_per_minute?: number | string | null;
  minimum_fare?: number | string | null;
  currency?: string | null;
};

type ProviderRow = {
  id: string;
  provider_type?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  service_area?: string | null;
  city?: string | null;
  country_code?: string | null;
  verification_status?: string | null;
  can_receive_jobs?: boolean | null;
  is_available?: boolean | null;
  is_accepting_rides?: boolean | null;
  current_lat?: number | null;
  current_lng?: number | null;
  current_heading?: number | null;
  updated_at?: string | null;
};

type VehicleRow = {
  id: string;
  provider_id: string;
  vehicle_type?: string | null;
  make?: string | null;
  model?: string | null;
  color?: string | null;
  plate_number?: string | null;
  is_active?: boolean | null;
  vehicle_verification_status?: string | null;
};

type LiveLocationRow = {
  provider_id: string;
  request_id?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  lat?: number | null;
  lng?: number | null;
  heading?: number | null;
  updated_at?: string | null;
};

type Driver = {
  provider: ProviderRow;
  vehicle: VehicleRow | null;
  location: LiveLocationRow | null;
  point: Point;
  heading: number;
  distance_km: number | null;
};

type AvailableRideDriverRow = {
  provider_id: string;
  full_name?: string | null;
  display_name?: string | null;
  service_area?: string | null;
  city?: string | null;
  country_code?: string | null;
  provider_type?: string | null;
  is_available?: boolean | null;
  is_accepting_rides?: boolean | null;
  current_lat?: number | null;
  current_lng?: number | null;
  current_heading?: number | null;
  provider_updated_at?: string | null;
  vehicle_id?: string | null;
  vehicle_type?: string | null;
  make?: string | null;
  model?: string | null;
  color?: string | null;
  plate_number?: string | null;
  vehicle_is_active?: boolean | null;
  vehicle_verification_status?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  heading?: number | null;
  location_updated_at?: string | null;
  distance_km?: number | null;
};

type RideAvailability = {
  count: number;
  nearest: Driver | null;
};

type Estimate = {
  distanceKm: number;
  durationMin: number;
  fare: number;
  currency: string;
};

const RIDE_OPTIONS: {
  value: VehicleType;
  label: string;
  sub: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  multiplier: number;
}[] = [
  { value: "x", label: "Berries X", sub: "Everyday ride", icon: "car-outline", multiplier: 1 },
  { value: "xl", label: "Berries XL", sub: "Bigger car", icon: "car-estate", multiplier: 1.32 },
  { value: "xxl", label: "Berries XXL", sub: "Large group", icon: "van-passenger", multiplier: 1.52 },
  { value: "comfort", label: "Comfort", sub: "Better comfort", icon: "car-limousine", multiplier: 1.22 },
  { value: "pet", label: "Pet", sub: "Pet friendly", icon: "paw-outline", multiplier: 1.16 },
  { value: "truck", label: "Truck", sub: "Goods or load", icon: "truck-outline", multiplier: 1.48 },
];

function makeRegion(point: Point): Region {
  return {
    latitude: point.latitude,
    longitude: point.longitude,
    latitudeDelta: 0.035,
    longitudeDelta: 0.035,
  };
}

function toNumber(value: any) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

function getPoint(lat?: number | null, lng?: number | null): Point | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { latitude: lat, longitude: lng };
}

function getLivePoint(row?: LiveLocationRow | null) {
  return getPoint(row?.latitude, row?.longitude) || getPoint(row?.lat, row?.lng);
}

function getProviderCurrentPoint(provider?: ProviderRow | null) {
  return getPoint(provider?.current_lat, provider?.current_lng);
}

function midpoint(a: Point, b: Point): Point {
  return {
    latitude: (a.latitude + b.latitude) / 2,
    longitude: (a.longitude + b.longitude) / 2,
  };
}

function cityLevelCameraTarget(pickup: Point, dropoff: Point) {
  const km = distanceKm(pickup, dropoff);
  if (km <= MAX_ROUTE_FIT_KM) {
    return { shouldFitRoute: true, center: midpoint(pickup, dropoff), zoom: 13.8 };
  }
  return { shouldFitRoute: false, center: pickup, zoom: CITY_MAP_ZOOM };
}

function bearingBetween(a: Point, b: Point) {
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);

  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function offsetPoint(point: Point, heading: number, meters: number): Point {
  const radius = 6378137;
  const brng = (heading * Math.PI) / 180;
  const lat1 = (point.latitude * Math.PI) / 180;
  const lng1 = (point.longitude * Math.PI) / 180;
  const d = meters / radius;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brng)
  );

  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
    );

  return {
    latitude: (lat2 * 180) / Math.PI,
    longitude: (lng2 * 180) / Math.PI,
  };
}

function projectPointToSegment(point: Point, start: Point, end: Point) {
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

  if (!lengthSq) {
    return { point: start, distanceMeters: distanceMeters(point, start) };
  }

  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSq));

  const projected: Point = {
    longitude: (ax + t * dx) / lngScale,
    latitude: (ay + t * dy) / latScale,
  };

  return {
    point: projected,
    distanceMeters: distanceMeters(point, projected),
  };
}

function nearestPointOnRoute(point: Point, route: Point[]) {
  if (route.length === 0) return null;
  if (route.length === 1) {
    return { index: 0, point: route[0], distanceMeters: distanceMeters(point, route[0]) };
  }

  let best: { index: number; point: Point; distanceMeters: number } | null = null;

  for (let i = 0; i < route.length - 1; i += 1) {
    const projected = projectPointToSegment(point, route[i], route[i + 1]);

    if (!best || projected.distanceMeters < best.distanceMeters) {
      best = { index: i, point: projected.point, distanceMeters: projected.distanceMeters };
    }
  }

  return best;
}

function trimRouteFromPoint(point: Point | null, route: Point[]) {
  if (!point || route.length < 2) return route;

  const nearest = nearestPointOnRoute(point, route);
  if (!nearest) return route;

  const nextPoints = route.slice(Math.min(nearest.index + 1, route.length - 1));
  return [nearest.point, ...nextPoints];
}

function routeHeading(point: Point, route: Point[]) {
  if (route.length < 2) return 0;
  const nearest = nearestPointOnRoute(point, route);
  if (!nearest) return 0;
  const next = route[Math.min(nearest.index + 1, route.length - 1)];
  if (!next) return 0;
  return bearingBetween(point, next);
}

function routeKey(point: Point | null) {
  if (!point) return "none";
  return `${point.latitude.toFixed(5)},${point.longitude.toFixed(5)}`;
}

function routeSameEnough(a: Point[], b: Point[]) {
  if (a.length !== b.length) return false;
  if (!a.length) return true;
  const first = distanceMeters(a[0], b[0]);
  const last = distanceMeters(a[a.length - 1], b[b.length - 1]);
  return first < 2 && last < 2;
}

function etaFromKm(km?: number | null) {
  if (km === null || km === undefined || !Number.isFinite(km)) return "No nearby drivers";
  const minutes = Math.max(1, Math.round((km / 30) * 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}

function formatDriverDistance(km?: number | null) {
  if (km === null || km === undefined || !Number.isFinite(km)) return "--";
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  return `${km.toFixed(km < 10 ? 1 : 0)} km`;
}

function driverEtaDistanceText(driver?: Driver | null) {
  if (!driver) return "No car available nearby";
  return `${etaFromKm(driver.distance_km)} • ${formatDriverDistance(driver.distance_km)} away`;
}

function isLiveLocationFresh(row?: LiveLocationRow | null) {
  if (!row?.updated_at) return false;
  const updatedAt = Date.parse(row.updated_at);
  if (!Number.isFinite(updatedAt)) return false;
  return Date.now() - updatedAt <= LIVE_DRIVER_STALE_MS;
}

function isProviderLocationFresh(provider?: ProviderRow | null) {
  if (!provider?.updated_at) return false;
  const updatedAt = Date.parse(provider.updated_at);
  if (!Number.isFinite(updatedAt)) return false;
  return Date.now() - updatedAt <= PROVIDER_LOCATION_STALE_MS;
}

function formatMeters(value?: number | null) {
  const meters = Number(value || 0);
  if (!Number.isFinite(meters) || meters <= 0) return "--";
  if (meters < 1000) return `${Math.max(5, Math.round(meters / 5) * 5)} m`;
  const km = meters / 1000;
  return `${km.toFixed(km < 10 ? 1 : 0)} km`;
}

function formatMinutesFromSeconds(value?: number | null) {
  const seconds = Number(value || 0);
  if (!Number.isFinite(seconds) || seconds <= 0) return "--";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}

function normalizeNavigationIcon(value?: string | null): keyof typeof MaterialCommunityIcons.glyphMap {
  const safeValue = String(value || "arrow-up-bold");
  const icon = (safeValue.startsWith("shield:") ? "arrow-up-bold" : safeValue) as keyof typeof MaterialCommunityIcons.glyphMap;
  return icon || "arrow-up-bold";
}

function isRecommendedLaneIcon(value?: string | null) {
  const icon = String(value || "").toLowerCase();
  return !!icon && icon !== "minus" && icon !== "arrow-up-thin";
}

function money(value?: number | null, currency?: string | null) {
  if (value === null || value === undefined) return "--";
  const code = String(currency || "").trim().toUpperCase();
  const amount = Math.round(Number(value || 0)).toLocaleString();
  return code ? `${code} ${amount}` : amount;
}

function displayDriverName(provider?: ProviderRow | null) {
  return provider?.display_name || provider?.full_name || "Driver";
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

function providerMatchesPickupScope(provider: ProviderRow, pickupCountryCode?: string | null, pickupCity?: string | null) {
  const providerCountry = normalizeCountryScope(provider.country_code);
  const pickupCountry = normalizeCountryScope(pickupCountryCode);
  if (providerCountry && pickupCountry && providerCountry !== pickupCountry) return false;

  const providerCity = normalizeCityScope(provider.city || provider.service_area);
  const requestedCity = normalizeCityScope(pickupCity);
  if (!requestedCity || !providerCity) return true;
  if (
    providerCity === requestedCity ||
    providerCity.includes(requestedCity) ||
    requestedCity.includes(providerCity)
  ) {
    return true;
  }

  // Ride pickup reverse-geocoding often returns a district/neighborhood, not the
  // municipality saved on the driver profile. Keep country + distance as the
  // final guard so a nearby online driver is not hidden by text mismatch.
  return true;
}

function vehicleIsAvailableForRide(vehicle?: VehicleRow | null) {
  if (!vehicle) return false;
  return (
    vehicle.is_active === true ||
    String(vehicle.vehicle_verification_status || "").toLowerCase() === "approved"
  );
}

function vehicleMatchesRideType(vehicle: VehicleRow | null | undefined, requested: VehicleType) {
  const kind = String(vehicle?.vehicle_type || "").trim().toLowerCase();

  if (requested === "x") {
    return !kind || ["x", "taxi", "sedan", "car", "standard"].includes(kind);
  }

  return kind === requested;
}

function getRideAvailability(drivers: Driver[], requested: VehicleType): RideAvailability {
  const matches = drivers.filter(
    (driver) =>
      vehicleIsAvailableForRide(driver.vehicle) &&
      vehicleMatchesRideType(driver.vehicle, requested),
  );
  return {
    count: matches.length,
    nearest: matches[0] || null,
  };
}

function driverFromAvailableRideRow(row: AvailableRideDriverRow): Driver | null {
  if (!row?.provider_id) return null;

  const point = getPoint(row.latitude, row.longitude);
  if (!point) return null;

  const provider: ProviderRow = {
    id: row.provider_id,
    provider_type: row.provider_type,
    full_name: row.full_name,
    display_name: row.display_name,
    service_area: row.service_area,
    city: row.city,
    country_code: row.country_code,
    verification_status: "approved",
    can_receive_jobs: true,
    is_available: row.is_available,
    is_accepting_rides: row.is_accepting_rides,
    current_lat: row.current_lat,
    current_lng: row.current_lng,
    current_heading: row.current_heading,
    updated_at: row.provider_updated_at,
  };

  const vehicle: VehicleRow | null = row.vehicle_id
    ? {
        id: row.vehicle_id,
        provider_id: row.provider_id,
        vehicle_type: row.vehicle_type,
        make: row.make,
        model: row.model,
        color: row.color,
        plate_number: row.plate_number,
        is_active: row.vehicle_is_active,
        vehicle_verification_status: row.vehicle_verification_status,
      }
    : null;

  const location: LiveLocationRow = {
    provider_id: row.provider_id,
    latitude: row.latitude,
    longitude: row.longitude,
    heading: row.heading,
    updated_at: row.location_updated_at,
  };

  return {
    provider,
    vehicle,
    location,
    point,
    heading: Number(row.heading ?? row.current_heading ?? 0),
    distance_km:
      typeof row.distance_km === "number" && Number.isFinite(row.distance_km)
        ? row.distance_km
        : null,
  };
}

function isSchemaCacheColumnError(error: any, columns: string[]) {
  const message = String(error?.message || "").toLowerCase();
  return (
    message.includes("schema cache") &&
    columns.some((column) => message.includes(`"${column.toLowerCase()}"`) || message.includes(column.toLowerCase()))
  );
}

async function insertRideRequest(payload: Record<string, any>) {
  const { data, error } = await supabase
    .from("berries_ride_requests")
    .insert(payload)
    .select("*")
    .single();

  if (!error) return data;

  if (isSchemaCacheColumnError(error, ["city", "country_code"])) {
    const fallbackPayload = { ...payload };
    delete fallbackPayload.city;
    delete fallbackPayload.country_code;

    const retry = await supabase
      .from("berries_ride_requests")
      .insert(fallbackPayload)
      .select("*")
      .single();

    if (!retry.error) return retry.data;
    throw retry.error;
  }

  throw error;
}

function calculateFare(pricing: PricingRow | null, km: number, min: number, multiplier: number) {
  if (!pricing) return 0;

  const total =
    (toNumber(pricing.base_fare) +
      km * toNumber(pricing.price_per_km) +
      min * toNumber(pricing.price_per_minute)) *
    multiplier;

  return Math.max(total, toNumber(pricing.minimum_fare));
}

function statusToRideMode(status?: string | null, hasDriver = false): RideMode {
  const s = String(status || "").toLowerCase();

  if (s.includes("complete")) return "completed";
  if (s.includes("cancel")) return "cancelled";
  if (s.includes("picked") || s.includes("progress") || s.includes("to_dropoff")) return "on_trip";
  if (s.includes("arrived")) return "arrived";
  if (s.includes("driver_to_pickup") || s.includes("accepted") || s.includes("assigned") || hasDriver) {
    return "driver_coming";
  }
  if (s === "open" || s === "searching") return "searching";
  return "request";
}

function isGoogleRoadRoute(route: any) {
  const providerName = String(route?.provider || "");
  return (
    providerName === "google_routes" ||
    providerName === "google_directions" ||
    providerName === "google_navigation_sdk"
  );
}

async function reverseAddress(point: Point, fallback = "") {
  try {
    const result = await Location.reverseGeocodeAsync(point);
    const first = result?.[0];

    if (!first) return { address: fallback, countryCode: "", city: "" };

    const address = [first.name, first.street, first.district, first.city, first.region, first.country]
      .filter(Boolean)
      .join(", ");

    return {
      address: address || fallback,
      countryCode: first.isoCountryCode || "",
      city: first.city || first.region || first.subregion || "",
    };
  } catch {
    return { address: fallback, countryCode: "", city: "" };
  }
}

function normalizeCityScope(value?: string | null) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\s+(city|county|district)$/i, "");
}

function normalizeSearchText(value: string, countryCode?: string | null) {
  const clean = String(value || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";

  const lower = clean.toLowerCase();
  const hasTaiwan =
    lower.includes("taiwan") ||
    lower.includes("台灣") ||
    lower.includes("台湾") ||
    lower.includes("taichung") ||
    lower.includes("taipei") ||
    lower.includes("kaohsiung") ||
    lower.includes("tainan") ||
    lower.includes("hsinchu");

  if (hasTaiwan) return clean;

  if (countryCode) return `${clean}, ${countryCode}`;
  return `${clean}, ${DEFAULT_SEARCH_REGION}`;
}

function pointFromGoogleGeometry(item: any): Point | null {
  const lat = item?.geometry?.location?.lat;
  const lng = item?.geometry?.location?.lng;
  return getPoint(typeof lat === "number" ? lat : Number(lat), typeof lng === "number" ? lng : Number(lng));
}

async function googleGeocodeAddress(address: string): Promise<Point | null> {
  if (!GOOGLE_MAPS_API_KEY) return null;

  try {
    const url =
      `https://maps.googleapis.com/maps/api/geocode/json` +
      `?address=${encodeURIComponent(address)}` +
      `&region=tw` +
      `&key=${GOOGLE_MAPS_API_KEY}`;

    const response = await fetch(url);
    const json = await response.json();
    const first = json?.results?.[0];

    return pointFromGoogleGeometry(first);
  } catch {
    return null;
  }
}

async function geocodeAddress(address: string, countryCode?: string | null): Promise<Point | null> {
  const clean = normalizeSearchText(address, countryCode);
  if (!clean) return null;

  try {
    const native = await Location.geocodeAsync(clean);
    if (native?.length) {
      const point = getPoint(native[0].latitude, native[0].longitude);
      if (point) return point;
    }
  } catch {}

  return googleGeocodeAddress(clean);
}

async function googleTextSearchPlaces(query: string): Promise<BerriesPlaceResult[]> {
  if (!GOOGLE_MAPS_API_KEY) return [];

  try {
    const url =
      `https://maps.googleapis.com/maps/api/place/textsearch/json` +
      `?query=${encodeURIComponent(query)}` +
      `&region=tw` +
      `&language=en` +
      `&key=${GOOGLE_MAPS_API_KEY}`;

    const response = await fetch(url);
    const json = await response.json();
    const results = Array.isArray(json?.results) ? json.results : [];

    return results
      .slice(0, 8)
      .map((item: any): BerriesPlaceResult | null => {
        const point = pointFromGoogleGeometry(item);
        if (!point) return null;

        return {
          id: item.place_id || `${point.latitude}-${point.longitude}`,
          title: item.name || item.formatted_address || query,
          subtitle: item.formatted_address || item.vicinity || query,
          latitude: point.latitude,
          longitude: point.longitude,
        };
      })
      .filter(Boolean) as BerriesPlaceResult[];
  } catch {
    return [];
  }
}

async function searchPlacesRobust(query: string, countryCode?: string | null): Promise<BerriesPlaceResult[]> {
  const clean = String(query || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];

  const expanded = normalizeSearchText(clean, countryCode);

  const attempts = [
    clean,
    expanded,
    `${clean} station Taiwan`,
    `${clean} MRT Taiwan`,
  ];

  const seen: Record<string, boolean> = {};
  const allResults: BerriesPlaceResult[] = [];

  for (const attempt of attempts) {
    if (!attempt || seen[`q:${attempt.toLowerCase()}`]) continue;
    seen[`q:${attempt.toLowerCase()}`] = true;

    try {
      const localResults = await searchBerriesPlaces(attempt);
      for (const item of localResults || []) {
        const key = `${item.latitude.toFixed(5)},${item.longitude.toFixed(5)}`;
        if (seen[key]) continue;
        seen[key] = true;
        allResults.push(item);
      }
    } catch {}

    if (allResults.length >= 5) break;
  }

  if (allResults.length) return allResults.slice(0, 8);

  for (const attempt of attempts) {
    const googleResults = await googleTextSearchPlaces(attempt);
    for (const item of googleResults) {
      const key = `${item.latitude.toFixed(5)},${item.longitude.toFixed(5)}`;
      if (seen[key]) continue;
      seen[key] = true;
      allResults.push(item);
    }

    if (allResults.length >= 5) break;
  }

  if (allResults.length) return allResults.slice(0, 8);

  const point = await geocodeAddress(expanded, countryCode);
  if (!point) return [];

  return [
    {
      id: `${point.latitude}-${point.longitude}`,
      title: clean,
      subtitle: expanded,
      latitude: point.latitude,
      longitude: point.longitude,
    },
  ];
}

function formatSearchTime(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const minutes = Math.floor(safe / 60);
  const remain = safe % 60;
  return `${minutes}:${String(remain).padStart(2, "0")}`;
}

function isStaleRideRequest(row?: { status?: string | null; updated_at?: string | null; created_at?: string | null } | null) {
  const status = String(row?.status || "").toLowerCase();
  if (!["open", "searching"].includes(status)) return false;

  const timestamp = row?.updated_at || row?.created_at;
  if (!timestamp) return false;

  const parsed = Date.parse(timestamp);
  if (!Number.isFinite(parsed)) return false;

  return Date.now() - parsed > STALE_REQUEST_TTL_MS;
}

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
      JSON.stringify(line.lineDashPattern || []),
    ]),
    polygons: renderPackage.polygons.map((polygon) => [
      polygon.id,
      polygon.coordinates.length,
      polygon.visible,
    ]),
  });
}

export default function RideRequestScreen() {
  const params = useLocalSearchParams<{
    activeRequestId?: string;
    openLiveTrip?: string;
  }>();

  const sheetY = useRef(new Animated.Value(0)).current;
  const routeEngineRef = useRef(new BerriesNavigationEngine());
  const voiceAssistantRef = useRef(
    new BerriesVoiceAssistant({ enabled: false, rate: 0.98, language: "en-US" }),
  );
  const cameraDirectorRef = useRef(new BerriesCameraDirector());
  const layerManagerRef = useRef(new BerriesMapLayerManager());
  const pickupPointRef = useRef<Point | null>(null);
  const dropoffPointRef = useRef<Point | null>(null);
  const rideModeRef = useRef<RideMode>("request");
  const activeRequestIdRef = useRef("");
  const liveDriverPointRef = useRef<Point | null>(null);
  // Never lose the accepted car during accepted -> arrived -> picked_up transitions.
  // This ref is cleared only when the ride becomes terminal or a brand-new request starts.
  const lastVisibleAcceptedDriverPointRef = useRef<Point | null>(null);
  const roadRouteRef = useRef<Point[]>([]);
  const liveRouteRef = useRef<any>(null);
  const lastNavigationSnapshotRef = useRef<any>(null);
  const targetPointRef = useRef<Point | null>(null);
  const routeLoadingRef = useRef(false);
  const routeBuildGenerationRef = useRef(0);
  const lastRouteBuildAtRef = useRef(0);
  const lastRouteOriginRef = useRef<Point | null>(null);
  const lastRouteTargetKeyRef = useRef("");
  const lastRideRoutePhaseRef = useRef("");
  const lastCameraAtRef = useRef(0);
  const followDriverRef = useRef(true);
  const nearbyRefreshAtRef = useRef(0);
  const lastRerouteAtRef = useRef(0);
  const lastLayerPackageKeyRef = useRef("");

  const restoreActiveCustomerRide = useCallback(async () => {
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) return false;

      const user = authData.user;
      if (!user) return false;

      const { data, error } = await supabase
        .from("berries_ride_requests")
        .select("id,status,updated_at,created_at")
        .eq("customer_user_id", user.id)
        .in("status", [
          "open", "searching", "accepted", "assigned", "driver_to_pickup",
          "arrived", "picked_up", "driver_to_dropoff", "in_progress",
          "to_dropoff", "on_trip",
        ])
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error || !data?.id) return false;

      if (isStaleRideRequest(data as any)) {
        await supabase
          .from("berries_ride_requests")
          .update({
            status: "cancelled",
            cancelled_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", data.id);
        return false;
      }

      activeRequestIdRef.current = data.id;
      setActiveRequestId(data.id);
      setActiveRide(data);
      setRequestPanelOpen(false);
      await loadActiveRideSnapshot(data.id);
      return true;
    } catch {
      return false;
    }
  }, []);

  const [booting, setBooting] = useState(true);
  const [gpsReady, setGpsReady] = useState(false);
  const [step, setStep] = useState<RideStep>("pickup");

  const [pickupAddress, setPickupAddress] = useState("");
  const [dropoffAddress, setDropoffAddress] = useState("");
  const [pickupCountryCode, setPickupCountryCode] = useState("");
  const [pickupCity, setPickupCity] = useState("");

  const [pickupPoint, setPickupPoint] = useState<Point | null>(null);
  const [dropoffPoint, setDropoffPoint] = useState<Point | null>(null);

  const [vehicleType, setVehicleType] = useState<VehicleType>("x");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");

  const [pricing, setPricing] = useState<PricingRow | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [placeResults, setPlaceResults] = useState<BerriesPlaceResult[]>([]);

  // ⏱️ Search timeout ref
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [activeRequestId, setActiveRequestId] = useState("");
  const [acceptedDriverId, setAcceptedDriverId] = useState("");
  const [acceptedDriverSnapshot, setAcceptedDriverSnapshot] = useState<{
    point: Point;
    heading: number;
  } | null>(null);
  const [rideMode, setRideMode] = useState<RideMode>("request");
  const [searchStartedAt, setSearchStartedAt] = useState<number | null>(null);
  const [searchSeconds, setSearchSeconds] = useState(0);

  const [requestPanelOpen, setRequestPanelOpen] = useState(true);
  const [activeRide, setActiveRide] = useState<any>(null);
  const [completedRideForRating, setCompletedRideForRating] = useState<any>(null);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState("");
  const [submittingRating, setSubmittingRating] = useState(false);
  const [liveDriverPoint, setLiveDriverPoint] = useState<Point | null>(null);
  const lastVisibleDriverPointRef = useRef<Point | null>(null);
  const [liveDriverHeading, setLiveDriverHeading] = useState(0);
  const [routeCoords, setRouteCoords] = useState<Point[]>([]);
  const [routePulse, setRoutePulse] = useState(false);
  const [navigationSnapshot, setNavigationSnapshot] = useState<any>(null);
  const [followingDriver, setFollowingDriver] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [mapLayers, setMapLayers] = useState<BerriesMapRenderPackage>(
    layerManagerRef.current.getRenderPackage(),
  );

  const [loadingLocation, setLoadingLocation] = useState(false);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    pickupPointRef.current = pickupPoint;
  }, [pickupPoint]);

  useEffect(() => {
    dropoffPointRef.current = dropoffPoint;
  }, [dropoffPoint]);

  useEffect(() => {
    rideModeRef.current = rideMode;
  }, [rideMode]);

  useEffect(() => {
    if (rideMode !== "searching" || !searchStartedAt) {
      setSearchSeconds(0);
      return;
    }

    const timer = setInterval(() => {
      setSearchSeconds(Math.floor((Date.now() - searchStartedAt) / 1000));
    }, 1000);

    return () => clearInterval(timer);
  }, [rideMode, searchStartedAt]);

  useEffect(() => {
    roadRouteRef.current = routeCoords;
  }, [routeCoords]);

  useEffect(() => {
    lastNavigationSnapshotRef.current = navigationSnapshot;
  }, [navigationSnapshot]);

  useEffect(() => {
    liveDriverPointRef.current = liveDriverPoint;
    if (liveDriverPoint) lastVisibleAcceptedDriverPointRef.current = liveDriverPoint;
  }, [liveDriverPoint]);

  useEffect(() => {
    followDriverRef.current = followingDriver;
  }, [followingDriver]);

  useEffect(() => {
    return () => {
      voiceAssistantRef.current.stop();
    };
  }, []);

  useEffect(() => {
    const assistant = voiceAssistantRef.current;
    assistant.setEnabled(voiceEnabled);
    if (!voiceEnabled) return;
    if (navigationSnapshot?.isNavigating) {
      assistant.processSnapshot(navigationSnapshot);
    }
  }, [navigationSnapshot, voiceEnabled]);

  useEffect(() => {
    targetPointRef.current = rideMode === "on_trip" ? dropoffPoint : pickupPoint;
  }, [rideMode, pickupPoint, dropoffPoint]);

  const selectedRide = useMemo(() => {
    return RIDE_OPTIONS.find((item) => item.value === vehicleType) || RIDE_OPTIONS[0];
  }, [vehicleType]);

  const nearestDriver = useMemo(() => {
    return getRideAvailability(drivers, vehicleType).nearest;
  }, [drivers, vehicleType]);

  const rideAvailability = useMemo(() => {
    return RIDE_OPTIONS.reduce(
      (acc, option) => {
        acc[option.value] = getRideAvailability(drivers, option.value);
        return acc;
      },
      {} as Record<VehicleType, RideAvailability>,
    );
  }, [drivers]);

  const selectedAvailability = rideAvailability[vehicleType] || { count: 0, nearest: null };

  const statusText = useMemo(() => {
    if (rideMode === "searching") return "Connecting to drivers";
    if (rideMode === "driver_coming") return "Driver is on the way";
    if (rideMode === "arrived") return "Driver has arrived";
    if (rideMode === "on_trip") return dropoffAddress ? `Heading to ${dropoffAddress}` : "Heading to destination";
    if (rideMode === "completed") return "Trip completed";
    if (rideMode === "cancelled") return "Ride cancelled";
    if (loadingDrivers) return "Checking cars";
    if (nearestDriver) return driverEtaDistanceText(nearestDriver);
    if (drivers.length > 0) return `${drivers.length} cars nearby`;
    return "No nearby drivers";
  }, [rideMode, loadingDrivers, nearestDriver, drivers.length, dropoffAddress]);

  const acceptedDriverFallback = useMemo(() => {
    if (!acceptedDriverId) return null;
    const driver = drivers.find((item) => item.provider.id === acceptedDriverId);
    if (!driver?.point) return acceptedDriverSnapshot;
    return {
      point: driver.point,
      heading: driver.heading || 0,
    };
  }, [acceptedDriverId, acceptedDriverSnapshot, drivers]);

  const navigationDriverPoint =
    liveDriverPoint ||
    acceptedDriverFallback?.point ||
    lastVisibleAcceptedDriverPointRef.current ||
    null;
  const navigationDriverHeading = liveDriverPoint
    ? liveDriverHeading
    : acceptedDriverFallback?.heading || liveDriverHeading || 0;

  const distanceToDriver = useMemo(() => {
    if (!navigationDriverPoint || !pickupPoint) return 0;
    return distanceKm(navigationDriverPoint, pickupPoint);
  }, [navigationDriverPoint, pickupPoint]);

  const visibleRouteCoords = useMemo(() => {
    const trimmed = trimRouteFromPoint(navigationDriverPoint, routeCoords);
    if (!navigationDriverPoint || !trimmed.length) return trimmed;
    // Join the route to the exact live driver/car GPS instead of starting ahead.
    return [
      navigationDriverPoint,
      ...trimmed.filter((point, index) =>
        index > 0 || distanceKm(navigationDriverPoint, point) > 0.003
      ),
    ];
  }, [navigationDriverPoint, routeCoords]);

type CustomerManeuverInfo = {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  road: string;
  distance: string;
  laneText: string;
  laneIcons: (keyof typeof MaterialCommunityIcons.glyphMap)[];
  nextIcon: keyof typeof MaterialCommunityIcons.glyphMap | null;
  nextRoadName: string;
};

const customerManeuverInfo = useMemo<CustomerManeuverInfo>(() => {
  const fallbackPlaceName = rideMode === "on_trip" ? dropoffAddress : pickupAddress;
  const point = navigationDriverPoint ?? pickupPoint;

  // The sign engine requires a real, non-null current coordinate. Before the
  // driver or pickup coordinate is available, show a safe waiting state rather
  // than passing null into navigation calculations.
  if (!point) {
    return {
      icon: "arrow-up" as keyof typeof MaterialCommunityIcons.glyphMap,
      title: "Waiting for driver location",
      road: "",
      distance: "",
      laneText: "",
      laneIcons: ["arrow-up" as keyof typeof MaterialCommunityIcons.glyphMap],
      nextIcon: null,
      nextRoadName: "",
    };
  }

  const safeTargetPoint =
    targetPointRef.current ??
    dropoffPoint ??
    pickupPoint ??
    point;

  const sign = routeEngineRef.current.sign.getCurrentSign({
    snapshot: navigationSnapshot,
    route: liveRouteRef.current,
    currentPoint: point,
    targetPoint: safeTargetPoint,
    fallbackPlaceName,
    fallbackDistanceKm:
      navigationSnapshot?.distanceToDestinationMeters
        ? navigationSnapshot.distanceToDestinationMeters / 1000
        : distanceKm(point, safeTargetPoint),
    heading: navigationDriverHeading,
  });

  return {
    icon: normalizeNavigationIcon(sign.icon),
    title: sign.primaryText || navigationSnapshot?.cleanInstruction || "Continue",
    road: sign.roadShield ? `${sign.roadShield}  ${sign.roadName}` : sign.roadName,
    distance: sign.distanceText || formatMeters(navigationSnapshot?.distanceToStepMeters),
    laneText: sign.laneText || navigationSnapshot?.laneText || "Stay in lane",
    laneIcons: (sign.laneIcons?.length ? sign.laneIcons : [sign.icon]).map(normalizeNavigationIcon),
    nextIcon: sign.nextIcon ? normalizeNavigationIcon(sign.nextIcon) : null,
    nextRoadName: sign.nextRoadName || navigationSnapshot?.nextInstruction?.roadName || "",
  };
}, [
  navigationSnapshot,
  navigationDriverPoint,
  navigationDriverHeading,
  pickupPoint,
  dropoffPoint,
  pickupAddress,
  dropoffAddress,
  rideMode,
]);

  const customerIdleNavigation = navigationSnapshot?.idleNavigation || null;
  const showCustomerNavigationSigns =
    rideMode !== "request" && rideMode !== "searching" && !!navigationSnapshot;
  const showCustomerIdleCruise = false;
  const showCustomerMiniMap = false;

  useEffect(() => {
    const manager = layerManagerRef.current;
    manager.registerLayer({ id: "client-route", owner: "request-screen", kind: "route", priority: 20 });
    manager.registerLayer({ id: "client-pins", owner: "request-screen", kind: "pickup", priority: 40 });
    manager.registerLayer({ id: "client-drivers", owner: "request-screen", kind: "nearby_drivers", priority: 60 });

    const unsubscribe = manager.subscribe((nextPackage) => {
      const key = mapRenderPackageKey(nextPackage);
      if (lastLayerPackageKeyRef.current === key) return;
      lastLayerPackageKeyRef.current = key;
      setMapLayers(nextPackage);
    });

    return () => {
      unsubscribe();
      manager.removeByOwner("request-screen");
    };
  }, []);

  useEffect(() => {
    const manager = layerManagerRef.current;
    const displayRoute = smoothDisplayRoute(visibleRouteCoords, 32, 8);
    const actionSegments = actionSegmentsForSnapshot(displayRoute, navigationSnapshot);
    const yellowDash = routePulse ? [4, 18] : NAV_ROUTE_DASH;

    manager.setPolylines("client-route",
      displayRoute.length > 1
        ? [
            {
              id: "client-active-route-shadow-outline",
              kind: "glow",
              coordinates: displayRoute,
              strokeWidth: 10,
              strokeColor: NAV_ROUTE_GLOW,
              zIndex: 17,
            },
            {
              id: "client-active-route-white-border",
              kind: "glow",
              coordinates: displayRoute,
              strokeWidth: 8,
              strokeColor: NAV_ROUTE_EDGE,
              zIndex: 18,
            },
            {
              id: "client-active-route-glass-body",
              kind: "lane",
              coordinates: displayRoute,
              strokeWidth: 5,
              strokeColor: NAV_ROUTE_BODY,
              zIndex: 19,
            },
            {
              id: "client-active-route-yellow-dash",
              kind: "center",
              coordinates: displayRoute,
              strokeWidth: 2,
              strokeColor: NAV_ROUTE,
              lineDashPattern: yellowDash,
              zIndex: 20,
            },
            {
              id: "client-active-route-glass-sheen",
              kind: "custom" as const,
              coordinates: displayRoute,
              strokeWidth: 1.5,
              strokeColor: "rgba(255,255,255,0.38)",
              lineDashPattern: [3, 18],
              zIndex: 21,
            },
            ...actionSegments.flatMap((segment) => [
              {
                id: `client-action-highlight-edge-${segment.id}`,
                kind: "custom" as const,
                coordinates: segment.coordinates,
                strokeWidth: 11,
                strokeColor: "#ffffff",
                zIndex: 28,
              },
              {
                id: `client-action-highlight-core-${segment.id}`,
                kind: "custom" as const,
                coordinates: segment.coordinates,
                strokeWidth: 8,
                strokeColor: "#ffffff",
                zIndex: 29,
              },
            ]),
          ]
        : [],
    );

    manager.setMarkers("client-pins", [
      ...(pickupPoint
        ? [
            {
              id: "client-pickup",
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
              id: "client-dropoff",
              kind: "dropoff",
              coordinate: dropoffPoint,
              title: "Drop-off",
              zIndex: 41,
            },
          ]
        : []),
    ]);

    const driverMarkers =
      rideMode === "request" || rideMode === "searching"
        ? drivers.map((driver) => ({
            id: `nearby-${driver.provider.id}`,
            kind: "nearby_driver",
            coordinate: driver.point,
            title: displayDriverName(driver.provider),
            description: driverEtaDistanceText(driver),
            heading: driver.heading || 0,
            imageKey: "car",
            zIndex: 70,
          }))
        : navigationDriverPoint
          ? [
              {
                id: "client-live-driver",
                kind: "live_driver",
                coordinate: navigationDriverPoint,
                title: "Your driver",
                heading: navigationDriverHeading || 0,
                imageKey: "car",
                zIndex: 80,
              },
            ]
          : [];

    manager.setMarkers("client-drivers", driverMarkers);
  }, [visibleRouteCoords, pickupPoint, dropoffPoint, rideMode, drivers, navigationDriverPoint, navigationDriverHeading, navigationSnapshot, showCustomerNavigationSigns, customerManeuverInfo.icon, customerManeuverInfo.title, routePulse]);

  useEffect(() => {
    if (!visibleRouteCoords.length) return;
    const timer = setInterval(() => setRoutePulse((value) => !value), 650);
    return () => clearInterval(timer);
  }, [visibleRouteCoords.length]);

  const getSafeRouteStrokeColor = useCallback((line: any) => {
    const color = String(line?.strokeColor || "").toLowerCase();
    const isOldBlueRoute =
      color.includes("#0f67ff") ||
      color.includes("#2563eb") ||
      color.includes("#1d4ed8") ||
      color.includes("#3b82f6") ||
      color.includes("15,103,255") ||
      color.includes("37,99,235");

    if (!isOldBlueRoute) return line?.strokeColor || NAV_ROUTE;
    if (line?.kind === "center") return NAV_ROUTE;
    if (line?.kind === "glow") return NAV_ROUTE_GLOW;
    return NAV_ROUTE_BODY;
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
          key={marker.id}
          coordinate={marker.coordinate}
          title={marker.title || "Pickup"}
          zIndex={marker.zIndex || 40}
          draggable={rideMode === "request"}
          onDragEnd={async (event) => {
            const point = event.nativeEvent.coordinate;
            setPickupPoint(point);
            const result = await reverseAddress(point, "Dropped pickup pin");
            setPickupAddress(result.address || "Dropped pickup pin");
            setPickupCountryCode(result.countryCode || pickupCountryCode);
            setPickupCity(result.city || pickupCity);
            setStep("dropoff");
          }}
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
          key={marker.id}
          coordinate={marker.coordinate}
          title={marker.title || "Drop-off"}
          zIndex={marker.zIndex || 41}
          draggable={rideMode === "request"}
          onDragEnd={async (event) => {
            const point = event.nativeEvent.coordinate;
            setDropoffPoint(point);
            const result = await reverseAddress(point, "Dropped destination pin");
            setDropoffAddress(result.address || "Dropped destination pin");
            setStep("choose");
          }}
        >
          <View style={styles.dropPin}>
            <MaterialCommunityIcons name="flag-checkered" size={16} color="#ffffff" />
          </View>
        </Marker>
      );
    }

    if (marker.kind === "maneuver") return null;

    if (marker.kind === "nearby_driver" || marker.kind === "live_driver") {
      return (
        <Marker
          key={marker.id}
          coordinate={marker.coordinate}
          title={marker.title || "Driver"}
          description={marker.description || undefined}
          anchor={marker.anchor || { x: 0.5, y: 0.5 }}
          flat
          rotation={marker.heading || 0}
          zIndex={marker.zIndex || 70}
        >
          <Image source={CAR_IMAGE} resizeMode="contain" style={styles.carImage} />
        </Marker>
      );
    }

    return (
      <Marker key={marker.id} coordinate={marker.coordinate} title={marker.title || undefined} zIndex={marker.zIndex || 1} />
    );
  }, [rideMode, pickupCountryCode, pickupCity]);

  function setRouteSafely(nextRoute: Point[]) {
    setRouteCoords((prev) => {
      if (routeSameEnough(prev, nextRoute)) return prev;
      roadRouteRef.current = nextRoute;
      return nextRoute;
    });
  }

  async function buildMapRoute(origin: Point, destination: Point, force = false) {
    const now = Date.now();
    const targetKey = routeKey(destination);
    const lastOrigin = lastRouteOriginRef.current;
    const originMoved = lastOrigin ? distanceMeters(origin, lastOrigin) : Infinity;
    const hasRoute = roadRouteRef.current.length > 1;

    if (
      !force &&
      hasRoute &&
      lastRouteTargetKeyRef.current === targetKey &&
      originMoved < ROUTE_REFRESH_METERS &&
      now - lastRouteBuildAtRef.current < ROUTE_REFRESH_MS
    ) {
      return;
    }

    // Allow a new drop-off route request to supersede an older pickup route
    // request that is still awaiting Google. The newest generation is authoritative.
    const buildGeneration = ++routeBuildGenerationRef.current;

    try {
      routeLoadingRef.current = true;
      lastRouteBuildAtRef.current = now;
      lastRouteOriginRef.current = origin;
      lastRouteTargetKeyRef.current = targetKey;

      const route = await routeEngineRef.current.buildRoute(origin, destination);
      if (buildGeneration !== routeBuildGenerationRef.current) return;
      const latestTarget = targetPointRef.current;
      if (!latestTarget || routeKey(latestTarget) !== targetKey) return;
      if (!isGoogleRoadRoute(route)) {
        devWarn("[RideRequest] Google road route unavailable:", route?.etaReason || route?.provider);
        liveRouteRef.current = null;
        setRouteSafely([]);
        setNavigationSnapshot(null);
        return;
      }
      liveRouteRef.current = route;
      await routeEngineRef.current.startNavigation(route, { voiceEnabled: false, silent: true });
      const coords = route?.coords?.length ? route.coords : [];
      if (coords.length > 1) setRouteSafely(coords);
    } catch {
    } finally {
      if (buildGeneration === routeBuildGenerationRef.current) {
        routeLoadingRef.current = false;
      }
    }
  }

  function followDriverCameraFromUpdate(update: any, force = false) {
    if (!followDriverRef.current) return;

    const engine = routeEngineRef.current;
    const snapshot = update?.snapshot || null;
    const camera = update?.camera || snapshot?.cameraSuggestion || snapshot?.camera;

    if (!camera?.center) return;
    if (!force && !engine.shouldAnimateCamera(CAMERA_REFRESH_MS)) return;

    lastCameraAtRef.current = Date.now();

    cameraDirectorRef.current.animateCamera(
      {
        center: camera.center,
        heading: camera.heading || 0,
        pitch: camera.pitch ?? 0,
        zoom: camera.zoom ?? 15.8,
      },
      force ? 500 : camera.durationMs || 650,
    );
  }

  function followDriverCamera(point: Point, heading = 0, force = false) {
    const update = routeEngineRef.current.updateNavigation({
      latitude: point.latitude,
      longitude: point.longitude,
      heading,
      speed: 0,
      accuracy: null,
      timestamp: Date.now(),
    });

    const snapshot = update.snapshot || null;
    lastNavigationSnapshotRef.current = snapshot;
    setNavigationSnapshot(snapshot);

    followDriverCameraFromUpdate(update, force);
  }

  function toggleCustomerVoice() {
    setVoiceEnabled((current) => {
      const next = !current;
      voiceAssistantRef.current.setEnabled(next);
      if (next && navigationSnapshot?.isNavigating) {
        voiceAssistantRef.current.speakCurrentInstruction(navigationSnapshot);
      }
      return next;
    });
  }

  async function handleLiveDriverLocation(
    row: LiveLocationRow,
    forceRoute = false,
    modeOverride?: RideMode,
  ) {
    const rawPoint = getLivePoint(row);
    if (!rawPoint) return;

    // The accepted driver's latest GPS owns the visible car marker in every
    // non-terminal ride phase. Update it before route/destination checks so a
    // temporary missing target during Accept -> Arrived -> Pick up cannot hide the car.
    const immediateHeading = Number(row.heading || liveDriverHeading || 0);
    lastVisibleDriverPointRef.current = rawPoint;
    liveDriverPointRef.current = rawPoint;
    setLiveDriverPoint(rawPoint);
    setLiveDriverHeading(immediateHeading);
    setAcceptedDriverSnapshot({ point: rawPoint, heading: immediateHeading });

    const effectiveMode = modeOverride ?? rideModeRef.current;
    const target = effectiveMode === "on_trip" ? dropoffPointRef.current : pickupPointRef.current;
    if (!target) return;

    const routeMissing = roadRouteRef.current.length < 2 || !liveRouteRef.current;
    if (routeMissing) {
      await buildMapRoute(rawPoint, target, true);
    }

    const engine = routeEngineRef.current;
    const update = engine.updateNavigation({
      latitude: rawPoint.latitude,
      longitude: rawPoint.longitude,
      heading: Number(row.heading || 0),
      speed: 0,
      accuracy: null,
      timestamp: Date.now(),
    });

    // The driver's car on the customer map is the driver's real transmitted GPS.
    // Route snapping is only for progress/instructions and must never hide or relocate it.
    const snappedPoint = rawPoint;
    const heading = Number(row.heading || update.motion?.heading || update.anchor?.heading || 0);
    const snapshot = update.snapshot || null;

    lastNavigationSnapshotRef.current = snapshot;
    setNavigationSnapshot(snapshot);
    setLiveDriverPoint(snappedPoint);
    setLiveDriverHeading(heading);
    setAcceptedDriverSnapshot({ point: snappedPoint, heading });

    const remainingCoords =
      snapshot?.remainingRouteCoords?.length > 1
        ? snapshot.remainingRouteCoords
        : liveRouteRef.current?.coords?.length > 1
          ? liveRouteRef.current.coords
          : [];

    if (remainingCoords.length > 1) {
      setRouteSafely(remainingCoords);
    }

    followDriverCameraFromUpdate(update, forceRoute);

    const now = Date.now();
    const shouldReroute =
      !routeMissing &&
      (snapshot?.rerouteNeeded || engine.shouldReroute(rawPoint, liveRouteRef.current));

    if (shouldReroute && now - lastRerouteAtRef.current > ROUTE_REFRESH_MS) {
      lastRerouteAtRef.current = now;
      await buildMapRoute(rawPoint, target, true);
    }
  }

  function closeSheetSmall() {
    Keyboard.dismiss();
    setRequestPanelOpen(false);
    sheetY.setValue(0);
  }

  function openSheet() {
    Keyboard.dismiss();
    setRequestPanelOpen(true);
    sheetY.setValue(0);
  }

  const loadCurrentLocation = useCallback(async () => {
    try {
      setLoadingLocation(true);

      const restoredActiveRide = await restoreActiveCustomerRide();
      if (restoredActiveRide) {
        setGpsReady(true);
        return;
      }

      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Location needed", "Please allow location access.");
        return;
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.BestForNavigation,
      });

      const point = {
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      };

      setPickupPoint(point);
      setGpsReady(true);

      const result = await reverseAddress(point, "Current location");
      setPickupAddress(result.address || "Current location");
      setPickupCountryCode(result.countryCode || "");
      setPickupCity(result.city || "");

      setTimeout(() => {
        cameraDirectorRef.current.animateCamera(
          {
            center: point,
            heading: 0,
            pitch: 0,
            zoom: 15.8,
          },
          700,
        );
      }, 250);
    } catch (error: any) {
      Alert.alert("Location failed", error?.message || "Could not find your location.");
    } finally {
      setLoadingLocation(false);
      setBooting(false);
    }
  }, [restoreActiveCustomerRide]);

  useEffect(() => {
    loadCurrentLocation();
  }, [loadCurrentLocation]);

  const loadPricing = useCallback(async () => {
    try {
      if (!pickupCountryCode) {
        setPricing(null);
        return;
      }

      const { data } = await supabase
        .from("transport_pricing")
        .select("*")
        .eq("country_code", pickupCountryCode)
        .eq("service_type", SERVICE_TYPE)
        .eq("vehicle_type", vehicleType)
        .eq("is_active", true)
        .maybeSingle();

      setPricing((data as PricingRow) || null);
    } catch {
      setPricing(null);
    }
  }, [pickupCountryCode, vehicleType]);

  useEffect(() => {
    loadPricing();
  }, [loadPricing]);

  const loadDrivers = useCallback(async () => {
    try {
      setLoadingDrivers(true);
      const pickup = pickupPointRef.current;

      const { data: availableDriverData, error: availableDriverError } =
        await supabase.rpc("berries_get_available_ride_drivers", {
          p_pickup_lat: pickup?.latitude ?? null,
          p_pickup_lng: pickup?.longitude ?? null,
          p_country_code: pickupCountryCode || null,
          p_city: pickupCity || null,
          p_limit: 120,
        });

      if (!availableDriverError && Array.isArray(availableDriverData)) {
        const next = (availableDriverData as AvailableRideDriverRow[])
          .map(driverFromAvailableRideRow)
          .filter(Boolean)
          .filter((driver) =>
            providerMatchesPickupScope(
              (driver as Driver).provider,
              pickupCountryCode,
              pickupCity,
            ),
          ) as Driver[];

        next.sort((a, b) => Number(a.distance_km || 999999) - Number(b.distance_km || 999999));
        setDrivers(next);
        return;
      }

      devWarn("[RideRequest] Available drivers RPC unavailable, using direct query fallback:", availableDriverError);

      let providerQuery = supabase
        .from("transport_provider_profiles")
        .select("*")
        .eq("verification_status", "approved")
        .eq("can_receive_jobs", true)
        .eq("is_available", true);

      const { data: providerData, error: providerError } = await providerQuery;

      if (providerError) throw providerError;

      const providers = ((providerData || []) as ProviderRow[]).filter((provider) => {
        const providerType = String(provider.provider_type || "").toLowerCase();
        const rideTypeMatch = !providerType || ["ride", "ride_driver", "transport"].includes(providerType);
        return rideTypeMatch && providerMatchesPickupScope(provider, pickupCountryCode, pickupCity);
      });
      const providerIds = providers.map((item) => item.id);

      if (!providerIds.length) {
        setDrivers([]);
        return;
      }

      const { data: vehicleData } = await supabase
        .from("transport_vehicles")
        .select("*")
        .in("provider_id", providerIds);

      const { data: locationData } = await supabase
        .from("transport_live_locations")
        .select("*")
        .in("provider_id", providerIds)
        .order("updated_at", { ascending: false });

      const vehicles = (vehicleData || []) as VehicleRow[];
      const locations = (locationData || []) as LiveLocationRow[];

      const seen: Record<string, boolean> = {};

      const next = providers
        .map((provider) => {
          const vehicle =
            vehicles.find((item) => item.provider_id === provider.id && vehicleIsAvailableForRide(item)) ||
            vehicles.find((item) => item.provider_id === provider.id) ||
            null;
          const location = locations.find((item) => {
            if (item.provider_id !== provider.id) return false;
            if (seen[item.provider_id]) return false;
            seen[item.provider_id] = true;
            return true;
          }) || null;

          const livePoint = isLiveLocationFresh(location) ? getLivePoint(location) : null;
          const providerPoint = isProviderLocationFresh(provider) ? getProviderCurrentPoint(provider) : null;
          const point = livePoint || providerPoint;

          if (!point) return null;

          return {
            provider,
            vehicle,
            location,
            point,
            heading: Number(location?.heading ?? provider.current_heading ?? 0),
            distance_km: pickupPointRef.current ? distanceKm(pickupPointRef.current, point) : null,
          };
        })
        .filter(Boolean) as Driver[];

      next.sort((a, b) => Number(a.distance_km || 999999) - Number(b.distance_km || 999999));
      setDrivers(next);
    } catch {
      setDrivers([]);
    } finally {
      setLoadingDrivers(false);
    }
  }, [pickupCity, pickupCountryCode]);

  useEffect(() => {
    if (gpsReady && rideMode === "request") {
      // 🚨 Force loadDrivers to run when GPS is ready
      loadDrivers();
    }
  }, [gpsReady, rideMode, pickupPoint, loadDrivers]);

  const refreshEstimate = useCallback(
    (currentPickup: Point | null, currentDropoff: Point | null, currentPricing: PricingRow | null, vehicleMultiplier: number) => {
      if (!currentPickup || !currentDropoff || !currentPricing) {
        setEstimate(null);
        return null;
      }

      const km = distanceKm(currentPickup, currentDropoff);
      const min = Math.max(1, Math.round((km / 30) * 60));
      const fare = calculateFare(currentPricing, km, min, vehicleMultiplier);
      const nextEstimate = {
        distanceKm: km,
        durationMin: min,
        fare,
        currency: currentPricing.currency || "",
      };

      setEstimate(nextEstimate);
      return nextEstimate;
    },
    [],
  );

  useEffect(() => {
    refreshEstimate(pickupPoint, dropoffPoint, pricing, selectedRide.multiplier);
  }, [pickupPoint, dropoffPoint, pricing, selectedRide.multiplier, refreshEstimate]);

  useEffect(() => {
    if (rideMode === "searching") return;
    if (!pickupPoint || !dropoffPoint || pricing || !pickupCountryCode) return;
    void loadPricing();
  }, [rideMode, pickupPoint, dropoffPoint, pricing, pickupCountryCode, loadPricing]);

  useEffect(() => {
    if (pickupPoint && dropoffPoint && rideMode === "request") {
      setTimeout(() => {
        const cameraTarget = cityLevelCameraTarget(pickupPoint, dropoffPoint);
        if (cameraTarget.shouldFitRoute) {
          cameraDirectorRef.current.getPaddingProvider().update("customer-request", {
            top: 360,
            left: 45,
            right: 45,
            bottom: 90,
          });
          cameraDirectorRef.current.fitToCoordinates([pickupPoint, dropoffPoint], true);
          return;
        }

        cameraDirectorRef.current.animateCamera(
          {
            center: cameraTarget.center,
            heading: 0,
            pitch: 0,
            zoom: cameraTarget.zoom,
          },
          650,
        );
      }, 250);
    }
  }, [pickupPoint, dropoffPoint, rideMode]);

  const clearActiveRequestState = useCallback(
    (options?: { showAlert?: boolean; title?: string; message?: string }) => {
      setLiveDriverPoint(null);
      lastVisibleAcceptedDriverPointRef.current = null;
      setAcceptedDriverId("");
      setAcceptedDriverSnapshot(null);
      setRouteCoords([]);
      liveRouteRef.current = null;
      lastNavigationSnapshotRef.current = null;
      lastRideRoutePhaseRef.current = "";
      setNavigationSnapshot(null);
      routeEngineRef.current.stopNavigation();
      layerManagerRef.current.clearLayer("client-route");
      layerManagerRef.current.setPolylines("client-route", []);
      setSearchStartedAt(null);
      setActiveRequestId("");
      activeRequestIdRef.current = "";
      setActiveRide(null);
      setEstimate(null);
      setRideMode("request");
      setRequestPanelOpen(true);
      openSheet();

      if (options?.showAlert) {
        Alert.alert(options.title || "Ride cancelled", options.message || "Your search has been stopped.");
      }
    },
    [openSheet],
  );

  async function loadAcceptedDriverLiveLocation(driverId: string, mode: RideMode = rideModeRef.current) {
    const requestId = activeRequestIdRef.current;

    let query = supabase
      .from("transport_live_locations")
      .select("*")
      .eq("provider_id", driverId)
      .order("updated_at", { ascending: false })
      .limit(1);

    // Always load the newest location for the accepted provider. A location row can
    // briefly retain the previous request id during status transitions; filtering it
    // here made the customer's driver car disappear.

    const { data } = await query.maybeSingle();
    const row = data as LiveLocationRow | null;
    const point = getLivePoint(row);

    if (!point) return;

    await handleLiveDriverLocation(
      row || { provider_id: driverId, latitude: point.latitude, longitude: point.longitude },
      true,
      mode,
    );
  }

  async function handleRideUpdate(next: any) {
    if (!next?.id) return;

    if (isStaleRideRequest(next)) {
      try {
        await supabase
          .from("berries_ride_requests")
          .update({
            status: "cancelled",
            cancelled_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", next.id);
      } catch (error) {
        devWarn("[RideRequest] Could not auto-cancel stale request:", error);
      }

      clearActiveRequestState({ showAlert: true, title: "Ride timed out", message: "Your search has been stopped." });
      return;
    }

    // 🚨 Clear search timeout when ride is updated (driver accepted or cancelled)
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
      searchTimeoutRef.current = null;
    }

    setActiveRide(next);

    const driverId = next.accepted_provider_id || next.provider_id || next.driver_id || "";
    const pickup = getPoint(next.pickup_lat, next.pickup_lng);
    const dropoff = getPoint(next.dropoff_lat, next.dropoff_lng);

    if (pickup) setPickupPoint(pickup);
    if (dropoff) setDropoffPoint(dropoff);

    setPickupAddress(next.pickup_address || pickupAddress);
    setDropoffAddress(next.dropoff_address || dropoffAddress);
    setPickupCountryCode(next.country_code || pickupCountryCode);
    setPickupCity(next.city || pickupCity);

    const nextMode = statusToRideMode(next.status, !!driverId);
    const previousMode = rideModeRef.current;
    const shouldAutoFollowDriver =
      !!driverId &&
      (!acceptedDriverId || acceptedDriverId !== driverId || previousMode !== nextMode);

    if (driverId) {
      setAcceptedDriverId(driverId);
      const matchedDriver = drivers.find((driver) => driver.provider.id === driverId);
      if (matchedDriver?.point) {
        setAcceptedDriverSnapshot({
          point: matchedDriver.point,
          heading: matchedDriver.heading || 0,
        });
      }
      if (shouldAutoFollowDriver) {
        followDriverRef.current = true;
        setFollowingDriver(true);
      }
    }

    // Update the ref synchronously. React state updates later, but route rebuilding and
    // the first live-location read must already use the new pickup/drop-off phase.
    rideModeRef.current = nextMode;
    setRideMode(nextMode);
    setRequestPanelOpen(false);
    closeSheetSmall();

    if (nextMode !== "searching") setSearchStartedAt(null);

    if (nextMode === "completed") {
      setLiveDriverPoint(null);
      lastVisibleAcceptedDriverPointRef.current = null;
      setAcceptedDriverId("");
      setAcceptedDriverSnapshot(null);
      setRouteCoords([]);
      liveRouteRef.current = null;
      lastNavigationSnapshotRef.current = null;
      lastRideRoutePhaseRef.current = "";
      setNavigationSnapshot(null);
      routeEngineRef.current.stopNavigation();
      layerManagerRef.current.clearLayer("client-route");
      layerManagerRef.current.setPolylines("client-route", []);
      setSearchStartedAt(null);
      setCompletedRideForRating(null);
      const completedRequestId = String(next.id || activeRequestIdRef.current || activeRequestId || "");
      const providerId = String(
        next.accepted_provider_id ||
          next.provider_id ||
          next.driver_id ||
          "",
      );
      const customerId = String(
        next.customer_user_id ||
          next.customer_id ||
          next.user_id ||
          "",
      );
      setRequestPanelOpen(false);
      closeSheetSmall();
      router.replace({
        pathname: "/company-stack/berries-services/ride/complete" as any,
        params: {
          requestId: completedRequestId,
          serviceType: SERVICE_TYPE,
          providerId,
          customerId,
          fare: String(next.estimated_fare || next.fare || next.total_amount || ""),
          currency: String(next.estimated_currency || next.currency || ""),
          returnTo: "/company-stack/berries-services/ride",
        },
      } as any);
      return;
    }

    if (nextMode === "cancelled") {
      clearActiveRequestState({ showAlert: true, title: "Ride cancelled", message: "Your search has been stopped." });
      return;
    }

    if (driverId) {
      const target = nextMode === "on_trip" ? dropoff : pickup;
      const phaseKey = `${driverId}:${nextMode}:${routeKey(target)}`;
      if (phaseKey !== lastRideRoutePhaseRef.current) {
        lastRideRoutePhaseRef.current = phaseKey;
        routeBuildGenerationRef.current += 1;
        setRouteCoords([]);
        liveRouteRef.current = null;
        roadRouteRef.current = [];
        routeLoadingRef.current = false;
        lastRouteTargetKeyRef.current = "";
        lastRouteOriginRef.current = null;
        lastRouteBuildAtRef.current = 0;
        lastRerouteAtRef.current = 0;
        lastNavigationSnapshotRef.current = null;
        setNavigationSnapshot(null);
        routeEngineRef.current.stopNavigation();
      }
      await loadAcceptedDriverLiveLocation(driverId, nextMode);
      return;
    }

    if (nextMode === "searching") {
      setRouteCoords([]);
      liveRouteRef.current = null;
      lastRideRoutePhaseRef.current = "";
      routeEngineRef.current.stopNavigation();
    }
  }

  async function submitCustomerRating() {
    if (!completedRideForRating?.id || submittingRating) return;

    try {
      setSubmittingRating(true);
      const { data: authData } = await supabase.auth.getUser();
      const customerId = authData.user?.id || completedRideForRating.customer_user_id || null;
      const providerId =
        completedRideForRating.accepted_provider_id ||
        completedRideForRating.provider_id ||
        completedRideForRating.driver_id ||
        null;

      const ratingPayload: any = {
        request_id: completedRideForRating.id,
        customer_user_id: customerId,
        provider_id: providerId,
        rating: ratingStars,
        comment: ratingComment.trim() || null,
        service_type: SERVICE_TYPE,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const { error: ratingError } = await supabase
        .from("berries_ride_ratings")
        .upsert(ratingPayload, { onConflict: "request_id,customer_user_id" });

      if (ratingError) {
        const { error: requestError } = await supabase
          .from("berries_ride_requests")
          .update({
            customer_rating: ratingStars,
            customer_rating_comment: ratingComment.trim() || null,
            rated_at: new Date().toISOString(),
          } as any)
          .eq("id", completedRideForRating.id);

        if (requestError) throw requestError;
      }

      setCompletedRideForRating(null);
      setActiveRequestId("");
      activeRequestIdRef.current = "";
      setActiveRide(null);
      setRideMode("request");
      setRequestPanelOpen(true);
      openSheet();
    } catch (error: any) {
      Alert.alert("Rating failed", error?.message || "Could not save the rating.");
    } finally {
      setSubmittingRating(false);
    }
  }

  async function loadActiveRideSnapshot(requestId: string) {
    const { data, error } = await supabase
      .from("berries_ride_requests")
      .select("*")
      .eq("id", requestId)
      .maybeSingle();

    if (error || !data) return;
    await handleRideUpdate(data);
  }

  useEffect(() => {
    const id = String(params.activeRequestId || "");

    if (!id || params.openLiveTrip !== "true") return;

    activeRequestIdRef.current = id;
    setActiveRequestId(id);
    setRequestPanelOpen(false);
    closeSheetSmall();
    loadActiveRideSnapshot(id);
  }, [params.activeRequestId, params.openLiveTrip]);

  useEffect(() => {
    if (!activeRequestId) return;

    loadActiveRideSnapshot(activeRequestId);

    const channel = supabase
      .channel(`customer-ride-request-${activeRequestId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "berries_ride_requests",
          filter: `id=eq.${activeRequestId}`,
        },
        async (payload) => {
          if (payload.eventType === "DELETE") {
            clearActiveRequestState({ showAlert: true, title: "Ride cancelled", message: "Your search has been stopped." });
            return;
          }

          await handleRideUpdate(payload.new as any);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeRequestId]);

  useEffect(() => {
    if (!acceptedDriverId || !activeRequestId) return;

    const channel = supabase
      .channel(`client-live-driver-${acceptedDriverId}-${activeRequestId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "transport_live_locations",
          filter: `provider_id=eq.${acceptedDriverId}`,
        },
        async (payload) => {
          const next = payload.new as LiveLocationRow;
          if (!next) return;
          if (next.provider_id !== acceptedDriverId) return;
          // The accepted provider id is authoritative. Do not hide the car during
          // pickup/drop-off transitions because request_id propagation can lag.
          const point = getLivePoint(next);
          if (!point) return;

          await handleLiveDriverLocation(next);
        }
      )
      .subscribe((status) => {
        devLog("[Rider] Live driver channel status:", status);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [acceptedDriverId, activeRequestId]);

  useEffect(() => {
    if (!acceptedDriverId || !activeRequestId) return;
    if (rideMode === "request" || rideMode === "searching" || rideMode === "completed" || rideMode === "cancelled") return;

    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      await loadAcceptedDriverLiveLocation(acceptedDriverId, rideModeRef.current);
    };

    tick();
    const timer = setInterval(tick, 5000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [acceptedDriverId, activeRequestId, rideMode]);

  useEffect(() => {
    if (rideMode !== "request" && rideMode !== "searching") return;

    const channel = supabase
      .channel("client-nearby-driver-locations")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_live_locations" },
        () => {
          const now = Date.now();
          if (now - nearbyRefreshAtRef.current < 3500) return;
          nearbyRefreshAtRef.current = now;
          loadDrivers();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [rideMode, loadDrivers]);

  async function searchPickup() {
    const typed = pickupAddress.trim();
    if (!typed) return;

    try {
      setSearchingPlace(true);

      const results = await searchPlacesRobust(typed, pickupCountryCode);
      const first = results[0];

      const point =
        first
          ? { latitude: first.latitude, longitude: first.longitude }
          : await geocodeAddress(typed, pickupCountryCode);

      if (!point) {
        Alert.alert("Pickup not found", "Try writing the full pickup address.");
        return;
      }

      setPickupPoint(point);
      setGpsReady(true);

      const result = await reverseAddress(point, typed);
      setPickupAddress(first?.title || result.address || typed);
      setPickupCountryCode(result.countryCode || pickupCountryCode);
      setPickupCity(result.city || pickupCity);

      cameraDirectorRef.current.animateCamera(
          {
            center: point,
            heading: 0,
            pitch: 0,
            zoom: 15.8,
          },
          650,
        );
      loadDrivers();
    } catch (error: any) {
      Alert.alert("Pickup search failed", error?.message || "Could not search pickup.");
    } finally {
      setSearchingPlace(false);
    }
  }

  async function searchDropoff() {
    const typed = dropoffAddress.trim();

    if (!typed) {
      Alert.alert("Destination needed", "Type where you want to go.");
      return;
    }

    try {
      setSearchingPlace(true);

      const results = await searchPlacesRobust(typed, pickupCountryCode);

      if (!results.length) {
        Alert.alert("Not found", "Try writing the full place name, for example Taipei Main Station.");
        return;
      }

      setPlaceResults(results);
    } catch (error: any) {
      Alert.alert("Search failed", error?.message || "Could not search destination.");
    } finally {
      setSearchingPlace(false);
    }
  }

  function selectDropoff(place: BerriesPlaceResult) {
    const point = {
      latitude: place.latitude,
      longitude: place.longitude,
    };

    setDropoffPoint(point);
    setDropoffAddress(place.title || place.subtitle || "Destination");
    setPlaceResults([]);
    setStep("choose");
    Keyboard.dismiss();
  }

  const resetRideSearchUi = useCallback(() => {
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
      searchTimeoutRef.current = null;
    }

    setActiveRequestId("");
    activeRequestIdRef.current = "";
    setActiveRide(null);
    setEstimate(null);
    setRideMode("request");
    setSearchStartedAt(null);
    setRequestPanelOpen(true);
    openSheet();
    setLiveDriverPoint(null);
    setAcceptedDriverId("");
    setAcceptedDriverSnapshot(null);
    setRouteCoords([]);
    liveRouteRef.current = null;
    lastRideRoutePhaseRef.current = "";
    routeEngineRef.current.stopNavigation();
    setNavigationSnapshot(null);
  }, []);

  const clearPreviousRideSearch = useCallback(async () => {
    const existingRequestId = activeRequestIdRef.current || activeRequestId;
    if (!existingRequestId) return;

    try {
      await supabase
        .from("berries_ride_requests")
        .update({
          status: "cancelled",
          cancelled_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", existingRequestId)
        .in("status", ["open", "searching"]);
    } catch (error) {
      devWarn("[RideRequest] Could not cancel previous search:", error);
    } finally {
      resetRideSearchUi();
    }
  }, [activeRequestId, resetRideSearchUi]);

  async function submitRideRequest() {
    try {
      if (!pickupPoint || !pickupAddress.trim()) {
        Alert.alert("Pickup needed", "Please set your pickup location.");
        return;
      }

      if (!dropoffPoint || !dropoffAddress.trim()) {
        Alert.alert("Destination needed", "Please set your destination.");
        return;
      }

      const currentEstimate = estimate ?? refreshEstimate(pickupPoint, dropoffPoint, pricing, selectedRide.multiplier);

      if (!currentEstimate) {
        Alert.alert("Estimate not ready", "Please wait for the fare estimate.");
        return;
      }

      if (!selectedAvailability.nearest) {
        Alert.alert(
          "No car available",
          `${selectedRide.label} is not available near your pickup right now. Try refreshing or choose another ride type.`,
        );
        return;
      }

      setSaving(true);

      if (activeRequestIdRef.current || activeRequestId) {
        await clearPreviousRideSearch();
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login" as any);
        return;
      }

      const payload = {
        customer_user_id: user.id,
        request_type: "ride",
        pickup_address: pickupAddress.trim(),
        pickup_lat: pickupPoint.latitude,
        pickup_lng: pickupPoint.longitude,
        dropoff_address: dropoffAddress.trim(),
        dropoff_lat: dropoffPoint.latitude,
        dropoff_lng: dropoffPoint.longitude,
        vehicle_type: vehicleType,
        requested_vehicle_type: vehicleType,
        estimated_distance_km: currentEstimate.distanceKm,
        estimated_duration_min: currentEstimate.durationMin,
        estimated_fare: currentEstimate.fare,
        currency: currentEstimate.currency,
        estimated_currency: currentEstimate.currency,
        payment_method: paymentMethod,
        payment_status: paymentMethod === "cash" ? "unpaid" : "pending",
        note: note.trim() || null,
        country_code: pickupCountryCode || null,
        city: pickupCity || null,
        status: "open",
        provider_id: null,
        driver_id: null,
        accepted_provider_id: null,
        accepted_vehicle_id: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const data = await insertRideRequest(payload);

      setActiveRequestId(data.id);
      activeRequestIdRef.current = data.id;
      setActiveRide(data);
      setSearchStartedAt(Date.now());
      setRideMode("searching");
      setRequestPanelOpen(false);
      closeSheetSmall();
      setRouteCoords([]);
      liveRouteRef.current = null;
      routeEngineRef.current.stopNavigation();
      setNavigationSnapshot(null);

      // ⏱️ Set a 30-second timeout to cancel the search if no driver accepts
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
      }
      searchTimeoutRef.current = setTimeout(() => {
        cancelSearch();
      }, 30000);

    } catch (error: any) {
      resetRideSearchUi();
      Alert.alert(
        "Request failed",
        error?.message || "Could not request ride. You can try again now.",
      );
    } finally {
      setSaving(false);
    }
  }

  const cancelSearch = useCallback(async () => {
    const requestId = activeRequestIdRef.current || activeRequestId;
    if (!requestId) {
      resetRideSearchUi();
      return;
    }

    try {
      await supabase
        .from("berries_ride_requests")
        .update({
          status: "cancelled",
          cancelled_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", requestId)
        .in("status", ["open", "searching"]);
    } catch (error: any) {
      devWarn("[RideRequest] Cancel search failed:", error);
    } finally {
      resetRideSearchUi();
      Alert.alert("Search timed out", "No driver accepted your ride. Please try again.");
    }
  }, [activeRequestId, resetRideSearchUi]);

  async function stopSearchingRide() {
    const requestId = activeRequestIdRef.current || activeRequestId;

    if (!requestId) {
      resetRideSearchUi();
      return;
    }

    Alert.alert(
      "Stop searching?",
      "This will cancel this ride search and remove it from driver screens.",
      [
        { text: "Keep Searching", style: "cancel" },
        {
          text: "Stop",
          style: "destructive",
          onPress: async () => {
            try {
              setSaving(true);

              await supabase
                .from("berries_ride_requests")
                .update({
                  status: "cancelled",
                  cancelled_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                })
                .eq("id", requestId)
                .in("status", ["open", "searching"]);
            } catch (error: any) {
              devWarn("[RideRequest] Stop searching failed:", error);
            } finally {
              resetRideSearchUi();
              setSaving(false);
            }
          },
        },
      ]
    );
  }

  if (booting) {
    return <BerriesLoadingScreen text="Opening ride..." />;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View style={styles.flex}>
          {/* --- GOOGLE MAPS STYLE MAP --- */}
          <MapView
            ref={(ref) => {
              cameraDirectorRef.current.attachMap(ref as any);
            }}
            style={styles.map}
            provider={PROVIDER_GOOGLE}
            initialRegion={makeRegion(pickupPoint || DEFAULT_MAP_POINT)}
            showsUserLocation={false}
            showsCompass={true}
            showsMyLocationButton={true}
            showsBuildings={false}
            rotateEnabled={false}
            pitchEnabled={false}
            toolbarEnabled={false}
            loadingEnabled
            mapType="standard"
            customMapStyle={BERRIES_DRIVER_MAP_STYLE}
            onPress={closeSheetSmall}
            onLongPress={async (event) => {
              if (rideMode !== "request") return;
              const point = event.nativeEvent.coordinate;
              const placingPickup = step === "pickup" || !pickupPoint;
              const result = await reverseAddress(
                point,
                placingPickup ? "Dropped pickup pin" : "Dropped destination pin",
              );
              if (placingPickup) {
                setPickupPoint(point);
                setPickupAddress(result.address || "Dropped pickup pin");
                setPickupCountryCode(result.countryCode || pickupCountryCode);
                setPickupCity(result.city || pickupCity);
                setStep("dropoff");
              } else {
                setDropoffPoint(point);
                setDropoffAddress(result.address || "Dropped destination pin");
                setStep("choose");
              }
            }}
            onPanDrag={() => {
              followDriverRef.current = false;
              cameraDirectorRef.current.onUserGesture();
              routeEngineRef.current.onUserGesture();
              setFollowingDriver(false);
            }}
          >
            {/* ROUTE POLYLINES */}
            {mapLayers.polylines.map(renderMapPolyline)}

            {dropoffPoint && rideMode === "on_trip" ? (
              <Circle
                center={dropoffPoint}
                radius={80}
                strokeColor="rgba(22,163,74,0.72)"
                fillColor="rgba(34,197,94,0.16)"
                strokeWidth={2}
                zIndex={18}
              />
            ) : null}

            {/* PINS AND MARKERS */}
            {mapLayers.markers.map(renderMapMarker)}
            {navigationDriverPoint && !["request", "searching", "completed", "cancelled"].includes(rideMode) ? (
              <Marker key="client-live-driver-failsafe" coordinate={navigationDriverPoint} anchor={{ x: 0.5, y: 0.5 }} flat rotation={navigationDriverHeading || 0} zIndex={9999} tracksViewChanges>
                <View style={styles.liveCarMarkerShell} collapsable={false}>
                  <Image source={CAR_IMAGE} resizeMode="contain" style={styles.carImage} />
                </View>
              </Marker>
            ) : null}
          </MapView>

          {/* --- TOP BAR --- */}
          <View style={styles.topBar}>
            <Pressable
              style={styles.roundBtn}
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace("/company-stack/berries-services/ride" as any);
              }}
            >
              <MaterialCommunityIcons name="chevron-left" size={22} color={TEXT} />
            </Pressable>

            <Pressable style={styles.statusPill} onPress={openSheet}>
              <MaterialCommunityIcons name="car-clock" size={15} color={BLUE} />
              <Text style={styles.statusText}>
                {rideMode === "searching"
                  ? `${statusText} • ${formatSearchTime(searchSeconds)}`
                  : statusText}
              </Text>
            </Pressable>

            {rideMode === "searching" ? (
              <Pressable style={styles.stopSearchTopBtn} onPress={stopSearchingRide} disabled={saving}>
                <MaterialCommunityIcons name="close" size={18} color="#ef4444" />
              </Pressable>
            ) : null}

            <Pressable style={styles.roundBtn} hitSlop={10} onPress={loadCurrentLocation}>
              <MaterialCommunityIcons name="crosshairs-gps" size={18} color={BLUE} />
            </Pressable>
          </View>

          {/* --- NAVIGATION SIGNS (TURN-BY-TURN) --- */}
          {showCustomerNavigationSigns && !showCustomerIdleCruise ? (
            <View style={styles.customerManeuverCard} pointerEvents="none">
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.customerManeuverHeader}>
                  <Text style={styles.customerManeuverDistance}>{customerManeuverInfo.distance}</Text>
                  <Text style={styles.customerManeuverRoad} numberOfLines={1}>{customerManeuverInfo.road}</Text>
                </View>
                <Text style={styles.customerManeuverTitle} numberOfLines={2}>{customerManeuverInfo.title}</Text>

                <View style={styles.customerLaneRow}>
                  {customerManeuverInfo.laneIcons.map((iconName, index) => (
                    <View
                      key={`${String(iconName)}-${index}`}
                      style={[
                        styles.customerLaneIcon,
                        isRecommendedLaneIcon(String(iconName)) && styles.customerLaneIconActive,
                      ]}
                    >
                      <MaterialCommunityIcons
                        name={iconName}
                        size={24}
                        color={isRecommendedLaneIcon(String(iconName)) ? "#ffffff" : "rgba(255,255,255,0.56)"}
                      />
                    </View>
                  ))}
                </View>

                <Text style={styles.customerLaneText} numberOfLines={1}>{customerManeuverInfo.laneText}</Text>

                {customerManeuverInfo.nextIcon && customerManeuverInfo.nextRoadName ? (
                  <View style={styles.customerThenRow}>
                    <Text style={styles.customerThenText}>Then</Text>
                    <Text style={styles.customerThenRoad} numberOfLines={1}>{customerManeuverInfo.nextRoadName}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* --- IDLE NAVIGATION (CRUISE MODE) --- */}
          {showCustomerIdleCruise ? (
            <Pressable
              style={styles.customerIdleOverlay}
              onPress={() => {
                routeEngineRef.current.onUserGesture();
                setNavigationSnapshot({ ...lastNavigationSnapshotRef.current, displayMode: "normal" });
              }}
            >
              <Text style={styles.customerIdleMiniLabel}>BERRIES IDLE NAVIGATION</Text>
              <MaterialCommunityIcons
                name={customerManeuverInfo.icon}
                size={58}
                color="#ffffff"
              />
              <Text style={styles.customerIdleDistance}>{customerManeuverInfo.distance}</Text>
              <Text style={styles.customerIdleTitle} numberOfLines={2}>
                {customerManeuverInfo.title}
              </Text>
              <Text style={styles.customerIdleRoad} numberOfLines={1}>
                {customerManeuverInfo.road}
              </Text>
              <View style={styles.customerIdleStats}>
                <Text style={styles.customerIdleStat}>{customerIdleNavigation?.etaText || formatMinutesFromSeconds(navigationSnapshot?.remainingDurationSeconds)}</Text>
                <Text style={styles.customerIdleDot}>•</Text>
                <Text style={styles.customerIdleStat}>{customerIdleNavigation?.remainingText || formatMeters(navigationSnapshot?.remainingDistanceMeters)}</Text>
              </View>
              <Text style={styles.customerIdleHint}>Tap to return to full map</Text>
            </Pressable>
          ) : null}

          {/* --- MINI MAP POPUP --- */}
          {showCustomerMiniMap ? (
            <Pressable
              style={styles.customerMiniMapPopup}
              onPress={() => routeEngineRef.current.onUserGesture()}
            >
              <View style={styles.customerMiniMapHeader}>
                <MaterialCommunityIcons name="map-marker-path" size={14} color="#ffffff" />
                <Text style={styles.customerMiniMapTitle}>Important turn ahead</Text>
              </View>
              <View style={styles.customerMiniMapBody}>
                <MaterialCommunityIcons name={customerManeuverInfo.icon} size={34} color="#ffffff" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.customerMiniMapDistance}>{customerManeuverInfo.distance}</Text>
                  <Text style={styles.customerMiniMapRoad} numberOfLines={1}>{customerManeuverInfo.road}</Text>
                </View>
              </View>
            </Pressable>
          ) : null}

          {/* --- RESTORED: Foldable, Scrollable Card with Cross Button --- */}
          {rideMode === "request" && requestPanelOpen ? (
            <Animated.View style={[styles.dynamicSheetCard, { transform: [{ translateY: sheetY }] }]}>
              
              {/* The Handle / Cross Button */}
              <View style={styles.dynamicSheetHandle}>
                <Pressable onPress={closeSheetSmall} style={styles.dynamicSheetCloseBtn}>
                  <MaterialCommunityIcons name="close" size={24} color={TEXT} />
                </Pressable>
              </View>

              <ScrollView 
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.dynamicSheetContent}
              >
                <Text style={styles.dynamicSheetTitle}>
                  {step === "pickup" ? "Plan ride" : step === "dropoff" ? "Destination" : "Choose ride"}
                </Text>

                <View style={styles.addressCard}>
                  <View style={styles.dotLine}>
                    <View style={styles.greenDot} />
                    <View style={styles.verticalLine} />
                    <View style={styles.blueDot} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <TextInput
                      value={pickupAddress}
                      onChangeText={setPickupAddress}
                      onSubmitEditing={searchPickup}
                      placeholder="Pickup"
                      placeholderTextColor="#94a3b8"
                      style={styles.addressInput}
                      multiline
                      editable={rideMode === "request"}
                    />
                    <View style={styles.addressDivider} />
                    <TextInput
                      value={dropoffAddress}
                      onChangeText={(text) => { setDropoffAddress(text); setStep("dropoff"); }}
                      placeholder="Where to?"
                      placeholderTextColor="#94a3b8"
                      style={styles.addressInput}
                      multiline
                      editable={rideMode === "request"}
                    />
                  </View>
                </View>

                {step === "choose" ? (
                  <>
                    <View style={styles.estimateRow}>
                      <View>
                        <Text style={styles.estimateLabel}>Estimated trip</Text>
                        <Text style={styles.estimateValue}>
                          {estimate
                            ? `${estimate.distanceKm.toFixed(1)} km • ${estimate.durationMin} min`
                            : "Pricing not ready"}
                        </Text>
                      </View>
                      <View style={styles.fareBox}>
                        <Text style={styles.fareText}>
                          {estimate ? money(estimate.fare, estimate.currency) : "--"}
                        </Text>
                      </View>
                    </View>

                    <View style={[
                      styles.availabilityCard,
                      selectedAvailability.nearest ? styles.availabilityCardReady : styles.availabilityCardEmpty,
                    ]}>
                      <View style={styles.availabilityIcon}>
                        <MaterialCommunityIcons
                          name={selectedAvailability.nearest ? "car-connected" : "car-off"}
                          size={20}
                          color={selectedAvailability.nearest ? "#16a34a" : "#ef4444"}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.availabilityTitle}>
                          {loadingDrivers
                            ? "Checking nearby cars"
                            : selectedAvailability.nearest
                              ? `${selectedAvailability.count} ${selectedAvailability.count === 1 ? "car" : "cars"} available`
                              : `${selectedRide.label} unavailable`}
                        </Text>
                        <Text style={styles.availabilitySub} numberOfLines={1}>
                          {loadingDrivers
                            ? "Refreshing live driver locations near your pickup"
                            : selectedAvailability.nearest
                              ? `Nearest ${driverEtaDistanceText(selectedAvailability.nearest)}`
                              : "Choose another ride type or refresh nearby cars"}
                        </Text>
                      </View>
                      <Pressable style={styles.availabilityRefreshBtn} onPress={loadDrivers} disabled={loadingDrivers}>
                        {loadingDrivers ? (
                          <ActivityIndicator size="small" color={BLUE} />
                        ) : (
                          <MaterialCommunityIcons name="refresh" size={17} color={BLUE} />
                        )}
                      </Pressable>
                    </View>

                    {/* ALL RIDE OPTIONS INSIDE SCROLLABLE AREA */}
                    {RIDE_OPTIONS.map((item) => {
                      const active = item.value === vehicleType;
                      const optionFare = estimate ? estimate.fare * (item.multiplier / selectedRide.multiplier) : null;
                      const availability = rideAvailability[item.value] || { count: 0, nearest: null };
                      return (
                        <Pressable
                          key={item.value}
                          style={[styles.rideRow, active && styles.rideRowActive]}
                          onPress={() => setVehicleType(item.value)}
                        >
                          <View style={[styles.rideIconBox, active && styles.rideIconBoxActive]}>
                            <MaterialCommunityIcons
                              name={item.icon}
                              size={19}
                              color={active ? "#ffffff" : BLUE}
                            />
                          </View>
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <Text style={styles.rideName}>{item.label}</Text>
                            <Text style={styles.rideSub} numberOfLines={1}>
                              {availability.nearest
                                ? `${item.sub} • ${driverEtaDistanceText(availability.nearest)}`
                                : `${item.sub} • Not available nearby`}
                            </Text>
                          </View>
                          <View style={styles.rideRight}>
                            <Text style={styles.ridePrice}>
                              {optionFare ? money(optionFare, estimate?.currency) : "--"}
                            </Text>
                            <Text style={[
                              styles.rideAvailabilityText,
                              availability.nearest ? styles.rideAvailableText : styles.rideUnavailableText,
                            ]}>
                              {availability.nearest ? "Available" : "Unavailable"}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}

                    <View style={styles.paymentRow}>
                      <Pressable
                        style={[styles.paymentBtn, paymentMethod === "cash" && styles.paymentBtnActive]}
                        onPress={() => setPaymentMethod("cash")}
                      >
                        <MaterialCommunityIcons name="cash" size={15} color={paymentMethod === "cash" ? "#ffffff" : BLUE} />
                        <Text style={[styles.paymentText, paymentMethod === "cash" && styles.paymentTextActive]}>Cash</Text>
                      </Pressable>
                      <Pressable
                        style={[styles.paymentBtn, paymentMethod === "card" && styles.paymentBtnActive]}
                        onPress={() => setPaymentMethod("card")}
                      >
                        <MaterialCommunityIcons name="credit-card-outline" size={15} color={paymentMethod === "card" ? "#ffffff" : BLUE} />
                        <Text style={[styles.paymentText, paymentMethod === "card" && styles.paymentTextActive]}>Card</Text>
                      </Pressable>
                    </View>

                    <TextInput
                      value={note}
                      onChangeText={setNote}
                      placeholder="Note for driver"
                      placeholderTextColor="#94a3b8"
                      style={styles.noteInput}
                      multiline
                    />

                    {/* 🚨 Request Button with Refresh */}
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                      <Pressable
                        style={styles.refreshButton}
                        onPress={() => {
                          setEstimate(null);
                          setPricing(null);
                          loadPricing();
                          loadDrivers();
                        }}
                      >
                        <MaterialCommunityIcons name="refresh" size={18} color={BLUE} />
                      </Pressable>
                      <Pressable
                        disabled={saving || !estimate || !selectedAvailability.nearest}
                        style={[
                          styles.requestButton,
                          (saving || !estimate || !selectedAvailability.nearest) && { opacity: 0.55 },
                        ]}
                        onPress={submitRideRequest}
                      >
                        {saving ? (
                          <ActivityIndicator color="#ffffff" />
                        ) : (
                          <>
                            <MaterialCommunityIcons name="check-circle-outline" size={17} color="#ffffff" />
                            <Text style={styles.requestText}>
                              {!estimate
                                ? "Estimate not ready"
                                : selectedAvailability.nearest
                                  ? `Request ${selectedRide.label}`
                                  : `${selectedRide.label} unavailable`}
                            </Text>
                          </>
                        )}
                      </Pressable>
                    </View>
                  </>
                ) : (
                  <View style={{ marginTop: 10 }}>
                    <Pressable style={styles.primaryButton} onPress={dropoffAddress.trim() ? searchDropoff : () => setStep("dropoff")}>
                      <MaterialCommunityIcons name="magnify" size={17} color="#ffffff" />
                      <Text style={styles.primaryText}>
                        {searchingPlace ? "Searching..." : "Search destination"}
                      </Text>
                    </Pressable>
                    <Pressable style={styles.secondaryButton} onPress={loadCurrentLocation}>
                      <MaterialCommunityIcons name="crosshairs-gps" size={16} color={BLUE} />
                      <Text style={styles.secondaryText}>
                        {loadingLocation ? "Finding location..." : "Use current location"}
                      </Text>
                    </Pressable>
                    {placeResults.map((place) => (
                      <Pressable key={place.id} style={styles.resultRow} onPress={() => selectDropoff(place)}>
                        <View style={styles.resultIcon}>
                          <MaterialCommunityIcons name="map-marker-outline" size={17} color={BLUE} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.resultTitle} numberOfLines={1}>{place.title}</Text>
                          <Text style={styles.resultSub} numberOfLines={1}>{place.subtitle}</Text>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                )}
              </ScrollView>
            </Animated.View>
          ) : null}

          {/* --- OTHER DYNAMIC CARDS (Keep these as they were) --- */}
          {rideMode === "driver_coming" && (
            <View style={styles.dynamicFloatingBottomCard}>
              <View style={styles.dynamicDriverRow}>
                <MaterialCommunityIcons name="car-outline" size={22} color={BLUE} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.dynamicCardTitle}>Your driver is on the way</Text>
                  <Text style={styles.dynamicCardSub}>Arriving in {etaFromKm(distanceToDriver)}</Text>
                </View>
                <Pressable style={styles.dynamicMiniBtn} onPress={() => setFollowingDriver(true)}>
                  <MaterialCommunityIcons name="crosshairs-gps" size={20} color={BLUE} />
                </Pressable>
              </View>
            </View>
          )}

          {rideMode === "on_trip" && (
            <View style={styles.dynamicFloatingBottomCard}>
              <View style={styles.dynamicDriverRow}>
                <MaterialCommunityIcons name="map-marker-path" size={22} color={BLUE} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.dynamicCardTitle}>Heading to destination</Text>
                  <Text style={styles.dynamicCardSub}>{`${formatMeters(navigationSnapshot?.remainingDistanceMeters)} • ${formatMinutesFromSeconds(navigationSnapshot?.remainingDurationSeconds)}`}</Text>
                </View>
                <Pressable style={styles.dynamicMiniBtn} onPress={() => setFollowingDriver(true)}>
                  <MaterialCommunityIcons name="crosshairs-gps" size={20} color={BLUE} />
                </Pressable>
              </View>
            </View>
          )}

          {/* --- RECENTER BUTTON --- */}
          <Pressable
            style={styles.recenterButton}
            hitSlop={12}
            onPress={() => {
              setFollowingDriver(true);
              followDriverRef.current = true;
              routeEngineRef.current.recenter();
              const point = navigationDriverPoint ?? pickupPoint;
              if (!point) return;

              const heading = navigationDriverPoint ? navigationDriverHeading : 0;
              if (navigationDriverPoint) {
                followDriverCamera(point, heading, true);
              } else {
                cameraDirectorRef.current.animateCamera(
                  { center: point, heading: 0, pitch: 0, zoom: 15.8 },
                  700,
                );
              }
            }}
          >
            <MaterialCommunityIcons name="crosshairs-gps" size={22} color={BLUE} />
          </Pressable>

          {showCustomerNavigationSigns ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={voiceEnabled ? "Mute voice directions" : "Hear voice directions"}
              style={[
                styles.customerVoiceButton,
                voiceEnabled ? styles.customerVoiceButtonActive : null,
              ]}
              hitSlop={12}
              onPress={toggleCustomerVoice}
            >
              <MaterialCommunityIcons
                name={voiceEnabled ? "microphone" : "microphone-off"}
                size={22}
                color={voiceEnabled ? "#ffffff" : BLUE}
              />
            </Pressable>
          ) : null}

          {/* --- OPEN BUBBLE --- */}
          {!requestPanelOpen && rideMode === "request" ? (
            <Pressable style={styles.openBubble} onPress={openSheet}>
              <MaterialCommunityIcons name="close" size={26} color={TEXT} />
            </Pressable>
          ) : null}

          {/* --- RATING OVERLAY --- */}
          {completedRideForRating ? (
            <View style={styles.ratingOverlay}>
              <View style={styles.ratingCard}>
                <View style={styles.ratingIcon}>
                  <MaterialCommunityIcons name="check-circle" size={28} color="#ffffff" />
                </View>
                <Text style={styles.ratingTitle}>Trip completed</Text>
                <Text style={styles.ratingSub}>Rate your driver to close this ride.</Text>
                <View style={styles.ratingStarsRow}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Pressable key={star} onPress={() => setRatingStars(star)} hitSlop={10}>
                      <MaterialCommunityIcons
                        name={star <= ratingStars ? "star" : "star-outline"}
                        size={34}
                        color={star <= ratingStars ? "#f59e0b" : "#cbd5e1"}
                      />
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  style={styles.ratingInput}
                  placeholder="Write a short comment optional"
                  placeholderTextColor="#94a3b8"
                  value={ratingComment}
                  onChangeText={setRatingComment}
                  multiline
                />
                <Pressable
                  style={[styles.ratingSubmitBtn, submittingRating && { opacity: 0.55 }]}
                  onPress={submitCustomerRating}
                  disabled={submittingRating}
                >
                  {submittingRating ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.ratingSubmitText}>Submit Rating</Text>
                  )}
                </Pressable>
                <Pressable style={styles.ratingLaterBtn} onPress={() => setCompletedRideForRating(null)}>
                  <Text style={styles.ratingLaterText}>Later</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </TouchableWithoutFeedback>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  flex: { flex: 1 },
  map: { ...StyleSheet.absoluteFillObject, backgroundColor: "#073555" },

  gpsLoadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 30,
  },
  gpsLoadingTitle: {
    marginTop: 14,
    color: TEXT,
    fontSize: 18,
    fontWeight: "900",
  },
  gpsLoadingText: {
    marginTop: 8,
    color: MUTED,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  gpsRetryBtn: {
    marginTop: 16,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  gpsRetryText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },

  topBar: {
    position: "absolute",
    top: Platform.OS === "ios" ? 58 : 24,
    left: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  roundBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: GLASS,
    borderWidth: 1,
    borderColor: "rgba(219,234,254,0.9)",
    alignItems: "center",
    justifyContent: "center",
  },
  statusPill: {
    flex: 1,
    minHeight: 38,
    borderRadius: 999,
    backgroundColor: GLASS,
    borderWidth: 1,
    borderColor: "rgba(219,234,254,0.9)",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  statusText: { fontSize: 10, fontWeight: "900", color: TEXT },

  pickupPin: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#16a34a",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  dropPin: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: TEXT,
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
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
  liveCarMarkerShell: {
    width: 72, height: 86, alignItems: "center", justifyContent: "center",
    backgroundColor: "transparent", zIndex: 9999, elevation: 9999,
  },
  carImage: {
    width: 46,
    height: 64,
  },
  dotsButton: {
    width: 44,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  openBubble: {
    position: "absolute",
    top: Platform.OS === "ios" ? 108 : 78,
    right: 16,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: GLASS,
    borderWidth: 1,
    borderColor: "rgba(219,234,254,0.9)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 80,
    elevation: 80,
  },
  recenterButton: {
    position: "absolute",
    right: 16,
    bottom: 150,
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: GLASS,
    borderWidth: 1,
    borderColor: "rgba(219,234,254,0.9)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 70,
    elevation: 70,
  },
  customerVoiceButton: {
    position: "absolute",
    right: 16,
    bottom: 212,
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: GLASS,
    borderWidth: 1,
    borderColor: "rgba(219,234,254,0.9)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 70,
    elevation: 70,
  },
  customerVoiceButtonActive: {
    backgroundColor: BLUE,
    borderColor: "rgba(255,255,255,0.85)",
  },

  customerManeuverCard: {
    position: "absolute",
    top: Platform.OS === "ios" ? 104 : 74,
    left: 10,
    right: 92,
    minHeight: 126,
    borderRadius: 22,
    backgroundColor: "rgba(0,100,86,0.78)",
    borderWidth: 1,
    borderColor: "rgba(151,255,233,0.34)",
    paddingHorizontal: 12,
    paddingTop: 11,
    paddingBottom: 9,
    shadowColor: "#020617",
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.34,
    shadowRadius: 28,
    zIndex: 65,
    elevation: 65,
  },
  customerManeuverHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  customerManeuverIconBox: {
    width: 0,
    height: 0,
  },
  customerManeuverDistance: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "900",
    lineHeight: 27,
  },
  customerManeuverTitle: {
    marginTop: 4,
    color: "rgba(255,255,255,0.84)",
    fontSize: 14,
    fontWeight: "900",
    lineHeight: 18,
  },
  customerManeuverRoad: {
    flex: 1,
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
  },
  customerLaneRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 13,
    minHeight: 34,
    borderRadius: 15,
    backgroundColor: "rgba(2,6,23,0.24)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    paddingHorizontal: 8,
  },
  customerLaneIcon: {
    width: 32,
    height: 28,
    borderRadius: 9,
    backgroundColor: "transparent",
    borderWidth: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  customerLaneIconActive: {
    backgroundColor: "rgba(255,255,255,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  customerLaneText: {
    marginTop: 4,
    color: "rgba(255,255,255,0.84)",
    fontSize: 9,
    fontWeight: "900",
  },
  customerThenRow: {
    marginTop: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  customerThenText: {
    color: "#ffffff",
    fontSize: 10,
    fontWeight: "900",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(2,6,23,0.28)",
    overflow: "hidden",
  },
  customerThenRoad: {
    flex: 1,
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },
  customerMiniMapPopup: {
    position: "absolute",
    top: Platform.OS === "ios" ? 224 : 194,
    left: 12,
    right: 82,
    borderRadius: 20,
    backgroundColor: "rgba(15,103,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    padding: 10,
    zIndex: 66,
    elevation: 66,
  },
  customerMiniMapHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  customerMiniMapTitle: {
    color: "#dbeafe",
    fontSize: 9,
    fontWeight: "900",
  },
  customerMiniMapBody: {
    marginTop: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  customerMiniMapDistance: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
  },
  customerMiniMapRoad: {
    color: "#e0f2fe",
    fontSize: 10,
    fontWeight: "900",
  },
  customerIdleOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#020617",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    zIndex: 120,
    elevation: 120,
  },
  customerIdleMiniLabel: {
    color: "#93c5fd",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.2,
    marginBottom: 28,
  },
  customerIdleDistance: {
    marginTop: 18,
    color: "#ffffff",
    fontSize: 42,
    fontWeight: "900",
  },
  customerIdleTitle: {
    marginTop: 6,
    color: "#ffffff",
    fontSize: 24,
    lineHeight: 29,
    fontWeight: "900",
    textAlign: "center",
  },
  customerIdleRoad: {
    marginTop: 8,
    color: "#cbd5e1",
    fontSize: 14,
    fontWeight: "900",
    textAlign: "center",
  },
  customerIdleStats: {
    marginTop: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  customerIdleStat: {
    color: "#e0f2fe",
    fontSize: 14,
    fontWeight: "900",
  },
  customerIdleDot: {
    color: "#475569",
    fontSize: 18,
    fontWeight: "900",
  },
  customerIdleHint: {
    position: "absolute",
    bottom: Platform.OS === "ios" ? 44 : 30,
    color: "#94a3b8",
    fontSize: 11,
    fontWeight: "800",
  },

  // --- RESTORED: Foldable Sheet Styles ---
  dynamicSheetCard: {
    position: "absolute",
    left: 10,
    right: 10,
    top: Platform.OS === "ios" ? 106 : 76,
    maxHeight: "72%",
    minHeight: 120,
    borderRadius: 26,
    backgroundColor: "rgba(255,255,255,0.98)",
    borderWidth: 1,
    borderColor: "rgba(219,234,254,0.95)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    zIndex: 40,
    elevation: 40,
    overflow: "hidden",
  },
  dynamicSheetHandle: {
    height: 40,
    alignItems: "flex-end",
    justifyContent: "center",
    paddingRight: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(219,234,254,0.5)",
    backgroundColor: "rgba(255,255,255,0.95)",
  },
  dynamicSheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f1f5f9",
  },
  dynamicSheetContent: {
    paddingHorizontal: 12,
    paddingBottom: Platform.OS === "ios" ? 46 : 30,
    paddingTop: 6,
  },
  dynamicSheetTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: TEXT,
    marginBottom: 10,
  },

  // --- EXISTING STYLES (Kept untouched) ---
  addressCard: {
    borderRadius: 18,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: BORDER,
    padding: 10,
    flexDirection: "row",
    gap: 9,
    marginBottom: 10,
  },
  dotLine: {
    width: 18,
    alignItems: "center",
    paddingTop: 12,
  },
  greenDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#16a34a",
  },
  verticalLine: {
    width: 2,
    height: 32,
    backgroundColor: "#cbd5e1",
    marginVertical: 4,
  },
  blueDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: BLUE,
  },
  addressInput: {
    minHeight: 36,
    color: TEXT,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
    paddingVertical: 6,
  },
  addressDivider: {
    height: 1,
    backgroundColor: "#e5efff",
  },
  primaryButton: {
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
    marginBottom: 8,
  },
  primaryText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },
  secondaryButton: {
    minHeight: 42,
    borderRadius: 999,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
    marginBottom: 8,
  },
  secondaryText: {
    color: BLUE,
    fontSize: 10,
    fontWeight: "900",
  },
  resultRow: {
    minHeight: 48,
    borderTopWidth: 1,
    borderTopColor: "#eef4ff",
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  resultIcon: {
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  resultTitle: {
    fontSize: 11,
    fontWeight: "900",
    color: TEXT,
  },
  resultSub: {
    marginTop: 1,
    fontSize: 9,
    fontWeight: "700",
    color: MUTED,
  },
  estimateRow: {
    minHeight: 56,
    borderRadius: 18,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: BORDER,
    padding: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 9,
  },
  estimateLabel: {
    fontSize: 9,
    fontWeight: "800",
    color: MUTED,
  },
  estimateValue: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: "900",
    color: TEXT,
  },
  fareBox: {
    borderRadius: 999,
    backgroundColor: "#eff6ff",
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  fareText: {
    fontSize: 11,
    fontWeight: "900",
    color: BLUE,
  },
  availabilityCard: {
    minHeight: 58,
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 9,
  },
  availabilityCardReady: {
    backgroundColor: "#f0fdf4",
    borderColor: "#bbf7d0",
  },
  availabilityCardEmpty: {
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
  },
  availabilityIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  availabilityTitle: {
    color: TEXT,
    fontSize: 11,
    fontWeight: "900",
  },
  availabilitySub: {
    marginTop: 2,
    color: MUTED,
    fontSize: 9,
    fontWeight: "800",
  },
  availabilityRefreshBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  rideRow: {
    minHeight: 58,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#e5efff",
    backgroundColor: "#ffffff",
    padding: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginBottom: 7,
  },
  rideRowActive: {
    borderColor: BLUE,
    backgroundColor: "#f8fbff",
  },
  rideIconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  rideIconBoxActive: {
    backgroundColor: BLUE,
  },
  rideName: {
    fontSize: 11,
    fontWeight: "900",
    color: TEXT,
  },
  rideSub: {
    marginTop: 2,
    fontSize: 8.5,
    fontWeight: "700",
    color: MUTED,
  },
  ridePrice: {
    fontSize: 10,
    fontWeight: "900",
    color: TEXT,
  },
  rideRight: {
    minWidth: 82,
    alignItems: "flex-end",
  },
  rideAvailabilityText: {
    marginTop: 3,
    fontSize: 8,
    fontWeight: "900",
  },
  rideAvailableText: {
    color: "#16a34a",
  },
  rideUnavailableText: {
    color: "#ef4444",
  },
  paymentRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 2,
    marginBottom: 8,
  },
  paymentBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 999,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  paymentBtnActive: {
    backgroundColor: BLUE,
  },
  paymentText: {
    fontSize: 10,
    fontWeight: "900",
    color: BLUE,
  },
  paymentTextActive: {
    color: "#ffffff",
  },
  noteInput: {
    minHeight: 43,
    maxHeight: 78,
    borderRadius: 16,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 11,
    paddingVertical: 9,
    color: TEXT,
    fontSize: 10,
    fontWeight: "700",
    marginBottom: 10,
  },
  ratingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(15,23,42,0.36)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    zIndex: 1000,
    elevation: 1000,
  },
  ratingCard: {
    width: "100%",
    borderRadius: 24,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: BORDER,
    padding: 18,
    alignItems: "center",
  },
  ratingIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: "#22c55e",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  ratingTitle: { color: TEXT, fontSize: 18, fontWeight: "900" },
  ratingSub: { marginTop: 5, color: MUTED, fontSize: 12, fontWeight: "700", textAlign: "center" },
  ratingStarsRow: { flexDirection: "row", gap: 6, marginTop: 16, marginBottom: 12 },
  ratingInput: {
    width: "100%",
    minHeight: 76,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#f8fbff",
    color: TEXT,
    fontSize: 12,
    fontWeight: "700",
    paddingHorizontal: 12,
    paddingVertical: 10,
    textAlignVertical: "top",
  },
  ratingSubmitBtn: {
    marginTop: 12,
    width: "100%",
    minHeight: 44,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingSubmitText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  ratingLaterBtn: { marginTop: 10, minHeight: 34, alignItems: "center", justifyContent: "center" },
  ratingLaterText: { color: MUTED, fontSize: 11, fontWeight: "900" },

  requestButton: {
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  requestText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },
  liveCard: {
    borderRadius: 18,
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    marginBottom: 10,
  },
  liveTitle: {
    color: TEXT,
    fontSize: 12,
    fontWeight: "900",
  },
  liveSub: {
    marginTop: 3,
    color: MUTED,
    fontSize: 10,
    fontWeight: "700",
  },
  stopSearchTopBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(254,226,226,0.96)",
    borderWidth: 1,
    borderColor: "rgba(248,113,113,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  dynamicFloatingBottomCard: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 20,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(219,234,254,0.95)",
    padding: 14,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    zIndex: 50,
    elevation: 50,
  },
  dynamicDriverRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  dynamicCardTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: TEXT,
  },
  dynamicCardSub: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: "700",
    color: MUTED,
  },
  dynamicMiniBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#eff6ff",
  },
  dynamicMiniBtnText: {
    color: BLUE,
    fontSize: 10,
    fontWeight: "900",
  },

  // 🚨 New: Refresh Button Style
  refreshButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
  },
});
