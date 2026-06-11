import { supabase } from "../lib/supabase";

export type NavigationEventType =
  | "route_started"
  | "route_updated"
  | "reroute_started"
  | "reroute_completed"
  | "turn_instruction"
  | "lane_guidance"
  | "driver_near_customer"
  | "arrived_pickup"
  | "trip_started"
  | "arrived_destination"
  | "trip_completed"
  | "navigation_error";

export type NavigationEventInput = {
  requestId: string;
  providerId?: string | null;
  routeSessionId?: string | null;
  eventType: NavigationEventType;
  message?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  distanceToNextTurnMeters?: number | null;
  distanceToDestinationMeters?: number | null;
};

export async function createNavigationEvent(input: NavigationEventInput) {
  const { data, error } = await supabase
    .from("berries_navigation_events")
    .insert({
      request_id: input.requestId,
      provider_id: input.providerId ?? null,
      route_session_id: input.routeSessionId ?? null,
      event_type: input.eventType,
      message: input.message ?? null,
      latitude: input.latitude ?? null,
      longitude: input.longitude ?? null,
      distance_to_next_turn_meters: input.distanceToNextTurnMeters ?? null,
      distance_to_destination_meters:
        input.distanceToDestinationMeters ?? null,
    })
    .select("*")
    .single();

  if (error) throw error;
  return data;
}

export async function getNavigationEvents(requestId: string) {
  const { data, error } = await supabase
    .from("berries_navigation_events")
    .select("*")
    .eq("request_id", requestId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export function subscribeToNavigationEvents(
  requestId: string,
  onEvent: (event: any) => void
) {
  const channel = supabase
    .channel(`berries-navigation-events-${requestId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "berries_navigation_events",
        filter: `request_id=eq.${requestId}`,
      },
      (payload) => {
        onEvent(payload.new);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}