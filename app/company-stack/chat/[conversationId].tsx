import { decode } from "base64-arraybuffer";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Audio } from "expo-av";
import { supabase } from "../../../src/lib/supabase";
import ConversationHelper, {
  PickedMedia,
  readUriAsBase64Safe,
} from "../../../src/components/ConversationHelper";

type ProfileRow = {
  id: string;
  full_name?: string | null;
  avatar_url?: string | null;
  phone?: string | null;
  email?: string | null;
};

type ConversationRow = {
  id: string;
  type?: string | null;
  title?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ConversationMemberRow = {
  id?: string;
  conversation_id: string;
  user_id: string;
  created_at?: string | null;
};

type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id?: string | null;
  sender_user_id?: string | null;
  body?: string | null;
  text?: string | null;
  message_kind?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type AttachmentRow = {
  id: string;
  message_id: string;
  conversation_id?: string | null;
  file_url?: string | null;
  public_url?: string | null;
  storage_bucket?: string | null;
  storage_path?: string | null;
  file_type?: string | null;
  attachment_kind?: string | null;
  file_name?: string | null;
  mime_type?: string | null;
  created_at?: string | null;
};

type MessageWithAttachment = MessageRow & {
  attachment?: AttachmentRow | null;
};

const CHAT_BUCKET = "chat-media";

function getSenderId(message: MessageRow) {
  return String(message.sender_id || message.sender_user_id || "").trim();
}

function getMessageText(message?: MessageRow | null) {
  return String(message?.body || message?.text || "").trim();
}

function getInitials(name?: string | null) {
  const safe = String(name || "").trim();
  if (!safe) return "U";

  const parts = safe.split(" ").filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();

  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

function formatTime(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";

  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDay(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";

  return d.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function sameDay(a?: string | null, b?: string | null) {
  if (!a || !b) return false;
  return formatDay(a) === formatDay(b);
}

function normalizeAvatarUrl(value?: string | null) {
  const safe = String(value || "").trim();
  if (!safe) return "";

  if (safe.startsWith("http://") || safe.startsWith("https://")) {
    return safe;
  }

  const cleanPath = safe.replace(/^\/+/, "");
  const { data } = supabase.storage.from("avatars").getPublicUrl(cleanPath);
  return data?.publicUrl || "";
}

function isImageAttachment(attachment?: AttachmentRow | null, kind?: string | null) {
  const mime = String(attachment?.mime_type || attachment?.file_type || "").toLowerCase();
  const attachmentKind = String(attachment?.attachment_kind || kind || "").toLowerCase();

  return attachmentKind === "photo" || attachmentKind === "image" || mime.startsWith("image/");
}

function isAudioAttachment(attachment?: AttachmentRow | null, kind?: string | null) {
  const mime = String(attachment?.mime_type || attachment?.file_type || "").toLowerCase();
  const attachmentKind = String(attachment?.attachment_kind || kind || "").toLowerCase();

  return attachmentKind === "audio" || mime.startsWith("audio/");
}

function isVideoAttachment(attachment?: AttachmentRow | null, kind?: string | null) {
  const mime = String(attachment?.mime_type || attachment?.file_type || "").toLowerCase();
  const attachmentKind = String(attachment?.attachment_kind || kind || "").toLowerCase();

  return attachmentKind === "video" || mime.startsWith("video/");
}

function resolveAttachmentUrl(attachment?: AttachmentRow | null) {
  if (!attachment) return "";

  const direct = String(attachment.public_url || attachment.file_url || "").trim();
  if (direct) return direct;

  const bucket = String(attachment.storage_bucket || "").trim();
  const path = String(attachment.storage_path || "").trim();

  if (!bucket || !path) return "";

  try {
    const { data } = supabase.storage.from(bucket).getPublicUrl(path);
    return data?.publicUrl || "";
  } catch {
    return "";
  }
}

function DateDivider({ label }: { label: string }) {
  return (
    <View style={styles.dateDividerWrap}>
      <View style={styles.dateDividerLine} />
      <Text style={styles.dateDividerText}>{label}</Text>
      <View style={styles.dateDividerLine} />
    </View>
  );
}
function AttachmentPreview({
  attachment,
  messageKind,
  mine,
}: {
  attachment?: AttachmentRow | null;
  messageKind?: string | null;
  mine: boolean;
}) {
  const uri = resolveAttachmentUrl(attachment);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const soundRef = useRef<Audio.Sound | null>(null);

  useEffect(() => {
    return () => {
      if (soundRef.current) {
        soundRef.current.unloadAsync().catch(() => {});
        soundRef.current = null;
      }
    };
  }, []);

  const toggleAudio = async () => {
    try {
      if (!uri) {
        Alert.alert("Audio unavailable", "This audio could not be opened.");
        return;
      }

      if (playing && soundRef.current) {
        await soundRef.current.pauseAsync();
        setPlaying(false);
        return;
      }

      if (!soundRef.current) {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
          staysActiveInBackground: false,
          shouldDuckAndroid: true,
          playThroughEarpieceAndroid: false,
        });

        const created = await Audio.Sound.createAsync(
          { uri },
          { shouldPlay: true }
        );

        soundRef.current = created.sound;

        soundRef.current.setOnPlaybackStatusUpdate((status: any) => {
          if (status?.didJustFinish) {
            setPlaying(false);
            soundRef.current?.setPositionAsync(0).catch(() => {});
          }
        });

        setPlaying(true);
        return;
      }

      await soundRef.current.playAsync();
      setPlaying(true);
    } catch (error: any) {
      console.log("AUDIO PLAY ERROR", error);
      Alert.alert("Audio failed", error?.message || "Could not play audio.");
    }
  };

  const openFile = async () => {
    try {
      if (!uri) {
        Alert.alert("Attachment unavailable", "This file could not be opened.");
        return;
      }

      await Linking.openURL(uri);
    } catch (error: any) {
      Alert.alert("Open failed", error?.message || "Could not open attachment.");
    }
  };

  if (!attachment) return null;

  if (!uri) {
    return (
      <View style={[styles.fileChip, mine && styles.fileChipMine]}>
        <Text style={styles.fileChipText}>Attachment unavailable</Text>
      </View>
    );
  }

  if (isImageAttachment(attachment, messageKind)) {
    return (
      <>
        <Pressable onPress={() => setViewerOpen(true)}>
          <Image
            source={{ uri }}
            style={[styles.imageAttachment, mine && styles.imageAttachmentMine]}
            resizeMode="cover"
          />
        </Pressable>

        <Modal
          visible={viewerOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setViewerOpen(false)}
        >
          <Pressable
            style={styles.viewerOverlay}
            onPress={() => setViewerOpen(false)}
          >
            <Image source={{ uri }} style={styles.viewerImage} resizeMode="contain" />
          </Pressable>
        </Modal>
      </>
    );
  }

  if (isAudioAttachment(attachment, messageKind)) {
    return (
      <Pressable
        onPress={toggleAudio}
        style={[styles.audioChip, mine && styles.audioChipMine]}
      >
        <View style={styles.audioCircle}>
          <Text style={styles.audioCircleText}>{playing ? "❚❚" : "▶"}</Text>
        </View>

        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={styles.audioTitle}>
            {attachment.file_name || "Voice note"}
          </Text>
          <Text style={styles.audioSub}>{playing ? "Playing" : "Tap to play"}</Text>
        </View>
      </Pressable>
    );
  }

  if (isVideoAttachment(attachment, messageKind)) {
    return (
      <Pressable onPress={openFile} style={[styles.fileChip, mine && styles.fileChipMine]}>
        <Text style={styles.fileChipText}>▶ {attachment.file_name || "Video"}</Text>
      </Pressable>
    );
  }

  return (
    <Pressable onPress={openFile} style={[styles.fileChip, mine && styles.fileChipMine]}>
      <Text style={styles.fileChipText}>📎 {attachment.file_name || "Attachment"}</Text>
    </Pressable>
  );
}

function MessageBubble({
  message,
  mine,
  senderName,
  senderAvatar,
}: {
  message: MessageWithAttachment;
  mine: boolean;
  senderName: string;
  senderAvatar?: string | null;
}) {
  const text = getMessageText(message);

  return (
    <View style={[styles.messageRow, mine ? styles.messageRowMine : styles.messageRowOther]}>
      {!mine ? (
        senderAvatar ? (
          <Image source={{ uri: senderAvatar }} style={styles.avatarMiniImage} />
        ) : (
          <View style={styles.avatarMini}>
            <Text style={styles.avatarMiniText}>{getInitials(senderName)}</Text>
          </View>
        )
      ) : null}

      <View style={[styles.messageWrap, mine ? styles.messageWrapMine : styles.messageWrapOther]}>
        {!mine ? <Text style={styles.senderName}>{senderName}</Text> : null}

        <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
          {!!text ? (
            <Text style={[styles.bodyText, mine && styles.bodyTextMine]}>{text}</Text>
          ) : null}

          <AttachmentPreview
            attachment={message.attachment}
            messageKind={message.message_kind}
            mine={mine}
          />
        </View>

        <Text style={[styles.timeText, mine && styles.timeTextMine]}>
          {formatTime(message.created_at)}
        </Text>
      </View>
    </View>
  );
}
export default function ChatScreen() {
  const { conversationId } = useLocalSearchParams<{
    conversationId: string;
  }>();

  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState<MessageWithAttachment[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ProfileRow>>({});
  const [conversation, setConversation] = useState<ConversationRow | null>(null);

  const [originalText, setOriginalText] = useState("");
  const [translatedText, setTranslatedText] = useState("");

  const listRef = useRef<FlatList<any>>(null);
  const userIdRef = useRef<string | null>(null);

  useEffect(() => {
    init();
  }, [conversationId]);

  async function init() {
    try {
      setLoading(true);

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return;

      userIdRef.current = user.id;

      await loadConversation();
      await loadMessages();
      subscribeRealtime(user.id);
    } catch (err) {
      console.log("CHAT INIT ERROR", err);
    } finally {
      setLoading(false);
    }
  }

  async function loadConversation() {
    try {
      const { data, error } = await supabase
        .from("conversations")
        .select("*")
        .eq("id", conversationId)
        .single();

      if (error) throw error;
      setConversation(data);
    } catch (err) {
      console.log("LOAD CONVERSATION ERROR", err);
    }
  }

  async function loadMessages() {
    try {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: true });

      if (error) throw error;

      const msgs: MessageRow[] = data || [];

      const messageIds = msgs.map((m) => m.id);

      let attachments: AttachmentRow[] = [];

      if (messageIds.length) {
        const { data: attachData } = await supabase
          .from("message_attachments")
          .select("*")
          .in("message_id", messageIds);

        attachments = attachData || [];
      }

      const attachMap: Record<string, AttachmentRow> = {};
      attachments.forEach((a) => {
        attachMap[a.message_id] = a;
      });

      const merged: MessageWithAttachment[] = msgs.map((m) => ({
        ...m,
        attachment: attachMap[m.id] || null,
      }));

      setMessages(merged);

      const senderIds = Array.from(
        new Set(merged.map((m) => getSenderId(m)).filter(Boolean))
      );

      await loadProfiles(senderIds);

      scrollToBottom();
    } catch (err) {
      console.log("LOAD MESSAGES ERROR", err);
    }
  }

  async function loadProfiles(ids: string[]) {
    try {
      if (!ids.length) return;

      const { data } = await supabase
        .from("profiles")
        .select("*")
        .in("id", ids);

      const map: Record<string, ProfileRow> = {};
      (data || []).forEach((p) => {
        map[p.id] = p;
      });

      setProfiles(map);
    } catch (err) {
      console.log("LOAD PROFILES ERROR", err);
    }
  }
    function scrollToBottom() {
    setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: true });
    }, 120);
  }

  function subscribeRealtime(userId: string) {
    const channel = supabase
      .channel(`social-chat-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        async () => {
          await loadMessages();
        }
      )
      .subscribe((status) => {
        console.log("SOCIAL CHAT REALTIME:", status);
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }

  async function sendTextMessage(text: string) {
    try {
      const cleanText = String(text || "").trim();
      const userId = userIdRef.current;

      if (!cleanText || !userId || !conversationId) return;

      const payload: any = {
        conversation_id: conversationId,
        body: cleanText,
        text: cleanText,
        message_kind: "text",
      };

      payload.sender_id = userId;
      payload.sender_user_id = userId;

      const { error } = await supabase.from("messages").insert(payload);

      if (error) throw error;

      await supabase
        .from("conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", conversationId);

      setOriginalText("");
      setTranslatedText("");
      await loadMessages();
    } catch (error: any) {
      console.log("SEND TEXT ERROR", error);
      Alert.alert("Send failed", error?.message || "Could not send message.");
    }
  }

  async function handlePickMedia(media: PickedMedia) {
    try {
      const userId = userIdRef.current;
      if (!userId || !conversationId) return;

      const safeName =
        String(media.name || "").trim().replace(/[^\w.\-]+/g, "_") ||
        `${media.kind}-${Date.now()}`;

      const path = `social-chat/${conversationId}/${userId}/${Date.now()}-${safeName}`;

      const { base64 } = await readUriAsBase64Safe(media.uri);
      const arrayBuffer = decode(base64);

      const contentType =
        media.mimeType ||
        (media.kind === "photo"
          ? "image/jpeg"
          : media.kind === "video"
          ? "video/mp4"
          : media.kind === "audio"
          ? "audio/m4a"
          : "application/octet-stream");

      const { error: uploadError } = await supabase.storage
        .from(CHAT_BUCKET)
        .upload(path, arrayBuffer, {
          contentType,
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = supabase.storage
        .from(CHAT_BUCKET)
        .getPublicUrl(path);

      const publicUrl = publicData?.publicUrl || "";

      const messageKind =
        media.kind === "photo"
          ? "image"
          : media.kind === "document"
          ? "file"
          : media.kind === "audio"
          ? "audio"
          : "video";

      const messagePayload: any = {
        conversation_id: conversationId,
        body: media.kind === "document" || media.kind === "audio" ? safeName : null,
        text: media.kind === "document" || media.kind === "audio" ? safeName : null,
        message_kind: messageKind,
      };

      messagePayload.sender_id = userId;
      messagePayload.sender_user_id = userId;

      const { data: insertedMessage, error: messageError } = await supabase
        .from("messages")
        .insert(messagePayload)
        .select("*")
        .single();

      if (messageError) throw messageError;

      const attachmentPayload: any = {
        message_id: insertedMessage.id,
        conversation_id: conversationId,
        file_url: publicUrl,
        public_url: publicUrl,
        storage_bucket: CHAT_BUCKET,
        storage_path: path,
        file_type: contentType,
        attachment_kind: media.kind,
        file_name: safeName,
        mime_type: contentType,
      };

      const { error: attachmentError } = await supabase
        .from("message_attachments")
        .insert(attachmentPayload);

      if (attachmentError) throw attachmentError;

      await supabase
        .from("conversations")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", conversationId);

      await loadMessages();
    } catch (error: any) {
      console.log("SEND MEDIA ERROR", error);
      Alert.alert("Upload failed", error?.message || "Could not send media.");
    }
  }

  function handleAudioPress() {
    Alert.alert(
      "Voice notes",
      "The audio button is ready. Recording can be added next using expo-av safely."
    );
  }
    const dataWithDividers = useMemo(() => {
    const list: Array<
      | { kind: "divider"; id: string; label: string }
      | { kind: "message"; id: string; item: MessageWithAttachment }
    > = [];

    messages.forEach((item, index) => {
      const prev = messages[index - 1];

      if (!prev || !sameDay(prev.created_at, item.created_at)) {
        list.push({
          kind: "divider",
          id: `divider-${item.id}`,
          label: formatDay(item.created_at),
        });
      }

      list.push({
        kind: "message",
        id: item.id,
        item,
      });
    });

    return list;
  }, [messages]);

  const renderItem = ({ item }: { item: any }) => {
    if (item.kind === "divider") {
      return <DateDivider label={item.label} />;
    }

    const msg = item.item as MessageWithAttachment;
    const senderId = getSenderId(msg);
    const mine = senderId === userIdRef.current;
    const profile = profiles[senderId];

    return (
      <MessageBubble
        message={msg}
        mine={mine}
        senderName={mine ? "You" : profile?.full_name || "User"}
        senderAvatar={mine ? null : normalizeAvatarUrl(profile?.avatar_url)}
      />
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#3556a8" />
          <Text style={styles.loadingText}>Loading chat...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={78}
      >
        <View style={styles.container}>
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} style={styles.backButton}>
              <Text style={styles.backText}>‹</Text>
            </Pressable>

            <View style={styles.headerTextWrap}>
              <Text style={styles.title}>{conversation?.title || "Chat"}</Text>
              <Text style={styles.subtitle}>Personal conversation</Text>
            </View>
          </View>

          <FlatList
            ref={listRef}
            data={dataWithDividers}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={scrollToBottom}
          />

          <View style={styles.helperWrap}>
            <ConversationHelper
              originalValue={originalText}
              onOriginalChange={setOriginalText}
              translatedValue={translatedText}
              onTranslatedChange={setTranslatedText}
              onSendOriginal={sendTextMessage}
              onSendTranslation={sendTextMessage}
              onPickMedia={handlePickMedia}
              disabled={false}
              initialTargetLang="en"
              showTopControls
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#d7e6fd",
    backgroundColor: "#f6f9ff",
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d7e6fd",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  backText: {
    color: "#111827",
    fontSize: 30,
    fontWeight: "800",
    marginTop: -3,
  },
  headerTextWrap: {
    flex: 1,
  },
  title: {
    color: "#111827",
    fontSize: 19,
    fontWeight: "900",
  },
  subtitle: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 2,
  },
  listContent: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
  },
  dateDividerWrap: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 12,
  },
  dateDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#d7e6fd",
  },
  dateDividerText: {
    marginHorizontal: 10,
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
  },
  messageRow: {
    flexDirection: "row",
    marginBottom: 12,
  },
  messageRowMine: {
    justifyContent: "flex-end",
  },
  messageRowOther: {
    justifyContent: "flex-start",
  },
  messageWrap: {
    maxWidth: "82%",
  },
  messageWrapMine: {
    alignItems: "flex-end",
  },
  messageWrapOther: {
    alignItems: "flex-start",
  },
  avatarMini: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 8,
    marginTop: 18,
  },
  avatarMiniImage: {
    width: 30,
    height: 30,
    borderRadius: 15,
    marginRight: 8,
    marginTop: 18,
    backgroundColor: "#dbeafe",
  },
  avatarMiniText: {
    color: "#3556a8",
    fontSize: 10,
    fontWeight: "900",
  },
  senderName: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "900",
    marginBottom: 4,
    marginLeft: 4,
  },
  bubble: {
    borderRadius: 22,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderWidth: 1,
  },
  bubbleMine: {
    backgroundColor: "rgba(88,140,219,0.16)",
    borderColor: "rgba(93,133,206,0.55)",
    borderBottomRightRadius: 8,
  },
  bubbleOther: {
    backgroundColor: "#ffffff",
    borderColor: "#d9e7fd",
    borderBottomLeftRadius: 8,
  },
  bodyText: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 21,
  },
  bodyTextMine: {
    color: "#16345f",
  },
  timeText: {
    color: "#7c8ead",
    fontSize: 10,
    fontWeight: "800",
    marginTop: 5,
  },
  timeTextMine: {
    color: "#6c82a5",
  },
  imageAttachment: {
    width: 220,
    height: 220,
    borderRadius: 16,
    marginTop: 8,
    backgroundColor: "#eaf2ff",
  },
  imageAttachmentMine: {
    alignSelf: "flex-end",
  },
  viewerOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.92)",
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  viewerImage: {
    width: "100%",
    height: "100%",
  },
  audioChip: {
    marginTop: 8,
    minWidth: 220,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "rgba(255,255,255,0.86)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#d9e7fd",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  audioChipMine: {
    backgroundColor: "rgba(255,255,255,0.64)",
  },
  audioCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#3556a8",
    alignItems: "center",
    justifyContent: "center",
  },
  audioCircleText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },
  audioTitle: {
    color: "#17325d",
    fontSize: 12,
    fontWeight: "800",
  },
  audioSub: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "700",
    marginTop: 2,
  },
  fileChip: {
    marginTop: 8,
    backgroundColor: "rgba(255,255,255,0.86)",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#d0e1ff",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  fileChipMine: {
    backgroundColor: "rgba(255,255,255,0.64)",
  },
  fileChipText: {
    color: "#2f4d8f",
    fontSize: 12,
    fontWeight: "800",
  },
  helperWrap: {
    borderTopWidth: 1,
    borderTopColor: "#d9e7fd",
    backgroundColor: "rgba(255,255,255,0.98)",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: Platform.OS === "ios" ? 26 : 18,
  },
});