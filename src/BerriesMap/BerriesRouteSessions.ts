import { supabase } from "../lib/supabase";

export type RouteMode =
  | "pickup"
  | "dropoff"
  | "reroute"
  | "preview"
  | "navigation";

export type RouteStatus =
  | "active"
  | "completed"
  | "cancelled"
  | "failed";

export type BerriesRouteSessionInput = {
  requestId: string;
  providerId?: string | null;
  routeMode: RouteMode;
  originLatitude: number;
  originLongitude: number;
  destinationLatitude: number;
  destinationLongitude: number;
  routePolyline?: any;
  remainingPolyline?: any;
  traveledPolyline?: any;
  distanceMeters?: number | null;
  durationSeconds?: number | null;
  trafficDelaySeconds?: number | null;
};

export async function createRouteSession(input: BerriesRouteSessionInput) {
  const { data, error } = await supabase
    .from("berries_route_sessions")
    .insert({
      request_id: input.requestId,
      provider_id: input.providerId ?? null,
      status: "active",
      route_mode: input.routeMode,
      origin_latitude: input.originLatitude,
      origin_longitude: input.originLongitude,
      destination_latitude: input.destinationLatitude,
      destination_longitude: input.destinationLongitude,
      route_provider: "google_routes",
      route_polyline: input.routePolyline ?? null,
      remaining_polyline: input.remainingPolyline ?? null,
      traveled_polyline: input.traveledPolyline ?? null,
      distance_meters: input.distanceMeters ?? null,
      duration_seconds: input.durationSeconds ?? null,
      traffic_delay_seconds: input.trafficDelaySeconds ?? 0,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .limit(1);

  if (error) throw error;
  return data?.[0] ?? null;
}

export async function getActiveRouteSession(requestId: string) {
  const { data, error } = await supabase
    .from("berries_route_sessions")
    .select("*")
    .eq("request_id", requestId)
    .eq("status", "active")
    .order("created_at", { ascending: false })
    .limit(1);

  if (error) throw error;
  return data?.[0] ?? null;
}

export async function updateRouteSessionProgress(params: {
  routeSessionId: string;
  remainingPolyline?: any;
  traveledPolyline?: any;
  distanceMeters?: number | null;
  durationSeconds?: number | null;
  trafficDelaySeconds?: number | null;
}) {
  const { data, error } = await supabase
    .from("berries_route_sessions")
    .update({
      remaining_polyline: params.remainingPolyline ?? undefined,
      traveled_polyline: params.traveledPolyline ?? undefined,
      distance_meters: params.distanceMeters ?? undefined,
      duration_seconds: params.durationSeconds ?? undefined,
      traffic_delay_seconds: params.trafficDelaySeconds ?? undefined,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.routeSessionId)
    .select("*")
    .limit(1);

  if (error) throw error;
  return data?.[0] ?? null;
}

export async function closeRouteSession(params: {
  routeSessionId: string;
  status?: RouteStatus;
}) {
  const { data, error } = await supabase
    .from("berries_route_sessions")
    .update({
      status: params.status ?? "completed",
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.routeSessionId)
    .select("*")
    .limit(1);

  if (error) throw error;
  return data?.[0] ?? null;
}

export function subscribeToRouteSession(
  requestId: string,
  onChange: (route: any) => void
) {
  const channel = supabase
    .channel(`berries-route-session-${requestId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "berries_route_sessions",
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