import type {
  StudioAudioTrack,
  StudioCaptionStyle,
  StudioCaptionTrack,
  StudioEditManifest,
  StudioProject,
  StudioVideoClip,
  StudioVideoFilterId,
  StudioVideoTimeline,
} from "./StudioTypes";

export const MIN_VIDEO_SEGMENT_SECONDS = 0.25;

export function createVideoClipId(prefix = "clip") {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function clampVideoValue(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

export function clipSourceDurationSeconds(clip: StudioVideoClip) {
  return Math.max(
    MIN_VIDEO_SEGMENT_SECONDS,
    Number(clip.durationMs || 0) / 1000 || clip.trimEndSeconds || 1
  );
}

export function clipTrimmedSourceDuration(clip: StudioVideoClip) {
  return Math.max(
    MIN_VIDEO_SEGMENT_SECONDS,
    Number(clip.trimEndSeconds || 0) - Number(clip.trimStartSeconds || 0)
  );
}

export function clipOutputDuration(clip: StudioVideoClip) {
  return clipTrimmedSourceDuration(clip) / Math.max(0.1, Number(clip.playbackRate || 1));
}

export function clipTransitionDuration(clip: StudioVideoClip) {
  return clip.transitionAfter?.type && clip.transitionAfter.type !== "none"
    ? Math.max(0.1, Number(clip.transitionAfter.durationSeconds || 0.35))
    : 0;
}

export function timelineDuration(timeline: StudioVideoTimeline) {
  return timeline.clips.reduce(
    (sum, clip, index) =>
      sum +
      clipOutputDuration(clip) +
      (index < timeline.clips.length - 1 ? clipTransitionDuration(clip) : 0),
    0
  );
}

export function timelineDurationMs(timeline: StudioVideoTimeline | null | undefined) {
  return Math.max(0, Math.round((timeline ? timelineDuration(timeline) : 0) * 1000));
}

export function clipTimelineOffset(timeline: StudioVideoTimeline, clipId: string) {
  let offset = 0;
  for (const clip of timeline.clips) {
    if (clip.id === clipId) return offset;
    offset += clipOutputDuration(clip);
    if (timeline.clips.indexOf(clip) < timeline.clips.length - 1) {
      offset += clipTransitionDuration(clip);
    }
  }
  return 0;
}

export function sourceTimeToTimelineTime(
  timeline: StudioVideoTimeline,
  clip: StudioVideoClip,
  sourceSeconds: number
) {
  const relativeSource = clampVideoValue(
    sourceSeconds - clip.trimStartSeconds,
    0,
    clipTrimmedSourceDuration(clip)
  );
  return clipTimelineOffset(timeline, clip.id) + relativeSource / Math.max(0.1, clip.playbackRate);
}

export function timelineTimeToClip(
  timeline: StudioVideoTimeline,
  timelineSeconds: number
): { clip: StudioVideoClip; index: number; sourceSeconds: number } | null {
  if (!timeline.clips.length) return null;
  let remaining = clampVideoValue(timelineSeconds, 0, timelineDuration(timeline));
  for (let index = 0; index < timeline.clips.length; index += 1) {
    const clip = timeline.clips[index];
    const duration = clipOutputDuration(clip);
    if (remaining <= duration || index === timeline.clips.length - 1) {
      return {
        clip,
        index,
        sourceSeconds: clampVideoValue(
          clip.trimStartSeconds + Math.min(remaining, duration) * Math.max(0.1, clip.playbackRate),
          clip.trimStartSeconds,
          clip.trimEndSeconds
        ),
      };
    }
    remaining -= duration;
    const transitionDuration =
      index < timeline.clips.length - 1 ? clipTransitionDuration(clip) : 0;
    if (remaining <= transitionDuration && timeline.clips[index + 1]) {
      return {
        clip: timeline.clips[index + 1],
        index: index + 1,
        sourceSeconds: timeline.clips[index + 1].trimStartSeconds,
      };
    }
    remaining -= transitionDuration;
  }
  return null;
}

export function makeInitialVideoClip(project: StudioProject): StudioVideoClip {
  const legacy = project.edit_manifest?.video;
  const durationSeconds = Math.max(
    MIN_VIDEO_SEGMENT_SECONDS,
    Number(project.duration_ms || 0) / 1000 || Number(legacy?.trimEndSeconds || 0) || 1
  );
  return {
    id: createVideoClipId("source"),
    sourceUrl: project.source_url,
    storagePath: project.source_storage_path || null,
    thumbnailUrl: project.thumbnail_url || null,
    mimeType: project.mime_type || "video/mp4",
    width: project.width || null,
    height: project.height || null,
    durationMs: Math.max(1, Number(project.duration_ms || durationSeconds * 1000)),
    trimStartSeconds: clampVideoValue(Number(legacy?.trimStartSeconds || 0), 0, durationSeconds),
    trimEndSeconds: clampVideoValue(
      Number(legacy?.trimEndSeconds ?? durationSeconds),
      MIN_VIDEO_SEGMENT_SECONDS,
      durationSeconds
    ),
    playbackRate: clampVideoValue(Number(legacy?.playbackRate || 1), 0.25, 4),
    muted: Boolean(legacy?.muted),
    volume: 1,
    rotation: 0,
    flipX: false,
    flipY: false,
    fit: project.edit_manifest?.canvas?.fit === "cover" ? "cover" : "contain",
    filter: "original",
    brightness: 0,
    contrast: 0,
    saturation: 0,
    transitionAfter: { type: "none", durationSeconds: 0.35 },
  };
}

function normalizeClip(raw: Partial<StudioVideoClip>, fallback: StudioVideoClip): StudioVideoClip {
  const durationSeconds = Math.max(
    MIN_VIDEO_SEGMENT_SECONDS,
    Number(raw.durationMs || fallback.durationMs) / 1000 || 1
  );
  const trimStart = clampVideoValue(Number(raw.trimStartSeconds ?? fallback.trimStartSeconds), 0, durationSeconds);
  const trimEnd = clampVideoValue(
    Number(raw.trimEndSeconds ?? fallback.trimEndSeconds ?? durationSeconds),
    trimStart + MIN_VIDEO_SEGMENT_SECONDS,
    durationSeconds
  );
  const rotation = [0, 90, 180, 270].includes(Number(raw.rotation))
    ? (Number(raw.rotation) as 0 | 90 | 180 | 270)
    : fallback.rotation;
  const filter: StudioVideoFilterId = [
    "original",
    "vivid",
    "warm",
    "cool",
    "mono",
    "fade",
    "cinematic",
  ].includes(String(raw.filter))
    ? (raw.filter as StudioVideoFilterId)
    : fallback.filter;

  return {
    ...fallback,
    ...raw,
    id: raw.id || createVideoClipId(),
    sourceUrl: String(raw.sourceUrl || fallback.sourceUrl),
    durationMs: Math.max(1, Number(raw.durationMs || fallback.durationMs)),
    trimStartSeconds: trimStart,
    trimEndSeconds: trimEnd,
    playbackRate: clampVideoValue(Number(raw.playbackRate ?? fallback.playbackRate), 0.25, 4),
    volume: clampVideoValue(Number(raw.volume ?? fallback.volume), 0, 1),
    rotation,
    fit: raw.fit === "cover" ? "cover" : "contain",
    filter,
    brightness: clampVideoValue(Number(raw.brightness || 0), -1, 1),
    contrast: clampVideoValue(Number(raw.contrast || 0), -1, 1),
    saturation: clampVideoValue(Number(raw.saturation || 0), -1, 1),
    transitionAfter: {
      type: raw.transitionAfter?.type || "none",
      durationSeconds: clampVideoValue(
        Number(raw.transitionAfter?.durationSeconds || 0.35),
        0.1,
        1.5
      ),
    },
  };
}

const DEFAULT_CAPTION_STYLE: StudioCaptionStyle = {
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

function normalizeAudioTrack(
  raw: Partial<StudioAudioTrack>,
  maxDuration: number
): StudioAudioTrack | null {
  if (!raw || typeof raw.sourceUrl !== "string" || !raw.sourceUrl.trim()) return null;
  const kinds = ["music", "sound-effect", "voiceover", "extracted", "tts"] as const;
  const kind = kinds.includes(raw.kind as any) ? raw.kind! : "music";
  const durationMs = Math.max(100, Number(raw.durationMs || 1000));
  const durationSeconds = Math.max(0.1, durationMs / 1000);
  const trimStartSeconds = clampVideoValue(Number(raw.trimStartSeconds || 0), 0, durationSeconds);
  const trimEndSeconds = clampVideoValue(
    Number(raw.trimEndSeconds ?? durationSeconds),
    trimStartSeconds + 0.05,
    durationSeconds
  );
  return {
    id: raw.id || createVideoClipId("audio"),
    kind,
    title: String(raw.title || "Audio track"),
    sourceUrl: raw.sourceUrl,
    storagePath: raw.storagePath || null,
    mimeType: raw.mimeType || "audio/mp4",
    durationMs,
    startSeconds: clampVideoValue(Number(raw.startSeconds || 0), 0, Math.max(maxDuration, 0)),
    trimStartSeconds,
    trimEndSeconds,
    playbackRate: clampVideoValue(Number(raw.playbackRate || 1), 0.25, 4),
    volume: clampVideoValue(Number(raw.volume ?? 1), 0, 1),
    muted: Boolean(raw.muted),
    loop: Boolean(raw.loop),
    fadeInSeconds: clampVideoValue(Number(raw.fadeInSeconds || 0), 0, 5),
    fadeOutSeconds: clampVideoValue(Number(raw.fadeOutSeconds || 0), 0, 5),
    sourceClipId: raw.sourceClipId || null,
    language: raw.language || null,
    voice: raw.voice || null,
  };
}

function normalizeCaptionStyle(raw?: Partial<StudioCaptionStyle>): StudioCaptionStyle {
  const presets = ["classic", "bold", "bubble", "minimal", "karaoke"] as const;
  const families = ["sans", "serif", "mono"] as const;
  const weights = ["normal", "bold", "900"] as const;
  const aligns = ["left", "center", "right"] as const;
  const positions = ["top", "middle", "bottom"] as const;
  return {
    ...DEFAULT_CAPTION_STYLE,
    ...raw,
    preset: presets.includes(raw?.preset as any) ? raw!.preset! : DEFAULT_CAPTION_STYLE.preset,
    fontFamily: families.includes(raw?.fontFamily as any) ? raw!.fontFamily! : DEFAULT_CAPTION_STYLE.fontFamily,
    fontWeight: weights.includes(raw?.fontWeight as any) ? raw!.fontWeight! : DEFAULT_CAPTION_STYLE.fontWeight,
    fontSize: clampVideoValue(Number(raw?.fontSize || DEFAULT_CAPTION_STYLE.fontSize), 14, 60),
    backgroundOpacity: clampVideoValue(Number(raw?.backgroundOpacity ?? DEFAULT_CAPTION_STYLE.backgroundOpacity), 0, 1),
    outlineWidth: clampVideoValue(Number(raw?.outlineWidth || 0), 0, 4),
    align: aligns.includes(raw?.align as any) ? raw!.align! : DEFAULT_CAPTION_STYLE.align,
    position: positions.includes(raw?.position as any) ? raw!.position! : DEFAULT_CAPTION_STYLE.position,
    uppercase: Boolean(raw?.uppercase),
  };
}

function normalizeCaptionTrack(
  raw: Partial<StudioCaptionTrack>,
  maxDuration: number
): StudioCaptionTrack | null {
  if (!raw || !Array.isArray(raw.cues)) return null;
  const sources = ["automatic", "translated", "manual"] as const;
  const cues = raw.cues
    .filter((cue) => cue && typeof cue.text === "string" && cue.text.trim())
    .map((cue) => {
      const startSeconds = clampVideoValue(Number(cue.startSeconds || 0), 0, maxDuration);
      return {
        id: cue.id || createVideoClipId("caption"),
        startSeconds,
        endSeconds: clampVideoValue(
          Number(cue.endSeconds ?? startSeconds + 1),
          Math.min(maxDuration, startSeconds + 0.05),
          maxDuration
        ),
        text: String(cue.text || "").trim(),
        confidence: cue.confidence == null ? null : clampVideoValue(Number(cue.confidence), 0, 1),
      };
    })
    .sort((a, b) => a.startSeconds - b.startSeconds);
  if (!cues.length) return null;
  return {
    id: raw.id || createVideoClipId("captions"),
    name: String(raw.name || "Captions"),
    language: String(raw.language || "auto"),
    source: sources.includes(raw.source as any) ? raw.source! : "manual",
    translatedFromTrackId: raw.translatedFromTrackId || null,
    visible: raw.visible !== false,
    cues,
    style: normalizeCaptionStyle(raw.style),
  };
}

export function normalizeVideoTimeline(
  project: StudioProject,
  manifest: StudioEditManifest = project.edit_manifest
): StudioVideoTimeline {
  const initial = makeInitialVideoClip(project);
  const raw = manifest.videoTimeline;
  const clips = Array.isArray(raw?.clips) && raw.clips.length
    ? raw.clips
        .filter((clip) => clip && typeof clip.sourceUrl === "string" && clip.sourceUrl.length > 0)
        .map((clip) => normalizeClip(clip, initial))
    : [initial];
  const selectedClipId = clips.some((clip) => clip.id === raw?.selectedClipId)
    ? raw?.selectedClipId || clips[0].id
    : clips[0].id;
  const maxDuration = clips.reduce(
    (sum, clip, index) =>
      sum +
      clipOutputDuration(clip) +
      (index < clips.length - 1 ? clipTransitionDuration(clip) : 0),
    0
  );
  const textLayers = Array.isArray(raw?.textLayers)
    ? raw.textLayers
        .filter((layer) => layer && typeof layer.text === "string")
        .map((layer) => ({
          id: layer.id || createVideoClipId("text"),
          text: String(layer.text || ""),
          startSeconds: clampVideoValue(Number(layer.startSeconds || 0), 0, maxDuration),
          endSeconds: clampVideoValue(Number(layer.endSeconds ?? maxDuration), 0, maxDuration),
          x: clampVideoValue(Number(layer.x ?? 0.5), 0.05, 0.95),
          y: clampVideoValue(Number(layer.y ?? 0.82), 0.05, 0.95),
          color: layer.color || "#ffffff",
          backgroundColor: layer.backgroundColor || "#000000",
          backgroundOpacity: clampVideoValue(Number(layer.backgroundOpacity ?? 0.45), 0, 1),
          fontSize: clampVideoValue(Number(layer.fontSize || 28), 12, 72),
          fontWeight: (layer.fontWeight === "normal" ? "normal" : "bold") as "normal" | "bold",
          align: (layer.align === "left" || layer.align === "right" ? layer.align : "center") as "left" | "center" | "right",
        }))
    : [];

  const audioTracks = Array.isArray(raw?.audioTracks)
    ? raw.audioTracks
        .map((track) => normalizeAudioTrack(track, maxDuration))
        .filter((track): track is StudioAudioTrack => Boolean(track))
    : [];
  const captionTracks = Array.isArray(raw?.captionTracks)
    ? raw.captionTracks
        .map((track) => normalizeCaptionTrack(track, maxDuration))
        .filter((track): track is StudioCaptionTrack => Boolean(track))
    : [];
  const selectedAudioTrackId = audioTracks.some(
    (track) => track.id === raw?.selectedAudioTrackId
  )
    ? raw?.selectedAudioTrackId || null
    : audioTracks[0]?.id || null;
  const selectedCaptionTrackId = captionTracks.some(
    (track) => track.id === raw?.selectedCaptionTrackId
  )
    ? raw?.selectedCaptionTrackId || null
    : captionTracks[0]?.id || null;

  return {
    version: 2,
    clips,
    textLayers,
    audioTracks,
    captionTracks,
    selectedClipId,
    selectedAudioTrackId,
    selectedCaptionTrackId,
    canvas: {
      aspectRatio:
        raw?.canvas?.aspectRatio ?? manifest.canvas?.aspectRatio ?? manifest.aspectRatio ?? null,
      background: raw?.canvas?.background || manifest.canvas?.background || "#000000",
    },
  };
}

export function splitTimelineClip(
  timeline: StudioVideoTimeline,
  clipId: string,
  sourceSeconds: number
): StudioVideoTimeline {
  const index = timeline.clips.findIndex((clip) => clip.id === clipId);
  if (index < 0) return timeline;
  const clip = timeline.clips[index];
  const splitAt = clampVideoValue(
    sourceSeconds,
    clip.trimStartSeconds + MIN_VIDEO_SEGMENT_SECONDS,
    clip.trimEndSeconds - MIN_VIDEO_SEGMENT_SECONDS
  );
  if (
    splitAt <= clip.trimStartSeconds + MIN_VIDEO_SEGMENT_SECONDS / 2 ||
    splitAt >= clip.trimEndSeconds - MIN_VIDEO_SEGMENT_SECONDS / 2
  ) {
    return timeline;
  }
  const first: StudioVideoClip = {
    ...clip,
    id: createVideoClipId("split-a"),
    trimEndSeconds: splitAt,
    transitionAfter: { type: "none", durationSeconds: clip.transitionAfter.durationSeconds },
  };
  const second: StudioVideoClip = {
    ...clip,
    id: createVideoClipId("split-b"),
    trimStartSeconds: splitAt,
  };
  const clips = [...timeline.clips];
  clips.splice(index, 1, first, second);
  return { ...timeline, clips, selectedClipId: second.id };
}

export function duplicateTimelineClip(
  timeline: StudioVideoTimeline,
  clipId: string
): StudioVideoTimeline {
  const index = timeline.clips.findIndex((clip) => clip.id === clipId);
  if (index < 0) return timeline;
  const clone = { ...timeline.clips[index], id: createVideoClipId("copy") };
  const clips = [...timeline.clips];
  clips.splice(index + 1, 0, clone);
  return { ...timeline, clips, selectedClipId: clone.id };
}

export function moveTimelineClip(
  timeline: StudioVideoTimeline,
  clipId: string,
  direction: -1 | 1
): StudioVideoTimeline {
  const index = timeline.clips.findIndex((clip) => clip.id === clipId);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= timeline.clips.length) return timeline;
  const clips = [...timeline.clips];
  [clips[index], clips[target]] = [clips[target], clips[index]];
  return { ...timeline, clips };
}

export function removeTimelineClip(
  timeline: StudioVideoTimeline,
  clipId: string
): StudioVideoTimeline {
  if (timeline.clips.length <= 1) return timeline;
  const index = timeline.clips.findIndex((clip) => clip.id === clipId);
  const clips = timeline.clips.filter((clip) => clip.id !== clipId);
  const selected = clips[Math.min(Math.max(index, 0), clips.length - 1)];
  return { ...timeline, clips, selectedClipId: selected?.id || null };
}

export function videoClipFilterStyle(clip: StudioVideoClip): any {
  const filter: any[] = [
    { brightness: Math.max(0.15, 1 + clip.brightness * 0.65) },
    { contrast: Math.max(0.2, 1 + clip.contrast * 0.8) },
    { saturate: Math.max(0, 1 + clip.saturation) },
  ];
  if (clip.filter === "vivid") filter.push({ saturate: 1.35 }, { contrast: 1.08 });
  if (clip.filter === "warm") filter.push({ sepia: 0.16 }, { saturate: 1.08 });
  if (clip.filter === "cool") filter.push({ hueRotate: "-12deg" }, { saturate: 1.05 });
  if (clip.filter === "mono") filter.push({ grayscale: 1 }, { contrast: 1.08 });
  if (clip.filter === "fade") filter.push({ contrast: 0.88 }, { saturate: 0.75 }, { brightness: 1.08 });
  if (clip.filter === "cinematic") filter.push({ contrast: 1.18 }, { saturate: 0.82 });
  return filter;
}
