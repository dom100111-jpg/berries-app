// app/company-stack/berries-admin/city-admin-applications.tsx
// BERRIES ADMIN - CITY ADMIN APPLICATIONS
// Global owner reviews city admin applications.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const Icon = MaterialCommunityIcons as any;

export default function CityAdminApplicationsScreen() {
  const [loading, setLoading] = useState(true);
  const [applications, setApplications] = useState<any[]>([]);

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
          <Text style={styles.title}>City Admin Applications</Text>
          <Text style={styles.subtitle}>Berries owner approval queue</Text>
        </View>
      </View>

      <FlatList
        data={applications}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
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
              Driver Stars: {item.driver_stars || 0}
            </Text>

            <Text style={styles.detail}>
              Status: {item.status || "pending"}
            </Text>

            <View style={styles.row}>
              <Pressable
                style={[styles.btn, styles.approve]}
                onPress={() => updateStatus(item.id, "approved")}
              >
                <Text style={styles.btnText}>Approve</Text>
              </Pressable>

              <Pressable
                style={[styles.btn, styles.reject]}
                onPress={() => updateStatus(item.id, "rejected")}
              >
                <Text style={styles.btnText}>Reject</Text>
              </Pressable>
            </View>
          </View>
        )}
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
  },
  title: { fontSize: 18, fontWeight: "900" },
  subtitle: { fontSize: 11, color: "#64748b" },
  card: {
    backgroundColor: "#fff",
    marginHorizontal: 12,
    marginBottom: 10,
    padding: 12,
    borderRadius: 14,
  },
  name: { fontSize: 15, fontWeight: "900" },
  detail: { fontSize: 12, marginTop: 4 },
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
});
