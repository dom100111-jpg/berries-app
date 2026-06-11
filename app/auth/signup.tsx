import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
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

export default function SignupScreen() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const isValidEmail = (value: string) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim().toLowerCase());
  };

  const onSignup = async () => {
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName || !cleanEmail || !password.trim()) {
      Alert.alert("Missing details", "Please enter your full name, real email, and password.");
      return;
    }

    if (!isValidEmail(cleanEmail)) {
      Alert.alert("Invalid email", "Please enter a real email address.");
      return;
    }

    if (password.length < 6) {
      Alert.alert("Weak password", "Password must be at least 6 characters.");
      return;
    }

    try {
      setLoading(true);

      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            full_name: cleanName,
          },
        },
      });

      if (error) {
        Alert.alert("Sign up failed", error.message);
        return;
      }

      Keyboard.dismiss();

      if (data.session) {
        await supabase.auth.signOut();

        Alert.alert(
          "Email confirmation is OFF",
          "Your account was created, but Supabase email confirmation is not enabled yet. Turn on Confirm sign up in Supabase.",
          [{ text: "Go to Login", onPress: () => router.replace("/auth/login") }]
        );
        return;
      }

      Alert.alert(
        "Verify your email",
        `We sent a confirmation email to ${cleanEmail}. Open your email, confirm your account, then come back and log in.`,
        [{ text: "Go to Login", onPress: () => router.replace("/auth/login") }]
      );
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Something went wrong while creating your account.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f5f5f7" }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: "center",
              padding: 24,
            }}
            showsVerticalScrollIndicator={false}
          >
            <Text style={{ fontSize: 42, fontWeight: "900", color: "#111827", textAlign: "center" }}>
              🍓
            </Text>

            <Text style={{ marginTop: 16, fontSize: 32, fontWeight: "900", color: "#111827", textAlign: "center" }}>
              Create Account
            </Text>

            <Text style={{ marginTop: 8, fontSize: 15, lineHeight: 22, color: "#6b7280", textAlign: "center" }}>
              Use a real email. You must verify your email before using Berries.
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
                style={inputStyle}
              />

              <Text style={labelStyle}>Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="yourrealemail@gmail.com"
                placeholderTextColor="#9ca3af"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                style={inputStyle}
              />

              <Text style={labelStyle}>Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Create password"
                placeholderTextColor="#9ca3af"
                secureTextEntry
                style={[inputStyle, { marginBottom: 0 }]}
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
                  opacity: loading ? 0.7 : 1,
                }}
              >
                {loading ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={{ color: "#ffffff", fontSize: 16, fontWeight: "900" }}>
                    Sign Up
                  </Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => router.replace("/auth/login")}
                style={{
                  marginTop: 14,
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingVertical: 15,
                  alignItems: "center",
                  backgroundColor: "#fff",
                }}
              >
                <Text style={{ color: "#111827", fontSize: 15, fontWeight: "800" }}>
                  Already verified? Log In
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const labelStyle = {
  fontSize: 14,
  fontWeight: "800" as const,
  color: "#111827",
  marginBottom: 8,
};

const inputStyle = {
  borderWidth: 1,
  borderColor: "#e5e7eb",
  borderRadius: 16,
  paddingHorizontal: 14,
  paddingVertical: 14,
  fontSize: 16,
  color: "#111827",
  backgroundColor: "#fff",
  marginBottom: 16,
};