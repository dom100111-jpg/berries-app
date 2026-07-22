// src/services/PlumbingService.ts
// BERRIES PLUMBING SERVICE - RPC helper class
// Wraps all backend functions: create, accept, start, complete, confirm, rate, cancel, expire.

import { supabase } from "../lib/supabase";
import { decode } from "base64-arraybuffer";
import {
  type JobPhase,
  normalizeJobPhase,
  getPlumbingStateEngine,
} from "./PlumbingStateEngine";

// --- TYPES ---

export type CreatePlumbingRequestPayload = {
  address: string;
  latitude: number;
  longitude: number;
  problem_type: string;
  description: string;
  urgency?: "low" | "normal" | "urgent" | "emergency";
  preferred_date?: string | null;
  preferred_time?: string | null;
};

export type PlumbingRequestRow = {
  id: string;
  customer_id: string;
  provider_id: string | null;
  status: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  problem_type: string | null;
  description: string | null;
  urgency: string;
  preferred_date: string | null;
  preferred_time: string | null;
  accepted_at: string | null;
  started_at: string | null;
  provider_completed_at: string | null;
  customer_confirmed_at: string | null;
  rated_at: string | null;
  cancelled_at: string | null;
  expired_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PlumbingOfferRow = {
  id: string;
  request_id: string;
  provider_id: string;
  status: "sent" | "opened" | "accepted" | "expired" | "declined";
  distance_km: number | null;
  sent_at: string;
  opened_at: string | null;
  accepted_at: string | null;
  expired_at: string | null;
};

export type PlumbingRatingRow = {
  id: string;
  request_id: string;
  customer_id: string;
  provider_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
};

export type PlumbingMessageRow = {
  id: string;
  request_id: string;
  sender_id: string;
  message: string | null;
  image_url: string | null;
  is_system: boolean;
  created_at: string;
};

// --- SERVICE ---

export class PlumbingService {
  private static instance: PlumbingService | null = null;

  static getInstance(): PlumbingService {
    if (!PlumbingService.instance) {
      PlumbingService.instance = new PlumbingService();
    }
    return PlumbingService.instance;
  }

  // ============================================================
  // CREATE REQUEST (customer)
  // ============================================================
  async createRequest(payload: CreatePlumbingRequestPayload): Promise<PlumbingRequestRow> {
    const { data, error } = await supabase.rpc("create_plumbing_request", {
      p_address: payload.address,
      p_latitude: payload.latitude,
      p_longitude: payload.longitude,
      p_problem_type: payload.problem_type,
      p_description: payload.description,
      p_urgency: payload.urgency || "normal",
      p_preferred_date: payload.preferred_date || null,
      p_preferred_time: payload.preferred_time || null,
    });

    if (error) throw error;
    if (!data?.[0] && !data?.id) throw new Error("Failed to create plumbing request");

    const row: PlumbingRequestRow = Array.isArray(data) ? data[0] : data;
    return row;
  }

  // ============================================================
  // PROVIDER OPENS OFFER
  // ============================================================
  async openOffer(requestId: string, providerId: string): Promise<void> {
    const { error } = await supabase.rpc("open_plumbing_offer", {
      p_request_id: requestId,
      p_provider_id: providerId,
    });

    if (error) throw error;
  }

  // ============================================================
  // ATOMIC ACCEPT (provider)
  // ============================================================
  async acceptRequest(requestId: string, providerId: string): Promise<PlumbingRequestRow> {
    const { data, error } = await supabase.rpc("accept_plumbing_request", {
      p_request_id: requestId,
      p_provider_id: providerId,
    });

    if (error) throw error;

    const row: PlumbingRequestRow = Array.isArray(data) ? data[0] : data;
    return row;
  }

  // ============================================================
  // START SERVICE (provider)
  // ============================================================
  async startService(requestId: string, providerId: string): Promise<PlumbingRequestRow> {
    const { data, error } = await supabase.rpc("start_plumbing_service", {
      p_request_id: requestId,
      p_provider_id: providerId,
    });

    if (error) throw error;

    const row: PlumbingRequestRow = Array.isArray(data) ? data[0] : data;
    return row;
  }

  // ============================================================
  // PROVIDER MARKS DONE
  // ============================================================
  async completeProvider(requestId: string, providerId: string): Promise<PlumbingRequestRow> {
    const { data, error } = await supabase.rpc("complete_plumbing_service_provider", {
      p_request_id: requestId,
      p_provider_id: providerId,
    });

    if (error) throw error;

    const row: PlumbingRequestRow = Array.isArray(data) ? data[0] : data;
    return row;
  }

  // ============================================================
  // CUSTOMER CONFIRMS
  // ============================================================
  async confirmCustomer(requestId: string): Promise<PlumbingRequestRow> {
    const { data, error } = await supabase.rpc("confirm_plumbing_service_customer", {
      p_request_id: requestId,
    });

    if (error) throw error;

    const row: PlumbingRequestRow = Array.isArray(data) ? data[0] : data;
    return row;
  }

  // ============================================================
  // CUSTOMER RATES
  // ============================================================
  async rateProvider(requestId: string, rating: number, comment?: string): Promise<PlumbingRatingRow> {
    const { data, error } = await supabase.rpc("rate_plumbing_provider", {
      p_request_id: requestId,
      p_rating: rating,
      p_comment: comment || null,
    });

    if (error) throw error;

    const row: PlumbingRatingRow = Array.isArray(data) ? data[0] : data;
    return row;
  }

  // ============================================================
  // CUSTOMER CANCELS
  // ============================================================
  async cancelRequest(requestId: string): Promise<PlumbingRequestRow> {
    const { data, error } = await supabase.rpc("cancel_plumbing_request", {
      p_request_id: requestId,
    });

    if (error) throw error;

    const row: PlumbingRequestRow = Array.isArray(data) ? data[0] : data;
    return row;
  }

  // ============================================================
  // EXPIRE STALE (cron / admin)
  // ============================================================
  async expireStaleRequests(): Promise<void> {
    const { error } = await supabase.rpc("expire_stale_plumbing_requests");
    if (error) throw error;
  }

  // ============================================================
  // QUERIES
  // ============================================================

  async getMyRequests(status?: string): Promise<PlumbingRequestRow[]> {
    let query = supabase
      .from("plumbing_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(50);

    if (status) {
      query = query.eq("status", status);
    }

    const { data, error } = await query;
    if (error) throw error;
    return (data || []) as PlumbingRequestRow[];
  }

  async getRequestById(requestId: string): Promise<PlumbingRequestRow | null> {
    const { data, error } = await supabase
      .from("plumbing_requests")
      .select("*")
      .eq("id", requestId)
      .maybeSingle();

    if (error) throw error;
    return (data as PlumbingRequestRow) || null;
  }

  async getOffersForRequest(requestId: string): Promise<PlumbingOfferRow[]> {
    const { data, error } = await supabase
      .from("plumbing_request_offers")
      .select("*")
      .eq("request_id", requestId)
      .order("distance_km", { ascending: true });

    if (error) throw error;
    return (data || []) as PlumbingOfferRow[];
  }

  async getMessagesForRequest(requestId: string): Promise<PlumbingMessageRow[]> {
    const { data, error } = await supabase
      .from("plumbing_messages")
      .select("*")
      .eq("request_id", requestId)
      .order("created_at", { ascending: true });

    if (error) throw error;
    return (data || []) as PlumbingMessageRow[];
  }

  async sendMessage(requestId: string, message: string): Promise<void> {
    const { error } = await supabase.from("plumbing_messages").insert({
      request_id: requestId,
      sender_id: (await supabase.auth.getUser()).data.user?.id,
      message,
      is_system: false,
    });

    if (error) throw error;
  }

  // ============================================================
  // SEND MEDIA MESSAGE (photo, video, document, audio)
  // ============================================================
  async sendMediaMessage(
    requestId: string,
    base64: string,
    fileName: string,
    mimeType: string,
    caption?: string,
  ): Promise<{ message: PlumbingMessageRow; publicUrl: string }> {
    const user = (await supabase.auth.getUser()).data.user;
    if (!user?.id) throw new Error("Not authenticated");

    // Upload to storage
    const storagePath = `plumbing-chat/${requestId}/${Date.now()}_${fileName}`;
    const { error: uploadError } = await supabase.storage
      .from("chat-media")
      .upload(storagePath, decode(base64), {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) throw uploadError;

    // Get public URL
    const { data: urlData } = supabase.storage
      .from("chat-media")
      .getPublicUrl(storagePath);

    const publicUrl = urlData?.publicUrl || "";

    // Determine media kind from mimeType
    const kind = mimeType.startsWith("image/") ? "📷 Photo"
      : mimeType.startsWith("video/") ? "🎬 Video"
      : mimeType.startsWith("audio/") ? "🎤 Voice Note"
      : "📎 Document";

    const message = caption?.trim() || kind;

    // Insert message with media URL
    const { data, error } = await supabase
      .from("plumbing_messages")
      .insert({
        request_id: requestId,
        sender_id: user.id,
        message,
        image_url: publicUrl,
        is_system: false,
      })
      .select("*")
      .single();

    if (error) throw error;

    return {
      message: data as PlumbingMessageRow,
      publicUrl,
    };
  }

  // ============================================================
  // PROVIDER: ON MY WAY
  // ============================================================
  async providerEnRoute(requestId: string, providerId: string): Promise<PlumbingRequestRow> {
    // Try RPC first, fallback to direct update
    try {
      const { data, error } = await supabase.rpc("provider_plumbing_en_route", {
        p_request_id: requestId,
        p_provider_id: providerId,
      });
      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        return row as PlumbingRequestRow;
      }
    } catch { /* fallback */ }

    // Fallback: direct update
    const { data, error } = await supabase
      .from("plumbing_requests")
      .update({ status: "provider_en_route", updated_at: new Date().toISOString() })
      .eq("id", requestId)
      .eq("provider_id", providerId)
      .select("*")
      .single();

    if (error) throw error;

    // Add system message
    await supabase.from("plumbing_messages").insert({
      request_id: requestId,
      sender_id: (await supabase.auth.getUser()).data.user?.id,
      message: "🔵 Provider is on the way to your location.",
      is_system: true,
    });

    return data as PlumbingRequestRow;
  }

  // ============================================================
  // PROVIDER: ARRIVED
  // ============================================================
  async providerArrived(requestId: string, providerId: string): Promise<PlumbingRequestRow> {
    // Try RPC first, fallback to direct update
    try {
      const { data, error } = await supabase.rpc("provider_plumbing_arrived", {
        p_request_id: requestId,
        p_provider_id: providerId,
      });
      if (!error && data) {
        const row = Array.isArray(data) ? data[0] : data;
        return row as PlumbingRequestRow;
      }
    } catch { /* fallback */ }

    // Fallback: direct update
    const { data, error } = await supabase
      .from("plumbing_requests")
      .update({ status: "provider_arrived", updated_at: new Date().toISOString() })
      .eq("id", requestId)
      .eq("provider_id", providerId)
      .select("*")
      .single();

    if (error) throw error;

    // Add system message
    await supabase.from("plumbing_messages").insert({
      request_id: requestId,
      sender_id: (await supabase.auth.getUser()).data.user?.id,
      message: "🟢 Provider has arrived at your location.",
      is_system: true,
    });

    return data as PlumbingRequestRow;
  }

  // ============================================================
  // REALTIME SUBSCRIPTION
  // ============================================================

  subscribeToRequest(
    requestId: string,
    onUpdate: (row: PlumbingRequestRow) => void,
  ): { unsubscribe: () => void } {
    const channel = supabase
      .channel(`plumbing-request-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "plumbing_requests",
          filter: `id=eq.${requestId}`,
        },
        (payload) => {
          if (payload.eventType === "DELETE") return;
          const row = payload.new as PlumbingRequestRow;
          if (row) onUpdate(row);
        },
      )
      .subscribe();

    return {
      unsubscribe: () => {
        supabase.removeChannel(channel);
      },
    };
  }

  subscribeToMessages(
    requestId: string,
    onMessage: (row: PlumbingMessageRow) => void,
  ): { unsubscribe: () => void } {
    const channel = supabase
      .channel(`plumbing-messages-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "plumbing_messages",
          filter: `request_id=eq.${requestId}`,
        },
        (payload) => {
          const row = payload.new as PlumbingMessageRow;
          if (row) onMessage(row);
        },
      )
      .subscribe();

    return {
      unsubscribe: () => {
        supabase.removeChannel(channel);
      },
    };
  }
}

// --- CONVENIENCE EXPORT ---
export const plumbingService = PlumbingService.getInstance();