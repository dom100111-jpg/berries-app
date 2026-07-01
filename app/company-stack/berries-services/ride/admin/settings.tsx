// app/company-stack/berries-services/ride/admin/settings.tsx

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
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";

type RideSetting = {
  id: string;
  key?: string | null;
  value?: any;
  enabled?: boolean | null;
  title?: string | null;
  description?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

const BLUE = "#0f67ff";
const BG = "#f7fbff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

const DEFAULT_SETTINGS = [
  {
    key: "ride_enabled",
    title: "Ride Service Active",
    description: "Allow customers to request rides.",
    icon: "car-connected",
    enabled: true,
  },
  {
    key: "driver_auto_accept",
    title: "Driver Auto Accept",
    description: "Allow fast driver acceptance for available rides.",
    icon: "flash-outline",
    enabled: false,
  },
  {
    key: "admin_live_monitor",
    title: "Live Monitor",
    description: "Allow admin to monitor active rides on the map.",
    icon: "map-marker-path",
    enabled: true,
  },
  {
    key: "driver_payouts",
    title: "Driver Payouts",
    description: "Allow payout tracking for ride drivers.",
    icon: "cash-check",
    enabled: true,
  },
  {
    key: "ride_disputes",
    title: "Ride Disputes",
    description: "Allow disputes and ride problem reviews.",
    icon: "alert-circle-outline",
    enabled: true,
  },
  {
    key: "driver_admin_requests",
    title: "Driver Admin Requests",
    description: "Allow drivers to send support requests to admin.",
    icon: "clipboard-text-outline",
    enabled: true,
  },
] as const;

export default function RideAdminSettings() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [settings, setSettings] = useState<RideSetting[]>([]);
  const [missingTable, setMissingTable] = useState(false);

  const loadSettings = useCallback(async () => {
    try {
      setMissingTable(false);

      const { data, error } = await supabase
        .from("transport_admin_settings")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        setMissingTable(true);
        setSettings([]);
      } else {
        setSettings((data || []) as RideSetting[]);
      }
    } catch (e: any) {
      Alert.alert("Settings error", e?.message || "Failed to load ride settings.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const settingMap = useMemo(() => {
    const map: Record<string, RideSetting> = {};
    settings.forEach((item) => {
      if (item.key) map[item.key] = item;
    });
    return map;
  }, [settings]);

  const toggleSetting = useCallback(
    async (key: string, currentValue: boolean) => {
      if (missingTable) {
        Alert.alert(
          "Settings table missing",
          "Create transport_admin_settings first before saving ride admin settings."
        );
        return;
      }

      try {
        const existing = settingMap[key];
        const newValue = !currentValue;

        if (existing?.id) {
          const { error } = await supabase
            .from("transport_admin_settings")
            .update({
              enabled: newValue,
              value: newValue,
              updated_at: new Date().toISOString(),
            })
            .eq("id", existing.id);

          if (error) throw error;
        } else {
          const template = DEFAULT_SETTINGS.find((s) => s.key === key);

          const { error } = await supabase.from("transport_admin_settings").insert({
            key,
            title: template?.title || key,
            description: template?.description || "",
            enabled: newValue,
            value: newValue,
          });

          if (error) throw error;
        }

        loadSettings();
      } catch (e: any) {
        Alert.alert("Save failed", e?.message || "Could not update setting.");
      }
    },
    [loadSettings, missingTable, settingMap]
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadSettings();
  }, [loadSettings]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator color={BLUE} />
          <Text style={styles.loadingText}>Loading ride settings...</Text>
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
          <Text style={styles.title}>Ride Settings</Text>
          <Text style={styles.subtitle}>Ride admin controls only</Text>
        </View>

        <Pressable style={styles.iconBtn} onPress={loadSettings}>
          <MaterialCommunityIcons name="refresh" size={18} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {missingTable ? (
          <View style={styles.noticeCard}>
            <MaterialCommunityIcons name="database-alert-outline" size={18} color={BLUE} />
            <Text style={styles.noticeText}>
              The table transport_admin_settings is not created yet. This screen is ready, but
              settings will only save after the backend table is added.
            </Text>
          </View>
        ) : null}

        <View style={styles.noticeCard}>
          <MaterialCommunityIcons name="information-outline" size={18} color={BLUE} />
          <Text style={styles.noticeText}>
            These settings are only for Berries Ride admin. They do not control the full Berries app
            admin.
          </Text>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <MaterialCommunityIcons name="cog-outline" size={16} color={BLUE} />
            </View>
            <Text style={styles.sectionTitle}>Ride Controls</Text>
          </View>

          {DEFAULT_SETTINGS.map((item) => {
            const saved = settingMap[item.key];
            const enabled =
              typeof saved?.enabled === "boolean"
                ? saved.enabled
                : typeof saved?.value === "boolean"
                  ? saved.value
                  : item.enabled;

            return (
              <View key={item.key} style={styles.settingRow}>
                <View style={styles.settingIcon}>
                  <MaterialCommunityIcons name={item.icon} size={17} color={BLUE} />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>{item.title}</Text>
                  <Text style={styles.settingText}>{item.description}</Text>
                </View>

                <Switch
                  value={enabled}
                  onValueChange={() => toggleSetting(item.key, enabled)}
                  trackColor={{ false: "#dbeafe", true: "#bfdbfe" }}
                  thumbColor={enabled ? BLUE : "#94a3b8"}
                />
              </View>
            );
          })}
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionIcon}>
              <MaterialCommunityIcons name="shield-account-outline" size={16} color={BLUE} />
            </View>
            <Text style={styles.sectionTitle}>Admin Permission Notes</Text>
          </View>

          <InfoRow icon="account-tie-outline" text="Providers page is for ride drivers only." />
          <InfoRow icon="account-group-outline" text="Customers page shows only ride customers needing review." />
          <InfoRow icon="alert-circle-outline" text="Disputes are separated from normal admin requests." />
          <InfoRow icon="check-decagram-outline" text="Verification stays inside Provider Verification." />
        </View>

        <View style={{ height: 28 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function InfoRow({
  icon,
  text,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  text: string;
}) {
  return (
    <View style={styles.infoRow}>
      <MaterialCommunityIcons name={icon} size={15} color={BLUE} />
      <Text style={styles.infoText}>{text}</Text>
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
  noticeCard: {
    marginBottom: 12,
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
    marginBottom: 12,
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
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: "#eef4ff",
  },
  settingIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: BORDER,
  },
  settingTitle: {
    fontSize: 12,
    fontWeight: "900",
    color: TEXT,
  },
  settingText: {
    marginTop: 2,
    fontSize: 9,
    lineHeight: 13,
    fontWeight: "700",
    color: MUTED,
  },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "#eef4ff",
  },
  infoText: {
    flex: 1,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "700",
    color: "#475569",
  },
});