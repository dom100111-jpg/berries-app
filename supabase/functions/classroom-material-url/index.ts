import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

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
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const caller = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const { data: auth, error: authError } = await caller.auth.getUser();
    if (authError || !auth.user) throw new Error("Invalid session");
    const { classroomId, materialId, expiresIn = 3600 } = await request.json();
    if (!classroomId || !materialId) throw new Error("classroomId and materialId are required");

    const { data: participant } = await admin.from("berries_teacher_classroom_participants")
      .select("user_id").eq("classroom_id", classroomId).eq("user_id", auth.user.id).is("left_at", null).maybeSingle();
    if (!participant) throw new Error("Join this classroom before opening its files");
    const { data: material, error: materialError } = await admin.from("berries_teacher_classroom_materials")
      .select("id, owner_user_id, classroom_id, scope, storage_bucket, storage_path")
      .eq("id", materialId).maybeSingle();
    if (materialError || !material) throw new Error("Material record not found");
    if (String(material.classroom_id || "") !== String(classroomId) && material.owner_user_id !== auth.user.id) throw new Error("This file is not shared with the classroom");
    if (!material.storage_bucket || !material.storage_path) throw new Error("This material does not have a stored file");
    const path = String(material.storage_path); const slash = path.lastIndexOf("/");
    const folder = path.slice(0, slash); const name = path.slice(slash + 1);
    const { data: objects, error: listError } = await admin.storage.from(material.storage_bucket).list(folder, { search: name, limit: 20 });
    if (listError || !(objects || []).some((item) => item.name === name)) throw new Error("Object not found in classroom storage. Upload this file again.");
    const ttl = Math.max(60, Math.min(86400, Number(expiresIn) || 3600));
    const { data: signed, error: signedError } = await admin.storage.from(material.storage_bucket).createSignedUrl(path, ttl);
    if (signedError || !signed?.signedUrl) throw new Error(signedError?.message || "Could not create a secure file link");
    return Response.json({ signedUrl: signed.signedUrl, expiresIn: ttl }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400, headers: corsHeaders });
  }
});
