// app/company-stack/berries-services/ride/provider/register.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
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
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../../src/lib/supabase";
import ProviderServiceLocationPicker from "../../../../../src/components/berries-services/ProviderServiceLocationPicker";

const BUCKET = "transport-verifications";
const BLUE = "#0f67ff";

type VehicleType = "x" | "xl" | "xxl" | "comfort" | "pet" | "truck";

type PickedFile = {
  uri: string;
  name: string;
  mimeType: string;
};

const VEHICLE_TYPES: { label: string; value: VehicleType; sub: string }[] = [
  { label: "X", value: "x", sub: "Everyday ride" },
  { label: "XL", value: "xl", sub: "Bigger car" },
  { label: "XXL", value: "xxl", sub: "Large group" },
  { label: "Comfort", value: "comfort", sub: "Premium ride" },
  { label: "Pet", value: "pet", sub: "Pet friendly" },
  { label: "Truck", value: "truck", sub: "Load ride" },
];

function extensionFromName(name: string, fallback = "jpg") {
  return name.split(".").pop()?.toLowerCase() || fallback;
}

function safeFileName(prefix: string, file: PickedFile) {
  return `${prefix}-${Date.now()}.${extensionFromName(file.name)}`;
}

async function pickImage(label: string): Promise<PickedFile | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();

  if (!permission.granted) {
    Alert.alert("Permission needed", "Please allow camera access.");
    return null;
  }

  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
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
  const path = `${userId}/${folder}/${safeFileName(folder, file)}`;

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
  onUpload,
}: {
  label: string;
  file: PickedFile | null;
  onCamera?: () => void;
  onUpload?: () => void;
}) {
  return (
    <View style={styles.uploadBox}>
      <View style={styles.uploadTop}>
        <View style={styles.uploadIcon}>
          <MaterialCommunityIcons
            name={file ? "check-circle-outline" : "file-upload-outline"}
            size={17}
            color={BLUE}
          />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.uploadLabel}>{label}</Text>
          <Text style={styles.uploadStatus} numberOfLines={1}>
            {file ? file.name : "Required"}
          </Text>
        </View>

        <View style={styles.uploadActions}>
          {onCamera ? (
            <Pressable onPress={onCamera} style={styles.miniBtn}>
              <Text style={styles.miniBtnText}>Camera</Text>
            </Pressable>
          ) : null}

          {onUpload ? (
            <Pressable onPress={onUpload} style={styles.miniBtn}>
              <Text style={styles.miniBtnText}>Upload</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {file?.mimeType.startsWith("image/") ? (
        <Image source={{ uri: file.uri }} style={styles.previewImage} />
      ) : null}
    </View>
  );
}

export default function RideProviderRegister() {
  const [vehicleType, setVehicleType] = useState<VehicleType>("x");

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [providerCity, setProviderCity] = useState("");
  const [providerCountry, setProviderCountry] = useState("");
  const [providerCountryName, setProviderCountryName] = useState("");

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

      if (!providerCountry.trim() || !providerCity.trim()) {
        Alert.alert("Service location needed", "Choose the country and city where you want to drive.");
        return;
      }

      if (!plateNumber.trim()) {
        Alert.alert("Plate needed", "Please enter your vehicle plate number.");
        return;
      }

      if (!selfie || !idDocument || !driverLicense) {
        Alert.alert("Documents needed", "Please add selfie, ID/passport and driver license.");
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
        Alert.alert("Vehicle photos needed", "Please add all vehicle photos.");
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
      const licensePath = await uploadFile(user.id, "driver-license", driverLicense);

      const frontPath = await uploadFile(user.id, "vehicle-front", vehicleFront);
      const backPath = await uploadFile(user.id, "vehicle-back", vehicleBack);
      const leftPath = await uploadFile(user.id, "vehicle-left", vehicleLeft);
      const rightPath = await uploadFile(user.id, "vehicle-right", vehicleRight);
      const interiorPath = await uploadFile(user.id, "vehicle-interior", vehicleInterior);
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
            updated_at: new Date().toISOString(),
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
            provider_type: "ride_driver",
            full_name: fullName.trim(),
            display_name: fullName.trim(),
            profile_name: fullName.trim(),
            phone: phone.trim(),
            email: user.email || null,
            service_area: providerCity.trim(),
            city: providerCity.trim(),
            country_code: providerCountry.trim(),
            is_available: false,
            verification_status: "pending",
            can_receive_jobs: false,
            status: "pending",
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" }
        )
        .select("id")
        .single();

      if (profileError) throw profileError;

      const { error: registrationError } = await supabase.from("berries_provider_registrations").upsert(
        {
          user_id: user.id,
          service_type: "ride",
          full_name: fullName.trim(),
          phone: phone.trim(),
          email: user.email || null,
          service_area: providerCity.trim(),
          city: providerCity.trim(),
          country_code: providerCountry.trim(),
          service_radius_km: null,
          verification_status: "pending",
        },
        { onConflict: "user_id,service_type" },
      );

      if (registrationError) throw registrationError;

      const parsedSeats = Number(seats || "0");

      const { error: vehicleError } = await supabase.from("transport_vehicles").insert({
        provider_id: profile.id,
        vehicle_type: vehicleType,
        service_type: "ride",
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
        is_active: false,
        created_at: new Date().toISOString(),
      });

      if (vehicleError) throw vehicleError;

      Alert.alert(
        "Submitted",
        "Your ride driver profile was submitted. Admin approval is required before going online."
      );

      router.replace("/company-stack/berries-services/ride/provider/dashboard");
    } catch (error: any) {
      Alert.alert("Registration failed", error?.message || "Could not submit driver registration.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <MaterialCommunityIcons name="chevron-left" size={22} color="#111827" />
          </Pressable>

          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Ride Driver Register</Text>
            <Text style={styles.headerSub}>Create driver profile for Ride only</Text>
          </View>

          <MaterialCommunityIcons name="car-connected" size={20} color={BLUE} />
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.notice}>
            <MaterialCommunityIcons name="information-outline" size={17} color={BLUE} />
            <Text style={styles.noticeText}>
              This registration is only for Ride drivers. Towing, delivery and other services will
              have their own provider registration pages.
            </Text>
          </View>

          <Text style={styles.sectionTitle}>Driver Details</Text>

          <Input label="Full name" value={fullName} onChangeText={setFullName} placeholder="Name on documents" />
          <Input label="Phone number" value={phone} onChangeText={setPhone} placeholder="Driver phone" keyboardType="phone-pad" />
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

          <Text style={styles.sectionTitle}>Driver Verification</Text>

          <UploadLine label="Live selfie photo" file={selfie} onCamera={async () => setSelfie(await pickImage("selfie"))} />
          <UploadLine label="ID / Passport" file={idDocument} onUpload={async () => setIdDocument(await pickDocument("id-document"))} />
          <UploadLine label="Driver license" file={driverLicense} onUpload={async () => setDriverLicense(await pickDocument("driver-license"))} />

          <Input
            label="License expiry"
            value={licenseExpiry}
            onChangeText={setLicenseExpiry}
            placeholder="YYYY-MM-DD"
          />

          <Text style={styles.sectionTitle}>Ride Vehicle</Text>

          <Text style={styles.label}>Vehicle category</Text>
          <View style={styles.vehicleGrid}>
            {VEHICLE_TYPES.map((item) => {
              const active = vehicleType === item.value;

              return (
                <Pressable
                  key={item.value}
                  style={[styles.vehicleCard, active && styles.vehicleCardActive]}
                  onPress={() => setVehicleType(item.value)}
                >
                  <MaterialCommunityIcons
                    name="car-outline"
                    size={17}
                    color={active ? "#ffffff" : BLUE}
                  />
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

          <Input label="Car make" value={make} onChangeText={setMake} placeholder="Toyota, Ford, BMW" />
          <Input label="Model" value={model} onChangeText={setModel} placeholder="Corolla, Hilux" />
          <Input label="Year" value={year} onChangeText={setYear} placeholder="2020" keyboardType="number-pad" />
          <Input label="Color" value={color} onChangeText={setColor} placeholder="White, black, silver" />
          <Input label="Plate number" value={plateNumber} onChangeText={setPlateNumber} placeholder="Vehicle plate" autoCapitalize="characters" />
          <Input label="Seats" value={seats} onChangeText={setSeats} placeholder="Passenger seats" keyboardType="number-pad" />

          <Text style={styles.sectionTitle}>Vehicle Photos</Text>

          <UploadLine label="Front photo" file={vehicleFront} onCamera={async () => setVehicleFront(await pickImage("vehicle-front"))} />
          <UploadLine label="Back photo" file={vehicleBack} onCamera={async () => setVehicleBack(await pickImage("vehicle-back"))} />
          <UploadLine label="Left side photo" file={vehicleLeft} onCamera={async () => setVehicleLeft(await pickImage("vehicle-left"))} />
          <UploadLine label="Right side photo" file={vehicleRight} onCamera={async () => setVehicleRight(await pickImage("vehicle-right"))} />
          <UploadLine label="Interior photo" file={vehicleInterior} onCamera={async () => setVehicleInterior(await pickImage("vehicle-interior"))} />
          <UploadLine label="License disk photo" file={licenseDisk} onCamera={async () => setLicenseDisk(await pickImage("license-disk"))} />

          <Pressable
            onPress={submitProvider}
            disabled={saving}
            style={[styles.submitBtn, saving && { opacity: 0.6 }]}
          >
            <MaterialCommunityIcons name="send-check-outline" size={17} color="#ffffff" />
            <Text style={styles.submitText}>
              {saving ? "Submitting..." : "Submit for approval"}
            </Text>
          </Pressable>

          <View style={{ height: 28 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Input(props: React.ComponentProps<typeof TextInput> & { label: string }) {
  const { label, ...rest } = props;

  return (
    <View style={styles.inputBox}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...rest}
        placeholderTextColor="#94a3b8"
        style={styles.input}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  header: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5efff",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 15, fontWeight: "900", color: "#111827" },
  headerSub: { marginTop: 1, fontSize: 10, fontWeight: "700", color: "#64748b" },
  content: { padding: 12 },
  notice: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#dbeafe",
    padding: 12,
    flexDirection: "row",
    gap: 8,
  },
  noticeText: { flex: 1, fontSize: 10, lineHeight: 15, fontWeight: "700", color: "#64748b" },
  sectionTitle: {
    marginTop: 14,
    marginBottom: 8,
    fontSize: 13,
    fontWeight: "900",
    color: "#111827",
  },
  inputBox: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#dbeafe",
    paddingHorizontal: 11,
    paddingVertical: 9,
    marginBottom: 8,
  },
  label: {
    fontSize: 9,
    fontWeight: "900",
    color: "#64748b",
    marginBottom: 5,
    textTransform: "uppercase",
  },
  input: {
    minHeight: 28,
    fontSize: 12,
    fontWeight: "800",
    color: "#111827",
    padding: 0,
  },
  vehicleGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 8,
  },
  vehicleCard: {
    width: "31.7%",
    minHeight: 84,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dbeafe",
    padding: 9,
  },
  vehicleCardActive: {
    backgroundColor: BLUE,
    borderColor: BLUE,
  },
  vehicleTitle: {
    marginTop: 5,
    fontSize: 12,
    fontWeight: "900",
    color: "#111827",
  },
  vehicleTitleActive: { color: "#ffffff" },
  vehicleSub: {
    marginTop: 2,
    fontSize: 8.5,
    lineHeight: 12,
    fontWeight: "700",
    color: "#64748b",
  },
  vehicleSubActive: { color: "#dbeafe" },
  uploadBox: {
    backgroundColor: "#ffffff",
    borderRadius: 15,
    borderWidth: 1,
    borderColor: "#dbeafe",
    padding: 10,
    marginBottom: 8,
  },
  uploadTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  uploadIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  uploadLabel: { fontSize: 11, fontWeight: "900", color: "#111827" },
  uploadStatus: { marginTop: 2, fontSize: 9, fontWeight: "700", color: "#64748b" },
  uploadActions: { flexDirection: "row", gap: 6 },
  miniBtn: {
    backgroundColor: "#eff6ff",
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  miniBtnText: { fontSize: 9, fontWeight: "900", color: BLUE },
  previewImage: {
    marginTop: 9,
    width: "100%",
    height: 145,
    borderRadius: 14,
    backgroundColor: "#eef2f7",
  },
  submitBtn: {
    marginTop: 16,
    backgroundColor: BLUE,
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  submitText: { fontSize: 11, fontWeight: "900", color: "#ffffff" },
});
