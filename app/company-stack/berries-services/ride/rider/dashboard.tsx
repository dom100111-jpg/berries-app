// app/company-stack/berries-services/ride/rider/dashboard.tsx
// FIXED: Removed duplicate functions, fixed useEffect dependencies, cleaned up handlers.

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
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import MapView, {
  Marker,
  Polyline,
  PROVIDER_GOOGLE,
  Region,
} from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";
import { BERRIES_DRIVER_MAP_STYLE } from "../../../../../src/BerriesMap/BerriesMapStyles";
import { BerriesLatLng } from "../../../../../src/BerriesNavigation/NavigationTypes";

// --- UTILITIES ---

const BLUE = "#0f67ff";
const DARK = "#020617";
const TEXT = "#ffffff";
const MUTED = "#cbd5e1";
const BORDER = "rgba(255,255,255,0.16)";
const GLASS_DARK = "rgba(15,23,42,0.84)";
const CARD_GLASS = "rgba(15,23,42,0.76)";
const CARD_SOFT = "rgba(255,255,255,0.10)";

type Point = { latitude: number; longitude: number };
type TabKey = "home" | "history" | "profile" | "payment";

type RiderProfile = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  rating?: number | null;
  trips_count?: number | null;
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
  currency?: string | null;
  status?: string | null;
  provider_id?: string | null;
  driver_id?: string | null;
  accepted_provider_id?: string | null;
  vehicle_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  distance_km?: number | null;
  payment_method?: string | null;
  rider_id?: string | null;
  rider_name?: string | null;
  rider_phone?: string | null;
  driver_name?: string | null;
  driver_rating?: number | null;
  vehicle_make?: string | null;
  vehicle_model?: string | null;
  vehicle_color?: string | null;
  vehicle_plate?: string | null;
  driver_lat?: number | null;
  driver_lng?: number | null;
  driver_heading?: number | null;
  driver_speed?: number | null;
  arrived_at?: string | null;
  picked_up_at?: string | null;
  completed_at?: string | null;
};

type SignedUrlMap = Record<string, string>;

const DEFAULT_POINT: Point = {
  latitude: 24.1477,
  longitude: 120.6736,
};

function makeRegion(point: Point): Region {
  return {
    latitude: point.latitude,
    longitude: point.longitude,
    latitudeDelta: 0.025,
    longitudeDelta: 0.025,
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

function normalizeStatus(status?: string | null) {
  return String(status || "")
    .toLowerCase()
    .trim();
}

function isActiveTripStatus(status?: string | null) {
  const s = normalizeStatus(status);
  return (
    !["completed", "cancelled"].includes(s) &&
    [
      "accepted",
      "assigned",
      "driver_to_pickup",
      "arrived",
      "picked_up",
      "in_progress",
      "to_dropoff",
    ].includes(s)
  );
}

// --- DRIVER ANIMATION ENGINE ---

class DriverAnimationEngine {
  private from: Point | null = null;
  private to: Point | null = null;
  private startTime: number = 0;
  private duration: number = 0;
  private onFrame: ((position: Point) => void) | null = null;
  private animationFrame: number | null = null;
  private lastHeading: number = 0;

  animate(
    from: Point,
    to: Point,
    duration: number,
    onFrame: (position: Point) => void,
    onComplete?: () => void
  ) {
    this.from = from;
    this.to = to;
    this.startTime = Date.now();
    this.duration = duration;
    this.onFrame = onFrame;

    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
    }

    const tick = () => {
      const elapsed = Date.now() - this.startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3); // Cubic ease-out

      const position = {
        latitude: from.latitude + (to.latitude - from.latitude) * eased,
        longitude: from.longitude + (to.longitude - from.longitude) * eased,
      };

      if (this.onFrame) {
        this.onFrame(position);
      }

      if (progress < 1) {
        this.animationFrame = requestAnimationFrame(tick);
      } else {
        if (onComplete) onComplete();
        this.animationFrame = null;
      }
    };

    this.animationFrame = requestAnimationFrame(tick);
  }

  stop() {
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = null;
    }
  }

  setHeading(heading: number) {
    this.lastHeading = heading;
  }

  getHeading(): number {
    return this.lastHeading;
  }
}

// --- RIDER ETA ENGINE ---

class RiderETAEngine {
  private etaTimer: ReturnType<typeof setInterval> | null = null;
  private onETAUpdate: ((eta: number) => void) | null = null;

  start(
    tripId: string,
    onETAUpdate: (eta: number) => void
  ) {
    this.onETAUpdate = onETAUpdate;
    this.etaTimer = setInterval(async () => {
      try {
        const { data, error } = await supabase
          .from("berries_ride_requests")
          .select("driver_lat, driver_lng, driver_speed, pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, status")
          .eq("id", tripId)
          .single();

        if (error) throw error;
        if (!data) return;

        const driverPos: Point = {
          latitude: data.driver_lat || 0,
          longitude: data.driver_lng || 0,
        };
        const pickup: Point = {
          latitude: data.pickup_lat || 0,
          longitude: data.pickup_lng || 0,
        };
        const dropoff: Point = {
          latitude: data.dropoff_lat || 0,
          longitude: data.dropoff_lng || 0,
        };

        const isPickedUp = data.status === "picked_up" || data.status === "in_progress" || data.status === "to_dropoff";
        const target = isPickedUp ? dropoff : pickup;

        const distance = distanceKm(driverPos, target);
        const speedKmPerHour = Math.max(5, (data.driver_speed || 0) * 3.6);
        const etaMinutes = distance / Math.max(1, speedKmPerHour) * 60;

        if (this.onETAUpdate) {
          this.onETAUpdate(Math.max(1, Math.round(etaMinutes)));
        }
      } catch (error) {
        console.warn("[RiderETAEngine] Failed to update ETA:", error);
      }
    }, 5000);
  }

  stop() {
    if (this.etaTimer) {
      clearInterval(this.etaTimer);
      this.etaTimer = null;
    }
  }
}

// --- MAIN COMPONENT ---

export default function RiderDashboard() {
  const driverAnimationRef = useRef(new DriverAnimationEngine());
  const etaEngineRef = useRef(new RiderETAEngine());

  const [tab, setTab] = useState<TabKey>("home");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [rider, setRider] = useState<RiderProfile | null>(null);
  const [activeTrip, setActiveTrip] = useState<RideRequestRow | null>(null);
  const [tripHistory, setTripHistory] = useState<RideRequestRow[]>([]);
  const [nearbyDrivers, setNearbyDrivers] = useState<any[]>([]);
  const [driverPosition, setDriverPosition] = useState<Point | null>(null);
  const [driverHeading, setDriverHeading] = useState(0);
  const [driverETA, setDriverETA] = useState<number | null>(null);
  const [driverInfo, setDriverInfo] = useState<{
    name: string;
    rating: number;
    vehicle: string;
    plate: string;
    color: string;
  } | null>(null);

  const [mapRegion, setMapRegion] = useState<Region>(makeRegion(DEFAULT_POINT));
  const [pickupPoint, setPickupPoint] = useState<Point | null>(null);
  const [dropoffPoint, setDropoffPoint] = useState<Point | null>(null);
  const [routeCoords, setRouteCoords] = useState<Point[]>([]);
  const [requestingRide, setRequestingRide] = useState(false);
  const [matchFound, setMatchFound] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [showReceipt, setShowReceipt] = useState(false);
  const [currentTripId, setCurrentTripId] = useState<string | null>(null);
  const [signedUrls, setSignedUrls] = useState<SignedUrlMap>({});

  // --- Rider Profile (hardcoded for demo) ---
  const riderId = "rider-123";

  // --- HANDLERS ---

  const loadRiderProfile = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("transport_rider_profiles")
        .select("*")
        .eq("id", riderId)
        .single();
      if (error) throw error;
      setRider(data as RiderProfile);
    } catch (error) {
      console.warn("Failed to load rider profile:", error);
    }
  }, [riderId]);

  const loadTripHistory = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("berries_ride_requests")
        .select("*")
        .eq("rider_id", riderId)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw error;
      setTripHistory(data || []);
    } catch (error) {
      console.warn("Failed to load trip history:", error);
    }
  }, [riderId]);

  const loadNearbyDrivers = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("transport_provider_profiles")
        .select("id, full_name, display_name, current_lat, current_lng, current_heading, rating")
        .eq("is_accepting_rides", true)
        .eq("is_available", true);

      if (error) throw error;

      const nearby = (data || []).filter((driver) => {
        if (!driver.current_lat || !driver.current_lng) return false;
        const dist = distanceKm(
          { latitude: driver.current_lat, longitude: driver.current_lng },
          mapRegion
        );
        return dist < 5;
      });

      setNearbyDrivers(nearby);
    } catch (error) {
      console.warn("Failed to load nearby drivers:", error);
    }
  }, [mapRegion]);

  const loadActiveTrip = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("berries_ride_requests")
        .select("*")
        .eq("rider_id", riderId)
        .in("status", ["accepted", "driver_to_pickup", "arrived", "picked_up", "in_progress", "to_dropoff"])
        .order("created_at", { ascending: false })
        .limit(1);

      if (error) throw error;
      const row = (data || [])[0];
      if (row) {
        setActiveTrip(row);
        setCurrentTripId(row.id);
        handleTripUpdate(row);
      }
    } catch (error) {
      console.warn("Failed to load active trip:", error);
    }
  }, [riderId]);

  const handleTripUpdate = useCallback((trip: RideRequestRow) => {
    setActiveTrip(trip);

    if (trip.status === "completed") {
      setShowPayment(true);
      etaEngineRef.current.stop();
      setDriverETA(null);
    }

    if (trip.status === "accepted") {
      setMatchFound(true);
      setDriverInfo({
        name: trip.driver_name || "Driver",
        rating: trip.driver_rating || 4.5,
        vehicle: `${trip.vehicle_make || "Vehicle"} ${trip.vehicle_model || ""}`,
        plate: trip.vehicle_plate || "XXX-1234",
        color: trip.vehicle_color || "White",
      });
    }

    if (trip.pickup_lat && trip.pickup_lng) {
      setPickupPoint({ latitude: trip.pickup_lat, longitude: trip.pickup_lng });
    }
    if (trip.dropoff_lat && trip.dropoff_lng) {
      setDropoffPoint({ latitude: trip.dropoff_lat, longitude: trip.dropoff_lng });
    }
  }, []);

  const requestRide = useCallback(async () => {
    setRequestingRide(true);

    // Simulate ride request (replace with real API call later)
    setTimeout(() => {
      setRequestingRide(false);
      setMatchFound(true);
      setDriverInfo({
        name: "John Driver",
        rating: 4.8,
        vehicle: "Toyota Camry 2022",
        plate: "ABC-1234",
        color: "White",
      });
      setPickupPoint({ latitude: 24.1477, longitude: 120.6736 });
      setDropoffPoint({ latitude: 24.1517, longitude: 120.6786 });

      let lat = 24.1477;
      const interval = setInterval(() => {
        lat += 0.0001;
        setActiveTrip((prev) => ({
          ...prev!,
          driver_lat: lat,
          driver_lng: 120.6736,
          driver_heading: 45,
        }));
        if (lat > 24.1510) {
          clearInterval(interval);
          setActiveTrip((prev) => ({
            ...prev!,
            status: "arrived",
          }));
        }
      }, 1000);
    }, 2000);
  }, []);

  const confirmPayment = useCallback(async () => {
    setShowPayment(false);
    setShowReceipt(true);

    setTimeout(() => {
      setShowReceipt(false);
      setActiveTrip(null);
      setMatchFound(false);
      setDriverPosition(null);
      setDriverETA(null);
      setDriverInfo(null);
      setPickupPoint(null);
      setDropoffPoint(null);
      loadTripHistory();
    }, 3000);
  }, [loadTripHistory]);

  const rideAgain = useCallback(async (trip: RideRequestRow) => {
    setPickupPoint({
      latitude: trip.pickup_lat || 0,
      longitude: trip.pickup_lng || 0,
    });
    setDropoffPoint({
      latitude: trip.dropoff_lat || 0,
      longitude: trip.dropoff_lng || 0,
    });
    setTab("home");
    requestRide();
  }, [requestRide]);

  // --- EFFECTS ---

  useEffect(() => {
    loadRiderProfile();
    loadTripHistory();
    loadActiveTrip();
    loadNearbyDrivers();
  }, [loadRiderProfile, loadTripHistory, loadActiveTrip, loadNearbyDrivers]);

  // Driver Animation
  useEffect(() => {
    if (!activeTrip?.driver_lat || !activeTrip?.driver_lng) return;

    const newPos: Point = {
      latitude: activeTrip.driver_lat,
      longitude: activeTrip.driver_lng,
    };

    if (driverPosition) {
      const duration = Math.min(2000, distanceKm(driverPosition, newPos) * 1000);
      driverAnimationRef.current.animate(
        driverPosition,
        newPos,
        duration,
        (pos) => setDriverPosition(pos)
      );
      driverAnimationRef.current.setHeading(activeTrip.driver_heading || 0);
    } else {
      setDriverPosition(newPos);
      driverAnimationRef.current.setHeading(activeTrip.driver_heading || 0);
    }
  }, [activeTrip?.driver_lat, activeTrip?.driver_lng]);

  // ETA Engine
  useEffect(() => {
    if (currentTripId) {
      etaEngineRef.current.start(currentTripId, (eta) => {
        setDriverETA(eta);
      });
    }
    return () => {
      etaEngineRef.current.stop();
    };
  }, [currentTripId]);

  // Supabase Realtime Subscription
  useEffect(() => {
    if (!riderId) return;

    const channel = supabase
      .channel(`rider-dashboard-${riderId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_ride_requests" },
        (payload) => {
          const row = payload.new as RideRequestRow;
          if (row?.rider_id !== riderId) return;
          if (payload.eventType === "UPDATE") {
            handleTripUpdate(row);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [riderId, handleTripUpdate]);

  // --- RENDER ---

  if (!rider) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.emptyPage}>
          <MaterialCommunityIcons name="account-outline" size={48} color={BLUE} />
          <Text style={styles.emptyTitle}>Welcome to Berries Ride</Text>
          <Text style={styles.emptyText}>Sign in to start riding</Text>
          <Pressable style={styles.primaryBtn} onPress={() => {}}>
            <Text style={styles.primaryText}>Sign In</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <MapView
        style={styles.map}
        provider={PROVIDER_GOOGLE}
        initialRegion={mapRegion}
        customMapStyle={BERRIES_DRIVER_MAP_STYLE}
        showsUserLocation={true}
        showsCompass={true}
        showsMyLocationButton={true}
        onRegionChangeComplete={(region) => setMapRegion(region)}
      >
        {nearbyDrivers.map((driver) => (
          <Marker
            key={driver.id}
            coordinate={{
              latitude: driver.current_lat,
              longitude: driver.current_lng,
            }}
            rotation={driver.current_heading || 0}
          >
            <View style={styles.driverMarker}>
              <MaterialCommunityIcons name="car" size={20} color="#ffffff" />
            </View>
          </Marker>
        ))}

        {driverPosition && matchFound && (
          <Marker
            coordinate={driverPosition}
            anchor={{ x: 0.5, y: 0.5 }}
            rotation={driverHeading}
          >
            <View style={styles.driverMarker}>
              <MaterialCommunityIcons name="car" size={24} color="#ffffff" />
            </View>
          </Marker>
        )}

        {pickupPoint && (
          <Marker coordinate={pickupPoint} title="Pickup">
            <View style={styles.pickupPin}>
              <MaterialCommunityIcons name="map-marker" size={20} color="#ffffff" />
            </View>
          </Marker>
        )}

        {dropoffPoint && (
          <Marker coordinate={dropoffPoint} title="Drop-off">
            <View style={styles.dropPin}>
              <MaterialCommunityIcons name="flag-checkered" size={20} color="#ffffff" />
            </View>
          </Marker>
        )}

        {pickupPoint && dropoffPoint && (
          <Polyline
            coordinates={[pickupPoint, dropoffPoint]}
            strokeWidth={4}
            strokeColor={BLUE}
            lineCap="round"
            lineJoin="round"
            zIndex={1}
          />
        )}
      </MapView>

      {!matchFound && !activeTrip && (
        <View style={styles.homeOverlay}>
          <View style={styles.homeCard}>
            <MaterialCommunityIcons name="car" size={48} color={BLUE} />
            <Text style={styles.homeTitle}>Where to go?</Text>
            <Pressable
              style={[styles.requestBtn, requestingRide && { opacity: 0.6 }]}
              disabled={requestingRide}
              onPress={requestRide}
            >
              {requestingRide ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.requestBtnText}>Request a Ride</Text>
              )}
            </Pressable>
          </View>
        </View>
      )}

      {matchFound && driverInfo && activeTrip && (
        <View style={styles.driverInfoOverlay}>
          <View style={styles.driverInfoCard}>
            <View style={styles.driverInfoHeader}>
              <View style={styles.driverAvatar}>
                <Text style={styles.driverAvatarText}>{driverInfo.name.charAt(0)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.driverName}>{driverInfo.name}</Text>
                <Text style={styles.driverRating}>⭐ {driverInfo.rating.toFixed(1)}</Text>
              </View>
              <Text style={styles.driverETA}>
                {driverETA !== null ? `${driverETA} min` : "Arriving..."}
              </Text>
            </View>

            <View style={styles.driverVehicleInfo}>
              <MaterialCommunityIcons name="car-info" size={16} color="#93c5fd" />
              <Text style={styles.driverVehicleText} numberOfLines={1}>
                {driverInfo.vehicle} • {driverInfo.color} • {driverInfo.plate}
              </Text>
            </View>

            <View style={styles.driverActionRow}>
              <Pressable style={styles.driverContactBtn}>
                <MaterialCommunityIcons name="phone" size={18} color="#ffffff" />
                <Text style={styles.driverActionText}>Call</Text>
              </Pressable>
              <Pressable style={styles.driverContactBtn}>
                <MaterialCommunityIcons name="message" size={18} color="#ffffff" />
                <Text style={styles.driverActionText}>Text</Text>
              </Pressable>
              <Pressable style={styles.driverCancelBtn}>
                <Text style={styles.driverCancelText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      {showPayment && activeTrip && (
        <View style={styles.paymentOverlay}>
          <View style={styles.paymentCard}>
            <MaterialCommunityIcons name="cash-multiple" size={40} color={BLUE} />
            <Text style={styles.paymentTitle}>Trip Completed</Text>
            <Text style={styles.paymentAmount}>
              {money(activeTrip.estimated_fare, activeTrip.currency)}
            </Text>

            <View style={styles.paymentBreakdown}>
              <View style={styles.paymentRow}>
                <Text style={styles.paymentLabel}>Base Fare</Text>
                <Text style={styles.paymentValue}>
                  {money(Math.round((activeTrip.estimated_fare || 0) * 0.6), activeTrip.currency)}
                </Text>
              </View>
              <View style={styles.paymentRow}>
                <Text style={styles.paymentLabel}>Distance</Text>
                <Text style={styles.paymentValue}>
                  {money(Math.round((activeTrip.estimated_fare || 0) * 0.3), activeTrip.currency)}
                </Text>
              </View>
              <View style={styles.paymentRow}>
                <Text style={styles.paymentLabel}>Time</Text>
                <Text style={styles.paymentValue}>
                  {money(Math.round((activeTrip.estimated_fare || 0) * 0.1), activeTrip.currency)}
                </Text>
              </View>
            </View>

            <View style={styles.tipRow}>
              <Text style={styles.tipLabel}>Add a tip?</Text>
              <View style={styles.tipOptions}>
                {[10, 20, 50].map((amount) => (
                  <Pressable key={amount} style={styles.tipOption}>
                    <Text style={styles.tipOptionText}>{money(amount, activeTrip.currency)}</Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <Pressable style={styles.payBtn} onPress={confirmPayment}>
              <Text style={styles.payBtnText}>Confirm & Pay</Text>
            </Pressable>
          </View>
        </View>
      )}

      {showReceipt && activeTrip && (
        <View style={styles.receiptOverlay}>
          <View style={styles.receiptCard}>
            <MaterialCommunityIcons name="check-circle" size={48} color="#16a34a" />
            <Text style={styles.receiptTitle}>Payment Successful!</Text>
            <Text style={styles.receiptAmount}>
              {money(activeTrip.estimated_fare, activeTrip.currency)}
            </Text>
            <Text style={styles.receiptRef}>Ref: #{activeTrip.id.slice(0, 8)}</Text>
            <Pressable style={styles.receiptDoneBtn} onPress={() => setShowReceipt(false)}>
              <Text style={styles.receiptDoneText}>Done</Text>
            </Pressable>
          </View>
        </View>
      )}

      <View style={styles.tabBar}>
        {[
          { key: "home", label: "Home", icon: "home" },
          { key: "history", label: "History", icon: "history" },
          { key: "profile", label: "Profile", icon: "account" },
          { key: "payment", label: "Payment", icon: "credit-card" },
        ].map((item) => {
          const selected = tab === item.key;
          return (
            <Pressable
              key={item.key}
              style={[styles.tabBtn, selected && styles.tabBtnActive]}
              onPress={() => setTab(item.key as TabKey)}
            >
              <MaterialCommunityIcons
                name={item.icon as any}
                size={20}
                color={selected ? BLUE : "#94a3b8"}
              />
              <Text style={[styles.tabText, selected && styles.tabTextActive]}>
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {(tab === "home" || tab === "history" || tab === "profile" || tab === "payment") && (
        <View style={styles.bottomSheet}>
          <ScrollView showsVerticalScrollIndicator={false}>
            {tab === "home" && (
              <View>
                <Text style={styles.sheetTitle}>Current Ride</Text>
                {activeTrip ? (
                  <View style={styles.activeRideCard}>
                    <Text style={styles.activeRideStatus}>Status: {activeTrip.status}</Text>
                    <Text style={styles.activeRideAddress}>
                      {activeTrip.pickup_address || "Pickup"} → {activeTrip.dropoff_address || "Dropoff"}
                    </Text>
                    <Text style={styles.activeRideFare}>
                      {money(activeTrip.estimated_fare, activeTrip.currency)}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.emptyStateText}>No active ride</Text>
                )}
              </View>
            )}

            {tab === "history" && (
              <View>
                <Text style={styles.sheetTitle}>Ride History</Text>
                {tripHistory.length === 0 ? (
                  <Text style={styles.emptyStateText}>No rides yet</Text>
                ) : (
                  tripHistory.map((trip) => (
                    <View key={trip.id} style={styles.historyItem}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.historyAddress} numberOfLines={1}>
                          {trip.pickup_address || "Pickup"} → {trip.dropoff_address || "Dropoff"}
                        </Text>
                        <Text style={styles.historyDate}>{formatDate(trip.created_at)}</Text>
                      </View>
                      <Text style={styles.historyFare}>
                        {money(trip.estimated_fare, trip.currency)}
                      </Text>
                      <Pressable style={styles.rideAgainBtn} onPress={() => rideAgain(trip)}>
                        <MaterialCommunityIcons name="repeat" size={16} color="#ffffff" />
                      </Pressable>
                    </View>
                  ))
                )}
              </View>
            )}

            {tab === "profile" && (
              <View>
                <Text style={styles.sheetTitle}>Profile</Text>
                <View style={styles.profileCard}>
                  <Text style={styles.profileName}>{rider.full_name || "Rider"}</Text>
                  <Text style={styles.profileEmail}>{rider.email || "No email"}</Text>
                  <Text style={styles.profilePhone}>{rider.phone || "No phone"}</Text>
                  <View style={styles.profileStats}>
                    <View style={styles.profileStat}>
                      <Text style={styles.profileStatValue}>{rider.trips_count || 0}</Text>
                      <Text style={styles.profileStatLabel}>Trips</Text>
                    </View>
                    <View style={styles.profileStat}>
                      <Text style={styles.profileStatValue}>{rider.rating || "—"}</Text>
                      <Text style={styles.profileStatLabel}>Rating</Text>
                    </View>
                  </View>
                </View>
              </View>
            )}

            {tab === "payment" && (
              <View>
                <Text style={styles.sheetTitle}>Payment Methods</Text>
                <View style={styles.paymentMethodCard}>
                  <MaterialCommunityIcons name="credit-card" size={24} color="#93c5fd" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.paymentMethodLabel}>•••• 4242</Text>
                    <Text style={styles.paymentMethodSub}>Expires 12/25</Text>
                  </View>
                  <MaterialCommunityIcons name="check-circle" size={20} color="#16a34a" />
                </View>
                <Pressable style={styles.addPaymentBtn}>
                  <Text style={styles.addPaymentText}>+ Add Payment Method</Text>
                </Pressable>
              </View>
            )}
          </ScrollView>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: DARK },
  map: { ...StyleSheet.absoluteFillObject },

  homeOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(2,6,23,0.6)",
    padding: 20,
  },
  homeCard: {
    backgroundColor: CARD_GLASS,
    borderRadius: 24,
    padding: 30,
    alignItems: "center",
    borderWidth: 1,
    borderColor: BORDER,
    width: "100%",
    maxWidth: 320,
  },
  homeTitle: {
    color: TEXT,
    fontSize: 22,
    fontWeight: "900",
    marginTop: 12,
  },
  requestBtn: {
    marginTop: 20,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 14,
    paddingHorizontal: 40,
    width: "100%",
    alignItems: "center",
  },
  requestBtnText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "900",
  },

  driverInfoOverlay: {
    position: "absolute",
    top: 50,
    left: 16,
    right: 16,
    zIndex: 100,
    elevation: 100,
  },
  driverInfoCard: {
    backgroundColor: CARD_GLASS,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },
  driverInfoHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  driverAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  driverAvatarText: {
    color: "#ffffff",
    fontSize: 20,
    fontWeight: "900",
  },
  driverName: {
    color: TEXT,
    fontSize: 16,
    fontWeight: "900",
  },
  driverRating: {
    color: "#fbbf24",
    fontSize: 12,
    fontWeight: "700",
  },
  driverETA: {
    color: BLUE,
    fontSize: 18,
    fontWeight: "900",
  },
  driverVehicleInfo: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: CARD_SOFT,
    borderRadius: 12,
    padding: 8,
  },
  driverVehicleText: {
    color: "#93c5fd",
    fontSize: 12,
    fontWeight: "700",
  },
  driverActionRow: {
    marginTop: 12,
    flexDirection: "row",
    gap: 8,
  },
  driverContactBtn: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },
  driverActionText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "800",
  },
  driverCancelBtn: {
    flex: 1,
    backgroundColor: "rgba(239,68,68,0.2)",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.4)",
  },
  driverCancelText: {
    color: "#fecaca",
    fontSize: 12,
    fontWeight: "800",
  },

  paymentOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(2,6,23,0.7)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    zIndex: 200,
    elevation: 200,
  },
  paymentCard: {
    backgroundColor: CARD_GLASS,
    borderRadius: 24,
    padding: 24,
    width: "100%",
    maxWidth: 360,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
  },
  paymentTitle: {
    color: TEXT,
    fontSize: 20,
    fontWeight: "900",
    marginTop: 12,
  },
  paymentAmount: {
    color: BLUE,
    fontSize: 36,
    fontWeight: "900",
    marginTop: 8,
  },
  paymentBreakdown: {
    width: "100%",
    marginTop: 16,
  },
  paymentRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  paymentLabel: {
    color: MUTED,
    fontSize: 12,
    fontWeight: "700",
  },
  paymentValue: {
    color: TEXT,
    fontSize: 12,
    fontWeight: "900",
  },
  tipRow: {
    width: "100%",
    marginTop: 12,
  },
  tipLabel: {
    color: MUTED,
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 8,
  },
  tipOptions: {
    flexDirection: "row",
    gap: 8,
  },
  tipOption: {
    flex: 1,
    backgroundColor: CARD_SOFT,
    borderRadius: 12,
    paddingVertical: 8,
    alignItems: "center",
    borderWidth: 1,
    borderColor: BORDER,
  },
  tipOptionText: {
    color: TEXT,
    fontSize: 12,
    fontWeight: "900",
  },
  payBtn: {
    marginTop: 20,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 14,
    paddingHorizontal: 40,
    width: "100%",
    alignItems: "center",
  },
  payBtnText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "900",
  },

  receiptOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(2,6,23,0.8)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    zIndex: 300,
    elevation: 300,
  },
  receiptCard: {
    backgroundColor: CARD_GLASS,
    borderRadius: 24,
    padding: 30,
    width: "100%",
    maxWidth: 320,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
  },
  receiptTitle: {
    color: TEXT,
    fontSize: 20,
    fontWeight: "900",
    marginTop: 12,
  },
  receiptAmount: {
    color: BLUE,
    fontSize: 32,
    fontWeight: "900",
    marginTop: 8,
  },
  receiptRef: {
    color: MUTED,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 4,
  },
  receiptDoneBtn: {
    marginTop: 20,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 40,
  },
  receiptDoneText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },

  driverMarker: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#ffffff",
  },

  pickupPin: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#16a34a",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  dropPin: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#111827",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },

  tabBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: CARD_GLASS,
    borderTopWidth: 1,
    borderTopColor: BORDER,
    flexDirection: "row",
    paddingTop: 8,
    paddingBottom: Platform.OS === "ios" ? 28 : 12,
    paddingHorizontal: 12,
    zIndex: 50,
    elevation: 50,
  },
  tabBtn: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  tabBtnActive: {
    backgroundColor: "rgba(15,103,255,0.15)",
    borderRadius: 12,
    paddingVertical: 4,
  },
  tabText: {
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "800",
  },
  tabTextActive: {
    color: BLUE,
  },

  bottomSheet: {
    position: "absolute",
    bottom: Platform.OS === "ios" ? 90 : 70,
    left: 12,
    right: 12,
    maxHeight: 300,
    backgroundColor: CARD_GLASS,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 16,
    zIndex: 40,
    elevation: 40,
  },
  sheetTitle: {
    color: TEXT,
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 12,
  },

  historyItem: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: CARD_SOFT,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    gap: 8,
  },
  historyAddress: {
    color: TEXT,
    fontSize: 12,
    fontWeight: "700",
  },
  historyDate: {
    color: MUTED,
    fontSize: 10,
    fontWeight: "700",
  },
  historyFare: {
    color: BLUE,
    fontSize: 14,
    fontWeight: "900",
  },
  rideAgainBtn: {
    backgroundColor: BLUE,
    borderRadius: 8,
    padding: 6,
  },

  activeRideCard: {
    backgroundColor: CARD_SOFT,
    borderRadius: 12,
    padding: 12,
  },
  activeRideStatus: {
    color: "#93c5fd",
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  activeRideAddress: {
    color: TEXT,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 4,
  },
  activeRideFare: {
    color: BLUE,
    fontSize: 16,
    fontWeight: "900",
    marginTop: 6,
  },

  profileCard: {
    backgroundColor: CARD_SOFT,
    borderRadius: 12,
    padding: 16,
  },
  profileName: {
    color: TEXT,
    fontSize: 18,
    fontWeight: "900",
  },
  profileEmail: {
    color: MUTED,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  profilePhone: {
    color: MUTED,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  profileStats: {
    flexDirection: "row",
    gap: 24,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  profileStat: {
    alignItems: "center",
  },
  profileStatValue: {
    color: TEXT,
    fontSize: 18,
    fontWeight: "900",
  },
  profileStatLabel: {
    color: MUTED,
    fontSize: 10,
    fontWeight: "700",
    marginTop: 2,
  },

  paymentMethodCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: CARD_SOFT,
    borderRadius: 12,
    padding: 14,
    gap: 12,
  },
  paymentMethodLabel: {
    color: TEXT,
    fontSize: 14,
    fontWeight: "900",
  },
  paymentMethodSub: {
    color: MUTED,
    fontSize: 10,
    fontWeight: "700",
  },
  addPaymentBtn: {
    marginTop: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: BORDER,
    borderStyle: "dashed",
  },
  addPaymentText: {
    color: BLUE,
    fontSize: 14,
    fontWeight: "900",
  },

  emptyPage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 30,
  },
  emptyTitle: {
    color: TEXT,
    fontSize: 20,
    fontWeight: "900",
    marginTop: 12,
  },
  emptyText: {
    color: MUTED,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 4,
    textAlign: "center",
  },
  emptyStateText: {
    color: MUTED,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },

  primaryBtn: {
    marginTop: 20,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 32,
  },
  primaryText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
});