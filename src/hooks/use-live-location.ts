import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, AppStateStatus } from "react-native";
import { supabase } from "../lib/supabase";
import type { LocationSubscription } from "expo-location";

// ── Configuration ──────────────────────────────────────────────────
const PUSH_INTERVAL_MS = 15_000;
const STALE_THRESHOLD_MS = 60_000;

// ── Types ────────────────────────────────────────────────────────

export const BERRIES_SERVICES = [
  "ambulance", "babysitting", "bus", "cleaning", "delivery",
  "education", "electrician", "gardening", "logistics",
  "mechanic", "motorcycle", "nursing", "towing", "truck",
] as const;

export type BerriesService = (typeof BERRIES_SERVICES)[number];

interface LocationCoords {
  latitude: number;
  longitude: number;
  heading: number;
  speed: number;
  accuracy: number;
  altitude: number;
}

interface UseLiveLocationOptions {
  providerId: string | null;
  serviceType: BerriesService;
  providerName?: string;
  city?: string;
  enabled?: boolean;
}

interface UseLiveLocationReturn {
  isPushing: boolean;
  coords: LocationCoords | null;
  hasPermission: boolean;
  setOnline: (online: boolean) => Promise<void>;
  pushNow: () => Promise<void>;
  isOnline: boolean;
}

// ── Hook ───────────────────────────────────────────────────────────

export function useLiveLocation(
  opts: UseLiveLocationOptions
): UseLiveLocationReturn {
  const { providerId, serviceType, providerName, city, enabled = true } = opts;

  const [isPushing, setIsPushing] = useState(false);
  const [coords, setCoords] = useState<LocationCoords | null>(null);
  const [hasPermission, setHasPermission] = useState(false);
  const [isOnline, setIsOnline] = useState(enabled);
  const [gpsError, setGpsError] = useState<string | null>(null);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const watcherRef = useRef<LocationSubscription | null>(null);

  // ── Push location to Supabase ──────────────────────────────────
  const pushLocationToDB = useCallback(
    async (loc: LocationCoords, online: boolean) => {
      if (!providerId) return;
      try {
        const { error } = await supabase.rpc("upsert_global_provider_location", {
          p_provider_id: providerId,
          p_service_type: serviceType,
          p_latitude: loc.latitude,
          p_longitude: loc.longitude,
          p_heading: loc.heading,
          p_speed: loc.speed,
          p_accuracy: loc.accuracy,
          p_status: online ? "active" : "offline",
          p_city: city || null,
          p_provider_name: providerName || null,
        });
        if (error && error.code !== "PGRST202") {
          await supabase.from("berries_global_live_monitor").upsert({
            provider_id: providerId,
            service_type: serviceType,
            provider_name: providerName || null,
            latitude: loc.latitude,
            longitude: loc.longitude,
            heading: loc.heading,
            speed: loc.speed,
            accuracy: loc.accuracy,
            altitude: loc.altitude || 0,
            status: online ? "active" : "offline",
            is_online: online,
            city: city || null,
            last_activity_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }, { onConflict: "provider_id, service_type" });
        }
      } catch (e) { console.log("[useLiveLocation] Push failed:", e); }
    },
    [providerId, serviceType, providerName, city]
  );

  // ── Set online/offline ────────────────────────────────────────
  const setOnline = useCallback(
    async (online: boolean) => {
      setIsOnline(online);
      if (!providerId) return;
      try {
        if (!online) {
          await supabase.rpc("set_global_provider_offline", { p_provider_id: providerId, p_service_type: serviceType });
        } else if (coords) {
          await pushLocationToDB(coords, true);
        }
      } catch {
        await supabase.from("berries_global_live_monitor")
          .update({ is_online: online, status: online ? "active" : "offline", updated_at: new Date().toISOString() })
          .eq("provider_id", providerId).eq("service_type", serviceType);
      }
    },
    [providerId, serviceType, coords, pushLocationToDB]
  );

  // ── GPS watch ─────────────────────────────────────────────────
  useEffect(() => {
    if (!enabled || !providerId) return;
    let active = true;
    const startGeolocation = async () => {
      try {
        const expoLocation = await import("expo-location");
        const { requestForegroundPermissionsAsync, watchPositionAsync, Accuracy } = expoLocation;
        const { status } = await requestForegroundPermissionsAsync();
        if (!active) return;
        if (status !== "granted") { setHasPermission(false); setGpsError("Permission denied"); return; }
        setHasPermission(true);
        const subscription = await watchPositionAsync({
          accuracy: Accuracy.Balanced,
          timeInterval: PUSH_INTERVAL_MS,
          distanceInterval: 10,
        }, (location) => {
          const newCoords: LocationCoords = {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            heading: location.coords.heading || 0,
            speed: (location.coords.speed || 0) * 3.6,
            accuracy: location.coords.accuracy || 0,
            altitude: location.coords.altitude || 0,
          };
          setCoords(newCoords);
          setGpsError(null);
          if (!isPushing) { setIsPushing(true); pushLocationToDB(newCoords, isOnline); }
        });
        if (active) watcherRef.current = subscription;
        else subscription.remove();
      } catch (e: any) { if (active) setGpsError(e?.message || "GPS unavailable"); }
    };
    startGeolocation();
    return () => { active = false; watcherRef.current?.remove(); watcherRef.current = null; };
  }, [enabled, providerId, isPushing, isOnline, pushLocationToDB]);

  // ── Interval push ──────────────────────────────────────────────
  useEffect(() => {
    if (!isPushing || !providerId) return;
    intervalRef.current = setInterval(() => { if (coords && isOnline) pushLocationToDB(coords, true); }, PUSH_INTERVAL_MS);
    return () => { if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; } };
  }, [isPushing, providerId, coords, isOnline, pushLocationToDB]);

  // ── AppState ───────────────────────────────────────────────────
  useEffect(() => {
    const handleAppState = (state: AppStateStatus) => {
      if (state === "background" || state === "inactive") {
        if (coords && isOnline) pushLocationToDB(coords, false);
        setIsPushing(false);
      } else if (state === "active" && enabled && providerId) {
        setIsPushing(true);
        if (coords && isOnline) pushLocationToDB(coords, true);
      }
    };
    const sub = AppState.addEventListener("change", handleAppState);
    return () => sub.remove();
  }, [coords, isOnline, enabled, providerId, pushLocationToDB]);

  // ── Cleanup ────────────────────────────────────────────────────
  useEffect(() => {
    return () => { if (providerId) setOnline(false).catch(() => {}); };
  }, [providerId, setOnline]);

  const pushNow = useCallback(async () => {
    if (coords && providerId) await pushLocationToDB(coords, isOnline);
  }, [coords, providerId, isOnline, pushLocationToDB]);

  return { isPushing, coords, hasPermission, setOnline, pushNow, isOnline };
}

export default useLiveLocation;