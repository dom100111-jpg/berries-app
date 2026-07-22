// app/company-stack/berries-services/ride/admin/live-monitor.tsx
// BERRIES RIDE ADMIN LIVE MONITOR
// CCTV-style control room map for active Berries rides.
// Active routes are green. Completed trips are hidden from live map and kept in history.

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
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, Region } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";
import CityBoundaryOverlay from "../../../../../src/components/berries-services/CityBoundaryOverlay";
import { useServiceAdmin } from "../../../../../src/lib/admin-guard";
import { berriesManagementService } from "../../../../../src/services/BerriesManagementService";
import {
  BerriesCameraDirector,
  BerriesMapLayerManager,
  BerriesMapMarker,
  BerriesMapPolyline,
  BerriesMapRenderPackage,
} from "../../../../../src/BerriesNavigation";


const GREEN = "#22c55e";
const DARK_GREEN = "#15803d";
const BROWN = "#7c4a21";
const TAN = "#f3ead7";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const RED = "#ef4444";
const YELLOW = "#f59e0b";

type Point = {
  latitude: number;
  longitude: number;
};

type RideRow = {
  id: string;
  customer_user_id?: string | null;
  pickup_address?: string | null;
  pickup_lat?: number | null;
  pickup_lng?: number | null;
  dropoff_address?: string | null;
  dropoff_lat?: number | null;
  dropoff_lng?: number | null;
  status?: string | null;
  provider_id?: string | null;
  driver_id?: string | null;
  accepted_provider_id?: string | null;
  customer_phone?: string | null;
  estimated_fare?: number | null;
  currency?: string | null;
  country_code?: string | null;
  city?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
};

type ProviderRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  vehicle_type?: string | null;
  plate_number?: string | null;
  is_available?: boolean | null;
  current_lat?: number | null;
  current_lng?: number | null;
  current_heading?: number | null;
};

type VehicleRow = {
  id: string;
  provider_id?: string | null;
  make?: string | null;
  model?: string | null;
  color?: string | null;
  plate_number?: string | null;
  vehicle_type?: string | null;
  is_active?: boolean | null;
};

type LiveLocationRow = {
  id?: string;
  provider_id?: string | null;
  driver_id?: string | null;
  request_id?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  lat?: number | null;
  lng?: number | null;
  heading?: number | null;
  speed?: number | null;
  accuracy?: number | null;
  updated_at?: string | null;
};

type MonitorTrip = {
  request: RideRow;
  provider: ProviderRow | null;
  vehicle: VehicleRow | null;
  location: LiveLocationRow | null;
  pickup: Point | null;
  dropoff: Point | null;
  driverPoint: Point | null;
};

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

const DEFAULT_REGION: Region = {
  latitude: 24.1477,
  longitude: 120.6736,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};

const EMPTY_RENDER_PACKAGE: BerriesMapRenderPackage = {
  visibleLayerIds: [],
  exclusiveLayerId: null,
  version: 0,
  markers: [],
  polylines: [],
  polygons: [],
};

function getPoint(lat?: number | null, lng?: number | null): Point | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat === 0 && lng === 0) return null;
  return { latitude: lat, longitude: lng };
}

function livePoint(row?: LiveLocationRow | null): Point | null {
  if (!row) return null;
  return getPoint(row.latitude ?? row.lat, row.longitude ?? row.lng);
}

function isLiveStatus(status?: string | null) {
  const safe = String(status || "").toLowerCase();
  return ["open", "searching", "accepted", "assigned", "arrived", "picked_up", "to_dropoff", "in_progress", "on_trip"].includes(safe);
}

function isCompletedStatus(status?: string | null) {
  const safe = String(status || "").toLowerCase();
  return safe.includes("complete") || safe.includes("cancel");
}

function agoText(value?: string | null) {
  if (!value) return "No update";
  const diff = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(diff)) return "No update";
  const sec = Math.max(0, Math.round(diff / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.round(min / 60)}h ago`;
}

function isOffline(location?: LiveLocationRow | null) {
  if (!location?.updated_at) return true;
  return Date.now() - new Date(location.updated_at).getTime() > 30000;
}

function isStuck(location?: LiveLocationRow | null, status?: string | null) {
  if (!location?.updated_at || !isLiveStatus(status)) return false;
  const speed = Number(location.speed || 0);
  const old = Date.now() - new Date(location.updated_at).getTime() > 10 * 60 * 1000;
  return speed < 0.5 && old;
}

function money(value?: number | null, currency?: string | null) {
  const amount = Number(value || 0);
  return `${currency || "TWD"} ${Math.round(amount).toLocaleString()}`;
}

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

function shortAddress(value?: string | null) {
  if (!value) return "Not set";
  return value.split(",")[0]?.trim() || value;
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

function routeForTrip(_trip: MonitorTrip): Point[] {
  // Do not draw synthetic driver -> pickup -> dropoff connectors as routes.
  // Real route polylines should come from the navigation engine or persisted trip route data.
  return [];
}

export default function BerriesRideAdminLiveMonitor() {
  const adminScope = useServiceAdmin("ride");
  const mapRef = useRef<MapView | null>(null);
  const cameraDirectorRef = useRef(new BerriesCameraDirector());
  const layerManagerRef = useRef(new BerriesMapLayerManager());
  const [mapLayers, setMapLayers] = useState<BerriesMapRenderPackage>(EMPTY_RENDER_PACKAGE);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rides, setRides] = useState<RideRow[]>([]);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [locations, setLocations] = useState<LiveLocationRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  const handleMapRef = useCallback((node: MapView | null) => {
    mapRef.current = node;
    cameraDirectorRef.current.attachMap(node);
  }, []);

  useEffect(() => {
    const unsubscribe = layerManagerRef.current.subscribe((nextPackage) => {
      setMapLayers(nextPackage);
    });

    const padding = cameraDirectorRef.current.getPaddingProvider();
    padding.add({
      id: "admin-live-monitor-chrome",
      owner: "admin-live-monitor",
      priority: 1,
      insets: {
        top: Platform.OS === "ios" ? 185 : 155,
        left: 18,
        right: 18,
        bottom: 340,
      },
    });

    return () => {
      unsubscribe();
      padding.removeByOwner("admin-live-monitor");
      cameraDirectorRef.current.detachMap();
      layerManagerRef.current.removeByOwner("admin-live-monitor");
    };
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [rideRows, scopedProviders] = await Promise.all([
        berriesManagementService.getScopedRideRequests(null, 150),
        berriesManagementService.getScopedRideProviders(),
      ]);
      const providerIds = scopedProviders.map((row: any) => row.provider_id).filter(Boolean);
      const providerRows = scopedProviders.map((row: any) => ({
        id: row.provider_id,
        user_id: row.provider_user_id,
        full_name: row.full_name,
        display_name: row.display_name,
        phone: row.phone,
        status: row.provider_status,
        verification_status: row.verification_status,
        current_lat: row.current_lat,
        current_lng: row.current_lng,
        current_heading: row.current_heading,
      })) as ProviderRow[];
      const locationRows = scopedProviders.filter((row: any) => row.location_lat != null && row.location_lng != null).map((row: any) => ({
        provider_id: row.provider_id,
        request_id: row.active_request_id,
        latitude: row.location_lat,
        longitude: row.location_lng,
        lat: row.location_lat,
        lng: row.location_lng,
        heading: row.location_heading,
        speed: row.location_speed,
        accuracy: row.location_accuracy,
        updated_at: row.location_updated_at,
      })) as LiveLocationRow[];
      let vehicleRows: VehicleRow[] = [];
      if (providerIds.length) {
        const { data: vData, error: vehicleError } = await supabase.from("transport_vehicles").select("*").in("provider_id", providerIds);
        if (vehicleError) throw vehicleError;
        vehicleRows = (vData || []) as VehicleRow[];
      }
      setRides(rideRows as RideRow[]); setLocations(locationRows); setProviders(providerRows); setVehicles(vehicleRows);
    } catch (error: any) {
      Alert.alert("Live Monitor", error?.message || "Could not load live monitor.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [adminScope]);

  useEffect(() => {
    loadData();

    const ridesChannel = supabase
      .channel("berries-admin-live-monitor-rides")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_ride_requests" },
        (payload) => {
          const row = (payload.new || payload.old) as RideRow;
          if (!row?.id) return;
          loadData();
        }
      )
      .subscribe();

    const liveChannel = supabase
      .channel("berries-admin-live-monitor-locations")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transport_live_locations" },
        (payload) => {
          if (payload.new || payload.old) loadData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ridesChannel);
      supabase.removeChannel(liveChannel);
    };
  }, [loadData]);

  const monitorTrips = useMemo(() => {
    return rides.map((request) => {
      const providerId = request.provider_id || request.driver_id || request.accepted_provider_id || null;
      const provider = providers.find((p) => p.id === providerId) || null;
      const vehicle = vehicles.find((v) => v.provider_id === providerId && v.is_active !== false) || null;
      const location =
        locations.find((l) => l.request_id === request.id) ||
        locations.find((l) => providerId && (l.provider_id === providerId || l.driver_id === providerId)) ||
        null;

      const pickup = getPoint(request.pickup_lat, request.pickup_lng);
      const dropoff = getPoint(request.dropoff_lat, request.dropoff_lng);

      return {
        request,
        provider,
        vehicle,
        location,
        pickup,
        dropoff,
        driverPoint: livePoint(location),
      } as MonitorTrip;
    });
  }, [locations, providers, rides, vehicles]);

  const activeTrips = useMemo(
    () => monitorTrips.filter((trip) => isLiveStatus(trip.request.status)),
    [monitorTrips]
  );

  const historyTrips = useMemo(
    () => monitorTrips.filter((trip) => isCompletedStatus(trip.request.status)).slice(0, 50),
    [monitorTrips]
  );

  const selectedTrip = useMemo(
    () => monitorTrips.find((trip) => trip.request.id === selectedId) || null,
    [monitorTrips, selectedId]
  );

  const focusTrip = useCallback((trip: MonitorTrip) => {
    setSelectedId(trip.request.id);

    const coords = [trip.driverPoint, trip.pickup, trip.dropoff].filter(Boolean) as Point[];
    const director = cameraDirectorRef.current;

    director.removeRule("admin-live-monitor-focus");

    if (coords.length >= 2) {
      director.addRule({
        id: "admin-live-monitor-focus",
        owner: "admin-live-monitor",
        priority: 100,
        active: true,
        boundingLocations: coords,
      });
      director.fitActiveRules(true);
      return;
    }

    if (coords[0]) {
      director.animateCamera(
        {
          center: coords[0],
          heading: 0,
          pitch: 38,
          zoom: 16,
        },
        700,
      );
    }
  }, []);

  const callDriver = useCallback((trip: MonitorTrip) => {
    const phone = trip.provider?.phone;
    if (!phone) {
      Alert.alert("Driver phone", "Driver phone is not available.");
      return;
    }
    Linking.openURL(`tel:${phone}`);
  }, []);

  const openTrip = useCallback((trip: MonitorTrip) => {
    router.push(`/company-stack/berries-services/ride/admin/requests` as any);
  }, []);

  const visibleRideProviders = useMemo(() => {
    return providers
      .map((provider) => {
        const location = locations.find((row) => row.provider_id === provider.id || row.driver_id === provider.id) || null;
        const point = livePoint(location) || getPoint(provider.current_lat, provider.current_lng);
        const activeTrip = activeTrips.find((trip) => trip.provider?.id === provider.id) || null;
        return { provider, location, point, activeTrip };
      })
      .filter((item) => !!item.point);
  }, [activeTrips, locations, providers]);

  const liveStats = useMemo(() => {
    const offline = visibleRideProviders.filter((item) => isOffline(item.location)).length;
    const stuck = visibleRideProviders.filter((item) => item.activeTrip && isStuck(item.location, item.activeTrip.request.status)).length;
    const moving = visibleRideProviders.filter((item) => !isOffline(item.location) && !(item.activeTrip && isStuck(item.location, item.activeTrip.request.status))).length;
    return { offline, stuck, moving, total: visibleRideProviders.length };
  }, [visibleRideProviders]);

  useEffect(() => {
    const layerManager = layerManagerRef.current;

    layerManager.registerLayer({
      id: "admin-live-monitor-routes",
      owner: "admin-live-monitor",
      kind: "route",
      priority: 10,
    });
    layerManager.registerLayer({
      id: "admin-live-monitor-pickups",
      owner: "admin-live-monitor",
      kind: "pickup",
      priority: 20,
    });
    layerManager.registerLayer({
      id: "admin-live-monitor-dropoffs",
      owner: "admin-live-monitor",
      kind: "dropoff",
      priority: 25,
    });
    layerManager.registerLayer({
      id: "admin-live-monitor-drivers",
      owner: "admin-live-monitor",
      kind: "driver",
      priority: 40,
    });

    const routeLines: BerriesMapPolyline[] = activeTrips
      .map((trip) => {
        const route = routeForTrip(trip);
        if (route.length < 2) return null;

        const selected = selectedId === trip.request.id;
        return {
          id: `route-${trip.request.id}`,
          kind: "custom" as const,
          coordinates: route,
          strokeColor: selected ? GREEN : "rgba(34,197,94,0.72)",
          strokeWidth: selected ? 7 : 4,
          zIndex: selected ? 20 : 10,
          metadata: {
            requestId: trip.request.id,
            selected,
          },
        };
      })
      .filter(Boolean) as BerriesMapPolyline[];

    const pickupMarkers: BerriesMapMarker[] = activeTrips
      .filter((trip) => !!trip.pickup)
      .map((trip) => ({
        id: `pickup-${trip.request.id}`,
        coordinate: trip.pickup!,
        kind: "pickup",
        title: "Pickup",
        zIndex: selectedId === trip.request.id ? 80 : 40,
        metadata: {
          requestId: trip.request.id,
          selected: selectedId === trip.request.id,
        },
      }));

    const dropoffMarkers: BerriesMapMarker[] = activeTrips
      .filter((trip) => !!trip.dropoff)
      .map((trip) => ({
        id: `dropoff-${trip.request.id}`,
        coordinate: trip.dropoff!,
        kind: "dropoff",
        title: "Drop-off",
        zIndex: selectedId === trip.request.id ? 85 : 45,
        metadata: {
          requestId: trip.request.id,
          selected: selectedId === trip.request.id,
        },
      }));

    const driverMarkers: BerriesMapMarker[] = visibleRideProviders.map((item) => {
      const { provider, location, point, activeTrip } = item;
      const offline = isOffline(location);
      const stuck = !!activeTrip && isStuck(location, activeTrip.request.status);
      const requestId = activeTrip?.request.id || null;
      const selected = !!requestId && selectedId === requestId;

      return {
        id: `driver-provider-${provider.id}`,
        coordinate: point!,
        kind: "driver",
        title: provider.full_name || provider.display_name || "Ride provider",
        description: activeTrip
          ? `Active trip · Customer ID: ${shortId(activeTrip.request.customer_user_id)}`
          : "Online ride provider · No active trip",
        heading: typeof location?.heading === "number" ? location.heading : provider.current_heading ?? null,
        zIndex: selected ? 120 : 90,
        metadata: {
          requestId,
          providerId: provider.id,
          offline,
          stuck,
          selected,
        },
      };
    });

    layerManager.setPolylines("admin-live-monitor-routes", routeLines);
    layerManager.setMarkers("admin-live-monitor-pickups", pickupMarkers);
    layerManager.setMarkers("admin-live-monitor-dropoffs", dropoffMarkers);
    layerManager.setMarkers("admin-live-monitor-drivers", driverMarkers);
  }, [activeTrips, selectedId, visibleRideProviders]);

  const renderMapMarker = useCallback(
    (marker: BerriesMapMarker) => {
      const requestId =
        typeof marker.metadata?.requestId === "string" ? marker.metadata.requestId : null;
      const trip = requestId ? activeTrips.find((item) => item.request.id === requestId) : null;
      const selected = marker.metadata?.selected === true;
      const offline = marker.metadata?.offline === true;

      if (marker.kind === "pickup") {
        return (
          <Marker
            key={marker.id}
            coordinate={marker.coordinate}
            title={marker.title || "Pickup"}
            zIndex={marker.zIndex}
            onPress={() => {
              if (trip) focusTrip(trip);
            }}
          >
            <View style={styles.pickupMarker}>
              <MaterialCommunityIcons name="map-marker" size={15} color="#ffffff" />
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
            zIndex={marker.zIndex}
            onPress={() => {
              if (trip) focusTrip(trip);
            }}
          >
            <View style={styles.dropoffMarker}>
              <MaterialCommunityIcons name="flag-checkered" size={14} color="#ffffff" />
            </View>
          </Marker>
        );
      }

      return (
        <Marker
          key={marker.id}
          coordinate={marker.coordinate}
          title={marker.title || "Driver"}
          description={marker.description || undefined}
          zIndex={marker.zIndex}
          onPress={() => {
            if (trip) focusTrip(trip);
          }}
        >
          <View
            style={[
              styles.driverMarker,
              offline && styles.driverMarkerOffline,
              selected && styles.driverMarkerSelected,
            ]}
          >
            <MaterialCommunityIcons name="car" size={18} color="#ffffff" />
          </View>
        </Marker>
      );
    },
    [activeTrips, focusTrip],
  );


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
        ref={handleMapRef}
        style={styles.map}
        provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
        initialRegion={DEFAULT_REGION}
        customMapStyle={CONTROL_ROOM_MAP_STYLE}
        showsUserLocation={false}
        showsCompass
      >
        <CityBoundaryOverlay
          countryCode={adminScope.countryCode}
          city={adminScope.isCityAdmin ? adminScope.city : null}
          cityNames={adminScope.isCountryAdmin ? activeTrips.map((trip) => trip.request.city) : []}
        />

        {mapLayers.polylines.map((line) => (
          <Polyline
            key={line.id}
            coordinates={line.coordinates}
            strokeColor={line.strokeColor || GREEN}
            strokeWidth={line.strokeWidth || 4}
            zIndex={line.zIndex}
          />
        ))}

        {mapLayers.markers.map(renderMapMarker)}
      </MapView>

      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color="#ffffff" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Berries Control Room</Text>
          <Text style={styles.headerSub}>Live ride CCTV monitor</Text>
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

      <View style={styles.statsRow}>
        <View style={styles.statPill}>
          <Text style={styles.statValue}>{liveStats.total}</Text>
          <Text style={styles.statLabel}>Live</Text>
        </View>
        <View style={styles.statPill}>
          <Text style={[styles.statValue, { color: GREEN }]}>{liveStats.moving}</Text>
          <Text style={styles.statLabel}>Moving</Text>
        </View>
        <View style={styles.statPill}>
          <Text style={[styles.statValue, { color: YELLOW }]}>{liveStats.stuck}</Text>
          <Text style={styles.statLabel}>Stuck</Text>
        </View>
        <View style={styles.statPill}>
          <Text style={[styles.statValue, { color: RED }]}>{liveStats.offline}</Text>
          <Text style={styles.statLabel}>Offline</Text>
        </View>
      </View>

      {selectedTrip ? (
        <View style={styles.popCard}>
          <View style={styles.popHeader}>
            <View>
              <Text style={styles.popTitle}>
                {selectedTrip.provider?.full_name ||
                  selectedTrip.provider?.display_name ||
                  "Driver"}
              </Text>
              <Text style={styles.popSub}>
                Customer ID: {shortId(selectedTrip.request.customer_user_id)}
              </Text>
            </View>
            <Pressable onPress={() => setSelectedId(null)}>
              <MaterialCommunityIcons name="close" size={18} color={MUTED} />
            </Pressable>
          </View>

          <View style={styles.infoGrid}>
            <Text style={styles.infoText}>Status: {(selectedTrip.request.status || "unknown").toUpperCase()}</Text>
            <Text style={styles.infoText}>Last: {agoText(selectedTrip.location?.updated_at)}</Text>
            <Text style={styles.infoText}>
              Vehicle: {selectedTrip.vehicle
                ? `${selectedTrip.vehicle.color || ""} ${selectedTrip.vehicle.make || ""} ${selectedTrip.vehicle.model || ""}`.trim()
                : selectedTrip.provider?.vehicle_type || "Vehicle"}
            </Text>
            <Text style={styles.infoText}>
              Plate: {selectedTrip.vehicle?.plate_number || selectedTrip.provider?.plate_number || "Not saved"}
            </Text>
          </View>

          <View style={styles.addressBox}>
            <Text style={styles.addressText}>Pickup: {shortAddress(selectedTrip.request.pickup_address)}</Text>
            <Text style={styles.addressText}>Drop-off: {shortAddress(selectedTrip.request.dropoff_address)}</Text>
          </View>

          <View style={styles.actionRow}>
            <Pressable style={styles.greenBtn} onPress={() => callDriver(selectedTrip)}>
              <MaterialCommunityIcons name="phone" size={14} color="#ffffff" />
              <Text style={styles.greenBtnText}>Call Driver</Text>
            </Pressable>
            <Pressable style={styles.ghostBtn} onPress={() => focusTrip(selectedTrip)}>
              <Text style={styles.ghostBtnText}>Focus</Text>
            </Pressable>
            <Pressable style={styles.ghostBtn} onPress={() => openTrip(selectedTrip)}>
              <Text style={styles.ghostBtnText}>Open</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.bottomPanel}>
        <View style={styles.panelTabs}>
          <Pressable
            style={[styles.tabBtn, !showHistory && styles.tabBtnActive]}
            onPress={() => setShowHistory(false)}
          >
            <Text style={[styles.tabText, !showHistory && styles.tabTextActive]}>Live Trips</Text>
          </Pressable>
          <Pressable
            style={[styles.tabBtn, showHistory && styles.tabBtnActive]}
            onPress={() => setShowHistory(true)}
          >
            <Text style={[styles.tabText, showHistory && styles.tabTextActive]}>History</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.list}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
        >
          {(showHistory ? historyTrips : activeTrips).length === 0 ? (
            <Text style={styles.emptyText}>{showHistory ? "No completed trips." : "No live trips right now."}</Text>
          ) : (
            (showHistory ? historyTrips : activeTrips).map((trip) => {
              const offline = isOffline(trip.location);
              const stuck = isStuck(trip.location, trip.request.status);
              const statusColor = offline ? RED : stuck ? YELLOW : GREEN;

              return (
                <Pressable
                  key={trip.request.id}
                  style={[styles.tripItem, selectedId === trip.request.id && styles.tripItemActive]}
                  onPress={() => focusTrip(trip)}
                >
                  <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.tripTitle}>
                      {trip.provider?.full_name || trip.provider?.display_name || "Unassigned driver"}
                    </Text>
                    <Text style={styles.tripSub} numberOfLines={1}>
                      Customer ID: {shortId(trip.request.customer_user_id)} • {money(trip.request.estimated_fare, trip.request.currency)}
                    </Text>
                    <Text style={styles.tripTiny} numberOfLines={1}>
                      {(trip.request.status || "unknown").replace(/_/g, " ").toUpperCase()} • {agoText(trip.location?.updated_at)}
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

  driverMarker: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "#ffffff",
  },
  driverMarkerOffline: { backgroundColor: RED },
  driverMarkerSelected: { width: 46, height: 46, borderRadius: 23, backgroundColor: DARK_GREEN },
  pickupMarker: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#16a34a",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },
  dropoffMarker: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#5b3417",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },

  popCard: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 286,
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
  addressBox: {
    marginTop: 9,
    backgroundColor: "#fef3c7",
    borderRadius: 14,
    padding: 9,
    gap: 3,
  },
  addressText: { color: "#5b3417", fontSize: 10, fontWeight: "800" },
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
    height: 260,
    backgroundColor: "rgba(255,251,235,0.96)",
    borderRadius: 24,
    padding: 10,
    borderWidth: 1,
    borderColor: "#d6b982",
  },
  panelTabs: { flexDirection: "row", backgroundColor: "#f3e7cf", borderRadius: 999, padding: 3 },
  tabBtn: { flex: 1, borderRadius: 999, paddingVertical: 8, alignItems: "center" },
  tabBtnActive: { backgroundColor: BROWN },
  tabText: { color: BROWN, fontSize: 10, fontWeight: "900" },
  tabTextActive: { color: "#ffffff" },
  list: { flex: 1, marginTop: 8 },
  listContent: { paddingBottom: 12, gap: 7 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", textAlign: "center", marginTop: 25 },
  tripItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    backgroundColor: "#fffaf0",
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: "#ead7b2",
  },
  tripItemActive: { borderColor: GREEN, borderWidth: 2 },
  statusDot: { width: 10, height: 10, borderRadius: 5 },
  tripTitle: { color: TEXT, fontSize: 11, fontWeight: "900" },
  tripSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  tripTiny: { color: "#8a5d2e", fontSize: 8, fontWeight: "900", marginTop: 2 },
});
