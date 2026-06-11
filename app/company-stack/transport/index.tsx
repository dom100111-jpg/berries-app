import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

export default function TransportHomeScreen() {
  const [isTransportAdmin, setIsTransportAdmin] = useState(false);

  useEffect(() => {
    checkTransportAdmin();
  }, []);

  async function checkTransportAdmin() {
    const { data: authData } = await supabase.auth.getUser();
    const user = authData.user;

    if (!user) return;

    const { data } = await supabase
      .from("transport_admins")
      .select("id")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .maybeSingle();

    setIsTransportAdmin(!!data);
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircle1} />
      <View style={styles.bgCircle2} />
      <View style={styles.bgCircle3} />

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={styles.backArrow}>‹</Text>
          </Pressable>

          <Text style={styles.headerTitle}>Transport</Text>
        </View>

        <Text style={styles.description}>
          Rides, roadside assistance, towing, mechanics and transport services.
        </Text>

        <Text style={styles.sectionTitle}>Need a service</Text>

        <Pressable
          style={styles.row}
          onPress={() => router.push("/company-stack/transport/request-ride")}
        >
          <Text style={styles.icon}>🚕</Text>
          <View style={styles.textWrap}>
            <Text style={styles.title}>Request Ride</Text>
            <Text style={styles.sub}>Find nearby drivers</Text>
          </View>
          <Text style={styles.arrow}>›</Text>
        </Pressable>

        <View style={styles.line} />

        <Pressable
          style={styles.row}
          onPress={() => router.push("/company-stack/transport/request-breakdown")}
        >
          <Text style={styles.icon}>🛠️</Text>
          <View style={styles.textWrap}>
            <Text style={styles.title}>Breakdown Help</Text>
            <Text style={styles.sub}>Tyre, battery, fuel, towing</Text>
          </View>
          <Text style={styles.arrow}>›</Text>
        </Pressable>

        <View style={styles.line} />

        <Text style={styles.sectionTitle}>Provide a service</Text>

        <Pressable
          style={styles.row}
          onPress={() => router.push("/company-stack/transport/provider-register")}
        >
          <Text style={styles.icon}>🚚</Text>
          <View style={styles.textWrap}>
            <Text style={styles.title}>Register Vehicle</Text>
            <Text style={styles.sub}>Driver, towing or mechanic</Text>
          </View>
          <Text style={styles.arrow}>›</Text>
        </Pressable>

        <View style={styles.line} />

        <Pressable
          style={styles.row}
          onPress={() => router.push("/company-stack/transport/provider-dashboard")}
        >
          <Text style={styles.icon}>📍</Text>
          <View style={styles.textWrap}>
            <Text style={styles.title}>Provider Dashboard</Text>
            <Text style={styles.sub}>Jobs, requests and earnings</Text>
          </View>
          <Text style={styles.arrow}>›</Text>
        </Pressable>

        <View style={styles.line} />

        <Text style={styles.sectionTitle}>Activity</Text>

        <Pressable
          style={styles.row}
          onPress={() => router.push("/company-stack/transport/my-requests")}
        >
          <Text style={styles.icon}>📄</Text>
          <View style={styles.textWrap}>
            <Text style={styles.title}>My Requests</Text>
            <Text style={styles.sub}>View current and previous requests</Text>
          </View>
          <Text style={styles.arrow}>›</Text>
        </Pressable>

        <View style={styles.line} />

       {isTransportAdmin ? (
  <>
    <Text style={styles.sectionTitle}>Admin</Text>

    <Pressable
      style={styles.row}
      onPress={() =>
        router.push("/company-stack/transport/admin/provider-verification")
      }
    >
      <Text style={styles.icon}>🛡️</Text>

      <View style={styles.textWrap}>
        <Text style={styles.title}>Provider Verification</Text>
        <Text style={styles.sub}>Approve drivers and vehicles</Text>
      </View>

      <Text style={styles.arrow}>›</Text>
    </Pressable>

    <View style={styles.line} />

    <Pressable
      style={styles.row}
      onPress={() =>
        router.push("/company-stack/transport/admin-wallet")
      }
    >
      <Text style={styles.icon}>💰</Text>

      <View style={styles.textWrap}>
        <Text style={styles.title}>Transport Wallet</Text>
        <Text style={styles.sub}>View Berries, admin and driver money</Text>
      </View>

      <Text style={styles.arrow}>›</Text>
    </Pressable>

    <View style={styles.line} />
  </>
) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7fbff",
  },

  bgCircle1: {
    position: "absolute",
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: "rgba(191,219,254,0.25)",
    top: -60,
    right: -80,
  },

  bgCircle2: {
    position: "absolute",
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: "rgba(147,197,253,0.18)",
    bottom: 120,
    left: -70,
  },

  bgCircle3: {
    position: "absolute",
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "rgba(191,219,254,0.20)",
    top: 280,
    right: -30,
  },

  container: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 40,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },

  backArrow: {
    fontSize: 22,
    color: "#1e293b",
    fontWeight: "400",
    marginRight: 12,
  },

  headerTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
  },

  description: {
    color: "#64748b",
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 22,
  },

  sectionTitle: {
    fontSize: 12,
    fontWeight: "900",
    color: "#3556a8",
    textTransform: "uppercase",
    marginTop: 12,
    marginBottom: 8,
  },

  row: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
  },

  icon: {
    width: 36,
    fontSize: 20,
  },

  textWrap: {
    flex: 1,
  },

  title: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "800",
  },

  sub: {
    color: "#64748b",
    fontSize: 11,
    marginTop: 2,
  },

  arrow: {
    color: "#94a3b8",
    fontSize: 18,
  },

  line: {
    height: 1,
    backgroundColor: "rgba(148,163,184,0.15)",
  },
});