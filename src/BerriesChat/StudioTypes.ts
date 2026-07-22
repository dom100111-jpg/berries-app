export type StudioProjectType = "image" | "video";
export type StudioProjectStatus = "draft" | "published" | "deleted";

export type StudioImageAction =
  | { type: "rotate"; degrees: number }
  | { type: "flip"; axis: "horizontal" | "vertical" }
  | { type: "crop"; originX: number; originY: number; width: number; height: number }
  | { type: "resize"; width?: number; height?: number };

export type StudioTextOverlay = {
  text: string;
  x: number;
  y: number;
  size: "small" | "medium" | "large";
  color: string;
  background: boolean;
  align?: "left" | "center" | "right";
  fontStyle?: "regular" | "bold" | "serif" | "mono";
};

export type StudioElementLayer = {
  id: string;
  kind: "rectangle" | "circle" | "line";
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  strokeWidth: number;
};

export type StudioCanvasSettings = {
  aspectRatio: number | null;
  fit: "contain" | "cover";
  background: string;
};

export type StudioPhotoFilterId =
  | "original"
  | "vivid"
  | "warm"
  | "cool"
  | "mono"
  | "noir"
  | "fade"
  | "film"
  | "sepia"
  | "pastel";

export type StudioPhotoAdjustments = {
  brightness: number;
  contrast: number;
  saturation: number;
  exposure: number;
  warmth: number;
  tint: number;
  highlights: number;
  shadows: number;
  fade: number;
  blur: number;
  sharpness: number;
  vignette: number;
};

export type StudioPhotoMask =
  | "none"
  | "rounded"
  | "circle"
  | "squircle"
  | "diamond";

export type StudioPhotoFrame =
  | "none"
  | "simple"
  | "polaroid"
  | "film"
  | "neon";

export type StudioPhotoLayerBase = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  zIndex: number;
  visible: boolean;
  locked?: boolean;
};

export type StudioPhotoImageLayer = StudioPhotoLayerBase & {
  kind: "image";
  sourceUrl?: string | null;
  sourceStoragePath?: string | null;
  pixelWidth?: number | null;
  pixelHeight?: number | null;
  fit: "contain" | "cover";
  flipX: boolean;
  flipY: boolean;
  filter?: StudioPhotoFilterId;
  adjustments?: Partial<StudioPhotoAdjustments>;
  mask: StudioPhotoMask;
  borderColor: string;
  borderWidth: number;
  cornerRadius: number;
};

export type StudioPhotoTextLayer = StudioPhotoLayerBase & {
  kind: "text";
  text: string;
  color: string;
  backgroundColor: string;
  backgroundOpacity: number;
  fontFamily: "sans" | "serif" | "mono";
  fontWeight: "normal" | "bold";
  fontStyle: "normal" | "italic";
  fontSize: number;
  align: "left" | "center" | "right";
  letterSpacing: number;
  lineHeight: number;
};

export type StudioPhotoShapeKind =
  | "rectangle"
  | "circle"
  | "line"
  | "triangle"
  | "star"
  | "heart";

export type StudioPhotoShapeLayer = StudioPhotoLayerBase & {
  kind: "shape";
  shape: StudioPhotoShapeKind;
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  cornerRadius: number;
};

export type StudioPhotoStickerLayer = StudioPhotoLayerBase & {
  kind: "sticker";
  emoji: string;
  backgroundColor: string;
};

export type StudioPhotoLayer =
  | StudioPhotoImageLayer
  | StudioPhotoTextLayer
  | StudioPhotoShapeLayer
  | StudioPhotoStickerLayer;

export type StudioPhotoBackground = {
  type: "solid" | "blurred-photo";
  color: string;
  blur: number;
};

export type StudioPhotoFrameSettings = {
  style: StudioPhotoFrame;
  color: string;
  width: number;
};

export type StudioPhotoSettings = {
  filter: StudioPhotoFilterId;
  adjustments: StudioPhotoAdjustments;
  background: StudioPhotoBackground;
  frame: StudioPhotoFrameSettings;
  layers: StudioPhotoLayer[];
};


export type StudioVideoTransitionType =
  | "none"
  | "fade"
  | "dissolve"
  | "slide-left"
  | "slide-right";

export type StudioVideoFilterId =
  | "original"
  | "vivid"
  | "warm"
  | "cool"
  | "mono"
  | "fade"
  | "cinematic";

export type StudioVideoClip = {
  id: string;
  sourceUrl: string;
  storagePath?: string | null;
  thumbnailUrl?: string | null;
  mimeType?: string | null;
  width?: number | null;
  height?: number | null;
  durationMs: number;
  trimStartSeconds: number;
  trimEndSeconds: number;
  playbackRate: number;
  muted: boolean;
  volume: number;
  rotation: 0 | 90 | 180 | 270;
  flipX: boolean;
  flipY: boolean;
  fit: "contain" | "cover";
  filter: StudioVideoFilterId;
  brightness: number;
  contrast: number;
  saturation: number;
  transitionAfter: {
    type: StudioVideoTransitionType;
    durationSeconds: number;
  };
};

export type StudioVideoTextLayer = {
  id: string;
  text: string;
  startSeconds: number;
  endSeconds: number;
  x: number;
  y: number;
  color: string;
  backgroundColor: string;
  backgroundOpacity: number;
  fontSize: number;
  fontWeight: "normal" | "bold";
  align: "left" | "center" | "right";
};

export type StudioAudioTrackKind =
  | "music"
  | "sound-effect"
  | "voiceover"
  | "extracted"
  | "tts";

export type StudioAudioTrack = {
  id: string;
  kind: StudioAudioTrackKind;
  title: string;
  sourceUrl: string;
  storagePath?: string | null;
  mimeType?: string | null;
  durationMs: number;
  startSeconds: number;
  trimStartSeconds: number;
  trimEndSeconds: number;
  playbackRate: number;
  volume: number;
  muted: boolean;
  loop: boolean;
  fadeInSeconds: number;
  fadeOutSeconds: number;
  sourceClipId?: string | null;
  language?: string | null;
  voice?: string | null;
};

export type StudioCaptionCue = {
  id: string;
  startSeconds: number;
  endSeconds: number;
  text: string;
  confidence?: number | null;
};

export type StudioCaptionStyle = {
  preset: "classic" | "bold" | "bubble" | "minimal" | "karaoke";
  fontFamily: "sans" | "serif" | "mono";
  fontWeight: "normal" | "bold" | "900";
  fontSize: number;
  color: string;
  backgroundColor: string;
  backgroundOpacity: number;
  outlineColor: string;
  outlineWidth: number;
  align: "left" | "center" | "right";
  position: "top" | "middle" | "bottom";
  uppercase: boolean;
};

export type StudioCaptionTrack = {
  id: string;
  name: string;
  language: string;
  source: "automatic" | "translated" | "manual";
  translatedFromTrackId?: string | null;
  visible: boolean;
  cues: StudioCaptionCue[];
  style: StudioCaptionStyle;
};

export type StudioVideoExportSettings = {
  resolution: "480p" | "720p" | "1080p";
  frameRate: 24 | 30 | 60;
  bitrateMbps: number;
  includeCaptions: boolean;
  normalizeAudio: boolean;
  format: "mp4";
};

export type StudioVideoRenderStatus =
  | "queued"
  | "dispatching"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

export type StudioVideoRenderJob = {
  id: string;
  project_id: string;
  user_id: string;
  status: StudioVideoRenderStatus;
  progress: number;
  stage?: string | null;
  settings: StudioVideoExportSettings;
  manifest_snapshot: StudioEditManifest;
  output_url?: string | null;
  output_storage_path?: string | null;
  output_width?: number | null;
  output_height?: number | null;
  output_duration_ms?: number | null;
  error_message?: string | null;
  worker_job_id?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  cancelled_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type StudioVideoTimeline = {
  version: 1 | 2;
  clips: StudioVideoClip[];
  textLayers: StudioVideoTextLayer[];
  audioTracks: StudioAudioTrack[];
  captionTracks: StudioCaptionTrack[];
  selectedClipId?: string | null;
  selectedAudioTrackId?: string | null;
  selectedCaptionTrackId?: string | null;
  canvas: {
    aspectRatio: number | null;
    background: string;
  };
};

export type StudioEditManifest = {
  version: 1 | 2 | 3 | 4;
  templateId?: string | null;
  aspectRatio?: number | null;
  imageActions?: StudioImageAction[];
  textOverlay?: StudioTextOverlay | null;
  elements?: StudioElementLayer[];
  canvas?: StudioCanvasSettings;
  photo?: StudioPhotoSettings;
  video?: {
    trimStartSeconds: number;
    trimEndSeconds: number | null;
    playbackRate: number;
    muted: boolean;
    coverTimeSeconds: number;
  };
  videoTimeline?: StudioVideoTimeline;
  export?: {
    settings: StudioVideoExportSettings;
    lastJobId?: string | null;
    lastRenderedAt?: string | null;
    useRenderedFile?: boolean;
  };
};

export type StudioProject = {
  id: string;
  user_id: string;
  title: string;
  project_type: StudioProjectType;
  source_url: string;
  source_storage_path?: string | null;
  rendered_url?: string | null;
  rendered_storage_path?: string | null;
  thumbnail_url?: string | null;
  mime_type?: string | null;
  width?: number | null;
  height?: number | null;
  duration_ms?: number | null;
  edit_manifest: StudioEditManifest;
  status: StudioProjectStatus;
  published_post_id?: string | null;
  created_at: string;
  updated_at: string;
};

export type StudioCreateAsset = {
  uri: string;
  type: StudioProjectType;
  mimeType: string;
  fileName: string;
  width?: number | null;
  height?: number | null;
  durationMs?: number | null;
  thumbnailUri?: string | null;
};

export type StudioProjectSeed = {
  title?: string;
  templateId?: string | null;
  aspectRatio?: number | null;
  manifest?: Partial<StudioEditManifest>;
};
