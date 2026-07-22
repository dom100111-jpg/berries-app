import * as DocumentPicker from "expo-document-picker";
import { Audio } from "expo-av";
import { supabase } from "../lib/supabase";
import { uploadStudioFile } from "./StudioEngine";
import {
  resolveBuiltInAudioUri,
  type StudioBuiltInAudio,
} from "./StudioAudioLibrary";
import type {
  StudioAudioTrack,
  StudioAudioTrackKind,
  StudioCaptionCue,
  StudioCaptionStyle,
  StudioCaptionTrack,
  StudioVideoClip,
  StudioVideoTimeline,
} from "./StudioTypes";
import {
  clipTimelineOffset,
  clipTrimmedSourceDuration,
  createVideoClipId,
} from "./StudioVideoTimeline";

export const DEFAULT_CAPTION_STYLE: StudioCaptionStyle = {
  preset: "classic",
  fontFamily: "sans",
  fontWeight: "bold",
  fontSize: 27,
  color: "#ffffff",
  backgroundColor: "#000000",
  backgroundOpacity: 0.62,
  outlineColor: "#000000",
  outlineWidth: 0,
  align: "center",
  position: "bottom",
  uppercase: false,
};

export const CAPTION_STYLE_PRESETS: Record<
  StudioCaptionStyle["preset"],
  Partial<StudioCaptionStyle>
> = {
  classic: {
    fontFamily: "sans",
    fontWeight: "bold",
    fontSize: 27,
    color: "#ffffff",
    backgroundColor: "#000000",
    backgroundOpacity: 0.62,
    outlineColor: "#000000",
    outlineWidth: 0,
  },
  bold: {
    fontFamily: "sans",
    fontWeight: "900",
    fontSize: 34,
    color: "#ffffff",
    backgroundColor: "#000000",
    backgroundOpacity: 0,
    outlineColor: "#000000",
    outlineWidth: 2,
  },
  bubble: {
    fontFamily: "sans",
    fontWeight: "bold",
    fontSize: 28,
    color: "#111111",
    backgroundColor: "#ffffff",
    backgroundOpacity: 0.92,
    outlineColor: "#ffffff",
    outlineWidth: 0,
  },
  minimal: {
    fontFamily: "sans",
    fontWeight: "normal",
    fontSize: 24,
    color: "#ffffff",
    backgroundColor: "#000000",
    backgroundOpacity: 0,
    outlineColor: "#000000",
    outlineWidth: 1,
  },
  karaoke: {
    fontFamily: "sans",
    fontWeight: "900",
    fontSize: 32,
    color: "#ffffff",
    backgroundColor: "#111111",
    backgroundOpacity: 0.7,
    outlineColor: "#000000",
    outlineWidth: 1,
  },
};

function extensionMime(name: string, fallback = "audio/m4a") {
  const lower = name.toLowerCase();
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".aac")) return "audio/aac";
  if (lower.endsWith(".ogg")) return "audio/ogg";
  if (lower.endsWith(".webm")) return "audio/webm";
  if (lower.endsWith(".m4a") || lower.endsWith(".mp4")) return "audio/mp4";
  return fallback;
}

async function requireStudioUserId() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Sign in before adding Studio audio.");
  return data.user.id;
}

async function getAudioDurationMs(uri: string, fallbackMs: number) {
  let sound: Audio.Sound | null = null;
  try {
    const created = await Audio.Sound.createAsync(
      { uri },
      { shouldPlay: false, progressUpdateIntervalMillis: 250 }
    );
    sound = created.sound;
    const status = created.status;
    if (status.isLoaded && Number(status.durationMillis || 0) > 0) {
      return Number(status.durationMillis);
    }
  } catch {
    // Some remote providers do not expose duration before playback. Use the safe fallback.
  } finally {
    if (sound) await sound.unloadAsync().catch(() => undefined);
  }
  return Math.max(100, fallbackMs);
}

function makeAudioTrack(args: {
  kind: StudioAudioTrackKind;
  title: string;
  sourceUrl: string;
  storagePath?: string | null;
  mimeType?: string | null;
  durationMs: number;
  startSeconds: number;
  sourceClipId?: string | null;
  trimStartSeconds?: number;
  trimEndSeconds?: number;
  playbackRate?: number;
  language?: string | null;
  voice?: string | null;
}): StudioAudioTrack {
  const durationSeconds = Math.max(0.1, args.durationMs / 1000);
  const trimStart = Math.max(0, Number(args.trimStartSeconds || 0));
  const trimEnd = Math.max(
    trimStart + 0.05,
    Math.min(durationSeconds, Number(args.trimEndSeconds ?? durationSeconds))
  );
  return {
    id: createVideoClipId("audio"),
    kind: args.kind,
    title: args.title.trim() || "Audio track",
    sourceUrl: args.sourceUrl,
    storagePath: args.storagePath || null,
    mimeType: args.mimeType || "audio/mp4",
    durationMs: Math.max(100, Math.round(args.durationMs)),
    startSeconds: Math.max(0, Number(args.startSeconds || 0)),
    trimStartSeconds: trimStart,
    trimEndSeconds: trimEnd,
    playbackRate: Math.max(0.25, Math.min(4, Number(args.playbackRate || 1))),
    volume: args.kind === "music" ? 0.65 : 1,
    muted: false,
    loop: args.kind === "music",
    fadeInSeconds: args.kind === "music" ? 0.35 : 0,
    fadeOutSeconds: args.kind === "music" ? 0.5 : 0,
    sourceClipId: args.sourceClipId || null,
    language: args.language || null,
    voice: args.voice || null,
  };
}

export async function importStudioAudioTrack(args: {
  projectId: string;
  kind: Extract<StudioAudioTrackKind, "music" | "sound-effect" | "voiceover">;
  startSeconds: number;
}) {
  const result = await DocumentPicker.getDocumentAsync({
    type: "audio/*",
    multiple: false,
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets[0]) return null;
  const selected = result.assets[0];
  const mimeType = selected.mimeType || extensionMime(selected.name);
  const durationMs = await getAudioDurationMs(
    selected.uri,
    args.kind === "music" ? 30_000 : args.kind === "voiceover" ? 10_000 : 2_000
  );
  const userId = await requireStudioUserId();
  const uploaded = await uploadStudioFile(
    selected.uri,
    userId,
    mimeType,
    `${args.projectId}/audio/${args.kind}`
  );
  return makeAudioTrack({
    kind: args.kind,
    title: selected.name.replace(/\.[^.]+$/, ""),
    sourceUrl: uploaded.publicUrl,
    storagePath: uploaded.path,
    mimeType,
    durationMs,
    startSeconds: args.startSeconds,
  });
}

export async function addBuiltInStudioAudio(args: {
  projectId: string;
  item: StudioBuiltInAudio;
  startSeconds: number;
}) {
  const uri = await resolveBuiltInAudioUri(args.item);
  const userId = await requireStudioUserId();
  const uploaded = await uploadStudioFile(
    uri,
    userId,
    "audio/wav",
    `${args.projectId}/audio/library`
  );
  return makeAudioTrack({
    kind: args.item.kind,
    title: args.item.title,
    sourceUrl: uploaded.publicUrl,
    storagePath: uploaded.path,
    mimeType: "audio/wav",
    durationMs: args.item.durationMs,
    startSeconds: args.startSeconds,
  });
}

export async function uploadStudioVoiceRecording(args: {
  projectId: string;
  uri: string;
  durationMs: number;
  startSeconds: number;
}) {
  const userId = await requireStudioUserId();
  const mimeType = extensionMime(args.uri, "audio/mp4");
  const uploaded = await uploadStudioFile(
    args.uri,
    userId,
    mimeType,
    `${args.projectId}/audio/voiceover`
  );
  return makeAudioTrack({
    kind: "voiceover",
    title: `Voice recording ${new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    })}`,
    sourceUrl: uploaded.publicUrl,
    storagePath: uploaded.path,
    mimeType,
    durationMs: Math.max(100, args.durationMs),
    startSeconds: args.startSeconds,
  });
}

export function extractStudioClipAudio(
  timeline: StudioVideoTimeline,
  clip: StudioVideoClip
) {
  return makeAudioTrack({
    kind: "extracted",
    title: `Extracted audio · Clip ${
      timeline.clips.findIndex((item) => item.id === clip.id) + 1
    }`,
    sourceUrl: clip.sourceUrl,
    storagePath: clip.storagePath || null,
    mimeType: clip.mimeType || "video/mp4",
    durationMs: clip.durationMs,
    startSeconds: clipTimelineOffset(timeline, clip.id),
    sourceClipId: clip.id,
    trimStartSeconds: clip.trimStartSeconds,
    trimEndSeconds: clip.trimEndSeconds,
    playbackRate: clip.playbackRate,
  });
}

async function invokeAudioAi<T>(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("studio-audio-ai", {
    body,
  });
  if (error) throw new Error(error.message || "Studio Audio AI request failed.");
  if (data?.error) throw new Error(String(data.error));
  return data as T;
}

export async function generateStudioTtsTrack(args: {
  projectId: string;
  text: string;
  voice: string;
  language: string;
  startSeconds: number;
}) {
  const text = args.text.trim();
  if (!text) throw new Error("Enter text for the voice track.");
  const result = await invokeAudioAi<{
    sourceUrl: string;
    storagePath: string;
    mimeType: string;
    durationMs: number;
  }>({
    action: "tts",
    projectId: args.projectId,
    text,
    voice: args.voice,
    language: args.language,
  });
  return makeAudioTrack({
    kind: "tts",
    title: `Text to speech · ${args.voice}`,
    sourceUrl: result.sourceUrl,
    storagePath: result.storagePath,
    mimeType: result.mimeType || "audio/mpeg",
    durationMs:
      Number(result.durationMs || 0) ||
      Math.max(900, Math.round((text.split(/\s+/).length / 2.4) * 1000)),
    startSeconds: args.startSeconds,
    language: args.language,
    voice: args.voice,
  });
}

type TranscriptionSegment = {
  start: number;
  end: number;
  text: string;
  confidence?: number | null;
};

export async function generateAutomaticStudioCaptions(args: {
  projectId: string;
  timeline: StudioVideoTimeline;
  language?: string;
}) {
  const cues: StudioCaptionCue[] = [];
  let detectedLanguage = args.language || "auto";

  for (let index = 0; index < args.timeline.clips.length; index += 1) {
    const clip = args.timeline.clips[index];
    const response = await invokeAudioAi<{
      language?: string;
      segments: TranscriptionSegment[];
    }>({
      action: "transcribe",
      projectId: args.projectId,
      sourceUrl: clip.sourceUrl,
      sourceStoragePath: clip.storagePath || null,
      language: args.language || null,
      clipId: clip.id,
    });
    if (response.language) detectedLanguage = response.language;
    const offset = clipTimelineOffset(args.timeline, clip.id);
    const speed = Math.max(0.1, clip.playbackRate);
    const trimmedDuration = clipTrimmedSourceDuration(clip) / speed;

    for (const segment of response.segments || []) {
      const sourceStart = Math.max(clip.trimStartSeconds, Number(segment.start || 0));
      const sourceEnd = Math.min(clip.trimEndSeconds, Number(segment.end || 0));
      const text = String(segment.text || "").trim();
      if (!text || sourceEnd <= sourceStart) continue;
      const startSeconds = offset + (sourceStart - clip.trimStartSeconds) / speed;
      const endSeconds = Math.min(
        offset + trimmedDuration,
        offset + (sourceEnd - clip.trimStartSeconds) / speed
      );
      cues.push({
        id: createVideoClipId("caption"),
        startSeconds,
        endSeconds: Math.max(startSeconds + 0.12, endSeconds),
        text,
        confidence:
          segment.confidence == null ? null : Number(segment.confidence),
      });
    }
  }

  if (!cues.length) {
    throw new Error("No spoken words were detected in this timeline.");
  }

  const track: StudioCaptionTrack = {
    id: createVideoClipId("captions"),
    name: detectedLanguage === "auto" ? "Automatic captions" : `${detectedLanguage} captions`,
    language: detectedLanguage,
    source: "automatic",
    translatedFromTrackId: null,
    visible: true,
    cues: cues.sort((a, b) => a.startSeconds - b.startSeconds),
    style: { ...DEFAULT_CAPTION_STYLE },
  };
  return track;
}

export async function translateStudioCaptionTrack(args: {
  projectId: string;
  track: StudioCaptionTrack;
  targetLanguage: string;
}) {
  if (!args.track.cues.length) throw new Error("This caption track is empty.");
  const result = await invokeAudioAi<{
    cues: Array<{ id: string; text: string }>;
  }>({
    action: "translate",
    projectId: args.projectId,
    sourceLanguage: args.track.language,
    targetLanguage: args.targetLanguage,
    cues: args.track.cues.map((cue) => ({ id: cue.id, text: cue.text })),
  });
  const translated = new Map(
    (result.cues || []).map((cue) => [String(cue.id), String(cue.text || "")])
  );
  return {
    ...args.track,
    id: createVideoClipId("captions"),
    name: `${args.targetLanguage} translation`,
    language: args.targetLanguage,
    source: "translated" as const,
    translatedFromTrackId: args.track.id,
    cues: args.track.cues.map((cue) => ({
      ...cue,
      id: createVideoClipId("caption"),
      text: translated.get(cue.id)?.trim() || cue.text,
    })),
  };
}
