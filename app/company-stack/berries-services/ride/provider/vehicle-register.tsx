import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import BerriesLoadingScreen from "../../../../../src/components/BerriesLoadingScreen";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { SafeAreaView } from "react-native-safe-area-context";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";

import { supabase } from "../../../../../src/lib/supabase";

const BUCKET = "transport-verifications";
const BLUE = "#0f67ff";
const BG = "#f7fbff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

type VehicleType =
  | "x"
  | "xl"
  | "xxl"
  | "comfort"
  | "pet"
  | "truck"
  | "tow_truck";

type PickedFile = {
  uri: string;
  name: string;
  mimeType: string;
};

type ProviderProfile = {
  id: string;
  user_id: string;
  full_name?: string | null;
  verification_status?: string | null;
};

const VEHICLE_TYPES: { label: string; value: VehicleType; sub: string }[] = [
  { label: "X", value: "x", sub: "Everyday ride" },
  { label: "XL", value: "xl", sub: "Bigger car" },
  { label: "XXL", value: "xxl", sub: "Large group" },
  { label: "Comfort", value: "comfort", sub: "Comfort ride" },
  { label: "Pet", value: "pet", sub: "Pet friendly" },
  { label: "Truck", value: "truck", sub: "Goods/load" },
  { label: "Tow Truck", value: "tow_truck", sub: "Towing" },
];

function extensionFromName(name: string, fallback = "jpg") {
  return name.split(".").pop()?.toLowerCase() || fallback;
}

function safeFileName(prefix: string, file: PickedFile) {
  return `${prefix}-${Date.now()}.${extensionFromName(file.name)}`;
}

async function pickImageFromCamera(label: string): Promise<PickedFile | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();

  if (!permission.granted) {
    Alert.alert("Permission needed", "Please allow camera access.");
    return null;
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images"] as any,
    quality: 0.85,
    allowsEditing: false,
  });

  if (result.canceled || !result.assets?.[0]) return null;

  const asset = result.assets[0];

  return {
    uri: asset.uri,
    name: asset.fileName || `${label}.jpg`,
    mimeType: asset.mimeType || "image/jpeg",
  };
}

async function uploadFile(userId: string, folder: string, file: PickedFile) {
  const fileName = safeFileName(folder, file);
  const path = `${userId}/${folder}/${fileName}`;

  const base64 = await FileSystem.readAsStringAsync(file.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const { error } = await supabase.storage.from(BUCKET).upload(path, decode(base64), {
    contentType: file.mimeType || "image/jpeg",
    upsert: true,
  });

  if (error) throw error;

  return path;
}

function UploadLine({
  label,
  file,
  onCamera,
}: {
  label: string;
  file: PickedFile | null;
  onCamera: () => void;
}) {
  return (
    <View>
      <View style={styles.uploadRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.uploadLabel}>{label}</Text>
          <Text style={styles.uploadStatus}>{file ? file.name : "Required"}</Text>
        </View>

        <Pressable onPress={onCamera} style={styles.uploadBtn}>
          <MaterialCommunityIcons name="camera-outline" size={16} color={BLUE} />
          <Text style={styles.uploadBtnText}>Camera</Text>
        </Pressable>
      </View>

      {file?.mimeType.startsWith("image/") ? (
        <Image source={{ uri: file.uri }} style={styles.previewImage} />
      ) : null}
    </View>
  );
}

export default function RideProviderVehicleRegister() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [provider, setProvider] = useState<ProviderProfile | null>(null);

  const [vehicleType, setVehicleType] = useState<VehicleType>("x");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [color, setColor] = useState("");
  const [plateNumber, setPlateNumber] = useState("");
  const [seats, setSeats] = useState("");

  const [vehicleFront, setVehicleFront] = useState<PickedFile | null>(null);
  const [vehicleBack, setVehicleBack] = useState<PickedFile | null>(null);
  const [vehicleLeft, setVehicleLeft] = useState<PickedFile | null>(null);
  const [vehicleRight, setVehicleRight] = useState<PickedFile | null>(null);
  const [vehicleInterior, setVehicleInterior] = useState<PickedFile | null>(null);
  const [licenseDisk, setLicenseDisk] = useState<PickedFile | null>(null);

  const loadProvider = useCallback(async () => {
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login" as any);
        return;
      }

      const { data, error } = await supabase
        .from("transport_provider_profiles")
        .select("id,user_id,full_name,verification_status")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) throw error;

      setProvider((data as ProviderProfile) || null);
    } catch (error: any) {
      Alert.alert("Vehicle error", error?.message || "Could not load driver profile.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProvider();
  }, [loadProvider]);

  async function submitVehicle() {
    try {
      if (!provider?.id) {
        Alert.alert("Driver profile needed", "Create your driver profile first.");
        return;
      }

      if (!plateNumber.trim()) {
        Alert.alert("Plate needed", "Please enter the vehicle plate number.");
        return;
      }

      if (!vehicleFront || !vehicleBack || !vehicleLeft || !vehicleRight || !vehicleInterior || !licenseDisk) {
        Alert.alert("Photos needed", "Please add all vehicle photos and the license disk.");
        return;
      }

      setSaving(true);

      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;

      if (!userId) {
        router.replace("/auth/login" as any);
        return;
      }

      const frontPath = await uploadFile(userId, "vehicle-front", vehicleFront);
      const backPath = await uploadFile(userId, "vehicle-back", vehicleBack);
      const leftPath = await uploadFile(userId, "vehicle-left", vehicleLeft);
      const rightPath = await uploadFile(userId, "vehicle-right", vehicleRight);
      const interiorPath = await uploadFile(userId, "vehicle-interior", vehicleInterior);
      const diskPath = await uploadFile(userId, "license-disk", licenseDisk);

      const parsedSeats = Number(seats || "0");

      const { error } = await supabase.from("transport_vehicles").insert({
        provider_id: provider.id,
        vehicle_type: vehicleType,
        service_type: vehicleType === "tow_truck" ? "towing" : "ride",
        make: make.trim() || null,
        model: model.trim() || null,
        year: year.trim() || null,
        color: color.trim() || null,
        plate_number: plateNumber.trim(),
        seats: Number.isFinite(parsedSeats) && parsedSeats > 0 ? parsedSeats : null,
        vehicle_front_photo_url: frontPath,
        vehicle_back_photo_url: backPath,
        vehicle_left_photo_url: leftPath,
        vehicle_right_photo_url: rightPath,
        vehicle_interior_photo_url: interiorPath,
        license_disk_photo_url: diskPath,
        vehicle_verification_status: "pending",
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      if (error) throw error;

      Alert.alert("Vehicle submitted", "Your vehicle was sent for admin approval.");
      router.replace("/company-stack/berries-services/ride/provider/dashboard" as any);
    } catch (error: any) {
      Alert.alert("Submit failed", error?.message || "Could not submit vehicle.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
       <BerriesLoadingScreen
  text="Loading vehicle..."
/>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Pressable style={styles.backBtn} onPress={() => router.back()}>
              <MaterialCommunityIcons name="chevron-left" size={22} color={TEXT} />
            </Pressable>

            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>Register Vehicle</Text>
              <Text style={styles.headerSub}>{provider?.full_name || "Ride provider"}</Text>
            </View>

            <MaterialCommunityIcons name="car-outline" size={21} color={BLUE} />
          </View>

          {!provider ? (
            <View style={styles.emptyBox}>
              <MaterialCommunityIcons name="account-alert-outline" size={34} color={BLUE} />
              <Text style={styles.emptyTitle}>No driver profile</Text>
              <Text style={styles.emptyText}>Create your driver profile before adding a vehicle.</Text>
              <Pressable
                style={styles.submitButton}
                onPress={() => router.push("/company-stack/berries-services/ride/provider/register" as any)}
              >
                <Text style={styles.submitText}>Register driver</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <Text style={styles.sectionTitle}>Vehicle category</Text>

              <View style={styles.vehicleGrid}>
                {VEHICLE_TYPES.map((item) => {
                  const active = vehicleType === item.value;

                  return (
                    <Pressable
                      key={item.value}
                      onPress={() => setVehicleType(item.value)}
                      style={[styles.vehicleCard, active && styles.vehicleCardActive]}
                    >
                      <Text style={[styles.vehicleTitle, active && styles.vehicleTitleActive]}>
                        {item.label}
                      </Text>
                      <Text style={[styles.vehicleSub, active && styles.vehicleSubActive]}>
                        {item.sub}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Car make</Text>
              <TextInput value={make} onChangeText={setMake} placeholder="Toyota, Ford, BMW" placeholderTextColor="#94a3b8" style={styles.input} />

              <Text style={styles.label}>Model</Text>
              <TextInput value={model} onChangeText={setModel} placeholder="Corolla, Hilux" placeholderTextColor="#94a3b8" style={styles.input} />

              <Text style={styles.label}>Year</Text>
              <TextInput value={year} onChangeText={setYear} placeholder="2020" placeholderTextColor="#94a3b8" keyboardType="number-pad" style={styles.input} />

              <Text style={styles.label}>Color</Text>
              <TextInput value={color} onChangeText={setColor} placeholder="White, black, silver" placeholderTextColor="#94a3b8" style={styles.input} />

              <Text style={styles.label}>Plate number</Text>
              <TextInput value={plateNumber} onChangeText={setPlateNumber} placeholder="Vehicle plate number" placeholderTextColor="#94a3b8" autoCapitalize="characters" style={styles.input} />

              <Text style={styles.label}>Seats</Text>
              <TextInput value={seats} onChangeText={setSeats} placeholder="Number of passenger seats" placeholderTextColor="#94a3b8" keyboardType="number-pad" style={styles.input} />

              <Text style={styles.sectionTitle}>Vehicle photos</Text>

              <UploadLine label="Front photo" file={vehicleFront} onCamera={async () => setVehicleFront(await pickImageFromCamera("vehicle-front"))} />
              <UploadLine label="Back photo" file={vehicleBack} onCamera={async () => setVehicleBack(await pickImageFromCamera("vehicle-back"))} />
              <UploadLine label="Left side photo" file={vehicleLeft} onCamera={async () => setVehicleLeft(await pickImageFromCamera("vehicle-left"))} />
              <UploadLine label="Right side photo" file={vehicleRight} onCamera={async () => setVehicleRight(await pickImageFromCamera("vehicle-right"))} />
              <UploadLine label="Interior photo" file={vehicleInterior} onCamera={async () => setVehicleInterior(await pickImageFromCamera("vehicle-interior"))} />
              <UploadLine label="License disk photo" file={licenseDisk} onCamera={async () => setLicenseDisk(await pickImageFromCamera("license-disk"))} />

              <Pressable onPress={submitVehicle} disabled={saving} style={[styles.submitButton, saving && { opacity: 0.6 }]}>
                <Text style={styles.submitText}>{saving ? "Submitting..." : "Submit vehicle"}</Text>
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 8, fontSize: 11, fontWeight: "800", color: MUTED },
  content: { padding: 14, paddingBottom: 40 },
  header: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 15, fontWeight: "900", color: TEXT },
  headerSub: { marginTop: 1, fontSize: 10, fontWeight: "700", color: MUTED },
  sectionTitle: {
    marginTop: 16,
    marginBottom: 8,
    color: BLUE,
    fontSize: 11,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  label: {
    marginTop: 12,
    marginBottom: 4,
    color: MUTED,
    fontSize: 9,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  input: {
    minHeight: 42,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 11,
    color: TEXT,
    fontSize: 12,
    fontWeight: "800",
  },
  vehicleGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  vehicleCard: {
    width: "31.8%",
    minHeight: 68,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: BORDER,
    padding: 9,
    justifyContent: "center",
  },
  vehicleCardActive: { backgroundColor: BLUE, borderColor: BLUE },
  vehicleTitle: { color: TEXT, fontSize: 12, fontWeight: "900" },
  vehicleTitleActive: { color: "#ffffff" },
  vehicleSub: { marginTop: 2, color: MUTED, fontSize: 8.5, fontWeight: "700" },
  vehicleSubActive: { color: "#dbeafe" },
  uploadRow: {
    marginTop: 8,
    minHeight: 54,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  uploadLabel: { fontSize: 11, fontWeight: "900", color: TEXT },
  uploadStatus: { marginTop: 2, fontSize: 9, fontWeight: "700", color: MUTED },
  uploadBtn: {
    backgroundColor: "#eff6ff",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  uploadBtnText: { fontSize: 9, fontWeight: "900", color: BLUE },
  previewImage: {
    width: "100%",
    height: 160,
    borderRadius: 16,
    marginTop: 8,
    backgroundColor: "#e5e7eb",
  },
  submitButton: {
    marginTop: 22,
    minHeight: 44,
    borderRadius: 16,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  submitText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
  emptyBox: { alignItems: "center", paddingVertical: 40 },
  emptyTitle: { marginTop: 8, fontSize: 14, fontWeight: "900", color: TEXT },
  emptyText: {
    marginTop: 4,
    fontSize: 10,
    lineHeight: 15,
    fontWeight: "700",
    color: MUTED,
    textAlign: "center",
  },
});