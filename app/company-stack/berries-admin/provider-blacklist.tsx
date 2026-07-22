import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const Icon = MaterialCommunityIcons as any;
const BLUE = "#0f67ff";
const RED = "#ef4444";
const GREEN = "#16a34a";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";

type BlacklistRow = {
  id: string;
  provider_id?: string | null;
  user_id?: string | null;
  service_type?: string | null;
  country_code?: string | null;
  city?: string | null;
  reason?: string | null;
  active?: boolean | null;
  blacklisted_at?: string | null;
  cleared_at?: string | null;
  cleared_reason?: string | null;
};

export default function ProviderBlacklistScreen() {
  const [rows, setRows] = useState<BlacklistRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCleared, setShowCleared] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase.from("berries_provider_blacklist").select("*").order("blacklisted_at", { ascending: false });
      if (!showCleared) query = query.eq("active", true);
      const { data, error } = await query.limit(500);
      if (error) throw error;
      setRows((data || []) as BlacklistRow[]);
    } catch (error: any) {
      Alert.alert("Blacklist unavailable", error?.message || "Unable to load provider blacklist.");
    } finally {
      setLoading(false);
    }
  }, [showCleared]);

  useEffect(() => { load(); }, [load]);

  const activeCount = useMemo(() => rows.filter((row) => row.active !== false).length, [rows]);

  const clearBlacklist = useCallback((row: BlacklistRow) => {
    Alert.alert(
      "Clear permanent blacklist?",
      "This allows the identity to apply again. Historical provider, trip and wallet records will remain.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear blacklist",
          style: "destructive",
          onPress: async () => {
            setBusyId(row.id);
            try {
              const { error } = await supabase.rpc("berries_clear_provider_blacklist", {
                p_blacklist_id: row.id,
                p_reason: "Manually cleared by platform administration",
              });
              if (error) throw error;
              await load();
            } catch (error: any) {
              Alert.alert("Clear failed", error?.message || "Unable to clear this blacklist record.");
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  }, [load]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.iconButton} onPress={() => router.back()}><Icon name="chevron-left" size={24} color={DARK} /></Pressable>
        <View style={{ flex: 1 }}><Text style={styles.title}>Provider Blacklist</Text><Text style={styles.subtitle}>Platform administration only</Text></View>
        <Pressable style={styles.iconButton} onPress={load}><Icon name="refresh" size={21} color={BLUE} /></Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.summary}>
          <Icon name="account-cancel" size={25} color={RED} />
          <View style={{ flex: 1 }}><Text style={styles.summaryValue}>{activeCount}</Text><Text style={styles.summaryLabel}>Visible active blacklist records</Text></View>
        </View>

        <Pressable style={styles.toggle} onPress={() => setShowCleared((value) => !value)}>
          <Icon name={showCleared ? "checkbox-marked" : "checkbox-blank-outline"} size={20} color={BLUE} />
          <Text style={styles.toggleText}>Include manually cleared records</Text>
        </Pressable>

        {loading ? <ActivityIndicator style={{ marginTop: 40 }} color={BLUE} /> : rows.length === 0 ? (
          <View style={styles.empty}><Icon name="shield-check-outline" size={38} color={GREEN} /><Text style={styles.emptyTitle}>No blacklist records</Text></View>
        ) : rows.map((row) => (
          <View key={row.id} style={styles.card}>
            <View style={styles.cardTop}>
              <View style={[styles.badge, { backgroundColor: row.active === false ? "#e2e8f0" : "#fee2e2" }]}>
                <Text style={[styles.badgeText, { color: row.active === false ? MUTED : RED }]}>{row.active === false ? "CLEARED" : "ACTIVE"}</Text>
              </View>
              <Text style={styles.date}>{row.blacklisted_at ? new Date(row.blacklisted_at).toLocaleDateString() : ""}</Text>
            </View>
            <Text style={styles.cardTitle}>{String(row.service_type || "provider").replace(/_/g, " ")}</Text>
            <Text style={styles.meta}>{[row.city, row.country_code].filter(Boolean).join(", ") || "Jurisdiction unavailable"}</Text>
            <Text style={styles.reason}>{row.reason || "Provider removed for unpaid platform debt."}</Text>
            <Text style={styles.idText}>Provider: {row.provider_id || "Not linked"}</Text>
            {row.active !== false ? (
              <Pressable disabled={busyId === row.id} style={styles.clearButton} onPress={() => clearBlacklist(row)}>
                {busyId === row.id ? <ActivityIndicator color="#fff" /> : <><Icon name="lock-open-check-outline" size={18} color="#fff" /><Text style={styles.clearText}>Clear manually</Text></>}
              </Pressable>
            ) : <Text style={styles.clearedText}>{row.cleared_reason || "Cleared by platform administration"}</Text>}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG }, header: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, backgroundColor: CARD, borderBottomWidth: 1, borderBottomColor: BORDER },
  iconButton: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#f1f5f9" }, title: { fontSize: 20, fontWeight: "800", color: DARK }, subtitle: { fontSize: 12, color: MUTED, marginTop: 2 },
  content: { padding: 16, paddingBottom: 50 }, summary: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: CARD, padding: 18, borderRadius: 18, borderWidth: 1, borderColor: BORDER }, summaryValue: { fontSize: 25, fontWeight: "900", color: DARK }, summaryLabel: { color: MUTED },
  toggle: { flexDirection: "row", alignItems: "center", gap: 9, marginVertical: 15 }, toggleText: { fontWeight: "700", color: DARK }, card: { backgroundColor: CARD, borderRadius: 16, borderWidth: 1, borderColor: BORDER, padding: 16, marginBottom: 12 }, cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 }, badgeText: { fontSize: 10, fontWeight: "900" }, date: { fontSize: 11, color: MUTED }, cardTitle: { marginTop: 12, fontSize: 17, fontWeight: "800", color: DARK, textTransform: "capitalize" }, meta: { marginTop: 3, color: BLUE, fontWeight: "700" }, reason: { marginTop: 10, color: DARK, lineHeight: 20 }, idText: { marginTop: 9, fontSize: 11, color: MUTED }, clearButton: { marginTop: 14, minHeight: 43, borderRadius: 12, backgroundColor: RED, flexDirection: "row", gap: 8, alignItems: "center", justifyContent: "center" }, clearText: { color: "#fff", fontWeight: "800" }, clearedText: { marginTop: 12, color: GREEN, fontWeight: "700" }, empty: { marginTop: 50, alignItems: "center", gap: 10 }, emptyTitle: { color: DARK, fontSize: 17, fontWeight: "800" }
});
