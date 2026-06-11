import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const BUCKET = "transport-verifications";

type DriverVerificationRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  phone?: string | null;
  id_document_url?: string | null;
  driver_license_url?: string | null;
  driver_license_expiry?: string | null;
  selfie_url?: string | null;
  verification_status?: string | null;
  admin_note?: string | null;
  created_at?: string | null;
};

type ProviderRow = {
  id: string;
  user_id: string;
  provider_type?: string | null;
  full_name?: string | null;
  phone?: string | null;
  service_area?: string | null;
  verification_status?: string | null;
  can_receive_jobs?: boolean | null;
  is_available?: boolean | null;
};

type VehicleRow = {
  id: string;
  provider_id: string;
  vehicle_type?: string | null;
  service_type?: string | null;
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
  vehicle_verification_status?: string | null;
  admin_note?: string | null;
};

type SignedUrlMap = Record<string, string>;

function cleanPath(path?: string | null) {
  if (!path) return "";

  let finalPath = String(path).trim();

  if (finalPath.startsWith("http://") || finalPath.startsWith("https://")) {
    const marker = `/storage/v1/object/sign/${BUCKET}/`;
    const markerPublic = `/storage/v1/object/public/${BUCKET}/`;

    if (finalPath.includes(marker)) {
      finalPath = finalPath.split(marker)[1]?.split("?")[0] || "";
    } else if (finalPath.includes(markerPublic)) {
      finalPath = finalPath.split(markerPublic)[1]?.split("?")[0] || "";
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

function formatDate(value?: string | null) {
  if (!value) return "Not added";

  const d = new Date(value);

  if (Number.isNaN(d.getTime())) return "Not added";

  return d.toLocaleString([], {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusColor(status?: string | null) {
  if (status === "approved") return "#166534";
  if (status === "rejected" || status === "suspended") return "#991b1b";
  return "#92400e";
}

function statusBg(status?: string | null) {
  if (status === "approved") return "rgba(220,252,231,0.82)";
  if (status === "rejected" || status === "suspended") {
    return "rgba(254,226,226,0.86)";
  }
  return "rgba(254,243,199,0.86)";
}

function getInitials(name?: string | null) {
  if (!name) return "D";
  return name.trim().slice(0, 1).toUpperCase();
}
export default function ProviderVerificationScreen() {
  const [loading, setLoading] = useState(true);

  const [provider, setProvider] =
    useState<ProviderRow | null>(null);

  const [verification, setVerification] =
    useState<DriverVerificationRow | null>(null);

  const [vehicles, setVehicles] =
    useState<VehicleRow[]>([]);

  const [signedUrls, setSignedUrls] =
    useState<SignedUrlMap>({});

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const {
        data: authData,
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const {
        data: providerRow,
        error: providerError,
      } = await supabase
        .from("transport_provider_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (providerError) throw providerError;

      setProvider(providerRow as ProviderRow | null);

      const {
        data: verificationRow,
        error: verificationError,
      } = await supabase
        .from("transport_driver_verifications")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (verificationError) throw verificationError;

      const verificationData =
        verificationRow as DriverVerificationRow | null;

      setVerification(verificationData);

      if (providerRow?.id) {
        const {
          data: vehicleRows,
          error: vehicleError,
        } = await supabase
          .from("transport_vehicles")
          .select("*")
          .eq("provider_id", providerRow.id)
          .order("created_at", {
            ascending: false,
          });

        if (vehicleError) throw vehicleError;

        setVehicles(
          (vehicleRows || []) as VehicleRow[]
        );
      }

      const urls: SignedUrlMap = {};

      if (verificationData?.selfie_url) {
        urls.selfie = await getSignedUrl(
          verificationData.selfie_url
        );
      }

      if (verificationData?.id_document_url) {
        urls.id = await getSignedUrl(
          verificationData.id_document_url
        );
      }

      if (verificationData?.driver_license_url) {
        urls.license = await getSignedUrl(
          verificationData.driver_license_url
        );
      }

      setSignedUrls(urls);
    } catch (error: any) {
      Alert.alert(
        "Error",
        error?.message ||
          "Could not load verification."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function renderImage(
    title: string,
    uri?: string
  ) {
    return (
      <View style={styles.photoCard}>
        <Text style={styles.photoLabel}>
          {title}
        </Text>

        {uri ? (
          <Image
            source={{ uri }}
            style={styles.photo}
          />
        ) : (
          <View style={styles.emptyPhoto}>
            <Text style={styles.emptyPhotoText}>
              Not uploaded
            </Text>
          </View>
        )}
      </View>
    );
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

  if (!provider) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Pressable
            onPress={() => router.back()}
          >
            <Text style={styles.backArrow}>
              ‹
            </Text>
          </Pressable>

          <Text style={styles.headerTitle}>
            Driver Verification
          </Text>

          <Text style={styles.description}>
            You are not registered as a
            transport provider yet.
          </Text>

          <Pressable
            style={styles.submitButton}
            onPress={() =>
              router.replace(
                "/company-stack/transport/provider-register"
              )
            }
          >
            <Text style={styles.submitText}>
              Register now
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }
    const providerStatus =
    provider.verification_status || "pending";

  const verified =
    provider.verification_status === "approved" &&
    provider.can_receive_jobs === true;

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircle1} />
      <View style={styles.bgCircle2} />
      <View style={styles.bgCircle3} />

      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()}>
            <Text style={styles.backArrow}>‹</Text>
          </Pressable>

          <Text style={styles.headerTitle}>
            Driver Verification
          </Text>
        </View>

        <View style={styles.profileRow}>
          {signedUrls.selfie ? (
            <Image
              source={{ uri: signedUrls.selfie }}
              style={styles.profileImage}
            />
          ) : (
            <View style={styles.profileFallback}>
              <Text style={styles.profileFallbackText}>
                {getInitials(provider.full_name)}
              </Text>
            </View>
          )}

          <View style={styles.profileTextBox}>
            <Text style={styles.nameText}>
              {provider.full_name || "Driver"}
            </Text>
            <Text style={styles.subText}>
              {provider.provider_type || "Transport provider"}
            </Text>
            <Text style={styles.subText}>
              {provider.phone || "No phone"}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.statusBox,
            { backgroundColor: statusBg(providerStatus) },
          ]}
        >
          <Text
            style={[
              styles.statusTitle,
              { color: statusColor(providerStatus) },
            ]}
          >
            {(providerStatus || "pending").toUpperCase()}
          </Text>

          <Text style={styles.statusSub}>
            {verified
              ? "Your driver account is approved. You can receive transport jobs."
              : "Your documents are waiting for Berries admin approval."}
          </Text>

          {!!verification?.admin_note ? (
            <Text style={styles.adminNote}>
              Admin note: {verification.admin_note}
            </Text>
          ) : null}
        </View>

        <Text style={styles.sectionTitle}>
          Driver documents
        </Text>

        <View style={styles.photoGrid}>
          {renderImage("Selfie", signedUrls.selfie)}
          {renderImage("ID / Passport", signedUrls.id)}
          {renderImage("Driver license", signedUrls.license)}
        </View>

        <Text style={styles.infoText}>
          License expiry:{" "}
          {verification?.driver_license_expiry || "Not added"}
        </Text>

        <Text style={styles.infoText}>
          Submitted: {formatDate(verification?.created_at)}
        </Text>

        <View style={styles.line} />

        <Text style={styles.sectionTitle}>
          Vehicles submitted
        </Text>

        {vehicles.length === 0 ? (
          <Text style={styles.emptyText}>
            No vehicle found. Please register your vehicle again.
          </Text>
        ) : (
          vehicles.map((vehicle) => (
            <View key={vehicle.id} style={styles.vehicleBox}>
              <Text style={styles.vehicleTitle}>
                {vehicle.make || "Vehicle"} {vehicle.model || ""}
              </Text>

              <Text style={styles.subText}>
                {vehicle.vehicle_type || "vehicle"} •{" "}
                {vehicle.service_type || "service"}
                {vehicle.plate_number
                  ? ` • ${vehicle.plate_number}`
                  : ""}
              </Text>

              <Text style={styles.subText}>
                Vehicle approval:{" "}
                {vehicle.vehicle_verification_status || "pending"}
              </Text>

              <Text style={styles.subText}>
                Seats: {vehicle.seats ?? "Not added"}
              </Text>
            </View>
          ))
        )}

        <Pressable
          style={styles.submitButton}
          onPress={() =>
            router.push("/company-stack/transport/provider-register")
          }
        >
          <Text style={styles.submitText}>
            Update / resubmit documents
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7fbff",
  },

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
    marginBottom: 14,
  },

  backArrow: {
    fontSize: 24,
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
    marginTop: 8,
    marginBottom: 18,
  },

  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },

  profileImage: {
    width: 72,
    height: 72,
    borderRadius: 36,
    marginRight: 12,
    backgroundColor: "#dbeafe",
  },

  profileFallback: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 12,
  },

  profileFallbackText: {
    color: "#3556a8",
    fontSize: 22,
    fontWeight: "900",
  },

  profileTextBox: {
    flex: 1,
  },

  nameText: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
  },

  subText: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 3,
    lineHeight: 16,
  },

  statusBox: {
    borderRadius: 18,
    padding: 14,
    marginBottom: 16,
  },

  statusTitle: {
    fontSize: 13,
    fontWeight: "900",
  },

  statusSub: {
    marginTop: 5,
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    lineHeight: 17,
  },

  adminNote: {
    marginTop: 8,
    color: "#92400e",
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 17,
  },

  sectionTitle: {
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
    marginTop: 16,
    marginBottom: 8,
  },

  photoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginTop: 4,
  },

  photoCard: {
    width: "48%",
    marginBottom: 10,
  },

  photoLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: "#64748b",
    marginBottom: 4,
  },

  photo: {
    width: "100%",
    height: 120,
    borderRadius: 14,
    backgroundColor: "#e2e8f0",
  },

  emptyPhoto: {
    width: "100%",
    height: 120,
    borderRadius: 14,
    backgroundColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },

  emptyPhotoText: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
  },

  infoText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 6,
  },

  line: {
    height: 1,
    backgroundColor: "rgba(148,163,184,0.15)",
    marginVertical: 14,
  },

  emptyText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    paddingVertical: 12,
    lineHeight: 18,
  },

  vehicleBox: {
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.78)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.30)",
    padding: 12,
    marginBottom: 10,
  },

  vehicleTitle: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "900",
  },

  submitButton: {
    marginTop: 22,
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