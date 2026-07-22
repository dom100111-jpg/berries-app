import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import { ArrowLeft, Grid3X3, Play, Plus, UserPlus } from "lucide-react-native";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import {
  loadStreamProfilePosts,
  loadStreamProfileSummary,
  toggleStreamFollow,
} from "./StreamEngine";
import type { StreamPost, StreamProfileSummary } from "./StreamTypes";

function initials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "B";
}

export default function StreamProfileScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const resolvedUserId = String(userId || "");
  const { width } = useWindowDimensions();
  const tileSize = Math.floor((width - 4) / 3);
  const [currentUserId, setCurrentUserId] = useState("");
  const [summary, setSummary] = useState<StreamProfileSummary | null>(null);
  const [posts, setPosts] = useState<StreamPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [followBusy, setFollowBusy] = useState(false);

  const load = useCallback(async () => {
    if (!resolvedUserId) return;
    try {
      setLoading(true);
      const auth = await supabase.auth.getUser();
      const viewer = auth.data.user;
      if (!viewer) {
        router.replace("/auth/login" as any);
        return;
      }
      setCurrentUserId(viewer.id);
      const [nextSummary, nextPosts] = await Promise.all([
        loadStreamProfileSummary(resolvedUserId, viewer.id),
        loadStreamProfilePosts(resolvedUserId, viewer.id),
      ]);
      setSummary(nextSummary);
      setPosts(nextPosts);
    } catch (error: any) {
      Alert.alert("Stream profile", error?.message || "Could not load this creator.");
    } finally {
      setLoading(false);
    }
  }, [resolvedUserId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const toggleFollow = async () => {
    if (!summary || summary.is_me || followBusy) return;
    const previous = summary.viewer_is_following;
    setSummary({
      ...summary,
      viewer_is_following: !previous,
      followers_count: Math.max(0, summary.followers_count + (previous ? -1 : 1)),
    });
    try {
      setFollowBusy(true);
      const following = await toggleStreamFollow(resolvedUserId, currentUserId);
      setSummary((current) =>
        current
          ? {
              ...current,
              viewer_is_following: following,
            }
          : current
      );
    } catch (error: any) {
      setSummary((current) =>
        current
          ? {
              ...current,
              viewer_is_following: previous,
              followers_count: Math.max(0, current.followers_count + (previous ? 1 : -1)),
            }
          : current
      );
      Alert.alert("Follow", error?.message || "Could not update this follow.");
    } finally {
      setFollowBusy(false);
    }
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

  const profile = summary?.profile;
  const name = profile?.full_name || profile?.username || "Berries creator";

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable onPress={() => safeChatBack("/chat/stream")} style={styles.headerButton}>
          <ArrowLeft size={23} color="#0f172a" />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>{profile?.username ? `@${profile.username}` : name}</Text>
          <Text style={styles.headerSub}>Berries Stream profile</Text>
        </View>
        {summary?.is_me ? (
          <Pressable onPress={() => router.push("/chat/create-post" as any)} style={styles.headerButtonBlue}>
            <Plus size={23} color="#fff" />
          </Pressable>
        ) : null}
      </View>

      <FlatList
        data={posts}
        keyExtractor={(item) => item.id}
        numColumns={3}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={posts.length ? styles.gridContent : styles.emptyGridContent}
        columnWrapperStyle={posts.length ? styles.columnWrapper : undefined}
        ListHeaderComponent={
          <View style={styles.profileSection}>
            {profile?.avatar_url ? (
              <Image source={{ uri: profile.avatar_url }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitials}>{initials(name)}</Text>
              </View>
            )}
            <Text style={styles.name}>{name}</Text>
            {profile?.username ? <Text style={styles.username}>@{profile.username}</Text> : null}
            {profile?.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}

            <View style={styles.statsRow}>
              <Stat value={summary?.posts_count || 0} label="Posts" />
              <View style={styles.statDivider} />
              <Stat value={summary?.followers_count || 0} label="Followers" />
              <View style={styles.statDivider} />
              <Stat value={summary?.following_count || 0} label="Following" />
            </View>

            {summary && !summary.is_me ? (
              <Pressable disabled={followBusy} onPress={() => void toggleFollow()} style={[styles.followButton, summary.viewer_is_following && styles.followingButton]}>
                {followBusy ? (
                  <ActivityIndicator size="small" color={summary.viewer_is_following ? "#1d4ed8" : "#fff"} />
                ) : (
                  <UserPlus size={18} color={summary.viewer_is_following ? "#1d4ed8" : "#fff"} />
                )}
                <Text style={[styles.followText, summary.viewer_is_following && styles.followingText]}>
                  {summary.viewer_is_following ? "Following" : "Follow"}
                </Text>
              </Pressable>
            ) : null}

            <View style={styles.postsHeader}>
              <Grid3X3 size={19} color="#1d4ed8" />
              <Text style={styles.postsHeaderText}>Posts</Text>
            </View>
          </View>
        }
        renderItem={({ item }) => {
          const firstMedia = item.media[0];
          const preview = firstMedia?.thumbnail_url || firstMedia?.media_url || "";
          return (
            <Pressable
              onPress={() =>
                router.push({ pathname: "/chat/stream" as any, params: { postId: item.id } })
              }
              style={[styles.tile, { width: tileSize, height: tileSize * 1.28 }]}
            >
              {preview ? (
                <Image source={{ uri: preview }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              ) : (
                <View style={styles.tileFallback} />
              )}
              {firstMedia?.media_type === "video" ? (
                <View style={styles.videoMark}>
                  <Play size={16} color="#fff" fill="#fff" />
                </View>
              ) : null}
              {item.media.length > 1 ? (
                <View style={styles.multiBadge}>
                  <Text style={styles.multiBadgeText}>{item.media.length}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No posts yet</Text>
            <Text style={styles.emptyText}>
              {summary?.is_me ? "Create your first Stream post." : "This creator has not posted yet."}
            </Text>
            {summary?.is_me ? (
              <Pressable onPress={() => router.push("/chat/create-post" as any)} style={styles.createButton}>
                <Plus size={18} color="#fff" />
                <Text style={styles.createButtonText}>Create post</Text>
              </Pressable>
            ) : null}
          </View>
        }
      />
    </SafeAreaView>
  );
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#fff" },
  loadingBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: { minHeight: 66, flexDirection: "row", alignItems: "center", gap: 11, paddingHorizontal: 15, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#e2e8f0" },
  headerButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#f1f5f9", alignItems: "center", justifyContent: "center" },
  headerButtonBlue: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#1d4ed8", alignItems: "center", justifyContent: "center" },
  headerTitle: { color: "#0f172a", fontSize: 17, fontWeight: "900" },
  headerSub: { color: "#64748b", fontSize: 11, marginTop: 2 },
  gridContent: { paddingBottom: 40 },
  emptyGridContent: { flexGrow: 1 },
  columnWrapper: { gap: 2 },
  profileSection: { alignItems: "center", paddingTop: 24, paddingHorizontal: 22 },
  avatar: { width: 92, height: 92, borderRadius: 46, backgroundColor: "#e2e8f0" },
  avatarFallback: { width: 92, height: 92, borderRadius: 46, backgroundColor: "#dbeafe", alignItems: "center", justifyContent: "center" },
  avatarInitials: { color: "#1d4ed8", fontSize: 30, fontWeight: "900" },
  name: { color: "#0f172a", fontSize: 22, fontWeight: "900", marginTop: 13 },
  username: { color: "#64748b", fontSize: 13, fontWeight: "700", marginTop: 3 },
  bio: { color: "#475569", fontSize: 13, lineHeight: 19, textAlign: "center", marginTop: 10, maxWidth: 320 },
  statsRow: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "space-around", marginTop: 22, borderRadius: 18, backgroundColor: "#f8fafc", paddingVertical: 15 },
  stat: { flex: 1, alignItems: "center" },
  statValue: { color: "#0f172a", fontSize: 18, fontWeight: "900" },
  statLabel: { color: "#64748b", fontSize: 11, fontWeight: "700", marginTop: 2 },
  statDivider: { width: StyleSheet.hairlineWidth, height: 30, backgroundColor: "#cbd5e1" },
  followButton: { width: "100%", marginTop: 14, height: 46, borderRadius: 15, backgroundColor: "#1d4ed8", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  followingButton: { backgroundColor: "#eff6ff", borderWidth: 1, borderColor: "#bfdbfe" },
  followText: { color: "#fff", fontWeight: "900" },
  followingText: { color: "#1d4ed8" },
  postsHeader: { width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 25, paddingVertical: 13, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "#e2e8f0" },
  postsHeaderText: { color: "#1d4ed8", fontWeight: "900" },
  tile: { backgroundColor: "#e2e8f0", overflow: "hidden" },
  tileFallback: { flex: 1, backgroundColor: "#cbd5e1" },
  videoMark: { position: "absolute", top: 8, right: 8, width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(0,0,0,0.48)", alignItems: "center", justifyContent: "center" },
  multiBadge: { position: "absolute", bottom: 7, right: 7, minWidth: 25, height: 25, borderRadius: 13, paddingHorizontal: 7, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  multiBadgeText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  emptyState: { flex: 1, minHeight: 270, alignItems: "center", justifyContent: "center", paddingHorizontal: 40 },
  emptyTitle: { color: "#0f172a", fontSize: 19, fontWeight: "900" },
  emptyText: { color: "#64748b", fontSize: 13, textAlign: "center", marginTop: 6 },
  createButton: { marginTop: 18, flexDirection: "row", alignItems: "center", gap: 7, borderRadius: 999, backgroundColor: "#1d4ed8", paddingHorizontal: 18, paddingVertical: 11 },
  createButtonText: { color: "#fff", fontWeight: "900" },
});
