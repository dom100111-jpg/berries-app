import { Send, X } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import { formatChatTime, getChatMessageText, getChatSenderId } from "./ChatUtils";
import type { ChatMessage } from "./ChatTypes";

type Props = {
  conversationId: string;
  onClose: () => void;
};

export default function ChatInCallPanel({ conversationId, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const userIdRef = useRef("");
  const listRef = useRef<FlatList<ChatMessage>>(null);

  async function load() {
    const auth = await supabase.auth.getUser();
    const user = auth.data.user;
    if (!user) return;
    userIdRef.current = user.id;
    const { data, error } = await supabase
      .from("messages")
      .select("id, conversation_id, sender_id, sender_user_id, body, text, message_kind, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true })
      .limit(120);
    if (!error) setMessages((data || []) as ChatMessage[]);
    setLoading(false);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 60);
  }

  useEffect(() => {
    void load();
    const channel = supabase
      .channel(`berries-in-call-chat-${conversationId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        () => void load()
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId]);

  async function send() {
    const clean = text.trim();
    if (!clean || sending) return;
    const userId = userIdRef.current;
    if (!userId) return;
    try {
      setSending(true);
      const { error } = await supabase.from("messages").insert({
        conversation_id: conversationId,
        sender_id: userId,
        sender_user_id: userId,
        body: clean,
        text: clean,
        message_kind: "text",
      });
      if (error) throw error;
      setText("");
      await load();
    } catch (error: any) {
      Alert.alert("Call chat", error?.message || "The message could not be sent.");
    } finally {
      setSending(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.overlay}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={0}
    >
      <View style={styles.sheet}>
        <View style={styles.header}>
          <Text style={styles.title}>Chat</Text>
          <Pressable onPress={onClose} style={styles.closeButton}>
            <X size={22} color="#0f172a" />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color="#2563eb" />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            renderItem={({ item }) => {
              const mine = getChatSenderId(item) === userIdRef.current;
              return (
                <View style={[styles.row, mine ? styles.rowMine : styles.rowOther]}>
                  <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleOther]}>
                    <Text style={styles.message}>{getChatMessageText(item) || "Message"}</Text>
                    <Text style={styles.time}>{formatChatTime(item.created_at)}</Text>
                  </View>
                </View>
              );
            }}
          />
        )}

        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Type"
            placeholderTextColor="#94a3b8"
            style={styles.input}
            multiline
          />
          <Pressable
            onPress={() => void send()}
            disabled={!text.trim() || sending}
            style={[styles.sendButton, (!text.trim() || sending) && styles.sendButtonDisabled]}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Send size={19} color="#ffffff" />
            )}
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    backgroundColor: "rgba(2,6,23,0.42)",
    zIndex: 50,
  },
  sheet: {
    height: "72%",
    backgroundColor: "#f8fafc",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: "hidden",
  },
  header: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#cbd5e1",
    backgroundColor: "#ffffff",
  },
  title: { color: "#0f172a", fontSize: 17, fontWeight: "900" },
  closeButton: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  loadingBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: 12, paddingVertical: 12, flexGrow: 1 },
  row: { flexDirection: "row", marginBottom: 6 },
  rowMine: { justifyContent: "flex-end" },
  rowOther: { justifyContent: "flex-start" },
  bubble: { maxWidth: "82%", borderRadius: 16, paddingHorizontal: 11, paddingVertical: 8 },
  bubbleMine: { backgroundColor: "#dbeafe", borderBottomRightRadius: 4 },
  bubbleOther: { backgroundColor: "#ffffff", borderBottomLeftRadius: 4 },
  message: { color: "#0f172a", fontSize: 14, lineHeight: 19 },
  time: { color: "#64748b", fontSize: 9, fontWeight: "700", alignSelf: "flex-end", marginTop: 3 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 9,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#cbd5e1",
    backgroundColor: "#ffffff",
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 112,
    borderRadius: 22,
    paddingHorizontal: 15,
    paddingVertical: 11,
    backgroundColor: "#eef2f7",
    color: "#0f172a",
    fontSize: 14,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#2563eb",
  },
  sendButtonDisabled: { opacity: 0.45 },
});
