// app/company-stack/berries-services/service-feedback.tsx
// BERRIES SERVICES - GLOBAL SERVICE FEEDBACK CENTER
// Feedback + review table screen for all Berries services.
// Shows customer reviews, provider rating summaries, service filters,
// country filters and feedback records.
// This comes after service-complete.tsx and provider-review-profile.tsx.

import { MaterialCommunityIcons } from "@expo/vector-icons";

const Icon = MaterialCommunityIcons as any;

import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";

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
  id?: string;
  provider_id?: string | null;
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
  updated_at?: string | null;
};

const SERVICE_OPTIONS = [
  "all",
  "ride",
  "delivery",
  "towing",
  "ambulance",
  "logistics",
  "truck",
  "bus",
  "motorcycle",
  "electrician",
  "plumbing",
  "cleaning",
  "mechanic",
  "gardening",
  "education",
  "babysitting",
];

function n(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

function clean(value?: string | null) {
  return String(value || "unknown")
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
    <View style={styles.starLine}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Icon
          key={star}
          name={star <= safe ? "star" : "star-outline"}
          size={14}
          color={star <= safe ? AMBER : "#cbd5e1"}
        />
      ))}
    </View>
  );
}

export default function BerriesServiceFeedbackScreen() {
  const params = useLocalSearchParams<{
    serviceType?: string;
    providerId?: string;
  }>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [summaries, setSummaries] = useState<SummaryRow[]>([]);
  const [selectedService, setSelectedService] = useState(
    String(params.serviceType || "all").toLowerCase()
  );
  const [searchText, setSearchText] = useState("");
  const [activeTab, setActiveTab] = useState<"reviews" | "providers" | "insights">("reviews");

  const loadData = useCallback(async () => {
    try {
      const [reviewResult, summaryResult] = await Promise.all([
        supabase
          .from("berries_service_reviews")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(500),

        supabase
          .from("berries_provider_rating_summary")
          .select("*")
          .order("average_rating", { ascending: false })
          .limit(500),
      ]);

      if (reviewResult.error) throw reviewResult.error;
      if (summaryResult.error) throw summaryResult.error;

      setReviews((reviewResult.data || []) as ReviewRow[]);
      setSummaries((summaryResult.data || []) as SummaryRow[]);
    } catch (error: any) {
      Alert.alert("Service Feedback", error?.message || "Could not load feedback.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();

    const reviewsChannel = supabase
      .channel("berries-feedback-reviews-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_service_reviews" },
        () => loadData()
      )
      .subscribe();

    const summaryChannel = supabase
      .channel("berries-feedback-summary-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "berries_provider_rating_summary" },
        () => loadData()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(reviewsChannel);
      supabase.removeChannel(summaryChannel);
    };
  }, [loadData]);

  const filteredReviews = useMemo(() => {
    const safeSearch = searchText.trim().toLowerCase();

    return reviews.filter((item) => {
      const serviceOk =
        selectedService === "all" ||
        String(item.service_type || "").toLowerCase() === selectedService;

      const searchOk =
        !safeSearch ||
        String(item.review_text || "").toLowerCase().includes(safeSearch) ||
        String(item.city || "").toLowerCase().includes(safeSearch) ||
        String(item.country_code || "").toLowerCase().includes(safeSearch) ||
        String(item.provider_id || "").toLowerCase().includes(safeSearch);

      const providerOk =
        !params.providerId || String(item.provider_id || "") === String(params.providerId);

      return serviceOk && searchOk && providerOk;
    });
  }, [params.providerId, reviews, searchText, selectedService]);

  const providerRows = useMemo(() => {
    const providerServiceMap = new Map<string, string>();

    reviews.forEach((review) => {
      if (review.provider_id && review.service_type) {
        providerServiceMap.set(review.provider_id, review.service_type);
      }
    });

    return summaries
      .filter((item) => {
        const service = providerServiceMap.get(String(item.provider_id || ""));
        return selectedService === "all" || String(service || "").toLowerCase() === selectedService;
      })
      .sort((a, b) => n(b.average_rating) - n(a.average_rating));
  }, [reviews, selectedService, summaries]);

  const insights = useMemo(() => {
    const total = filteredReviews.length;
    const average = total
      ? filteredReviews.reduce((sum, item) => sum + n(item.overall_rating), 0) / total
      : 0;

    const recommended = filteredReviews.filter((item) => item.recommended === true).length;
    const notRecommended = filteredReviews.filter((item) => item.recommended === false).length;

    const fiveStar = filteredReviews.filter((item) => Math.round(n(item.overall_rating)) === 5).length;
    const lowReviews = filteredReviews.filter((item) => n(item.overall_rating) <= 2).length;

    return {
      total,
      average,
      recommended,
      notRecommended,
      fiveStar,
      lowReviews,
      recommendationRate: total ? Math.round((recommended / total) * 100) : 0,
    };
  }, [filteredReviews]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading feedback table...</Text>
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
          <Text style={styles.title}>Service Feedback</Text>
          <Text style={styles.subtitle}>Reviews, ratings and provider feedback table</Text>
        </View>

        <Pressable
          style={styles.refreshBtn}
          onPress={() => {
            setRefreshing(true);
            loadData();
          }}
        >
          <Icon name="refresh" size={18} color="#ffffff" />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Icon name="comment-text-outline" size={27} color="#ffffff" />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>Feedback Table</Text>
            <Text style={styles.heroText}>
              One feedback center for every Berries service. Reviews feed provider ranking, service profiles and the future Berries feed.
            </Text>
          </View>
        </View>

        <View style={styles.grid}>
          <StatCard icon="comment-text-outline" label="Reviews" value={`${insights.total}`} color={BLUE} />
          <StatCard icon="star" label="Average" value={insights.average ? insights.average.toFixed(1) : "0.0"} color={AMBER} />
          <StatCard icon="thumb-up-outline" label="Recommended" value={`${insights.recommendationRate}%`} color={GREEN} />
          <StatCard icon="alert-circle-outline" label="Low Reviews" value={`${insights.lowReviews}`} color={RED} />
        </View>

        <TextInput
          value={searchText}
          onChangeText={setSearchText}
          placeholder="Search review, city, country, provider..."
          placeholderTextColor="#94a3b8"
          style={styles.searchInput}
        />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.serviceFilters}>
          {SERVICE_OPTIONS.map((service) => {
            const active = selectedService === service;

            return (
              <Pressable
                key={service}
                style={[styles.serviceChip, active && styles.serviceChipActive]}
                onPress={() => setSelectedService(service)}
              >
                <Icon
                  name={service === "all" ? "view-grid-outline" : serviceIcon(service)}
                  size={14}
                  color={active ? "#ffffff" : DARK}
                />
                <Text style={[styles.serviceChipText, active && styles.serviceChipTextActive]}>
                  {clean(service)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.tabs}>
          <Tab title="Reviews" active={activeTab === "reviews"} onPress={() => setActiveTab("reviews")} />
          <Tab title="Providers" active={activeTab === "providers"} onPress={() => setActiveTab("providers")} />
          <Tab title="Insights" active={activeTab === "insights"} onPress={() => setActiveTab("insights")} />
        </View>

        {activeTab === "reviews" ? (
          <View style={styles.section}>
            <SectionTitle icon="comment-text-outline" title="Review Records" />

            {filteredReviews.length === 0 ? (
              <Empty text="No reviews found for this filter." />
            ) : (
              filteredReviews.map((review) => (
                <Pressable
                  key={review.id}
                  style={styles.reviewRow}
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/berries-services/provider-review-profile" as any,
                      params: {
                        providerId: review.provider_id || "",
                        serviceType: review.service_type || "service",
                      },
                    })
                  }
                >
                  <View style={styles.reviewTop}>
                    <View style={styles.rowIcon}>
                      <Icon name={serviceIcon(review.service_type)} size={16} color="#ffffff" />
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>{clean(review.service_type)}</Text>
                      <Text style={styles.rowSub}>
                        Provider {shortId(review.provider_id)} • {dateText(review.created_at)}
                      </Text>
                    </View>

                    <StarLine value={n(review.overall_rating)} />
                  </View>

                  <Text style={review.review_text ? styles.reviewText : styles.reviewMuted}>
                    {review.review_text || "No written feedback."}
                  </Text>

                  <View style={styles.metaRow}>
                    <Text style={styles.metaText}>{review.city || "Unknown city"} • {review.country_code || "Country"}</Text>
                    <View style={[styles.recommendPill, review.recommended ? styles.yesPill : styles.noPill]}>
                      <Text style={styles.recommendText}>
                        {review.recommended ? "Recommended" : "Not Recommended"}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "providers" ? (
          <View style={styles.section}>
            <SectionTitle icon="account-star" title="Provider Rating Table" />

            {providerRows.length === 0 ? (
              <Empty text="No provider rating summaries yet." />
            ) : (
              providerRows.map((provider) => (
                <Pressable
                  key={provider.provider_id || provider.id}
                  style={styles.providerRow}
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/berries-services/provider-review-profile" as any,
                      params: {
                        providerId: provider.provider_id || "",
                        serviceType: selectedService === "all" ? "service" : selectedService,
                      },
                    })
                  }
                >
                  <View style={styles.providerIcon}>
                    <Icon name="account" size={17} color="#ffffff" />
                  </View>

                  <View style={{ flex: 1 }}>
                    <Text style={styles.providerTitle}>Provider {shortId(provider.provider_id)}</Text>
                    <Text style={styles.providerSub}>
                      {n(provider.total_reviews)} review(s) • {n(provider.recommended_count)} recommended
                    </Text>
                  </View>

                  <View style={styles.scoreBox}>
                    <Icon name="star" size={14} color={AMBER} />
                    <Text style={styles.scoreText}>{n(provider.average_rating).toFixed(1)}</Text>
                  </View>
                </Pressable>
              ))
            )}
          </View>
        ) : null}

        {activeTab === "insights" ? (
          <View style={styles.section}>
            <SectionTitle icon="chart-bar" title="Feedback Insights" />
            <Insight label="Total review records" value={`${insights.total}`} />
            <Insight label="Average rating" value={insights.average.toFixed(2)} />
            <Insight label="Five-star reviews" value={`${insights.fiveStar}`} />
            <Insight label="Recommended count" value={`${insights.recommended}`} />
            <Insight label="Not recommended count" value={`${insights.notRecommended}`} />
            <Insight label="Low review alerts" value={`${insights.lowReviews}`} />
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({
  icon,
  label,
  value,
  color,
}: {
  icon: string;
  label: string;
  value: string;
  color: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: color }]}>
        <Icon name={icon} size={16} color="#ffffff" />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Tab({ title, active, onPress }: { title: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.tab, active && styles.tabActive]} onPress={onPress}>
      <Text style={[styles.tabText, active && styles.tabTextActive]}>{title}</Text>
    </Pressable>
  );
}

function SectionTitle({ icon, title }: { icon: string; title: string }) {
  return (
    <View style={styles.sectionTitleRow}>
      <Icon name={icon} size={18} color={BLUE} />
      <Text style={styles.sectionTitle}>{title}</Text>
    </View>
  );
}

function Insight({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.insightRow}>
      <Text style={styles.insightLabel}>{label}</Text>
      <Text style={styles.insightValue}>{value}</Text>
    </View>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <View style={styles.emptyBox}>
      <Icon name="inbox-outline" size={25} color={MUTED} />
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 8, color: MUTED, fontSize: 11, fontWeight: "800" },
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
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  content: { padding: 12, paddingBottom: 36 },
  hero: {
    backgroundColor: DARK,
    borderRadius: 24,
    padding: 15,
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
  },
  heroIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: { color: "#ffffff", fontSize: 17, fontWeight: "900" },
  heroText: { color: "#cbd5e1", fontSize: 10, fontWeight: "800", lineHeight: 15, marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 11 },
  statCard: {
    width: "48.8%",
    backgroundColor: CARD,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 11,
  },
  statIcon: {
    width: 31,
    height: 31,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  statValue: { color: DARK, fontSize: 14, fontWeight: "900" },
  statLabel: { color: MUTED, fontSize: 9, fontWeight: "900", marginTop: 2 },
  searchInput: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: DARK,
    fontSize: 11,
    fontWeight: "800",
    marginTop: 12,
  },
  serviceFilters: { gap: 7, paddingTop: 10, paddingBottom: 2 },
  serviceChip: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  serviceChipActive: { backgroundColor: DARK, borderColor: DARK },
  serviceChipText: { color: DARK, fontSize: 9, fontWeight: "900" },
  serviceChipTextActive: { color: "#ffffff" },
  tabs: {
    backgroundColor: "#e2e8f0",
    borderRadius: 999,
    padding: 3,
    flexDirection: "row",
    marginTop: 12,
  },
  tab: { flex: 1, borderRadius: 999, paddingVertical: 8, alignItems: "center" },
  tabActive: { backgroundColor: DARK },
  tabText: { color: MUTED, fontSize: 10, fontWeight: "900" },
  tabTextActive: { color: "#ffffff" },
  section: {
    backgroundColor: CARD,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    marginTop: 12,
  },
  sectionTitleRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 10 },
  sectionTitle: { color: DARK, fontSize: 13, fontWeight: "900" },
  reviewRow: {
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 11,
  },
  reviewTop: { flexDirection: "row", alignItems: "center", gap: 9 },
  rowIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { color: DARK, fontSize: 11, fontWeight: "900" },
  rowSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  starLine: { flexDirection: "row", gap: 1 },
  reviewText: { color: DARK, fontSize: 10, fontWeight: "800", lineHeight: 15, marginTop: 9 },
  reviewMuted: { color: MUTED, fontSize: 10, fontWeight: "800", fontStyle: "italic", marginTop: 9 },
  metaRow: { marginTop: 9, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  metaText: { flex: 1, color: MUTED, fontSize: 8, fontWeight: "900" },
  recommendPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 5 },
  yesPill: { backgroundColor: GREEN },
  noPill: { backgroundColor: RED },
  recommendText: { color: "#ffffff", fontSize: 8, fontWeight: "900" },
  providerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 11,
  },
  providerIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: DARK,
    alignItems: "center",
    justifyContent: "center",
  },
  providerTitle: { color: DARK, fontSize: 11, fontWeight: "900" },
  providerSub: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
  scoreBox: { flexDirection: "row", alignItems: "center", gap: 3 },
  scoreText: { color: DARK, fontSize: 12, fontWeight: "900" },
  insightRow: {
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
    paddingVertical: 10,
    flexDirection: "row",
    justifyContent: "space-between",
  },
  insightLabel: { color: MUTED, fontSize: 10, fontWeight: "800" },
  insightValue: { color: DARK, fontSize: 10, fontWeight: "900" },
  emptyBox: { alignItems: "center", paddingVertical: 28 },
  emptyText: { color: MUTED, fontSize: 11, fontWeight: "800", marginTop: 8, textAlign: "center" },
});
