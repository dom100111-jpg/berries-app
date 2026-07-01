// app/company-stack/berries-services/history.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import BerriesLoadingScreen from "../../../src/components/BerriesLoadingScreen";
import { supabase } from "../../../src/lib/supabase";

type HistoryItem = {
  id: string;
  service_type?: string | null;
  status?: string | null;
  title?: string | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  created_at?: string | null;
};

function serviceLabel(value?: string | null) {
  if (!value) return "Service";
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(value?: string | null) {
  if (!value) return "No date";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "No date";
  return d.toLocaleDateString();
}

export default function BerriesHistoryScreen() {
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  useEffect(() => {
    loadHistory();
  }, []);

  async function loadHistory() {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;

      if (!userId) {
        router.replace("/auth/login" as any);
        return;
      }

      const { data } = await supabase
        .from("berries_service_requests")
        .select("*")
        .eq("customer_user_id", userId)
        .in("status", ["completed", "cancelled", "done", "finished"])
        .order("created_at", { ascending: false })
        .limit(80);

      setHistory((data || []) as HistoryItem[]);
    } catch {
      setHistory([]);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return <BerriesLoadingScreen text="Loading history..." />;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <MaterialCommunityIcons name="chevron-left" size={22} color="#111827" />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>History</Text>
          <Text style={styles.sub}>Completed and cancelled services</Text>
        </View>
      </View>

      <FlatList
        data={history}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.iconBox}>
              <MaterialCommunityIcons name="history" size={18} color="#0f67ff" />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>
                {item.title || serviceLabel(item.service_type)}
              </Text>

              <Text style={styles.cardSub} numberOfLines={1}>
                {item.pickup_address || "Request"} {item.dropoff_address ? `to ${item.dropoff_address}` : ""}
              </Text>

              <Text style={styles.dateText}>{formatDate(item.created_at)}</Text>
            </View>

            <View style={styles.badge}>
              <Text style={styles.badgeText}>{item.status || "done"}</Text>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <MaterialCommunityIcons name="history" size={38} color="#94a3b8" />
            <Text style={styles.emptyTitle}>No history yet</Text>
            <Text style={styles.emptyText}>Finished services will appear here.</Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5efff",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: "900", color: "#111827" },
  sub: { marginTop: 1, fontSize: 10, fontWeight: "700", color: "#64748b" },
  list: { padding: 10, paddingBottom: 30 },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#dbeafe",
    padding: 11,
    marginBottom: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { fontSize: 11, fontWeight: "900", color: "#111827" },
  cardSub: { marginTop: 3, fontSize: 9, fontWeight: "700", color: "#64748b" },
  dateText: { marginTop: 4, fontSize: 8.5, fontWeight: "700", color: "#94a3b8" },
  badge: {
    backgroundColor: "#eff6ff",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 8,
    fontWeight: "900",
    color: "#0f67ff",
    textTransform: "capitalize",
  },
  empty: { alignItems: "center", marginTop: 90, paddingHorizontal: 20 },
  emptyTitle: { marginTop: 8, fontSize: 12, fontWeight: "900", color: "#111827" },
  emptyText: { marginTop: 4, fontSize: 10, fontWeight: "700", color: "#64748b" },
});