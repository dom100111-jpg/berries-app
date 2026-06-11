import { supabase } from "../lib/supabase";

export type VoiceEventType =
  | "voice_instruction"
  | "voice_played"
  | "voice_muted"
  | "voice_unmuted"
  | "voice_error";

export type VoiceEventInput = {
  requestId: string;
  userId: string;
  providerId?: string | null;
  routeSessionId?: string | null;
  eventType: VoiceEventType;
  message?: string | null;
  language?: string | null;
  latitude?: number | null;
  longitude?: number | null;
};

export async function createVoiceEvent(input: VoiceEventInput) {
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
    })
    .select("*")
    .single();

  if (error) throw error;
  return data;
}

export async function logVoiceInstruction(params: {
  requestId: string;
  userId: string;
  providerId?: string | null;
  routeSessionId?: string | null;
  message: string;
  language?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}) {
  return createVoiceEvent({
    requestId: params.requestId,
    userId: params.userId,
    providerId: params.providerId ?? null,
    routeSessionId: params.routeSessionId ?? null,
    eventType: "voice_instruction",
    message: params.message,
    language: params.language ?? null,
    latitude: params.latitude ?? null,
    longitude: params.longitude ?? null,
  });
}

export async function logVoicePlayed(params: {
  requestId: string;
  userId: string;
  providerId?: string | null;
  routeSessionId?: string | null;
  message?: string | null;
}) {
  return createVoiceEvent({
    requestId: params.requestId,
    userId: params.userId,
    providerId: params.providerId ?? null,
    routeSessionId: params.routeSessionId ?? null,
    eventType: "voice_played",
    message: params.message ?? "Voice instruction played",
  });
}

export async function logVoiceMuted(params: {
  requestId: string;
  userId: string;
  providerId?: string | null;
}) {
  return createVoiceEvent({
    requestId: params.requestId,
    userId: params.userId,
    providerId: params.providerId ?? null,
    eventType: "voice_muted",
    message: "Voice navigation muted",
  });
}

export async function logVoiceUnmuted(params: {
  requestId: string;
  userId: string;
  providerId?: string | null;
}) {
  return createVoiceEvent({
    requestId: params.requestId,
    userId: params.userId,
    providerId: params.providerId ?? null,
    eventType: "voice_unmuted",
    message: "Voice navigation unmuted",
  });
}

export async function logVoiceError(params: {
  requestId: string;
  userId: string;
  providerId?: string | null;
  routeSessionId?: string | null;
  errorMessage: string;
}) {
  return createVoiceEvent({
    requestId: params.requestId,
    userId: params.userId,
    providerId: params.providerId ?? null,
    routeSessionId: params.routeSessionId ?? null,
    eventType: "voice_error",
    message: params.errorMessage,
  });
}