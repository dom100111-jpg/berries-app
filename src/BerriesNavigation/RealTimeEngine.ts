import { SupabaseClient } from "@supabase/supabase-js";
import { BerriesGpsPosition } from "./NavigationTypes";

export class RealTimeEngine {
  private supabase: SupabaseClient;
  private channels: any[] = [];

  private lastLocationSentAt = 0;
  private lastLatitude = 0;
  private lastLongitude = 0;

  constructor(supabase: SupabaseClient) {
    this.supabase = supabase;
  }

  async saveDriverLocation(
    providerId: string,
    requestId: string,
    position: BerriesGpsPosition
  ) {
    const now = Date.now();

    const movedMeters = this.distanceMeters(
      this.lastLatitude,
      this.lastLongitude,
      position.latitude,
      position.longitude
    );

    const enoughTimePassed =
      now - this.lastLocationSentAt > 1000;

    const enoughMovement =
      movedMeters > 2;

    if (
      this.lastLocationSentAt &&
      !enoughTimePassed &&
      !enoughMovement
    ) {
      return;
    }

    this.lastLocationSentAt = now;
    this.lastLatitude = position.latitude;
    this.lastLongitude = position.longitude;

    const timestamp = new Date().toISOString();

    const { error } = await this.supabase
      .from("transport_live_locations")
      .upsert(
        {
          provider_id: providerId,
          request_id: requestId,

          lat: position.latitude,
          lng: position.longitude,

          latitude: position.latitude,
          longitude: position.longitude,

          heading: position.heading,
          speed: position.speed,
          accuracy: position.accuracy,

          updated_at: timestamp,
        },
        {
          onConflict: "provider_id,request_id",
        }
      );

    if (error) {
      throw error;
    }
  }

  subscribeToRequest(
    requestId: string,
    onChange: (row: any) => void
  ) {
    const channel = this.supabase
      .channel(`berries-trip-request-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "transport_requests",
          filter: `id=eq.${requestId}`,
        },
        (payload: any) => {
          onChange(payload.new);
        }
      )
      .subscribe();

    this.channels.push(channel);

    return channel;
  }

  subscribeToDriverLocation(
    requestId: string,
    onChange: (row: any) => void
  ) {
    const channel = this.supabase
      .channel(`berries-driver-location-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "transport_live_locations",
          filter: `request_id=eq.${requestId}`,
        },
        (payload: any) => {
          onChange(payload.new);
        }
      )
      .subscribe();

    this.channels.push(channel);

    return channel;
  }

  subscribeToMessages(
    requestId: string,
    onInsert: (row: any) => void
  ) {
    const channel = this.supabase
      .channel(`berries-trip-messages-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "transport_request_messages",
          filter: `request_id=eq.${requestId}`,
        },
        (payload: any) => {
          onInsert(payload.new);
        }
      )
      .subscribe();

    this.channels.push(channel);

    return channel;
  }

  subscribeToTripStatus(
    requestId: string,
    onStatusChange: (status: string, row: any) => void
  ) {
    const channel = this.supabase
      .channel(`berries-trip-status-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "transport_requests",
          filter: `id=eq.${requestId}`,
        },
        (payload: any) => {
          onStatusChange(
            payload.new?.status || "",
            payload.new
          );
        }
      )
      .subscribe();

    this.channels.push(channel);

    return channel;
  }

  unsubscribe(channel: any) {
    try {
      this.supabase.removeChannel(channel);
    } catch {}
  }

  unsubscribeAll() {
    this.channels.forEach((channel) => {
      try {
        this.supabase.removeChannel(channel);
      } catch {}
    });

    this.channels = [];
  }

  private distanceMeters(
    lat1: number,
    lng1: number,
    lat2: number,
    lng2: number
  ) {
    if (!lat1 && !lng1) {
      return 999999;
    }

    const r = 6371000;

    const dLat =
      ((lat2 - lat1) * Math.PI) / 180;

    const dLng =
      ((lng2 - lng1) * Math.PI) / 180;

    const a =
      Math.sin(dLat / 2) *
        Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);

    return (
      r *
      2 *
      Math.atan2(
        Math.sqrt(a),
        Math.sqrt(1 - a)
      )
    );
  }
}