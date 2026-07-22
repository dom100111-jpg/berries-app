import { supabase } from "../lib/supabase";
import type { StreamProfile } from "./StreamTypes";
import type {
  StreamLive,
  StreamLiveComment,
  StreamLiveCredentials,
  StreamLiveVisibility,
  StreamLiveWithHost,
} from "./StreamLiveTypes";

async function requireUserId() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Sign in before using Berries Live.");
  return data.user.id;
}

export async function loadActiveLives(): Promise<StreamLiveWithHost[]> {
  const { data, error } = await supabase
    .from("berries_live_streams")
    .select("*")
    .eq("status", "live")
    .order("started_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  const lives = (data || []) as StreamLive[];
  const hostIds = Array.from(new Set(lives.map((item) => item.host_user_id)));
  let profiles: StreamProfile[] = [];
  if (hostIds.length) {
    const result = await supabase
      .from("profiles")
      .select("id, full_name, username, avatar_url, bio")
      .in("id", hostIds);
    if (!result.error) profiles = (result.data || []) as StreamProfile[];
  }
  const profileMap = new Map(profiles.map((profile) => [profile.id, profile]));
  return Promise.all(
    lives.map(async (live) => ({
      ...live,
      host: profileMap.get(live.host_user_id) || null,
      viewer_count: await heartbeatLive(live.id, false).catch(() => 0),
    }))
  );
}

export async function createLiveStream(input: {
  title: string;
  description: string;
  visibility: StreamLiveVisibility;
  allowComments: boolean;
}): Promise<StreamLive> {
  await requireUserId();
  const { data, error } = await supabase.rpc("berries_live_start", {
    p_title: input.title,
    p_description: input.description || null,
    p_visibility: input.visibility,
    p_allow_comments: input.allowComments,
  });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as StreamLive;
}

export async function loadLiveStream(liveId: string): Promise<StreamLiveWithHost> {
  const { data, error } = await supabase
    .from("berries_live_streams")
    .select("*")
    .eq("id", liveId)
    .single();
  if (error) throw error;
  const live = data as StreamLive;
  const profileResult = await supabase
    .from("profiles")
    .select("id, full_name, username, avatar_url, bio")
    .eq("id", live.host_user_id)
    .maybeSingle();
  return {
    ...live,
    host: profileResult.error ? null : ((profileResult.data || null) as StreamProfile | null),
    viewer_count: await heartbeatLive(liveId).catch(() => 0),
  };
}

export async function endLiveStream(liveId: string): Promise<StreamLive> {
  const { data, error } = await supabase.rpc("berries_live_end", { p_live_id: liveId });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as StreamLive;
}

export async function heartbeatLive(liveId: string, join = true): Promise<number> {
  if (!join) {
    const cutoff = new Date(Date.now() - 45_000).toISOString();
    const { count, error } = await supabase
      .from("berries_live_viewers")
      .select("user_id", { count: "exact", head: true })
      .eq("live_id", liveId)
      .gt("last_seen_at", cutoff);
    if (error) throw error;
    return count || 0;
  }
  const { data, error } = await supabase.rpc("berries_live_heartbeat", { p_live_id: liveId });
  if (error) throw error;
  return Number(data || 0);
}

export async function getLiveCredentials(liveId: string): Promise<StreamLiveCredentials> {
  const { data, error } = await supabase.functions.invoke("stream-live-token", {
    body: { liveId },
  });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  if (!data?.url || !data?.token || !data?.roomName || !data?.role) {
    throw new Error("Berries Live is not configured.");
  }
  return data as StreamLiveCredentials;
}

export async function loadLiveComments(liveId: string): Promise<StreamLiveComment[]> {
  const { data, error } = await supabase
    .from("berries_live_comments")
    .select("id, live_id, user_id, body, created_at")
    .eq("live_id", liveId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(80);
  if (error) throw error;
  const rows = data || [];
  const userIds = Array.from(new Set(rows.map((row: any) => String(row.user_id))));
  let profiles: StreamProfile[] = [];
  if (userIds.length) {
    const result = await supabase
      .from("profiles")
      .select("id, full_name, username, avatar_url, bio")
      .in("id", userIds);
    if (!result.error) profiles = (result.data || []) as StreamProfile[];
  }
  const profileMap = new Map(profiles.map((profile) => [profile.id, profile]));
  return rows
    .map((row: any) => ({ ...row, profile: profileMap.get(row.user_id) || null }))
    .reverse() as StreamLiveComment[];
}

export async function sendLiveComment(liveId: string, body: string): Promise<void> {
  const userId = await requireUserId();
  const text = body.trim();
  if (!text) return;
  const { error } = await supabase.from("berries_live_comments").insert({
    live_id: liveId,
    user_id: userId,
    body: text.slice(0, 500),
  });
  if (error) throw error;
}

export async function sendLiveReaction(
  liveId: string,
  reaction: "heart" | "clap" | "wow" = "heart"
): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase.from("berries_live_reactions").insert({
    live_id: liveId,
    user_id: userId,
    reaction,
  });
  if (error) throw error;
}
