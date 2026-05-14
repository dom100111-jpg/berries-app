import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type ParentUnitRow = {
  id: string;
  unit_name: string;
  unit_code: string | null;
  hierarchy_code: string | null;
  level_no: number | null;
  focus_code?: string | null;
  structure_type?: string | null;
};

function cleanCodePart(value: string) {
  return value
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "-")
    .replace(/[^A-Z0-9_-]/g, "");
}

function SmallChip({
  label,
  active,
  onPress,
  disabled = false,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={{
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 999,
        backgroundColor: active ? "#081534" : "rgba(255,255,255,0.72)",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#c9dcff",
        marginRight: 8,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Text
        style={{
          color: active ? "#fff" : "#081534",
          fontWeight: "900",
          fontSize: 13,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function FormLine({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: "rgba(201,220,255,0.9)",
        paddingVertical: 13,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text
          style={{
            width: 86,
            color: "#081534",
            fontWeight: "900",
            fontSize: 14,
          }}
        >
          {label}
        </Text>

        <View style={{ flex: 1 }}>{children}</View>
      </View>
    </View>
  );
}

export default function CreateUnitScreen() {
  const params = useLocalSearchParams<{
    parentUnitId?: string;
    parentUnitName?: string;
    parentHierarchyCode?: string;
    parentLevelNo?: string;
    parentFocusCode?: string;
    parentStructureType?: string;
  }>();

  const isChildMode = !!params.parentUnitId;
  const scrollRef = useRef<ScrollView | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);

  const [unitName, setUnitName] = useState("");
  const [unitCode, setUnitCode] = useState("");
  const [description, setDescription] = useState("");
  const [unitType, setUnitType] = useState("department");
  const [structureType, setStructureType] = useState(
    params.parentStructureType || "functional"
  );
  const [focusCode, setFocusCode] = useState(params.parentFocusCode || "A");

  const [parentUnits, setParentUnits] = useState<ParentUnitRow[]>([]);
  const [selectedParentId, setSelectedParentId] = useState<string | null>(
    params.parentUnitId || null
  );

  const unitTypes = ["department", "division", "team", "office", "branch"];
  const structureTypes = ["functional", "divisional", "matrix", "flat"];

  const selectedParent = useMemo(() => {
    if (!selectedParentId) return null;
    return parentUnits.find((u) => u.id === selectedParentId) ?? null;
  }, [parentUnits, selectedParentId]);

  const previewHierarchyCode = useMemo(() => {
    const cleanedFocus = cleanCodePart(focusCode || "A") || "A";
    const cleanedUnitCode = cleanCodePart(unitCode || unitName || "UNIT") || "UNIT";

    if (selectedParent?.hierarchy_code) {
      return `${selectedParent.hierarchy_code}-${cleanedUnitCode}`;
    }

    return `${cleanedFocus}-${cleanedUnitCode}`;
  }, [focusCode, unitCode, unitName, selectedParent]);

  const previewLevelNo = useMemo(() => {
    const parentLevel = Number(selectedParent?.level_no || 0);
    return selectedParent ? parentLevel + 1 : 1;
  }, [selectedParent]);

  const loadData = async () => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (!uid) {
        setLoading(false);
        return;
      }

      const { data: memberRow } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      setMembership(memberRow ?? null);

      if (memberRow?.company_id) {
        const { data: unitRows } = await supabase
          .from("company_units")
          .select(
            "id, unit_name, unit_code, hierarchy_code, level_no, focus_code, structure_type"
          )
          .eq("company_id", memberRow.company_id)
          .order("level_no", { ascending: true })
          .order("hierarchy_code", { ascending: true });

        const safeRows = (unitRows as ParentUnitRow[]) ?? [];
        setParentUnits(safeRows);

        if (params.parentUnitId) {
          const foundParent = safeRows.find((u) => u.id === params.parentUnitId);
          if (foundParent) {
            setSelectedParentId(foundParent.id);
            setFocusCode(foundParent.focus_code || params.parentFocusCode || "A");
            setStructureType(
              foundParent.structure_type ||
                params.parentStructureType ||
                "functional"
            );
          }
        }
      }

      setLoading(false);
    } catch {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (isChildMode && selectedParent) {
      setFocusCode(selectedParent.focus_code || params.parentFocusCode || "A");
      setStructureType(
        selectedParent.structure_type ||
          params.parentStructureType ||
          "functional"
      );
    }
  }, [
    isChildMode,
    selectedParent,
    params.parentFocusCode,
    params.parentStructureType,
  ]);

  const handleSave = async () => {
    if (!membership?.company_id) {
      Alert.alert("Missing company", "No active company found.");
      return;
    }

    if (!unitName.trim()) {
      Alert.alert("Missing name", "Enter unit name.");
      return;
    }

    const cleanedFocus = cleanCodePart(focusCode || "A") || "A";
    const cleanedUnitCode = cleanCodePart(unitCode || unitName || "UNIT") || "UNIT";

    const hierarchyCode = selectedParent?.hierarchy_code
      ? `${selectedParent.hierarchy_code}-${cleanedUnitCode}`
      : `${cleanedFocus}-${cleanedUnitCode}`;

    const levelNo = selectedParent ? Number(selectedParent.level_no || 0) + 1 : 1;

    try {
      setSaving(true);

      const { data, error } = await supabase
        .from("company_units")
        .insert({
          company_id: membership.company_id,
          name: unitName.trim(),
          unit_name: unitName.trim(),
          unit_code: cleanedUnitCode,
          unit_type: unitType,
          structure_type: structureType,
          description: description.trim() || null,
          created_by: membership.user_id,
          focus_code: cleanedFocus,
          hierarchy_code: hierarchyCode,
          level_no: levelNo,
          parent_unit_id: selectedParentId,
          is_active: true,
        })
        .select("id")
        .single();

      if (error) {
        Alert.alert("Create failed", error.message);
        return;
      }

      Keyboard.dismiss();

      router.replace({
        pathname: "/company-stack/unit/[unitId]",
        params: { unitId: data.id },
      });
    } catch (err: any) {
      Alert.alert("Error", err?.message ?? "Could not create unit.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
      <View
        style={{
          paddingHorizontal: 18,
          paddingTop: 10,
          paddingBottom: 10,
          backgroundColor: "#f6f9ff",
          borderBottomWidth: 1,
          borderBottomColor: "rgba(201,220,255,0.8)",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/units");
            }}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(255,255,255,0.78)",
              borderWidth: 1,
              borderColor: "#c9dcff",
              marginRight: 10,
            }}
          >
            <Text style={{ color: "#081534", fontSize: 28, fontWeight: "900" }}>
              ‹
            </Text>
          </Pressable>

          <Text
            style={{
              color: "#081534",
              fontSize: 22,
              fontWeight: "900",
            }}
          >
            {isChildMode ? "Add Child Unit" : "Create Unit"}
          </Text>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 14,
          paddingBottom: 120,
        }}
      >
        <View
          style={{
            backgroundColor: "rgba(90,141,238,0.12)",
            borderRadius: 26,
            borderWidth: 1,
            borderColor: "#c9dcff",
            overflow: "hidden",
          }}
        >
          <View style={{ padding: 16 }}>
            <Text
              style={{
                color: "#081534",
                fontSize: 13,
                fontWeight: "900",
                marginBottom: 8,
              }}
            >
              Preview
            </Text>

            <View
              style={{
                borderTopWidth: 1,
                borderBottomWidth: 1,
                borderColor: "rgba(201,220,255,0.9)",
                paddingVertical: 12,
              }}
            >
              <Text style={{ color: "#081534", fontSize: 16, fontWeight: "900" }}>
                {previewHierarchyCode}
              </Text>
              <Text
                style={{
                  color: "#64748b",
                  fontWeight: "800",
                  marginTop: 4,
                }}
              >
                Level {previewLevelNo} · {unitType} · {structureType}
              </Text>
            </View>
          </View>

          <View style={{ paddingHorizontal: 16 }}>
            <FormLine label="Name">
              <TextInput
                value={unitName}
                onChangeText={setUnitName}
                placeholder="Unit name"
                placeholderTextColor="#94a3b8"
                returnKeyType="next"
                style={{
                  backgroundColor: "rgba(255,255,255,0.72)",
                  borderWidth: 1,
                  borderColor: "#c9dcff",
                  borderRadius: 16,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  color: "#081534",
                  fontWeight: "800",
                }}
              />
            </FormLine>

            <FormLine label="Code">
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TextInput
                  value={focusCode}
                  onChangeText={setFocusCode}
                  placeholder="A"
                  placeholderTextColor="#94a3b8"
                  autoCapitalize="characters"
                  editable={!isChildMode}
                  style={{
                    width: 68,
                    backgroundColor: isChildMode
                      ? "rgba(255,255,255,0.45)"
                      : "rgba(255,255,255,0.72)",
                    borderWidth: 1,
                    borderColor: "#c9dcff",
                    borderRadius: 16,
                    paddingHorizontal: 12,
                    paddingVertical: 12,
                    color: "#081534",
                    fontWeight: "900",
                  }}
                />

                <TextInput
                  value={unitCode}
                  onChangeText={setUnitCode}
                  placeholder="SALES"
                  placeholderTextColor="#94a3b8"
                  autoCapitalize="characters"
                  style={{
                    flex: 1,
                    backgroundColor: "rgba(255,255,255,0.72)",
                    borderWidth: 1,
                    borderColor: "#c9dcff",
                    borderRadius: 16,
                    paddingHorizontal: 14,
                    paddingVertical: 12,
                    color: "#081534",
                    fontWeight: "800",
                  }}
                />
              </View>
            </FormLine>

            <FormLine label="Parent">
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingRight: 20 }}
              >
                <SmallChip
                  label="Root"
                  active={!selectedParentId}
                  onPress={() => setSelectedParentId(null)}
                  disabled={isChildMode}
                />

                {parentUnits.map((unit) => (
                  <SmallChip
                    key={unit.id}
                    label={unit.unit_name}
                    active={selectedParentId === unit.id}
                    onPress={() => setSelectedParentId(unit.id)}
                    disabled={isChildMode}
                  />
                ))}
              </ScrollView>
            </FormLine>

            <FormLine label="Type">
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingRight: 20 }}
              >
                {unitTypes.map((item) => (
                  <SmallChip
                    key={item}
                    label={item}
                    active={unitType === item}
                    onPress={() => setUnitType(item)}
                  />
                ))}
              </ScrollView>
            </FormLine>

            <FormLine label="Structure">
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingRight: 20 }}
              >
                {structureTypes.map((item) => (
                  <SmallChip
                    key={item}
                    label={item}
                    active={structureType === item}
                    onPress={() => setStructureType(item)}
                    disabled={isChildMode}
                  />
                ))}
              </ScrollView>
            </FormLine>

            <View
              style={{
                borderTopWidth: 1,
                borderTopColor: "rgba(201,220,255,0.9)",
                paddingTop: 13,
                paddingBottom: 16,
              }}
            >
              <Text
                style={{
                  color: "#081534",
                  fontWeight: "900",
                  fontSize: 14,
                  marginBottom: 8,
                }}
              >
                Description
              </Text>

              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="Type..."
                placeholderTextColor="#94a3b8"
                multiline
                onFocus={() => {
                  setTimeout(() => {
                    scrollRef.current?.scrollToEnd({ animated: true });
                  }, 250);
                }}
                style={{
                  minHeight: 112,
                  backgroundColor: "rgba(255,255,255,0.72)",
                  borderWidth: 1,
                  borderColor: "#c9dcff",
                  borderRadius: 18,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  color: "#081534",
                  fontWeight: "700",
                  textAlignVertical: "top",
                }}
              />

              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "flex-end",
                  marginTop: 12,
                }}
              >
                <Pressable
                  onPress={handleSave}
                  disabled={saving}
                  style={{
                    width: 50,
                    height: 50,
                    borderRadius: 25,
                    backgroundColor: "#081534",
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: saving ? 0.65 : 1,
                  }}
                >
                  {saving ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text
                      style={{
                        color: "#fff",
                        fontSize: 30,
                        fontWeight: "900",
                        lineHeight: 34,
                      }}
                    >
                      +
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}