// src/hooks/useBerriesMapNavigation.ts
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

import {
  createRouteSession,
  getActiveRouteSession,
  updateRouteSessionProgress,
  closeRouteSession,
} from "../BerriesMap/BerriesRouteSessions";

import { BerriesLiveNavigationSession } from "../BerriesNavigation/BerriesLiveNavigationSession";

import {
  upsertLivePosition,
  getDriverLivePosition,
  getCustomerLivePosition,
  subscribeToLivePositions,
} from "../BerriesMap/BerriesLiveTracking";

import {
  createNavigationEvent,
  subscribeToNavigationEvents,
} from "../BerriesMap/BerriesNavigationEvents";

import {
  logVoiceInstruction,
  logVoicePlayed,
  logVoiceError,
} from "../BerriesMap/BerriesVoiceEvents";

import {
  logOnline,
  logOffline,
  logSlowNetwork,
  measureSupabaseLatency,
} from "../BerriesMap/BerriesNetworkHealth";

type Role = "customer" | "driver";

type Point = {
  latitude: number;
  longitude: number;
};

type LiveNavigationMode = "preview" | "to_pickup" | "to_dropoff" | "rerouting";

type RouteMode = "pickup" | "dropoff" | "reroute" | "preview" | "navigation";

type NavigationEventType =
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

type NetworkStatus = "online" | "slow" | "offline" | "unknown";

type UseBerriesMapNavigationParams = {
  requestId: string;
  providerId?: string | null;
  role: Role;
};

type StartRouteParams = {
  routeMode: RouteMode;
  origin: Point;
  destination: Point;
  routePolyline?: any;
  distanceMeters?: number | null;
  durationSeconds?: number | null;
  trafficDelaySeconds?: number | null;
};

type UpdatePositionParams = {
  latitude: number;
  longitude: number;
  heading?: number | null;
  speed?: number | null;
  accuracy?: number | null;
  timestamp?: number | null;
  source?: "gps" | "realtime" | "manual";
};

function isValidPoint(value: any): value is Point {
  return (
    value &&
    typeof value.latitude === "number" &&
    typeof value.longitude === "number" &&
    Number.isFinite(value.latitude) &&
    Number.isFinite(value.longitude) &&
    Math.abs(value.latitude) <= 90 &&
    Math.abs(value.longitude) <= 180 &&
    !(value.latitude === 0 && value.longitude === 0)
  );
}

function normalizePolyline(value: any): Point[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isValidPoint);
}

function buildPositionRow(params: {
  point: Point;
  heading: number;
  speed?: number | null;
  accuracy?: number | null;
  requestId: string;
  providerId?: string | null;
  role: Role;
}) {
  return {
    request_id: params.requestId,
    provider_id: params.providerId ?? null,
    role: params.role,
    latitude: params.point.latitude,
    longitude: params.point.longitude,
    heading: Number.isFinite(Number(params.heading)) ? Number(params.heading) : 0,
    speed: params.speed ?? 0,
    accuracy: params.accuracy ?? null,
    is_online: true,
    updated_at: new Date().toISOString(),
  };
}

function getSnapshotFromState(state: any) {
  return state?.snapshot ?? state?.navigationSnapshot ?? state ?? null;
}

function getLastNavigationUpdate(session: any) {
  try {
    const engine = typeof session?.getEngine === "function" ? session.getEngine() : null;
    if (engine && typeof engine.getLastUpdate === "function") {
      return engine.getLastUpdate();
    }
  } catch {}

  return null;
}

function getPointFromNavigationState(state: any, params: UpdatePositionParams): Point {
  const snapshot = getSnapshotFromState(state);
  const lastUpdate = getLastNavigationUpdate(state?.session ?? null);

  const point =
    lastUpdate?.anchor?.markerPosition ??
    lastUpdate?.motion?.position ??
    snapshot?.anchor?.markerPosition ??
    snapshot?.motion?.position ??
    snapshot?.matchedPosition?.point ??
    snapshot?.matchedPosition?.coordinate ??
    snapshot?.currentPoint ??
    snapshot?.position ??
    {
      latitude: params.latitude,
      longitude: params.longitude,
    };

  return isValidPoint(point)
    ? point
    : {
        latitude: params.latitude,
        longitude: params.longitude,
      };
}

function getHeadingFromNavigationState(state: any, params: UpdatePositionParams): number {
  const snapshot = getSnapshotFromState(state);
  const lastUpdate = getLastNavigationUpdate(state?.session ?? null);

  const heading =
    lastUpdate?.anchor?.heading ??
    lastUpdate?.motion?.heading ??
    snapshot?.anchor?.heading ??
    snapshot?.motion?.heading ??
    snapshot?.heading ??
    params.heading ??
    0;

  const value = Number(heading);
  return Number.isFinite(value) ? value : 0;
}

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
  const [networkStatus, setNetworkStatus] = useState<NetworkStatus>("unknown");

  const routeSessionIdRef = useRef<string | null>(null);
  const liveNavigationSessionRef = useRef<any>(new BerriesLiveNavigationSession());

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

  useEffect(() => {
    const session = liveNavigationSessionRef.current;

    if (typeof session?.configure === "function") {
      session.configure({
        requestId,
        providerId: providerId ?? null,
        mode: role === "driver" ? "to_pickup" : "preview",
      });
    }
  }, [requestId, providerId, role]);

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
    async (params: StartRouteParams) => {
      if (!requestId) return null;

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
      routeSessionIdRef.current = route?.id ?? null;

      if (route?.id) {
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
      }

      return route;
    },
    [requestId, providerId]
  );

  const updateMyPosition = useCallback(
    async (params: UpdatePositionParams) => {
      if (!requestId || !userId) return null;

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
      eventType: NavigationEventType;
      message?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      distanceToNextTurnMeters?: number | null;
      distanceToDestinationMeters?: number | null;
    }) => {
      if (!requestId) return null;

      const event = await createNavigationEvent({
        requestId,
        providerId: providerId ?? null,
        routeSessionId: routeSessionIdRef.current,
        eventType: params.eventType,
        message: params.message ?? null,
        latitude: params.latitude ?? null,
        longitude: params.longitude ?? null,
        distanceToNextTurnMeters: params.distanceToNextTurnMeters ?? null,
        distanceToDestinationMeters: params.distanceToDestinationMeters ?? null,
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
      if (!requestId || !userId) return;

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
    if (!requestId || !userId) return;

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

  const startLiveNavigation = useCallback(
    async (params: {
      route: any;
      mode?: LiveNavigationMode;
    }) => {
      const session = liveNavigationSessionRef.current;
      const mode = params.mode ?? (role === "driver" ? "to_pickup" : "preview");

      if (typeof session?.configure === "function") {
        session.configure({
          requestId,
          providerId: providerId ?? null,
          mode,
        });
      }

      const state =
        typeof session?.start === "function"
          ? await session.start(params.route, {
              mode,
              requestId,
              providerId: providerId ?? null,
            })
          : null;

      setActiveRoute((prev: any) => ({
        ...(prev || {}),
        route: params.route,
        mode,
      }));

      return state;
    },
    [requestId, providerId, role]
  );

  const updateLiveNavigationPosition = useCallback(
    async (params: UpdatePositionParams) => {
      const session = liveNavigationSessionRef.current;

      const state =
        typeof session?.updatePosition === "function"
          ? await session.updatePosition({
              latitude: params.latitude,
              longitude: params.longitude,
              heading: params.heading ?? null,
              speed: params.speed ?? 0,
              accuracy: params.accuracy ?? null,
              timestamp: params.timestamp ?? Date.now(),
              source: params.source ?? "gps",
            })
          : null;

      const snapshot = getSnapshotFromState(state);
      const lastUpdate = getLastNavigationUpdate(session);

      const point =
        lastUpdate?.anchor?.markerPosition ??
        lastUpdate?.motion?.position ??
        snapshot?.anchor?.markerPosition ??
        snapshot?.motion?.position ??
        snapshot?.matchedPosition?.point ??
        snapshot?.matchedPosition?.coordinate ??
        snapshot?.currentPoint ??
        snapshot?.position ??
        {
          latitude: params.latitude,
          longitude: params.longitude,
        };

      const safePoint = isValidPoint(point)
        ? point
        : {
            latitude: params.latitude,
            longitude: params.longitude,
          };

      const rawHeading =
        lastUpdate?.anchor?.heading ??
        lastUpdate?.motion?.heading ??
        snapshot?.anchor?.heading ??
        snapshot?.motion?.heading ??
        snapshot?.heading ??
        params.heading ??
        0;

      const heading = Number.isFinite(Number(rawHeading)) ? Number(rawHeading) : 0;

      const nextPosition = buildPositionRow({
        point: safePoint,
        heading,
        speed: params.speed ?? 0,
        accuracy: params.accuracy ?? null,
        requestId,
        providerId: providerId ?? null,
        role,
      });

      if (role === "driver") setDriverPosition(nextPosition);
      if (role === "customer") setCustomerPosition(nextPosition);

      const remainingPolyline =
        normalizePolyline(snapshot?.remainingRouteCoords).length > 0
          ? normalizePolyline(snapshot?.remainingRouteCoords)
          : normalizePolyline(snapshot?.remainingPolyline);

      const traveledPolyline =
        normalizePolyline(snapshot?.traveledRouteCoords).length > 0
          ? normalizePolyline(snapshot?.traveledRouteCoords)
          : normalizePolyline(snapshot?.traveledPolyline);

      if (remainingPolyline.length > 0 || traveledPolyline.length > 0) {
        setActiveRoute((prev: any) => ({
          ...(prev || {}),
          remaining_polyline: remainingPolyline.length > 0 ? remainingPolyline : prev?.remaining_polyline,
          traveled_polyline: traveledPolyline.length > 0 ? traveledPolyline : prev?.traveled_polyline ?? [],
          distance_meters: snapshot?.remainingDistanceMeters ?? snapshot?.distanceRemainingMeters ?? prev?.distance_meters ?? null,
          duration_seconds: snapshot?.remainingDurationSeconds ?? snapshot?.durationRemainingSeconds ?? prev?.duration_seconds ?? null,
        }));
      }

      const shouldReroute = Boolean(snapshot?.rerouteNeeded || snapshot?.shouldReroute);

      if (shouldReroute && typeof session?.triggerReroute === "function") {
        await session.triggerReroute(safePoint);
      }

      return state;
    },
    [requestId, providerId, role]
  );

  const stopLiveNavigation = useCallback((mode?: "completed" | "cancelled") => {
    const session = liveNavigationSessionRef.current;

    if (typeof session?.stop === "function") {
      session.stop(mode === "cancelled" ? "cancelled" : "completed");
    }
  }, []);

  const getLiveNavigationSession = useCallback(() => {
    return liveNavigationSessionRef.current;
  }, []);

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

    const unsubscribePositions = subscribeToLivePositions(requestId, (pos: any) => {
      if (pos?.role === "driver") setDriverPosition(pos);
      if (pos?.role === "customer") setCustomerPosition(pos);
    });

    const unsubscribeEvents = subscribeToNavigationEvents(requestId, (event: any) => {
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
    startLiveNavigation,
    updateLiveNavigationPosition,
    stopLiveNavigation,
    getLiveNavigationSession,
  };
}
