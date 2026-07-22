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
    if (!livekitUrl || !apiKey || !apiSecret) throw new Error("LiveKit secrets are not configured");

    const { classroomId } = await request.json();
    if (!classroomId) throw new Error("classroomId is required");
    const client = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) throw new Error("Invalid session");
    const { data: participant, error: participantError } = await client
      .from("berries_teacher_classroom_participants")
      .select("user_id, role, display_name, can_speak, teacher_muted, video_disabled, left_at")
      .eq("classroom_id", classroomId)
      .eq("user_id", auth.user.id)
      .is("left_at", null)
      .single();
    if (participantError || !participant) throw new Error("Join the classroom before starting video");

    const roomName = `berries-classroom-${classroomId}`;
    const displayName = participant.display_name || auth.user.user_metadata?.full_name || auth.user.email?.split("@")[0] || "Participant";
    const token = new AccessToken(apiKey, apiSecret, {
      identity: auth.user.id,
      name: displayName,
      ttl: "2h",
      metadata: JSON.stringify({ classroomId, role: participant.role }),
      attributes: { classroomId: String(classroomId), role: String(participant.role) },
    });
    token.addGrant({ roomJoin: true, room: roomName, canPublish: true, canSubscribe: true, canPublishData: true });
    const jwt = await token.toJwt();
    return Response.json({ url: livekitUrl, token: jwt, roomName }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400, headers: corsHeaders });
  }
});
