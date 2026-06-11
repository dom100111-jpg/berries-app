// src/screens/transport/RequestRideNative.tsx
// BERRIES REQUEST RIDE
// Map background + draggable card flow: plan -> choose -> searching -> connected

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
  Keyboard,
  KeyboardAvoidingView,
  PanResponder,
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
import { SafeAreaView } from "react-native-safe-area-context";
import { transportDebug, transportError } from "../../lib/transportDebug";

import TransportLiveMap, {
  TransportMapPoint,
} from "../../components/transport/TransportLiveMapCore";
import { supabase } from "../../lib/supabase";
import {
  BerriesPlaceResult,
  searchBerriesPlaces,
} from "../../BerriesMap/BerriesPlaceSearch";

const SERVICE_TYPE = "ride";

type Point = TransportMapPoint;
type RideStep = "plan" | "choose" | "searching" | "connected";
type VehicleType = "taxi" | "x" | "xl" | "comfort" | "pet" | "truck";
type PaymentMethod = "cash" | "card";

type PricingRow = {
  base_fare: number | string;
  price_per_km: number | string;
  price_per_minute: number | string;
  minimum_fare: number | string;
  currency: string;
};

type Estimate = {
  distanceKm: number;
  durationMin: number;
  fare: number;
  currency: string;
};

type ProviderRow = {
  id: string;
  full_name?: string | null;
  verification_status?: string | null;
  can_receive_jobs?: boolean | null;
  is_available?: boolean | null;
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
};

type LiveLocationRow = {
  provider_id: string;
  request_id?: string | null;
  lat?: number | null;
  lng?: number | null;
  latitude?: number | null;
  longitude?: number | null;
  heading?: number | null;
};

type Driver = {
  provider: ProviderRow;
  vehicle?: VehicleRow | null;
  location?: LiveLocationRow | null;
  point: Point;
  distanceKm: number | null;
};

const DEFAULT_POINT: Point = { latitude: 24.1477, longitude: 120.6736 };

const RIDE_OPTIONS = [
  { value: "taxi" as VehicleType, label: "Berries Taxi", sub: "Fast local taxi", icon: "🚕", multiplier: 1 },
  { value: "x" as VehicleType, label: "BerriesX", sub: "Everyday ride", icon: "🚗", multiplier: 1.08 },
  { value: "xl" as VehicleType, label: "BerriesXL", sub: "Bigger car", icon: "🚐", multiplier: 1.38 },
  { value: "comfort" as VehicleType, label: "Comfort", sub: "Better car", icon: "✨", multiplier: 1.25 },
  { value: "pet" as VehicleType, label: "Pet", sub: "Pet friendly", icon: "🐶", multiplier: 1.18 },
  { value: "truck" as VehicleType, label: "Truck", sub: "Goods / load", icon: "🚚", multiplier: 1.55 },
];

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
  if (km === null || km === undefined || !Number.isFinite(km)) return "No driver";
  const minutes = Math.max(1, Math.round((km / 30) * 60));
  if (minutes < 60) return `${minutes} min away`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min away` : `${hours} hr away`;
}

function money(value: number, currency: string) {
  if (currency === "TWD" || currency === "NT$") return `NT$${value.toFixed(0)}`;
  return `${currency || ""} ${value.toFixed(0)}`.trim();
}

function calculateFare(row: PricingRow, km: number, min: number, multiplier: number) {
  const fare =
    (toNumber(row.base_fare) +
      km * toNumber(row.price_per_km) +
      min * toNumber(row.price_per_minute)) *
    multiplier;

  return Math.max(fare, toNumber(row.minimum_fare));
}

async function reverseAddress(point: Point, fallback = "") {
  try {
    const result = await Location.reverseGeocodeAsync(point);
    const first = result?.[0];

    if (!first) return { address: fallback, countryCode: "" };

    const address = [
      first.name,
      first.street,
      first.district,
      first.city,
      first.region,
      first.country,
    ]
      .filter(Boolean)
      .join(", ");

    return {
      address: address || fallback,
      countryCode: first.isoCountryCode || "",
    };
  } catch {
    return { address: fallback, countryCode: "" };
  }
}

async function geocodeAddress(address: string): Promise<Point | null> {
  const clean = address.trim();
  if (!clean) return null;

  try {
    const native = await Location.geocodeAsync(clean);
    if (native?.length) {
      return {
        latitude: native[0].latitude,
        longitude: native[0].longitude,
      };
    }
  } catch {}

  return null;
}

export default function RequestRideScreen() {
  const [step, setStep] = useState<RideStep>("plan");

  const [pickupAddress, setPickupAddress] = useState("");
  const [dropoffAddress, setDropoffAddress] = useState("");
  const [pickupCountryCode, setPickupCountryCode] = useState("");
  const [pickupPoint, setPickupPoint] = useState<Point | null>(null);
  const [dropoffPoint, setDropoffPoint] = useState<Point | null>(null);

  const [vehicleType, setVehicleType] = useState<VehicleType>("x");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [note, setNote] = useState("");

  const [pricing, setPricing] = useState<PricingRow | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);

  const [placeResults, setPlaceResults] = useState<BerriesPlaceResult[]>([]);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [connectedProviderId, setConnectedProviderId] = useState("");

  const [loadingLocation, setLoadingLocation] = useState(false);
  const [searchingPlace, setSearchingPlace] = useState(false);
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [saving, setSaving] = useState(false);

  const sheetY = useRef(new Animated.Value(0)).current;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, gesture) => Math.abs(gesture.dy) > 12,
        onPanResponderMove: (_, gesture) => {
          if (gesture.dy > 0) sheetY.setValue(Math.min(gesture.dy, 280));
        },
        onPanResponderRelease: (_, gesture) => {
          Animated.spring(sheetY, {
            toValue: gesture.dy > 120 ? 260 : 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [sheetY]
  );

  const selectedRide = useMemo(
    () => RIDE_OPTIONS.find((item) => item.value === vehicleType) || RIDE_OPTIONS[1],
    [vehicleType]
  );

  const nearestDriver = useMemo(
    () =>
      drivers.find((driver) => driver.provider.id === connectedProviderId) ||
      drivers[0] ||
      null,
    [drivers, connectedProviderId]
  );

  const cars = useMemo(
    () =>
      drivers.map((driver) => ({
        id: driver.provider.id,
        point: driver.point,
        heading: driver.location?.heading || 0,
        title: driver.provider.full_name || "Driver",
        description: etaFromKm(driver.distanceKm),
        etaText: etaFromKm(driver.distanceKm),
        active: driver.provider.id === connectedProviderId,
      })),
    [drivers, connectedProviderId]
  );

  const driverToPickupRoute =
    nearestDriver && pickupPoint && (step === "searching" || step === "connected")
      ? [nearestDriver.point, pickupPoint]
      : [];

  const pickupToDropoffRoute =
    pickupPoint && dropoffPoint && step !== "connected" && step !== "searching"
      ? [pickupPoint, dropoffPoint]
      : [];

  function driverForVehicle(type: VehicleType) {
    const wanted = type === "taxi" ? "x" : type;

    return (
      drivers.find((driver) => {
        const kind = String(driver.vehicle?.vehicle_type || "").toLowerCase();
        if (!kind) return false;
        if (wanted === "x") return kind === "x" || kind === "taxi";
        return kind === wanted;
      }) || null
    );
  }

  const loadCurrentLocation = useCallback(async () => {
    try {
      setLoadingLocation(true);

      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Location needed", "Please allow location access.");
        return;
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const point = {
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      };

      setPickupPoint(point);

      const result = await reverseAddress(point, pickupAddress);
      setPickupAddress(result.address);
      setPickupCountryCode(result.countryCode || "TW");
    } catch (error: any) {
      Alert.alert("Location failed", error?.message || "Could not get your location.");
    } finally {
      setLoadingLocation(false);
    }
  }, [pickupAddress]);

  useEffect(() => {
    loadCurrentLocation();
  }, []);

  const loadPricing = useCallback(async () => {
    const pricingVehicle = vehicleType === "taxi" ? "x" : vehicleType;
    const pricingCountry = pickupCountryCode || "TW";

    const { data, error } = await supabase
      .from("transport_pricing")
      .select("*")
      .eq("country_code", pricingCountry)
      .eq("service_type", SERVICE_TYPE)
      .eq("vehicle_type", pricingVehicle)
      .eq("is_active", true)
      .maybeSingle();

    if (error) throw error;
    setPricing((data as PricingRow) || null);
  }, [vehicleType, pickupCountryCode]);

  useEffect(() => {
    loadPricing().catch(() => {});
  }, [loadPricing]);

  const loadDrivers = useCallback(async () => {
    try {
      setLoadingDrivers(true);

      const { data: providerData, error: providerError } = await supabase
        .from("transport_provider_profiles")
        .select("*")
        .eq("verification_status", "approved")
        .eq("can_receive_jobs", true)
        .eq("is_available", true);

      if (providerError) throw providerError;

      const providers = (providerData || []) as ProviderRow[];
      const providerIds = providers.map((item) => item.id);

      if (!providerIds.length) {
        setDrivers([]);
        return;
      }

      const { data: vehicleData } = await supabase
        .from("transport_vehicles")
        .select("*")
        .in("provider_id", providerIds)
        .eq("is_active", true);

      const { data: locationData } = await supabase
        .from("transport_live_locations")
        .select("*")
        .in("provider_id", providerIds);

      const vehicles = (vehicleData || []) as VehicleRow[];
      const locations = (locationData || []) as LiveLocationRow[];

      const next = providers
        .map((provider) => {
          const vehicle = vehicles.find((item) => item.provider_id === provider.id) || null;
          const location =
            locations.find(
              (item) =>
                item.provider_id === provider.id &&
                (!item.request_id || item.request_id === activeRequestId)
            ) ||
            locations.find((item) => item.provider_id === provider.id) ||
            null;

          const point = getLivePoint(location);
          if (!point) return null;

          return {
            provider,
            vehicle,
            location,
            point,
            distanceKm: pickupPoint ? distanceKm(pickupPoint, point) : null,
          };
        })
        .filter(Boolean) as Driver[];

      next.sort((a, b) => (a.distanceKm || 999999) - (b.distanceKm || 999999));
      setDrivers(next);
    } catch {
      setDrivers([]);
    } finally {
      setLoadingDrivers(false);
    }
  }, [pickupPoint, activeRequestId]);

  useEffect(() => {
    loadDrivers();
  }, [loadDrivers]);

  useEffect(() => {
    if (!pickupPoint || !dropoffPoint || !pricing) {
      setEstimate(null);
      return;
    }

    const km = distanceKm(pickupPoint, dropoffPoint);
    const min = Math.max(1, Math.round((km / 30) * 60));
    const fare = calculateFare(pricing, km, min, selectedRide.multiplier);

    setEstimate({
      distanceKm: km,
      durationMin: min,
      fare,
      currency: pricing.currency,
    });
  }, [pickupPoint, dropoffPoint, pricing, selectedRide.multiplier]);

  useEffect(() => {
    if (!activeRequestId) return;

    const channel = supabase
      .channel(`request-ride-${activeRequestId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "transport_requests",
          filter: `id=eq.${activeRequestId}`,
        },
        (payload) => {
          const next: any = payload.new;
          const providerId = next.accepted_provider_id || next.provider_id || "";

          if (providerId) {
            setConnectedProviderId(providerId);
            setStep("connected");
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeRequestId]);

  async function searchPickup() {
    const typed = pickupAddress.trim();
    if (!typed) return;

    const point =
      (await geocodeAddress(typed)) ||
      (await geocodeAddress(`${typed}, Taiwan`)) ||
      (await geocodeAddress(`${typed}, Taichung, Taiwan`));

    if (!point) {
      Alert.alert("Pickup not found", "Try writing the full pickup address.");
      return;
    }

    setPickupPoint(point);
    const result = await reverseAddress(point, typed);
    setPickupAddress(result.address);
    setPickupCountryCode(result.countryCode || "TW");
  }

  async function searchDestination() {
    const typed = dropoffAddress.trim();

    if (!typed) {
      Alert.alert("Destination needed", "Type where you want to go.");
      return;
    }

    try {
      setSearchingPlace(true);

      let results = await searchBerriesPlaces(typed);

      if (!results.length) {
        results = await searchBerriesPlaces(`${typed}, Taiwan`);
      }

      if (!results.length) {
        const point =
          (await geocodeAddress(typed)) ||
          (await geocodeAddress(`${typed}, Taiwan`)) ||
          (await geocodeAddress(`${typed}, Taichung, Taiwan`));

        if (point) {
          results = [
            {
              id: `${point.latitude}-${point.longitude}`,
              title: typed,
              subtitle: typed,
              latitude: point.latitude,
              longitude: point.longitude,
            },
          ];
        }
      }

      if (!results.length) {
        Alert.alert("Not found", "Try writing the full place name with the city.");
        return;
      }

      setPlaceResults(results);
    } finally {
      setSearchingPlace(false);
    }
  }

  async function selectPlace(place: BerriesPlaceResult) {
    const point = {
      latitude: place.latitude,
      longitude: place.longitude,
    };

    setDropoffPoint(point);
    setDropoffAddress(place.title || place.subtitle);
    setPlaceResults([]);
    setStep("choose");
    Keyboard.dismiss();

    if (!pickupPoint) await loadCurrentLocation();
  }

  async function submitRideRequest() {
    try {
      transportDebug("REQUEST_RIDE_START", {
  pickupAddress,
  dropoffAddress,
  pickupPoint,
  dropoffPoint,
  vehicleType,
  paymentMethod,
  estimate,
});
      if (!pickupPoint || !pickupAddress.trim()) {
        Alert.alert("Pickup needed", "Please set your pickup location.");
        return;
      }

      if (!dropoffPoint || !dropoffAddress.trim()) {
        Alert.alert("Destination needed", "Please set your destination.");
        return;
      }

      if (!pricing || !estimate) {
        Alert.alert("Pricing not ready", "Please wait for the fare estimate.");
        return;
      }

      setSaving(true);

     const { data: authData, error: authError } =
  await supabase.auth.getUser();

if (authError) {
  transportError("AUTH_ERROR", authError);
  throw authError;
}

transportDebug("AUTH_OK", {
  userId: authData?.user?.id,
});

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const requestPayload = {
  customer_user_id: user.id,
  request_type: "ride",
  pickup_address: pickupAddress.trim(),
  dropoff_address: dropoffAddress.trim(),
  pickup_latitude: pickupPoint.latitude,
  pickup_longitude: pickupPoint.longitude,
  pickup_lat: pickupPoint.latitude,
  pickup_lng: pickupPoint.longitude,
  dropoff_latitude: dropoffPoint.latitude,
  dropoff_longitude: dropoffPoint.longitude,
  dropoff_lat: dropoffPoint.latitude,
  dropoff_lng: dropoffPoint.longitude,
  requested_vehicle_type:
    vehicleType === "taxi" ? "x" : vehicleType,
  estimated_distance_km: estimate.distanceKm,
  estimated_duration_min: estimate.durationMin,
  estimated_duration_minutes: estimate.durationMin,
  estimated_fare: estimate.fare,
  estimated_currency:
    estimate.currency || pricing.currency,
  payment_method: paymentMethod,
  payment_status:
    paymentMethod === "cash"
      ? "unpaid"
      : "pending",
  note: note.trim() || null,
  status: "open",
};

transportDebug("REQUEST_PAYLOAD", requestPayload);

      const { data, error } = await supabase
        .from("transport_requests")
       .insert(requestPayload)
        .select("id")
        .single();

     if (error) {
  transportError("REQUEST_INSERT_ERROR", error);
  throw error;
}

transportDebug("REQUEST_INSERT_SUCCESS", data);

      setActiveRequestId(data.id);
      setStep("searching");
      Keyboard.dismiss();
    } catch (error: any) {
  transportError("REQUEST_RIDE_CRASH", error);

  console.log(
    "REQUEST_RIDE_CRASH_FULL",
    JSON.stringify(error, null, 2)
  );

  Alert.alert(
    "Request failed",
    error?.message ||
      JSON.stringify(error) ||
      "Could not request ride."
  );
}
  }

  function renderPlanCard() {
    return (
      <>
        <View style={styles.cardHeader} {...panResponder.panHandlers}>
          <View style={styles.dragHandle} />
          <Text style={styles.cardTitle}>Plan your ride</Text>
        </View>

        <View style={styles.addressBox}>
          <TextInput
            value={pickupAddress}
            onChangeText={setPickupAddress}
            onSubmitEditing={searchPickup}
            placeholder="Pickup location"
            placeholderTextColor="#777"
            style={styles.addressInput}
            multiline
          />

          <View style={styles.addressLine} />

          <TextInput
            value={dropoffAddress}
            onChangeText={setDropoffAddress}
            placeholder="Where to?"
            placeholderTextColor="#777"
            style={styles.addressInput}
            multiline
          />
        </View>

        <Pressable onPress={searchDestination} style={styles.blackButton}>
          <Text style={styles.blackButtonText}>
            {searchingPlace ? "Searching..." : "Search destination"}
          </Text>
        </Pressable>

        <Pressable onPress={loadCurrentLocation} style={styles.lightButton}>
          <Text style={styles.lightButtonText}>
            {loadingLocation ? "Finding current location..." : "Use current location"}
          </Text>
        </Pressable>

        {placeResults.map((place) => (
          <Pressable key={place.id} style={styles.resultRow} onPress={() => selectPlace(place)}>
            <Text style={styles.resultTitle}>{place.title}</Text>
            <Text style={styles.resultSub}>{place.subtitle}</Text>
          </Pressable>
        ))}
      </>
    );
  }

  function renderChooseCard() {
    return (
      <>
        <View style={styles.cardHeader} {...panResponder.panHandlers}>
          <View style={styles.dragHandle} />
          <Text style={styles.cardTitle}>Choose a ride</Text>
        </View>

        {RIDE_OPTIONS.map((item) => {
          const active = item.value === vehicleType;
          const optionFare = estimate
            ? estimate.fare * (item.multiplier / selectedRide.multiplier)
            : null;

          const optionDriver = driverForVehicle(item.value);

          return (
            <Pressable
              key={item.value}
              onPress={() => setVehicleType(item.value)}
              style={[styles.rideRow, active && styles.rideRowActive]}
            >
              <Text style={styles.rideIcon}>{item.icon}</Text>

              <View style={{ flex: 1 }}>
                <Text style={styles.rideName}>{item.label}</Text>
                <Text style={styles.rideSub}>
                  {optionDriver ? `${item.sub} • ${etaFromKm(optionDriver.distanceKm)}` : `${item.sub} • Not available`}
                </Text>
              </View>

              <Text style={styles.ridePrice}>
                {optionDriver && optionFare && estimate ? money(optionFare, estimate.currency) : "--"}
              </Text>
            </Pressable>
          );
        })}

        <View style={styles.paymentRow}>
          <Pressable
            onPress={() => setPaymentMethod("cash")}
            style={[styles.paymentButton, paymentMethod === "cash" && styles.paymentActive]}
          >
            <Text style={[styles.paymentText, paymentMethod === "cash" && styles.paymentTextActive]}>
              Cash
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setPaymentMethod("card")}
            style={[styles.paymentButton, paymentMethod === "card" && styles.paymentActive]}
          >
            <Text style={[styles.paymentText, paymentMethod === "card" && styles.paymentTextActive]}>
              Card
            </Text>
          </Pressable>
        </View>

        <TextInput
          value={note}
          onChangeText={setNote}
          placeholder="Optional note for driver"
          placeholderTextColor="#94a3b8"
          style={styles.noteInput}
          multiline
        />

        <Pressable onPress={submitRideRequest} disabled={saving} style={styles.submitButton}>
          <Text style={styles.submitText}>
            {saving
              ? "Requesting..."
              : `Choose ${selectedRide.label} • ${
                  estimate ? money(estimate.fare, estimate.currency) : "Estimate"
                }`}
          </Text>
        </Pressable>
      </>
    );
  }

  function renderSearchCard() {
    return (
      <>
        <View style={styles.cardHeader} {...panResponder.panHandlers}>
          <View style={styles.dragHandle} />
          <Text style={styles.cardTitle}>
            {step === "connected" ? "Driver connected" : "Searching for driver"}
          </Text>
        </View>

        <Text style={styles.searchingSub}>
          {step === "connected"
            ? `${nearestDriver?.provider.full_name || "Your driver"} is coming to pickup.`
            : nearestDriver
              ? `${drivers.length} drivers nearby`
              : "Waiting for a driver to accept your request"}
        </Text>

        {step === "searching" ? (
          <ActivityIndicator color="#111827" style={{ marginTop: 16 }} />
        ) : null}

        {step === "connected" && activeRequestId ? (
          <Pressable
            onPress={() => router.push(`/company-stack/transport/trip/${activeRequestId}`)}
            style={styles.submitButton}
          >
            <Text style={styles.submitText}>Open live trip</Text>
          </Pressable>
        ) : null}
      </>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <TransportLiveMap
            styleMode="original"
            initialPoint={pickupPoint || DEFAULT_POINT}
            pickupPoint={pickupPoint}
            dropoffPoint={dropoffPoint}
            cars={cars}
            driverToPickupRoute={driverToPickupRoute}
            pickupToDropoffRoute={pickupToDropoffRoute}
            showUserLocation
          />

          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} style={styles.backButton}>
              <Text style={styles.backText}>‹</Text>
            </Pressable>

            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>
                {loadingDrivers
                  ? "Checking cars..."
                  : nearestDriver
                    ? `Driver ${etaFromKm(nearestDriver.distanceKm)}`
                    : "No cars available"}
              </Text>
            </View>
          </View>

          <Animated.View
            style={[
              styles.sheet,
              {
                transform: [{ translateY: sheetY }],
              },
            ]}
          >
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.sheetContent}
            >
              {step === "plan" ? renderPlanCard() : null}
              {step === "choose" ? renderChooseCard() : null}
              {step === "searching" || step === "connected" ? renderSearchCard() : null}
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </TouchableWithoutFeedback>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: "#f7fbff" },

  topBar: {
    position: "absolute",
    top: Platform.OS === "ios" ? 58 : 24,
    left: 14,
    right: 14,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  backText: { fontSize: 32, marginTop: -4 },
  statusPill: {
    backgroundColor: "#111827",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  statusPillText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },

  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "72%",
    minHeight: 265,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
  },
  sheetContent: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 34,
  },
  cardHeader: {
    alignItems: "center",
    marginBottom: 12,
  },
  dragHandle: {
    width: 46,
    height: 5,
    borderRadius: 999,
    backgroundColor: "#d1d5db",
    marginBottom: 10,
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
  },

  addressBox: {
    borderWidth: 2,
    borderColor: "#111827",
    borderRadius: 18,
    padding: 12,
    marginBottom: 12,
  },
  addressInput: {
    fontSize: 16,
    fontWeight: "800",
    color: "#111827",
    paddingVertical: 8,
  },
  addressLine: { height: 1, backgroundColor: "#e5e7eb" },

  blackButton: {
    minHeight: 50,
    borderRadius: 999,
    backgroundColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  blackButtonText: { color: "#ffffff", fontSize: 15, fontWeight: "900" },
  lightButton: {
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: "#f3f4f6",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  lightButtonText: { color: "#111827", fontSize: 13, fontWeight: "900" },

  resultRow: {
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  resultTitle: { fontSize: 15, fontWeight: "900", color: "#111827" },
  resultSub: { fontSize: 12, fontWeight: "700", color: "#64748b", marginTop: 3 },

  rideRow: {
    minHeight: 72,
    borderRadius: 18,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  rideRowActive: { borderColor: "#111827", borderWidth: 2 },
  rideIcon: { width: 42, fontSize: 25 },
  rideName: { color: "#111827", fontSize: 15, fontWeight: "900" },
  rideSub: { color: "#64748b", fontSize: 11, fontWeight: "700", marginTop: 3 },
  ridePrice: { color: "#111827", fontSize: 14, fontWeight: "900" },

  paymentRow: { flexDirection: "row", gap: 10, marginTop: 8, marginBottom: 10 },
  paymentButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: 999,
    backgroundColor: "#f3f4f6",
    alignItems: "center",
    justifyContent: "center",
  },
  paymentActive: { backgroundColor: "#111827" },
  paymentText: { color: "#111827", fontSize: 13, fontWeight: "900" },
  paymentTextActive: { color: "#ffffff" },

  noteInput: {
    minHeight: 46,
    borderRadius: 16,
    backgroundColor: "#f6f9ff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#111827",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 12,
  },
  submitButton: {
    minHeight: 50,
    borderRadius: 999,
    backgroundColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  submitText: { color: "#ffffff", fontSize: 14, fontWeight: "900" },

  searchingSub: {
    marginTop: 4,
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
});