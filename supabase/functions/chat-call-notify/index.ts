import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS")
    return new Response("ok", { headers: corsHeaders });

  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization) throw new Error("Authentication required");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    if (!supabaseUrl || !anonKey || !serviceRoleKey)
      throw new Error("Supabase secrets are missing");

    const body = await request.json().catch(() => ({}));
    const callId = String(body?.callId || "");
    const event =
      String(body?.event || "incoming") === "missed" ? "missed" : "incoming";
    const participantId = body?.participantId ? String(body.participantId) : "";
    if (!callId) throw new Error("callId is required");

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: auth, error: authError } = await userClient.auth.getUser();
    if (authError || !auth.user) throw new Error("Invalid session");

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const [{ data: call, error: callError }, { data: senderParticipant }] =
      await Promise.all([
        admin
          .from("berries_chat_calls")
          .select(
            "id, conversation_id, caller_user_id, call_type, status, is_group, title",
          )
          .eq("id", callId)
          .single(),
        admin
          .from("berries_chat_call_participants")
          .select("user_id, status")
          .eq("call_id", callId)
          .eq("user_id", auth.user.id)
          .maybeSingle(),
      ]);
    if (callError || !call) throw new Error("Call not found");
    if (!senderParticipant && call.caller_user_id !== auth.user.id)
      throw new Error("You are not part of this call");

    let participantQuery = admin
      .from("berries_chat_call_participants")
      .select("user_id, status")
      .eq("call_id", callId)
      .neq("user_id", auth.user.id);
    if (participantId)
      participantQuery = participantQuery.eq("user_id", participantId);
    if (event === "incoming")
      participantQuery = participantQuery.eq("status", "ringing");
    else
      participantQuery = participantQuery.in("status", [
        "ringing",
        "missed",
        "declined",
      ]);

    const { data: participantRows, error: participantsError } =
      await participantQuery;
    if (participantsError) throw participantsError;
    const recipientIds = Array.from(
      new Set(
        (participantRows || [])
          .map((row: any) => String(row.user_id || ""))
          .filter(Boolean),
      ),
    );
    if (!recipientIds.length)
      return Response.json({ sent: 0 }, { headers: corsHeaders });

    const [{ data: caller }, { data: tokenRows }] = await Promise.all([
      admin
        .from("profiles")
        .select("full_name, username")
        .eq("id", call.caller_user_id)
        .maybeSingle(),
      admin
        .from("berries_chat_push_tokens")
        .select("user_id, expo_push_token")
        .in("user_id", recipientIds)
        .eq("enabled", true),
    ]);

    const callerName =
      caller?.full_name || caller?.username || "A Berries contact";
    const tokens = Array.from(
      new Set(
        (tokenRows || [])
          .map((row: any) => String(row.expo_push_token || ""))
          .filter(
            (token: string) =>
              token.startsWith("ExponentPushToken[") ||
              token.startsWith("ExpoPushToken["),
          ),
      ),
    );
    if (!tokens.length)
      return Response.json({ sent: 0 }, { headers: corsHeaders });

    const groupName = call.title ? ` in ${call.title}` : "";
    const messages = tokens.map((to) => ({
      to,
      sound: event === "missed" ? "default" : "berries-incoming.wav",
      title:
        event === "missed"
          ? `Missed ${call.call_type} call`
          : `Incoming ${call.call_type} call`,
      body:
        event === "missed"
          ? `You missed a Berries call from ${callerName}${groupName}`
          : `${callerName} is calling you on Berries${groupName}`,
      data: {
        type:
          event === "missed" ? "berries_chat_missed_call" : "berries_chat_call",
        callId: call.id,
        conversationId: call.conversation_id,
        callType: call.call_type,
      },
      priority: "high",
      channelId: "berries-calls",
      ttl: event === "missed" ? 3600 : 60,
    }));

    const pushResponse = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Accept-Encoding": "gzip, deflate",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(messages),
    });
    const result = await pushResponse.json().catch(() => ({}));
    if (!pushResponse.ok)
      throw new Error(`Expo push request failed: ${JSON.stringify(result)}`);

    return Response.json(
      { sent: tokens.length, result },
      { headers: corsHeaders },
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400, headers: corsHeaders },
    );
  }
});
