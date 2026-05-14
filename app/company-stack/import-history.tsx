import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type ImportJobRow = {
  id: string;
  company_id: string;
  created_by: string;
  import_type: string;
  file_name?: string | null;
  file_url?: string | null;
  status?: string | null;
  total_rows?: number | null;
  success_rows?: number | null;
  failed_rows?: number | null;
  error_message?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

function formatDate(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function statusLabel(status?: string | null) {
  const safe = String(status || "draft").trim();
  return safe.replace(/_/g, " ");
}

export default function ImportHistoryScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [jobs, setJobs] = useState<ImportJobRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const loadJobs = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      let companyId = String(await AsyncStorage.getItem(ACTIVE_COMPANY_KEY) || "").trim();

      if (!companyId) {
        const { data: memberRow, error: memberError } = await supabase
          .from("company_members")
          .select("company_id")
          .eq("user_id", user.id)
          .eq("member_status", "active")
          .limit(1)
          .maybeSingle();

        if (memberError) throw memberError;
        companyId = String((memberRow as any)?.company_id || "").trim();
      }

      if (!companyId) {
        setJobs([]);
        setErrorText("No active company found.");
        return;
      }

      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, companyId);

      const { data, error } = await supabase
        .from("company_import_jobs")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false });

      if (error) throw error;

      setJobs((data as ImportJobRow[]) || []);
    } catch (error: any) {
      setErrorText(error?.message || "Could not load import history.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const counts = useMemo(() => {
    return {
      total: jobs.length,
      completed: jobs.filter((j) => j.status === "completed").length,
      pending: jobs.filter((j) =>
        ["draft", "pending", "ready_for_processing", "processing"].includes(
          String(j.status || "draft")
        )
      ).length,
    };
  }, [jobs]);

  const deleteJob = useCallback((job: ImportJobRow) => {
    Alert.alert("Delete import", "Delete this import job and its rows?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const { error: rowsError } = await supabase
              .from("company_import_rows")
              .delete()
              .eq("import_job_id", job.id);

            if (rowsError) throw rowsError;

            const { error: jobError } = await supabase
              .from("company_import_jobs")
              .delete()
              .eq("id", job.id);

            if (jobError) throw jobError;

            setJobs((prev) => prev.filter((item) => item.id !== job.id));
          } catch (error: any) {
            Alert.alert("Delete failed", error?.message || "Could not delete import.");
          }
        },
      },
    ]);
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading import history...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadJobs();
            }}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>IMPORT HISTORY</Text>
          <Text style={styles.heroTitle}>Saved Imports</Text>
          <Text style={styles.heroSub}>
            Open a saved import file, preview it, process rows, then approve staff.
          </Text>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statPill}>
            <Text style={styles.statValue}>{counts.total}</Text>
            <Text style={styles.statLabel}>Imports</Text>
          </View>

          <View style={styles.statPill}>
            <Text style={styles.statValue}>{counts.pending}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>

          <View style={styles.statPill}>
            <Text style={styles.statValue}>{counts.completed}</Text>
            <Text style={styles.statLabel}>Done</Text>
          </View>
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => router.push("/company-stack/import-data")}
          style={styles.primaryButton}
        >
          <Text style={styles.primaryButtonText}>+ Upload New Import</Text>
        </Pressable>

        {jobs.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No imports yet</Text>
            <Text style={styles.emptyText}>
              Press Upload New Import to add an employee CSV or Excel file.
            </Text>
          </View>
        ) : (
          jobs.map((job) => (
            <View key={job.id} style={styles.jobCard}>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/import-preview",
                    params: { importJobId: job.id },
                  })
                }
              >
                <View style={styles.jobTopRow}>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={styles.jobTitle}>
                      {job.file_name || "Import file"}
                    </Text>
                    <Text style={styles.jobSub}>
                      {job.import_type || "employees"} • {formatDate(job.created_at)}
                    </Text>
                  </View>

                  <Text style={styles.statusBadge}>{statusLabel(job.status)}</Text>
                </View>

                <View style={styles.rowStats}>
                  <Text style={styles.rowStatText}>Rows: {job.total_rows ?? 0}</Text>
                  <Text style={styles.rowStatText}>Success: {job.success_rows ?? 0}</Text>
                  <Text style={styles.rowStatText}>Failed: {job.failed_rows ?? 0}</Text>
                </View>

                {!!job.error_message ? (
                  <Text style={styles.jobError}>{job.error_message}</Text>
                ) : null}
              </Pressable>

              <View style={styles.actionRow}>
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/import-preview",
                      params: { importJobId: job.id },
                    })
                  }
                  style={styles.openButton}
                >
                  <Text style={styles.openButtonText}>Open Preview</Text>
                </Pressable>

                <Pressable onPress={() => deleteJob(job)} style={styles.deleteButton}>
                  <Text style={styles.deleteButtonText}>Delete</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f6f9ff" },
  container: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 28 },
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
  statsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  statPill: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingVertical: 10,
    alignItems: "center",
  },
  statValue: {
    color: "#081534",
    fontSize: 16,
    fontWeight: "900",
  },
  statLabel: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "800",
    marginTop: 2,
  },
  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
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
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 18,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  primaryButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    padding: 16,
  },
  emptyTitle: {
    color: "#081534",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 6,
  },
  emptyText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 20,
  },
  jobCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    padding: 14,
    marginBottom: 14,
  },
  jobTopRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    marginBottom: 10,
  },
  jobTitle: {
    color: "#081534",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 4,
  },
  jobSub: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },
  statusBadge: {
    overflow: "hidden",
    backgroundColor: "#eef4ff",
    color: "#3556a8",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 10,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  rowStats: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 6,
  },
  rowStatText: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "800",
  },
  jobError: {
    marginTop: 8,
    color: "#b91c1c",
    fontSize: 12,
    fontWeight: "800",
  },
  actionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },
  openButton: {
    flex: 1,
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#86efac",
    borderRadius: 14,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  openButtonText: {
    color: "#166534",
    fontSize: 12,
    fontWeight: "900",
  },
  deleteButton: {
    flex: 1,
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 14,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteButtonText: {
    color: "#b91c1c",
    fontSize: 12,
    fontWeight: "900",
  },
});