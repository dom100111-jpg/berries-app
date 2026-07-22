// app/company-stack/berries-services/feed.tsx
// BERRIES SERVICES FEED
// TikTok-style public service feed. Accessible from the Feed tab on the home screen.
// Customers can scroll posts, like, comment, share, DM provider, view reviews,
// request service, and open service categories
import * as FileSystem from "expo-file-system/legacy";
import * as Clipboard from "expo-clipboard";
import { decode } from "base64-arraybuffer";

import { MaterialCommunityIcons } from "@expo/vector-icons";

const Icon = MaterialCommunityIcons as any;

import { router } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { createAudioPlayer } from "expo-audio";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  ViewToken,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";
import ConversationHelper, {
  PickedMedia,
} from "../../../src/components/ConversationHelper";

const { height, width } = Dimensions.get("window");

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || "";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#020617";
const BORDER = "rgba(255,255,255,0.18)";
const DUSTY_GREEN = "#dceee5";
const DUSTY_GREEN_DARK = "#315f49";
const DUSTY_AVATAR = "#8aa39b";

type ServicePreviewItem = {
  key: string;
  title: string;
  icon: string;
  path: string;
  color: string;
  description: string;
};

function servicePreviewCards(): ServicePreviewItem[] {
  return [
    {
      key: 'plumbing',
      title: 'Plumbing',
      icon: 'pipe-wrench',
      path: '/company-stack/berries-services/plumbing',
      color: '#0f67ff',
      description: 'Request a plumber for leaks, clogs, burst pipes, and more. Track progress and chat directly with your plumber.',
    },
    {
      key: 'private-teacher',
      title: 'Private Teacher',
      icon: 'account-school-outline',
      path: '/company-stack/berries-services/private-teacher',
      color: '#7c3aed',
      description: 'Find expert teachers for math, music, languages, exam prep. Book online or in person.',
    },
    {
      key: 'ride',
      title: 'Ride',
      icon: 'car-outline',
      path: '/company-stack/berries-services/ride',
      color: '#16a34a',
      description: 'Request a ride, track your driver, and pay seamlessly.',
    },
    {
      key: 'cleaning',
      title: 'Cleaning',
      icon: 'broom',
      path: '/company-stack/berries-services/cleaning',
      color: '#f59e0b',
      description: 'Book cleaning services for your home or office.',
    },
    {
      key: 'electrician',
      title: 'Electrician',
      icon: 'lightning-bolt-outline',
      path: '/company-stack/berries-services/electrician',
      color: '#8b5cf6',
      description: 'Get help with wiring, outlets, circuit breakers, and electrical repairs.',
    },
    {
      key: 'delivery',
      title: 'Delivery',
      icon: 'package-variant-closed',
      path: '/company-stack/berries-services/delivery',
      color: '#0f67ff',
      description: 'Send packages, food, documents with real-time tracking.',
    },
  ];
}

type ServiceItem = {
  title: string;
  key: string;
  icon: string;
  path: string;
};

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
  poster_name?: string | null;
  poster_avatar_url?: string | null;
  media_mime_type?: string | null;
  storage_path?: string | null;
  user_id?: string | null;
  media_items?: FeedPostMedia[];
  likes_count?: number | null;
  comments_count?: number | null;
  shares_count?: number | null;
  saves_count?: number | null;
  active?: boolean | null;
  created_at?: string | null;
};

type FeedPostMedia = {
  id?: string;
  post_id?: string | null;
  media_url?: string | null;
  media_type?: string | null;
  mime_type?: string | null;
  thumbnail_url?: string | null;
  storage_path?: string | null;
  sort_order?: number | null;
};

type ProviderRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  profile_name?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
  driver_verification_id?: string | null;
  service_area?: string | null;
  country?: string | null;
  country_code?: string | null;
  city?: string | null;
};

type RatingSummary = {
  provider_id: string;
  total_reviews?: number | null;
  average_rating?: number | null;
};

type FeedComment = {
  id: string;
  post_id?: string | null;
  user_id?: string | null;
  parent_comment_id?: string | null;
  comment_text?: string | null;
  media_url?: string | null;
  media_type?: string | null;
  like_count?: number | null;
  dislike_count?: number | null;
  active?: boolean | null;
  created_at?: string | null;
};

type PreviewMedia = {
  type: "image" | "video";
  url: string;
};

type PublicProfile = {
  id?: string | null;
  user_id?: string | null;
  full_name?: string | null;
  username?: string | null;
  display_name?: string | null;
  name?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
  email?: string | null;
  bio?: string | null;
  city?: string | null;
  country?: string | null;
  country_code?: string | null;
  service_area?: string | null;
};

type ViewerScope = {
  city: string | null;
  countryCode: string | null;
};


const SERVICES: ServiceItem[] = [
  { title: "All Services", key: "all", icon: "view-grid-outline", path: "/company-stack/berries-services" },
  { title: "Ride", key: "ride", icon: "car-outline", path: "/company-stack/berries-services/ride" },
  { title: "Delivery", key: "delivery", icon: "package-variant-closed", path: "/company-stack/berries-services/delivery" },
  { title: "Towing", key: "towing", icon: "tow-truck", path: "/company-stack/berries-services/towing" },
  { title: "Ambulance", key: "ambulance", icon: "ambulance", path: "/company-stack/berries-services/ambulance" },
  { title: "Logistics", key: "logistics", icon: "warehouse", path: "/company-stack/berries-services/logistics" },
  { title: "Bus", key: "bus", icon: "bus", path: "/company-stack/berries-services/bus" },
  { title: "Truck", key: "truck", icon: "truck-outline", path: "/company-stack/berries-services/truck" },
  { title: "Motorcycle", key: "motorcycle", icon: "motorbike", path: "/company-stack/berries-services/motorcycle" },
  { title: "Electrician", key: "electrician", icon: "lightning-bolt-outline", path: "/company-stack/berries-services/electrician" },
  { title: "Plumbing", key: "plumbing", icon: "pipe-wrench", path: "/company-stack/berries-services/plumbing" },
  { title: "Cleaning", key: "cleaning", icon: "broom", path: "/company-stack/berries-services/cleaning" },
  { title: "Mechanic", key: "mechanic", icon: "wrench-outline", path: "/company-stack/berries-services/mechanic" },
  { title: "Gardening", key: "gardening", icon: "flower-outline", path: "/company-stack/berries-services/gardening" },
  { title: "Education", key: "education", icon: "school-outline", path: "/company-stack/berries-services/education" },
  { title: "Teacher", key: "private-teacher", icon: "account-school-outline", path: "/company-stack/berries-services/private-teacher" },
  { title: "Nursing", key: "nursing", icon: "stethoscope", path: "/company-stack/berries-services/nursing" },
  { title: "Babysitting", key: "babysitting", icon: "baby-face-outline", path: "/company-stack/berries-services/babysitting" },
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

function cleanScope(value?: string | null) {
  return String(value || "").trim().toLowerCase();
}

function countryScope(value?: string | null) {
  return String(value || "").trim().toUpperCase();
}

function postMatchesViewerScope(post: FeedPost, viewerScope: ViewerScope) {
  const service = cleanScope(post.service_type);
  if (!service || service === "general") return true;
  if (!viewerScope.city && !viewerScope.countryCode) return true;

  const postCountry = countryScope(post.country_code);
  const viewerCountry = countryScope(viewerScope.countryCode);
  if (postCountry && viewerCountry && postCountry !== viewerCountry) return false;

  const postCity = cleanScope(post.city);
  const viewerCity = cleanScope(viewerScope.city);
  if (postCity && viewerCity && postCity !== viewerCity) return false;

  return true;
}

function shortCount(value: any) {
  const num = n(value);
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return `${num}`;
}


function timeAgo(value?: string | null) {
  if (!value) return "";

  const then = new Date(value).getTime();
  if (!Number.isFinite(then)) return "";

  const diff = Math.max(0, Date.now() - then);
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);

  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (hours < 24) return `${hours}h`;
  if (days < 7) return `${days}d`;

  return new Date(value).toLocaleDateString();
}

function serviceIcon(service?: string | null) {
  const safe = String(service || "").toLowerCase();
  return SERVICES.find((item) => item.key === safe)?.icon || "briefcase-check-outline";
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


function cleanStoragePath(path?: string | null) {
  const value = String(path || "").trim();
  if (!value) return "";
  if (value.startsWith("http://") || value.startsWith("https://") || value.startsWith("file://")) return value;
  return value.replace(/^\/+/, "").replace(/^transport-verifications\//, "");
}

function shortId(value?: string | null) {
  if (!value) return "User";

  const text = String(value);

  if (text.length <= 8) return text;

  return `${text.slice(0, 8)}...`;
}

function profileName(profile?: PublicProfile | null, fallback?: string | null) {
  return (
    profile?.display_name ||
    profile?.full_name ||
    profile?.username ||
    profile?.name ||
    (profile?.email ? String(profile.email).split("@")[0] : "") ||
    "Berries user"
  );
}

function profileAvatar(profile?: PublicProfile | null) {
  const raw =
    profile?.avatar_url ||
    profile?.profile_image_url ||
    profile?.photo_url ||
    "";

  const value = String(raw || "").trim();

  if (!value) return "";

  if (
    value.startsWith("http://") ||
    value.startsWith("https://") ||
    value.startsWith("file://") ||
    value.startsWith("data:")
  ) {
    return value;
  }

  const cleanPath = value
    .replace(/^\/+/, "")
    .replace(/^avatars\//, "");

  const { data } = supabase.storage
    .from("avatars")
    .getPublicUrl(cleanPath);

  return data?.publicUrl || "";
}

async function signedVerificationImage(path?: string | null) {
  const cleanPath = cleanStoragePath(path);
  if (!cleanPath) return "";
  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://") || cleanPath.startsWith("file://")) return cleanPath;

  const { data, error } = await supabase.storage
    .from("transport-verifications")
    .createSignedUrl(cleanPath, 60 * 30);

  if (error || !data?.signedUrl) return "";
  return data.signedUrl;
}

async function cacheProfileImage(uri?: string | null, key?: string | null) {
  const source = await signedVerificationImage(uri);
  if (!source) return "";
  if (source.startsWith("file://")) return source;

  try {
    const safeKey = String(key || source).replace(/[^a-zA-Z0-9]/g, "_").slice(0, 90);
    const localUri = `${FileSystem.cacheDirectory}berries_profile_${safeKey}.jpg`;
    const info = await FileSystem.getInfoAsync(localUri);
    if (info.exists) return localUri;

    const downloaded = await FileSystem.downloadAsync(source, localUri);

    // Keep the same Expo legacy + Base64 + ArrayBuffer flow used in the project.
    // This validates that the cached file is readable for protected profile images.
    const base64 = await FileSystem.readAsStringAsync(downloaded.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const buffer = decode(base64);
    void buffer;

    return downloaded.uri;
  } catch {
    return source;
  }
}

async function getVerificationSelfie(driverVerificationId?: string | null, key?: string | null) {
  if (!driverVerificationId) return "";

  const { data, error } = await supabase
    .from("transport_driver_verifications")
    .select("id,selfie_url")
    .eq("id", driverVerificationId)
    .maybeSingle();

  if (error || !data?.selfie_url) return "";
  return cacheProfileImage(data.selfie_url, key || driverVerificationId);
}


export default function BerriesServicesHome() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [providers, setProviders] = useState<Record<string, ProviderRow>>({});
  const [ratings, setRatings] = useState<Record<string, RatingSummary>>({});
  const [likedPostIds, setLikedPostIds] = useState<Record<string, boolean>>({});

  const [selectedService, setSelectedService] = useState("all");
  const [menuOpen, setMenuOpen] = useState(false);
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [commentPost, setCommentPost] = useState<FeedPost | null>(null);
  const [commentText, setCommentText] = useState("");
  const [translatedCommentText, setTranslatedCommentText] = useState("");
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [commentRows, setCommentRows] = useState<FeedComment[]>([]);
  const [commentProfiles, setCommentProfiles] = useState<Record<string, PublicProfile>>({});
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [viewerScope, setViewerScope] = useState<ViewerScope>({ city: null, countryCode: null });
  const [loadingComments, setLoadingComments] = useState(false);
  const [sendingComment, setSendingComment] = useState(false);
  const [replyingToComment, setReplyingToComment] = useState<FeedComment | null>(null);
  const [expandedReplyIds, setExpandedReplyIds] = useState<Record<string, boolean>>({});
  const [likedCommentIds, setLikedCommentIds] = useState<Record<string, boolean>>({});
  const [dislikedCommentIds, setDislikedCommentIds] = useState<Record<string, boolean>>({});
  const [previewMedia, setPreviewMedia] = useState<PreviewMedia | null>(null);
  const [translatedComments, setTranslatedComments] = useState<Record<string, string>>({});
  const [translatingCommentIds, setTranslatingCommentIds] = useState<Record<string, boolean>>({});
  const [commentTargetLang, setCommentTargetLang] = useState("en");
  const [controlsVisible, setControlsVisible] = useState(true);
  const [interestServices, setInterestServices] = useState<Record<string, number>>({});

  const addEmojiToComment = useCallback((emoji: string) => {
    setCommentText((prev) => `${prev || ""}${emoji}`);
    setEmojiPickerOpen(false);
  }, []);

  const copyCommentText = useCallback(async (comment: FeedComment) => {
    const value = String(comment?.comment_text || "").trim();
    if (!value) return;

    try {
      await Clipboard.setStringAsync(value);
      Alert.alert("Copied", "Comment copied.");
    } catch {
      Alert.alert("Copy", "Could not copy this comment.");
    }
  }, []);

  const onLongPressCommentMedia = useCallback((comment: FeedComment) => {
    if (!comment?.media_url) return;

    Alert.alert("Media", "Open or save this media.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Open",
        onPress: () => Linking.openURL(String(comment.media_url || "")),
      },
      {
        text: "Copy link",
        onPress: async () => {
          try {
            await Clipboard.setStringAsync(String(comment.media_url || ""));
            Alert.alert("Copied", "Media link copied.");
          } catch {
            Alert.alert("Copy", "Could not copy media link.");
          }
        },
      },
    ]);
  }, []);


  const lastScreenTapAt = useRef<number>(0);
  const feedShuffleSeed = useRef<number>(Date.now()).current;
  const currentPostStartedAt = useRef<number>(Date.now());
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 45 }).current;

  useEffect(() => {
    let mounted = true;

    supabase.auth.getUser().then(async ({ data }) => {
      const userId = data.user?.id || null;
      if (mounted) setCurrentUserId(userId);
      if (!userId) return;

      const candidates = await Promise.allSettled([
        supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
        supabase.from("berries_public_profiles_view").select("*").eq("user_id", userId).maybeSingle(),
        supabase.from("berries_public_profile_preview").select("*").eq("user_id", userId).maybeSingle(),
      ]);

      for (const result of candidates) {
        if (result.status !== "fulfilled") continue;
        const row = (result.value as any)?.data;
        if (!row) continue;
        const city = row.city || row.service_area || null;
        const countryCode = row.country_code || row.iso_country_code || row.country || null;
        if (city || countryCode) {
          if (mounted) setViewerScope({ city, countryCode });
          break;
        }
      }
    });

    return () => {
      mounted = false;
    };
  }, []);

  const handleScreenTap = useCallback(() => {
    const now = Date.now();

    if (now - lastScreenTapAt.current < 320) {
      setControlsVisible(true);
      lastScreenTapAt.current = 0;
      return;
    }

    lastScreenTapAt.current = now;
    setControlsVisible(false);
  }, []);

  const pseudoRandomForPost = useCallback(
    (id?: string | null) => {
      const source = `${feedShuffleSeed}-${id || "post"}`;
      let hash = 0;
      for (let i = 0; i < source.length; i += 1) {
        hash = (hash * 31 + source.charCodeAt(i)) % 9973;
      }
      return hash / 9973;
    },
    [feedShuffleSeed]
  );

  const openPreviewMedia = useCallback((type: "image" | "video", url?: string | null) => {
    const safeUrl = String(url || "").trim();
    if (!safeUrl) return;
    setPreviewMedia({ type, url: safeUrl });
  }, []);

  const loadFeed = useCallback(async () => {
    try {
      const { data: feedData, error: feedError } = await supabase
        .from("berries_service_feed_posts")
        .select("*")
        .eq("active", true)
        .order("created_at", { ascending: false })
        .limit(200);

      if (feedError) throw feedError;

      let rows = (feedData || []) as FeedPost[];
      const postIds = rows.map((item) => item.id).filter(Boolean);

      if (postIds.length) {
        const { data: mediaRows } = await supabase
          .from("berries_service_feed_post_media")
          .select("*")
          .in("post_id", postIds)
          .order("sort_order", { ascending: true });

        const mediaMap: Record<string, FeedPostMedia[]> = {};
        ((mediaRows || []) as FeedPostMedia[]).forEach((media) => {
          const postId = String(media.post_id || "");
          if (!postId) return;
          if (!mediaMap[postId]) mediaMap[postId] = [];
          mediaMap[postId].push(media);
        });

        rows = rows.map((post) => ({ ...post, media_items: mediaMap[post.id] || [] }));
      }

      // Likes are counted from the real likes table.
      // Heart color is per current user; count is public for everyone.
      if (postIds.length) {
        const { data: allLikes, error: allLikesError } = await supabase
          .from("berries_service_feed_likes")
          .select("post_id")
          .in("post_id", postIds);

        if (allLikesError) throw allLikesError;

        const countMap: Record<string, number> = {};
        ((allLikes || []) as any[]).forEach((like) => {
          const postId = String(like.post_id || "");
          if (!postId) return;
          countMap[postId] = (countMap[postId] || 0) + 1;
        });

        rows = rows.map((post) => ({
          ...post,
          likes_count: countMap[post.id] || 0,
        }));
      }

      const { data: authLikeData } = await supabase.auth.getUser();
      const currentUserId = authLikeData.user?.id;
      if (currentUserId && postIds.length) {
        const { data: myLikes, error: myLikesError } = await supabase
          .from("berries_service_feed_likes")
          .select("post_id")
          .eq("user_id", currentUserId)
          .in("post_id", postIds);

        if (myLikesError) throw myLikesError;

        const likedMap: Record<string, boolean> = {};
        ((myLikes || []) as any[]).forEach((like) => {
          if (like.post_id) likedMap[String(like.post_id)] = true;
        });
        setLikedPostIds(likedMap);
      } else {
        setLikedPostIds({});
      }

      setPosts(rows);

      const providerIds = Array.from(
        new Set(rows.map((item) => item.provider_id).filter(Boolean))
      ) as string[];

      if (providerIds.length) {
        const [rideProviders, serviceProviders, ratingResult] = await Promise.all([
          supabase
            .from("transport_provider_profiles")
            .select("*")
            .in("id", providerIds),

          supabase
            .from("berries_service_providers")
            .select("*")
            .in("id", providerIds),

          supabase
            .from("berries_provider_rating_summary")
            .select("*")
            .in("provider_id", providerIds),
        ]);

        const providerMap: Record<string, ProviderRow> = {};
        const providerRows: ProviderRow[] = [];

        if (!rideProviders.error) {
          ((rideProviders.data || []) as ProviderRow[]).forEach((provider) => {
            providerRows.push(provider);
            providerMap[provider.id] = provider;
          });
        }

        if (!serviceProviders.error) {
          ((serviceProviders.data || []) as ProviderRow[]).forEach((provider) => {
            providerRows.push(provider);
            providerMap[provider.id] = provider;
          });
        }

        const linkedUserIds = Array.from(
          new Set(providerRows.map((provider) => provider.user_id).filter(Boolean))
        ) as string[];
        const linkedEmails = Array.from(
          new Set(providerRows.map((provider) => provider.email).filter(Boolean))
        ) as string[];

        if (linkedUserIds.length) {
          const { data: linkedProfiles } = await supabase
            .from("profiles")
            .select("id,user_id,full_name,username,avatar_url,email,phone,city,country")
            .in("user_id", linkedUserIds);

          ((linkedProfiles || []) as any[]).forEach((profile) => {
            providerRows.forEach((provider) => {
              if (provider.user_id && provider.user_id === profile.user_id) {
                providerMap[provider.id] = {
                  ...providerMap[provider.id],
                  avatar_url: providerMap[provider.id]?.avatar_url || profile.avatar_url || null,
                  full_name: providerMap[provider.id]?.full_name || profile.full_name || profile.username || null,
                  phone: providerMap[provider.id]?.phone || profile.phone || null,
                  email: providerMap[provider.id]?.email || profile.email || null,
                  city: providerMap[provider.id]?.city || profile.city || null,
                  country: providerMap[provider.id]?.country || profile.country || null,
                };
              }
            });
          });
        }

        if (linkedEmails.length) {
          const { data: linkedProfilesByEmail } = await supabase
            .from("profiles")
            .select("id,user_id,full_name,username,avatar_url,email,phone,city,country")
            .in("email", linkedEmails);

          ((linkedProfilesByEmail || []) as any[]).forEach((profile) => {
            providerRows.forEach((provider) => {
              if (provider.email && provider.email === profile.email) {
                providerMap[provider.id] = {
                  ...providerMap[provider.id],
                  avatar_url: providerMap[provider.id]?.avatar_url || profile.avatar_url || null,
                  full_name: providerMap[provider.id]?.full_name || profile.full_name || profile.username || null,
                  phone: providerMap[provider.id]?.phone || profile.phone || null,
                  city: providerMap[provider.id]?.city || profile.city || null,
                  country: providerMap[provider.id]?.country || profile.country || null,
                };
              }
            });
          });
        }

        const verificationProviderRows = providerRows.filter((provider) => provider.driver_verification_id);
        for (const provider of verificationProviderRows) {
          const selfie = await getVerificationSelfie(provider.driver_verification_id, provider.id);
          if (selfie) {
            providerMap[provider.id] = {
              ...providerMap[provider.id],
              avatar_url: providerMap[provider.id]?.avatar_url || selfie,
            };
          }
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
      Alert.alert("Berries Services", error?.message || "Could not load services feed.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const trackInterest = useCallback(async (post: FeedPost | undefined, seconds: number) => {
    try {
      if (!post?.id || seconds < 2) return;

      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) return;

      // Optional algorithm table. If it is not created yet, this safely does nothing.
      await supabase.from("berries_service_feed_views").insert({
        post_id: post.id,
        user_id: userId,
        service_type: post.service_type || null,
        provider_id: post.provider_id || null,
        watch_seconds: seconds,
      });

      if (seconds >= 60 && post.service_type) {
        const key = String(post.service_type).toLowerCase();
        setInterestServices((current) => ({
          ...current,
          [key]: (current[key] || 0) + 1,
        }));
      }
    } catch {}
  }, []);

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const newPost = viewableItems?.[0]?.item as FeedPost | undefined;

      const oldPost = posts.find((item) => item.id === activePostId);
      const spentSeconds = Math.round((Date.now() - currentPostStartedAt.current) / 1000);
      trackInterest(oldPost, spentSeconds);

      if (newPost?.id) {
        setActivePostId(newPost.id);
        currentPostStartedAt.current = Date.now();
      }
    }
  ).current;

  const filteredPosts = useMemo(() => {
    const base =
      selectedService === "all"
        ? posts
        : posts.filter((post) => String(post.service_type || "").toLowerCase() === selectedService);
    const scopedBase = base.filter((post) => postMatchesViewerScope(post, viewerScope));

    // Small local ranking: rating + engagement. Later this can use berries_service_feed_views.
    return [...scopedBase].sort((a, b) => {
      const ar = ratings[String(a.provider_id || "")]?.average_rating || 0;
      const br = ratings[String(b.provider_id || "")]?.average_rating || 0;
      const ae = n(a.likes_count) + n(a.comments_count) * 2 + n(a.shares_count) * 3;
      const be = n(b.likes_count) + n(b.comments_count) * 2 + n(b.shares_count) * 3;
      const ai = interestServices[String(a.service_type || "").toLowerCase()] || 0;
      const bi = interestServices[String(b.service_type || "").toLowerCase()] || 0;
      const aRand = pseudoRandomForPost(a.id) * 40;
      const bRand = pseudoRandomForPost(b.id) * 40;
      return br * 100 + be + bi * 45 + bRand - (ar * 100 + ae + ai * 45 + aRand);
    });
  }, [posts, ratings, selectedService, interestServices, pseudoRandomForPost, viewerScope]);

  const selectedLabel = useMemo(() => {
    return SERVICES.find((item) => item.key === selectedService)?.title || "All Services";
  }, [selectedService]);

  const likePost = useCallback(async (post: FeedPost) => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        Alert.alert("Login required", "Please login to like this post.");
        return;
      }

      const alreadyLiked = !!likedPostIds[post.id];
      const nextLiked = !alreadyLiked;

      // Optimistic UI: red heart changes immediately for this account only.
      setLikedPostIds((current) => ({ ...current, [post.id]: nextLiked }));
      setPosts((current) =>
        current.map((item) =>
          item.id === post.id
            ? { ...item, likes_count: Math.max(0, n(item.likes_count) + (nextLiked ? 1 : -1)) }
            : item
        )
      );

      if (alreadyLiked) {
        const { error } = await supabase
          .from("berries_service_feed_likes")
          .delete()
          .eq("post_id", post.id)
          .eq("user_id", user.id);

        if (error) throw error;
      } else {
        const { error } = await supabase.from("berries_service_feed_likes").upsert(
          { post_id: post.id, user_id: user.id },
          { onConflict: "post_id,user_id" }
        );

        if (error) throw error;
      }

      // Truth check: count the real rows for this post after insert/delete.
      const { count, error: countError } = await supabase
        .from("berries_service_feed_likes")
        .select("id", { count: "exact", head: true })
        .eq("post_id", post.id);

      if (countError) throw countError;

      setPosts((current) =>
        current.map((item) =>
          item.id === post.id ? { ...item, likes_count: count || 0 } : item
        )
      );
    } catch (error: any) {
      // If backend rejects the action, reload truth from Supabase.
      loadFeed();
      Alert.alert("Like", error?.message || "Could not update like.");
    }
  }, [likedPostIds, loadFeed]);

  const savePost = useCallback(async (post: FeedPost) => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        Alert.alert("Login required", "Please login to save this post.");
        return;
      }

      const { error } = await supabase.from("berries_service_feed_saves").upsert(
        { post_id: post.id, user_id: user.id },
        { onConflict: "post_id,user_id" }
      );

      if (error) throw error;

      setPosts((current) =>
        current.map((item) =>
          item.id === post.id ? { ...item, saves_count: n(item.saves_count) + 1 } : item
        )
      );
    } catch (error: any) {
      Alert.alert("Save", error?.message || "Could not save post.");
    }
  }, []);

  const sharePost = useCallback(async (post: FeedPost) => {
    try {
      await Share.share({
        message: `${post.title || "Berries Service"}\n${post.caption || ""}`,
      });

      await supabase.rpc("berries_increment_feed_count", {
        p_post_id: post.id,
        p_column: "shares_count",
      });

      const { data: authData } = await supabase.auth.getUser();

      await supabase.from("berries_service_feed_shares").insert({
        post_id: post.id,
        user_id: authData.user?.id || null,
        share_type: "native",
      });

      loadFeed();
    } catch {}
  }, [loadFeed]);


  const loadPostComments = useCallback(async (postId: string) => {
    try {
      setLoadingComments(true);

      const { data, error } = await supabase
        .from("berries_service_feed_comments")
        .select("id,post_id,user_id,parent_comment_id,comment_text,media_url,media_type,like_count,dislike_count,active,created_at")
        .eq("post_id", postId)
        .eq("active", true)
        .order("created_at", { ascending: true })
        .limit(160);

      if (error) throw error;

      const rows = ((data || []) as FeedComment[]);
      setCommentRows(rows);

      const { data: authNow } = await supabase.auth.getUser();
      const uidNow = authNow.user?.id || currentUserId;

      if (uidNow && rows.length) {
        const commentIds = rows.map((comment) => comment.id).filter(Boolean);

        const { data: reactionData } = await supabase
          .from("berries_service_feed_comment_reactions")
          .select("comment_id,reaction_type")
          .eq("user_id", uidNow)
          .in("comment_id", commentIds);

        const liked: Record<string, boolean> = {};
        const disliked: Record<string, boolean> = {};

        ((reactionData || []) as any[]).forEach((reaction) => {
          if (reaction.reaction_type === "like") liked[String(reaction.comment_id)] = true;
          if (reaction.reaction_type === "dislike") disliked[String(reaction.comment_id)] = true;
        });

        setLikedCommentIds(liked);
        setDislikedCommentIds(disliked);
      } else {
        setLikedCommentIds({});
        setDislikedCommentIds({});
      }

      const userIds = Array.from(
        new Set(rows.map((comment) => comment.user_id).filter(Boolean))
      ) as string[];

      if (!userIds.length) {
        setCommentProfiles({});
        return;
      }

      const profileMap: Record<string, PublicProfile> = {};

      const addProfile = async (profile: PublicProfile) => {
        const keys = [profile.user_id, profile.id]
          .map((value) => String(value || "").trim())
          .filter(Boolean);

        let fixedAvatar =
          profile.avatar_url ||
          profile.profile_image_url ||
          profile.photo_url ||
          "";

        if (fixedAvatar) {
          const cached = await cacheProfileImage(fixedAvatar, keys[0] || profile.email || fixedAvatar);
          if (cached) fixedAvatar = cached;
        }

        const fixedProfile = { ...profile, avatar_url: fixedAvatar };

        keys.forEach((key) => {
          if (!profileMap[key]) profileMap[key] = fixedProfile;
        });
      };

      const queries = await Promise.allSettled([
        supabase.from("profiles").select("*").in("user_id", userIds),
        supabase.from("profiles").select("*").in("id", userIds),
        supabase.from("berries_public_profile_preview").select("*").in("user_id", userIds),
        supabase.from("berries_public_profile_preview").select("*").in("id", userIds),
        supabase.from("transport_provider_profiles").select("*").in("user_id", userIds),
        supabase.from("berries_service_providers").select("*").in("user_id", userIds),
      ]);

      for (const result of queries) {
        if (result.status !== "fulfilled") continue;
        const response: any = result.value;
        if (response?.error) continue;

        for (const profile of ((response?.data || []) as PublicProfile[])) {
          await addProfile(profile);
        }
      }

      setCommentProfiles(profileMap);
    } catch {
      setCommentRows([]);
      setCommentProfiles({});
    } finally {
      setLoadingComments(false);
    }
  }, [currentUserId]);

  const uploadCommentMedia = useCallback(
    async (postId: string, media: PickedMedia) => {
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;
      if (!uid) throw new Error("Login required.");

      const ext =
        media.name?.split(".").pop()?.toLowerCase() ||
        (media.kind === "photo"
          ? "jpg"
          : media.kind === "video"
            ? "mp4"
            : media.kind === "audio"
              ? "m4a"
              : "bin");

      const storagePath = `${postId}/${uid}/${Date.now()}.${ext}`;

      const base64 = await FileSystem.readAsStringAsync(media.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const { error: uploadError } = await supabase.storage
        .from("berries-feed-comments")
        .upload(storagePath, decode(base64), {
          contentType: media.mimeType || "application/octet-stream",
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data: signedData } = await supabase.storage
        .from("berries-feed-comments")
        .createSignedUrl(storagePath, 60 * 60 * 24 * 30);

      return signedData?.signedUrl || storagePath;
    },
    []
  );

  const submitInlineComment = useCallback(
    async (textValue?: string, media?: PickedMedia) => {
      try {
        if (!commentPost?.id) return;

        const safeText = String(textValue ?? commentText).trim();

        if (!safeText && !media) return;

        setSendingComment(true);

        const { data: authData } = await supabase.auth.getUser();
        const user = authData.user;

        if (!user) {
          Alert.alert("Login required", "Please login to comment.");
          return;
        }

        let mediaUrl = "";
        let mediaType = "";

        if (media) {
          mediaUrl = await uploadCommentMedia(commentPost.id, media);
          mediaType = media.kind;
        }

        const { error } = await supabase.from("berries_service_feed_comments").insert({
          post_id: commentPost.id,
          user_id: user.id,
          comment_text: safeText || "",
          media_url: mediaUrl || null,
          media_type: mediaType || null,
          parent_comment_id: replyingToComment?.id || null,
          active: true,
        });

        if (error) throw error;

        setPosts((current) =>
          current.map((post) =>
            post.id === commentPost.id
              ? { ...post, comments_count: n(post.comments_count) + 1 }
              : post
          )
        );

        setCommentText("");
        setTranslatedCommentText("");
        setReplyingToComment(null);
        await loadPostComments(commentPost.id);
      } catch (error: any) {
        Alert.alert("Comment", error?.message || "Could not send comment.");
      } finally {
        setSendingComment(false);
      }
    },
    [commentPost, commentText, replyingToComment, loadPostComments, uploadCommentMedia]
  );

  const toggleCommentTranslation = useCallback(async (comment: FeedComment) => {
    const commentId = String(comment?.id || "");
    const sourceText = String(comment?.comment_text || "").trim();

    if (!commentId || !sourceText) return;

    if (translatedComments[commentId]) {
      setTranslatedComments((prev) => {
        const next = { ...prev };
        delete next[commentId];
        return next;
      });
      return;
    }

    try {
      setTranslatingCommentIds((prev) => ({ ...prev, [commentId]: true }));

      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;

      const response = await fetch(`${SUPABASE_URL}/functions/v1/translate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_ANON_KEY,
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({
          text: sourceText,
          to: commentTargetLang || "en",
        }),
      });

      const rawText = await response.text();
      let parsed: any = null;

      try {
        parsed = rawText ? JSON.parse(rawText) : null;
      } catch {
        parsed = null;
      }

      if (!response.ok) {
        throw new Error(parsed?.error || `Translate failed (${response.status})`);
      }

      const output = String(parsed?.translated || "").trim();
      if (!output) throw new Error("No translation returned.");

      setTranslatedComments((prev) => ({ ...prev, [commentId]: output }));
    } catch (error: any) {
      Alert.alert("Translate", error?.message || "Could not translate this comment.");
    } finally {
      setTranslatingCommentIds((prev) => {
        const next = { ...prev };
        delete next[commentId];
        return next;
      });
    }
  }, [commentTargetLang, translatedComments]);

  const toggleCommentReaction = useCallback(
    async (comment: FeedComment, reactionType: "like" | "dislike") => {
      try {
        const { data: authData } = await supabase.auth.getUser();
        const user = authData.user;

        if (!user) {
          Alert.alert("Login required", "Please login to react to comments.");
          return;
        }

        const commentId = comment.id;
        const alreadyLiked = !!likedCommentIds[commentId];
        const alreadyDisliked = !!dislikedCommentIds[commentId];
        const isRemoving = reactionType === "like" ? alreadyLiked : alreadyDisliked;

        setCommentRows((current) =>
          current.map((item) => {
            if (item.id !== commentId) return item;

            let likeCount = n(item.like_count);
            let dislikeCount = n(item.dislike_count);

            if (reactionType === "like") {
              if (alreadyLiked) likeCount = Math.max(0, likeCount - 1);
              else {
                likeCount += 1;
                if (alreadyDisliked) dislikeCount = Math.max(0, dislikeCount - 1);
              }
            } else {
              if (alreadyDisliked) dislikeCount = Math.max(0, dislikeCount - 1);
              else {
                dislikeCount += 1;
                if (alreadyLiked) likeCount = Math.max(0, likeCount - 1);
              }
            }

            return { ...item, like_count: likeCount, dislike_count: dislikeCount };
          })
        );

        if (reactionType === "like") {
          setLikedCommentIds((current) => ({ ...current, [commentId]: !alreadyLiked }));
          setDislikedCommentIds((current) => {
            const next = { ...current };
            delete next[commentId];
            return next;
          });
        } else {
          setDislikedCommentIds((current) => ({ ...current, [commentId]: !alreadyDisliked }));
          setLikedCommentIds((current) => {
            const next = { ...current };
            delete next[commentId];
            return next;
          });
        }

        if (isRemoving) {
          const { error } = await supabase
            .from("berries_service_feed_comment_reactions")
            .delete()
            .eq("comment_id", commentId)
            .eq("user_id", user.id);

          if (error) throw error;
        } else {
          const { error } = await supabase
            .from("berries_service_feed_comment_reactions")
            .upsert(
              {
                comment_id: commentId,
                user_id: user.id,
                reaction_type: reactionType,
              },
              { onConflict: "comment_id,user_id" }
            );

          if (error) throw error;
        }

        if (commentPost?.id) await loadPostComments(commentPost.id);
      } catch (error: any) {
        Alert.alert("Comment reaction", error?.message || "Could not react to this comment.");
        if (commentPost?.id) await loadPostComments(commentPost.id);
      }
    },
    [commentPost, likedCommentIds, dislikedCommentIds, loadPostComments]
  );

  const repostPost = useCallback(async (post: FeedPost) => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        Alert.alert("Login required", "Please login to share this post.");
        return;
      }

      const { error } = await supabase.from("berries_service_feed_posts").insert({
        user_id: user.id,
        provider_id: user.id,
        service_type: post.service_type || "service",
        country_code: post.country_code || null,
        city: post.city || null,
        poster_name:
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          user.email?.split("@")?.[0] ||
          "Berries User",
        poster_avatar_url:
          user.user_metadata?.avatar_url ||
          user.user_metadata?.picture ||
          null,
        title: post.title || "Shared post",
        caption: post.caption ? `Shared: ${post.caption}` : "Shared Berries service post.",
        media_type: post.media_type || "text",
        media_mime_type: post.media_mime_type || null,
        media_url: post.media_url || null,
        thumbnail_url: post.thumbnail_url || null,
        storage_path: post.storage_path || null,
        active: true,
      });

      if (error) throw error;

      await supabase.from("berries_service_feed_shares").insert({
        post_id: post.id,
        user_id: user.id,
        share_type: "repost",
      });

      setPosts((current) =>
        current.map((item) =>
          item.id === post.id ? { ...item, shares_count: n(item.shares_count) + 1 } : item
        )
      );

      Alert.alert("Shared", "This post was shared to your public feed.");
      loadFeed();
    } catch (error: any) {
      Alert.alert("Share", error?.message || "Could not share this post.");
    }
  }, [loadFeed]);

  const openComments = useCallback(
    (post: FeedPost) => {
      setCommentPost(post);
      setCommentRows([]);
      setExpandedReplyIds({});
      setReplyingToComment(null);
      loadPostComments(post.id);
    },
    [loadPostComments]
  );

  const openCommentProfile = useCallback((userId?: string | null) => {
    if (!userId) return;

    router.push({
      pathname: "/company-stack/berries-services/profile" as any,
      params: {
        userId,
        profileUserId: userId,
        preview: "1",
      },
    });
  }, []);

  const openLikes = useCallback((post: FeedPost) => {
    router.push({
      pathname: "/company-stack/berries-services/feed-likes" as any,
      params: {
        postId: post.id,
        providerId: post.provider_id || "",
        serviceType: post.service_type || "service",
      },
    });
  }, []);

  const openShares = useCallback((post: FeedPost) => {
    router.push({
      pathname: "/company-stack/berries-services/feed-shares" as any,
      params: {
        postId: post.id,
        providerId: post.provider_id || "",
        serviceType: post.service_type || "service",
      },
    });
  }, []);

  const openDM = useCallback((post: FeedPost) => {
    router.push({
      pathname: "/company-stack/berries-services/feed-dm" as any,
      params: {
        postId: post.id,
        providerId: post.provider_id || "",
        serviceType: post.service_type || "service",
      },
    });
  }, []);

  const openProvider = useCallback((post: FeedPost) => {
    router.push({
      pathname: "/company-stack/berries-services/provider-review-profile" as any,
      params: {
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
      pathname: "/company-stack/berries-services/requests" as any,
      params: {
        serviceType: service,
        providerId: post.provider_id || "",
      },
    });
  }, []);

if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#ffffff" />
        <Text style={styles.loadingText}>Loading Berries Services...</Text>
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.root}>
      <FlatList
        data={filteredPosts}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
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
            <FeedCard
              post={item}
              provider={provider}
              rating={rating}
              active={activePostId === item.id}
              controlsVisible={controlsVisible}
              onMediaTap={handleScreenTap}
              liked={!!likedPostIds[item.id]}
              onLike={() => likePost(item)}
              onOpenLikes={() => openLikes(item)}
              onComment={() => openComments(item)}
              onShare={() => repostPost(item)}
              onSave={() => savePost(item)}
              onDM={() => openDM(item)}
              onProvider={() => openProvider(item)}
              onRequest={() => requestService(item)}
            />
          );
        }}
        ListEmptyComponent={
          filteredPosts.length === 0 && posts.length === 0 && selectedService === 'all' ? (
            <ScrollView
              contentContainerStyle={styles.emptyScreenContent}
              showsVerticalScrollIndicator={false}
            >
              <Icon name="movie-open-outline" size={42} color="#ffffff" />
              <Text style={styles.emptyTitle}>No posts yet</Text>
              <Text style={styles.emptyText}>
                Service providers will appear here when they post photos, videos, offers or completed work.
              </Text>
              <Text style={styles.emptySubtitle}>Try out these services</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.servicePreviewScroll}
                contentContainerStyle={styles.servicePreviewContent}
              >
                {servicePreviewCards().map((card) => (
                  <Pressable
                    key={card.key}
                    style={[styles.servicePreviewCard, { borderColor: card.color + '40' }]}
                    onPress={() => router.push(card.path as any)}
                  >
                    <View style={[styles.servicePreviewIcon, { backgroundColor: card.color + '20' }]}>
                      <Icon name={card.icon} size={24} color={card.color} />
                    </View>
                    <Text style={styles.servicePreviewTitle}>{card.title}</Text>
                    <Text style={styles.servicePreviewDesc} numberOfLines={3}>{card.description}</Text>
                    <View style={[styles.servicePreviewAction, { backgroundColor: card.color }]}>
                      <Text style={styles.servicePreviewActionText}>Open</Text>
                      <Icon name="arrow-right" size={14} color="#ffffff" />
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </ScrollView>
          ) : filteredPosts.length === 0 && selectedService !== 'all' ? (
            <ScrollView contentContainerStyle={styles.emptyScreenContent}>
              {(() => {
                const preview = servicePreviewCards().find((c) => c.key === selectedService);
                if (preview) {
                  return (
                    <View style={styles.serviceEmptyCard}>
                      <View style={[styles.servicePreviewIcon, { backgroundColor: preview.color + '20' }]}>
                        <Icon name={preview.icon} size={28} color={preview.color} />
                      </View>
                      <Text style={styles.emptyTitle}>{preview.title} Services</Text>
                      <Text style={styles.emptyText}>{preview.description}</Text>
                      <Pressable
                        style={[styles.servicePreviewAction, { backgroundColor: preview.color, marginTop: 14 }]}
                        onPress={() => router.push(preview.path as any)}
                      >
                        <Text style={styles.servicePreviewActionText}>Open {preview.title}</Text>
                        <Icon name="arrow-right" size={14} color="#ffffff" />
                      </Pressable>
                    </View>
                  );
                }
                return (
                  <>
                    <Icon name="movie-open-outline" size={42} color="#ffffff" />
                    <Text style={styles.emptyTitle}>No posts yet</Text>
                    <Text style={styles.emptyText}>
                      Service providers will appear here when they post photos, videos, offers or completed work.
                    </Text>
                  </>
                );
              })()}
            </ScrollView>
          ) : undefined
        }
      />

      {controlsVisible ? (
      <SafeAreaView pointerEvents="box-none" style={styles.fixedTop}>
        <View style={styles.topBar}>
          <Pressable style={styles.topBtn} onPress={() => router.back()}>
            <Icon name="chevron-left" size={24} color="#ffffff" />
          </Pressable>

          <View style={{ flex: 1 }} />

          <Pressable
            style={styles.topBtn}
            onPress={() => router.push("/company-stack/berries-services/service-feedback" as any)}
          >
            <Icon name="comment-text-outline" size={21} color="#ffffff" />
          </Pressable>

          <Pressable style={styles.topBtn} onPress={() => setMenuOpen((prev) => !prev)}>
            <Icon name="dots-vertical" size={24} color="#ffffff" />
          </Pressable>
        </View>

        {menuOpen ? (
          <View style={styles.serviceMenu}>
            <ScrollView
              showsVerticalScrollIndicator={true}
              nestedScrollEnabled={true}
              contentContainerStyle={styles.serviceMenuContent}
            >
              {SERVICES.map((service) => {
                const active = selectedService === service.key;

                return (
                  <Pressable
                    key={service.key}
                    style={[styles.serviceRow, active && styles.serviceRowActive]}
                    onPress={() => {
                      setMenuOpen(false);

                      if (service.key === "all") {
                        setSelectedService("all");
                        return;
                      }

                      router.push(service.path as any);
                    }}
                    onLongPress={() => {
                      setSelectedService(service.key);
                      setMenuOpen(false);
                    }}
                  >
                    <View style={[styles.serviceIconBox, active && { backgroundColor: "#ffffff" }]}>
                      <Icon name={service.icon} size={16} color={active ? DARK : "#ffffff"} />
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text style={[styles.serviceRowText, active && styles.serviceRowTextActive]}>
                        {service.title}
                      </Text>
                      <Text style={styles.serviceHint}>Tap open • Hold filter feed</Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </SafeAreaView>
      ) : null}


      {emojiPickerOpen ? (
        <Modal
          visible={emojiPickerOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setEmojiPickerOpen(false)}
        >
          <Pressable style={styles.emojiPickerOverlay} onPress={() => setEmojiPickerOpen(false)}>
            <Pressable style={styles.emojiPickerCard} onPress={() => {}}>
              <Text style={styles.emojiPickerTitle}>Emoji</Text>
              <View style={styles.emojiGrid}>
                {["❤️", "😂", "😍", "🥺", "👏", "🔥", "👍", "🙏", "😊", "😮", "😢", "🎉", "✅", "⭐", "💚", "🤣"].map((emoji) => (
                  <Pressable key={emoji} style={styles.emojiPickBtn} onPress={() => addEmojiToComment(emoji)}>
                    <Text style={styles.emojiPickText}>{emoji}</Text>
                  </Pressable>
                ))}
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}

      {commentPost ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.commentOverlay}
          pointerEvents="box-none"
        >
          <Pressable style={styles.commentTopSpace} onPress={() => setCommentPost(null)} />

          <View style={styles.commentSheet}>
            <View style={styles.commentHandle} />

            <View style={styles.commentSheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.commentSheetTitle}>Comments</Text>
                <Text style={styles.commentPostTitle} numberOfLines={1}>
                  {commentPost.title || clean(commentPost.caption) || clean(commentPost.service_type)}
                </Text>
              </View>

              <Pressable style={styles.commentCloseBtn} onPress={() => setCommentPost(null)}>
                <Icon name="close" size={22} color={DARK} />
              </Pressable>
            </View>

            <ScrollView
              style={styles.commentList}
              contentContainerStyle={styles.commentListContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {loadingComments ? (
                <View style={styles.commentInlineLoading}>
                  <ActivityIndicator color={BLUE} />
                  <Text style={styles.commentInlineLoadingText}>Opening comments...</Text>
                </View>
              ) : null}

              {!loadingComments && commentRows.length === 0 ? (
                <View style={styles.commentEmpty}>
                  <Icon name="comment-text-outline" size={28} color={MUTED} />
                  <Text style={styles.commentEmptyTitle}>No comments yet</Text>
                  <Text style={styles.commentEmptyText}>Be the first to comment on this post.</Text>
                </View>
              ) : null}

              {(() => {
                const replyGroups = commentRows.reduce<Record<string, FeedComment[]>>((acc, item) => {
                  const parentId = String(item.parent_comment_id || "");
                  if (!parentId) return acc;
                  if (!acc[parentId]) acc[parentId] = [];
                  acc[parentId].push(item);
                  return acc;
                }, {});

                const mainComments = commentRows.filter((item) => !item.parent_comment_id);

                const renderComment = (comment: FeedComment, nested = false) => {
                  const profile = comment.user_id ? commentProfiles[String(comment.user_id)] : null;
                  const avatar = profileAvatar(profile);
                  const name = profileName(profile, comment.user_id);
                  const mine = !!currentUserId && comment.user_id === currentUserId;
                  const when = timeAgo(comment.created_at);
                  const displayedCommentText = translatedComments[comment.id] || comment.comment_text || "";
                  const commentIsTranslated = !!translatedComments[comment.id];
                  const commentIsTranslating = !!translatingCommentIds[comment.id];
                  const replies = replyGroups[comment.id] || [];
                  const expanded = !!expandedReplyIds[comment.id];

                  const swipeReply = PanResponder.create({
                    onMoveShouldSetPanResponder: (_, gesture) =>
                      Math.abs(gesture.dx) > 16 && Math.abs(gesture.dy) < 20,
                    onPanResponderRelease: (_, gesture) => {
                      if (Math.abs(gesture.dx) > 34) setReplyingToComment(comment);
                    },
                  });

                  return (
                    <View key={comment.id}>
                      <View
                        style={[
                          styles.commentPlainRow,
                          mine && styles.commentPlainRowMine,
                          nested && (mine ? styles.commentReplyRowMine : styles.commentReplyRow),
                        ]}
                        {...swipeReply.panHandlers}
                      >
                        {!mine ? (
                          <Pressable
                            style={styles.commentPlainAvatar}
                            onPress={() => openCommentProfile(comment.user_id)}
                          >
                            {avatar ? (
                              <Image source={{ uri: avatar }} style={styles.commentPlainAvatarImage} />
                            ) : (
                              <Icon name="account" size={15} color="#64748b" />
                            )}
                          </Pressable>
                        ) : null}

                        <View style={[styles.commentPlainBody, mine && styles.commentPlainBodyMine]}>
                          {!(comment.media_url && (String(comment.media_type || "").toLowerCase().includes("photo") || String(comment.media_type || "").toLowerCase().includes("image") || String(comment.media_type || "").toLowerCase().includes("video"))) ? (
                          <Text
                            style={[styles.commentPlainText, mine && styles.commentPlainTextMine]}
                            onLongPress={() => copyCommentText(comment)}
                          >
                            {!mine ? (
                              <Text style={styles.commentPlainName}>
                                {name}
                                {when ? <Text style={styles.commentPlainTime}> {when}</Text> : null}
                                {"  "}
                              </Text>
                            ) : null}
                            {displayedCommentText}
                            {mine && when ? <Text style={styles.commentPlainTime}> {when}</Text> : null}
                          </Text>
                          ) : null}
                          {commentIsTranslated ? (
                            <Text style={[styles.commentTranslatedLabel, mine && styles.commentTranslatedLabelMine]}>
                              translated
                            </Text>
                          ) : null}

                          {comment.media_url ? (
                            <View style={[styles.commentMediaPreview, mine && styles.commentMediaPreviewMine]}>
                              {String(comment.media_type || "").toLowerCase().includes("photo") ||
                              String(comment.media_type || "").toLowerCase().includes("image") ? (
                                <Pressable
                                  onPress={() => openPreviewMedia("image", comment.media_url)}
                                  onLongPress={() => onLongPressCommentMedia(comment)}
                                  style={styles.commentMediaImageWrap}
                                >
                                  <Image source={{ uri: comment.media_url }} style={styles.commentMediaImage} />
                                  {comment.comment_text ? (
                                    <View style={styles.commentMediaCaptionOverlay}>
                                      <Text style={styles.commentMediaCaptionText}>{displayedCommentText}</Text>
                                    </View>
                                  ) : null}
                                </Pressable>
                              ) : String(comment.media_type || "").toLowerCase().includes("video") ? (
                                <Pressable
                                  onPress={() => openPreviewMedia("video", comment.media_url)}
                                  onLongPress={() => onLongPressCommentMedia(comment)}
                                  style={styles.commentMediaImage}
                                >
                                  <CommentVideo uri={comment.media_url} />
                                  <View style={styles.commentVideoBadge}>
                                    <Icon name="play" size={14} color="#ffffff" />
                                  </View>
                                  {comment.comment_text ? (
                                    <View style={styles.commentMediaCaptionOverlay}>
                                      <Text style={styles.commentMediaCaptionText}>{displayedCommentText}</Text>
                                    </View>
                                  ) : null}
                                </Pressable>
                              ) : String(comment.media_type || "").toLowerCase().includes("audio") ? (
                                <CommentAudioPlayer uri={comment.media_url} />
                              ) : (
                                <Pressable
                                  style={styles.commentMediaFile}
                                  onPress={() => Linking.openURL(String(comment.media_url || ""))}
                                  onLongPress={() => onLongPressCommentMedia(comment)}
                                >
                                  <Icon name="file-document-outline" size={17} color={DUSTY_GREEN_DARK} />
                                  <Text style={styles.commentMediaFileText}>
                                    {clean(comment.media_type) || "Open document"}
                                  </Text>
                                </Pressable>
                              )}
                            </View>
                          ) : null}

                          <View style={[styles.commentPlainMeta, mine && styles.commentPlainMetaMine]}>
                            <Pressable
                              hitSlop={8}
                              style={styles.commentMetaAction}
                              onPress={() => toggleCommentReaction(comment, "like")}
                            >
                              <Icon
                                name={likedCommentIds[comment.id] ? "heart" : "heart-outline"}
                                size={14}
                                color={likedCommentIds[comment.id] ? "#ef4444" : "#64748b"}
                              />
                              <Text style={styles.commentPlainCount}>{shortCount(comment.like_count)}</Text>
                            </Pressable>

                            <Pressable
                              hitSlop={8}
                              style={styles.commentMetaAction}
                              onPress={() => toggleCommentReaction(comment, "dislike")}
                            >
                              <Icon
                                name={dislikedCommentIds[comment.id] ? "thumb-down" : "thumb-down-outline"}
                                size={13}
                                color={dislikedCommentIds[comment.id] ? DUSTY_GREEN_DARK : "#64748b"}
                              />
                              <Text style={styles.commentPlainCount}>{shortCount(comment.dislike_count)}</Text>
                            </Pressable>

                            {comment.comment_text ? (
                              <Pressable
                                hitSlop={8}
                                style={[styles.commentMetaAction, styles.commentTranslateButton]}
                                onPress={() => toggleCommentTranslation(comment)}
                                disabled={commentIsTranslating}
                              >
                                {commentIsTranslating ? (
                                  <ActivityIndicator size="small" color={DUSTY_GREEN_DARK} />
                                ) : (
                                  <Text
                                    style={[
                                      styles.commentTranslateText,
                                      commentIsTranslated && styles.commentTranslateTextActive,
                                    ]}
                                  >
                                    T
                                  </Text>
                                )}
                              </Pressable>
                            ) : null}

                            {!nested && replies.length ? (
                              <Pressable
                                hitSlop={8}
                                style={styles.commentMetaAction}
                                onPress={() =>
                                  setExpandedReplyIds((prev) => ({
                                    ...prev,
                                    [comment.id]: !prev[comment.id],
                                  }))
                                }
                              >
                                <Text style={styles.commentRepliesToggle}>
                                  {expanded ? "Hide replies" : `${replies.length} ${replies.length === 1 ? "reply" : "replies"}`}
                                </Text>
                              </Pressable>
                            ) : null}
                          </View>
                        </View>

                        {mine ? (
                          <Pressable
                            style={styles.commentPlainAvatar}
                            onPress={() => openCommentProfile(comment.user_id)}
                          >
                            {avatar ? (
                              <Image source={{ uri: avatar }} style={styles.commentPlainAvatarImage} />
                            ) : (
                              <Icon name="account" size={15} color="#64748b" />
                            )}
                          </Pressable>
                        ) : null}
                      </View>

                      {!nested && expanded
                        ? replies.map((reply) => renderComment(reply, true))
                        : null}
                    </View>
                  );
                };

                return mainComments.map((comment) => renderComment(comment));
              })()}

            </ScrollView>

            <View style={styles.commentHelperWrap}>
              {replyingToComment ? (
                <View style={styles.replyingPill}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.replyingTitle}>
                      Replying to {profileName(
                        replyingToComment.user_id
                          ? commentProfiles[String(replyingToComment.user_id)]
                          : null,
                        replyingToComment.user_id
                      )}
                    </Text>
                    <Text style={styles.replyingText} numberOfLines={1}>
                      {replyingToComment.comment_text || "Media comment"}
                    </Text>
                  </View>

                  <Pressable onPress={() => setReplyingToComment(null)}>
                    <Icon name="close" size={18} color={MUTED} />
                  </Pressable>
                </View>
              ) : null}

              <ConversationHelper
                originalValue={commentText}
                onOriginalChange={setCommentText}
                translatedValue={translatedCommentText}
                onTranslatedChange={setTranslatedCommentText}
                originalPlaceholder=""
                translatedPlaceholder=""
                onSendOriginal={(value) => submitInlineComment(value)}
                onSendTranslation={(value) => submitInlineComment(value)}
                onPickMedia={(media) => submitInlineComment(commentText, media)}
                onPressEmoji={() => setEmojiPickerOpen(true)}
                disabled={sendingComment}
                showTopControls
                initialTargetLang="en"
                onTargetLangChange={setCommentTargetLang as any}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      ) : null}

      <Modal
        visible={!!previewMedia}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewMedia(null)}
      >
        <View style={styles.previewOverlay}>
          <Pressable style={styles.previewClose} onPress={() => setPreviewMedia(null)}>
            <Icon name="close" size={24} color="#ffffff" />
          </Pressable>

          {previewMedia?.type === "video" ? (
            <PreviewVideo uri={previewMedia.url} />
          ) : previewMedia?.type === "image" ? (
            <Image source={{ uri: previewMedia.url }} style={styles.previewImage} resizeMode="contain" />
          ) : null}
        </View>
      </Modal>

      {controlsVisible ? (
      <View style={styles.bottomTabs}>
        <BottomTab title="Requests" icon="clipboard-text-outline" path="/company-stack/berries-services/requests" />
        <BottomTab title="History" icon="history" path="/company-stack/berries-services/history" />
        <BottomTab title="Post" icon="plus-box-outline" path="/company-stack/berries-services/create-post" />
        <BottomTab title="Profile" icon="account-outline" path="/company-stack/berries-services/profile" />
      </View>
      ) : null}
    </View>
  );
}


function CommentVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = true;
    videoPlayer.play();
  });

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      allowsFullscreen={false}
      allowsPictureInPicture={false}
    />
  );
}

function PreviewVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = false;
    videoPlayer.play();
  });

  return (
    <VideoView
      player={player}
      style={styles.previewVideo}
      contentFit="contain"
      nativeControls
      allowsFullscreen
      allowsPictureInPicture={false}
    />
  );
}

function CommentAudioPlayer({ uri }: { uri: string }) {
  const [playing, setPlaying] = React.useState(false);
  const playerRef = React.useRef<any>(null);

  React.useEffect(() => {
    return () => {
      try {
        playerRef.current?.pause?.();
        playerRef.current?.release?.();
      } catch {}
    };
  }, []);

  const toggle = React.useCallback(() => {
    try {
      if (!uri) return;

      if (!playerRef.current) {
        playerRef.current = createAudioPlayer({ uri } as any);
      }

      if (playing) {
        playerRef.current?.pause?.();
        setPlaying(false);
      } else {
        playerRef.current?.play?.();
        setPlaying(true);
      }
    } catch (error: any) {
      Alert.alert("Audio", error?.message || "Could not play this voice note.");
    }
  }, [playing, uri]);

  return (
    <Pressable style={styles.commentAudioPlayer} onPress={toggle}>
      <Icon name={playing ? "pause-circle" : "play-circle"} size={18} color={DUSTY_GREEN_DARK} />
      <Text style={styles.commentAudioText}>Voice note</Text>
    </Pressable>
  );
}


function FeedVideo({ uri, active }: { uri: string; active: boolean }) {
  const player = useVideoPlayer(uri, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = false;
  });

  React.useEffect(() => {
    if (active) {
      player.play();
    } else {
      player.pause();
    }
  }, [active, player]);

  return (
    <VideoView
      player={player}
      style={StyleSheet.absoluteFill}
      contentFit="cover"
      nativeControls={false}
      allowsFullscreen={false}
      allowsPictureInPicture={false}
    />
  );
}

function FeedCard({
  post,
  provider,
  rating,
  active,
  controlsVisible,
  onMediaTap,
  liked,
  onLike,
  onOpenLikes,
  onComment,
  onShare,
  onSave,
  onDM,
  onProvider,
  onRequest,
}: {
  post: FeedPost;
  provider?: ProviderRow | null;
  rating?: RatingSummary | null;
  active: boolean;
  controlsVisible: boolean;
  onMediaTap: () => void;
  liked: boolean;
  onLike: () => void;
  onOpenLikes: () => void;
  onComment: () => void;
  onShare: () => void;
  onSave: () => void;
  onDM: () => void;
  onProvider: () => void;
  onRequest: () => void;
}) {
  const providerName =
    post.poster_name ||
    provider?.display_name ||
    provider?.profile_name ||
    provider?.full_name ||
    provider?.name ||
    `User ${String(post.user_id || post.provider_id || "").slice(0, 8)}`;

  const isVideo = mediaIsVideo(post.media_type, post.media_url);
  const providerRailLabel =
    providerName.length > 9 ? `${providerName.slice(0, 8)}…` : providerName;

  return (
    <View style={styles.feedPage}>
      <Pressable style={styles.mediaWrap} onPress={onMediaTap}>
        {(() => {
          const mediaItems = post.media_items?.length
            ? post.media_items
            : post.media_url
              ? [{ media_url: post.media_url, media_type: post.media_type, mime_type: post.media_mime_type }]
              : [];

          if (!mediaItems.length) {
            return (
              <View style={styles.placeholderMedia}>
                <Icon name={serviceIcon(post.service_type)} size={60} color="#ffffff" />
              </View>
            );
          }

          return (
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={StyleSheet.absoluteFill}>
              {mediaItems.map((media, index) => {
                const uri = String(media.media_url || "");
                const type = String(media.media_type || media.mime_type || "").toLowerCase();
                const video = type.includes("video");
                const audio = type.includes("audio");
                const file = type.includes("file") || type.includes("pdf") || type.includes("document");

                return (
                  <View key={`${uri}-${index}`} style={{ width, height }}>
                    {uri && video ? (
                      <FeedVideo uri={uri} active={active} />
                    ) : uri && !audio && !file ? (
                      <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                    ) : (
                      <View style={styles.placeholderMedia}>
                        <Icon name={audio ? "volume-high" : "file-document-outline"} size={60} color="#ffffff" />
                      </View>
                    )}
                    {mediaItems.length > 1 ? (
                      <View style={styles.mediaPagerPill}>
                        <Text style={styles.mediaPagerText}>{index + 1}/{mediaItems.length}</Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </ScrollView>
          );
        })()}

        <View style={styles.darkLayer} />
      </Pressable>

      {controlsVisible ? (
      <View style={styles.rightRail}>
        <RailButton icon={liked ? "heart" : "heart-outline"} label={shortCount(post.likes_count)} onPress={onLike} onLongPress={onOpenLikes} active={liked} activeColor={RED} />
        <RailButton icon="comment" label={shortCount(post.comments_count)} onPress={onComment} />
        <RailButton icon="share" label={shortCount(post.shares_count)} onPress={onShare} />
        <RailButton icon="bookmark" label={shortCount(post.saves_count)} onPress={onSave} />
        <RailButton icon="plus-circle-outline" label="Request" onPress={onRequest} />
        <RailButton icon="account-star-outline" label={providerRailLabel} onPress={onProvider} />
        <RailButton icon="message-text-outline" label="DM" onPress={onDM} />
      </View>
      ) : null}

      {controlsVisible ? (
      <Pressable style={styles.posterTop} onPress={onProvider}>
        <View style={[styles.avatar, { backgroundColor: serviceColor(post.service_type) }]}>
          {post.poster_avatar_url || provider?.avatar_url || (provider as any)?.profile_image_url || (provider as any)?.photo_url ? (
            <Image
              source={{
                uri:
                  post.poster_avatar_url ||
                  provider?.avatar_url ||
                  (provider as any)?.profile_image_url ||
                  (provider as any)?.photo_url ||
                  "",
              }}
              style={styles.avatarImage}
            />
          ) : (
            <Icon name="account" size={22} color="#ffffff" />
          )}
        </View>

        <View style={{ flex: 1 }}>
          <View style={styles.posterNameRow}>
            <Text style={styles.providerName}>{providerName}</Text>
            <View style={styles.newPill}>
              <Icon name="star" size={10} color="#ffffff" />
              <Text style={styles.newPillText}>
                {rating?.average_rating ? Number(rating.average_rating).toFixed(1) : "New"}
              </Text>
            </View>
          </View>
          <Text style={styles.providerMeta}>
            {clean(post.service_type)} • {post.city || provider?.city || provider?.service_area || provider?.country || "Service area"}
          </Text>
        </View>
      </Pressable>
      ) : null}

      {controlsVisible ? (
      <View style={styles.captionOverlay}>
        <Text style={styles.postTitle}>{post.title || clean(post.service_type)}</Text>
        {post.caption ? (
          <Text style={styles.caption} numberOfLines={3}>{post.caption}</Text>
        ) : null}
      </View>
      ) : null}
    </View>
  );
}

function RailButton({
  icon,
  label,
  onPress,
  onLongPress,
  active,
  activeColor,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
  active?: boolean;
  activeColor?: string;
}) {
  return (
    <Pressable style={styles.railBtn} onPress={onPress} onLongPress={onLongPress}>
      <Icon name={icon} size={28} color={active ? activeColor || RED : "#ffffff"} />
      <Text style={styles.railLabel}>{label}</Text>
    </Pressable>
  );
}

function BottomTab({
  title,
  icon,
  path,
}: {
  title: string;
  icon: string;
  path: string;
}) {
  return (
    <Pressable style={styles.bottomTab} onPress={() => router.push(path as any)}>
      <Icon name={icon} size={19} color="#ffffff" />
      <Text style={styles.bottomTabText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { color: "#ffffff", marginTop: 8, fontSize: 11, fontWeight: "800" },

  feedPage: { width, height, backgroundColor: BG },
  mediaWrap: { ...StyleSheet.absoluteFillObject, backgroundColor: DARK },
  placeholderMedia: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: DARK },
  darkLayer: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.24)" },
  videoNotice: { color: "#ffffff", fontSize: 12, fontWeight: "900", marginTop: 8 },

  fixedTop: { ...StyleSheet.absoluteFillObject, pointerEvents: "box-none" },
  topBar: {
    marginHorizontal: 12,
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    pointerEvents: "auto",
  },
  topBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(15,23,42,0.68)",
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
    width: 246,
    height: Math.min(410, height * 0.52),
    backgroundColor: "rgba(15,23,42,0.96)",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 8,
    overflow: "hidden",
    pointerEvents: "auto",
  },
  serviceMenuContent: {
    paddingBottom: 8,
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
  serviceHint: { color: "#94a3b8", fontSize: 8, fontWeight: "800", marginTop: 1 },

  rightRail: {
    position: "absolute",
    right: 10,
    top: 150,
    alignItems: "center",
    gap: 12,
  },
  railBtn: { alignItems: "center", justifyContent: "center", minWidth: 42, minHeight: 42 },
  railLabel: { color: "#ffffff", fontSize: 9, fontWeight: "900", marginTop: 1 },
  mediaPagerPill: { position: "absolute", top: 66, alignSelf: "center", backgroundColor: "rgba(15,23,42,0.58)", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 },
  mediaPagerText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },

  bottomInfo: {
    position: "absolute",
    left: 12,
    right: 68,
    bottom: 100,
    backgroundColor: "rgba(15,23,42,0.5)",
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
  avatarImage: { width: 44, height: 44, borderRadius: 22, backgroundColor: DARK },
  providerName: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "900",
    textShadowColor: "rgba(0,0,0,0.75)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  providerMeta: {
    color: "#e2e8f0",
    fontSize: 10,
    fontWeight: "900",
    marginTop: 2,
    textShadowColor: "rgba(0,0,0,0.75)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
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
  postTitle: {
    color: "#ffffff",
    fontSize: 17,
    fontWeight: "900",
    textShadowColor: "rgba(0,0,0,0.75)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  caption: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
    lineHeight: 17,
    marginTop: 4,
    textShadowColor: "rgba(0,0,0,0.75)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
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


  posterTop: {
    position: "absolute",
    left: 14,
    right: 66,
    top: 92,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  posterNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  newPill: {
    backgroundColor: AMBER,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 4,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  newPillText: {
    color: "#ffffff",
    fontSize: 8,
    fontWeight: "900",
  },
  captionOverlay: {
    position: "absolute",
    left: 16,
    right: 76,
    bottom: 104,
  },

  commentInputRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
  },
  commentInput: {
    flex: 1,
    minHeight: 48,
    maxHeight: 110,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: DARK,
    fontSize: 12,
    fontWeight: "800",
  },
  commentSendBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },

  bottomTabs: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 18,
    zIndex: 80,
    elevation: 80,
    backgroundColor: "rgba(15,23,42,0.76)",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 24,
    paddingHorizontal: 8,
    paddingVertical: 9,
    flexDirection: "row",
  },
  bottomTab: { width: "25%", alignItems: "center", justifyContent: "center" },
  bottomTabText: { color: "#ffffff", fontSize: 9, fontWeight: "900", marginTop: 4 },

  emptyScreen: {
    width,
    height,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  emptyScreenContent: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingTop: 40,
    paddingBottom: 120,
  },
  emptyTitle: { color: "#ffffff", fontSize: 18, fontWeight: "900", marginTop: 10 },
  emptyText: { color: "#cbd5e1", fontSize: 11, fontWeight: "800", marginTop: 5, textAlign: "center", lineHeight: 16 },
  emptySubtitle: { color: "#94a3b8", fontSize: 12, fontWeight: "900", marginTop: 24, marginBottom: 8 },
  servicePreviewScroll: { marginTop: 8, maxHeight: 240 },
  servicePreviewContent: { gap: 10, paddingHorizontal: 4, paddingBottom: 8 },
  servicePreviewCard: {
    width: 164,
    backgroundColor: "rgba(15,23,42,0.72)",
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  servicePreviewIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  servicePreviewTitle: { color: "#ffffff", fontSize: 14, fontWeight: "900" },
  servicePreviewDesc: { color: "#cbd5e1", fontSize: 10, fontWeight: "600", marginTop: 6, textAlign: "center", lineHeight: 14 },
  servicePreviewAction: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  servicePreviewActionText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
  serviceEmptyCard: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    paddingTop: 40,
    paddingBottom: 60,
  },
  commentInlineLoading: {
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  commentInlineLoadingText: {
    marginTop: 6,
    color: MUTED,
    fontSize: 10,
    fontWeight: "800",
  },
  commentEmpty: {
    paddingVertical: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  commentEmptyTitle: {
    marginTop: 6,
    color: DARK,
    fontSize: 12,
    fontWeight: "900",
  },
  commentEmptyText: {
    marginTop: 2,
    color: MUTED,
    fontSize: 10,
    fontWeight: "700",
  },

  commentOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "flex-end",
    zIndex: 120,
    elevation: 120,
  },
  commentShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.0)",
  },

  replyingPill: {
    marginBottom: 7,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: "rgba(220,238,229,0.95)",
    borderWidth: 1,
    borderColor: "rgba(49,95,73,0.16)",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  replyingTitle: {
    color: DUSTY_GREEN_DARK,
    fontSize: 10,
    fontWeight: "900",
  },
  replyingText: {
    color: "#48685b",
    fontSize: 10,
    fontWeight: "700",
    marginTop: 1,
  },
  commentTopSpace: {
    flex: 1,
  },
  commentHandle: {
    alignSelf: "center",
    width: 44,
    height: 4,
    borderRadius: 999,
    backgroundColor: "#cbd5e1",
    marginBottom: 10,
  },
  commentCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  commentSheet: {
    height: height * 0.68,
    marginHorizontal: 6,
    marginBottom: 76,
    backgroundColor: "rgba(255,255,255,0.97)",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 7,
  },
  commentSheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 8,
  },
  commentSheetTitle: {
    color: DARK,
    fontSize: 18,
    fontWeight: "900",
  },
  commentPostTitle: {
    color: MUTED,
    fontSize: 10,
    fontWeight: "800",
    marginTop: 1,
  },
  commentList: {
    flex: 1,
    minHeight: 160,
  },
  commentListContent: {
    paddingTop: 4,
    paddingBottom: 8,
  },
  commentMediaImage: {
    width: 138,
    height: 138,
    borderRadius: 12,
    backgroundColor: "#e2e8f0",
  },
  commentMediaFile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: DUSTY_GREEN,
  },
  commentMediaFileText: {
    color: DUSTY_GREEN_DARK,
    fontSize: 10,
    fontWeight: "900",
  },
  commentHelperWrap: {
    borderTopWidth: 0,
    paddingTop: 5,
  },
  commentPlainRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingVertical: 6,
    gap: 8,
  },
  commentPlainRowMine: {
    justifyContent: "flex-end",
  },
  commentReplyRow: {
    marginLeft: 30,
  },
  commentReplyRowMine: {
    marginRight: 30,
  },
  commentPlainAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginTop: 1,
  },
  commentPlainAvatarImage: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  commentPlainBody: {
    flexShrink: 1,
    maxWidth: "78%",
    paddingRight: 4,
  },
  commentPlainBodyMine: {
    alignItems: "flex-end",
    paddingRight: 0,
    paddingLeft: 4,
  },
  commentPlainText: {
    color: DARK,
    fontSize: 12,
    fontWeight: "400",
    lineHeight: 17,
  },
  commentPlainTextMine: {
    textAlign: "right",
  },
  commentPlainName: {
    color: DARK,
    fontSize: 12,
    fontWeight: "600",
  },
  commentPlainNameMine: {
    color: "#1f3f32",
  },
  commentPlainTime: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "400",
  },
  commentMediaPreview: {
    marginTop: 7,
    borderRadius: 12,
    overflow: "hidden",
    alignSelf: "flex-start",
  },
  commentMediaPreviewMine: {
    alignSelf: "flex-end",
  },
  commentPlainMeta: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
    gap: 12,
  },
  commentPlainMetaMine: {
    justifyContent: "flex-end",
  },
  commentMetaAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  commentPlainCount: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "400",
  },
  commentRepliesToggle: {
    color: DUSTY_GREEN_DARK,
    fontSize: 10,
    fontWeight: "700",
  },

  commentVideoBadge: {
    position: "absolute",
    left: 8,
    bottom: 8,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  commentAudioPlayer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: DUSTY_GREEN,
    alignSelf: "flex-start",
  },
  commentAudioText: {
    color: DUSTY_GREEN_DARK,
    fontSize: 11,
    fontWeight: "700",
  },
  previewOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.96)",
    alignItems: "center",
    justifyContent: "center",
  },
  previewClose: {
    position: "absolute",
    top: 54,
    right: 18,
    zIndex: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "rgba(255,255,255,0.14)",
    alignItems: "center",
    justifyContent: "center",
  },
  previewImage: {
    width: width,
    height: height,
  },
  previewVideo: {
    width: width,
    height: height,
  },

  commentVideoFallback: {
    flex: 1,
    minHeight: 160,
    borderRadius: 14,
    backgroundColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
  },
  commentVideoFallbackText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "800",
    marginTop: 5,
  },

  commentTranslateButton: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "rgba(100,116,139,0.45)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  commentTranslateText: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "900",
  },
  commentTranslateTextActive: {
    color: DUSTY_GREEN_DARK,
  },
  commentTranslatedLabel: {
    color: MUTED,
    fontSize: 9,
    fontWeight: "700",
    marginTop: 2,
  },
  commentTranslatedLabelMine: {
    textAlign: "right",
  },

  commentMediaImageWrap: {
    position: "relative",
    borderRadius: 14,
    overflow: "hidden",
  },
  commentMediaCaptionOverlay: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: "rgba(2,6,23,0.38)",
  },
  commentMediaCaptionText: {
    color: "rgba(255,255,255,0.94)",
    fontSize: 12,
    fontWeight: "600",
  },
  emojiPickerOverlay: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.22)",
    alignItems: "center",
    justifyContent: "flex-end",
    padding: 16,
  },
  emojiPickerCard: {
    width: "100%",
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.96)",
    padding: 14,
    marginBottom: 88,
  },
  emojiPickerTitle: {
    color: DARK,
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 10,
  },
  emojiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  emojiPickBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(220,238,229,0.72)",
  },
  emojiPickText: {
    fontSize: 25,
  },
});
