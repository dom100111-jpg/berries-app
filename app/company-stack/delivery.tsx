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
import { supabase } from "../../src/lib/supabase";

type DeliveryStatus =
  | "draft"
  | "pending"
  | "assigned"
  | "picked_up"
  | "in_transit"
  | "handover"
  | "delivered"
  | "cancelled";

type DeliveryRow = {
  id: string;
  company_id?: string | null;
  order_id?: string | null;
  order_type?: string | null;
  tracking_code?: string | null;
  delivery_status?: DeliveryStatus | string | null;
  pickup_name?: string | null;
  pickup_address?: string | null;
  dropoff_name?: string | null;
  dropoff_address?: string | null;
  assigned_driver_id?: string | null;
  current_latitude?: number | null;
  current_longitude?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type CompanyMemberRow = {
  company_id: string;
  role?: string | null;
};

function statusLabel(value?: string | null) {
  return String(value || "pending").replace(/_/g, " ");
}

function statusTone(value?: string | null) {
  const safe = String(value || "").toLowerCase();

  if (safe === "delivered") {
    return { bg: "#dcfce7", border: "#86efac", text: "#166534" };
  }

  if (safe === "cancelled") {
    return { bg: "#fee2e2", border: "#fca5a5", text: "#991b1b" };
  }

  if (safe === "in_transit" || safe === "picked_up" || safe === "handover") {
    return { bg: "#ede9fe", border: "#c4b5fd", text: "#6d28d9" };
  }

  if (safe === "assigned") {
    return { bg: "#dbeafe", border: "#93c5fd", text: "#1d4ed8" };
  }

  return { bg: "#fef3c7", border: "#fcd34d", text: "#92400e" };
}

function StatCard({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.statCard}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function ActionCard({
  title,
  text,
  icon,
  onPress,
}: {
  title: string;
  text: string;
  icon: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.actionCard}>
      <View style={styles.actionIconBox}>
        <Text style={styles.actionIcon}>{icon}</Text>
      </View>

      <View style={{ flex: 1 }}>
        <Text style={styles.actionTitle}>{title}</Text>
        <Text style={styles.actionText}>{text}</Text>
      </View>

      <Text style={styles.actionArrow}>›</Text>
    </Pressable>
  );
}

function ShipmentCard({
  item,
  onOpen,
}: {
  item: DeliveryRow;
  onOpen: () => void;
}) {
  const tone = statusTone(item.delivery_status);

  return (
    <Pressable onPress={onOpen} style={styles.shipmentCard}>
      <View style={styles.shipmentTopRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.shipmentCode}>
            {item.tracking_code || `Shipment ${item.id.slice(0, 8)}`}
          </Text>
          <Text style={styles.shipmentMeta}>
            {item.order_type || "delivery"} · {item.created_at ? new Date(item.created_at).toLocaleDateString() : "No date"}
          </Text>
        </View>

        <View
          style={[
            styles.statusPill,
            { backgroundColor: tone.bg, borderColor: tone.border },
          ]}
        >
          <Text style={[styles.statusPillText, { color: tone.text }]}>
            {statusLabel(item.delivery_status)}
          </Text>
        </View>
      </View>

      <View style={styles.routeBox}>
        <Text style={styles.routeSmall}>FROM</Text>
        <Text style={styles.routeText}>{item.pickup_name || "Pickup point"}</Text>
        <Text style={styles.routeAddress} numberOfLines={1}>
          {item.pickup_address || "No pickup address"}
        </Text>

        <View style={styles.routeDivider} />

        <Text style={styles.routeSmall}>TO</Text>
        <Text style={styles.routeText}>{item.dropoff_name || "Drop-off point"}</Text>
        <Text style={styles.routeAddress} numberOfLines={1}>
          {item.dropoff_address || "No drop-off address"}
        </Text>
      </View>

      <View style={styles.cardButtonsRow}>
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            router.push({
              pathname: "/company-stack/delivery-track",
              params: { deliveryId: item.id },
            });
          }}
          style={styles.smallButton}
        >
          <Text style={styles.smallButtonText}>Track</Text>
        </Pressable>

        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            router.push({
              pathname: "/company-stack/delivery-handover",
              params: { deliveryId: item.id },
            });
          }}
          style={styles.smallButtonDark}
        >
          <Text style={styles.smallButtonDarkText}>Handover</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

export default function CompanyDeliveryDashboardScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [member, setMember] = useState<CompanyMemberRow | null>(null);
  const [shipments, setShipments] = useState<DeliveryRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("company_id, role")
        .eq("user_id", user.id)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!memberRow) throw new Error("No active company membership found.");

      setMember(memberRow as CompanyMemberRow);

      const { data, error } = await supabase
        .from("shipments")
        .select("*")
        .eq("company_id", memberRow.company_id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setShipments((data || []) as DeliveryRow[]);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load delivery dashboard.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const stats = useMemo(() => {
    const active = shipments.filter((s) =>
      ["pending", "assigned", "picked_up", "in_transit", "handover"].includes(
        String(s.delivery_status || "").toLowerCase()
      )
    ).length;

    const delivered = shipments.filter(
      (s) => String(s.delivery_status || "").toLowerCase() === "delivered"
    ).length;

    const needDriver = shipments.filter((s) => !s.assigned_driver_id).length;

    return {
      total: shipments.length,
      active,
      delivered,
      needDriver,
    };
  }, [shipments]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading deliveries...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>GLOBAL DELIVERY CONTROL</Text>
          <Text style={styles.heroTitle}>Delivery Dashboard</Text>
          <Text style={styles.heroText}>
            Create shipments, assign drivers, track package movement, and manage handovers.
          </Text>
        </View>

        <View style={styles.statsRow}>
          <StatCard label="Total" value={stats.total} />
          <StatCard label="Active" value={stats.active} />
          <StatCard label="Delivered" value={stats.delivered} />
          <StatCard label="Need Driver" value={stats.needDriver} />
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Delivery Tools</Text>

          <ActionCard
            icon="➕"
            title="Create Delivery"
            text="Create a shipment from an order or manual package."
            onPress={() => router.push("/company-stack/delivery-create")}
          />

          <ActionCard
            icon="🗺️"
            title="Track Delivery"
            text="Open live tracking and package movement history."
            onPress={() => router.push("/company-stack/delivery-track")}
          />

          <ActionCard
            icon="🤝"
            title="Delivery Handover"
            text="Transfer a package from one handler to another."
            onPress={() => router.push("/company-stack/delivery-handover")}
          />

          <ActionCard
            icon="🚚"
            title="Driver Mode"
            text="Open delivery driver dashboard and location updates."
            onPress={() => router.push("/company-stack/delivery-driver")}
          />
        </View>

        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionBigTitle}>Company Shipments</Text>
          <Pressable onPress={onRefresh} style={styles.refreshButton}>
            <Text style={styles.refreshButtonText}>Refresh</Text>
          </Pressable>
        </View>

        {shipments.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No deliveries yet</Text>
            <Text style={styles.emptyText}>
              When this company creates or assigns deliveries, they will appear here.
            </Text>

            <Pressable
              onPress={() => router.push("/company-stack/delivery-create")}
              style={styles.primaryButton}
            >
              <Text style={styles.primaryButtonText}>Create First Delivery</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            {shipments.map((item) => (
              <ShipmentCard
                key={item.id}
                item={item}
                onOpen={() =>
                  router.push({
                    pathname: "/company-stack/delivery-track",
                    params: { deliveryId: item.id },
                  })
                }
              />
            ))}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 30,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "900",
  },
  heroCard: {
    backgroundColor: "rgba(8,21,52,0.92)",
    borderRadius: 26,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  heroMini: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#ffffff",
    fontSize: 30,
    fontWeight: "900",
    marginBottom: 8,
  },
  heroText: {
    color: "#dbeafe",
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "600",
  },
  statsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 14,
  },
  statCard: {
    flexGrow: 1,
    minWidth: 130,
    backgroundColor: "rgba(255,255,255,0.82)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  statValue: {
    color: "#081534",
    fontSize: 22,
    fontWeight: "900",
    marginBottom: 3,
  },
  statLabel: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
  },
  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 5,
  },
  errorText: {
    color: "#7f1d1d",
    fontWeight: "600",
    lineHeight: 20,
  },
  sectionCard: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 24,
    padding: 14,
    marginBottom: 16,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 19,
    fontWeight: "900",
    marginBottom: 12,
  },
  actionCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  actionIconBox: {
    width: 46,
    height: 46,
    borderRadius: 16,
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  actionIcon: {
    fontSize: 21,
  },
  actionTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 3,
  },
  actionText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 18,
  },
  actionArrow: {
    color: "#94a3b8",
    fontSize: 24,
    fontWeight: "900",
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 10,
  },
  sectionBigTitle: {
    color: "#111827",
    fontSize: 20,
    fontWeight: "900",
  },
  refreshButton: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  refreshButtonText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 12,
  },
  emptyCard: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 24,
    padding: 18,
  },
  emptyTitle: {
    color: "#111827",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 8,
  },
  emptyText: {
    color: "#64748b",
    fontWeight: "600",
    lineHeight: 21,
    marginBottom: 14,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#ffffff",
    fontWeight: "900",
  },
  shipmentCard: {
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 24,
    padding: 14,
  },
  shipmentTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 12,
  },
  shipmentCode: {
    color: "#081534",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 4,
  },
  shipmentMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },
  statusPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  routeBox: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 18,
    padding: 12,
    marginBottom: 12,
  },
  routeSmall: {
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.7,
    marginBottom: 3,
  },
  routeText: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 2,
  },
  routeAddress: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
  },
  routeDivider: {
    height: 1,
    backgroundColor: "#dbe7ff",
    marginVertical: 10,
  },
  cardButtonsRow: {
    flexDirection: "row",
    gap: 10,
  },
  smallButton: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 15,
    paddingVertical: 12,
    alignItems: "center",
  },
  smallButtonText: {
    color: "#081534",
    fontWeight: "900",
  },
  smallButtonDark: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 15,
    paddingVertical: 12,
    alignItems: "center",
  },
  smallButtonDarkText: {
    color: "#ffffff",
    fontWeight: "900",
  },
});