import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

const BENEFIT_TYPES = [
  { key: "company_car", label: "Company Car" },
  { key: "company_house", label: "Company House" },
  { key: "loan", label: "Loan" },
  { key: "family_support", label: "Family Support" },
  { key: "funeral_cover", label: "Funeral Cover" },
  { key: "insurance", label: "Insurance" },
  { key: "medical", label: "Medical" },
  { key: "education", label: "Education" },
  { key: "other", label: "Other" },
];

export default function BenefitCreateScreen() {
  const [saving, setSaving] = useState(false);

  const [benefitType, setBenefitType] = useState("company_car");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [policyNote, setPolicyNote] = useState("");

  const createBenefit = async () => {
    if (!title.trim()) {
      Alert.alert("Missing title", "Enter benefit title.");
      return;
    }

    try {
      setSaving(true);

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (!uid) {
        Alert.alert("Login required", "Please log in first.");
        return;
      }

      let activeCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      if (!activeCompanyId) {
        const { data: memberRow, error: memberError } = await supabase
          .from("company_members")
          .select("company_id")
          .eq("user_id", uid)
          .eq("member_status", "active")
          .limit(1)
          .maybeSingle();

        if (memberError) throw memberError;

        activeCompanyId = memberRow?.company_id || null;
      }

      if (!activeCompanyId) {
        Alert.alert("No company", "No active company found.");
        return;
      }

      const { data: memberCheck, error: checkError } = await supabase
        .from("company_members")
        .select("role, member_status")
        .eq("company_id", activeCompanyId)
        .eq("user_id", uid)
        .eq("member_status", "active")
        .maybeSingle();

      if (checkError) throw checkError;

      const role = String(memberCheck?.role || "").toLowerCase();
      const canCreate = ["ceo", "owner", "director", "admin", "manager", "hr"].includes(role);

      if (!canCreate) {
        Alert.alert("Not allowed", "Only company leadership can create benefits.");
        return;
      }

      const numericAmount = maxAmount.trim() ? Number(maxAmount.trim()) : null;

      if (numericAmount !== null && !Number.isFinite(numericAmount)) {
        Alert.alert("Invalid amount", "Enter a valid amount or leave it empty.");
        return;
      }

      const { error } = await supabase.from("company_benefits").insert({
        company_id: activeCompanyId,
        benefit_type: benefitType,
        title: title.trim(),
        description: description.trim() || null,
        max_amount: numericAmount,
        policy_note: policyNote.trim() || null,
        status: "active",
        created_by: uid,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      if (error) throw error;

      Alert.alert("Created", "Benefit is now available to employees.", [
        {
          text: "Done",
          onPress: () => router.back(),
        },
      ]);
    } catch (err: any) {
      Alert.alert("Create failed", err?.message || "Could not create benefit.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
      <ScrollView
        contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => router.back()}
          style={{
            alignSelf: "flex-start",
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 999,
            backgroundColor: "rgba(255,255,255,0.86)",
            borderWidth: 1,
            borderColor: "#c9dcff",
            marginBottom: 14,
          }}
        >
          <Text style={{ color: "#081534", fontWeight: "900" }}>‹ Back</Text>
        </Pressable>

        <View
          style={{
            backgroundColor: "rgba(8,21,52,0.94)",
            borderRadius: 28,
            padding: 18,
            marginBottom: 14,
          }}
        >
          <Text style={{ color: "#dbeafe", fontWeight: "900", fontSize: 12 }}>
            COMPANY BENEFIT
          </Text>
          <Text
            style={{
              color: "#fff",
              fontWeight: "900",
              fontSize: 28,
              marginTop: 6,
            }}
          >
            Create Benefit
          </Text>
        </View>

        <View style={card}>
          <Text style={label}>Benefit Type</Text>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {BENEFIT_TYPES.map((item) => {
              const active = benefitType === item.key;

              return (
                <Pressable
                  key={item.key}
                  onPress={() => setBenefitType(item.key)}
                  style={{
                    paddingHorizontal: 12,
                    paddingVertical: 9,
                    borderRadius: 999,
                    backgroundColor: active ? "#081534" : "rgba(255,255,255,0.86)",
                    borderWidth: 1,
                    borderColor: active ? "#081534" : "#c9dcff",
                  }}
                >
                  <Text
                    style={{
                      color: active ? "#fff" : "#081534",
                      fontWeight: "900",
                      fontSize: 12,
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={card}>
          <Text style={label}>Title</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Example: Staff emergency loan"
            placeholderTextColor="#94a3b8"
            style={input}
          />

          <Text style={label}>Description</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Short benefit details"
            placeholderTextColor="#94a3b8"
            multiline
            style={[input, { minHeight: 92, textAlignVertical: "top" }]}
          />

          <Text style={label}>Max Amount</Text>
          <TextInput
            value={maxAmount}
            onChangeText={setMaxAmount}
            placeholder="Optional"
            placeholderTextColor="#94a3b8"
            keyboardType="numeric"
            style={input}
          />

          <Text style={label}>Policy Note</Text>
          <TextInput
            value={policyNote}
            onChangeText={setPolicyNote}
            placeholder="Optional rules or conditions"
            placeholderTextColor="#94a3b8"
            multiline
            style={[input, { minHeight: 84, textAlignVertical: "top" }]}
          />
        </View>

        <Pressable
          onPress={createBenefit}
          disabled={saving}
          style={{
            backgroundColor: "#081534",
            borderRadius: 18,
            paddingVertical: 15,
            alignItems: "center",
            opacity: saving ? 0.65 : 1,
          }}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: "#fff", fontWeight: "900" }}>Create</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const card = {
  backgroundColor: "rgba(255,255,255,0.86)",
  borderWidth: 1,
  borderColor: "#c9dcff",
  borderRadius: 24,
  padding: 16,
  marginBottom: 14,
};

const label = {
  color: "#111827",
  fontWeight: "900" as const,
  marginBottom: 7,
};

const input = {
  backgroundColor: "rgba(255,255,255,0.92)",
  borderWidth: 1,
  borderColor: "#c9dcff",
  borderRadius: 16,
  padding: 13,
  color: "#111827",
  fontWeight: "700" as const,
  marginBottom: 12,
};