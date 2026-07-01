// app/company-stack/berries-services/ride/provider/verification.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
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

import { supabase } from "../../../../../src/lib/supabase";

const BUCKET = "transport-verifications";
const BLUE = "#0f67ff";
const BG = "#f7fbff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";

type ProviderType = "ride_driver";
type VehicleType = "x" | "xl" | "xxl" | "comfort" | "pet" | "truck";
type ServiceType = "ride";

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
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_area?: string | null;
  verification_status?: string | null;
  can_receive_jobs?: boolean | null;
};

type DriverVerificationRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  phone?: string | null;
  selfie_url?: string | null;
  id_document_url?: string | null;
  driver_license_url?: string | null;
  driver_license_expiry?: string | null;
  verification_status?: string | null;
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
  is_active?: boolean | null;
  vehicle_verification_status?: string | null;
  vehicle_front_photo_url?: string | null;
  vehicle_back_photo_url?: string | null;
  vehicle_left_photo_url?: string | null;
  vehicle_right_photo_url?: string | null;
  vehicle_interior_photo_url?: string | null;
  license_disk_photo_url?: string | null;
};

type SignedUrlMap = Record<string, string>;

const VEHICLE_TYPES: { label: string; value: VehicleType; sub: string }[] = [
  { label: "X", value: "x", sub: "Everyday" },
  { label: "XL", value: "xl", sub: "Bigger car" },
  { label: "XXL", value: "xxl", sub: "Large group" },
  { label: "Comfort", value: "comfort", sub: "Comfort" },
  { label: "Pet", value: "pet", sub: "Pet friendly" },
  { label: "Truck", value: "truck", sub: "Load" },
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

  if (error) return "";
  return data?.signedUrl || "";
}
async function uploadFile(
  userId: string,
  folder: string,
  file: PickedFile
) {
  const fileName = safeFileName(folder, file);
  const path = `${userId}/${folder}/${fileName}`;

  const base64 = await FileSystem.readAsStringAsync(file.uri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  const arrayBuffer = decode(base64);

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, arrayBuffer, {
      contentType: file.mimeType || "image/jpeg",
      upsert: true,
    });

  if (error) throw error;

  return path;
}

async function pickImageFromCamera(
  label: string
): Promise<PickedFile | null> {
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

async function pickDocument(
  label: string
): Promise<PickedFile | null> {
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

      <Image
        source={{ uri }}
        style={styles.existingImage}
      />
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
          <Text style={styles.uploadLabel}>
            {label}
          </Text>

          <Text style={styles.uploadStatus}>
            {file
              ? `✓ New file selected`
              : existingUri
              ? "Current file saved"
              : "Missing"}
          </Text>
        </View>

        <View style={styles.uploadActions}>
          {onCamera ? (
            <Pressable onPress={onCamera}>
              <Text style={styles.uploadActionText}>
                Camera
              </Text>
            </Pressable>
          ) : null}

          {onDocument ? (
            <Pressable onPress={onDocument}>
              <Text style={styles.uploadActionText}>
                Upload
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {file?.mimeType.startsWith("image/") ? (
        <Image
          source={{ uri: file.uri }}
          style={styles.previewImage}
        />
      ) : null}

      {!file && existingUri ? (
        <ExistingImage
          title="Current File"
          uri={existingUri}
        />
      ) : null}

      <View style={styles.line} />
    </View>
  );
}

export default function ProviderVerificationScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [userId, setUserId] = useState("");

  const [provider, setProvider] =
    useState<ProviderProfile | null>(null);

  const [verification, setVerification] =
    useState<DriverVerificationRow | null>(null);

  const [vehicle, setVehicle] =
    useState<VehicleRow | null>(null);

  const [signedUrls, setSignedUrls] =
    useState<SignedUrlMap>({});

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [serviceArea, setServiceArea] = useState("");

  const [vehicleType, setVehicleType] =
    useState<VehicleType>("x");

  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [color, setColor] = useState("");
  const [plateNumber, setPlateNumber] = useState("");
  const [seats, setSeats] = useState("");
  const [licenseExpiry, setLicenseExpiry] =
    useState("");

  const [selfie, setSelfie] =
    useState<PickedFile | null>(null);

  const [idDocument, setIdDocument] =
    useState<PickedFile | null>(null);

  const [driverLicense, setDriverLicense] =
    useState<PickedFile | null>(null);

  const [vehicleFront, setVehicleFront] =
    useState<PickedFile | null>(null);

  const [vehicleBack, setVehicleBack] =
    useState<PickedFile | null>(null);

  const [vehicleLeft, setVehicleLeft] =
    useState<PickedFile | null>(null);

  const [vehicleRight, setVehicleRight] =
    useState<PickedFile | null>(null);

  const [vehicleInterior, setVehicleInterior] =
    useState<PickedFile | null>(null);

  const [licenseDisk, setLicenseDisk] =
    useState<PickedFile | null>(null);

  function imageUrl(path?: string | null) {
    const finalPath = cleanPath(path);
    return signedUrls[finalPath] || "";
  }
    const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.replace("/auth/login" as any);
        return;
      }

      setUserId(user.id);

      const { data: providerRow, error: providerError } =
        await supabase
          .from("transport_provider_profiles")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle();

      if (providerError) throw providerError;

      if (!providerRow) {
        Alert.alert(
          "No driver profile",
          "Please register as a Ride driver first."
        );

        router.replace(
          "/company-stack/berries-services/ride/provider/register" as any
        );

        return;
      }

      const safeProvider = providerRow as ProviderProfile;

      setProvider(safeProvider);
      setFullName(safeProvider.full_name || "");
      setPhone(safeProvider.phone || "");
      setServiceArea(safeProvider.service_area || "");

      const { data: verificationRow, error: verificationError } =
        await supabase
          .from("transport_driver_verifications")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle();

      if (verificationError) throw verificationError;

      const safeVerification =
        verificationRow as DriverVerificationRow | null;

      setVerification(safeVerification);
      setLicenseExpiry(
        safeVerification?.driver_license_expiry || ""
      );

      const { data: vehicleRows, error: vehicleError } =
        await supabase
          .from("transport_vehicles")
          .select("*")
          .eq("provider_id", safeProvider.id)
          .eq("is_active", true)
          .order("created_at", { ascending: false })
          .limit(1);

      if (vehicleError) throw vehicleError;

      const safeVehicle =
        ((vehicleRows || []) as VehicleRow[])[0] || null;

      setVehicle(safeVehicle);

      if (safeVehicle) {
        setVehicleType(safeVehicle.vehicle_type || "x");
        setMake(safeVehicle.make || "");
        setModel(safeVehicle.model || "");
        setYear(safeVehicle.year || "");
        setColor(safeVehicle.color || "");
        setPlateNumber(safeVehicle.plate_number || "");
        setSeats(
          safeVehicle.seats ? String(safeVehicle.seats) : ""
        );
      }

      const paths = [
        safeVerification?.selfie_url,
        safeVerification?.id_document_url,
        safeVerification?.driver_license_url,
        safeVehicle?.vehicle_front_photo_url,
        safeVehicle?.vehicle_back_photo_url,
        safeVehicle?.vehicle_left_photo_url,
        safeVehicle?.vehicle_right_photo_url,
        safeVehicle?.vehicle_interior_photo_url,
        safeVehicle?.license_disk_photo_url,
      ]
        .map(cleanPath)
        .filter(Boolean);

      const uniquePaths = Array.from(new Set(paths));
      const nextUrls: SignedUrlMap = {};

      await Promise.all(
        uniquePaths.map(async (path) => {
          const url = await getSignedUrl(path);
          if (url) nextUrls[path] = url;
        })
      );

      setSignedUrls(nextUrls);
    } catch (error: any) {
      Alert.alert(
        "Load failed",
        error?.message || "Could not load verification."
      );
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
      if (!provider) return;

      if (!fullName.trim()) {
        Alert.alert("Name needed", "Please enter your full name.");
        return;
      }

      if (!phone.trim()) {
        Alert.alert("Phone needed", "Please enter your phone number.");
        return;
      }

      if (!serviceArea.trim()) {
        Alert.alert("Service area needed", "Please enter your service area.");
        return;
      }

      setSaving(true);

      const selfiePath = await uploadIfChanged(
        selfie,
        "selfie",
        verification?.selfie_url
      );

      const idPath = await uploadIfChanged(
        idDocument,
        "id-document",
        verification?.id_document_url
      );

      const licensePath = await uploadIfChanged(
        driverLicense,
        "driver-license",
        verification?.driver_license_url
      );

      const frontPath = await uploadIfChanged(
        vehicleFront,
        "vehicle-front",
        vehicle?.vehicle_front_photo_url
      );

      const backPath = await uploadIfChanged(
        vehicleBack,
        "vehicle-back",
        vehicle?.vehicle_back_photo_url
      );

      const leftPath = await uploadIfChanged(
        vehicleLeft,
        "vehicle-left",
        vehicle?.vehicle_left_photo_url
      );

      const rightPath = await uploadIfChanged(
        vehicleRight,
        "vehicle-right",
        vehicle?.vehicle_right_photo_url
      );

      const interiorPath = await uploadIfChanged(
        vehicleInterior,
        "vehicle-interior",
        vehicle?.vehicle_interior_photo_url
      );

      const diskPath = await uploadIfChanged(
        licenseDisk,
        "license-disk",
        vehicle?.license_disk_photo_url
      );
            const { data: verificationRow, error: verificationError } =
        await supabase
          .from("transport_driver_verifications")
          .upsert(
            {
              user_id: userId,
              full_name: fullName.trim(),
              phone: phone.trim(),
              selfie_url: selfiePath,
              id_document_url: idPath,
              driver_license_url: licensePath,
              driver_license_expiry:
                licenseExpiry.trim() || null,
              verification_status: "pending",
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id" }
          )
          .select("id")
          .single();

      if (verificationError) throw verificationError;

      const { error: providerError } = await supabase
        .from("transport_provider_profiles")
        .update({
          driver_verification_id: verificationRow.id,
          provider_type: "ride_driver",
          full_name: fullName.trim(),
          display_name: fullName.trim(),
          phone: phone.trim(),
          service_area: serviceArea.trim(),
          verification_status: "pending",
          can_receive_jobs: false,
          updated_at: new Date().toISOString(),
        })
        .eq("id", provider.id);

      if (providerError) throw providerError;

      const parsedSeats = Number(seats || "0");

      if (vehicle?.id) {
        const { error: vehicleError } = await supabase
          .from("transport_vehicles")
          .update({
            vehicle_type: vehicleType,
            service_type: "ride",
            make: make.trim() || null,
            model: model.trim() || null,
            year: year.trim() || null,
            color: color.trim() || null,
            plate_number: plateNumber.trim() || null,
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
      }

      Alert.alert(
        "Submitted",
        "Your updated verification was sent to Ride Admin."
      );

      router.replace(
        "/company-stack/berries-services/ride/provider/dashboard" as any
      );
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
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>
          Loading verification...
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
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
            <Pressable
              style={styles.backBtn}
              onPress={() => router.back()}
            >
              <MaterialCommunityIcons
                name="chevron-left"
                size={22}
                color={TEXT}
              />
            </Pressable>

            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>
                Driver Verification
              </Text>
              <Text style={styles.headerSub}>
                Update driver documents
              </Text>
            </View>

            <MaterialCommunityIcons
              name="file-document-edit-outline"
              size={20}
              color={BLUE}
            />
          </View>

          <View style={styles.notice}>
            <MaterialCommunityIcons
              name="information-outline"
              size={17}
              color={BLUE}
            />
            <Text style={styles.noticeText}>
              This page only sends updated documents to admin.
              Admin still approves or rejects from the admin side.
            </Text>
          </View>

          <Text style={styles.sectionTitle}>Driver Details</Text>

          <Text style={styles.label}>Full name</Text>
          <TextInput
            value={fullName}
            onChangeText={setFullName}
            placeholder="Name on documents"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Text style={styles.label}>Phone number</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="Phone number"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Text style={styles.label}>Service area</Text>
          <TextInput
            value={serviceArea}
            onChangeText={setServiceArea}
            placeholder="City or area"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />
                    <Text style={styles.sectionTitle}>Driver Documents</Text>

          <UploadLine
            label="Live selfie photo"
            file={selfie}
            existingUri={imageUrl(verification?.selfie_url)}
            onCamera={async () =>
              setSelfie(await pickImageFromCamera("selfie"))
            }
          />

          <UploadLine
            label="ID / Passport"
            file={idDocument}
            existingUri={imageUrl(verification?.id_document_url)}
            onDocument={async () =>
              setIdDocument(await pickDocument("id-document"))
            }
          />

          <UploadLine
            label="Driver license"
            file={driverLicense}
            existingUri={imageUrl(verification?.driver_license_url)}
            onDocument={async () =>
              setDriverLicense(await pickDocument("driver-license"))
            }
          />

          <Text style={styles.label}>License expiry</Text>
          <TextInput
            value={licenseExpiry}
            onChangeText={setLicenseExpiry}
            placeholder="YYYY-MM-DD"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <Text style={styles.sectionTitle}>Vehicle</Text>

          <View style={styles.vehicleGrid}>
            {VEHICLE_TYPES.map((item) => (
              <Pressable
                key={item.value}
                onPress={() => setVehicleType(item.value)}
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

          <Text style={styles.sectionTitle}>Vehicle Photos</Text>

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
  safeArea: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 8, fontSize: 11, fontWeight: "800", color: MUTED },
  container: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 42 },
  header: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 10 },
  backBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 15, fontWeight: "900", color: TEXT },
  headerSub: { marginTop: 1, fontSize: 10, fontWeight: "700", color: MUTED },
  notice: { backgroundColor: "#ffffff", borderWidth: 1, borderColor: BORDER, borderRadius: 16, padding: 11, flexDirection: "row", gap: 8 },
  noticeText: { flex: 1, fontSize: 10, lineHeight: 15, fontWeight: "700", color: MUTED },
  sectionTitle: { marginTop: 18, marginBottom: 8, fontSize: 12, fontWeight: "900", color: BLUE, textTransform: "uppercase" },
  label: { marginTop: 12, marginBottom: 4, fontSize: 9, fontWeight: "900", color: MUTED, textTransform: "uppercase" },
  input: { minHeight: 42, borderBottomWidth: 1, borderBottomColor: "#dbeafe", color: TEXT, fontSize: 13, fontWeight: "800", paddingVertical: 8 },
  vehicleGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  vehicleCard: { width: "31.5%", minHeight: 66, borderRadius: 16, backgroundColor: "#ffffff", borderWidth: 1, borderColor: BORDER, padding: 9, justifyContent: "center" },
  vehicleCardActive: { backgroundColor: BLUE, borderColor: BLUE },
  vehicleTitle: { fontSize: 13, fontWeight: "900", color: TEXT },
  vehicleTitleActive: { color: "#ffffff" },
  vehicleSub: { marginTop: 2, fontSize: 8.5, fontWeight: "700", color: MUTED },
  vehicleSubActive: { color: "#dbeafe" },
  uploadRow: { minHeight: 50, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  uploadTextWrap: { flex: 1, paddingRight: 12 },
  uploadLabel: { fontSize: 12, fontWeight: "900", color: TEXT },
  uploadStatus: { marginTop: 2, fontSize: 10, fontWeight: "700", color: MUTED },
  uploadActions: { flexDirection: "row", gap: 12 },
  uploadActionText: { fontSize: 11, fontWeight: "900", color: BLUE },
  previewImage: { width: "100%", height: 160, borderRadius: 16, marginTop: 8, backgroundColor: "#e5e7eb" },
  existingImageBox: { marginTop: 8 },
  existingImageTitle: { fontSize: 10, fontWeight: "900", color: MUTED, marginBottom: 5 },
  existingImage: { width: "100%", height: 150, borderRadius: 16, backgroundColor: "#e5e7eb" },
  line: { height: 1, backgroundColor: "#eef4ff", marginVertical: 8 },
  submitButton: { marginTop: 22, backgroundColor: BLUE, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12, alignSelf: "flex-start" },
  submitText: { color: "#ffffff", fontSize: 12, fontWeight: "900" },
});