import { supabase } from "../lib/supabase";

export type BerriesLiveRole = "customer" | "driver";

export type LivePositionInput = {
  requestId: string;
  providerId?: string | null;
  userId: string;
  role: BerriesLiveRole;
  latitude: number;
  longitude: number;
  heading?: number | null;
  speed?: number | null;
  accuracy?: number | null;
  isOnline?: boolean;
};

export async function upsertLivePosition(input: LivePositionInput) {
  const { data: existing, error: findError } = await supabase
    .from("berries_live_positions")
    .select("id")
    .eq("request_id", input.requestId)
    .eq("user_id", input.userId)
    .eq("role", input.role)
    .maybeSingle();

  if (findError) throw findError;

  const payload = {
    request_id: input.requestId,
    provider_id: input.providerId ?? null,
    user_id: input.userId,
    role: input.role,
    latitude: input.latitude,
    longitude: input.longitude,
    heading: input.heading ?? 0,
    speed: input.speed ?? 0,
    accuracy: input.accuracy ?? null,
    is_online: input.isOnline ?? true,
    updated_at: new Date().toISOString(),
  };

  if (existing?.id) {
    const { data, error } = await supabase
      .from("berries_live_positions")
      .update(payload)
      .eq("id", existing.id)
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from("berries_live_positions")
    .insert(payload)
    .select("*")
    .single();

  if (error) throw error;
  return data;
}

export async function getLivePositions(requestId: string) {
  const { data, error } = await supabase
    .from("berries_live_positions")
    .select("*")
    .eq("request_id", requestId)
    .order("updated_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function getDriverLivePosition(requestId: string) {
  const { data, error } = await supabase
    .from("berries_live_positions")
    .select("*")
    .eq("request_id", requestId)
    .eq("role", "driver")
    .eq("is_online", true)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function getCustomerLivePosition(requestId: string) {
  const { data, error } = await supabase
    .from("berries_live_positions")
    .select("*")
    .eq("request_id", requestId)
    .eq("role", "customer")
    .eq("is_online", true)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function markLivePositionOffline(params: {
  requestId: string;
  userId: string;
  role: BerriesLiveRole;
}) {
  const { data, error } = await supabase
    .from("berries_live_positions")
    .update({
      is_online: false,
      updated_at: new Date().toISOString(),
    })
    .eq("request_id", params.requestId)
    .eq("user_id", params.userId)
    .eq("role", params.role)
    .select("*");

  if (error) throw error;
  return data ?? [];
}

export function subscribeToLivePositions(
  requestId: string,
  onChange: (position: any) => void
) {
  const channel = supabase
    .channel(`berries-live-positions-${requestId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "berries_live_positions",
        filter: `request_id=eq.${requestId}`,
      },
      (payload) => {
        onChange(payload.new);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

export function calculateDistanceMeters(
  pointA: { latitude: number; longitude: number },
  pointB: { latitude: number; longitude: number }
) {
  const earthRadius = 6371000;

  const lat1 = (pointA.latitude * Math.PI) / 180;
  const lat2 = (pointB.latitude * Math.PI) / 180;
  const deltaLat = ((pointB.latitude - pointA.latitude) * Math.PI) / 180;
  const deltaLng = ((pointB.longitude - pointA.longitude) * Math.PI) / 180;

  const a =
    Math.sin(deltaLat / 2) * Math.sin(deltaLat / 2) +
    Math.cos(lat1) *
      Math.cos(lat2) *
      Math.sin(deltaLng / 2) *
      Math.sin(deltaLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return earthRadius * c;
}

export function isDriverNearCustomer(params: {
  driverLatitude: number;
  driverLongitude: number;
  customerLatitude: number;
  customerLongitude: number;
  thresholdMeters?: number;
}) {
  const distance = calculateDistanceMeters(
    {
      latitude: params.driverLatitude,
      longitude: params.driverLongitude,
    },
    {
      latitude: params.customerLatitude,
      longitude: params.customerLongitude,
    }
  );

  return distance <= (params.thresholdMeters ?? 80);
}