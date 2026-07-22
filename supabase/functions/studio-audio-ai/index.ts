import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const BUCKET = "berries-studio-assets";
const MAX_TRANSCRIPTION_BYTES = 24 * 1024 * 1024;
const ALLOWED_VOICES = new Set([
  "alloy",
  "ash",
  "ballad",
  "coral",
  "echo",
  "fable",
  "nova",
  "onyx",
  "sage",
  "shimmer",
]);

type Action = "transcribe" | "translate" | "tts";

type JobContext = {
  id: string | null;
  userId: string;
  projectId: string;
  action: Action;
};

function cleanText(value: unknown, max: number) {
  return String(value || "").trim().slice(0, max);
}

function extractResponseText(payload: any) {
  if (typeof payload?.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }
  const chunks: string[] = [];
  for (const item of payload?.output || []) {
    for (const content of item?.content || []) {
      if (
        (content?.type === "output_text" || content?.type === "text") &&
        typeof content?.text === "string"
      ) {
        chunks.push(content.text);
      }
    }
  }
  return chunks.join("\n").trim();
}

function parseJsonObject(value: string) {
  const trimmed = value.trim().replace(/^```json\s*/i, "").replace(/```$/i, "");
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error("The translation provider returned invalid JSON.");
  }
}

async function createJob(
  client: ReturnType<typeof createClient>,
  userId: string,
  projectId: string,
  action: Action,
  inputMetadata: Record<string, unknown>
): Promise<JobContext> {
  const { data } = await client
    .from("berries_studio_audio_jobs")
    .insert({
      user_id: userId,
      project_id: projectId,
      action,
      status: "processing",
      input_metadata: inputMetadata,
    })
    .select("id")
    .maybeSingle();
  return { id: data?.id || null, userId, projectId, action };
}

async function finishJob(
  client: ReturnType<typeof createClient>,
  job: JobContext,
  values: Record<string, unknown>
) {
  if (!job.id) return;
  await client
    .from("berries_studio_audio_jobs")
    .update({ ...values, completed_at: new Date().toISOString() })
    .eq("id", job.id)
    .eq("user_id", job.userId);
}

async function assertProjectOwner(
  client: ReturnType<typeof createClient>,
  projectId: string,
  userId: string
) {
  const { data, error } = await client
    .from("berries_studio_projects")
    .select("id")
    .eq("id", projectId)
    .eq("user_id", userId)
    .neq("status", "deleted")
    .maybeSingle();
  if (error || !data) throw new Error("Studio project not found.");
}

async function loadOwnedMediaBlob(args: {
  service: ReturnType<typeof createClient>;
  userId: string;
  sourceStoragePath?: string | null;
  sourceUrl?: string | null;
}) {
  const storagePath = cleanText(args.sourceStoragePath, 1000);
  if (storagePath) {
    if (!storagePath.startsWith(`${args.userId}/`)) {
      throw new Error("The source media does not belong to this user.");
    }
    const { data, error } = await args.service.storage
      .from(BUCKET)
      .download(storagePath);
    if (error || !data) throw error || new Error("Source media could not be downloaded.");
    return { blob: data, filename: storagePath.split("/").pop() || "studio-media.mp4" };
  }

  const sourceUrl = cleanText(args.sourceUrl, 3000);
  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const requiredPrefix = `${supabaseUrl}/storage/v1/object/public/${BUCKET}/${args.userId}/`;
  if (!sourceUrl.startsWith(requiredPrefix)) {
    throw new Error("Only Berries Studio media can be transcribed.");
  }
  const response = await fetch(sourceUrl);
  if (!response.ok) throw new Error("Source media could not be downloaded.");
  return {
    blob: await response.blob(),
    filename: decodeURIComponent(sourceUrl.split("/").pop() || "studio-media.mp4"),
  };
}

async function transcribe(args: {
  openAIKey: string;
  service: ReturnType<typeof createClient>;
  userId: string;
  body: any;
}) {
  const media = await loadOwnedMediaBlob({
    service: args.service,
    userId: args.userId,
    sourceStoragePath: args.body.sourceStoragePath,
    sourceUrl: args.body.sourceUrl,
  });
  if (media.blob.size > MAX_TRANSCRIPTION_BYTES) {
    throw new Error(
      "This clip is too large for automatic captions. Trim or split it into a shorter clip first."
    );
  }

  const form = new FormData();
  form.append("file", media.blob, media.filename);
  form.append(
    "model",
    Deno.env.get("OPENAI_TRANSCRIPTION_MODEL") || "whisper-1"
  );
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "segment");
  form.append("temperature", "0");
  const language = cleanText(args.body.language, 20).toLowerCase();
  if (/^[a-z]{2,3}$/.test(language)) form.append("language", language);

  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${args.openAIKey}` },
    body: form,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error?.message || "Automatic captions were rejected.");
  }

  const segments = Array.isArray(payload?.segments)
    ? payload.segments
        .map((segment: any) => ({
          start: Math.max(0, Number(segment?.start || 0)),
          end: Math.max(0, Number(segment?.end || 0)),
          text: cleanText(segment?.text, 1000),
          confidence:
            Number.isFinite(Number(segment?.avg_logprob))
              ? Math.max(0, Math.min(1, Math.exp(Number(segment.avg_logprob))))
              : null,
        }))
        .filter((segment: any) => segment.text && segment.end > segment.start)
    : [];

  return {
    language: cleanText(payload?.language, 40) || language || "auto",
    text: cleanText(payload?.text, 120000),
    segments,
    model: Deno.env.get("OPENAI_TRANSCRIPTION_MODEL") || "whisper-1",
  };
}

async function translate(args: { openAIKey: string; body: any }) {
  const targetLanguage = cleanText(args.body.targetLanguage, 80);
  const sourceLanguage = cleanText(args.body.sourceLanguage, 80) || "auto";
  const cues = Array.isArray(args.body.cues)
    ? args.body.cues
        .slice(0, 250)
        .map((cue: any) => ({
          id: cleanText(cue?.id, 120),
          text: cleanText(cue?.text, 1200),
        }))
        .filter((cue: any) => cue.id && cue.text)
    : [];
  if (!targetLanguage || !cues.length) {
    throw new Error("A target language and caption lines are required.");
  }

  const model = Deno.env.get("OPENAI_TRANSLATION_MODEL") || "gpt-5-mini";
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${args.openAIKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      store: false,
      instructions: [
        "You translate timed video captions for a social video editor.",
        "Return only valid JSON with this exact shape: {\"cues\":[{\"id\":\"same id\",\"text\":\"translated text\"}]}",
        "Keep every cue id unchanged and in the original order.",
        "Translate naturally and concisely. Do not add commentary, markdown, notes or extra keys.",
      ].join(" "),
      input: `Source language: ${sourceLanguage}\nTarget language: ${targetLanguage}\nCaptions JSON:\n${JSON.stringify(
        cues
      )}`,
    }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error?.message || "Caption translation was rejected.");
  }
  const parsed = parseJsonObject(extractResponseText(payload));
  const translated = Array.isArray(parsed?.cues) ? parsed.cues : [];
  const byId = new Map(
    translated.map((cue: any) => [cleanText(cue?.id, 120), cleanText(cue?.text, 1600)])
  );
  return {
    cues: cues.map((cue: any) => ({ id: cue.id, text: byId.get(cue.id) || cue.text })),
    model,
  };
}

async function synthesizeSpeech(args: {
  openAIKey: string;
  service: ReturnType<typeof createClient>;
  userId: string;
  projectId: string;
  body: any;
}) {
  const text = cleanText(args.body.text, 4000);
  const requestedVoice = cleanText(args.body.voice, 30).toLowerCase();
  const voice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : "coral";
  const language = cleanText(args.body.language, 80) || "English";
  if (!text) throw new Error("Text is required for speech generation.");
  const model = Deno.env.get("OPENAI_TTS_MODEL") || "gpt-4o-mini-tts";

  const response = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${args.openAIKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      voice,
      input: text,
      response_format: "mp3",
      instructions: `Speak naturally and clearly in ${language}.`,
    }),
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload?.error?.message || "Text to speech was rejected.");
  }
  const bytes = await response.arrayBuffer();
  const storagePath = `${args.userId}/${args.projectId}/audio/tts/${Date.now()}-${crypto.randomUUID()}.mp3`;
  const { error } = await args.service.storage.from(BUCKET).upload(
    storagePath,
    bytes,
    { contentType: "audio/mpeg", upsert: false }
  );
  if (error) throw error;
  const sourceUrl = args.service.storage.from(BUCKET).getPublicUrl(storagePath).data.publicUrl;
  const durationMs = Math.max(
    900,
    Math.round((text.split(/\s+/).filter(Boolean).length / 2.4) * 1000)
  );
  return {
    sourceUrl,
    storagePath,
    mimeType: "audio/mpeg",
    durationMs,
    model,
    voice,
  };
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return Response.json(
      { error: "Method not allowed" },
      { status: 405, headers: corsHeaders }
    );
  }

  let client: ReturnType<typeof createClient> | null = null;
  let job: JobContext | null = null;
  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization) throw new Error("Authentication required.");
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const openAIKey = Deno.env.get("OPENAI_API_KEY");
    if (!openAIKey) {
      throw new Error("OPENAI_API_KEY is not configured for studio-audio-ai.");
    }

    client = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const service = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) throw new Error("Invalid session.");

    const body = await request.json();
    const action = cleanText(body.action, 20) as Action;
    const projectId = cleanText(body.projectId, 100);
    if (!projectId || !["transcribe", "translate", "tts"].includes(action)) {
      throw new Error("A valid projectId and action are required.");
    }
    await assertProjectOwner(client, projectId, auth.user.id);
    job = await createJob(client, auth.user.id, projectId, action, {
      clipId: cleanText(body.clipId, 120) || null,
      language: cleanText(body.language, 80) || null,
      targetLanguage: cleanText(body.targetLanguage, 80) || null,
      cueCount: Array.isArray(body.cues) ? body.cues.length : null,
      textLength: typeof body.text === "string" ? body.text.length : null,
    });

    const result =
      action === "transcribe"
        ? await transcribe({ openAIKey, service, userId: auth.user.id, body })
        : action === "translate"
          ? await translate({ openAIKey, body })
          : await synthesizeSpeech({
              openAIKey,
              service,
              userId: auth.user.id,
              projectId,
              body,
            });

    await finishJob(client, job, {
      status: "completed",
      model: (result as any).model || null,
      source_language: (result as any).language || cleanText(body.sourceLanguage, 80) || null,
      target_language: cleanText(body.targetLanguage, 80) || null,
      output_metadata: {
        segmentCount: Array.isArray((result as any).segments)
          ? (result as any).segments.length
          : null,
        cueCount: Array.isArray((result as any).cues)
          ? (result as any).cues.length
          : null,
        storagePath: (result as any).storagePath || null,
      },
    });

    return Response.json(result, { headers: corsHeaders });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (client && job) {
      await finishJob(client, job, {
        status: "failed",
        error_message: message.slice(0, 2000),
      });
    }
    return Response.json(
      { error: message },
      { status: 400, headers: corsHeaders }
    );
  }
});
