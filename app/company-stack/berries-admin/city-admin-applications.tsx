// app/company-stack/berries-admin/city-admin-applications.tsx
// BERRIES ADMIN - CITY ADMIN APPLICATIONS
// Global owner reviews city admin applications.
// Now with promote-to-admin, service_type display, and create/assign button.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const Icon = MaterialCommunityIcons as any;

const SERVICE_FILTERS = [
  "all",
  "ride",
  "delivery",
  "towing",
  "ambulance",
  "logistics",
  "truck",
  "bus",
  "motorcycle",
  "electrician",
  "plumbing",
  "cleaning",
  "mechanic",
  "gardening",
  "education",
  "private-teacher",
  "nursing",
  "babysitting",
];

const REQUEST_TYPE_FILTERS = ["all", "city_admin", "country_admin"];
const STATUS_FILTERS = ["pending", "approved", "rejected", "all"];

function cleanLabel(value: string) {
  if (value === "all") return "All";
  return value.replace(/_/g, " ").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function CityAdminApplicationsScreen() {
  const [loading, setLoading] = useState(true);
  const [applications, setApplications] = useState<any[]>([]);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [selectedService, setSelectedService] = useState("all");
  const [selectedRequestType, setSelectedRequestType] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("pending");

  const loadApplications = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("berries_admin_applications")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      setApplications(data || []);
    } catch (e: any) {
      Alert.alert("Applications", e.message || "Failed to load applications");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const updateStatus = async (id: string, status: string) => {
    try {
      const { error } = await supabase
        .from("berries_admin_applications")
        .update({
          status,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", id);

      if (error) throw error;

      Alert.alert("Success", `Application ${status}`);
      loadApplications();
    } catch (e: any) {
      Alert.alert("Error", e.message);
    }
  };

  const promoteToAdmin = async (item: any) => {
    try {
      setPromotingId(item.id);
      const { data: authData } = await supabase.auth.getUser();
      const ownerId = authData.user?.id || "owner";
      const serviceType = String(item.service_type || "").trim();

      if (!serviceType) {
        Alert.alert("Missing service", "Choose or update the application service before promoting this admin.");
        return;
      }

      // Update application status to approved
      await supabase
        .from("berries_admin_applications")
        .update({ status: "approved", reviewed_by: ownerId, reviewed_at: new Date().toISOString() })
        .eq("id", item.id);

      // Create service admin assignment
      const { error } = await supabase.from("berries_service_admins").insert({
          application_id: item.id,
          user_id: item.user_id || item.provider_id,
          service_type: serviceType,
          role: item.requested_role || "city_admin",
          city: item.city || null,
          country_code: item.country_code || null,
          status: "active",
          created_by: ownerId,
        });

      if (error) {
        Alert.alert(
          "Partially Done",
          "Application approved but admin table may need setup. Run the SQL migration for berries_service_admins."
        );
      } else {
        Alert.alert(
          "Promoted",
          `${item.full_name || "Applicant"} is now a service admin for ${item.city || "their city"}.`
        );
      }

      loadApplications();
    } catch (e: any) {
      Alert.alert("Error", e.message || "Could not promote.");
    } finally {
      setPromotingId(null);
    }
  };

  const pendingCount = applications.filter((a) => a.status === "pending").length;
  const filteredApplications = useMemo(() => {
    return applications.filter((item) => {
      const serviceOk =
        selectedService === "all" ||
        String(item.service_type || "").toLowerCase() === selectedService;
      const requestType = String(item.requested_role || "city_admin").toLowerCase();
      const typeOk = selectedRequestType === "all" || requestType === selectedRequestType;
      const statusOk =
        selectedStatus === "all" ||
        String(item.status || "pending").toLowerCase() === selectedStatus;

      return serviceOk && typeOk && statusOk;
    });
  }, [applications, selectedRequestType, selectedService, selectedStatus]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Icon name="chevron-left" size={24} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Admin Applications</Text>
          <Text style={styles.subtitle}>
            Owner approval queue · {pendingCount} pending
          </Text>
        </View>

        <Pressable
          style={styles.createBtn}
          onPress={() => router.push("/company-stack/berries-admin/create-assign-admin" as any)}
        >
          <Icon name="account-plus-outline" size={16} color="#fff" />
          <Text style={styles.createBtnText}>Assign</Text>
        </Pressable>
      </View>

      <View style={styles.filters}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {REQUEST_TYPE_FILTERS.map((item) => (
            <Pressable
              key={item}
              style={[styles.filterChip, selectedRequestType === item && styles.filterChipActive]}
              onPress={() => setSelectedRequestType(item)}
            >
              <Text style={[styles.filterText, selectedRequestType === item && styles.filterTextActive]}>
                {cleanLabel(item)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {SERVICE_FILTERS.map((item) => (
            <Pressable
              key={item}
              style={[styles.filterChip, selectedService === item && styles.filterChipActive]}
              onPress={() => setSelectedService(item)}
            >
              <Text style={[styles.filterText, selectedService === item && styles.filterTextActive]}>
                {cleanLabel(item)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {STATUS_FILTERS.map((item) => (
            <Pressable
              key={item}
              style={[styles.filterChip, selectedStatus === item && styles.filterChipActive]}
              onPress={() => setSelectedStatus(item)}
            >
              <Text style={[styles.filterText, selectedStatus === item && styles.filterTextActive]}>
                {cleanLabel(item)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={filteredApplications}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 12, paddingBottom: 30 }}
        renderItem={({ item }) => {
          const isPending = item.status === "pending";
          const isPromoting = promotingId === item.id;

          return (
            <View style={styles.card}>
              <Text style={styles.name}>
                {item.full_name || item.display_name || "Applicant"}
              </Text>

              <Text style={styles.detail}>
                City: {item.city || "-"}
              </Text>

              <Text style={styles.detail}>
                Country: {item.country_code || "-"}
              </Text>

              <Text style={styles.detail}>
                Request: {cleanLabel(String(item.requested_role || "city_admin"))}
              </Text>

              {item.service_type ? (
                <View style={styles.servicePill}>
                  <Icon name="apps" size={12} color="#8b5cf6" />
                  <Text style={styles.serviceText}>{item.service_type}</Text>
                </View>
              ) : (
                <Text style={styles.detail}>Service: Not specified</Text>
              )}

              <Text style={styles.detail}>
                Status:{" "}
                <Text
                  style={{
                    color: isPending
                      ? "#f59e0b"
                      : item.status === "approved"
                        ? "#16a34a"
                        : "#ef4444",
                    fontWeight: "900",
                  }}
                >
                  {item.status || "pending"}
                </Text>
              </Text>

              {isPending ? (
                <View style={styles.row}>
                  <Pressable
                    style={[styles.btn, styles.approve]}
                    onPress={() => promoteToAdmin(item)}
                    disabled={isPromoting}
                  >
                    {isPromoting ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <Text style={styles.btnText}>Promote</Text>
                    )}
                  </Pressable>

                  <Pressable
                    style={[styles.btn, styles.reject]}
                    onPress={() => updateStatus(item.id, "rejected")}
                  >
                    <Text style={styles.btnText}>Reject</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.resolvedPill}>
                  <Icon
                    name={
                      item.status === "approved"
                        ? "check-circle"
                        : "close-circle"
                    }
                    size={14}
                    color={
                      item.status === "approved" ? "#16a34a" : "#ef4444"
                    }
                  />
                  <Text
                    style={[
                      styles.resolvedText,
                      {
                        color:
                          item.status === "approved" ? "#16a34a" : "#ef4444",
                      },
                    ]}
                  >
                    {item.status === "approved" ? "Approved" : "Rejected"}
                  </Text>
                </View>
              )}
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc" },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 12,
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  title: { fontSize: 18, fontWeight: "900" },
  subtitle: { fontSize: 11, color: "#64748b" },
  createBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#8b5cf6",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  createBtnText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  filters: {
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    paddingVertical: 8,
    gap: 6,
  },
  filterRow: { paddingHorizontal: 12, gap: 7 },
  filterChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#dbeafe",
    backgroundColor: "#f8fafc",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  filterChipActive: {
    borderColor: "#8b5cf6",
    backgroundColor: "#8b5cf6",
  },
  filterText: { color: "#334155", fontSize: 10, fontWeight: "900" },
  filterTextActive: { color: "#ffffff" },
  card: {
    backgroundColor: "#fff",
    marginBottom: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  name: { fontSize: 15, fontWeight: "900" },
  detail: { fontSize: 12, marginTop: 4, color: "#334155" },
  servicePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#eff6ff",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: "flex-start",
    marginTop: 4,
  },
  serviceText: { fontSize: 9, fontWeight: "900", color: "#8b5cf6" },
  row: { flexDirection: "row", gap: 8, marginTop: 12 },
  btn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  approve: { backgroundColor: "#16a34a" },
  reject: { backgroundColor: "#ef4444" },
  btnText: { color: "#fff", fontWeight: "900" },
  resolvedPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 10,
    backgroundColor: "#f8fafc",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: "flex-start",
  },
  resolvedText: { fontSize: 10, fontWeight: "900" },
});
