// app/company-stack/berries-services/ride/profile.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../../src/lib/supabase";

const BLUE = "#0f67ff";
const BUCKET = "transport-verifications";

type ProviderProfileRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  profile_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_area?: string | null;
  verification_status?: string | null;
  status?: string | null;
  can_receive_jobs?: boolean | null;
  is_available?: boolean | null;
  approved_at?: string | null;
  created_at?: string | null;
};

type DriverVerificationRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  phone?: string | null;
  selfie_url?: string | null;
  verification_status?: string | null;
  approved_at?: string | null;
};

type RideRequestRow = {
  id: string;
  status?: string | null;
  customer_user_id?: string | null;
  user_id?: string | null;
  created_at?: string | null;
};

function cleanPath(path?: string | null) {
  if (!path) return "";

  let finalPath = String(path).trim();

  if (finalPath.startsWith("http://") || finalPath.startsWith("https://")) {
    const signMarker = `/storage/v1/object/sign/${BUCKET}/`;
    const publicMarker = `/storage/v1/object/public/${BUCKET}/`;

    if (finalPath.includes(signMarker)) {
      finalPath = finalPath.split(signMarker)[1]?.split("?")[0] || "";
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

function statusLabel(status?: string | null) {
  if (!status) return "Not registered";
  if (status === "approved") return "Approved";
  if (status === "pending") return "Pending";
  if (status === "rejected") return "Rejected";
  if (status === "suspended") return "Suspended";
  return status;
}

function statusBg(status?: string | null) {
  if (status === "approved") return "#dcfce7";
  if (status === "pending") return "#fef3c7";
  if (status === "rejected" || status === "suspended") return "#fee2e2";
  return "#eff6ff";
}

function statusColor(status?: string | null) {
  if (status === "approved") return "#166534";
  if (status === "pending") return "#92400e";
  if (status === "rejected" || status === "suspended") return "#991b1b";
  return BLUE;
}

function formatDate(value?: string | null) {
  if (!value) return "Not added";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "Not added";

  return d.toLocaleDateString([], {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function getInitial(name?: string | null) {
  return (name || "U").trim().slice(0, 1).toUpperCase();
}

export default function RideProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [userId, setUserId] = useState("");
  const [email, setEmail] = useState("");
  const [provider, setProvider] = useState<ProviderProfileRow | null>(null);
  const [verification, setVerification] = useState<DriverVerificationRow | null>(null);
  const [selfieUrl, setSelfieUrl] = useState("");
  const [requests, setRequests] = useState<RideRequestRow[]>([]);

  const driverStatus = provider?.verification_status || provider?.status || "none";
  const approved = driverStatus === "approved" && provider?.can_receive_jobs === true;

  const displayName = useMemo(() => {
    return (
      provider?.display_name ||
      provider?.profile_name ||
      provider?.full_name ||
      verification?.full_name ||
      email ||
      "Berries User"
    );
  }, [email, provider, verification]);

  const phone = provider?.phone || verification?.phone || "Not added";

  const stats = useMemo(() => {
    const completed = requests.filter((item) =>
      String(item.status || "").toLowerCase().includes("complete")
    ).length;

    const cancelled = requests.filter((item) =>
      String(item.status || "").toLowerCase().includes("cancel")
    ).length;

    const active = requests.filter((item) =>
      ["open", "accepted", "assigned", "arrived", "picked_up", "in_progress"].includes(
        String(item.status || "").toLowerCase()
      )
    ).length;

    return {
      total: requests.length,
      completed,
      cancelled,
      active,
    };
  }, [requests]);

  const loadProfile = useCallback(async () => {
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
      setEmail(user.email || "");

      const [{ data: providerData }, { data: verificationData }, { data: requestData }] =
        await Promise.all([
          supabase
            .from("transport_provider_profiles")
            .select("*")
            .eq("user_id", user.id)
            .maybeSingle(),

          supabase
            .from("transport_driver_verifications")
            .select("*")
            .eq("user_id", user.id)
            .maybeSingle(),

          supabase
            .from("transport_requests")
            .select("*")
            .or(`customer_user_id.eq.${user.id},user_id.eq.${user.id}`)
            .order("created_at", { ascending: false })
            .limit(100),
        ]);

      const safeProvider = (providerData as ProviderProfileRow) || null;
      const safeVerification = (verificationData as DriverVerificationRow) || null;

      setProvider(safeProvider);
      setVerification(safeVerification);
      setRequests((requestData as RideRequestRow[]) || []);

      const photo = await getSignedUrl(safeVerification?.selfie_url);
      setSelfieUrl(photo);
    } catch (error: any) {
      Alert.alert("Profile error", error?.message || "Could not load ride profile.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadProfile();
  }, [loadProfile]);

  function openDriverArea() {
    if (!provider?.id) {
      router.push("/company-stack/berries-services/ride/provider/register" as any);
      return;
    }

    router.push("/company-stack/berries-services/ride/provider/dashboard" as any);
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
        <Text style={styles.loadingText}>Loading ride profile...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color="#111827" />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Ride Profile</Text>
          <Text style={styles.headerSub}>Your customer and driver identity</Text>
        </View>

        <MaterialCommunityIcons name="account-circle-outline" size={20} color={BLUE} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.profileCard}>
          {selfieUrl ? (
            <Image source={{ uri: selfieUrl }} style={styles.avatar} />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarText}>{getInitial(displayName)}</Text>
            </View>
          )}

          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={styles.smallText} numberOfLines={1}>
              {phone}
            </Text>
            <Text style={styles.smallText} numberOfLines={1}>
              {email || "No email"}
            </Text>
          </View>
        </View>

        <View style={styles.grid}>
          <Summary icon="clipboard-text-outline" label="Requests" value={stats.total} />
          <Summary icon="check-circle-outline" label="Completed" value={stats.completed} />
          <Summary icon="close-circle-outline" label="Cancelled" value={stats.cancelled} />
          <Summary icon="map-marker-radius-outline" label="Active" value={stats.active} />
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <MaterialCommunityIcons name="account-outline" size={17} color={BLUE} />
            <Text style={styles.sectionTitle}>Customer Profile</Text>
          </View>

          <InfoRow label="Name" value={displayName} />
          <InfoRow label="Phone" value={phone} />
          <InfoRow label="Email" value={email || "Not added"} />
          <InfoRow label="User ID" value={userId ? `${userId.slice(0, 8)}...` : "Not found"} />

          <Pressable
            style={styles.lightBtn}
            onPress={() => router.push("/company-stack/berries-services/ride/trips" as any)}
          >
            <MaterialCommunityIcons name="map-marker-path" size={16} color={BLUE} />
            <Text style={styles.lightBtnText}>Open my ride trips</Text>
          </Pressable>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <MaterialCommunityIcons name="car-connected" size={17} color={BLUE} />
            <Text style={styles.sectionTitle}>Driver Status</Text>
          </View>

          <View style={[styles.statusPill, { backgroundColor: statusBg(driverStatus) }]}>
            <Text style={[styles.statusText, { color: statusColor(driverStatus) }]}>
              {statusLabel(driverStatus)}
            </Text>
          </View>

          <InfoRow label="Driver name" value={provider?.full_name || verification?.full_name || "Not registered"} />
          <InfoRow label="Service area" value={provider?.service_area || "Not added"} />
          <InfoRow label="Approved at" value={formatDate(provider?.approved_at || verification?.approved_at)} />
          <InfoRow label="Online" value={provider?.is_available ? "Yes" : "No"} />

          <Pressable style={styles.primaryBtn} onPress={openDriverArea}>
            <MaterialCommunityIcons
              name={provider?.id ? "view-dashboard-outline" : "account-plus-outline"}
              size={16}
              color="#ffffff"
            />
            <Text style={styles.primaryBtnText}>
              {!provider?.id
                ? "Become Ride Driver"
                : approved
                  ? "Open Driver Dashboard"
                  : "Check Driver Verification"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.noteCard}>
          <MaterialCommunityIcons name="information-outline" size={17} color={BLUE} />
          <Text style={styles.noteText}>
            This page belongs to the person using Ride. Driver work stays inside the Driver
            Dashboard after registration and approval.
          </Text>
        </View>

        <View style={{ height: 26 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Summary({
  icon,
  label,
  value,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.summaryCard}>
      <View style={styles.summaryIcon}>
        <MaterialCommunityIcons name={icon} size={16} color={BLUE} />
      </View>
      <Text style={styles.summaryValue}>{value}</Text>
      <Text style={styles.summaryLabel}>{label}</Text>
    </View>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: {
    flex: 1,
    backgroundColor: "#f7fbff",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 10,
    fontSize: 11,
    fontWeight: "800",
    color: "#64748b",
  },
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
  profileCard: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#dbeafe",
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  avatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#eff6ff",
  },
  avatarFallback: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 18, fontWeight: "900", color: BLUE },
  name: { fontSize: 14, fontWeight: "900", color: "#111827" },
  smallText: { marginTop: 2, fontSize: 10, fontWeight: "700", color: "#64748b" },
  grid: {
    marginTop: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  summaryCard: {
    width: "48.8%",
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#dbeafe",
    padding: 12,
    minHeight: 82,
  },
  summaryIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 7,
  },
  summaryValue: { fontSize: 16, fontWeight: "900", color: "#111827" },
  summaryLabel: { marginTop: 1, fontSize: 9, fontWeight: "800", color: "#64748b" },
  section: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#dbeafe",
    padding: 12,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 13, fontWeight: "900", color: "#111827" },
  infoRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: "#eef4ff",
  },
  infoLabel: {
    width: 92,
    fontSize: 9,
    fontWeight: "900",
    color: "#64748b",
  },
  infoValue: {
    flex: 1,
    fontSize: 10.5,
    fontWeight: "800",
    color: "#111827",
    textAlign: "right",
  },
  statusPill: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginBottom: 6,
  },
  statusText: {
    fontSize: 9,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  primaryBtn: {
    marginTop: 10,
    minHeight: 42,
    borderRadius: 14,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  primaryBtnText: {
    fontSize: 11,
    fontWeight: "900",
    color: "#ffffff",
  },
  lightBtn: {
    marginTop: 10,
    minHeight: 40,
    borderRadius: 14,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  lightBtnText: {
    fontSize: 11,
    fontWeight: "900",
    color: BLUE,
  },
  noteCard: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#dbeafe",
    padding: 12,
    flexDirection: "row",
    gap: 8,
  },
  noteText: {
    flex: 1,
    fontSize: 10,
    lineHeight: 15,
    fontWeight: "700",
    color: "#64748b",
  },
});