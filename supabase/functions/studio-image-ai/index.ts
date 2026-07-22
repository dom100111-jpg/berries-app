import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const BUCKET = "berries-studio-assets";
const MAX_SOURCE_BYTES = 40 * 1024 * 1024;
const ACTIONS = new Set([
  "generate",
  "remove-background",
  "remove-object",
  "replace-background",
  "expand",
  "avatar",
  "restyle",
  "retouch",
]);
const SOURCE_ACTIONS = new Set([
  "remove-background",
  "remove-object",
  "replace-background",
  "expand",
  "avatar",
  "restyle",
  "retouch",
]);
const SIZES = new Set(["1024x1024", "1024x1536", "1536x1024"]);
const QUALITIES = new Set(["low", "medium", "high"]);

type Action =
  | "generate"
  | "remove-background"
  | "remove-object"
  | "replace-background"
  | "expand"
  | "avatar"
  | "restyle"
  | "retouch";

type Job = {
  id: string | null;
  userId: string;
};

function cleanText(value: unknown, max: number) {
  return String(value || "").trim().slice(0, max);
}

function decodeBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function dimensions(size: string) {
  const [width, height] = size.split("x").map(Number);
  return { width, height };
}

async function assertProjectOwner(
  client: ReturnType<typeof createClient>,
  projectId: string,
  userId: string
) {
  const { data, error } = await client
    .from("berries_studio_projects")
    .select("id, project_type")
    .eq("id", projectId)
    .eq("user_id", userId)
    .neq("status", "deleted")
    .maybeSingle();
  if (error || !data) throw new Error("Studio project not found.");
  if (data.project_type !== "image") {
    throw new Error("Studio Image AI is available inside photo projects.");
  }
}

async function createJob(args: {
  client: ReturnType<typeof createClient>;
  userId: string;
  projectId: string;
  action: Action;
  prompt: string;
  style: string;
  size: string;
  quality: string;
}) {
  const { data } = await args.client
    .from("berries_studio_ai_image_jobs")
    .insert({
      user_id: args.userId,
      project_id: args.projectId,
      action: args.action,
      status: "processing",
      prompt: args.prompt || null,
      input_metadata: {
        style: args.style || null,
        size: args.size,
        quality: args.quality,
      },
    })
    .select("id")
    .maybeSingle();
  return { id: data?.id || null, userId: args.userId } satisfies Job;
}

async function finishJob(
  client: ReturnType<typeof createClient>,
  job: Job,
  values: Record<string, unknown>
) {
  if (!job.id) return;
  await client
    .from("berries_studio_ai_image_jobs")
    .update({ ...values, completed_at: new Date().toISOString() })
    .eq("id", job.id)
    .eq("user_id", job.userId);
}

async function loadOwnedImage(args: {
  service: ReturnType<typeof createClient>;
  userId: string;
  sourceStoragePath?: string | null;
  sourceUrl?: string | null;
}) {
  const path = cleanText(args.sourceStoragePath, 1000);
  let blob: Blob;
  let filename = "studio-source.png";

  if (path) {
    if (!path.startsWith(`${args.userId}/`)) {
      throw new Error("The selected image does not belong to this user.");
    }
    const { data, error } = await args.service.storage.from(BUCKET).download(path);
    if (error || !data) throw error || new Error("The selected image could not be downloaded.");
    blob = data;
    filename = path.split("/").pop() || filename;
  } else {
    const sourceUrl = cleanText(args.sourceUrl, 3000);
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const requiredPrefix = `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${args.userId}/`;
    if (!sourceUrl.startsWith(requiredPrefix)) {
      throw new Error("Only images stored by Berries Studio can be processed.");
    }
    const response = await fetch(sourceUrl);
    if (!response.ok) throw new Error("The selected image could not be downloaded.");
    blob = await response.blob();
    filename = decodeURIComponent(sourceUrl.split("/").pop() || filename);
  }

  const inferredType = blob.type.startsWith("image/")
    ? blob.type
    : /\.png$/i.test(filename)
      ? "image/png"
      : /\.webp$/i.test(filename)
        ? "image/webp"
        : /\.(jpe?g)$/i.test(filename)
          ? "image/jpeg"
          : "";
  if (!inferredType) {
    throw new Error("The selected Studio asset is not a supported PNG, JPEG or WebP image.");
  }
  if (!blob.type && inferredType) blob = blob.slice(0, blob.size, inferredType);
  if (blob.size > MAX_SOURCE_BYTES) {
    throw new Error("The selected image is too large. Use an image below 40 MB.");
  }
  return { blob, filename };
}

function buildPrompt(action: Action, prompt: string, style: string) {
  if (action === "remove-background") {
    return [
      "Keep the main foreground subject exactly recognizable and fully visible.",
      "Remove the entire background and return only the isolated subject on a transparent background.",
      "Preserve fine edges such as hair, fabric and product contours. Do not add text, borders, shadows or new objects.",
    ].join(" ");
  }
  if (action === "remove-object") {
    return `Remove this unwanted content from the image: ${prompt}. Reconstruct the area naturally from the surrounding scene. Preserve every other person, object, face, text and composition.`;
  }
  if (action === "replace-background") {
    return `Replace only the existing background with: ${prompt}. Keep the foreground subject, identity, clothing, pose, proportions and important details unchanged. Blend lighting and edges naturally.`;
  }
  if (action === "expand") {
    return `Outpaint and extend the original scene into the requested output frame. Preserve the original subject and central composition faithfully. Continue the environment naturally beyond the original edges.${prompt ? ` Additional direction: ${prompt}` : ""}`;
  }
  if (action === "avatar") {
    return `Create a polished ${style || "photorealistic"} profile avatar from this reference photo. Preserve the person's recognizable identity, facial structure, skin tone and key features. Use a clean professional composition and do not add text.${prompt ? ` Direction: ${prompt}` : ""}`;
  }
  if (action === "restyle") {
    return `Restyle this image as ${style || "a polished creative artwork"}. Preserve the main subject, pose, composition and recognizable identity. Do not add text.${prompt ? ` Direction: ${prompt}` : ""}`;
  }
  if (action === "retouch") {
    return `Retouch this photo naturally. Improve lighting, skin and detail, reduce temporary blemishes and distracting artifacts, and keep realistic texture. Preserve identity, body shape, age, skin tone, clothing and background.${prompt ? ` Additional instruction: ${prompt}` : ""}`;
  }
  return prompt;
}

async function callOpenAI(args: {
  key: string;
  action: Action;
  prompt: string;
  style: string;
  size: string;
  quality: string;
  source?: { blob: Blob; filename: string } | null;
}) {
  const transparent = args.action === "remove-background";
  const standardModel = Deno.env.get("OPENAI_STUDIO_IMAGE_MODEL") || "gpt-image-1";
  const transparentModel =
    Deno.env.get("OPENAI_STUDIO_TRANSPARENT_MODEL") || "gpt-image-1";
  const model = transparent ? transparentModel : standardModel;
  const finalPrompt = buildPrompt(args.action, args.prompt, args.style);
  let response: Response;

  if (args.action === "generate") {
    response = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${args.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        prompt: finalPrompt,
        size: args.size,
        quality: args.quality,
        output_format: "png",
        background: "opaque",
      }),
    });
  } else {
    if (!args.source) throw new Error("A source photo is required for this AI edit.");
    const form = new FormData();
    form.append("model", model);
    form.append("image[]", args.source.blob, args.source.filename);
    form.append("prompt", finalPrompt);
    form.append("size", args.size);
    form.append("quality", args.quality);
    form.append("output_format", "png");
    form.append("background", transparent ? "transparent" : "opaque");
    response = await fetch("https://api.openai.com/v1/images/edits", {
      method: "POST",
      headers: { Authorization: `Bearer ${args.key}` },
      body: form,
    });
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error?.message || "The AI image provider rejected this request.");
  }
  const base64 = payload?.data?.[0]?.b64_json;
  if (typeof base64 !== "string" || !base64) {
    throw new Error("The AI image provider returned no image.");
  }
  return {
    bytes: decodeBase64(base64),
    model,
    prompt: finalPrompt,
    transparent,
  };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed" }, { status: 405, headers: corsHeaders });
  }

  let userClient: ReturnType<typeof createClient> | null = null;
  let job: Job | null = null;
  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization) throw new Error("Authentication required.");
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const openAIKey = Deno.env.get("OPENAI_API_KEY");
    if (!openAIKey) throw new Error("OPENAI_API_KEY is not configured for studio-image-ai.");

    userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const service = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: auth, error: authError } = await userClient.auth.getUser();
    if (authError || !auth.user) throw new Error("Invalid session.");

    const body = await request.json();
    const action = cleanText(body.action, 40) as Action;
    const projectId = cleanText(body.projectId, 100);
    const prompt = cleanText(body.prompt, 3500);
    const style = cleanText(body.style, 120);
    const size = SIZES.has(String(body.size)) ? String(body.size) : "1024x1024";
    const quality = QUALITIES.has(String(body.quality)) ? String(body.quality) : "medium";

    if (!projectId || !ACTIONS.has(action)) {
      throw new Error("A valid projectId and AI image action are required.");
    }
    if (["generate", "remove-object", "replace-background"].includes(action) && !prompt) {
      throw new Error("This AI image tool requires a prompt.");
    }
    await assertProjectOwner(userClient, projectId, auth.user.id);
    job = await createJob({
      client: userClient,
      userId: auth.user.id,
      projectId,
      action,
      prompt,
      style,
      size,
      quality,
    });

    const source = SOURCE_ACTIONS.has(action)
      ? await loadOwnedImage({
          service,
          userId: auth.user.id,
          sourceStoragePath: body.sourceStoragePath,
          sourceUrl: body.sourceUrl,
        })
      : null;
    const generated = await callOpenAI({
      key: openAIKey,
      action,
      prompt,
      style,
      size,
      quality,
      source,
    });

    const storagePath = `${auth.user.id}/${projectId}/ai/${action}/${Date.now()}-${crypto.randomUUID()}.png`;
    const { error: uploadError } = await service.storage
      .from(BUCKET)
      .upload(storagePath, generated.bytes, {
        contentType: "image/png",
        upsert: false,
      });
    if (uploadError) throw uploadError;
    const sourceUrl = service.storage.from(BUCKET).getPublicUrl(storagePath).data.publicUrl;
    const { width, height } = dimensions(size);

    await finishJob(userClient, job, {
      status: "completed",
      model: generated.model,
      output_storage_path: storagePath,
      output_metadata: {
        sourceUrl,
        width,
        height,
        transparent: generated.transparent,
        size,
        quality,
      },
    });

    return Response.json(
      {
        action,
        sourceUrl,
        storagePath,
        mimeType: "image/png",
        width,
        height,
        transparent: generated.transparent,
        model: generated.model,
        prompt: generated.prompt,
      },
      { headers: corsHeaders }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (userClient && job) {
      await finishJob(userClient, job, {
        status: "failed",
        error_message: message.slice(0, 2000),
      });
    }
    return Response.json({ error: message }, { status: 400, headers: corsHeaders });
  }
});
