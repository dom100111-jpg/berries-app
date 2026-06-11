// src/screens/transport/RequestRideNative.tsx
// iOS-FIRST SAFE MODE.
// Uses native iOS map/geocoding through react-native-maps + expo-location.
// No Google Routes API / Directions API calls here.
// TODO Android later: reconnect Google/Mapbox/HERE routing safely with strict route-call limits.

import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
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
import * as Location from "expo-location";
import MapView, {
  Marker,
  Polyline,
  PROVIDER_GOOGLE,
  Region,
} from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../lib/supabase";

const VEHICLE_BUCKET = "transport-verifications";

type Point = { latitude: number; longitude: number };
type LocationTarget = "pickup" | "dropoff";
type PaymentMethod = "cash" | "card";
type VehicleType = "taxi" | "x" | "xl" | "comfort" | "pet" | "truck";

type AddressResult = { address: string; countryCode: string };

type PricingRow = {
  id: string;
  country_code: string;
  service_type: string;
  vehicle_type: string;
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

type RideOption = {
  value: VehicleType;
  label: string;
  sub: string;
  seats: number;
  icon: string;
  multiplier: number;
};

type ProviderRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  phone?: string | null;
  provider_type?: string | null;
  is_available?: boolean | null;
  verification_status?: string | null;
  can_receive_jobs?: boolean | null;
};

type VehicleRow = {
  id: string;
  provider_id: string;
  vehicle_type?: string | null;
  service_type?: string | null;
  make?: string | null;
  model?: string | null;
  color?: string | null;
  plate_number?: string | null;
  seats?: number | null;
  is_active?: boolean | null;
  vehicle_front_photo_url?: string | null;
  vehicle_back_photo_url?: string | null;
  vehicle_left_photo_url?: string | null;
  vehicle_right_photo_url?: string | null;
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

type AvailableDriver = {
  provider: ProviderRow;
  vehicle?: VehicleRow | null;
  location?: LiveLocationRow | null;
  point: Point;
  distanceKm: number | null;
};

type SignedUrlMap = Record<string, string>;

const DEFAULT_POINT: Point = { latitude: 24.1477, longitude: 120.6736 };

const SERVICE_TYPE = "ride";

const RIDE_OPTIONS: RideOption[] = [
  { value: "taxi", label: "Berries Taxi", sub: "Fast local taxi", seats: 4, icon: "🚕", multiplier: 1 },
  { value: "x", label: "BerriesX", sub: "Everyday ride", seats: 4, icon: "🚗", multiplier: 1.08 },
  { value: "xl", label: "BerriesXL", sub: "Bigger car", seats: 6, icon: "🚐", multiplier: 1.38 },
  { value: "comfort", label: "Comfort", sub: "Better car", seats: 4, icon: "✨", multiplier: 1.25 },
  { value: "pet", label: "Pet", sub: "Pet friendly", seats: 4, icon: "🐶", multiplier: 1.18 },
  { value: "truck", label: "Truck", sub: "Goods / load", seats: 2, icon: "🚚", multiplier: 1.55 },
];

function makeRegion(point: Point): Region {
  return {
    latitude: point.latitude,
    longitude: point.longitude,
    latitudeDelta: 0.035,
    longitudeDelta: 0.035,
  };
}

function getRouteRegion(a: Point, b: Point): Region {
  return {
    latitude: (a.latitude + b.latitude) / 2,
    longitude: (a.longitude + b.longitude) / 2,
    latitudeDelta: Math.max(Math.abs(a.latitude - b.latitude) * 2.4, 0.012),
    longitudeDelta: Math.max(Math.abs(a.longitude - b.longitude) * 2.4, 0.012),
  };
}

function money(value: number, currency: string) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency || "USD",
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return `${currency || ""} ${value.toFixed(0)}`.trim();
  }
}

function toNumber(value: number | string | null | undefined) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

function getPoint(lat?: number | null, lng?: number | null): Point | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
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
  if (km === null || km === undefined || !Number.isFinite(km)) return "Available";
  const minutes = Math.max(1, Math.round((km / 30) * 60));
  if (minutes < 60) return `${minutes} min away`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min away` : `${hours} hr away`;
}

function formatDistance(km?: number | null) {
  if (km === null || km === undefined || !Number.isFinite(km)) return "";
  if (km < 1) return `${Math.max(1, Math.round(km * 1000))} m away`;
  return `${km.toFixed(1)} km away`;
}

function formatNativeAddress(place: Location.LocationGeocodedAddress) {
  const parts = [
    place.name,
    place.street,
    place.district,
    place.city,
    place.region,
    place.postalCode,
    place.country,
  ]
    .filter(Boolean)
    .map((item) => String(item).trim())
    .filter(Boolean);

  return Array.from(new Set(parts)).join(", ");
}

function cleanPath(path?: string | null) {
  if (!path) return "";
  let finalPath = String(path).trim();

  if (finalPath.startsWith("http://") || finalPath.startsWith("https://")) {
    const signedMarker = `/storage/v1/object/sign/${VEHICLE_BUCKET}/`;
    const publicMarker = `/storage/v1/object/public/${VEHICLE_BUCKET}/`;

    if (finalPath.includes(signedMarker)) {
      finalPath = finalPath.split(signedMarker)[1]?.split("?")[0] || "";
    } else if (finalPath.includes(publicMarker)) {
      finalPath = finalPath.split(publicMarker)[1]?.split("?")[0] || "";
    } else {
      return finalPath;
    }
  }

  if (finalPath.startsWith(`${VEHICLE_BUCKET}/`)) {
    finalPath = finalPath.replace(`${VEHICLE_BUCKET}/`, "");
  }

  return decodeURIComponent(finalPath);
}

async function getSignedUrl(path?: string | null) {
  const finalPath = cleanPath(path);
  if (!finalPath) return "";

  const { data, error } = await supabase.storage
    .from(VEHICLE_BUCKET)
    .createSignedUrl(finalPath, 60 * 30);

  if (error) return "";
  return data?.signedUrl || "";
}

function vehiclePhotoPath(vehicle?: VehicleRow | null) {
  return (
    vehicle?.vehicle_front_photo_url ||
    vehicle?.vehicle_left_photo_url ||
    vehicle?.vehicle_right_photo_url ||
    vehicle?.vehicle_back_photo_url ||
    ""
  );
}

async function nativeReverseAddress(point: Point): Promise<AddressResult> {
  try {
    const results = await Location.reverseGeocodeAsync(point);
    const first = results?.[0];

    if (!first) {
      return { address: "", countryCode: "" };
    }

    return {
      address: formatNativeAddress(first),
      countryCode: first.isoCountryCode || "",
    };
  } catch {
    return { address: "", countryCode: "" };
  }
}

async function nativeGeocodeAddress(address: string): Promise<Point | null> {
  try {
    const cleanAddress = address.trim();
    if (!cleanAddress) return null;

    const results = await Location.geocodeAsync(cleanAddress);
    const first = results?.[0];

    if (!first) return null;

    return {
      latitude: first.latitude,
      longitude: first.longitude,
    };
  } catch {
    return null;
  }
}

function calculateFare(
  pricing: PricingRow,
  distanceKmValue: number,
  durationMin: number,
  multiplier: number
) {
  const rawFare =
    (toNumber(pricing.base_fare) +
      distanceKmValue * toNumber(pricing.price_per_km) +
      durationMin * toNumber(pricing.price_per_minute)) *
    multiplier;

  return Math.max(rawFare, toNumber(pricing.minimum_fare));
}

export default function RequestRideScreen() {
  const mapRef = useRef<MapView | null>(null);

  const cameraBusyRef = useRef(false);
  const cameraTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCameraKeyRef = useRef("");

  const [mapReady, setMapReady] = useState(false);

  const [pickupAddress, setPickupAddress] = useState("");
  const [dropoffAddress, setDropoffAddress] = useState("");
  const [pickupCountryCode, setPickupCountryCode] = useState("");
  const [note, setNote] = useState("");

  const [pickupPoint, setPickupPoint] = useState<Point | null>(null);
  const [dropoffPoint, setDropoffPoint] = useState<Point | null>(null);

  const [activeTarget, setActiveTarget] = useState<LocationTarget>("pickup");
  const [userMovedMap, setUserMovedMap] = useState(false);

  const [vehicleType, setVehicleType] = useState<VehicleType>("taxi");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");

  const [pricing, setPricing] = useState<PricingRow | null>(null);
  const [estimate, setEstimate] = useState<Estimate | null>(null);

  const [availableDrivers, setAvailableDrivers] = useState<AvailableDriver[]>([]);
  const [signedUrls, setSignedUrls] = useState<SignedUrlMap>({});
  const [selectedDriver, setSelectedDriver] = useState<AvailableDriver | null>(null);

  const [detectingLocation, setDetectingLocation] = useState(false);
  const [searchingPickup, setSearchingPickup] = useState(false);
  const [searchingDropoff, setSearchingDropoff] = useState(false);
  const [calculatingFare, setCalculatingFare] = useState(false);
  const [loadingDrivers, setLoadingDrivers] = useState(false);
  const [saving, setSaving] = useState(false);

  const selectedRide = useMemo(
    () => RIDE_OPTIONS.find((item) => item.value === vehicleType) || RIDE_OPTIONS[0],
    [vehicleType]
  );

  const matchingDrivers = useMemo(() => {
    const wantedType = vehicleType === "taxi" ? "x" : vehicleType;

    return availableDrivers.filter((item) => {
      const vehicleKind = String(item.vehicle?.vehicle_type || "").toLowerCase();
      if (!vehicleKind) return true;
      if (wantedType === "x") return vehicleKind === "x" || vehicleKind === "taxi";
      return vehicleKind === wantedType;
    });
  }, [availableDrivers, vehicleType]);

  const nearestDriver = useMemo(
    () => matchingDrivers[0] || availableDrivers[0] || null,
    [matchingDrivers, availableDrivers]
  );

  const nearestEta = useMemo(
    () => (nearestDriver ? etaFromKm(nearestDriver.distanceKm) : "Not available"),
    [nearestDriver]
  );

  const routeCoords = useMemo(() => {
    if (pickupPoint && dropoffPoint) return [pickupPoint, dropoffPoint];
    return [];
  }, [pickupPoint, dropoffPoint]);

  const driverToPickupCoords = useMemo(() => {
    if (nearestDriver?.point && pickupPoint) return [nearestDriver.point, pickupPoint];
    return [];
  }, [nearestDriver?.point, pickupPoint]);

  function clearCameraTimer() {
    if (cameraTimerRef.current) {
      clearTimeout(cameraTimerRef.current);
      cameraTimerRef.current = null;
    }
  }

  const slowMoveToPoint = useCallback(
    (point: Point, zoom = 16, key = "point") => {
      if (!mapReady) return;
      if (cameraBusyRef.current) return;
      if (lastCameraKeyRef.current === key) return;

      clearCameraTimer();
      lastCameraKeyRef.current = key;
      cameraBusyRef.current = true;

      mapRef.current?.animateCamera(
        {
          center: point,
          zoom,
          pitch: 0,
          heading: 0,
        },
        { duration: 4200 }
      );

      cameraTimerRef.current = setTimeout(() => {
        cameraBusyRef.current = false;
      }, 4500);
    },
    [mapReady]
  );

  const slowPreviewRoute = useCallback(
    (pickup: Point, dropoff: Point, key = "route") => {
      if (!mapReady) return;
      if (cameraBusyRef.current) return;
      if (lastCameraKeyRef.current === key) return;

      clearCameraTimer();
      lastCameraKeyRef.current = key;
      cameraBusyRef.current = true;

      mapRef.current?.animateCamera(
        {
          center: pickup,
          zoom: 17,
          pitch: 0,
          heading: 0,
        },
        { duration: 4200 }
      );

      cameraTimerRef.current = setTimeout(() => {
        mapRef.current?.animateToRegion(getRouteRegion(pickup, dropoff), 7000);

        cameraTimerRef.current = setTimeout(() => {
          cameraBusyRef.current = false;
        }, 7300);
      }, 4400);
    },
    [mapReady]
  );

  const showSlowMap = useCallback(
    (points: Point[], key: string) => {
      const safePoints = points.filter(Boolean);
      if (!safePoints.length) return;

      if (safePoints.length === 1) {
        slowMoveToPoint(safePoints[0], 16, key);
        return;
      }

      slowPreviewRoute(safePoints[0], safePoints[1], key);
    },
    [slowMoveToPoint, slowPreviewRoute]
  );

  const buildSafeEstimate = useCallback(
    async (pickup: Point | null, dropoff: Point | null, priceRow: PricingRow | null) => {
      try {
        if (!pickup || !dropoff || !priceRow) {
          setEstimate(null);
          return;
        }

        setCalculatingFare(true);

        const distanceKmValue = distanceKm(pickup, dropoff);
        const durationMin = Math.max(1, Math.round((distanceKmValue / 30) * 60));

        const fare = calculateFare(
          priceRow,
          distanceKmValue,
          durationMin,
          selectedRide.multiplier
        );

        setEstimate({
          distanceKm: distanceKmValue,
          durationMin,
          fare,
          currency: priceRow.currency,
        });

        if (!userMovedMap) {
          showSlowMap(
            [pickup, dropoff],
            `ios-safe-route-${pickup.latitude}-${pickup.longitude}-${dropoff.latitude}-${dropoff.longitude}`
          );
        }
      } catch {
        setEstimate(null);
      } finally {
        setCalculatingFare(false);
      }
    },
    [selectedRide.multiplier, showSlowMap, userMovedMap]
  );

  const loadPricing = useCallback(async (selectedType: VehicleType, countryCodeValue: string) => {
    try {
      const pricingVehicle = selectedType === "taxi" ? "x" : selectedType;

      if (!countryCodeValue) {
        setPricing(null);
        return;
      }

      const { data, error } = await supabase
        .from("transport_pricing")
        .select("*")
        .eq("country_code", countryCodeValue)
        .eq("service_type", SERVICE_TYPE)
        .eq("vehicle_type", pricingVehicle)
        .eq("is_active", true)
        .maybeSingle();

      if (error) throw error;
      setPricing((data as PricingRow) || null);
    } catch (error: any) {
      Alert.alert("Pricing error", error?.message || "Could not load pricing.");
    }
  }, []);

  const loadAvailableDrivers = useCallback(async (pickup: Point | null) => {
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
      const providerIds = providers.map((item) => item.id).filter(Boolean);

      if (!providerIds.length) {
        setAvailableDrivers([]);
        setSignedUrls({});
        return;
      }

      const { data: vehicleData, error: vehicleError } = await supabase
        .from("transport_vehicles")
        .select("*")
        .in("provider_id", providerIds)
        .eq("is_active", true);

      if (vehicleError) throw vehicleError;

      const vehicles = (vehicleData || []) as VehicleRow[];

      const { data: locationData, error: locationError } = await supabase
        .from("transport_live_locations")
        .select("*")
        .in("provider_id", providerIds)
        .is("request_id", null);

      if (locationError) throw locationError;

      const locations = (locationData || []) as LiveLocationRow[];

      const nextDrivers = providers
        .map((provider) => {
          const vehicle = vehicles.find((item) => item.provider_id === provider.id) || null;
          const location = locations.find((item) => item.provider_id === provider.id) || null;
          const point = getLivePoint(location);

          if (!point) return null;

          return {
            provider,
            vehicle,
            location,
            point,
            distanceKm: pickup ? distanceKm(pickup, point) : null,
          };
        })
        .filter(Boolean) as AvailableDriver[];

      nextDrivers.sort((a, b) => (a.distanceKm || 999999) - (b.distanceKm || 999999));

      setAvailableDrivers(nextDrivers);

      const paths = Array.from(
        new Set(vehicles.map(vehiclePhotoPath).map(cleanPath).filter(Boolean))
      );

      const nextUrls: SignedUrlMap = {};

      await Promise.all(
        paths.map(async (path) => {
          const url = await getSignedUrl(path);
          if (url) nextUrls[path] = url;
        })
      );

      setSignedUrls(nextUrls);
    } catch (error: any) {
      console.log("LOAD AVAILABLE DRIVERS ERROR", error?.message || error);
      setAvailableDrivers([]);
    } finally {
      setLoadingDrivers(false);
    }
  }, []);

  const loadCurrentLocation = useCallback(async () => {
    try {
      setDetectingLocation(true);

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
      setActiveTarget("pickup");
      setUserMovedMap(false);
      setPickupAddress("Finding pickup address...");

      const result = await nativeReverseAddress(point);

      setPickupAddress(result.address || "Pickup address unavailable");
      setPickupCountryCode(result.countryCode);

      await loadAvailableDrivers(point);

      showSlowMap([point], `ios-current-${point.latitude}-${point.longitude}`);
    } catch (error: any) {
      Alert.alert("Location failed", error?.message || "Could not get location.");
    } finally {
      setDetectingLocation(false);
    }
  }, [loadAvailableDrivers, showSlowMap]);

  useEffect(() => {
    loadPricing(vehicleType, pickupCountryCode);
  }, [vehicleType, pickupCountryCode, loadPricing]);

  useEffect(() => {
    if (mapReady) loadCurrentLocation();

    return () => clearCameraTimer();
  }, [mapReady, loadCurrentLocation]);

  useEffect(() => {
    buildSafeEstimate(pickupPoint, dropoffPoint, pricing);
  }, [pickupPoint, dropoffPoint, pricing, buildSafeEstimate]);

  useEffect(() => {
    loadAvailableDrivers(pickupPoint);
  }, [pickupPoint, loadAvailableDrivers]);

  useEffect(() => {
    if (!pickupPoint) return;

    const channel = supabase
      .channel("request-ride-live-locations")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "transport_live_locations",
        },
        () => loadAvailableDrivers(pickupPoint)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [pickupPoint, loadAvailableDrivers]);

  const searchPickupAddress = useCallback(async () => {
    const typedAddress = pickupAddress.trim();

    if (!typedAddress || typedAddress === "Finding pickup address...") {
      Alert.alert("Pickup needed", "Type pickup address first.");
      return;
    }

    setSearchingPickup(true);

    const point = await nativeGeocodeAddress(typedAddress);

    setSearchingPickup(false);

    if (!point) {
      Alert.alert("Not found", "Could not find pickup GPS.");
      return;
    }

    setPickupPoint(point);
    setActiveTarget("pickup");
    setUserMovedMap(false);
    setPickupAddress("Finding pickup address...");

    const result = await nativeReverseAddress(point);

    setPickupAddress(result.address || typedAddress);
    setPickupCountryCode(result.countryCode);

    await loadAvailableDrivers(point);
    showSlowMap([point], `ios-searched-pickup-${point.latitude}-${point.longitude}`);
  }, [pickupAddress, loadAvailableDrivers, showSlowMap]);

  const searchDropoffAddress = useCallback(async () => {
    const typedAddress = dropoffAddress.trim();

    if (!typedAddress) {
      Alert.alert("Drop-off needed", "Type destination first.");
      return;
    }

    setSearchingDropoff(true);

    const point = await nativeGeocodeAddress(typedAddress);

    setSearchingDropoff(false);

    if (!point) {
      Alert.alert("Not found", "Could not find drop-off GPS.");
      return;
    }

    setDropoffPoint(point);
    setActiveTarget("dropoff");
    setUserMovedMap(false);
    setDropoffAddress("Finding drop-off address...");

    const result = await nativeReverseAddress(point);

    setDropoffAddress(result.address || typedAddress);

    if (pickupPoint) {
      showSlowMap(
        [pickupPoint, point],
        `ios-searched-route-${pickupPoint.latitude}-${pickupPoint.longitude}-${point.latitude}-${point.longitude}`
      );
    } else {
      showSlowMap([point], `ios-searched-dropoff-${point.latitude}-${point.longitude}`);
    }
  }, [dropoffAddress, pickupPoint, showSlowMap]);

  const setPointFromMap = useCallback(
    async (target: LocationTarget, point: Point) => {
      if (target === "pickup") {
        setPickupPoint(point);
        setPickupAddress("Finding pickup address...");

        const result = await nativeReverseAddress(point);

        setPickupAddress(result.address || "Pickup address unavailable");
        setPickupCountryCode(result.countryCode);

        await loadAvailableDrivers(point);
        showSlowMap([point], `ios-map-pickup-${point.latitude}-${point.longitude}`);
        return;
      }

      setDropoffPoint(point);
      setDropoffAddress("Finding drop-off address...");

      const result = await nativeReverseAddress(point);

      setDropoffAddress(result.address || "Drop-off address unavailable");

      if (pickupPoint) {
        showSlowMap(
          [pickupPoint, point],
          `ios-map-route-${pickupPoint.latitude}-${pickupPoint.longitude}-${point.latitude}-${point.longitude}`
        );
      } else {
        showSlowMap([point], `ios-map-dropoff-${point.latitude}-${point.longitude}`);
      }
    },
    [loadAvailableDrivers, pickupPoint, showSlowMap]
  );

  const handleMapPress = useCallback(
    async (event: any) => {
      setUserMovedMap(true);
      await setPointFromMap(activeTarget, event.nativeEvent.coordinate);
    },
    [activeTarget, setPointFromMap]
  );

  async function submitRideRequest() {
    try {
      if (
        !pickupAddress.trim() ||
        pickupAddress === "Finding pickup address..." ||
        pickupAddress === "Pickup address unavailable" ||
        !pickupPoint
      ) {
        Alert.alert("Pickup needed", "Please enter pickup location.");
        return;
      }

      if (
        !dropoffAddress.trim() ||
        dropoffAddress === "Finding drop-off address..." ||
        dropoffAddress === "Drop-off address unavailable" ||
        !dropoffPoint
      ) {
        Alert.alert("Drop-off needed", "Please enter destination.");
        return;
      }

      if (!pricing || !estimate) {
        Alert.alert(
          "Pricing not available",
          pickupCountryCode
            ? `Berries does not have ride pricing for ${pickupCountryCode} yet. Please add pricing in Supabase first.`
            : "Berries could not detect the pickup country. Please search or select your pickup location again."
        );
        return;
      }

      setSaving(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const { error } = await supabase.from("transport_requests").insert({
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

        requested_vehicle_type: vehicleType === "taxi" ? "x" : vehicleType,

        estimated_distance_km: estimate.distanceKm,
        estimated_duration_min: estimate.durationMin,
        estimated_duration_minutes: estimate.durationMin,
        estimated_fare: estimate.fare,
        estimated_currency: estimate.currency || pricing.currency || null,

        payment_method: paymentMethod,
        payment_status: paymentMethod === "cash" ? "unpaid" : "pending",

        note: note.trim() || null,
        status: "open",
      });

      if (error) throw error;

      Alert.alert("Request sent", "Berries is looking to connect with nearby drivers.");
    } catch (error: any) {
      Alert.alert("Request failed", error?.message || "Could not request ride.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.mapWrap}>
          <MapView
            ref={mapRef}
            provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
            style={styles.map}
            initialRegion={makeRegion(DEFAULT_POINT)}
            onMapReady={() => setMapReady(true)}
            onPress={handleMapPress}
            onPanDrag={() => {
              clearCameraTimer();
              cameraBusyRef.current = false;
              setUserMovedMap(true);
            }}
            showsUserLocation
            showsMyLocationButton
            mapType="standard"
          >
            {driverToPickupCoords.length > 1 ? (
              <Polyline
                coordinates={driverToPickupCoords}
                strokeWidth={4}
                strokeColor="#94a3b8"
              />
            ) : null}

            {routeCoords.length > 1 ? (
              <Polyline
                coordinates={routeCoords}
                strokeWidth={5}
                strokeColor="#22c55e"
              />
            ) : null}

            {availableDrivers.map((driver) => (
              <Marker
                key={driver.provider.id}
                coordinate={driver.point}
                title={driver.provider.full_name || "Available driver"}
                description={etaFromKm(driver.distanceKm)}
                anchor={{ x: 0.5, y: 0.5 }}
                flat
              >
                <Pressable onPress={() => setSelectedDriver(driver)}>
                  <View
                    style={[
                      styles.driverCarMarker,
                      {
                        transform: [{ rotate: `${driver.location?.heading || 0}deg` }],
                      },
                    ]}
                  >
                    <Image
                      source={require("../../../assets/images/berries-car-top.png")}
                      style={styles.driverCarImage}
                      resizeMode="contain"
                    />
                  </View>
                </Pressable>
              </Marker>
            ))}

            {pickupPoint ? (
              <Marker
                coordinate={pickupPoint}
                title="Pickup"
                draggable
                onDragEnd={(event) =>
                  setPointFromMap("pickup", event.nativeEvent.coordinate)
                }
              >
                <View style={styles.pickupPin}>
                  <Text style={styles.pinText}>P</Text>
                </View>
              </Marker>
            ) : null}

            {dropoffPoint ? (
              <Marker
                coordinate={dropoffPoint}
                title="Drop-off"
                draggable
                onDragEnd={(event) =>
                  setPointFromMap("dropoff", event.nativeEvent.coordinate)
                }
              >
                <View style={styles.dropoffPin}>
                  <Text style={styles.pinText}>D</Text>
                </View>
              </Marker>
            ) : null}
          </MapView>

          {selectedDriver ? (
            <View style={styles.driverPopup}>
              <Pressable
                onPress={() => setSelectedDriver(null)}
                style={styles.driverPopupClose}
              >
                <Text style={styles.driverPopupCloseText}>×</Text>
              </Pressable>

              <Text style={styles.driverPopupTitle}>
                {selectedDriver.provider.full_name || "Driver"}
              </Text>

              <Text style={styles.driverPopupSub}>
                {selectedDriver.vehicle
                  ? `${selectedDriver.vehicle.color || ""} ${
                      selectedDriver.vehicle.make || "Car"
                    } ${selectedDriver.vehicle.model || ""}`
                  : "Vehicle details not available"}
              </Text>

              <Text style={styles.driverPopupSub}>
                Plate: {selectedDriver.vehicle?.plate_number || "Not added"}
              </Text>

              <Text style={styles.driverPopupSub}>
                Phone: {selectedDriver.provider.phone || "Not added"}
              </Text>

              <Text style={styles.driverPopupEta}>
                {formatDistance(selectedDriver.distanceKm)} •{" "}
                {etaFromKm(selectedDriver.distanceKm)}
              </Text>
            </View>
          ) : null}

          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} style={styles.backButton}>
              <Text style={styles.backText}>‹</Text>
            </Pressable>

            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>
                {loadingDrivers
                  ? "Checking nearby cars..."
                  : nearestDriver
                    ? `Driver ${nearestEta}`
                    : "No cars available"}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.bottomSheet}>
          <ScrollView showsVerticalScrollIndicator={false}>
            <Text style={styles.sheetTitle}>Choose a ride</Text>

            <View style={styles.inputCard}>
              <Pressable onPress={() => setActiveTarget("pickup")}>
                <Text style={styles.inputLabel}>Pickup</Text>
                <TextInput
                  value={pickupAddress}
                  onChangeText={setPickupAddress}
                  placeholder="Pickup location"
                  placeholderTextColor="#94a3b8"
                  style={styles.input}
                  multiline
                />
              </Pressable>

              <View style={styles.inputLine} />

              <Pressable onPress={() => setActiveTarget("dropoff")}>
                <Text style={styles.inputLabel}>Drop-off</Text>
                <TextInput
                  value={dropoffAddress}
                  onChangeText={setDropoffAddress}
                  placeholder="Where to?"
                  placeholderTextColor="#94a3b8"
                  style={styles.input}
                  multiline
                />
              </Pressable>

              <View style={styles.actionRow}>
                <Pressable onPress={loadCurrentLocation} style={styles.smallButton}>
                  <Text style={styles.smallButtonText}>
                    {detectingLocation ? "Finding..." : "Current"}
                  </Text>
                </Pressable>

                <Pressable onPress={searchPickupAddress} style={styles.smallButton}>
                  <Text style={styles.smallButtonText}>
                    {searchingPickup ? "Searching..." : "Search pickup"}
                  </Text>
                </Pressable>

                <Pressable onPress={searchDropoffAddress} style={styles.smallButton}>
                  <Text style={styles.smallButtonText}>
                    {searchingDropoff ? "Searching..." : "Search drop-off"}
                  </Text>
                </Pressable>
              </View>
            </View>

            {pickupCountryCode ? (
              <Text style={styles.countryText}>Pricing country: {pickupCountryCode}</Text>
            ) : null}

            {RIDE_OPTIONS.map((item) => {
              const active = vehicleType === item.value;
              const wantedType = item.value === "taxi" ? "x" : item.value;

              const availableForThisType = availableDrivers.filter((driver) => {
                const kind = String(driver.vehicle?.vehicle_type || "").toLowerCase();
                if (!kind) return true;
                if (wantedType === "x") return kind === "x" || kind === "taxi";
                return kind === wantedType;
              });

              const nearestForThisType = availableForThisType[0] || null;

              const optionFare = estimate
                ? estimate.fare * (item.multiplier / selectedRide.multiplier)
                : null;

              return (
                <Pressable
                  key={item.value}
                  onPress={() => setVehicleType(item.value)}
                  style={[styles.rideRow, active && styles.rideRowActive]}
                >
                  <Text style={styles.rideIcon}>{item.icon}</Text>

                  <View style={styles.rideInfo}>
                    <Text style={styles.rideName}>{item.label}</Text>
                    <Text style={styles.rideSub}>
                      {nearestForThisType
                        ? `${item.sub} • ${etaFromKm(nearestForThisType.distanceKm)}`
                        : `${item.sub} • Not available`}
                    </Text>
                  </View>

                  <View style={styles.ridePriceBox}>
                    <Text style={styles.availabilityText}>
                      {nearestForThisType ? "Available" : "Offline"}
                    </Text>

                    <Text style={styles.ridePrice}>
                      {optionFare && estimate
                        ? money(optionFare, estimate.currency)
                        : calculatingFare
                          ? "..."
                          : "--"}
                    </Text>
                  </View>
                </Pressable>
              );
            })}

            <View style={styles.paymentRow}>
              <Pressable
                onPress={() => setPaymentMethod("cash")}
                style={[
                  styles.paymentButton,
                  paymentMethod === "cash" && styles.paymentButtonActive,
                ]}
              >
                <Text
                  style={[
                    styles.paymentText,
                    paymentMethod === "cash" && styles.paymentTextActive,
                  ]}
                >
                  Cash
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setPaymentMethod("card")}
                style={[
                  styles.paymentButton,
                  paymentMethod === "card" && styles.paymentButtonActive,
                ]}
              >
                <Text
                  style={[
                    styles.paymentText,
                    paymentMethod === "card" && styles.paymentTextActive,
                  ]}
                >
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

            <Pressable
              onPress={submitRideRequest}
              disabled={saving}
              style={[styles.submitButton, saving && { opacity: 0.6 }]}
            >
              <Text style={styles.submitText}>
                {saving
                  ? "Requesting..."
                  : `Choose ${selectedRide.label} • ${
                      estimate ? money(estimate.fare, estimate.currency) : "Estimate"
                    }`}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: "#f7fbff" },
  mapWrap: { flex: 1, backgroundColor: "#dbeafe" },
  map: { flex: 1 },

  topBar: {
    position: "absolute",
    top: 12,
    left: 14,
    right: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },

  backText: {
    color: "#111827",
    fontSize: 30,
    fontWeight: "400",
    marginTop: -4,
  },

  statusPill: {
    backgroundColor: "#111827",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },

  statusPillText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },

  pickupPin: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#16a34a",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },

  dropoffPin: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#dc2626",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },

  pinText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },

  driverPopup: {
    position: "absolute",
    left: 16,
    right: 16,
    top: 70,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: "#d7e6fd",
  },

  driverPopupClose: {
    position: "absolute",
    right: 12,
    top: 8,
  },

  driverPopupCloseText: {
    color: "#64748b",
    fontSize: 22,
    fontWeight: "900",
  },

  driverPopupTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginRight: 30,
  },

  driverPopupSub: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 4,
  },

  driverPopupEta: {
    alignSelf: "flex-start",
    marginTop: 8,
    backgroundColor: "#111827",
    color: "#ffffff",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: "900",
  },

  bottomSheet: {
    maxHeight: "58%",
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: Platform.OS === "ios" ? 24 : 18,
  },

  sheetTitle: {
    color: "#111827",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 12,
  },

  inputCard: {
    backgroundColor: "#f6f9ff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#d7e6fd",
    padding: 12,
    marginBottom: 8,
  },

  countryText: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 8,
  },

  inputLabel: {
    color: "#3556a8",
    fontSize: 10,
    fontWeight: "900",
    textTransform: "uppercase",
  },

  input: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "700",
    paddingVertical: 5,
  },

  inputLine: {
    height: 1,
    backgroundColor: "#d7e6fd",
    marginVertical: 6,
  },

  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },

  smallButton: {
    backgroundColor: "#e0edff",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },

  smallButtonText: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
  },

  rideRow: {
    minHeight: 72,
    borderRadius: 18,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    backgroundColor: "#ffffff",
  },

  rideRowActive: {
    borderColor: "#111827",
    backgroundColor: "#f8fafc",
  },

  rideIcon: {
    width: 42,
    fontSize: 25,
  },

  rideInfo: { flex: 1 },

  rideName: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "900",
  },

  rideSub: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 3,
  },

  ridePriceBox: {
    alignItems: "flex-end",
  },

  availabilityText: {
    color: "#16a34a",
    fontSize: 10,
    fontWeight: "900",
    marginBottom: 3,
  },

  ridePrice: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "900",
  },

  paymentRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
    marginBottom: 10,
  },

  paymentButton: {
    flex: 1,
    minHeight: 42,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d7e6fd",
    backgroundColor: "#f6f9ff",
    alignItems: "center",
    justifyContent: "center",
  },

  paymentButtonActive: {
    backgroundColor: "#111827",
    borderColor: "#111827",
  },

  paymentText: {
    color: "#3556a8",
    fontSize: 13,
    fontWeight: "900",
  },

  paymentTextActive: {
    color: "#ffffff",
  },

  noteInput: {
    minHeight: 46,
    borderRadius: 16,
    backgroundColor: "#f6f9ff",
    borderWidth: 1,
    borderColor: "#d7e6fd",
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
  },

  submitText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },

  driverCarMarker: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
  },

  driverCarImage: {
    width: 46,
    height: 46,
  },
});