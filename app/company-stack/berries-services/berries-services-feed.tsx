// app/company-stack/berries-services/feed/index.tsx
// BERRIES SERVICES - TIKTOK STYLE SERVICE FEED
// Vertical scroll feed for all Berries service providers.
// Providers can post service videos/photos/promotions/completed jobs.
// Customers can like, comment, share, view reviews, DM provider and request service.
// Service icons are folded into the top three-dot menu.

import { MaterialCommunityIcons } from "@expo/vector-icons";

const Icon = MaterialCommunityIcons as any;

import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Image,
  Linking,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewToken,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const { height, width } = Dimensions.get("window");

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#020617";
const CARD = "rgba(15,23,42,0.72)";
const BORDER = "rgba(255,255,255,0.15)";

type FeedPost = {
  id: string;
  provider_id?: string | null;
  service_type?: string | null;
  country_code?: string | null;
  city?: string | null;

  title?: string | null;
  caption?: string | null;
  media_type?: string | null;
  media_url?: string | null;
  thumbnail_url?: string | null;

  likes_count?: number | null;
  comments_count?: number | null;
  shares_count?: number | null;
  saves_count?: number | null;

  active?: boolean | null;
  created_at?: string | null;
};

type ProviderRow = {
  id: string;
  full_name?: string | null;
  display_name?: string | null;
  name?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  service_area?: string | null;
  country_code?: string | null;
};

type RatingSummary = {
  provider_id: string;
  total_reviews?: number | null;
  average_rating?: number | null;
};

const SERVICE_OPTIONS = [
  { key: "all", label: "All", icon: "view-grid-outline" },
  { key: "ride", label: "Ride", icon: "car" },
  { key: "delivery", label: "Delivery", icon: "truck-delivery-outline" },
  { key: "towing", label: "Towing", icon: "tow-truck" },
  { key: "ambulance", label: "Ambulance", icon: "ambulance" },
  { key: "logistics", label: "Logistics", icon: "warehouse" },
  { key: "truck", label: "Truck", icon: "truck-outline" },
  { key: "bus", label: "Bus", icon: "bus" },
  { key: "motorcycle", label: "Motorcycle", icon: "motorbike" },
  { key: "electrician", label: "Electrician", icon: "lightning-bolt-outline" },
  { key: "plumbing", label: "Plumbing", icon: "pipe-wrench" },
  { key: "cleaning", label: "Cleaning", icon: "broom" },
  { key: "mechanic", label: "Mechanic", icon: "wrench-outline" },
  { key: "gardening", label: "Gardening", icon: "flower-outline" },
  { key: "education", label: "Education", icon: "school-outline" },
  { key: "babysitting", label: "Babysitting", icon: "baby-face-outline" },
];

function n(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function clean(value?: string | null) {
  return String(value || "service")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function shortCount(value: any) {
  const num = n(value);
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return `${num}`;
}

function serviceIcon(service?: string | null) {
  const safe = String(service || "").toLowerCase();
  return SERVICE_OPTIONS.find((item) => item.key === safe)?.icon || "briefcase-check-outline";
}

function serviceColor(service?: string | null) {
  const safe = String(service || "").toLowerCase();
  if (safe === "ride") return GREEN;
  if (safe === "delivery") return BLUE;
  if (safe === "ambulance") return RED;
  if (safe === "towing") return AMBER;
  if (safe === "electrician") return "#7c3aed";
  if (safe === "gardening") return "#22c55e";
  return "#14b8a6";
}

function mediaIsVideo(type?: string | null, url?: string | null) {
  const safeType = String(type || "").toLowerCase();
  const safeUrl = String(url || "").toLowerCase();
  return safeType.includes("video") || safeUrl.endsWith(".mp4") || safeUrl.endsWith(".mov");
}

export default function BerriesServicesFeedScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [providers, setProviders] = useState<Record<string, ProviderRow>>({});
  const [ratings, setRatings] = useState<Record<string, RatingSummary>>({});

  const [selectedService, setSelectedService] = useState("all");
  const [menuOpen, setMenuOpen] = useState(false);
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [commentPost, setCommentPost] = useState<FeedPost | null>(null);
  const [commentText, setCommentText] = useState("");

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 70 }).current;

  const loadFeed = useCallback(async () => {
    try {
      const feedQuery = supabase
        .from("berries_service_feed_posts")
        .select("*")
        .eq("active", true)
        .order("created_at", { ascending: false })
        .limit(150);

      const { data: feedData, error: feedError } = await feedQuery;

      if (feedError) throw feedError;

      const rows = (feedData || []) as FeedPost[];
      setPosts(rows);

      const providerIds = Array.from(
        new Set(rows.map((item) => item.provider_id).filter(Boolean))
      ) as string[];

      if (providerIds.length) {
        const [rideProviders, serviceProviders, ratingResult] = await Promise.all([
          supabase
            .from("transport_provider_profiles")
            .select("id,full_name,display_name,name,phone,avatar_url,service_area,country_code")
            .in("id", providerIds),

          supabase
            .from("berries_service_providers")
            .select("id,full_name,display_name,name,phone,avatar_url,service_area,country_code")
            .in("id", providerIds),

          supabase
            .from("berries_provider_rating_summary")
            .select("*")
            .in("provider_id", providerIds),
        ]);

        const providerMap: Record<string, ProviderRow> = {};

        if (!rideProviders.error) {
          ((rideProviders.data || []) as ProviderRow[]).forEach((provider) => {
            providerMap[provider.id] = provider;
          });
        }

        if (!serviceProviders.error) {
          ((serviceProviders.data || []) as ProviderRow[]).forEach((provider) => {
            providerMap[provider.id] = provider;
          });
        }

        const ratingMap: Record<string, RatingSummary> = {};
        if (!ratingResult.error) {
          ((ratingResult.data || []) as RatingSummary[]).forEach((rating) => {
            if (rating.provider_id) ratingMap[rating.provider_id] = rating;
          });
        }

        setProviders(providerMap);
        setRatings(ratingMap);
      } else {
        setProviders({});
        setRatings({});
      }
    } catch (error: any) {
      Alert.alert("Berries Feed", error?.message || "Could not load service feed.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadFeed();

    const channel = supabase
      .channel("berries-services-feed-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_service_feed_posts" },
        () => loadFeed()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadFeed]);

  const filteredPosts = useMemo(() => {
    if (selectedService === "all") return posts;
    return posts.filter((post) => String(post.service_type || "").toLowerCase() === selectedService);
  }, [posts, selectedService]);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const first = viewableItems?.[0]?.item as FeedPost | undefined;
      if (first?.id) setActivePostId(first.id);
    }
  ).current;

  const likePost = useCallback(async (post: FeedPost) => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        Alert.alert("Login required", "Please login to like this post.");
        return;
      }

      const { error } = await supabase.from("berries_service_feed_likes").upsert({
        post_id: post.id,
        user_id: user.id,
      }, {
        onConflict: "post_id,user_id",
      });

      if (error) throw error;

      await supabase.rpc("berries_increment_feed_count", {
        p_post_id: post.id,
        p_column: "likes_count",
      });

      loadFeed();
    } catch (error: any) {
      Alert.alert("Like", error?.message || "Could not like this post.");
    }
  }, [loadFeed]);

  const savePost = useCallback(async (post: FeedPost) => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        Alert.alert("Login required", "Please login to save this post.");
        return;
      }

      const { error } = await supabase.from("berries_service_feed_saves").upsert({
        post_id: post.id,
        user_id: user.id,
      }, {
        onConflict: "post_id,user_id",
      });

      if (error) throw error;

      await supabase.rpc("berries_increment_feed_count", {
        p_post_id: post.id,
        p_column: "saves_count",
      });

      Alert.alert("Saved", "Post saved.");
      loadFeed();
    } catch (error: any) {
      Alert.alert("Save", error?.message || "Could not save this post.");
    }
  }, [loadFeed]);

  const sharePost = useCallback(async (post: FeedPost) => {
    try {
      await Share.share({
        message: `${post.title || "Berries Service"}\n${post.caption || ""}`,
      });

      await supabase.rpc("berries_increment_feed_count", {
        p_post_id: post.id,
        p_column: "shares_count",
      });

      loadFeed();
    } catch {}
  }, [loadFeed]);

  const submitComment = useCallback(async () => {
    try {
      if (!commentPost) return;
      const text = commentText.trim();
      if (!text) return;

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        Alert.alert("Login required", "Please login to comment.");
        return;
      }

      const { error } = await supabase.from("berries_service_feed_comments").insert({
        post_id: commentPost.id,
        user_id: user.id,
        comment_text: text,
      });

      if (error) throw error;

      await supabase.rpc("berries_increment_feed_count", {
        p_post_id: commentPost.id,
        p_column: "comments_count",
      });

      setCommentText("");
      setCommentPost(null);
      loadFeed();
    } catch (error: any) {
      Alert.alert("Comment", error?.message || "Could not add comment.");
    }
  }, [commentPost, commentText, loadFeed]);

  const dmProvider = useCallback((post: FeedPost) => {
    router.push({
      pathname: "/chat/[conversationId]" as any,
      params: {
        conversationId: `provider-${post.provider_id}`,
        providerId: post.provider_id || "",
        serviceType: post.service_type || "service",
      },
    });
  }, []);

  const requestService = useCallback((post: FeedPost) => {
    const service = String(post.service_type || "").toLowerCase();

    if (service === "ride") {
      router.push("/company-stack/berries-services/ride" as any);
      return;
    }

    router.push({
      pathname: "/company-stack/berries-services/request-service" as any,
      params: {
        serviceType: service,
        providerId: post.provider_id || "",
      },
    });
  }, []);

  const openProviderProfile = useCallback((post: FeedPost) => {
    router.push({
      pathname: "/company-stack/berries-services/provider-review-profile" as any,
      params: {
        providerId: post.provider_id || "",
        serviceType: post.service_type || "service",
      },
    });
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#ffffff" />
        <Text style={styles.loadingText}>Loading Berries service feed...</Text>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.root}>
      <FlatList
        data={filteredPosts}
        keyExtractor={(item) => item.id}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={height}
        decelerationRate="fast"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadFeed();
            }}
            tintColor="#ffffff"
          />
        }
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        renderItem={({ item }) => {
          const provider = item.provider_id ? providers[item.provider_id] : null;
          const rating = item.provider_id ? ratings[item.provider_id] : null;

          return (
            <FeedItem
              post={item}
              provider={provider}
              rating={rating}
              active={activePostId === item.id}
              onLike={() => likePost(item)}
              onComment={() => setCommentPost(item)}
              onShare={() => sharePost(item)}
              onSave={() => savePost(item)}
              onDM={() => dmProvider(item)}
              onRequest={() => requestService(item)}
              onProfile={() => openProviderProfile(item)}
            />
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyScreen}>
            <Icon name="movie-open-outline" size={40} color="#ffffff" />
            <Text style={styles.emptyTitle}>No service posts yet</Text>
            <Text style={styles.emptyText}>Providers will appear here when they post services.</Text>
          </View>
        }
      />

      <SafeAreaView pointerEvents="box-none" style={styles.topOverlay}>
        <View style={styles.topBar}>
          <Pressable style={styles.topBtn} onPress={() => router.back()}>
            <Icon name="chevron-left" size={23} color="#ffffff" />
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={styles.topTitle}>Berries Services</Text>
            <Text style={styles.topSub}>{selectedService === "all" ? "All services feed" : clean(selectedService)}</Text>
          </View>

          <Pressable style={styles.topBtn} onPress={() => setMenuOpen((v) => !v)}>
            <Icon name="dots-vertical" size={23} color="#ffffff" />
          </Pressable>
        </View>

        {menuOpen ? (
          <View style={styles.serviceMenu}>
            {SERVICE_OPTIONS.map((service) => {
              const active = selectedService === service.key;

              return (
                <Pressable
                  key={service.key}
                  style={[styles.serviceRow, active && styles.serviceRowActive]}
                  onPress={() => {
                    setSelectedService(service.key);
                    setMenuOpen(false);
                  }}
                >
                  <View style={[styles.serviceIconBox, active && { backgroundColor: "#ffffff" }]}>
                    <Icon
                      name={service.icon}
                      size={16}
                      color={active ? DARK : "#ffffff"}
                    />
                  </View>
                  <Text style={[styles.serviceRowText, active && styles.serviceRowTextActive]}>
                    {service.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </SafeAreaView>

      {commentPost ? (
        <View style={styles.commentOverlay}>
          <Pressable style={styles.commentBackdrop} onPress={() => setCommentPost(null)} />
          <View style={styles.commentBox}>
            <View style={styles.commentHeader}>
              <Text style={styles.commentTitle}>Add comment</Text>
              <Pressable onPress={() => setCommentPost(null)}>
                <Icon name="close" size={22} color={DARK} />
              </Pressable>
            </View>

            <TextInput
              value={commentText}
              onChangeText={setCommentText}
              placeholder="Write your comment..."
              placeholderTextColor="#94a3b8"
              style={styles.commentInput}
              multiline
            />

            <Pressable style={styles.commentSend} onPress={submitComment}>
              <Icon name="send" size={15} color="#ffffff" />
              <Text style={styles.commentSendText}>Send Comment</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function FeedItem({
  post,
  provider,
  rating,
  active,
  onLike,
  onComment,
  onShare,
  onSave,
  onDM,
  onRequest,
  onProfile,
}: {
  post: FeedPost;
  provider?: ProviderRow | null;
  rating?: RatingSummary | null;
  active: boolean;
  onLike: () => void;
  onComment: () => void;
  onShare: () => void;
  onSave: () => void;
  onDM: () => void;
  onRequest: () => void;
  onProfile: () => void;
}) {
  const isCurrentlyVisible = active;

  const providerName =
    provider?.display_name ||
    provider?.full_name ||
    provider?.name ||
    `Provider ${String(post.provider_id || "").slice(0, 8)}`;

  const isVideo = mediaIsVideo(post.media_type, post.media_url);
  void isCurrentlyVisible;

  return (
    <View style={styles.feedItem}>
      <View style={styles.mediaWrap}>
        {post.media_url && !isVideo ? (
          <Image source={{ uri: post.media_url }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        ) : (
          <View style={styles.placeholderMedia}>
            <Icon name={isVideo ? "play-circle-outline" : serviceIcon(post.service_type)} size={60} color="#ffffff" />
            {isVideo ? <Text style={styles.videoNotice}>Video post</Text> : null}
          </View>
        )}

        <View style={styles.darkLayer} />
      </View>

      <View style={styles.rightRail}>
        <RailButton icon="heart" label={shortCount(post.likes_count)} onPress={onLike} />
        <RailButton icon="comment" label={shortCount(post.comments_count)} onPress={onComment} />
        <RailButton icon="share" label={shortCount(post.shares_count)} onPress={onShare} />
        <RailButton icon="bookmark" label={shortCount(post.saves_count)} onPress={onSave} />
        <RailButton icon="message-text" label="DM" onPress={onDM} />
      </View>

      <View style={styles.bottomInfo}>
        <Pressable style={styles.providerLine} onPress={onProfile}>
          <View style={[styles.avatar, { backgroundColor: serviceColor(post.service_type) }]}>
            {provider?.avatar_url ? (
              <Image source={{ uri: provider.avatar_url }} style={styles.avatarImage} />
            ) : (
              <Icon name="account" size={22} color="#ffffff" />
            )}
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.providerName}>{providerName}</Text>
            <Text style={styles.providerMeta}>
              {clean(post.service_type)} • {post.city || provider?.service_area || "Service area"}
            </Text>
          </View>

          <View style={styles.ratingPill}>
            <Icon name="star" size={12} color="#ffffff" />
            <Text style={styles.ratingText}>
              {rating?.average_rating ? Number(rating.average_rating).toFixed(1) : "New"}
            </Text>
          </View>
        </Pressable>

        <Text style={styles.postTitle}>{post.title || clean(post.service_type)}</Text>
        <Text style={styles.caption} numberOfLines={3}>
          {post.caption || "Berries service provider post."}
        </Text>

        <View style={styles.bottomActions}>
          <Pressable style={styles.requestBtn} onPress={onRequest}>
            <Icon name="plus-circle" size={16} color="#ffffff" />
            <Text style={styles.requestText}>Request Service</Text>
          </Pressable>

          <Pressable style={styles.reviewBtn} onPress={onProfile}>
            <Icon name="star-circle-outline" size={16} color="#ffffff" />
            <Text style={styles.requestText}>Reviews</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function RailButton({
  icon,
  label,
  onPress,
}: {
  icon: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.railBtn} onPress={onPress}>
      <View style={styles.railCircle}>
        <Icon name={icon} size={22} color="#ffffff" />
      </View>
      <Text style={styles.railLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { color: "#ffffff", marginTop: 8, fontSize: 11, fontWeight: "800" },
  feedItem: { width, height, backgroundColor: BG },
  mediaWrap: { ...StyleSheet.absoluteFillObject, backgroundColor: "#111827" },
  placeholderMedia: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: DARK },
  darkLayer: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.24)" },
  videoNotice: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
    marginTop: 8,
  },
  topOverlay: { ...StyleSheet.absoluteFillObject, pointerEvents: "box-none" },
  topBar: {
    marginHorizontal: 12,
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    pointerEvents: "auto",
  },
  topBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(15,23,42,0.62)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: BORDER,
  },
  topTitle: { color: "#ffffff", fontSize: 17, fontWeight: "900" },
  topSub: { color: "#cbd5e1", fontSize: 10, fontWeight: "800", marginTop: 2 },
  serviceMenu: {
    alignSelf: "flex-end",
    marginRight: 12,
    marginTop: 8,
    width: 230,
    maxHeight: height * 0.58,
    backgroundColor: "rgba(15,23,42,0.95)",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 8,
    pointerEvents: "auto",
  },
  serviceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderRadius: 14,
    padding: 9,
  },
  serviceRowActive: { backgroundColor: BLUE },
  serviceIconBox: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  serviceRowText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
  serviceRowTextActive: { color: "#ffffff" },
  rightRail: {
    position: "absolute",
    right: 10,
    bottom: 160,
    alignItems: "center",
    gap: 14,
  },
  railBtn: { alignItems: "center" },
  railCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(15,23,42,0.58)",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: BORDER,
  },
  railLabel: { color: "#ffffff", fontSize: 9, fontWeight: "900", marginTop: 3 },
  bottomInfo: {
    position: "absolute",
    left: 12,
    right: 68,
    bottom: 28,
    backgroundColor: "rgba(15,23,42,0.46)",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
  },
  providerLine: { flexDirection: "row", alignItems: "center", gap: 9 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImage: { width: 44, height: 44, borderRadius: 22 },
  providerName: { color: "#ffffff", fontSize: 13, fontWeight: "900" },
  providerMeta: { color: "#cbd5e1", fontSize: 9, fontWeight: "800", marginTop: 2 },
  ratingPill: {
    backgroundColor: AMBER,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  ratingText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  postTitle: { color: "#ffffff", fontSize: 16, fontWeight: "900", marginTop: 11 },
  caption: { color: "#e2e8f0", fontSize: 11, fontWeight: "800", lineHeight: 16, marginTop: 4 },
  bottomActions: { flexDirection: "row", gap: 8, marginTop: 11 },
  requestBtn: {
    flex: 1,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  reviewBtn: {
    backgroundColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  requestText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  emptyScreen: {
    width,
    height,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  emptyTitle: { color: "#ffffff", fontSize: 18, fontWeight: "900", marginTop: 10 },
  emptyText: { color: "#cbd5e1", fontSize: 11, fontWeight: "800", marginTop: 5, textAlign: "center" },
  commentOverlay: { ...StyleSheet.absoluteFillObject, justifyContent: "flex-end" },
  commentBackdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.35)" },
  commentBox: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 14,
    paddingBottom: 28,
  },
  commentHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  commentTitle: { color: DARK, fontSize: 16, fontWeight: "900" },
  commentInput: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 16,
    minHeight: 90,
    padding: 11,
    color: DARK,
    fontSize: 12,
    fontWeight: "800",
    textAlignVertical: "top",
    marginTop: 12,
  },
  commentSend: {
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
    marginTop: 12,
  },
  commentSendText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
});
