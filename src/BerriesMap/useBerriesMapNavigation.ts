import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import {
  createRouteSession,
  getActiveRouteSession,
  updateRouteSessionProgress,
  closeRouteSession,
} from "./BerriesRouteSessions";
import {
  upsertLivePosition,
  getDriverLivePosition,
  getCustomerLivePosition,
  subscribeToLivePositions,
} from "./BerriesLiveTracking";
import {
  createNavigationEvent,
  subscribeToNavigationEvents,
} from "./BerriesNavigationEvents";
import {
  logVoiceInstruction,
  logVoicePlayed,
  logVoiceError,
} from "./BerriesVoiceEvents";
import {
  logOnline,
  logOffline,
  logSlowNetwork,
  measureSupabaseLatency,
} from "./BerriesNetworkHealth";

type Role = "customer" | "driver";

type Point = {
  latitude: number;
  longitude: number;
};

type UseBerriesMapNavigationParams = {
  requestId: string;
  providerId?: string | null;
  role: Role;
};

export function useBerriesMapNavigation({
  requestId,
  providerId,
  role,
}: UseBerriesMapNavigationParams) {
  const [userId, setUserId] = useState<string | null>(null);
  const [activeRoute, setActiveRoute] = useState<any>(null);
  const [driverPosition, setDriverPosition] = useState<any>(null);
  const [customerPosition, setCustomerPosition] = useState<any>(null);
  const [lastNavigationEvent, setLastNavigationEvent] = useState<any>(null);
  const [networkStatus, setNetworkStatus] = useState<
    "online" | "slow" | "offline" | "unknown"
  >("unknown");

  const routeSessionIdRef = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;

    async function loadUser() {
      const { data } = await supabase.auth.getUser();
      if (!mounted) return;
      setUserId(data.user?.id ?? null);
    }

    loadUser();

    return () => {
      mounted = false;
    };
  }, []);

  const refreshRoute = useCallback(async () => {
    if (!requestId) return null;

    const route = await getActiveRouteSession(requestId);
    setActiveRoute(route);
    routeSessionIdRef.current = route?.id ?? null;

    return route;
  }, [requestId]);

  const refreshPositions = useCallback(async () => {
    if (!requestId) return;

    const [driver, customer] = await Promise.all([
      getDriverLivePosition(requestId),
      getCustomerLivePosition(requestId),
    ]);

    setDriverPosition(driver);
    setCustomerPosition(customer);
  }, [requestId]);

  const startRoute = useCallback(
    async (params: {
      routeMode: "pickup" | "dropoff" | "reroute" | "preview" | "navigation";
      origin: Point;
      destination: Point;
      routePolyline?: any;
      distanceMeters?: number | null;
      durationSeconds?: number | null;
      trafficDelaySeconds?: number | null;
    }) => {
      const route = await createRouteSession({
        requestId,
        providerId: providerId ?? null,
        routeMode: params.routeMode,
        originLatitude: params.origin.latitude,
        originLongitude: params.origin.longitude,
        destinationLatitude: params.destination.latitude,
        destinationLongitude: params.destination.longitude,
        routePolyline: params.routePolyline ?? null,
        remainingPolyline: params.routePolyline ?? null,
        traveledPolyline: [],
        distanceMeters: params.distanceMeters ?? null,
        durationSeconds: params.durationSeconds ?? null,
        trafficDelaySeconds: params.trafficDelaySeconds ?? 0,
      });

      setActiveRoute(route);
      routeSessionIdRef.current = route.id;

      await createNavigationEvent({
        requestId,
        providerId: providerId ?? null,
        routeSessionId: route.id,
        eventType: "route_started",
        message: "Navigation route started",
        latitude: params.origin.latitude,
        longitude: params.origin.longitude,
        distanceToDestinationMeters: params.distanceMeters ?? null,
      });

      return route;
    },
    [requestId, providerId]
  );

  const updateMyPosition = useCallback(
    async (params: {
      latitude: number;
      longitude: number;
      heading?: number | null;
      speed?: number | null;
      accuracy?: number | null;
    }) => {
      if (!userId) return null;

      const position = await upsertLivePosition({
        requestId,
        providerId: providerId ?? null,
        userId,
        role,
        latitude: params.latitude,
        longitude: params.longitude,
        heading: params.heading ?? 0,
        speed: params.speed ?? 0,
        accuracy: params.accuracy ?? null,
        isOnline: true,
      });

      if (role === "driver") setDriverPosition(position);
      if (role === "customer") setCustomerPosition(position);

      return position;
    },
    [requestId, providerId, role, userId]
  );

  const updateRouteProgress = useCallback(
    async (params: {
      remainingPolyline?: any;
      traveledPolyline?: any;
      distanceMeters?: number | null;
      durationSeconds?: number | null;
      trafficDelaySeconds?: number | null;
    }) => {
      const routeSessionId = routeSessionIdRef.current;
      if (!routeSessionId) return null;

      const route = await updateRouteSessionProgress({
        routeSessionId,
        remainingPolyline: params.remainingPolyline,
        traveledPolyline: params.traveledPolyline,
        distanceMeters: params.distanceMeters,
        durationSeconds: params.durationSeconds,
        trafficDelaySeconds: params.trafficDelaySeconds,
      });

      setActiveRoute(route);
      return route;
    },
    []
  );

  const sendNavigationEvent = useCallback(
    async (params: {
      eventType:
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
      message?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      distanceToNextTurnMeters?: number | null;
      distanceToDestinationMeters?: number | null;
    }) => {
      const event = await createNavigationEvent({
        requestId,
        providerId: providerId ?? null,
        routeSessionId: routeSessionIdRef.current,
        eventType: params.eventType,
        message: params.message ?? null,
        latitude: params.latitude ?? null,
        longitude: params.longitude ?? null,
        distanceToNextTurnMeters: params.distanceToNextTurnMeters ?? null,
        distanceToDestinationMeters:
          params.distanceToDestinationMeters ?? null,
      });

      setLastNavigationEvent(event);
      return event;
    },
    [requestId, providerId]
  );

  const speakAndLog = useCallback(
    async (params: {
      message: string;
      language?: string | null;
      latitude?: number | null;
      longitude?: number | null;
    }) => {
      if (!userId) return;

      try {
        await logVoiceInstruction({
          requestId,
          userId,
          providerId: providerId ?? null,
          routeSessionId: routeSessionIdRef.current,
          message: params.message,
          language: params.language ?? "en",
          latitude: params.latitude ?? null,
          longitude: params.longitude ?? null,
        });

        await logVoicePlayed({
          requestId,
          userId,
          providerId: providerId ?? null,
          routeSessionId: routeSessionIdRef.current,
          message: params.message,
        });
      } catch (error: any) {
        await logVoiceError({
          requestId,
          userId,
          providerId: providerId ?? null,
          routeSessionId: routeSessionIdRef.current,
          errorMessage: error?.message ?? "Voice logging failed",
        });
      }
    },
    [requestId, providerId, userId]
  );

  const checkNetwork = useCallback(async () => {
    if (!userId) return;

    const result = await measureSupabaseLatency();

    if (!result.ok) {
      setNetworkStatus("offline");
      await logOffline({
        requestId,
        userId,
        lastError: result.error,
      });
      return;
    }

    if (result.latencyMs > 1200) {
      setNetworkStatus("slow");
      await logSlowNetwork({
        requestId,
        userId,
        latencyMs: result.latencyMs,
      });
      return;
    }

    setNetworkStatus("online");
    await logOnline({
      requestId,
      userId,
      latencyMs: result.latencyMs,
    });
  }, [requestId, userId]);

  const finishRoute = useCallback(async () => {
    const routeSessionId = routeSessionIdRef.current;
    if (!routeSessionId) return null;

    const route = await closeRouteSession({
      routeSessionId,
      status: "completed",
    });

    await sendNavigationEvent({
      eventType: "trip_completed",
      message: "Trip completed",
    });

    setActiveRoute(route);
    routeSessionIdRef.current = null;

    return route;
  }, [sendNavigationEvent]);

  useEffect(() => {
    if (!requestId) return;

    refreshRoute();
    refreshPositions();

    const unsubscribePositions = subscribeToLivePositions(requestId, (pos) => {
      if (pos?.role === "driver") setDriverPosition(pos);
      if (pos?.role === "customer") setCustomerPosition(pos);
    });

    const unsubscribeEvents = subscribeToNavigationEvents(requestId, (event) => {
      setLastNavigationEvent(event);
    });

    const routeChannel = supabase
  .channel(`berries-route-session-${requestId}`)
  .on(
    "postgres_changes",
    {
      event: "*",
      schema: "public",
      table: "berries_route_sessions",
      filter: `request_id=eq.${requestId}`,
    },
    async () => {
      await refreshRoute();
    }
  )
  .subscribe();

    return () => {
  unsubscribePositions();
  unsubscribeEvents();
  supabase.removeChannel(routeChannel);
};
  }, [requestId, refreshRoute, refreshPositions]);

  return {
    userId,
    activeRoute,
    driverPosition,
    customerPosition,
    lastNavigationEvent,
    networkStatus,

    refreshRoute,
    refreshPositions,
    startRoute,
    updateMyPosition,
    updateRouteProgress,
    sendNavigationEvent,
    speakAndLog,
    checkNetwork,
    finishRoute,
  };
}