// app/company-stack/berries-services/service-complete.tsx
// BERRIES SERVICES - GLOBAL SERVICE COMPLETE / REVIEW SCREEN
// One completion + rating screen for every Berries service.
// Works for Ride, Delivery, Towing, Ambulance, Electrician, Plumbing,
// Cleaning, Gardening, Education, Babysitting and future services.
// Reads service_type/requestId/providerId from route params.
// Saves rating into berries_service_reviews.
// Provider rating summary updates automatically from SQL trigger.

import { MaterialCommunityIcons } from "@expo/vector-icons";

const Icon = MaterialCommunityIcons as any;

import { router, useLocalSearchParams } from "expo-router";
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

import { supabase } from "../../../src/lib/supabase";
import { safeInsertAuditLog } from "../../../src/lib/auditLogger";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";

type RequestRow = {
  id: string;
  service_type?: string | null;
  provider_id?: string | null;
  driver_id?: string | null;
  accepted_provider_id?: string | null;
  customer_id?: string | null;
  user_id?: string | null;
  status?: string | null;
  country_code?: string | null;
  city?: string | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  origin_address?: string | null;
  destination_address?: string | null;
  total_amount?: number | null;
  fare?: number | null;
  price?: number | null;
  estimated_fare?: number | null;
  estimated_currency?: string | null;
  currency?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProviderRow = {
  id: string;
  full_name?: string | null;
  display_name?: string | null;
  name?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
  service_area?: string | null;
  country_code?: string | null;
};

type RatingSummary = {
  provider_id: string;
  total_reviews?: number | null;
  average_rating?: number | null;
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

function n(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function serviceIcon(service?: string | null) {
  const safe = String(service || "").toLowerCase();

  if (safe === "ride") return "car";
  if (safe === "delivery") return "truck-delivery-outline";
  if (safe === "towing") return "tow-truck";
  if (safe === "ambulance") return "ambulance";
  if (safe === "logistics") return "warehouse";
  if (safe === "truck") return "truck-outline";
  if (safe === "bus") return "bus";
  if (safe === "motorcycle") return "motorbike";
  if (safe === "electrician") return "lightning-bolt-outline";
  if (safe === "plumbing") return "pipe-wrench";
  if (safe === "cleaning") return "broom";
  if (safe === "mechanic") return "wrench-outline";
  if (safe === "gardening") return "flower-outline";
  if (safe === "education") return "school-outline";
  if (safe === "babysitting") return "baby-face-outline";
  if (safe === "nursing") return "medical-bag";

  return "briefcase-check-outline";
}

function requestTableForService(service?: string | null) {
  const safe = String(service || "").toLowerCase();

  if (safe === "ride" || safe === "berriesride" || safe === "berries_ride") {
    return "berries_ride_requests";
  }

  // Future global service requests table.
  return "berries_service_requests";
}

function providerTableForService(service?: string | null) {
  const safe = String(service || "").toLowerCase();

  if (safe === "ride" || safe === "berriesride" || safe === "berries_ride") {
    return "transport_provider_profiles";
  }

  // Future global provider table.
  return "berries_service_providers";
}

function amountText(value?: number | null, currency?: string | null) {
  if (!value) return "No amount";
  const amount = Math.round(Number(value || 0)).toLocaleString();
  return currency ? `${currency} ${amount}` : amount;
}

export default function BerriesServiceCompleteScreen() {
  const params = useLocalSearchParams<{
    requestId?: string;
    serviceType?: string;
    providerId?: string;
    customerId?: string;
    fare?: string;
    currency?: string;
    returnTo?: string;
  }>();

  const requestId = String(params.requestId || "");
  const paramServiceType = String(params.serviceType || "service").toLowerCase();
  const paramProviderId = params.providerId ? String(params.providerId) : "";
  const paramCustomerId = params.customerId ? String(params.customerId) : "";
  const paramFare = params.fare ? Number(params.fare) : null;
  const paramCurrency = params.currency ? String(params.currency) : ""; 

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [request, setRequest] = useState<RequestRow | null>(null);
  const [provider, setProvider] = useState<ProviderRow | null>(null);
  const [summary, setSummary] = useState<RatingSummary | null>(null);
  const [alreadyReviewed, setAlreadyReviewed] = useState(false);

  const [overall, setOverall] = useState(5);
  const [professionalism, setProfessionalism] = useState(5);
  const [communication, setCommunication] = useState(5);
  const [punctuality, setPunctuality] = useState(5);
  const [quality, setQuality] = useState(5);
  const [recommended, setRecommended] = useState(true);
  const [reviewText, setReviewText] = useState("");

  const serviceType = useMemo(() => {
    return String(request?.service_type || paramServiceType || "service").toLowerCase();
  }, [paramServiceType, request?.service_type]);

  const providerId = useMemo(() => {
    return String(request?.accepted_provider_id || request?.provider_id || request?.driver_id || paramProviderId || "");
  }, [paramProviderId, request?.accepted_provider_id, request?.driver_id, request?.provider_id]);

  const serviceName = useMemo(() => clean(serviceType), [serviceType]);

  const serviceAmount = useMemo(() => {
    return (
      request?.total_amount ||
      request?.fare ||
      request?.price ||
      request?.estimated_fare ||
      paramFare ||
      null
    );
  }, [paramFare, request?.estimated_fare, request?.fare, request?.price, request?.total_amount]);

  const serviceCurrency = useMemo(() => {
    return request?.currency || request?.estimated_currency || paramCurrency || "";
  }, [paramCurrency, request?.currency, request?.estimated_currency]);

  const providerName = useMemo(() => {
    return (
      provider?.display_name ||
      provider?.full_name ||
      provider?.name ||
      `Provider ${shortId(providerId)}`
    );
  }, [provider, providerId]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        Alert.alert("Login required", "Please login again.");
        router.back();
        return;
      }

      let loadedRequest: RequestRow | null = null;

      if (requestId) {
        const table = requestTableForService(paramServiceType);

        const { data, error } = await supabase
          .from(table)
          .select("*")
          .eq("id", requestId)
          .maybeSingle();

        if (error && table !== "berries_service_requests") throw error;

        loadedRequest = (data || null) as RequestRow | null;

        // Fallback: sometimes serviceType param is not sent correctly.
        if (!loadedRequest && table !== "berries_ride_requests") {
          const rideResult = await supabase
            .from("berries_ride_requests")
            .select("*")
            .eq("id", requestId)
            .maybeSingle();

          if (!rideResult.error) {
            loadedRequest = (rideResult.data || null) as RequestRow | null;
          }
        }

        setRequest(loadedRequest);
      }

      const safeProviderId =
        loadedRequest?.accepted_provider_id ||
        loadedRequest?.provider_id ||
        loadedRequest?.driver_id ||
        paramProviderId ||
        "";

      if (safeProviderId) {
        const providerTable = providerTableForService(
          loadedRequest?.service_type || paramServiceType
        );

        const { data: providerData, error: providerError } = await supabase
          .from(providerTable)
          .select("*")
          .eq("id", safeProviderId)
          .maybeSingle();

        if (!providerError) {
          setProvider((providerData || null) as ProviderRow | null);
        }

        const { data: summaryData } = await supabase
          .from("berries_provider_rating_summary")
          .select("*")
          .eq("provider_id", safeProviderId)
          .maybeSingle();

        setSummary((summaryData || null) as RatingSummary | null);
      }

      if (requestId) {
        const { data: existingReview } = await supabase
          .from("berries_service_reviews")
          .select("id")
          .eq("request_id", requestId)
          .eq("customer_id", user.id)
          .maybeSingle();

        setAlreadyReviewed(Boolean(existingReview?.id));
      }
    } catch (error: any) {
      Alert.alert("Service Complete", error?.message || "Could not load completion screen.");
    } finally {
      setLoading(false);
    }
  }, [paramProviderId, paramServiceType, requestId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const submitReview = useCallback(async () => {
    try {
      if (!requestId) {
        Alert.alert("Missing request", "Request ID is missing.");
        return;
      }

      if (!providerId) {
        Alert.alert("Missing provider", "Provider ID is missing.");
        return;
      }

      setSaving(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        Alert.alert("Login required", "Please login again.");
        return;
      }

      const payload = {
        request_id: requestId,
        service_type: serviceType,
        customer_id: user.id,
        provider_id: providerId,

        overall_rating: overall,
        professionalism_rating: professionalism,
        communication_rating: communication,
        punctuality_rating: punctuality,
        quality_rating: quality,

        recommended,
        review_text: reviewText.trim() || null,

        country_code: request?.country_code || provider?.country_code || null,
        city: request?.city || provider?.service_area || null,
      };

      const { error } = await supabase
        .from("berries_service_reviews")
        .upsert(payload, {
          onConflict: "request_id,customer_id",
        });

      if (error) throw error;

      await safeInsertAuditLog({
        action_type: "service_review_submitted",
        actor_id: user.id,
        actor_role: "customer",
        target_id: providerId,
        target_type: "provider",
        notes: `${serviceName} review submitted for request ${shortId(requestId)} with ${overall} stars.`,
      });

      setAlreadyReviewed(true);

      Alert.alert("Thank you", "Your review has been saved.", [
        {
          text: "OK",
          onPress: () => {
            if (params.returnTo) {
              router.replace(String(params.returnTo) as any);
            } else {
              router.replace("/company-stack/berries-services" as any);
            }
          },
        },
      ]);
    } catch (error: any) {
      Alert.alert("Review failed", error?.message || "Could not save review.");
    } finally {
      setSaving(false);
    }
  }, [
    communication,
    overall,
    params.returnTo,
    professionalism,
    provider?.country_code,
    provider?.service_area,
    providerId,
    punctuality,
    quality,
    recommended,
    request?.city,
    request?.country_code,
    requestId,
    reviewText,
    serviceName,
    serviceType,
  ]);

  const skipReview = useCallback(() => {
    if (params.returnTo) {
      router.replace(String(params.returnTo) as any);
    } else {
      router.replace("/company-stack/berries-services" as any);
    }
  }, [params.returnTo]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Opening service completion...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Icon name="chevron-left" size={22} color={DARK} />
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{serviceName} Complete</Text>
            <Text style={styles.subtitle}>Rate your service provider</Text>
          </View>

          <View style={styles.headerIcon}>
            <Icon name={serviceIcon(serviceType)} size={18} color="#ffffff" />
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.successCard}>
            <View style={styles.successIcon}>
              <Icon name="check" size={30} color="#ffffff" />
            </View>

            <Text style={styles.successTitle}>{serviceName} Finished</Text>
            <Text style={styles.successText}>
              Thank you for using Berries. Your review helps customers choose trusted providers.
            </Text>
          </View>

          <View style={styles.providerCard}>
            <View style={styles.providerTop}>
              <View style={styles.providerAvatar}>
                {provider?.avatar_url || provider?.profile_image_url || provider?.photo_url ? (
                  <Image
                    source={{ uri: provider.avatar_url || provider.profile_image_url || provider.photo_url || "" }}
                    style={styles.providerAvatarImage}
                  />
                ) : (
                  <Icon name="account" size={24} color="#ffffff" />
                )}
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.providerName}>{providerName}</Text>
                <Text style={styles.providerSub}>
                  Provider ID {shortId(providerId)} • {serviceName}
                </Text>
              </View>

              <View style={styles.ratingBadge}>
                <Icon name="star" size={13} color="#ffffff" />
                <Text style={styles.ratingBadgeText}>
                  {summary?.average_rating ? Number(summary.average_rating).toFixed(1) : "New"}
                </Text>
              </View>
            </View>

            <View style={styles.tripBox}>
              <Info label="Request" value={shortId(requestId)} />
              <Info label="Country" value={request?.country_code || provider?.country_code || "Unknown"} />
              <Info label="City" value={request?.city || provider?.service_area || "Unknown"} />
              <Info
                label="Amount"
                value={amountText(serviceAmount, serviceCurrency)}
              />
            </View>
          </View>

          {alreadyReviewed ? (
            <View style={styles.alreadyBox}>
              <Icon name="check-decagram" size={22} color={GREEN} />
              <Text style={styles.alreadyTitle}>Review already submitted</Text>
              <Text style={styles.alreadyText}>
                Thank you. This request already has your review.
              </Text>

              <Pressable style={styles.doneBtn} onPress={skipReview}>
                <Text style={styles.doneBtnText}>Go Back To Berries Services</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.reviewCard}>
              <Text style={styles.sectionTitle}>Rate Your Experience</Text>

              <RatingRow label="Overall" value={overall} onChange={setOverall} />
              <RatingRow label="Professionalism" value={professionalism} onChange={setProfessionalism} />
              <RatingRow label="Communication" value={communication} onChange={setCommunication} />
              <RatingRow label="Punctuality" value={punctuality} onChange={setPunctuality} />
              <RatingRow label="Service Quality" value={quality} onChange={setQuality} />

              <View style={styles.recommendBox}>
                <Text style={styles.recommendTitle}>Would you recommend this provider?</Text>

                <View style={styles.recommendActions}>
                  <Pressable
                    style={[styles.recommendBtn, recommended && styles.recommendBtnActive]}
                    onPress={() => setRecommended(true)}
                  >
                    <Icon name="thumb-up-outline" size={15} color={recommended ? "#ffffff" : GREEN} />
                    <Text style={[styles.recommendText, recommended && styles.recommendTextActive]}>
                      Yes
                    </Text>
                  </Pressable>

                  <Pressable
                    style={[styles.recommendBtn, !recommended && styles.notRecommendActive]}
                    onPress={() => setRecommended(false)}
                  >
                    <Icon name="thumb-down-outline" size={15} color={!recommended ? "#ffffff" : RED} />
                    <Text style={[styles.recommendText, !recommended && styles.recommendTextActive]}>
                      No
                    </Text>
                  </Pressable>
                </View>
              </View>

              <Text style={styles.inputLabel}>Write a review</Text>
              <TextInput
                value={reviewText}
                onChangeText={setReviewText}
                placeholder={`Tell others about this ${serviceName.toLowerCase()} provider...`}
                placeholderTextColor="#94a3b8"
                multiline
                style={styles.reviewInput}
              />

              <View style={styles.actions}>
                <Pressable style={styles.skipBtn} onPress={skipReview} disabled={saving}>
                  <Text style={styles.skipText}>Skip</Text>
                </Pressable>

                <Pressable
                  style={[styles.submitBtn, saving && { opacity: 0.5 }]}
                  onPress={submitReview}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Icon name="send" size={15} color="#ffffff" />
                  )}
                  <Text style={styles.submitText}>{saving ? "Saving..." : "Submit Review"}</Text>
                </Pressable>
              </View>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function RatingRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <View style={styles.ratingRow}>
      <Text style={styles.ratingLabel}>{label}</Text>

      <View style={styles.starsRow}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Pressable key={star} onPress={() => onChange(star)} hitSlop={8}>
            <Icon
              name={star <= value ? "star" : "star-outline"}
              size={29}
              color={star <= value ? AMBER : "#cbd5e1"}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoBox}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: {
    flex: 1,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    color: MUTED,
    fontSize: 11,
    fontWeight: "800",
    marginTop: 8,
  },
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
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  content: { padding: 12, paddingBottom: 38 },
  successCard: {
    backgroundColor: DARK,
    borderRadius: 26,
    padding: 18,
    alignItems: "center",
  },
  successIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  successTitle: { color: "#ffffff", fontSize: 21, fontWeight: "900" },
  successText: {
    color: "#cbd5e1",
    fontSize: 11,
    fontWeight: "800",
    lineHeight: 16,
    textAlign: "center",
    marginTop: 6,
  },
  providerCard: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 22,
    padding: 12,
    marginTop: 12,
  },
  providerTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  providerAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  providerAvatarImage: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  providerName: { color: DARK, fontSize: 14, fontWeight: "900" },
  providerSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  ratingBadge: {
    backgroundColor: AMBER,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  ratingBadgeText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  tripBox: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  infoBox: {
    width: "48%",
    backgroundColor: BG,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 9,
  },
  infoLabel: { color: MUTED, fontSize: 8, fontWeight: "900" },
  infoValue: { color: DARK, fontSize: 10, fontWeight: "900", marginTop: 2 },
  alreadyBox: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 22,
    padding: 18,
    alignItems: "center",
    marginTop: 12,
  },
  alreadyTitle: { color: DARK, fontSize: 15, fontWeight: "900", marginTop: 8 },
  alreadyText: {
    color: MUTED,
    fontSize: 10,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 4,
  },
  doneBtn: {
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 11,
    marginTop: 13,
  },
  doneBtnText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  reviewCard: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 22,
    padding: 12,
    marginTop: 12,
  },
  sectionTitle: { color: DARK, fontSize: 15, fontWeight: "900", marginBottom: 10 },
  ratingRow: {
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 10,
  },
  ratingLabel: { color: DARK, fontSize: 12, fontWeight: "900", marginBottom: 6 },
  starsRow: { flexDirection: "row", gap: 9 },
  recommendBox: {
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 18,
    padding: 11,
    marginTop: 8,
  },
  recommendTitle: { color: DARK, fontSize: 12, fontWeight: "900", marginBottom: 9 },
  recommendActions: { flexDirection: "row", gap: 8 },
  recommendBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: CARD,
    borderRadius: 999,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 5,
  },
  recommendBtnActive: { backgroundColor: GREEN, borderColor: GREEN },
  notRecommendActive: { backgroundColor: RED, borderColor: RED },
  recommendText: { color: DARK, fontSize: 10, fontWeight: "900" },
  recommendTextActive: { color: "#ffffff" },
  inputLabel: {
    color: MUTED,
    fontSize: 9,
    fontWeight: "900",
    marginTop: 12,
    marginBottom: 6,
  },
  reviewInput: {
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    minHeight: 105,
    paddingHorizontal: 11,
    paddingVertical: 10,
    textAlignVertical: "top",
    color: DARK,
    fontSize: 12,
    fontWeight: "800",
  },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  skipBtn: {
    flex: 1,
    backgroundColor: "#e2e8f0",
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
  },
  skipText: { color: DARK, fontSize: 10, fontWeight: "900" },
  submitBtn: {
    flex: 1.5,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  submitText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
});
