// app/company-stack/berries-services/plumbing/request.tsx
// CUSTOMER PLUMBING REQUEST SCREEN
// Address search, urgency picker, problem description, preferred schedule, submit.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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

import { plumbingService } from "../../../../src/services/PlumbingService";
import { usePlumbingStore } from "../../../../src/store/usePlumbingStore";

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

// ── Urgency options ────────────────────────────────────────
const URGENCY_OPTIONS: {
  value: "low" | "normal" | "urgent" | "emergency";
  label: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  color: string;
  bg: string;
}[] = [
  { value: "low",       label: "Low",       icon: "thermometer-low",      color: "#10b981", bg: "#ecfdf5" },
  { value: "normal",    label: "Normal",    icon: "clock-outline",        color: "#0f67ff", bg: "#eff6ff" },
  { value: "urgent",    label: "Urgent",    icon: "alert-circle-outline", color: "#f59e0b", bg: "#fffbeb" },
  { value: "emergency", label: "Emergency", icon: "alert-octagon-outline",color: "#ef4444", bg: "#fef2f2" },
];

// ── Problem types ──────────────────────────────────────────
const PROBLEM_TYPES = [
  "Leaking pipe / faucet",
  "Clogged drain / toilet",
  "No hot water / heater issue",
  "Burst pipe / flooding",
  "Toilet repair / replacement",
  "Sink / basin installation",
  "Shower / bath issue",
  "Water pressure problem",
  "Sewer / septic issue",
  "Other",
];

export default function PlumbingRequestScreen() {
  // ── State ──────────────────────────────────────────────
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [urgency, setUrgency] = useState<"low" | "normal" | "urgent" | "emergency">("normal");
  const [problemType, setProblemType] = useState("");
  const [description, setDescription] = useState("");
  const [preferredDate, setPreferredDate] = useState<string | null>(null);
  const [preferredTime, setPreferredTime] = useState<string | null>(null);

  const [loadingLocation, setLoadingLocation] = useState(false);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showCustomProblem, setShowCustomProblem] = useState(false);

  const store = usePlumbingStore();

  // ── Fetch current location ─────────────────────────────
  const fetchCurrentLocation = useCallback(async () => {
    try {
      setLoadingLocation(true);

      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Location needed", "Please allow location access to set your address.");
        return;
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });

      const point = {
        latitude: current.coords.latitude,
        longitude: current.coords.longitude,
      };

      setLatitude(point.latitude);
      setLongitude(point.longitude);

      // Reverse geocode
      const result = await Location.reverseGeocodeAsync(point);
      const first = result?.[0];
      if (first) {
        const addr = [first.name, first.street, first.district, first.city, first.region]
          .filter(Boolean)
          .join(", ");
        setAddress(addr || "Current location");
      } else {
        setAddress("Current location");
      }
    } catch (error: any) {
      Alert.alert("Location failed", error?.message || "Could not get location.");
    } finally {
      setLoadingLocation(false);
    }
  }, []);

  // ── Geocode address text → coordinates ──────────────────
  const geocodeAddress = useCallback(async () => {
    const text = address.trim();
    if (!text) return;

    try {
      setSearchingAddress(true);
      const results = await Location.geocodeAsync(text);
      if (results?.length) {
        setLatitude(results[0].latitude);
        setLongitude(results[0].longitude);
      } else {
        Alert.alert("Address not found", "Try a more specific address.");
      }
    } catch (error: any) {
      Alert.alert("Search failed", error?.message || "Could not find the address.");
    } finally {
      setSearchingAddress(false);
    }
  }, [address]);

  // ── Submit request ──────────────────────────────────────
  const submitRequest = useCallback(async () => {
    if (!address.trim()) {
      Alert.alert("Address needed", "Please provide your address.");
      return;
    }

    if (!problemType && !description.trim()) {
      Alert.alert("Problem needed", "Please describe the plumbing issue.");
      return;
    }

    // Fallback geocode if no lat/lng yet
    let lat = latitude;
    let lng = longitude;

    if (lat == null || lng == null) {
      try {
        const results = await Location.geocodeAsync(address.trim());
        if (results?.length) {
          lat = results[0].latitude;
          lng = results[0].longitude;
        }
      } catch {}
    }

    if (lat == null || lng == null) {
      Alert.alert("Location error", "Could not determine the coordinates for this address. Please try again.");
      return;
    }

    try {
      setSaving(true);

      const request = await plumbingService.createRequest({
        address: address.trim(),
        latitude: lat,
        longitude: lng,
        problem_type: problemType || "Other",
        description: description.trim() || problemType,
        urgency,
        preferred_date: preferredDate,
        preferred_time: preferredTime,
      });

      // Store as active request
      store.setActiveRequest({
        id: request.id,
        customerId: request.customer_id,
        providerId: request.provider_id,
        status: request.status as any,
        address: request.address || "",
        latitude: request.latitude,
        longitude: request.longitude,
        problemType: request.problem_type || "",
        description: request.description || "",
        urgency: request.urgency,
        preferredDate: request.preferred_date,
        preferredTime: request.preferred_time,
        acceptedAt: request.accepted_at,
        startedAt: request.started_at,
        providerCompletedAt: request.provider_completed_at,
        customerConfirmedAt: request.customer_confirmed_at,
        ratedAt: request.rated_at,
        cancelledAt: request.cancelled_at,
        expiredAt: request.expired_at,
        createdAt: request.created_at,
        updatedAt: request.updated_at,
      });

      Alert.alert(
        "Request Submitted 🛠️",
        "Nearby plumbers have been notified. You'll be notified when one accepts.",
        [
          {
            text: "View Status",
            onPress: () => {
              router.replace(
                `/company-stack/berries-services/plumbing/tracking?requestId=${request.id}` as any,
              );
            },
          },
          {
            text: "OK",
            onPress: () => router.back(),
          },
        ],
      );
    } catch (error: any) {
      Alert.alert("Request failed", error?.message || "Could not submit the plumbing request. Please try again.");
    } finally {
      setSaving(false);
    }
  }, [address, latitude, longitude, problemType, description, urgency, preferredDate, preferredTime, store]);

  // ── Auto-fetch location on mount ──────────────────────
  useEffect(() => {
    fetchCurrentLocation();
  }, []);

  // ── Render ────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.safe}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View style={styles.flex}>
          {/* ── Header ────────────────────────────────── */}
          <View style={styles.header}>
            <Pressable
              style={styles.backBtn}
              onPress={() => router.back()}
            >
              <MaterialCommunityIcons name="chevron-left" size={24} color={TEXT} />
            </Pressable>
            <Text style={styles.headerTitle}>Request a Plumber</Text>
            <View style={styles.backBtn} />
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* ── Address ──────────────────────────────── */}
            <Text style={styles.sectionTitle}>📍 Your Location</Text>
            <View style={styles.addressCard}>
              <TextInput
                value={address}
                onChangeText={setAddress}
                onSubmitEditing={geocodeAddress}
                placeholder="Enter your address"
                placeholderTextColor="#94a3b8"
                style={styles.addressInput}
                multiline
                returnKeyType="search"
              />
              <View style={styles.addressActions}>
                <Pressable
                  style={styles.addressBtn}
                  onPress={geocodeAddress}
                  disabled={searchingAddress}
                >
                  {searchingAddress ? (
                    <ActivityIndicator size="small" color={BLUE} />
                  ) : (
                    <MaterialCommunityIcons name="magnify" size={16} color={BLUE} />
                  )}
                  <Text style={styles.addressBtnText}>Find</Text>
                </Pressable>

                <Pressable
                  style={styles.addressBtn}
                  onPress={fetchCurrentLocation}
                  disabled={loadingLocation}
                >
                  {loadingLocation ? (
                    <ActivityIndicator size="small" color={BLUE} />
                  ) : (
                    <MaterialCommunityIcons name="crosshairs-gps" size={16} color={BLUE} />
                  )}
                  <Text style={styles.addressBtnText}>GPS</Text>
                </Pressable>
              </View>

              {latitude != null && longitude != null && (
                <View style={styles.coordsRow}>
                  <MaterialCommunityIcons name="check-circle" size={13} color="#10b981" />
                  <Text style={styles.coordsText}>Location confirmed</Text>
                </View>
              )}
            </View>

            {/* ── Urgency ──────────────────────────────── */}
            <Text style={styles.sectionTitle}>⏱️ Urgency</Text>
            <View style={styles.urgencyRow}>
              {URGENCY_OPTIONS.map((opt) => {
                const active = opt.value === urgency;
                return (
                  <Pressable
                    key={opt.value}
                    style={[
                      styles.urgencyBtn,
                      { backgroundColor: active ? opt.color : opt.bg },
                    ]}
                    onPress={() => setUrgency(opt.value)}
                  >
                    <MaterialCommunityIcons
                      name={opt.icon}
                      size={16}
                      color={active ? "#fff" : opt.color}
                    />
                    <Text
                      style={[
                        styles.urgencyLabel,
                        { color: active ? "#fff" : opt.color },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* ── Problem Type ─────────────────────────── */}
            <Text style={styles.sectionTitle}>🔧 Problem Type</Text>
            <View style={styles.problemChips}>
              {PROBLEM_TYPES.map((type) => {
                const active = type === problemType;
                return (
                  <Pressable
                    key={type}
                    style={[
                      styles.problemChip,
                      active && styles.problemChipActive,
                    ]}
                    onPress={() => {
                      setProblemType(type);
                      if (type === "Other") {
                        setShowCustomProblem(true);
                      }
                    }}
                  >
                    <Text
                      style={[
                        styles.problemChipText,
                        active && styles.problemChipTextActive,
                      ]}
                    >
                      {type}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* ── Description ──────────────────────────── */}
            <Text style={styles.sectionTitle}>📝 Details</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Describe the problem — what's broken, when it started, any relevant details..."
              placeholderTextColor="#94a3b8"
              style={styles.descInput}
              multiline
              textAlignVertical="top"
            />

            {/* ── Preferred Schedule ────────────────────── */}
            <Text style={styles.sectionTitle}>📅 Preferred Schedule (optional)</Text>
            <View style={styles.scheduleRow}>
              <View style={styles.scheduleField}>
                <Text style={styles.scheduleLabel}>Date</Text>
                <TextInput
                  value={preferredDate || ""}
                  onChangeText={setPreferredDate}
                  placeholder="e.g. 2025-07-15"
                  placeholderTextColor="#94a3b8"
                  style={styles.scheduleInput}
                />
              </View>
              <View style={styles.scheduleField}>
                <Text style={styles.scheduleLabel}>Time</Text>
                <TextInput
                  value={preferredTime || ""}
                  onChangeText={setPreferredTime}
                  placeholder="e.g. 14:00"
                  placeholderTextColor="#94a3b8"
                  style={styles.scheduleInput}
                />
              </View>
            </View>
          </ScrollView>

          {/* ── Submit ──────────────────────────────────── */}
          <View style={styles.footer}>
            <Pressable
              style={[styles.submitBtn, saving && { opacity: 0.55 }]}
              onPress={submitRequest}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <MaterialCommunityIcons name="send-circle" size={20} color="#fff" />
                  <Text style={styles.submitText}>Submit Request</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </TouchableWithoutFeedback>
    </SafeAreaView>
  );
}

// ── Styles ─────────────────────────────────────────────────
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

  sectionTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: TEXT,
    marginTop: 18,
    marginBottom: 8,
  },

  // ── Address card
  addressCard: {
    borderRadius: 16,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
  },
  addressInput: {
    minHeight: 44,
    fontSize: 12,
    fontWeight: "700",
    color: TEXT,
    paddingVertical: 8,
  },
  addressActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 6,
  },
  addressBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#eff6ff",
  },
  addressBtnText: {
    fontSize: 11,
    fontWeight: "900",
    color: BLUE,
  },
  coordsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 10,
  },
  coordsText: {
    fontSize: 11,
    fontWeight: "700",
    color: "#10b981",
  },

  // ── Urgency
  urgencyRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  urgencyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  urgencyLabel: {
    fontSize: 11,
    fontWeight: "900",
  },

  // ── Problem chips
  problemChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  problemChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
  },
  problemChipActive: {
    backgroundColor: BLUE,
    borderColor: BLUE,
  },
  problemChipText: {
    fontSize: 11,
    fontWeight: "700",
    color: TEXT,
  },
  problemChipTextActive: {
    color: "#fff",
    fontWeight: "900",
  },

  // ── Description
  descInput: {
    minHeight: 110,
    borderRadius: 16,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    fontSize: 12,
    fontWeight: "700",
    color: TEXT,
  },

  // ── Schedule
  scheduleRow: {
    flexDirection: "row",
    gap: 10,
  },
  scheduleField: {
    flex: 1,
  },
  scheduleLabel: {
    fontSize: 10,
    fontWeight: "800",
    color: MUTED,
    marginBottom: 4,
  },
  scheduleInput: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
    fontWeight: "700",
    color: TEXT,
  },

  // ── Footer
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