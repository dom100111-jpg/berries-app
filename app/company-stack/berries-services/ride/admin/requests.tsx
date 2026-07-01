// app/company-stack/berries-services/ride/admin/requests.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";

type AdminRequest = {
  id: string;
  provider_id?: string | null;
  driver_id?: string | null;
  title?: string | null;
  type?: string | null;
  category?: string | null;
  message?: string | null;
  description?: string | null;
  status?: string | null;
  priority?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProviderRow = {
  id: string;
  full_name?: string | null;
  name?: string | null;
  phone?: string | null;
  email?: string | null;
};

const BLUE = "#0f67ff";
const BG = "#f7fbff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

function formatDate(date?: string | null) {
  if (!date) return "No date";
  return new Date(date).toLocaleDateString();
}

function cleanStatus(status?: string | null) {
  const value = String(status || "open").replace(/_/g, " ");
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function isOpen(status?: string | null) {
  return ["open", "new", "pending", "review", "under_review"].includes(
    String(status || "open").toLowerCase()
  );
}

function isResolved(status?: string | null) {
  return ["resolved", "closed", "completed"].includes(String(status || "").toLowerCase());
}

function isUrgent(priority?: string | null) {
  return ["high", "urgent", "critical"].includes(String(priority || "").toLowerCase());
}

function getDriverName(provider?: ProviderRow) {
  return provider?.full_name || provider?.name || "Driver";
}

function getRequestIcon(type?: string | null, category?: string | null) {
  const value = `${type || ""} ${category || ""}`.toLowerCase();

  if (value.includes("wallet") || value.includes("saving") || value.includes("payout")) {
    return "wallet-outline";
  }

  if (value.includes("location") || value.includes("gps") || value.includes("map")) {
    return "map-marker-radius-outline";
  }

  if (value.includes("app") || value.includes("bug") || value.includes("technical")) {
    return "cellphone-cog";
  }

  if (value.includes("profile") || value.includes("vehicle")) {
    return "account-edit-outline";
  }

  return "clipboard-text-outline";
}

export default function RideAdminRequests() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requests, setRequests] = useState<AdminRequest[]>([]);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [missingTable, setMissingTable] = useState(false);

  const loadRequests = useCallback(async () => {
    try {
      setMissingTable(false);

      const [{ data: requestData, error: requestError }, { data: providerData, error: providerError }] =
        await Promise.all([
          supabase
            .from("transport_admin_requests")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(500),
          supabase
            .from("transport_provider_profiles")
            .select("id,full_name,phone,email")
            .limit(1000),
        ]);

      if (providerError) throw providerError;

      if (requestError) {
        setMissingTable(true);
        setRequests([]);
      } else {
        setRequests((requestData || []) as AdminRequest[]);
      }

      setProviders((providerData || []) as ProviderRow[]);
    } catch (e: any) {
      Alert.alert("Admin requests error", e?.message || "Failed to load admin requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const providerMap = useMemo(() => {
    const map: Record<string, ProviderRow> = {};
    providers.forEach((p) => {
      map[String(p.id)] = p;
    });
    return map;
  }, [providers]);

  const summary = useMemo(() => {
    return {
      total: requests.length,
      open: requests.filter((r) => isOpen(r.status)).length,
      urgent: requests.filter((r) => isUrgent(r.priority)).length,
      resolved: requests.filter((r) => isResolved(r.status)).length,
    };
  }, [requests]);

  const grouped = useMemo(() => {
    return {
      urgent: requests.filter((r) => isUrgent(r.priority)),
      open: requests.filter((r) => isOpen(r.status)),
      resolved: requests.filter((r) => isResolved(r.status)),
    };
  }, [requests]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadRequests();
  }, [loadRequests]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={BLUE} />
          <Text style={styles.loadingText}>Loading admin requests...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color={TEXT} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Admin Requests</Text>
          <Text style={styles.subtitle}>Driver support requests sent to administration</Text>
        </View>

        <Pressable style={styles.iconBtn} onPress={loadRequests}>
          <MaterialCommunityIcons name="refresh" size={18} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.grid}>
          <SummaryCard icon="clipboard-text-outline" label="Total" value={summary.total} />
          <SummaryCard icon="folder-open-outline" label="Open" value={summary.open} />
          <SummaryCard icon="alert-octagon-outline" label="Urgent" value={summary.urgent} />
          <SummaryCard icon="check-circle-outline" label="Resolved" value={summary.resolved} />
        </View>

        {missingTable ? (
          <View style={styles.noticeCard}>
            <MaterialCommunityIcons name="database-alert-outline" size={18} color={BLUE} />
            <Text style={styles.noticeText}>
              The table transport_admin_requests is not created yet. This page is ready, but driver
              admin requests will show after the backend table is added.
            </Text>
          </View>
        ) : null}

        <View style={styles.noticeCard}>
          <MaterialCommunityIcons name="information-outline" size={18} color={BLUE} />
          <Text style={styles.noticeText}>
            This page is only for driver requests to admin, such as wallet help, payout questions,
            app issues, GPS problems, profile help or vehicle update support.
          </Text>
        </View>

        <RequestSection title="Urgent Requests" icon="alert-octagon-outline">
          {grouped.urgent.length === 0 ? (
            <EmptyText text="No urgent driver requests." />
          ) : (
            grouped.urgent.map((item) => (
              <RequestCard
                key={item.id}
                request={item}
                provider={providerMap[String(item.provider_id || item.driver_id || "")]}
              />
            ))
          )}
        </RequestSection>

        <RequestSection title="Open Requests" icon="folder-open-outline">
          {grouped.open.length === 0 ? (
            <EmptyText text="No open driver requests." />
          ) : (
            grouped.open.map((item) => (
              <RequestCard
                key={item.id}
                request={item}
                provider={providerMap[String(item.provider_id || item.driver_id || "")]}
              />
            ))
          )}
        </RequestSection>

        <RequestSection title="Resolved Requests" icon="check-decagram-outline">
          {grouped.resolved.length === 0 ? (
            <EmptyText text="No resolved requests yet." />
          ) : (
            grouped.resolved.slice(0, 20).map((item) => (
              <RequestCard
                key={item.id}
                request={item}
                provider={providerMap[String(item.provider_id || item.driver_id || "")]}
              />
            ))
          )}
        </RequestSection>

        <View style={{ height: 28 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function SummaryCard({
  icon,
  label,
  value,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.summaryCard}>
      <View style={styles.summaryIcon}>
        <MaterialCommunityIcons name={icon} size={17} color={BLUE} />
      </View>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function RequestSection({
  title,
  icon,
  children,
}: {
  title: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionIcon}>
          <MaterialCommunityIcons name={icon} size={16} color={BLUE} />
        </View>
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function EmptyText({ text }: { text: string }) {
  return (
    <View style={styles.emptyBox}>
      <MaterialCommunityIcons name="check-circle-outline" size={22} color={BLUE} />
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

function RequestCard({ request, provider }: { request: AdminRequest; provider?: ProviderRow }) {
  const title = request.title || request.category || request.type || "Driver admin request";
  const message = request.message || request.description || "No request details added yet.";

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.cardIcon}>
          <MaterialCommunityIcons
            name={getRequestIcon(request.type, request.category)}
            size={17}
            color={BLUE}
          />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.cardSub} numberOfLines={1}>
            {getDriverName(provider)} • {formatDate(request.created_at)}
          </Text>
        </View>

        <View style={isResolved(request.status) ? styles.doneBadge : styles.openBadge}>
          <Text style={isResolved(request.status) ? styles.doneText : styles.openText}>
            {cleanStatus(request.status)}
          </Text>
        </View>
      </View>

      <Text style={styles.message} numberOfLines={3}>
        {message}
      </Text>

      <View style={styles.detailRow}>
        <SmallInfo label="Driver Phone" value={provider?.phone || "Not saved"} />
        <SmallInfo label="Priority" value={request.priority || "Normal"} />
      </View>
    </View>
  );
}

function SmallInfo({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.smallInfo}>
      <Text style={styles.smallLabel}>{label}</Text>
      <Text style={styles.smallValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: BG,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: "700",
    color: MUTED,
  },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },
  title: {
    fontSize: 15,
    fontWeight: "900",
    color: TEXT,
  },
  subtitle: {
    marginTop: 1,
    fontSize: 10,
    fontWeight: "700",
    color: MUTED,
  },
  content: {
    padding: 12,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  summaryCard: {
    width: "48%",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  summaryIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
    marginBottom: 8,
  },
  summaryValue: {
    fontSize: 15,
    fontWeight: "900",
    color: TEXT,
  },
  summaryLabel: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: "700",
    color: MUTED,
  },
  noticeCard: {
    marginTop: 12,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
    flexDirection: "row",
    gap: 9,
  },
  noticeText: {
    flex: 1,
    fontSize: 10,
    lineHeight: 15,
    color: MUTED,
    fontWeight: "700",
  },
  section: {
    marginTop: 12,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  sectionIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: TEXT,
  },
  emptyBox: {
    alignItems: "center",
    paddingVertical: 18,
  },
  emptyText: {
    marginTop: 6,
    fontSize: 10,
    color: MUTED,
    fontWeight: "700",
    textAlign: "center",
  },
  card: {
    marginTop: 9,
    borderRadius: 15,
    padding: 11,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#e5efff",
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  cardIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },
  cardTitle: {
    fontSize: 12,
    fontWeight: "900",
    color: TEXT,
  },
  cardSub: {
    marginTop: 2,
    fontSize: 9,
    fontWeight: "700",
    color: MUTED,
  },
  openBadge: {
    backgroundColor: "#fff7ed",
    borderColor: "#fed7aa",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  openText: {
    fontSize: 9,
    fontWeight: "900",
    color: "#c2410c",
  },
  doneBadge: {
    backgroundColor: "#eff6ff",
    borderColor: "#bfdbfe",
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  doneText: {
    fontSize: 9,
    fontWeight: "900",
    color: BLUE,
  },
  message: {
    marginTop: 9,
    fontSize: 10,
    lineHeight: 15,
    color: "#475569",
    fontWeight: "600",
  },
  detailRow: {
    marginTop: 10,
    flexDirection: "row",
    gap: 6,
  },
  smallInfo: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: "#e5efff",
  },
  smallLabel: {
    fontSize: 8,
    fontWeight: "700",
    color: MUTED,
  },
  smallValue: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: "900",
    color: TEXT,
  },
});