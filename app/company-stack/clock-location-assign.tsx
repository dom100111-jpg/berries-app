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
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

type MemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role?: string | null;
  member_status?: string | null;
};

type ClockLocationRow = {
  id: string;
  company_id: string;
  location_name: string;
  location_type?: string | null;
  address?: string | null;
  radius_meters?: number | string | null;
  is_active?: boolean | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id?: string | null;
  role?: string | null;
  title?: string | null;
  member_status?: string | null;
  full_name?: string | null;
};

type UnitRow = {
  id: string;
  unit_name?: string | null;
  unit_code?: string | null;
  hierarchy_code?: string | null;
};

type AssignmentRow = {
  id: string;
  company_id: string;
  location_id: string;
  company_member_id?: string | null;
  member_user_id?: string | null;
  unit_id?: string | null;
  assignment_type?: string | null;
  is_active?: boolean | null;
  created_at?: string | null;
};

const canManageRole = (role?: string | null) =>
  ["ceo", "owner", "director", "admin", "hr", "manager"].includes(
    String(role || "").toLowerCase()
  );

export default function ClockLocationAssignScreen() {
  const params = useLocalSearchParams<{ locationId?: string | string[] }>();
  const paramLocationId = Array.isArray(params.locationId)
    ? params.locationId[0]
    : params.locationId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [myMember, setMyMember] = useState<MemberRow | null>(null);
  const [locations, setLocations] = useState<ClockLocationRow[]>([]);
  const [members, setMembers] = useState<CompanyMemberRow[]>([]);
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);

  const [selectedLocationId, setSelectedLocationId] = useState(paramLocationId || "");
  const [mode, setMode] = useState<"employee" | "unit">("employee");
  const [searchText, setSearchText] = useState("");

  const canManage = useMemo(() => canManageRole(myMember?.role), [myMember?.role]);

  const selectedLocation = useMemo(
    () => locations.find((item) => item.id === selectedLocationId) || null,
    [locations, selectedLocationId]
  );

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const uid = authData.user?.id;
      if (!uid) throw new Error("No logged in user found.");

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) throw memberError;
      if (!memberRow) throw new Error("No active company membership found.");

      setMyMember(memberRow as MemberRow);

      const [
        { data: locationRows, error: locationError },
        { data: memberRows, error: membersError },
        { data: unitRows, error: unitsError },
        { data: assignmentRows, error: assignmentsError },
      ] = await Promise.all([
        supabase
          .from("work_clock_locations")
          .select("id, company_id, location_name, location_type, address, radius_meters, is_active")
          .eq("company_id", memberRow.company_id)
          .eq("is_active", true)
          .order("location_name", { ascending: true }),

        supabase
          .from("company_members")
          .select("id, company_id, user_id, role, title, member_status")
          .eq("company_id", memberRow.company_id)
          .eq("member_status", "active")
          .order("created_at", { ascending: false }),

        supabase
          .from("company_units")
          .select("id, unit_name, unit_code, hierarchy_code")
          .eq("company_id", memberRow.company_id)
          .eq("is_active", true)
          .order("hierarchy_code", { ascending: true }),

        supabase
          .from("work_clock_location_assignments")
          .select(
            "id, company_id, location_id, company_member_id, member_user_id, unit_id, assignment_type, is_active, created_at"
          )
          .eq("company_id", memberRow.company_id)
          .eq("is_active", true),
      ]);

      if (locationError) throw locationError;
      if (membersError) throw membersError;
      if (unitsError) throw unitsError;
      if (assignmentsError) throw assignmentsError;

      const safeMembers = ((memberRows as CompanyMemberRow[]) || []).filter(
        (m) => !!m.user_id
      );

      const userIds = safeMembers.map((m) => m.user_id).filter(Boolean) as string[];
      const profileMap: Record<string, string> = {};

      if (userIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", userIds);

        for (const p of profileRows || []) {
          profileMap[p.id] = p.full_name || "";
        }
      }

      const mergedMembers = safeMembers.map((m) => ({
        ...m,
        full_name: m.user_id ? profileMap[m.user_id] || null : null,
      }));

      const safeLocations = (locationRows as ClockLocationRow[]) || [];

      setLocations(safeLocations);
      setMembers(mergedMembers);
      setUnits((unitRows as UnitRow[]) || []);
      setAssignments((assignmentRows as AssignmentRow[]) || []);

      if (!selectedLocationId && safeLocations[0]?.id) {
        setSelectedLocationId(safeLocations[0].id);
      }
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load assignment data.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedLocationId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const filteredMembers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return members;

    return members.filter((member) => {
      const haystack = [member.full_name, member.role, member.title, member.user_id]
        .join(" ")
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [members, searchText]);

  const filteredUnits = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return units;

    return units.filter((unit) => {
      const haystack = [unit.unit_name, unit.unit_code, unit.hierarchy_code]
        .join(" ")
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [units, searchText]);

  const isMemberAssigned = (companyMemberId: string) =>
    assignments.some(
      (item) =>
        item.location_id === selectedLocationId &&
        item.company_member_id === companyMemberId &&
        item.is_active
    );

  const isUnitAssigned = (unitId: string) =>
    assignments.some(
      (item) =>
        item.location_id === selectedLocationId &&
        item.unit_id === unitId &&
        item.is_active
    );

  const assignMember = async (target: CompanyMemberRow) => {
    if (!canManage || !myMember?.company_id || !selectedLocationId) return;

    try {
      setSaving(true);

      const existing = assignments.find(
        (item) =>
          item.location_id === selectedLocationId &&
          item.company_member_id === target.id
      );

      if (existing?.id) {
        const { error } = await supabase
          .from("work_clock_location_assignments")
          .update({
            is_active: true,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);

        if (error) throw error;
      } else {
        const { error } = await supabase.from("work_clock_location_assignments").insert({
          company_id: myMember.company_id,
          location_id: selectedLocationId,
          company_member_id: target.id,
          member_user_id: target.user_id || null,
          unit_id: null,
          assignment_type: "employee",
          is_active: true,
          created_by: myMember.user_id,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });

        if (error) throw error;
      }

      await loadData();
    } catch (err: any) {
      Alert.alert("Assign failed", err?.message || "Could not assign employee.");
    } finally {
      setSaving(false);
    }
  };

  const assignUnit = async (target: UnitRow) => {
    if (!canManage || !myMember?.company_id || !selectedLocationId) return;

    try {
      setSaving(true);

      const existing = assignments.find(
        (item) => item.location_id === selectedLocationId && item.unit_id === target.id
      );

      if (existing?.id) {
        const { error } = await supabase
          .from("work_clock_location_assignments")
          .update({
            is_active: true,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);

        if (error) throw error;
      } else {
        const { error } = await supabase.from("work_clock_location_assignments").insert({
          company_id: myMember.company_id,
          location_id: selectedLocationId,
          company_member_id: null,
          member_user_id: null,
          unit_id: target.id,
          assignment_type: "unit",
          is_active: true,
          created_by: myMember.user_id,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });

        if (error) throw error;
      }

      await loadData();
    } catch (err: any) {
      Alert.alert("Assign failed", err?.message || "Could not assign unit.");
    } finally {
      setSaving(false);
    }
  };

  const removeAssignment = async (assignment: AssignmentRow) => {
    try {
      setSaving(true);

      const { error } = await supabase
        .from("work_clock_location_assignments")
        .update({
          is_active: false,
          updated_at: new Date().toISOString(),
        })
        .eq("id", assignment.id);

      if (error) throw error;

      await loadData();
    } catch (err: any) {
      Alert.alert("Remove failed", err?.message || "Could not remove assignment.");
    } finally {
      setSaving(false);
    }
  };

  const activeAssignmentsForLocation = useMemo(
    () => assignments.filter((item) => item.location_id === selectedLocationId),
    [assignments, selectedLocationId]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.bgCircleOne} />
        <View style={styles.centerBox}>
          <ActivityIndicator color="#2563eb" />
          <Text style={styles.loadingText}>Loading assignments...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.bgCircleOne} />
      <View style={styles.bgCircleTwo} />

      <View style={styles.topBar}>
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/clock-locations");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <Text style={styles.topTitle}>Assign Clock</Text>

        <Pressable
          onPress={() => router.push("/company-stack/clock-locations")}
          style={styles.topSmallButton}
        >
          <Text style={styles.topSmallText}>Locations</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {!canManage ? (
          <Text style={styles.noticeText}>Only permitted managers can assign clock locations.</Text>
        ) : null}

        <Text style={styles.sectionTitle}>Location</Text>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
          {locations.length === 0 ? (
            <Text style={styles.emptyText}>No active locations yet.</Text>
          ) : (
            locations.map((item) => {
              const active = item.id === selectedLocationId;

              return (
                <Pressable
                  key={item.id}
                  onPress={() => setSelectedLocationId(item.id)}
                  style={[styles.locationChip, active && styles.locationChipActive]}
                >
                  <Text style={[styles.locationChipText, active && styles.locationChipTextActive]}>
                    {item.location_name}
                  </Text>
                </Pressable>
              );
            })
          )}
        </ScrollView>

        {selectedLocation ? (
          <View style={styles.selectedBlock}>
            <Text style={styles.selectedName}>{selectedLocation.location_name}</Text>
            <Text style={styles.selectedSub}>
              {selectedLocation.location_type || "location"} |{" "}
              {selectedLocation.radius_meters || 0}m
            </Text>
            {!!selectedLocation.address ? (
              <Text style={styles.selectedAddress}>{selectedLocation.address}</Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.modeRow}>
          <Pressable
            onPress={() => setMode("employee")}
            style={[styles.modeButton, mode === "employee" && styles.modeButtonActive]}
          >
            <Text style={[styles.modeText, mode === "employee" && styles.modeTextActive]}>
              Employees
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setMode("unit")}
            style={[styles.modeButton, mode === "unit" && styles.modeButtonActive]}
          >
            <Text style={[styles.modeText, mode === "unit" && styles.modeTextActive]}>Units</Text>
          </Pressable>
        </View>

        <TextInput
          value={searchText}
          onChangeText={setSearchText}
          placeholder={mode === "employee" ? "Search employee" : "Search unit"}
          placeholderTextColor="#7c8aa5"
          style={styles.searchInput}
        />

        {mode === "employee" ? (
          <>
            <Text style={styles.sectionTitle}>Employees</Text>

            {filteredMembers.length === 0 ? (
              <Text style={styles.emptyText}>No employees found.</Text>
            ) : (
              filteredMembers.map((item) => {
                const assigned = isMemberAssigned(item.id);
                const displayName = item.full_name || item.title || item.user_id || "Employee";

                return (
                  <View key={item.id} style={styles.personRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.personName}>{displayName}</Text>
                      <Text style={styles.personSub}>
                        {item.role || "member"} {item.title ? `| ${item.title}` : ""}
                      </Text>
                    </View>

                    <Pressable
                      disabled={!canManage || saving || assigned || !selectedLocationId}
                      onPress={() => assignMember(item)}
                      style={[
                        styles.assignButton,
                        assigned && styles.assignedButton,
                        (!canManage || !selectedLocationId) && { opacity: 0.45 },
                      ]}
                    >
                      <Text style={[styles.assignButtonText, assigned && styles.assignedText]}>
                        {assigned ? "Assigned" : "Assign"}
                      </Text>
                    </Pressable>
                  </View>
                );
              })
            )}
          </>
        ) : (
          <>
            <Text style={styles.sectionTitle}>Units</Text>

            {filteredUnits.length === 0 ? (
              <Text style={styles.emptyText}>No units found.</Text>
            ) : (
              filteredUnits.map((item) => {
                const assigned = isUnitAssigned(item.id);

                return (
                  <View key={item.id} style={styles.personRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.personName}>{item.unit_name || "Unit"}</Text>
                      <Text style={styles.personSub}>
                        {item.hierarchy_code || item.unit_code || "No code"}
                      </Text>
                    </View>

                    <Pressable
                      disabled={!canManage || saving || assigned || !selectedLocationId}
                      onPress={() => assignUnit(item)}
                      style={[
                        styles.assignButton,
                        assigned && styles.assignedButton,
                        (!canManage || !selectedLocationId) && { opacity: 0.45 },
                      ]}
                    >
                      <Text style={[styles.assignButtonText, assigned && styles.assignedText]}>
                        {assigned ? "Assigned" : "Assign"}
                      </Text>
                    </Pressable>
                  </View>
                );
              })
            )}
          </>
        )}

        <Text style={[styles.sectionTitle, { marginTop: 18 }]}>Current assignments</Text>

        {activeAssignmentsForLocation.length === 0 ? (
          <Text style={styles.emptyText}>No assignments for this location yet.</Text>
        ) : (
          activeAssignmentsForLocation.map((item) => {
            const member = item.company_member_id
              ? members.find((m) => m.id === item.company_member_id)
              : null;

            const unit = item.unit_id ? units.find((u) => u.id === item.unit_id) : null;

            const title =
              item.assignment_type === "unit"
                ? unit?.unit_name || "Unit"
                : member?.full_name || member?.title || member?.user_id || "Employee";

            return (
              <View key={item.id} style={styles.currentRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.currentName}>{title}</Text>
                  <Text style={styles.currentSub}>{item.assignment_type || "assignment"}</Text>
                </View>

                {canManage ? (
                  <Pressable
                    onPress={() => removeAssignment(item)}
                    disabled={saving}
                    style={styles.removeButton}
                  >
                    <Text style={styles.removeText}>Remove</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })
        )}

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#eef7ff" },
  bgCircleOne: {
    position: "absolute",
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: "rgba(125,211,252,0.28)",
    top: -90,
    right: -80,
  },
  bgCircleTwo: {
    position: "absolute",
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(186,230,253,0.42)",
    bottom: 80,
    left: -120,
  },
  centerBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 10, color: "#64748b", fontWeight: "800" },
  topBar: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.35)",
    backgroundColor: "rgba(238,247,255,0.96)",
    flexDirection: "row",
    alignItems: "center",
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "rgba(255,255,255,0.85)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.70)",
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonText: { color: "#0f172a", fontSize: 30, fontWeight: "800", marginTop: -3 },
  topTitle: { flex: 1, textAlign: "center", color: "#0f172a", fontSize: 18, fontWeight: "900" },
  topSmallButton: {
    borderRadius: 18,
    backgroundColor: "#2563eb",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  topSmallText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  content: { padding: 14, paddingBottom: 36 },
  noticeText: { color: "#64748b", fontSize: 12, fontWeight: "800", marginBottom: 14 },
  sectionTitle: { color: "#0f172a", fontSize: 15, fontWeight: "900", marginBottom: 10 },
  emptyText: { color: "#64748b", fontSize: 13, fontWeight: "800", marginBottom: 12 },
  locationChip: {
    marginRight: 8,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 9,
    backgroundColor: "rgba(255,255,255,0.68)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.65)",
  },
  locationChipActive: {
    backgroundColor: "#2563eb",
    borderColor: "#2563eb",
  },
  locationChipText: { color: "#1d4ed8", fontSize: 12, fontWeight: "900" },
  locationChipTextActive: { color: "#fff" },
  selectedBlock: {
    marginBottom: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.25)",
  },
  selectedName: { color: "#0f172a", fontSize: 16, fontWeight: "900" },
  selectedSub: { color: "#2563eb", fontSize: 12, fontWeight: "900", marginTop: 3 },
  selectedAddress: { color: "#64748b", fontSize: 12, fontWeight: "700", marginTop: 3 },
  modeRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  modeButton: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.68)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.65)",
  },
  modeButtonActive: { backgroundColor: "#0f172a", borderColor: "#0f172a" },
  modeText: { color: "#1d4ed8", fontSize: 12, fontWeight: "900" },
  modeTextActive: { color: "#fff" },
  searchInput: {
    minHeight: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.68)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.65)",
    paddingHorizontal: 14,
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 14,
  },
  personRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.28)",
  },
  personName: { color: "#0f172a", fontSize: 14, fontWeight: "900" },
  personSub: { color: "#64748b", fontSize: 11, fontWeight: "800", marginTop: 3 },
  assignButton: {
    borderRadius: 999,
    backgroundColor: "#2563eb",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  assignedButton: {
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#86efac",
  },
  assignButtonText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  assignedText: { color: "#166534" },
  currentRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.22)",
  },
  currentName: { color: "#0f172a", fontSize: 13, fontWeight: "900" },
  currentSub: { color: "#64748b", fontSize: 11, fontWeight: "800", marginTop: 2 },
  removeButton: {
    borderRadius: 999,
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  removeText: { color: "#b91c1c", fontSize: 11, fontWeight: "900" },
  errorBox: {
    marginTop: 16,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.92)",
    borderRadius: 18,
    padding: 14,
  },
  errorText: { color: "#7f1d1d", fontWeight: "800", lineHeight: 20 },
});