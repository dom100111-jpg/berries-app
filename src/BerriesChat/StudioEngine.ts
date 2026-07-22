
import { decode } from "base64-arraybuffer";
import * as FileSystem from "expo-file-system/legacy";
import {
  FlipType,
  manipulateAsync,
  SaveFormat,
  type Action,
} from "expo-image-manipulator";
import { SUPABASE_ANON_KEY, SUPABASE_URL, supabase } from "../lib/supabase";
import type {
  StudioCreateAsset,
  StudioEditManifest,
  StudioImageAction,
  StudioProject,
  StudioProjectSeed,
  StudioVideoClip,
} from "./StudioTypes";
import {
  clipSourceDurationSeconds,
  createVideoClipId,
  normalizeVideoTimeline,
  timelineDurationMs,
} from "./StudioVideoTimeline";

const STUDIO_BUCKET = "berries-studio-assets";
const DIRECT_UPLOAD_THRESHOLD = 8 * 1024 * 1024;

function extensionFromMime(mimeType: string) {
  const mime = mimeType.toLowerCase();
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/heic") return "heic";
  if (mime === "image/heif") return "heif";
  if (mime === "video/quicktime") return "mov";
  if (mime === "video/webm") return "webm";
  if (mime.startsWith("video/")) return mime.split("/")[1] || "mp4";
  return mime.split("/")[1] || "jpg";
}

async function requireUserId() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Sign in before opening Berries Studio.");
  return data.user.id;
}

async function uploadBinaryFile(
  uri: string,
  path: string,
  mimeType: string
): Promise<void> {
  const session = await supabase.auth.getSession();
  const accessToken = session.data.session?.access_token;
  if (!accessToken) throw new Error("Your session expired. Sign in again.");

  const encodedPath = path
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
  const endpoint = `${SUPABASE_URL}/storage/v1/object/${STUDIO_BUCKET}/${encodedPath}`;

  const response = await FileSystem.uploadAsync(endpoint, uri, {
    httpMethod: "POST",
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": mimeType,
      "x-upsert": "false",
    },
  });

  if (response.status < 200 || response.status >= 300) {
    let message = `Upload failed (${response.status}).`;
    try {
      const parsed = JSON.parse(response.body || "{}");
      message = parsed.message || parsed.error || message;
    } catch {
      if (response.body) message = response.body;
    }
    throw new Error(message);
  }
}

export async function uploadStudioFile(
  uri: string,
  userId: string,
  mimeType: string,
  folder: string
) {
  const path = `${userId}/${folder}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2)}.${extensionFromMime(mimeType)}`;

  const info = await FileSystem.getInfoAsync(uri);
  const size = info.exists && "size" in info ? Number(info.size || 0) : 0;
  const useDirectBinary = mimeType.startsWith("video/") || size >= DIRECT_UPLOAD_THRESHOLD;

  if (useDirectBinary) {
    await uploadBinaryFile(uri, path, mimeType);
  } else {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const arrayBuffer = decode(base64);
    const { error } = await supabase.storage.from(STUDIO_BUCKET).upload(path, arrayBuffer, {
      contentType: mimeType,
      upsert: false,
    });
    if (error) throw error;
  }

  const publicUrl = supabase.storage.from(STUDIO_BUCKET).getPublicUrl(path).data.publicUrl;
  return { path, publicUrl };
}

function baseManifest(asset: StudioCreateAsset): StudioEditManifest {
  const aspectRatio =
    asset.width && asset.height ? Number(asset.width) / Number(asset.height) : null;
  return {
    version: 1,
    templateId: null,
    aspectRatio,
    imageActions: [],
    textOverlay: null,
    elements: [],
    canvas: {
      aspectRatio,
      fit: "contain",
      background: "#000000",
    },
    video: {
      trimStartSeconds: 0,
      trimEndSeconds: asset.durationMs ? asset.durationMs / 1000 : null,
      playbackRate: 1,
      muted: false,
      coverTimeSeconds: 0,
    },
  };
}

function mergeManifest(
  asset: StudioCreateAsset,
  seed?: StudioProjectSeed
): StudioEditManifest {
  const base = baseManifest(asset);
  const partial = seed?.manifest || {};
  return {
    ...base,
    ...partial,
    templateId: seed?.templateId ?? partial.templateId ?? null,
    aspectRatio: seed?.aspectRatio ?? partial.aspectRatio ?? base.aspectRatio,
    imageActions: partial.imageActions || base.imageActions,
    textOverlay: partial.textOverlay ?? base.textOverlay,
    elements: partial.elements || base.elements || [],
    canvas: {
      ...base.canvas!,
      ...(partial.canvas || {}),
      aspectRatio:
        seed?.aspectRatio ??
        partial.canvas?.aspectRatio ??
        partial.aspectRatio ??
        base.canvas?.aspectRatio ??
        null,
    },
    video: {
      ...base.video!,
      ...(partial.video || {}),
      trimEndSeconds:
        partial.video?.trimEndSeconds ??
        base.video?.trimEndSeconds ??
        null,
    },
  };
}

function integerOrNull(value: number | null | undefined) {
  if (value == null || !Number.isFinite(Number(value))) return null;
  return Math.max(0, Math.round(Number(value)));
}

function makeUploadedVideoClip(args: {
  asset: StudioCreateAsset;
  sourceUrl: string;
  storagePath?: string | null;
  thumbnailUrl?: string | null;
}): StudioVideoClip {
  const durationSeconds = Math.max(0.25, Number(args.asset.durationMs || 0) / 1000 || 1);
  return {
    id: createVideoClipId(),
    sourceUrl: args.sourceUrl,
    storagePath: args.storagePath || null,
    thumbnailUrl: args.thumbnailUrl || null,
    mimeType: args.asset.mimeType || "video/mp4",
    width: args.asset.width || null,
    height: args.asset.height || null,
    durationMs: Math.max(1, Number(args.asset.durationMs || durationSeconds * 1000)),
    trimStartSeconds: 0,
    trimEndSeconds: durationSeconds,
    playbackRate: 1,
    muted: false,
    volume: 1,
    rotation: 0,
    flipX: false,
    flipY: false,
    fit: "contain",
    filter: "original",
    brightness: 0,
    contrast: 0,
    saturation: 0,
    transitionAfter: { type: "none", durationSeconds: 0.35 },
  };
}

export async function uploadStudioVideoClip(
  projectId: string,
  asset: StudioCreateAsset
): Promise<StudioVideoClip> {
  if (asset.type !== "video") throw new Error("Choose a video clip.");
  const userId = await requireUserId();
  const uploaded = await uploadStudioFile(
    asset.uri,
    userId,
    asset.mimeType,
    `${projectId}/clips`
  );
  let thumbnailUrl: string | null = null;
  if (asset.thumbnailUri) {
    const thumbnail = await uploadStudioFile(
      asset.thumbnailUri,
      userId,
      "image/jpeg",
      `${projectId}/clip-thumbnails`
    );
    thumbnailUrl = thumbnail.publicUrl;
  }
  return makeUploadedVideoClip({
    asset,
    sourceUrl: uploaded.publicUrl,
    storagePath: uploaded.path,
    thumbnailUrl,
  });
}

export async function createStudioProject(
  asset: StudioCreateAsset,
  seed?: StudioProjectSeed
): Promise<StudioProject> {
  const userId = await requireUserId();
  const projectSeed = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const uploaded = await uploadStudioFile(asset.uri, userId, asset.mimeType, `${projectSeed}/source`);
  let thumbnailUrl: string | null = asset.type === "image" ? uploaded.publicUrl : null;

  if (asset.thumbnailUri) {
    const thumbnail = await uploadStudioFile(
      asset.thumbnailUri,
      userId,
      "image/jpeg",
      `${projectSeed}/thumbnail`
    );
    thumbnailUrl = thumbnail.publicUrl;
  }

  let manifest = mergeManifest(asset, seed);
  if (asset.type === "video" && !manifest.videoTimeline?.clips?.length) {
    const firstClip = makeUploadedVideoClip({
      asset,
      sourceUrl: uploaded.publicUrl,
      storagePath: uploaded.path,
      thumbnailUrl,
    });
    manifest = {
      ...manifest,
      version: 2,
      videoTimeline: {
        version: 1,
        clips: [firstClip],
        textLayers: [],
        audioTracks: [],
        captionTracks: [],
        selectedClipId: firstClip.id,
        selectedAudioTrackId: null,
        selectedCaptionTrackId: null,
        canvas: {
          aspectRatio: manifest.canvas?.aspectRatio ?? manifest.aspectRatio ?? null,
          background: manifest.canvas?.background || "#000000",
        },
      },
    };
  }

  const { data, error } = await supabase
    .from("berries_studio_projects")
    .insert({
      user_id: userId,
      title:
        seed?.title ||
        (asset.type === "image" ? "Photo project" : "Video project"),
      project_type: asset.type,
      source_url: uploaded.publicUrl,
      source_storage_path: uploaded.path,
      thumbnail_url: thumbnailUrl,
      mime_type: asset.mimeType,
      width: integerOrNull(asset.width),
      height: integerOrNull(asset.height),
      duration_ms: integerOrNull(asset.durationMs),
      edit_manifest: manifest,
      status: "draft",
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as StudioProject;
}

export async function replaceStudioProjectSource(
  project: StudioProject,
  asset: StudioCreateAsset
): Promise<StudioProject> {
  const userId = await requireUserId();
  const uploaded = await uploadStudioFile(
    asset.uri,
    userId,
    asset.mimeType,
    `${project.id}/replacement`
  );
  let thumbnailUrl: string | null = asset.type === "image" ? uploaded.publicUrl : null;
  if (asset.thumbnailUri) {
    const thumbnail = await uploadStudioFile(
      asset.thumbnailUri,
      userId,
      "image/jpeg",
      `${project.id}/replacement-thumbnail`
    );
    thumbnailUrl = thumbnail.publicUrl;
  }

  let manifest = baseManifest(asset);
  if (asset.type === "video") {
    const firstClip = makeUploadedVideoClip({
      asset,
      sourceUrl: uploaded.publicUrl,
      storagePath: uploaded.path,
      thumbnailUrl,
    });
    manifest = {
      ...manifest,
      version: 2,
      videoTimeline: {
        version: 1,
        clips: [firstClip],
        textLayers: [],
        audioTracks: [],
        captionTracks: [],
        selectedClipId: firstClip.id,
        selectedAudioTrackId: null,
        selectedCaptionTrackId: null,
        canvas: {
          aspectRatio: manifest.canvas?.aspectRatio ?? null,
          background: manifest.canvas?.background || "#000000",
        },
      },
    };
  }
  const { data, error } = await supabase
    .from("berries_studio_projects")
    .update({
      project_type: asset.type,
      source_url: uploaded.publicUrl,
      source_storage_path: uploaded.path,
      rendered_url: null,
      rendered_storage_path: null,
      thumbnail_url: thumbnailUrl,
      mime_type: asset.mimeType,
      width: integerOrNull(asset.width),
      height: integerOrNull(asset.height),
      duration_ms: integerOrNull(asset.durationMs),
      edit_manifest: manifest,
      status: "draft",
      published_post_id: null,
    })
    .eq("id", project.id)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error) throw error;
  return data as StudioProject;
}

export async function loadStudioProjects(): Promise<StudioProject[]> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from("berries_studio_projects")
    .select("*")
    .eq("user_id", userId)
    .neq("status", "deleted")
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data || []) as StudioProject[];
}

export async function loadStudioProject(projectId: string): Promise<StudioProject> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from("berries_studio_projects")
    .select("*")
    .eq("id", projectId)
    .eq("user_id", userId)
    .single();
  if (error) throw error;
  return data as StudioProject;
}

export async function saveStudioProject(
  projectId: string,
  values: Partial<Pick<StudioProject, "title" | "edit_manifest" | "thumbnail_url">>
): Promise<StudioProject> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from("berries_studio_projects")
    .update(values)
    .eq("id", projectId)
    .eq("user_id", userId)
    .select("*")
    .single();
  if (error) throw error;
  return data as StudioProject;
}

export async function deleteStudioProject(projectId: string): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase
    .from("berries_studio_projects")
    .update({ status: "deleted" })
    .eq("id", projectId)
    .eq("user_id", userId);
  if (error) throw error;
}

function toManipulatorActions(actions: StudioImageAction[]): Action[] {
  return actions.map((action): Action => {
    if (action.type === "rotate") return { rotate: action.degrees };
    if (action.type === "flip") {
      return {
        flip: action.axis === "horizontal" ? FlipType.Horizontal : FlipType.Vertical,
      };
    }
    if (action.type === "resize") {
      return { resize: { width: action.width, height: action.height } };
    }
    return {
      crop: {
        originX: action.originX,
        originY: action.originY,
        width: action.width,
        height: action.height,
      },
    };
  });
}

export async function ensureStudioSourceLocal(project: StudioProject): Promise<string> {
  if (project.source_url.startsWith("file://")) return project.source_url;
  const cache = FileSystem.cacheDirectory;
  if (!cache) throw new Error("The device cache is unavailable.");
  const extension = extensionFromMime(
    project.mime_type ||
      (project.project_type === "image" ? "image/jpeg" : "video/mp4")
  );
  const destination = `${cache}berries-studio-${project.id}.${extension}`;
  const info = await FileSystem.getInfoAsync(destination);
  if (info.exists) return destination;
  const result = await FileSystem.downloadAsync(project.source_url, destination);
  return result.uri;
}

export async function renderStudioImage(
  project: StudioProject,
  manifest: StudioEditManifest,
  quality = 0.92
) {
  const source = await ensureStudioSourceLocal(project);
  return manipulateAsync(source, toManipulatorActions(manifest.imageActions || []), {
    compress: quality,
    format: SaveFormat.JPEG,
  });
}

function hasMeaningfulVideoClipEdit(clip: StudioVideoClip) {
  const sourceDuration = clipSourceDurationSeconds(clip);
  return (
    Math.abs(Number(clip.trimStartSeconds || 0)) > 0.05 ||
    Math.abs(Number(clip.trimEndSeconds || 0) - sourceDuration) > 0.05 ||
    Math.abs(Number(clip.playbackRate || 1) - 1) > 0.01 ||
    Boolean(clip.muted) ||
    Math.abs(Number(clip.volume ?? 1) - 1) > 0.01 ||
    Number(clip.rotation || 0) !== 0 ||
    Boolean(clip.flipX) ||
    Boolean(clip.flipY) ||
    clip.fit !== "contain" ||
    clip.filter !== "original" ||
    Math.abs(Number(clip.brightness || 0)) > 0.01 ||
    Math.abs(Number(clip.contrast || 0)) > 0.01 ||
    Math.abs(Number(clip.saturation || 0)) > 0.01 ||
    (clip.transitionAfter?.type || "none") !== "none"
  );
}

export function videoProjectNeedsFinalRender(
  project: StudioProject,
  manifest: StudioEditManifest
) {
  if (project.project_type !== "video") return false;
  if (manifest.export?.useRenderedFile && project.rendered_url) return false;

  const timeline = normalizeVideoTimeline(project, manifest);
  const sourceAspect =
    project.width && project.height
      ? Number(project.width) / Number(project.height)
      : null;
  const canvasAspect =
    timeline.canvas.aspectRatio ??
    manifest.canvas?.aspectRatio ??
    manifest.aspectRatio ??
    null;

  return (
    timeline.clips.length !== 1 ||
    timeline.audioTracks.length > 0 ||
    timeline.captionTracks.some((track) => track.visible && track.cues.length > 0) ||
    timeline.textLayers.length > 0 ||
    Boolean(manifest.textOverlay) ||
    Boolean(manifest.elements?.length) ||
    timeline.clips.some(hasMeaningfulVideoClipEdit) ||
    Boolean(
      sourceAspect &&
        canvasAspect &&
        Math.abs(Number(sourceAspect) - Number(canvasAspect)) > 0.02
    )
  );
}

export async function publishStudioProject(args: {
  project: StudioProject;
  manifest: StudioEditManifest;
  caption: string;
  visibility: "public" | "followers";
  allowComments: boolean;
  renderedImageUri?: string | null;
  renderedWidth?: number | null;
  renderedHeight?: number | null;
  renderedMimeType?: "image/png" | "image/jpeg";
}): Promise<string> {
  const userId = await requireUserId();
  if (videoProjectNeedsFinalRender(args.project, args.manifest)) {
    throw new Error(
      "Render the final MP4 in Export before publishing this edited video."
    );
  }
  let mediaUrl = args.project.source_url;
  let storagePath = args.project.source_storage_path || null;
  let renderedUrl: string | null = args.project.rendered_url || null;
  let renderedPath: string | null = args.project.rendered_storage_path || null;

  if (
    args.project.project_type === "video" &&
    args.manifest.export?.useRenderedFile &&
    args.project.rendered_url
  ) {
    mediaUrl = args.project.rendered_url;
    storagePath = args.project.rendered_storage_path || null;
    renderedUrl = args.project.rendered_url;
    renderedPath = args.project.rendered_storage_path || null;
  }

  if (args.project.project_type === "image") {
    const rendered = args.renderedImageUri
      ? { uri: args.renderedImageUri }
      : await renderStudioImage(args.project, args.manifest);
    const uploaded = await uploadStudioFile(
      rendered.uri,
      userId,
      args.renderedMimeType || "image/jpeg",
      `${args.project.id}/rendered`
    );
    mediaUrl = uploaded.publicUrl;
    storagePath = uploaded.path;
    renderedUrl = uploaded.publicUrl;
    renderedPath = uploaded.path;
  }

  const { data: post, error: postError } = await supabase
    .from("berries_stream_posts")
    .insert({
      user_id: userId,
      caption: args.caption.trim() || null,
      visibility: args.visibility,
      allow_comments: args.allowComments,
      status: "draft",
    })
    .select("id")
    .single();
  if (postError) throw postError;

  const postId = String(post.id);
  try {
    const { error: mediaError } = await supabase.from("berries_stream_media").insert({
      post_id: postId,
      media_type: args.project.project_type,
      media_url: mediaUrl,
      storage_path: storagePath,
      thumbnail_url:
        args.project.thumbnail_url ||
        (args.project.project_type === "image" ? mediaUrl : null),
      mime_type:
        args.project.project_type === "image"
          ? args.renderedMimeType || "image/jpeg"
          : args.manifest.export?.useRenderedFile && args.project.rendered_url
            ? "video/mp4"
            : args.project.mime_type,
      width: integerOrNull(args.renderedWidth ?? args.project.width),
      height: integerOrNull(args.renderedHeight ?? args.project.height),
      duration_ms: integerOrNull(
        args.project.project_type === "video"
          ? timelineDurationMs(normalizeVideoTimeline(args.project, args.manifest))
          : args.project.duration_ms
      ),
      sort_order: 0,
      studio_project_id: args.project.id,
      edit_manifest: args.manifest,
    });
    if (mediaError) throw mediaError;

    const { error: publishError } = await supabase
      .from("berries_stream_posts")
      .update({ status: "published" })
      .eq("id", postId)
      .eq("user_id", userId);
    if (publishError) throw publishError;

    const { error: projectError } = await supabase
      .from("berries_studio_projects")
      .update({
        edit_manifest: args.manifest,
        rendered_url: renderedUrl,
        rendered_storage_path: renderedPath,
        published_post_id: postId,
        status: "published",
      })
      .eq("id", args.project.id)
      .eq("user_id", userId);
    if (projectError) throw projectError;

    return postId;
  } catch (error) {
    await supabase
      .from("berries_stream_posts")
      .update({ status: "deleted" })
      .eq("id", postId)
      .eq("user_id", userId);
    throw error;
  }
}
