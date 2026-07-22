// app/company-stack/berries-services/create-post.tsx
// BERRIES SERVICES - CREATE PUBLIC POST
// Uploads multiple photos/videos/audio/PDF/text to Supabase Storage, then creates one public feed post.
// Uses FileSystem + base64-arraybuffer. No expo-av.

import { MaterialCommunityIcons } from "@expo/vector-icons";
const Icon = MaterialCommunityIcons as any;

import { decode } from "base64-arraybuffer";
import * as FileSystem from "expo-file-system/legacy";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import ConversationHelper, { PickedMedia } from "../../../src/components/ConversationHelper";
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

type ServiceOption = { key: string; label: string; icon: string };

type ProviderProfile = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  name?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
  service_type?: string | null;
  service_area?: string | null;
  city?: string | null;
  country_code?: string | null;
  verification_status?: string | null;
  status?: string | null;
  can_receive_jobs?: boolean | null;
};

const SERVICES: ServiceOption[] = [
  { key: "general", label: "", icon: "plus" },
  { key: "ride", label: "Ride", icon: "car-outline" },
  { key: "delivery", label: "Delivery", icon: "package-variant-closed" },
  { key: "towing", label: "Towing", icon: "tow-truck" },
  { key: "ambulance", label: "Ambulance", icon: "ambulance" },
  { key: "logistics", label: "Logistics", icon: "warehouse" },
  { key: "bus", label: "Bus", icon: "bus" },
  { key: "truck", label: "Truck", icon: "truck-outline" },
  { key: "motorcycle", label: "Motorcycle", icon: "motorbike" },
  { key: "electrician", label: "Electrician", icon: "lightning-bolt-outline" },
  { key: "plumbing", label: "Plumbing", icon: "pipe-wrench" },
  { key: "cleaning", label: "Cleaning", icon: "broom" },
  { key: "mechanic", label: "Mechanic", icon: "wrench-outline" },
  { key: "gardening", label: "Gardening", icon: "flower-outline" },
  { key: "education", label: "Education", icon: "school-outline" },
  { key: "private-teacher", label: "Teacher", icon: "account-school-outline" },
  { key: "nursing", label: "Nursing", icon: "stethoscope" },
  { key: "babysitting", label: "Babysitting", icon: "baby-face-outline" },
];

function clean(value?: string | null) {
  return String(value || "service")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function guessMime(uri: string, media?: PickedMedia | null) {
  const given =
    String((media as any)?.mimeType || (media as any)?.mime_type || (media as any)?.type || "").toLowerCase();

  if (given.includes("/")) return given;

  const lower = uri.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".heic")) return "image/heic";
  if (lower.endsWith(".heif")) return "image/heif";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".mov")) return "video/quicktime";
  if (lower.endsWith(".m4a")) return "audio/mp4";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  return "image/jpeg";
}

function mediaKindFromMime(mime: string) {
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("image/")) return "image";
  return "file";
}

function extensionFromMime(mime: string) {
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/heic") return "heic";
  if (mime === "image/heif") return "heif";
  if (mime === "video/mp4") return "mp4";
  if (mime === "video/quicktime") return "mov";
  if (mime === "audio/mp4") return "m4a";
  if (mime === "audio/mpeg") return "mp3";
  if (mime === "audio/wav") return "wav";
  return "jpg";
}

function mediaUri(media?: PickedMedia | null) {
  return (
    (media as any)?.uri ||
    (media as any)?.url ||
    (media as any)?.publicUrl ||
    (media as any)?.public_url ||
    ""
  );
}

function displayName(profile: ProviderProfile | null, user: any) {
  return (
    profile?.display_name ||
    profile?.full_name ||
    profile?.name ||
    user?.user_metadata?.full_name ||
    user?.user_metadata?.name ||
    user?.email?.split("@")?.[0] ||
    "Berries User"
  );
}

function displayAvatar(profile: ProviderProfile | null, user: any) {
  return (
    profile?.avatar_url ||
    profile?.profile_image_url ||
    profile?.photo_url ||
    user?.user_metadata?.avatar_url ||
    user?.user_metadata?.picture ||
    null
  );
}

async function uploadFeedMedia(uri: string, userId: string, media?: PickedMedia | null) {
  const mime = guessMime(uri, media);
  const ext = extensionFromMime(mime);
  const kind = mediaKindFromMime(mime);
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;

  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const { error } = await supabase.storage.from(BUCKET).upload(path, decode(base64), {
    contentType: mime,
    upsert: false,
  });

  if (error) throw error;

  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);

  return {
    publicUrl: data.publicUrl,
    storagePath: path,
    mediaType: kind,
    mimeType: mime,
  };
}

export default function BerriesCreatePostScreen() {
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [posting, setPosting] = useState(false);

  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [translatedCaption, setTranslatedCaption] = useState("");

  const [selectedService, setSelectedService] = useState("general");
  const [captionPosition, setCaptionPosition] = useState<"none" | "headline" | "overlay" | "footer">("footer");
  const [city, setCity] = useState("");
  const [countryCode, setCountryCode] = useState("");

  const [pickedMediaList, setPickedMediaList] = useState<PickedMedia[]>([]);
  const [providerProfile, setProviderProfile] = useState<ProviderProfile | null>(null);
  const [publicProfile, setPublicProfile] = useState<ProviderProfile | null>(null);
  const [allowedServiceKeys, setAllowedServiceKeys] = useState<Record<string, boolean>>({});
  const [providerProfilesByService, setProviderProfilesByService] = useState<Record<string, ProviderProfile>>({});

  const selectedServiceInfo = useMemo(
    () => SERVICES.find((service) => service.key === selectedService) || SERVICES[0],
    [selectedService]
  );

  const isNormalPost = selectedService === "general";
  const isServiceProvider = Object.keys(allowedServiceKeys).length > 0;

  const loadCurrentAccount = useCallback(async () => {
    try {
      setLoadingProfile(true);

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;
      if (!user) return;

      const profileResult = await supabase
        .from("berries_public_profiles_view")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!profileResult.error && profileResult.data) {
        setPublicProfile(profileResult.data as ProviderProfile);
      }

      const allowed: Record<string, boolean> = {};
      const profilesByService: Record<string, ProviderProfile> = {};

      const rideResult = await supabase
        .from("transport_provider_profiles")
        .select("id,user_id,provider_type,service_area,city,country_code,full_name,display_name,name,avatar_url,profile_image_url,photo_url,verification_status,status,can_receive_jobs")
        .eq("user_id", user.id)
        .maybeSingle();

      if (
        !rideResult.error &&
        rideResult.data &&
        ["approved", "verified", "active"].includes(String(rideResult.data.verification_status || rideResult.data.status || "").toLowerCase())
      ) {
        allowed.ride = true;
        profilesByService.ride = { ...(rideResult.data as ProviderProfile), service_type: "ride" };
      }

      const registrationResult = await supabase
        .from("berries_provider_registrations")
        .select("id,user_id,service_type,service_area,city,country_code,full_name,phone,email,verification_status")
        .eq("user_id", user.id)
        .eq("verification_status", "approved");

      if (!registrationResult.error && registrationResult.data?.length) {
        registrationResult.data.forEach((row: any) => {
          const key = String(row.service_type || "").trim().toLowerCase();
          if (!key) return;
          allowed[key] = true;
          profilesByService[key] = row as ProviderProfile;
        });
      }

      const serviceResult = await supabase
        .from("berries_service_providers")
        .select("id,user_id,service_type,service_area,city,country_code,full_name,display_name,name,avatar_url,profile_image_url,photo_url,verification_status,status")
        .eq("user_id", user.id);

      if (!serviceResult.error && serviceResult.data?.length) {
        serviceResult.data.forEach((row: any) => {
          const key = String(row.service_type || "").trim().toLowerCase();
          const approved = ["approved", "verified", "active"].includes(String(row.verification_status || row.status || "").toLowerCase());
          if (key && approved && !profilesByService[key]) {
            allowed[key] = true;
            profilesByService[key] = row as ProviderProfile;
          }
        });
      }

      setAllowedServiceKeys(allowed);
      setProviderProfilesByService(profilesByService);
    } finally {
      setLoadingProfile(false);
    }
  }, []);

  useEffect(() => {
    loadCurrentAccount();
  }, [loadCurrentAccount]);

  const loadProviderProfile = useCallback(async (userId: string, serviceType: string) => {
    try {
      setLoadingProfile(true);

      if (serviceType === "ride") {
        const rideResult = await supabase
          .from("transport_provider_profiles")
          .select("*")
          .eq("user_id", userId)
          .maybeSingle();

        if (!rideResult.error && rideResult.data) {
          const profile = rideResult.data as ProviderProfile;
          setProviderProfile(profile);
          setCity(profile.city || profile.service_area || "");
          setCountryCode(profile.country_code || "");
          return profile;
        }
      }

      const registrationResult = await supabase
        .from("berries_provider_registrations")
        .select("*")
        .eq("user_id", userId)
        .eq("service_type", serviceType)
        .eq("verification_status", "approved")
        .maybeSingle();

      if (!registrationResult.error && registrationResult.data) {
        const profile = registrationResult.data as ProviderProfile;
        setProviderProfile(profile);
        setCity(profile.city || profile.service_area || "");
        setCountryCode(profile.country_code || "");
        return profile;
      }

      const serviceResult = await supabase
        .from("berries_service_providers")
        .select("*")
        .eq("user_id", userId)
        .eq("service_type", serviceType)
        .maybeSingle();

      if (!serviceResult.error && serviceResult.data) {
        const profile = serviceResult.data as ProviderProfile;
        setProviderProfile(profile);
        setCity(profile.city || profile.service_area || "");
        setCountryCode(profile.country_code || "");
        return profile;
      }

      setProviderProfile(null);
      return null;
    } finally {
      setLoadingProfile(false);
    }
  }, []);

  const handleServiceChange = useCallback(
    async (serviceType: string) => {
      if (serviceType !== "general" && !allowedServiceKeys[serviceType]) {
        Alert.alert("Service provider only", "Register as a service provider before posting under this service.");
        return;
      }

      setSelectedService(serviceType);

      const { data } = await supabase.auth.getUser();
      if (data.user && serviceType !== "general") {
        await loadProviderProfile(data.user.id, serviceType);
      } else {
        setProviderProfile(null);
      }
    },
    [allowedServiceKeys, loadProviderProfile]
  );

  const handlePickMedia = useCallback((media: PickedMedia) => {
    setPickedMediaList((current) => {
      if (current.length >= 10) {
        Alert.alert("Media limit", "You can attach up to 10 files in one post.");
        return current;
      }
      return [...current, media];
    });
  }, []);

  const removePickedMedia = useCallback((index: number) => {
    setPickedMediaList((current) => current.filter((_, itemIndex) => itemIndex !== index));
  }, []);

  const publishPost = useCallback(async () => {
    try {
      if (!caption.trim() && !title.trim() && pickedMediaList.length === 0) {
        Alert.alert("Create Post", "Write something or attach a photo/video/audio/PDF first.");
        return;
      }

      setPosting(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        Alert.alert("Login required", "Please login before posting.");
        return;
      }

      if (selectedService !== "general" && !allowedServiceKeys[selectedService]) {
        Alert.alert("Service provider only", "Only registered service providers can post under services.");
        return;
      }

      let profile =
        selectedService === "general"
          ? publicProfile
          : providerProfile ||
            providerProfilesByService[selectedService] ||
            (await loadProviderProfile(user.id, selectedService));

      if (selectedService !== "general" && !profile) {
        Alert.alert("Provider profile required", "Only approved providers can post under this service.");
        return;
      }

      const postCity =
        selectedService === "general"
          ? city.trim() || profile?.city || profile?.service_area || null
          : profile?.city || profile?.service_area || null;
      const postCountryCode =
        selectedService === "general"
          ? countryCode.trim() || profile?.country_code || null
          : profile?.country_code || null;

      if (selectedService !== "general" && (!postCity || !postCountryCode)) {
        Alert.alert("Provider location missing", "Your approved provider profile needs a city and country before posting.");
        return;
      }

      const uploadedMedia = [] as Array<{
        publicUrl: string | null;
        storagePath: string | null;
        mediaType: string;
        mimeType: string | null;
      }>;

      for (const media of pickedMediaList) {
        const localUri = mediaUri(media);
        if (localUri) uploadedMedia.push(await uploadFeedMedia(localUri, user.id, media));
      }

      const primaryMedia = uploadedMedia[0] || {
        publicUrl: null,
        storagePath: null,
        mediaType: "text",
        mimeType: null,
      };

      const posterName = displayName(profile, user);
      const posterAvatar = displayAvatar(profile, user);
      const providerId = selectedService === "general" ? user.id : profile?.id || user.id;

      const { data: createdPost, error } = await supabase
        .from("berries_service_feed_posts")
        .insert({
          provider_id: providerId,
          user_id: user.id,
          service_type: selectedService,

          country_code: postCountryCode,
          city: postCity,

          poster_name: posterName,
          poster_avatar_url: posterAvatar,

          title: title.trim() || (selectedService === "general" ? "Post" : clean(selectedService)),
          caption: caption.trim() || null,
          caption_position: captionPosition,

          // Main preview media. Extra media is saved in berries_service_feed_post_media.
          media_type: primaryMedia.mediaType,
          media_mime_type: primaryMedia.mimeType,
          media_url: primaryMedia.publicUrl,
          thumbnail_url: primaryMedia.mediaType === "image" ? primaryMedia.publicUrl : null,
          storage_path: primaryMedia.storagePath,

          likes_count: 0,
          comments_count: 0,
          shares_count: 0,
          saves_count: 0,
          active: true,
        })
        .select("id")
        .single();

      if (error) throw error;

      if (createdPost?.id && uploadedMedia.length > 0) {
        const mediaRows = uploadedMedia.map((item, index) => ({
          post_id: createdPost.id,
          media_url: item.publicUrl,
          media_type: item.mediaType,
          mime_type: item.mimeType,
          storage_path: item.storagePath,
          thumbnail_url: item.mediaType === "image" ? item.publicUrl : null,
          sort_order: index,
        }));

        const { error: mediaError } = await supabase
          .from("berries_service_feed_post_media")
          .insert(mediaRows);

        if (mediaError) {
          console.warn("Post media table insert skipped:", mediaError.message);
        }
      }

      await safeInsertAuditLog({
        action_type: "service_feed_post_created",
        actor_id: user.id,
        actor_role: "user",
        target_id: providerId,
        target_type: "provider",
        notes: `${clean(selectedService)} public feed post created.`,
      });

      setPickedMediaList([]);
      setCaption("");
      setTranslatedCaption("");
      setTitle("");

      Alert.alert("Posted", "Your post is now public on Berries Services.", [
        { text: "OK", onPress: () => router.replace("/company-stack/berries-services" as any) },
      ]);
    } catch (error: any) {
      Alert.alert("Post failed", error?.message || "Could not publish your post.");
    } finally {
      setPosting(false);
    }
  }, [
    allowedServiceKeys,
    caption,
    captionPosition,
    city,
    countryCode,
    loadProviderProfile,
    pickedMediaList,
    providerProfile,
    providerProfilesByService,
    publicProfile,
    selectedService,
    title,
  ]);

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Icon name="chevron-left" size={22} color={DARK} />
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Create Post</Text>
          </View>

          <Pressable style={[styles.publishBtn, posting && { opacity: 0.55 }]} onPress={publishPost} disabled={posting}>
            {posting ? <ActivityIndicator size="small" color="#ffffff" /> : <Icon name="send" size={16} color="#ffffff" />}
            <Text style={styles.publishText}>{posting ? "Posting" : "Post"}</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Text style={styles.sectionLabel}>Choose service</Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.serviceScroll}>
            {SERVICES.map((service) => {
              const active = selectedService === service.key;
              const locked = service.key !== "general" && !allowedServiceKeys[service.key];
              return (
                <Pressable
                  key={service.key}
                  style={[
                    styles.serviceChip,
                    service.key === "general" && styles.serviceChipPlus,
                    active && styles.serviceChipActive,
                    locked && styles.serviceChipLocked,
                  ]}
                  onPress={() => handleServiceChange(service.key)}
                >
                  <Icon name={service.icon} size={service.key === "general" ? 18 : 15} color={active ? "#ffffff" : locked ? "#94a3b8" : DARK} />
                  {service.label ? (
                    <Text style={[styles.serviceChipText, active && styles.serviceChipTextActive, locked && styles.serviceChipTextLocked]}>{service.label}</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.card}>
            <View style={styles.cardTitleRow}>
              <View style={styles.smallIcon}>
                <Icon name={isNormalPost ? "plus" : selectedServiceInfo.icon} size={16} color="#ffffff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{isNormalPost ? "Normal Post" : `${selectedServiceInfo.label} Post`}</Text>
                <Text style={styles.cardSub}>
                  {isNormalPost
                    ? "Public post from your berries profile"
                    : loadingProfile
                      ? "Checking provider profile..."
                      : providerProfile
                        ? "Posting with your provider profile"
                        : "Provider profile required"}
                </Text>
              </View>
            </View>

            <Text style={styles.inputLabel}>Post title</Text>
            <TextInput value={title} onChangeText={setTitle} placeholder={isNormalPost ? "Optional headline" : "Example: Fast plumbing repair in your area"} placeholderTextColor="#94a3b8" style={styles.input} />

            <Text style={styles.inputLabel}>Caption position</Text>
            <View style={styles.positionRow}>
              {[
                { key: "none", label: "None" },
                { key: "headline", label: "Top" },
                { key: "overlay", label: "Inside" },
                { key: "footer", label: "Bottom" },
              ].map((item) => {
                const active = captionPosition === item.key;
                return (
                  <Pressable key={item.key} style={[styles.positionChip, active && styles.positionChipActive]} onPress={() => setCaptionPosition(item.key as any)}>
                    <Text style={[styles.positionChipText, active && styles.positionChipTextActive]}>{item.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.inputLabel}>City / service area</Text>
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder="Example: Taichung"
              placeholderTextColor="#94a3b8"
              editable={isNormalPost}
              style={[styles.input, !isNormalPost && styles.lockedInput]}
            />

            <Text style={styles.inputLabel}>Country code</Text>
            <TextInput
              value={countryCode}
              onChangeText={(v) => setCountryCode(v.toUpperCase())}
              placeholder="Example: TW"
              placeholderTextColor="#94a3b8"
              autoCapitalize="characters"
              editable={isNormalPost}
              style={[styles.input, !isNormalPost && styles.lockedInput]}
            />
          </View>

          <View style={styles.card}>
            <View style={styles.cardTitleRow}>
              <View style={styles.smallIconDark}>
                <Icon name="image-plus" size={16} color="#ffffff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>Photo / Video / Audio</Text>
                <Text style={styles.cardSub}>Media uploads to Supabase Storage before posting.</Text>
              </View>
            </View>

            {pickedMediaList.length ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mediaList}>
                {pickedMediaList.map((media, index) => {
                  const uri = mediaUri(media);
                  const mime = guessMime(uri, media);
                  const kind = mediaKindFromMime(mime);

                  return (
                    <View key={`${uri}-${index}`} style={styles.mediaTile}>
                      {kind === "image" && uri ? (
                        <Image source={{ uri }} style={styles.mediaImage} />
                      ) : (
                        <View style={styles.mediaPlaceholder}>
                          <Icon
                            name={kind === "video" ? "play-circle-outline" : kind === "audio" ? "volume-high" : "file-document-outline"}
                            size={34}
                            color="#ffffff"
                          />
                          <Text style={styles.mediaPlaceholderText}>{clean(kind)}</Text>
                        </View>
                      )}

                      <View style={styles.mediaCountPill}>
                        <Text style={styles.mediaCountText}>{index + 1}</Text>
                      </View>

                      <Pressable style={styles.removeMediaBtn} onPress={() => removePickedMedia(index)}>
                        <Icon name="close" size={15} color="#ffffff" />
                      </Pressable>
                    </View>
                  );
                })}
              </ScrollView>
            ) : (
              <View style={styles.emptyMedia}>
                <Icon name="camera-plus-outline" size={34} color={MUTED} />
                <Text style={styles.emptyMediaText}>No media attached yet.</Text>
              </View>
            )}

            <Text style={styles.mediaHelp}>Attach up to 10 photos, videos, audio files, or PDFs. One heart reacts to the whole post.</Text>

            <ConversationHelper
              originalValue={caption}
              onOriginalChange={setCaption}
              translatedValue={translatedCaption}
              onTranslatedChange={setTranslatedCaption}
              originalPlaceholder={isNormalPost ? "What's on your mind?" : "What services are you offering?"}
              translatedPlaceholder="Translation..."
              onSendOriginal={() => publishPost()}
              onSendTranslation={() => publishPost()}
              onPickMedia={handlePickMedia}
              showTopControls={true}
              disabled={posting}
            />
          </View>

          <View style={styles.notice}>
            <Icon name="earth" size={17} color={BLUE} />
            <Text style={styles.noticeText}>All posts are public. Service posting is only available for registered providers.</Text>
          </View>

          <Pressable style={[styles.bigPostBtn, posting && { opacity: 0.55 }]} onPress={publishPost} disabled={posting}>
            {posting ? <ActivityIndicator size="small" color="#ffffff" /> : <Icon name="send" size={18} color="#ffffff" />}
            <Text style={styles.bigPostText}>{posting ? "Publishing..." : "Post"}</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  header: { backgroundColor: CARD, borderBottomWidth: 1, borderBottomColor: BORDER, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  title: { color: DARK, fontSize: 15, fontWeight: "600" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  publishBtn: { backgroundColor: BLUE, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 5 },
  publishText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  content: { padding: 12, paddingBottom: 34 },
  hero: { backgroundColor: DARK, borderRadius: 24, padding: 15, flexDirection: "row", alignItems: "center", gap: 12 },
  heroIcon: { width: 54, height: 54, borderRadius: 27, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  heroTitle: { color: "#ffffff", fontSize: 17, fontWeight: "900" },
  heroText: { color: "#cbd5e1", fontSize: 10, fontWeight: "800", lineHeight: 15, marginTop: 3 },
  sectionLabel: { color: MUTED, fontSize: 10, fontWeight: "900", marginTop: 14, marginBottom: 7 },
  serviceScroll: { gap: 8, paddingRight: 12 },
  serviceChip: { backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 5 },
  serviceChipActive: { backgroundColor: BLUE, borderColor: BLUE },
  serviceChipLocked: { opacity: 0.32, backgroundColor: "#f1f5f9" },
  serviceChipPlus: { width: 42, height: 38, paddingHorizontal: 0, justifyContent: "center" },
  serviceChipText: { color: DARK, fontSize: 10, fontWeight: "700" },
  serviceChipTextActive: { color: "#ffffff" },
  serviceChipTextLocked: { color: "#94a3b8" },
  card: { backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, borderRadius: 22, padding: 12, marginTop: 12 },
  cardTitleRow: { flexDirection: "row", alignItems: "center", gap: 9 },
  smallIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  smallIconDark: { width: 34, height: 34, borderRadius: 17, backgroundColor: DARK, alignItems: "center", justifyContent: "center" },
  cardTitle: { color: DARK, fontSize: 13, fontWeight: "700" },
  cardSub: { color: MUTED, fontSize: 9, fontWeight: "600", marginTop: 2 },
  inputLabel: { color: MUTED, fontSize: 9, fontWeight: "700", marginTop: 12, marginBottom: 5 },
  input: { backgroundColor: BG, borderWidth: 1, borderColor: BORDER, borderRadius: 15, paddingHorizontal: 11, paddingVertical: 10, color: DARK, fontSize: 12, fontWeight: "600" },
  lockedInput: { color: MUTED, backgroundColor: "#f1f5f9" },
  positionRow: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  positionChip: { borderWidth: 1, borderColor: BORDER, backgroundColor: BG, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 7 },
  positionChipActive: { backgroundColor: DARK, borderColor: DARK },
  positionChipText: { color: MUTED, fontSize: 10, fontWeight: "700" },
  positionChipTextActive: { color: "#ffffff" },
  mediaList: { gap: 10, paddingTop: 12, paddingRight: 12 },
  mediaTile: { width: 160, height: 210, borderRadius: 18, overflow: "hidden", backgroundColor: DARK },
  mediaImage: { width: "100%", height: "100%" },
  mediaPlaceholder: { flex: 1, alignItems: "center", justifyContent: "center" },
  mediaPlaceholderText: { color: "#ffffff", fontSize: 11, fontWeight: "900", marginTop: 7 },
  mediaCountPill: { position: "absolute", left: 8, top: 8, minWidth: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(15,23,42,0.7)", alignItems: "center", justifyContent: "center" },
  mediaCountText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  mediaHelp: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 8, lineHeight: 13 },
  removeMediaBtn: { position: "absolute", top: 9, right: 9, width: 30, height: 30, borderRadius: 15, backgroundColor: RED, alignItems: "center", justifyContent: "center" },
  emptyMedia: { backgroundColor: BG, borderWidth: 1, borderColor: BORDER, borderRadius: 18, paddingVertical: 28, alignItems: "center", marginTop: 12 },
  emptyMediaText: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 6 },
  notice: { backgroundColor: "#eff6ff", borderWidth: 1, borderColor: "#bfdbfe", borderRadius: 18, padding: 11, marginTop: 12, flexDirection: "row", gap: 8 },
  noticeText: { flex: 1, color: "#1e3a8a", fontSize: 10, fontWeight: "800", lineHeight: 15 },
  bigPostBtn: { backgroundColor: BLUE, borderRadius: 999, paddingVertical: 14, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 7, marginTop: 14 },
  bigPostText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
});
