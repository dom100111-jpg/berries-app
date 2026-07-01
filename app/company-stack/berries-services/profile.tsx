// app/company-stack/berries-services/profile.tsx
// BERRIES SERVICES - MY PROFILE
// One profile page only. No redirects. No provider-profile.tsx.
// If this user is a provider, the provider service and private rating progress show here.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { router } from "expo-router";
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
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f7fbff";
const CARD = "#ffffff";
const BORDER = "#dbeafe";
const STAR_TARGET = 10000;

type UserProfile = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  username?: string | null;
  phone?: string | null;
  email?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  city?: string | null;
  country?: string | null;
};

type ProviderService = {
  id: string;
  user_id?: string | null;
  service_type: string;
  title: string;
  area?: string | null;
  status?: string | null;
  is_available?: boolean | null;
  is_approved?: boolean | null;
  icon: string;
  avatar_url?: string | null;
  driver_verification_id?: string | null;
};

type RatingSummary = {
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
  last_review_at?: string | null;
};

function n(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function clean(value?: string | null) {
  if (!value) return "Service";
  return String(value)
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function serviceIcon(service?: string | null) {
  const s = String(service || "").toLowerCase();
  if (s === "ride") return "car";
  if (s === "delivery") return "truck-delivery-outline";
  if (s === "towing") return "tow-truck";
  if (s === "ambulance") return "ambulance";
  if (s === "logistics") return "warehouse";
  if (s === "bus") return "bus";
  if (s === "truck") return "truck-outline";
  if (s === "motorcycle") return "motorbike";
  if (s === "electrician") return "lightning-bolt-outline";
  if (s === "plumbing") return "pipe-wrench";
  if (s === "cleaning") return "broom";
  if (s === "mechanic") return "wrench-outline";
  if (s === "gardening") return "flower-outline";
  if (s === "nursing") return "medical-bag";
  if (s === "education") return "school-outline";
  if (s === "private-teacher") return "school-outline";
  if (s === "babysitting") return "baby-face-outline";
  return "briefcase-outline";
}

function starProgress(totalReviews: number) {
  const rewardStars = Math.floor(totalReviews / STAR_TARGET);
  const current = totalReviews % STAR_TARGET;
  const percent = Math.min(100, (current / STAR_TARGET) * 100);
  return { rewardStars, current, target: STAR_TARGET, percent };
}

function Stars({ value, size = 15 }: { value: number; size?: number }) {
  const rounded = Math.round(value || 0);
  return (
    <View style={styles.starsRow}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Icon key={star} name={star <= rounded ? "star" : "star-outline"} size={size} color={star <= rounded ? AMBER : "#cbd5e1"} />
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


export default function BerriesServicesMyProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [services, setServices] = useState<ProviderService[]>([]);
  const [ratings, setRatings] = useState<Record<string, RatingSummary>>({});
  const [previewAvatar, setPreviewAvatar] = useState("");

  const loadProfile = useCallback(async () => {
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = authData.user;
      if (!user) {
        router.replace("/auth/login" as any);
        return;
      }

      const userId = user.id;
      const email = user.email || "";

      let profileRow: any = null;

      const byId = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
      if (!byId.error && byId.data) profileRow = byId.data;

      if (!profileRow) {
        const byUserId = await supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle();
        if (!byUserId.error && byUserId.data) profileRow = byUserId.data;
      }

      if (!profileRow && email) {
        const byEmail = await supabase.from("profiles").select("*").eq("email", email).maybeSingle();
        if (!byEmail.error && byEmail.data) profileRow = byEmail.data;
      }

      const nextProfile: UserProfile = {
        id: profileRow?.id || userId,
        user_id: profileRow?.user_id || userId,
        full_name: profileRow?.full_name || profileRow?.username || user.user_metadata?.full_name || email.split("@")[0] || "Berries User",
        username: profileRow?.username || "",
        phone: profileRow?.phone || "",
        email: email || profileRow?.email || "",
        avatar_url: profileRow?.avatar_url || user.user_metadata?.avatar_url || user.user_metadata?.picture || "",
        profile_image_url: profileRow?.profile_image_url || "",
        city: profileRow?.city || "",
        country: profileRow?.country || "",
      };
      if (nextProfile.avatar_url) {
        nextProfile.avatar_url = await cacheProfileImage(nextProfile.avatar_url, nextProfile.id);
      } else if (nextProfile.profile_image_url) {
        nextProfile.avatar_url = await cacheProfileImage(nextProfile.profile_image_url, nextProfile.id);
      }
      setProfile(nextProfile);

      const nextServices: ProviderService[] = [];

      let rideProviders: any[] = [];
      const rideByUserId = await supabase
        .from("transport_provider_profiles")
        .select("*")
        .eq("user_id", userId);
      if (!rideByUserId.error && rideByUserId.data?.length) rideProviders = rideByUserId.data;

      if (!rideProviders.length && email) {
        const rideByEmail = await supabase
          .from("transport_provider_profiles")
          .select("*")
          .eq("email", email);
        if (!rideByEmail.error && rideByEmail.data?.length) rideProviders = rideByEmail.data;
      }

      for (const rideProvider of rideProviders) {
        const selfie = await getVerificationSelfie(rideProvider.driver_verification_id, rideProvider.id);
        nextServices.push({
          id: rideProvider.id,
          user_id: rideProvider.user_id,
          service_type: "ride",
          title: "Ride Provider",
          area: rideProvider.city || rideProvider.service_area || rideProvider.country || "Ride service area",
          status: rideProvider.verification_status || rideProvider.status || (rideProvider.is_approved || rideProvider.approved ? "approved" : "pending"),
          is_available: rideProvider.is_available,
          is_approved: rideProvider.is_approved || rideProvider.approved,
          icon: "car",
          avatar_url: selfie || rideProvider.avatar_url || "",
          driver_verification_id: rideProvider.driver_verification_id || null,
        });
      }

      let otherProviders: any[] = [];
      const serviceByUserId = await supabase
        .from("berries_service_providers")
        .select("*")
        .eq("user_id", userId);
      if (!serviceByUserId.error && serviceByUserId.data?.length) otherProviders = serviceByUserId.data;

      if (!otherProviders.length && email) {
        const serviceByEmail = await supabase
          .from("berries_service_providers")
          .select("*")
          .eq("email", email);
        if (!serviceByEmail.error && serviceByEmail.data?.length) otherProviders = serviceByEmail.data;
      }

      otherProviders.forEach((item: any) => {
        const service = item.service_type || item.provider_type || "service";
        nextServices.push({
          id: item.id,
          user_id: item.user_id,
          service_type: service,
          title: `${clean(service)} Provider`,
          area: item.city || item.service_area || item.country || "Service area",
          status: item.verification_status || item.status || (item.is_approved || item.approved ? "approved" : "pending"),
          is_available: item.is_available,
          is_approved: item.is_approved || item.approved,
          icon: serviceIcon(service),
        });
      });

      setServices(nextServices);

      const providerIds = nextServices.map((item) => item.id).filter(Boolean);
      if (providerIds.length) {
        const { data: ratingRows } = await supabase
          .from("berries_provider_rating_summary")
          .select("*")
          .in("provider_id", providerIds);

        const map: Record<string, RatingSummary> = {};
        (ratingRows || []).forEach((row: any) => {
          map[row.provider_id] = row;
        });
        setRatings(map);
      } else {
        setRatings({});
      }
    } catch (error: any) {
      Alert.alert("Profile", error?.message || "Could not load your profile.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const avatar = profile?.avatar_url || services.find((item) => item.avatar_url)?.avatar_url || "";
  const isProvider = services.length > 0;

  const totalRatings = useMemo(() => {
    return services.reduce((sum, service) => {
      const summary = ratings[service.id];
      return sum + n(summary?.total_reviews);
    }, 0);
  }, [ratings, services]);

  const combinedProgress = starProgress(totalRatings);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Opening your profile...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <Icon name="chevron-left" size={22} color={DARK} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Profile</Text>
          <Text style={styles.sub}>{isProvider ? "Your service provider account" : "Your Berries account"}</Text>
        </View>

        <Pressable style={styles.refreshBtn} onPress={loadProfile}>
          <Icon name="refresh" size={18} color="#ffffff" />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadProfile(); }} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            {avatar ? <Image source={{ uri: avatar }} style={styles.avatarImage} /> : <Icon name="account-outline" size={34} color={BLUE} />}
          </View>

          <Text style={styles.name}>{profile?.full_name || "Berries User"}</Text>
          <Text style={styles.email}>{profile?.email || "No email"}</Text>

          <View style={[styles.accountBadge, isProvider ? styles.providerBadge : styles.normalBadge]}>
            <Icon name={isProvider ? "briefcase-check-outline" : "account-outline"} size={14} color={isProvider ? GREEN : BLUE} />
            <Text style={[styles.accountBadgeText, { color: isProvider ? GREEN : BLUE }]}>
              {isProvider ? "Service Provider" : "Customer Account"}
            </Text>
          </View>
        </View>

        {isProvider ? (
          <View style={styles.providerSummaryCard}>
            <View style={styles.providerSummaryTop}>
              <Icon name="shield-star-outline" size={20} color={GREEN} />
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionTitle}>Private Provider Progress</Text>
                <Text style={styles.sectionSub}>Only you can see the exact rating progress count.</Text>
              </View>
            </View>

            <View style={styles.progressRow}>
              <Text style={styles.progressBig}>{combinedProgress.current.toLocaleString()}</Text>
              <Text style={styles.progressSmall}>/ {combinedProgress.target.toLocaleString()} to next reward star</Text>
            </View>

            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${combinedProgress.percent}%` }]} />
            </View>

            <View style={styles.privateStats}>
              <SmallStat label="Reward Stars" value={`${combinedProgress.rewardStars}`} icon="star-circle" />
              <SmallStat label="Total Ratings" value={totalRatings.toLocaleString()} icon="account-star-outline" />
              <SmallStat label="Services" value={`${services.length}`} icon="briefcase-outline" />
            </View>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account Details</Text>
          <InfoRow icon="account-outline" label="Name" value={profile?.full_name || "Not saved"} />
          <InfoRow icon="phone-outline" label="Phone" value={profile?.phone || "Not saved"} />
          <InfoRow icon="email-outline" label="Email" value={profile?.email || "Not saved"} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>{isProvider ? "My Services" : "Provider Tools"}</Text>

          {isProvider ? (
            services.map((service) => {
              const summary = ratings[service.id];
              const reviews = n(summary?.total_reviews);
              const average = n(summary?.average_rating);
              const progress = starProgress(reviews);

              return (
                <View key={`${service.service_type}-${service.id}`} style={styles.serviceCard}>
                  <View style={styles.serviceTop}>
                    <View style={styles.serviceIcon}><Icon name={service.icon} size={18} color={BLUE} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.serviceTitle}>{service.title}</Text>
                      <Text style={styles.serviceSub}>{service.area || "Service area"}</Text>
                    </View>
                    <View style={[styles.statusPill, service.is_available ? styles.onlinePill : styles.offlinePill]}>
                      <Text style={[styles.statusText, service.is_available ? styles.onlineText : styles.offlineText]}>{service.is_available ? "Online" : clean(service.status || "Offline")}</Text>
                    </View>
                  </View>

                  <View style={styles.ratingLine}>
                    <Stars value={average} />
                    <Text style={styles.ratingText}>{average ? average.toFixed(1) : "New"}</Text>
                    <Text style={styles.ratingPrivateText}>{reviews.toLocaleString()} private ratings</Text>
                  </View>

                  <View style={styles.miniProgressTrack}><View style={[styles.miniProgressFill, { width: `${progress.percent}%` }]} /></View>

                  <View style={styles.serviceActions}>
                    <Pressable
                      style={styles.serviceActionBtn}
                      onPress={() => router.push({ pathname: "/company-stack/berries-services/provider-review-profile" as any, params: { providerId: service.id, serviceType: service.service_type, own: "true" } })}
                    >
                      <Icon name="eye-outline" size={15} color={BLUE} />
                      <Text style={styles.serviceActionText}>View Public Profile</Text>
                    </Pressable>
                    {service.service_type === "ride" ? (
                      <Pressable style={styles.serviceActionBtn} onPress={() => router.push("/company-stack/berries-services/ride/provider/dashboard" as any)}>
                        <Icon name="view-dashboard-outline" size={15} color={BLUE} />
                        <Text style={styles.serviceActionText}>Dashboard</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })
          ) : (
            <View style={styles.emptyProvider}>
              <Icon name="briefcase-plus-outline" size={28} color="#94a3b8" />
              <Text style={styles.emptyTitle}>You are not a service provider yet</Text>
              <Text style={styles.emptyText}>Register as a provider to offer services and receive public ratings.</Text>
              <Pressable style={styles.becomeProviderBtn} onPress={() => router.push("/company-stack/berries-services" as any)}><Text style={styles.becomeProviderText}>Explore Services</Text></Pressable>
            </View>
          )}
        </View>

        <Pressable style={styles.action} onPress={() => router.push("/company-stack/berries-services" as any)}>
          <Icon name="apps" size={17} color={BLUE} />
          <Text style={styles.actionText}>Back to Berries Services</Text>
          <Icon name="chevron-right" size={18} color={MUTED} />
        </Pressable>
      </ScrollView>

      {previewAvatar ? (
        <Pressable style={styles.avatarPreviewOverlay} onPress={() => setPreviewAvatar("")}>
          <Image source={{ uri: previewAvatar }} style={styles.avatarPreviewImage} resizeMode="contain" />
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

function InfoRow({ icon, label, value }: { icon: string; label: string; value: string }) {
  return <View style={styles.row}><Icon name={icon} size={16} color={BLUE} /><Text style={styles.rowLabel}>{label}</Text><Text style={styles.rowValue} numberOfLines={1}>{value}</Text></View>;
}

function SmallStat({ label, value, icon }: { label: string; value: string; icon: string }) {
  return <View style={styles.smallStat}><Icon name={icon} size={16} color={BLUE} /><Text style={styles.smallStatValue}>{value}</Text><Text style={styles.smallStatLabel}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8 },
  header: { paddingHorizontal: 14, paddingVertical: 10, backgroundColor: CARD, borderBottomWidth: 1, borderBottomColor: BORDER, flexDirection: "row", alignItems: "center", gap: 10 },
  title: { fontSize: 16, fontWeight: "900", color: DARK },
  sub: { marginTop: 1, fontSize: 10, fontWeight: "700", color: MUTED },
  refreshBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  content: { padding: 10, paddingBottom: 28 },
  profileCard: { backgroundColor: CARD, borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 16, alignItems: "center" },
  avatar: { width: 68, height: 68, borderRadius: 34, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImage: { width: 68, height: 68, borderRadius: 34 },
  name: { marginTop: 10, fontSize: 15, fontWeight: "900", color: DARK },
  email: { marginTop: 3, fontSize: 10, fontWeight: "700", color: MUTED },
  accountBadge: { marginTop: 10, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, flexDirection: "row", alignItems: "center", gap: 5 },
  providerBadge: { backgroundColor: "#ecfdf5", borderWidth: 1, borderColor: "#bbf7d0" },
  normalBadge: { backgroundColor: "#eff6ff", borderWidth: 1, borderColor: "#bfdbfe" },
  accountBadgeText: { fontSize: 10, fontWeight: "900" },
  providerSummaryCard: { marginTop: 10, backgroundColor: "#ecfdf5", borderWidth: 1, borderColor: "#bbf7d0", borderRadius: 18, padding: 12 },
  providerSummaryTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  sectionTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  sectionSub: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  progressRow: { marginTop: 12, flexDirection: "row", alignItems: "flex-end", gap: 5 },
  progressBig: { color: GREEN, fontSize: 28, fontWeight: "900" },
  progressSmall: { color: MUTED, fontSize: 10, fontWeight: "900", paddingBottom: 5 },
  progressTrack: { marginTop: 8, height: 10, borderRadius: 999, backgroundColor: "#d1fae5", overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 999, backgroundColor: GREEN },
  privateStats: { marginTop: 10, flexDirection: "row", gap: 8 },
  smallStat: { flex: 1, backgroundColor: CARD, borderRadius: 14, borderWidth: 1, borderColor: "#bbf7d0", padding: 9 },
  smallStatValue: { color: DARK, fontSize: 14, fontWeight: "900", marginTop: 4 },
  smallStatLabel: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 1 },
  section: { marginTop: 10, backgroundColor: CARD, borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 10 },
  row: { minHeight: 42, borderBottomWidth: 1, borderBottomColor: "#eef4ff", flexDirection: "row", alignItems: "center", gap: 8 },
  rowLabel: { width: 70, fontSize: 10, fontWeight: "800", color: MUTED },
  rowValue: { flex: 1, fontSize: 10, fontWeight: "900", color: DARK },
  serviceCard: { borderTopWidth: 1, borderTopColor: "#eef4ff", paddingTop: 10, marginTop: 10 },
  serviceTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  serviceIcon: { width: 35, height: 35, borderRadius: 18, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center" },
  serviceTitle: { color: DARK, fontSize: 12, fontWeight: "900" },
  serviceSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  statusPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 5 },
  onlinePill: { backgroundColor: "#dcfce7" },
  offlinePill: { backgroundColor: "#f1f5f9" },
  statusText: { fontSize: 8, fontWeight: "900" },
  onlineText: { color: GREEN },
  offlineText: { color: MUTED },
  ratingLine: { marginTop: 8, flexDirection: "row", alignItems: "center", gap: 6 },
  starsRow: { flexDirection: "row", alignItems: "center", gap: 1 },
  ratingText: { color: DARK, fontSize: 11, fontWeight: "900" },
  ratingPrivateText: { color: MUTED, fontSize: 9, fontWeight: "800" },
  miniProgressTrack: { marginTop: 8, height: 8, backgroundColor: "#e2e8f0", borderRadius: 999, overflow: "hidden" },
  miniProgressFill: { height: "100%", backgroundColor: BLUE, borderRadius: 999 },
  serviceActions: { marginTop: 9, flexDirection: "row", gap: 8 },
  serviceActionBtn: { flex: 1, minHeight: 36, borderRadius: 999, borderWidth: 1, borderColor: BORDER, backgroundColor: "#ffffff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  serviceActionText: { color: BLUE, fontSize: 9, fontWeight: "900" },
  emptyProvider: { alignItems: "center", paddingVertical: 18 },
  emptyTitle: { marginTop: 8, color: DARK, fontSize: 12, fontWeight: "900" },
  emptyText: { marginTop: 3, color: MUTED, fontSize: 10, fontWeight: "800", textAlign: "center" },
  becomeProviderBtn: { marginTop: 12, backgroundColor: BLUE, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  becomeProviderText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  action: { marginTop: 10, backgroundColor: CARD, borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 13, flexDirection: "row", alignItems: "center", gap: 8 },
  actionText: { flex: 1, fontSize: 11, fontWeight: "900", color: DARK },
  avatarPreviewOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.88)", alignItems: "center", justifyContent: "center", zIndex: 999, elevation: 999 },
  avatarPreviewImage: { width: "92%", height: "80%" },

});
