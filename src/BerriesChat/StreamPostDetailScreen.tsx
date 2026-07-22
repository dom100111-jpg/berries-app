
import { router, useLocalSearchParams } from "expo-router";
import { ArrowLeft, AlertCircle } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import {
  blockStreamUser,
  deleteStreamPost,
  loadStreamPost,
  markStreamNotInterested,
  recordStreamShare,
  reportStreamPost,
  toggleStreamFollow,
  toggleStreamLike,
  toggleStreamSave,
} from "./StreamEngine";
import StreamPostCard from "./StreamPostCard";
import type { StreamPost } from "./StreamTypes";

export default function StreamPostDetailScreen() {
  const { postId } = useLocalSearchParams<{ postId: string }>();
  const [userId, setUserId] = useState("");
  const [post, setPost] = useState<StreamPost | null>(null);
  const [loading, setLoading] = useState(true);
  const [height, setHeight] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMessage("");
      const auth = await supabase.auth.getUser();
      const nextUserId = auth.data.user?.id || "";
      if (!nextUserId) {
        router.replace("/auth/login" as any);
        return;
      }
      setUserId(nextUserId);
      const next = await loadStreamPost(String(postId || ""), nextUserId);
      if (!next) {
        setErrorMessage("This post is no longer available.");
        return;
      }
      setPost(next);
    } catch (error: any) {
      setErrorMessage(error?.message || "Could not open this post.");
    } finally {
      setLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    void load();
  }, [load]);

  const update = (patch: Partial<StreamPost>) => {
    setPost((current) => (current ? { ...current, ...patch } : current));
  };

  const sharePost = async () => {
    if (!post) return;
    const link = `berries://chat/stream-post/${post.id}`;
    const result = await Share.share({
      message: `${post.caption || "Watch this on Berries"}\n${link}`,
      url: link,
    });
    if (result.action === Share.sharedAction) {
      await recordStreamShare(post.id, userId);
      update({ shares_count: post.shares_count + 1 });
    }
  };

  const showMore = () => {
    if (!post) return;
    if (post.user_id === userId) {
      Alert.alert("Your post", "Choose an action.", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete post",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteStreamPost(post.id, userId);
              router.replace("/chat/stream" as any);
            } catch (error: any) {
              Alert.alert("Delete", error?.message || "Could not delete this post.");
            }
          },
        },
      ]);
      return;
    }

    Alert.alert("Post options", "Choose an action.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Not interested",
        onPress: async () => {
          await markStreamNotInterested(post.id, userId);
          router.replace("/chat/stream" as any);
        },
      },
      {
        text: "Report",
        onPress: async () => {
          await reportStreamPost(post.id, userId, "other");
          router.replace("/chat/stream" as any);
        },
      },
      {
        text: "Block creator",
        style: "destructive",
        onPress: async () => {
          await blockStreamUser(post.user_id, userId);
          router.replace("/chat/stream" as any);
        },
      },
    ]);
  };

  return (
    <View
      style={styles.screen}
      onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
    >
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#fff" />
          <Text style={styles.centerText}>Opening post…</Text>
        </View>
      ) : errorMessage || !post ? (
        <View style={styles.center}>
          <AlertCircle size={42} color="#fff" />
          <Text style={styles.errorTitle}>Post unavailable</Text>
          <Text style={styles.centerText}>{errorMessage}</Text>
          <Pressable
            onPress={() => router.replace("/chat/stream" as any)}
            style={styles.returnButton}
          >
            <Text style={styles.returnText}>Open Stream</Text>
          </Pressable>
        </View>
      ) : height > 0 ? (
        <StreamPostCard
          post={post}
          active
          height={height}
          currentUserId={userId}
          onOpenComments={() =>
            router.push({
              pathname: "/chat/stream-comments/[postId]" as any,
              params: { postId: post.id },
            })
          }
          onShare={() => void sharePost()}
          onProfile={() =>
            router.push({
              pathname: "/chat/stream-profile/[userId]" as any,
              params: { userId: post.user_id },
            })
          }
          onToggleLike={async () => {
            const next = await toggleStreamLike(post.id, userId);
            update({
              viewer_has_liked: next,
              likes_count: Math.max(
                0,
                post.likes_count + (next ? 1 : -1)
              ),
            });
          }}
          onToggleSave={async () => {
            const next = await toggleStreamSave(post.id, userId);
            update({
              viewer_has_saved: next,
              saves_count: Math.max(
                0,
                post.saves_count + (next ? 1 : -1)
              ),
            });
          }}
          onToggleFollow={async () => {
            const next = await toggleStreamFollow(post.user_id, userId);
            update({ viewer_is_following: next });
          }}
          onMore={showMore}
        />
      ) : null}

      <SafeAreaView
        pointerEvents="box-none"
        edges={["top", "left", "right"]}
        style={styles.overlay}
      >
        <Pressable
          onPress={() => router.replace("/chat/stream" as any)}
          style={styles.back}
        >
          <ArrowLeft size={23} color="#fff" />
        </Pressable>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#050505" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 30,
    gap: 12,
  },
  centerText: { color: "#d1d5db", textAlign: "center", fontWeight: "700" },
  errorTitle: { color: "#fff", fontSize: 22, fontWeight: "900" },
  returnButton: {
    borderRadius: 20,
    backgroundColor: "#fff",
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginTop: 8,
  },
  returnText: { color: "#111827", fontWeight: "900" },
  overlay: { position: "absolute", left: 0, right: 0, top: 0 },
  back: {
    marginLeft: 12,
    marginTop: 8,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(0,0,0,0.48)",
    alignItems: "center",
    justifyContent: "center",
  },
});
