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
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function ClaimImportedAccountScreen() {
  const [companyCode, setCompanyCode] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const claimAccount = async () => {
    try {
      const cleanCompanyInput = companyCode.trim();
      const cleanEmail = email.trim().toLowerCase();
      const cleanPhoneInput = phone.trim();

      if (
        !cleanCompanyInput ||
        !cleanEmail ||
        !cleanPhoneInput ||
        !password.trim() ||
        !confirmPassword.trim()
      ) {
        Alert.alert("Missing fields", "Fill all fields.");
        return;
      }

      if (password !== confirmPassword) {
        Alert.alert("Password mismatch", "Password and confirm password must match.");
        return;
      }

      if (password.length < 6) {
        Alert.alert("Weak password", "Password must be at least 6 characters.");
        return;
      }

      setLoading(true);

      const { data, error } = await supabase.functions.invoke(
        "create-imported-auth-user",
        {
          body: {
            companyCode: cleanCompanyInput,
            email: cleanEmail,
            phone: cleanPhoneInput,
            password,
          },
        }
      );

      if (error) {
  console.log("EDGE FUNCTION ERROR:", error);
  console.log("EDGE FUNCTION DATA:", data);

  throw new Error(
    data?.error ||
      error?.context?.error ||
      error?.message ||
      "Could not create imported account."
  );
}

      if (data?.error) {
        throw new Error(data.error);
      }

      const { error: loginError } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (loginError) {
        throw new Error(
          "Account was created, but login failed. Please go back and log in with your email and new password."
        );
      }

      Keyboard.dismiss();
      setLoading(false);

      Alert.alert("Success 🎉", "Your account is now active and linked to your company.", [
        {
          text: "Continue",
          onPress: () => router.replace("/auth/choose-space"),
        },
      ]);
    } catch (err: any) {
      setLoading(false);
      Alert.alert("Error", err?.message || "Something went wrong.");
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.logo}>🍓</Text>

            <Text style={styles.title}>Claim Your Account</Text>

            <Text style={styles.subtitle}>
              If your company imported you, enter your details and create your app password.
            </Text>

            <View style={styles.card}>
              <Text style={styles.label}>Company Code or Name</Text>
              <TextInput
                value={companyCode}
                onChangeText={setCompanyCode}
                placeholder="Enter company code or name"
                autoCapitalize="characters"
                autoCorrect={false}
                style={styles.input}
              />

              <Text style={styles.label}>Email</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="Enter email"
                autoCapitalize="none"
                keyboardType="email-address"
                style={styles.input}
              />

              <Text style={styles.label}>Phone</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="Enter phone"
                keyboardType="phone-pad"
                style={styles.input}
              />

              <Text style={styles.label}>Create Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                placeholder="Create password"
                style={styles.input}
              />

              <Text style={styles.label}>Confirm Password</Text>
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                placeholder="Confirm password"
                style={styles.input}
              />

              <Pressable
                onPress={claimAccount}
                disabled={loading}
                style={[styles.button, { opacity: loading ? 0.6 : 1 }]}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.buttonText}>Claim Account</Text>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#f5f5f7",
  },
  content: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
  },
  logo: {
    fontSize: 42,
    textAlign: "center",
  },
  title: {
    marginTop: 16,
    fontSize: 30,
    fontWeight: "900",
    textAlign: "center",
    color: "#111827",
  },
  subtitle: {
    marginTop: 8,
    color: "#6b7280",
    textAlign: "center",
    lineHeight: 20,
  },
  card: {
    marginTop: 24,
    backgroundColor: "#fff",
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  label: {
    fontWeight: "800",
    color: "#111827",
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginBottom: 14,
    color: "#111827",
    backgroundColor: "#fff",
  },
  button: {
    marginTop: 20,
    backgroundColor: "#081534",
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: "center",
  },
  buttonText: {
    color: "#fff",
    fontWeight: "900",
  },
});