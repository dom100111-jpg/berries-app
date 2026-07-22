import { supabase } from "../lib/supabase";

export type StudioAIImageAction =
  | "generate"
  | "remove-background"
  | "remove-object"
  | "replace-background"
  | "expand"
  | "avatar"
  | "restyle"
  | "retouch";

export type StudioAIImageSize =
  | "1024x1024"
  | "1024x1536"
  | "1536x1024";

export type StudioAIImageQuality = "low" | "medium" | "high";
export type StudioAIImagePlacement = "replace" | "layer";

export type StudioAIImageResult = {
  action: StudioAIImageAction;
  sourceUrl: string;
  storagePath: string;
  mimeType: "image/png";
  width: number;
  height: number;
  transparent: boolean;
  model: string;
  prompt: string;
};

async function invokeStudioImageAI<T>(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("studio-image-ai", {
    body,
  });
  if (error) {
    let message = error.message || "Studio Image AI request failed.";
    try {
      const context = (error as any)?.context;
      if (context && typeof context.json === "function") {
        const payload = await context.json();
        if (payload?.error) message = String(payload.error);
      }
    } catch {
      // Keep the Supabase error when the response body is unavailable.
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(String(data.error));
  return data as T;
}

export async function runStudioAIImage(args: {
  projectId: string;
  action: StudioAIImageAction;
  prompt?: string;
  style?: string;
  size: StudioAIImageSize;
  quality: StudioAIImageQuality;
  sourceStoragePath?: string | null;
  sourceUrl?: string | null;
}) {
  return invokeStudioImageAI<StudioAIImageResult>({
    projectId: args.projectId,
    action: args.action,
    prompt: args.prompt?.trim() || "",
    style: args.style?.trim() || "",
    size: args.size,
    quality: args.quality,
    sourceStoragePath: args.sourceStoragePath || null,
    sourceUrl: args.sourceUrl || null,
  });
}
