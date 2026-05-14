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
import { linkImportedEmployee } from "../../src/lib/linkImportedEmployee";

export default function SignupScreen() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const onSignup = async () => {
    if (!fullName.trim() || !email.trim() || !password.trim()) {
      Alert.alert("Missing details", "Please enter your full name, email, and password.");
      return;
    }

    try {
      setLoading(true);

      const cleanEmail = email.trim().toLowerCase();

      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
      });

      if (error) {
        setLoading(false);
        Alert.alert("Sign up failed", error.message);
        return;
      }

      if (!data.user) {
        setLoading(false);
        Alert.alert("Sign up failed", "No user account was created.");
        return;
      }

      const { error: profileError } = await supabase.from("profiles").upsert(
        {
          id: data.user.id,
          full_name: fullName.trim(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

      if (profileError) {
        setLoading(false);
        Alert.alert("Profile save failed", profileError.message);
        return;
      }

      await linkImportedEmployee(data.user.id, cleanEmail);

      Keyboard.dismiss();
      setLoading(false);

      Alert.alert(
        "Account created",
        "Your Berries account has been created successfully. You can now log in.",
        [
          {
            text: "Go to Login",
            onPress: () => router.replace("/auth/login"),
          },
        ]
      );
    } catch (err: any) {
      setLoading(false);
      Alert.alert("Error", err?.message || "Something went wrong while creating your account.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f5f5f7" }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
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

            <Text
              style={{
                marginTop: 8,
                fontSize: 15,
                lineHeight: 22,
                color: "#6b7280",
                textAlign: "center",
              }}
            >
              Create your Berries account first. If you already have an account,
              go straight to login.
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
                  marginBottom: 16,
                }}
              />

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
                  marginBottom: 16,
                }}
              />

              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "800",
                  color: "#111827",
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
                  <Text
                    style={{
                      color: "#ffffff",
                      fontSize: 16,
                      fontWeight: "900",
                    }}
                  >
                    Sign Up
                  </Text>
                )}
              </Pressable>

              <Pressable
  onPress={() => router.push("/auth/claim-imported-account")}
  style={{
    marginTop: 12,
    paddingVertical: 14,
    borderRadius: 18,
    alignItems: "center",
    backgroundColor: "#eef4ff",
  }}
>
  <Text style={{ fontWeight: "800", color: "#3556a8" }}>
    I was added by my company
  </Text>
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
                  Already have an account? Log In
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}