// app/company-stack/berries-services/ride/admin/disputes.tsx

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

type DisputeRow = {
  id: string;
  request_id?: string | null;
  ride_request_id?: string | null;
  reported_by?: string | null;
  reported_by_id?: string | null;
  reporter_id?: string | null;
  against_id?: string | null;
  customer_id?: string | null;
  provider_id?: string | null;
  driver_id?: string | null;
  type?: string | null;
  category?: string | null;
  reason?: string | null;
  title?: string | null;
  description?: string | null;
  status?: string | null;
  priority?: string | null;
  amount?: number | null;
  currency?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type RequestRow = {
  id: string;
  status?: string | null;
  customer_id?: string | null;
  user_id?: string | null;
  provider_id?: string | null;
  accepted_provider_id?: string | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  estimated_fare?: number | null;
  fare?: number | null;
  currency?: string | null;
  created_at?: string | null;
};

const BLUE = "#0f67ff";
const BG = "#f7fbff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

function shortId(id?: string | null) {
  if (!id) return "Unknown";
  return id.length > 10 ? `${id.slice(0, 8)}...` : id;
}

function formatDate(date?: string | null) {
  if (!date) return "No date";
  return new Date(date).toLocaleDateString();
}

function money(value?: number | null, currency = "TWD") {
  return `${currency} ${Math.round(Number(value || 0)).toLocaleString()}`;
}

function cleanStatus(status?: string | null) {
  const value = String(status || "open").replace(/_/g, " ");
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function isOpen(status?: string | null) {
  return ["open", "pending", "review", "under_review", "new"].includes(
    String(status || "open").toLowerCase()
  );
}

function isResolved(status?: string | null) {
  return ["resolved", "closed", "completed"].includes(String(status || "").toLowerCase());
}

function isFinancial(type?: string | null, category?: string | null) {
  const value = `${type || ""} ${category || ""}`.toLowerCase();
  return value.includes("money") || value.includes("payment") || value.includes("wallet") || value.includes("fare");
}

export default function RideAdminDisputes() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [disputes, setDisputes] = useState<DisputeRow[]>([]);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [missingTable, setMissingTable] = useState(false);

  const loadDisputes = useCallback(async () => {
    try {
      setMissingTable(false);

      const [{ data: disputeData, error: disputeError }, { data: requestData, error: requestError }] =
        await Promise.all([
          supabase.from("transport_disputes").select("*").order("created_at", { ascending: false }).limit(500),
          supabase
            .from("transport_requests")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(500),
        ]);

      if (requestError) throw requestError;

      if (disputeError) {
        setMissingTable(true);
        setDisputes([]);
      } else {
        setDisputes((disputeData || []) as DisputeRow[]);
      }

      setRequests((requestData || []) as RequestRow[]);
    } catch (e: any) {
      Alert.alert("Disputes error", e?.message || "Failed to load ride disputes.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDisputes();
  }, [loadDisputes]);

  const requestMap = useMemo(() => {
    const map: Record<string, RequestRow> = {};
    requests.forEach((r) => {
      map[String(r.id)] = r;
    });
    return map;
  }, [requests]);

  const summary = useMemo(() => {
    return {
      total: disputes.length,
      open: disputes.filter((d) => isOpen(d.status)).length,
      resolved: disputes.filter((d) => isResolved(d.status)).length,
      financial: disputes.filter((d) => isFinancial(d.type, d.category)).length,
    };
  }, [disputes]);

  const grouped = useMemo(() => {
    return {
      urgent: disputes.filter((d) =>
        ["high", "urgent", "critical"].includes(String(d.priority || "").toLowerCase())
      ),
      open: disputes.filter((d) => isOpen(d.status)),
      financial: disputes.filter((d) => isFinancial(d.type, d.category)),
      resolved: disputes.filter((d) => isResolved(d.status)),
    };
  }, [disputes]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadDisputes();
  }, [loadDisputes]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={BLUE} />
          <Text style={styles.loadingText}>Loading disputes...</Text>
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
          <Text style={styles.title}>Ride Disputes</Text>
          <Text style={styles.subtitle}>Driver, customer, group ride and financial issues</Text>
        </View>

        <Pressable style={styles.iconBtn} onPress={loadDisputes}>
          <MaterialCommunityIcons name="refresh" size={18} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.grid}>
          <SummaryCard icon="alert-circle-outline" label="Total Disputes" value={summary.total} />
          <SummaryCard icon="clock-alert-outline" label="Open" value={summary.open} />
          <SummaryCard icon="check-circle-outline" label="Resolved" value={summary.resolved} />
          <SummaryCard icon="cash-refund" label="Financial" value={summary.financial} />
        </View>

        {missingTable ? (
          <View style={styles.noticeCard}>
            <MaterialCommunityIcons name="database-alert-outline" size={18} color={BLUE} />
            <Text style={styles.noticeText}>
              The table transport_disputes is not created yet. This screen is ready, but disputes will
              show after the disputes backend table is added.
            </Text>
          </View>
        ) : null}

        <View style={styles.noticeCard}>
          <MaterialCommunityIcons name="information-outline" size={18} color={BLUE} />
          <Text style={styles.noticeText}>
            This page is for disputes between drivers, customers, group ride members, payment issues,
            cancellations, refunds, unsafe behavior and ride complaints.
          </Text>
        </View>

        <DisputeSection title="Urgent Disputes" icon="alert-octagon-outline">
          {grouped.urgent.length === 0 ? (
            <EmptyText text="No urgent disputes right now." />
          ) : (
            grouped.urgent.map((item) => (
              <DisputeCard key={item.id} dispute={item} request={requestMap[String(item.request_id || item.ride_request_id || "")]} />
            ))
          )}
        </DisputeSection>

        <DisputeSection title="Open Disputes" icon="folder-open-outline">
          {grouped.open.length === 0 ? (
            <EmptyText text="No open disputes right now." />
          ) : (
            grouped.open.map((item) => (
              <DisputeCard key={item.id} dispute={item} request={requestMap[String(item.request_id || item.ride_request_id || "")]} />
            ))
          )}
        </DisputeSection>

        <DisputeSection title="Financial Disputes" icon="cash-refund">
          {grouped.financial.length === 0 ? (
            <EmptyText text="No financial disputes right now." />
          ) : (
            grouped.financial.map((item) => (
              <DisputeCard key={item.id} dispute={item} request={requestMap[String(item.request_id || item.ride_request_id || "")]} />
            ))
          )}
        </DisputeSection>

        <DisputeSection title="Resolved Disputes" icon="check-decagram-outline">
          {grouped.resolved.length === 0 ? (
            <EmptyText text="No resolved disputes yet." />
          ) : (
            grouped.resolved.slice(0, 10).map((item) => (
              <DisputeCard key={item.id} dispute={item} request={requestMap[String(item.request_id || item.ride_request_id || "")]} />
            ))
          )}
        </DisputeSection>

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

function DisputeSection({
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

function DisputeCard({ dispute, request }: { dispute: DisputeRow; request?: RequestRow }) {
  const title = dispute.title || dispute.reason || dispute.category || dispute.type || "Ride dispute";
  const requestId = dispute.request_id || dispute.ride_request_id || request?.id || "";
  const customerId = dispute.customer_id || request?.customer_id || request?.user_id;
  const driverId =
    dispute.provider_id || dispute.driver_id || request?.accepted_provider_id || request?.provider_id;
  const currency = dispute.currency || request?.currency || "TWD";
  const amount = dispute.amount || request?.estimated_fare || request?.fare || 0;

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.cardIcon}>
          <MaterialCommunityIcons
            name={isFinancial(dispute.type, dispute.category) ? "cash-refund" : "alert-circle-outline"}
            size={17}
            color={BLUE}
          />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.cardSub} numberOfLines={1}>
            Request {shortId(requestId)} • {formatDate(dispute.created_at)}
          </Text>
        </View>

        <View style={isResolved(dispute.status) ? styles.doneBadge : styles.openBadge}>
          <Text style={isResolved(dispute.status) ? styles.doneText : styles.openText}>
            {cleanStatus(dispute.status)}
          </Text>
        </View>
      </View>

      <Text style={styles.description} numberOfLines={3}>
        {dispute.description || "No description added yet."}
      </Text>

      <View style={styles.detailGrid}>
        <SmallInfo label="Customer" value={shortId(customerId)} />
        <SmallInfo label="Driver" value={shortId(driverId)} />
        <SmallInfo label="Amount" value={money(amount, currency)} />
        <SmallInfo label="Priority" value={dispute.priority || "Normal"} />
      </View>

      {request?.pickup_address || request?.dropoff_address ? (
        <View style={styles.routeBox}>
          <Text style={styles.routeText} numberOfLines={1}>
            From: {request?.pickup_address || "Pickup not saved"}
          </Text>
          <Text style={styles.routeText} numberOfLines={1}>
            To: {request?.dropoff_address || "Drop-off not saved"}
          </Text>
        </View>
      ) : null}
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
  description: {
    marginTop: 9,
    fontSize: 10,
    lineHeight: 15,
    color: "#475569",
    fontWeight: "600",
  },
  detailGrid: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  smallInfo: {
    width: "48%",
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
  routeBox: {
    marginTop: 9,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    padding: 9,
    borderWidth: 1,
    borderColor: "#e5efff",
  },
  routeText: {
    fontSize: 9,
    lineHeight: 14,
    color: "#475569",
    fontWeight: "700",
  },
});