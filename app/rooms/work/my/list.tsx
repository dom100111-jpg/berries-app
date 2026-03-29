import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { supabase } from "../../../../src/lib/supabase";

type RequestRow = {
  id: string;
  request_type: string;
  reason: string;
  status: string;
  created_at: string;
};

export default function RequestListScreen() {
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadRequests = async () => {
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return;

      const { data, error } = await supabase
        .from("work_requests")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setRequests(data || []);
    } catch (error) {
      console.log("Error loading requests:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>My Requests</Text>

      {requests.length === 0 ? (
        <Text style={styles.empty}>No requests yet</Text>
      ) : (
        requests.map((req) => (
          <View key={req.id} style={styles.card}>
            <Text style={styles.type}>
              {req.request_type.replaceAll("_", " ")}
            </Text>

            <Text style={styles.reason}>{req.reason}</Text>

            <Text style={styles.status}>
              Status: {req.status}
            </Text>

            <Text style={styles.date}>
              {new Date(req.created_at).toLocaleString()}
            </Text>
          </View>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 120,
  },
  title: {
    fontSize: 22,
    fontWeight: "900",
    marginBottom: 12,
  },
  empty: {
    color: "#6b7280",
    marginTop: 20,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  type: {
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 6,
  },
  reason: {
    fontSize: 13,
    color: "#374151",
    marginBottom: 6,
  },
  status: {
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 4,
  },
  date: {
    fontSize: 11,
    color: "#9ca3af",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});