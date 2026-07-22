import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { AccessToken } from "npm:livekit-server-sdk@2.17.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization) throw new Error("Authentication required");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const livekitUrl = Deno.env.get("LIVEKIT_URL")!;
    const apiKey = Deno.env.get("LIVEKIT_API_KEY")!;
    const apiSecret = Deno.env.get("LIVEKIT_API_SECRET")!;
    if (!livekitUrl || !apiKey || !apiSecret) throw new Error("LiveKit secrets are not configured");

    const body = await request.json().catch(() => ({}));
    const callId = String(body?.callId || "");
    if (!callId) throw new Error("callId is required");

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: auth, error: authError } = await userClient.auth.getUser();
    if (authError || !auth.user) throw new Error("Invalid session");

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const [{ data: call, error: callError }, { data: participant, error: participantError }] = await Promise.all([
      admin
        .from("berries_chat_calls")
        .select("id, conversation_id, caller_user_id, call_type, status, room_name, is_group, title")
        .eq("id", callId)
        .single(),
      admin
        .from("berries_chat_call_participants")
        .select("status")
        .eq("call_id", callId)
        .eq("user_id", auth.user.id)
        .maybeSingle(),
    ]);
    if (callError || !call) throw new Error("Call not found");
    if (participantError || !participant) throw new Error("You are not part of this call");
    if (!["ringing", "accepted"].includes(call.status)) throw new Error("This call has ended");
    if (auth.user.id !== call.caller_user_id && participant.status !== "accepted") {
      throw new Error("Answer the call before joining");
    }

    const { data: profile } = await admin
      .from("profiles")
      .select("full_name, username")
      .eq("id", auth.user.id)
      .maybeSingle();

    const displayName =
      profile?.full_name ||
      profile?.username ||
      auth.user.user_metadata?.full_name ||
      auth.user.email?.split("@")[0] ||
      "Berries user";

    const token = new AccessToken(apiKey, apiSecret, {
      identity: auth.user.id,
      name: displayName,
      ttl: "2h",
      metadata: JSON.stringify({
        product: "berries-chat",
        callId: call.id,
        conversationId: call.conversation_id,
        callType: call.call_type,
        group: Boolean(call.is_group),
      }),
      attributes: {
        product: "berries-chat",
        callId: String(call.id),
        callType: String(call.call_type),
      },
    });
    token.addGrant({
      roomJoin: true,
      room: call.room_name,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });

    return Response.json(
      { url: livekitUrl, token: await token.toJwt(), roomName: call.room_name },
      { headers: corsHeaders }
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400, headers: corsHeaders }
    );
  }
});
