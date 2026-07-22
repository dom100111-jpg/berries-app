import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { supabase } from "../lib/supabase";
import type {
  StudioProject,
  StudioVideoExportSettings,
  StudioVideoRenderJob,
} from "./StudioTypes";

export const DEFAULT_VIDEO_EXPORT_SETTINGS: StudioVideoExportSettings = {
  resolution: "720p",
  frameRate: 30,
  bitrateMbps: 6,
  includeCaptions: true,
  normalizeAudio: true,
  format: "mp4",
};

function asJob(data: any): StudioVideoRenderJob {
  if (!data?.id) throw new Error("The render job could not be created.");
  return data as StudioVideoRenderJob;
}

export async function requestStudioVideoRender(
  project: StudioProject,
  settings: StudioVideoExportSettings
): Promise<StudioVideoRenderJob> {
  const { data, error } = await supabase.functions.invoke("studio-video-render", {
    body: { action: "start", projectId: project.id, settings },
  });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  return asJob(data?.job || data);
}

export async function loadStudioVideoRenderJob(jobId: string): Promise<StudioVideoRenderJob> {
  const { data, error } = await supabase.functions.invoke("studio-video-render", {
    body: { action: "status", jobId },
  });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  return asJob(data?.job || data);
}

export async function loadLatestStudioVideoRenderJob(projectId: string): Promise<StudioVideoRenderJob | null> {
  const { data, error } = await supabase
    .from("berries_studio_render_jobs")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as StudioVideoRenderJob | null) || null;
}

export async function cancelStudioVideoRender(jobId: string): Promise<StudioVideoRenderJob> {
  const { data, error } = await supabase.functions.invoke("studio-video-render", {
    body: { action: "cancel", jobId },
  });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  return asJob(data?.job || data);
}

export async function syncCompletedStudioVideoRenderJob(
  job: StudioVideoRenderJob
): Promise<StudioProject | null> {
  if (job.status !== "completed" || !job.output_url) return null;
  const manifest = {
    ...(job.manifest_snapshot || {}),
    export: {
      ...(job.manifest_snapshot?.export || {}),
      settings: job.settings || DEFAULT_VIDEO_EXPORT_SETTINGS,
      lastJobId: job.id,
      lastRenderedAt: job.completed_at || new Date().toISOString(),
      useRenderedFile: true,
    },
  };
  const values: Record<string, unknown> = {
    rendered_url: job.output_url,
    rendered_storage_path: job.output_storage_path || null,
    edit_manifest: manifest,
  };
  if (job.output_width != null) values.width = job.output_width;
  if (job.output_height != null) values.height = job.output_height;
  if (job.output_duration_ms != null) values.duration_ms = job.output_duration_ms;
  const { data, error } = await supabase
    .from("berries_studio_projects")
    .update(values)
    .eq("id", job.project_id)
    .eq("user_id", job.user_id)
    .select("*")
    .single();
  if (error) throw error;
  return data as StudioProject;
}

export function subscribeToStudioVideoRender(
  jobId: string,
  onChange: (job: StudioVideoRenderJob) => void
) {
  const channel = supabase
    .channel(`berries-studio-render-${jobId}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "berries_studio_render_jobs",
        filter: `id=eq.${jobId}`,
      },
      ({ new: next }) => onChange(next as StudioVideoRenderJob)
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}

async function downloadRenderedVideo(job: StudioVideoRenderJob) {
  if (!job.output_url) throw new Error("The rendered video is not ready yet.");
  const cache = FileSystem.cacheDirectory;
  if (!cache) throw new Error("The device cache is unavailable.");
  const destination = `${cache}berries-render-${job.id}.mp4`;
  const existing = await FileSystem.getInfoAsync(destination);
  if (existing.exists) return destination;
  const result = await FileSystem.downloadAsync(job.output_url, destination);
  return result.uri;
}

export async function saveRenderedVideoToDevice(job: StudioVideoRenderJob) {
  const permission = await MediaLibrary.requestPermissionsAsync();
  if (!permission.granted) throw new Error("Allow Berries to save videos to your photo library.");
  const localUri = await downloadRenderedVideo(job);
  const asset = await MediaLibrary.createAssetAsync(localUri);
  return asset.uri;
}

export async function shareRenderedVideo(job: StudioVideoRenderJob) {
  const available = await Sharing.isAvailableAsync();
  if (!available) throw new Error("Sharing is not available on this device.");
  const localUri = await downloadRenderedVideo(job);
  await Sharing.shareAsync(localUri, {
    mimeType: "video/mp4",
    dialogTitle: "Share Berries Studio video",
    UTI: "public.mpeg-4",
  });
}
