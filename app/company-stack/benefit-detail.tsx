import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function BenefitDetailScreen() {
  const { type } = useLocalSearchParams<{ type: string }>();

  const [loading, setLoading] = useState(true);
  const [benefits, setBenefits] = useState<any[]>([]);

  const loadBenefits = async () => {
    try {
      setLoading(true);

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (!uid) {
        setBenefits([]);
        setLoading(false);
        return;
      }

      const { data: member } = await supabase
        .from("company_members")
        .select("company_id")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (!member?.company_id || !type) {
        setBenefits([]);
        setLoading(false);
        return;
      }

      const { data } = await supabase
        .from("company_benefits")
        .select("*")
        .eq("company_id", member.company_id)
        .eq("benefit_type", type)
        .eq("status", "active")
        .order("created_at", { ascending: false });

      setBenefits(data || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBenefits();
  }, [type]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={() => router.back()}>
          <Text style={{ fontWeight: "900", color: "#081534" }}>← Back</Text>
        </Pressable>

        <Text style={{ fontSize: 28, fontWeight: "900", marginTop: 12, color: "#081534" }}>
          {String(type || "Benefit").replace(/_/g, " ").toUpperCase()}
        </Text>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 24 }} color="#081534" />
        ) : benefits.length === 0 ? (
          <Text style={{ marginTop: 20, color: "#64748b", fontWeight: "700" }}>
            No benefits available
          </Text>
        ) : (
          benefits.map((b) => (
            <View
              key={b.id}
              style={{
                backgroundColor: "#fff",
                borderRadius: 20,
                padding: 16,
                marginTop: 14,
                borderWidth: 1,
                borderColor: "#c9dcff",
              }}
            >
              <Text style={{ fontWeight: "900", fontSize: 18, color: "#111827" }}>
                {b.title || "Benefit"}
              </Text>

              {!!b.description && (
                <Text style={{ marginTop: 6, color: "#64748b", lineHeight: 20 }}>
                  {b.description}
                </Text>
              )}

              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/benefit-application",
                    params: {
                      benefitId: b.id,
                      type: b.benefit_type || type || "",
                      title: b.title || "",
                    },
                  })
                }
                style={{
                  marginTop: 12,
                  backgroundColor: "#081534",
                  padding: 12,
                  borderRadius: 12,
                }}
              >
                <Text style={{ color: "#fff", textAlign: "center", fontWeight: "900" }}>
                  Apply
                </Text>
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}