import { supabase } from "@/src/lib/supabase";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  Keyboard,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const onLogin = async () => {
    if (!email.trim() || !password.trim()) {
      Alert.alert("Missing details", "Please enter your email and password.");
      return;
    }

    try {
      setLoading(true);

      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        Alert.alert("Login failed", error.message);
        return;
      }

      router.replace("/welcome");
    } catch (err) {
      Alert.alert("Error", "Something went wrong while logging in.");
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
                fontSize: 34,
                fontWeight: "900",
                color: "#111827",
                textAlign: "center",
              }}
            >
              Login to Berries
            </Text>

            <Text
              style={{
                marginTop: 8,
                fontSize: 16,
                color: "#6b7280",
                textAlign: "center",
              }}
            >
              Enter the mall through the main gate.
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
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "800",
                  color: "#111827",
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
                placeholder="Enter password"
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
                onPress={onLogin}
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
                  <Text
                    style={{
                      color: "#ffffff",
                      fontSize: 16,
                      fontWeight: "900",
                    }}
                  >
                    Login
                  </Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => router.push("/auth/signup")}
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
                <Text
                  style={{
                    color: "#111827",
                    fontSize: 15,
                    fontWeight: "800",
                  }}
                >
                  Create Account
                </Text>
              </Pressable>
            </View>
          </View>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}