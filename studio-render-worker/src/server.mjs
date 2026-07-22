import express from "express";
import { createClient } from "@supabase/supabase-js";
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";

const required = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "STUDIO_RENDER_WORKER_SECRET"];
for (const key of required) {
  if (!process.env[key]) throw new Error(`${key} is required`);
}

const app = express();
app.use(express.json({ limit: "2mb" }));
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const bucket = process.env.STUDIO_RENDER_BUCKET || "berries-studio-assets";
const port = Number(process.env.PORT || 8080);
const activeJobs = new Set();
const pendingJobs = [];
let runningJobs = 0;
const maxConcurrentJobs = Math.max(1, Number(process.env.STUDIO_RENDER_MAX_CONCURRENCY || 1));

app.get("/health", (_request, response) => response.json({
  ok: true,
  runningJobs,
  pendingJobs: pendingJobs.length,
  maxConcurrentJobs,
}));
app.post("/render", (request, response) => {
  if (request.header("X-Berries-Render-Secret") !== process.env.STUDIO_RENDER_WORKER_SECRET) {
    return response.status(401).json({ error: "Unauthorized" });
  }
  const jobId = String(request.body?.jobId || "");
  if (!jobId) return response.status(400).json({ error: "jobId is required" });
  if (activeJobs.has(jobId)) return response.status(202).json({ ok: true, jobId, alreadyRunning: true });

  enqueueRenderJob(jobId);
  response.status(202).json({ ok: true, jobId, queued: runningJobs >= maxConcurrentJobs });
});

app.listen(port, () => console.log(`Berries Studio render worker listening on ${port}`));

function enqueueRenderJob(jobId) {
  activeJobs.add(jobId);
  pendingJobs.push(jobId);
  setImmediate(processRenderQueue);
}

function processRenderQueue() {
  while (runningJobs < maxConcurrentJobs && pendingJobs.length > 0) {
    const jobId = pendingJobs.shift();
    if (!jobId) continue;
    runningJobs += 1;
    void renderJob(jobId)
      .catch((error) => markRenderFailed(jobId, error))
      .finally(() => {
        runningJobs -= 1;
        activeJobs.delete(jobId);
        processRenderQueue();
      });
  }
}

async function markRenderFailed(jobId, error) {
  console.error("RENDER JOB", jobId, error);
  await supabase
    .from("berries_studio_render_jobs")
    .update({
      status: "failed",
      stage: "Render failed",
      error_message: error instanceof Error ? error.message.slice(0, 1800) : String(error).slice(0, 1800),
      completed_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    .not("status", "eq", "cancelled");
}

async function updateJob(jobId, patch) {
  const { error } = await supabase.from("berries_studio_render_jobs").update(patch).eq("id", jobId);
  if (error) throw error;
}

async function isCancelled(jobId) {
  const { data } = await supabase.from("berries_studio_render_jobs").select("status").eq("id", jobId).maybeSingle();
  return data?.status === "cancelled";
}

async function download(url, destination) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Could not download media (${response.status})`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(destination));
}

async function probe(file) {
  const text = await runCapture("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", file]);
  return JSON.parse(text);
}

function even(value) {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

function outputSize(aspectRatio, resolution) {
  const base = resolution === "1080p" ? 1080 : resolution === "480p" ? 480 : 720;
  const ratio = Number(aspectRatio) > 0 ? Number(aspectRatio) : 9 / 16;
  return ratio >= 1
    ? { width: even(base * ratio), height: even(base) }
    : { width: even(base), height: even(base / ratio) };
}

function projectAspectRatio(project) {
  const width = Number(project?.width || 0);
  const height = Number(project?.height || 0);
  return width > 0 && height > 0 ? width / height : 9 / 16;
}

function safeAspectRatio(value, fallback) {
  const parsed = Number(value);
  if (Number.isFinite(parsed) && parsed > 0) return parsed;
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 9 / 16;
}

function mediaExtension(mimeType, fallback = "mp4") {
  const mime = String(mimeType || "").toLowerCase();
  if (mime.includes("quicktime")) return "mov";
  if (mime.includes("webm")) return "webm";
  if (mime.includes("x-matroska")) return "mkv";
  if (mime.includes("mp4")) return "mp4";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  if (mime.includes("wav")) return "wav";
  if (mime.includes("aac")) return "aac";
  if (mime.includes("m4a")) return "m4a";
  if (mime.includes("ogg")) return "ogg";
  return fallback;
}

function requireSourceUrl(value, label) {
  const url = String(value || "").trim();
  if (!url) throw new Error(`${label} is missing a downloadable source URL.`);
  return url;
}

function escapeAssText(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r?\n/g, "\\N");
}

function assTime(seconds) {
  const safe = Math.max(0, Number(seconds || 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.floor((safe % 1) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function assColor(hex, opacity = 1) {
  const clean = String(hex || "#ffffff").replace("#", "").padEnd(6, "f").slice(0, 6);
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  const alpha = Math.round((1 - Math.max(0, Math.min(1, opacity))) * 255).toString(16).padStart(2, "0");
  return `&H${alpha}${b}${g}${r}&`;
}

async function createAssFile(timeline, width, height, includeCaptions, filePath) {
  const header = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${width}\nPlayResY: ${height}\nScaledBorderAndShadow: yes\n\n[V4+ Styles]\nFormat: Name,Fontname,Fontsize,PrimaryColour,SecondaryColour,OutlineColour,BackColour,Bold,Italic,Underline,StrikeOut,ScaleX,ScaleY,Spacing,Angle,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding\nStyle: Default,DejaVu Sans,42,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,3,2,0,2,36,36,54,1\n\n[Events]\nFormat: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text\n`;
  const events = [];
  for (const layer of timeline.textLayers || []) {
    const x = Math.round(Math.max(0.02, Math.min(0.98, Number(layer.x ?? 0.5))) * width);
    const y = Math.round(Math.max(0.02, Math.min(0.98, Number(layer.y ?? 0.82))) * height);
    const color = assColor(layer.color || "#ffffff");
    const back = assColor(layer.backgroundColor || "#000000", Number(layer.backgroundOpacity ?? 0.45));
    const size = Math.max(14, Math.round(Number(layer.fontSize || 28) * width / 720));
    const bold = layer.fontWeight === "bold" ? -1 : 0;
    const override = `{\\pos(${x},${y})\\an5\\fs${size}\\b${bold}\\1c${color}\\3c${back}\\bord${Number(layer.backgroundOpacity || 0) > 0 ? 5 : 1}}`;
    events.push(`Dialogue: 1,${assTime(layer.startSeconds)},${assTime(layer.endSeconds)},Default,,0,0,0,,${override}${escapeAssText(layer.text)}`);
  }
  if (includeCaptions) {
    for (const track of timeline.captionTracks || []) {
      if (track.visible === false) continue;
      const style = track.style || {};
      const alignment = style.position === "top" ? 8 : style.position === "middle" ? 5 : 2;
      const yMargin = style.position === "top" ? 62 : style.position === "middle" ? 0 : 62;
      const size = Math.max(16, Math.round(Number(style.fontSize || 34) * width / 720));
      const primary = assColor(style.color || "#ffffff");
      const outline = assColor(style.outlineColor || "#000000");
      const back = assColor(style.backgroundColor || "#000000", Number(style.backgroundOpacity ?? 0.45));
      for (const cue of track.cues || []) {
        const text = style.uppercase ? String(cue.text || "").toUpperCase() : String(cue.text || "");
        const override = `{\\an${alignment}\\fs${size}\\b${style.fontWeight === "normal" ? 0 : -1}\\1c${primary}\\3c${outline}\\4c${back}\\bord${Math.max(0, Number(style.outlineWidth || 2))}\\shad0\\pos(${Math.round(width / 2)},${alignment === 8 ? yMargin : alignment === 5 ? Math.round(height / 2) : height - yMargin})}`;
        events.push(`Dialogue: 2,${assTime(cue.startSeconds)},${assTime(cue.endSeconds)},Default,,0,0,0,,${override}${escapeAssText(text)}`);
      }
    }
  }
  await writeFile(filePath, header + events.join("\n") + "\n", "utf8");
  return events.length > 0;
}

function atempoFilters(rate) {
  let remaining = Math.max(0.25, Math.min(4, Number(rate || 1)));
  const filters = [];
  while (remaining > 2) { filters.push("atempo=2"); remaining /= 2; }
  while (remaining < 0.5) { filters.push("atempo=0.5"); remaining /= 0.5; }
  filters.push(`atempo=${remaining.toFixed(5)}`);
  return filters.join(",");
}

function transitionName(value) {
  if (value === "slide-left") return "slideleft";
  if (value === "slide-right") return "slideright";
  if (value === "dissolve") return "dissolve";
  return "fade";
}

async function renderJob(jobId) {
  const { data: job, error: jobError } = await supabase.from("berries_studio_render_jobs").select("*").eq("id", jobId).single();
  if (jobError || !job) throw jobError || new Error("Render job not found");
  if (job.status === "cancelled") return;
  const { data: project, error: projectError } = await supabase.from("berries_studio_projects").select("*").eq("id", job.project_id).eq("user_id", job.user_id).single();
  if (projectError || !project) throw projectError || new Error("Studio project not found");

  const timeline = job.manifest_snapshot?.videoTimeline || project.edit_manifest?.videoTimeline;
  if (!timeline?.clips?.length) throw new Error("The saved timeline has no clips");
  const settings = { resolution: "720p", frameRate: 30, bitrateMbps: 6, includeCaptions: true, normalizeAudio: true, ...(job.settings || {}) };
  const aspectRatio = safeAspectRatio(timeline.canvas?.aspectRatio, projectAspectRatio(project));
  const { width, height } = outputSize(aspectRatio, settings.resolution);
  const work = await mkdtemp(path.join(tmpdir(), `berries-render-${jobId}-`));
  const output = path.join(work, "output.mp4");
  const assPath = path.join(work, "captions.ass");

  try {
    await updateJob(jobId, { status: "processing", progress: 4, stage: "Downloading clips", started_at: new Date().toISOString(), error_message: null });
    const clipFiles = [];
    const clipHasAudio = [];
    for (let index = 0; index < timeline.clips.length; index += 1) {
      if (await isCancelled(jobId)) return;
      const clip = timeline.clips[index];
      const extension = mediaExtension(clip.mimeType, "mp4");
      const file = path.join(work, `clip-${index}.${extension}`);
      await download(requireSourceUrl(clip.sourceUrl, `Clip ${index + 1}`), file);
      const meta = await probe(file);
      clipFiles.push(file);
      clipHasAudio.push((meta.streams || []).some((stream) => stream.codec_type === "audio"));
      await updateJob(jobId, { progress: 4 + Math.round(((index + 1) / timeline.clips.length) * 16), stage: `Downloaded clip ${index + 1} of ${timeline.clips.length}` });
    }

    const audioFiles = [];
    for (let index = 0; index < (timeline.audioTracks || []).length; index += 1) {
      const track = timeline.audioTracks[index];
      const file = path.join(work, `audio-${index}.${mediaExtension(track.mimeType, "m4a")}`);
      await download(requireSourceUrl(track.sourceUrl, `Audio track ${index + 1}`), file);
      audioFiles.push(file);
    }

    const hasAss = await createAssFile(timeline, width, height, settings.includeCaptions, assPath);
    const args = ["-y"];
    for (const file of clipFiles) args.push("-i", file);
    for (let index = 0; index < audioFiles.length; index += 1) {
      if (timeline.audioTracks?.[index]?.loop) args.push("-stream_loop", "-1");
      args.push("-i", audioFiles[index]);
    }

    const filters = [];
    const durations = [];
    for (let index = 0; index < timeline.clips.length; index += 1) {
      const clip = timeline.clips[index];
      const sourceDuration = Math.max(0.1, Number(clip.trimEndSeconds) - Number(clip.trimStartSeconds));
      const outputDuration = sourceDuration / Math.max(0.25, Number(clip.playbackRate || 1));
      durations.push(outputDuration);
      const transforms = [];
      if (clip.flipX) transforms.push("hflip");
      if (clip.flipY) transforms.push("vflip");
      if (clip.rotation === 90) transforms.push("transpose=1");
      if (clip.rotation === 180) transforms.push("transpose=1", "transpose=1");
      if (clip.rotation === 270) transforms.push("transpose=2");
      const fit = clip.fit === "cover"
        ? `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`
        : `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=${String(timeline.canvas?.background || "#000000").replace("#", "0x")}`;
      const filterMap = clip.filter === "mono" ? ",hue=s=0" : clip.filter === "warm" ? ",colorbalance=rs=.06:gs=.02:bs=-.04" : clip.filter === "cool" ? ",colorbalance=rs=-.04:bs=.06" : clip.filter === "fade" ? ",curves=preset=lighter" : clip.filter === "cinematic" ? ",eq=contrast=1.12:saturation=.86" : clip.filter === "vivid" ? ",eq=contrast=1.08:saturation=1.25" : "";
      const eq = `eq=brightness=${Number(clip.brightness || 0).toFixed(3)}:contrast=${(1 + Number(clip.contrast || 0)).toFixed(3)}:saturation=${(1 + Number(clip.saturation || 0)).toFixed(3)}`;
      filters.push(`[${index}:v]trim=start=${Number(clip.trimStartSeconds).toFixed(4)}:end=${Number(clip.trimEndSeconds).toFixed(4)},setpts=(PTS-STARTPTS)/${Math.max(0.25, Number(clip.playbackRate || 1)).toFixed(5)},settb=AVTB,${transforms.length ? transforms.join(",") + "," : ""}${fit},${eq}${filterMap},fps=${settings.frameRate},format=yuv420p[v${index}]`);
      if (clipHasAudio[index]) {
        const volume = clip.muted ? 0 : Math.max(0, Number(clip.volume ?? 1));
        filters.push(`[${index}:a]atrim=start=${Number(clip.trimStartSeconds).toFixed(4)}:end=${Number(clip.trimEndSeconds).toFixed(4)},asetpts=PTS-STARTPTS,${atempoFilters(clip.playbackRate)},volume=${volume.toFixed(4)},aresample=48000[a${index}]`);
      } else {
        filters.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${outputDuration.toFixed(4)}[a${index}]`);
      }
    }

    let currentV = "v0";
    let currentA = "a0";
    let currentDuration = durations[0];
    for (let index = 1; index < timeline.clips.length; index += 1) {
      const previous = timeline.clips[index - 1];
      const requested = previous.transitionAfter?.type === "none" ? 0.001 : Number(previous.transitionAfter?.durationSeconds || 0.35);
      const transitionDuration = Math.max(0.001, Math.min(requested, durations[index - 1] / 2, durations[index] / 2));
      const offset = Math.max(0, currentDuration - transitionDuration);
      const nextV = `vx${index}`;
      const nextA = `ax${index}`;
      filters.push(`[${currentV}][v${index}]xfade=transition=${transitionName(previous.transitionAfter?.type)}:duration=${transitionDuration.toFixed(4)}:offset=${offset.toFixed(4)}[${nextV}]`);
      filters.push(`[${currentA}][a${index}]acrossfade=d=${transitionDuration.toFixed(4)}:c1=tri:c2=tri[${nextA}]`);
      currentDuration += durations[index] - transitionDuration;
      currentV = nextV;
      currentA = nextA;
    }

    const mixedLabels = [currentA];
    for (let index = 0; index < (timeline.audioTracks || []).length; index += 1) {
      const track = timeline.audioTracks[index];
      const inputIndex = clipFiles.length + index;
      const delay = Math.max(0, Math.round(Number(track.startSeconds || 0) * 1000));
      const trimStart = Math.max(0, Number(track.trimStartSeconds || 0));
      const trimEnd = Math.max(trimStart + 0.05, Number(track.trimEndSeconds || track.durationMs / 1000 || currentDuration));
      const label = `extra${index}`;
      const fadeIn = Math.max(0, Number(track.fadeInSeconds || 0));
      const fadeOut = Math.max(0, Number(track.fadeOutSeconds || 0));
      const outputTrackDuration = Math.max(0.05, (trimEnd - trimStart) / Math.max(0.25, Number(track.playbackRate || 1)));
      const fadeOutStart = Math.max(0, outputTrackDuration - fadeOut);
      filters.push(`[${inputIndex}:a]atrim=start=${trimStart.toFixed(4)}:end=${trimEnd.toFixed(4)},asetpts=PTS-STARTPTS,${atempoFilters(track.playbackRate)},volume=${track.muted ? 0 : Math.max(0, Number(track.volume ?? 1)).toFixed(4)}${fadeIn ? `,afade=t=in:st=0:d=${fadeIn.toFixed(4)}` : ""}${fadeOut ? `,afade=t=out:st=${fadeOutStart.toFixed(4)}:d=${fadeOut.toFixed(4)}` : ""},adelay=${delay}|${delay},aresample=48000[${label}]`);
      mixedLabels.push(label);
    }

    let finalA = currentA;
    if (mixedLabels.length > 1) {
      finalA = "mixedaudio";
      filters.push(`${mixedLabels.map((label) => `[${label}]`).join("")}amix=inputs=${mixedLabels.length}:duration=longest:dropout_transition=2${settings.normalizeAudio ? ",loudnorm=I=-16:LRA=11:TP=-1.5" : ""},atrim=duration=${currentDuration.toFixed(4)}[${finalA}]`);
    } else if (settings.normalizeAudio) {
      finalA = "normaudio";
      filters.push(`[${currentA}]loudnorm=I=-16:LRA=11:TP=-1.5,atrim=duration=${currentDuration.toFixed(4)}[${finalA}]`);
    }

    let finalV = currentV;
    if (hasAss) {
      finalV = "subbed";
      const escaped = assPath.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
      filters.push(`[${currentV}]subtitles='${escaped}'[${finalV}]`);
    }

    args.push(
      "-filter_complex", filters.join(";"),
      "-map", `[${finalV}]`,
      "-map", `[${finalA}]`,
      "-c:v", "libx264",
      "-preset", process.env.FFMPEG_PRESET || "medium",
      "-profile:v", "high",
      "-pix_fmt", "yuv420p",
      "-r", String(settings.frameRate),
      "-b:v", `${settings.bitrateMbps}M`,
      "-maxrate", `${Math.max(settings.bitrateMbps + 1, settings.bitrateMbps * 1.2).toFixed(1)}M`,
      "-bufsize", `${Math.max(settings.bitrateMbps * 2, 2).toFixed(1)}M`,
      "-c:a", "aac",
      "-b:a", "192k",
      "-ar", "48000",
      "-movflags", "+faststart",
      "-t", currentDuration.toFixed(4),
      output
    );

    await updateJob(jobId, { progress: 24, stage: "Rendering final MP4", output_width: width, output_height: height });
    await runFfmpeg(args, currentDuration, async (progress) => {
      if (await isCancelled(jobId)) return false;
      await updateJob(jobId, { progress: 24 + Math.round(progress * 66), stage: "Rendering final MP4" });
      return true;
    });
    if (await isCancelled(jobId)) return;

    await updateJob(jobId, { progress: 92, stage: "Uploading final video" });
    const storagePath = `${job.user_id}/${job.project_id}/renders/${jobId}.mp4`;
    const bytes = await readFile(output);
    const { error: uploadError } = await supabase.storage.from(bucket).upload(storagePath, bytes, { contentType: "video/mp4", upsert: true });
    if (uploadError) throw uploadError;
    const outputUrl = supabase.storage.from(bucket).getPublicUrl(storagePath).data.publicUrl;
    const durationMs = Math.max(0, Math.round(currentDuration * 1000));
    const completedManifest = {
      ...(job.manifest_snapshot || project.edit_manifest || {}),
      version: 4,
      export: {
        ...((job.manifest_snapshot || project.edit_manifest || {}).export || {}),
        settings,
        lastJobId: jobId,
        lastRenderedAt: new Date().toISOString(),
        useRenderedFile: true,
      },
    };
    await supabase.from("berries_studio_projects").update({
      rendered_url: outputUrl,
      rendered_storage_path: storagePath,
      mime_type: "video/mp4",
      width,
      height,
      duration_ms: durationMs,
      edit_manifest: completedManifest,
    }).eq("id", job.project_id).eq("user_id", job.user_id);
    await updateJob(jobId, {
      status: "completed",
      progress: 100,
      stage: "Final MP4 ready",
      output_url: outputUrl,
      output_storage_path: storagePath,
      output_width: width,
      output_height: height,
      output_duration_ms: durationMs,
      completed_at: new Date().toISOString(),
      error_message: null,
    });
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
}

function runCapture(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (code) => code === 0 ? resolve(stdout) : reject(new Error(stderr || `${command} exited with ${code}`)));
  });
}

function runFfmpeg(args, durationSeconds, onProgress) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    let lastProgress = -1;
    let chain = Promise.resolve(true);
    child.stderr.on("data", (chunk) => {
      const text = chunk.toString();
      stderr = (stderr + text).slice(-12000);
      const matches = [...text.matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
      const match = matches[matches.length - 1];
      if (!match) return;
      const seconds = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
      const progress = Math.max(0, Math.min(1, seconds / Math.max(0.1, durationSeconds)));
      const integer = Math.floor(progress * 100);
      if (integer < lastProgress + 2) return;
      lastProgress = integer;
      chain = chain.then(() => onProgress(progress)).then((keepGoing) => {
        if (keepGoing === false && !child.killed) child.kill("SIGTERM");
        return keepGoing;
      });
    });
    child.on("error", reject);
    child.on("close", async (code) => {
      await chain.catch(() => undefined);
      if (code === 0) resolve();
      else reject(new Error(stderr || `ffmpeg exited with ${code}`));
    });
  });
}
