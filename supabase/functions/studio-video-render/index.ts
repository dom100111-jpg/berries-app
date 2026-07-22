import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function clampNumber(value: unknown, minimum: number, maximum: number, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, parsed)) : fallback;
}

function normalizeSettings(value: any) {
  const resolution = ["480p", "720p", "1080p"].includes(value?.resolution) ? value.resolution : "720p";
  const frameRate = [24, 30, 60].includes(Number(value?.frameRate)) ? Number(value.frameRate) : 30;
  return {
    resolution,
    frameRate,
    bitrateMbps: clampNumber(value?.bitrateMbps, 1, 24, 6),
    includeCaptions: value?.includeCaptions !== false,
    normalizeAudio: value?.normalizeAudio !== false,
    format: "mp4",
  };
}

async function dispatchRender(jobId: string) {
  const workerUrl = Deno.env.get("STUDIO_RENDER_WORKER_URL")?.replace(/\/$/, "");
  const workerSecret = Deno.env.get("STUDIO_RENDER_WORKER_SECRET");
  const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(supabaseUrl, serviceRole, { auth: { persistSession: false } });

  if (!workerUrl || !workerSecret) {
    await admin
      .from("berries_studio_render_jobs")
      .update({
        status: "failed",
        progress: 0,
        stage: "Render worker is not configured",
        error_message: "Set STUDIO_RENDER_WORKER_URL and STUDIO_RENDER_WORKER_SECRET before exporting.",
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    return;
  }

  try {
    await admin
      .from("berries_studio_render_jobs")
      .update({ status: "dispatching", progress: 2, stage: "Sending project to render worker" })
      .eq("id", jobId);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const response = await fetch(`${workerUrl}/render`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Berries-Render-Secret": workerSecret,
      },
      body: JSON.stringify({ jobId }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timeout));
    if (!response.ok) {
      const message = await response.text();
      throw new Error(message || `Render worker returned ${response.status}`);
    }
  } catch (error) {
    await admin
      .from("berries_studio_render_jobs")
      .update({
        status: "failed",
        stage: "Render worker failed",
        error_message: error instanceof Error ? error.message : String(error),
        completed_at: new Date().toISOString(),
      })
      .eq("id", jobId)
      .not("status", "eq", "cancelled");
  }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authorization = request.headers.get("Authorization") || "";
    const client = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false },
    });
    const admin = createClient(supabaseUrl, serviceRole, { auth: { persistSession: false } });
    const { data: userData, error: userError } = await client.auth.getUser();
    if (userError || !userData.user) return json({ error: "Authentication required" }, 401);
    const userId = userData.user.id;
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action || "start");

    if (action === "status") {
      const { data, error } = await client
        .from("berries_studio_render_jobs")
        .select("*")
        .eq("id", String(body?.jobId || ""))
        .eq("user_id", userId)
        .single();
      if (error) throw error;
      return json({ job: data });
    }

    if (action === "cancel") {
      const { data, error } = await client
        .from("berries_studio_render_jobs")
        .update({
          status: "cancelled",
          stage: "Cancelled by creator",
          cancelled_at: new Date().toISOString(),
        })
        .eq("id", String(body?.jobId || ""))
        .eq("user_id", userId)
        .in("status", ["queued", "dispatching", "processing"])
        .select("*")
        .single();
      if (error) throw error;
      return json({ job: data });
    }

    if (action !== "start") return json({ error: "Unsupported action" }, 400);
    const projectId = String(body?.projectId || "");
    const { data: project, error: projectError } = await client
      .from("berries_studio_projects")
      .select("*")
      .eq("id", projectId)
      .eq("user_id", userId)
      .eq("project_type", "video")
      .single();
    if (projectError || !project) throw projectError || new Error("Video project not found");
    if (!project.edit_manifest?.videoTimeline?.clips?.length) {
      return json({ error: "This video timeline has no clips." }, 400);
    }

    await admin
      .from("berries_studio_render_jobs")
      .update({
        status: "cancelled",
        stage: "Replaced by a newer render",
        cancelled_at: new Date().toISOString(),
      })
      .eq("project_id", projectId)
      .eq("user_id", userId)
      .in("status", ["queued", "dispatching"]);

    const settings = normalizeSettings(body?.settings || {});
    const { data: job, error: jobError } = await client
      .from("berries_studio_render_jobs")
      .insert({
        project_id: projectId,
        user_id: userId,
        status: "queued",
        progress: 0,
        stage: "Queued",
        settings,
        manifest_snapshot: project.edit_manifest || {},
      })
      .select("*")
      .single();
    if (jobError) throw jobError;

    const task = dispatchRender(String(job.id));
    const edgeRuntime = (globalThis as any).EdgeRuntime;
    if (edgeRuntime?.waitUntil) edgeRuntime.waitUntil(task);
    else void task;

    return json({ job }, 202);
  } catch (error) {
    console.error("STUDIO VIDEO RENDER", error);
    return json({ error: error instanceof Error ? error.message : String(error) }, 400);
  }
});
