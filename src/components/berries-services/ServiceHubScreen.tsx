import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useServiceAdmin } from "../../lib/admin-guard";
import { supabase } from "../../lib/supabase";

const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const AMBER = "#f59e0b";
const RED = "#ef4444";

type ServiceHubProps = {
  serviceType: string;
  title: string;
  providerTitle: string;
  description: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  color?: string;
  dashboardPath: string;
  registerPath: string;
  requestPath?: string;
};

type ClientJob = {
  id: string;
  status?: string | null;
  address?: string | null;
  description?: string | null;
  city?: string | null;
  country_code?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

function statusColor(status?: string | null) {
  if (status === "approved") return GREEN;
  if (status === "rejected" || status === "suspended") return RED;
  return AMBER;
}

function statusLabel(status?: string | null) {
  if (status === "approved") return "Verified";
  if (status === "rejected") return "Rejected";
  if (status === "suspended") return "Suspended";
  return "Pending";
}

function cleanServiceLabel(value: string) {
  return value.replace(/-/g, " ").replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function cleanStatus(value?: string | null) {
  return String(value || "requested")
    .replace(/_/g, " ")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function jobStatusColor(status?: string | null, fallback = AMBER) {
  const safe = String(status || "").toLowerCase();
  if (safe === "completed" || safe === "finished" || safe === "finalized" || safe === "done") return GREEN;
  if (safe === "cancelled" || safe === "canceled" || safe === "rejected" || safe === "failed" || safe === "disputed") return RED;
  if (safe === "accepted" || safe === "en_route" || safe === "arrived" || safe === "in_progress") return fallback;
  return AMBER;
}

function isActiveJob(status?: string | null) {
  return !["completed", "finished", "finalized", "done", "cancelled", "canceled", "rejected", "failed", "disputed"].includes(String(status || "").toLowerCase());
}

function formatJobDate(value?: string | null) {
  if (!value) return "No date";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "No date";
  return date.toLocaleString([], { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function serviceAdminPath(serviceType: string) {
  return `/company-stack/berries-services/${serviceType}/admin`;
}

export default function ServiceHubScreen({
  serviceType,
  title,
  providerTitle,
  description,
  icon,
  color = "#0f67ff",
  dashboardPath,
  registerPath,
  requestPath,
}: ServiceHubProps) {
  const [provider, setProvider] = useState<any>(null);
  const [clientJobs, setClientJobs] = useState<ClientJob[]>([]);
  const [loading, setLoading] = useState(true);
  const adminScope = useServiceAdmin(serviceType);
  const adminPath = serviceAdminPath(serviceType);
  const clientDashboardEnabled = !["bus", "delivery", "ride"].includes(serviceType);

  const loadDashboard = useCallback(async () => {
    try {
      setLoading(true);
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) {
        setProvider(null);
        setClientJobs([]);
        return;
      }

      const [providerResult, jobsResult] = await Promise.all([
        supabase
          .from("berries_provider_registrations")
          .select("id, full_name, verification_status, is_available, rating, total_jobs, city, country_code")
          .eq("user_id", uid)
          .eq("service_type", serviceType)
          .maybeSingle(),
        clientDashboardEnabled
          ? supabase
              .from("berries_provider_jobs")
              .select("id,status,address,description,city,country_code,created_at,updated_at")
              .eq("customer_id", uid)
              .eq("service_type", serviceType)
              .order("created_at", { ascending: false })
              .limit(50)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (providerResult.error) throw providerResult.error;
      if (jobsResult.error) throw jobsResult.error;

      setProvider(providerResult.data || null);
      setClientJobs((jobsResult.data || []) as ClientJob[]);
    } catch {
      setProvider(null);
      setClientJobs([]);
    } finally {
      setLoading(false);
    }
  }, [clientDashboardEnabled, serviceType]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!adminScope.loading && adminScope.isAdmin) {
      router.replace(adminPath as any);
    }
  }, [adminPath, adminScope.isAdmin, adminScope.loading]);

  const openRequest = useCallback(() => {
    const targetPath =
      requestPath ||
      (serviceType === "bus"
        ? "/company-stack/berries-services/requests"
        : `/company-stack/berries-services/${serviceType}/request`);
    router.push({
      pathname: targetPath as any,
      params: { serviceType },
    });
  }, [requestPath, serviceType]);

  const openTracking = useCallback((jobId: string) => {
    router.push(`/company-stack/berries-services/${serviceType}/tracking?jobId=${jobId}` as any);
  }, [serviceType]);

  if (loading || adminScope.loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={color} />
          <Text style={styles.loadingText}>
            {adminScope.isAdmin ? "Opening admin dashboard..." : "Loading service..."}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (adminScope.isAdmin) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
          </Pressable>
          <Text style={styles.headerTitle}>{title}</Text>
          <View style={styles.backBtn} />
        </View>

        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <View style={styles.providerBanner}>
            <View style={[styles.providerIcon, { backgroundColor: color }]}>
              <MaterialCommunityIcons name="shield-account-outline" size={28} color="#ffffff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.providerName}>{cleanServiceLabel(serviceType)} Admin Dashboard</Text>
              <Text style={styles.ratingText}>{adminScope.scopeLabel}</Text>
            </View>
          </View>

          <Pressable style={[styles.primaryBtn, { backgroundColor: color }]} onPress={() => router.replace(adminPath as any)}>
            <MaterialCommunityIcons name="view-dashboard" size={22} color="#ffffff" />
            <Text style={styles.primaryBtnText}>Open Admin Dashboard</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const approved = provider?.verification_status === "approved";
  const providerStatusColor = statusColor(provider?.verification_status);
  const activeJobs = clientJobs.filter((job) => isActiveJob(job.status));
  const pastJobs = clientJobs.filter((job) => !isActiveJob(job.status));

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={styles.headerTitle}>{title}</Text>
        <View style={styles.backBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
        {approved ? (
          <>
            <View style={styles.providerBanner}>
              <View style={[styles.providerIcon, { backgroundColor: color }]}>
                <MaterialCommunityIcons name={icon} size={28} color="#ffffff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.providerName}>{provider.full_name || providerTitle}</Text>
                <View style={styles.providerMetaRow}>
                  <View style={[styles.badge, { backgroundColor: `${GREEN}18` }]}>
                    <MaterialCommunityIcons name="check-circle" size={12} color={GREEN} />
                    <Text style={[styles.badgeText, { color: GREEN }]}>Verified</Text>
                  </View>
                  {provider.city ? (
                    <Text style={styles.ratingText}>
                      {provider.city}{provider.country_code ? `, ${provider.country_code}` : ""}
                    </Text>
                  ) : null}
                </View>
              </View>
            </View>

            <Pressable style={[styles.primaryBtn, { backgroundColor: color }]} onPress={() => router.push(dashboardPath as any)}>
              <MaterialCommunityIcons name="view-dashboard" size={22} color="#ffffff" />
              <Text style={styles.primaryBtnText}>Go to Provider Dashboard</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.hero}>
              <View style={[styles.heroIcon, { backgroundColor: color }]}>
                <MaterialCommunityIcons name={icon} size={40} color="#ffffff" />
              </View>
              <Text style={styles.heroTitle}>{title}</Text>
              <Text style={styles.heroSub}>{description}</Text>
            </View>

            {provider ? (
              <View style={[styles.statusCard, { borderColor: `${providerStatusColor}55` }]}>
                <MaterialCommunityIcons name="clock-check-outline" size={18} color={providerStatusColor} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.statusTitle, { color: providerStatusColor }]}>
                    Provider application {statusLabel(provider.verification_status).toLowerCase()}
                  </Text>
                  <Text style={styles.statusText}>
                    Your {providerTitle} dashboard opens after this service/location is approved.
                  </Text>
                </View>
              </View>
            ) : null}

            <Pressable style={[styles.primaryBtn, { backgroundColor: color }]} onPress={openRequest}>
              <MaterialCommunityIcons name="plus-circle-outline" size={24} color="#ffffff" />
              <View style={{ flex: 1 }}>
                <Text style={styles.requestTitle}>Request {providerTitle}</Text>
                <Text style={styles.requestSub}>Get help from approved providers</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color="rgba(255,255,255,0.7)" />
            </Pressable>
          </>
        )}

        {clientDashboardEnabled ? (
          <View style={styles.clientPanel}>
            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionTitle}>My Requests</Text>
                <Text style={styles.sectionSub}>Current and past {providerTitle.toLowerCase()} requests</Text>
              </View>
              <Pressable style={[styles.smallAction, { borderColor: `${color}55` }]} onPress={loadDashboard}>
                <MaterialCommunityIcons name="refresh" size={16} color={color} />
              </Pressable>
            </View>

            {clientJobs.length === 0 ? (
              <View style={styles.emptyRequests}>
                <MaterialCommunityIcons name="clipboard-text-outline" size={30} color="#94a3b8" />
                <Text style={styles.emptyTitle}>No requests yet</Text>
                <Text style={styles.emptyText}>When you request this service, it will stay here until finished.</Text>
              </View>
            ) : (
              <>
                {activeJobs.length ? (
                  <View style={styles.requestGroup}>
                    <Text style={styles.groupTitle}>Current</Text>
                    {activeJobs.map((job) => (
                      <Pressable key={job.id} style={styles.requestCard} onPress={() => openTracking(job.id)}>
                        <View style={styles.requestTop}>
                          <View style={[styles.jobBadge, { backgroundColor: `${jobStatusColor(job.status, color)}18` }]}>
                            <Text style={[styles.jobBadgeText, { color: jobStatusColor(job.status, color) }]}>
                              {cleanStatus(job.status)}
                            </Text>
                          </View>
                          <Text style={styles.requestDate}>{formatJobDate(job.created_at)}</Text>
                        </View>
                        <Text style={styles.requestName} numberOfLines={2}>{job.description || `${providerTitle} request`}</Text>
                        <Text style={styles.requestMeta} numberOfLines={1}>
                          {job.city || "City"}{job.country_code ? `, ${job.country_code}` : ""}{job.address ? ` · ${job.address}` : ""}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                {pastJobs.length ? (
                  <View style={styles.requestGroup}>
                    <Text style={styles.groupTitle}>History</Text>
                    {pastJobs.slice(0, 8).map((job) => (
                      <Pressable key={job.id} style={styles.requestCard} onPress={() => openTracking(job.id)}>
                        <View style={styles.requestTop}>
                          <View style={[styles.jobBadge, { backgroundColor: `${jobStatusColor(job.status, color)}18` }]}>
                            <Text style={[styles.jobBadgeText, { color: jobStatusColor(job.status, color) }]}>
                              {cleanStatus(job.status)}
                            </Text>
                          </View>
                          <Text style={styles.requestDate}>{formatJobDate(job.created_at)}</Text>
                        </View>
                        <Text style={styles.requestName} numberOfLines={2}>{job.description || `${providerTitle} request`}</Text>
                        <Text style={styles.requestMeta} numberOfLines={1}>
                          {job.city || "City"}{job.country_code ? `, ${job.country_code}` : ""}{job.address ? ` · ${job.address}` : ""}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </>
            )}
          </View>
        ) : null}

        {!approved ? (
          <Pressable style={[styles.registerLink, { borderColor: `${color}40` }]} onPress={() => router.push(registerPath as any)}>
            <MaterialCommunityIcons name="briefcase-plus-outline" size={18} color={color} />
            <Text style={[styles.registerLinkText, { color }]}>Become a {providerTitle} Provider</Text>
          </Pressable>
        ) : null}

        <View style={{ height: 60 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: { fontSize: 12, fontWeight: "700", color: MUTED },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingTop: Platform.OS === "ios" ? 0 : 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  body: { padding: 14, paddingBottom: 30 },
  hero: { alignItems: "center", paddingVertical: 30 },
  heroIcon: { width: 80, height: 80, borderRadius: 40, alignItems: "center", justifyContent: "center", marginBottom: 16 },
  heroTitle: { fontSize: 22, fontWeight: "900", color: TEXT, textAlign: "center" },
  heroSub: { marginTop: 6, fontSize: 13, fontWeight: "600", color: MUTED, textAlign: "center", paddingHorizontal: 20, lineHeight: 18 },
  primaryBtn: { flexDirection: "row", alignItems: "center", gap: 14, borderRadius: 18, padding: 16, marginTop: 10 },
  primaryBtnText: { fontSize: 13, fontWeight: "900", color: "#ffffff" },
  requestTitle: { fontSize: 15, fontWeight: "900", color: "#ffffff" },
  requestSub: { fontSize: 10, fontWeight: "700", color: "rgba(255,255,255,0.75)", marginTop: 2 },
  registerLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 16, paddingVertical: 14, borderRadius: 16, borderWidth: 1.5, backgroundColor: "#ffffff" },
  registerLinkText: { fontSize: 13, fontWeight: "900" },
  providerBanner: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#ffffff", borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  providerIcon: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  providerName: { fontSize: 16, fontWeight: "900", color: TEXT },
  providerMetaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 9, fontWeight: "900" },
  ratingText: { fontSize: 11, fontWeight: "700", color: MUTED },
  statusCard: { flexDirection: "row", gap: 10, backgroundColor: "#ffffff", borderWidth: 1, borderRadius: 16, padding: 12, marginBottom: 12 },
  statusTitle: { fontSize: 12, fontWeight: "900" },
  statusText: { marginTop: 2, fontSize: 10, lineHeight: 14, color: MUTED, fontWeight: "700" },
  clientPanel: { marginTop: 16, backgroundColor: "#ffffff", borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 12 },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10 },
  sectionTitle: { fontSize: 14, fontWeight: "900", color: TEXT },
  sectionSub: { marginTop: 2, fontSize: 10, lineHeight: 14, fontWeight: "700", color: MUTED },
  smallAction: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", borderWidth: 1, backgroundColor: "#ffffff" },
  emptyRequests: { alignItems: "center", paddingVertical: 18, paddingHorizontal: 12 },
  emptyTitle: { marginTop: 6, fontSize: 14, fontWeight: "900", color: TEXT, textAlign: "center" },
  emptyText: { marginTop: 3, fontSize: 10, lineHeight: 15, fontWeight: "700", color: MUTED, textAlign: "center" },
  requestGroup: { marginTop: 4 },
  groupTitle: { marginBottom: 7, fontSize: 11, fontWeight: "900", color: MUTED, textTransform: "uppercase" },
  requestCard: { borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "#f8fafc", padding: 11, marginBottom: 8 },
  requestTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6 },
  jobBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
  jobBadgeText: { fontSize: 9, fontWeight: "900" },
  requestDate: { fontSize: 9, fontWeight: "800", color: MUTED },
  requestName: { fontSize: 12, lineHeight: 17, fontWeight: "900", color: TEXT },
  requestMeta: { marginTop: 4, fontSize: 10, fontWeight: "700", color: MUTED },
});
