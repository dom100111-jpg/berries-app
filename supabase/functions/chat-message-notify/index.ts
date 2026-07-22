import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function messagePreview(message: Record<string, unknown>) {
  const text = String(
    message.body || message.text || message.content || ""
  ).trim();
  if (text) return text.length > 160 ? `${text.slice(0, 157)}…` : text;

  const kind = String(
    message.message_kind || message.message_type || message.type || ""
  ).toLowerCase();
  if (kind === "image" || kind === "photo") return "📷 Photo";
  if (kind === "video") return "🎥 Video";
  if (kind === "audio" || kind === "voice") return "🎙 Voice message";
  if (kind === "file" || kind === "document") return "📎 Document";
  return "New message";
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization) throw new Error("Authentication required");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      throw new Error("Supabase secrets are missing");
    }

    const body = await request.json().catch(() => ({}));
    const messageId = String(body?.messageId || "");
    if (!messageId) throw new Error("messageId is required");

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: auth, error: authError } = await userClient.auth.getUser();
    if (authError || !auth.user) throw new Error("Invalid session");

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: message, error: messageError } = await admin
      .from("messages")
      .select("*")
      .eq("id", messageId)
      .single();
    if (messageError || !message) throw new Error("Message not found");

    const senderId = String(
      message.sender_user_id || message.sender_id || ""
    );
    if (senderId !== auth.user.id) {
      throw new Error("Only the sender can notify recipients");
    }

    const { data: members, error: membersError } = await admin
      .from("conversation_members")
      .select("user_id, muted_until")
      .eq("conversation_id", message.conversation_id)
      .neq("user_id", senderId);
    if (membersError) throw membersError;

    const recipientIds = Array.from(
      new Set(
        (members || [])
          .filter((row: any) => {
            if (!row.muted_until) return true;
            return new Date(row.muted_until).getTime() <= Date.now();
          })
          .map((row: any) => String(row.user_id || ""))
          .filter(Boolean)
      )
    );

    if (!recipientIds.length) {
      return Response.json({ sent: 0 }, { headers: corsHeaders });
    }

    const [{ data: sender }, { data: tokenRows }] = await Promise.all([
      admin
        .from("profiles")
        .select("full_name, username")
        .eq("id", senderId)
        .maybeSingle(),
      admin
        .from("berries_chat_push_tokens")
        .select("user_id, expo_push_token")
        .in("user_id", recipientIds)
        .eq("enabled", true),
    ]);

    const senderName =
      sender?.full_name ||
      sender?.username ||
      auth.user.user_metadata?.full_name ||
      auth.user.user_metadata?.username ||
      auth.user.email ||
      "Berries contact";

    const tokens = Array.from(
      new Set(
        (tokenRows || [])
          .map((row: { expo_push_token?: string | null }) =>
            String(row.expo_push_token || "")
          )
          .filter(
            (token: string) =>
              token.startsWith("ExponentPushToken[") ||
              token.startsWith("ExpoPushToken[")
          )
      )
    );

    if (!tokens.length) {
      return Response.json({ sent: 0 }, { headers: corsHeaders });
    }

    const messages = tokens.map((to) => ({
      to,
      sound: "request.wav",
      title: senderName,
      body: messagePreview(message),
      data: {
        type: "berries_chat_message",
        messageId: message.id,
        conversationId: message.conversation_id,
        senderUserId: senderId,
      },
      priority: "high",
      channelId: "berries-messages",
      badge: 1,
      ttl: 86400,
    }));

    const pushResponse = await fetch(
      "https://exp.host/--/api/v2/push/send",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Accept-Encoding": "gzip, deflate",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(messages),
      }
    );

    const result = await pushResponse.json().catch(() => ({}));
    if (!pushResponse.ok) {
      throw new Error(
        `Expo push request failed: ${JSON.stringify(result)}`
      );
    }

    return Response.json(
      { sent: tokens.length, result },
      { headers: corsHeaders }
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400, headers: corsHeaders }
    );
  }
});
