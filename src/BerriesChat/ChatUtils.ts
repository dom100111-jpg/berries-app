import { supabase } from "../lib/supabase";
import type { ChatAttachment, ChatMessage } from "./ChatTypes";

export function getChatSenderId(message?: ChatMessage | null) {
  return String(message?.sender_id || message?.sender_user_id || "").trim();
}

export function getChatMessageText(message?: ChatMessage | null) {
  return String(message?.body || message?.text || message?.content || "").trim();
}

export function getChatInitials(name?: string | null) {
  const safe = String(name || "").trim();
  if (!safe) return "B";

  const parts = safe.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0]?.[0] || ""}${parts[1]?.[0] || ""}`.toUpperCase();
}

export function normalizeChatAvatarUrl(value?: string | null) {
  const safe = String(value || "").trim();
  if (!safe) return "";
  if (/^https?:\/\//i.test(safe)) return safe;

  const cleanPath = safe.replace(/^\/+/, "");
  return supabase.storage.from("avatars").getPublicUrl(cleanPath).data?.publicUrl || "";
}

export function resolveChatAttachmentUrl(attachment?: ChatAttachment | null) {
  if (!attachment) return "";

  const direct = String(attachment.public_url || attachment.file_url || attachment.media_url || attachment.url || "").trim();
  if (direct) return direct;

  const bucket = String(attachment.storage_bucket || "").trim();
  const path = String(attachment.storage_path || "").trim();
  if (!bucket || !path) return "";

  return supabase.storage.from(bucket).getPublicUrl(path).data?.publicUrl || "";
}

export function formatChatTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatChatDay(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const day = 24 * 60 * 60 * 1000;

  if (target === today) return "Today";
  if (target === today - day) return "Yesterday";

  return date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  });
}

export function formatInboxTimestamp(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const now = new Date();
  if (date.toDateString() === now.toDateString()) return formatChatTime(value);

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";

  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function sameChatDay(a?: string | null, b?: string | null) {
  if (!a || !b) return false;
  return new Date(a).toDateString() === new Date(b).toDateString();
}

export function getInboxPreview(message?: ChatMessage | null) {
  if (!message) return "No messages yet";
  if (message.deleted_at) return "Message deleted";

  const text = getChatMessageText(message);
  if (text) return text;

  switch (String(message.message_kind || message.message_type || message.type || "").toLowerCase()) {
    case "image":
    case "photo":
      return "📷 Photo";
    case "video":
      return "🎥 Video";
    case "audio":
      return "🎙 Voice note";
    case "file":
    case "document":
      return "📎 Document";
    case "call":
      return text || "Call";
    default:
      return "Message";
  }
}
