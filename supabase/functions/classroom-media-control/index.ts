import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { RoomServiceClient, TrackSource } from "npm:livekit-server-sdk@2.17.0";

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

    const { classroomId, action, participantUserId } = await request.json();
    if (!classroomId || !["mute-microphone", "disable-camera", "disable-screen-share", "remove-participant"].includes(action)) throw new Error("Invalid media control request");
    const client = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: isTeacher, error: roleError } = await client.rpc("is_teacher_classroom_teacher", { p_classroom_id: classroomId });
    if (roleError || !isTeacher) throw new Error("Only the classroom teacher can use media controls");

    const roomName = `berries-classroom-${classroomId}`;
    const apiHost = livekitUrl.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
    const roomService = new RoomServiceClient(apiHost, apiKey, apiSecret);
    const participants = await roomService.listParticipants(roomName);
    const targets = participantUserId
      ? participants.filter((participant) => participant.identity === participantUserId)
      : participants.filter((participant) => participant.identity);
    if (action === "remove-participant") {
      for (const participant of targets) await roomService.removeParticipant(roomName, participant.identity);
      return Response.json({ success: true, removedParticipants: targets.length }, { headers: corsHeaders });
    }
    const source = action === "mute-microphone"
      ? TrackSource.MICROPHONE
      : action === "disable-screen-share"
        ? TrackSource.SCREEN_SHARE
        : TrackSource.CAMERA;
    let mutedTracks = 0;
    for (const participant of targets) {
      for (const track of participant.tracks.filter((item) => item.source === source && !item.muted)) {
        await roomService.mutePublishedTrack(roomName, participant.identity, track.sid, true);
        mutedTracks += 1;
      }
    }
    return Response.json({ success: true, mutedTracks }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400, headers: corsHeaders });
  }
});
