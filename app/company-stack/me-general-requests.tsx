import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type GeneralRequestRow = {
  id: string;
  company_id: string;
  requested_by_user_id: string;
  requested_by_member_id?: string | null;
  assigned_to_user_id?: string | null;
  assigned_to_member_id?: string | null;
  request_type: string;
  category: string;
  start_date?: string | null;
  end_date?: string | null;
  reason: string;
  status: string;
  manager_note?: string | null;
  reviewed_by_user_id?: string | null;
  reviewed_at?: string | null;
  created_at?: string | null;
};

export default function MeGeneralRequestsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requests, setRequests] = useState<GeneralRequestRow[]>([]);

  const loadRequests = useCallback(async () => {
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        throw new Error("You must be logged in.");
      }

      const { data, error } = await supabase
        .from("work_general_requests")
        .select("*")
        .eq("requested_by_user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setRequests((data || []) as GeneralRequestRow[]);
    } catch (err: any) {
      Alert.alert("Load failed", err?.message || "Could not load requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  const statusColor = (status: string) => {
    const s = status.toLowerCase();

    if (s === "approved") return "#16a34a";
    if (s === "rejected") return "#dc2626";
    return "#ca8a04";
  };

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadRequests();
            }}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>

        <Text style={styles.title}>General Requests</Text>
        <Text style={styles.subtitle}>
          Track your leave, document, salary, equipment, and other company requests.
        </Text>

        <Pressable
          onPress={() => router.push("/company-stack/me-general-request")}
          style={styles.newButton}
        >
          <Text style={styles.newButtonText}>+ New Request</Text>
        </Pressable>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator />
            <Text style={styles.loadingText}>Loading requests...</Text>
          </View>
        ) : requests.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No requests yet</Text>
            <Text style={styles.emptyText}>
              Tap New Request to send your first general company request.
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {requests.map((item) => (
              <View key={item.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.requestTitle}>{item.request_type}</Text>
                    <Text
                      style={[
                        styles.statusText,
                        { color: statusColor(item.status || "pending") },
                      ]}
                    >
                      {(item.status || "pending").toUpperCase()}
                    </Text>
                  </View>

                  <Text style={styles.category}>{item.category}</Text>
                </View>

                {!!item.start_date && (
                  <Text style={styles.meta}>
                    Dates: {item.start_date}
                    {item.end_date ? ` → ${item.end_date}` : ""}
                  </Text>
                )}

                <Text style={styles.reason}>{item.reason}</Text>

                {!!item.manager_note && (
                  <View style={styles.noteBox}>
                    <Text style={styles.noteLabel}>Manager note</Text>
                    <Text style={styles.noteText}>{item.manager_note}</Text>
                  </View>
                )}

                <Text style={styles.smallId}>Request ID: {item.id}</Text>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#f8f4ff",
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 36,
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 14,
    marginBottom: 14,
  },
  backText: {
    fontWeight: "800",
    color: "#111827",
  },
  title: {
    fontSize: 34,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 15,
    color: "#6b7280",
    lineHeight: 21,
    marginBottom: 18,
  },
  newButton: {
    backgroundColor: "#3556d8",
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: "center",
    marginBottom: 18,
  },
  newButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 16,
  },
  loadingBox: {
    paddingTop: 40,
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#6b7280",
  },
  emptyCard: {
    backgroundColor: "rgba(255,255,255,0.78)",
    borderRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: "rgba(209,213,219,0.75)",
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 6,
  },
  emptyText: {
    fontSize: 15,
    color: "#6b7280",
    lineHeight: 21,
  },
  list: {
    gap: 14,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.82)",
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: "rgba(209,213,219,0.75)",
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    alignItems: "flex-start",
    marginBottom: 8,
  },
  requestTitle: {
    fontSize: 19,
    fontWeight: "900",
    color: "#111827",
  },
  statusText: {
    marginTop: 3,
    fontSize: 12,
    fontWeight: "900",
  },
  category: {
    backgroundColor: "#eef2ff",
    color: "#3730a3",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    fontSize: 12,
    fontWeight: "900",
    overflow: "hidden",
  },
  meta: {
    fontSize: 14,
    color: "#475569",
    fontWeight: "800",
    marginBottom: 8,
  },
  reason: {
    fontSize: 15,
    color: "#374151",
    lineHeight: 21,
    marginBottom: 10,
  },
  noteBox: {
    backgroundColor: "#f0fdf4",
    borderWidth: 1,
    borderColor: "#bbf7d0",
    borderRadius: 16,
    padding: 12,
    marginTop: 6,
    marginBottom: 10,
  },
  noteLabel: {
    color: "#166534",
    fontWeight: "900",
    marginBottom: 4,
  },
  noteText: {
    color: "#166534",
    lineHeight: 20,
  },
  smallId: {
    color: "#9ca3af",
    fontSize: 11,
    marginTop: 4,
  },
});