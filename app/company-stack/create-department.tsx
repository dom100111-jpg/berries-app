import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function CreateDepartmentScreen() {
  const { companyId } = useLocalSearchParams<{ companyId: string }>();

  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  const saveDepartment = async () => {
    const trimmedName = name.trim();

    if (!companyId) {
      Alert.alert("Missing company", "Company ID was not provided.");
      return;
    }

    if (!trimmedName) {
      Alert.alert("Missing name", "Please enter the department name.");
      return;
    }

    try {
      setSaving(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) {
        setSaving(false);
        Alert.alert("Auth error", authError.message);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setSaving(false);
        Alert.alert("No user", "No logged in user found.");
        return;
      }

      const { error } = await supabase.from("departments").insert({
        company_id: companyId,
        name: trimmedName,
        created_by: uid,
      });

      setSaving(false);

      if (error) {
        Alert.alert("Create failed", error.message);
        return;
      }

      Keyboard.dismiss();
      Alert.alert("Success", "Department created successfully.", [
        {
          text: "OK",
          onPress: () => router.replace("/company/company"),
        },
      ]);
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message ?? "Something went wrong.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 24}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 12,
              paddingBottom: 28,
              flexGrow: 1,
            }}
            showsVerticalScrollIndicator={false}
          >
            <Pressable
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace("/company/company");
              }}
              style={{
                alignSelf: "flex-start",
                marginBottom: 16,
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 14,
                backgroundColor: "#fff",
                borderWidth: 1,
                borderColor: "#e5e7eb",
              }}
            >
              <Text style={{ fontWeight: "800", color: "#111827" }}>← Back</Text>
            </Pressable>

            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: 24,
                padding: 20,
                borderWidth: 1,
                borderColor: "#e5e7eb",
              }}
            >
              <Text
                style={{
                  fontSize: 32,
                  fontWeight: "900",
                  color: "#111827",
                  marginBottom: 8,
                }}
              >
                Create Department
              </Text>

              <Text
                style={{
                  color: "#6b7280",
                  fontSize: 16,
                  lineHeight: 22,
                  marginBottom: 22,
                }}
              >
                Add a new department to your company.
              </Text>

              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "800",
                  color: "#111827",
                  marginBottom: 8,
                }}
              >
                Department Name
              </Text>

              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="e.g. Operations, Sales, HR"
                placeholderTextColor="#9ca3af"
                returnKeyType="done"
                onSubmitEditing={saveDepartment}
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 18,
                  marginBottom: 22,
                  backgroundColor: "#fff",
                  fontSize: 18,
                  color: "#111827",
                }}
              />

              <Pressable
                onPress={saveDepartment}
                disabled={saving}
                style={{
                  backgroundColor: "#081534",
                  paddingVertical: 18,
                  borderRadius: 20,
                  alignItems: "center",
                  opacity: saving ? 0.7 : 1,
                }}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text
                    style={{
                      color: "#fff",
                      fontWeight: "900",
                      fontSize: 18,
                    }}
                  >
                    Save Department
                  </Text>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}