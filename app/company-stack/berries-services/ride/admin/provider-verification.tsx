import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  Ionicons,
  MaterialCommunityIcons,
  FontAwesome5,
} from "@expo/vector-icons";

import { supabase } from "../../../../../src/lib/supabase";

const BUCKET = "transport-verifications";

type AdminRow = {
  id: string;
  user_id: string;
  role?: string | null;
  country?: string | null;
  is_active?: boolean | null;
};

type ProviderProfileRow = {
  id: string;
  user_id: string;
  driver_verification_id?: string | null;
  provider_type?: string | null;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_area?: string | null;
  is_available?: boolean | null;
  verification_status?: string | null;
  can_receive_jobs?: boolean | null;
  approved_at?: string | null;
  suspended_at?: string | null;
  admin_note?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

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
  approved_by?: string | null;
  approved_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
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
  is_active?: boolean | null;

  vehicle_front_photo_url?: string | null;
  vehicle_back_photo_url?: string | null;
  vehicle_left_photo_url?: string | null;
  vehicle_right_photo_url?: string | null;
  vehicle_interior_photo_url?: string | null;
  license_disk_photo_url?: string | null;

  vehicle_verification_status?: string | null;
  admin_note?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at?: string | null;
};

type ReviewItem = {
  provider: ProviderProfileRow;
  driverVerification: DriverVerificationRow | null;
  vehicles: VehicleRow[];
};

type SignedUrlMap = Record<string, string>;

function formatDate(value?: string | null) {
  if (!value) return "Not added";

  const d = new Date(value);

  if (Number.isNaN(d.getTime())) {
    return "Not added";
  }

  return d.toLocaleString([], {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function normalizeStatus(status?: string | null) {
  if (!status) return "pending";
  if (status === "under_review") return "reviewing";
  return status;
}

function statusColor(status?: string | null) {
  const finalStatus = normalizeStatus(status);

  if (finalStatus === "approved") return "#166534";
  if (finalStatus === "reviewing") return "#1d4ed8";
  if (
    finalStatus === "rejected" ||
    finalStatus === "suspended"
  ) {
    return "#991b1b";
  }

  return "#92400e";
}

function statusBg(status?: string | null) {
  const finalStatus = normalizeStatus(status);

  if (finalStatus === "approved") {
    return "rgba(220,252,231,0.85)";
  }

  if (finalStatus === "reviewing") {
    return "rgba(219,234,254,0.85)";
  }

  if (
    finalStatus === "rejected" ||
    finalStatus === "suspended"
  ) {
    return "rgba(254,226,226,0.85)";
  }

  return "rgba(254,243,199,0.85)";
}

function cleanPath(path?: string | null) {
  if (!path) return "";

  let finalPath = String(path).trim();

  if (
    finalPath.startsWith("http://") ||
    finalPath.startsWith("https://")
  ) {
    const signMarker =
      `/storage/v1/object/sign/${BUCKET}/`;

    const publicMarker =
      `/storage/v1/object/public/${BUCKET}/`;

    if (finalPath.includes(signMarker)) {
      finalPath =
        finalPath.split(signMarker)[1]?.split("?")[0] ||
        "";
    } else if (finalPath.includes(publicMarker)) {
      finalPath =
        finalPath.split(publicMarker)[1]?.split("?")[0] ||
        "";
    } else {
      return finalPath;
    }
  }

  if (finalPath.startsWith(`${BUCKET}/`)) {
    finalPath = finalPath.replace(
      `${BUCKET}/`,
      ""
    );
  }

  return decodeURIComponent(finalPath);
}

function isPdf(path?: string | null) {
  return cleanPath(path)
    .toLowerCase()
    .endsWith(".pdf");
}
async function getSignedUrl(path?: string | null) {
  const finalPath = cleanPath(path);

  if (!finalPath) return "";

  if (
    finalPath.startsWith("http://") ||
    finalPath.startsWith("https://")
  ) {
    return finalPath;
  }

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(finalPath, 60 * 30);

  if (error) {
    console.log(
      "Signed URL error:",
      error.message,
      finalPath
    );
    return "";
  }

  return data?.signedUrl || "";
}

function getInitial(name?: string | null) {
  return (name || "P")
    .trim()
    .slice(0, 1)
    .toUpperCase();
}

function hasDriverDocs(
  item?: DriverVerificationRow | null
) {
  return !!(
    item?.selfie_url ||
    item?.id_document_url ||
    item?.driver_license_url
  );
}

export default function AdminProviderVerificationScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] =
    useState(false);
  const [savingId, setSavingId] = useState("");
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminRole, setAdminRole] = useState("");
  const [adminUserId, setAdminUserId] =
    useState("");

  const [providers, setProviders] = useState<
    ProviderProfileRow[]
  >([]);

  const [
    driverVerifications,
    setDriverVerifications,
  ] = useState<DriverVerificationRow[]>([]);

  const [vehicles, setVehicles] = useState<
    VehicleRow[]
  >([]);

  const [signedUrls, setSignedUrls] =
    useState<SignedUrlMap>({});

  const [
    expandedProviderId,
    setExpandedProviderId,
  ] = useState("");

  const [previewUrl, setPreviewUrl] =
    useState("");

  const [previewTitle, setPreviewTitle] =
    useState("");

  const loadData = useCallback(async () => {
    try {
      setLoading(true);

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;

      const userId = authData.user?.id;

      if (!userId) {
        setIsAdmin(false);
        return;
      }

      setAdminUserId(userId);

      const { data: adminData, error: adminError } =
        await supabase
          .from("transport_admins")
          .select("*")
          .eq("user_id", userId)
          .eq("is_active", true)
          .maybeSingle();

      if (adminError) throw adminError;

      const admin = adminData as AdminRow | null;

      const allowed =
        admin?.role === "owner" ||
        admin?.role === "admin" ||
        admin?.role === "manager";

      setIsAdmin(!!allowed);
      setAdminRole(admin?.role || "");

      if (!allowed) {
        setProviders([]);
        setDriverVerifications([]);
        setVehicles([]);
        setSignedUrls({});
        return;
      }

      const {
  data: providerData,
  error: providerError,
} = await supabase
  .from("transport_provider_profiles")
  .select("*")
  .eq("verification_status", "pending")
  .order("created_at", {
    ascending: false,
  });

      if (providerError) throw providerError;

      const {
        data: verificationData,
        error: verificationError,
      } = await supabase
        .from("transport_driver_verifications")
        .select("*")
        .order("created_at", {
          ascending: false,
        });

      if (verificationError) {
        throw verificationError;
      }

      const {
        data: vehicleData,
        error: vehicleError,
      } = await supabase
        .from("transport_vehicles")
        .select("*")
        .order("created_at", {
          ascending: false,
        });

      if (vehicleError) throw vehicleError;

      const nextProviders =
        (providerData || []) as ProviderProfileRow[];

      const nextVerifications =
        (verificationData ||
          []) as DriverVerificationRow[];

      const nextVehicles =
        (vehicleData || []) as VehicleRow[];

      setProviders(nextProviders);
      setDriverVerifications(nextVerifications);
      setVehicles(nextVehicles);

      const filePaths: string[] = [];

      nextVerifications.forEach((item) => {
        [
          item.selfie_url,
          item.id_document_url,
          item.driver_license_url,
        ].forEach((filePath) => {
          const cleaned = cleanPath(filePath);
          if (cleaned) filePaths.push(cleaned);
        });
      });

      nextVehicles.forEach((item) => {
        [
          item.vehicle_front_photo_url,
          item.vehicle_back_photo_url,
          item.vehicle_left_photo_url,
          item.vehicle_right_photo_url,
          item.vehicle_interior_photo_url,
          item.license_disk_photo_url,
        ].forEach((filePath) => {
          const cleaned = cleanPath(filePath);
          if (cleaned) filePaths.push(cleaned);
        });
      });

      const uniquePaths = Array.from(
        new Set(filePaths)
      );

      const nextSignedUrls: SignedUrlMap = {};

      await Promise.all(
        uniquePaths.map(async (filePath) => {
          const url = await getSignedUrl(filePath);
          if (url) {
            nextSignedUrls[filePath] = url;
          }
        })
      );

      setSignedUrls(nextSignedUrls);
    } catch (error: any) {
      Alert.alert(
        "Error",
        error?.message ||
          "Failed to load provider verification data."
      );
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

  const reviewItems = useMemo(() => {
    return providers
      .filter(
        (provider) =>
          provider.admin_note !==
          "removed_from_admin_list"
      )
      .map((provider) => {
        const driverVerification =
          driverVerifications.find(
            (item) =>
              item.user_id === provider.user_id &&
              hasDriverDocs(item)
          ) ||
          driverVerifications.find(
            (item) =>
              item.id ===
              provider.driver_verification_id
          ) ||
          driverVerifications.find(
            (item) =>
              item.user_id === provider.user_id
          ) ||
          null;

        const providerVehicles = vehicles.filter(
          (item) => item.provider_id === provider.id
        );

        return {
          provider,
          driverVerification,
          vehicles: providerVehicles,
        } as ReviewItem;
      });
  }, [providers, driverVerifications, vehicles]);
    async function updateProviderStatus(
    provider: ProviderProfileRow,
    nextStatus: string
  ) {
    try {
      setSavingId(provider.id);

      const approved =
        nextStatus === "approved";

      const now =
        new Date().toISOString();

      const driverVerification =
        driverVerifications.find(
          (item) =>
            item.user_id ===
              provider.user_id &&
            hasDriverDocs(item)
        ) ||
        driverVerifications.find(
          (item) =>
            item.id ===
            provider.driver_verification_id
        ) ||
        driverVerifications.find(
          (item) =>
            item.user_id ===
            provider.user_id
        ) ||
        null;

      const {
        error: providerError,
      } = await supabase
        .from(
          "transport_provider_profiles"
        )
        .update({
          verification_status:
            nextStatus,
          can_receive_jobs:
            approved,
          is_available:
            approved,
          approved_at: approved
            ? now
            : null,
          suspended_at:
            nextStatus ===
            "suspended"
              ? now
              : null,
          updated_at: now,
        })
        .eq("id", provider.id);

      if (providerError)
        throw providerError;

      if (
        driverVerification?.id
      ) {
        const {
          error: driverError,
        } = await supabase
          .from(
            "transport_driver_verifications"
          )
          .update({
            verification_status:
              nextStatus,
            approved_by:
              approved
                ? adminUserId
                : null,
            approved_at:
              approved
                ? now
                : null,
            updated_at: now,
          })
          .eq(
            "id",
            driverVerification.id
          );

        if (driverError)
          throw driverError;
      }

      const {
        error: vehicleError,
      } = await supabase
        .from("transport_vehicles")
        .update({
          vehicle_verification_status:
            nextStatus,
          approved_by:
            approved
              ? adminUserId
              : null,
          approved_at:
            approved
              ? now
              : null,
          is_active: approved,
        })
        .eq(
          "provider_id",
          provider.id
        );

      if (vehicleError)
        throw vehicleError;

      await supabase
        .from(
          "transport_verification_reviews"
        )
        .insert({
          review_type: "driver",
          driver_verification_id:
            driverVerification?.id ||
            null,
          reviewed_by:
            adminUserId,
          status: nextStatus,
          note: null,
        });

      await loadData();

      Alert.alert(
        "Updated",
        `Provider marked as ${nextStatus}.`
      );
    } catch (error: any) {
      Alert.alert(
        "Error",
        error?.message ||
          "Could not update provider."
      );
    } finally {
      setSavingId("");
    }
  }

  async function removeRejectedOrSuspended(
    provider: ProviderProfileRow
  ) {
    try {
      setSavingId(provider.id);

      const { error } =
        await supabase
          .from(
            "transport_provider_profiles"
          )
          .update({
            admin_note:
              "removed_from_admin_list",
            is_available: false,
            can_receive_jobs: false,
            updated_at:
              new Date().toISOString(),
          })
          .eq("id", provider.id);

      if (error) throw error;

      setProviders((prev) =>
        prev.filter(
          (item) =>
            item.id !== provider.id
        )
      );

      Alert.alert(
        "Removed",
        "Provider removed from admin list."
      );
    } catch (error: any) {
      Alert.alert(
        "Remove failed",
        error?.message ||
          "Could not remove provider."
      );
    } finally {
      setSavingId("");
    }
  }

  async function openDocument(
    title: string,
    path?: string | null
  ) {
    try {
      const finalPath =
        cleanPath(path);

      if (!finalPath) {
        Alert.alert(
          "Not uploaded",
          `${title} was not uploaded.`
        );
        return;
      }

      const url =
        signedUrls[finalPath] ||
        (await getSignedUrl(
          finalPath
        ));

      if (!url) {
        Alert.alert(
          "File missing",
          `${title} could not be opened.`
        );
        return;
      }

      if (isPdf(finalPath)) {
        await Linking.openURL(
          url
        );
        return;
      }

      setPreviewTitle(title);
      setPreviewUrl(url);
    } catch (error: any) {
      Alert.alert(
        "File error",
        error?.message ||
          "Could not open file."
      );
    }
  }

  function renderDocument(
    label: string,
    path?: string | null
  ) {
    const finalPath =
      cleanPath(path);

    const url =
      signedUrls[finalPath];

    return (
      <Pressable
        style={
          styles.documentCard
        }
        onPress={() =>
          openDocument(
            label,
            path
          )
        }
      >
        <Text
          style={
            styles.documentLabel
          }
        >
          {label}
        </Text>

        {url &&
        !isPdf(finalPath) ? (
          <Image
            source={{ uri: url }}
            style={
              styles.documentImage
            }
          />
        ) : (
          <View
            style={
              styles.documentPlaceholder
            }
          >
            <Ionicons
              name="document-outline"
              size={18}
              color="#64748b"
            />

            <Text
              style={
                styles.documentPlaceholderText
              }
            >
              Open File
            </Text>
          </View>
        )}
      </Pressable>
    );
  }
    if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingBox}>
          <ActivityIndicator
            size="large"
            color="#3556a8"
          />

          <Text
            style={styles.loadingText}
          >
            Loading providers...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!isAdmin) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingBox}>
          <Ionicons
            name="shield-outline"
            size={48}
            color="#94a3b8"
          />

          <Text
            style={styles.blockedTitle}
          >
            Admin Access Required
          </Text>

          <Text
            style={styles.blockedText}
          >
            You do not have permission
            to review providers.
          </Text>

          <Pressable
            style={
              styles.backHomeButton
            }
            onPress={() =>
              router.back()
            }
          >
            <Ionicons
              name="arrow-back"
              size={14}
              color="#fff"
            />

            <Text
              style={
                styles.backHomeText
              }
            >
              Back
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const visibleReviewItems =
  reviewItems.filter((item) => {
    const status = normalizeStatus(item.provider.verification_status);
    return status === "pending" || status === "reviewing";
  });

  return (
    <SafeAreaView
      style={styles.safeArea}
    >
      <View style={styles.bgCircle1} />
      <View style={styles.bgCircle2} />
      <View style={styles.bgCircle3} />

      <View style={styles.topBar}>
        <Pressable
          style={styles.backButton}
          onPress={() =>
            router.back()
          }
        >
          <Ionicons
            name="chevron-back"
            size={18}
            color="#0f172a"
          />
        </Pressable>

        <View style={styles.titleBox}>
          <Text
            style={styles.screenTitle}
          >
            Provider Verification
          </Text>

          <Text
            style={
              styles.screenSubtitle
            }
          >
            {adminRole ||
              "admin"}
          </Text>
        </View>

        <Ionicons
          name="shield-checkmark"
          size={18}
          color="#3556a8"
        />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={
          false
        }
        contentContainerStyle={
          styles.container
        }
        refreshControl={
          <RefreshControl
            refreshing={
              refreshing
            }
            onRefresh={
              onRefresh
            }
          />
        }
      >
        {visibleReviewItems.length ===
        0 ? (
          <View
            style={
              styles.emptyCard
            }
          >
            <Ionicons
              name="documents-outline"
              size={28}
              color="#94a3b8"
            />

            <Text
              style={
                styles.emptyTitle
              }
            >
              No provider requests
            </Text>
          </View>
        ) : (
          visibleReviewItems.map(
            (item) => {
              const provider =
                item.provider;

              const driver =
                item.driverVerification;

              const status =
                normalizeStatus(
                  provider.verification_status
                );

              const expanded =
                expandedProviderId ===
                provider.id;

              const canRemove =
                status ===
                  "rejected" ||
                status ===
                  "suspended";

              const selfieUrl =
                signedUrls[
                  cleanPath(
                    driver?.selfie_url
                  )
                ];

              return (
                <View
                  key={
                    provider.id
                  }
                  style={
                    styles.providerCard
                  }
                >
                  <Pressable
                    style={
                      styles.providerHeader
                    }
                    onPress={() =>
                      setExpandedProviderId(
                        expanded
                          ? ""
                          : provider.id
                      )
                    }
                  >
                    {selfieUrl ? (
                      <Image
                        source={{
                          uri: selfieUrl,
                        }}
                        style={
                          styles.avatarImage
                        }
                      />
                    ) : (
                      <View
                        style={
                          styles.avatarCircle
                        }
                      >
                        <Text
                          style={
                            styles.avatarText
                          }
                        >
                          {getInitial(
                            provider.full_name ||
                              driver?.full_name
                          )}
                        </Text>
                      </View>
                    )}

                    <View
                      style={
                        styles.providerInfo
                      }
                    >
                      <Text
                        style={
                          styles.providerName
                        }
                      >
                        {provider.full_name ||
                          driver?.full_name ||
                          "Provider"}
                      </Text>

                      <Text
                        style={
                          styles.providerSub
                        }
                      >
                        {provider.phone ||
                          "No phone"}
                      </Text>

                      <Text
                        style={
                          styles.providerSub
                        }
                      >
                        {formatDate(
                          provider.created_at
                        )}
                      </Text>
                    </View>

                    <View
                      style={
                        styles.rightBox
                      }
                    >
                      <View
                        style={[
                          styles.statusPill,
                          {
                            backgroundColor:
                              statusBg(
                                provider.verification_status
                              ),
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusText,
                            {
                              color:
                                statusColor(
                                  provider.verification_status
                                ),
                            },
                          ]}
                        >
                          {status}
                        </Text>
                      </View>

                      {canRemove && (
                        <Pressable
                          onPress={() =>
                            removeRejectedOrSuspended(
                              provider
                            )
                          }
                        >
                          <Ionicons
                            name="trash-outline"
                            size={16}
                            color="#ef4444"
                          />
                        </Pressable>
                      )}
                    </View>
                  </Pressable>
                                    {expanded && (
                    <>
                      <Text style={styles.sectionTitle}>
                        Driver Documents
                      </Text>

                      <View style={styles.photoGrid}>
                        {renderDocument(
                          "Selfie",
                          driver?.selfie_url
                        )}

                        {renderDocument(
                          "ID / Passport",
                          driver?.id_document_url
                        )}

                        {renderDocument(
                          "License",
                          driver?.driver_license_url
                        )}
                      </View>

                      <Text style={styles.vehicleLine}>
                        License Expiry:{" "}
                        {driver?.driver_license_expiry ||
                          "Not added"}
                      </Text>

                      <Text style={styles.sectionTitle}>
                        Vehicle Information
                      </Text>

                      {item.vehicles.map(
                        (vehicle) => (
                          <View
                            key={vehicle.id}
                            style={
                              styles.vehicleCard
                            }
                          >
                            <Text
                              style={
                                styles.vehicleTitle
                              }
                            >
                              {vehicle.make}{" "}
                              {vehicle.model}
                            </Text>

                            <Text
                              style={
                                styles.vehicleLine
                              }
                            >
                              Type:{" "}
                              {vehicle.vehicle_type ||
                                "N/A"}
                            </Text>

                            <Text
                              style={
                                styles.vehicleLine
                              }
                            >
                              Plate:{" "}
                              {vehicle.plate_number ||
                                "N/A"}
                            </Text>

                            <View
                              style={
                                styles.photoGrid
                              }
                            >
                              {renderDocument(
                                "Front",
                                vehicle.vehicle_front_photo_url
                              )}

                              {renderDocument(
                                "Back",
                                vehicle.vehicle_back_photo_url
                              )}

                              {renderDocument(
                                "Left",
                                vehicle.vehicle_left_photo_url
                              )}

                              {renderDocument(
                                "Right",
                                vehicle.vehicle_right_photo_url
                              )}

                              {renderDocument(
                                "Interior",
                                vehicle.vehicle_interior_photo_url
                              )}

                              {renderDocument(
                                "License Disk",
                                vehicle.license_disk_photo_url
                              )}
                            </View>
                          </View>
                        )
                      )}

                      <View
                        style={
                          styles.actionRow
                        }
                      >
                        <Pressable
                          style={
                            styles.approveButton
                          }
                          onPress={() =>
                            updateProviderStatus(
                              provider,
                              "approved"
                            )
                          }
                        >
                          <Ionicons
                            name="checkmark"
                            size={14}
                            color="#fff"
                          />

                          <Text
                            style={
                              styles.approveText
                            }
                          >
                            Approve
                          </Text>
                        </Pressable>

                        <Pressable
                          style={
                            styles.rejectButton
                          }
                          onPress={() =>
                            updateProviderStatus(
                              provider,
                              "rejected"
                            )
                          }
                        >
                          <Ionicons
                            name="close"
                            size={14}
                            color="#991b1b"
                          />

                          <Text
                            style={
                              styles.rejectText
                            }
                          >
                            Reject
                          </Text>
                        </Pressable>

                        <Pressable
                          style={
                            styles.suspendButton
                          }
                          onPress={() =>
                            updateProviderStatus(
                              provider,
                              "suspended"
                            )
                          }
                        >
                          <Ionicons
                            name="pause"
                            size={14}
                            color="#92400e"
                          />

                          <Text
                            style={
                              styles.suspendText
                            }
                          >
                            Suspend
                          </Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                </View>
              );
            }
          )
        )}
      </ScrollView>

      <Modal
        visible={!!previewUrl}
        transparent
        animationType="fade"
      >
        <Pressable
          style={
            styles.previewOverlay
          }
          onPress={() => {
            setPreviewUrl("");
            setPreviewTitle("");
          }}
        >
          <Image
            source={{
              uri: previewUrl,
            }}
            style={
              styles.fullPreview
            }
            resizeMode="contain"
          />

          <Text
            style={
              styles.previewTitle
            }
          >
            {previewTitle}
          </Text>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fbff" },
  container: { paddingHorizontal: 12, paddingBottom: 30 },

  bgCircle1: { position: "absolute", width: 240, height: 240, borderRadius: 120, backgroundColor: "rgba(147,197,253,0.22)", top: -90, right: -90 },
  bgCircle2: { position: "absolute", width: 200, height: 200, borderRadius: 100, backgroundColor: "rgba(186,230,253,0.25)", bottom: 40, left: -90 },
  bgCircle3: { position: "absolute", width: 140, height: 140, borderRadius: 70, backgroundColor: "rgba(219,234,254,0.45)", top: 260, right: -50 },

  topBar: { paddingHorizontal: 14, paddingTop: 6, paddingBottom: 10, flexDirection: "row", alignItems: "center" },
  backButton: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  titleBox: { flex: 1, marginLeft: 6 },
  screenTitle: { fontSize: 14, fontWeight: "900", color: "#111827" },
  screenSubtitle: { fontSize: 10, color: "#64748b", fontWeight: "700" },

  loadingBox: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  loadingText: { marginTop: 10, fontSize: 11, fontWeight: "700", color: "#64748b" },
  blockedTitle: { marginTop: 10, fontSize: 15, fontWeight: "900", color: "#111827", textAlign: "center" },
  blockedText: { marginTop: 6, fontSize: 11, fontWeight: "600", color: "#64748b", textAlign: "center", lineHeight: 16 },
  backHomeButton: { marginTop: 16, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#3556a8", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  backHomeText: { color: "#fff", fontSize: 11, fontWeight: "800" },

  emptyCard: { alignItems: "center", borderRadius: 16, backgroundColor: "#fff", padding: 18, borderWidth: 1, borderColor: "#e5e7eb" },
  emptyTitle: { marginTop: 6, fontSize: 11, fontWeight: "800", color: "#64748b" },

  providerCard: { marginBottom: 8, borderRadius: 16, backgroundColor: "#fff", padding: 10, borderWidth: 1, borderColor: "#e5e7eb" },
  providerHeader: { flexDirection: "row", alignItems: "center" },
  avatarImage: { width: 36, height: 36, borderRadius: 18, marginRight: 8, backgroundColor: "#dbeafe" },
  avatarCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#dbeafe", alignItems: "center", justifyContent: "center", marginRight: 8 },
  avatarText: { fontSize: 13, fontWeight: "900", color: "#3556a8" },
  providerInfo: { flex: 1 },
  providerName: { fontSize: 12, fontWeight: "900", color: "#111827" },
  providerSub: { fontSize: 10, color: "#64748b", marginTop: 2, fontWeight: "700" },
  rightBox: { alignItems: "flex-end", gap: 6 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  statusText: { fontSize: 9, fontWeight: "900", textTransform: "capitalize" },

  sectionTitle: { marginTop: 12, marginBottom: 8, fontSize: 10, fontWeight: "900", color: "#3556a8", textTransform: "uppercase" },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", gap: 8 },
  documentCard: { width: "48%", marginBottom: 8 },
  documentLabel: { fontSize: 10, fontWeight: "800", color: "#64748b", marginBottom: 4 },
  documentImage: { width: "100%", height: 92, borderRadius: 12, backgroundColor: "#e2e8f0" },
  documentPlaceholder: { height: 92, borderRadius: 12, backgroundColor: "#eef2f7", alignItems: "center", justifyContent: "center" },
  documentPlaceholderText: { marginTop: 4, fontSize: 9, fontWeight: "700", color: "#64748b" },

  vehicleCard: { marginBottom: 10, borderRadius: 14, backgroundColor: "#f8fafc", padding: 9 },
  vehicleTitle: { fontSize: 11, fontWeight: "900", color: "#111827" },
  vehicleLine: { marginTop: 3, fontSize: 10, color: "#64748b", fontWeight: "700" },

  actionRow: { flexDirection: "row", gap: 6, marginTop: 12 },
  approveButton: { flex: 1, minHeight: 32, borderRadius: 999, backgroundColor: "#22c55e", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 4 },
  rejectButton: { flex: 1, minHeight: 32, borderRadius: 999, backgroundColor: "#fee2e2", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 4 },
  suspendButton: { flex: 1, minHeight: 32, borderRadius: 999, backgroundColor: "#fef3c7", alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 4 },
  approveText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  rejectText: { color: "#991b1b", fontSize: 10, fontWeight: "900" },
  suspendText: { color: "#92400e", fontSize: 10, fontWeight: "900" },

  previewOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.78)", alignItems: "center", justifyContent: "center", padding: 18 },
  fullPreview: { width: "100%", height: "78%", borderRadius: 14 },
  previewTitle: { marginTop: 12, color: "#fff", fontSize: 12, fontWeight: "900" },
});