import { router, useLocalSearchParams } from "expo-router";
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
import { supabase } from "../../src/lib/supabase";

type ImportRow = {
  id: string;
  import_job_id: string;
  company_id: string;
  row_number: number;
  raw_data?: any;
  mapped_data?: any;
  row_status?: string | null;
  error_message?: string | null;
  created_at?: string | null;
};

type RowStatus = "pending" | "approved" | "rejected";

type CompanyUnitRow = {
  id: string;
  company_id: string;
  parent_unit_id?: string | null;
  name?: string | null;
  unit_name?: string | null;
  code?: string | null;
  unit_code?: string | null;
  unit_type?: string | null;
  structure_type?: string | null;
};

function safeText(value: any) {
  return String(value ?? "").trim();
}

function getValue(row: ImportRow, key: string) {
  const mapped = row.mapped_data || {};
  const raw = row.raw_data || {};
  return safeText(mapped[key] ?? raw[key]);
}

function cleanRole(value?: string | null) {
  const safe = safeText(value).toLowerCase();
  if (!safe) return "staff";

  if (safe === "employee" || safe === "worker") return "staff";

  return safe;
}

function makeUnitCode(name: string) {
  const clean = safeText(name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  return clean || `UNIT_${Date.now()}`;
}

export default function ImportRowsScreen() {
  const params = useLocalSearchParams<{ importJobId?: string | string[] }>();

  const importJobId = Array.isArray(params.importJobId)
    ? params.importJobId[0]
    : params.importJobId || "";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [working, setWorking] = useState(false);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [errorText, setErrorText] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");

  const loadRows = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      if (!importJobId) {
        setErrorText("Missing import job ID.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data, error } = await supabase
        .from("company_import_rows")
        .select("*")
        .eq("import_job_id", importJobId)
        .order("row_number", { ascending: true })
        .order("created_at", { ascending: true });

      if (error) throw error;

      setRows((data as ImportRow[]) || []);
    } catch (error: any) {
      setErrorText(error?.message || "Could not load imported rows.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [importJobId]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  const counts = useMemo(() => {
    const pending = rows.filter((r) => (r.row_status || "pending") === "pending").length;
    const approved = rows.filter((r) => r.row_status === "approved").length;
    const rejected = rows.filter((r) => r.row_status === "rejected").length;

    return { pending, approved, rejected };
  }, [rows]);

  const markRow = async (
    rowId: string,
    status: RowStatus,
    errorMessage: string | null = null
  ) => {
    const { error } = await supabase
      .from("company_import_rows")
      .update({
        row_status: status,
        error_message: errorMessage,
      })
      .eq("id", rowId);

    if (error) throw error;
  };

const findUnitByName = async (companyId: string, unitName: string) => {
  const cleanName = safeText(unitName);
  if (!cleanName) return null;

  const { data: byUnitName, error: unitNameError } = await supabase
    .from("company_units")
    .select("id")
    .eq("company_id", companyId)
    .ilike("unit_name", cleanName)
    .limit(1)
    .maybeSingle();

  if (unitNameError) throw unitNameError;
  if (byUnitName?.id) return byUnitName as CompanyUnitRow;

  const { data: byName, error: nameError } = await supabase
    .from("company_units")
    .select("id")
    .eq("company_id", companyId)
    .ilike("name", cleanName)
    .limit(1)
    .maybeSingle();

  if (nameError) throw nameError;

  return (byName as CompanyUnitRow | null) || null;
};

const getOrCreateCompanyUnit = async ({
  companyId,
  name,
  parentUnitId,
  unitType,
}: {
  companyId: string;
  name: string;
  parentUnitId: string | null;
  unitType: string;
}) => {
  const cleanName = safeText(name);
  if (!cleanName) return null;

  const existing = await findUnitByName(companyId, cleanName);
  if (existing?.id) return existing.id;

  const code = makeUnitCode(cleanName);

  const insertPayload: any = {
    company_id: companyId,
    parent_unit_id: parentUnitId,
    name: cleanName,
    unit_name: cleanName,
    code,
    unit_code: code,
    unit_type: unitType,
    structure_type: "functional",
    unit_status: "active",
    is_active: true,
    created_by: currentUserId || null,
  };

  const { data, error } = await supabase
    .from("company_units")
    .insert(insertPayload)
    .select("id")
    .single();

  if (error) {
    const message = String(error.message || "").toLowerCase();

    if (message.includes("duplicate")) {
      const retry = await findUnitByName(companyId, cleanName);
      if (retry?.id) return retry.id;
    }

    throw error;
  }

  return data.id as string;
};

  const employeeAlreadyExists = async (companyId: string, email: string, phone: string) => {
    if (!email && !phone) return false;

    let query = supabase
      .from("company_members")
      .select("id")
      .eq("company_id", companyId)
      .limit(1);

    if (email) {
      query = query.ilike("email", email);
    } else {
      query = query.eq("phone", phone);
    }

    const { data, error } = await query.maybeSingle();

    if (error) throw error;
    return !!data?.id;
  };

  const createStaffFromRow = async (row: ImportRow) => {
    const fullName = getValue(row, "full_name");
    const email = getValue(row, "email").toLowerCase();
    const phone = getValue(row, "phone");
    const role = cleanRole(getValue(row, "role"));

    const mainUnitName = getValue(row, "department");
    const subUnitName = getValue(row, "unit");

    if (!fullName) throw new Error("Missing full_name.");
    if (!email && !phone) throw new Error("Missing email or phone.");

    const exists = await employeeAlreadyExists(row.company_id, email, phone);
    if (exists) throw new Error("This employee already exists in company staff.");

    const mainUnitId = mainUnitName
      ? await getOrCreateCompanyUnit({
          companyId: row.company_id,
          name: mainUnitName,
          parentUnitId: null,
          unitType: "division",
        })
      : null;

    const subUnitId = subUnitName
      ? await getOrCreateCompanyUnit({
          companyId: row.company_id,
          name: subUnitName,
          parentUnitId: mainUnitId,
          unitType: "unit",
        })
      : null;

    const payload: any = {
      company_id: row.company_id,
      user_id: null,
      full_name: fullName,
      email: email || null,
      phone: phone || null,
      role,
      member_status: "active",
      import_row_id: row.id,
    };

    if (mainUnitId) payload.department_id = mainUnitId;
    if (subUnitId) payload.unit_id = subUnitId;
    if (!subUnitId && mainUnitId) payload.unit_id = mainUnitId;

    const { error } = await supabase.from("company_members").insert(payload);

    if (error) throw error;
  };

  const approveOneRow = async (row: ImportRow) => {
    try {
      setWorking(true);

      await createStaffFromRow(row);
      await markRow(row.id, "approved", null);

      Alert.alert("Approved", "Employee added to company staff.");
      await loadRows();
    } catch (error: any) {
      const message = error?.message || "Could not approve row.";

      try {
        await markRow(row.id, "rejected", message);
      } catch {}

      Alert.alert("Approve failed", message);
      await loadRows();
    } finally {
      setWorking(false);
    }
  };

  const rejectOneRow = async (row: ImportRow) => {
    try {
      setWorking(true);
      await markRow(row.id, "rejected", "Rejected by manager.");
      await loadRows();
    } catch (error: any) {
      Alert.alert("Reject failed", error?.message || "Could not reject row.");
    } finally {
      setWorking(false);
    }
  };

  const approveAllRows = async () => {
    try {
      const pendingRows = rows.filter((r) => (r.row_status || "pending") === "pending");

      if (pendingRows.length === 0) {
        Alert.alert("Nothing to approve", "There are no pending rows.");
        return;
      }

      setWorking(true);

      let successCount = 0;
      let failedCount = 0;

      for (const row of pendingRows) {
        try {
          await createStaffFromRow(row);
          await markRow(row.id, "approved", null);
          successCount += 1;
        } catch (error: any) {
          failedCount += 1;
          await markRow(row.id, "rejected", error?.message || "Could not approve row.");
        }
      }

      const jobStatus = failedCount > 0 ? "completed_with_errors" : "completed";

      await supabase
        .from("company_import_jobs")
        .update({
          status: jobStatus,
          success_rows: successCount,
          failed_rows: failedCount,
          total_rows: pendingRows.length,
          error_message: failedCount > 0 ? `${failedCount} rows failed.` : null,
        })
        .eq("id", importJobId);

      Alert.alert("Done", `${successCount} employees added. ${failedCount} failed.`);
      await loadRows();
    } catch (error: any) {
      Alert.alert("Approve all failed", error?.message || "Could not approve all rows.");
    } finally {
      setWorking(false);
    }
  };

  const deleteRow = async (rowId: string) => {
    Alert.alert("Delete row", "Remove this imported row?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            setWorking(true);

            const { error } = await supabase
              .from("company_import_rows")
              .delete()
              .eq("id", rowId);

            if (error) throw error;

            setRows((prev) => prev.filter((row) => row.id !== rowId));
          } catch (error: any) {
            Alert.alert("Delete failed", error?.message || "Could not delete row.");
          } finally {
            setWorking(false);
          }
        },
      },
    ]);
  };

  const finishImport = async () => {
    try {
      if (!importJobId) return;

      const hasRejected = rows.some((r) => r.row_status === "rejected");
      const hasPending = rows.some((r) => (r.row_status || "pending") === "pending");

      const status = hasPending
        ? "pending"
        : hasRejected
        ? "completed_with_errors"
        : "completed";

      const { error } = await supabase
        .from("company_import_jobs")
        .update({
          status,
          total_rows: rows.length,
          success_rows: rows.filter((r) => r.row_status === "approved").length,
          failed_rows: rows.filter((r) => r.row_status === "rejected").length,
        })
        .eq("id", importJobId);

      if (error) throw error;

      Alert.alert("Import updated", "You can now check Company staff count.");
      router.back();
    } catch (error: any) {
      Alert.alert("Failed", error?.message || "Could not finish import.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading imported rows...</Text>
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
              loadRows();
            }}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>IMPORT ROWS</Text>
          <Text style={styles.heroTitle}>Imported Employees</Text>
          <Text style={styles.heroSub}>
            Check imported rows, then approve them into real company staff.
          </Text>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statPill}>
            <Text style={styles.statValue}>{rows.length}</Text>
            <Text style={styles.statLabel}>Rows</Text>
          </View>

          <View style={styles.statPill}>
            <Text style={styles.statValue}>{counts.pending}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>

          <View style={styles.statPill}>
            <Text style={styles.statValue}>{counts.approved}</Text>
            <Text style={styles.statLabel}>Approved</Text>
          </View>

          <View style={styles.statPill}>
            <Text style={styles.statValue}>{counts.rejected}</Text>
            <Text style={styles.statLabel}>Rejected</Text>
          </View>
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        {rows.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No rows found</Text>
            <Text style={styles.emptyText}>
              Go back to Import Preview and press Process File / Read CSV first.
            </Text>
          </View>
        ) : (
          <>
            <Pressable
              onPress={approveAllRows}
              disabled={working}
              style={[styles.primaryButton, working && styles.disabledButton]}
            >
              {working ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.primaryButtonText}>Approve All Rows</Text>
              )}
            </Pressable>

            {rows.map((row) => {
              const status = (row.row_status || "pending") as RowStatus;

              return (
                <View key={row.id} style={styles.rowCard}>
                  <View style={styles.rowTop}>
                    <Text style={styles.rowNumber}>Row {row.row_number}</Text>
                    <Text
                      style={[
                        styles.statusBadge,
                        status === "approved" && styles.statusApproved,
                        status === "rejected" && styles.statusRejected,
                      ]}
                    >
                      {status}
                    </Text>
                  </View>

                  <Info label="Full name" value={getValue(row, "full_name")} />
                  <Info label="Email" value={getValue(row, "email")} />
                  <Info label="Phone" value={getValue(row, "phone")} />
                  <Info label="Role" value={getValue(row, "role")} />
                  <Info label="Main Unit" value={getValue(row, "department")} />
                  <Info label="Sub Unit" value={getValue(row, "unit")} />
                  <Info label="Manager email" value={getValue(row, "manager_email")} />

                  {!!row.error_message ? (
                    <Text style={styles.rowError}>{row.error_message}</Text>
                  ) : null}

                  <View style={styles.actionRow}>
                    <Pressable
                      onPress={() => approveOneRow(row)}
                      disabled={working || status === "approved"}
                      style={[
                        styles.approveButton,
                        (working || status === "approved") && styles.disabledLightButton,
                      ]}
                    >
                      <Text style={styles.approveButtonText}>Approve</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => rejectOneRow(row)}
                      disabled={working}
                      style={[styles.rejectButton, working && styles.disabledLightButton]}
                    >
                      <Text style={styles.rejectButtonText}>Reject</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => deleteRow(row.id)}
                      disabled={working}
                      style={[styles.deleteButton, working && styles.disabledLightButton]}
                    >
                      <Text style={styles.deleteButtonText}>Delete</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}

            <Pressable onPress={finishImport} style={styles.finalButton}>
              <Text style={styles.finalButtonText}>Finish Checking Import</Text>
            </Pressable>
          </>
        )}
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
  disabledButton: {
    opacity: 0.65,
  },
  disabledLightButton: {
    opacity: 0.45,
  },
  rowCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    padding: 14,
    marginBottom: 14,
  },
  rowTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  rowNumber: {
    color: "#081534",
    fontSize: 16,
    fontWeight: "900",
  },
  statusBadge: {
    overflow: "hidden",
    backgroundColor: "#fff7ed",
    color: "#9a3412",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  statusApproved: {
    backgroundColor: "#ecfdf5",
    color: "#166534",
  },
  statusRejected: {
    backgroundColor: "#fef2f2",
    color: "#b91c1c",
  },
  infoRow: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#eef4ff",
  },
  infoLabel: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "900",
    marginBottom: 3,
  },
  infoValue: {
    color: "#081534",
    fontSize: 14,
    fontWeight: "800",
  },
  rowError: {
    marginTop: 10,
    color: "#b91c1c",
    fontSize: 12,
    fontWeight: "800",
  },
  actionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 12,
  },
  approveButton: {
    flex: 1,
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#86efac",
    borderRadius: 14,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  approveButtonText: {
    color: "#166534",
    fontSize: 12,
    fontWeight: "900",
  },
  rejectButton: {
    flex: 1,
    backgroundColor: "#fff7ed",
    borderWidth: 1,
    borderColor: "#fdba74",
    borderRadius: 14,
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
  },
  rejectButtonText: {
    color: "#9a3412",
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
  finalButton: {
    backgroundColor: "#3556a8",
    borderRadius: 18,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  finalButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
});