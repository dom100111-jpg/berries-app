// app/company-stack/berries-services/feed/likes.tsx
// BERRIES SERVICES - FEED LIKES
// Likes screen for TikTok-style Berries Services feed.
// Shows all users who liked a service post.
// Reads berries_service_feed_likes and links back to the provider/post.

import { MaterialCommunityIcons } from "@expo/vector-icons";

const Icon = MaterialCommunityIcons as any;

import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";
const RED = "#ef4444";

type FeedPost = {
  id: string;
  provider_id?: string | null;
  service_type?: string | null;
  title?: string | null;
  caption?: string | null;
  media_url?: string | null;
  thumbnail_url?: string | null;
  likes_count?: number | null;
  created_at?: string | null;
};

type LikeRow = {
  id: string;
  post_id?: string | null;
  user_id?: string | null;
  created_at?: string | null;
};

function clean(value?: string | null) {
  return String(value || "service")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

function dateText(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";

  const diff = Math.max(0, Date.now() - d.getTime());
  const sec = Math.round(diff / 1000);

  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;

  return d.toLocaleDateString();
}

function serviceIcon(service?: string | null) {
  const safe = String(service || "").toLowerCase();

  if (safe === "ride") return "car";
  if (safe === "delivery") return "truck-delivery-outline";
  if (safe === "towing") return "tow-truck";
  if (safe === "ambulance") return "ambulance";
  if (safe === "electrician") return "lightning-bolt-outline";
  if (safe === "plumbing") return "pipe-wrench";
  if (safe === "cleaning") return "broom";
  if (safe === "gardening") return "flower-outline";
  if (safe === "education") return "school-outline";
  if (safe === "babysitting") return "baby-face-outline";

  return "briefcase-check-outline";
}

export default function BerriesFeedLikesScreen() {
  const params = useLocalSearchParams<{
    postId?: string;
    serviceType?: string;
    providerId?: string;
  }>();

  const postId = String(params.postId || "");
  const paramServiceType = String(params.serviceType || "service").toLowerCase();
  const paramProviderId = String(params.providerId || "");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [post, setPost] = useState<FeedPost | null>(null);
  const [likes, setLikes] = useState<LikeRow[]>([]);
  const [authUserId, setAuthUserId] = useState<string | null>(null);

  const serviceType = useMemo(
    () => String(post?.service_type || paramServiceType || "service").toLowerCase(),
    [paramServiceType, post?.service_type]
  );

  const providerId = useMemo(
    () => String(post?.provider_id || paramProviderId || ""),
    [paramProviderId, post?.provider_id]
  );

  const loadData = useCallback(async () => {
    try {
      if (!postId) {
        Alert.alert("Likes", "Post ID is missing.");
        router.back();
        return;
      }

      const { data: authData } = await supabase.auth.getUser();
      setAuthUserId(authData.user?.id || null);

      const [postResult, likesResult] = await Promise.all([
        supabase
          .from("berries_service_feed_posts")
          .select("*")
          .eq("id", postId)
          .maybeSingle(),

        supabase
          .from("berries_service_feed_likes")
          .select("*")
          .eq("post_id", postId)
          .order("created_at", { ascending: false })
          .limit(1000),
      ]);

      if (postResult.error) throw postResult.error;
      if (likesResult.error) throw likesResult.error;

      setPost((postResult.data || null) as FeedPost | null);
      setLikes((likesResult.data || []) as LikeRow[]);
    } catch (error: any) {
      Alert.alert("Feed Likes", error?.message || "Could not load likes.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [postId]);

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel(`berries-feed-likes-${postId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_service_feed_likes" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadData, postId]);

  const removeMyLike = useCallback(async () => {
    try {
      if (!authUserId) return;

      const { error } = await supabase
        .from("berries_service_feed_likes")
        .delete()
        .eq("post_id", postId)
        .eq("user_id", authUserId);

      if (error) throw error;

      Alert.alert("Removed", "Your like was removed.");
      loadData();
    } catch (error: any) {
      Alert.alert("Remove like", error?.message || "Could not remove like.");
    }
  }, [authUserId, loadData, postId]);

  const openPost = useCallback(() => {
    router.push({
      pathname: "/company-stack/berries-services/feed" as any,
      params: {
        postId,
        serviceType,
      },
    });
  }, [postId, serviceType]);

  const openProvider = useCallback(() => {
    if (!providerId) return;

    router.push({
      pathname: "/company-stack/berries-services/provider-review-profile" as any,
      params: {
        providerId,
        serviceType,
      },
    });
  }, [providerId, serviceType]);

  const renderLike = ({ item }: { item: LikeRow }) => {
    const mine = item.user_id === authUserId;

    return (
      <View style={styles.likeRow}>
        <View style={[styles.userAvatar, mine && { backgroundColor: BLUE }]}>
          <Icon name={mine ? "account-check" : "account"} size={18} color="#ffffff" />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.userName}>{mine ? "You" : `User ${shortId(item.user_id)}`}</Text>
          <Text style={styles.userSub}>Liked {dateText(item.created_at)}</Text>
        </View>

        <Icon name="heart" size={19} color="#ef4444" />
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading likes...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={DARK} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Feed Likes</Text>
          <Text style={styles.subtitle}>{clean(serviceType)} post likes</Text>
        </View>

        <View style={styles.headerIcon}>
          <Icon name="heart" size={18} color="#ffffff" />
        </View>
      </View>

      <View style={styles.postCard}>
        <View style={styles.postTop}>
          <View style={styles.postThumb}>
            {post?.thumbnail_url || post?.media_url ? (
              <Image source={{ uri: post.thumbnail_url || post.media_url || "" }} style={styles.postImage} />
            ) : (
              <Icon name={serviceIcon(serviceType)} size={22} color="#ffffff" />
            )}
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.postTitle}>{post?.title || clean(serviceType)}</Text>
            <Text style={styles.postCaption} numberOfLines={2}>
              {post?.caption || "Berries service feed post."}
            </Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statPill}>
            <Icon name="heart" size={14} color="#ffffff" />
            <Text style={styles.statText}>{likes.length} like(s)</Text>
          </View>

          <Pressable style={styles.providerBtn} onPress={openProvider}>
            <Icon name="account-star" size={14} color="#ffffff" />
            <Text style={styles.statText}>Provider</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.actions}>
        <Pressable style={styles.actionBtn} onPress={openPost}>
          <Icon name="play-circle-outline" size={16} color="#ffffff" />
          <Text style={styles.actionText}>Open Post</Text>
        </Pressable>

        <Pressable
          style={[styles.actionBtn, { backgroundColor: "#ef4444" }]}
          onPress={removeMyLike}
          disabled={!authUserId}
        >
          <Icon name="heart-broken" size={16} color="#ffffff" />
          <Text style={styles.actionText}>Remove My Like</Text>
        </Pressable>
      </View>

      <FlatList
        data={likes}
        keyExtractor={(item) => item.id}
        renderItem={renderLike}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Icon name="heart-outline" size={31} color={MUTED} />
            <Text style={styles.emptyTitle}>No likes yet</Text>
            <Text style={styles.emptyText}>When customers like this post, they will appear here.</Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { color: MUTED, marginTop: 8, fontSize: 11, fontWeight: "800" },
  header: {
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  headerIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#ef4444",
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  postCard: {
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    padding: 12,
  },
  postTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  postThumb: {
    width: 58,
    height: 58,
    borderRadius: 17,
    backgroundColor: DARK,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  postImage: { width: 58, height: 58 },
  postTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  postCaption: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 3, lineHeight: 13 },
  statsRow: { flexDirection: "row", gap: 8, marginTop: 11 },
  statPill: {
    backgroundColor: "#ef4444",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  providerBtn: {
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  statText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  actions: {
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    padding: 12,
    flexDirection: "row",
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  actionText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  list: { padding: 12, paddingBottom: 36 },
  likeRow: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 18,
    padding: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 9,
  },
  userAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: DARK,
    alignItems: "center",
    justifyContent: "center",
  },
  userName: { color: DARK, fontSize: 12, fontWeight: "900" },
  userSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  emptyBox: { alignItems: "center", paddingVertical: 70, paddingHorizontal: 24 },
  emptyTitle: { color: DARK, fontSize: 15, fontWeight: "900", marginTop: 9 },
  emptyText: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 4, textAlign: "center" },
});
