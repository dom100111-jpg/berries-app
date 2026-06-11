import { router } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type TabKey = "home" | "services" | "activity" | "account";

const RECENT_PLACES = [
  {
    title: "Taichung Station",
    sub: "Central District, Taichung City",
  },
  {
    title: "Food Vip Taichung Branch",
    sub: "Dunhua Rd, Taichung City",
  },
];

const SERVICE_GROUPS = [
  {
    title: "Go anywhere",
    items: [
      { title: "Trip", icon: "🚗", route: "/company-stack/transport/request-ride" },
      { title: "Reserve", icon: "📅", route: "/company-stack/transport/request-ride" },
      { title: "Match trip", icon: "👥", route: "/company-stack/transport/request-ride" },
      { title: "Elderly people", icon: "🧓", route: "/company-stack/transport/request-ride" },
      { title: "Send items", icon: "📦", route: "/company-stack/transport/request-ride" },
    ],
  },
  {
    title: "Get anything delivered",
    items: [
      { title: "Food", icon: "🍱", route: "/company-stack/transport/request-ride" },
      { title: "Grocery", icon: "🛒", route: "/company-stack/transport/request-ride" },
      { title: "Flowers", icon: "💐", route: "/company-stack/transport/request-ride" },
      { title: "Courier", icon: "🚚", route: "/company-stack/transport/request-ride" },
      { title: "Breakdown", icon: "🛠️", route: "/company-stack/transport/request-breakdown" },
      { title: "Truck", icon: "🚛", route: "/company-stack/transport/request-ride" },
    ],
  },
];

export default function TransportHomeNative() {
  const [tab, setTab] = useState<TabKey>("home");

  const title = useMemo(() => {
    if (tab === "home") return "Berries";
    if (tab === "services") return "Services";
    if (tab === "activity") return "Activity";
    return "Account";
  }, [tab]);

  function openTrip() {
    router.push("/company-stack/transport/request-ride");
  }

  function renderHome() {
    return (
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.topTabs}>
          <Text style={styles.topTabActive}>🚗 Ride</Text>
          <Text style={styles.topTab}>🍱 Delivery</Text>
          <Text style={styles.topTab}>🚚 Courier</Text>
          <Text style={styles.topTab}>🛠️ Help</Text>
        </View>

        <Pressable style={styles.whereBox} onPress={openTrip}>
          <Text style={styles.whereIcon}>⌕</Text>
          <Text style={styles.whereText}>Where to?</Text>
          <View style={styles.laterPill}>
            <Text style={styles.laterText}>📅 Later</Text>
          </View>
        </Pressable>

        {RECENT_PLACES.map((item) => (
          <Pressable key={item.title} style={styles.recentRow} onPress={openTrip}>
            <View style={styles.roundIcon}>
              <Text>🕘</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.recentTitle}>{item.title}</Text>
              <Text style={styles.recentSub}>{item.sub}</Text>
            </View>
          </Pressable>
        ))}

        <View style={styles.blueCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.blueTitle}>Plan your ride</Text>
            <Text style={styles.blueSub}>Book now, reserve later, or match a trip.</Text>
            <Pressable style={styles.whitePill} onPress={openTrip}>
              <Text style={styles.whitePillText}>Start</Text>
            </Pressable>
          </View>
          <Text style={styles.bigEmoji}>🚘</Text>
        </View>

        <View style={styles.blueCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.blueTitle}>Need help?</Text>
            <Text style={styles.blueSub}>Request breakdown, truck, delivery, or courier help.</Text>
            <Pressable
              style={styles.whitePill}
              onPress={() => router.push("/company-stack/transport/request-breakdown")}
            >
              <Text style={styles.whitePillText}>Open services</Text>
            </Pressable>
          </View>
          <Text style={styles.bigEmoji}>🛠️</Text>
        </View>
      </ScrollView>
    );
  }

  function renderServices() {
    return (
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        {SERVICE_GROUPS.map((group) => (
          <View key={group.title}>
            <Text style={styles.sectionTitle}>{group.title}</Text>

            <View style={styles.serviceGrid}>
              {group.items.map((item) => (
                <Pressable
                  key={item.title}
                  style={styles.serviceCard}
                  onPress={() => router.push(item.route as any)}
                >
                  <Text style={styles.serviceIcon}>{item.icon}</Text>
                  <Text style={styles.serviceTitle}>{item.title}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ))}
      </ScrollView>
    );
  }

  function renderActivity() {
    return (
      <View style={styles.emptyWrap}>
        <Text style={styles.emptyIcon}>🕘</Text>
        <Text style={styles.emptyTitle}>No activity yet</Text>
        <Text style={styles.emptySub}>Your rides, deliveries, and breakdown requests will show here.</Text>
      </View>
    );
  }

  function renderAccount() {
    return (
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <View style={styles.profileRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>D</Text>
          </View>
          <View>
            <Text style={styles.profileName}>Dominic Dlamini</Text>
            <Text style={styles.rating}>★ 4.92</Text>
          </View>
        </View>

        {[
          ["❓", "Help"],
          ["💳", "Wallet"],
          ["🛡️", "Safety"],
          ["📥", "Inbox"],
          ["⚙️", "Settings"],
          ["👨‍👩‍👧", "Family"],
        ].map(([icon, label]) => (
          <Pressable key={label} style={styles.accountRow}>
            <Text style={styles.accountIcon}>{icon}</Text>
            <Text style={styles.accountText}>{label}</Text>
            <Text style={styles.arrow}>›</Text>
          </Pressable>
        ))}
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{title}</Text>
      </View>

      <View style={styles.body}>
        {tab === "home" ? renderHome() : null}
        {tab === "services" ? renderServices() : null}
        {tab === "activity" ? renderActivity() : null}
        {tab === "account" ? renderAccount() : null}
      </View>

      <View style={styles.bottomTabs}>
        {[
          ["home", "⌂", "Home"],
          ["services", "▦", "Services"],
          ["activity", "▤", "Activity"],
          ["account", "♙", "Account"],
        ].map(([key, icon, label]) => {
          const active = tab === key;

          return (
            <Pressable
              key={key}
              onPress={() => setTab(key as TabKey)}
              style={styles.tabButton}
            >
              <Text style={[styles.tabIcon, active && styles.tabActive]}>{icon}</Text>
              <Text style={[styles.tabLabel, active && styles.tabActive]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#ffffff" },
  header: {
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 8,
  },
  headerTitle: {
    fontSize: 34,
    fontWeight: "900",
    color: "#111827",
  },
  body: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 110,
  },

  topTabs: {
    flexDirection: "row",
    gap: 18,
    marginBottom: 16,
  },
  topTabActive: {
    fontSize: 15,
    fontWeight: "900",
    color: "#111827",
    borderBottomWidth: 2,
    borderBottomColor: "#111827",
    paddingBottom: 8,
  },
  topTab: {
    fontSize: 15,
    fontWeight: "700",
    color: "#64748b",
    paddingBottom: 8,
  },

  whereBox: {
    minHeight: 58,
    borderRadius: 999,
    backgroundColor: "#f3f4f6",
    borderWidth: 1,
    borderColor: "#d1d5db",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    marginBottom: 14,
  },
  whereIcon: { fontSize: 24, marginRight: 10 },
  whereText: {
    flex: 1,
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
  },
  laterPill: {
    borderRadius: 999,
    backgroundColor: "#e5e7eb",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  laterText: { fontSize: 13, fontWeight: "900", color: "#111827" },

  recentRow: {
    minHeight: 78,
    borderRadius: 18,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#eeeeee",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  roundIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#f3f4f6",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  recentTitle: { color: "#111827", fontSize: 16, fontWeight: "900" },
  recentSub: { color: "#64748b", fontSize: 12, fontWeight: "700", marginTop: 3 },

  blueCard: {
    minHeight: 150,
    borderRadius: 22,
    backgroundColor: "#123ee8",
    padding: 18,
    marginTop: 16,
    flexDirection: "row",
    alignItems: "center",
  },
  blueTitle: { color: "#ffffff", fontSize: 22, fontWeight: "900" },
  blueSub: {
    color: "rgba(255,255,255,0.84)",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 8,
    lineHeight: 18,
  },
  whitePill: {
    alignSelf: "flex-start",
    marginTop: 18,
    backgroundColor: "#ffffff",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  whitePillText: { color: "#111827", fontWeight: "900" },
  bigEmoji: { fontSize: 54, marginLeft: 12 },

  sectionTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: "#111827",
    marginTop: 10,
    marginBottom: 14,
  },
  serviceGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 22,
  },
  serviceCard: {
    width: "30.8%",
    minHeight: 112,
    borderRadius: 18,
    backgroundColor: "#f3f4f6",
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
  },
  serviceIcon: { fontSize: 32, marginBottom: 10 },
  serviceTitle: {
    textAlign: "center",
    fontSize: 12,
    color: "#111827",
    fontWeight: "900",
  },

  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 26,
    paddingBottom: 80,
  },
  emptyIcon: { fontSize: 48 },
  emptyTitle: {
    marginTop: 14,
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
  },
  emptySub: {
    marginTop: 8,
    textAlign: "center",
    fontSize: 13,
    fontWeight: "700",
    color: "#64748b",
    lineHeight: 19,
  },

  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 18,
  },
  avatar: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },
  avatarText: { fontSize: 28, fontWeight: "900", color: "#111827" },
  profileName: { fontSize: 28, fontWeight: "900", color: "#111827" },
  rating: { marginTop: 4, fontSize: 12, color: "#111827", fontWeight: "800" },

  accountRow: {
    minHeight: 62,
    borderRadius: 16,
    backgroundColor: "#f6f6f6",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  accountIcon: { width: 36, fontSize: 20 },
  accountText: { flex: 1, fontSize: 16, fontWeight: "900", color: "#111827" },
  arrow: { fontSize: 24, color: "#94a3b8" },

  bottomTabs: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    minHeight: 82,
    backgroundColor: "rgba(255,255,255,0.98)",
    borderTopWidth: 1,
    borderTopColor: "#e5e7eb",
    flexDirection: "row",
    paddingTop: 10,
    paddingBottom: 14,
  },
  tabButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  tabIcon: { fontSize: 22, color: "#94a3b8", fontWeight: "900" },
  tabLabel: { marginTop: 4, fontSize: 11, color: "#94a3b8", fontWeight: "900" },
  tabActive: { color: "#111827" },
});