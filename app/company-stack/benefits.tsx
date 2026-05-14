import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type BenefitRow = {
  id: string;
  company_id: string;
  benefit_type: string;
  title: string;
  description?: string | null;
  status?: string | null;
  eligibility_rules?: string | null;
};

const DEFAULT_BENEFITS = [
  { type: "company_car", title: "Company Car", subtitle: "Vehicle benefit" },
  { type: "company_house", title: "Company House", subtitle: "Housing benefit" },
  { type: "loan", title: "Loan Application", subtitle: "Loan support" },
  { type: "family_support", title: "Family Support", subtitle: "Family assistance" },
  { type: "funeral_cover", title: "Funeral Cover", subtitle: "Protection benefit" },
  { type: "insurance", title: "Insurance", subtitle: "Health or life cover" },
];

export default function BenefitsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [benefits, setBenefits] = useState<BenefitRow[]>([]);
  const [companyId, setCompanyId] = useState<string | null>(null);

  const loadBenefits = async () => {
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (!uid) {
        router.replace("/auth/login");
        return;
      }

      let activeCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      if (!activeCompanyId) {
        const { data: member } = await supabase
          .from("company_members")
          .select("company_id")
          .eq("user_id", uid)
          .eq("member_status", "active")
          .limit(1)
          .maybeSingle();

        activeCompanyId = member?.company_id || null;

        if (activeCompanyId) {
          await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeCompanyId);
        }
      }

      if (!activeCompanyId) {
        Alert.alert("No company", "You are not linked to a company.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCompanyId(activeCompanyId);

      const { data, error } = await supabase
        .from("company_benefits")
        .select("id, company_id, benefit_type, title, description, status, eligibility_rules")
        .eq("company_id", activeCompanyId)
        .eq("status", "active")
        .order("created_at", { ascending: false });

      if (error) throw error;

      setBenefits((data as BenefitRow[]) || []);
    } catch (err: any) {
      Alert.alert("Load failed", err?.message || "Could not load benefits.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadBenefits();
  }, []);

  const openBenefit = (benefit: BenefitRow) => {
    router.push({
      pathname: "/company-stack/benefit-detail",
      params: {
        benefitId: benefit.id,
        type: benefit.benefit_type,
      },
    });
  };

  const openDefaultBenefit = (item: any) => {
    router.push({
      pathname: "/company-stack/benefit-detail",
      params: {
        type: item.type,
      },
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "800" }}>
            Loading benefits...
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
              loadBenefits();
            }}
          />
        }
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
      >
        <Pressable
          onPress={() => router.back()}
          style={{
            alignSelf: "flex-start",
            backgroundColor: "rgba(255,255,255,0.9)",
            borderWidth: 1,
            borderColor: "#c9dcff",
            borderRadius: 14,
            paddingHorizontal: 14,
            paddingVertical: 10,
            marginBottom: 14,
          }}
        >
          <Text style={{ color: "#081534", fontWeight: "900" }}>← Back</Text>
        </Pressable>

        <View
          style={{
            backgroundColor: "#081534",
            borderRadius: 28,
            padding: 20,
            marginBottom: 16,
          }}
        >
          <Text style={{ color: "#cbd5e1", fontWeight: "900", fontSize: 12 }}>
            COMPANY BENEFITS
          </Text>
          <Text style={{ color: "#fff", fontSize: 30, fontWeight: "900", marginTop: 8 }}>
            My Benefits
          </Text>
          <Text style={{ color: "#dbeafe", marginTop: 8, fontWeight: "700", lineHeight: 21 }}>
            View available benefits and submit requests to your company.
          </Text>
        </View>

        <View
          style={{
            backgroundColor: "rgba(90,141,238,0.12)",
            borderWidth: 1,
            borderColor: "#c9dcff",
            borderRadius: 24,
            padding: 16,
            marginBottom: 16,
          }}
        >
          <Text style={{ color: "#081534", fontSize: 18, fontWeight: "900", marginBottom: 12 }}>
            Available Benefits
          </Text>

          {benefits.length > 0 ? (
            benefits.map((benefit) => (
              <Pressable
                key={benefit.id}
                onPress={() => openBenefit(benefit)}
                style={{
                  backgroundColor: "rgba(255,255,255,0.9)",
                  borderWidth: 1,
                  borderColor: "#dbe7ff",
                  borderRadius: 20,
                  padding: 16,
                  marginBottom: 10,
                }}
              >
                <Text style={{ color: "#111827", fontSize: 17, fontWeight: "900" }}>
                  {benefit.title}
                </Text>
                <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 5 }}>
                  {benefit.description || benefit.benefit_type}
                </Text>
              </Pressable>
            ))
          ) : (
            DEFAULT_BENEFITS.map((item) => (
              <Pressable
                key={item.type}
                onPress={() => openDefaultBenefit(item)}
                style={{
                  backgroundColor: "rgba(255,255,255,0.9)",
                  borderWidth: 1,
                  borderColor: "#dbe7ff",
                  borderRadius: 20,
                  padding: 16,
                  marginBottom: 10,
                }}
              >
                <Text style={{ color: "#111827", fontSize: 17, fontWeight: "900" }}>
                  {item.title}
                </Text>
                <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 5 }}>
                  {item.subtitle}
                </Text>
              </Pressable>
            ))
          )}
        </View>

        <Pressable
          onPress={() => router.push("/company-stack/benefit-history")}
          style={{
            backgroundColor: "#081534",
            borderRadius: 18,
            paddingVertical: 16,
            alignItems: "center",
          }}
        >
          <Text style={{ color: "#fff", fontWeight: "900" }}>
            My Benefit Applications
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}