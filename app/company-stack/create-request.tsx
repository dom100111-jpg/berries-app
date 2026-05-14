import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type UnifiedRequest = {
  id: string;
  source: "clock" | "general";
  title: string;
  status: string;
  created_at: string;
  note?: string | null;
  date?: string | null;
};

export default function MeRequestsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requests, setRequests] = useState<UnifiedRequest[]>([]);
  const [errorText, setErrorText] = useState("");

  const loadRequests = async () => {
    try {
      setErrorText("");

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (!uid) {
        setErrorText("No user found");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: clockRows, error: clockError } = await supabase
        .from("work_requests")
        .select("*")
        .eq("user_id", uid)
        .order("created_at", { ascending: false });

      if (clockError) throw clockError;

      const { data: generalRows, error: generalError } = await supabase
        .from("work_general_requests")
        .select("*")
        .eq("requested_by_user_id", uid)
        .order("created_at", { ascending: false });

      if (generalError) throw generalError;

      const clockRequests: UnifiedRequest[] = (clockRows || []).map((item: any) => ({
        id: item.id,
        source: "clock",
        title: item.title || formatType(item.request_type),
        status: item.request_status || "pending",
        created_at: item.created_at,
        note: item.review_note || item.notes || null,
        date: item.request_date,
      }));

      const generalRequests: UnifiedRequest[] = (generalRows || []).map((item: any) => ({
        id: item.id,
        source: "general",
        title: item.request_type || "General Request",
        status: item.status || "pending",
        created_at: item.created_at,
        note: item.manager_note || null,
        date: item.start_date,
      }));

      const merged = [...clockRequests, ...generalRequests].sort((a, b) =>
        String(b.created_at || "").localeCompare(String(a.created_at || ""))
      );

      setRequests(merged);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load requests.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const formatDate = (value?: string | null) => {
    if (!value) return "";
    try {
      return new Date(value).toLocaleDateString();
    } catch {
      return value;
    }
  };

  const formatType = (type: string) => {
    return String(type || "")
      .replaceAll("_", " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const getStatusColor = (status: string) => {
    if (status === "approved") return "#16a34a";
    if (status === "rejected") return "#dc2626";
    return "#ca8a04";
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadRequests();
            }}
          />
        }
        contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
          <Pressable onPress={() => router.back()}>
            <Text style={{ fontSize: 18 }}>←</Text>
          </Pressable>

          <Text
            style={{
              marginLeft: 10,
              fontSize: 18,
              fontWeight: "900",
              color: "#081534",
            }}
          >
            Requests
          </Text>
        </View>

        <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
          <Pressable
            onPress={() => router.push("/company-stack/create-request")}
            style={{
              flex: 1,
              backgroundColor: "#3556a8",
              padding: 14,
              borderRadius: 14,
              alignItems: "center",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900" }}>+ Clock Request</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push("/company-stack/me-general-request")}
            style={{
              flex: 1,
              backgroundColor: "#081534",
              padding: 14,
              borderRadius: 14,
              alignItems: "center",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900" }}>+ General Request</Text>
          </Pressable>
        </View>

        {loading ? (
          <View style={{ alignItems: "center", marginTop: 40 }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10 }}>Loading requests...</Text>
          </View>
        ) : requests.length === 0 ? (
          <Text style={{ color: "#6b7280" }}>No requests yet.</Text>
        ) : (
          requests.map((item) => (
            <View
              key={`${item.source}-${item.id}`}
              style={{
                paddingVertical: 14,
                borderBottomWidth: 1,
                borderBottomColor: "#e5e7eb",
              }}
            >
              <Text style={{ fontSize: 16, fontWeight: "800" }}>{item.title}</Text>

              <Text
                style={{
                  marginTop: 2,
                  color: getStatusColor(item.status),
                  fontWeight: "800",
                  textTransform: "capitalize",
                }}
              >
                {item.status}
              </Text>

              <Text style={{ fontSize: 12, color: "#6b7280", marginTop: 2 }}>
                {item.source === "clock" ? "Clock Request" : "General Request"}{" "}
                {item.date ? `• ${formatDate(item.date)}` : ""}
              </Text>

              {!!item.note && (
                <Text style={{ marginTop: 5, color: "#374151" }}>
                  Manager note: {item.note}
                </Text>
              )}
            </View>
          ))
        )}

        {!!errorText && <Text style={{ color: "red", marginTop: 10 }}>{errorText}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}