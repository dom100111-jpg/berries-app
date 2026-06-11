// src/BerriesMap/BerriesMapBackend.ts

import { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import {
  BerriesLatLng,
  BerriesRoute,
} from "../BerriesNavigation/NavigationTypes";

type MapRole = "customer" | "driver";
type NetworkStatus = "online" | "slow" | "offline" | "unknown";

export class BerriesMapBackend {
  private client: SupabaseClient;

  constructor(client: SupabaseClient = supabase) {
    this.client = client;
  }

  async createMapSession(params: {
    requestId: string;
    userId: string;
    role: MapRole;
    mode: string;
  }) {
    const { data, error } = await this.client
      .from("berries_map_sessions")
      .insert({
        request_id: params.requestId,
        user_id: params.userId,
        role: params.role,
        mode: params.mode,
        is_active: true,
        updated_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async updateMapSession(params: {
    sessionId: string;
    mode?: string;
    isActive?: boolean;
  }) {
    const patch: any = {
      updated_at: new Date().toISOString(),
    };

    if (params.mode !== undefined) patch.mode = params.mode;
    if (params.isActive !== undefined) patch.is_active = params.isActive;

    const { data, error } = await this.client
      .from("berries_map_sessions")
      .update(patch)
      .eq("id", params.sessionId)
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async saveLivePosition(params: {
    requestId: string;
    userId: string;
    role: MapRole;
    point: BerriesLatLng;
    providerId?: string | null;
    heading?: number | null;
    speed?: number | null;
    accuracy?: number | null;
  }) {
    const { data, error } = await this.client
      .from("berries_live_positions")
      .insert({
        request_id: params.requestId,
        provider_id: params.providerId || null,
        user_id: params.userId,
        role: params.role,
        latitude: params.point.latitude,
        longitude: params.point.longitude,
        heading: params.heading || 0,
        speed: params.speed || 0,
        accuracy: params.accuracy || null,
        is_online: true,
        updated_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async saveRouteSession(params: {
    requestId: string;
    providerId?: string | null;
    routeMode: string;
    route: BerriesRoute;
  }) {
    const { data, error } = await this.client
      .from("berries_route_sessions")
      .insert({
        request_id: params.requestId,
        provider_id: params.providerId || null,
        status: "active",
        route_mode: params.routeMode,

        origin_latitude: params.route.origin.latitude,
        origin_longitude: params.route.origin.longitude,
        destination_latitude: params.route.destination.latitude,
        destination_longitude: params.route.destination.longitude,

        route_provider: params.route.provider || "google_routes",
        route_polyline: params.route.coords || [],
        remaining_polyline: params.route.remainingCoords || params.route.coords || [],
        traveled_polyline: params.route.traveledCoords || [],

        distance_meters: params.route.distanceMeters || 0,
        duration_seconds: params.route.durationSeconds || 0,
        traffic_delay_seconds: params.route.trafficDelaySeconds || 0,

        updated_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async updateRouteProgress(params: {
    routeSessionId: string;
    remainingCoords: BerriesLatLng[];
    traveledCoords: BerriesLatLng[];
    distanceMeters?: number | null;
    durationSeconds?: number | null;
  }) {
    const patch: any = {
      remaining_polyline: params.remainingCoords,
      traveled_polyline: params.traveledCoords,
      updated_at: new Date().toISOString(),
    };

    if (params.distanceMeters !== undefined) {
      patch.distance_meters = params.distanceMeters;
    }

    if (params.durationSeconds !== undefined) {
      patch.duration_seconds = params.durationSeconds;
    }

    const { data, error } = await this.client
      .from("berries_route_sessions")
      .update(patch)
      .eq("id", params.routeSessionId)
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async completeRouteSession(routeSessionId: string) {
    const { data, error } = await this.client
      .from("berries_route_sessions")
      .update({
        status: "completed",
        updated_at: new Date().toISOString(),
      })
      .eq("id", routeSessionId)
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async logNavigationEvent(params: {
    requestId: string;
    providerId?: string | null;
    routeSessionId?: string | null;
    eventType: string;
    message?: string | null;
    point?: BerriesLatLng | null;
    distanceToNextTurnMeters?: number | null;
    distanceToDestinationMeters?: number | null;
  }) {
    const { data, error } = await this.client
      .from("berries_navigation_events")
      .insert({
        request_id: params.requestId,
        provider_id: params.providerId || null,
        route_session_id: params.routeSessionId || null,
        event_type: params.eventType,
        message: params.message || null,
        latitude: params.point?.latitude || null,
        longitude: params.point?.longitude || null,
        distance_to_next_turn_meters: params.distanceToNextTurnMeters || null,
        distance_to_destination_meters: params.distanceToDestinationMeters || null,
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async logNetworkHealth(params: {
    requestId?: string | null;
    userId: string;
    status: NetworkStatus;
    latencyMs?: number | null;
    lastError?: string | null;
  }) {
    const { data, error } = await this.client
      .from("berries_network_health")
      .insert({
        request_id: params.requestId || null,
        user_id: params.userId,
        status: params.status,
        latency_ms: params.latencyMs || null,
        last_error: params.lastError || null,
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async createNavigationSession(params: {
    requestId: string;
    providerId?: string | null;
    navigationMode: string;
  }) {
    const { data, error } = await this.client
      .from("transport_navigation_sessions")
      .insert({
        request_id: params.requestId,
        provider_id: params.providerId || null,
        navigation_mode: params.navigationMode,
        status: "active",
        started_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async createTransportRoute(params: {
    navigationSessionId: string;
    requestId: string;
    providerId?: string | null;
    routeMode: string;
    route: BerriesRoute;
  }) {
    const { data, error } = await this.client
      .from("transport_routes")
      .insert({
        navigation_session_id: params.navigationSessionId,
        request_id: params.requestId,
        provider_id: params.providerId || null,

        route_mode: params.routeMode,

        origin_latitude: params.route.origin.latitude,
        origin_longitude: params.route.origin.longitude,
        destination_latitude: params.route.destination.latitude,
        destination_longitude: params.route.destination.longitude,

        route_provider: params.route.provider || "berries",
        route_polyline: params.route.coords || [],

        distance_meters: params.route.distanceMeters || 0,
        duration_seconds: params.route.durationSeconds || 0,
        traffic_delay_seconds: params.route.trafficDelaySeconds || 0,

        status: "active",
        updated_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async saveRouteSnapshot(params: {
    routeId: string;
    point: BerriesLatLng;
    heading?: number | null;
    speed?: number | null;
  }) {
    const { data, error } = await this.client
      .from("transport_route_snapshots")
      .insert({
        route_id: params.routeId,
        latitude: params.point.latitude,
        longitude: params.point.longitude,
        heading: params.heading || 0,
        speed: params.speed || 0,
        captured_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async saveVoiceInstruction(params: {
    requestId: string;
    routeId?: string | null;
    message: string;
    distanceMeters?: number | null;
  }) {
    const { data, error } = await this.client
      .from("transport_navigation_voice")
      .insert({
        request_id: params.requestId,
        route_id: params.routeId || null,
        instruction_text: params.message,
        distance_meters: params.distanceMeters || null,
        spoken_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async saveSupervisorEvent(params: {
    requestId: string;
    eventType: string;
    message?: string | null;
    point?: BerriesLatLng | null;
  }) {
    const { data, error } = await this.client
      .from("transport_supervisor_events")
      .insert({
        request_id: params.requestId,
        event_type: params.eventType,
        message: params.message || null,
        latitude: params.point?.latitude || null,
        longitude: params.point?.longitude || null,
        created_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  async saveTrafficEvent(params: {
    requestId: string;
    routeId?: string | null;
    severity: string;
    description: string;
  }) {
    const { data, error } = await this.client
      .from("transport_traffic_reports")
      .insert({
        request_id: params.requestId,
        route_id: params.routeId || null,
        severity: params.severity,
        description: params.description,
        reported_at: new Date().toISOString(),
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }
}

export const berriesMapBackend = new BerriesMapBackend();