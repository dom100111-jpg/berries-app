import { supabase } from "../lib/supabase";
import type { ChatProfile } from "./ChatTypes";
import { mergePublicChatIdentities } from "./ChatPreferencesEngine";
import type {
  ChatCall,
  ChatCallCredentials,
  ChatCallDetails,
  ChatCallHistoryItem,
  ChatCallParticipant,
  ChatCallStatus,
  ChatCallType,
} from "./ChatCallTypes";

function firstRow<T>(data: T | T[] | null | undefined): T | null {
  if (Array.isArray(data)) return data[0] || null;
  return data || null;
}

function asCall(value: unknown): ChatCall {
  const row = firstRow(value as ChatCall | ChatCall[] | null);
  if (!row?.id) throw new Error("The call could not be created or loaded.");
  return row;
}

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Sign in before using Berries calls.");
  return data.user.id;
}

async function notifyCall(callId: string, event: "incoming" | "missed" = "incoming", participantId?: string) {
  try {
    const { error } = await supabase.functions.invoke("chat-call-notify", {
      body: { callId, event, participantId: participantId || null },
    });
    if (error) console.log("CHAT CALL NOTIFY ERROR", error);
  } catch (error) {
    console.log("CHAT CALL NOTIFY ERROR", error);
  }
}

export async function startChatCall(
  conversationId: string,
  callType: ChatCallType
): Promise<ChatCall> {
  const { data, error } = await supabase.rpc("berries_chat_start_call", {
    p_conversation_id: conversationId,
    p_call_type: callType,
  });
  if (error) throw error;
  const call = asCall(data);
  void notifyCall(call.id, "incoming");
  return call;
}

export async function loadChatCallParticipants(callId: string): Promise<ChatCallParticipant[]> {
  const result = await supabase
    .from("berries_chat_call_participants")
    .select("call_id, user_id, invited_by_user_id, status, invited_at, answered_at, ringing_acknowledged_at, left_at")
    .eq("call_id", callId)
    .order("invited_at", { ascending: true });
  if (result.error) return [];
  const rows = (result.data || []) as ChatCallParticipant[];
  const ids = Array.from(new Set(rows.map((row) => row.user_id)));
  if (!ids.length) return rows;
  const profiles = await supabase
    .from("profiles")
    .select("id, full_name, username, avatar_url, phone, email")
    .in("id", ids);
  const visibleProfiles = await mergePublicChatIdentities(
    (profiles.data || []) as ChatProfile[]
  );
  const map = new Map(
    visibleProfiles.map((profile) => [profile.id, profile])
  );
  return rows.map((row) => ({ ...row, profile: map.get(row.user_id) || null }));
}

export async function loadChatCall(callId: string): Promise<ChatCallDetails> {
  const userId = await currentUserId();
  const { data, error } = await supabase
    .from("berries_chat_calls")
    .select("*")
    .eq("id", callId)
    .single();
  if (error) throw error;

  const call = data as ChatCall;
  const isCaller = call.caller_user_id === userId;
  const participants = await loadChatCallParticipants(callId);
  const otherParticipant = participants.find((row) => row.user_id !== userId);
  const peer = otherParticipant?.profile || null;

  let title = call.title || null;
  if (!title) {
    const conversation = await supabase
      .from("conversations")
      .select("title, type")
      .eq("id", call.conversation_id)
      .maybeSingle();
    title = conversation.data?.title || null;
  }

  return { call, peer, isCaller, title, participants, currentUserId: userId };
}


export async function acknowledgeChatCallRinging(callId: string): Promise<void> {
  const { error } = await supabase.rpc("berries_chat_acknowledge_ringing", {
    p_call_id: callId,
  });
  if (error) throw error;
}

export async function respondToChatCall(
  callId: string,
  action: "accept" | "decline"
): Promise<ChatCall> {
  const { data, error } = await supabase.rpc("berries_chat_respond_call", {
    p_call_id: callId,
    p_action: action,
  });
  if (error) throw error;
  return asCall(data);
}

export async function finishChatCall(
  callId: string,
  outcome: "ended" | "cancelled" | "missed" = "ended"
): Promise<ChatCall> {
  const { data, error } = await supabase.rpc("berries_chat_finish_call", {
    p_call_id: callId,
    p_outcome: outcome,
  });
  if (error) throw error;
  const call = asCall(data);
  if (outcome === "missed") void notifyCall(callId, "missed");
  return call;
}

export async function markChatCallMissed(callId: string): Promise<ChatCall> {
  const { data, error } = await supabase.rpc("berries_chat_mark_call_missed", {
    p_call_id: callId,
  });
  if (error) throw error;
  const call = asCall(data);
  void notifyCall(callId, "missed");
  return call;
}

export async function addChatCallParticipant(callId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc("berries_chat_add_call_participant", {
    p_call_id: callId,
    p_user_id: userId,
  });
  if (error) throw error;
  void notifyCall(callId, "incoming", userId);
}

export async function getChatCallCredentials(callId: string): Promise<ChatCallCredentials> {
  const { data, error } = await supabase.functions.invoke("chat-call-token", {
    body: { callId },
  });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  if (!data?.url || !data?.token || !data?.roomName) {
    throw new Error("Berries calling is not configured.");
  }
  return data as ChatCallCredentials;
}

export async function loadChatCallHistory(limit = 100): Promise<ChatCallHistoryItem[]> {
  const userId = await currentUserId();
  const participantResult = await supabase
    .from("berries_chat_call_participants")
    .select("call_id")
    .eq("user_id", userId)
    .order("invited_at", { ascending: false })
    .limit(limit);
  const callIds = Array.from(
    new Set((participantResult.data || []).map((row: any) => String(row.call_id || "")).filter(Boolean))
  );
  if (!callIds.length) return [];
  const callResult = await supabase
    .from("berries_chat_calls")
    .select("*")
    .in("id", callIds)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (callResult.error) throw callResult.error;

  const rows: ChatCallHistoryItem[] = [];
  for (const call of (callResult.data || []) as ChatCall[]) {
    const participants = await loadChatCallParticipants(call.id);
    rows.push({
      call,
      isCaller: call.caller_user_id === userId,
      peer: participants.find((row) => row.user_id !== userId)?.profile || null,
      title: call.title || null,
      participants,
    });
  }
  return rows;
}

export function subscribeToChatCall(
  callId: string,
  onChange: (call: ChatCall) => void,
  onParticipantsChange?: () => void
): () => void {
  const channel = supabase.channel(`berries-chat-call-${callId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  channel.on(
    "postgres_changes",
    {
      event: "UPDATE",
      schema: "public",
      table: "berries_chat_calls",
      filter: `id=eq.${callId}`,
    },
    ({ new: next }) => onChange(next as ChatCall)
  );
  if (onParticipantsChange) {
    channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "berries_chat_call_participants",
        filter: `call_id=eq.${callId}`,
      },
      onParticipantsChange
    );
  }
  channel.subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export function isFinalChatCallStatus(status: ChatCallStatus): boolean {
  return ["declined", "cancelled", "missed", "ended"].includes(status);
}

export async function registerChatPushToken(
  token: string,
  platform: string,
  deviceId?: string | null
): Promise<void> {
  const { error } = await supabase.rpc("berries_chat_register_push_token", {
    p_expo_push_token: token,
    p_platform: platform,
    p_device_id: deviceId || null,
  });
  if (error) throw error;
}
