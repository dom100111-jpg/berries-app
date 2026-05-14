import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function BenefitApplyScreen() {
  const { benefitId } = useLocalSearchParams<{ benefitId: string }>();

  const [title, setTitle] = useState("");
  const [reason, setReason] = useState("");
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    try {
      if (saving) return;

      if (!benefitId) {
        Alert.alert("Error", "Missing benefit.");
        return;
      }

      if (!title.trim()) {
        Alert.alert("Missing title", "Please add a title.");
        return;
      }

      setSaving(true);

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (!uid) {
        Alert.alert("Error", "Not logged in");
        return;
      }

      const { data: member, error: memberError } = await supabase
        .from("company_members")
        .select("company_id")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;

      if (!member?.company_id) {
        Alert.alert("Error", "You are not linked to a company");
        return;
      }

      const { data: benefit, error: benefitError } = await supabase
        .from("company_benefits")
        .select("id, benefit_type")
        .eq("id", benefitId)
        .maybeSingle();

      if (benefitError) throw benefitError;

      if (!benefit?.id) {
        Alert.alert("Error", "Benefit not found");
        return;
      }

      const parsedAmount = amount.trim() ? Number(amount.trim()) : null;

      if (parsedAmount !== null && !Number.isFinite(parsedAmount)) {
        Alert.alert("Invalid amount", "Please enter a valid number.");
        return;
      }

      const { error } = await supabase
        .from("employee_benefit_applications")
        .insert({
          company_id: member.company_id,
          benefit_id: benefit.id,
          employee_user_id: uid,
          benefit_type: benefit.benefit_type,
          request_title: title.trim(),
          request_reason: reason.trim() || null,
          requested_amount: parsedAmount,
          status: "pending",
          created_at: new Date().toISOString(),
        });

      if (error) throw error;

      Alert.alert("Submitted", "Application sent");
      router.replace("/company-stack/benefit-history");
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to submit");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: "#f6f9ff" }}
      edges={["top", "left", "right"]}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 18,
            paddingTop: 14,
            paddingBottom: 36,
          }}
        >
          <Pressable
            onPress={() => router.back()}
            style={{
              alignSelf: "flex-start",
              backgroundColor: "rgba(255,255,255,0.9)",
              borderWidth: 1,
              borderColor: "#c9dcff",
              borderRadius: 14,
              paddingHorizontal: 12,
              paddingVertical: 8,
              marginBottom: 14,
            }}
          >
            <Text style={{ color: "#081534", fontWeight: "900" }}>‹ Back</Text>
          </Pressable>

          <Text
            style={{
              fontSize: 28,
              fontWeight: "900",
              color: "#081534",
              marginBottom: 14,
            }}
          >
            Apply
          </Text>

          <View
            style={{
              backgroundColor: "rgba(90,141,238,0.12)",
              borderWidth: 1,
              borderColor: "#c9dcff",
              borderRadius: 24,
              padding: 16,
            }}
          >
            <Text
              style={{
                color: "#0f172a",
                fontWeight: "900",
                marginBottom: 6,
              }}
            >
              Title
            </Text>
            <TextInput
              placeholder="Short title"
              placeholderTextColor="#94a3b8"
              value={title}
              onChangeText={setTitle}
              style={{
                backgroundColor: "rgba(255,255,255,0.9)",
                borderWidth: 1,
                borderColor: "#c9dcff",
                borderRadius: 16,
                paddingHorizontal: 14,
                paddingVertical: 13,
                color: "#111827",
                fontWeight: "700",
                marginBottom: 12,
              }}
            />

            <Text
              style={{
                color: "#0f172a",
                fontWeight: "900",
                marginBottom: 6,
              }}
            >
              Reason
            </Text>
            <TextInput
              placeholder="Reason"
              placeholderTextColor="#94a3b8"
              value={reason}
              onChangeText={setReason}
              multiline
              style={{
                backgroundColor: "rgba(255,255,255,0.9)",
                borderWidth: 1,
                borderColor: "#c9dcff",
                borderRadius: 16,
                paddingHorizontal: 14,
                paddingVertical: 13,
                minHeight: 96,
                textAlignVertical: "top",
                color: "#111827",
                fontWeight: "700",
                marginBottom: 12,
              }}
            />

            <Text
              style={{
                color: "#0f172a",
                fontWeight: "900",
                marginBottom: 6,
              }}
            >
              Amount
            </Text>
            <TextInput
              placeholder="Optional"
              placeholderTextColor="#94a3b8"
              value={amount}
              onChangeText={setAmount}
              keyboardType="numeric"
              style={{
                backgroundColor: "rgba(255,255,255,0.9)",
                borderWidth: 1,
                borderColor: "#c9dcff",
                borderRadius: 16,
                paddingHorizontal: 14,
                paddingVertical: 13,
                color: "#111827",
                fontWeight: "700",
              }}
            />
          </View>

          <Pressable
            onPress={submit}
            disabled={saving}
            style={{
              marginTop: 16,
              backgroundColor: "#081534",
              paddingVertical: 15,
              borderRadius: 18,
              alignItems: "center",
              opacity: saving ? 0.7 : 1,
            }}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontWeight: "900" }}>Submit</Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}