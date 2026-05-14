import { supabase } from "../../src/lib/supabase";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  View,
  Pressable,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";

export default function BenefitHistoryScreen() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    const { data: auth } = await supabase.auth.getUser();
    const uid = auth.user?.id;

    if (!uid) {
      setLoading(false);
      return;
    }

    const { data } = await supabase
      .from("employee_benefit_applications")
      .select("*")
      .eq("employee_user_id", uid)
      .order("created_at", { ascending: false });

    setData(data || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
          <ActivityIndicator />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 20,
          paddingBottom: 40,
        }}
        showsVerticalScrollIndicator={false}
      >
        {/* BACK */}
        <Pressable
          onPress={() => router.back()}
          style={{
            alignSelf: "flex-start",
            backgroundColor: "#ffffff",
            borderWidth: 1,
            borderColor: "#c9dcff",
            borderRadius: 14,
            paddingHorizontal: 14,
            paddingVertical: 10,
            marginBottom: 16,
          }}
        >
          <Text style={{ color: "#081534", fontWeight: "900" }}>← Back</Text>
        </Pressable>

        {/* TITLE */}
        <Text
          style={{
            fontSize: 28,
            fontWeight: "900",
            color: "#081534",
            marginBottom: 16,
          }}
        >
          My Applications
        </Text>

        {/* EMPTY */}
        {data.length === 0 ? (
          <Text style={{ color: "#64748b" }}>No applications yet</Text>
        ) : (
          data.map((item) => (
            <View
              key={item.id}
              style={{
                backgroundColor: "#ffffff",
                padding: 14,
                borderRadius: 16,
                marginBottom: 12,
                borderWidth: 1,
                borderColor: "#e5e7eb",
              }}
            >
              <Text style={{ fontWeight: "900", color: "#111827" }}>
                {item.request_title}
              </Text>

              <Text style={{ color: "#64748b", marginTop: 4 }}>
                {item.benefit_type}
              </Text>

              <Text
                style={{
                  marginTop: 6,
                  fontWeight: "800",
                  color:
                    item.status === "approved"
                      ? "#16a34a"
                      : item.status === "rejected"
                      ? "#dc2626"
                      : "#f59e0b",
                }}
              >
                {item.status}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}