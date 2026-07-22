// app/company-stack/berries-admin/index.tsx
// BERRIES OWNER ADMINISTRATION HOME
// Global owner-only administration for the whole Berries application.
// This is NOT Ride Admin. This controls all services and owner approvals.

import { MaterialCommunityIcons } from "@expo/vector-icons";

const Icon = MaterialCommunityIcons as any;

import { router } from "expo-router";
import React from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const BLUE = "#0f67ff";
const GREEN = "#16a34a";
const RED = "#ef4444";
const AMBER = "#f59e0b";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";

type MenuItem = {
  title: string;
  subtitle: string;
  icon: string;
  color: string;
  path: string;
};

const MENU: MenuItem[] = [
  {
    title: "Provider Enforcement",
    subtitle: "Monitor active, blocked and removed providers",
    icon: "account-lock-outline",
    color: RED,
    path: "/company-stack/berries-admin/provider-enforcement",
  },
  {
    title: "Provider Blacklist",
    subtitle: "Review and manually clear permanent provider blocks",
    icon: "account-cancel-outline",
    color: DARK,
    path: "/company-stack/berries-admin/provider-blacklist",
  },
  {
    title: "City Admin Applications",
    subtitle: "Approve 5-star drivers to become city admins",
    icon: "account-star",
    color: BLUE,
    path: "/company-stack/berries-admin/city-admin-applications",
  },

{
  title: "Global Live Monitor",
  subtitle: "Realtime worldwide monitoring of all services",
  icon: "radar",
  color: "#0f67ff",
  path: "/company-stack/berries-admin/global-live-monitor",
},

{
  title: "Owner Users",
  subtitle: "Manage owners, super users and platform access",
  icon: "account-group",
  color: "#16a34a",
  path: "/company-stack/berries-admin/owner-users",
},

{
  title: "System Health",
  subtitle: "Database, realtime, wallets and platform diagnostics",
  icon: "heart-pulse",
  color: "#ef4444",
  path: "/company-stack/berries-admin/system-health",
},



  {
    title: "Lifetime Commission Requests",
    subtitle: "Approve lifetime commission for 5-star admins",
    icon: "medal-outline",
    color: AMBER,
    path: "/company-stack/berries-admin/lifetime-commission-requests",
  },
  {
    title: "Owner Wallet",
    subtitle: "Master Berries wallet and owner revenue",
    icon: "wallet",
    color: GREEN,
    path: "/company-stack/berries-admin/owner-wallet",
  },
  {
    title: "Global Revenue",
    subtitle: "All service revenue by country and service",
    icon: "chart-line",
    color: GREEN,
    path: "/company-stack/berries-admin/global-revenue",
  },
  {
    title: "Global Reports",
    subtitle: "All services combined reports",
    icon: "file-chart-outline",
    color: BLUE,
    path: "/company-stack/berries-admin/global-reports",
  },
  {
    title: "Service Administrations",
    subtitle: "Ride, delivery, towing, education and other admins",
    icon: "apps",
    color: DARK,
    path: "/company-stack/berries-admin/service-administrations",
  },
  {
    title: "Country Administrations",
    subtitle: "Countries, cities, country admins and regions",
    icon: "earth",
    color: AMBER,
    path: "/company-stack/berries-admin/country-administrations",
  },
  {
    title: "Platform Settings",
    subtitle: "Global Berries settings and owner controls",
    icon: "cog-outline",
    color: DARK,
    path: "/company-stack/berries-admin/platform-settings",
  },
  {
    title: "Audit Logs",
    subtitle: "Owner actions, approvals and platform history",
    icon: "clipboard-text-clock-outline",
    color: RED,
    path: "/company-stack/berries-admin/audit-logs",
  },
  {
  title: "Global Notifications",
  subtitle: "Broadcasts, alerts and announcements",
  icon: "bullhorn",
  path: "/company-stack/berries-admin/global-notifications",
  color: "#f59e0b",
}
];

export default function BerriesOwnerAdminHome() {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={DARK} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Berries Administration</Text>
          <Text style={styles.subtitle}>Owner control for the whole platform</Text>
        </View>

        <View style={styles.ownerBadge}>
          <Icon name="shield-crown" size={17} color="#ffffff" />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Icon name="shield-crown-outline" size={26} color="#ffffff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>Berries Owner Center</Text>
            <Text style={styles.heroText}>
              Manage city admins, lifetime commissions, global wallets, country operations and all Berries services.
            </Text>
          </View>
        </View>

        <View style={styles.warningBox}>
          <Icon name="lock-check-outline" size={18} color={BLUE} />
          <Text style={styles.warningText}>
            This area is for the Berries owner only. Ride admins and service admins should use their own service admin dashboards.
          </Text>
        </View>

        <View style={styles.quickGrid}>
          <QuickStat icon="account-star" label="City Admins" value="Owner" color={BLUE} />
          <QuickStat icon="medal-outline" label="Commissions" value="Review" color={AMBER} />
          <QuickStat icon="wallet" label="Wallet" value="Master" color={GREEN} />
        </View>

        <Text style={styles.sectionTitle}>Owner Menu</Text>

        <View style={styles.menu}>
          {MENU.map((item) => (
            <Pressable
              key={item.path}
              style={styles.menuItem}
              onPress={() => router.push(item.path as any)}
            >
              <View style={[styles.menuIcon, { backgroundColor: item.color }]}>
                <Icon name={item.icon} size={18} color="#ffffff" />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.menuTitle}>{item.title}</Text>
                <Text style={styles.menuSubtitle}>{item.subtitle}</Text>
              </View>

              <Icon name="chevron-right" size={20} color={MUTED} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function QuickStat({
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
    <View style={styles.quickCard}>
      <View style={[styles.quickIcon, { backgroundColor: color }]}>
        <Icon name={icon} size={17} color="#ffffff" />
      </View>
      <Text style={styles.quickValue}>{value}</Text>
      <Text style={styles.quickLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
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
  ownerBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: DARK,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: DARK, fontSize: 17, fontWeight: "900" },
  subtitle: { color: MUTED, fontSize: 10, fontWeight: "800", marginTop: 2 },
  scroll: { flex: 1 },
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
  heroText: {
    color: "#cbd5e1",
    fontSize: 10,
    fontWeight: "800",
    lineHeight: 15,
    marginTop: 4,
  },
  warningBox: {
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: "#bfdbfe",
    borderRadius: 18,
    padding: 11,
    flexDirection: "row",
    gap: 8,
    marginTop: 11,
  },
  warningText: {
    flex: 1,
    color: "#1e3a8a",
    fontSize: 10,
    fontWeight: "800",
    lineHeight: 15,
  },
  quickGrid: { flexDirection: "row", gap: 8, marginTop: 11 },
  quickCard: {
    flex: 1,
    backgroundColor: CARD,
    borderRadius: 18,
    padding: 10,
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
  },
  quickIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  quickValue: { color: DARK, fontSize: 13, fontWeight: "900" },
  quickLabel: { color: MUTED, fontSize: 8, fontWeight: "900", marginTop: 2 },
  sectionTitle: {
    color: DARK,
    fontSize: 14,
    fontWeight: "900",
    marginTop: 16,
    marginBottom: 8,
  },
  menu: {
    backgroundColor: CARD,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: BORDER,
    overflow: "hidden",
  },
  menuItem: {
    paddingHorizontal: 12,
    paddingVertical: 13,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  menuIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  menuTitle: { color: DARK, fontSize: 12, fontWeight: "900" },
  menuSubtitle: { color: MUTED, fontSize: 9, fontWeight: "800", marginTop: 2 },
});
