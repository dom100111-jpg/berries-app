import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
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

type UnitRow = {
  id: string;
  company_id: string;
  parent_unit_id: string | null;
  unit_name: string;
  unit_code: string | null;
  unit_type: string;
  structure_type: string;
  description: string | null;
  created_at: string;
  focus_code?: string | null;
  hierarchy_code?: string | null;
  level_no?: number | null;
  sort_order?: number | null;
  is_active?: boolean | null;
};

// ─── Tree Row ────────────────────────────────────────────────────────────────

function TreeRow({
  unit,
  isLast,
  onPress,
}: {
  unit: UnitRow;
  isLast: boolean;
  onPress: () => void;
}) {
  const level = unit.level_no || 1;
  const indent = Math.max(0, level - 1) * 20;
  const isRoot = level === 1;

  const dotColor = isRoot ? "#0c2a52" : level === 2 ? "#1e4a7a" : "#4a7aaa";
  const dotSize = isRoot ? 10 : level === 2 ? 8 : 6;
  const nameFontSize = isRoot ? 15 : level === 2 ? 14 : 13;
  const nameFontWeight = isRoot ? "800" : level === 2 ? "700" : "600";

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => ({
        paddingVertical: 11,
        paddingLeft: 12 + indent,
        paddingRight: 12,
        borderBottomWidth: isLast ? 0 : 1,
        borderBottomColor: "rgba(12,42,82,0.06)",
        backgroundColor: pressed
          ? "rgba(147,197,253,0.18)"
          : "transparent",
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
        {/* Tree branch indicator */}
        <View
          style={{
            width: 22,
            alignItems: "center",
            paddingTop: 5,
            marginRight: 6,
          }}
        >
          {!isRoot && (
            <View
              style={{
                position: "absolute",
                left: 10,
                top: -11,
                bottom: 4,
                width: 1,
                backgroundColor: "rgba(96,165,250,0.35)",
              }}
            />
          )}
          {!isRoot && (
            <View
              style={{
                width: 10,
                height: 1,
                backgroundColor: "rgba(96,165,250,0.4)",
                marginBottom: 3,
                alignSelf: "flex-end",
              }}
            />
          )}
          <View
            style={{
              width: dotSize,
              height: dotSize,
              borderRadius: 999,
              backgroundColor: dotColor,
              opacity: isRoot ? 1 : 0.65,
            }}
          />
        </View>

        <View style={{ flex: 1 }}>
          <Text
            style={{
              fontSize: nameFontSize,
              fontWeight: nameFontWeight,
              color: "#0c2a52",
              letterSpacing: -0.2,
            }}
          >
            {unit.unit_name}
          </Text>

          <Text style={{ marginTop: 2, fontSize: 11, color: "#6496c8" }}>
            {unit.hierarchy_code || unit.unit_code || "No code"}
            {"  "}
            {unit.unit_type}
            {"  "}
            {unit.structure_type}
            {"  "}L{unit.level_no || 1}
          </Text>

          {!!unit.parent_unit_id && (
            <Text
              style={{
                marginTop: 1,
                fontSize: 10,
                color: "#93c5fd",
                fontWeight: "600",
                letterSpacing: 0.4,
                textTransform: "uppercase",
              }}
            >
              child
            </Text>
          )}

          <Text
            style={{
              marginTop: 5,
              fontSize: 11,
              color: "#0c2a52",
              fontWeight: "700",
              opacity: 0.45,
            }}
          >
            Open →
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

// ─── Main Screen ─────────────────────────────────────────────────────────────

export default function UnitsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [units, setUnits] = useState<UnitRow[]>([]);

  const canManageUnits =
    membership?.role &&
    ["ceo", "director", "admin", "owner", "hr", "manager"].includes(
      membership.role.toLowerCase()
    );

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) {
        setErrorText(authError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user?.id;

      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) {
        setErrorText(memberError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!memberRow) {
        setErrorText("No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setMembership(memberRow);

      const { data: unitRows, error: unitsError } = await supabase
        .from("company_units")
        .select(
          "id, company_id, parent_unit_id, unit_name, unit_code, unit_type, structure_type, description, created_at, focus_code, hierarchy_code, level_no, sort_order, is_active"
        )
        .eq("company_id", memberRow.company_id)
        .order("level_no", { ascending: true })
        .order("hierarchy_code", { ascending: true });

      if (unitsError) {
        setErrorText(unitsError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setUnits((unitRows as UnitRow[]) ?? []);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Something went wrong.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const rootUnits = useMemo(
    () => units.filter((unit) => !unit.parent_unit_id).length,
    [units]
  );

  const childUnits = useMemo(
    () => units.filter((unit) => !!unit.parent_unit_id).length,
    [units]
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#ddeeff" }}>

      {/* ═══════════════════════════════════════════
          BACKGROUND — decorative circles layer
          Positioned absolute behind everything
      ═══════════════════════════════════════════ */}
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          overflow: "hidden",
        }}
        pointerEvents="none"
      >
        {/* Large circle — top right */}
        <View
          style={{
            position: "absolute",
            width: 320,
            height: 320,
            borderRadius: 160,
            backgroundColor: "rgba(147,197,253,0.28)",
            top: -80,
            right: -80,
          }}
        />
        {/* Large circle — bottom left */}
        <View
          style={{
            position: "absolute",
            width: 280,
            height: 280,
            borderRadius: 140,
            backgroundColor: "rgba(186,230,255,0.25)",
            bottom: 60,
            left: -90,
          }}
        />
        {/* Medium circle — mid right */}
        <View
          style={{
            position: "absolute",
            width: 180,
            height: 180,
            borderRadius: 90,
            backgroundColor: "rgba(125,211,252,0.18)",
            top: "38%",
            right: -50,
          }}
        />
        {/* Medium circle — upper left */}
        <View
          style={{
            position: "absolute",
            width: 150,
            height: 150,
            borderRadius: 75,
            backgroundColor: "rgba(186,230,255,0.22)",
            top: "18%",
            left: -40,
          }}
        />
        {/* Small circle — center */}
        <View
          style={{
            position: "absolute",
            width: 90,
            height: 90,
            borderRadius: 45,
            backgroundColor: "rgba(147,197,253,0.20)",
            top: "55%",
            left: "42%",
          }}
        />
        {/* Small circle — bottom right */}
        <View
          style={{
            position: "absolute",
            width: 70,
            height: 70,
            borderRadius: 35,
            backgroundColor: "rgba(125,211,252,0.22)",
            bottom: 140,
            right: 30,
          }}
        />
        {/* Tiny circle — upper center */}
        <View
          style={{
            position: "absolute",
            width: 48,
            height: 48,
            borderRadius: 24,
            backgroundColor: "rgba(186,230,255,0.30)",
            top: "12%",
            left: "50%",
          }}
        />
        {/* Tiny circle — lower left */}
        <View
          style={{
            position: "absolute",
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: "rgba(147,197,253,0.25)",
            bottom: 200,
            left: 60,
          }}
        />
      </View>

      {/* ═══════════════════════════════════════════
          FIXED HEADER BLOCK — nav bar + stat pills
      ═══════════════════════════════════════════ */}
      <View
        style={{
          backgroundColor: "rgba(210,235,255,0.80)",
          borderBottomWidth: 1,
          borderBottomColor: "rgba(12,42,82,0.07)",
        }}
      >
        {/* ── Nav bar row ── */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 16,
            paddingVertical: 10,
          }}
        >
          {/* Back */}
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company/company");
            }}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              paddingVertical: 6,
              paddingHorizontal: 4,
              opacity: pressed ? 0.4 : 1,
            })}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text
              style={{
                fontSize: 22,
                color: "#0c2a52",
                fontWeight: "300",
                lineHeight: 26,
                includeFontPadding: false,
              }}
            >
              {"<"}
            </Text>
          </Pressable>

          {/* Title */}
          <Text
            style={{
              fontSize: 15,
              fontWeight: "700",
              color: "#0c2a52",
              letterSpacing: -0.3,
              textAlign: "center",
              flex: 1,
            }}
          >
            Units
          </Text>

          {/* Create "+" */}
          {canManageUnits ? (
            <Pressable
              onPress={() => router.push("/company-stack/create-unit")}
              style={({ pressed }) => ({
                width: 32,
                height: 32,
                borderRadius: 16,
                backgroundColor: pressed
                  ? "rgba(12,42,82,0.88)"
                  : "rgba(12,42,82,0.82)",
                alignItems: "center",
                justifyContent: "center",
              })}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Text
                style={{
                  color: "#e0f0ff",
                  fontSize: 22,
                  fontWeight: "300",
                  lineHeight: 26,
                  includeFontPadding: false,
                  marginTop: -1,
                }}
              >
                +
              </Text>
            </Pressable>
          ) : (
            <View style={{ width: 32 }} />
          )}
        </View>

        {/* ── Stat pills row — fixed ── */}
        {!loading && (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 8,
              paddingHorizontal: 16,
              paddingBottom: 12,
              paddingTop: 2,
            }}
          >
            {/* Total */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: "rgba(255,255,255,0.50)",
                borderRadius: 20,
                paddingVertical: 5,
                paddingHorizontal: 12,
                borderWidth: 1,
                borderColor: "rgba(12,42,82,0.09)",
                gap: 5,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "800", color: "#0c2a52" }}>
                {units.length}
              </Text>
              <Text style={{ fontSize: 11, color: "#5b8db8", fontWeight: "600" }}>
                total
              </Text>
            </View>

            {/* Root */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: "rgba(255,255,255,0.50)",
                borderRadius: 20,
                paddingVertical: 5,
                paddingHorizontal: 12,
                borderWidth: 1,
                borderColor: "rgba(12,42,82,0.09)",
                gap: 5,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "800", color: "#0c2a52" }}>
                {rootUnits}
              </Text>
              <Text style={{ fontSize: 11, color: "#5b8db8", fontWeight: "600" }}>
                root
              </Text>
            </View>

            {/* Child */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: "rgba(255,255,255,0.50)",
                borderRadius: 20,
                paddingVertical: 5,
                paddingHorizontal: 12,
                borderWidth: 1,
                borderColor: "rgba(12,42,82,0.09)",
                gap: 5,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "800", color: "#0c2a52" }}>
                {childUnits}
              </Text>
              <Text style={{ fontSize: 11, color: "#5b8db8", fontWeight: "600" }}>
                child
              </Text>
            </View>

            {/* Role */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                backgroundColor: "rgba(12,42,82,0.08)",
                borderRadius: 20,
                paddingVertical: 5,
                paddingHorizontal: 12,
                borderWidth: 1,
                borderColor: "rgba(12,42,82,0.11)",
                gap: 5,
              }}
            >
              <Text style={{ fontSize: 11, color: "#4a7aaa", fontWeight: "600" }}>
                role:
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "800",
                  color: "#0c2a52",
                  textTransform: "capitalize",
                }}
              >
                {membership?.role || "None"}
              </Text>
            </View>
          </View>
        )}
      </View>

      {/* ═══════════════════════════════════════════
          SCROLLABLE BODY — only the tree scrolls
      ═══════════════════════════════════════════ */}
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
          />
        }
        contentContainerStyle={{
          paddingTop: 14,
          paddingBottom: 36,
        }}
        showsVerticalScrollIndicator={false}
      >
        {loading ? (
          <View style={{ paddingTop: 60, alignItems: "center" }}>
            <ActivityIndicator color="#0c2a52" />
            <Text style={{ marginTop: 10, color: "#6496c8", fontSize: 13 }}>
              Loading units...
            </Text>
          </View>
        ) : (
          <>
            {/* ── Tree section label ── */}
            <Text
              style={{
                fontSize: 11,
                fontWeight: "700",
                color: "#7aaad4",
                letterSpacing: 1.2,
                textTransform: "uppercase",
                marginBottom: 8,
                marginLeft: 18,
              }}
            >
              Unit Hierarchy
            </Text>

            {/* ── Tree container — full width, no side borders visible ── */}
            {units.length === 0 ? (
              <View style={{ paddingVertical: 32, alignItems: "center" }}>
                <Text style={{ fontSize: 14, color: "#a0c4e8" }}>
                  No units found yet.
                </Text>
              </View>
            ) : (
              <View
                style={{
                  // Stretch beyond screen edges so side lines are hidden
                  marginHorizontal: -2,
                  backgroundColor: "rgba(255,255,255,0.38)",
                  borderTopWidth: 1,
                  borderBottomWidth: 1,
                  borderColor: "rgba(12,42,82,0.07)",
                  paddingVertical: 4,
                  // No borderRadius — goes edge to edge
                }}
              >
                {units.map((unit, index) => (
                  <TreeRow
                    key={unit.id}
                    unit={unit}
                    isLast={index === units.length - 1}
                    onPress={() =>
                      router.push({
                        pathname: "/company-stack/unit/[unitId]",
                        params: { unitId: unit.id },
                      })
                    }
                  />
                ))}
              </View>
            )}

            {/* ── Error block ── */}
            {!!errorText && (
              <View
                style={{
                  marginTop: 16,
                  marginHorizontal: 16,
                  borderWidth: 1,
                  borderColor: "rgba(254,202,202,0.8)",
                  backgroundColor: "rgba(254,242,242,0.55)",
                  borderRadius: 18,
                  padding: 16,
                }}
              >
                <Text
                  style={{
                    color: "#b91c1c",
                    fontWeight: "800",
                    marginBottom: 4,
                    fontSize: 13,
                  }}
                >
                  Error
                </Text>
                <Text style={{ color: "#7f1d1d", fontSize: 13, lineHeight: 20 }}>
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
