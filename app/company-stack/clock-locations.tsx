import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import { supabase } from "../../src/lib/supabase";

type MemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role?: string | null;
  member_status?: string | null;
};

type ClockLocationRow = {
  id: string;
  company_id: string;
  name?: string | null;
  location_name?: string | null;
  location_type?: string | null;
  address?: string | null;
  latitude: number | string;
  longitude: number | string;
  radius_meters: number | string;
  is_active?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

const canManageRole = (role?: string | null) =>
  ["ceo", "owner", "director", "admin", "hr", "manager"].includes(
    String(role || "").toLowerCase()
  );

const cleanNumber = (value: any) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const getLocationName = (item: ClockLocationRow) =>
  item.location_name || item.name || "Clock location";

export default function ClockLocationsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [member, setMember] = useState<MemberRow | null>(null);
  const [locations, setLocations] = useState<ClockLocationRow[]>([]);

  const [name, setName] = useState("");
  const [type, setType] = useState("office");
  const [address, setAddress] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radius, setRadius] = useState("250");

  const canManage = useMemo(() => canManageRole(member?.role), [member?.role]);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const uid = authData.user?.id;
      if (!uid) throw new Error("No logged in user found.");

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!memberRow) throw new Error("No active company membership found.");

      setMember(memberRow as MemberRow);

      const { data: locationRows, error: locationError } = await supabase
        .from("work_clock_locations")
        .select(
          "id, company_id, name, location_name, location_type, address, latitude, longitude, radius_meters, is_active, created_at, updated_at"
        )
        .eq("company_id", memberRow.company_id)
        .order("created_at", { ascending: false });

      if (locationError) throw locationError;

      setLocations((locationRows as ClockLocationRow[]) || []);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load clock locations.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const useCurrentLocation = async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();

      if (permission.status !== "granted") {
        Alert.alert("Location denied", "Please allow location permission.");
        return;
      }

      const current = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
      });

      setLatitude(String(current.coords.latitude));
      setLongitude(String(current.coords.longitude));
    } catch (err: any) {
      Alert.alert("Location error", err?.message || "Could not get location.");
    }
  };

  const createLocation = async () => {
    if (!member?.company_id) return;

    if (!canManage) {
      Alert.alert("No permission", "Only permitted company users can add locations.");
      return;
    }

    const safeName = name.trim();
    const safeLat = cleanNumber(latitude);
    const safeLng = cleanNumber(longitude);
    const safeRadius = cleanNumber(radius);

    if (!safeName) {
      Alert.alert("Name required", "Type the branch, office, unit, or project name.");
      return;
    }

    if (!safeLat || !safeLng) {
      Alert.alert("GPS required", "Add latitude and longitude, or use current location.");
      return;
    }

    if (!safeRadius || safeRadius < 20) {
      Alert.alert("Radius required", "Radius must be at least 20 meters.");
      return;
    }

    try {
      setSaving(true);

      const { error } = await supabase.from("work_clock_locations").insert({
        company_id: member.company_id,

        // important: your table has NOT NULL on name
        name: safeName,
        location_name: safeName,

        location_type: type.trim() || "office",
        address: address.trim() || null,
        latitude: safeLat,
        longitude: safeLng,
        radius_meters: safeRadius,
        is_active: true,
        created_by: member.user_id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      if (error) throw error;

      setName("");
      setType("office");
      setAddress("");
      setLatitude("");
      setLongitude("");
      setRadius("250");

      await loadData();
    } catch (err: any) {
      Alert.alert("Save failed", err?.message || "Could not create location.");
    } finally {
      setSaving(false);
    }
  };

  const toggleLocation = async (location: ClockLocationRow) => {
    try {
      setSaving(true);

      const { error } = await supabase
        .from("work_clock_locations")
        .update({
          is_active: !location.is_active,
          updated_at: new Date().toISOString(),
        })
        .eq("id", location.id);

      if (error) throw error;

      await loadData();
    } catch (err: any) {
      Alert.alert("Update failed", err?.message || "Could not update location.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.bgCircleOne} />
        <View style={styles.centerBox}>
          <ActivityIndicator color="#2563eb" />
          <Text style={styles.loadingText}>Loading locations...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircleOne} />
      <View style={styles.bgCircleTwo} />

      <View style={styles.topBar}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <Text style={styles.topTitle}>Clock Locations</Text>

        <Pressable
          onPress={() => router.push("/company-stack/clock-location-assign")}
          style={styles.assignTopButton}
        >
          <Text style={styles.assignTopText}>Assign</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {canManage ? (
          <View style={styles.formBlock}>
            <Text style={styles.sectionTitle}>New location</Text>

            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Office / branch / project name"
              placeholderTextColor="#7c8aa5"
              style={styles.input}
            />

            <View style={styles.row}>
              <TextInput
                value={type}
                onChangeText={setType}
                placeholder="Type"
                placeholderTextColor="#7c8aa5"
                style={[styles.input, styles.flexInput]}
              />

              <TextInput
                value={radius}
                onChangeText={setRadius}
                placeholder="Radius"
                placeholderTextColor="#7c8aa5"
                keyboardType="numeric"
                style={[styles.input, styles.smallInput]}
              />
            </View>

            <TextInput
              value={address}
              onChangeText={setAddress}
              placeholder="Address / note"
              placeholderTextColor="#7c8aa5"
              style={styles.input}
            />

            <View style={styles.row}>
              <TextInput
                value={latitude}
                onChangeText={setLatitude}
                placeholder="Latitude"
                placeholderTextColor="#7c8aa5"
                keyboardType="decimal-pad"
                style={[styles.input, styles.flexInput]}
              />

              <TextInput
                value={longitude}
                onChangeText={setLongitude}
                placeholder="Longitude"
                placeholderTextColor="#7c8aa5"
                keyboardType="decimal-pad"
                style={[styles.input, styles.flexInput]}
              />
            </View>

            <View style={styles.row}>
              <Pressable onPress={useCurrentLocation} style={styles.lightButton}>
                <Text style={styles.lightButtonText}>Use current GPS</Text>
              </Pressable>

              <Pressable
                onPress={createLocation}
                disabled={saving}
                style={[styles.darkButton, saving && { opacity: 0.6 }]}
              >
                <Text style={styles.darkButtonText}>{saving ? "Saving..." : "Save"}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <Text style={styles.noticeText}>You can view locations, but cannot create them.</Text>
        )}

        <Text style={styles.sectionTitle}>Locations</Text>

        {locations.length === 0 ? (
          <Text style={styles.emptyText}>No clock locations yet.</Text>
        ) : (
          locations.map((item) => (
            <View key={item.id} style={styles.locationRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.locationName}>{getLocationName(item)}</Text>

                <Text style={styles.locationMeta}>
                  {item.location_type || "location"} | {cleanNumber(item.radius_meters)}m
                </Text>

                <Text style={styles.locationSub} numberOfLines={1}>
                  {item.address || "No address"} | {cleanNumber(item.latitude)},{" "}
                  {cleanNumber(item.longitude)}
                </Text>
              </View>

              <View style={styles.sideActions}>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/clock-location-assign",
                      params: { locationId: item.id },
                    })
                  }
                  style={styles.assignButton}
                >
                  <Text style={styles.assignText}>Assign</Text>
                </Pressable>

                {canManage ? (
                  <Pressable
                    onPress={() => toggleLocation(item)}
                    disabled={saving}
                    style={[
                      styles.statusPill,
                      item.is_active ? styles.activePill : styles.offPill,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        item.is_active ? styles.activeText : styles.offText,
                      ]}
                    >
                      {item.is_active ? "Active" : "Off"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))
        )}

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#eef7ff" },
  bgCircleOne: {
    position: "absolute",
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: "rgba(125,211,252,0.28)",
    top: -90,
    right: -80,
  },
  bgCircleTwo: {
    position: "absolute",
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(186,230,253,0.42)",
    bottom: 80,
    left: -120,
  },
  centerBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 10, color: "#64748b", fontWeight: "800" },
  topBar: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.35)",
    backgroundColor: "rgba(238,247,255,0.96)",
    flexDirection: "row",
    alignItems: "center",
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.85)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.70)",
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonText: {
    color: "#0f172a",
    fontSize: 30,
    fontWeight: "800",
    marginTop: -3,
  },
  topTitle: {
    flex: 1,
    textAlign: "center",
    color: "#0f172a",
    fontSize: 18,
    fontWeight: "900",
  },
  assignTopButton: {
    borderRadius: 18,
    backgroundColor: "#2563eb",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  assignTopText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  content: { padding: 14, paddingBottom: 36 },
  formBlock: { marginBottom: 18 },
  sectionTitle: {
    color: "#0f172a",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 10,
  },
  input: {
    minHeight: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.68)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.65)",
    paddingHorizontal: 14,
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 9,
  },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  flexInput: { flex: 1 },
  smallInput: { width: 110 },
  lightButton: {
    flex: 1,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.75)",
    paddingVertical: 11,
    alignItems: "center",
  },
  lightButtonText: { color: "#1d4ed8", fontWeight: "900", fontSize: 12 },
  darkButton: {
    width: 100,
    borderRadius: 20,
    backgroundColor: "#2563eb",
    paddingVertical: 11,
    alignItems: "center",
  },
  darkButtonText: { color: "#fff", fontWeight: "900", fontSize: 12 },
  noticeText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 14,
  },
  emptyText: { color: "#64748b", fontSize: 13, fontWeight: "800" },
  locationRow: {
    flexDirection: "row",
    gap: 10,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.28)",
  },
  locationName: { color: "#0f172a", fontSize: 15, fontWeight: "900" },
  locationMeta: { color: "#2563eb", fontSize: 12, fontWeight: "900", marginTop: 3 },
  locationSub: { color: "#64748b", fontSize: 11, fontWeight: "700", marginTop: 3 },
  sideActions: { alignItems: "flex-end", gap: 7 },
  assignButton: {
    borderRadius: 999,
    backgroundColor: "#2563eb",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  assignText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1,
  },
  activePill: { backgroundColor: "#ecfdf5", borderColor: "#86efac" },
  offPill: { backgroundColor: "#fef2f2", borderColor: "#fca5a5" },
  statusPillText: { fontSize: 10, fontWeight: "900" },
  activeText: { color: "#166534" },
  offText: { color: "#b91c1c" },
  errorBox: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.92)",
    borderRadius: 18,
    padding: 14,
  },
  errorText: { color: "#7f1d1d", fontWeight: "800", lineHeight: 20 },
});