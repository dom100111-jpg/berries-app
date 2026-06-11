import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

type RequestRow = {
  id: string;
  request_type: string;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  breakdown_type?: string | null;
  note?: string | null;
  status?: string | null;
  created_at?: string | null;
};

function formatDate(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isLiveTripStatus(status?: string | null) {
  const safe = String(status || "").toLowerCase();

  return [
    "accepted",
    "assigned",
    "arrived",
    "picked_up",
    "in_progress",
    "on_trip",
    "to_dropoff",
  ].includes(safe);
}

function isSearchingStatus(status?: string | null) {
  const safe = String(status || "open").toLowerCase();
  return safe === "open" || safe === "searching";
}

export default function MyTransportRequestsScreen() {
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState<RequestRow[]>([]);

  const loadRequests = useCallback(async () => {
    try {
      setLoading(true);

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const { data, error } = await supabase
        .from("transport_requests")
        .select("*")
        .eq("customer_user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setRequests((data as RequestRow[]) || []);
    } catch (error: any) {
      Alert.alert(
        "Requests error",
        error?.message || "Could not load requests."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  useEffect(() => {
  const liveRequest = requests.find((item) => isLiveTripStatus(item.status));

  if (liveRequest) {
    router.replace(`/company-stack/transport/trip/${liveRequest.id}`);
  }
}, [requests]);

  async function cancelRequest(id: string) {
    try {
      const { error } = await supabase
        .from("transport_requests")
        .update({
          status: "cancelled",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);

      if (error) throw error;

      loadRequests();
    } catch (error: any) {
      Alert.alert("Cancel failed", error?.message || "Could not cancel request.");
    }
  }
function openRequest(request: RequestRow) {
  router.replace(`/company-stack/transport/trip/${request.id}`);
}

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#3556a8" />
        <Text style={styles.loadingText}>Loading requests...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircle1} />
      <View style={styles.bgCircle2} />
      <View style={styles.bgCircle3} />

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={styles.backArrow}>‹</Text>
          </Pressable>

          <Text style={styles.headerTitle}>My Requests</Text>
        </View>

        <Text style={styles.description}>
          See your ride and breakdown requests in real time.
        </Text>

        {requests.length === 0 ? (
          <>
            <Text style={styles.emptyText}>No transport requests yet.</Text>

            <Pressable
              onPress={() => router.push("/company-stack/transport/request-ride")}
              style={styles.plainButton}
            >
              <Text style={styles.plainButtonText}>＋ Request ride</Text>
            </Pressable>

            <Pressable
              onPress={() =>
                router.push("/company-stack/transport/request-breakdown")
              }
              style={styles.plainButton}
            >
              <Text style={styles.plainButtonText}>
                ＋ Request breakdown help
              </Text>
            </Pressable>
          </>
        ) : (
          requests.map((request) => (
            <View key={request.id}>
              <View style={styles.row}>
                <Text style={styles.icon}>
                  {request.request_type === "ride" ? "🚕" : "🛠️"}
                </Text>

                <View style={styles.textWrap}>
                  <Text style={styles.title}>
                    {request.request_type === "ride"
                      ? "Ride request"
                      : `${request.breakdown_type || "Breakdown"} help`}
                  </Text>

                  <Text style={styles.sub} numberOfLines={2}>
                    {request.pickup_address || "No pickup address"}
                    {request.dropoff_address ? ` → ${request.dropoff_address}` : ""}
                  </Text>

                  {!!request.note ? (
                    <Text style={styles.noteText} numberOfLines={2}>
                      {request.note}
                    </Text>
                  ) : null}

                  <Text style={styles.timeText}>
                    {formatDate(request.created_at)}
                  </Text>

                  <View style={styles.actionRow}>
                    <Pressable
                      onPress={() => openRequest(request)}
                      style={styles.chatButton}
                    >
                      <Text style={styles.chatButtonText}>open</Text>
                    </Pressable>

                    {request.status === "open" ? (
                      <Pressable
                        onPress={() => cancelRequest(request.id)}
                        style={styles.cancelButton}
                      >
                        <Text style={styles.cancelButtonText}>Cancel</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>

                <View style={styles.statusWrap}>
                  <Text style={styles.statusText}>{request.status || "open"}</Text>
                </View>
              </View>

              <View style={styles.line} />
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f7fbff" },
  center: {
    flex: 1,
    backgroundColor: "#f7fbff",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "800",
  },
  bgCircle1: {
    position: "absolute",
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(191,219,254,0.25)",
    top: -70,
    right: -80,
  },
  bgCircle2: {
    position: "absolute",
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: "rgba(147,197,253,0.16)",
    bottom: 100,
    left: -80,
  },
  bgCircle3: {
    position: "absolute",
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: "rgba(191,219,254,0.20)",
    top: 330,
    right: -40,
  },
  container: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 42,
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
    marginBottom: 18,
  },
  emptyText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "800",
    marginTop: 18,
    marginBottom: 12,
  },
  plainButton: {
    paddingVertical: 10,
  },
  plainButtonText: {
    color: "#3556a8",
    fontSize: 14,
    fontWeight: "900",
  },
  row: {
    minHeight: 88,
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
  },
  icon: {
    width: 38,
    fontSize: 21,
  },
  textWrap: {
    flex: 1,
    paddingRight: 8,
  },
  title: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "900",
  },
  sub: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 2,
    lineHeight: 16,
  },
  noteText: {
    color: "#475569",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 4,
    lineHeight: 15,
  },
  timeText: {
    color: "#94a3b8",
    fontSize: 10,
    fontWeight: "700",
    marginTop: 3,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
  },
  chatButton: {
    backgroundColor: "#3556a8",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  chatButtonText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },
  cancelButton: {
    backgroundColor: "#fee2e2",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  cancelButtonText: {
    color: "#dc2626",
    fontSize: 11,
    fontWeight: "900",
  },
  statusWrap: {
    alignItems: "flex-end",
  },
  statusText: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  line: {
    height: 1,
    backgroundColor: "rgba(148,163,184,0.15)",
  },
});