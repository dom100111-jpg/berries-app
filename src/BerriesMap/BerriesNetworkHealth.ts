import { supabase } from "../lib/supabase";

export type NetworkHealthStatus =
  | "online"
  | "slow"
  | "offline"
  | "unknown";

export type NetworkHealthInput = {
  requestId?: string | null;
  userId: string;
  status: NetworkHealthStatus;
  latencyMs?: number | null;
  lastError?: string | null;
};

export async function logNetworkHealth(input: NetworkHealthInput) {
  const { data, error } = await supabase
    .from("berries_network_health")
    .insert({
      request_id: input.requestId ?? null,
      user_id: input.userId,
      status: input.status,
      latency_ms: input.latencyMs ?? null,
      last_error: input.lastError ?? null,
    })
    .select("*")
    .single();

  if (error) throw error;
  return data;
}

export async function logOnline(params: {
  requestId?: string | null;
  userId: string;
  latencyMs?: number | null;
}) {
  return logNetworkHealth({
    requestId: params.requestId ?? null,
    userId: params.userId,
    status: "online",
    latencyMs: params.latencyMs ?? null,
  });
}

export async function logSlowNetwork(params: {
  requestId?: string | null;
  userId: string;
  latencyMs?: number | null;
  lastError?: string | null;
}) {
  return logNetworkHealth({
    requestId: params.requestId ?? null,
    userId: params.userId,
    status: "slow",
    latencyMs: params.latencyMs ?? null,
    lastError: params.lastError ?? "Slow network detected",
  });
}

export async function logOffline(params: {
  requestId?: string | null;
  userId: string;
  lastError?: string | null;
}) {
  return logNetworkHealth({
    requestId: params.requestId ?? null,
    userId: params.userId,
    status: "offline",
    lastError: params.lastError ?? "Device appears offline",
  });
}

export async function logUnknownNetwork(params: {
  requestId?: string | null;
  userId: string;
  lastError?: string | null;
}) {
  return logNetworkHealth({
    requestId: params.requestId ?? null,
    userId: params.userId,
    status: "unknown",
    lastError: params.lastError ?? null,
  });
}

export async function getLatestNetworkHealth(params: {
  requestId?: string | null;
  userId: string;
}) {
  let query = supabase
    .from("berries_network_health")
    .select("*")
    .eq("user_id", params.userId)
    .order("created_at", { ascending: false })
    .limit(1);

  if (params.requestId) {
    query = query.eq("request_id", params.requestId);
  }

  const { data, error } = await query.maybeSingle();

  if (error) throw error;
  return data;
}

export async function measureSupabaseLatency() {
  const start = Date.now();

  const { error } = await supabase
    .from("berries_network_health")
    .select("id")
    .limit(1);

  const latencyMs = Date.now() - start;

  return {
    latencyMs,
    ok: !error,
    error: error?.message ?? null,
  };
}