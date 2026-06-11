// app/company-stack/transport/provider-dashboard.tsx
// BERRIES PROVIDER DASHBOARD
// Driver map stays alive. Incoming requests open as floating popup cards.
// request-preview/[requestId] is no longer used from this file.

import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Location from "expo-location";
import { SafeAreaView } from "react-native-safe-area-context";

import TransportLiveMap, {
  TransportLiveMapRef,
  TransportMapPoint,
} from "../../../src/components/transport/TransportLiveMapCore";

import { supabase } from "../../../src/lib/supabase";
import {
  logOnline,
  logOffline,
  logSlowNetwork,
  measureSupabaseLatency,
} from "../../../src/BerriesMap/BerriesNetworkHealth";

const BUCKET = "transport-verifications";
const NEARBY_REQUEST_RADIUS_KM = 25;

type Point = TransportMapPoint;
type TabKey = "profile" | "vehicle" | "wallet" | "requests" | "history";

type ProviderProfile = {
  id: string;
  user_id?: string | null;
  driver_verification_id?: string | null;
  provider_type?: string | null;
  full_name?: string | null;
  phone?: string | null;
  service_area?: string | null;
  is_available?: boolean | null;
  verification_status?: string | null;
  can_receive_jobs?: boolean | null;
};

type DriverVerificationRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  selfie_url?: string | null;
  id_document_url?: string | null;
  driver_license_url?: string | null;
  driver_license_expiry?: string | null;
  verification_status?: string | null;
};

type VehicleRow = {
  id: string;
  provider_id?: string | null;
  vehicle_type?: string | null;
  service_type?: string | null;
  make?: string | null;
  model?: string | null;
  color?: string | null;
  plate_number?: string | null;
  seats?: number | null;
  is_active?: boolean | null;
  vehicle_verification_status?: string | null;
  vehicle_front_photo_url?: string | null;
  vehicle_back_photo_url?: string | null;
  vehicle_left_photo_url?: string | null;
  vehicle_right_photo_url?: string | null;
  vehicle_interior_photo_url?: string | null;
  license_disk_photo_url?: string | null;
};

type RequestRow = {
  id: string;
  request_type: string;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  pickup_lat?: number | null;
  pickup_lng?: number | null;
  dropoff_latitude?: number | null;
  dropoff_longitude?: number | null;
  dropoff_lat?: number | null;
  dropoff_lng?: number | null;
  requested_vehicle_type?: string | null;
  estimated_fare?: number | null;
  estimated_currency?: string | null;
  currency?: string | null;
  breakdown_type?: string | null;
  note?: string | null;
  status?: string | null;
  provider_id?: string | null;
  accepted_provider_id?: string | null;
  accepted_vehicle_id?: string | null;
  vehicle_id?: string | null;
  accepted_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  distance_km?: number | null;
};

type SignedUrlMap = Record<string, string>;

const DEFAULT_POINT: Point = { latitude: 24.1477, longitude: 120.6736 };

function getPoint(lat?: number | null, lng?: number | null): Point | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { latitude: lat, longitude: lng };
}

function getPickupPoint(request?: RequestRow | null) {
  return (
    getPoint(request?.pickup_latitude, request?.pickup_longitude) ||
    getPoint(request?.pickup_lat, request?.pickup_lng)
  );
}

function getDropoffPoint(request?: RequestRow | null) {
  return (
    getPoint(request?.dropoff_latitude, request?.dropoff_longitude) ||
    getPoint(request?.dropoff_lat, request?.dropoff_lng)
  );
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
  if (km === null || km === undefined || !Number.isFinite(km)) return "";

  const minutes = Math.max(1, Math.round((km / 30) * 60));
  if (minutes < 60) return `${minutes} min away`;

  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} hr ${rest} min away` : `${hours} hr away`;
}

function money(value?: number | null, currency?: string | null) {
  if (!value) return "Fare not calculated";
  if (currency === "TWD" || currency === "NT$") return `NT$${Number(value).toFixed(0)}`;
  if (currency === "ZAR") return `R${Number(value).toFixed(0)}`;
  return `${currency || ""} ${Number(value).toFixed(0)}`.trim();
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

  if (finalPath.startsWith(`${BUCKET}/`)) {
    finalPath = finalPath.replace(`${BUCKET}/`, "");
  }

  return decodeURIComponent(finalPath);
}

async function getSignedUrl(path?: string | null) {
  const finalPath = cleanPath(path);
  if (!finalPath) return "";

  if (finalPath.startsWith("http://") || finalPath.startsWith("https://")) {
    return finalPath;
  }

  const { data, error } = await supabase.storage
    .from(BUCKET)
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

function formatDate(value?: string | null) {
  if (!value) return "";

  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";

  return d.toLocaleString([], {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getVerificationColor(status?: string | null) {
  if (status === "approved") return "rgba(220,252,231,0.78)";
  if (status === "rejected" || status === "suspended") return "rgba(254,226,226,0.78)";
  return "rgba(254,243,199,0.78)";
}

function getVerificationTextColor(status?: string | null) {
  if (status === "approved") return "#166534";
  if (status === "rejected" || status === "suspended") return "#991b1b";
  return "#92400e";
}

function getInitials(name?: string | null) {
  if (!name) return "D";
  return name.trim().slice(0, 1).toUpperCase();
}

function tabTitle(tab: TabKey) {
  if (tab === "profile") return "Profile";
  if (tab === "vehicle") return "Vehicle";
  if (tab === "wallet") return "Wallet";
  if (tab === "requests") return "Requests";
  return "History";
}

async function getCurrentDriverPoint(): Promise<{
  point: Point;
  heading: number | null;
  speed: number | null;
  accuracy: number | null;
}> {
  const permission = await Location.requestForegroundPermissionsAsync();

  if (!permission.granted) {
    throw new Error("Please allow location access so Berries can show your live car location.");
  }

  const current = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.BestForNavigation,
  });

  return {
    point: {
      latitude: current.coords.latitude,
      longitude: current.coords.longitude,
    },
    heading: current.coords.heading ?? null,
    speed: current.coords.speed ?? null,
    accuracy: current.coords.accuracy ?? null,
  };
}

async function saveProviderLiveLocation(
  providerId: string,
  point: Point,
  heading?: number | null,
  speed?: number | null,
  accuracy?: number | null
) {
  const payload = {
    provider_id: providerId,
    request_id: null,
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
    .is("request_id", null)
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

function vehicleMatchesRequest(
  vehicle: VehicleRow | null | undefined,
  requestedType?: string | null,
  requestType?: string | null,
  breakdownType?: string | null
) {
  const wanted = String(requestedType || "x").toLowerCase();
  const kind = String(vehicle?.vehicle_type || "").toLowerCase();
  const service = String(vehicle?.service_type || "").toLowerCase();
  const safeRequestType = String(requestType || "").toLowerCase();
  const safeBreakdownType = String(breakdownType || "").toLowerCase();

  if (safeRequestType === "breakdown") {
    if (safeBreakdownType === "towing") return service === "towing" || kind === "tow_truck";
    if (safeBreakdownType === "battery") return service === "battery" || service === "jumpstart";
    if (safeBreakdownType === "jumpstart") return service === "jumpstart" || service === "battery";
    if (safeBreakdownType === "tyre") return service === "tyre";
    if (safeBreakdownType === "fuel") return service === "fuel";
    if (safeBreakdownType === "mechanic") return service === "mechanic";
    return service === "breakdown" || service === "other";
  }

  if (!kind) return true;
  if (wanted === "taxi") return kind === "x" || kind === "taxi";
  if (wanted === "x") return kind === "x" || kind === "taxi";

  return kind === wanted;
}

export default function ProviderDashboardScreen() {
  const mapRef = useRef<TransportLiveMapRef | null>(null);
  const providerRef = useRef<ProviderProfile | null>(null);
  const locationWatcherRef = useRef<Location.LocationSubscription | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>("profile");
  const [loading, setLoading] = useState(true);
  const [savingAvailability, setSavingAvailability] = useState(false);
  const [acceptingRequest, setAcceptingRequest] = useState(false);

  const [provider, setProvider] = useState<ProviderProfile | null>(null);
  const [verification, setVerification] = useState<DriverVerificationRow | null>(null);
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [openRequests, setOpenRequests] = useState<RequestRow[]>([]);
  const [historyRequests, setHistoryRequests] = useState<RequestRow[]>([]);
  const [signedUrls, setSignedUrls] = useState<SignedUrlMap>({});
  const [driverPoint, setDriverPoint] = useState<Point | null>(null);
  const [driverHeading, setDriverHeading] = useState(0);
  const [selectedRequest, setSelectedRequest] = useState<RequestRow | null>(null);

  useEffect(() => {
    providerRef.current = provider;
  }, [provider]);

  const verified =
    provider?.verification_status === "approved" &&
    provider?.can_receive_jobs === true;

  const activeVehicle = useMemo(() => {
    return vehicles.find((item) => item.is_active) || vehicles[0] || null;
  }, [vehicles]);

  const walletAmount = useMemo(() => {
    const completed = historyRequests.filter((item) =>
      String(item.status || "").toLowerCase().includes("complete")
    ).length;

    return completed * 0;
  }, [historyRequests]);

  const requestCars = useMemo(() => {
    if (!driverPoint || !provider) return [];

    return [
      {
        id: provider.id,
        point: driverPoint,
        heading: driverHeading,
        title: provider.full_name || "You",
        description: provider.is_available ? "Online" : "Offline",
        etaText: provider.is_available ? "Online" : "Offline",
        active: true,
      },
    ];
  }, [driverPoint, driverHeading, provider]);

  const selectedPickupPoint = useMemo(() => getPickupPoint(selectedRequest), [selectedRequest]);
  const selectedDropoffPoint = useMemo(() => getDropoffPoint(selectedRequest), [selectedRequest]);

  const selectedDriverToPickupRoute = useMemo(() => {
    if (!driverPoint || !selectedPickupPoint) return [];
    return [driverPoint, selectedPickupPoint];
  }, [driverPoint, selectedPickupPoint]);

  const selectedPickupToDropoffRoute = useMemo(() => {
    if (!selectedPickupPoint || !selectedDropoffPoint) return [];
    return [selectedPickupPoint, selectedDropoffPoint];
  }, [selectedPickupPoint, selectedDropoffPoint]);

  const stopLiveLocationWatch = useCallback(() => {
    if (locationWatcherRef.current) {
      locationWatcherRef.current.remove();
      locationWatcherRef.current = null;
    }
  }, []);

  const startLiveLocationWatch = useCallback(
    async (providerId: string) => {
      stopLiveLocationWatch();

      const first = await getCurrentDriverPoint();

      setDriverPoint(first.point);
      setDriverHeading(first.heading || 0);

      await saveProviderLiveLocation(
        providerId,
        first.point,
        first.heading,
        first.speed,
        first.accuracy
      );

      mapRef.current?.focusPoint(first.point, 16);

      const watcher = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 2500,
          distanceInterval: 5,
        },
        async (location) => {
          try {
            const currentProvider = providerRef.current;
            if (!currentProvider?.id || !currentProvider.is_available) return;

            const nextPoint: Point = {
              latitude: location.coords.latitude,
              longitude: location.coords.longitude,
            };

            const heading = location.coords.heading ?? 0;

            setDriverPoint(nextPoint);
            setDriverHeading(heading);

            await saveProviderLiveLocation(
              currentProvider.id,
              nextPoint,
              heading,
              location.coords.speed,
              location.coords.accuracy
            );
          } catch (error) {
            console.log("LIVE LOCATION SAVE ERROR", error);
          }
        }
      );

      locationWatcherRef.current = watcher;
    },
    [stopLiveLocationWatch]
  );

  const loadNearbyOpenRequests = useCallback(
    async (currentProvider: ProviderProfile, currentVehicles: VehicleRow[]) => {
      if (!currentProvider.is_available) {
        setOpenRequests([]);
        return;
      }

      let point = driverPoint;

      if (!point) {
        const current = await getCurrentDriverPoint();

        point = current.point;
        setDriverPoint(point);
        setDriverHeading(current.heading || 0);

        await saveProviderLiveLocation(
          currentProvider.id,
          current.point,
          current.heading,
          current.speed,
          current.accuracy
        );
      }

      const { data: requestRows, error: requestError } = await supabase
        .from("transport_requests")
        .select("*")
        .eq("status", "open")
        .order("created_at", { ascending: false })
        .limit(100);

      if (requestError) throw requestError;

      const safeVehicle =
        currentVehicles.find((item) => item.is_active) ||
        currentVehicles[0] ||
        null;

      const nearby = ((requestRows as RequestRow[]) || [])
        .map((request) => {
          const pickup = getPickupPoint(request);
          if (!pickup || !point) return null;

          const allowed = vehicleMatchesRequest(
            safeVehicle,
            request.requested_vehicle_type,
            request.request_type,
            request.breakdown_type
          );

          if (!allowed) return null;

          const km = distanceKm(point, pickup);
          if (km > NEARBY_REQUEST_RADIUS_KM) return null;

          return { ...request, distance_km: km };
        })
        .filter(Boolean) as RequestRow[];

      nearby.sort((a, b) => (a.distance_km || 999999) - (b.distance_km || 999999));
      setOpenRequests(nearby);
    },
    [driverPoint]
  );

  useEffect(() => {
    return () => stopLiveLocationWatch();
  }, [stopLiveLocationWatch]);

  const loadVehicleImages = useCallback(async (vehicleList: VehicleRow[]) => {
    const paths = Array.from(
      new Set(vehicleList.map(vehiclePhotoPath).map(cleanPath).filter(Boolean))
    );

    const nextUrls: SignedUrlMap = {};

    await Promise.all(
      paths.map(async (path) => {
        const url = await getSignedUrl(path);
        if (url) nextUrls[path] = url;
      })
    );

    setSignedUrls((prev) => ({ ...prev, ...nextUrls }));
  }, []);

  const loadVerificationImages = useCallback(async (verificationRow: DriverVerificationRow | null) => {
    const paths = [
      verificationRow?.selfie_url,
      verificationRow?.id_document_url,
      verificationRow?.driver_license_url,
    ]
      .map(cleanPath)
      .filter(Boolean);

    const nextUrls: SignedUrlMap = {};

    await Promise.all(
      paths.map(async (path) => {
        const url = await getSignedUrl(path);
        if (url) nextUrls[path] = url;
      })
    );

    setSignedUrls((prev) => ({ ...prev, ...nextUrls }));
  }, []);

  const loadHistory = useCallback(async (providerId: string) => {
    const { data } = await supabase
      .from("transport_requests")
      .select("*")
      .or(`provider_id.eq.${providerId},accepted_provider_id.eq.${providerId}`)
      .order("created_at", { ascending: false })
      .limit(50);

    setHistoryRequests((data as RequestRow[]) || []);
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const network = await measureSupabaseLatency();

      if (!network.ok) {
        await logOffline({ userId: user.id, lastError: network.error });
      } else if (network.latencyMs > 1200) {
        await logSlowNetwork({ userId: user.id, latencyMs: network.latencyMs });
      } else {
        await logOnline({ userId: user.id, latencyMs: network.latencyMs });
      }

      const { data: providerRow, error: providerError } = await supabase
        .from("transport_provider_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (providerError) throw providerError;

      if (!providerRow) {
        setProvider(null);
        setLoading(false);
        return;
      }

      const safeProvider = providerRow as ProviderProfile;

      setProvider(safeProvider);
      providerRef.current = safeProvider;

      const { data: verificationRow } = await supabase
        .from("transport_driver_verifications")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      const safeVerification = (verificationRow as DriverVerificationRow) || null;
      setVerification(safeVerification);

      const { data: vehicleRows } = await supabase
        .from("transport_vehicles")
        .select("*")
        .eq("provider_id", safeProvider.id)
        .order("created_at", { ascending: false });

      const vehicleList = (vehicleRows as VehicleRow[]) || [];
      setVehicles(vehicleList);

      await Promise.all([
        loadVehicleImages(vehicleList),
        loadVerificationImages(safeVerification),
        loadHistory(safeProvider.id),
      ]);

      if (
        safeProvider.verification_status === "approved" &&
        safeProvider.can_receive_jobs === true &&
        safeProvider.is_available === true
      ) {
        setTimeout(() => {
          startLiveLocationWatch(safeProvider.id).catch(console.log);
          loadNearbyOpenRequests(safeProvider, vehicleList).catch(console.log);
        }, 300);
      }

      setLoading(false);
    } catch (error: any) {
      setLoading(false);
      Alert.alert("Dashboard error", error?.message || "Could not load provider dashboard.");
    }
  }, [
    loadHistory,
    loadNearbyOpenRequests,
    loadVehicleImages,
    loadVerificationImages,
    startLiveLocationWatch,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!provider?.id) return;

    const requestsChannel = supabase
      .channel(`provider-requests-${provider.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "transport_requests",
        },
        async () => {
          try {
            if (!providerRef.current) return;
            await loadNearbyOpenRequests(providerRef.current, vehicles);
            await loadHistory(providerRef.current.id);
          } catch (error) {
            console.log(error);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(requestsChannel);
    };
  }, [provider?.id, vehicles, loadNearbyOpenRequests, loadHistory]);

  function imageUrl(path?: string | null) {
    const finalPath = cleanPath(path);
    return signedUrls[finalPath] || "";
  }

  function openTrip(requestId: string) {
    router.push(`/company-stack/transport/trip/${requestId}`);
  }

  function onRequestPressed(request: RequestRow) {
    setSelectedRequest(request);

    const pickup = getPickupPoint(request);
    const dropoff = getDropoffPoint(request);

    if (pickup && dropoff) {
      mapRef.current?.focusRoute(pickup, dropoff);
    } else if (pickup) {
      mapRef.current?.focusPoint(pickup, 16);
    }
  }

  async function acceptRequest(request: RequestRow) {
    try {
      if (!provider) return;

      const vehicleId = activeVehicle?.id || request.accepted_vehicle_id || null;

      const { error } = await supabase
        .from("transport_requests")
        .update({
          status: "accepted",
          provider_id: provider.id,
          accepted_provider_id: provider.id,
          accepted_vehicle_id: vehicleId,
          vehicle_id: vehicleId,
          accepted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", request.id)
        .eq("status", "open");

      if (error) throw error;

      setSelectedRequest(null);
      router.push(`/company-stack/transport/trip/${request.id}`);
    } catch (error: any) {
      Alert.alert("Accept failed", error?.message || "Could not accept request.");
    }
  }

  async function toggleAvailability() {
    try {
      if (!provider) return;

      if (!verified) {
        Alert.alert(
          "Verification Required",
          "Your driver account must be approved before going online."
        );
        return;
      }

      setSavingAvailability(true);

      const nextValue = !provider.is_available;

      if (nextValue) {
        const current = await getCurrentDriverPoint();

        setDriverPoint(current.point);
        setDriverHeading(current.heading || 0);

        await saveProviderLiveLocation(
          provider.id,
          current.point,
          current.heading,
          current.speed,
          current.accuracy
        );
      } else {
        stopLiveLocationWatch();
        setOpenRequests([]);
        setSelectedRequest(null);
      }

      const { error } = await supabase
        .from("transport_provider_profiles")
        .update({
          is_available: nextValue,
          updated_at: new Date().toISOString(),
        })
        .eq("id", provider.id);

      if (error) throw error;

      const nextProvider = { ...provider, is_available: nextValue };

      setProvider(nextProvider);
      providerRef.current = nextProvider;

      if (nextValue) {
        await startLiveLocationWatch(provider.id);
        await loadNearbyOpenRequests(nextProvider, vehicles);
        setActiveTab("requests");
      }
    } catch (error: any) {
      Alert.alert("Update failed", error?.message || "Could not update availability.");
    } finally {
      setSavingAvailability(false);
    }
  }

  function renderSmallImage(title: string, uri?: string) {
    return (
      <View style={styles.smallPhotoCard}>
        <Text style={styles.smallPhotoTitle}>{title}</Text>

        {uri ? (
          <Image source={{ uri }} style={styles.smallPhoto} />
        ) : (
          <View style={styles.emptyPhoto}>
            <Text style={styles.emptyPhotoText}>No image</Text>
          </View>
        )}
      </View>
    );
  }

  function renderVehicle(vehicle: VehicleRow) {
    const frontUrl = imageUrl(vehicle.vehicle_front_photo_url);

    return (
      <View key={vehicle.id} style={styles.vehicleCard}>
        {frontUrl ? (
          <Image source={{ uri: frontUrl }} style={styles.vehicleImage} />
        ) : (
          <View style={styles.vehicleImageEmpty}>
            <Text style={styles.emptyPhotoText}>No vehicle photo</Text>
          </View>
        )}

        <Text style={styles.title}>
          {vehicle.make || "Vehicle"} {vehicle.model || ""}
        </Text>

        <Text style={styles.sub}>
          {vehicle.color || "Color"} • {vehicle.plate_number || "No plate"}
        </Text>

        <Text style={styles.sub}>
          {vehicle.vehicle_type || "vehicle"} • {vehicle.service_type || "ride"}
        </Text>

        <Text style={styles.sub}>
          Approval: {vehicle.vehicle_verification_status || "pending"}
        </Text>

        <View style={styles.photoGrid}>
          {renderSmallImage("Front", imageUrl(vehicle.vehicle_front_photo_url))}
          {renderSmallImage("Back", imageUrl(vehicle.vehicle_back_photo_url))}
          {renderSmallImage("Left", imageUrl(vehicle.vehicle_left_photo_url))}
          {renderSmallImage("Right", imageUrl(vehicle.vehicle_right_photo_url))}
          {renderSmallImage("Interior", imageUrl(vehicle.vehicle_interior_photo_url))}
          {renderSmallImage("License disk", imageUrl(vehicle.license_disk_photo_url))}
        </View>
      </View>
    );
  }

  function renderRequestCard(request: RequestRow, mode: "request" | "history") {
    return (
      <View key={request.id} style={styles.requestCard}>
        <View style={styles.requestTopRow}>
          <Text style={styles.icon}>{request.request_type === "ride" ? "🚕" : "🛠️"}</Text>

          <View style={styles.textWrap}>
            <Text style={styles.title}>
              {request.request_type === "ride"
                ? "Ride request"
                : `${request.breakdown_type || "Breakdown"} help`}
            </Text>

            <Text style={styles.sub} numberOfLines={2}>
              {request.pickup_address || "No pickup address"}
              {request.dropoff_address ? ` → ${request.dropoff_address}` : ""}
            </Text>

            <Text style={styles.sub}>
              {request.distance_km !== null && request.distance_km !== undefined
                ? `${request.distance_km.toFixed(1)} km away • ${etaFromKm(request.distance_km)}`
                : "Distance not available"}
            </Text>

            <Text style={styles.sub}>
              Fare: {money(request.estimated_fare, request.estimated_currency || request.currency)}
            </Text>

            {!!request.note ? (
              <Text style={styles.sub} numberOfLines={2}>
                Note: {request.note}
              </Text>
            ) : null}

            <Text style={styles.timeText}>
              {mode === "history" ? request.status || "done" : formatDate(request.created_at)}
            </Text>
          </View>
        </View>

        {mode === "request" ? (
          <View style={styles.actionRow}>
            <Pressable onPress={() => onRequestPressed(request)} style={styles.sendButton}>
              <Text style={styles.sendButtonText}>Open Request</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={() => openTrip(request.id)} style={styles.historyButton}>
            <Text style={styles.historyButtonText}>Open Trip</Text>
          </Pressable>
        )}
      </View>
    );
  }

  function renderProfileTab() {
    return (
      <View>
        <View style={styles.mapSection}>
          <TransportLiveMap
            ref={mapRef}
            styleMode="original"
            initialPoint={driverPoint || DEFAULT_POINT}
            pickupPoint={selectedPickupPoint}
            dropoffPoint={selectedDropoffPoint}
            cars={requestCars}
            driverToPickupRoute={selectedDriverToPickupRoute}
            pickupToDropoffRoute={selectedPickupToDropoffRoute}
            showUserLocation
          />
        </View>

        <Text style={styles.sectionTitle}>Your status</Text>

        <View
          style={[
            styles.statusBox,
            { backgroundColor: getVerificationColor(provider?.verification_status) },
          ]}
        >
          <Text
            style={[
              styles.statusTitle,
              { color: getVerificationTextColor(provider?.verification_status) },
            ]}
          >
            Verification: {(provider?.verification_status || "pending").toUpperCase()}
          </Text>

          <Text style={styles.statusSub}>
            {verified
              ? "Approved. You can go online and receive jobs."
              : "Berries must approve your documents before you receive jobs."}
          </Text>
        </View>

        <Pressable
          onPress={toggleAvailability}
          disabled={savingAvailability}
          style={styles.rowCard}
        >
          <Text style={styles.icon}>{provider?.is_available ? "🟢" : "⚪️"}</Text>

          <View style={styles.textWrap}>
            <Text style={styles.title}>{provider?.is_available ? "Available" : "Not available"}</Text>
            <Text style={styles.sub}>
              {verified ? "Tap to change online status" : "Approval required before going online"}
            </Text>
          </View>

          <Text style={styles.arrow}>›</Text>
        </Pressable>

        <Pressable
          style={styles.rowCard}
          onPress={() => router.push("/company-stack/transport/provider-update-verification")}
        >
          <Text style={styles.icon}>🪪</Text>
          <View style={styles.textWrap}>
            <Text style={styles.title}>Update verification</Text>
            <Text style={styles.sub}>Update documents without registering again</Text>
          </View>
          <Text style={styles.arrow}>›</Text>
        </Pressable>

        <Text style={styles.sectionTitle}>Documents</Text>

        <View style={styles.photoGrid}>
          {renderSmallImage("Selfie", imageUrl(verification?.selfie_url))}
          {renderSmallImage("ID / Passport", imageUrl(verification?.id_document_url))}
          {renderSmallImage("Driver license", imageUrl(verification?.driver_license_url))}
        </View>
      </View>
    );
  }

  function renderVehicleTab() {
    return (
      <View>
        <View style={styles.tabHeaderRow}>
          <Text style={styles.sectionTitleNoMargin}>Vehicles</Text>

          <Pressable
            onPress={() => router.push("/company-stack/transport/provider-update-verification")}
            style={styles.smallBlueButton}
          >
            <Text style={styles.smallBlueButtonText}>Update</Text>
          </Pressable>
        </View>

        {vehicles.length > 0 ? (
          vehicles.map(renderVehicle)
        ) : (
          <Text style={styles.emptyText}>No vehicle found.</Text>
        )}
      </View>
    );
  }

  function renderWalletTab() {
    return (
      <View>
        <View style={styles.walletCard}>
          <Text style={styles.walletLabel}>Balance</Text>
          <Text style={styles.walletAmount}>USD {walletAmount.toFixed(0)}</Text>
          <Text style={styles.walletSub}>Your driver wallet summary</Text>
        </View>

        <View style={styles.walletMiniRow}>
          <View style={styles.walletMiniCard}>
            <Text style={styles.walletMiniLabel}>Completed</Text>
            <Text style={styles.walletMiniValue}>{historyRequests.length}</Text>
          </View>

          <View style={styles.walletMiniCard}>
            <Text style={styles.walletMiniLabel}>Available</Text>
            <Text style={styles.walletMiniValue}>{provider?.is_available ? "On" : "Off"}</Text>
          </View>
        </View>

        <Text style={styles.emptyText}>
          Wallet payments will show here when driver payouts are connected.
        </Text>
      </View>
    );
  }

  function renderRequestsTab() {
    return (
      <View>
        <Text style={styles.sectionTitleNoMargin}>Nearby incoming requests</Text>

        {!verified ? (
          <Text style={styles.emptyText}>
            You will only see jobs after Berries approves your driver and vehicle verification.
          </Text>
        ) : !provider?.is_available ? (
          <Text style={styles.emptyText}>Go online to receive nearby transport requests.</Text>
        ) : openRequests.length === 0 ? (
          <Text style={styles.emptyText}>
            No nearby requests within {NEARBY_REQUEST_RADIUS_KM} km right now.
          </Text>
        ) : (
          openRequests.map((request) => renderRequestCard(request, "request"))
        )}
      </View>
    );
  }

  function renderHistoryTab() {
    return (
      <View>
        <Text style={styles.sectionTitleNoMargin}>History</Text>

        {historyRequests.length === 0 ? (
          <Text style={styles.emptyText}>No completed or accepted rides yet.</Text>
        ) : (
          historyRequests.map((request) => renderRequestCard(request, "history"))
        )}
      </View>
    );
  }

  function renderActiveTab() {
    if (activeTab === "profile") return renderProfileTab();
    if (activeTab === "vehicle") return renderVehicleTab();
    if (activeTab === "wallet") return renderWalletTab();
    if (activeTab === "requests") return renderRequestsTab();
    return renderHistoryTab();
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#3556a8" />
        <Text style={styles.loadingText}>Loading provider dashboard...</Text>
      </SafeAreaView>
    );
  }

  if (!provider) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={styles.backArrow}>‹</Text>
          </Pressable>

          <Text style={styles.headerTitle}>Provider Dashboard</Text>
          <Text style={styles.description}>You have not registered as a transport provider yet.</Text>

          <Pressable
            onPress={() => router.replace("/company-stack/transport/provider-register")}
            style={styles.submitButton}
          >
            <Text style={styles.submitText}>Register now</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircle1} />
      <View style={styles.bgCircle2} />
      <View style={styles.bgCircle3} />

      <View style={styles.fixedHeader}>
        {imageUrl(verification?.selfie_url) ? (
          <Image source={{ uri: imageUrl(verification?.selfie_url) }} style={styles.profileImage} />
        ) : (
          <View style={styles.profileFallback}>
            <Text style={styles.profileFallbackText}>{getInitials(provider.full_name)}</Text>
          </View>
        )}

        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{provider.full_name || "Provider"}</Text>
          <Text style={styles.description}>{verified ? "Approved driver" : "Waiting for approval"}</Text>
        </View>

        <View style={styles.statusPill}>
          <Text style={styles.statusPillText}>{provider.is_available ? "Online" : "Offline"}</Text>
        </View>
      </View>

      <View style={styles.screenTitleBox}>
        <Text style={styles.screenTitle}>{tabTitle(activeTab)}</Text>
      </View>

      <ScrollView contentContainerStyle={styles.tabContent} showsVerticalScrollIndicator={false}>
        {renderActiveTab()}
      </ScrollView>

      {selectedRequest ? (
        <View style={styles.requestPopup}>
          <Pressable
            onPress={() => setSelectedRequest(null)}
            style={styles.requestPopupClose}
          >
            <Text style={styles.requestPopupCloseText}>×</Text>
          </Pressable>

          <Text style={styles.requestPopupTitle}>
            {selectedRequest.request_type === "ride"
              ? "Ride request"
              : `${selectedRequest.breakdown_type || "Breakdown"} help`}
          </Text>

          <Text style={styles.requestPopupSub} numberOfLines={2}>
            From: {selectedRequest.pickup_address || "Pickup"}
          </Text>

          <Text style={styles.requestPopupSub} numberOfLines={2}>
            To: {selectedRequest.dropoff_address || "Destination"}
          </Text>

          <Text style={styles.requestPopupFare}>
            {money(
              selectedRequest.estimated_fare,
              selectedRequest.estimated_currency || selectedRequest.currency
            )}
          </Text>

          {!!selectedRequest.note ? (
            <Text style={styles.requestPopupNote} numberOfLines={2}>
              Note: {selectedRequest.note}
            </Text>
          ) : null}

          <View style={styles.requestPopupActions}>
            <Pressable
              onPress={() => setSelectedRequest(null)}
              style={styles.popupExitButton}
            >
              <Text style={styles.popupExitText}>Close</Text>
            </Pressable>

            <Pressable
              disabled={acceptingRequest}
              onPress={async () => {
                setAcceptingRequest(true);
                await acceptRequest(selectedRequest);
                setAcceptingRequest(false);
              }}
              style={[styles.popupAcceptButton, acceptingRequest && { opacity: 0.6 }]}
            >
              <Text style={styles.popupAcceptText}>
                {acceptingRequest ? "Accepting..." : "Accept"}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.bottomTabs}>
        {[
          ["profile", "👤", "Profile"],
          ["vehicle", "🚗", "Vehicle"],
          ["wallet", "💰", "Wallet"],
          ["requests", "📥", "Request"],
          ["history", "🕘", "History"],
        ].map(([key, icon, label]) => {
          const active = activeTab === key;

          return (
            <Pressable
              key={key}
              onPress={() => setActiveTab(key as TabKey)}
              style={[styles.tabButton, active && styles.tabButtonActive]}
            >
              <Text style={styles.tabIcon}>{icon}</Text>
              <Text style={[styles.tabText, active && styles.tabTextActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f7fbff" },
  center: {
    flex: 1,
    backgroundColor: "#f7fbff",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: { marginTop: 10, color: "#64748b", fontWeight: "800" },

  bgCircle1: {
    position: "absolute",
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(191,219,254,0.25)",
    top: -70,
    right: -80,
  },
  bgCircle2: {
    position: "absolute",
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: "rgba(147,197,253,0.16)",
    bottom: 100,
    left: -80,
  },
  bgCircle3: {
    position: "absolute",
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: "rgba(191,219,254,0.20)",
    top: 330,
    right: -40,
  },

  container: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 42 },
  fixedHeader: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
  },
  screenTitleBox: { paddingHorizontal: 18, paddingBottom: 8 },
  screenTitle: {
    color: "#3556a8",
    fontSize: 13,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  tabContent: { paddingHorizontal: 18, paddingBottom: 96 },

  mapSection: {
    height: 260,
    marginBottom: 12,
    borderRadius: 26,
    overflow: "hidden",
    backgroundColor: "#dbeafe",
  },

  profileImage: {
    width: 62,
    height: 62,
    borderRadius: 31,
    marginRight: 12,
    backgroundColor: "#dbeafe",
  },
  profileFallback: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  profileFallbackText: { fontSize: 22, fontWeight: "900", color: "#3556a8" },
  backArrow: { fontSize: 22, color: "#1e293b", fontWeight: "400", marginRight: 12 },
  headerTitle: { fontSize: 16, fontWeight: "900", color: "#0f172a" },
  description: { color: "#64748b", fontSize: 12, lineHeight: 18 },
  statusPill: {
    backgroundColor: "#3556a8",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  statusPillText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },

  sectionTitle: {
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
    marginTop: 18,
    marginBottom: 8,
  },
  sectionTitleNoMargin: {
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
    marginBottom: 8,
  },
  statusBox: { padding: 12, borderRadius: 14, marginBottom: 12 },
  statusTitle: { fontWeight: "900", fontSize: 12 },
  statusSub: {
    marginTop: 4,
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    lineHeight: 16,
  },
  rowCard: {
    minHeight: 62,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.72)",
    borderRadius: 18,
    paddingHorizontal: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.25)",
  },
  icon: { width: 38, fontSize: 21 },
  textWrap: { flex: 1 },
  title: { color: "#111827", fontSize: 14, fontWeight: "900" },
  sub: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 2,
    lineHeight: 16,
  },
  arrow: { color: "#94a3b8", fontSize: 18 },

  photoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginTop: 8,
  },
  smallPhotoCard: { width: "48%", marginBottom: 10 },
  smallPhotoTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748b",
    marginBottom: 4,
  },
  smallPhoto: {
    width: "100%",
    height: 110,
    borderRadius: 14,
    backgroundColor: "#e2e8f0",
  },
  emptyPhoto: {
    width: "100%",
    height: 110,
    borderRadius: 14,
    backgroundColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyPhotoText: { fontSize: 11, color: "#64748b", fontWeight: "700" },

  tabHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  smallBlueButton: {
    backgroundColor: "#3556a8",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  smallBlueButtonText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },

  vehicleCard: {
    backgroundColor: "rgba(255,255,255,0.75)",
    borderRadius: 18,
    padding: 12,
    marginBottom: 12,
  },
  vehicleImage: {
    width: "100%",
    height: 220,
    borderRadius: 18,
    marginBottom: 10,
    backgroundColor: "#e2e8f0",
  },
  vehicleImageEmpty: {
    width: "100%",
    height: 220,
    borderRadius: 18,
    backgroundColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },

  walletCard: {
    borderRadius: 26,
    backgroundColor: "#3556a8",
    padding: 20,
    marginBottom: 12,
  },
  walletLabel: { color: "rgba(255,255,255,0.78)", fontSize: 12, fontWeight: "800" },
  walletAmount: {
    marginTop: 8,
    color: "#ffffff",
    fontSize: 32,
    fontWeight: "900",
  },
  walletSub: {
    marginTop: 8,
    color: "rgba(255,255,255,0.78)",
    fontSize: 12,
    fontWeight: "700",
  },
  walletMiniRow: { flexDirection: "row", gap: 10 },
  walletMiniCard: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.78)",
    padding: 14,
  },
  walletMiniLabel: { color: "#64748b", fontSize: 11, fontWeight: "900" },
  walletMiniValue: { marginTop: 5, color: "#0f172a", fontSize: 18, fontWeight: "900" },

  emptyText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    paddingVertical: 12,
    lineHeight: 18,
  },
  requestCard: {
    backgroundColor: "rgba(255,255,255,0.78)",
    borderRadius: 20,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.25)",
  },
  requestTopRow: { flexDirection: "row", alignItems: "flex-start" },
  timeText: { color: "#94a3b8", fontSize: 10, fontWeight: "700", marginTop: 3 },
  actionRow: { flexDirection: "row", gap: 10, marginTop: 8, paddingLeft: 38 },
  sendButton: {
    backgroundColor: "#3556a8",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  sendButtonText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
  historyButton: {
    marginTop: 10,
    alignSelf: "flex-start",
    backgroundColor: "#e0edff",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    marginLeft: 38,
  },
  historyButtonText: { color: "#3556a8", fontSize: 11, fontWeight: "900" },

  submitButton: {
    marginTop: 20,
    alignSelf: "flex-start",
    backgroundColor: "#3556a8",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
  },
  submitText: { color: "#ffffff", fontSize: 13, fontWeight: "900" },

  requestPopup: {
    position: "absolute",
    left: 14,
    right: 14,
    bottom: 84,
    borderRadius: 24,
    backgroundColor: "rgba(15,23,42,0.94)",
    padding: 16,
  },
  requestPopupClose: {
    position: "absolute",
    right: 14,
    top: 10,
  },
  requestPopupCloseText: {
    color: "#ffffff",
    fontSize: 24,
    fontWeight: "900",
  },
  requestPopupTitle: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
    marginRight: 34,
  },
  requestPopupSub: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 6,
  },
  requestPopupFare: {
    marginTop: 10,
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "900",
  },
  requestPopupNote: {
    marginTop: 8,
    color: "#fde68a",
    fontSize: 12,
    fontWeight: "800",
  },
  requestPopupActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },
  popupExitButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  popupExitText: { color: "#ffffff", fontWeight: "900" },
  popupAcceptButton: {
    flex: 1.4,
    minHeight: 46,
    borderRadius: 999,
    backgroundColor: "#2563eb",
    alignItems: "center",
    justifyContent: "center",
  },
  popupAcceptText: { color: "#ffffff", fontWeight: "900" },

  bottomTabs: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 8,
    minHeight: 64,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.96)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
  },
  tabButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: 18,
  },
  tabButtonActive: { backgroundColor: "#e0edff" },
  tabIcon: { fontSize: 17 },
  tabText: { marginTop: 2, color: "#64748b", fontSize: 9, fontWeight: "900" },
  tabTextActive: { color: "#3556a8" },
});