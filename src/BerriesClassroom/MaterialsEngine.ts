import { decode } from "base64-arraybuffer";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Upload } from "tus-js-client";
import { SUPABASE_URL, supabase } from "../lib/supabase";
import type { ClassroomMaterial, ClassroomMaterialFolder, MaterialKind, MaterialProgress, MaterialScope } from "./ClassroomTypes";

export const CLASSROOM_FILES_BUCKET = "berries-classroom-files";
export const MAX_CLASSROOM_FILE_BYTES = 100 * 1024 * 1024;
const STANDARD_UPLOAD_MAX_BYTES = 6 * 1024 * 1024;
const RESUMABLE_CHUNK_BYTES = 6 * 1024 * 1024;

export type PickedClassroomFile = {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
};

function safeName(value: string): string {
  return value.normalize("NFKD").replace(/[^a-zA-Z0-9._-]+/g, "_").replace(/^_+|_+$/g, "").slice(-140) || `file-${Date.now()}`;
}

export function materialKindFromFile(name: string, mimeType = ""): MaterialKind {
  const value = `${mimeType} ${name}`.toLowerCase();
  if (value.includes("pdf") || name.toLowerCase().endsWith(".pdf")) return "pdf";
  if (value.includes("image/")) return "image";
  if (value.includes("audio/")) return "audio";
  if (value.includes("video/")) return "video";
  if (/powerpoint|presentation|\.pptx?$/.test(value)) return "presentation";
  if (/word|document|\.docx?$/.test(value)) return "document";
  if (/excel|spreadsheet|\.xlsx?$|\.csv$/.test(value)) return "spreadsheet";
  if (/epub|ebook/.test(value)) return "book";
  return "other";
}

export function classroomMaterialFromRow(row: Record<string, any>): ClassroomMaterial {
  return {
    id: String(row.id), ownerUserId: String(row.owner_user_id), classroomId: row.classroom_id ? String(row.classroom_id) : null,
    folderId: row.folder_id ? String(row.folder_id) : null, title: String(row.title || "Untitled material"),
    description: row.description ? String(row.description) : null, kind: (row.kind || "other") as MaterialKind,
    mimeType: String(row.mime_type || "application/octet-stream"), storageBucket: row.storage_bucket ? String(row.storage_bucket) : null,
    storagePath: row.storage_path ? String(row.storage_path) : null, sizeBytes: Number(row.size_bytes || 0),
    pageCount: row.page_count == null ? null : Number(row.page_count), durationSeconds: row.duration_seconds == null ? null : Number(row.duration_seconds),
    source: row.source === "built_in" ? "built_in" : "upload", scope: row.scope === "classroom" ? "classroom" : "private",
    metadata: (row.metadata || {}) as Record<string, unknown>, createdAt: String(row.created_at), updatedAt: String(row.updated_at || row.created_at),
  };
}

export class MaterialsEngine {
  async load(classroomId: string): Promise<{ folders: ClassroomMaterialFolder[]; materials: ClassroomMaterial[] }> {
    const [{ data: materialRows, error: materialError }, { data: folderRows, error: folderError }] = await Promise.all([
      supabase.rpc("get_teacher_classroom_materials_phase2", { p_classroom_id: classroomId }),
      supabase.from("berries_teacher_classroom_material_folders").select("*").order("name"),
    ]);
    if (materialError) throw materialError;
    if (folderError) throw folderError;
    return {
      materials: (materialRows || []).map((row: any) => classroomMaterialFromRow(row)),
      folders: (folderRows || []).map((row: any) => ({ id: String(row.id), ownerUserId: String(row.owner_user_id), name: String(row.name), parentId: row.parent_id ? String(row.parent_id) : null, createdAt: String(row.created_at) })),
    };
  }

  async pickFile(): Promise<PickedClassroomFile | null> {
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false, type: "*/*" });
    if (result.canceled || !result.assets?.length) return null;
    const asset = result.assets[0];
    const info = await FileSystem.getInfoAsync(asset.uri);
    const size = Number(asset.size || (info.exists && "size" in info ? info.size : 0) || 0);
    if (size > MAX_CLASSROOM_FILE_BYTES) throw new Error("This file is larger than the 100 MB classroom upload limit.");
    return { uri: asset.uri, name: asset.name || `material-${Date.now()}`, mimeType: asset.mimeType || "application/octet-stream", size };
  }

  async upload(classroomId: string, picked: PickedClassroomFile, options: { title?: string; description?: string; folderId?: string | null; scope?: MaterialScope; onProgress?: (progress: number) => void } = {}): Promise<ClassroomMaterial> {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;
    if (!auth.user) throw new Error("Sign in before uploading classroom materials.");
    const path = `${auth.user.id}/${classroomId}/${Date.now()}-${safeName(picked.name)}`;
    await this.uploadFile(path, picked, options.onProgress);
    try {
      const { data, error } = await supabase.rpc("create_teacher_classroom_material_phase2", {
        p_classroom_id: classroomId,
        p_folder_id: options.folderId || null,
        p_title: options.title?.trim() || picked.name,
        p_description: options.description?.trim() || null,
        p_kind: materialKindFromFile(picked.name, picked.mimeType),
        p_mime_type: picked.mimeType,
        p_storage_bucket: CLASSROOM_FILES_BUCKET,
        p_storage_path: path,
        p_size_bytes: picked.size,
        p_scope: options.scope || "private",
        p_metadata: { originalName: picked.name },
      });
      if (error) throw error;
      return classroomMaterialFromRow(data as Record<string, any>);
    } catch (error) {
      await supabase.storage.from(CLASSROOM_FILES_BUCKET).remove([path]).catch(() => undefined);
      throw error;
    }
  }

  private async uploadFile(path: string, picked: PickedClassroomFile, onProgress?: (progress: number) => void): Promise<void> {
    if (picked.size <= STANDARD_UPLOAD_MAX_BYTES) {
      const base64 = await FileSystem.readAsStringAsync(picked.uri, { encoding: FileSystem.EncodingType.Base64 });
      if (!base64) throw new Error("The selected file could not be read.");
      const { error } = await supabase.storage.from(CLASSROOM_FILES_BUCKET).upload(path, decode(base64), { contentType: picked.mimeType, upsert: false });
      if (error) throw error;
      onProgress?.(1);
      return;
    }

    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (!data.session?.access_token) throw new Error("Your session expired before the upload started.");
    const projectMatch = SUPABASE_URL.match(/^https:\/\/([^.]+)\.supabase\.co\/?$/i);
    const endpoint = projectMatch
      ? `https://${projectMatch[1]}.storage.supabase.co/storage/v1/upload/resumable`
      : `${SUPABASE_URL.replace(/\/$/, "")}/storage/v1/upload/resumable`;

    await new Promise<void>((resolve, reject) => {
      // tus-js-client supports React Native URI objects at runtime. Its public
      // TypeScript union only lists browser and Node file shapes.
      const upload = new Upload({ uri: picked.uri, name: picked.name, type: picked.mimeType } as any, {
        endpoint,
        uploadSize: picked.size,
        chunkSize: RESUMABLE_CHUNK_BYTES,
        retryDelays: [0, 3000, 5000, 10_000, 20_000],
        uploadDataDuringCreation: true,
        removeFingerprintOnSuccess: true,
        headers: { authorization: `Bearer ${data.session!.access_token}`, "x-upsert": "false" },
        metadata: { bucketName: CLASSROOM_FILES_BUCKET, objectName: path, contentType: picked.mimeType, cacheControl: "3600" },
        onProgress: (uploaded, total) => onProgress?.(total > 0 ? uploaded / total : 0),
        onError: reject,
        onSuccess: () => { onProgress?.(1); resolve(); },
      });
      upload.findPreviousUploads()
        .then((previous) => { if (previous.length) upload.resumeFromPreviousUpload(previous[0]); upload.start(); })
        .catch(reject);
    });
  }

  async createFolder(name: string, parentId: string | null = null): Promise<void> {
    const { error } = await supabase.rpc("create_teacher_classroom_material_folder_phase2", { p_name: name.trim(), p_parent_id: parentId });
    if (error) throw error;
  }

  async share(classroomId: string, materialId: string, shared: boolean): Promise<void> {
    const { error } = await supabase.rpc("share_teacher_classroom_material_phase2", { p_classroom_id: classroomId, p_material_id: materialId, p_shared: shared });
    if (error) throw error;
  }

  async remove(material: ClassroomMaterial): Promise<void> {
    const { error } = await supabase.rpc("delete_teacher_classroom_material_phase2", { p_material_id: material.id });
    if (error) throw error;
    if (material.storageBucket && material.storagePath) await supabase.storage.from(material.storageBucket).remove([material.storagePath]);
  }

  async signedUrl(material: ClassroomMaterial, expiresIn = 3600): Promise<string> {
    if (!material.storageBucket || !material.storagePath) throw new Error("This built-in item does not have a file URL.");
    const { data, error } = await supabase.storage.from(material.storageBucket).createSignedUrl(material.storagePath, expiresIn);
    if (error) throw error;
    return data.signedUrl;
  }

  async loadProgress(materialId: string): Promise<MaterialProgress | null> {
    const { data, error } = await supabase.rpc("get_teacher_classroom_material_progress_phase2", { p_material_id: materialId });
    if (error) throw error;
    if (!data) return null;
    const row = data as Record<string, any>;
    if (!row.user_id) return null;
    return { materialId, userId: String(row.user_id), page: Number(row.page || 1), zoom: Number(row.zoom || 1), bookmarks: (row.bookmarks || []).map(Number), annotations: row.annotations || [], updatedAt: String(row.updated_at) };
  }

  async saveProgress(materialId: string, value: Pick<MaterialProgress, "page" | "zoom" | "bookmarks" | "annotations">): Promise<void> {
    const { error } = await supabase.rpc("save_teacher_classroom_material_progress_phase2", { p_material_id: materialId, p_page: value.page, p_zoom: value.zoom, p_bookmarks: value.bookmarks, p_annotations: value.annotations });
    if (error) throw error;
  }
}
