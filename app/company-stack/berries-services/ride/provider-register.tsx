import { router } from "expo-router";
import React, { useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";

export default function RideProviderRegister() {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [vehicleType, setVehicleType] = useState("ride");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [color, setColor] = useState("");
  const [plateNumber, setPlateNumber] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    try {
      if (!fullName.trim()) {
        Alert.alert("Name needed", "Please enter your full name.");
        return;
      }

      setSaving(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const { data: provider, error: providerError } = await supabase
        .from("berries_provider_profiles")
        .insert({
          user_id: user.id,
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          provider_type: "ride",
          verification_status: "pending",
          can_receive_jobs: false,
          is_available: false,
        })
        .select("id")
        .single();

      if (providerError) throw providerError;

      const { error: vehicleError } = await supabase
        .from("berries_provider_vehicles")
        .insert({
          provider_id: provider.id,
          vehicle_type: vehicleType.trim() || "ride",
          make: make.trim() || null,
          model: model.trim() || null,
          color: color.trim() || null,
          plate_number: plateNumber.trim() || null,
          seats: 4,
          is_active: true,
        });

      if (vehicleError) throw vehicleError;

      Alert.alert("Saved", "Your driver profile was created.");
      router.replace("/company-stack/berries-services/ride/provider-dashboard");
    } catch (error: any) {
      Alert.alert("Register failed", error?.message || "Could not register.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerStyle={styles.container}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={styles.back}>‹</Text>
          </Pressable>

          <Text style={styles.title}>Register Driver</Text>
          <Text style={styles.sub}>Add your provider and vehicle details.</Text>

          <TextInput
            value={fullName}
            onChangeText={setFullName}
            placeholder="Full name"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="Phone number"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <TextInput
            value={vehicleType}
            onChangeText={setVehicleType}
            placeholder="Vehicle type: ride, taxi, xl, motorcycle"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <TextInput
            value={make}
            onChangeText={setMake}
            placeholder="Car make"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <TextInput
            value={model}
            onChangeText={setModel}
            placeholder="Car model"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <TextInput
            value={color}
            onChangeText={setColor}
            placeholder="Color"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <TextInput
            value={plateNumber}
            onChangeText={setPlateNumber}
            placeholder="Plate number"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Pressable onPress={save} disabled={saving} style={styles.button}>
            <Text style={styles.buttonText}>
              {saving ? "Saving..." : "Save Driver Profile"}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f7fbff" },
  container: { padding: 20, paddingBottom: 50 },
  back: { fontSize: 34, color: "#111827", marginBottom: 8 },
  title: { fontSize: 30, fontWeight: "900", color: "#111827" },
  sub: { marginTop: 6, marginBottom: 18, color: "#64748b", fontWeight: "700" },
  input: {
    minHeight: 52,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingHorizontal: 14,
    marginBottom: 12,
    color: "#111827",
    fontWeight: "800",
  },
  button: {
    marginTop: 8,
    minHeight: 54,
    borderRadius: 999,
    backgroundColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: { color: "#ffffff", fontWeight: "900", fontSize: 15 },
});