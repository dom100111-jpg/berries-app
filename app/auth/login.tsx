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

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const signIn = async () => {
    if (!email.trim() || !password.trim()) {
      Alert.alert("Missing fields", "Enter your email and password.");
      return;
    }

    try {
      setLoading(true);

      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (error) {
        setLoading(false);
        Alert.alert("Login failed", error.message);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setLoading(false);
        Alert.alert("Login failed", authError.message);
        return;
      }

      const user = authData.user;

      if (!user) {
        setLoading(false);
        Alert.alert("Login failed", "No authenticated user found.");
        return;
      }
      await linkImportedEmployee(user.id, user.email);

      Keyboard.dismiss();
      setLoading(false);

      // After login, always go to Choose Space
      router.replace("/auth/choose-space");
    } catch (err: any) {
      setLoading(false);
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
              flexGrow: 1,
              justifyContent: "center",
              paddingHorizontal: 20,
              paddingVertical: 24,
            }}
            showsVerticalScrollIndicator={false}
          >
            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: 28,
                padding: 22,
                borderWidth: 1,
                borderColor: "#e5e7eb",
              }}
            >
              <Text
                style={{
                  fontSize: 34,
                  fontWeight: "900",
                  color: "#111827",
                  marginBottom: 8,
                }}
              >
                Log In
              </Text>

              <Text
                style={{
                  color: "#6b7280",
                  fontSize: 16,
                  lineHeight: 22,
                  marginBottom: 24,
                }}
              >
                Log in to continue into Berries.
              </Text>

              <Text
                style={{
                  fontSize: 16,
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
                placeholder="Enter email"
                placeholderTextColor="#9ca3af"
                autoCapitalize="none"
                keyboardType="email-address"
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 18,
                  marginBottom: 18,
                  backgroundColor: "#fff",
                  fontSize: 18,
                  color: "#111827",
                }}
              />

              <Text
                style={{
                  fontSize: 16,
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
                placeholder="Enter password"
                placeholderTextColor="#9ca3af"
                secureTextEntry
                onSubmitEditing={signIn}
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
                onPress={signIn}
                disabled={loading}
                style={{
                  backgroundColor: "#081534",
                  paddingVertical: 18,
                  borderRadius: 20,
                  alignItems: "center",
                  opacity: loading ? 0.7 : 1,
                }}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text
                    style={{
                      color: "#fff",
                      fontWeight: "900",
                      fontSize: 18,
                    }}
                  >
                    Log In
                  </Text>
                )}
              </Pressable>

              <Pressable
                onPress={() => router.replace("/auth/signup")}
                style={{
                  marginTop: 14,
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 20,
                  paddingVertical: 18,
                  alignItems: "center",
                  backgroundColor: "#fff",
                }}
              >
                <Text
                  style={{
                    color: "#111827",
                    fontWeight: "900",
                    fontSize: 16,
                  }}
                >
                  Create New Account
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}