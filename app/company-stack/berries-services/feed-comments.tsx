// app/company-stack/berries-services/feed-comments.tsx
// BERRIES SERVICES - FEED COMMENTS
// Uses ConversationHelper for text, translation, camera/photo, video, document and helper media picker.
// Supports replies, comment likes/dislikes, avatars, realtime refresh, and media comments.

import { MaterialCommunityIcons } from "@expo/vector-icons";
const Icon = MaterialCommunityIcons as any;

import { decode } from "base64-arraybuffer";
import * as FileSystem from "expo-file-system/legacy";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import ConversationHelper, {
  PickedMedia,
  readUriAsBase64Safe,
} from "../../../src/components/ConversationHelper";
import { supabase } from "../../../src/lib/supabase";
import { safeInsertAuditLog } from "../../../src/lib/auditLogger";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";
const BUCKET = "berries-service-feed";
const AVATAR_BUCKET = "avatars";

type FeedPost = {
  id: string;
  provider_id?: string | null;
  service_type?: string | null;
  title?: string | null;
  caption?: string | null;
  media_type?: string | null;
  media_url?: string | null;
  thumbnail_url?: string | null;
  comments_count?: number | null;
  likes_count?: number | null;
  active?: boolean | null;
  created_at?: string | null;
};

type FeedComment = {
  id: string;
  post_id?: string | null;
  parent_comment_id?: string | null;
  user_id?: string | null;
  comment_text?: string | null;
  translated_text?: string | null;
  media_url?: string | null;
  media_type?: string | null;
  storage_path?: string | null;
  likes_count?: number | null;
  dislikes_count?: number | null;
  active?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProviderRow = {
  id: string;
  full_name?: string | null;
  display_name?: string | null;
  name?: string | null;
  profile_name?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
  service_area?: string | null;
  city?: string | null;
  country?: string | null;
};

type PublicProfile = {
  id?: string | null;
  user_id?: string | null;
  full_name?: string | null;
  username?: string | null;
  display_name?: string | null;
  name?: string | null;
  profile_name?: string | null;
  email?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
};

type CommentReactionState = {
  likeCounts: Record<string, number>;
  dislikeCounts: Record<string, number>;
  likedIds: Set<string>;
  dislikedIds: Set<string>;
};

function clean(value?: string | null) {
  return String(value || "service")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function shortId(value?: string | null) {
  if (!value) return "User";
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

function providerTableForService(service?: string | null) {
  const safe = String(service || "").toLowerCase();
  if (safe === "ride" || safe === "berriesride" || safe === "berries_ride") {
    return "transport_provider_profiles";
  }
  return "berries_service_providers";
}

function mimeFromPicked(media: PickedMedia) {
  const mime = String(media.mimeType || "").toLowerCase();
  if (mime) return mime;
  if (media.kind === "photo") return "image/jpeg";
  if (media.kind === "video") return "video/mp4";
  if (media.kind === "audio") return "audio/m4a";
  if (String(media.name || "").toLowerCase().endsWith(".pdf")) return "application/pdf";
  return "application/octet-stream";
}

function extFromMime(mime: string, name?: string | null) {
  const fromName = String(name || "").split("?")[0].split(".").pop()?.toLowerCase();
  if (fromName && fromName.length <= 5 && fromName !== name) return fromName;
  if (mime.includes("png")) return "png";
  if (mime.includes("webp")) return "webp";
  if (mime.includes("heic")) return "heic";
  if (mime.includes("quicktime")) return "mov";
  if (mime.includes("video")) return "mp4";
  if (mime.includes("audio")) return "m4a";
  if (mime.includes("pdf")) return "pdf";
  return "jpg";
}

function mediaTypeFromPicked(media: PickedMedia, mime: string) {
  if (media.kind === "photo" || mime.startsWith("image/")) return "photo";
  if (media.kind === "video" || mime.startsWith("video/")) return "video";
  if (media.kind === "audio" || mime.startsWith("audio/")) return "audio";
  return "document";
}

function displayProfileName(profile?: PublicProfile | null, fallbackId?: string | null) {
  return (
    profile?.display_name ||
    profile?.full_name ||
    profile?.profile_name ||
    profile?.name ||
    profile?.username ||
    profile?.email?.split("@")[0] ||
    `User ${shortId(fallbackId)}`
  );
}

function displayProviderName(provider: ProviderRow | null, providerId: string) {
  return (
    provider?.display_name ||
    provider?.full_name ||
    provider?.profile_name ||
    provider?.name ||
    `Provider ${shortId(providerId)}`
  );
}

function avatarPathToDisplayUrl(path?: string | null) {
  const value = String(path || "").trim();

  if (!value) return "";
  if (value.startsWith("http://") || value.startsWith("https://") || value.startsWith("file://") || value.startsWith("data:")) {
    return value;
  }

  const cleanPath = value.replace(/^\/+/, "");
  const { data } = supabase.storage.from(AVATAR_BUCKET).getPublicUrl(cleanPath);
  return data?.publicUrl || "";
}

function displayProfileAvatar(
  profile: PublicProfile | ProviderRow | null
) {
  return avatarPathToDisplayUrl(
    profile?.avatar_url ||
      profile?.profile_image_url ||
      profile?.photo_url ||
      ""
  );
}

async function uploadCommentMedia(media: PickedMedia, userId: string) {
  const mime = mimeFromPicked(media);
  const ext = extFromMime(mime, media.name);
  const mediaType = mediaTypeFromPicked(media, mime);
  const safeName = String(media.name || `${mediaType}.${ext}`).replace(/[^a-zA-Z0-9_.-]/g, "_");
  const path = `comments/${userId}/${Date.now()}-${Math.random().toString(36).slice(2)}-${safeName}`;

  const { base64 } = await readUriAsBase64Safe(media.uri);
  const { error } = await supabase.storage.from(BUCKET).upload(path, decode(base64), {
    contentType: mime,
    upsert: false,
  });
  if (error) throw error;

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return { publicUrl: data.publicUrl, storagePath: path, mediaType };
}

export default function BerriesFeedCommentsScreen() {
  const params = useLocalSearchParams<{
    postId?: string;
    providerId?: string;
    serviceType?: string;
  }>();

  const postId = String(params.postId || "");
  const paramProviderId = String(params.providerId || "");
  const paramServiceType = String(params.serviceType || "service").toLowerCase();

  const listRef = useRef<FlatList<FeedComment> | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);

  const [post, setPost] = useState<FeedPost | null>(null);
  const [provider, setProvider] = useState<ProviderRow | null>(null);
  const [comments, setComments] = useState<FeedComment[]>([]);
  const [profilesByUser, setProfilesByUser] = useState<Record<string, PublicProfile>>({});
  const [authUserId, setAuthUserId] = useState<string | null>(null);

  const [messageText, setMessageText] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [replyingTo, setReplyingTo] = useState<FeedComment | null>(null);
  const [reactions, setReactions] = useState<CommentReactionState>({
    likeCounts: {},
    dislikeCounts: {},
    likedIds: new Set(),
    dislikedIds: new Set(),
  });

  const serviceType = useMemo(
    () => String(post?.service_type || paramServiceType || "service").toLowerCase(),
    [paramServiceType, post?.service_type]
  );

  const providerId = useMemo(
    () => String(post?.provider_id || paramProviderId || ""),
    [paramProviderId, post?.provider_id]
  );

  const providerName = useMemo(() => displayProviderName(provider, providerId), [provider, providerId]);
  const providerAvatar = useMemo(() => displayProfileAvatar(provider), [provider]);

  const rootComments = useMemo(
    () => comments.filter((item) => !item.parent_comment_id),
    [comments]
  );

  const repliesByParent = useMemo(() => {
    const out: Record<string, FeedComment[]> = {};
    comments.forEach((item) => {
      if (!item.parent_comment_id) return;
      if (!out[item.parent_comment_id]) out[item.parent_comment_id] = [];
      out[item.parent_comment_id].push(item);
    });
    return out;
  }, [comments]);

  const loadReactions = useCallback(async (commentIds: string[], userId?: string | null) => {
    if (!commentIds.length) {
      setReactions({ likeCounts: {}, dislikeCounts: {}, likedIds: new Set(), dislikedIds: new Set() });
      return;
    }

    try {
      const [{ data: likes }, { data: dislikes }] = await Promise.all([
        supabase.from("berries_service_feed_comment_likes").select("comment_id,user_id").in("comment_id", commentIds),
        supabase.from("berries_service_feed_comment_dislikes").select("comment_id,user_id").in("comment_id", commentIds),
      ]);

      const likeCounts: Record<string, number> = {};
      const dislikeCounts: Record<string, number> = {};
      const likedIds = new Set<string>();
      const dislikedIds = new Set<string>();

      (likes || []).forEach((row: any) => {
        const id = String(row.comment_id || "");
        if (!id) return;
        likeCounts[id] = (likeCounts[id] || 0) + 1;
        if (userId && row.user_id === userId) likedIds.add(id);
      });

      (dislikes || []).forEach((row: any) => {
        const id = String(row.comment_id || "");
        if (!id) return;
        dislikeCounts[id] = (dislikeCounts[id] || 0) + 1;
        if (userId && row.user_id === userId) dislikedIds.add(id);
      });

      setReactions({ likeCounts, dislikeCounts, likedIds, dislikedIds });
    } catch {
      // If reaction tables are not created yet, keep screen working.
      const likeCounts: Record<string, number> = {};
      const dislikeCounts: Record<string, number> = {};
      comments.forEach((item) => {
        likeCounts[item.id] = Number(item.likes_count || 0);
        dislikeCounts[item.id] = Number(item.dislikes_count || 0);
      });
      setReactions({ likeCounts, dislikeCounts, likedIds: new Set(), dislikedIds: new Set() });
    }
  }, [comments]);

  const loadProfiles = useCallback(async (userIds: string[]) => {
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    if (!uniqueIds.length) {
      setProfilesByUser({});
      return;
    }

    const map: Record<string, PublicProfile> = {};

    const addProfile = (profile: PublicProfile) => {
      const keys = [profile.user_id, profile.id]
        .map((value) => String(value || "").trim())
        .filter(Boolean);

      keys.forEach((key) => {
        if (!map[key]) map[key] = profile;
      });
    };

    try {
      const results = await Promise.allSettled([
        supabase
          .from("berries_public_profiles_view")
          .select("id,user_id,full_name,username,display_name,name,profile_name,email,avatar_url,profile_image_url,photo_url,bio")
          .in("user_id", uniqueIds),
        supabase
          .from("berries_public_profiles_view")
          .select("id,user_id,full_name,username,display_name,name,profile_name,email,avatar_url,profile_image_url,photo_url,bio")
          .in("id", uniqueIds),
        supabase
          .from("profiles")
          .select("id,user_id,full_name,username,display_name,name,profile_name,email,avatar_url,profile_image_url,photo_url,bio")
          .in("user_id", uniqueIds),
        supabase
          .from("profiles")
          .select("id,user_id,full_name,username,display_name,name,profile_name,email,avatar_url,profile_image_url,photo_url,bio")
          .in("id", uniqueIds),
      ]);

      results.forEach((result) => {
        if (result.status !== "fulfilled") return;
        const response: any = result.value;
        if (response?.error) return;
        ((response?.data || []) as PublicProfile[]).forEach(addProfile);
      });

      setProfilesByUser(map);
    } catch {
      setProfilesByUser({});
    }
  }, []);

  const loadData = useCallback(async () => {
    try {
      if (!postId) {
        Alert.alert("Comments", "Post ID is missing.");
        router.back();
        return;
      }

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id || null;
      setAuthUserId(uid);

      const postResult = await supabase
        .from("berries_service_feed_posts")
        .select("*")
        .eq("id", postId)
        .maybeSingle();

      if (postResult.error) throw postResult.error;
      const loadedPost = (postResult.data || null) as FeedPost | null;
      setPost(loadedPost);

      const safeProviderId = loadedPost?.provider_id || paramProviderId || "";
      const safeServiceType = loadedPost?.service_type || paramServiceType || "service";

      if (safeProviderId) {
        const providerResult = await supabase
          .from(providerTableForService(safeServiceType))
          .select("*")
          .eq("id", safeProviderId)
          .maybeSingle();

        if (!providerResult.error) setProvider((providerResult.data || null) as ProviderRow | null);
      }

      const commentsResult = await supabase
        .from("berries_service_feed_comments")
        .select("*")
        .eq("post_id", postId)
        .eq("active", true)
        .order("created_at", { ascending: true })
        .limit(700);

      if (commentsResult.error) throw commentsResult.error;
      const rows = ((commentsResult.data || []) as FeedComment[]).filter(Boolean);
      setComments(rows);
      await loadProfiles(rows.map((item) => String(item.user_id || "")));
      await loadReactions(rows.map((item) => item.id), uid);
    } catch (error: any) {
      Alert.alert("Feed Comments", error?.message || "Could not load comments.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loadProfiles, loadReactions, paramProviderId, paramServiceType, postId]);

  useEffect(() => {
    loadData();

    const commentsChannel = supabase
      .channel(`berries-feed-comments-${postId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_service_feed_comments", filter: `post_id=eq.${postId}` },
        () => loadData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_service_feed_comment_likes" },
        () => loadData()
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_service_feed_comment_dislikes" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(commentsChannel);
    };
  }, [loadData, postId]);

  useEffect(() => {
    if (!comments.length) return;
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 150);
  }, [comments.length]);

  const createComment = useCallback(
    async ({ text, media }: { text?: string; media?: PickedMedia }) => {
      try {
        const safeText = String(text || "").trim();
        if (!safeText && !media) return;
        if (!postId) return;

        setSending(true);

        const { data: authData } = await supabase.auth.getUser();
        const user = authData.user;
        if (!user) {
          Alert.alert("Login required", "Please login to comment.");
          return;
        }

        let mediaPayload: { media_url?: string; media_type?: string; storage_path?: string } = {};
        if (media) {
          const uploaded = await uploadCommentMedia(media, user.id);
          mediaPayload = {
            media_url: uploaded.publicUrl,
            media_type: uploaded.mediaType,
            storage_path: uploaded.storagePath,
          };
        }

        const { error } = await supabase.from("berries_service_feed_comments").insert({
          post_id: postId,
          parent_comment_id: replyingTo?.id || null,
          user_id: user.id,
          comment_text: safeText || "",
          translated_text: translatedText.trim() || null,
          active: true,
          ...mediaPayload,
        });

        if (error) throw error;

        await supabase.rpc("berries_increment_feed_count", {
          p_post_id: postId,
          p_column: "comments_count",
        });

        await safeInsertAuditLog({
          action_type: replyingTo ? "feed_comment_reply_created" : "feed_comment_created",
          actor_id: user.id,
          actor_role: "customer",
          target_id: postId,
          target_type: "feed_post",
          notes: `${replyingTo ? "Reply" : "Comment"} added on ${clean(serviceType)} feed post.`,
        });

        setMessageText("");
        setTranslatedText("");
        setReplyingTo(null);
        await loadData();
      } catch (error: any) {
        Alert.alert("Comment", error?.message || "Could not send comment.");
      } finally {
        setSending(false);
      }
    },
    [loadData, postId, replyingTo, serviceType, translatedText]
  );

  const submitComment = useCallback(
    async (text?: string) => createComment({ text: String(text ?? messageText) }),
    [createComment, messageText]
  );

  const handlePickMedia = useCallback(
    async (media: PickedMedia) => {
      await createComment({ text: messageText, media });
    },
    [createComment, messageText]
  );

  const toggleReaction = useCallback(
    async (commentId: string, reaction: "like" | "dislike") => {
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) {
        Alert.alert("Login required", "Please login first.");
        return;
      }

      const likeTable = "berries_service_feed_comment_likes";
      const dislikeTable = "berries_service_feed_comment_dislikes";
      const alreadyLiked = reactions.likedIds.has(commentId);
      const alreadyDisliked = reactions.dislikedIds.has(commentId);

      if (reaction === "like") {
        if (alreadyLiked) {
          await supabase.from(likeTable).delete().eq("comment_id", commentId).eq("user_id", userId);
        } else {
          if (alreadyDisliked) await supabase.from(dislikeTable).delete().eq("comment_id", commentId).eq("user_id", userId);
          await supabase.from(likeTable).upsert({ comment_id: commentId, user_id: userId }, { onConflict: "comment_id,user_id" });
        }
      } else {
        if (alreadyDisliked) {
          await supabase.from(dislikeTable).delete().eq("comment_id", commentId).eq("user_id", userId);
        } else {
          if (alreadyLiked) await supabase.from(likeTable).delete().eq("comment_id", commentId).eq("user_id", userId);
          await supabase.from(dislikeTable).upsert({ comment_id: commentId, user_id: userId }, { onConflict: "comment_id,user_id" });
        }
      }

      await loadData();
    },
    [loadData, reactions.dislikedIds, reactions.likedIds]
  );

  const deleteComment = useCallback(
    async (comment: FeedComment) => {
      if (!authUserId || comment.user_id !== authUserId) return;
      Alert.alert("Delete comment", "Remove this comment?", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const { error } = await supabase
                .from("berries_service_feed_comments")
                .update({ active: false, updated_at: new Date().toISOString() })
                .eq("id", comment.id);
              if (error) throw error;
              loadData();
            } catch (error: any) {
              Alert.alert("Delete comment", error?.message || "Could not delete comment.");
            }
          },
        },
      ]);
    },
    [authUserId, loadData]
  );

  const openProviderProfile = useCallback(() => {
    if (!providerId) return;
    router.push({
      pathname: "/company-stack/berries-services/provider-review-profile" as any,
      params: { providerId, serviceType },
    });
  }, [providerId, serviceType]);

  const renderMedia = (item: FeedComment, mine: boolean) => {
    const type = String(item.media_type || "").toLowerCase();
    const url = String(item.media_url || "");
    if (!url) return null;

    if (type === "photo" || type === "image") {
      return <Image source={{ uri: url }} style={styles.commentImage} />;
    }

    const icon = type === "video" ? "video-outline" : type === "audio" ? "microphone-outline" : "file-document-outline";
    const label = type === "video" ? "Video" : type === "audio" ? "Voice note" : "Document";

    return (
      <Pressable style={[styles.mediaChip, mine && styles.mediaChipMine]} onPress={() => Linking.openURL(url)}>
        <Icon name={icon} size={17} color={mine ? "#ffffff" : BLUE} />
        <Text style={[styles.mediaChipText, mine && styles.mediaChipTextMine]}>{label}</Text>
      </Pressable>
    );
  };

  const renderComment = ({ item, depth = 0 }: { item: FeedComment; depth?: number }) => {
    const mine = !!authUserId && item.user_id === authUserId;
    const profile = item.user_id ? profilesByUser[item.user_id] : null;
    const userName = mine ? "You" : displayProfileName(profile, item.user_id);
    const avatar = displayProfileAvatar(profile);
    const liked = reactions.likedIds.has(item.id);
    const disliked = reactions.dislikedIds.has(item.id);
    const likeCount = reactions.likeCounts[item.id] ?? Number(item.likes_count || 0);
    const dislikeCount = reactions.dislikeCounts[item.id] ?? Number(item.dislikes_count || 0);
    const childReplies = repliesByParent[item.id] || [];

    return (
      <View style={[styles.commentBlock, depth > 0 && styles.replyBlock]}>
        <Pressable
          style={[styles.commentBubbleRow, mine && styles.commentBubbleRowMine]}
          onLongPress={() => deleteComment(item)}
        >
          {!mine ? (
            <Pressable
              style={styles.commentAvatar}
              onPress={() => {
                if (!item.user_id) return;
                router.push({
                  pathname: "/company-stack/berries-services/profile-preview" as any,
                  params: { userId: item.user_id },
                });
              }}
            >
              {avatar ? <Image source={{ uri: avatar }} style={styles.commentAvatarImage} /> : <Icon name="account" size={17} color="#ffffff" />}
            </Pressable>
          ) : null}

          <View style={[styles.commentBubble, mine && styles.commentBubbleMine]}>
            <Text style={[styles.commentUser, mine && styles.commentUserMine]}>{userName}</Text>

            {item.comment_text ? (
              <Text style={[styles.commentText, mine && styles.commentTextMine]}>{item.comment_text}</Text>
            ) : null}

            {item.translated_text ? (
              <Text style={[styles.translatedText, mine && styles.commentTimeMine]}>{item.translated_text}</Text>
            ) : null}

            {renderMedia(item, mine)}

            <View style={styles.commentMetaRow}>
              <Text style={[styles.commentTime, mine && styles.commentTimeMine]}>{dateText(item.created_at)}</Text>

              <Pressable style={styles.replyBtn} onPress={() => setReplyingTo(item)}>
                <Text style={[styles.replyText, mine && styles.commentTimeMine]}>Reply</Text>
              </Pressable>
            </View>

            <View style={styles.reactionRow}>
              <Pressable style={styles.reactBtn} onPress={() => toggleReaction(item.id, "like")}>
                <Icon name={liked ? "heart" : "heart-outline"} size={16} color={liked ? RED : mine ? "#dbeafe" : MUTED} />
                <Text style={[styles.reactText, mine && styles.reactTextMine]}>{likeCount}</Text>
              </Pressable>

              <Pressable style={styles.reactBtn} onPress={() => toggleReaction(item.id, "dislike")}>
                <Icon name={disliked ? "thumb-down" : "thumb-down-outline"} size={15} color={disliked ? RED : mine ? "#dbeafe" : MUTED} />
                <Text style={[styles.reactText, mine && styles.reactTextMine]}>{dislikeCount}</Text>
              </Pressable>
            </View>
          </View>

          {mine ? (
            <Pressable
              style={styles.commentAvatarMine}
              onPress={() => {
                if (!item.user_id) return;
                router.push({
                  pathname: "/company-stack/berries-services/profile-preview" as any,
                  params: { userId: item.user_id },
                });
              }}
            >
              {avatar ? <Image source={{ uri: avatar }} style={styles.commentAvatarImage} /> : <Icon name="account" size={17} color={BLUE} />}
            </Pressable>
          ) : null}
        </Pressable>

        {childReplies.map((reply) => (
          <View key={reply.id}>{renderComment({ item: reply, depth: depth + 1 })}</View>
        ))}
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading feed comments...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Icon name="chevron-left" size={22} color={DARK} />
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Comments</Text>
            <Text style={styles.subtitle}>{clean(serviceType)} discussion</Text>
          </View>

          <Pressable style={styles.headerAvatar} onPress={openProviderProfile}>
            {providerAvatar ? <Image source={{ uri: providerAvatar }} style={styles.headerAvatarImage} /> : <Icon name={serviceIcon(serviceType)} size={18} color="#ffffff" />}
          </Pressable>
        </View>

        <View style={styles.postCard}>
          <View style={styles.postTop}>
            <View style={styles.postMediaThumb}>
              {post?.thumbnail_url || post?.media_url ? (
                <Image source={{ uri: post.thumbnail_url || post.media_url || "" }} style={styles.postMediaImage} />
              ) : (
                <Icon name={serviceIcon(serviceType)} size={22} color="#ffffff" />
              )}
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.postTitle}>{post?.title || clean(serviceType)}</Text>
              <Text style={styles.postCaption} numberOfLines={2}>{post?.caption || "Berries service post."}</Text>
            </View>
          </View>

          <Pressable style={styles.providerRow} onPress={openProviderProfile}>
            <View style={styles.providerAvatar}>
              {providerAvatar ? <Image source={{ uri: providerAvatar }} style={styles.providerImage} /> : <Icon name="account" size={18} color="#ffffff" />}
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.providerName}>{providerName}</Text>
              <Text style={styles.providerMeta}>{provider?.service_area || provider?.city || "Service area"}</Text>
            </View>
          </Pressable>
        </View>

        <View style={styles.commentHeader}>
          <Text style={styles.commentCount}>{comments.length} comment(s)</Text>
          <Pressable style={styles.refreshBtn} onPress={() => { setRefreshing(true); loadData(); }}>
            <Icon name="refresh" size={15} color="#ffffff" />
          </Pressable>
        </View>

        <FlatList
          ref={(ref) => { listRef.current = ref; }}
          data={rootComments}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.commentsList}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
          renderItem={({ item }) => renderComment({ item })}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Icon name="comment-outline" size={30} color={MUTED} />
              <Text style={styles.emptyTitle}>No comments yet</Text>
              <Text style={styles.emptyText}>Start the discussion about this service post.</Text>
            </View>
          }
        />

        <View style={styles.inputWrap}>
          {replyingTo ? (
            <View style={styles.replyingBar}>
              <Text style={styles.replyingText} numberOfLines={1}>
                Replying to {displayProfileName(replyingTo.user_id ? profilesByUser[replyingTo.user_id] : null, replyingTo.user_id)}
              </Text>
              <Pressable onPress={() => setReplyingTo(null)}>
                <Icon name="close" size={17} color={MUTED} />
              </Pressable>
            </View>
          ) : null}

          {sending ? (
            <View style={styles.sendingBar}>
              <ActivityIndicator size="small" color={BLUE} />
              <Text style={styles.sendingText}>Sending comment...</Text>
            </View>
          ) : null}

          <ConversationHelper
            originalValue={messageText}
            onOriginalChange={setMessageText}
            translatedValue={translatedText}
            onTranslatedChange={setTranslatedText}
            originalPlaceholder="Write a public comment..."
            translatedPlaceholder="Translation..."
            onSendOriginal={submitComment}
            onSendTranslation={submitComment}
            onPickMedia={handlePickMedia}
            showTopControls
            disabled={sending}
          />
        </View>
      </KeyboardAvoidingView>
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
  backBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  headerAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: BLUE, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  headerAvatarImage: { width: 36, height: 36, borderRadius: 18 },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  postCard: { backgroundColor: CARD, borderBottomWidth: 1, borderBottomColor: BORDER, paddingHorizontal: 12, paddingVertical: 10 },
  postTop: { flexDirection: "row", gap: 10, alignItems: "center" },
  postMediaThumb: { width: 54, height: 54, borderRadius: 16, backgroundColor: DARK, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  postMediaImage: { width: 54, height: 54 },
  postTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  postCaption: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 3, lineHeight: 13 },
  providerRow: { marginTop: 10, backgroundColor: BG, borderWidth: 1, borderColor: BORDER, borderRadius: 17, padding: 9, flexDirection: "row", alignItems: "center", gap: 9 },
  providerAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: BLUE, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  providerImage: { width: 34, height: 34, borderRadius: 17 },
  providerName: { color: DARK, fontSize: 11, fontWeight: "900" },
  providerMeta: { color: MUTED, fontSize: 8, fontWeight: "800", marginTop: 2 },
  commentHeader: { backgroundColor: CARD, borderBottomWidth: 1, borderBottomColor: BORDER, paddingHorizontal: 14, paddingVertical: 9, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  commentCount: { color: DARK, fontSize: 12, fontWeight: "900" },
  refreshBtn: { width: 30, height: 30, borderRadius: 15, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  commentsList: { padding: 12, paddingBottom: 20 },
  commentBlock: { marginBottom: 8 },
  replyBlock: { marginLeft: 36, marginTop: 4 },
  commentBubbleRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, marginBottom: 4 },
  commentBubbleRowMine: { justifyContent: "flex-end" },
  commentAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: MUTED, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  commentAvatarMine: { width: 28, height: 28, borderRadius: 14, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  commentAvatarImage: { width: 28, height: 28, borderRadius: 14 },
  commentBubble: { maxWidth: "78%", backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 9 },
  commentBubbleMine: { backgroundColor: BLUE, borderColor: BLUE },
  commentUser: { color: DARK, fontSize: 9, fontWeight: "900", marginBottom: 3 },
  commentUserMine: { color: "#dbeafe" },
  commentText: { color: DARK, fontSize: 12, fontWeight: "800", lineHeight: 17 },
  commentTextMine: { color: "#ffffff" },
  translatedText: { color: MUTED, fontSize: 10, fontWeight: "800", lineHeight: 15, marginTop: 4, fontStyle: "italic" },
  commentTime: { color: MUTED, fontSize: 8, fontWeight: "800" },
  commentTimeMine: { color: "#dbeafe" },
  commentMetaRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 6 },
  replyBtn: { paddingVertical: 2 },
  replyText: { color: BLUE, fontSize: 8, fontWeight: "900" },
  reactionRow: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 7 },
  reactBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  reactText: { color: MUTED, fontSize: 9, fontWeight: "900" },
  reactTextMine: { color: "#dbeafe" },
  commentImage: { width: 170, height: 150, borderRadius: 14, marginTop: 8, backgroundColor: "#e5e7eb" },
  mediaChip: { marginTop: 8, borderWidth: 1, borderColor: BORDER, backgroundColor: "#eff6ff", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 6 },
  mediaChipMine: { backgroundColor: "rgba(255,255,255,0.14)", borderColor: "rgba(255,255,255,0.28)" },
  mediaChipText: { color: BLUE, fontSize: 10, fontWeight: "900" },
  mediaChipTextMine: { color: "#ffffff" },
  emptyBox: { alignItems: "center", paddingVertical: 50 },
  emptyTitle: { color: DARK, fontSize: 14, fontWeight: "900", marginTop: 8 },
  emptyText: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 4, textAlign: "center" },
  inputWrap: { backgroundColor: CARD, borderTopWidth: 1, borderTopColor: BORDER, paddingHorizontal: 8, paddingTop: 6, paddingBottom: Platform.OS === "ios" ? 6 : 8 },
  replyingBar: { backgroundColor: "#eff6ff", borderWidth: 1, borderColor: "#bfdbfe", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 7, marginBottom: 6, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  replyingText: { flex: 1, color: BLUE, fontSize: 10, fontWeight: "900" },
  sendingBar: { alignSelf: "center", flexDirection: "row", gap: 6, alignItems: "center", backgroundColor: "#eff6ff", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, marginBottom: 5 },
  sendingText: { color: BLUE, fontSize: 9, fontWeight: "900" },
});
