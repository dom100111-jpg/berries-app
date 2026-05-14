import { supabase } from "../../../../src/lib/supabase";
import { Stack, router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type SellerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  city?: string | null;
  country?: string | null;
  description?: string | null;
};

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
  description?: string | null;
};

type CompanySupplierRow = {
  id: string;
  company_id: string;
  supplier_user_id?: string | null;
  supplier_profile_id?: string | null;
  relationship_status?: string | null;
  display_name?: string | null;
  business_name?: string | null;
  approved_at?: string | null;
  created_at?: string | null;
};

type InboundOrderRow = {
  id: string;
  company_id: string;
  supplier_user_id?: string | null;
  supplier_profile_id?: string | null;
  status?: string | null;
  order_number?: string | null;
  order_total?: number | string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ChannelCard = {
  companyId: string;
  companyName: string;
  companyCode: string;
  relationshipStatus: string;
  approvedAt?: string | null;
  pendingCount: number;
  totalCount: number;
  latestOrderNumber?: string | null;
  latestOrderAt?: string | null;
};

function Card({
  title,
  children,
  right,
}: {
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

function StatusBadge({ label }: { label: string }) {
  const safe = String(label || "pending").toLowerCase();

  const tone =
    safe === "approved" || safe === "active"
      ? { bg: "#ecfdf5", text: "#166534", border: "#86efac" }
      : safe === "rejected" || safe === "cancelled"
      ? { bg: "#fef2f2", text: "#b91c1c", border: "#fca5a5" }
      : safe === "suspended"
      ? { bg: "#fff7ed", text: "#9a3412", border: "#fdba74" }
      : { bg: "#fffbeb", text: "#b45309", border: "#fcd34d" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: tone.bg,
        borderWidth: 1,
        borderColor: tone.border,
      }}
    >
      <Text
        style={{
          color: tone.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {safe.replace(/_/g, " ")}
      </Text>
    </View>
  );
}

function StatBox({
  value,
  label,
}: {
  value: string | number;
  label: string;
}) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export default function SellerCompanyOrdersIndexScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [channels, setChannels] = useState<ChannelCard[]>([]);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(authError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const user = authData.user;
      if (!user) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: sellerRow, error: sellerError } = await supabase
        .from("seller_profiles")
        .select(
          "id, user_id, display_name, store_name, phone, city, country, description"
        )
        .eq("user_id", user.id)
        .maybeSingle();

      if (sellerError) {
        setErrorText(sellerError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeSeller = (sellerRow as SellerProfileRow | null) || null;
      setSellerProfile(safeSeller);

      if (!safeSeller) {
        setChannels([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: supplierRows, error: supplierError } = await supabase
        .from("company_suppliers")
        .select(
          "id, company_id, supplier_user_id, supplier_profile_id, relationship_status, display_name, business_name, approved_at, created_at"
        )
        .eq("supplier_user_id", user.id)
        .order("created_at", { ascending: false });

      if (supplierError) {
        setErrorText(supplierError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeSupplierRows = (supplierRows as CompanySupplierRow[]) ?? [];

      if (safeSupplierRows.length === 0) {
        setChannels([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const companyIds = [
        ...new Set(safeSupplierRows.map((row) => row.company_id).filter(Boolean)),
      ] as string[];

      const { data: companyRows, error: companyError } = await supabase
        .from("companies")
        .select("id, name, code, description")
        .in("id", companyIds);

      if (companyError) {
        setErrorText(companyError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeCompanies = (companyRows as CompanyRow[]) ?? [];
      const companyMap = new Map<string, CompanyRow>();
      for (const row of safeCompanies) {
        companyMap.set(row.id, row);
      }

      const { data: orderRows, error: orderError } = await supabase
        .from("inbound_orders")
        .select(
          "id, company_id, supplier_user_id, supplier_profile_id, status, order_number, order_total, created_at, updated_at"
        )
        .or(
          `supplier_user_id.eq.${user.id},supplier_profile_id.eq.${safeSeller.id}`
        )
        .order("created_at", { ascending: false });

      if (orderError) {
        setErrorText(orderError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeOrders = (orderRows as InboundOrderRow[]) ?? [];

      const nextChannels: ChannelCard[] = safeSupplierRows.map((link) => {
        const company = companyMap.get(link.company_id);
        const companyOrders = safeOrders.filter(
          (order) => String(order.company_id) === String(link.company_id)
        );

        const pendingCount = companyOrders.filter((order) =>
          ["pending", "confirmed", "processing", "ready", "out_for_delivery"].includes(
            String(order.status || "").toLowerCase()
          )
        ).length;

        const latestOrder = companyOrders[0];

        return {
          companyId: link.company_id,
          companyName: company?.name || link.business_name || "Company",
          companyCode: company?.code || "—",
          relationshipStatus: String(link.relationship_status || "pending"),
          approvedAt: link.approved_at || null,
          pendingCount,
          totalCount: companyOrders.length,
          latestOrderNumber: latestOrder?.order_number || null,
          latestOrderAt: latestOrder?.created_at || null,
        };
      });

      nextChannels.sort((a, b) => {
        if (b.pendingCount !== a.pendingCount) return b.pendingCount - a.pendingCount;
        return a.companyName.localeCompare(b.companyName);
      });

      setChannels(nextChannels);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load company order channels.");
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const counts = useMemo(() => {
    return {
      channels: channels.length,
      active: channels.filter((item) =>
        ["approved", "active"].includes(item.relationshipStatus.toLowerCase())
      ).length,
      withPending: channels.filter((item) => item.pendingCount > 0).length,
      totalOrders: channels.reduce((sum, item) => sum + item.totalCount, 0),
    };
  }, [channels]);

  if (loading) {
    return (
      <>
        <Stack.Screen options={{ title: "Company Orders" }} />
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.centerBox}>
            <ActivityIndicator color="#081534" />
            <Text style={styles.loadingText}>Loading company order channels...</Text>
          </View>
        </SafeAreaView>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: "Company Orders" }} />
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.heroBox}>
            <Text style={styles.heroMiniTitle}>SELLER COMPANY ORDER CHANNELS</Text>
            <Text style={styles.heroTitle}>
              {sellerProfile?.store_name || sellerProfile?.display_name || "Your Store"}
            </Text>
            <Text style={styles.heroText}>
              Approved companies appear here. If a company places an order, its channel shows a pending count.
            </Text>
          </View>

          <Card title="Summary">
            <View style={styles.statsRow}>
              <StatBox value={counts.channels} label="Companies" />
              <StatBox value={counts.active} label="Active" />
              <StatBox value={counts.withPending} label="With Orders" />
              <StatBox value={counts.totalOrders} label="All Orders" />
            </View>
          </Card>

          <Card title={`Company Channels (${channels.length})`}>
            {channels.length === 0 ? (
              <Text style={styles.emptyText}>
                No company channels yet. Once a company approves your supplier relationship, it will appear here.
              </Text>
            ) : (
              channels.map((channel, index) => {
                const approved = ["approved", "active"].includes(
                  channel.relationshipStatus.toLowerCase()
                );

                return (
                  <Pressable
                    key={channel.companyId}
                    onPress={() =>
                      router.push({
                        pathname: "/marketplace/individual-seller/company-orders/[companyId]",
                        params: { companyId: channel.companyId },
                      })
                    }
                    style={[
                      styles.channelRow,
                      index === channels.length - 1 && { borderBottomWidth: 0 },
                    ]}
                  >
                    <View style={styles.channelLeft}>
                      <View style={styles.avatarCircle}>
                        <Text style={styles.avatarText}>
                          {(channel.companyName || "C").slice(0, 1).toUpperCase()}
                        </Text>
                      </View>

                      <View style={{ flex: 1 }}>
                        <Text style={styles.channelTitle}>{channel.companyName}</Text>
                        <Text style={styles.channelMeta}>Code: {channel.companyCode}</Text>

                        <View style={{ marginTop: 8, marginBottom: 8 }}>
                          <StatusBadge label={channel.relationshipStatus} />
                        </View>

                        <Text style={styles.channelMeta}>
                          Orders: {channel.totalCount}
                        </Text>
                        <Text style={styles.channelMeta}>
                          Pending: {channel.pendingCount}
                        </Text>
                        <Text style={styles.channelMeta}>
                          Latest Order: {channel.latestOrderNumber || "—"}
                        </Text>
                        <Text style={styles.channelMeta}>
                          Approved:{" "}
                          {channel.approvedAt
                            ? new Date(channel.approvedAt).toLocaleString()
                            : "—"}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.channelRight}>
                      {approved && channel.pendingCount > 0 ? (
                        <View style={styles.notificationDotWrap}>
                          <View style={styles.notificationDot}>
                            <Text style={styles.notificationDotText}>
                              {channel.pendingCount > 99 ? "99+" : channel.pendingCount}
                            </Text>
                          </View>
                        </View>
                      ) : (
                        <View style={styles.notificationDotWrap} />
                      )}

                      <Text style={styles.openText}>Open</Text>
                      <Text style={styles.chevron}>›</Text>
                    </View>
                  </Pressable>
                );
              })
            )}
          </Card>

          {!!errorText ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Error</Text>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 15,
    color: "#475569",
    fontWeight: "600",
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  heroBox: {
    backgroundColor: "#081534",
    borderRadius: 24,
    padding: 20,
    marginBottom: 14,
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroText: {
    color: "#dbeafe",
    fontSize: 14,
    lineHeight: 21,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: "#081534",
    flex: 1,
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
  },
  statBox: {
    flex: 1,
    minWidth: 70,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: "center",
  },
  statValue: {
    fontSize: 22,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "700",
    textAlign: "center",
  },
  emptyText: {
    fontSize: 14,
    color: "#64748b",
    lineHeight: 21,
  },
  channelRow: {
    flexDirection: "row",
    alignItems: "stretch",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#eef2f7",
  },
  channelLeft: {
    flex: 1,
    flexDirection: "row",
    gap: 12,
  },
  channelRight: {
    alignItems: "center",
    justifyContent: "space-between",
    minWidth: 56,
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  avatarText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 20,
  },
  channelTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 4,
  },
  channelMeta: {
    fontSize: 13,
    color: "#475569",
    marginBottom: 4,
  },
  notificationDotWrap: {
    height: 26,
    alignItems: "center",
    justifyContent: "center",
  },
  notificationDot: {
    minWidth: 26,
    height: 26,
    borderRadius: 999,
    backgroundColor: "#dc2626",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  notificationDotText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 11,
  },
  openText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 12,
  },
  chevron: {
    color: "#9ca3af",
    fontSize: 24,
    fontWeight: "800",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 24,
    padding: 20,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 16,
    lineHeight: 22,
  },
});