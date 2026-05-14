import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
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

type BenefitRow = {
  id: string;
  company_id: string;
  benefit_type?: string | null;
  title?: string | null;
  description?: string | null;
  status?: string | null;
  eligibility_rules?: string | null;
  unit_id?: string | null;
};

export default function UnitBenefitsScreen() {
  const params = useLocalSearchParams<{
    unitId?: string | string[];
    unitName?: string | string[];
  }>();

  const unitId = Array.isArray(params.unitId) ? params.unitId[0] : params.unitId;
  const unitName = Array.isArray(params.unitName)
    ? params.unitName[0]
    : params.unitName;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [benefits, setBenefits] = useState<BenefitRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const loadData = async () => {
    try {
      setErrorText("");

      if (!unitId) {
        setErrorText("Missing unit.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (!uid) {
        setErrorText("No logged in user.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: member } = await supabase
        .from("company_members")
        .select("company_id")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (!member?.company_id) {
        setErrorText("No company found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data, error } = await supabase
        .from("company_benefits")
        .select("*")
        .eq("company_id", member.company_id)
        .or(`unit_id.eq.${unitId},unit_id.is.null`)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setBenefits((data || []) as BenefitRow[]);
    } catch (err: any) {
      setErrorText(err?.message || "Could not load benefits.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [unitId]);

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "700" }}>
            Loading...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
          />
        }
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
          <Pressable
            onPress={() => router.back()}
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: "#fff",
              borderWidth: 1,
              borderColor: "#c9dcff",
              alignItems: "center",
              justifyContent: "center",
              marginRight: 10,
            }}
          >
            <Text style={{ fontSize: 24, fontWeight: "900", color: "#081534" }}>‹</Text>
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={{ color: "#3556a8", fontSize: 11, fontWeight: "900" }}>
              UNIT BENEFITS
            </Text>
            <Text style={{ color: "#081534", fontSize: 24, fontWeight: "900" }}>
              {unitName || "Unit"}
            </Text>
          </View>

          <Pressable
            onPress={() =>
              router.push({
                pathname: "/company-stack/benefit-create",
                params: { unitId, unitName },
              })
            }
            style={{ paddingHorizontal: 10, paddingVertical: 6 }}
          >
            <Text style={{ color: "#081534", fontSize: 28, fontWeight: "900" }}>+</Text>
          </Pressable>
        </View>

        <View
          style={{
            backgroundColor: "rgba(255,255,255,0.82)",
            borderRadius: 24,
            padding: 16,
            borderWidth: 1,
            borderColor: "#c9dcff",
            marginBottom: 14,
          }}
        >
          <Text style={{ color: "#081534", fontWeight: "900", fontSize: 22 }}>
            {benefits.length}
          </Text>
          <Text style={{ color: "#64748b", fontWeight: "700" }}>
            Available benefits
          </Text>
        </View>

        {benefits.length === 0 ? (
          <View
            style={{
              backgroundColor: "rgba(255,255,255,0.82)",
              borderRadius: 24,
              padding: 16,
              borderWidth: 1,
              borderColor: "#c9dcff",
            }}
          >
            <Text style={{ color: "#081534", fontWeight: "900", fontSize: 16 }}>
              No benefits yet
            </Text>
            <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 6 }}>
              Create a benefit for this unit.
            </Text>
          </View>
        ) : (
          benefits.map((item) => (
            <View
              key={item.id}
              style={{
                backgroundColor: "rgba(255,255,255,0.82)",
                borderRadius: 24,
                padding: 16,
                borderWidth: 1,
                borderColor: "#c9dcff",
                marginBottom: 12,
              }}
            >
              <Text style={{ color: "#081534", fontSize: 17, fontWeight: "900" }}>
                {item.title || "Benefit"}
              </Text>

              <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 4 }}>
                {item.benefit_type || "general"}
              </Text>

              {!!item.description ? (
                <Text style={{ color: "#334155", marginTop: 8, lineHeight: 20 }}>
                  {item.description}
                </Text>
              ) : null}

              <View style={{ flexDirection: "row", marginTop: 12 }}>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/benefit-application",
                      params: { benefitId: item.id },
                    })
                  }
                  style={{
                    backgroundColor: "#081534",
                    paddingHorizontal: 14,
                    paddingVertical: 9,
                    borderRadius: 999,
                    marginRight: 8,
                  }}
                >
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}>
                    Apply
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/benefit-detail",
                      params: {
                        type: item.benefit_type || "general",
                      },
                    })
                  }
                  style={{
                    backgroundColor: "#fff",
                    paddingHorizontal: 14,
                    paddingVertical: 9,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: "#c9dcff",
                  }}
                >
                  <Text style={{ color: "#3556a8", fontWeight: "900", fontSize: 12 }}>
                    View
                  </Text>
                </Pressable>
              </View>
            </View>
          ))
        )}

        {!!errorText ? (
          <View
            style={{
              marginTop: 14,
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 22,
              padding: 16,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900" }}>Error</Text>
            <Text style={{ color: "#7f1d1d", marginTop: 6 }}>{errorText}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}