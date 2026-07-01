// app/company-stack/berries-services/provider-review-profile.tsx
// BERRIES SERVICES - PUBLIC PROVIDER REVIEWS
// Opens when you tap the post owner's avatar/name on the feed.
// This is public. It is NOT the current user's own bottom-tab profile.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";

const Icon = MaterialCommunityIcons as any;

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";

type ReviewRow = {
  id: string;
  request_id?: string | null;
  service_type?: string | null;
  customer_id?: string | null;
  provider_id?: string | null;
  overall_rating?: number | null;
  professionalism_rating?: number | null;
  communication_rating?: number | null;
  punctuality_rating?: number | null;
  quality_rating?: number | null;
  recommended?: boolean | null;
  review_text?: string | null;
  country_code?: string | null;
  city?: string | null;
  created_at?: string | null;
};

type SummaryRow = {
  provider_id: string;
  total_reviews?: number | null;
  average_rating?: number | null;
  professionalism_average?: number | null;
  communication_average?: number | null;
  punctuality_average?: number | null;
  quality_average?: number | null;
  recommended_count?: number | null;
  not_recommended_count?: number | null;
  five_star_count?: number | null;
  four_star_count?: number | null;
  three_star_count?: number | null;
  two_star_count?: number | null;
  one_star_count?: number | null;
  last_review_at?: string | null;
};

type ProviderRow = {
  id: string;
  user_id?: string | null;
  provider_type?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  profile_name?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_area?: string | null;
  country?: string | null;
  city?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
  driver_verification_id?: string | null;
};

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

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

function dateText(value?: string | null) {
  if (!value) return "No date";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "No date";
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

function StarLine({ value }: { value: number }) {
  const safe = Math.max(0, Math.min(5, Math.round(n(value))));
  return (
    <View style={styles.starsRow}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Icon key={star} name={star <= safe ? "star" : "star-outline"} size={15} color={star <= safe ? AMBER : "#cbd5e1"} />
      ))}
    </View>
  );
}


function cleanStoragePath(path?: string | null) {
  const value = String(path || "").trim();
  if (!value) return "";
  if (value.startsWith("http://") || value.startsWith("https://") || value.startsWith("file://")) return value;
  return value.replace(/^\/+/, "").replace(/^transport-verifications\//, "");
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


export default function ProviderReviewProfileScreen() {
  const params = useLocalSearchParams<{ providerId?: string; serviceType?: string }>();
  const rawProviderId = String(params.providerId || "");
  const serviceType = String(params.serviceType || "ride").toLowerCase();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [provider, setProvider] = useState<ProviderRow | null>(null);
  const [summary, setSummary] = useState<SummaryRow | null>(null);
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [previewAvatar, setPreviewAvatar] = useState("");

  const loadData = useCallback(async () => {
    try {
      if (!rawProviderId) {
        Alert.alert("Reviews", "Provider ID is missing.");
        router.back();
        return;
      }

      let foundProvider: ProviderRow | null = null;

      const byId = await supabase.from("transport_provider_profiles").select("*").eq("id", rawProviderId).maybeSingle();
      if (!byId.error && byId.data) foundProvider = byId.data as ProviderRow;

      if (!foundProvider) {
        const byUserId = await supabase.from("transport_provider_profiles").select("*").eq("user_id", rawProviderId).maybeSingle();
        if (!byUserId.error && byUserId.data) foundProvider = byUserId.data as ProviderRow;
      }

      if (!foundProvider) {
        const otherById = await supabase.from("berries_service_providers").select("*").eq("id", rawProviderId).maybeSingle();
        if (!otherById.error && otherById.data) foundProvider = otherById.data as ProviderRow;
      }

      if (!foundProvider) {
        const otherByUser = await supabase.from("berries_service_providers").select("*").eq("user_id", rawProviderId).maybeSingle();
        if (!otherByUser.error && otherByUser.data) foundProvider = otherByUser.data as ProviderRow;
      }

      let profileAvatar = "";
      let profileName = "";
      let profilePhone = "";
      let profileEmail = "";
      let profileCity = "";
      let profileCountry = "";

      if (foundProvider?.user_id) {
        const byProfileUser = await supabase.from("profiles").select("*").eq("user_id", foundProvider.user_id).maybeSingle();
        if (!byProfileUser.error && byProfileUser.data) {
          profileAvatar = byProfileUser.data.avatar_url || "";
          profileName = byProfileUser.data.full_name || byProfileUser.data.username || "";
          profilePhone = byProfileUser.data.phone || "";
          profileEmail = byProfileUser.data.email || "";
          profileCity = byProfileUser.data.city || "";
          profileCountry = byProfileUser.data.country || "";
        }

        if (!profileName && !profileAvatar) {
          const byProfileId = await supabase.from("profiles").select("*").eq("id", foundProvider.user_id).maybeSingle();
          if (!byProfileId.error && byProfileId.data) {
            profileAvatar = byProfileId.data.avatar_url || "";
            profileName = byProfileId.data.full_name || byProfileId.data.username || "";
            profilePhone = byProfileId.data.phone || "";
            profileEmail = byProfileId.data.email || "";
            profileCity = byProfileId.data.city || "";
            profileCountry = byProfileId.data.country || "";
          }
        }
      }

      if (!profileName && foundProvider?.email) {
        const byProfileEmail = await supabase.from("profiles").select("*").eq("email", foundProvider.email).maybeSingle();
        if (!byProfileEmail.error && byProfileEmail.data) {
          profileAvatar = byProfileEmail.data.avatar_url || "";
          profileName = byProfileEmail.data.full_name || byProfileEmail.data.username || "";
          profilePhone = byProfileEmail.data.phone || "";
          profileEmail = byProfileEmail.data.email || "";
          profileCity = byProfileEmail.data.city || "";
          profileCountry = byProfileEmail.data.country || "";
        }
      }

      let verificationSelfie = "";
      if (foundProvider?.driver_verification_id) {
        verificationSelfie = await getVerificationSelfie(foundProvider.driver_verification_id, foundProvider.id);
      }

      if (foundProvider) {
        foundProvider = {
          ...foundProvider,
          avatar_url: foundProvider.avatar_url || foundProvider.profile_image_url || foundProvider.photo_url || verificationSelfie || profileAvatar || "",
          full_name: foundProvider.full_name || profileName || foundProvider.display_name || foundProvider.name || foundProvider.profile_name || "",
          phone: foundProvider.phone || profilePhone || "",
          email: foundProvider.email || profileEmail || "",
          city: foundProvider.city || profileCity || "",
          country: foundProvider.country || profileCountry || "",
        };
      }

      setProvider(foundProvider);

      const resolvedProviderId = foundProvider?.id || rawProviderId;

      const [summaryResult, reviewsResult] = await Promise.all([
        supabase.from("berries_provider_rating_summary").select("*").eq("provider_id", resolvedProviderId).maybeSingle(),
        supabase.from("berries_service_reviews").select("*").eq("provider_id", resolvedProviderId).order("created_at", { ascending: false }).limit(200),
      ]);

      if (!summaryResult.error) setSummary((summaryResult.data || null) as SummaryRow | null);
      if (reviewsResult.error) throw reviewsResult.error;
      setReviews((reviewsResult.data || []) as ReviewRow[]);
    } catch (error: any) {
      Alert.alert("Reviews", error?.message || "Could not load reviews.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [rawProviderId]);

  useEffect(() => {
    loadData();
    const channel = supabase.channel(`berries-provider-reviews-${rawProviderId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "berries_service_reviews" }, () => loadData())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [loadData, rawProviderId]);

  const providerName = useMemo(() => {
    return provider?.display_name || provider?.profile_name || provider?.full_name || provider?.name || `Provider ${shortId(rawProviderId)}`;
  }, [provider, rawProviderId]);

  const serviceLabel = provider?.provider_type || serviceType;
  const avatar = provider?.avatar_url || "";
  const recommendationRate = useMemo(() => {
    const yes = n(summary?.recommended_count);
    const no = n(summary?.not_recommended_count);
    const total = yes + no;
    if (!total) return 0;
    return Math.round((yes / total) * 100);
  }, [summary]);
  const average = n(summary?.average_rating);

  if (loading) {
    return <SafeAreaView style={styles.center}><ActivityIndicator color={BLUE} /><Text style={styles.loadingText}>Loading reviews...</Text></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}><Icon name="chevron-left" size={22} color={DARK} /></Pressable>
        <View style={{ flex: 1 }}><Text style={styles.title}>Reviews</Text><Text style={styles.subtitle}>{clean(serviceLabel)} reputation</Text></View>
        <View style={styles.headerIcon}><Icon name={serviceIcon(serviceLabel)} size={18} color="#ffffff" /></View>
      </View>

      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadData(); }} />} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Pressable style={styles.avatar} onPress={() => avatar && setPreviewAvatar(avatar)}>
            {avatar ? <Image source={{ uri: avatar }} style={styles.avatarImage} /> : <Icon name="account" size={30} color="#ffffff" />}
          </Pressable>
          <Text style={styles.providerName}>{providerName}</Text>
          <Text style={styles.providerSub}>{clean(serviceLabel)} • {provider?.city || provider?.service_area || provider?.country || "Service area"}</Text>
          <View style={styles.ratingBig}><Icon name="star" size={22} color={AMBER} /><Text style={styles.ratingBigText}>{average ? average.toFixed(1) : "New"}</Text></View>
          <Text style={styles.reviewCount}>{n(summary?.total_reviews).toLocaleString()} customer review(s)</Text>
        </View>

        <View style={styles.statsGrid}>
          <StatCard icon="thumb-up-outline" label="Recommended" value={`${recommendationRate}%`} color={GREEN} />
          <StatCard icon="account-star" label="Total Reviews" value={`${n(summary?.total_reviews)}`} color={BLUE} />
          <StatCard icon="star-circle" label="5 Stars" value={`${n(summary?.five_star_count)}`} color={AMBER} />
          <StatCard icon="clock-check-outline" label="Last Review" value={dateText(summary?.last_review_at)} color={DARK} />
        </View>

        <View style={styles.section}>
          <View style={styles.sectionTitleRow}><Icon name="chart-bar" size={18} color={BLUE} /><Text style={styles.sectionTitle}>Rating Breakdown</Text></View>
          <Breakdown label="Overall" value={average} />
          <Breakdown label="Professionalism" value={n(summary?.professionalism_average)} />
          <Breakdown label="Communication" value={n(summary?.communication_average)} />
          <Breakdown label="Punctuality" value={n(summary?.punctuality_average)} />
          <Breakdown label="Service Quality" value={n(summary?.quality_average)} />
        </View>

        <View style={styles.section}>
          <View style={styles.sectionTitleRow}><Icon name="comment-text-outline" size={18} color={BLUE} /><Text style={styles.sectionTitle}>Customer Reviews</Text></View>
          {reviews.length === 0 ? (
            <View style={styles.emptyBox}><Icon name="comment-outline" size={26} color={MUTED} /><Text style={styles.emptyText}>No reviews yet.</Text></View>
          ) : (
            reviews.map((review) => (
              <View key={review.id} style={styles.reviewCard}>
                <View style={styles.reviewTop}>
                  <View style={styles.customerIcon}><Icon name="account-circle" size={18} color="#ffffff" /></View>
                  <View style={{ flex: 1 }}><Text style={styles.customerName}>Customer {shortId(review.customer_id)}</Text><Text style={styles.reviewDate}>{clean(review.service_type)} • {dateText(review.created_at)}</Text></View>
                  <StarLine value={n(review.overall_rating)} />
                </View>
                {review.review_text ? <Text style={styles.reviewText}>{review.review_text}</Text> : <Text style={styles.reviewTextMuted}>No written comment.</Text>}
                <View style={styles.reviewMeta}>
                  <View style={[styles.recommendPill, review.recommended ? styles.recommendYes : styles.recommendNo]}><Icon name={review.recommended ? "thumb-up-outline" : "thumb-down-outline"} size={12} color="#ffffff" /><Text style={styles.recommendPillText}>{review.recommended ? "Recommended" : "Not Recommended"}</Text></View>
                  <Text style={styles.reviewLocation}>{review.city || provider?.city || provider?.service_area || "Service area"}</Text>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {previewAvatar ? (
        <Pressable style={styles.avatarPreviewOverlay} onPress={() => setPreviewAvatar("")}>
          <Image source={{ uri: previewAvatar }} style={styles.avatarPreviewImage} resizeMode="contain" />
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

function StatCard({ icon, label, value, color }: { icon: string; label: string; value: string; color: string }) {
  return <View style={styles.statCard}><View style={[styles.statIcon, { backgroundColor: color }]}><Icon name={icon} size={16} color="#ffffff" /></View><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text></View>;
}

function Breakdown({ label, value }: { label: string; value: number }) {
  const percent = Math.max(0, Math.min(100, (n(value) / 5) * 100));
  return <View style={styles.breakdownRow}><View style={{ flex: 1 }}><Text style={styles.breakdownLabel}>{label}</Text><View style={styles.barTrack}><View style={[styles.barFill, { width: `${percent}%` }]} /></View></View><Text style={styles.breakdownValue}>{n(value).toFixed(1)}</Text></View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 8, color: MUTED, fontSize: 11, fontWeight: "800" },
  header: { backgroundColor: CARD, borderBottomWidth: 1, borderBottomColor: BORDER, paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 10 },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  headerIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  content: { padding: 12, paddingBottom: 36 },
  hero: { backgroundColor: DARK, borderRadius: 26, padding: 18, alignItems: "center" },
  avatar: { width: 68, height: 68, borderRadius: 34, backgroundColor: BLUE, alignItems: "center", justifyContent: "center", marginBottom: 10, overflow: "hidden" },
  avatarImage: { width: 68, height: 68, borderRadius: 34 },
  providerName: { color: "#ffffff", fontSize: 20, fontWeight: "900", textAlign: "center" },
  providerSub: { color: "#cbd5e1", fontSize: 10, fontWeight: "800", marginTop: 4, textAlign: "center" },
  ratingBig: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 12 },
  ratingBigText: { color: "#ffffff", fontSize: 30, fontWeight: "900" },
  reviewCount: { color: "#cbd5e1", fontSize: 10, fontWeight: "800", marginTop: 2 },
  statsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  statCard: { width: "48.8%", backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, borderRadius: 18, padding: 11 },
  statIcon: { width: 31, height: 31, borderRadius: 16, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  statValue: { color: DARK, fontSize: 14, fontWeight: "900" },
  statLabel: { color: MUTED, fontSize: 9, fontWeight: "900", marginTop: 2 },
  section: { backgroundColor: CARD, borderWidth: 1, borderColor: BORDER, borderRadius: 22, padding: 12, marginTop: 12 },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  sectionTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  breakdownRow: { flexDirection: "row", alignItems: "center", gap: 10, borderTopWidth: 1, borderTopColor: "#f1f5f9", paddingVertical: 10 },
  breakdownLabel: { color: DARK, fontSize: 11, fontWeight: "900", marginBottom: 6 },
  barTrack: { height: 8, borderRadius: 999, backgroundColor: "#e2e8f0", overflow: "hidden" },
  barFill: { height: 8, borderRadius: 999, backgroundColor: AMBER },
  breakdownValue: { width: 36, color: DARK, fontSize: 12, fontWeight: "900", textAlign: "right" },
  emptyBox: { alignItems: "center", paddingVertical: 28 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8 },
  reviewCard: { borderTopWidth: 1, borderTopColor: "#f1f5f9", paddingTop: 11, paddingBottom: 10 },
  reviewTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  customerIcon: { width: 34, height: 34, borderRadius: 17, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  customerName: { color: DARK, fontSize: 11, fontWeight: "900" },
  reviewDate: { color: MUTED, fontSize: 8, fontWeight: "800", marginTop: 2 },
  starsRow: { flexDirection: "row", gap: 1 },
  reviewText: { color: DARK, fontSize: 10, fontWeight: "800", lineHeight: 15, marginTop: 9 },
  reviewTextMuted: { color: MUTED, fontSize: 10, fontWeight: "800", fontStyle: "italic", marginTop: 9 },
  reviewMeta: { marginTop: 9, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  recommendPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 5, flexDirection: "row", alignItems: "center", gap: 4 },
  recommendYes: { backgroundColor: GREEN },
  recommendNo: { backgroundColor: RED },
  recommendPillText: { color: "#ffffff", fontSize: 8, fontWeight: "900" },
  reviewLocation: { color: MUTED, fontSize: 8, fontWeight: "900" },
  avatarPreviewOverlay: {
  ...StyleSheet.absoluteFillObject,
  backgroundColor: "rgba(0,0,0,0.88)",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 999,
},

avatarPreviewImage: {
  width: "88%",
  height: "70%",
  borderRadius: 22,
},
});
