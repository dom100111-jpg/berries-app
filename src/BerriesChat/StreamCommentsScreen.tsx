import { router, useLocalSearchParams } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import { ArrowLeft, Send, Trash2 } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import {
  addStreamComment,
  deleteStreamComment,
  loadStreamComments,
  loadStreamPost,
} from "./StreamEngine";
import type { StreamComment, StreamPost } from "./StreamTypes";

function displayName(comment: StreamComment) {
  return comment.profile?.full_name || comment.profile?.username || "Berries user";
}

function initials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "B";
}

export default function StreamCommentsScreen() {
  const { postId } = useLocalSearchParams<{ postId: string }>();
  const resolvedPostId = String(postId || "");
  const [currentUserId, setCurrentUserId] = useState("");
  const [post, setPost] = useState<StreamPost | null>(null);
  const [comments, setComments] = useState<StreamComment[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (!resolvedPostId) return;
    try {
      setLoading(true);
      const auth = await supabase.auth.getUser();
      const user = auth.data.user;
      if (!user) {
        router.replace("/auth/login" as any);
        return;
      }
      setCurrentUserId(user.id);
      const [nextPost, nextComments] = await Promise.all([
        loadStreamPost(resolvedPostId, user.id),
        loadStreamComments(resolvedPostId),
      ]);
      setPost(nextPost);
      setComments(nextComments);
    } catch (error: any) {
      Alert.alert("Comments", error?.message || "Could not load comments.");
    } finally {
      setLoading(false);
    }
  }, [resolvedPostId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!resolvedPostId) return;
    const channel = supabase
      .channel(`berries-stream-comments-${resolvedPostId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "berries_stream_comments",
          filter: `post_id=eq.${resolvedPostId}`,
        },
        () => void loadStreamComments(resolvedPostId).then(setComments)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [resolvedPostId]);

  const send = async () => {
    if (!text.trim() || !currentUserId || !post?.allow_comments) return;
    try {
      setSending(true);
      const body = text.trim();
      setText("");
      await addStreamComment(resolvedPostId, currentUserId, body);
      setComments(await loadStreamComments(resolvedPostId));
    } catch (error: any) {
      setText((current) => current || text);
      Alert.alert("Comment", error?.message || "Could not send your comment.");
    } finally {
      setSending(false);
    }
  };

  const showCommentOptions = (comment: StreamComment) => {
    if (comment.user_id !== currentUserId) return;
    Alert.alert("Your comment", undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteStreamComment(comment.id, currentUserId);
            setComments((current) => current.filter((item) => item.id !== comment.id));
          } catch (error: any) {
            Alert.alert("Delete comment", error?.message || "Could not delete this comment.");
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#1d4ed8" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <Pressable onPress={() => safeChatBack("/chat/stream")} style={styles.backButton}>
            <ArrowLeft size={23} color="#0f172a" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Comments</Text>
            <Text style={styles.headerCount}>{comments.length} responses</Text>
          </View>
        </View>

        {post?.caption ? (
          <View style={styles.postCaptionBox}>
            <Text style={styles.postCaptionName}>
              {post.profile?.full_name || post.profile?.username || "Berries creator"}
            </Text>
            <Text style={styles.postCaption}>{post.caption}</Text>
          </View>
        ) : null}

        <FlatList
          data={comments}
          keyExtractor={(item) => item.id}
          contentContainerStyle={comments.length ? styles.listContent : styles.emptyListContent}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const name = displayName(item);
            return (
              <Pressable onLongPress={() => showCommentOptions(item)} style={styles.commentRow}>
                {item.profile?.avatar_url ? (
                  <Image source={{ uri: item.profile.avatar_url }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitials}>{initials(name)}</Text>
                  </View>
                )}
                <View style={styles.commentBody}>
                  <View style={styles.commentBubble}>
                    <Text style={styles.commentName}>{name}</Text>
                    <Text style={styles.commentText}>{item.body}</Text>
                  </View>
                  <View style={styles.commentMetaRow}>
                    <Text style={styles.commentTime}>
                      {new Date(item.created_at).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </Text>
                    {item.user_id === currentUserId ? (
                      <Pressable onPress={() => showCommentOptions(item)} style={styles.deleteHint}>
                        <Trash2 size={13} color="#94a3b8" />
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>No comments yet</Text>
              <Text style={styles.emptyText}>
                {post?.allow_comments ? "Start the conversation." : "Comments are turned off for this post."}
              </Text>
            </View>
          }
        />

        <SafeAreaView edges={["bottom"]} style={styles.composerSafe}>
          {post?.allow_comments ? (
            <View style={styles.composer}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Add a comment…"
                placeholderTextColor="#94a3b8"
                multiline
                maxLength={1000}
                style={styles.input}
              />
              <Pressable disabled={sending || !text.trim()} onPress={() => void send()} style={[styles.sendButton, (!text.trim() || sending) && styles.sendButtonDisabled]}>
                {sending ? <ActivityIndicator size="small" color="#fff" /> : <Send size={18} color="#fff" />}
              </Pressable>
            </View>
          ) : (
            <View style={styles.commentsOffBox}>
              <Text style={styles.commentsOffText}>Comments are off</Text>
            </View>
          )}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#fff" },
  loadingBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 15, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#e2e8f0" },
  backButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#f1f5f9", alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#0f172a", fontSize: 19, fontWeight: "900" },
  headerCount: { color: "#64748b", fontSize: 11, fontWeight: "700", marginTop: 1 },
  postCaptionBox: { margin: 15, marginBottom: 4, borderRadius: 15, backgroundColor: "#eff6ff", padding: 13 },
  postCaptionName: { color: "#1d4ed8", fontWeight: "900", fontSize: 12 },
  postCaption: { color: "#334155", fontSize: 13, lineHeight: 19, marginTop: 4 },
  listContent: { padding: 15, paddingBottom: 24 },
  emptyListContent: { flexGrow: 1 },
  commentRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginBottom: 15 },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#e2e8f0" },
  avatarFallback: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#dbeafe", alignItems: "center", justifyContent: "center" },
  avatarInitials: { color: "#1d4ed8", fontWeight: "900", fontSize: 12 },
  commentBody: { flex: 1 },
  commentBubble: { borderRadius: 16, borderTopLeftRadius: 5, backgroundColor: "#f1f5f9", paddingHorizontal: 13, paddingVertical: 10 },
  commentName: { color: "#0f172a", fontSize: 12, fontWeight: "900" },
  commentText: { color: "#334155", fontSize: 14, lineHeight: 20, marginTop: 3 },
  commentMetaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4, paddingHorizontal: 4 },
  commentTime: { color: "#94a3b8", fontSize: 10, fontWeight: "700" },
  deleteHint: { padding: 4 },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 40 },
  emptyTitle: { color: "#0f172a", fontSize: 19, fontWeight: "900" },
  emptyText: { color: "#64748b", fontSize: 13, textAlign: "center", marginTop: 6 },
  composerSafe: { backgroundColor: "#fff", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#e2e8f0" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 9, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6 },
  input: { flex: 1, minHeight: 43, maxHeight: 120, borderRadius: 21, backgroundColor: "#f1f5f9", paddingHorizontal: 15, paddingTop: 11, paddingBottom: 10, color: "#0f172a", fontSize: 14 },
  sendButton: { width: 43, height: 43, borderRadius: 22, backgroundColor: "#1d4ed8", alignItems: "center", justifyContent: "center" },
  sendButtonDisabled: { backgroundColor: "#94a3b8" },
  commentsOffBox: { padding: 15, alignItems: "center" },
  commentsOffText: { color: "#64748b", fontWeight: "800" },
});
