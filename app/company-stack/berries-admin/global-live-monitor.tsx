// app/company-stack/berries-admin/global-live-monitor.tsx
// BERRIES ADMIN - GLOBAL LIVE MONITOR
// Owner-only worldwide CCTV-style live monitor for all Berries services.
// Shows live providers, active routes, pickup/dropoff points, countries and service filters.
// This is the global owner monitor. Service admins still use their own service monitors.

import { MaterialCommunityIcons } from "@expo/vector-icons";

const Icon = MaterialCommunityIcons as any;

import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import MapView, {
  Callout,
  Marker,
  Polyline,
  PROVIDER_GOOGLE,
  Region,
} from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";
import { BerriesCameraDirector } from "../../../src/BerriesNavigation";
import CityBoundaryOverlay from "../../../src/components/berries-services/CityBoundaryOverlay";

const { width } = Dimensions.get("window");

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#0f172a";
const CARD = "rgba(255,255,255,0.94)";
const BORDER = "#e2e8f0";

type CountryRow = {
  id: string;
  country_name?: string | null;
  country_code?: string | null;
  currency_code?: string | null;
  currency_symbol?: string | null;
};

type GlobalLiveRow = {
  id: string;
  service_type?: string | null;
  request_id?: string | null;
  provider_id?: string | null;
  provider_name?: string | null;
  provider_phone?: string | null;
  customer_id?: string | null;
  country_code?: string | null;
  city?: string | null;
  status?: string | null;

  latitude?: number | null;
  longitude?: number | null;
  heading?: number | null;
  speed?: number | null;
  accuracy?: number | null;

  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  dropoff_latitude?: number | null;
  dropoff_longitude?: number | null;

  route_coords?: any;
  updated_at?: string | null;
  created_at?: string | null;
};

type RideRequestRow = {
  id: string;
  status?: string | null;
  provider_id?: string | null;
  driver_id?: string | null;
  customer_id?: string | null;
  user_id?: string | null;
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  dropoff_latitude?: number | null;
  dropoff_longitude?: number | null;
  pickup_lat?: number | null;
  pickup_lng?: number | null;
  dropoff_lat?: number | null;
  dropoff_lng?: number | null;
  origin_latitude?: number | null;
  origin_longitude?: number | null;
  destination_latitude?: number | null;
  destination_longitude?: number | null;
  country_code?: string | null;
  city?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

type LiveLocationRow = {
  id?: string;
  request_id?: string | null;
  provider_id?: string | null;
  lat?: number | null;
  lng?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  heading?: number | null;
  speed?: number | null;
  accuracy?: number | null;
  updated_at?: string | null;
};

type ProviderRow = {
  id: string;
  full_name?: string | null;
  display_name?: string | null;
  phone?: string | null;
  country_code?: string | null;
  service_area?: string | null;
};

const SERVICE_FILTERS = [
  { key: "all", label: "All", icon: "view-grid-outline" },
  { key: "ride", label: "Ride", icon: "car" },
  { key: "delivery", label: "Delivery", icon: "truck-delivery-outline" },
  { key: "towing", label: "Towing", icon: "tow-truck" },
  { key: "ambulance", label: "Ambulance", icon: "ambulance" },
  { key: "logistics", label: "Logistics", icon: "warehouse" },
  { key: "truck", label: "Truck", icon: "truck-outline" },
  { key: "bus", label: "Bus", icon: "bus" },
  { key: "motorcycle", label: "Motorcycle", icon: "motorbike" },
  { key: "electrician", label: "Electrician", icon: "lightning-bolt-outline" },
  { key: "plumbing", label: "Plumbing", icon: "pipe-wrench" },
  { key: "cleaning", label: "Cleaning", icon: "broom" },
  { key: "mechanic", label: "Mechanic", icon: "wrench-outline" },
  { key: "gardening", label: "Gardening", icon: "flower-outline" },
  { key: "education", label: "Education", icon: "school-outline" },
  { key: "babysitting", label: "Babysitting", icon: "baby-face-outline" },
];

const WORLD_REGION: Region = {
  latitude: 23.6978,
  longitude: 120.9605,
  latitudeDelta: 3.2,
  longitudeDelta: 3.2,
};

function n(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function validCoord(lat?: any, lng?: any) {
  const la = Number(lat);
  const lo = Number(lng);
  return Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180;
}

function clean(value?: string | null) {
  return String(value || "unknown")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function status(value?: string | null) {
  return String(value || "unknown").toLowerCase();
}

function isActiveStatus(value?: string | null) {
  const safe = status(value);
  return !(
    safe.includes("complete") ||
    safe.includes("cancel") ||
    safe.includes("reject") ||
    safe.includes("expired") ||
    safe.includes("closed")
  );
}

function timeAgo(value?: string | null) {
  if (!value) return "No update";
  const t = new Date(value).getTime();
  if (!Number.isFinite(t)) return "No update";

  const diff = Math.max(0, Date.now() - t);
  const sec = Math.round(diff / 1000);

  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const days = Math.round(hr / 24);
  return `${days}d ago`;
}

function serviceColor(service?: string | null) {
  const safe = String(service || "").toLowerCase();

  if (safe === "ride") return GREEN;
  if (safe === "delivery") return BLUE;
  if (safe === "ambulance") return RED;
  if (safe === "towing") return AMBER;
  if (safe === "logistics") return "#7c3aed";
  if (safe === "bus") return "#0891b2";
  if (safe === "truck") return "#475569";
  if (safe === "motorcycle") return "#ea580c";

  return "#14b8a6";
}

function serviceIcon(service?: string | null) {
  const safe = String(service || "").toLowerCase();

  return (
    SERVICE_FILTERS.find((item) => item.key === safe)?.icon ||
    "crosshairs-gps"
  );
}

function providerName(row: GlobalLiveRow) {
  return row.provider_name || `Provider ${shortId(row.provider_id)}`;
}

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

function decodeRouteCoords(value: any): { latitude: number; longitude: number }[] {
  if (!value) return [];

  if (Array.isArray(value)) {
    return value
      .map((item) => ({
        latitude: Number(item.latitude ?? item.lat),
        longitude: Number(item.longitude ?? item.lng),
      }))
      .filter((item) => validCoord(item.latitude, item.longitude));
  }

  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      return decodeRouteCoords(parsed);
    } catch {
      return [];
    }
  }

  return [];
}

function makeGlobalRowFromRide(
  request: RideRequestRow,
  location?: LiveLocationRow | null,
  provider?: ProviderRow | null
): GlobalLiveRow {
  const pickupLat =
    request.pickup_latitude ??
    request.pickup_lat ??
    request.origin_latitude ??
    null;

  const pickupLng =
    request.pickup_longitude ??
    request.pickup_lng ??
    request.origin_longitude ??
    null;

  const dropoffLat =
    request.dropoff_latitude ??
    request.dropoff_lat ??
    request.destination_latitude ??
    null;

  const dropoffLng =
    request.dropoff_longitude ??
    request.dropoff_lng ??
    request.destination_longitude ??
    null;

  const lat = location?.latitude ?? location?.lat ?? pickupLat;
  const lng = location?.longitude ?? location?.lng ?? pickupLng;

  return {
    id: request.id,
    service_type: "ride",
    request_id: request.id,
    provider_id: request.provider_id || request.driver_id || location?.provider_id || null,
    provider_name: provider?.display_name || provider?.full_name || null,
    provider_phone: provider?.phone || null,
    customer_id: request.customer_id || request.user_id || null,
    country_code: request.country_code || provider?.country_code || null,
    city: request.city || provider?.service_area || null,
    status: request.status || "active",
    latitude: lat,
    longitude: lng,
    heading: location?.heading ?? null,
    speed: location?.speed ?? null,
    accuracy: location?.accuracy ?? null,
    pickup_latitude: pickupLat,
    pickup_longitude: pickupLng,
    dropoff_latitude: dropoffLat,
    dropoff_longitude: dropoffLng,
    route_coords:
      validCoord(pickupLat, pickupLng) && validCoord(dropoffLat, dropoffLng)
        ? [
            { latitude: Number(pickupLat), longitude: Number(pickupLng) },
            { latitude: Number(dropoffLat), longitude: Number(dropoffLng) },
          ]
        : [],
    updated_at: location?.updated_at || request.updated_at || request.created_at || null,
    created_at: request.created_at || null,
  };
}

function makeGlobalRowFromScopedRideProvider(row: any): GlobalLiveRow | null {
  const latitude = row.location_lat ?? row.current_lat ?? null;
  const longitude = row.location_lng ?? row.current_lng ?? null;
  if (!validCoord(latitude, longitude)) return null;
  return {
    id: `ride-provider-${row.provider_id}`,
    service_type: "ride",
    request_id: row.active_request_id || null,
    provider_id: row.provider_id,
    provider_name: row.display_name || row.full_name || null,
    provider_phone: row.phone || null,
    country_code: row.country_code || null,
    city: row.city || row.service_area || null,
    status: row.active_request_id ? (row.active_request_status || "active") : (row.is_online === false ? "offline" : "online"),
    latitude: Number(latitude),
    longitude: Number(longitude),
    heading: row.location_heading ?? row.current_heading ?? null,
    speed: row.location_speed ?? 0,
    accuracy: row.location_accuracy ?? null,
    updated_at: row.location_updated_at || row.provider_updated_at || null,
    created_at: row.created_at || null,
  };
}

export default function GlobalLiveMonitorScreen() {
  const mapRef = useRef<MapView | null>(null);
  const cameraDirectorRef = useRef(new BerriesCameraDirector());

  const [loading, setLoading] = useState(true);
  const [liveRows, setLiveRows] = useState<GlobalLiveRow[]>([]);
  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [selectedService, setSelectedService] = useState("all");
  const [selectedCountry, setSelectedCountry] = useState("all");
  const [selectedCity, setSelectedCity] = useState("all");
  const [selectedRow, setSelectedRow] = useState<GlobalLiveRow | null>(null);
  const [showList, setShowList] = useState(true);
  const [autoFollow, setAutoFollow] = useState(true);

  const loadGlobalRows = useCallback(async () => {
    try {
      const countriesResult = await supabase
        .from("berries_countries")
        .select("*")
        .order("country_name", { ascending: true });

      if (!countriesResult.error) {
        setCountries((countriesResult.data || []) as CountryRow[]);
      }

      const globalResult = await supabase
        .from("berries_global_live_monitor")
        .select("*")
        .order("updated_at", { ascending: false })
        .limit(700);

      let scopedRideProviderRows: GlobalLiveRow[] = [];
      try {
        const [rideProvidersResult, rideLocationsResult] = await Promise.all([
          supabase
            .from("transport_provider_profiles")
            .select("id,user_id,provider_type,full_name,display_name,phone,country_code,city,service_area,status,verification_status,is_available,is_accepting_rides,current_lat,current_lng,current_heading,updated_at")
            .in("provider_type", ["ride_driver", "both"])
            .eq("verification_status", "approved")
            .neq("status", "rejected")
            .limit(2000),
          supabase
            .from("transport_live_locations")
            .select("provider_id,request_id,latitude,longitude,lat,lng,heading,speed,accuracy,is_online,updated_at")
            .order("updated_at", { ascending: false })
            .limit(3000),
        ]);
        if (rideProvidersResult.error) throw rideProvidersResult.error;
        if (rideLocationsResult.error) throw rideLocationsResult.error;
        const latestByProvider = new Map<string, any>();
        (rideLocationsResult.data || []).forEach((location: any) => {
          if (!location.provider_id || latestByProvider.has(location.provider_id)) return;
          latestByProvider.set(location.provider_id, location);
        });
        scopedRideProviderRows = (rideProvidersResult.data || [])
          .map((provider: any) => {
            const location = latestByProvider.get(provider.id);
            return makeGlobalRowFromScopedRideProvider({
              provider_id: provider.id,
              full_name: provider.full_name,
              display_name: provider.display_name,
              phone: provider.phone,
              country_code: provider.country_code,
              city: provider.city,
              service_area: provider.service_area,
              is_online: location?.is_online ?? provider.is_available ?? provider.is_accepting_rides,
              current_lat: provider.current_lat,
              current_lng: provider.current_lng,
              current_heading: provider.current_heading,
              location_lat: location?.latitude ?? location?.lat,
              location_lng: location?.longitude ?? location?.lng,
              location_heading: location?.heading,
              location_speed: location?.speed,
              location_accuracy: location?.accuracy,
              location_updated_at: location?.updated_at,
              provider_updated_at: provider.updated_at,
              active_request_id: location?.request_id || null,
            });
          })
          .filter(Boolean) as GlobalLiveRow[];
      } catch {
        scopedRideProviderRows = [];
      }

      if (!globalResult.error && Array.isArray(globalResult.data) && globalResult.data.length) {
        const globalRows = (globalResult.data as GlobalLiveRow[]).filter((row) => validCoord(row.latitude, row.longitude));
        const byKey = new Map<string, GlobalLiveRow>();
        [...globalRows, ...scopedRideProviderRows].forEach((row) => {
          const key = row.service_type === "ride" && row.provider_id ? `ride:${row.provider_id}` : `${row.service_type}:${row.id}`;
          const previous = byKey.get(key);
          if (!previous || new Date(row.updated_at || 0).getTime() >= new Date(previous.updated_at || 0).getTime()) byKey.set(key, row);
        });
        setLiveRows(Array.from(byKey.values()));
        return;
      }

      const [ridesResult, locationsResult, providersResult] = await Promise.all([
        supabase
          .from("berries_ride_requests")
          .select("*")
          .order("updated_at", { ascending: false })
          .limit(400),

        supabase
          .from("transport_live_locations")
          .select("*")
          .order("updated_at", { ascending: false })
          .limit(700),

        supabase
          .from("transport_provider_profiles")
          .select("id,full_name,display_name,phone,country_code,service_area")
          .limit(700),
      ]);

      if (ridesResult.error) throw ridesResult.error;

      const rideRows = ((ridesResult.data || []) as RideRequestRow[]).filter((row) =>
        isActiveStatus(row.status)
      );

      const locations = ((locationsResult.data || []) as LiveLocationRow[]) || [];
      const providers = ((providersResult.data || []) as ProviderRow[]) || [];

      const locationByRequest = new Map<string, LiveLocationRow>();
      locations.forEach((loc) => {
        if (!loc.request_id) return;
        const previous = locationByRequest.get(loc.request_id);
        if (!previous || new Date(loc.updated_at || 0).getTime() > new Date(previous.updated_at || 0).getTime()) {
          locationByRequest.set(loc.request_id, loc);
        }
      });

      const providerById = new Map<string, ProviderRow>();
      providers.forEach((provider) => providerById.set(provider.id, provider));

      const rows = rideRows
        .map((request) =>
          makeGlobalRowFromRide(
            request,
            locationByRequest.get(request.id),
            providerById.get(String(request.provider_id || request.driver_id || ""))
          )
        )
        .filter((row) => validCoord(row.latitude, row.longitude));

      const byKey = new Map<string, GlobalLiveRow>();
      [...rows, ...scopedRideProviderRows].forEach((row) => {
        const key = row.service_type === "ride" && row.provider_id ? `ride:${row.provider_id}` : `${row.service_type}:${row.id}`;
        const previous = byKey.get(key);
        if (!previous || new Date(row.updated_at || 0).getTime() >= new Date(previous.updated_at || 0).getTime()) byKey.set(key, row);
      });
      setLiveRows(Array.from(byKey.values()));
    } catch (error: any) {
      Alert.alert("Global Live Monitor", error?.message || "Could not load global live monitor.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGlobalRows();

    const interval = setInterval(loadGlobalRows, 8000);

    const globalChannel = supabase
      .channel("berries-global-live-monitor")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_global_live_monitor" },
        () => loadGlobalRows()
      )
      .subscribe();

    const rideChannel = supabase
      .channel("berries-global-ride-monitor")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_ride_requests" },
        () => loadGlobalRows()
      )
      .subscribe();

    const locationChannel = supabase
      .channel("berries-global-location-monitor")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_live_locations" },
        () => loadGlobalRows()
      )
      .subscribe();

    return () => {
      clearInterval(interval);
      supabase.removeChannel(globalChannel);
      supabase.removeChannel(rideChannel);
      supabase.removeChannel(locationChannel);
    };
  }, [loadGlobalRows]);

  const filteredRows = useMemo(() => {
    return liveRows.filter((row) => {
      const serviceOk =
        selectedService === "all" ||
        String(row.service_type || "").toLowerCase() === selectedService;

      const countryOk =
        selectedCountry === "all" ||
        String(row.country_code || "").toUpperCase() === selectedCountry;

      const cityOk =
        selectedCity === "all" ||
        String(row.city || "").toLowerCase() === selectedCity;

      return serviceOk && countryOk && cityOk && isActiveStatus(row.status);
    });
  }, [liveRows, selectedCity, selectedCountry, selectedService]);

  const stats = useMemo(() => {
    const active = filteredRows.length;
    const stale = filteredRows.filter((row) => {
      const updated = new Date(row.updated_at || 0).getTime();
      return !updated || Date.now() - updated > 30000;
    }).length;

    const services = new Set(filteredRows.map((row) => String(row.service_type || "unknown").toLowerCase())).size;
    const countriesCount = new Set(filteredRows.map((row) => String(row.country_code || "unknown").toUpperCase())).size;

    return { active, stale, services, countries: countriesCount };
  }, [filteredRows]);

  const availableCountries = useMemo(() => {
    const activeCodes = new Set(
      liveRows.map((row) => String(row.country_code || "").toUpperCase()).filter(Boolean)
    );

    return countries.filter((country) =>
      activeCodes.has(String(country.country_code || "").toUpperCase())
    );
  }, [countries, liveRows]);

  const availableCities = useMemo(() => {
    const names = liveRows
      .filter((row) => {
        const serviceOk =
          selectedService === "all" ||
          String(row.service_type || "").toLowerCase() === selectedService;
        const countryOk =
          selectedCountry === "all" ||
          String(row.country_code || "").toUpperCase() === selectedCountry;
        return serviceOk && countryOk;
      })
      .map((row) => String(row.city || "").trim())
      .filter(Boolean);

    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
  }, [liveRows, selectedCountry, selectedService]);

  useEffect(() => {
    if (!autoFollow || selectedRow) return;
    if (!filteredRows.length) return;

    const latest = filteredRows[0];

    if (validCoord(latest.latitude, latest.longitude)) {
      cameraDirectorRef.current.applyNavigationCamera(
        {
          position: {
            latitude: Number(latest.latitude),
            longitude: Number(latest.longitude),
          },
          heading: Number(latest.heading || 0),
          speedMps: Number(latest.speed || 0),
          isNavigating: false,
          routeCoords: [],
        },
        true
      );
    }
  }, [autoFollow, filteredRows, selectedRow]);

  const focusRow = useCallback((row: GlobalLiveRow) => {
    setSelectedRow(row);
    setAutoFollow(false);

    if (validCoord(row.latitude, row.longitude)) {
      cameraDirectorRef.current.applyNavigationCamera(
        {
          position: {
            latitude: Number(row.latitude),
            longitude: Number(row.longitude),
          },
          heading: Number(row.heading || 0),
          speedMps: Number(row.speed || 0),
          isNavigating: true,
          distanceToNextManeuverMeters: null,
          distanceToDestinationMeters: null,
          routeCoords: decodeRouteCoords(row.route_coords),
        },
        true
      );
    }
  }, []);

  const callProvider = useCallback((phone?: string | null) => {
    if (!phone) {
      Alert.alert("Provider phone", "No provider phone number saved.");
      return;
    }

    Linking.openURL(`tel:${phone}`);
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#ffffff" />
        <Text style={styles.loadingText}>Opening global live monitor...</Text>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.root}>
      <MapView
        ref={(ref) => {
          mapRef.current = ref;
          cameraDirectorRef.current.attachMap(ref);
        }}
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        style={StyleSheet.absoluteFill}
        initialRegion={WORLD_REGION}
        showsCompass
        showsScale
        showsUserLocation={false}
        customMapStyle={OWNER_MAP_STYLE}
        onPanDrag={() => {
          setAutoFollow(false);
          cameraDirectorRef.current.onUserGesture();
        }}
      >
        {selectedCountry !== "all" ? (
          <CityBoundaryOverlay
            countryCode={selectedCountry}
            city={selectedCity !== "all" ? selectedCity : null}
            cityNames={selectedCity === "all" ? filteredRows.map((row) => row.city) : []}
            maxCityBoundaries={10}
          />
        ) : null}

        {filteredRows.map((row) => {
          const color = serviceColor(row.service_type);
          const route = decodeRouteCoords(row.route_coords);

          const fallbackRoute =
            !route.length &&
            validCoord(row.pickup_latitude, row.pickup_longitude) &&
            validCoord(row.dropoff_latitude, row.dropoff_longitude)
              ? [
                  { latitude: Number(row.pickup_latitude), longitude: Number(row.pickup_longitude) },
                  { latitude: Number(row.dropoff_latitude), longitude: Number(row.dropoff_longitude) },
                ]
              : route;

          return (
            <React.Fragment key={`${row.service_type}-${row.id}`}>
              {fallbackRoute.length >= 2 ? (
                <Polyline
                  coordinates={fallbackRoute}
                  strokeColor={color}
                  strokeWidth={5}
                  lineCap="round"
                  lineJoin="round"
                />
              ) : null}

              {validCoord(row.pickup_latitude, row.pickup_longitude) ? (
                <Marker
                  coordinate={{
                    latitude: Number(row.pickup_latitude),
                    longitude: Number(row.pickup_longitude),
                  }}
                  anchor={{ x: 0.5, y: 0.5 }}
                >
                  <View style={styles.pickupMarker}>
                    <Icon name="map-marker-up" size={14} color="#ffffff" />
                  </View>
                </Marker>
              ) : null}

              {validCoord(row.dropoff_latitude, row.dropoff_longitude) ? (
                <Marker
                  coordinate={{
                    latitude: Number(row.dropoff_latitude),
                    longitude: Number(row.dropoff_longitude),
                  }}
                  anchor={{ x: 0.5, y: 0.5 }}
                >
                  <View style={styles.dropoffMarker}>
                    <Icon name="map-marker-check" size={14} color="#ffffff" />
                  </View>
                </Marker>
              ) : null}

              <Marker
                coordinate={{
                  latitude: Number(row.latitude),
                  longitude: Number(row.longitude),
                }}
                anchor={{ x: 0.5, y: 0.5 }}
                rotation={Number(row.heading || 0)}
                onPress={() => focusRow(row)}
              >
                <View style={[styles.providerMarker, { backgroundColor: color }]}>
                  <Icon name={serviceIcon(row.service_type)} size={17} color="#ffffff" />
                </View>
                <Callout tooltip>
                  <View style={styles.callout}>
                    <Text style={styles.calloutTitle}>{providerName(row)}</Text>
                    <Text style={styles.calloutSub}>
                      {clean(row.service_type)} • {clean(row.status)}
                    </Text>
                    <Text style={styles.calloutMini}>Customer ID: {shortId(row.customer_id)}</Text>
                  </View>
                </Callout>
              </Marker>
            </React.Fragment>
          );
        })}
      </MapView>

      <SafeAreaView pointerEvents="box-none" style={styles.overlay}>
        <View style={styles.topCard}>
          <Pressable style={styles.circleBtn} onPress={() => router.back()}>
            <Icon name="chevron-left" size={22} color={DARK} />
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Global Live Monitor</Text>
            <Text style={styles.subtitle}>Owner CCTV for all Berries services</Text>
          </View>

          <Pressable style={styles.liveBadge} onPress={loadGlobalRows}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>LIVE</Text>
          </Pressable>
        </View>

        <View style={styles.statsBar}>
          <MiniStat label="Active" value={`${stats.active}`} color={GREEN} />
          <MiniStat label="Stale" value={`${stats.stale}`} color={AMBER} />
          <MiniStat label="Services" value={`${stats.services}`} color={BLUE} />
          <MiniStat label="Countries" value={`${stats.countries}`} color="#a855f7" />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterScroll}
          contentContainerStyle={styles.filterContent}
        >
          {SERVICE_FILTERS.map((item) => {
            const active = selectedService === item.key;
            return (
              <Pressable
                key={item.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setSelectedService(item.key)}
              >
                <Icon name={item.icon} size={14} color={active ? "#ffffff" : DARK} />
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.countryScroll}
          contentContainerStyle={styles.filterContent}
        >
          <Pressable
            style={[styles.countryChip, selectedCountry === "all" && styles.countryChipActive]}
            onPress={() => setSelectedCountry("all")}
          >
            <Text style={[styles.countryText, selectedCountry === "all" && styles.countryTextActive]}>
              All Countries
            </Text>
          </Pressable>

          {availableCountries.map((country) => {
            const code = String(country.country_code || "").toUpperCase();
            const active = selectedCountry === code;

            return (
              <Pressable
                key={country.id}
                style={[styles.countryChip, active && styles.countryChipActive]}
                onPress={() => setSelectedCountry(code)}
              >
                <Text style={[styles.countryText, active && styles.countryTextActive]}>
                  {country.country_name || code}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.countryScroll}
          contentContainerStyle={styles.filterContent}
        >
          <Pressable
            style={[styles.countryChip, selectedCity === "all" && styles.countryChipActive]}
            onPress={() => setSelectedCity("all")}
          >
            <Text style={[styles.countryText, selectedCity === "all" && styles.countryTextActive]}>
              All Cities
            </Text>
          </Pressable>

          {availableCities.map((city) => {
            const key = city.toLowerCase();
            const active = selectedCity === key;

            return (
              <Pressable
                key={city}
                style={[styles.countryChip, active && styles.countryChipActive]}
                onPress={() => setSelectedCity(key)}
              >
                <Text style={[styles.countryText, active && styles.countryTextActive]}>
                  {city}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.mapControls}>
          <Pressable
            style={[styles.mapBtn, autoFollow && styles.mapBtnActive]}
            onPress={() => {
              setSelectedRow(null);
              setAutoFollow((v) => !v);
            }}
          >
            <Icon name="crosshairs-gps" size={18} color={autoFollow ? "#ffffff" : DARK} />
          </Pressable>

          <Pressable
            style={styles.mapBtn}
            onPress={() => {
              setSelectedRow(null);
              setAutoFollow(false);
              cameraDirectorRef.current.applyNavigationCamera(
                {
                  position: {
                    latitude: WORLD_REGION.latitude,
                    longitude: WORLD_REGION.longitude,
                  },
                  heading: 0,
                  speedMps: 0,
                  isNavigating: false,
                  routeCoords: [],
                },
                true
              );
            }}
          >
            <Icon name="earth" size={18} color={DARK} />
          </Pressable>

          <Pressable
            style={styles.mapBtn}
            onPress={() => setShowList((v) => !v)}
          >
            <Icon name={showList ? "chevron-down" : "chevron-up"} size={18} color={DARK} />
          </Pressable>
        </View>

        {selectedRow ? (
          <View style={styles.detailCard}>
            <View style={styles.detailTop}>
              <View style={[styles.detailIcon, { backgroundColor: serviceColor(selectedRow.service_type) }]}>
                <Icon name={serviceIcon(selectedRow.service_type)} size={18} color="#ffffff" />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.detailTitle}>{providerName(selectedRow)}</Text>
                <Text style={styles.detailSub}>
                  {clean(selectedRow.service_type)} • {clean(selectedRow.status)} • {timeAgo(selectedRow.updated_at)}
                </Text>
              </View>

              <Pressable style={styles.closeBtn} onPress={() => setSelectedRow(null)}>
                <Icon name="close" size={18} color={DARK} />
              </Pressable>
            </View>

            <View style={styles.detailGrid}>
              <InfoItem label="Provider" value={shortId(selectedRow.provider_id)} />
              <InfoItem label="Customer ID" value={shortId(selectedRow.customer_id)} />
              <InfoItem label="Country" value={selectedRow.country_code || "Unknown"} />
              <InfoItem label="Speed" value={`${Math.round(n(selectedRow.speed) * 3.6)} km/h`} />
            </View>

            <View style={styles.detailActions}>
              <Pressable
                style={styles.actionBtn}
                onPress={() => callProvider(selectedRow.provider_phone)}
              >
                <Icon name="phone" size={15} color="#ffffff" />
                <Text style={styles.actionText}>Call Provider</Text>
              </Pressable>

              <Pressable
                style={[styles.actionBtn, { backgroundColor: DARK }]}
                onPress={() =>
                  Alert.alert(
                    "Customer Privacy",
                    `Customer is hidden for privacy. Customer ID: ${shortId(selectedRow.customer_id)}`
                  )
                }
              >
                <Icon name="shield-lock-outline" size={15} color="#ffffff" />
                <Text style={styles.actionText}>Privacy</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {showList ? (
          <View style={styles.bottomSheet}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Live Movement</Text>

            <ScrollView style={{ maxHeight: 230 }} showsVerticalScrollIndicator={false}>
              {filteredRows.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Icon name="radar" size={24} color={MUTED} />
                  <Text style={styles.emptyText}>No live movement for this filter.</Text>
                </View>
              ) : (
                filteredRows.slice(0, 80).map((row) => (
                  <Pressable
                    key={`${row.service_type}-${row.id}-list`}
                    style={styles.liveRow}
                    onPress={() => focusRow(row)}
                  >
                    <View style={[styles.rowIcon, { backgroundColor: serviceColor(row.service_type) }]}>
                      <Icon name={serviceIcon(row.service_type)} size={16} color="#ffffff" />
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{providerName(row)}</Text>
                      <Text style={styles.rowSub}>
                        {clean(row.service_type)} • {clean(row.status)} • {timeAgo(row.updated_at)}
                      </Text>
                    </View>

                    <Text style={styles.rowCountry}>{row.country_code || "GLOBAL"}</Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        ) : null}
      </SafeAreaView>
    </View>
  );
}

function MiniStat({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: string;
}) {
  return (
    <View style={styles.miniStat}>
      <Text style={[styles.miniValue, { color }]}>{value}</Text>
      <Text style={styles.miniLabel}>{label}</Text>
    </View>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoItem}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const OWNER_MAP_STYLE = [
  {
    elementType: "geometry",
    stylers: [{ color: "#2b241f" }],
  },
  {
    elementType: "labels.text.fill",
    stylers: [{ color: "#f8e7c9" }],
  },
  {
    elementType: "labels.text.stroke",
    stylers: [{ color: "#1f1a17" }],
  },
  {
    featureType: "administrative",
    elementType: "geometry.stroke",
    stylers: [{ color: "#7c5b3a" }],
  },
  {
    featureType: "landscape",
    elementType: "geometry",
    stylers: [{ color: "#3b3028" }],
  },
  {
    featureType: "poi",
    elementType: "geometry",
    stylers: [{ color: "#4a3a2f" }],
  },
  {
    featureType: "road",
    elementType: "geometry",
    stylers: [{ color: "#67503e" }],
  },
  {
    featureType: "road",
    elementType: "geometry.stroke",
    stylers: [{ color: "#2b241f" }],
  },
  {
    featureType: "road.highway",
    elementType: "geometry",
    stylers: [{ color: "#8a6848" }],
  },
  {
    featureType: "transit",
    elementType: "geometry",
    stylers: [{ color: "#4a3a2f" }],
  },
  {
    featureType: "water",
    elementType: "geometry",
    stylers: [{ color: "#1d3557" }],
  },
];

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  center: {
    flex: 1,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: { color: "#ffffff", marginTop: 9, fontSize: 11, fontWeight: "800" },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    pointerEvents: "box-none",
  },
  topCard: {
    marginHorizontal: 12,
    marginTop: 8,
    backgroundColor: CARD,
    borderRadius: 22,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 5,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#f8fafc",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: DARK, fontSize: 16, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  liveBadge: {
    backgroundColor: "#dcfce7",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: GREEN,
  },
  liveText: { color: GREEN, fontSize: 9, fontWeight: "900" },
  statsBar: {
    marginHorizontal: 12,
    marginTop: 8,
    backgroundColor: CARD,
    borderRadius: 18,
    paddingVertical: 8,
    paddingHorizontal: 8,
    flexDirection: "row",
    gap: 8,
  },
  miniStat: { flex: 1, alignItems: "center" },
  miniValue: { fontSize: 14, fontWeight: "900" },
  miniLabel: { color: MUTED, fontSize: 8, fontWeight: "900", marginTop: 1 },
  filterScroll: { marginTop: 8, maxHeight: 42 },
  countryScroll: { marginTop: 6, maxHeight: 38 },
  filterContent: { paddingHorizontal: 12, gap: 7 },
  filterChip: {
    height: 36,
    borderRadius: 18,
    backgroundColor: CARD,
    paddingHorizontal: 10,
    alignItems: "center",
    flexDirection: "row",
    gap: 5,
  },
  filterChipActive: { backgroundColor: DARK },
  filterText: { color: DARK, fontSize: 9, fontWeight: "900" },
  filterTextActive: { color: "#ffffff" },
  countryChip: {
    height: 32,
    borderRadius: 16,
    backgroundColor: CARD,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  countryChipActive: { backgroundColor: BLUE },
  countryText: { color: DARK, fontSize: 9, fontWeight: "900" },
  countryTextActive: { color: "#ffffff" },
  mapControls: {
    position: "absolute",
    right: 12,
    top: 205,
    gap: 8,
  },
  mapBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: CARD,
    alignItems: "center",
    justifyContent: "center",
  },
  mapBtnActive: { backgroundColor: BLUE },
  providerMarker: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  pickupMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: BLUE,
    borderWidth: 2,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  dropoffMarker: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: RED,
    borderWidth: 2,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  callout: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 10,
    minWidth: 180,
    borderWidth: 1,
    borderColor: BORDER,
  },
  calloutTitle: { color: DARK, fontSize: 12, fontWeight: "900" },
  calloutSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  calloutMini: { color: MUTED, fontSize: 8, fontWeight: "800", marginTop: 4 },
  detailCard: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 288,
    backgroundColor: CARD,
    borderRadius: 22,
    padding: 12,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 14,
    elevation: 6,
  },
  detailTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  detailIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  detailTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  detailSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  detailGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 10,
  },
  infoItem: {
    width: (width - 56) / 2,
    backgroundColor: "#f8fafc",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 9,
  },
  infoLabel: { color: MUTED, fontSize: 8, fontWeight: "900" },
  infoValue: { color: DARK, fontSize: 10, fontWeight: "900", marginTop: 2 },
  detailActions: { flexDirection: "row", gap: 8, marginTop: 10 },
  actionBtn: {
    flex: 1,
    backgroundColor: GREEN,
    borderRadius: 999,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  actionText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  bottomSheet: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 10,
    backgroundColor: CARD,
    borderRadius: 24,
    padding: 12,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 14,
    elevation: 6,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 48,
    height: 5,
    borderRadius: 99,
    backgroundColor: "#cbd5e1",
    marginBottom: 8,
  },
  sheetTitle: { color: DARK, fontSize: 13, fontWeight: "900", marginBottom: 6 },
  liveRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 10,
  },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { color: DARK, fontSize: 11, fontWeight: "900" },
  rowSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  rowCountry: { color: BLUE, fontSize: 9, fontWeight: "900" },
  emptyBox: { alignItems: "center", paddingVertical: 24 },
  emptyText: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 8 },
});
