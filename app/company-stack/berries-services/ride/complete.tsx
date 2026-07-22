// app/company-stack/berries-services/ride/complete.tsx
// Enterprise-style ride completion and review screen.
// Opens from completed ride flows and stores a provider review.

import { MaterialCommunityIcons } from "@expo/vector-icons";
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

import { supabase } from "../../../../src/lib/supabase";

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
  customer_user_id?: string | null;
  user_id?: string | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  origin_address?: string | null;
  destination_address?: string | null;
  status?: string | null;
  country_code?: string | null;
  city?: string | null;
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
  user_id?: string | null;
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

function amountText(value?: number | null, currency?: string | null) {
  if (!value) return "No amount";
  const amount = Math.round(Number(value || 0)).toLocaleString();
  return currency ? `${currency} ${amount}` : amount;
}

export default function RideCompleteScreen() {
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
  const paramServiceType = String(params.serviceType || "ride").toLowerCase();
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
    return String(request?.service_type || paramServiceType || "ride").toLowerCase();
  }, [paramServiceType, request?.service_type]);

  const serviceName = useMemo(() => clean(serviceType || "ride"), [serviceType]);

  const providerId = useMemo(() => {
    return String(
      request?.accepted_provider_id || request?.provider_id || request?.driver_id || paramProviderId || ""
    );
  }, [paramProviderId, request?.accepted_provider_id, request?.driver_id, request?.provider_id]);

  const customerId = useMemo(() => {
    return String(request?.customer_id || request?.customer_user_id || request?.user_id || paramCustomerId || "");
  }, [paramCustomerId, request?.customer_id, request?.customer_user_id, request?.user_id]);

  const serviceAmount = useMemo(() => {
    return request?.total_amount || request?.fare || request?.price || request?.estimated_fare || paramFare || null;
  }, [paramFare, request?.estimated_fare, request?.fare, request?.price, request?.total_amount]);

  const serviceCurrency = useMemo(() => {
    return request?.currency || request?.estimated_currency || paramCurrency || "";
  }, [paramCurrency, request?.currency, request?.estimated_currency]);

  const providerName = useMemo(() => {
    return provider?.display_name || provider?.full_name || provider?.name || `Provider ${shortId(providerId)}`;
  }, [provider, providerId]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      if (!authData.user) {
        Alert.alert("Login required", "Please sign in again to continue.");
        router.back();
        return;
      }

      let loadedRequest: RequestRow | null = null;

      if (requestId) {
        const { data, error } = await supabase
          .from("berries_ride_requests")
          .select("*")
          .eq("id", requestId)
          .maybeSingle();

        if (error) throw error;
        loadedRequest = (data || null) as RequestRow | null;
        setRequest(loadedRequest);
      }

      const safeProviderId =
        loadedRequest?.accepted_provider_id || loadedRequest?.provider_id || loadedRequest?.driver_id || providerId || "";

      if (safeProviderId) {
        const { data: providerData, error: providerError } = await supabase
          .from("transport_provider_profiles")
          .select("*")
          .eq("id", safeProviderId)
          .maybeSingle();

        if (!providerError) {
          const loadedProvider = (providerData || null) as ProviderRow | null;
          setProvider(loadedProvider);

          if (loadedProvider?.user_id && loadedProvider.user_id === authData.user.id) {
            const driverReturnTo = String(params.returnTo || "");
            Alert.alert(
              "Driver trip complete",
              "The review screen is for the rider. Returning to your driver dashboard.",
              [
                {
                  text: "OK",
                  onPress: () => {
                    router.replace(
                      (driverReturnTo.includes("/ride/provider/")
                        ? driverReturnTo
                        : "/company-stack/berries-services/ride/provider/dashboard") as any,
                    );
                  },
                },
              ],
            );
            return;
          }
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
          .eq("customer_id", authData.user.id)
          .maybeSingle();

        setAlreadyReviewed(Boolean(existingReview?.id));
      }
    } catch (error: any) {
      Alert.alert("Ride complete", error?.message || "Could not load ride completion details.");
    } finally {
      setLoading(false);
    }
  }, [params.returnTo, providerId, requestId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const submitReview = useCallback(async () => {
    try {
      if (!requestId) {
        Alert.alert("Missing request", "The ride request ID is missing.");
        return;
      }

      if (!providerId) {
        Alert.alert("Missing provider", "The provider could not be identified.");
        return;
      }

      setSaving(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        Alert.alert("Login required", "Please sign in again to continue.");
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
        .upsert(payload, { onConflict: "request_id,customer_id" });

      if (error) throw error;

      setAlreadyReviewed(true);
      Alert.alert("Thank you", "Your ride review has been saved.", [
        {
          text: "Continue",
          onPress: () => {
            if (params.returnTo) {
              router.replace(String(params.returnTo) as any);
            } else {
              router.replace("/company-stack/berries-services/ride" as any);
            }
          },
        },
      ]);
    } catch (error: any) {
      Alert.alert("Review failed", error?.message || "Could not save your review.");
    } finally {
      setSaving(false);
    }
  }, [communication, overall, params.returnTo, professionalism, provider?.country_code, provider?.service_area, providerId, punctuality, quality, recommended, request?.city, request?.country_code, requestId, reviewText, serviceType]);

  const skipReview = useCallback(() => {
    if (params.returnTo) {
      router.replace(String(params.returnTo) as any);
    } else {
      router.replace("/company-stack/berries-services/ride" as any);
    }
  }, [params.returnTo]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Opening ride completion...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={22} color={DARK} />
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{serviceName} Complete</Text>
            <Text style={styles.subtitle}>Professional ride wrap-up and review</Text>
          </View>

          <View style={styles.headerIcon}>
            <MaterialCommunityIcons name="car" size={20} color="#ffffff" />
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <View style={styles.heroCard}>
            <View style={styles.heroIcon}>
              <MaterialCommunityIcons name="check-decagram" size={24} color="#ffffff" />
            </View>
            <Text style={styles.heroTitle}>Trip completed successfully</Text>
            <Text style={styles.heroText}>Capture the ride details and leave a review for the provider in one place.</Text>
          </View>

          <View style={styles.providerCard}>
            <View style={styles.providerTop}>
              <View style={styles.avatar}>
                {provider?.avatar_url || provider?.profile_image_url || provider?.photo_url ? (
                  <Image source={{ uri: provider?.avatar_url || provider?.profile_image_url || provider?.photo_url || "" }} style={styles.avatarImage} />
                ) : (
                  <MaterialCommunityIcons name="account" size={24} color="#ffffff" />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.providerName}>{providerName}</Text>
                <Text style={styles.providerSub}>Provider ID {shortId(providerId)} • {serviceName}</Text>
              </View>
              <View style={styles.ratingBadge}>
                <MaterialCommunityIcons name="star" size={12} color="#ffffff" />
                <Text style={styles.ratingBadgeText}>{summary?.average_rating ? Number(summary.average_rating).toFixed(1) : "New"}</Text>
              </View>
            </View>

            <View style={styles.infoGrid}>
              <Info label="Request" value={shortId(requestId)} />
              <Info label="Route" value={request?.pickup_address ? `${request.pickup_address}` : "Pickup address"} />
              <Info label="Destination" value={request?.dropoff_address ? `${request.dropoff_address}` : "Destination"} />
              <Info label="Amount" value={amountText(serviceAmount, serviceCurrency)} />
            </View>
          </View>

          {alreadyReviewed ? (
            <View style={styles.doneCard}>
              <MaterialCommunityIcons name="check-circle" size={24} color={GREEN} />
              <Text style={styles.doneTitle}>Review already submitted</Text>
              <Text style={styles.doneText}>This ride has already been reviewed from your account.</Text>
              <Pressable style={styles.doneBtn} onPress={skipReview}>
                <Text style={styles.doneBtnText}>Return to rides</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.reviewCard}>
              <Text style={styles.sectionTitle}>Rate your ride</Text>
              <RatingRow label="Overall" value={overall} onChange={setOverall} />
              <RatingRow label="Professionalism" value={professionalism} onChange={setProfessionalism} />
              <RatingRow label="Communication" value={communication} onChange={setCommunication} />
              <RatingRow label="Punctuality" value={punctuality} onChange={setPunctuality} />
              <RatingRow label="Service Quality" value={quality} onChange={setQuality} />

              <View style={styles.recommendBox}>
                <Text style={styles.recommendTitle}>Would you recommend this ride?</Text>
                <View style={styles.recommendActions}>
                  <Pressable style={[styles.recommendBtn, recommended && styles.recommendBtnActive]} onPress={() => setRecommended(true)}>
                    <MaterialCommunityIcons name="thumb-up-outline" size={15} color={recommended ? "#ffffff" : GREEN} />
                    <Text style={[styles.recommendText, recommended && styles.recommendTextActive]}>Yes</Text>
                  </Pressable>
                  <Pressable style={[styles.recommendBtn, !recommended && styles.notRecommendActive]} onPress={() => setRecommended(false)}>
                    <MaterialCommunityIcons name="thumb-down-outline" size={15} color={!recommended ? "#ffffff" : RED} />
                    <Text style={[styles.recommendText, !recommended && styles.recommendTextActive]}>No</Text>
                  </Pressable>
                </View>
              </View>

              <Text style={styles.inputLabel}>Share a quick note</Text>
              <TextInput
                value={reviewText}
                onChangeText={setReviewText}
                placeholder="Tell others about your experience..."
                placeholderTextColor="#94a3b8"
                multiline
                style={styles.reviewInput}
              />

              <View style={styles.actions}>
                <Pressable style={styles.skipBtn} onPress={skipReview} disabled={saving}>
                  <Text style={styles.skipText}>Skip</Text>
                </Pressable>
                <Pressable style={[styles.submitBtn, saving && { opacity: 0.5 }]} onPress={submitReview} disabled={saving}>
                  {saving ? <ActivityIndicator size="small" color="#ffffff" /> : <MaterialCommunityIcons name="send" size={15} color="#ffffff" />}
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

function RatingRow({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <View style={styles.ratingRow}>
      <Text style={styles.ratingLabel}>{label}</Text>
      <View style={styles.starsRow}>
        {[1, 2, 3, 4, 5].map((star) => (
          <Pressable key={star} onPress={() => onChange(star)} hitSlop={8}>
            <MaterialCommunityIcons name={star <= value ? "star" : "star-outline"} size={27} color={star <= value ? AMBER : "#cbd5e1"} />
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
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8 },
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
  content: { padding: 12, paddingBottom: 40 },
  heroCard: {
    backgroundColor: DARK,
    borderRadius: 24,
    padding: 18,
    alignItems: "center",
  },
  heroIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: GREEN,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  heroTitle: { color: "#ffffff", fontSize: 20, fontWeight: "900" },
  heroText: { color: "#cbd5e1", fontSize: 11, fontWeight: "800", lineHeight: 16, textAlign: "center", marginTop: 6 },
  providerCard: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 22,
    padding: 12,
    marginTop: 12,
  },
  providerTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: BLUE,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarImage: { width: 46, height: 46, borderRadius: 23 },
  providerName: { color: DARK, fontSize: 14, fontWeight: "900" },
  providerSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  ratingBadge: {
    backgroundColor: AMBER,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  ratingBadgeText: { color: "#ffffff", fontSize: 9, fontWeight: "900" },
  infoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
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
  reviewCard: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 22,
    padding: 14,
    marginTop: 12,
  },
  sectionTitle: { color: DARK, fontSize: 15, fontWeight: "900" },
  ratingRow: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  ratingLabel: { color: DARK, fontSize: 12, fontWeight: "800" },
  starsRow: { flexDirection: "row", gap: 4 },
  recommendBox: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  recommendTitle: { color: DARK, fontSize: 12, fontWeight: "900" },
  recommendActions: { flexDirection: "row", gap: 8, marginTop: 8 },
  recommendBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: BG,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  recommendBtnActive: { backgroundColor: GREEN, borderColor: GREEN },
  notRecommendActive: { backgroundColor: RED, borderColor: RED },
  recommendText: { color: GREEN, fontSize: 11, fontWeight: "800" },
  recommendTextActive: { color: "#ffffff" },
  inputLabel: { color: DARK, fontSize: 12, fontWeight: "900", marginTop: 14 },
  reviewInput: {
    marginTop: 8,
    minHeight: 96,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: DARK,
    backgroundColor: BG,
    textAlignVertical: "top",
  },
  actions: { flexDirection: "row", gap: 8, marginTop: 12 },
  skipBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
    justifyContent: "center",
  },
  skipText: { color: DARK, fontSize: 12, fontWeight: "800" },
  submitBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: BLUE,
    paddingVertical: 11,
    borderRadius: 999,
  },
  submitText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
  doneCard: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 22,
    padding: 18,
    alignItems: "center",
    marginTop: 12,
  },
  doneTitle: { color: DARK, fontSize: 15, fontWeight: "900", marginTop: 8 },
  doneText: { color: MUTED, fontSize: 10, fontWeight: "800", textAlign: "center", marginTop: 4 },
  doneBtn: {
    marginTop: 12,
    backgroundColor: BLUE,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  doneBtnText: { color: "#ffffff", fontSize: 12, fontWeight: "800" },
});
