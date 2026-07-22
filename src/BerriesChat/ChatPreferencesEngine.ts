import AsyncStorage from "@react-native-async-storage/async-storage";
import { decode } from "base64-arraybuffer";
import * as FileSystem from "expo-file-system/legacy";
import { supabase } from "../lib/supabase";
import type { ChatProfile } from "./ChatTypes";

const CACHE_KEY = "berries.chat.preferences.v1";
const CHAT_MEDIA_BUCKET = "chat-media";

export type ChatTheme = "system" | "light" | "dark";
export type ChatFontScale = "compact" | "default" | "large";
export type ChatAudience = "everyone" | "contacts" | "nobody";
export type ChatProfileVisibility = "public" | "contacts" | "private";
export type ChatAvatarMode = "profile" | "initials" | "custom";

export type ChatPreferences = {
  user_id: string;
  use_chat_profile: boolean;
  chat_display_name: string | null;
  chat_bio: string | null;
  chat_avatar_url: string | null;
  avatar_mode: ChatAvatarMode;
  profile_visibility: ChatProfileVisibility;
  allow_messages_from: ChatAudience;
  allow_calls_from: ChatAudience;
  show_read_receipts: boolean;
  show_online_status: boolean;
  show_last_seen: boolean;
  show_typing_status: boolean;
  show_recording_status: boolean;
  incoming_ringtone: string;
  call_vibration: boolean;
  chat_wallpaper: string;
  bubble_style: string;
  theme: ChatTheme;
  font_scale: ChatFontScale;
  created_at?: string;
  updated_at?: string;
};

export const DEFAULT_CHAT_PREFERENCES: Omit<ChatPreferences, "user_id"> = {
  use_chat_profile: false,
  chat_display_name: null,
  chat_bio: null,
  chat_avatar_url: null,
  avatar_mode: "profile",
  profile_visibility: "public",
  allow_messages_from: "everyone",
  allow_calls_from: "everyone",
  show_read_receipts: true,
  show_online_status: true,
  show_last_seen: true,
  show_typing_status: true,
  show_recording_status: true,
  incoming_ringtone: "berries",
  call_vibration: true,
  chat_wallpaper: "classic",
  bubble_style: "soft",
  theme: "system",
  font_scale: "default",
};

async function requireUserId() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Sign in before changing Chat settings.");
  return data.user.id;
}

export async function loadChatPreferences(): Promise<ChatPreferences> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from("berries_chat_preferences")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error && error.code !== "PGRST116") throw error;
  const preferences: ChatPreferences = {
    user_id: userId,
    ...DEFAULT_CHAT_PREFERENCES,
    ...(data || {}),
  } as ChatPreferences;
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(preferences)).catch(() => undefined);
  return preferences;
}

export async function loadCachedChatPreferences(): Promise<ChatPreferences | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as ChatPreferences) : null;
  } catch {
    return null;
  }
}

export async function saveChatPreferences(
  patch: Partial<Omit<ChatPreferences, "user_id" | "created_at" | "updated_at">>
): Promise<ChatPreferences> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from("berries_chat_preferences")
    .upsert({ user_id: userId, ...patch }, { onConflict: "user_id" })
    .select("*")
    .single();
  if (error) throw error;
  const preferences = {
    user_id: userId,
    ...DEFAULT_CHAT_PREFERENCES,
    ...(data || {}),
  } as ChatPreferences;
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(preferences)).catch(() => undefined);
  return preferences;
}

function extensionFromMime(mimeType: string) {
  const mime = mimeType.toLowerCase();
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("heic") || mime.includes("heif")) return "heic";
  return "jpg";
}

export async function uploadChatAvatar(uri: string, mimeType = "image/jpeg") {
  const userId = await requireUserId();
  const extension = extensionFromMime(mimeType);
  const path = `${userId}/chat-profile/avatar-${Date.now()}.${extension}`;
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const { error } = await supabase.storage
    .from(CHAT_MEDIA_BUCKET)
    .upload(path, decode(base64), { contentType: mimeType, upsert: true });
  if (error) throw error;
  return supabase.storage.from(CHAT_MEDIA_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function mergePublicChatIdentities(profiles: ChatProfile[]): Promise<ChatProfile[]> {
  const ids = Array.from(new Set(profiles.map((profile) => profile.id).filter(Boolean)));
  if (!ids.length) return profiles;
  const result = await supabase.rpc("berries_chat_public_identities", { p_user_ids: ids });
  if (result.error) return profiles;
  const identities = new Map<string, any>(
    (result.data || []).map((row: any) => [String(row.user_id), row])
  );
  return profiles.map((profile) => {
    const identity = identities.get(profile.id);
    if (!identity) return profile;
    return {
      ...profile,
      full_name: identity.chat_display_name || profile.full_name,
      avatar_url:
        identity.avatar_mode === "initials"
          ? null
          : identity.avatar_mode === "custom"
            ? identity.chat_avatar_url || null
            : profile.avatar_url,
    };
  });
}
