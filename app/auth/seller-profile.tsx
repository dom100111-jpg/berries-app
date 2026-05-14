import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

type SellerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  city?: string | null;
  address?: string | null;
  description?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export default function SellerProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [existingId, setExistingId] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      const user = authData.user;

      if (authError || !user) {
        Alert.alert("Login required", "Please log in first.");
        router.back();
        return;
      }

      const { data, error } = await supabase
        .from("seller_profiles")
        .select(
          "id, user_id, display_name, store_name, phone, email, country, city, address, description, created_at, updated_at"
        )
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        Alert.alert("Load error", error.message);
        setLoading(false);
        return;
      }

      const row = (data as SellerProfileRow) || null;

      if (row) {
        setExistingId(row.id);
        setDisplayName(row.display_name || "");
        setStoreName(row.store_name || "");
        setPhone(row.phone || "");
        setEmail(row.email || user.email || "");
        setCountry(row.country || "");
        setCity(row.city || "");
        setAddress(row.address || "");
        setDescription(row.description || "");
      } else {
        setEmail(user.email || "");
      }

      setLoading(false);
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to load seller profile.");
      setLoading(false);
    }
  };

  const validateForm = () => {
    if (!displayName.trim()) {
      Alert.alert("Required", "Please enter display name.");
      return false;
    }

    if (!storeName.trim()) {
      Alert.alert("Required", "Please enter store name.");
      return false;
    }

    if (!phone.trim()) {
      Alert.alert("Required", "Please enter phone number.");
      return false;
    }

    if (!email.trim()) {
      Alert.alert("Required", "Please enter email.");
      return false;
    }

    if (!country.trim()) {
      Alert.alert("Required", "Please enter country.");
      return false;
    }

    if (!city.trim()) {
      Alert.alert("Required", "Please enter city.");
      return false;
    }

    if (!address.trim()) {
      Alert.alert("Required", "Please enter address or selling location.");
      return false;
    }

    if (!description.trim()) {
      Alert.alert("Required", "Please enter seller description.");
      return false;
    }

    return true;
  };

  const saveProfile = async () => {
    if (!validateForm()) return;

    try {
      setSaving(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      const user = authData.user;

      if (authError || !user) {
        setSaving(false);
        Alert.alert("Login required", "Please log in first.");
        return;
      }

      const payload = {
        user_id: user.id,
        display_name: displayName.trim(),
        store_name: storeName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        country: country.trim(),
        city: city.trim(),
        address: address.trim(),
        description: description.trim(),
        updated_at: new Date().toISOString(),
      };

      if (existingId) {
        const { error } = await supabase
          .from("seller_profiles")
          .update(payload)
          .eq("id", existingId);

        if (error) {
          setSaving(false);
          Alert.alert("Update failed", error.message);
          return;
        }
      } else {
        const { data, error } = await supabase
          .from("seller_profiles")
          .insert({
            ...payload,
            created_at: new Date().toISOString(),
          })
          .select("id")
          .single();

        if (error) {
          setSaving(false);
          Alert.alert("Create failed", error.message);
          return;
        }

        setExistingId(data?.id || null);
      }

      setSaving(false);

      Alert.alert(
        "Success",
        existingId
          ? "Seller profile updated successfully."
          : "Seller profile created successfully.",
        [
          {
            text: "Enter Seller Space",
            onPress: () => router.replace("/marketplace/individual-seller"),
          },
        ]
      );
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message || "Could not save seller profile.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading seller profile...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backText}>← Back</Text>
          </Pressable>

          <Text style={styles.title}>Seller Profile</Text>
          <Text style={styles.subtitle}>
            Build a trusted seller identity so buyers can feel safe buying from you.
          </Text>

          <View style={styles.heroBox}>
            <Text style={styles.heroMini}>TRUSTED SELLER SETUP</Text>
            <Text style={styles.heroTitle}>Sell with confidence</Text>
            <Text style={styles.heroText}>
              Add your real seller details, contact information, and location so
              buyers know who they are buying from.
            </Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Identity</Text>

            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Display Name"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={storeName}
              onChangeText={setStoreName}
              placeholder="Store Name"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="Phone Number"
              placeholderTextColor="#9ca3af"
              keyboardType="phone-pad"
              style={styles.input}
            />

            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email Address"
              placeholderTextColor="#9ca3af"
              keyboardType="email-address"
              autoCapitalize="none"
              style={styles.input}
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Location</Text>

            <TextInput
              value={country}
              onChangeText={setCountry}
              placeholder="Country"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder="City"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={address}
              onChangeText={setAddress}
              placeholder="Address / Selling Location"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Seller Description</Text>

            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Tell buyers what you sell, your quality, your delivery style, and why they can trust you."
              placeholderTextColor="#9ca3af"
              multiline
              textAlignVertical="top"
              style={styles.textArea}
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Trust Reminder</Text>
            <Text style={styles.helperText}>
              Buyers are more likely to trust sellers who provide clear contact
              details, a real location, and a strong description of what they sell.
            </Text>
          </View>

          <Pressable
            onPress={saveProfile}
            disabled={saving}
            style={[styles.primaryButton, saving && { opacity: 0.7 }]}
          >
            <Text style={styles.primaryButtonText}>
              {saving
                ? "Saving..."
                : existingId
                ? "Update Seller Profile"
                : "Save Seller Profile"}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6",
  },
  container: {
    padding: 20,
    paddingBottom: 40,
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "600",
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  backText: {
    color: "#111827",
    fontWeight: "800",
  },
  title: {
    fontSize: 32,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: "#6b7280",
    marginBottom: 18,
  },
  heroBox: {
    backgroundColor: "#081534",
    borderRadius: 26,
    padding: 20,
    marginBottom: 16,
  },
  heroMini: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 27,
    fontWeight: "900",
    marginBottom: 8,
  },
  heroText: {
    color: "#dbeafe",
    fontSize: 15,
    lineHeight: 22,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.78)",
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 14,
  },
  input: {
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 15,
    color: "#111827",
    marginBottom: 12,
  },
  textArea: {
    backgroundColor: "rgba(255,255,255,0.9)",
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 15,
    color: "#111827",
    minHeight: 140,
  },
  helperText: {
    color: "#475569",
    lineHeight: 22,
    fontSize: 15,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: "center",
    marginTop: 4,
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 15,
  },
});