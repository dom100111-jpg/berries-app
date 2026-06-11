// app/company-stack/transport/provider-update-verification.tsx

import { router } from "expo-router";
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
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";
import { SafeAreaView } from "react-native-safe-area-context";
import { decode } from "base64-arraybuffer";
import { supabase } from "../../../src/lib/supabase";

const BUCKET = "transport-verifications";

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

type ProviderProfile = {
  id: string;
  user_id?: string | null;
  driver_verification_id?: string | null;
  provider_type?: ProviderType | null;
  full_name?: string | null;
  phone?: string | null;
  service_area?: string | null;
};

type DriverVerificationRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  selfie_url?: string | null;
  id_document_url?: string | null;
  driver_license_url?: string | null;
  driver_license_expiry?: string | null;
};

type VehicleRow = {
  id: string;
  provider_id: string;
  vehicle_type?: VehicleType | null;
  service_type?: ServiceType | null;
  make?: string | null;
  model?: string | null;
  year?: string | null;
  color?: string | null;
  plate_number?: string | null;
  seats?: number | null;
  vehicle_front_photo_url?: string | null;
  vehicle_back_photo_url?: string | null;
  vehicle_left_photo_url?: string | null;
  vehicle_right_photo_url?: string | null;
  vehicle_interior_photo_url?: string | null;
  license_disk_photo_url?: string | null;
};

type SignedUrlMap = Record<string, string>;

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

function cleanPath(path?: string | null) {
  if (!path) return "";

  let finalPath = String(path).trim();

  if (finalPath.startsWith("http://") || finalPath.startsWith("https://")) {
    const signedMarker = `/storage/v1/object/sign/${BUCKET}/`;
    const publicMarker = `/storage/v1/object/public/${BUCKET}/`;

    if (finalPath.includes(signedMarker)) {
      finalPath = finalPath.split(signedMarker)[1]?.split("?")[0] || "";
    } else if (finalPath.includes(publicMarker)) {
      finalPath = finalPath.split(publicMarker)[1]?.split("?")[0] || "";
    } else {
      return finalPath;
    }
  }

  if (finalPath.startsWith(`${BUCKET}/`)) {
    finalPath = finalPath.replace(`${BUCKET}/`, "");
  }

  return decodeURIComponent(finalPath);
}

async function getSignedUrl(path?: string | null) {
  const finalPath = cleanPath(path);
  if (!finalPath) return "";

  if (finalPath.startsWith("http://") || finalPath.startsWith("https://")) {
    return finalPath;
  }

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(finalPath, 60 * 30);

  if (error) {
    console.log("Signed URL error:", error.message, finalPath);
    return "";
  }

  return data?.signedUrl || "";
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

function ExistingImage({
  title,
  uri,
}: {
  title: string;
  uri?: string;
}) {
  if (!uri) return null;

  return (
    <View style={styles.existingImageBox}>
      <Text style={styles.existingImageTitle}>{title}</Text>
      <Image source={{ uri }} style={styles.existingImage} />
    </View>
  );
}

function UploadLine({
  label,
  file,
  existingUri,
  onCamera,
  onDocument,
}: {
  label: string;
  file: PickedFile | null;
  existingUri?: string;
  onCamera?: () => void;
  onDocument?: () => void;
}) {
  return (
    <View>
      <View style={styles.uploadRow}>
        <View style={styles.uploadTextWrap}>
          <Text style={styles.uploadLabel}>{label}</Text>
          <Text style={styles.uploadStatus}>
            {file ? `✓ New: ${file.name}` : existingUri ? "Current file saved" : "Not added"}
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

      {!file && existingUri ? <ExistingImage title="Current" uri={existingUri} /> : null}

      <View style={styles.line} />
    </View>
  );
}

export default function ProviderUpdateVerificationScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [userId, setUserId] = useState("");
  const [provider, setProvider] = useState<ProviderProfile | null>(null);
  const [verification, setVerification] = useState<DriverVerificationRow | null>(null);
  const [vehicle, setVehicle] = useState<VehicleRow | null>(null);
  const [signedUrls, setSignedUrls] = useState<SignedUrlMap>({});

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

  function imageUrl(path?: string | null) {
    const finalPath = cleanPath(path);
    return signedUrls[finalPath] || "";
  }

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setUserId(user.id);

      const { data: providerRow, error: providerError } = await supabase
        .from("transport_provider_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (providerError) throw providerError;

      if (!providerRow) {
        Alert.alert("No provider profile", "Please register as a provider first.");
        router.replace("/company-stack/transport/provider-register");
        return;
      }

      const safeProvider = providerRow as ProviderProfile;
      setProvider(safeProvider);

      setProviderType((safeProvider.provider_type as ProviderType) || "ride_driver");
      setFullName(safeProvider.full_name || "");
      setPhone(safeProvider.phone || "");
      setServiceArea(safeProvider.service_area || "");

      const { data: verificationRow, error: verificationError } = await supabase
        .from("transport_driver_verifications")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (verificationError) throw verificationError;

      const safeVerification = verificationRow as DriverVerificationRow | null;
      setVerification(safeVerification);

      setLicenseExpiry(safeVerification?.driver_license_expiry || "");

      const { data: vehicleRows, error: vehicleError } = await supabase
        .from("transport_vehicles")
        .select("*")
        .eq("provider_id", safeProvider.id)
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(1);

      if (vehicleError) throw vehicleError;

      const safeVehicle = ((vehicleRows || []) as VehicleRow[])[0] || null;
      setVehicle(safeVehicle);

      if (safeVehicle) {
        setVehicleType((safeVehicle.vehicle_type as VehicleType) || "x");
        setServiceType((safeVehicle.service_type as ServiceType) || "ride");
        setMake(safeVehicle.make || "");
        setModel(safeVehicle.model || "");
        setYear(safeVehicle.year || "");
        setColor(safeVehicle.color || "");
        setPlateNumber(safeVehicle.plate_number || "");
        setSeats(safeVehicle.seats ? String(safeVehicle.seats) : "");
      }

      const paths = [
        safeVerification?.selfie_url || "",
        safeVerification?.id_document_url || "",
        safeVerification?.driver_license_url || "",
        safeVehicle?.vehicle_front_photo_url || "",
        safeVehicle?.vehicle_back_photo_url || "",
        safeVehicle?.vehicle_left_photo_url || "",
        safeVehicle?.vehicle_right_photo_url || "",
        safeVehicle?.vehicle_interior_photo_url || "",
        safeVehicle?.license_disk_photo_url || "",
      ];

      const cleanPaths = Array.from(new Set(paths.map(cleanPath).filter(Boolean)));
      const nextUrls: SignedUrlMap = {};

      await Promise.all(
        cleanPaths.map(async (path) => {
          const url = await getSignedUrl(path);
          if (url) nextUrls[path] = url;
        })
      );

      setSignedUrls(nextUrls);
    } catch (error: any) {
      Alert.alert("Load failed", error?.message || "Could not load update form.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);
    async function uploadIfChanged(
    file: PickedFile | null,
    folder: string,
    existingPath?: string | null
  ) {
    if (!file) return existingPath || null;

    return uploadFile(userId, folder, file);
  }

  async function saveChanges() {
    try {
      if (!provider || !verification || !vehicle) return;

      setSaving(true);

      const selfiePath = await uploadIfChanged(
        selfie,
        "selfie",
        verification.selfie_url
      );

      const idPath = await uploadIfChanged(
        idDocument,
        "id-document",
        verification.id_document_url
      );

      const licensePath = await uploadIfChanged(
        driverLicense,
        "driver-license",
        verification.driver_license_url
      );

      const frontPath = await uploadIfChanged(
        vehicleFront,
        "vehicle-front",
        vehicle.vehicle_front_photo_url
      );

      const backPath = await uploadIfChanged(
        vehicleBack,
        "vehicle-back",
        vehicle.vehicle_back_photo_url
      );

      const leftPath = await uploadIfChanged(
        vehicleLeft,
        "vehicle-left",
        vehicle.vehicle_left_photo_url
      );

      const rightPath = await uploadIfChanged(
        vehicleRight,
        "vehicle-right",
        vehicle.vehicle_right_photo_url
      );

      const interiorPath = await uploadIfChanged(
        vehicleInterior,
        "vehicle-interior",
        vehicle.vehicle_interior_photo_url
      );

      const diskPath = await uploadIfChanged(
        licenseDisk,
        "license-disk",
        vehicle.license_disk_photo_url
      );

      const { error: verificationError } = await supabase
        .from("transport_driver_verifications")
        .update({
          full_name: fullName.trim(),
          phone: phone.trim(),
          selfie_url: selfiePath,
          id_document_url: idPath,
          driver_license_url: licensePath,
          driver_license_expiry: licenseExpiry || null,
          verification_status: "pending",
          updated_at: new Date().toISOString(),
        })
        .eq("id", verification.id);

      if (verificationError) throw verificationError;

      const { error: providerError } = await supabase
        .from("transport_provider_profiles")
        .update({
          provider_type: providerType,
          full_name: fullName.trim(),
          phone: phone.trim(),
          service_area: serviceArea.trim(),
          verification_status: "pending",
          can_receive_jobs: false,
          updated_at: new Date().toISOString(),
        })
        .eq("id", provider.id);

      if (providerError) throw providerError;

      const parsedSeats = Number(seats || "0");

      const { error: vehicleError } = await supabase
        .from("transport_vehicles")
        .update({
          vehicle_type: vehicleType,
          service_type: serviceType,
          make: make.trim() || null,
          model: model.trim() || null,
          year: year.trim() || null,
          color: color.trim() || null,
          plate_number: plateNumber.trim(),
          seats:
            Number.isFinite(parsedSeats) && parsedSeats > 0
              ? parsedSeats
              : null,

          vehicle_front_photo_url: frontPath,
          vehicle_back_photo_url: backPath,
          vehicle_left_photo_url: leftPath,
          vehicle_right_photo_url: rightPath,
          vehicle_interior_photo_url: interiorPath,
          license_disk_photo_url: diskPath,

          vehicle_verification_status: "pending",
          updated_at: new Date().toISOString(),
        })
        .eq("id", vehicle.id);

      if (vehicleError) throw vehicleError;

      Alert.alert(
        "Updated",
        "Your changes were submitted. Berries will review the updated information."
      );

      router.back();
    } catch (error: any) {
      Alert.alert(
        "Update failed",
        error?.message || "Could not update verification."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#3556a8" />
        <Text style={styles.loadingText}>
          Loading verification...
        </Text>
      </SafeAreaView>
    );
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
            <Pressable onPress={() => router.back()}>
              <Text style={styles.backArrow}>‹</Text>
            </Pressable>

            <Text style={styles.headerTitle}>
              Update Verification
            </Text>
          </View>

          <Text style={styles.description}>
            Update your driver information, vehicle
            information, documents and photos.
          </Text>
                    <Text style={styles.sectionTitle}>Provider type</Text>
          <View style={styles.optionWrap}>
            {PROVIDER_TYPES.map((item) => (
              <Pressable key={item.value} onPress={() => setProviderType(item.value)}>
                <Text style={[styles.optionText, providerType === item.value && styles.optionTextActive]}>
                  {providerType === item.value ? "✓ " : ""}
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Full name</Text>
          <TextInput value={fullName} onChangeText={setFullName} style={styles.input} />

          <Text style={styles.label}>Phone number</Text>
          <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" style={styles.input} />

          <Text style={styles.label}>Service area</Text>
          <TextInput value={serviceArea} onChangeText={setServiceArea} style={styles.input} />

          <Text style={styles.sectionTitle}>Driver documents</Text>

          <UploadLine label="Live selfie photo" file={selfie} existingUri={imageUrl(verification?.selfie_url)} onCamera={async () => setSelfie(await pickImageFromCamera("selfie"))} />

          <UploadLine label="ID / Passport" file={idDocument} existingUri={imageUrl(verification?.id_document_url)} onDocument={async () => setIdDocument(await pickDocument("id-document"))} />

          <UploadLine label="Driver's license" file={driverLicense} existingUri={imageUrl(verification?.driver_license_url)} onDocument={async () => setDriverLicense(await pickDocument("driver-license"))} />

          <Text style={styles.label}>Driver's license expiry date</Text>
          <TextInput value={licenseExpiry} onChangeText={setLicenseExpiry} placeholder="YYYY-MM-DD" placeholderTextColor="#94a3b8" style={styles.input} />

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
                style={[styles.vehicleCard, vehicleType === item.value && styles.vehicleCardActive]}
              >
                <Text style={[styles.vehicleTitle, vehicleType === item.value && styles.vehicleTitleActive]}>
                  {item.label}
                </Text>
                <Text style={[styles.vehicleSub, vehicleType === item.value && styles.vehicleSubActive]}>
                  {item.sub}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Service type</Text>
          <View style={styles.optionWrap}>
            {SERVICE_TYPES.map((item) => (
              <Pressable key={item.value} onPress={() => setServiceType(item.value)}>
                <Text style={[styles.optionText, serviceType === item.value && styles.optionTextActive]}>
                  {serviceType === item.value ? "✓ " : ""}
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>Car make</Text>
          <TextInput value={make} onChangeText={setMake} style={styles.input} />

          <Text style={styles.label}>Model</Text>
          <TextInput value={model} onChangeText={setModel} style={styles.input} />

          <Text style={styles.label}>Year</Text>
          <TextInput value={year} onChangeText={setYear} keyboardType="number-pad" style={styles.input} />

          <Text style={styles.label}>Color</Text>
          <TextInput value={color} onChangeText={setColor} style={styles.input} />

          <Text style={styles.label}>Plate number</Text>
          <TextInput value={plateNumber} onChangeText={setPlateNumber} autoCapitalize="characters" style={styles.input} />

          <Text style={styles.label}>Seats</Text>
          <TextInput value={seats} onChangeText={setSeats} keyboardType="number-pad" style={styles.input} />

          <Text style={styles.sectionTitle}>Vehicle photos</Text>

          <UploadLine label="Front photo" file={vehicleFront} existingUri={imageUrl(vehicle?.vehicle_front_photo_url)} onCamera={async () => setVehicleFront(await pickImageFromCamera("vehicle-front"))} />

          <UploadLine label="Back photo" file={vehicleBack} existingUri={imageUrl(vehicle?.vehicle_back_photo_url)} onCamera={async () => setVehicleBack(await pickImageFromCamera("vehicle-back"))} />

          <UploadLine label="Left side photo" file={vehicleLeft} existingUri={imageUrl(vehicle?.vehicle_left_photo_url)} onCamera={async () => setVehicleLeft(await pickImageFromCamera("vehicle-left"))} />

          <UploadLine label="Right side photo" file={vehicleRight} existingUri={imageUrl(vehicle?.vehicle_right_photo_url)} onCamera={async () => setVehicleRight(await pickImageFromCamera("vehicle-right"))} />

          <UploadLine label="Interior photo" file={vehicleInterior} existingUri={imageUrl(vehicle?.vehicle_interior_photo_url)} onCamera={async () => setVehicleInterior(await pickImageFromCamera("vehicle-interior"))} />

          <UploadLine label="License disk photo" file={licenseDisk} existingUri={imageUrl(vehicle?.license_disk_photo_url)} onCamera={async () => setLicenseDisk(await pickImageFromCamera("license-disk"))} />

          <Pressable
            onPress={saveChanges}
            disabled={saving}
            style={[styles.submitButton, saving && { opacity: 0.6 }]}
          >
            <Text style={styles.submitText}>
              {saving ? "Saving..." : "Submit updates"}
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: "#f7fbff" },
  center: {
    flex: 1,
    backgroundColor: "#f7fbff",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "800",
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
  existingImageBox: {
    marginTop: 8,
    marginBottom: 10,
  },
  existingImageTitle: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "900",
    marginBottom: 5,
  },
  existingImage: {
    width: "100%",
    height: 160,
    borderRadius: 16,
    backgroundColor: "#e5e7eb",
  },
  line: {
    height: 1,
    backgroundColor: "rgba(148,163,184,0.15)",
    marginVertical: 8,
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
});