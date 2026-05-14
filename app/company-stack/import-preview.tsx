import { router, useLocalSearchParams } from "expo-router";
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

type ImportJobRow = {
  id: string;
  company_id: string;
  created_by: string;
  import_type: string;
  file_name?: string | null;
  file_url?: string | null;
  status?: string | null;
  created_at?: string | null;
};

function cleanText(value: any) {
  return String(value ?? "").trim();
}

function parseCSVLine(line: string) {
  const result: string[] = [];
  let current = "";
  let insideQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"' && nextChar === '"') {
      current += '"';
      i++;
    } else if (char === '"') {
      insideQuotes = !insideQuotes;
    } else if (char === "," && !insideQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }

  result.push(current.trim());
  return result;
}

function normalizeHeader(header: string) {
  return cleanText(header)
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

export default function ImportPreviewScreen() {
  const params = useLocalSearchParams<{ importJobId?: string | string[] }>();

  const importJobId = Array.isArray(params.importJobId)
    ? params.importJobId[0]
    : params.importJobId || "";

  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [job, setJob] = useState<ImportJobRow | null>(null);
  const [errorText, setErrorText] = useState("");

  const loadJob = useCallback(async () => {
    try {
      setErrorText("");

      if (!importJobId) {
        setErrorText("Missing import job ID.");
        setLoading(false);
        return;
      }

      const { data, error } = await supabase
        .from("company_import_jobs")
        .select("*")
        .eq("id", importJobId)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        setErrorText("Import job not found.");
        setJob(null);
        return;
      }

      setJob(data as ImportJobRow);
    } catch (error: any) {
      setErrorText(error?.message || "Could not load import preview.");
    } finally {
      setLoading(false);
    }
  }, [importJobId]);

  useEffect(() => {
    loadJob();
  }, [loadJob]);

  const processImportRows = async () => {
    try {
      if (!job?.id || !job.file_url) {
        Alert.alert("Missing file", "This import job has no file attached.");
        return;
      }

      setProcessing(true);

      const response = await fetch(job.file_url);
      const text = await response.text();

      const lines = text
        .replace(/\r/g, "")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      if (lines.length < 2) {
        Alert.alert("Empty file", "The CSV file has no employee rows.");
        return;
      }

      const headers = parseCSVLine(lines[0]).map(normalizeHeader);

      const parsedRows = lines.slice(1).map((line) => {
        const values = parseCSVLine(line);
        const rowData: any = {};

        headers.forEach((header, index) => {
          rowData[header] = cleanText(values[index]);
        });

        return rowData;
      });

      // Important: remove old rows first so the same file does not duplicate.
      const { error: deleteError } = await supabase
        .from("company_import_rows")
        .delete()
        .eq("import_job_id", job.id);

      if (deleteError) throw deleteError;

      const rowsToInsert = parsedRows.map((rowData, index) => ({
        import_job_id: job.id,
        company_id: job.company_id,
        row_number: index + 1,
        raw_data: rowData,
        mapped_data: rowData,
        row_status: "pending",
        error_message: null,
      }));

      const { error: insertError } = await supabase
        .from("company_import_rows")
        .insert(rowsToInsert);

      if (insertError) throw insertError;

      const { error: updateError } = await supabase
        .from("company_import_jobs")
        .update({
          status: "pending",
          total_rows: rowsToInsert.length,
          success_rows: 0,
          failed_rows: 0,
          error_message: null,
        })
        .eq("id", job.id);

      if (updateError) throw updateError;

      Alert.alert("Success", "Rows imported. Now review and approve them.", [
        {
          text: "Open Rows",
          onPress: () =>
            router.push({
              pathname: "/company-stack/import-rows",
              params: { importJobId: job.id },
            }),
        },
      ]);
    } catch (error: any) {
      Alert.alert("Process failed", error?.message || "Could not read CSV file.");
    } finally {
      setProcessing(false);
    }
  };

  const deleteJob = async () => {
    try {
      if (!job?.id) return;

      await supabase.from("company_import_rows").delete().eq("import_job_id", job.id);

      const { error } = await supabase
        .from("company_import_jobs")
        .delete()
        .eq("id", job.id);

      if (error) throw error;

      Alert.alert("Deleted", "Import job removed.");
      router.back();
    } catch (error: any) {
      Alert.alert("Delete failed", error?.message || "Could not delete import.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading import preview...</Text>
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
          <Text style={styles.heroMini}>IMPORT PREVIEW</Text>
          <Text style={styles.heroTitle}>Check Import</Text>
          <Text style={styles.heroSub}>
            Process the file once, then review rows before saving them as company staff.
          </Text>
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        {job ? (
          <>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>File Details</Text>
              <Info label="Type" value={job.import_type} />
              <Info label="File" value={job.file_name || "No file name"} />
              <Info label="Status" value={job.status || "draft"} />
              <Info label="Company" value={job.company_id} />
            </View>

            <Pressable
              onPress={processImportRows}
              disabled={processing}
              style={[styles.primaryButton, processing && styles.disabledButton]}
            >
              {processing ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.primaryButtonText}>Process File / Read CSV</Text>
              )}
            </Pressable>

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/import-rows",
                  params: { importJobId: job.id },
                })
              }
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>View Imported Rows</Text>
            </Pressable>

            <Pressable onPress={deleteJob} style={styles.deleteButton}>
              <Text style={styles.deleteButtonText}>Delete This Import Job</Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value || "—"}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f6f9ff" },
  container: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 28 },
  centerBox: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 24 },
  loadingText: { marginTop: 10, color: "#64748b", fontWeight: "700" },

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
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    marginBottom: 14,
  },
  cardTitle: {
    color: "#111827",
    fontSize: 17,
    fontWeight: "900",
    marginBottom: 12,
  },

  infoRow: {
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: "#eef4ff",
  },
  infoLabel: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 3,
  },
  infoValue: {
    color: "#081534",
    fontSize: 14,
    fontWeight: "800",
  },

  primaryButton: {
    backgroundColor: "#081534",
    padding: 14,
    borderRadius: 18,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  primaryButtonText: { color: "#ffffff", fontWeight: "900", fontSize: 15 },

  secondaryButton: {
    backgroundColor: "#e5e7eb",
    padding: 14,
    borderRadius: 18,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  secondaryButtonText: { color: "#081534", fontWeight: "900", fontSize: 15 },

  deleteButton: {
    backgroundColor: "#fee2e2",
    padding: 14,
    borderRadius: 18,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
  },
  deleteButtonText: {
    color: "#b91c1c",
    fontWeight: "900",
    fontSize: 15,
  },

  disabledButton: { opacity: 0.6 },

  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  errorTitle: { color: "#b91c1c", fontSize: 14, fontWeight: "900", marginBottom: 5 },
  errorText: { color: "#7f1d1d", fontSize: 13, lineHeight: 20, fontWeight: "700" },
});