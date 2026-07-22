import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Location from "expo-location";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";

import useLiveLocation, { type BerriesService } from "../../hooks/use-live-location";
import { supabase } from "../../lib/supabase";
import ProviderServiceLocationPicker, { ProviderServiceCountry } from "./ProviderServiceLocationPicker";

const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const RED = "#ef4444";

type Point = { latitude: number; longitude: number };

type GenericServiceProps = {
  serviceType: BerriesService;
  title: string;
  providerTitle: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  color?: string;
};

type ProviderRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  service_area?: string | null;
  city?: string | null;
  country_code?: string | null;
  location_lat?: number | null;
  location_lng?: number | null;
  is_online?: boolean | null;
  is_available?: boolean | null;
  rating?: number | null;
  total_jobs?: number | null;
  hourly_rate?: number | null;
  service_radius_km?: number | null;
  verification_status?: string | null;
  bio?: string | null;
  accepted_payment_methods?: string[] | null;
  payment_timing_preferences?: string[] | null;
  preferred_payment_timing?: string | null;
  deposit_percent?: number | null;
  live_latitude?: number | null;
  live_longitude?: number | null;
  live_status?: string | null;
  live_updated_at?: string | null;
};

type JobRow = {
  id: string;
  registration_id: string;
  customer_id?: string | null;
  status?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  description?: string | null;
  urgency?: string | null;
  service_type?: string | null;
  country_code?: string | null;
  city?: string | null;
  agreed_price?: number | null;
  currency?: string | null;
  payment_method?: string | null;
  payment_timing?: string | null;
  payment_status?: string | null;
  deposit_percent?: number | null;
  deposit_amount?: number | null;
  amount_due?: number | null;
  payment_note?: string | null;
  completion_review_status?: string | null;
  customer_reviewed_at?: string | null;
  review_post_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type LiveProviderRow = {
  provider_id?: string | null;
  provider_name?: string | null;
  service_type?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  heading?: number | null;
  status?: string | null;
  is_online?: boolean | null;
  updated_at?: string | null;
  last_activity_at?: string | null;
};

type WorkPost = {
  id: string;
  title?: string | null;
  caption?: string | null;
  active?: boolean | null;
  created_at?: string | null;
};

const URGENCY_OPTIONS: Array<{
  value: "low" | "normal" | "urgent" | "emergency";
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  color: string;
}> = [
  { value: "low", label: "Low", icon: "clock-outline", color: GREEN },
  { value: "normal", label: "Normal", icon: "calendar-check-outline", color: "#f59e0b" },
  { value: "urgent", label: "Urgent", icon: "alert-circle-outline", color: "#f97316" },
  { value: "emergency", label: "Emergency", icon: "alert-octagon-outline", color: RED },
];

const PAYMENT_METHODS: Array<{
  value: string;
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
}> = [
  { value: "cash", label: "Cash", icon: "cash" },
  { value: "card", label: "Card", icon: "credit-card-outline" },
  { value: "wallet", label: "Wallet", icon: "wallet-outline" },
  { value: "bank_transfer", label: "Bank", icon: "bank-transfer" },
  { value: "mobile_money", label: "Mobile", icon: "cellphone" },
];

const PAYMENT_TIMING_OPTIONS: Array<{
  value: string;
  label: string;
  description: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
}> = [
  { value: "pay_after", label: "After work", description: "Pay when the service is finished.", icon: "clock-check-outline" },
  { value: "deposit", label: "Deposit", description: "Pay a deposit before work, then the balance after.", icon: "cash-clock" },
  { value: "pay_in_advance", label: "Before work", description: "Pay the full amount before the provider starts.", icon: "shield-check-outline" },
];

function serviceRoute(serviceType: string, suffix: string) {
  return `/company-stack/berries-services/${serviceType}/${suffix}`;
}

function clean(value?: string | null) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatMoney(value?: number | null) {
  const amount = Number(value || 0);
  if (!Number.isFinite(amount) || amount <= 0) return "";
  return `$${amount.toFixed(0)}/hr`;
}

function formatDate(value?: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return date.toLocaleString([], { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function pointFrom(lat?: number | null, lng?: number | null): Point | null {
  const latitude = Number(lat);
  const longitude = Number(lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (latitude === 0 && longitude === 0) return null;
  return { latitude, longitude };
}

function providerPoint(provider?: ProviderRow | null) {
  return pointFrom(
    provider?.live_latitude ?? provider?.location_lat,
    provider?.live_longitude ?? provider?.location_lng,
  );
}

function distanceKm(a: Point, b: Point) {
  const radius = 6371;
  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;
  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return radius * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function etaMinutes(km: number) {
  return Math.max(2, Math.round((km / 28) * 60));
}

function statusColor(status?: string | null, color = "#f59e0b") {
  const safe = String(status || "").toLowerCase();
  if (safe === "completed") return GREEN;
  if (safe === "cancelled" || safe === "rejected" || safe === "disputed") return RED;
  return color;
}

function normalizedList(value: unknown, fallback: string[]) {
  if (Array.isArray(value)) {
    const items = value.map((item) => String(item || "").trim().toLowerCase()).filter(Boolean);
    return items.length ? items : fallback;
  }
  if (typeof value === "string" && value.trim()) {
    const items = value.split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
    return items.length ? items : fallback;
  }
  return fallback;
}

function paymentMethodLabel(value?: string | null) {
  return PAYMENT_METHODS.find((item) => item.value === value)?.label || clean(value || "cash");
}

function paymentTimingLabel(value?: string | null) {
  return PAYMENT_TIMING_OPTIONS.find((item) => item.value === value)?.label || clean(value || "pay_after");
}

function paymentStatusLabel(value?: string | null) {
  return clean(value || "pending");
}

function nextStatus(status?: string | null) {
  const safe = String(status || "requested").toLowerCase();
  if (safe === "requested") return { value: "accepted", label: "Accept Job", icon: "check" };
  if (safe === "accepted") return { value: "en_route", label: "Start Route", icon: "map-marker-path" };
  if (safe === "en_route") return { value: "arrived", label: "Mark Arrived", icon: "map-marker-check-outline" };
  if (safe === "arrived") return { value: "in_progress", label: "Start Work", icon: "play" };
  if (safe === "in_progress") return { value: "completed", label: "Complete Job", icon: "check-circle-outline" };
  return null;
}

function useFitMap(mapRef: React.RefObject<MapView | null>, points: Array<Point | null>) {
  useEffect(() => {
    const cleanPoints = points.filter(Boolean) as Point[];
    if (!mapRef.current || !cleanPoints.length) return;
    const handle = setTimeout(() => {
      if (cleanPoints.length > 1) {
        mapRef.current?.fitToCoordinates(cleanPoints, {
          edgePadding: { top: 70, right: 44, bottom: 70, left: 44 },
          animated: true,
        });
      } else {
        mapRef.current?.animateToRegion(
          {
            latitude: cleanPoints[0].latitude,
            longitude: cleanPoints[0].longitude,
            latitudeDelta: 0.04,
            longitudeDelta: 0.04,
          },
          350,
        );
      }
    }, 250);
    return () => clearTimeout(handle);
  }, [mapRef, points]);
}

export function GenericServiceRequestScreen({
  serviceType,
  title,
  providerTitle,
  icon,
  color = "#f59e0b",
}: GenericServiceProps) {
  const mapRef = useRef<MapView | null>(null);
  const [countryCode, setCountryCode] = useState("");
  const [countryName, setCountryName] = useState("");
  const [city, setCity] = useState("");
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [selectedProviderId, setSelectedProviderId] = useState("");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [description, setDescription] = useState("");
  const [urgency, setUrgency] = useState<"low" | "normal" | "urgent" | "emergency">("normal");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [paymentTiming, setPaymentTiming] = useState("pay_after");
  const [loadingProviders, setLoadingProviders] = useState(false);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const selectedProvider = useMemo(
    () => providers.find((provider) => provider.id === selectedProviderId) || null,
    [providers, selectedProviderId],
  );
  const customerPoint = useMemo(() => pointFrom(latitude, longitude), [latitude, longitude]);
  const selectedProviderPoint = useMemo(() => providerPoint(selectedProvider), [selectedProvider]);
  const routeDistance = useMemo(() => {
    if (!customerPoint || !selectedProviderPoint) return null;
    return distanceKm(selectedProviderPoint, customerPoint);
  }, [customerPoint, selectedProviderPoint]);
  const initialPoint = customerPoint || selectedProviderPoint || { latitude: 24.1477, longitude: 120.6736 };
  const acceptedPaymentMethods = useMemo(
    () => normalizedList(selectedProvider?.accepted_payment_methods, ["cash", "card", "wallet", "bank_transfer", "mobile_money"]),
    [selectedProvider?.accepted_payment_methods],
  );
  const acceptedPaymentTimings = useMemo(
    () => normalizedList(selectedProvider?.payment_timing_preferences, ["pay_after", "deposit", "pay_in_advance"]),
    [selectedProvider?.payment_timing_preferences],
  );
  const depositPercent = Number(selectedProvider?.deposit_percent || 0);

  useFitMap(mapRef, [customerPoint, selectedProviderPoint]);

  const chooseCountry = useCallback((country: ProviderServiceCountry) => {
    setCountryCode(country.code);
    setCountryName(country.name);
    setProviders([]);
    setSelectedProviderId("");
  }, []);

  const loadProviders = useCallback(async () => {
    if (!countryCode || !city) {
      setProviders([]);
      setSelectedProviderId("");
      return;
    }

    try {
      setLoadingProviders(true);
      const { data, error } = await supabase
        .from("berries_provider_registrations")
        .select("*")
        .eq("service_type", serviceType)
        .eq("verification_status", "approved")
        .eq("country_code", countryCode)
        .eq("city", city)
        .order("is_online", { ascending: false })
        .order("rating", { ascending: false })
        .limit(80);

      if (error) throw error;

      const rows = (data || []) as ProviderRow[];
      const ids = rows.map((provider) => provider.id);
      let liveByProvider = new Map<string, LiveProviderRow>();
      if (ids.length) {
        const { data: liveRows } = await supabase
          .from("berries_global_live_monitor")
          .select("provider_id,latitude,longitude,status,is_online,updated_at")
          .eq("service_type", serviceType)
          .in("provider_id", ids);

        liveByProvider = new Map(
          ((liveRows || []) as LiveProviderRow[])
            .filter((row) => !!row.provider_id)
            .map((row) => [String(row.provider_id), row]),
        );
      }

      const mergedRows = rows.map((provider) => {
        const live = liveByProvider.get(provider.id);
        return {
          ...provider,
          is_online: live?.is_online ?? provider.is_online,
          live_latitude: live?.latitude ?? null,
          live_longitude: live?.longitude ?? null,
          live_status: live?.status ?? null,
          live_updated_at: live?.updated_at ?? null,
        };
      });
      setProviders(mergedRows);
      setSelectedProviderId((current) => (rows.some((provider) => provider.id === current) ? current : rows[0]?.id || ""));
    } catch (error: any) {
      Alert.alert(providerTitle, error?.message || `Could not load ${providerTitle.toLowerCase()} providers for this city.`);
    } finally {
      setLoadingProviders(false);
    }
  }, [city, countryCode, providerTitle, serviceType]);

  useEffect(() => {
    loadProviders();
  }, [loadProviders]);

  useEffect(() => {
    if (!selectedProvider) return;

    const methods = normalizedList(selectedProvider.accepted_payment_methods, ["cash", "card", "wallet", "bank_transfer", "mobile_money"]);
    const timings = normalizedList(selectedProvider.payment_timing_preferences, ["pay_after", "deposit", "pay_in_advance"]);
    const preferredTiming = String(selectedProvider.preferred_payment_timing || "pay_after").toLowerCase();

    setPaymentMethod((current) => (methods.includes(current) ? current : methods[0] || "cash"));
    setPaymentTiming((current) =>
      timings.includes(current) ? current : timings.includes(preferredTiming) ? preferredTiming : timings[0] || "pay_after",
    );
  }, [selectedProvider]);

  useEffect(() => {
    if (!countryCode || !city) return;
    const channel = supabase
      .channel(`${serviceType}-request-live-${countryCode}-${city}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_global_live_monitor", filter: `service_type=eq.${serviceType}` },
        (payload) => {
          if (payload.eventType === "DELETE") return;
          const row = payload.new as LiveProviderRow;
          if (!row?.provider_id) return;
          setProviders((current) =>
            current.map((provider) =>
              provider.id === row.provider_id
                ? {
                    ...provider,
                    is_online: row.is_online ?? provider.is_online,
                    live_latitude: row.latitude ?? provider.live_latitude,
                    live_longitude: row.longitude ?? provider.live_longitude,
                    live_status: row.status ?? provider.live_status,
                    live_updated_at: row.updated_at ?? provider.live_updated_at,
                  }
                : provider,
            ),
          );
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [city, countryCode, serviceType]);

  const setServicePoint = useCallback(async (point: Point) => {
    setLatitude(point.latitude);
    setLongitude(point.longitude);

    try {
      const places = await Location.reverseGeocodeAsync(point);
      const first = places?.[0];
      const nextAddress = first
        ? [first.name, first.street, first.district, first.city, first.region, first.country]
            .filter(Boolean)
            .join(", ")
        : "Selected map location";
      setAddress(nextAddress || "Selected map location");
    } catch {
      setAddress(`${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`);
    }
  }, []);

  const useCurrentLocation = useCallback(async () => {
    try {
      setLoadingLocation(true);
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Location needed", "Allow location access or type the service address.");
        return;
      }

      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      await setServicePoint({
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      });
    } catch (error: any) {
      Alert.alert("Location", error?.message || "Could not get your location.");
    } finally {
      setLoadingLocation(false);
    }
  }, [setServicePoint]);

  const geocodeAddress = useCallback(async () => {
    const text = address.trim();
    if (!text) return null;

    try {
      const results = await Location.geocodeAsync(text);
      const first = results?.[0];
      if (!first) return null;
      const point = { latitude: first.latitude, longitude: first.longitude };
      setLatitude(point.latitude);
      setLongitude(point.longitude);
      return point;
    } catch {
      return null;
    }
  }, [address]);

  const submitRequest = useCallback(async () => {
    if (!countryCode || !city) {
      Alert.alert("Service city needed", `Choose the country and city where you need ${providerTitle.toLowerCase()}.`);
      return;
    }
    if (!selectedProvider) {
      Alert.alert(`Choose ${providerTitle}`, `Select an approved ${providerTitle.toLowerCase()} provider in this city.`);
      return;
    }
    if (!address.trim()) {
      Alert.alert("Address needed", `Add the address where the ${providerTitle.toLowerCase()} service is needed.`);
      return;
    }

    try {
      setSubmitting(true);
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) {
        router.push("/auth/login" as any);
        return;
      }

      let lat = latitude;
      let lng = longitude;
      if (lat == null || lng == null) {
        const point = await geocodeAddress();
        lat = point?.latitude ?? null;
        lng = point?.longitude ?? null;
      }

      if (lat == null || lng == null) {
        Alert.alert("Map location needed", "Use current location or enter a clearer address so the provider can navigate.");
        return;
      }

      const safeDepositPercent = paymentTiming === "deposit" ? Math.max(0, Math.min(100, Number(selectedProvider.deposit_percent || 25))) : 0;
      const estimatedAmount = Number(selectedProvider.hourly_rate || 0) || null;
      const depositAmount = estimatedAmount && safeDepositPercent ? Number(((estimatedAmount * safeDepositPercent) / 100).toFixed(2)) : null;
      const initialPaymentStatus =
        paymentTiming === "pay_after"
          ? "due_after_work"
          : paymentMethod === "cash"
            ? "cash_required_before_work"
            : "payment_required";

      const { data, error } = await supabase
        .from("berries_provider_jobs")
        .insert({
          registration_id: selectedProvider.id,
          customer_id: userId,
          status: "requested",
          address: address.trim(),
          latitude: lat,
          longitude: lng,
          description: description.trim() || `${providerTitle} request`,
          urgency,
          service_type: serviceType,
          country_code: countryCode,
          city,
          agreed_price: estimatedAmount,
          currency: "USD",
          payment_method: paymentMethod,
          payment_timing: paymentTiming,
          payment_status: initialPaymentStatus,
          deposit_percent: safeDepositPercent,
          deposit_amount: depositAmount,
          amount_due: estimatedAmount,
          payment_note: `${paymentTimingLabel(paymentTiming)} via ${paymentMethodLabel(paymentMethod)}`,
        })
        .select("id")
        .single();

      if (error) throw error;

      Alert.alert("Request Sent", `${selectedProvider.full_name || `The ${providerTitle.toLowerCase()} provider`} can now see your request.`, [
        {
          text: "Track",
          onPress: () => router.replace(`${serviceRoute(serviceType, "tracking")}?jobId=${data.id}` as any),
        },
      ]);
    } catch (error: any) {
      Alert.alert("Request failed", error?.message || `Could not submit this ${providerTitle.toLowerCase()} request.`);
    } finally {
      setSubmitting(false);
    }
  }, [address, city, countryCode, description, geocodeAddress, latitude, longitude, paymentMethod, paymentTiming, providerTitle, selectedProvider, serviceType, urgency]);

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <Pressable style={styles.iconButton} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{title}</Text>
            <Text style={styles.headerSub}>Choose your city and an approved local provider</Text>
          </View>
          <Pressable style={styles.iconButton} onPress={loadProviders}>
            <MaterialCommunityIcons name="refresh" size={20} color={color} />
          </Pressable>
        </View>

        <View style={styles.mapShell}>
          <MapView
            ref={mapRef}
            style={styles.map}
            provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
            initialRegion={{
              latitude: initialPoint.latitude,
              longitude: initialPoint.longitude,
              latitudeDelta: 0.06,
              longitudeDelta: 0.06,
            }}
            onPress={(event) => setServicePoint(event.nativeEvent.coordinate)}
          >
            {providers.map((provider) => {
              const point = providerPoint(provider);
              if (!point) return null;
              const active = provider.id === selectedProviderId;
              return (
                <Marker key={provider.id} coordinate={point} title={provider.full_name || `${providerTitle} Provider`} onPress={() => setSelectedProviderId(provider.id)}>
                  <View style={[styles.providerMapMarker, { backgroundColor: GREEN }, active && { backgroundColor: color }]}>
                    <MaterialCommunityIcons name={icon} size={17} color="#ffffff" />
                  </View>
                </Marker>
              );
            })}
            {customerPoint ? (
              <Marker coordinate={customerPoint} title="Service location" description={address || ""}>
                <View style={styles.customerMapMarker}>
                  <MaterialCommunityIcons name="home-map-marker" size={18} color="#ffffff" />
                </View>
              </Marker>
            ) : null}
            {selectedProviderPoint && customerPoint ? (
              <Polyline coordinates={[selectedProviderPoint, customerPoint]} strokeColor={color} strokeWidth={4} />
            ) : null}
          </MapView>

          <View style={styles.mapTopOverlay}>
            <View style={styles.mapChip}>
              <MaterialCommunityIcons name="map-marker-radius-outline" size={15} color={color} />
              <Text style={styles.mapChipText}>{city || "Choose city"}</Text>
            </View>
            <View style={styles.mapChip}>
              <MaterialCommunityIcons name={icon} size={15} color={GREEN} />
              <Text style={styles.mapChipText}>{providers.length} providers</Text>
            </View>
          </View>

          <View style={styles.mapBottomOverlay}>
            <View style={{ flex: 1 }}>
              <Text style={styles.mapTitle} numberOfLines={1}>
                {selectedProvider?.full_name || `Select ${providerTitle}`}
              </Text>
              <Text style={styles.mapMeta} numberOfLines={1}>
                {routeDistance != null
                  ? `${routeDistance.toFixed(1)} km away · ${etaMinutes(routeDistance)} min ETA`
                  : selectedProviderPoint
                    ? clean(selectedProvider?.live_status || "available")
                    : "Live location appears when the provider is online"}
              </Text>
            </View>
            <Pressable style={[styles.mapActionButton, { backgroundColor: color }]} onPress={useCurrentLocation} disabled={loadingLocation}>
              {loadingLocation ? <ActivityIndicator color="#ffffff" size="small" /> : <MaterialCommunityIcons name="crosshairs-gps" size={18} color="#ffffff" />}
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={loadingProviders} onRefresh={loadProviders} />}
          showsVerticalScrollIndicator={false}
        >
          <ProviderServiceLocationPicker
            countryCode={countryCode}
            countryName={countryName}
            city={city}
            onCountryChange={chooseCountry}
            onCityChange={(value) => {
              setCity(value);
              setProviders([]);
              setSelectedProviderId("");
            }}
          />

          <View style={styles.sectionRow}>
            <Text style={styles.sectionTitle}>Local {providerTitle} Providers</Text>
            <Text style={styles.countPill}>{providers.length}</Text>
          </View>

          {!countryCode || !city ? (
            <View style={styles.emptyCard}>
              <MaterialCommunityIcons name="map-marker-radius-outline" size={32} color="#94a3b8" />
              <Text style={styles.emptyTitle}>Choose a service city</Text>
              <Text style={styles.emptyText}>Only approved {providerTitle.toLowerCase()} providers in that city will appear here.</Text>
            </View>
          ) : loadingProviders ? (
            <View style={styles.emptyCard}>
              <ActivityIndicator color={color} />
              <Text style={styles.emptyText}>Loading city providers...</Text>
            </View>
          ) : providers.length === 0 ? (
            <View style={styles.emptyCard}>
              <MaterialCommunityIcons name="account-search-outline" size={32} color="#94a3b8" />
              <Text style={styles.emptyTitle}>No approved providers yet</Text>
              <Text style={styles.emptyText}>There are no approved {providerTitle.toLowerCase()} providers in {city} right now.</Text>
            </View>
          ) : (
            providers.map((provider) => {
              const active = selectedProviderId === provider.id;
              const online = !!provider.is_online || !!provider.is_available;
              const providerMethods = normalizedList(provider.accepted_payment_methods, ["cash", "card", "wallet", "bank_transfer", "mobile_money"])
                .slice(0, 3)
                .map(paymentMethodLabel)
                .join(", ");
              return (
                <Pressable
                  key={provider.id}
                  style={[styles.providerCard, active && { borderColor: color, backgroundColor: "#fffbeb" }]}
                  onPress={() => setSelectedProviderId(provider.id)}
                >
                  <View style={[styles.avatarCircle, { backgroundColor: `${color}18` }]}>
                    <Text style={[styles.avatarText, { color }]}>{(provider.full_name || providerTitle).trim().slice(0, 1).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={styles.providerTop}>
                      <Text style={styles.providerName}>{provider.full_name || `${providerTitle} Provider`}</Text>
                      <View style={[styles.statusPill, { backgroundColor: online ? `${GREEN}18` : "#f1f5f9" }]}>
                        <Text style={[styles.statusPillText, { color: online ? GREEN : MUTED }]}>
                          {online ? "Online" : "Approved"}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.providerMeta} numberOfLines={1}>
                      {provider.city || provider.service_area || city}{formatMoney(provider.hourly_rate) ? ` · ${formatMoney(provider.hourly_rate)}` : ""}
                    </Text>
                    <Text style={styles.providerMeta} numberOfLines={1}>
                      {Number(provider.rating || 0) > 0 ? `* ${Number(provider.rating).toFixed(1)} · ` : ""}
                      {provider.total_jobs || 0} jobs · {provider.service_radius_km || 25} km radius
                    </Text>
                    <Text style={styles.providerMeta} numberOfLines={1}>
                      Payment: {providerMethods}
                    </Text>
                  </View>
                  <MaterialCommunityIcons name={active ? "check-circle" : "circle-outline"} size={22} color={active ? color : "#cbd5e1"} />
                </Pressable>
              );
            })
          )}

          {selectedProvider ? (
            <>
              <Text style={styles.label}>Payment timing</Text>
              <View style={styles.optionGrid}>
                {PAYMENT_TIMING_OPTIONS.filter((item) => acceptedPaymentTimings.includes(item.value)).map((item) => {
                  const active = paymentTiming === item.value;
                  return (
                    <Pressable
                      key={item.value}
                      style={[styles.paymentOption, active && { borderColor: color, backgroundColor: `${color}12` }]}
                      onPress={() => setPaymentTiming(item.value)}
                    >
                      <MaterialCommunityIcons name={item.icon} size={18} color={active ? color : MUTED} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.paymentOptionTitle, active && { color }]}>{item.label}</Text>
                        <Text style={styles.paymentOptionSub}>
                          {item.value === "deposit" && depositPercent > 0 ? `${depositPercent}% deposit, balance after work.` : item.description}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Payment method</Text>
              <View style={styles.paymentMethodRow}>
                {PAYMENT_METHODS.filter((item) => acceptedPaymentMethods.includes(item.value)).map((item) => {
                  const active = paymentMethod === item.value;
                  return (
                    <Pressable
                      key={item.value}
                      style={[styles.paymentMethodButton, active && { backgroundColor: color, borderColor: color }]}
                      onPress={() => setPaymentMethod(item.value)}
                    >
                      <MaterialCommunityIcons name={item.icon} size={15} color={active ? "#ffffff" : color} />
                      <Text style={[styles.paymentMethodText, active && { color: "#ffffff" }]}>{item.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          <Text style={styles.label}>Service address *</Text>
          <View style={styles.addressCard}>
            <TextInput
              value={address}
              onChangeText={(value) => {
                setAddress(value);
                setLatitude(null);
                setLongitude(null);
              }}
              placeholder="Enter the home, office, or service address"
              placeholderTextColor="#94a3b8"
              multiline
              style={styles.addressInput}
              textAlignVertical="top"
            />
            <View style={styles.addressActions}>
              <Pressable style={[styles.secondaryButton, { borderColor: `${color}55` }]} onPress={geocodeAddress}>
                <MaterialCommunityIcons name="magnify" size={17} color={color} />
                <Text style={[styles.secondaryButtonText, { color }]}>Find</Text>
              </Pressable>
              <Pressable style={[styles.secondaryButton, { borderColor: `${color}55` }]} onPress={useCurrentLocation} disabled={loadingLocation}>
                {loadingLocation ? <ActivityIndicator color={color} size="small" /> : <MaterialCommunityIcons name="crosshairs-gps" size={17} color={color} />}
                <Text style={[styles.secondaryButtonText, { color }]}>Current</Text>
              </Pressable>
            </View>
          </View>

          <Text style={styles.label}>Urgency</Text>
          <View style={styles.urgencyRow}>
            {URGENCY_OPTIONS.map((item) => {
              const active = urgency === item.value;
              return (
                <Pressable key={item.value} style={[styles.urgencyButton, active && { backgroundColor: item.color, borderColor: item.color }]} onPress={() => setUrgency(item.value)}>
                  <MaterialCommunityIcons name={item.icon} size={15} color={active ? "#ffffff" : item.color} />
                  <Text style={[styles.urgencyText, active && { color: "#ffffff" }]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.label}>Service details</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder={`Describe what you need from the ${providerTitle.toLowerCase()} provider.`}
            placeholderTextColor="#94a3b8"
            multiline
            style={[styles.input, styles.multiline]}
            textAlignVertical="top"
          />

          <Pressable style={[styles.submitButton, { backgroundColor: color }, submitting && { opacity: 0.55 }]} onPress={submitRequest} disabled={submitting}>
            {submitting ? <ActivityIndicator color="#ffffff" size="small" /> : <MaterialCommunityIcons name="send" size={19} color="#ffffff" />}
            <Text style={styles.submitText}>Send {providerTitle} Request</Text>
          </Pressable>

          <View style={{ height: 36 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function GenericServiceTrackingScreen({
  serviceType,
  title,
  providerTitle,
  icon,
  color = "#f59e0b",
}: GenericServiceProps) {
  const { jobId } = useLocalSearchParams<{ jobId?: string }>();
  const [loading, setLoading] = useState(true);
  const [job, setJob] = useState<JobRow | null>(null);
  const [provider, setProvider] = useState<ProviderRow | null>(null);
  const [live, setLive] = useState<LiveProviderRow | null>(null);

  const customerPoint = useMemo(() => pointFrom(job?.latitude, job?.longitude), [job?.latitude, job?.longitude]);
  const providerLivePoint = useMemo(() => pointFrom(live?.latitude, live?.longitude), [live?.latitude, live?.longitude]);
  const routeDistance = useMemo(() => {
    if (!customerPoint || !providerLivePoint) return null;
    return distanceKm(providerLivePoint, customerPoint);
  }, [customerPoint, providerLivePoint]);

  const load = useCallback(async () => {
    if (!jobId) return;
    try {
      setLoading(true);
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user?.id) {
        router.replace("/auth/login" as any);
        return;
      }

      const { data: jobRow, error: jobError } = await supabase
        .from("berries_provider_jobs")
        .select("*")
        .eq("id", jobId)
        .maybeSingle();

      if (jobError) throw jobError;
      const nextJob = (jobRow || null) as JobRow | null;
      setJob(nextJob);

      if (nextJob?.registration_id) {
        const [{ data: providerRow }, { data: liveRow }] = await Promise.all([
          supabase
            .from("berries_provider_registrations")
            .select("id,full_name,phone,city,country_code,is_online,is_available")
            .eq("id", nextJob.registration_id)
            .maybeSingle(),
          supabase
            .from("berries_global_live_monitor")
            .select("provider_id,provider_name,service_type,latitude,longitude,heading,status,is_online,updated_at,last_activity_at")
            .eq("provider_id", nextJob.registration_id)
            .eq("service_type", serviceType)
            .maybeSingle(),
        ]);
        setProvider((providerRow || null) as ProviderRow | null);
        setLive((liveRow || null) as LiveProviderRow | null);
      } else {
        setProvider(null);
        setLive(null);
      }
    } catch (error: any) {
      Alert.alert("Tracking", error?.message || `Could not load this ${providerTitle.toLowerCase()} request.`);
    } finally {
      setLoading(false);
    }
  }, [jobId, providerTitle, serviceType]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!jobId) return;
    const channel = supabase
      .channel(`${serviceType}-job-${jobId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_provider_jobs", filter: `id=eq.${jobId}` },
        (payload) => setJob((payload.new || null) as JobRow | null),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [jobId, serviceType]);

  useEffect(() => {
    if (!job?.registration_id) return;
    const channel = supabase
      .channel(`${serviceType}-provider-live-${job.registration_id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_global_live_monitor", filter: `provider_id=eq.${job.registration_id}` },
        (payload) => {
          const row = (payload.eventType === "DELETE" ? null : payload.new) as LiveProviderRow | null;
          if (!row || row.service_type === serviceType || !("service_type" in row)) setLive(row);
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [job?.registration_id, serviceType]);

  const openCompletion = useCallback(() => {
    if (!job?.id) return;
    router.push({
      pathname: "/company-stack/berries-services/service-complete" as any,
      params: {
        requestId: job.id,
        serviceType,
        providerId: job.registration_id,
        customerId: job.customer_id || "",
        fare: job.amount_due || job.agreed_price || "",
        currency: job.currency || "USD",
        returnTo: `/company-stack/berries-services/${serviceType}`,
      },
    });
  }, [job?.agreed_price, job?.amount_due, job?.customer_id, job?.id, job?.registration_id, job?.currency, serviceType]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={color} />
          <Text style={styles.loadingText}>Loading tracking...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!job) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Pressable style={styles.iconButton} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
          </Pressable>
          <Text style={styles.headerTitle}>{title}</Text>
          <View style={styles.iconButton} />
        </View>
        <View style={styles.center}>
          <MaterialCommunityIcons name="map-marker-off-outline" size={54} color={MUTED} />
          <Text style={styles.emptyTitle}>Request Not Found</Text>
          <Text style={styles.emptyText}>This request could not be opened.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const initialPoint = customerPoint || providerLivePoint || { latitude: 24.1477, longitude: 120.6736 };
  const providerName = provider?.full_name || live?.provider_name || `${providerTitle} provider`;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.iconButton} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{title}</Text>
          <Text style={styles.headerSub}>{job.city || "Service city"} · {clean(job.status || "requested")}</Text>
        </View>
        <Pressable style={styles.iconButton} onPress={load}>
          <MaterialCommunityIcons name="refresh" size={20} color={color} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.trackingMapWrap}>
          <MapView
            style={styles.map}
            provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
            initialRegion={{
              latitude: initialPoint.latitude,
              longitude: initialPoint.longitude,
              latitudeDelta: 0.04,
              longitudeDelta: 0.04,
            }}
          >
            {customerPoint ? (
              <Marker coordinate={customerPoint} title="Your service location" description={job.address || ""}>
                <View style={styles.customerMapMarker}>
                  <MaterialCommunityIcons name="home-map-marker" size={18} color="#ffffff" />
                </View>
              </Marker>
            ) : null}
            {providerLivePoint ? (
              <Marker coordinate={providerLivePoint} title={providerName} description={clean(live?.status || "active")}>
                <View style={[styles.providerMapMarker, { backgroundColor: color }]}>
                  <MaterialCommunityIcons name={icon} size={17} color="#ffffff" />
                </View>
              </Marker>
            ) : null}
            {customerPoint && providerLivePoint ? (
              <Polyline coordinates={[providerLivePoint, customerPoint]} strokeColor={color} strokeWidth={4} />
            ) : null}
          </MapView>
        </View>

        <View style={styles.statusCard}>
          <View style={styles.statusTop}>
            <View style={[styles.statusIcon, { backgroundColor: `${statusColor(job.status, color)}18` }]}>
              <MaterialCommunityIcons name={icon} size={22} color={statusColor(job.status, color)} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.statusTitle, { color: statusColor(job.status, color) }]}>{clean(job.status || "requested")}</Text>
              <Text style={styles.statusSub}>
                {routeDistance != null ? `${routeDistance.toFixed(1)} km away · ${etaMinutes(routeDistance)} min ETA` : "Waiting for provider live location"}
              </Text>
            </View>
          </View>

          <View style={styles.infoGrid}>
            <View style={styles.infoBox}>
              <Text style={styles.infoLabel}>Provider</Text>
              <Text style={styles.infoValue}>{providerName}</Text>
            </View>
            <View style={styles.infoBox}>
              <Text style={styles.infoLabel}>Live Status</Text>
              <Text style={styles.infoValue}>{live?.is_online ? clean(live.status || "online") : "Not live yet"}</Text>
            </View>
            <View style={styles.infoBox}>
              <Text style={styles.infoLabel}>Payment</Text>
              <Text style={styles.infoValue}>{paymentTimingLabel(job.payment_timing)}</Text>
            </View>
            <View style={styles.infoBox}>
              <Text style={styles.infoLabel}>Method</Text>
              <Text style={styles.infoValue}>{paymentMethodLabel(job.payment_method)}</Text>
            </View>
          </View>

          <Text style={styles.description}>{job.description || `${providerTitle} request`}</Text>
          <Text style={styles.address}>{job.address || "No address added"}</Text>
          <Text style={styles.dateText}>Payment status: {paymentStatusLabel(job.payment_status)}</Text>
          <Text style={styles.dateText}>Requested {formatDate(job.created_at)}</Text>
        </View>

        {String(job.status || "").toLowerCase() === "completed" ? (
          <View style={styles.completionCard}>
            <View style={[styles.statusIcon, { backgroundColor: `${GREEN}18` }]}>
              <MaterialCommunityIcons name="star-check-outline" size={22} color={GREEN} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.completionTitle}>Service completed</Text>
              <Text style={styles.completionText}>Confirm the payment details, rate your provider, and optionally post your experience.</Text>
            </View>
            <Pressable style={[styles.completeButton, { backgroundColor: color }]} onPress={openCompletion}>
              <Text style={styles.completeButtonText}>Rate</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.timeline}>
          {["requested", "accepted", "en_route", "arrived", "in_progress", "completed"].map((status) => {
            const active = String(job.status || "requested").toLowerCase() === status;
            return (
              <View key={status} style={styles.timelineRow}>
                <View style={[styles.timelineDot, active && { backgroundColor: color, borderColor: color }]} />
                <Text style={[styles.timelineText, active && { color }]}>{clean(status)}</Text>
              </View>
            );
          })}
        </View>

        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

export function GenericProviderJobsScreen({
  serviceType,
  title,
  providerTitle,
  icon,
  color = "#f59e0b",
}: GenericServiceProps) {
  const mapRef = useRef<MapView | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<ProviderRow | null>(null);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [posts, setPosts] = useState<WorkPost[]>([]);
  const [selectedJobId, setSelectedJobId] = useState("");
  const [postTitle, setPostTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [visibility, setVisibility] = useState<"private" | "public">("private");
  const [acceptedMethods, setAcceptedMethods] = useState<string[]>(["cash", "card", "wallet", "bank_transfer", "mobile_money"]);
  const [acceptedTimings, setAcceptedTimings] = useState<string[]>(["pay_after", "deposit", "pay_in_advance"]);
  const [preferredTiming, setPreferredTiming] = useState("pay_after");
  const [depositPercentInput, setDepositPercentInput] = useState("25");

  const approved = profile?.verification_status === "approved";
  const liveLocation = useLiveLocation({
    providerId: profile?.id && approved ? profile.id : null,
    serviceType,
    providerName: profile?.full_name || `${providerTitle} Provider`,
    city: profile?.city || profile?.service_area || undefined,
    enabled: !!profile?.id && approved,
  });
  const activeJobs = useMemo(
    () => jobs.filter((job) => !["completed", "cancelled"].includes(String(job.status || "").toLowerCase())),
    [jobs],
  );
  const selectedJob = useMemo(
    () => activeJobs.find((job) => job.id === selectedJobId) || activeJobs[0] || null,
    [activeJobs, selectedJobId],
  );
  const providerLivePoint = useMemo(
    () => pointFrom(liveLocation.coords?.latitude, liveLocation.coords?.longitude),
    [liveLocation.coords],
  );
  const selectedJobPoint = useMemo(
    () => pointFrom(selectedJob?.latitude, selectedJob?.longitude),
    [selectedJob?.latitude, selectedJob?.longitude],
  );
  const routeDistance = useMemo(() => {
    if (!providerLivePoint || !selectedJobPoint) return null;
    return distanceKm(providerLivePoint, selectedJobPoint);
  }, [providerLivePoint, selectedJobPoint]);
  const initialPoint = providerLivePoint || selectedJobPoint || { latitude: 24.1477, longitude: 120.6736 };

  useFitMap(mapRef, [providerLivePoint, selectedJobPoint]);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) {
        setProfile(null);
        setJobs([]);
        setPosts([]);
        return;
      }

      const { data: reg, error: regError } = await supabase
        .from("berries_provider_registrations")
        .select("*")
        .eq("user_id", userId)
        .eq("service_type", serviceType)
        .maybeSingle();

      if (regError) throw regError;

      const nextProfile = (reg || null) as ProviderRow | null;
      setProfile(nextProfile);
      if (nextProfile) {
        setAcceptedMethods(normalizedList(nextProfile.accepted_payment_methods, ["cash", "card", "wallet", "bank_transfer", "mobile_money"]));
        setAcceptedTimings(normalizedList(nextProfile.payment_timing_preferences, ["pay_after", "deposit", "pay_in_advance"]));
        setPreferredTiming(String(nextProfile.preferred_payment_timing || "pay_after").toLowerCase());
        setDepositPercentInput(String(Number(nextProfile.deposit_percent || 25)));
      }

      if (!nextProfile?.id) {
        setJobs([]);
        setPosts([]);
        return;
      }

      const { data: jobRows, error: jobsError } = await supabase
        .from("berries_provider_jobs")
        .select("*")
        .eq("registration_id", nextProfile.id)
        .order("created_at", { ascending: false })
        .limit(100);

      if (jobsError) throw jobsError;
      setJobs((jobRows || []) as JobRow[]);

      const { data: postRows, error: postsError } = await supabase
        .from("berries_service_feed_posts")
        .select("id,title,caption,active,created_at")
        .eq("user_id", userId)
        .eq("service_type", serviceType)
        .order("created_at", { ascending: false })
        .limit(50);

      if (!postsError) setPosts((postRows || []) as WorkPost[]);
    } catch (error: any) {
      Alert.alert("My Jobs", error?.message || `Could not load your ${providerTitle.toLowerCase()} jobs.`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [providerTitle, serviceType]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!activeJobs.length) {
      setSelectedJobId("");
      return;
    }
    setSelectedJobId((current) => (activeJobs.some((job) => job.id === current) ? current : activeJobs[0].id));
  }, [activeJobs]);

  const openNativeMap = useCallback((job?: JobRow | null) => {
    const point = pointFrom(job?.latitude, job?.longitude);
    if (!point) {
      Alert.alert("No location", "This request does not have a map location yet.");
      return;
    }
    const label = encodeURIComponent(job?.address || `${providerTitle} request`);
    const url =
      Platform.OS === "ios"
        ? `http://maps.apple.com/?daddr=${point.latitude},${point.longitude}&q=${label}`
        : `https://www.google.com/maps/dir/?api=1&destination=${point.latitude},${point.longitude}`;
    Linking.openURL(url);
  }, [providerTitle]);

  const saveWorkPost = useCallback(async () => {
    if (!profile || !approved) {
      Alert.alert("Approval required", `Your ${providerTitle.toLowerCase()} provider profile must be approved before creating work posts.`);
      return;
    }
    if (!postTitle.trim() && !caption.trim()) {
      Alert.alert("Write something", "Add a title or description before saving.");
      return;
    }

    try {
      setSaving(true);
      const active = visibility === "public";
      const { error } = await supabase.from("berries_service_feed_posts").insert({
        provider_id: profile.id,
        user_id: profile.user_id,
        service_type: serviceType,
        country_code: profile.country_code || null,
        city: profile.city || profile.service_area || null,
        poster_name: profile.full_name || `${providerTitle} Provider`,
        poster_avatar_url: null,
        title: postTitle.trim() || `${providerTitle} work update`,
        caption: caption.trim() || null,
        caption_position: "footer",
        media_type: "text",
        media_mime_type: null,
        media_url: null,
        thumbnail_url: null,
        storage_path: null,
        likes_count: 0,
        comments_count: 0,
        shares_count: 0,
        saves_count: 0,
        active,
      });

      if (error) throw error;

      setPostTitle("");
      setCaption("");
      setVisibility("private");
      await load();
      Alert.alert(active ? "Published" : "Saved privately", active ? `Your ${providerTitle.toLowerCase()} post is now on Berries Services feed.` : "Your work note is saved privately in My Jobs.");
    } catch (error: any) {
      Alert.alert("Save failed", error?.message || "Could not save this work post.");
    } finally {
      setSaving(false);
    }
  }, [approved, caption, load, postTitle, profile, providerTitle, serviceType, visibility]);

  const toggleAcceptedMethod = useCallback((method: string) => {
    setAcceptedMethods((current) => {
      if (current.includes(method)) {
        const next = current.filter((item) => item !== method);
        return next.length ? next : current;
      }
      return [...current, method];
    });
  }, []);

  const toggleAcceptedTiming = useCallback((timing: string) => {
    setAcceptedTimings((current) => {
      if (current.includes(timing)) {
        const next = current.filter((item) => item !== timing);
        if (!next.length) return current;
        if (preferredTiming === timing) setPreferredTiming(next[0]);
        return next;
      }
      return [...current, timing];
    });
  }, [preferredTiming]);

  const savePaymentPreferences = useCallback(async () => {
    if (!profile?.id) return;

    try {
      setSaving(true);
      const safePreferred = acceptedTimings.includes(preferredTiming) ? preferredTiming : acceptedTimings[0] || "pay_after";
      const deposit = Math.max(0, Math.min(100, Number(depositPercentInput || 0)));
      const { error } = await supabase
        .from("berries_provider_registrations")
        .update({
          accepted_payment_methods: acceptedMethods,
          payment_timing_preferences: acceptedTimings,
          preferred_payment_timing: safePreferred,
          deposit_percent: deposit,
          updated_at: new Date().toISOString(),
        })
        .eq("id", profile.id);

      if (error) throw error;
      await load();
      Alert.alert("Payment preferences saved", "Clients will see these payment options when choosing you.");
    } catch (error: any) {
      Alert.alert("Payment preferences", error?.message || "Could not save payment preferences.");
    } finally {
      setSaving(false);
    }
  }, [acceptedMethods, acceptedTimings, depositPercentInput, load, preferredTiming, profile?.id]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={color} />
          <Text style={styles.loadingText}>Loading my jobs...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!profile || !approved) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Pressable style={styles.iconButton} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
          </Pressable>
          <Text style={styles.headerTitle}>My Jobs</Text>
          <View style={styles.iconButton} />
        </View>
        <View style={styles.center}>
          <MaterialCommunityIcons name="clock-check-outline" size={54} color={color} />
          <Text style={styles.emptyTitle}>Approval Required</Text>
          <Text style={styles.emptyText}>Your jobs and work posts open after city admin approval.</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <Pressable style={styles.iconButton} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{title}</Text>
            <Text style={styles.headerSub}>{profile.city || profile.service_area}{profile.country_code ? `, ${profile.country_code}` : ""}</Text>
          </View>
          <Pressable style={styles.iconButton} onPress={() => router.push("/company-stack/berries-services/feed" as any)}>
            <MaterialCommunityIcons name="newspaper-variant-outline" size={20} color={color} />
          </Pressable>
        </View>

        <View style={styles.mapShell}>
          <MapView
            ref={mapRef}
            style={styles.map}
            provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
            initialRegion={{
              latitude: initialPoint.latitude,
              longitude: initialPoint.longitude,
              latitudeDelta: 0.06,
              longitudeDelta: 0.06,
            }}
          >
            {providerLivePoint ? (
              <Marker coordinate={providerLivePoint} title="You">
                <View style={[styles.providerMapMarker, { backgroundColor: color }]}>
                  <MaterialCommunityIcons name={icon} size={18} color="#ffffff" />
                </View>
              </Marker>
            ) : null}
            {activeJobs.map((job) => {
              const point = pointFrom(job.latitude, job.longitude);
              if (!point) return null;
              const active = job.id === selectedJob?.id;
              return (
                <Marker key={job.id} coordinate={point} title={job.description || `${providerTitle} request`} description={job.address || ""} onPress={() => setSelectedJobId(job.id)}>
                  <View style={[styles.jobMapMarker, active && { backgroundColor: RED }]}>
                    <MaterialCommunityIcons name="home-map-marker" size={17} color="#ffffff" />
                  </View>
                </Marker>
              );
            })}
            {providerLivePoint && selectedJobPoint ? (
              <Polyline coordinates={[providerLivePoint, selectedJobPoint]} strokeColor={color} strokeWidth={4} />
            ) : null}
          </MapView>

          <View style={styles.mapTopOverlay}>
            <View style={styles.mapChip}>
              <MaterialCommunityIcons name={liveLocation.hasPermission ? "crosshairs-gps" : "crosshairs-question"} size={15} color={color} />
              <Text style={styles.mapChipText}>{liveLocation.hasPermission ? "GPS live" : "GPS needed"}</Text>
            </View>
            <View style={styles.mapChip}>
              <MaterialCommunityIcons name="clipboard-text-outline" size={15} color={GREEN} />
              <Text style={styles.mapChipText}>{activeJobs.length} active</Text>
            </View>
          </View>

          <View style={styles.mapBottomOverlay}>
            <View style={{ flex: 1 }}>
              <Text style={styles.mapTitle} numberOfLines={1}>
                {selectedJob?.description || "No active request selected"}
              </Text>
              <Text style={styles.mapMeta} numberOfLines={1}>
                {routeDistance != null
                  ? `${routeDistance.toFixed(1)} km away · ${etaMinutes(routeDistance)} min ETA`
                  : selectedJob?.address || "Incoming requests appear on the map"}
              </Text>
            </View>
            <Pressable style={[styles.mapIconButton, { backgroundColor: color }, !selectedJob && { opacity: 0.45 }]} onPress={() => openNativeMap(selectedJob)} disabled={!selectedJob}>
              <MaterialCommunityIcons name="navigation-variant-outline" size={18} color="#ffffff" />
            </Pressable>
            <Pressable
              style={[styles.mapIconButton, { backgroundColor: color }, !selectedJob && { opacity: 0.45 }]}
              onPress={() => selectedJob && router.push(`${serviceRoute(serviceType, "provider/job")}?jobId=${selectedJob.id}` as any)}
              disabled={!selectedJob}
            >
              <MaterialCommunityIcons name="arrow-right" size={18} color="#ffffff" />
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.composer}>
            <View style={styles.composerHeader}>
              <View style={[styles.composerIcon, { backgroundColor: color }]}>
                <MaterialCommunityIcons name="cash-check" size={20} color="#ffffff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>Payment Preferences</Text>
                <Text style={styles.sectionSub}>Clients choose only from the options you accept.</Text>
              </View>
            </View>

            <Text style={styles.label}>Accepted methods</Text>
            <View style={styles.paymentMethodRow}>
              {PAYMENT_METHODS.map((item) => {
                const active = acceptedMethods.includes(item.value);
                return (
                  <Pressable
                    key={item.value}
                    style={[styles.paymentMethodButton, active && { backgroundColor: color, borderColor: color }]}
                    onPress={() => toggleAcceptedMethod(item.value)}
                  >
                    <MaterialCommunityIcons name={item.icon} size={15} color={active ? "#ffffff" : color} />
                    <Text style={[styles.paymentMethodText, active && { color: "#ffffff" }]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>When clients can pay</Text>
            <View style={styles.optionGrid}>
              {PAYMENT_TIMING_OPTIONS.map((item) => {
                const active = acceptedTimings.includes(item.value);
                const preferred = preferredTiming === item.value;
                return (
                  <Pressable
                    key={item.value}
                    style={[styles.paymentOption, active && { borderColor: color, backgroundColor: `${color}12` }]}
                    onPress={() => toggleAcceptedTiming(item.value)}
                    onLongPress={() => {
                      if (active) setPreferredTiming(item.value);
                    }}
                  >
                    <MaterialCommunityIcons name={item.icon} size={18} color={active ? color : MUTED} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.paymentOptionTitle, active && { color }]}>
                        {item.label}{preferred ? " · Preferred" : ""}
                      </Text>
                      <Text style={styles.paymentOptionSub}>{item.description}</Text>
                    </View>
                    <MaterialCommunityIcons name={active ? "check-circle" : "circle-outline"} size={20} color={active ? color : "#cbd5e1"} />
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Deposit percent</Text>
            <TextInput
              value={depositPercentInput}
              onChangeText={setDepositPercentInput}
              keyboardType="numeric"
              placeholder="25"
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />

            <Pressable style={[styles.saveButton, { backgroundColor: color }, saving && { opacity: 0.55 }]} onPress={savePaymentPreferences} disabled={saving}>
              {saving ? <ActivityIndicator color="#ffffff" size="small" /> : <MaterialCommunityIcons name="content-save-outline" size={18} color="#ffffff" />}
              <Text style={styles.saveButtonText}>Save Payment Preferences</Text>
            </Pressable>
          </View>

          <View style={styles.composer}>
            <View style={styles.composerHeader}>
              <View style={[styles.composerIcon, { backgroundColor: color }]}>
                <MaterialCommunityIcons name="briefcase-edit-outline" size={20} color="#ffffff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>Create Work Post</Text>
                <Text style={styles.sectionSub}>Save privately or publish to Berries Services feed.</Text>
              </View>
            </View>

            <TextInput
              value={postTitle}
              onChangeText={setPostTitle}
              placeholder={`Example: ${providerTitle} job completed`}
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />
            <TextInput
              value={caption}
              onChangeText={setCaption}
              placeholder="Describe what you do, offers, before/after notes, or availability."
              placeholderTextColor="#94a3b8"
              style={[styles.input, styles.multiline]}
              multiline
              textAlignVertical="top"
            />

            <View style={styles.visibilityRow}>
              {(["private", "public"] as const).map((item) => {
                const active = visibility === item;
                return (
                  <Pressable key={item} style={[styles.visibilityButton, active && styles.visibilityButtonActive]} onPress={() => setVisibility(item)}>
                    <MaterialCommunityIcons name={item === "public" ? "earth" : "lock-outline"} size={15} color={active ? "#ffffff" : MUTED} />
                    <Text style={[styles.visibilityText, active && styles.visibilityTextActive]}>{clean(item)}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Pressable style={[styles.saveButton, { backgroundColor: color }, saving && { opacity: 0.55 }]} onPress={saveWorkPost} disabled={saving}>
              {saving ? <ActivityIndicator color="#ffffff" size="small" /> : <MaterialCommunityIcons name="content-save-outline" size={18} color="#ffffff" />}
              <Text style={styles.saveButtonText}>{visibility === "public" ? "Publish" : "Save Private"}</Text>
            </Pressable>
          </View>

          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Customer Requests</Text>
            <Text style={styles.countPill}>{activeJobs.length} active</Text>
          </View>

          {jobs.length === 0 ? (
            <View style={styles.emptyCard}>
              <MaterialCommunityIcons name="clipboard-text-outline" size={34} color="#94a3b8" />
              <Text style={styles.emptyTitle}>No customer jobs yet</Text>
              <Text style={styles.emptyText}>When clients request your service in your city, jobs will appear here with a map.</Text>
            </View>
          ) : (
            jobs.map((job) => (
              <Pressable key={job.id} style={styles.jobCard} onPress={() => router.push(`${serviceRoute(serviceType, "provider/job")}?jobId=${job.id}` as any)}>
                <View style={styles.jobTop}>
                  <Text style={[styles.statusText, { color: statusColor(job.status, color) }]}>{clean(job.status || "requested")}</Text>
                  <Text style={styles.dateText}>{formatDate(job.created_at)}</Text>
                </View>
                <Text style={styles.jobTitle} numberOfLines={2}>{job.description || `${providerTitle} request`}</Text>
                <Text style={styles.jobSub} numberOfLines={1}>{job.address || "No address added"}</Text>
              </Pressable>
            ))
          )}

          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Work Posts</Text>
            <Text style={styles.countPill}>{posts.length}</Text>
          </View>

          {posts.length === 0 ? (
            <View style={styles.emptyCard}>
              <MaterialCommunityIcons name="post-outline" size={34} color="#94a3b8" />
              <Text style={styles.emptyTitle}>No work posts yet</Text>
              <Text style={styles.emptyText}>Create a private note or publish a post to show your work.</Text>
            </View>
          ) : (
            posts.map((post) => (
              <View key={post.id} style={styles.postCard}>
                <View style={styles.jobTop}>
                  <Text style={styles.jobTitle}>{post.title || "Work post"}</Text>
                  <View style={[styles.postBadge, { backgroundColor: post.active ? `${GREEN}18` : "#f1f5f9" }]}>
                    <Text style={[styles.postBadgeText, { color: post.active ? GREEN : MUTED }]}>{post.active ? "Public" : "Private"}</Text>
                  </View>
                </View>
                {post.caption ? <Text style={styles.postCaption}>{post.caption}</Text> : null}
                <Text style={styles.dateText}>{formatDate(post.created_at)}</Text>
              </View>
            ))
          )}

          <View style={{ height: 34 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function GenericProviderJobScreen({
  serviceType,
  title,
  providerTitle,
  icon,
  color = "#f59e0b",
}: GenericServiceProps) {
  const { jobId } = useLocalSearchParams<{ jobId?: string }>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<ProviderRow | null>(null);
  const [job, setJob] = useState<JobRow | null>(null);
  const [providerLivePoint, setProviderLivePoint] = useState<Point | null>(null);
  const liveLocation = useLiveLocation({
    providerId: profile?.id && profile.verification_status === "approved" && job ? profile.id : null,
    serviceType,
    providerName: profile?.full_name || `${providerTitle} Provider`,
    city: profile?.city || profile?.service_area || undefined,
    enabled: !!profile?.id && profile.verification_status === "approved" && !!job,
  });

  const jobPoint = useMemo(() => pointFrom(job?.latitude, job?.longitude), [job?.latitude, job?.longitude]);
  const routeDistance = useMemo(() => {
    if (!providerLivePoint || !jobPoint) return null;
    return distanceKm(providerLivePoint, jobPoint);
  }, [jobPoint, providerLivePoint]);
  const next = nextStatus(job?.status);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) {
        router.replace("/auth/login" as any);
        return;
      }

      const { data: reg, error: regError } = await supabase
        .from("berries_provider_registrations")
        .select("id,user_id,full_name,city,service_area,country_code,verification_status")
        .eq("user_id", userId)
        .eq("service_type", serviceType)
        .maybeSingle();

      if (regError) throw regError;
      const nextProfile = (reg || null) as ProviderRow | null;
      setProfile(nextProfile);

      if (!nextProfile?.id || !jobId) {
        setJob(null);
        return;
      }

      const { data: jobRow, error: jobError } = await supabase
        .from("berries_provider_jobs")
        .select("*")
        .eq("id", jobId)
        .eq("registration_id", nextProfile.id)
        .maybeSingle();

      if (jobError) throw jobError;
      setJob((jobRow || null) as JobRow | null);
    } catch (error: any) {
      Alert.alert("Job", error?.message || `Could not load this ${providerTitle.toLowerCase()} job.`);
    } finally {
      setLoading(false);
    }
  }, [jobId, providerTitle, serviceType]);

  const refreshLocation = useCallback(async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) return;
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setProviderLivePoint({
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      });
    } catch {
      // Location is helpful, but this screen still works without it.
    }
  }, []);

  useEffect(() => {
    load();
    refreshLocation();
  }, [load, refreshLocation]);

  useEffect(() => {
    if (!liveLocation.coords) return;
    setProviderLivePoint({
      latitude: liveLocation.coords.latitude,
      longitude: liveLocation.coords.longitude,
    });
  }, [liveLocation.coords]);

  const updateStatus = useCallback(
    async (status: string) => {
      if (!job) return;
      try {
        setSaving(true);
        const now = new Date().toISOString();
        const payload: Record<string, unknown> = { status, updated_at: now };
        if (status === "accepted") payload.accepted_at = now;
        if (status === "in_progress") payload.started_at = now;
        if (status === "completed") {
          payload.completed_at = now;
          payload.completion_review_status = "pending";
          payload.payment_status =
            String(job.payment_timing || "pay_after").toLowerCase() === "pay_after"
              ? "awaiting_customer_payment"
              : job.payment_status || "pending";
        }

        const { error } = await supabase
          .from("berries_provider_jobs")
          .update(payload)
          .eq("id", job.id);

        if (error) throw error;
        await load();
      } catch (error: any) {
        Alert.alert("Status", error?.message || "Could not update this job.");
      } finally {
        setSaving(false);
      }
    },
    [job, load],
  );

  const openNativeMap = useCallback(() => {
    if (!jobPoint) {
      Alert.alert("No location", "This job does not have a map location yet.");
      return;
    }
    const label = encodeURIComponent(job?.address || `${providerTitle} job`);
    const url =
      Platform.OS === "ios"
        ? `http://maps.apple.com/?daddr=${jobPoint.latitude},${jobPoint.longitude}&q=${label}`
        : `https://www.google.com/maps/dir/?api=1&destination=${jobPoint.latitude},${jobPoint.longitude}`;
    Linking.openURL(url);
  }, [job?.address, jobPoint, providerTitle]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={color} />
          <Text style={styles.loadingText}>Loading job...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!profile || profile.verification_status !== "approved" || !job) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Pressable style={styles.iconButton} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
          </Pressable>
          <Text style={styles.headerTitle}>{title}</Text>
          <View style={styles.iconButton} />
        </View>
        <View style={styles.center}>
          <MaterialCommunityIcons name="clipboard-alert-outline" size={54} color={MUTED} />
          <Text style={styles.emptyTitle}>Job Not Available</Text>
          <Text style={styles.emptyText}>This job can only be opened by the approved provider assigned to it.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const initialPoint = providerLivePoint || jobPoint || { latitude: 24.1477, longitude: 120.6736 };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.iconButton} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{title}</Text>
          <Text style={styles.headerSub}>{clean(job.status || "requested")}</Text>
        </View>
        <Pressable style={styles.iconButton} onPress={refreshLocation}>
          <MaterialCommunityIcons name="crosshairs-gps" size={20} color={color} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.trackingMapWrap}>
          <MapView
            style={styles.map}
            provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
            initialRegion={{
              latitude: initialPoint.latitude,
              longitude: initialPoint.longitude,
              latitudeDelta: 0.04,
              longitudeDelta: 0.04,
            }}
          >
            {providerLivePoint ? (
              <Marker coordinate={providerLivePoint} title="You">
                <View style={[styles.providerMapMarker, { backgroundColor: color }]}>
                  <MaterialCommunityIcons name={icon} size={17} color="#ffffff" />
                </View>
              </Marker>
            ) : null}
            {jobPoint ? (
              <Marker coordinate={jobPoint} title="Client location" description={job.address || ""}>
                <View style={styles.customerMapMarker}>
                  <MaterialCommunityIcons name="home-map-marker" size={18} color="#ffffff" />
                </View>
              </Marker>
            ) : null}
            {providerLivePoint && jobPoint ? (
              <Polyline coordinates={[providerLivePoint, jobPoint]} strokeColor={color} strokeWidth={4} />
            ) : null}
          </MapView>
        </View>

        <View style={styles.summaryCard}>
          <View style={styles.jobTop}>
            <Text style={[styles.statusText, { color: statusColor(job.status, color) }]}>{clean(job.status || "requested")}</Text>
            {routeDistance != null ? (
              <Text style={styles.metaText}>{routeDistance.toFixed(1)} km · {etaMinutes(routeDistance)} min ETA</Text>
            ) : (
              <Text style={styles.metaText}>ETA available after GPS</Text>
            )}
          </View>
          <Text style={styles.description}>{job.description || `${providerTitle} request`}</Text>
          <Text style={styles.address}>{job.address || "No address added"}</Text>
          {job.agreed_price ? (
            <Text style={styles.price}>{job.currency || "USD"} {job.agreed_price}</Text>
          ) : null}
          <View style={styles.paymentSummary}>
            <View style={styles.paymentSummaryItem}>
              <Text style={styles.infoLabel}>Payment</Text>
              <Text style={styles.infoValue}>{paymentTimingLabel(job.payment_timing)}</Text>
            </View>
            <View style={styles.paymentSummaryItem}>
              <Text style={styles.infoLabel}>Method</Text>
              <Text style={styles.infoValue}>{paymentMethodLabel(job.payment_method)}</Text>
            </View>
            <View style={styles.paymentSummaryItem}>
              <Text style={styles.infoLabel}>Status</Text>
              <Text style={styles.infoValue}>{paymentStatusLabel(job.payment_status)}</Text>
            </View>
          </View>
        </View>

        <View style={styles.actionRow}>
          <Pressable style={[styles.secondaryButton, { borderColor: `${color}55` }]} onPress={openNativeMap}>
            <MaterialCommunityIcons name="navigation-variant-outline" size={18} color={color} />
            <Text style={[styles.secondaryButtonText, { color }]}>Open Route</Text>
          </Pressable>
          {next ? (
            <Pressable style={[styles.primaryButton, { backgroundColor: color }, saving && { opacity: 0.55 }]} onPress={() => updateStatus(next.value)} disabled={saving}>
              {saving ? <ActivityIndicator color="#ffffff" size="small" /> : <MaterialCommunityIcons name={next.icon as any} size={18} color="#ffffff" />}
              <Text style={styles.primaryButtonText}>{next.label}</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 10 },
  loadingText: { fontSize: 12, fontWeight: "800", color: MUTED },
  header: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, backgroundColor: "#ffffff", borderBottomWidth: 1, borderBottomColor: BORDER },
  iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  headerSub: { marginTop: 2, fontSize: 10, fontWeight: "800", color: MUTED },
  mapShell: { height: 330, backgroundColor: "#dbeafe", borderBottomWidth: 1, borderBottomColor: BORDER },
  map: { flex: 1 },
  mapTopOverlay: { position: "absolute", top: 10, left: 10, right: 10, flexDirection: "row", gap: 8 },
  mapChip: { minHeight: 34, maxWidth: "50%", borderRadius: 999, backgroundColor: "rgba(255,255,255,0.94)", borderWidth: 1, borderColor: BORDER, paddingHorizontal: 10, flexDirection: "row", alignItems: "center", gap: 6 },
  mapChipText: { flexShrink: 1, fontSize: 11, fontWeight: "900", color: TEXT },
  mapBottomOverlay: { position: "absolute", left: 10, right: 10, bottom: 10, minHeight: 62, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.96)", borderWidth: 1, borderColor: BORDER, padding: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  mapTitle: { fontSize: 13, fontWeight: "900", color: TEXT },
  mapMeta: { marginTop: 2, fontSize: 10, lineHeight: 15, fontWeight: "800", color: MUTED },
  mapActionButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  mapIconButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  providerMapMarker: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "#ffffff" },
  jobMapMarker: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: GREEN, borderWidth: 3, borderColor: "#ffffff" },
  customerMapMarker: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: RED, borderWidth: 3, borderColor: "#ffffff" },
  trackingMapWrap: { overflow: "hidden", height: 340, borderRadius: 18, borderWidth: 1, borderColor: BORDER, backgroundColor: "#e2e8f0" },
  content: { padding: 12, paddingBottom: 30 },
  sectionRow: { marginTop: 18, marginBottom: 8, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  sectionHeaderRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6, marginBottom: 8 },
  sectionTitle: { fontSize: 14, fontWeight: "900", color: TEXT },
  sectionSub: { marginTop: 2, fontSize: 10, fontWeight: "700", color: MUTED },
  countPill: { overflow: "hidden", borderRadius: 999, backgroundColor: "#ffffff", borderWidth: 1, borderColor: BORDER, paddingHorizontal: 9, paddingVertical: 4, fontSize: 10, fontWeight: "900", color: MUTED },
  emptyCard: { alignItems: "center", backgroundColor: "#ffffff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 18, marginBottom: 10 },
  emptyTitle: { marginTop: 6, fontSize: 14, fontWeight: "900", color: TEXT, textAlign: "center" },
  emptyText: { marginTop: 4, fontSize: 11, lineHeight: 16, fontWeight: "700", color: MUTED, textAlign: "center" },
  providerCard: { minHeight: 84, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", padding: 12, marginBottom: 8, flexDirection: "row", alignItems: "center", gap: 10 },
  avatarCircle: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 16, fontWeight: "900" },
  providerTop: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 3 },
  providerName: { flex: 1, fontSize: 13, fontWeight: "900", color: TEXT },
  providerMeta: { fontSize: 10, lineHeight: 15, fontWeight: "700", color: MUTED },
  statusPill: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3 },
  statusPillText: { fontSize: 9, fontWeight: "900" },
  label: { marginTop: 16, marginBottom: 7, fontSize: 12, fontWeight: "900", color: TEXT },
  optionGrid: { gap: 8 },
  paymentOption: { minHeight: 64, borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", padding: 11, flexDirection: "row", alignItems: "center", gap: 10 },
  paymentOptionTitle: { fontSize: 12, fontWeight: "900", color: TEXT },
  paymentOptionSub: { marginTop: 2, fontSize: 10, lineHeight: 14, fontWeight: "700", color: MUTED },
  paymentMethodRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  paymentMethodButton: { minHeight: 38, borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", paddingHorizontal: 11, flexDirection: "row", alignItems: "center", gap: 6 },
  paymentMethodText: { fontSize: 10, fontWeight: "900", color: TEXT },
  addressCard: { borderRadius: 16, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", overflow: "hidden" },
  addressInput: { minHeight: 86, paddingHorizontal: 13, paddingVertical: 12, fontSize: 13, fontWeight: "700", color: TEXT },
  addressActions: { flexDirection: "row", gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: BORDER },
  secondaryButton: { flex: 1, minHeight: 40, borderRadius: 999, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, backgroundColor: "#ffffff" },
  secondaryButtonText: { fontSize: 11, fontWeight: "900" },
  urgencyRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  urgencyButton: { minHeight: 39, borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", paddingHorizontal: 11, flexDirection: "row", alignItems: "center", gap: 6 },
  urgencyText: { fontSize: 11, fontWeight: "900", color: TEXT },
  input: { minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "#f8fafc", paddingHorizontal: 12, paddingVertical: 10, marginTop: 8, fontSize: 12, fontWeight: "700", color: TEXT },
  multiline: { minHeight: 96 },
  submitButton: { marginTop: 18, minHeight: 50, borderRadius: 999, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  submitText: { fontSize: 14, fontWeight: "900", color: "#ffffff" },
  composer: { backgroundColor: "#ffffff", borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 12, marginBottom: 16 },
  composerHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  composerIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  visibilityRow: { flexDirection: "row", gap: 8, marginTop: 10 },
  visibilityButton: { flex: 1, minHeight: 40, borderRadius: 999, borderWidth: 1, borderColor: BORDER, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, backgroundColor: "#ffffff" },
  visibilityButtonActive: { backgroundColor: TEXT, borderColor: TEXT },
  visibilityText: { fontSize: 11, fontWeight: "900", color: MUTED },
  visibilityTextActive: { color: "#ffffff" },
  saveButton: { marginTop: 10, minHeight: 46, borderRadius: 999, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
  saveButtonText: { fontSize: 12, fontWeight: "900", color: "#ffffff" },
  jobCard: { backgroundColor: "#ffffff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 13, marginBottom: 8 },
  postCard: { backgroundColor: "#ffffff", borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 13, marginBottom: 8 },
  jobTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 6 },
  statusText: { fontSize: 10, fontWeight: "900" },
  dateText: { fontSize: 10, fontWeight: "700", color: MUTED },
  jobTitle: { flex: 1, fontSize: 13, fontWeight: "900", color: TEXT },
  jobSub: { fontSize: 11, fontWeight: "700", color: MUTED },
  postCaption: { marginTop: 2, marginBottom: 6, fontSize: 11, lineHeight: 16, fontWeight: "700", color: MUTED },
  postBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
  postBadgeText: { fontSize: 9, fontWeight: "900" },
  statusCard: { backgroundColor: "#ffffff", borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 14, marginTop: 12 },
  statusTop: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12 },
  statusIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  statusTitle: { fontSize: 14, fontWeight: "900" },
  statusSub: { marginTop: 2, fontSize: 11, lineHeight: 16, fontWeight: "700", color: MUTED },
  infoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  infoBox: { flexGrow: 1, flexBasis: "46%", minHeight: 62, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "#f8fafc", padding: 10, justifyContent: "center" },
  infoLabel: { fontSize: 9, fontWeight: "900", color: MUTED, textTransform: "uppercase", marginBottom: 3 },
  infoValue: { fontSize: 12, fontWeight: "900", color: TEXT },
  description: { fontSize: 13, fontWeight: "900", color: TEXT, lineHeight: 18 },
  address: { marginTop: 6, fontSize: 11, lineHeight: 16, fontWeight: "700", color: MUTED },
  completionCard: { marginTop: 10, borderRadius: 18, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", padding: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  completionTitle: { fontSize: 13, fontWeight: "900", color: TEXT },
  completionText: { marginTop: 2, fontSize: 10, lineHeight: 14, fontWeight: "700", color: MUTED },
  completeButton: { minHeight: 38, borderRadius: 999, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  completeButtonText: { fontSize: 11, fontWeight: "900", color: "#ffffff" },
  timeline: { marginTop: 12, borderRadius: 18, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", padding: 14 },
  timelineRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 31 },
  timelineDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: "#cbd5e1", backgroundColor: "#ffffff" },
  timelineText: { fontSize: 11, fontWeight: "900", color: MUTED },
  summaryCard: { backgroundColor: "#ffffff", borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 14, marginTop: 12 },
  paymentSummary: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  paymentSummaryItem: { flexGrow: 1, flexBasis: "30%", minWidth: 92, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "#f8fafc", padding: 9 },
  metaText: { fontSize: 10, fontWeight: "800", color: MUTED },
  price: { marginTop: 8, fontSize: 12, fontWeight: "900", color: GREEN },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  primaryButton: { flex: 1, minHeight: 46, borderRadius: 999, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  primaryButtonText: { fontSize: 12, fontWeight: "900", color: "#ffffff" },
});
