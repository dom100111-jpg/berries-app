import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

type SellerProfile = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
  description?: string | null;
};

export default function SellerProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [profile, setProfile] = useState<SellerProfile | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [description, setDescription] = useState("");

  const loadProfile = useCallback(async () => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from("seller_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        Alert.alert("Error", error.message);
        setLoading(false);
        return;
      }

      if (data) {
        const p = data as SellerProfile;
        setProfile(p);

        setDisplayName(p.display_name || "");
        setStoreName(p.store_name || "");
        setPhone(p.phone || "");
        setCountry(p.country || "");
        setCity(p.city || "");
        setDescription(p.description || "");
      }

      setLoading(false);
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Failed to load profile");
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const saveProfile = async () => {
    try {
      setSaving(true);

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        Alert.alert("Error", "No user found");
        return;
      }

      if (!displayName.trim() || !storeName.trim() || !phone.trim()) {
        Alert.alert("Missing info", "Name, Store and Phone are required.");
        return;
      }

      const payload = {
        user_id: user.id,
        display_name: displayName,
        store_name: storeName,
        phone,
        country,
        city,
        description,
        updated_at: new Date().toISOString(),
      };

      let error;

      if (profile) {
        ({ error } = await supabase
          .from("seller_profiles")
          .update(payload)
          .eq("id", profile.id));
      } else {
        ({ error } = await supabase
          .from("seller_profiles")
          .insert({
            ...payload,
            created_at: new Date().toISOString(),
          }));
      }

      if (error) {
        Alert.alert("Save failed", error.message);
        return;
      }

      Alert.alert("Saved", "Your seller profile is ready.", [
        {
          text: "Go to Seller Home",
          onPress: () => router.replace("/marketplace/individual-seller"),
        },
      ]);
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not save profile.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator />
          <Text style={styles.loadingText}>Loading profile...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backText}>← Back</Text>
        </Pressable>

        <Text style={styles.title}>Seller Profile</Text>
        <Text style={styles.subtitle}>
          Build trust so buyers feel safe buying from you.
        </Text>

        <View style={styles.card}>
          <TextInput
            placeholder="Your Name"
            value={displayName}
            onChangeText={setDisplayName}
            style={styles.input}
          />

          <TextInput
            placeholder="Store Name (important)"
            value={storeName}
            onChangeText={setStoreName}
            style={styles.input}
          />

          <TextInput
            placeholder="Phone / WhatsApp"
            value={phone}
            onChangeText={setPhone}
            style={styles.input}
          />

          <TextInput
            placeholder="Country"
            value={country}
            onChangeText={setCountry}
            style={styles.input}
          />

          <TextInput
            placeholder="City"
            value={city}
            onChangeText={setCity}
            style={styles.input}
          />

          <TextInput
            placeholder="Short Description (build trust)"
            value={description}
            onChangeText={setDescription}
            multiline
            style={[styles.input, { height: 100 }]}
          />
        </View>

        <Pressable
          style={[styles.saveButton, saving && { opacity: 0.6 }]}
          onPress={saveProfile}
          disabled={saving}
        >
          <Text style={styles.saveText}>
            {saving ? "Saving..." : "Save Profile"}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "rgba(243,244,246,0.82)",
  },
  container: {
    padding: 20,
  },
  centerBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
  },
  backButton: {
    marginBottom: 16,
  },
  backText: {
    fontWeight: "800",
    color: "#111827",
  },
  title: {
    fontSize: 30,
    fontWeight: "900",
    marginBottom: 6,
  },
  subtitle: {
    color: "#6b7280",
    marginBottom: 16,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.75)",
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    gap: 10,
  },
  input: {
    backgroundColor: "#fff",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 12,
  },
  saveButton: {
    marginTop: 20,
    backgroundColor: "#081534",
    borderRadius: 16,
    padding: 16,
    alignItems: "center",
  },
  saveText: {
    color: "#fff",
    fontWeight: "900",
  },
});