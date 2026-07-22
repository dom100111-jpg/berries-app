import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../lib/supabase";
import type {
  ChatAttachment,
  ChatConversation,
  ChatInboxItem,
  ChatMembership,
  ChatMessage,
  ChatMessageWithAttachment,
  ChatProfile,
} from "./ChatTypes";
import { getChatSenderId } from "./ChatUtils";
import { mergePublicChatIdentities } from "./ChatPreferencesEngine";

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

async function loadHiddenMessageIds(): Promise<Set<string>> {
  const auth = await supabase.auth.getUser();
  const userId = auth.data.user?.id;
  if (!userId) return new Set();
  const result = await supabase
    .from("berries_chat_message_hidden_for")
    .select("message_id")
    .eq("user_id", userId);
  if (result.error) return new Set();
  return new Set((result.data || []).map((row: any) => String(row.message_id || "")).filter(Boolean));
}

async function loadMyMemberships(userId: string): Promise<ChatMembership[]> {
  const enhanced = await supabase
    .from("conversation_members")
    .select("conversation_id, user_id, role, joined_at, last_read_at, pinned_at, archived_at, muted_until")
    .eq("user_id", userId);

  if (!enhanced.error) return (enhanced.data || []) as ChatMembership[];

  const legacy = await supabase
    .from("conversation_members")
    .select("conversation_id, user_id")
    .eq("user_id", userId);

  if (legacy.error) throw legacy.error;
  return ((legacy.data || []) as ChatMembership[]).map((row) => ({
    ...row,
    role: "member",
    last_read_at: null,
    pinned_at: null,
    archived_at: null,
    muted_until: null,
  }));
}

async function loadMessagesForInbox(conversationIds: string[]): Promise<ChatMessage[]> {
  if (!conversationIds.length) return [];

  const enhanced = await supabase
    .from("messages")
    .select(
      "id, conversation_id, sender_id, sender_user_id, body, text, content, message_kind, message_type, type, call_id, reply_to_message_id, forwarded_from_message_id, created_at, updated_at, delivered_at, read_at, edited_at, deleted_at"
    )
    .in("conversation_id", conversationIds)
    .order("created_at", { ascending: false });

  let rows: ChatMessage[] = [];
  if (!enhanced.error) rows = (enhanced.data || []) as ChatMessage[];
  else {
    const legacy = await supabase
      .from("messages")
      .select("id, conversation_id, sender_id, sender_user_id, body, text, message_kind, created_at, updated_at")
      .in("conversation_id", conversationIds)
      .order("created_at", { ascending: false });
    if (legacy.error) throw legacy.error;
    rows = (legacy.data || []) as ChatMessage[];
  }

  const hidden = await loadHiddenMessageIds();
  return rows.filter((row) => !hidden.has(row.id));
}

export async function loadChatInbox(userId: string): Promise<ChatInboxItem[]> {
  const memberships = await loadMyMemberships(userId);
  const conversationIds = unique(memberships.map((row) => row.conversation_id));
  if (!conversationIds.length) return [];

  const [conversationResult, memberResult, messages] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, type, title, avatar_url, created_by_user_id, created_at, updated_at")
      .in("id", conversationIds),
    supabase
      .from("conversation_members")
      .select("conversation_id, user_id, role, joined_at")
      .in("conversation_id", conversationIds),
    loadMessagesForInbox(conversationIds),
  ]);

  if (conversationResult.error) throw conversationResult.error;
  if (memberResult.error) throw memberResult.error;

  const conversations = (conversationResult.data || []) as ChatConversation[];
  const allMembers = (memberResult.data || []) as ChatMembership[];

  const memberIdsByConversation: Record<string, string[]> = {};
  const profileIds: string[] = [];

  allMembers.forEach((row) => {
    if (!memberIdsByConversation[row.conversation_id]) memberIdsByConversation[row.conversation_id] = [];
    memberIdsByConversation[row.conversation_id].push(row.user_id);
    if (row.user_id !== userId) profileIds.push(row.user_id);
  });

  const profilesById: Record<string, ChatProfile> = {};
  const uniqueProfileIds = unique(profileIds);
  if (uniqueProfileIds.length) {
    const profileResult = await supabase
      .from("profiles")
      .select("id, full_name, username, avatar_url, phone, email")
      .in("id", uniqueProfileIds);
    if (profileResult.error) throw profileResult.error;
    const visibleProfiles = await mergePublicChatIdentities(
      (profileResult.data || []) as ChatProfile[]
    );
    visibleProfiles.forEach((profile) => {
      profilesById[profile.id] = profile;
    });
  }

  const messagesByConversation: Record<string, ChatMessage[]> = {};
  messages.forEach((message) => {
    if (!messagesByConversation[message.conversation_id]) messagesByConversation[message.conversation_id] = [];
    messagesByConversation[message.conversation_id].push(message);
  });

  const membershipByConversation: Record<string, ChatMembership> = {};
  memberships.forEach((membership) => {
    membershipByConversation[membership.conversation_id] = membership;
  });

  const inbox = conversations.map((conversation) => {
    const membership = membershipByConversation[conversation.id] || {
      conversation_id: conversation.id,
      user_id: userId,
    };
    const memberIds = memberIdsByConversation[conversation.id] || [];
    const isGroup = conversation.type === "group" || conversation.type === "community" || memberIds.length > 2;
    const otherUserId = memberIds.find((id) => id !== userId) || "";
    const conversationMessages = messagesByConversation[conversation.id] || [];
    const lastMessage = conversationMessages[0] || null;
    const lastReadAt = membership.last_read_at ? new Date(membership.last_read_at).getTime() : 0;

    const unreadCount = conversationMessages.reduce((total, message) => {
      const createdAt = message.created_at ? new Date(message.created_at).getTime() : 0;
      const isFromOtherUser = getChatSenderId(message) !== userId;
      return total + (isFromOtherUser && createdAt > lastReadAt ? 1 : 0);
    }, 0);

    return {
      conversation,
      membership,
      otherUserId,
      profile: !isGroup && otherUserId ? profilesById[otherUserId] || null : null,
      lastMessage,
      unreadCount,
      memberCount: memberIds.length,
    } satisfies ChatInboxItem;
  });

  return inbox.sort((a, b) => {
    const pinnedA = a.membership.pinned_at ? 1 : 0;
    const pinnedB = b.membership.pinned_at ? 1 : 0;
    if (pinnedA !== pinnedB) return pinnedB - pinnedA;
    const dateA = new Date(a.lastMessage?.created_at || a.conversation.updated_at || a.conversation.created_at || 0).getTime();
    const dateB = new Date(b.lastMessage?.created_at || b.conversation.updated_at || b.conversation.created_at || 0).getTime();
    return dateB - dateA;
  });
}

export async function loadConversationPeer(
  conversationId: string,
  userId: string
): Promise<{
  conversation: ChatConversation | null;
  profile: ChatProfile | null;
  memberCount: number;
  otherUserId: string;
}> {
  const [conversationResult, memberResult] = await Promise.all([
    supabase
      .from("conversations")
      .select("id, type, title, avatar_url, created_by_user_id, created_at, updated_at")
      .eq("id", conversationId)
      .maybeSingle(),
    supabase
      .from("conversation_members")
      .select("conversation_id, user_id, role, joined_at")
      .eq("conversation_id", conversationId),
  ]);

  if (conversationResult.error) throw conversationResult.error;
  if (memberResult.error) throw memberResult.error;

  const conversation = (conversationResult.data as ChatConversation | null) || null;
  const members = (memberResult.data || []) as ChatMembership[];
  const isGroup = conversation?.type === "group" || conversation?.type === "community" || members.length > 2;
  const otherUserId = members.find((row) => row.user_id !== userId)?.user_id || "";

  let profile: ChatProfile | null = null;
  if (!isGroup && otherUserId) {
    const profileResult = await supabase
      .from("profiles")
      .select("id, full_name, username, avatar_url, phone, email")
      .eq("id", otherUserId)
      .maybeSingle();
    if (profileResult.error) throw profileResult.error;
    const rawProfile = (profileResult.data as ChatProfile | null) || null;
    profile = rawProfile
      ? (await mergePublicChatIdentities([rawProfile]))[0] || rawProfile
      : null;
  }

  return { conversation, profile, memberCount: members.length, otherUserId };
}

export async function loadCachedChatMessages(conversationId: string): Promise<ChatMessageWithAttachment[]> {
  try {
    const raw = await AsyncStorage.getItem(`berries.chat.messages.${conversationId}`);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

export async function loadChatMessages(conversationId: string): Promise<ChatMessageWithAttachment[]> {
  const enhanced = await supabase
    .from("messages")
    .select(
      "id, conversation_id, sender_id, sender_user_id, body, text, content, message_kind, message_type, type, call_id, reply_to_message_id, forwarded_from_message_id, created_at, updated_at, delivered_at, read_at, edited_at, deleted_at"
    )
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  let messages: ChatMessage[] = [];
  if (!enhanced.error) messages = (enhanced.data || []) as ChatMessage[];
  else {
    const legacy = await supabase
      .from("messages")
      .select("id, conversation_id, sender_id, sender_user_id, body, text, message_kind, created_at, updated_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });
    if (legacy.error) throw legacy.error;
    messages = (legacy.data || []) as ChatMessage[];
  }

  const hidden = await loadHiddenMessageIds();
  messages = messages.filter((message) => !hidden.has(message.id));

  const messageIds = messages.map((message) => message.id);
  if (!messageIds.length) return [];

  const attachmentResult = await supabase.from("message_attachments").select("*").in("message_id", messageIds);
  const attachments = attachmentResult.error ? [] : ((attachmentResult.data || []) as ChatAttachment[]);
  const attachmentsByMessage: Record<string, ChatAttachment> = {};
  attachments.forEach((attachment) => {
    attachmentsByMessage[attachment.message_id] = attachment;
  });

  const output = messages.map((message) => ({
    ...message,
    attachment: attachmentsByMessage[message.id] || null,
  }));
  void AsyncStorage.setItem(`berries.chat.messages.${conversationId}`, JSON.stringify(output)).catch(() => undefined);
  return output;
}

export async function markChatConversationRead(conversationId: string, userId: string) {
  const rpc = await supabase.rpc("berries_chat_mark_read", { p_conversation_id: conversationId });
  if (!rpc.error) return;

  const now = new Date().toISOString();
  await supabase
    .from("conversation_members")
    .update({ last_read_at: now })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId);

  await supabase
    .from("messages")
    .update({ read_at: now })
    .eq("conversation_id", conversationId)
    .neq("sender_id", userId)
    .is("read_at", null);
}
