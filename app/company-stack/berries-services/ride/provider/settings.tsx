// app/company-stack/berries-services/ride/provider/settings.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const BG = "#f7fbff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

type ProviderProfile = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_area?: string | null;
  is_available?: boolean | null;
  verification_status?: string | null;
  can_receive_jobs?: boolean | null;
  status?: string | null;
};

type VehicleRow = {
  id: string;
  make?: string | null;
  model?: string | null;
  plate_number?: string | null;
  vehicle_type?: string | null;
  vehicle_verification_status?: string | null;
  is_active?: boolean | null;
};

function displayName(provider?: ProviderProfile | null) {
  return provider?.display_name || provider?.full_name || "Driver";
}

function statusText(provider?: ProviderProfile | null) {
  if (!provider) return "No profile";
  if (provider.verification_status === "approved" && provider.can_receive_jobs) return "Approved";
  if (provider.verification_status === "rejected") return "Rejected";
  return "Pending";
}

export default function RideProviderSettings() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingOnline, setSavingOnline] = useState(false);

  const [provider, setProvider] = useState<ProviderProfile | null>(null);
  const [vehicle, setVehicle] = useState<VehicleRow | null>(null);

  const loadData = useCallback(async () => {
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login" as any);
        return;
      }

      const { data: providerData, error: providerError } = await supabase
        .from("transport_provider_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (providerError) throw providerError;

      const safeProvider = (providerData as ProviderProfile) || null;
      setProvider(safeProvider);

      if (!safeProvider?.id) {
        setVehicle(null);
        return;
      }

      const { data: vehicleData } = await supabase
        .from("transport_vehicles")
        .select("*")
        .eq("provider_id", safeProvider.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      setVehicle((vehicleData as VehicleRow) || null);
    } catch (error: any) {
      Alert.alert("Settings error", error?.message || "Could not load provider settings.");
    } finally {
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

  async function toggleOnline() {
    try {
      if (!provider?.id) return;

      if (provider.verification_status !== "approved" || provider.can_receive_jobs !== true) {
        Alert.alert("Approval required", "Your driver profile must be approved before going online.");
        return;
      }

      setSavingOnline(true);
      const nextValue = !provider.is_available;

      const { error } = await supabase
        .from("transport_provider_profiles")
        .update({
          is_available: nextValue,
          status: nextValue ? "active" : "approved",
          updated_at: new Date().toISOString(),
        })
        .eq("id", provider.id);

      if (error) throw error;

      setProvider({
        ...provider,
        is_available: nextValue,
        status: nextValue ? "active" : "approved",
      });
    } catch (error: any) {
      Alert.alert("Update failed", error?.message || "Could not update online status.");
    } finally {
      setSavingOnline(false);
    }
  }

  async function signOut() {
    Alert.alert("Sign out", "Do you want to sign out from this account?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out",
        style: "destructive",
        onPress: async () => {
          await supabase.auth.signOut();
          router.replace("/auth/login" as any);
        },
      },
    ]);
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading provider settings...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <Header />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.profileCard}>
          <View style={styles.avatar}>
            <MaterialCommunityIcons name="account-tie-outline" size={24} color={BLUE} />
          </View>

          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{displayName(provider)}</Text>
            <Text style={styles.sub}>{provider?.phone || provider?.email || "No contact saved"}</Text>
            <Text style={styles.smallSub}>{provider?.service_area || "No service area saved"}</Text>
          </View>

          <View style={styles.badge}>
            <Text style={styles.badgeText}>{statusText(provider)}</Text>
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Driver Status</Text>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>Online mode</Text>
              <Text style={styles.rowSub}>
                Turn on when you are ready to receive ride requests.
              </Text>
            </View>

            <Switch
              value={!!provider?.is_available}
              onValueChange={toggleOnline}
              disabled={savingOnline}
            />
          </View>

          <InfoRow label="Account" value={statusText(provider)} />
          <InfoRow label="Jobs" value={provider?.can_receive_jobs ? "Allowed" : "Blocked"} />
          <InfoRow label="Vehicle" value={vehicle?.vehicle_verification_status || "No vehicle"} />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Provider Tools</Text>

          <SettingButton
            icon="map-marker-radius-outline"
            title="Open live map"
            subtitle="See incoming ride requests on the driver map"
            onPress={() => router.push("/company-stack/berries-services/ride/provider/live-map" as any)}
          />

          <SettingButton
            icon="file-document-edit-outline"
            title="Update verification"
            subtitle="Update driver documents and verification information"
            onPress={() => router.push("/company-stack/berries-services/ride/provider/verification" as any)}
          />

          <SettingButton
            icon="car-cog"
            title="Vehicle settings"
            subtitle={
              vehicle
                ? `${vehicle.make || "Vehicle"} ${vehicle.model || ""} • ${vehicle.plate_number || "No plate"}`
                : "Register or update your vehicle"
            }
            onPress={() => router.push("/company-stack/berries-services/ride/provider/vehicle-register" as any)}
          />

          <SettingButton
            icon="wallet-outline"
            title="Wallet"
            subtitle="View earnings, payments and settlement notes"
            onPress={() => router.push("/company-stack/berries-services/ride/provider/wallet" as any)}
          />

          <SettingButton
            icon="history"
            title="Trips"
            subtitle="View completed and active driver trips"
            onPress={() => router.push("/company-stack/berries-services/ride/provider/trips" as any)}
          />

          <SettingButton
            icon="message-alert-outline"
            title="Admin help"
            subtitle="Send support requests to Ride Admin"
            onPress={() => router.push("/company-stack/berries-services/ride/provider/admin-help" as any)}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Customer Mode</Text>

          <SettingButton
            icon="car-clock"
            title="Request a ride"
            subtitle="Use Berries as a customer when you are not driving"
            onPress={() => router.push("/company-stack/berries-services/ride/request" as any)}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account</Text>

          <SettingButton
            icon="logout"
            title="Sign out"
            subtitle="Leave this account on this device"
            danger
            onPress={signOut}
          />
        </View>

        <View style={{ height: 26 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Header() {
  return (
    <View style={styles.header}>
      <Pressable style={styles.backBtn} onPress={() => router.back()}>
        <MaterialCommunityIcons name="chevron-left" size={22} color={TEXT} />
      </Pressable>

      <View style={{ flex: 1 }}>
        <Text style={styles.headerTitle}>Provider Settings</Text>
        <Text style={styles.headerSub}>Driver account and tools</Text>
      </View>

      <MaterialCommunityIcons name="cog-outline" size={20} color={BLUE} />
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function SettingButton({
  icon,
  title,
  subtitle,
  danger,
  onPress,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  subtitle: string;
  danger?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.settingBtn} onPress={onPress}>
      <View style={[styles.settingIcon, danger && styles.dangerIcon]}>
        <MaterialCommunityIcons name={icon} size={17} color={danger ? "#dc2626" : BLUE} />
      </View>

      <View style={{ flex: 1 }}>
        <Text style={[styles.settingTitle, danger && styles.dangerText]}>{title}</Text>
        <Text style={styles.settingSub}>{subtitle}</Text>
      </View>

      <MaterialCommunityIcons name="chevron-right" size={18} color={MUTED} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: {
    flex: 1,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: "800",
    color: MUTED,
  },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: TEXT,
  },
  headerSub: {
    marginTop: 1,
    fontSize: 10,
    fontWeight: "700",
    color: MUTED,
  },
  content: {
    padding: 12,
  },
  profileCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    fontSize: 13,
    fontWeight: "900",
    color: TEXT,
  },
  sub: {
    marginTop: 2,
    fontSize: 9,
    fontWeight: "700",
    color: MUTED,
  },
  smallSub: {
    marginTop: 2,
    fontSize: 8.5,
    fontWeight: "700",
    color: MUTED,
  },
  badge: {
    backgroundColor: "#dcfce7",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  badgeText: {
    fontSize: 8.5,
    fontWeight: "900",
    color: "#166534",
  },
  section: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: TEXT,
    marginBottom: 8,
  },
  switchRow: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#eef4ff",
    paddingBottom: 10,
    marginBottom: 4,
  },
  rowTitle: {
    fontSize: 12,
    fontWeight: "900",
    color: TEXT,
  },
  rowSub: {
    marginTop: 2,
    fontSize: 9,
    lineHeight: 13,
    fontWeight: "700",
    color: MUTED,
  },
  infoRow: {
    borderTopWidth: 1,
    borderTopColor: "#eef4ff",
    paddingVertical: 9,
    flexDirection: "row",
    gap: 10,
  },
  infoLabel: {
    width: 80,
    fontSize: 9,
    fontWeight: "800",
    color: MUTED,
  },
  infoValue: {
    flex: 1,
    fontSize: 10,
    fontWeight: "900",
    color: TEXT,
  },
  settingBtn: {
    minHeight: 58,
    borderTopWidth: 1,
    borderTopColor: "#eef4ff",
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  settingIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  dangerIcon: {
    backgroundColor: "#fee2e2",
  },
  settingTitle: {
    fontSize: 11,
    fontWeight: "900",
    color: TEXT,
  },
  settingSub: {
    marginTop: 2,
    fontSize: 9,
    lineHeight: 13,
    fontWeight: "700",
    color: MUTED,
  },
  dangerText: {
    color: "#dc2626",
  },
});