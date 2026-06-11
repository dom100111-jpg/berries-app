// app/company-stack/transport/provider-register.tsx
// Updated so provider vehicle_type matches customer ride categories:
// x, xl, xxl, comfort, pet, truck, tow_truck

import { router } from "expo-router";
import React, { useState } from "react";
import {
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
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";

type ProviderType = "ride_driver" | "breakdown_service" | "both";

type VehicleType =
  | "x"
  | "xl"
  | "xxl"
  | "comfort"
  | "pet"
  | "truck"
  | "tow_truck";

type ServiceType =
  | "ride"
  | "towing"
  | "battery"
  | "tyre"
  | "fuel"
  | "mechanic"
  | "jumpstart"
  | "other";

type PickedFile = {
  uri: string;
  name: string;
  mimeType: string;
};

const BUCKET = "transport-verifications";

const PROVIDER_TYPES: { label: string; value: ProviderType }[] = [
  { label: "Ride Driver", value: "ride_driver" },
  { label: "Breakdown Service", value: "breakdown_service" },
  { label: "Both", value: "both" },
];

const VEHICLE_TYPES: { label: string; value: VehicleType; sub: string }[] = [
  { label: "X", value: "x", sub: "Everyday ride" },
  { label: "XL", value: "xl", sub: "Bigger car" },
  { label: "XXL", value: "xxl", sub: "Large group" },
  { label: "Comfort", value: "comfort", sub: "Better comfort" },
  { label: "Pet", value: "pet", sub: "Pet friendly" },
  { label: "Truck", value: "truck", sub: "Goods / load" },
  { label: "Tow Truck", value: "tow_truck", sub: "Breakdown towing" },
];

const SERVICE_TYPES: { label: string; value: ServiceType }[] = [
  { label: "Ride", value: "ride" },
  { label: "Towing", value: "towing" },
  { label: "Battery", value: "battery" },
  { label: "Tyre", value: "tyre" },
  { label: "Fuel", value: "fuel" },
  { label: "Mechanic", value: "mechanic" },
  { label: "Jumpstart", value: "jumpstart" },
  { label: "Other", value: "other" },
];

function extensionFromName(name: string, fallback = "jpg") {
  const ext = name.split(".").pop()?.toLowerCase();
  return ext || fallback;
}

function safeFileName(prefix: string, file: PickedFile) {
  const ext = extensionFromName(file.name);
  return `${prefix}-${Date.now()}.${ext}`;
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

async function pickDocument(label: string): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    multiple: false,
    copyToCacheDirectory: true,
    type: ["image/*", "application/pdf"],
  });

  if (result.canceled || !result.assets?.[0]) return null;

  const asset = result.assets[0];

  return {
    uri: asset.uri,
    name: asset.name || `${label}.pdf`,
    mimeType: asset.mimeType || "application/octet-stream",
  };
}

async function uploadFile(userId: string, folder: string, file: PickedFile) {
  const fileName = safeFileName(folder, file);
  const path = `${userId}/${folder}/${fileName}`;

  const base64 = await FileSystem.readAsStringAsync(file.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const arrayBuffer = decode(base64);

  const { error } = await supabase.storage.from(BUCKET).upload(path, arrayBuffer, {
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
  onDocument,
}: {
  label: string;
  file: PickedFile | null;
  onCamera?: () => void;
  onDocument?: () => void;
}) {
  return (
    <View>
      <View style={styles.uploadRow}>
        <View style={styles.uploadTextWrap}>
          <Text style={styles.uploadLabel}>{label}</Text>
          <Text style={styles.uploadStatus}>
            {file ? `✓ ${file.name}` : "Required"}
          </Text>
        </View>

        <View style={styles.uploadActions}>
          {onCamera ? (
            <Pressable onPress={onCamera} hitSlop={8}>
              <Text style={styles.uploadActionText}>Camera</Text>
            </Pressable>
          ) : null}

          {onDocument ? (
            <Pressable onPress={onDocument} hitSlop={8}>
              <Text style={styles.uploadActionText}>Upload</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {file?.mimeType.startsWith("image/") ? (
        <Image source={{ uri: file.uri }} style={styles.previewImage} />
      ) : null}

      <View style={styles.line} />
    </View>
  );
}

export default function ProviderRegisterScreen() {
  const [providerType, setProviderType] = useState<ProviderType>("ride_driver");
  const [vehicleType, setVehicleType] = useState<VehicleType>("x");
  const [serviceType, setServiceType] = useState<ServiceType>("ride");

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [serviceArea, setServiceArea] = useState("");

  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [color, setColor] = useState("");
  const [plateNumber, setPlateNumber] = useState("");
  const [seats, setSeats] = useState("");
  const [licenseExpiry, setLicenseExpiry] = useState("");

  const [selfie, setSelfie] = useState<PickedFile | null>(null);
  const [idDocument, setIdDocument] = useState<PickedFile | null>(null);
  const [driverLicense, setDriverLicense] = useState<PickedFile | null>(null);

  const [vehicleFront, setVehicleFront] = useState<PickedFile | null>(null);
  const [vehicleBack, setVehicleBack] = useState<PickedFile | null>(null);
  const [vehicleLeft, setVehicleLeft] = useState<PickedFile | null>(null);
  const [vehicleRight, setVehicleRight] = useState<PickedFile | null>(null);
  const [vehicleInterior, setVehicleInterior] = useState<PickedFile | null>(null);
  const [licenseDisk, setLicenseDisk] = useState<PickedFile | null>(null);

  const [saving, setSaving] = useState(false);

  async function submitProvider() {
    try {
      if (!fullName.trim()) {
        Alert.alert("Name needed", "Please enter your full name.");
        return;
      }

      if (!phone.trim()) {
        Alert.alert("Phone needed", "Please enter your phone number.");
        return;
      }

      if (!serviceArea.trim()) {
        Alert.alert("Service area needed", "Please enter where you can work.");
        return;
      }

      if (!plateNumber.trim()) {
        Alert.alert("Plate needed", "Please enter the vehicle plate number.");
        return;
      }

      if (!selfie || !idDocument || !driverLicense) {
        Alert.alert(
          "Driver documents needed",
          "Please add your selfie, ID/passport, and driver's license."
        );
        return;
      }

      if (
        !vehicleFront ||
        !vehicleBack ||
        !vehicleLeft ||
        !vehicleRight ||
        !vehicleInterior ||
        !licenseDisk
      ) {
        Alert.alert(
          "Vehicle photos needed",
          "Please add all vehicle photos and the license disk."
        );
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

      const selfiePath = await uploadFile(user.id, "selfie", selfie);
      const idPath = await uploadFile(user.id, "id-document", idDocument);
      const licensePath = await uploadFile(
        user.id,
        "driver-license",
        driverLicense
      );

      const frontPath = await uploadFile(user.id, "vehicle-front", vehicleFront);
      const backPath = await uploadFile(user.id, "vehicle-back", vehicleBack);
      const leftPath = await uploadFile(user.id, "vehicle-left", vehicleLeft);
      const rightPath = await uploadFile(user.id, "vehicle-right", vehicleRight);
      const interiorPath = await uploadFile(
        user.id,
        "vehicle-interior",
        vehicleInterior
      );
      const diskPath = await uploadFile(user.id, "license-disk", licenseDisk);

      const { data: verification, error: verificationError } = await supabase
        .from("transport_driver_verifications")
        .upsert(
          {
            user_id: user.id,
            full_name: fullName.trim(),
            phone: phone.trim(),
            id_document_url: idPath,
            driver_license_url: licensePath,
            driver_license_expiry: licenseExpiry.trim() || null,
            selfie_url: selfiePath,
            verification_status: "pending",
          },
          { onConflict: "user_id" }
        )
        .select("id")
        .single();

      if (verificationError) throw verificationError;

      const { data: profile, error: profileError } = await supabase
        .from("transport_provider_profiles")
        .upsert(
          {
            user_id: user.id,
            driver_verification_id: verification.id,
            provider_type: providerType,
            full_name: fullName.trim(),
            phone: phone.trim(),
            email: user.email || null,
            service_area: serviceArea.trim(),
            is_available: false,
            verification_status: "pending",
            can_receive_jobs: false,
          },
          { onConflict: "user_id" }
        )
        .select("id")
        .single();

      if (profileError) throw profileError;

      const parsedSeats = Number(seats || "0");

      const { error: vehicleError } = await supabase
        .from("transport_vehicles")
        .insert({
          provider_id: profile.id,
          vehicle_type: vehicleType,
          service_type: serviceType,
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
        });

      if (vehicleError) throw vehicleError;

      Alert.alert(
        "Submitted for review",
        "Your provider profile was submitted. Berries must approve you before you can receive jobs."
      );

      router.replace("/company-stack/transport/provider-dashboard");
    } catch (error: any) {
      Alert.alert(
        "Registration failed",
        error?.message || "Could not submit provider verification."
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircle1} />
      <View style={styles.bgCircle2} />
      <View style={styles.bgCircle3} />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} hitSlop={10}>
              <Text style={styles.backArrow}>‹</Text>
            </Pressable>

            <Text style={styles.headerTitle}>Register Transport Provider</Text>
          </View>

          <Text style={styles.description}>
            Upload real driver and vehicle documents. Berries must approve your
            profile before you can receive ride or breakdown jobs.
          </Text>

          <Text style={styles.sectionTitle}>Provider type</Text>
          <View style={styles.optionWrap}>
            {PROVIDER_TYPES.map((item) => (
              <Pressable key={item.value} onPress={() => setProviderType(item.value)}>
                <Text
                  style={[
                    styles.optionText,
                    providerType === item.value && styles.optionTextActive,
                  ]}
                >
                  {providerType === item.value ? "✓ " : ""}
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Full name</Text>
          <TextInput
            value={fullName}
            onChangeText={setFullName}
            placeholder="Name on your documents"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Text style={styles.label}>Phone number</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="Your real phone number"
            placeholderTextColor="#94a3b8"
            keyboardType="phone-pad"
            style={styles.input}
          />

          <Text style={styles.label}>Service area</Text>
          <TextInput
            value={serviceArea}
            onChangeText={setServiceArea}
            placeholder="City, town, or area you cover"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Text style={styles.sectionTitle}>Driver verification</Text>

          <UploadLine
            label="Live selfie photo"
            file={selfie}
            onCamera={async () => setSelfie(await pickImageFromCamera("selfie"))}
          />

          <UploadLine
            label="ID / Passport"
            file={idDocument}
            onDocument={async () => setIdDocument(await pickDocument("id-document"))}
          />

          <UploadLine
            label="Driver's license"
            file={driverLicense}
            onDocument={async () =>
              setDriverLicense(await pickDocument("driver-license"))
            }
          />

          <Text style={styles.label}>Driver's license expiry date</Text>
          <TextInput
            value={licenseExpiry}
            onChangeText={setLicenseExpiry}
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Text style={styles.sectionTitle}>Vehicle details</Text>

          <Text style={styles.label}>Vehicle category</Text>
          <View style={styles.vehicleGrid}>
            {VEHICLE_TYPES.map((item) => (
              <Pressable
                key={item.value}
                onPress={() => {
                  setVehicleType(item.value);
                  if (item.value === "tow_truck") setServiceType("towing");
                  else if (serviceType === "towing") setServiceType("ride");
                }}
                style={[
                  styles.vehicleCard,
                  vehicleType === item.value && styles.vehicleCardActive,
                ]}
              >
                <Text
                  style={[
                    styles.vehicleTitle,
                    vehicleType === item.value && styles.vehicleTitleActive,
                  ]}
                >
                  {item.label}
                </Text>
                <Text
                  style={[
                    styles.vehicleSub,
                    vehicleType === item.value && styles.vehicleSubActive,
                  ]}
                >
                  {item.sub}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Service type</Text>
          <View style={styles.optionWrap}>
            {SERVICE_TYPES.map((item) => (
              <Pressable key={item.value} onPress={() => setServiceType(item.value)}>
                <Text
                  style={[
                    styles.optionText,
                    serviceType === item.value && styles.optionTextActive,
                  ]}
                >
                  {serviceType === item.value ? "✓ " : ""}
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Car make</Text>
          <TextInput
            value={make}
            onChangeText={setMake}
            placeholder="Toyota, Ford, BMW..."
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Text style={styles.label}>Model</Text>
          <TextInput
            value={model}
            onChangeText={setModel}
            placeholder="Corolla, Hilux..."
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Text style={styles.label}>Year</Text>
          <TextInput
            value={year}
            onChangeText={setYear}
            placeholder="2020"
            placeholderTextColor="#94a3b8"
            keyboardType="number-pad"
            style={styles.input}
          />

          <Text style={styles.label}>Color</Text>
          <TextInput
            value={color}
            onChangeText={setColor}
            placeholder="White, black, silver..."
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Text style={styles.label}>Plate number</Text>
          <TextInput
            value={plateNumber}
            onChangeText={setPlateNumber}
            placeholder="Vehicle plate number"
            placeholderTextColor="#94a3b8"
            autoCapitalize="characters"
            style={styles.input}
          />

          <Text style={styles.label}>Seats</Text>
          <TextInput
            value={seats}
            onChangeText={setSeats}
            placeholder="Number of passenger seats"
            placeholderTextColor="#94a3b8"
            keyboardType="number-pad"
            style={styles.input}
          />

          <Text style={styles.sectionTitle}>Vehicle photos</Text>

          <UploadLine
            label="Front photo"
            file={vehicleFront}
            onCamera={async () =>
              setVehicleFront(await pickImageFromCamera("vehicle-front"))
            }
          />
          <UploadLine
            label="Back photo"
            file={vehicleBack}
            onCamera={async () =>
              setVehicleBack(await pickImageFromCamera("vehicle-back"))
            }
          />
          <UploadLine
            label="Left side photo"
            file={vehicleLeft}
            onCamera={async () =>
              setVehicleLeft(await pickImageFromCamera("vehicle-left"))
            }
          />
          <UploadLine
            label="Right side photo"
            file={vehicleRight}
            onCamera={async () =>
              setVehicleRight(await pickImageFromCamera("vehicle-right"))
            }
          />
          <UploadLine
            label="Interior photo"
            file={vehicleInterior}
            onCamera={async () =>
              setVehicleInterior(await pickImageFromCamera("vehicle-interior"))
            }
          />
          <UploadLine
            label="License disk photo"
            file={licenseDisk}
            onCamera={async () =>
              setLicenseDisk(await pickImageFromCamera("license-disk"))
            }
          />

          <Pressable
            onPress={submitProvider}
            disabled={saving}
            style={[styles.submitButton, saving && { opacity: 0.6 }]}
          >
            <Text style={styles.submitText}>
              {saving ? "Submitting..." : "Submit for Berries approval"}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: {
    flex: 1,
    backgroundColor: "#f7fbff",
  },
  bgCircle1: {
    position: "absolute",
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(191,219,254,0.25)",
    top: -70,
    right: -80,
  },
  bgCircle2: {
    position: "absolute",
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: "rgba(147,197,253,0.16)",
    bottom: 100,
    left: -80,
  },
  bgCircle3: {
    position: "absolute",
    width: 130,
    height: 130,
    borderRadius: 65,
    backgroundColor: "rgba(191,219,254,0.20)",
    top: 330,
    right: -40,
  },
  container: {
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 42,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 8,
  },
  backArrow: {
    fontSize: 22,
    color: "#1e293b",
    fontWeight: "400",
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
  },
  description: {
    color: "#64748b",
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 18,
  },
  sectionTitle: {
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
    marginTop: 18,
    marginBottom: 8,
  },
  label: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    marginTop: 14,
    marginBottom: 4,
    textTransform: "uppercase",
  },
  optionWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 4,
  },
  optionText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "800",
    paddingVertical: 4,
  },
  optionTextActive: {
    color: "#3556a8",
    fontWeight: "900",
  },
  vehicleGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 6,
  },
  vehicleCard: {
    width: "30.5%",
    minHeight: 74,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    padding: 10,
    justifyContent: "center",
  },
  vehicleCardActive: {
    backgroundColor: "#3556a8",
    borderColor: "#3556a8",
  },
  vehicleTitle: {
    color: "#3556a8",
    fontSize: 15,
    fontWeight: "900",
  },
  vehicleTitleActive: {
    color: "#ffffff",
  },
  vehicleSub: {
    marginTop: 3,
    color: "#64748b",
    fontSize: 10,
    fontWeight: "700",
    lineHeight: 13,
  },
  vehicleSubActive: {
    color: "rgba(255,255,255,0.82)",
  },
  input: {
    minHeight: 44,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.35)",
    color: "#111827",
    fontSize: 14,
    fontWeight: "700",
    paddingVertical: 8,
  },
  submitButton: {
    marginTop: 30,
    alignSelf: "flex-start",
    backgroundColor: "#3556a8",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
  },
  submitText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },
  uploadRow: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  uploadTextWrap: {
    flex: 1,
    paddingRight: 12,
  },
  uploadLabel: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "800",
  },
  uploadStatus: {
    color: "#64748b",
    fontSize: 11,
    marginTop: 2,
  },
  uploadActions: {
    flexDirection: "row",
    gap: 12,
  },
  uploadActionText: {
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "900",
  },
  previewImage: {
    width: "100%",
    height: 180,
    borderRadius: 16,
    marginTop: 8,
    marginBottom: 10,
    backgroundColor: "#e5e7eb",
  },
  line: {
    height: 1,
    backgroundColor: "rgba(148,163,184,0.15)",
    marginVertical: 8,
  },
});