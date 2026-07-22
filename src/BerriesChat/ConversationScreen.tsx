import { decode } from "base64-arraybuffer";
import * as Clipboard from "expo-clipboard";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { router, useLocalSearchParams } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  Check,
  CheckCheck,
  ChevronLeft,
  Copy,
  FileText,
  Forward,
  Pause,
  Pencil,
  Phone,
  Play,
  Reply,
  Trash2,
  Video,
  X,
} from "lucide-react-native";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  AppState,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import ConversationHelper, {
  type PickedMedia,
  readUriAsBase64Safe,
} from "../components/ConversationHelper";
import {
  loadChatInbox,
  loadCachedChatMessages,
  loadChatMessages,
  loadConversationPeer,
  markChatConversationRead,
} from "./ChatEngine";
import { startChatCall } from "./ChatCallEngine";
import type { ChatCallType } from "./ChatCallTypes";
import type {
  ChatAttachment,
  ChatInboxItem,
  ChatMessage,
  ChatMessageWithAttachment,
  ChatProfile,
} from "./ChatTypes";
import {
  formatChatDay,
  formatChatTime,
  getChatInitials,
  getChatMessageText,
  getChatSenderId,
  normalizeChatAvatarUrl,
  resolveChatAttachmentUrl,
  sameChatDay,
} from "./ChatUtils";
import { supabase } from "../lib/supabase";

const CHAT_BUCKET = "chat-media";
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;


function formatLastSeen(value?: string | null) {
  if (!value) return "last seen unavailable";
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) return "last seen unavailable";
  const seconds = Math.max(0, Math.floor((Date.now() - time) / 1000));
  if (seconds < 60) return "last seen just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `last seen ${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `last seen ${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `last seen ${days} day${days === 1 ? "" : "s"} ago`;
  return `last seen ${new Date(time).toLocaleDateString()}`;
}

type ListRow =
  | { kind: "divider"; id: string; label: string }
  | { kind: "message"; id: string; message: ChatMessageWithAttachment };

type ConversationScreenProps = {
  conversationIdOverride?: string;
  embedded?: boolean;
  onClose?: () => void;
  initialProfile?: ChatProfile | null;
  initialTitle?: string | null;
  activeCallBanner?: {
    name: string;
    duration: string;
    onPress: () => void;
  };
};

function attachmentKind(
  attachment?: ChatAttachment | null,
  messageKind?: string | null,
) {
  const mime = String(
    attachment?.mime_type ||
      attachment?.content_type ||
      attachment?.file_type ||
      "",
  ).toLowerCase();
  const kind = String(
    attachment?.attachment_kind ||
      attachment?.attachment_type ||
      attachment?.media_type ||
      messageKind ||
      "",
  ).toLowerCase();

  if (kind === "photo" || kind === "image" || mime.startsWith("image/"))
    return "image";
  if (kind === "video" || mime.startsWith("video/")) return "video";
  if (kind === "audio" || kind === "voice" || mime.startsWith("audio/"))
    return "audio";
  return "file";
}

function attachmentName(attachment?: ChatAttachment | null) {
  return String(
    attachment?.file_name ||
      attachment?.filename ||
      attachment?.name ||
      "Attachment",
  );
}

function AudioAttachment({
  uri,
  mine,
  name,
}: {
  uri: string;
  mine: boolean;
  name: string;
}) {
  const [playing, setPlaying] = useState(false);
  const playerRef = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    return () => {
      try {
        playerRef.current?.pause();
      } catch {}
      playerRef.current = null;
    };
  }, []);

  const toggle = () => {
    try {
      if (!uri) return;
      if (!playerRef.current) playerRef.current = createAudioPlayer({ uri });

      if (playing) {
        playerRef.current.pause();
        setPlaying(false);
      } else {
        playerRef.current.play();
        setPlaying(true);
      }
    } catch (error: any) {
      Alert.alert(
        "Voice note",
        error?.message || "Could not play this voice note.",
      );
    }
  };

  return (
    <Pressable
      onPress={toggle}
      style={[styles.audioCard, mine && styles.audioCardMine]}
    >
      <View style={styles.audioPlayButton}>
        {playing ? (
          <Pause size={18} color="#ffffff" fill="#ffffff" />
        ) : (
          <Play size={18} color="#ffffff" fill="#ffffff" />
        )}
      </View>
      <View style={styles.audioWave}>
        {[8, 17, 12, 22, 14, 19, 10, 24, 15, 20, 9, 18].map((height, index) => (
          <View
            key={`${height}-${index}`}
            style={[styles.audioBar, { height }]}
          />
        ))}
      </View>
      <Text style={styles.audioName} numberOfLines={1}>
        {name || "Voice note"}
      </Text>
    </Pressable>
  );
}

function VideoAttachment({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
  });

  return (
    <VideoView
      player={player}
      style={styles.videoAttachment}
      nativeControls
      contentFit="cover"
    />
  );
}

function AttachmentPreview({
  attachment,
  messageKind,
  mine,
}: {
  attachment?: ChatAttachment | null;
  messageKind?: string | null;
  mine: boolean;
}) {
  const [imageOpen, setImageOpen] = useState(false);
  if (!attachment) return null;

  const uri = resolveChatAttachmentUrl(attachment);
  const kind = attachmentKind(attachment, messageKind);
  const name = attachmentName(attachment);

  if (!uri) {
    return <Text style={styles.unavailableText}>Attachment unavailable</Text>;
  }

  if (kind === "image") {
    return (
      <>
        <Pressable onPress={() => setImageOpen(true)}>
          <Image
            source={{ uri }}
            style={styles.imageAttachment}
            resizeMode="cover"
          />
        </Pressable>
        <Modal
          visible={imageOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setImageOpen(false)}
        >
          <Pressable
            style={styles.imageViewer}
            onPress={() => setImageOpen(false)}
          >
            <Image
              source={{ uri }}
              style={styles.imageViewerContent}
              resizeMode="contain"
            />
          </Pressable>
        </Modal>
      </>
    );
  }

  if (kind === "video") return <VideoAttachment uri={uri} />;
  if (kind === "audio")
    return <AudioAttachment uri={uri} mine={mine} name={name} />;

  return (
    <Pressable
      style={[styles.fileCard, mine && styles.fileCardMine]}
      onPress={() => Linking.openURL(uri)}
    >
      <View style={styles.fileIcon}>
        <FileText size={22} color="#1d4ed8" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.fileName} numberOfLines={2}>
          {name}
        </Text>
        <Text style={styles.fileHint}>Tap to open</Text>
      </View>
    </Pressable>
  );
}

function MessageStatus({ message }: { message: ChatMessage }) {
  if (message.read_at) return <CheckCheck size={14} color="#2563eb" />;
  if (message.delivered_at) return <CheckCheck size={14} color="#94a3b8" />;
  return <Check size={14} color="#94a3b8" />;
}

function quoteText(message?: ChatMessageWithAttachment | null) {
  if (!message) return "";
  if (message.deleted_at) return "Deleted message";
  const text = getChatMessageText(message);
  if (text) return text;
  const kind = attachmentKind(message.attachment, message.message_kind);
  if (kind === "image") return "Photo";
  if (kind === "video") return "Video";
  if (kind === "audio") return "Voice note";
  return "Document";
}

function MessageBubble({
  message,
  mine,
  translatedText,
  translating,
  onTranslate,
  canTranslate,
  replyMessage,
  replyAuthor,
  onReply,
  onLongPress,
}: {
  message: ChatMessageWithAttachment;
  mine: boolean;
  translatedText?: string;
  translating?: boolean;
  onTranslate?: () => void;
  canTranslate?: boolean;
  replyMessage?: ChatMessageWithAttachment | null;
  replyAuthor?: string;
  onReply: () => void;
  onLongPress: () => void;
}) {
  const text = message.deleted_at
    ? "This message was deleted"
    : getChatMessageText(message);
  const hasAttachment = Boolean(message.attachment && !message.deleted_at);
  const translateX = useRef(new Animated.Value(0)).current;

  const responder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          Math.abs(gesture.dx) > 12 &&
          Math.abs(gesture.dx) > Math.abs(gesture.dy),
        onPanResponderMove: (_event, gesture) => {
          const value = Math.max(-68, Math.min(68, gesture.dx));
          translateX.setValue(value);
        },
        onPanResponderRelease: (_event, gesture) => {
          if (Math.abs(gesture.dx) >= 48) onReply();
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
            tension: 120,
            friction: 9,
          }).start();
        },
        onPanResponderTerminate: () => {
          Animated.spring(translateX, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        },
      }),
    [onReply, translateX],
  );

  return (
    <View
      style={[
        styles.messageRow,
        mine ? styles.messageRowMine : styles.messageRowOther,
      ]}
    >
      <View style={styles.replySwipeHint}>
        <Reply size={18} color="#1d4ed8" />
      </View>
      <Animated.View
        {...responder.panHandlers}
        style={{ transform: [{ translateX }] }}
      >
        <Pressable
          onLongPress={onLongPress}
          delayLongPress={350}
          style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}
        >
          {message.forwarded_from_message_id && !message.deleted_at ? (
            <Text style={styles.forwardedLabel}>Forwarded</Text>
          ) : null}

          {replyMessage && !message.deleted_at ? (
            <View style={[styles.replyQuote, mine && styles.replyQuoteMine]}>
              <Text style={styles.replyQuoteAuthor} numberOfLines={1}>
                {replyAuthor || "Message"}
              </Text>
              <Text style={styles.replyQuoteText} numberOfLines={2}>
                {quoteText(replyMessage)}
              </Text>
            </View>
          ) : null}

          <AttachmentPreview
            attachment={message.deleted_at ? null : message.attachment}
            messageKind={
              message.message_kind || message.message_type || message.type
            }
            mine={mine}
          />

          {!!text &&
          (!hasAttachment || text !== attachmentName(message.attachment)) ? (
            <Text
              style={[
                styles.messageText,
                mine && styles.messageTextMine,
                message.deleted_at && styles.deletedText,
              ]}
            >
              {text}
            </Text>
          ) : null}

          {translatedText ? (
            <View
              style={[styles.translationBox, mine && styles.translationBoxMine]}
            >
              <Text
                style={[
                  styles.translationLabel,
                  mine && styles.translationLabelMine,
                ]}
              >
                T
              </Text>
              <Text
                style={[
                  styles.translationText,
                  mine && styles.translationTextMine,
                ]}
              >
                {translatedText}
              </Text>
            </View>
          ) : null}

          <View style={styles.messageMeta}>
            {canTranslate ? (
              <Pressable
                onPress={onTranslate}
                disabled={Boolean(translating)}
                style={[
                  styles.translateButton,
                  mine
                    ? styles.translateButtonMine
                    : styles.translateButtonOther,
                  translating && styles.translateButtonDisabled,
                ]}
                hitSlop={6}
              >
                <Text
                  style={[
                    styles.translateButtonText,
                    mine
                      ? styles.translateButtonTextMine
                      : styles.translateButtonTextOther,
                  ]}
                >
                  {translating ? "…" : "T"}
                </Text>
              </Pressable>
            ) : null}
            {message.edited_at ? (
              <Text style={styles.editedLabel}>edited</Text>
            ) : null}
            <Text style={styles.messageTime}>
              {formatChatTime(message.created_at)}
            </Text>
            {mine ? <MessageStatus message={message} /> : null}
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

function PeerAvatar({
  profile,
  displayName,
}: {
  profile: ChatProfile | null;
  displayName: string;
}) {
  const avatar = normalizeChatAvatarUrl(profile?.avatar_url);

  if (avatar)
    return <Image source={{ uri: avatar }} style={styles.headerAvatarImage} />;

  return (
    <View style={styles.headerAvatarFallback}>
      <Text style={styles.headerAvatarText}>
        {getChatInitials(displayName)}
      </Text>
    </View>
  );
}

function ActionButton({
  icon,
  label,
  destructive,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  destructive?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.actionButton}>
      <View style={[styles.actionIcon, destructive && styles.actionIconDanger]}>
        {icon}
      </View>
      <Text
        style={[styles.actionLabel, destructive && styles.actionLabelDanger]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function displayInboxName(item: ChatInboxItem) {
  return (
    item.profile?.full_name ||
    item.profile?.username ||
    item.profile?.email ||
    item.conversation.title ||
    "Berries user"
  );
}

export default function ConversationScreen({
  conversationIdOverride,
  embedded = false,
  onClose,
  initialProfile = null,
  initialTitle = null,
  activeCallBanner,
}: ConversationScreenProps = {}) {
  const params = useLocalSearchParams<{ conversationId?: string | string[] }>();
  const routeConversationId = Array.isArray(params.conversationId)
    ? params.conversationId[0]
    : params.conversationId || "";
  const conversationId = conversationIdOverride || routeConversationId;

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessageWithAttachment[]>([]);
  const [profile, setProfile] = useState<ChatProfile | null>(initialProfile);
  const [peerUserId, setPeerUserId] = useState("");
  const [conversationTitle, setConversationTitle] = useState(
    initialTitle || "",
  );
  const [originalText, setOriginalText] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [targetLanguage, setTargetLanguage] = useState("en");
  const [messageTranslations, setMessageTranslations] = useState<
    Record<string, string>
  >({});
  const [translatingMessageId, setTranslatingMessageId] = useState("");
  const [peerOnline, setPeerOnline] = useState(false);
  const [peerLastSeenAt, setPeerLastSeenAt] = useState<string | null>(null);
  const [peerTyping, setPeerTyping] = useState(false);
  const [peerRecording, setPeerRecording] = useState(false);
  const [contactAlias, setContactAlias] = useState("");
  const [startingCall, setStartingCall] = useState<ChatCallType | "">("");
  const [selectedMessage, setSelectedMessage] =
    useState<ChatMessageWithAttachment | null>(null);
  const [replyingTo, setReplyingTo] =
    useState<ChatMessageWithAttachment | null>(null);
  const [editingMessage, setEditingMessage] =
    useState<ChatMessageWithAttachment | null>(null);
  const [forwardingMessage, setForwardingMessage] =
    useState<ChatMessageWithAttachment | null>(null);
  const [forwardTargets, setForwardTargets] = useState<ChatInboxItem[]>([]);
  const [forwardLoading, setForwardLoading] = useState(false);

  const currentUserIdRef = useRef("");
  const listRef = useRef<FlatList<ListRow>>(null);
  const realtimeChannelRef = useRef<any>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const peerName =
    contactAlias ||
    profile?.full_name ||
    profile?.username ||
    profile?.email ||
    conversationTitle ||
    "Berries user";

  useEffect(() => {
    if (!peerOnline || !peerLastSeenAt) return;
    const timer = setInterval(() => {
      if (Date.now() - new Date(peerLastSeenAt).getTime() >= 45_000) {
        setPeerOnline(false);
      }
    }, 10_000);
    return () => clearInterval(timer);
  }, [peerLastSeenAt, peerOnline]);

  const messageById = useMemo(() => {
    const map = new Map<string, ChatMessageWithAttachment>();
    messages.forEach((message) => map.set(message.id, message));
    return map;
  }, [messages]);

  useEffect(() => {
    let active = true;
    let cleanup: (() => void) | undefined;

    async function initialise() {
      try {
        setLoading(true);
        const auth = await supabase.auth.getUser();
        const user = auth.data.user;
        if (!user || !conversationId) {
          safeChatBack("/(tabs)/chat");
          return;
        }

        currentUserIdRef.current = user.id;
        const cachedMessages = await loadCachedChatMessages(conversationId);
        if (active && cachedMessages.length) {
          setMessages(cachedMessages);
          setLoading(false);
          setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 0);
        }
        const peer = await loadConversationPeer(conversationId, user.id);
        if (!active) return;

        setProfile(peer.profile);
        setPeerUserId(peer.otherUserId);
        setConversationTitle(peer.conversation?.title || "");
        if (peer.otherUserId) {
          void supabase
            .from("berries_chat_contact_aliases")
            .select("alias_name")
            .eq("owner_user_id", user.id)
            .eq("contact_user_id", peer.otherUserId)
            .maybeSingle()
            .then(({ data }) => active && setContactAlias(String(data?.alias_name || "")));
        }
        await refreshMessages(user.id);
        cleanup = subscribeToConversation(user.id, peer.otherUserId);
      } catch (error: any) {
        console.log("CONVERSATION INIT ERROR", error);
        Alert.alert(
          "Chat unavailable",
          error?.message || "Could not open this chat.",
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void initialise();

    return () => {
      active = false;
      cleanup?.();
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      void setTypingState(false);
    };
  }, [conversationId]);

  async function refreshMessages(userId = currentUserIdRef.current) {
    if (!conversationId || !userId) return;
    const rows = await loadChatMessages(conversationId);
    setMessages(rows);
    await markChatConversationRead(conversationId, userId);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
  }

  function subscribeToConversation(userId: string, peerId: string) {
    const channel = supabase.channel(
      `berries-direct-chat-db-${conversationId}-${userId}-${Date.now()}`,
    );
    realtimeChannelRef.current = channel;

    channel
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => void refreshMessages(userId),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "message_attachments",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => void refreshMessages(userId),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_typing",
          filter: `conversation_id=eq.${conversationId}`,
        },
        ({ new: next }: any) => {
          if (next?.user_id !== peerId) return;
          const fresh =
            next?.updated_at &&
            Date.now() - new Date(next.updated_at).getTime() < 5000;
          setPeerTyping(Boolean(next?.is_typing && fresh));
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_presence",
          filter: peerId ? `user_id=eq.${peerId}` : undefined,
        } as any,
        ({ new: next }: any) => {
          if (next?.user_id !== peerId) return;
          const seenAt = next?.last_seen_at || next?.updated_at || null;
          const fresh = seenAt
            ? Date.now() - new Date(seenAt).getTime() < 45_000
            : false;
          setPeerOnline(Boolean(next?.is_online && fresh));
          setPeerLastSeenAt(seenAt);
          const activityFresh = next?.activity_updated_at
            ? Date.now() - new Date(next.activity_updated_at).getTime() < 7000
            : false;
          setPeerRecording(Boolean(activityFresh && next?.activity === "recording" && next?.activity_conversation_id === conversationId));
        },
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR")
          console.log("CHAT REALTIME CHANNEL ERROR", conversationId);
      });

    if (peerId) {
      void supabase
        .from("chat_presence")
        .select("is_online, last_seen_at, updated_at, activity, activity_conversation_id, activity_updated_at")
        .eq("user_id", peerId)
        .maybeSingle()
        .then(({ data }) => {
          const seenAt = data?.last_seen_at || data?.updated_at || null;
          const fresh = seenAt
            ? Date.now() - new Date(seenAt).getTime() < 45_000
            : false;
          setPeerOnline(Boolean(data?.is_online && fresh));
          setPeerLastSeenAt(seenAt);
          const activityFresh = data?.activity_updated_at
            ? Date.now() - new Date(data.activity_updated_at).getTime() < 7000
            : false;
          setPeerRecording(Boolean(activityFresh && data?.activity === "recording" && data?.activity_conversation_id === conversationId));
        });
    }

    return () => {
      realtimeChannelRef.current = null;
      void supabase.removeChannel(channel);
    };
  }

  async function setTypingState(typing: boolean) {
    const userId = currentUserIdRef.current;
    if (!userId || !conversationId) return;

    const { error } = await supabase.rpc("berries_chat_set_typing", {
      p_conversation_id: conversationId,
      p_is_typing: typing,
    });
    if (error) console.log("CHAT TYPING STATE", error.message);
  }

  async function setActivity(activity: "idle" | "recording") {
    if (!conversationId) return;
    const { error } = await supabase.rpc("berries_chat_set_activity", {
      p_conversation_id: conversationId,
      p_activity: activity,
    });
    if (error) console.log("CHAT ACTIVITY", error.message);
  }

  function broadcastTyping(typing: boolean) {
    void setTypingState(typing);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    if (typing) {
      typingTimerRef.current = setTimeout(
        () => void setTypingState(false),
        1500,
      );
    }
  }

  function insertLocalMessage(message: ChatMessageWithAttachment) {
    setMessages((current) => {
      const without = current.filter((item) => item.id !== message.id);
      return [...without, message].sort(
        (a, b) =>
          new Date(a.created_at || 0).getTime() -
          new Date(b.created_at || 0).getTime(),
      );
    });
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60);
  }

  function clearComposerContext() {
    setReplyingTo(null);
    setEditingMessage(null);
    setOriginalText("");
    setTranslatedText("");
    broadcastTyping(false);
  }

  function notifyMessage(messageId: string) {
    void supabase.functions
      .invoke("chat-message-notify", { body: { messageId } })
      .then(({ error }) => {
        if (error) console.log("CHAT MESSAGE NOTIFY", error.message);
      })
      .catch((error) => console.log("CHAT MESSAGE NOTIFY", error));
  }

  async function sendText(text: string) {
    const clean = text.trim();
    const userId = currentUserIdRef.current;
    if (!clean || !userId || !conversationId || sending) return;

    try {
      setSending(true);

      if (editingMessage) {
        const editResult = await supabase
          .from("messages")
          .update({
            body: clean,
            text: clean,
            content: clean,
            edited_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", editingMessage.id)
          .eq("sender_user_id", userId)
          .select("*")
          .single();

        if (editResult.error) throw editResult.error;
        insertLocalMessage({
          ...(editingMessage || {}),
          ...(editResult.data as ChatMessage),
          attachment: editingMessage.attachment || null,
        });
        clearComposerContext();
        return;
      }

      const payload = {
        conversation_id: conversationId,
        sender_id: userId,
        sender_user_id: userId,
        body: clean,
        text: clean,
        content: clean,
        message_kind: "text",
        message_type: "text",
        type: "text",
        reply_to_message_id: replyingTo?.id || null,
      };

      const result = await supabase
        .from("messages")
        .insert(payload)
        .select("*")
        .single();
      if (result.error) throw result.error;

      const inserted = {
        ...(result.data as ChatMessage),
        attachment: null,
      } satisfies ChatMessageWithAttachment;
      insertLocalMessage(inserted);
      notifyMessage(inserted.id);
      clearComposerContext();

      void supabase
        .from("conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", conversationId);
    } catch (error: any) {
      Alert.alert("Message not sent", error?.message || "Please try again.");
    } finally {
      setSending(false);
    }
  }

  async function sendMedia(media: PickedMedia) {
    const userId = currentUserIdRef.current;
    if (!userId || !conversationId || sending) return;

    let storagePath = "";
    let createdMessageId = "";

    try {
      setSending(true);
      const safeName =
        String(media.name || "")
          .trim()
          .replace(/[^a-zA-Z0-9._-]+/g, "_") || `${media.kind}-${Date.now()}`;
      storagePath = `social-chat/${conversationId}/${userId}/${Date.now()}-${safeName}`;
      const contentType =
        media.mimeType ||
        (media.kind === "photo"
          ? "image/jpeg"
          : media.kind === "video"
            ? "video/mp4"
            : media.kind === "audio"
              ? "audio/m4a"
              : "application/octet-stream");

      const { base64 } = await readUriAsBase64Safe(media.uri);
      const bytes = decode(base64);
      const upload = await supabase.storage
        .from(CHAT_BUCKET)
        .upload(storagePath, bytes, { contentType, upsert: false });
      if (upload.error) throw upload.error;

      const publicUrl =
        supabase.storage.from(CHAT_BUCKET).getPublicUrl(storagePath).data
          ?.publicUrl || "";
      const kind =
        media.kind === "photo"
          ? "image"
          : media.kind === "document"
            ? "file"
            : media.kind;

      const messageResult = await supabase
        .from("messages")
        .insert({
          conversation_id: conversationId,
          sender_id: userId,
          sender_user_id: userId,
          body: media.kind === "document" ? safeName : null,
          text: media.kind === "document" ? safeName : null,
          content: media.kind === "document" ? safeName : null,
          message_kind: kind,
          message_type: kind,
          type: kind,
          reply_to_message_id: replyingTo?.id || null,
        })
        .select("*")
        .single();
      if (messageResult.error) throw messageResult.error;
      createdMessageId = messageResult.data.id;

      const attachmentPayload = {
        message_id: createdMessageId,
        conversation_id: conversationId,
        uploader_user_id: userId,
        sender_user_id: userId,
        user_id: userId,
        file_url: publicUrl,
        public_url: publicUrl,
        media_url: publicUrl,
        url: publicUrl,
        storage_bucket: CHAT_BUCKET,
        bucket: CHAT_BUCKET,
        storage_path: storagePath,
        path: storagePath,
        file_type: contentType,
        content_type: contentType,
        attachment_kind: media.kind,
        attachment_type: media.kind,
        media_type: media.kind,
        file_name: safeName,
        filename: safeName,
        name: safeName,
        mime_type: contentType,
        size_bytes: bytes.byteLength,
        file_size: bytes.byteLength,
      };

      const attachmentResult = await supabase
        .from("message_attachments")
        .insert(attachmentPayload)
        .select("*")
        .single();
      if (attachmentResult.error) throw attachmentResult.error;

      const inserted = {
        ...(messageResult.data as ChatMessage),
        attachment: attachmentResult.data as ChatAttachment,
      } satisfies ChatMessageWithAttachment;
      insertLocalMessage(inserted);
      notifyMessage(inserted.id);
      setReplyingTo(null);

      void supabase
        .from("conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", conversationId);
    } catch (error: any) {
      console.log("CHAT MEDIA ERROR", error);
      if (createdMessageId) {
        void supabase.from("messages").delete().eq("id", createdMessageId);
      }
      if (storagePath) {
        void supabase.storage.from(CHAT_BUCKET).remove([storagePath]);
      }
      Alert.alert("Media not sent", error?.message || "Please try again.");
    } finally {
      setSending(false);
    }
  }

  async function beginCall(callType: ChatCallType) {
    if (!conversationId || startingCall) return;
    try {
      setStartingCall(callType);
      broadcastTyping(false);
      const call = await startChatCall(conversationId, callType);
      router.push(`/chat/call/${call.id}` as any);
    } catch (error: any) {
      Alert.alert(
        "Could not start call",
        error?.message || "Please try again.",
      );
    } finally {
      setStartingCall("");
    }
  }

  async function translateMessage(message: ChatMessageWithAttachment) {
    const sourceText = String(getChatMessageText(message) || "").trim();
    if (!sourceText || message.deleted_at || message.attachment) return;

    if (messageTranslations[message.id]) {
      setMessageTranslations((current) => {
        const next = { ...current };
        delete next[message.id];
        return next;
      });
      return;
    }

    try {
      setTranslatingMessageId(message.id);
      const sessionResult = await supabase.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;

      const accessToken = sessionResult.data.session?.access_token;
      if (!accessToken) throw new Error("No active session found.");

      const response = await fetch(`${SUPABASE_URL}/functions/v1/translate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ text: sourceText, to: targetLanguage }),
      });

      const raw = await response.text();
      let body: any = null;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        body = null;
      }

      if (!response.ok) {
        throw new Error(body?.error || `Translate failed (${response.status})`);
      }

      const output = String(body?.translated || "").trim();
      if (!output) throw new Error("The translator returned an empty result.");

      setMessageTranslations((current) => ({
        ...current,
        [message.id]: output,
      }));
    } catch (error: any) {
      Alert.alert(
        "Translate failed",
        error?.message || "Could not translate this message.",
      );
    } finally {
      setTranslatingMessageId("");
    }
  }

  function startReply(message: ChatMessageWithAttachment) {
    setSelectedMessage(null);
    setEditingMessage(null);
    setReplyingTo(message);
  }

  async function copyMessage(message: ChatMessageWithAttachment) {
    const text = getChatMessageText(message);
    setSelectedMessage(null);
    if (!text) return;
    await Clipboard.setStringAsync(text);
  }

  function startEdit(message: ChatMessageWithAttachment) {
    const text = getChatMessageText(message);
    setSelectedMessage(null);
    setReplyingTo(null);
    setEditingMessage(message);
    setOriginalText(text);
    setTranslatedText("");
  }

  function confirmDelete(message: ChatMessageWithAttachment) {
    setSelectedMessage(null);
    Alert.alert(
      "Delete message?",
      "This removes the message for everyone in this conversation.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => void deleteMessage(message),
        },
      ],
    );
  }

  async function deleteMessage(message: ChatMessageWithAttachment) {
    const userId = currentUserIdRef.current;
    if (!userId) return;

    const result = await supabase
      .from("messages")
      .update({
        body: null,
        text: null,
        content: null,
        deleted_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", message.id)
      .eq("sender_user_id", userId)
      .select("*")
      .single();

    if (result.error) {
      Alert.alert("Delete failed", result.error.message);
      return;
    }

    insertLocalMessage({
      ...(message || {}),
      ...(result.data as ChatMessage),
      attachment: message.attachment || null,
    });
  }

  async function openForward(message: ChatMessageWithAttachment) {
    setSelectedMessage(null);
    setForwardingMessage(message);
    setForwardLoading(true);
    try {
      const targets = await loadChatInbox(currentUserIdRef.current);
      setForwardTargets(targets);
    } catch (error: any) {
      Alert.alert(
        "Forward unavailable",
        error?.message || "Could not load your chats.",
      );
      setForwardingMessage(null);
    } finally {
      setForwardLoading(false);
    }
  }

  async function forwardTo(target: ChatInboxItem) {
    const source = forwardingMessage;
    const userId = currentUserIdRef.current;
    if (!source || !userId || sending) return;

    try {
      setSending(true);
      const kind =
        source.message_kind ||
        source.message_type ||
        source.type ||
        attachmentKind(source.attachment);

      const messageResult = await supabase
        .from("messages")
        .insert({
          conversation_id: target.conversation.id,
          sender_id: userId,
          sender_user_id: userId,
          body: source.body || source.text || source.content || null,
          text: source.text || source.body || source.content || null,
          content: source.content || source.body || source.text || null,
          message_kind: kind,
          message_type: kind,
          type: kind,
          forwarded_from_message_id: source.id,
        })
        .select("*")
        .single();
      if (messageResult.error) throw messageResult.error;

      if (source.attachment) {
        const a = source.attachment;
        const copyResult = await supabase.from("message_attachments").insert({
          message_id: messageResult.data.id,
          conversation_id: target.conversation.id,
          uploader_user_id: userId,
          sender_user_id: userId,
          user_id: userId,
          file_url: a.file_url || a.public_url || a.media_url || a.url || null,
          public_url:
            a.public_url || a.file_url || a.media_url || a.url || null,
          media_url: a.media_url || a.public_url || a.file_url || a.url || null,
          url: a.url || a.public_url || a.file_url || a.media_url || null,
          storage_bucket: a.storage_bucket || a.bucket || CHAT_BUCKET,
          bucket: a.bucket || a.storage_bucket || CHAT_BUCKET,
          storage_path: a.storage_path || a.path || null,
          path: a.path || a.storage_path || null,
          file_type: a.file_type || a.content_type || a.mime_type || null,
          content_type: a.content_type || a.file_type || a.mime_type || null,
          attachment_kind:
            a.attachment_kind || a.attachment_type || a.media_type || kind,
          attachment_type:
            a.attachment_type || a.attachment_kind || a.media_type || kind,
          media_type:
            a.media_type || a.attachment_kind || a.attachment_type || kind,
          file_name: a.file_name || a.filename || a.name || null,
          filename: a.filename || a.file_name || a.name || null,
          name: a.name || a.file_name || a.filename || null,
          mime_type: a.mime_type || a.content_type || a.file_type || null,
          size_bytes: a.size_bytes || a.file_size || null,
          file_size: a.file_size || a.size_bytes || null,
          duration_ms: a.duration_ms || null,
          duration_seconds: a.duration_seconds || null,
          width: a.width || null,
          height: a.height || null,
          thumbnail_url: a.thumbnail_url || null,
        });
        if (copyResult.error) throw copyResult.error;
      }

      notifyMessage(messageResult.data.id);
      setForwardingMessage(null);
      Alert.alert("Forwarded", `Sent to ${displayInboxName(target)}.`);
    } catch (error: any) {
      Alert.alert(
        "Forward failed",
        error?.message || "Could not forward this message.",
      );
    } finally {
      setSending(false);
    }
  }

  const listRows = useMemo<ListRow[]>(() => {
    const rows: ListRow[] = [];
    messages.forEach((message, index) => {
      const previous = messages[index - 1];
      if (!previous || !sameChatDay(previous.created_at, message.created_at)) {
        rows.push({
          kind: "divider",
          id: `day-${message.id}`,
          label: formatChatDay(message.created_at),
        });
      }
      rows.push({ kind: "message", id: message.id, message });
    });
    return rows;
  }, [messages]);

  return (
    <SafeAreaView
      style={styles.safeArea}
      edges={["top", "left", "right", "bottom"]}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={0}
      >
        {activeCallBanner ? (
          <Pressable
            onPress={activeCallBanner.onPress}
            style={styles.activeCallBanner}
          >
            <Phone size={15} color="#ffffff" />
            <Text style={styles.activeCallName} numberOfLines={1}>
              {activeCallBanner.name}
            </Text>
            <Text style={styles.activeCallDuration}>
              {activeCallBanner.duration}
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.header}>
          <Pressable
            onPress={() =>
              embedded ? onClose?.() : safeChatBack("/(tabs)/chat")
            }
            style={styles.backButton}
            hitSlop={8}
          >
            <ChevronLeft size={29} color="#0f172a" />
          </Pressable>
          <Pressable
            style={styles.peerHeaderPressable}
            disabled={!peerUserId}
            onPress={() =>
              peerUserId &&
              router.push({
                pathname: "/chat/contact/[userId]" as any,
                params: { userId: peerUserId },
              })
            }
          >
            <PeerAvatar profile={profile} displayName={peerName} />
            <View style={styles.headerText}>
              <Text style={styles.headerName} numberOfLines={1}>
                {peerName}
              </Text>
              <Text
                style={[styles.headerStatus, peerTyping && styles.typingStatus]}
              >
                {peerRecording
                  ? "recording…"
                  : peerTyping
                    ? "typing…"
                    : peerOnline
                      ? "online"
                      : formatLastSeen(peerLastSeenAt)}
              </Text>
            </View>
          </Pressable>
          <View style={styles.callActions}>
            <Pressable
              accessibilityLabel={`Audio call ${peerName}`}
              disabled={Boolean(startingCall)}
              onPress={() =>
                activeCallBanner
                  ? activeCallBanner.onPress()
                  : void beginCall("audio")
              }
              style={({ pressed }) => [
                styles.callHeaderButton,
                pressed && styles.callHeaderButtonPressed,
              ]}
            >
              {startingCall === "audio" ? (
                <ActivityIndicator size="small" color="#1d4ed8" />
              ) : (
                <Phone size={21} color="#1d4ed8" />
              )}
            </Pressable>
            <Pressable
              accessibilityLabel={`Video call ${peerName}`}
              disabled={Boolean(startingCall)}
              onPress={() =>
                activeCallBanner
                  ? activeCallBanner.onPress()
                  : void beginCall("video")
              }
              style={({ pressed }) => [
                styles.callHeaderButton,
                pressed && styles.callHeaderButtonPressed,
              ]}
            >
              {startingCall === "video" ? (
                <ActivityIndicator size="small" color="#1d4ed8" />
              ) : (
                <Video size={22} color="#1d4ed8" />
              )}
            </Pressable>
          </View>
        </View>

        <FlatList
          ref={listRef}
          data={listRows}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => {
            if (item.kind === "divider") {
              return (
                <View style={styles.dayDivider}>
                  <Text style={styles.dayDividerText}>{item.label}</Text>
                </View>
              );
            }

            const sourceText = String(
              getChatMessageText(item.message) || "",
            ).trim();
            const replyMessage = item.message.reply_to_message_id
              ? messageById.get(item.message.reply_to_message_id) || null
              : null;
            const replyMine =
              replyMessage &&
              getChatSenderId(replyMessage) === currentUserIdRef.current;

            return (
              <MessageBubble
                message={item.message}
                mine={
                  getChatSenderId(item.message) === currentUserIdRef.current
                }
                translatedText={messageTranslations[item.message.id]}
                translating={translatingMessageId === item.message.id}
                onTranslate={() => void translateMessage(item.message)}
                canTranslate={
                  Boolean(sourceText) &&
                  !item.message.deleted_at &&
                  !item.message.attachment
                }
                replyMessage={replyMessage}
                replyAuthor={replyMine ? "You" : peerName}
                onReply={() => startReply(item.message)}
                onLongPress={() => setSelectedMessage(item.message)}
              />
            );
          }}
          contentContainerStyle={styles.messageList}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() =>
            listRef.current?.scrollToEnd({ animated: false })
          }
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            loading ? null : (
              <View style={styles.emptyConversation}>
                <Text style={styles.emptyConversationTitle}>
                  Start a conversation
                </Text>
              </View>
            )
          }
        />

        {replyingTo || editingMessage ? (
          <View style={styles.composerContext}>
            <View style={styles.composerContextLine} />
            <View style={{ flex: 1 }}>
              <Text style={styles.composerContextTitle}>
                {editingMessage
                  ? "Editing message"
                  : `Replying to ${
                      getChatSenderId(replyingTo) === currentUserIdRef.current
                        ? "yourself"
                        : peerName
                    }`}
              </Text>
              <Text style={styles.composerContextText} numberOfLines={1}>
                {quoteText(editingMessage || replyingTo)}
              </Text>
            </View>
            <Pressable
              onPress={clearComposerContext}
              style={styles.contextClose}
            >
              <X size={19} color="#64748b" />
            </Pressable>
          </View>
        ) : null}

        <View style={styles.helperWrap}>
          <ConversationHelper
            originalValue={originalText}
            originalPlaceholder="Type"
            translatedPlaceholder=""
            onOriginalChange={(value) => {
              setOriginalText(value);
              broadcastTyping(Boolean(value.trim()));
            }}
            translatedValue={translatedText}
            onTranslatedChange={setTranslatedText}
            onSendOriginal={sendText}
            onSendTranslation={sendText}
            onPickMedia={sendMedia}
            disabled={sending}
            initialTargetLang="en"
            showTopControls
            onTargetLangChange={setTargetLanguage}
            onRecordingStateChange={(recording) => void setActivity(recording ? "recording" : "idle")}
            onPressEmoji={() => setOriginalText((current) => `${current}${current ? " " : ""}😊`)}
          />
        </View>
      </KeyboardAvoidingView>

      <Modal
        visible={Boolean(selectedMessage)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedMessage(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setSelectedMessage(null)}
        >
          <Pressable style={styles.actionSheet} onPress={() => {}}>
            <View style={styles.actionHandle} />
            <Text style={styles.actionTitle}>Message options</Text>
            {selectedMessage ? (
              <>
                <ActionButton
                  icon={<Reply size={20} color="#1d4ed8" />}
                  label="Reply"
                  onPress={() => startReply(selectedMessage)}
                />
                {getChatMessageText(selectedMessage) ? (
                  <ActionButton
                    icon={<Copy size={20} color="#1d4ed8" />}
                    label="Copy"
                    onPress={() => void copyMessage(selectedMessage)}
                  />
                ) : null}
                <ActionButton
                  icon={<Forward size={20} color="#1d4ed8" />}
                  label="Forward"
                  onPress={() => void openForward(selectedMessage)}
                />
                {getChatSenderId(selectedMessage) ===
                  currentUserIdRef.current &&
                getChatMessageText(selectedMessage) &&
                !selectedMessage.attachment &&
                !selectedMessage.deleted_at ? (
                  <ActionButton
                    icon={<Pencil size={20} color="#1d4ed8" />}
                    label="Edit"
                    onPress={() => startEdit(selectedMessage)}
                  />
                ) : null}
                {getChatSenderId(selectedMessage) ===
                  currentUserIdRef.current && !selectedMessage.deleted_at ? (
                  <ActionButton
                    icon={<Trash2 size={20} color="#dc2626" />}
                    label="Delete for everyone"
                    destructive
                    onPress={() => confirmDelete(selectedMessage)}
                  />
                ) : null}
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={Boolean(forwardingMessage)}
        transparent
        animationType="slide"
        onRequestClose={() => setForwardingMessage(null)}
      >
        <View style={styles.forwardModal}>
          <SafeAreaView style={styles.forwardSafe}>
            <View style={styles.forwardHeader}>
              <Pressable
                onPress={() => setForwardingMessage(null)}
                style={styles.contextClose}
              >
                <X size={22} color="#0f172a" />
              </Pressable>
              <Text style={styles.forwardTitle}>Forward to</Text>
              <View style={styles.contextClose} />
            </View>
            {forwardLoading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="large" color="#1d4ed8" />
              </View>
            ) : (
              <FlatList
                data={forwardTargets}
                keyExtractor={(item) => item.conversation.id}
                contentContainerStyle={styles.forwardList}
                renderItem={({ item }) => {
                  const name = displayInboxName(item);
                  const avatar = normalizeChatAvatarUrl(
                    item.profile?.avatar_url,
                  );
                  return (
                    <Pressable
                      onPress={() => void forwardTo(item)}
                      style={styles.forwardRow}
                    >
                      {avatar ? (
                        <Image
                          source={{ uri: avatar }}
                          style={styles.forwardAvatar}
                        />
                      ) : (
                        <View style={styles.forwardAvatarFallback}>
                          <Text style={styles.forwardAvatarText}>
                            {getChatInitials(name)}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={styles.forwardName}>{name}</Text>
                        <Text style={styles.forwardHint} numberOfLines={1}>
                          {item.profile?.email || "Berries contact"}
                        </Text>
                      </View>
                      <Forward size={20} color="#1d4ed8" />
                    </Pressable>
                  );
                }}
                ListEmptyComponent={
                  <View style={styles.emptyConversation}>
                    <Text style={styles.emptyConversationTitle}>
                      No chats yet
                    </Text>
                    <Text style={styles.emptyConversationText}>
                      Start another chat before forwarding messages.
                    </Text>
                  </View>
                }
              />
            )}
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: "#ffffff" },
  activeCallBanner: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    backgroundColor: "#15803d",
  },
  activeCallName: {
    flex: 1,
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },
  activeCallDuration: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  loadingBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  loadingText: { color: "#64748b", fontSize: 14, fontWeight: "700" },
  header: {
    minHeight: 66,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 8,
    backgroundColor: "#ffffff",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#dbe3ef",
  },
  backButton: {
    width: 38,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  headerAvatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#e2e8f0",
  },
  headerAvatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#dbeafe",
  },
  headerAvatarText: { color: "#1d4ed8", fontSize: 14, fontWeight: "900" },
  peerHeaderPressable: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
  },
  headerText: { flex: 1, marginLeft: 10, minWidth: 0 },
  callActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    marginLeft: 4,
  },
  callHeaderButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  callHeaderButtonPressed: { backgroundColor: "#eff6ff" },
  headerName: { color: "#0f172a", fontSize: 17, fontWeight: "900" },
  headerStatus: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  typingStatus: { color: "#1d4ed8" },
  messageList: {
    flexGrow: 1,
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 20,
    backgroundColor: "#e9eef5",
  },
  dayDivider: { alignItems: "center", marginVertical: 10 },
  dayDividerText: {
    color: "#475569",
    fontSize: 11,
    fontWeight: "800",
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    overflow: "hidden",
  },
  messageRow: { marginBottom: 5, position: "relative" },
  messageRowMine: { alignItems: "flex-end" },
  messageRowOther: { alignItems: "flex-start" },
  replySwipeHint: {
    position: "absolute",
    left: 12,
    right: 12,
    top: "40%",
    alignItems: "center",
    justifyContent: "center",
    opacity: 0.45,
  },
  bubble: {
    maxWidth: "83%",
    minWidth: 72,
    borderRadius: 17,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 5,
    shadowColor: "#0f172a",
    shadowOpacity: 0.06,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
  },
  bubbleMine: { backgroundColor: "#dbeafe", borderBottomRightRadius: 5 },
  bubbleOther: { backgroundColor: "#ffffff", borderBottomLeftRadius: 5 },
  forwardedLabel: {
    color: "#64748b",
    fontSize: 10,
    fontStyle: "italic",
    fontWeight: "700",
    marginBottom: 4,
  },
  replyQuote: {
    borderLeftWidth: 3,
    borderLeftColor: "#1d4ed8",
    backgroundColor: "#f1f5f9",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginBottom: 6,
  },
  replyQuoteMine: { backgroundColor: "rgba(255,255,255,0.55)" },
  replyQuoteAuthor: { color: "#1d4ed8", fontSize: 10, fontWeight: "900" },
  replyQuoteText: {
    color: "#475569",
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  messageText: {
    color: "#0f172a",
    fontSize: 15,
    lineHeight: 20,
    paddingHorizontal: 2,
  },
  messageTextMine: { color: "#102a56" },
  deletedText: { color: "#64748b", fontStyle: "italic" },
  messageMeta: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 3,
    marginTop: 3,
  },
  messageTime: { color: "#64748b", fontSize: 9.5, fontWeight: "600" },
  editedLabel: { color: "#94a3b8", fontSize: 9, fontStyle: "italic" },
  imageAttachment: {
    width: 230,
    height: 230,
    borderRadius: 13,
    marginBottom: 5,
    backgroundColor: "#cbd5e1",
  },
  videoAttachment: {
    width: 250,
    height: 220,
    borderRadius: 13,
    marginBottom: 5,
    backgroundColor: "#0f172a",
    overflow: "hidden",
  },
  imageViewer: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.96)",
    alignItems: "center",
    justifyContent: "center",
  },
  imageViewerContent: { width: "100%", height: "100%" },
  audioCard: {
    width: 250,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 5,
  },
  audioCardMine: {},
  audioPlayButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#1d4ed8",
    alignItems: "center",
    justifyContent: "center",
  },
  audioWave: {
    flex: 1,
    height: 28,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  audioBar: { width: 3, borderRadius: 2, backgroundColor: "#64748b" },
  audioName: { width: 62, color: "#475569", fontSize: 10, fontWeight: "700" },
  fileCard: {
    width: 240,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#f1f5f9",
    borderRadius: 13,
    padding: 10,
    marginBottom: 4,
  },
  fileCardMine: { backgroundColor: "rgba(255,255,255,0.7)" },
  fileIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
  },
  fileName: { color: "#0f172a", fontSize: 12, fontWeight: "800" },
  fileHint: { color: "#64748b", fontSize: 10, marginTop: 3 },
  translationBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    marginTop: 7,
    paddingTop: 7,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#dbe3ef",
  },
  translationBoxMine: { borderTopColor: "#bfd7fb" },
  translationLabel: {
    color: "#2563eb",
    fontSize: 10,
    fontWeight: "900",
    marginTop: 1,
  },
  translationLabelMine: { color: "#1d4ed8" },
  translationText: { flex: 1, color: "#334155", fontSize: 13, lineHeight: 18 },
  translationTextMine: { color: "#17325d" },
  translateButton: {
    minWidth: 22,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 3,
  },
  translateButtonMine: { backgroundColor: "rgba(37,99,235,0.12)" },
  translateButtonOther: { backgroundColor: "#eef2ff" },
  translateButtonDisabled: { opacity: 0.55 },
  translateButtonText: { fontSize: 10, fontWeight: "900" },
  translateButtonTextMine: { color: "#1d4ed8" },
  translateButtonTextOther: { color: "#4338ca" },
  composerContext: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#ffffff",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#dbe3ef",
  },
  composerContextLine: {
    width: 4,
    alignSelf: "stretch",
    borderRadius: 4,
    backgroundColor: "#1d4ed8",
  },
  composerContextTitle: { color: "#1d4ed8", fontSize: 11, fontWeight: "900" },
  composerContextText: { color: "#64748b", fontSize: 12, marginTop: 2 },
  contextClose: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
  },
  helperWrap: {
    backgroundColor: "#ffffff",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#dbe3ef",
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 6,
  },
  unavailableText: {
    color: "#64748b",
    fontSize: 12,
    fontStyle: "italic",
    marginBottom: 4,
  },
  emptyConversation: {
    flex: 1,
    minHeight: 380,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 34,
  },
  emptyConversationTitle: { color: "#334155", fontSize: 18, fontWeight: "900" },
  emptyConversationText: {
    color: "#64748b",
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 7,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.35)",
    justifyContent: "flex-end",
  },
  actionSheet: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 28,
  },
  actionHandle: {
    width: 42,
    height: 5,
    borderRadius: 4,
    backgroundColor: "#cbd5e1",
    alignSelf: "center",
    marginBottom: 12,
  },
  actionTitle: {
    color: "#0f172a",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 8,
  },
  actionButton: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e2e8f0",
  },
  actionIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  actionIconDanger: { backgroundColor: "#fef2f2" },
  actionLabel: { color: "#0f172a", fontSize: 15, fontWeight: "800" },
  actionLabelDanger: { color: "#dc2626" },
  forwardModal: { flex: 1, backgroundColor: "#ffffff" },
  forwardSafe: { flex: 1, backgroundColor: "#ffffff" },
  forwardHeader: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#dbe3ef",
  },
  forwardTitle: { color: "#0f172a", fontSize: 20, fontWeight: "900" },
  forwardList: { padding: 14 },
  forwardRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e2e8f0",
  },
  forwardAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#e2e8f0",
  },
  forwardAvatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
  },
  forwardAvatarText: { color: "#1d4ed8", fontSize: 14, fontWeight: "900" },
  forwardName: { color: "#0f172a", fontSize: 15, fontWeight: "900" },
  forwardHint: { color: "#64748b", fontSize: 12, marginTop: 3 },
});
