// app/company-stack/berries-services/ride/admin/index.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type AdminItem = {
  title: string;
  subtitle: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  path: string;
};

function AdminIcon({ item }: { item: AdminItem }) {
  return (
    <Pressable style={styles.item} onPress={() => router.push(item.path as any)}>
      <View style={styles.iconCircle}>
        <MaterialCommunityIcons name={item.icon} size={18} color="#0f67ff" />
      </View>

      <Text style={styles.itemText} numberOfLines={2}>
        {item.title}
      </Text>

      <Text style={styles.itemSub} numberOfLines={1}>
        {item.subtitle}
      </Text>
    </Pressable>
  );
}

export default function RideAdminHome() {
  const items: AdminItem[] = [
    {
      title: "Live Monitor",
      subtitle: "Track rides",
      icon: "map-marker-path",
      path: "/company-stack/berries-services/ride/admin/live-monitor",
    },
    {
      title: "Provider Verification",
      subtitle: "Approve drivers",
      icon: "shield-check-outline",
      path: "/company-stack/berries-services/ride/admin/provider-verification",
    },
    {
      title: "Admin Wallet",
      subtitle: "Money control",
      icon: "wallet-outline",
      path: "/company-stack/berries-services/ride/admin/wallet",
    },
    {
      title: "Reports",
      subtitle: "Ride analytics",
      icon: "chart-box-outline",
      path: "/company-stack/berries-services/ride/admin/reports",
    },
    {
      title: "Providers",
      subtitle: "Driver list",
      icon: "account-tie-outline",
      path: "/company-stack/berries-services/ride/admin/providers",
    },
    {
      title: "Clients",
      subtitle: "Customers",
      icon: "account-group-outline",
      path: "/company-stack/berries-services/ride/admin/customers",
    },
    {
      title: "Requests",
      subtitle: "Driver help",
      icon: "clipboard-text-outline",
      path: "/company-stack/berries-services/ride/admin/requests",
    },
    {
      title: "Payouts",
      subtitle: "Driver payouts",
      icon: "cash-check",
      path: "/company-stack/berries-services/ride/admin/payouts",
    },
    {
      title: "Disputes",
      subtitle: "Ride issues",
      icon: "alert-circle-outline",
      path: "/company-stack/berries-services/ride/admin/disputes",
    },
    {
      title: "Settings",
      subtitle: "Ride setup",
      icon: "cog-outline",
      path: "/company-stack/berries-services/ride/admin/settings",
    },
  ];

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.top}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color="#111827" />
        </Pressable>

        <View style={styles.topText}>
          <Text style={styles.title}>Ride Admin</Text>
          <Text style={styles.sub}>Monitor rides, drivers, wallet, payouts and reports</Text>
        </View>

        <View style={styles.adminBadge}>
          <MaterialCommunityIcons name="shield-account-outline" size={18} color="#0f67ff" />
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={styles.section}>
          <View style={styles.grid}>
            {items.map((item) => (
              <AdminIcon key={item.title} item={item} />
            ))}
          </View>
        </View>

        <View style={styles.infoSection}>
          <View style={styles.infoIcon}>
            <MaterialCommunityIcons name="view-dashboard-outline" size={18} color="#0f67ff" />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>Admin Control</Text>
            <Text style={styles.infoText}>
              Live monitor active rides, approve drivers, manage driver requests, check wallet
              activity, monitor payouts, handle disputes and view ride reports.
            </Text>
          </View>
        </View>

        <View style={styles.quickSection}>
          <Text style={styles.quickTitle}>Daily Admin Tasks</Text>

          <View style={styles.taskRow}>
            <MaterialCommunityIcons name="map-marker-path" size={15} color="#0f67ff" />
            <Text style={styles.taskText}>Watch active rides inside Live Monitor</Text>
          </View>

          <View style={styles.taskRow}>
            <MaterialCommunityIcons name="check-decagram-outline" size={15} color="#0f67ff" />
            <Text style={styles.taskText}>Approve pending drivers and vehicles</Text>
          </View>

          <View style={styles.taskRow}>
            <MaterialCommunityIcons name="clipboard-text-outline" size={15} color="#0f67ff" />
            <Text style={styles.taskText}>Review driver admin requests</Text>
          </View>

          <View style={styles.taskRow}>
            <MaterialCommunityIcons name="cash-sync" size={15} color="#0f67ff" />
            <Text style={styles.taskText}>Check wallet, payouts and revenue reports</Text>
          </View>
        </View>

        <View style={{ height: 26 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7fbff",
  },

  top: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5efff",
  },

  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },

  topText: {
    flex: 1,
    marginLeft: 9,
  },

  title: {
    fontSize: 17,
    fontWeight: "900",
    color: "#111827",
  },

  sub: {
    marginTop: 1,
    fontSize: 10,
    color: "#64748b",
    fontWeight: "600",
  },

  adminBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },

  scrollContent: {
    padding: 10,
  },

  section: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    paddingTop: 12,
    paddingBottom: 8,
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: "#dbeafe",
  },

  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },

  item: {
    width: "33.333%",
    minHeight: 88,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    paddingVertical: 8,
  },

  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#dbeafe",
  },

  itemText: {
    marginTop: 6,
    fontSize: 9.5,
    lineHeight: 12,
    color: "#111827",
    fontWeight: "800",
    textAlign: "center",
  },

  itemSub: {
    marginTop: 2,
    fontSize: 8,
    color: "#64748b",
    fontWeight: "600",
    textAlign: "center",
  },

  infoSection: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#dbeafe",
    flexDirection: "row",
    gap: 10,
  },

  infoIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },

  infoTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: "#111827",
  },

  infoText: {
    marginTop: 4,
    fontSize: 10,
    lineHeight: 15,
    color: "#64748b",
    fontWeight: "600",
  },

  quickSection: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: "#dbeafe",
  },

  quickTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },

  taskRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: "#eef4ff",
  },

  taskText: {
    flex: 1,
    fontSize: 10,
    lineHeight: 14,
    color: "#475569",
    fontWeight: "700",
  },
});