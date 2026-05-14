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

type RequestRow = {
  id: string;
  request_type: string;
  request_status: string;
  created_at: string;
  notes?: string | null;
};

export default function MeRequestsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [userId, setUserId] = useState("");
  const [errorText, setErrorText] = useState("");

  const loadRequests = async () => {
    try {
      setErrorText("");

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (!uid) {
        setErrorText("No user found");
        setLoading(false);
        return;
      }

      setUserId(uid);

      const { data, error } = await supabase
        .from("work_requests")
        .select("*")
        .eq("user_id", uid)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setRequests(data || []);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err.message);
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const formatDate = (value: string) => {
    try {
      return new Date(value).toLocaleDateString();
    } catch {
      return value;
    }
  };

  const formatType = (type: string) => {
    return type
      .replaceAll("_", " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const getStatusColor = (status: string) => {
    if (status === "approved") return "#16a34a";
    if (status === "rejected") return "#dc2626";
    return "#ca8a04"; // pending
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
        contentContainerStyle={{ padding: 16 }}
      >
        {/* HEADER */}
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

        {/* ADD BUTTON */}
        <Pressable
          onPress={() => router.push("/company-stack/create-request")}
          style={{
            backgroundColor: "#3556a8",
            padding: 14,
            borderRadius: 14,
            marginBottom: 14,
            alignItems: "center",
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "900" }}>
            + New Request
          </Text>
        </Pressable>

        {/* LOADING */}
        {loading ? (
          <View style={{ alignItems: "center", marginTop: 40 }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10 }}>Loading requests...</Text>
          </View>
        ) : (
          <>
            {/* EMPTY */}
            {requests.length === 0 ? (
              <Text style={{ color: "#6b7280" }}>
                No requests yet.
              </Text>
            ) : (
              requests.map((item, index) => (
                <Pressable
                  key={item.id}
                  style={{
                    paddingVertical: 14,
                    borderBottomWidth: 1,
                    borderBottomColor: "#e5e7eb",
                  }}
                >
                  {/* TITLE */}
                  <Text style={{ fontSize: 16, fontWeight: "800" }}>
                    {formatType(item.request_type)}
                  </Text>

                  {/* STATUS */}
                  <Text
                    style={{
                      marginTop: 2,
                      color: getStatusColor(item.request_status),
                      fontWeight: "700",
                    }}
                  >
                    {item.request_status}
                  </Text>

                  {/* DATE */}
                  <Text style={{ fontSize: 12, color: "#6b7280" }}>
                    {formatDate(item.created_at)}
                  </Text>

                  {/* NOTE */}
                  {!!item.notes && (
                    <Text style={{ marginTop: 4, color: "#374151" }}>
                      {item.notes}
                    </Text>
                  )}
                </Pressable>
              ))
            )}
          </>
        )}

        {!!errorText && (
          <Text style={{ color: "red", marginTop: 10 }}>
            {errorText}
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}