import { supabase } from "@/src/lib/supabase";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function SignupScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);

  const onSignup = async () => {
    if (!fullName.trim() || !email.trim() || !password.trim()) {
      Alert.alert("Missing details", "Please complete all fields.");
      return;
    }

    try {
      setLoading(true);

      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
      });

      if (error) {
        Alert.alert("Signup failed", error.message);
        return;
      }

      if (data.user) {
        await supabase.from("profiles").upsert({
          id: data.user.id,
          full_name: fullName.trim(),
        });
      }

      Alert.alert("Success", "Account created successfully.");
      router.replace("/welcome");
    } catch (err) {
      Alert.alert("Error", "Something went wrong while creating your account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f5f5f7" }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <View style={{ flex: 1, padding: 24, justifyContent: "center" }}>
            <Text
              style={{
                fontSize: 42,
                fontWeight: "900",
                color: "#111827",
                textAlign: "center",
              }}
            >
              🍓
            </Text>

            <Text
              style={{
                marginTop: 16,
                fontSize: 32,
                fontWeight: "900",
                color: "#111827",
                textAlign: "center",
              }}
            >
              Create Account
            </Text>

            <View
              style={{
                marginTop: 28,
                backgroundColor: "#ffffff",
                borderRadius: 24,
                padding: 18,
                borderWidth: 1,
                borderColor: "#e5e7eb",
              }}
            >
              <Text style={{ fontSize: 14, fontWeight: "800", color: "#111827", marginBottom: 8 }}>
                Full Name
              </Text>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Your full name"
                placeholderTextColor="#9ca3af"
                style={{
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  borderRadius: 16,
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                  fontSize: 16,
                  color: "#111827",
                  backgroundColor: "#fff",
                }}
              />

              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "800",
                  color: "#111827",
                  marginTop: 16,
                  marginBottom: 8,
                }}
              >
                Email
              </Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor="#9ca3af"
                autoCapitalize="none"
                keyboardType="email-address"
                style={{
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  borderRadius: 16,
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                  fontSize: 16,
                  color: "#111827",
                  backgroundColor: "#fff",
                }}
              />

              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "800",
                  color: "#111827",
                  marginTop: 16,
                  marginBottom: 8,
                }}
              >
                Password
              </Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Create password"
                placeholderTextColor="#9ca3af"
                secureTextEntry
                style={{
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  borderRadius: 16,
                  paddingHorizontal: 14,
                  paddingVertical: 14,
                  fontSize: 16,
                  color: "#111827",
                  backgroundColor: "#fff",
                }}
              />

              <Pressable
                onPress={onSignup}
                disabled={loading}
                style={{
                  marginTop: 20,
                  backgroundColor: "#081633",
                  borderRadius: 18,
                  paddingVertical: 16,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: loading ? 0.7 : 1,
                }}
              >
                {loading ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={{ color: "#ffffff", fontSize: 16, fontWeight: "900" }}>
                    Create Account
                  </Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => router.back()}
                style={{
                  marginTop: 14,
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingVertical: 15,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "#fff",
                }}
              >
                <Text style={{ color: "#111827", fontSize: 15, fontWeight: "800" }}>
                  Back to Login
                </Text>
              </Pressable>
            </View>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}