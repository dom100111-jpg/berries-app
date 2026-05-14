import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type AssignmentRow = {
  id: string;
  company_id: string;
  unit_id: string;
  company_member_id: string;
  user_id: string;
  assignment_role: string;
  is_primary: boolean;
  member_status: string;
};

type UnitRow = {
  id: string;
  company_id: string;
  parent_unit_id: string | null;
  unit_name: string;
  unit_code: string | null;
  unit_type: string;
  structure_type: string;
  hierarchy_code?: string | null;
  level_no?: number | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
  city?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 999,
        backgroundColor: active ? "#081534" : "#fff",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#d1d5db",
        marginRight: 10,
        marginBottom: 10,
      }}
    >
      <Text
        style={{
          color: active ? "#fff" : "#111827",
          fontWeight: "800",
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function TransferUnitMemberScreen() {
  const params = useLocalSearchParams<{
    unitMemberId?: string | string[];
    currentUnitId?: string | string[];
  }>();

  const unitMemberId =
    typeof params.unitMemberId === "string"
      ? params.unitMemberId
      : Array.isArray(params.unitMemberId)
      ? params.unitMemberId[0]
      : "";

  const currentUnitId =
    typeof params.currentUnitId === "string"
      ? params.currentUnitId
      : Array.isArray(params.currentUnitId)
      ? params.currentUnitId[0]
      : "";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [viewerMembership, setViewerMembership] = useState<CompanyMemberRow | null>(
    null
  );
  const [assignment, setAssignment] = useState<AssignmentRow | null>(null);
  const [currentUnit, setCurrentUnit] = useState<UnitRow | null>(null);
  const [memberName, setMemberName] = useState("User");
  const [memberCity, setMemberCity] = useState<string | null>(null);
  const [availableUnits, setAvailableUnits] = useState<UnitRow[]>([]);

  const [selectedTargetUnitId, setSelectedTargetUnitId] = useState("");
  const [selectedRole, setSelectedRole] = useState("member");
  const [makePrimary, setMakePrimary] = useState(false);

  const canManage =
    !!viewerMembership?.role &&
    ["ceo", "director", "admin", "owner", "hr", "manager"].includes(
      String(viewerMembership.role).toLowerCase()
    );

  const selectedTargetUnit = useMemo(
    () => availableUnits.find((u) => u.id === selectedTargetUnitId) || null,
    [availableUnits, selectedTargetUnitId]
  );

  const loadData = async () => {
    try {
      setErrorText("");

      if (!unitMemberId || !currentUnitId) {
        setErrorText("Missing transfer information.");
        setLoading(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user found.");
        setLoading(false);
        return;
      }

      const uid = authData.user.id;

      const { data: membershipRow, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (membershipError || !membershipRow) {
        setErrorText(membershipError?.message || "No active company membership found.");
        setLoading(false);
        return;
      }

      const safeMembership = membershipRow as CompanyMemberRow;
      setViewerMembership(safeMembership);

      const { data: assignmentRow, error: assignmentError } = await supabase
        .from("company_unit_members")
        .select(
          "id, company_id, unit_id, company_member_id, user_id, assignment_role, is_primary, member_status"
        )
        .eq("id", unitMemberId)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (assignmentError || !assignmentRow) {
        setErrorText(assignmentError?.message || "Unit member assignment not found.");
        setLoading(false);
        return;
      }

      const safeAssignment = assignmentRow as AssignmentRow;
      setAssignment(safeAssignment);
      setSelectedRole(safeAssignment.assignment_role || "member");
      setMakePrimary(!!safeAssignment.is_primary);

      const { data: currentUnitRow, error: currentUnitError } = await supabase
        .from("company_units")
        .select(
          "id, company_id, parent_unit_id, unit_name, unit_code, unit_type, structure_type, hierarchy_code, level_no"
        )
        .eq("id", currentUnitId)
        .eq("company_id", safeMembership.company_id)
        .limit(1)
        .maybeSingle();

      if (currentUnitError || !currentUnitRow) {
        setErrorText(currentUnitError?.message || "Current unit not found.");
        setLoading(false);
        return;
      }

      setCurrentUnit(currentUnitRow as UnitRow);

      const { data: targetUnits, error: targetUnitsError } = await supabase
        .from("company_units")
        .select(
          "id, company_id, parent_unit_id, unit_name, unit_code, unit_type, structure_type, hierarchy_code, level_no"
        )
        .eq("company_id", safeMembership.company_id)
        .neq("id", currentUnitId)
        .order("hierarchy_code", { ascending: true });

      if (targetUnitsError) {
        setErrorText(targetUnitsError.message);
        setLoading(false);
        return;
      }

      const safeUnits = (targetUnits as UnitRow[]) ?? [];
      setAvailableUnits(safeUnits);

      if (safeUnits.length > 0) {
        setSelectedTargetUnitId(safeUnits[0].id);
      }

      const { data: profileRow } = await supabase
        .from("profiles")
        .select("id, full_name, city")
        .eq("id", safeAssignment.user_id)
        .limit(1)
        .maybeSingle();

      const safeProfile = (profileRow as ProfileRow | null) ?? null;
      setMemberName(safeProfile?.full_name?.trim() || "User");
      setMemberCity(safeProfile?.city || null);

      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message || "Something went wrong.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [unitMemberId, currentUnitId]);

  const handleTransfer = async () => {
    if (!canManage) {
      Alert.alert("Not allowed", "You do not have permission to transfer unit members.");
      return;
    }

    if (!assignment) {
      Alert.alert("Missing assignment", "No active unit assignment found.");
      return;
    }

    if (!selectedTargetUnitId) {
      Alert.alert("Choose unit", "Please choose a target unit.");
      return;
    }

    try {
      setSaving(true);

      const { error } = await supabase.rpc("transfer_company_unit_member", {
        p_unit_member_id: assignment.id,
        p_to_unit_id: selectedTargetUnitId,
        p_new_assignment_role: selectedRole,
        p_make_primary: makePrimary,
      });

      if (error) {
        setSaving(false);
        Alert.alert("Transfer failed", error.message);
        return;
      }

      setSaving(false);
      Alert.alert(
        "Transferred",
        `${memberName} was moved successfully.`,
        [
          {
            text: "Open Target Unit",
            onPress: () => {
              router.replace({
                pathname: "/company-stack/unit/[unitId]",
                params: { unitId: selectedTargetUnitId },
              });
            },
          },
        ]
      );
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message || "Could not transfer unit member.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>Loading transfer screen...</Text>
          {!!errorText && (
            <Text
              style={{
                marginTop: 10,
                color: "#b91c1c",
                paddingHorizontal: 24,
                textAlign: "center",
              }}
            >
              {errorText}
            </Text>
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (!assignment || !currentUnit) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Text
            style={{
              fontSize: 18,
              fontWeight: "800",
              color: "#111827",
              marginBottom: 8,
            }}
          >
            Transfer information not found
          </Text>
          {!!errorText && (
            <Text style={{ color: "#7f1d1d", textAlign: "center", marginBottom: 12 }}>
              {errorText}
            </Text>
          )}
          <Pressable
            onPress={() => router.back()}
            style={{
              backgroundColor: "#081534",
              paddingHorizontal: 18,
              paddingVertical: 12,
              borderRadius: 14,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900" }}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 20 : 0}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 12,
              paddingBottom: 140,
            }}
            showsVerticalScrollIndicator={false}
          >
            <Pressable
              onPress={() => {
                if (router.canGoBack()) router.back();
                else {
                  router.replace({
                    pathname: "/company-stack/unit/[unitId]",
                    params: { unitId: currentUnit.id },
                  });
                }
              }}
              style={{
                alignSelf: "flex-start",
                marginBottom: 16,
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 14,
                backgroundColor: "#fff",
                borderWidth: 1,
                borderColor: "#e5e7eb",
              }}
            >
              <Text style={{ fontWeight: "800", color: "#111827" }}>← Back</Text>
            </Pressable>

            <Text
              style={{
                fontSize: 34,
                fontWeight: "900",
                color: "#0f172a",
                marginBottom: 6,
              }}
            >
              Transfer Unit Member
            </Text>

            <Text
              style={{
                fontSize: 15,
                lineHeight: 22,
                color: "#6b7280",
                marginBottom: 18,
              }}
            >
              Move this employee from the current unit into another unit.
            </Text>

            <View
              style={{
                backgroundColor: "#081534",
                borderRadius: 24,
                padding: 20,
                marginBottom: 16,
              }}
            >
              <Text
                style={{
                  color: "#cbd5e1",
                  fontWeight: "900",
                  fontSize: 13,
                  marginBottom: 8,
                  letterSpacing: 0.5,
                }}
              >
                EMPLOYEE TO TRANSFER
              </Text>

              <Text
                style={{
                  color: "#fff",
                  fontSize: 30,
                  fontWeight: "900",
                  marginBottom: 10,
                }}
              >
                {memberName}
              </Text>

              <Text style={{ color: "#e2e8f0", fontSize: 16, lineHeight: 24 }}>
                Current Unit: {currentUnit.unit_name}
              </Text>
              <Text style={{ color: "#e2e8f0", fontSize: 16, lineHeight: 24 }}>
                Current Role: {assignment.assignment_role}
              </Text>
              <Text style={{ color: "#e2e8f0", fontSize: 16, lineHeight: 24 }}>
                City: {memberCity || "None"}
              </Text>
            </View>

            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: 24,
                padding: 20,
                borderWidth: 1,
                borderColor: "#e5e7eb",
                marginBottom: 16,
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "900",
                  color: "#111827",
                  marginBottom: 10,
                }}
              >
                Current Assignment
              </Text>

              <Text style={{ color: "#374151", lineHeight: 26 }}>
                Unit: {currentUnit.unit_name}
              </Text>
              <Text style={{ color: "#374151", lineHeight: 26 }}>
                Hierarchy: {currentUnit.hierarchy_code || "None"}
              </Text>
              <Text style={{ color: "#374151", lineHeight: 26 }}>
                Role: {assignment.assignment_role}
              </Text>
              <Text style={{ color: "#374151", lineHeight: 26 }}>
                Primary: {assignment.is_primary ? "Yes" : "No"}
              </Text>
            </View>

            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: 24,
                padding: 20,
                borderWidth: 1,
                borderColor: "#e5e7eb",
                marginBottom: 16,
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "900",
                  color: "#111827",
                  marginBottom: 10,
                }}
              >
                Move To
              </Text>

              {availableUnits.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No other units available yet.
                </Text>
              ) : (
                <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                  {availableUnits.map((unitItem) => (
                    <Chip
                      key={unitItem.id}
                      label={`${unitItem.hierarchy_code || unitItem.unit_code || "UNIT"} • ${
                        unitItem.unit_name
                      }`}
                      active={selectedTargetUnitId === unitItem.id}
                      onPress={() => setSelectedTargetUnitId(unitItem.id)}
                    />
                  ))}
                </View>
              )}
            </View>

            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: 24,
                padding: 20,
                borderWidth: 1,
                borderColor: "#e5e7eb",
                marginBottom: 16,
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "900",
                  color: "#111827",
                  marginBottom: 8,
                }}
              >
                New Unit Role
              </Text>

              <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 10 }}>
                {["leader", "assistant_leader", "member"].map((role) => (
                  <Chip
                    key={role}
                    label={role}
                    active={selectedRole === role}
                    onPress={() => setSelectedRole(role)}
                  />
                ))}
              </View>

              <Pressable
                onPress={() => setMakePrimary((prev) => !prev)}
                style={{
                  alignSelf: "flex-start",
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 999,
                  backgroundColor: makePrimary ? "#081534" : "#fff",
                  borderWidth: 1,
                  borderColor: makePrimary ? "#081534" : "#d1d5db",
                }}
              >
                <Text
                  style={{
                    color: makePrimary ? "#fff" : "#111827",
                    fontWeight: "800",
                  }}
                >
                  {makePrimary ? "Primary Unit: Yes" : "Set As Primary Unit"}
                </Text>
              </Pressable>
            </View>

            {selectedTargetUnit ? (
              <View
                style={{
                  backgroundColor: "#fff",
                  borderRadius: 24,
                  padding: 20,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  marginBottom: 16,
                }}
              >
                <Text
                  style={{
                    fontSize: 16,
                    fontWeight: "900",
                    color: "#111827",
                    marginBottom: 8,
                  }}
                >
                  Transfer Preview
                </Text>

                <Text style={{ color: "#374151", lineHeight: 26 }}>
                  Target Unit: {selectedTargetUnit.unit_name}
                </Text>
                <Text style={{ color: "#374151", lineHeight: 26 }}>
                  Target Code: {selectedTargetUnit.hierarchy_code || "None"}
                </Text>
                <Text style={{ color: "#374151", lineHeight: 26 }}>
                  New Role: {selectedRole}
                </Text>
                <Text style={{ color: "#374151", lineHeight: 26 }}>
                  Primary: {makePrimary ? "Yes" : "No"}
                </Text>
              </View>
            ) : null}

            <Pressable
              onPress={handleTransfer}
              disabled={saving || !canManage || !selectedTargetUnitId}
              style={{
                backgroundColor: "#081534",
                borderRadius: 20,
                paddingVertical: 16,
                alignItems: "center",
                opacity: saving || !canManage || !selectedTargetUnitId ? 0.7 : 1,
              }}
            >
              {saving ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontSize: 16, fontWeight: "900" }}>
                  Transfer Member
                </Text>
              )}
            </Pressable>

            {!!errorText && (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: "#fecaca",
                  backgroundColor: "#fef2f2",
                  borderRadius: 24,
                  padding: 20,
                  marginTop: 16,
                }}
              >
                <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
                  Error
                </Text>
                <Text style={{ color: "#7f1d1d", fontSize: 16, lineHeight: 22 }}>
                  {errorText}
                </Text>
              </View>
            )}
          </ScrollView>
        </TouchableWithoutFeedback>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}