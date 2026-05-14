import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type ImportType =
  | "employees"
  | "departments"
  | "units"
  | "reporting_lines"
  | "shifts"
  | "clients"
  | "products"
  | "suppliers";

const IMPORT_TYPES: Array<{ key: ImportType; label: string; icon: string }> = [
  { key: "employees", label: "Employees", icon: "👥" },
  { key: "departments", label: "Departments", icon: "🏢" },
  { key: "units", label: "Units", icon: "🧱" },
  { key: "reporting_lines", label: "Reporting Lines", icon: "🪜" },
  { key: "shifts", label: "Shifts", icon: "🕒" },
  { key: "clients", label: "Clients", icon: "🔒" },
  { key: "products", label: "Products", icon: "🛍️" },
  { key: "suppliers", label: "Suppliers", icon: "🚚" },
];

export default function ImportDataScreen() {
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedType, setSelectedType] = useState<ImportType>("employees");
  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [errorText, setErrorText] = useState("");

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let query = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", user.id)
        .eq("member_status", "active");

      if (savedCompanyId) {
        query = query.eq("company_id", savedCompanyId);
      }

      const { data, error } = await query.limit(1).maybeSingle();
      if (error) throw error;

      if (!data) {
        setErrorText("No active company membership found.");
        setMembership(null);
        return;
      }

      const row = data as CompanyMemberRow;
      const role = String(row.role || "").toLowerCase();

      if (!["founder", "owner", "ceo", "director", "admin", "manager", "hr"].includes(role)) {
        setErrorText("Only company managers, HR, admins, directors, CEOs, owners, or founders can import data.");
        setMembership(row);
        return;
      }

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, row.company_id);
      setMembership(row);
    } catch (error: any) {
      setErrorText(error?.message || "Could not load import screen.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const pickImportFile = async () => {
    try {
      if (!membership?.company_id) {
        Alert.alert("No company", "No active company found.");
        return;
      }

      setUploading(true);

      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: [
          "text/csv",
          "application/vnd.ms-excel",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ],
      });

      if (result.canceled || !result.assets?.length) {
        setUploading(false);
        return;
      }

      const file = result.assets[0];

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) throw new Error("No logged in user found.");

      const { data: job, error: jobError } = await supabase
        .from("company_import_jobs")
        .insert({
          company_id: membership.company_id,
          created_by: user.id,
          import_type: selectedType,
          file_name: file.name || "import-file",
          file_url: file.uri,
          status: "draft",
        })
        .select("*")
        .single();

      if (jobError) throw jobError;

      Alert.alert(
        "Import saved",
        "The file was saved as an import job. Next we will add preview and row mapping.",
        [
          {
            text: "OK",
            onPress: () =>
              router.push({
                pathname: "/company-stack/import-preview",
                params: { importJobId: job.id },
              }),
          },
        ]
      );
    } catch (error: any) {
      Alert.alert("Import failed", error?.message || "Could not create import job.");
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading import screen...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>COMPANY DATA</Text>
          <Text style={styles.heroTitle}>Import Data</Text>
          <Text style={styles.heroSub}>
            Upload CSV or Excel files to bring company information into Berries.
          </Text>
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Not available</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Choose what you want to import</Text>

              <View style={styles.typeGrid}>
                {IMPORT_TYPES.map((item) => {
                  const active = selectedType === item.key;

                  return (
                    <Pressable
                      key={item.key}
                      onPress={() => setSelectedType(item.key)}
                      style={[styles.typeButton, active && styles.typeButtonActive]}
                    >
                      <Text style={styles.typeIcon}>{item.icon}</Text>
                      <Text style={[styles.typeLabel, active && styles.typeLabelActive]}>
                        {item.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.cardTitle}>Upload file</Text>
              <Text style={styles.helpText}>
                Start with Employees first. Use columns like full_name, email, phone, role,
                department, unit, manager_email.
              </Text>

              <Pressable
                onPress={pickImportFile}
                disabled={uploading}
                style={[styles.uploadButton, uploading && styles.disabledButton]}
              >
                {uploading ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={styles.uploadButtonText}>📄 Choose CSV / Excel File</Text>
                )}
              </Pressable>
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  backButtonText: {
    color: "#081534",
    fontSize: 30,
    fontWeight: "700",
    marginTop: -3,
  },
  heroCard: {
    backgroundColor: "rgba(230,240,255,0.76)",
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: "#c9dcff",
    marginBottom: 14,
  },
  heroMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 30,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroSub: {
    color: "#475569",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    padding: 16,
    marginBottom: 14,
  },
  cardTitle: {
    color: "#111827",
    fontSize: 17,
    fontWeight: "900",
    marginBottom: 12,
  },
  typeGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  typeButton: {
    width: "47%",
    minHeight: 76,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    backgroundColor: "#f8fbff",
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
  },
  typeButtonActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  typeIcon: {
    fontSize: 24,
    marginBottom: 6,
  },
  typeLabel: {
    color: "#081534",
    fontSize: 13,
    fontWeight: "900",
    textAlign: "center",
  },
  typeLabelActive: {
    color: "#ffffff",
  },
  helpText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 20,
    marginBottom: 14,
  },
  uploadButton: {
    backgroundColor: "#081534",
    borderRadius: 18,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
  },
  uploadButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
  disabledButton: {
    opacity: 0.6,
  },
  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 18,
    padding: 14,
  },
  errorTitle: {
    color: "#b91c1c",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 5,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "700",
  },
});