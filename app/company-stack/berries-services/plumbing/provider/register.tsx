// app/company-stack/berries-services/plumbing/provider/register.tsx
// PLUMBER REGISTRATION SCREEN
// Creates a plumbing provider profile + fetches initial location.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
    KeyboardAvoidingView, ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import * as Location from "expo-location";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";
import ProviderServiceLocationPicker from "../../../../../src/components/berries-services/ProviderServiceLocationPicker";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

export default function PlumbingProviderRegisterScreen() {
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [serviceRadiusKm, setServiceRadiusKm] = useState("25");
  const [saving, setSaving] = useState(false);
  const [locationReady, setLocationReady] = useState(false);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [providerCity, setProviderCity] = useState("");
  const [providerCountry, setProviderCountry] = useState("");
  const [providerCountryName, setProviderCountryName] = useState("");

  // ── Get current location for registration ────────────
  const getLocation = useCallback(async () => {
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Location needed", "Location is required to become a provider.");
        return;
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      setLocation({
        lat: current.coords.latitude,
        lng: current.coords.longitude,
      });

      setLocationReady(true);
    } catch {
      Alert.alert("GPS error", "Could not get location. Please try again.");
    }
  }, []);

  useEffect(() => {
    getLocation();
  }, [getLocation]);

  // ── Register ─────────────────────────────────────────
  const registerProvider = useCallback(async () => {
    if (!fullName.trim()) {
      Alert.alert("Name required", "Please enter your full name.");
      return;
    }

    if (!providerCountry.trim() || !providerCity.trim()) {
      Alert.alert("Service location required", "Choose the country and city where you want to provide plumbing service.");
      return;
    }

    if (!locationReady || !location) {
      Alert.alert("GPS not ready", "Waiting for GPS lock. Try again.");
      return;
    }

    const radius = parseInt(serviceRadiusKm, 10);
    if (!radius || radius < 1 || radius > 100) {
      Alert.alert("Invalid radius", "Service radius must be between 1 and 100 km.");
      return;
    }

    try {
      setSaving(true);

      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) {
        Alert.alert("Not logged in", "Please sign in first.");
        return;
      }

      // Check if already registered
      const { data: existing } = await supabase
        .from("plumbing_provider_profiles")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();

      if (existing?.id) {
        Alert.alert("Already registered", "You already have a plumbing provider profile.", [
          {
            text: "Go to Dashboard",
            onPress: () => router.replace("/company-stack/berries-services/plumbing/provider/dashboard" as any),
          },
        ]);
        return;
      }

      // Create provider profile
      const { data: profile, error: profileError } = await supabase
        .from("plumbing_provider_profiles")
        .insert({
          user_id: userId,
          full_name: fullName.trim(),
          display_name: fullName.trim().split(" ")[0],
          phone: phone.trim() || null,
          service_radius_km: radius,
          is_available: false,
          is_verified: false,
        })
        .select()
        .single();

      if (profileError) throw profileError;

      await supabase.from("berries_provider_registrations").upsert(
        {
          user_id: userId,
          service_type: "plumbing",
          full_name: fullName.trim(),
          phone: phone.trim() || null,
          city: providerCity.trim(),
          country_code: providerCountry.trim(),
          service_area: providerCity.trim(),
          location_lat: location.lat,
          location_lng: location.lng,
          service_radius_km: radius,
          verification_status: "pending",
        },
        { onConflict: "user_id,service_type" },
      );

      // Save initial live location
      await supabase.from("plumbing_live_locations").upsert(
        {
          provider_id: profile.id,
          user_id: userId,
          latitude: location.lat,
          longitude: location.lng,
          is_online: false,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "provider_id" },
      );

      Alert.alert(
        "Welcome!",
        "Your plumber profile has been created. You can now go online and start receiving requests.",
        [
          {
            text: "Go to Dashboard",
            onPress: () => router.replace("/company-stack/berries-services/plumbing/provider/dashboard" as any),
          },
        ],
      );
    } catch (error: any) {
      Alert.alert("Registration failed", error?.message || "Could not register.");
    } finally {
      setSaving(false);
    }
  }, [fullName, phone, providerCity, providerCountry, serviceRadiusKm, locationReady, location]);

  return (
    <SafeAreaView style={styles.safe}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View style={styles.flex}>
          {/* Header */}
          <View style={styles.header}>
            <Pressable style={styles.backBtn} onPress={() => router.back()}>
              <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
            </Pressable>
            <Text style={styles.headerTitle}>Become a Plumber</Text>
            <View style={styles.backBtn} />
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Hero */}
            <View style={styles.hero}>
              <View style={styles.heroIcon}>
                <MaterialCommunityIcons name="wrench" size={32} color="#fff" />
              </View>
              <Text style={styles.heroTitle}>Register as a Plumbing Provider</Text>
              <Text style={styles.heroSub}>
                Get jobs nearby, set your own schedule, and earn on Berries.
              </Text>
            </View>

            {/* Full Name */}
            <Text style={styles.label}>Full Name</Text>
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="e.g. John Doe"
              placeholderTextColor="#94a3b8"
              style={styles.input}
              autoCapitalize="words"
            />

            {/* Phone */}
            <Text style={styles.label}>Phone Number (optional)</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="e.g. +1 234 567 8900"
              placeholderTextColor="#94a3b8"
              style={styles.input}
              keyboardType="phone-pad"
            />

            <ProviderServiceLocationPicker
              countryCode={providerCountry}
              countryName={providerCountryName}
              city={providerCity}
              onCountryChange={(country) => {
                setProviderCountry(country.code);
                setProviderCountryName(country.name);
              }}
              onCityChange={setProviderCity}
            />

            {/* Service Radius */}
            <Text style={styles.label}>Service Radius (km)</Text>
            <TextInput
              value={serviceRadiusKm}
              onChangeText={setServiceRadiusKm}
              placeholder="25"
              placeholderTextColor="#94a3b8"
              style={styles.input}
              keyboardType="numeric"
            />
            <Text style={styles.hint}>
              You'll receive requests within this distance from your current location.
            </Text>

            {/* Location Status */}
            <View style={styles.locationRow}>
              <MaterialCommunityIcons
                name={locationReady ? "check-circle" : "clock-outline"}
                size={16}
                color={locationReady ? "#10b981" : MUTED}
              />
              <Text style={[styles.locationText, locationReady && { color: "#10b981" }]}>
                {locationReady ? "GPS location acquired" : "Acquiring GPS location..."}
              </Text>
            </View>

            {locationReady && (
              <Pressable style={styles.refreshLocBtn} onPress={getLocation}>
                <MaterialCommunityIcons name="crosshairs-gps" size={14} color={BLUE} />
                <Text style={styles.refreshLocText}>Refresh Location</Text>
              </Pressable>
            )}
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <Pressable
              style={[styles.submitBtn, (saving || !locationReady) && { opacity: 0.55 }]}
              onPress={registerProvider}
              disabled={saving || !locationReady}
            >
              {saving ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <MaterialCommunityIcons name="account-plus" size={20} color="#fff" />
                  <Text style={styles.submitText}>Create Provider Profile</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </TouchableWithoutFeedback>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  flex: { flex: 1 },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingTop: Platform.OS === "ios" ? 0 : 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: TEXT,
  },

  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 30,
    paddingTop: 12,
  },

  hero: {
    alignItems: "center",
    marginBottom: 24,
    paddingVertical: 20,
  },
  heroIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: TEXT,
    textAlign: "center",
  },
  heroSub: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: "700",
    color: MUTED,
    textAlign: "center",
    paddingHorizontal: 20,
  },

  label: {
    fontSize: 12,
    fontWeight: "900",
    color: TEXT,
    marginTop: 16,
    marginBottom: 6,
  },
  input: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 13,
    fontWeight: "700",
    color: TEXT,
  },
  hint: {
    fontSize: 10,
    fontWeight: "600",
    color: MUTED,
    marginTop: 4,
  },

  locationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 14,
  },
  locationText: {
    fontSize: 12,
    fontWeight: "700",
    color: MUTED,
  },
  refreshLocBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#eff6ff",
  },
  refreshLocText: {
    fontSize: 11,
    fontWeight: "900",
    color: BLUE,
  },

  footer: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    paddingBottom: Platform.OS === "ios" ? 30 : 18,
    borderTopWidth: 1,
    borderTopColor: BORDER,
    backgroundColor: "#fff",
  },
  submitBtn: {
    minHeight: 50,
    borderRadius: 999,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  submitText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "900",
  },
});
