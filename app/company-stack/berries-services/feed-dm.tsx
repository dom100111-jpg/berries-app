// app/company-stack/berries-services/feed-dm.tsx
// BERRIES SERVICES - FEED DM
// Service DM only. Normal user social DM should use a separate friends/social DM screen.
// Request Service always opens customer/request mode, even when logged-in user is also a provider.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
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
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";
import ConversationHelper, { PickedMedia } from "../../../src/components/ConversationHelper";

const Icon = MaterialCommunityIcons as any;

const BLUE = "#0f67ff";
const RED = "#ef4444";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";

const SERVICE_PROVIDER_TABLE = "transport_provider_profiles";
const SERVICE_BUCKET = "transport-verifications";

type FeedPost = {
  id: string;
  provider_id?: string | null;
  user_id?: string | null;
  service_type?: string | null;
  post_type?: string | null;
  title?: string | null;
  caption?: string | null;
  media_url?: string | null;
  thumbnail_url?: string | null;
};

type ProviderRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  name?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
  service_area?: string | null;
  country?: string | null;
  country_code?: string | null;
  city?: string | null;
  provider_type?: string | null;
  service_type?: string | null;
  driver_verification_id?: string | null;
  verification_status?: string | null;
  is_available?: boolean | null;
  can_receive_jobs?: boolean | null;
};

type RatingSummary = {
  provider_id: string;
  total_reviews?: number | null;
  average_rating?: number | null;
};

type DMConversation = {
  id: string;
  customer_id?: string | null;
  provider_id?: string | null;
  provider_type?: string | null;
  post_id?: string | null;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type DMMessage = {
  id: string;
  conversation_id?: string | null;
  sender_id?: string | null;
  receiver_id?: string | null;
  message_text?: string | null;
  media_url?: string | null;
  media_type?: string | null;
  read_at?: string | null;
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

function normalizeStoragePath(path?: string | null) {
  const value = String(path || "").trim();
  if (!value) return "";
  if (value.startsWith("http://") || value.startsWith("https://") || value.startsWith("file://")) return value;
  return value.replace(/^\/+/, "").replace(/^transport-verifications\//, "");
}

async function signedVerificationImage(path?: string | null) {
  const cleanPath = normalizeStoragePath(path);
  if (!cleanPath) return "";
  if (cleanPath.startsWith("http") || cleanPath.startsWith("file://")) return cleanPath;

  const { data, error } = await supabase.storage
    .from(SERVICE_BUCKET)
    .createSignedUrl(cleanPath, 60 * 30);

  if (error || !data?.signedUrl) return "";
  return data.signedUrl;
}

async function cacheImage(path?: string | null, key?: string | null) {
  const signed = await signedVerificationImage(path);
  if (!signed) return "";
  if (signed.startsWith("file://")) return signed;

  try {
    const safeKey = String(key || signed).replace(/[^a-zA-Z0-9]/g, "_").slice(0, 90);
    const localUri = `${FileSystem.cacheDirectory}berries_dm_avatar_${safeKey}.jpg`;
    const info = await FileSystem.getInfoAsync(localUri);
    if (info.exists) return localUri;

    const downloaded = await FileSystem.downloadAsync(signed, localUri);
    const base64 = await FileSystem.readAsStringAsync(downloaded.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const buffer = decode(base64);
    void buffer;
    return downloaded.uri;
  } catch {
    return signed;
  }
}

async function providerSelfie(driverVerificationId?: string | null, key?: string | null) {
  if (!driverVerificationId) return "";
  const { data, error } = await supabase
    .from("transport_driver_verifications")
    .select("id,selfie_url")
    .eq("id", driverVerificationId)
    .maybeSingle();

  if (error || !data?.selfie_url) return "";
  return cacheImage(data.selfie_url, key || driverVerificationId);
}

export default function BerriesFeedDMScreen() {
  const params = useLocalSearchParams<{
    postId?: string;
    providerId?: string;
    serviceType?: string;
    conversationId?: string;
    returnTo?: string;
  }>();

  const postId = String(params.postId || "");
  const paramProviderId = String(params.providerId || "");
  const paramServiceType = String(params.serviceType || "service").toLowerCase();
  const paramConversationId = String(params.conversationId || "");
  const returnTo = String(params.returnTo || "/company-stack/berries-services");

  const listRef = useRef<FlatList<DMMessage> | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);

  const [authUserId, setAuthUserId] = useState<string | null>(null);
  const [post, setPost] = useState<FeedPost | null>(null);
  const [provider, setProvider] = useState<ProviderRow | null>(null);
  const [rating, setRating] = useState<RatingSummary | null>(null);
  const [conversation, setConversation] = useState<DMConversation | null>(null);
  const [messages, setMessages] = useState<DMMessage[]>([]);
  const [notServiceProvider, setNotServiceProvider] = useState(false);

  const [messageText, setMessageText] = useState("");
  const [translatedText, setTranslatedText] = useState("");

  const serviceType = useMemo(
    () => String(post?.service_type || conversation?.provider_type || paramServiceType || "service").toLowerCase(),
    [conversation?.provider_type, paramServiceType, post?.service_type]
  );

  const providerId = useMemo(
    () => String(post?.provider_id || conversation?.provider_id || paramProviderId || ""),
    [conversation?.provider_id, paramProviderId, post?.provider_id]
  );

  const providerName = useMemo(() => {
    return provider?.display_name || provider?.full_name || provider?.name || `Provider ${shortId(providerId)}`;
  }, [provider, providerId]);

  const providerArea = useMemo(() => {
    return provider?.city || provider?.service_area || provider?.country || provider?.country_code || "Service area";
  }, [provider]);

  const backHome = useCallback(() => {
    router.replace(returnTo as any);
  }, [returnTo]);

  const ensureConversation = useCallback(
    async (customerId: string, safeProviderId: string, safeServiceType: string, safePostId?: string) => {
      if (paramConversationId) {
        const { data, error } = await supabase
          .from("berries_feed_dm_conversations")
          .select("*")
          .eq("id", paramConversationId)
          .maybeSingle();
        if (error) throw error;
        if (data) return data as DMConversation;
      }

      const existingResult = await supabase
        .from("berries_feed_dm_conversations")
        .select("*")
        .eq("customer_id", customerId)
        .eq("provider_id", safeProviderId)
        .eq("provider_type", safeServiceType)
        .limit(1)
        .maybeSingle();

      if (!existingResult.error && existingResult.data) return existingResult.data as DMConversation;

      const { data, error } = await supabase
        .from("berries_feed_dm_conversations")
        .insert({
          customer_id: customerId,
          provider_id: safeProviderId,
          provider_type: safeServiceType,
          post_id: safePostId || null,
          status: "open",
        })
        .select()
        .maybeSingle();

      if (error) throw error;
      return data as DMConversation;
    },
    [paramConversationId]
  );

  const loadData = useCallback(async () => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;
      if (!user) {
        Alert.alert("Login required", "Please login first.");
        backHome();
        return;
      }

      setAuthUserId(user.id);
      setNotServiceProvider(false);

      let loadedPost: FeedPost | null = null;
      if (postId) {
        const postResult = await supabase
          .from("berries_service_feed_posts")
          .select("*")
          .eq("id", postId)
          .maybeSingle();
        if (postResult.error) throw postResult.error;
        loadedPost = (postResult.data || null) as FeedPost | null;
        setPost(loadedPost);
      }

      const safeProviderId = loadedPost?.provider_id || paramProviderId;
      const safeServiceType = String(loadedPost?.service_type || paramServiceType || "service").toLowerCase();

      if (!safeProviderId) {
        setNotServiceProvider(true);
        return;
      }

      const providerResult = await supabase
        .from(SERVICE_PROVIDER_TABLE)
        .select("*")
        .eq("id", safeProviderId)
        .maybeSingle();

      if (providerResult.error) throw providerResult.error;

      const providerRow = (providerResult.data || null) as ProviderRow | null;
      if (!providerRow?.id) {
        setNotServiceProvider(true);
        setProvider(null);
        return;
      }

      const selfie = await providerSelfie(providerRow.driver_verification_id, providerRow.id);
      setProvider({
        ...providerRow,
        avatar_url: providerRow.avatar_url || providerRow.profile_image_url || providerRow.photo_url || selfie || "",
      });

      const conv = await ensureConversation(user.id, safeProviderId, safeServiceType, postId);
      setConversation(conv);

      const [ratingResult, messagesResult] = await Promise.all([
        supabase
          .from("berries_provider_rating_summary")
          .select("*")
          .eq("provider_id", safeProviderId)
          .maybeSingle(),
        supabase
          .from("berries_feed_dm_messages")
          .select("*")
          .eq("conversation_id", conv.id)
          .order("created_at", { ascending: true })
          .limit(500),
      ]);

      if (!ratingResult.error) setRating((ratingResult.data || null) as RatingSummary | null);
      if (messagesResult.error) throw messagesResult.error;
      setMessages((messagesResult.data || []) as DMMessage[]);
    } catch (error: any) {
      Alert.alert("Feed DM", error?.message || "Could not open DM.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [backHome, ensureConversation, paramProviderId, paramServiceType, postId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!conversation?.id) return;
    const channel = supabase
      .channel(`berries-feed-dm-${conversation.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "berries_feed_dm_messages" }, () => loadData())
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversation?.id, loadData]);

  useEffect(() => {
    if (!messages.length) return;
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 160);
  }, [messages.length]);

  const sendMessage = useCallback(
    async (text?: string) => {
      try {
        const safeText = String(text ?? messageText).trim();
        if (!safeText || !conversation?.id || !authUserId || !provider) return;
        setSending(true);

        const { error } = await supabase.from("berries_feed_dm_messages").insert({
          conversation_id: conversation.id,
          sender_id: authUserId,
          receiver_id: provider.user_id || provider.id,
          message_text: safeText,
        });
        if (error) throw error;

        await supabase
          .from("berries_feed_dm_conversations")
          .update({ updated_at: new Date().toISOString(), status: "open" })
          .eq("id", conversation.id);

        setMessageText("");
        setTranslatedText("");
        loadData();
      } catch (error: any) {
        Alert.alert("Send message", error?.message || "Could not send message.");
      } finally {
        setSending(false);
      }
    },
    [authUserId, conversation?.id, loadData, messageText, provider]
  );

  const handlePickMedia = useCallback(async (_media: PickedMedia) => {
    Alert.alert("Media DM", "Text DM is ready. Media can be connected next.");
  }, []);

  const requestService = useCallback(() => {
    if (!provider?.id) return;

    if (serviceType === "ride") {
      router.push({
        pathname: "/company-stack/berries-services/ride" as any,
        params: {
          mode: "request",
          providerId: provider.id,
          source: "feed_dm",
          returnTo: "/company-stack/berries-services/feed-dm",
          postId: post?.id || "",
        },
      });
      return;
    }

    router.push({
      pathname: "/company-stack/berries-services/request-service" as any,
      params: { mode: "request", serviceType, providerId: provider.id, source: "feed_dm" },
    });
  }, [post?.id, provider?.id, serviceType]);

  const openProviderReviews = useCallback(() => {
    if (!provider?.id) return;
    router.push({
      pathname: "/company-stack/berries-services/provider-review-profile" as any,
      params: { providerId: provider.id, serviceType },
    });
  }, [provider?.id, serviceType]);

  const callProvider = useCallback(() => {
    if (!provider?.phone) {
      Alert.alert("Phone", "No phone number saved.");
      return;
    }
    Linking.openURL(`tel:${provider.phone}`);
  }, [provider?.phone]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Opening DM...</Text>
      </SafeAreaView>
    );
  }

  if (notServiceProvider) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={backHome}>
            <Icon name="chevron-left" size={22} color={DARK} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>DM unavailable</Text>
            <Text style={styles.subtitle}>This post is not a service listing</Text>
          </View>
        </View>

        <View style={styles.emptyBox}>
          <Icon name="account-cancel-outline" size={42} color={MUTED} />
          <Text style={styles.emptyTitle}>This account is not a service provider</Text>
          <Text style={styles.emptyText}>Service DM opens only for service providers. Normal user chat should use the friends DM screen.</Text>
          <Pressable style={styles.returnBtn} onPress={backHome}>
            <Text style={styles.returnText}>Back to Berries Services</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={backHome}>
            <Icon name="chevron-left" size={22} color={DARK} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{providerName}</Text>
            <Text style={styles.subtitle}>Service DM</Text>
          </View>
          <Pressable style={styles.headerIcon} onPress={openProviderReviews}>
            <Icon name={serviceIcon(serviceType)} size={18} color="#ffffff" />
          </Pressable>
        </View>

        <View style={styles.serviceCard}>
          <View style={styles.avatar}>
            {provider?.avatar_url ? <Image source={{ uri: provider.avatar_url }} style={styles.avatarImage} /> : <Icon name="account" size={24} color="#ffffff" />}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.profileName}>{providerName}</Text>
            <Text style={styles.profileSub}>{clean(serviceType)} • {providerArea}</Text>
          </View>
          <View style={styles.ratingPill}>
            <Icon name="star" size={13} color="#ffffff" />
            <Text style={styles.ratingText}>{rating?.average_rating ? Number(rating.average_rating).toFixed(1) : "New"}</Text>
          </View>
        </View>

        {post ? (
          <View style={styles.postRef}>
            <View style={styles.postThumb}>
              {post.thumbnail_url || post.media_url ? <Image source={{ uri: post.thumbnail_url || post.media_url || "" }} style={styles.postImage} /> : <Icon name={serviceIcon(serviceType)} size={19} color="#ffffff" />}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.postTitle}>{post.title || clean(serviceType)}</Text>
              <Text style={styles.postCaption} numberOfLines={2}>{post.caption || "Service listing"}</Text>
            </View>
          </View>
        ) : null}

        <View style={styles.actionRow}>
          <Pressable style={styles.requestBtn} onPress={requestService}>
            <Icon name="plus-circle" size={16} color="#ffffff" />
            <Text style={styles.actionText}>Request Service</Text>
          </Pressable>
          <Pressable style={styles.smallAction} onPress={openProviderReviews}>
            <Icon name="star-circle-outline" size={16} color="#ffffff" />
            <Text style={styles.actionText}>Reviews</Text>
          </Pressable>
          <Pressable style={styles.phoneAction} onPress={callProvider}>
            <Icon name="phone" size={16} color="#ffffff" />
          </Pressable>
        </View>

        <FlatList
          ref={(ref) => { listRef.current = ref; }}
          data={messages}
          keyExtractor={(item) => item.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} />}
          contentContainerStyle={styles.messagesList}
          renderItem={({ item }) => {
            const mine = item.sender_id === authUserId;
            return (
              <View style={[styles.messageRow, mine && styles.messageRowMine]}>
                {!mine ? <View style={styles.messageAvatar}>{provider?.avatar_url ? <Image source={{ uri: provider.avatar_url }} style={styles.messageAvatarImage} /> : <Icon name="account" size={16} color="#ffffff" />}</View> : null}
                <View style={[styles.messageBubble, mine && styles.messageBubbleMine]}>
                  <Text style={[styles.messageText, mine && styles.messageTextMine]}>{item.message_text || ""}</Text>
                  <Text style={[styles.messageTime, mine && styles.messageTimeMine]}>{dateText(item.created_at)}</Text>
                </View>
              </View>
            );
          }}
          ListEmptyComponent={
            <View style={styles.emptyBoxSmall}>
              <Icon name="message-text-outline" size={28} color={MUTED} />
              <Text style={styles.emptyTitle}>No messages yet</Text>
            </View>
          }
        />

        <View style={styles.inputWrap}>
          {sending ? <View style={styles.sendingBar}><ActivityIndicator size="small" color={BLUE} /><Text style={styles.sendingText}>Sending...</Text></View> : null}
          <ConversationHelper
            originalValue={messageText}
            onOriginalChange={setMessageText}
            translatedValue={translatedText}
            onTranslatedChange={setTranslatedText}
            originalPlaceholder="Message provider..."
            translatedPlaceholder="Translation..."
            onSendOriginal={sendMessage}
            onSendTranslation={sendMessage}
            onPickMedia={handlePickMedia}
            showTopControls={false}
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
  header: { backgroundColor: CARD, borderBottomWidth: 1, borderBottomColor: BORDER, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  headerIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  serviceCard: { backgroundColor: CARD, borderBottomWidth: 1, borderBottomColor: BORDER, padding: 12, flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: BLUE, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImage: { width: 48, height: 48, borderRadius: 24 },
  profileName: { color: DARK, fontSize: 14, fontWeight: "900" },
  profileSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  ratingPill: { backgroundColor: "#f59e0b", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 6, flexDirection: "row", gap: 4, alignItems: "center" },
  ratingText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  postRef: { margin: 12, marginBottom: 0, backgroundColor: BG, borderWidth: 1, borderColor: BORDER, borderRadius: 17, padding: 9, flexDirection: "row", alignItems: "center", gap: 9 },
  postThumb: { width: 42, height: 42, borderRadius: 13, backgroundColor: DARK, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  postImage: { width: 42, height: 42 },
  postTitle: { color: DARK, fontSize: 11, fontWeight: "900" },
  postCaption: { color: MUTED, fontSize: 8, fontWeight: "800", marginTop: 2, lineHeight: 12 },
  actionRow: { flexDirection: "row", gap: 8, padding: 12, paddingBottom: 8 },
  requestBtn: { flex: 1, backgroundColor: BLUE, borderRadius: 999, paddingVertical: 10, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 5 },
  smallAction: { backgroundColor: DARK, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 10, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 5 },
  phoneAction: { width: 42, backgroundColor: DARK, borderRadius: 999, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  actionText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  messagesList: { padding: 12, paddingBottom: 24 },
  messageRow: { flexDirection: "row", alignItems: "flex-end", gap: 8, marginBottom: 10 },
  messageRowMine: { justifyContent: "flex-end" },
  messageAvatar: { width: 28, height: 28, borderRadius: 14, backgroundColor: MUTED, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  messageAvatarImage: { width: 28, height: 28, borderRadius: 14 },
  messageBubble: { maxWidth: "78%", backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, borderRadius: 18, paddingHorizontal: 11, paddingVertical: 9 },
  messageBubbleMine: { backgroundColor: BLUE, borderColor: BLUE },
  messageText: { color: DARK, fontSize: 12, fontWeight: "800", lineHeight: 17 },
  messageTextMine: { color: "#ffffff" },
  messageTime: { color: MUTED, fontSize: 8, fontWeight: "800", marginTop: 4 },
  messageTimeMine: { color: "#dbeafe" },
  emptyBox: { alignItems: "center", paddingVertical: 86, paddingHorizontal: 22 },
  emptyBoxSmall: { alignItems: "center", paddingVertical: 44, paddingHorizontal: 22 },
  emptyTitle: { color: DARK, fontSize: 15, fontWeight: "900", marginTop: 8 },
  emptyText: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 4, textAlign: "center" },
  returnBtn: { marginTop: 18, backgroundColor: BLUE, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 11 },
  returnText: { color: "#ffffff", fontSize: 11, fontWeight: "900" },
  inputWrap: { backgroundColor: CARD, borderTopWidth: 1, borderTopColor: BORDER, paddingHorizontal: 8, paddingTop: 6, paddingBottom: Platform.OS === "ios" ? 6 : 8 },
  sendingBar: { alignSelf: "center", flexDirection: "row", gap: 6, alignItems: "center", backgroundColor: "#eff6ff", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, marginBottom: 5 },
  sendingText: { color: BLUE, fontSize: 9, fontWeight: "900" },
});
