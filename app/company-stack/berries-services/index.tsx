// app/company-stack/berries-services/index.tsx
// BERRIES SERVICES HOME
// Grid of all Berries service icons + Register button + bottom persistent tabs.
// TikTok-style feed is now under the Feed tab (feed.tsx).

import { MaterialCommunityIcons } from "@expo/vector-icons";
const Icon = MaterialCommunityIcons as any;

import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  Dimensions,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";

const { width } = Dimensions.get("window");
const COLUMN_COUNT = 3;
const GRID_GAP = 10;
const HORIZONTAL_PADDING = 12;
const CARD_WIDTH = (width - HORIZONTAL_PADDING * 2 - GRID_GAP * (COLUMN_COUNT - 1)) / COLUMN_COUNT;

const BLUE = "#0f67ff";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f7fbff";
const CARD_BG = "#ffffff";
const BORDER = "#dbeafe";

type ServiceItem = {
  key: string;
  title: string;
  icon: string;
  path: string;
  color: string;
};

const SERVICES: ServiceItem[] = [
  { key: "ride", title: "Ride", icon: "car-outline", path: "/company-stack/berries-services/ride", color: "#16a34a" },
  { key: "delivery", title: "Delivery", icon: "package-variant-closed", path: "/company-stack/berries-services/delivery", color: "#0f67ff" },
  { key: "towing", title: "Towing", icon: "tow-truck", path: "/company-stack/berries-services/towing", color: "#f59e0b" },
  { key: "ambulance", title: "Ambulance", icon: "ambulance", path: "/company-stack/berries-services/ambulance", color: "#ef4444" },
  { key: "logistics", title: "Logistics", icon: "warehouse", path: "/company-stack/berries-services/logistics", color: "#8b5cf6" },
  { key: "bus", title: "Bus", icon: "bus", path: "/company-stack/berries-services/bus", color: "#0f67ff" },
  { key: "truck", title: "Truck", icon: "truck-outline", path: "/company-stack/berries-services/truck", color: "#64748b" },
  { key: "motorcycle", title: "Motorcycle", icon: "motorbike", path: "/company-stack/berries-services/motorcycle", color: "#f59e0b" },
  { key: "electrician", title: "Electrician", icon: "lightning-bolt-outline", path: "/company-stack/berries-services/electrician", color: "#7c3aed" },
  { key: "plumbing", title: "Plumbing", icon: "pipe-wrench", path: "/company-stack/berries-services/plumbing", color: "#0f67ff" },
  { key: "cleaning", title: "Cleaning", icon: "broom", path: "/company-stack/berries-services/cleaning", color: "#f59e0b" },
  { key: "mechanic", title: "Mechanic", icon: "wrench-outline", path: "/company-stack/berries-services/mechanic", color: "#8b5cf6" },
  { key: "gardening", title: "Gardening", icon: "flower-outline", path: "/company-stack/berries-services/gardening", color: "#22c55e" },
  { key: "education", title: "Education", icon: "school-outline", path: "/company-stack/berries-services/education", color: "#14b8a6" },
  { key: "private-teacher", title: "Teacher", icon: "account-school-outline", path: "/company-stack/berries-services/private-teacher", color: "#7c3aed" },
  { key: "nursing", title: "Nursing", icon: "stethoscope", path: "/company-stack/berries-services/nursing", color: "#ef4444" },
  { key: "babysitting", title: "Babysitting", icon: "baby-face-outline", path: "/company-stack/berries-services/babysitting", color: "#f59e0b" },
];

// Update the getProviderRegisterPath function in index.tsx
function getProviderRegisterPath(serviceKey: string): string | null {
  const map: Record<string, string> = {
    ride: "/company-stack/berries-services/ride/provider/register",
    plumbing: "/company-stack/berries-services/plumbing/provider/register",
    "private-teacher": "/company-stack/berries-services/private-teacher/teacher/register",
    electrician: "/company-stack/berries-services/electrician/provider/register",
    cleaning: "/company-stack/berries-services/cleaning/provider/register",
    mechanic: "/company-stack/berries-services/mechanic/provider/register",
    gardening: "/company-stack/berries-services/gardening/provider/register",
    nursing: "/company-stack/berries-services/nursing/provider/register",
    babysitting: "/company-stack/berries-services/babysitting/provider/register",
    delivery: "/company-stack/berries-services/delivery/provider/register",
  };
  return map[serviceKey] || null;
}

function normalizeServiceKey(value?: string | null) {
  return String(value || "").trim().toLowerCase().replace(/_/g, "-");
}

function getServiceAdminPath(serviceKey: string) {
  return `/company-stack/berries-services/${serviceKey}/admin`;
}

export default function BerriesServicesHome() {
  const [userName, setUserName] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [notificationCount, setNotificationCount] = useState(0);
  const [adminServiceKeys, setAdminServiceKeys] = useState<Set<string>>(new Set());

  const loadUser = useCallback(async () => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (user) {
        setUserName(
          user.user_metadata?.full_name ||
            user.user_metadata?.name ||
            user.email?.split("@")?.[0] ||
            "Berries User"
        );
        setAvatarUrl(
          user.user_metadata?.avatar_url ||
            user.user_metadata?.picture ||
            ""
        );

        const { data: adminRows, error: adminError } = await supabase
          .from("berries_service_admins")
          .select("service_type,role,status")
          .eq("user_id", user.id)
          .eq("status", "active");

        if (!adminError) {
          setAdminServiceKeys(
            new Set(
              (adminRows || [])
                .map((row: any) => normalizeServiceKey(row.service_type))
                .filter(Boolean)
            )
          );
        }

        const { data: notificationRows, error } = await supabase
          .from("berries_global_notifications")
          .select("id")
          .eq("target_user_id", user.id)
          .eq("status", "sent")
          .limit(100);

        if (!error) {
          const ids = (notificationRows || []).map((item: any) => item.id).filter(Boolean);
          if (!ids.length) {
            setNotificationCount(0);
            return;
          }

          const { data: readRows, error: readError } = await supabase
            .from("berries_notification_reads")
            .select("notification_id")
            .eq("user_id", user.id)
            .in("notification_id", ids);

          if (!readError) {
            const readIds = new Set((readRows || []).map((item: any) => item.notification_id));
            setNotificationCount(ids.filter((id: string) => !readIds.has(id)).length);
          } else {
            setNotificationCount(ids.length);
          }
        }
      }
    } catch {
      // non-critical
    }
  }, []);

  const openService = useCallback(
    (service: ServiceItem) => {
      const key = normalizeServiceKey(service.key);
      const isServiceAdmin =
        adminServiceKeys.has(key) ||
        adminServiceKeys.has("all") ||
        adminServiceKeys.has("platform");

      router.push((isServiceAdmin ? getServiceAdminPath(key) : service.path) as any);
    },
    [adminServiceKeys]
  );

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={DARK} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Berries Services</Text>
          <Text style={styles.headerSub}>
            {userName ? `Welcome, ${userName}` : "All services in one place"}
          </Text>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            style={styles.bellBtn}
            onPress={() => router.push("/company-stack/berries-services/notifications" as any)}
          >
            <Icon name="bell-outline" size={20} color={BLUE} />
            {notificationCount ? (
              <View style={styles.bellBadge}>
                <Text style={styles.bellBadgeText}>{notificationCount > 9 ? "9+" : notificationCount}</Text>
              </View>
            ) : null}
          </Pressable>

          {avatarUrl ? (
            <Pressable onPress={() => router.push("/company-stack/berries-services/profile" as any)}>
              <Image source={{ uri: avatarUrl }} style={styles.avatar} />
            </Pressable>
          ) : (
            <Pressable
              style={styles.avatarPlaceholder}
              onPress={() => router.push("/company-stack/berries-services/profile" as any)}
            >
              <Icon name="account-outline" size={20} color={BLUE} />
            </Pressable>
          )}
        </View>
      </View>

      {/* Main Content */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.sectionTitle}>All Services</Text>

        <View style={styles.grid}>
          {SERVICES.map((service) => (
            <Pressable
              key={service.key}
              style={[styles.serviceCard, { borderColor: service.color + "40" }]}
              onPress={() => openService(service)}
            >
              <View style={[styles.iconCircle, { backgroundColor: service.color + "18" }]}>
                <Icon name={service.icon} size={24} color={service.color} />
              </View>
              <Text style={styles.serviceTitle} numberOfLines={1}>
                {service.title}
              </Text>
              {adminServiceKeys.has(normalizeServiceKey(service.key)) || adminServiceKeys.has("all") || adminServiceKeys.has("platform") ? (
                <View style={styles.adminPill}>
                  <Icon name="shield-check-outline" size={10} color={service.color} />
                  <Text style={[styles.adminPillText, { color: service.color }]}>Admin</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </View>

        {/* Register Button */}
        <View style={styles.registerSection}>
          <View style={styles.registerIconWrap}>
            <Icon name="briefcase-plus-outline" size={26} color="#ffffff" />
          </View>
          <Text style={styles.registerTitle}>Become a Service Provider</Text>
          <Text style={styles.registerSub}>
            Register to offer your services and earn money on Berries.
            Choose any service below and complete your provider profile.
          </Text>
          <Pressable
            style={styles.registerBtn}
            onPress={() => router.push("/company-stack/berries-services/register" as any)}
          >
            <Icon name="account-plus-outline" size={18} color="#ffffff" />
            <Text style={styles.registerBtnText}>Register as Provider</Text>
          </Pressable>
        </View>

        {/* Quick Register Links */}
        <Text style={styles.sectionTitle}>Quick Register</Text>
        <View style={styles.quickRegisterGrid}>
          {SERVICES.filter((s) => getProviderRegisterPath(s.key)).map((service) => (
            <Pressable
              key={`reg-${service.key}`}
              style={[styles.quickRegCard, { borderColor: service.color + "40" }]}
              onPress={() => {
                const path = getProviderRegisterPath(service.key);
                if (path) router.push(path as any);
              }}
            >
              <Icon name={service.icon} size={22} color={service.color} />
              <Text style={styles.quickRegText}>{service.title}</Text>
            </Pressable>
          ))}
        </View>

        <View style={{ height: 20 }} />
      </ScrollView>

      {/* Bottom Tabs */}
      <View style={styles.bottomTabsBorder}>
        <SafeAreaView edges={["bottom"]} style={styles.bottomTabsSafe}>
          <View style={styles.bottomTabs}>
            <BottomTab title="Home" icon="home-outline" path="/company-stack/berries-services" />
            <BottomTab title="Feed" icon="movie-open-outline" path="/company-stack/berries-services/feed" />
            <BottomTab title="Register" icon="account-plus-outline" path="/company-stack/berries-services/register" />
            <BottomTab title="Post" icon="plus-box-outline" path="/company-stack/berries-services/create-post" />
            <BottomTab title="Alerts" icon="bell-outline" path="/company-stack/berries-services/notifications" />
          </View>
        </SafeAreaView>
      </View>
    </SafeAreaView>
  );
}

function BottomTab({
  title,
  icon,
  path,
}: {
  title: string;
  icon: string;
  path: string;
}) {
  return (
    <Pressable style={styles.bottomTab} onPress={() => router.push(path as any)}>
      <Icon name={icon} size={20} color="#64748b" />
      <Text style={styles.bottomTabText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: CARD_BG,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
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
  headerTitle: { fontSize: 16, fontWeight: "900", color: DARK },
  headerSub: { marginTop: 1, fontSize: 10, fontWeight: "700", color: MUTED },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  bellBadge: {
    position: "absolute",
    top: -2,
    right: -2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: "#ef4444",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 1,
    borderColor: CARD_BG,
  },
  bellBadgeText: { color: "#ffffff", fontSize: 8, fontWeight: "900" },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#e2e8f0",
  },
  avatarPlaceholder: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: BORDER,
  },
  scroll: { flex: 1 },
  scrollContent: { padding: HORIZONTAL_PADDING, paddingTop: 8, paddingBottom: 14 },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "900",
    color: DARK,
    marginTop: 16,
    marginBottom: 10,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GRID_GAP,
  },
  serviceCard: {
    width: CARD_WIDTH,
    backgroundColor: CARD_BG,
    borderRadius: 18,
    borderWidth: 1.5,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 100,
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  serviceTitle: {
    fontSize: 11,
    fontWeight: "800",
    color: DARK,
    textAlign: "center",
  },
  adminPill: {
    marginTop: 7,
    borderRadius: 999,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 7,
    paddingVertical: 3,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  adminPillText: { fontSize: 8, fontWeight: "900" },
  registerSection: {
    marginTop: 18,
    backgroundColor: CARD_BG,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#bfdbfe",
    padding: 16,
    alignItems: "center",
  },
  registerIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  registerTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: DARK,
    textAlign: "center",
  },
  registerSub: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: "600",
    color: MUTED,
    textAlign: "center",
    lineHeight: 16,
    paddingHorizontal: 8,
  },
  registerBtn: {
    marginTop: 14,
    backgroundColor: BLUE,
    borderRadius: 999,
    paddingHorizontal: 24,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    width: "100%",
  },
  registerBtnText: {
    fontSize: 13,
    fontWeight: "900",
    color: "#ffffff",
  },
  quickRegisterGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  quickRegCard: {
    backgroundColor: CARD_BG,
    borderRadius: 16,
    borderWidth: 1.5,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
    minWidth: 72,
    minHeight: 64,
    gap: 4,
  },
  quickRegText: {
    fontSize: 8.5,
    fontWeight: "800",
    color: DARK,
    textAlign: "center",
  },
  bottomTabsBorder: {
    backgroundColor: CARD_BG,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  bottomTabsSafe: {
    backgroundColor: CARD_BG,
  },
  bottomTabs: {
    flexDirection: "row",
    paddingHorizontal: 6,
    paddingVertical: 8,
    backgroundColor: CARD_BG,
  },
  bottomTab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 4,
  },
  bottomTabText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#64748b",
    marginTop: 3,
  },
});
