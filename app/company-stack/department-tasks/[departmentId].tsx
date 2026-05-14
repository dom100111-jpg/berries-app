import { supabase } from "../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type DepartmentRow = {
  id: string;
  company_id: string;
  name: string;
};

type CompanyUnitRow = {
  id: string;
  company_id: string;
  parent_unit_id: string | null;
  unit_name: string;
  unit_code: string | null;
  unit_type: string;
  structure_type: string;
  description?: string | null;
  hierarchy_code?: string | null;
  level_no?: number | null;
  department_id?: string | null;
};

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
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
          fontSize: 18,
          fontWeight: "900",
          color: "#0f172a",
          marginBottom: 12,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export default function DepartmentTasksScreen() {
  const { departmentId } = useLocalSearchParams<{ departmentId: string }>();

  const [loading, setLoading] = useState(true);
  const [department, setDepartment] = useState<DepartmentRow | null>(null);
  const [linkedUnits, setLinkedUnits] = useState<CompanyUnitRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const loadData = async () => {
    if (!departmentId) {
      setErrorText("Missing department ID.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setErrorText("");

      const { data: deptData, error: deptError } = await supabase
        .from("departments")
        .select("id, company_id, name")
        .eq("id", departmentId)
        .limit(1)
        .maybeSingle();

      if (deptError) {
        setErrorText(`Department error: ${deptError.message}`);
        setLoading(false);
        return;
      }

      if (!deptData) {
        setErrorText("Department not found.");
        setLoading(false);
        return;
      }

      setDepartment(deptData as DepartmentRow);

      // First try units linked directly by department_id
      const { data: directUnits, error: directUnitsError } = await supabase
        .from("company_units")
        .select(
          "id, company_id, parent_unit_id, unit_name, unit_code, unit_type, structure_type, description, hierarchy_code, level_no, department_id"
        )
        .eq("company_id", deptData.company_id)
        .eq("department_id", departmentId)
        .order("level_no", { ascending: true });

      if (directUnitsError) {
        setErrorText(`Units error: ${directUnitsError.message}`);
        setLoading(false);
        return;
      }

      const safeDirectUnits = (directUnits as CompanyUnitRow[]) ?? [];

      if (safeDirectUnits.length > 0) {
        setLinkedUnits(safeDirectUnits);
        setLoading(false);
        return;
      }

      // Fallback: try units that match department name
      const { data: fallbackUnits, error: fallbackUnitsError } = await supabase
        .from("company_units")
        .select(
          "id, company_id, parent_unit_id, unit_name, unit_code, unit_type, structure_type, description, hierarchy_code, level_no, department_id"
        )
        .eq("company_id", deptData.company_id)
        .ilike("unit_name", `%${deptData.name}%`)
        .order("level_no", { ascending: true });

      if (fallbackUnitsError) {
        setErrorText(`Units fallback error: ${fallbackUnitsError.message}`);
        setLoading(false);
        return;
      }

      setLinkedUnits((fallbackUnits as CompanyUnitRow[]) ?? []);
      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Something went wrong.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [departmentId]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else {
              router.replace({
                pathname: "/company-stack/department/[departmentId]",
                params: { departmentId: departmentId ?? "" },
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
            fontSize: 32,
            fontWeight: "900",
            color: "#0f172a",
            textAlign: "center",
            marginBottom: 6,
          }}
        >
          {department?.name ?? "Department"}
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            textAlign: "center",
            marginBottom: 18,
          }}
        >
          Unit task engine only
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading units...
            </Text>
          </View>
        ) : (
          <>
            <Card title="Department Tasks Moved">
              <Text
                style={{
                  color: "#374151",
                  fontSize: 16,
                  lineHeight: 24,
                  marginBottom: 14,
                }}
              >
                Tasks for this department are now handled under Units only.
                Department tasks are no longer the active task engine.
              </Text>

              <Text
                style={{
                  color: "#374151",
                  fontSize: 16,
                  lineHeight: 24,
                  marginBottom: 16,
                }}
              >
                Use the linked unit below to create tasks, submit proofs, review work,
                and follow reporting-line approvals.
              </Text>

              <Pressable
                onPress={() => router.push("/company-stack/units")}
                style={{
                  backgroundColor: "#081534",
                  borderRadius: 18,
                  paddingVertical: 16,
                  alignItems: "center",
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
                  Open All Units
                </Text>
              </Pressable>
            </Card>

            <Card title={`Linked Units (${linkedUnits.length})`}>
              {linkedUnits.length === 0 ? (
                <>
                  <Text
                    style={{
                      color: "#6b7280",
                      fontSize: 16,
                      lineHeight: 24,
                      marginBottom: 14,
                    }}
                  >
                    No linked unit was found automatically for this department yet.
                  </Text>

                  <Pressable
                    onPress={() => router.push("/company-stack/units")}
                    style={{
                      backgroundColor: "#fff",
                      borderRadius: 18,
                      paddingVertical: 16,
                      alignItems: "center",
                      borderWidth: 1,
                      borderColor: "#d1d5db",
                    }}
                  >
                    <Text style={{ color: "#081534", fontWeight: "900", fontSize: 16 }}>
                      Go to Units
                    </Text>
                  </Pressable>
                </>
              ) : (
                linkedUnits.map((unit, index) => (
                  <Pressable
                    key={unit.id}
                    onPress={() =>
                      router.push({
                        pathname: "/company-stack/unit/[unitId]",
                        params: { unitId: unit.id },
                      })
                    }
                    style={{
                      paddingVertical: 14,
                      borderBottomWidth: index === linkedUnits.length - 1 ? 0 : 1,
                      borderBottomColor: "#eef2f7",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 17,
                        fontWeight: "800",
                        color: "#111827",
                        marginBottom: 4,
                      }}
                    >
                      {unit.unit_name}
                    </Text>

                    <Text style={{ color: "#6b7280", fontSize: 13, marginBottom: 4 }}>
                      {unit.hierarchy_code || unit.unit_code || unit.unit_type || "Unit"}
                    </Text>

                    <Text style={{ color: "#081534", fontWeight: "800" }}>
                      Open Unit →
                    </Text>
                  </Pressable>
                ))
              )}
            </Card>

            {!!errorText && (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: "#fecaca",
                  backgroundColor: "#fef2f2",
                  borderRadius: 24,
                  padding: 20,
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
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}