// src/lib/berriesProfilePreview.ts
// BERRIES PROFILE PREVIEW HELPER
// Reads normal profile + service provider profile + driver verification selfie.
// Uses Expo FileSystem legacy + base64-arraybuffer pattern for protected storage paths.

import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { supabase } from "./supabase";

export type BerriesProfilePreview = {
  profile_id?: string | null;
  user_id?: string | null;
  provider_id?: string | null;
  is_service_provider: boolean;

  full_name: string;
  username?: string | null;
  email?: string | null;
  phone?: string | null;

  provider_type?: string | null;
  service_area?: string | null;
  country?: string | null;
  city?: string | null;
  verification_status?: string | null;
  is_available?: boolean | null;

  avatar_url?: string | null;
  avatar_local_uri?: string | null;
};

const IMAGE_BUCKETS = [
  "transport-verifications",
  "berries-service-media",
  "avatars",
  "profiles",
];

function clean(v?: string | null) {
  const s = String(v || "").trim();
  return s.length ? s : null;
}

function isRemoteUrl(value?: string | null) {
  const s = clean(value);
  return !!s && (s.startsWith("http://") || s.startsWith("https://"));
}

function normalizeStoragePath(value?: string | null) {
  const raw = clean(value);
  if (!raw) return null;

  if (raw.startsWith("file://")) return raw;
  if (isRemoteUrl(raw)) return raw;

  // Accept paths like:
  // transport-verifications/selfie/file.jpg
  // selfie/file.jpg
  return raw.replace(/^\/+/, "");
}

async function getSignedStorageUrl(pathOrUrl?: string | null): Promise<string | null> {
  const value = normalizeStoragePath(pathOrUrl);
  if (!value) return null;

  if (value.startsWith("file://") || isRemoteUrl(value)) return value;

  for (const bucket of IMAGE_BUCKETS) {
    const path = value.startsWith(`${bucket}/`) ? value.slice(bucket.length + 1) : value;

    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, 60 * 60);

    if (!error && data?.signedUrl) return data.signedUrl;
  }

  return value;
}

async function cacheRemoteImage(uri?: string | null, key?: string | null): Promise<string | null> {
  const signedUrl = await getSignedStorageUrl(uri);
  if (!signedUrl) return null;

  if (signedUrl.startsWith("file://")) return signedUrl;

  try {
    const safeKey = String(key || signedUrl)
      .replace(/[^a-zA-Z0-9]/g, "_")
      .slice(0, 80);

    const localPath = `${FileSystem.cacheDirectory}berries_profile_${safeKey}.jpg`;

    const info = await FileSystem.getInfoAsync(localPath);
    if (info.exists) return localPath;

    const downloaded = await FileSystem.downloadAsync(signedUrl, localPath);
    return downloaded.uri;
  } catch {
    return signedUrl;
  }
}

// Keep this because your project already uses base64-arraybuffer.
// Useful when later you need to copy/upload avatar bytes to your profile bucket.
export async function imageUriToArrayBuffer(uri: string): Promise<ArrayBuffer> {
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return decode(base64);
}

export async function getMyBerriesProfilePreview(): Promise<BerriesProfilePreview | null> {
  const { data: authData, error } = await supabase.auth.getUser();
  if (error) throw error;

  const userId = authData.user?.id;
  if (!userId) return null;

  const { data, error: viewError } = await supabase
    .from("berries_public_profile_preview")
    .select("*")
    .or(`user_id.eq.${userId},profile_id.eq.${userId}`)
    .maybeSingle();

  if (viewError) throw viewError;
  if (!data) return null;

  const avatarUrl =
    clean(data.final_avatar_url) ||
    clean(data.profile_avatar_url) ||
    clean(data.provider_selfie_url);

  const avatarLocal = await cacheRemoteImage(avatarUrl, data.profile_id || data.provider_id || userId);

  return {
    profile_id: data.profile_id,
    user_id: data.user_id,
    provider_id: data.provider_id,
    is_service_provider: !!data.is_service_provider,

    full_name: clean(data.final_display_name) || "Berries User",
    username: data.username,
    email: data.email,
    phone: data.phone,

    provider_type: data.provider_type,
    service_area: data.service_area,
    country: data.country,
    city: data.city,
    verification_status: data.verification_status,
    is_available: data.is_available,

    avatar_url: avatarUrl,
    avatar_local_uri: avatarLocal,
  };
}

export async function getBerriesProfilePreviewByProviderId(providerId: string): Promise<BerriesProfilePreview | null> {
  if (!providerId) return null;

  const { data, error } = await supabase
    .from("berries_public_profile_preview")
    .select("*")
    .eq("provider_id", providerId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const avatarUrl =
    clean(data.final_avatar_url) ||
    clean(data.profile_avatar_url) ||
    clean(data.provider_selfie_url);

  const avatarLocal = await cacheRemoteImage(avatarUrl, providerId);

  return {
    profile_id: data.profile_id,
    user_id: data.user_id,
    provider_id: data.provider_id,
    is_service_provider: !!data.is_service_provider,

    full_name: clean(data.final_display_name) || "Berries User",
    username: data.username,
    email: data.email,
    phone: data.phone,

    provider_type: data.provider_type,
    service_area: data.service_area,
    country: data.country,
    city: data.city,
    verification_status: data.verification_status,
    is_available: data.is_available,

    avatar_url: avatarUrl,
    avatar_local_uri: avatarLocal,
  };
}

export async function getBerriesProfilePreviewByUserId(userId: string): Promise<BerriesProfilePreview | null> {
  if (!userId) return null;

  const { data, error } = await supabase
    .from("berries_public_profile_preview")
    .select("*")
    .or(`user_id.eq.${userId},profile_id.eq.${userId}`)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const avatarUrl =
    clean(data.final_avatar_url) ||
    clean(data.profile_avatar_url) ||
    clean(data.provider_selfie_url);

  const avatarLocal = await cacheRemoteImage(avatarUrl, userId);

  return {
    profile_id: data.profile_id,
    user_id: data.user_id,
    provider_id: data.provider_id,
    is_service_provider: !!data.is_service_provider,

    full_name: clean(data.final_display_name) || "Berries User",
    username: data.username,
    email: data.email,
    phone: data.phone,

    provider_type: data.provider_type,
    service_area: data.service_area,
    country: data.country,
    city: data.city,
    verification_status: data.verification_status,
    is_available: data.is_available,

    avatar_url: avatarUrl,
    avatar_local_uri: avatarLocal,
  };
}
