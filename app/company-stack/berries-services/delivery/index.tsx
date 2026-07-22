// delivery/index.tsx - Delivery Driver Hub with provider detection
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator, Platform, Pressable,
  ScrollView, StyleSheet, Text, View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const GREEN = "#10b981";

export default function DeliveryDriverHub() {
  const [provider, setProvider] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const checkProvider = useCallback(async () => {
    try {
      setLoading(true);
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) { setLoading(false); return; }

      const { data: reg } = await supabase
        .from("berries_provider_registrations")
        .select("id, full_name, verification_status, is_available, rating, total_jobs")
        .eq("user_id", uid)
        .eq("service_type", "delivery")
        .maybeSingle();
      setProvider(reg);
    } catch { /* silent */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { checkProvider(); }, [checkProvider]);

  if (loading) {
    return (
      <SafeAreaView style={s.safe}>
        <View style={s.center}>
          <ActivityIndicator size="large" color={BLUE} />
          <Text style={s.loadingText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.header}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
        </Pressable>
        <Text style={s.headerTitle}>⚡ Berries Delivery Driver</Text>
        <View style={s.backBtn} />
      </View>

      <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
        {provider?.verification_status === "approved" ? (
          <>
            <View style={s.providerBanner}>
              <View style={s.providerIcon}>
                <MaterialCommunityIcons name="package-variant" size={28} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.providerName}>{provider.full_name}</Text>
                <View style={s.providerMetaRow}>
                  <View style={[s.badge, { backgroundColor: provider.verification_status === "approved" ? GREEN+"18" : "#f59e0b18" }]}>
                    <MaterialCommunityIcons name={provider.verification_status === "approved" ? "check-circle" : "clock-outline"} size={12} color={provider.verification_status === "approved" ? GREEN : "#f59e0b"} />
                    <Text style={[s.badgeText, { color: provider.verification_status === "approved" ? GREEN : "#f59e0b" }]}>
                      {provider.verification_status === "approved" ? "Verified" : "Pending"}
                    </Text>
                  </View>
                  {provider.rating > 0 && (
                    <Text style={s.ratingText}>★ {provider.rating.toFixed(1)} · {provider.total_jobs} jobs</Text>
                  )}
                </View>
              </View>
            </View>

            <Pressable style={s.dashBtn} onPress={() => router.push("/company-stack/berries-services/delivery/provider/dashboard" as any)}>
              <MaterialCommunityIcons name="view-dashboard" size={22} color="#fff" />
              <Text style={s.dashBtnText}>Go to Provider Dashboard</Text>
            </Pressable>

            <Pressable style={s.settingsBtn} onPress={() => router.push("/company-stack/berries-services/delivery/provider/profile" as any)}>
              <MaterialCommunityIcons name="cog-outline" size={18} color={BLUE} />
              <Text style={s.settingsBtnText}>Provider Settings</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={s.hero}>
              <View style={s.heroIcon}>
                <MaterialCommunityIcons name="package-variant" size={40} color="#fff" />
              </View>
              <Text style={s.heroTitle}>Berries Delivery Driver</Text>
              <Text style={s.heroSub}>Deliver packages and goods to customers.</Text>
            </View>

            <Pressable style={s.requestBtn} onPress={() => router.push("/company-stack/berries-services/delivery/request" as any)}>
              <MaterialCommunityIcons name="plus-circle-outline" size={24} color="#fff" />
              <View style={{ flex: 1 }}>
                <Text style={s.requestBtnTitle}>Request a Delivery Driver</Text>
                <Text style={s.requestBtnSub}>Get help from verified professionals</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={22} color="rgba(255,255,255,0.7)" />
            </Pressable>

            <Pressable style={s.registerLink} onPress={() => router.push("/company-stack/berries-services/delivery/provider/register" as any)}>
              <MaterialCommunityIcons name="briefcase-plus-outline" size={18} color={BLUE} />
              <Text style={s.registerLinkText}>Become a Delivery Driver Provider</Text>
            </Pressable>
          </>
        )}

        <View style={{ height: 60 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: { fontSize: 12, fontWeight: "700", color: MUTED },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 10, paddingTop: Platform.OS === "ios" ? 0 : 8, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: BORDER },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: TEXT },
  body: { padding: 14, paddingBottom: 30 },
  hero: { alignItems: "center", paddingVertical: 30 },
  heroIcon: { width: 80, height: 80, borderRadius: 40, backgroundColor: BLUE, alignItems: "center", justifyContent: "center", marginBottom: 16 },
  heroTitle: { fontSize: 22, fontWeight: "900", color: TEXT },
  heroSub: { marginTop: 6, fontSize: 13, fontWeight: "600", color: MUTED, textAlign: "center", paddingHorizontal: 20, lineHeight: 18 },
  requestBtn: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: BLUE, borderRadius: 18, padding: 16, marginTop: 10 },
  requestBtnTitle: { fontSize: 15, fontWeight: "900", color: "#fff" },
  requestBtnSub: { fontSize: 10, fontWeight: "700", color: "rgba(255,255,255,0.75)", marginTop: 2 },
  registerLink: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 16, paddingVertical: 14, borderRadius: 16, borderWidth: 1.5, borderColor: BLUE+"40", backgroundColor: "#fff" },
  registerLinkText: { fontSize: 13, fontWeight: "900", color: BLUE },
  providerBanner: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: "#fff", borderRadius: 18, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 14 },
  providerIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  providerName: { fontSize: 16, fontWeight: "900", color: TEXT },
  providerMetaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4, flexWrap: "wrap" },
  badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 9, fontWeight: "900" },
  ratingText: { fontSize: 11, fontWeight: "700", color: MUTED },
  dashBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: BLUE, borderRadius: 14, paddingVertical: 14, marginBottom: 10 },
  dashBtnText: { fontSize: 13, fontWeight: "900", color: "#fff" },
  settingsBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 12, borderRadius: 14, borderWidth: 1, borderColor: BORDER, backgroundColor: "#fff" },
  settingsBtnText: { fontSize: 12, fontWeight: "900", color: BLUE },
});
