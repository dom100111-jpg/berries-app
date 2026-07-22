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
    const livekitUrl = Deno.env.get("LIVEKIT_URL")!;
    const apiKey = Deno.env.get("LIVEKIT_API_KEY")!;
    const apiSecret = Deno.env.get("LIVEKIT_API_SECRET")!;
    if (!livekitUrl || !apiKey || !apiSecret) {
      throw new Error("LiveKit secrets are not configured");
    }

    const body = await request.json().catch(() => ({}));
    const liveId = String(body?.liveId || "");
    if (!liveId) throw new Error("liveId is required");

    const client = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) throw new Error("Invalid session");

    const { data: live, error: liveError } = await client
      .from("berries_live_streams")
      .select("id, host_user_id, room_name, title, status")
      .eq("id", liveId)
      .single();
    if (liveError || !live) throw new Error("Live stream not found");
    if (live.status !== "live") throw new Error("This live stream has ended");

    const role = live.host_user_id === auth.user.id ? "host" : "viewer";
    const { data: profile } = await client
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
      ttl: "4h",
      metadata: JSON.stringify({
        product: "berries-stream-live",
        liveId: live.id,
        role,
      }),
      attributes: {
        product: "berries-stream-live",
        liveId: String(live.id),
        role,
      },
    });
    token.addGrant({
      roomJoin: true,
      room: live.room_name,
      canPublish: role === "host",
      canSubscribe: true,
      canPublishData: true,
    });

    return Response.json(
      {
        url: livekitUrl,
        token: await token.toJwt(),
        roomName: live.room_name,
        role,
      },
      { headers: corsHeaders }
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400, headers: corsHeaders }
    );
  }
});
