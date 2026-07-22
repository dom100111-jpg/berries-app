export type ChatProfile = {
  id: string;
  full_name?: string | null;
  username?: string | null;
  avatar_url?: string | null;
  bio?: string | null;
  phone?: string | null;
  email?: string | null;
};

export type ChatConversation = {
  id: string;
  type?: string | null;
  title?: string | null;
  avatar_url?: string | null;
  created_by_user_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type ChatMembership = {
  conversation_id: string;
  user_id: string;
  role?: "owner" | "admin" | "member" | string | null;
  joined_at?: string | null;
  last_read_at?: string | null;
  pinned_at?: string | null;
  archived_at?: string | null;
  muted_until?: string | null;
};

export type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_id?: string | null;
  sender_user_id?: string | null;
  body?: string | null;
  text?: string | null;
  content?: string | null;
  message_kind?: string | null;
  message_type?: string | null;
  type?: string | null;
  call_id?: string | null;
  reply_to_message_id?: string | null;
  forwarded_from_message_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  delivered_at?: string | null;
  read_at?: string | null;
  edited_at?: string | null;
  deleted_at?: string | null;
};

export type ChatAttachment = {
  id: string;
  message_id: string;
  conversation_id?: string | null;
  file_url?: string | null;
  public_url?: string | null;
  media_url?: string | null;
  url?: string | null;
  storage_bucket?: string | null;
  storage_path?: string | null;
  bucket?: string | null;
  path?: string | null;
  file_type?: string | null;
  content_type?: string | null;
  attachment_kind?: string | null;
  attachment_type?: string | null;
  media_type?: string | null;
  file_name?: string | null;
  filename?: string | null;
  name?: string | null;
  mime_type?: string | null;
  size_bytes?: number | null;
  file_size?: number | null;
  duration_ms?: number | null;
  duration_seconds?: number | null;
  width?: number | null;
  height?: number | null;
  thumbnail_url?: string | null;
  created_at?: string | null;
};

export type ChatMessageWithAttachment = ChatMessage & {
  attachment?: ChatAttachment | null;
};

export type ChatInboxItem = {
  conversation: ChatConversation;
  membership: ChatMembership;
  otherUserId: string;
  profile: ChatProfile | null;
  lastMessage: ChatMessage | null;
  unreadCount: number;
  memberCount?: number;
};

export type ChatPickedMedia = {
  kind: "photo" | "video" | "document" | "audio";
  uri: string;
  name?: string;
  mimeType?: string | null;
};
