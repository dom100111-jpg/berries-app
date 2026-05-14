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

type ShiftRow = {
  id: string;
  name: string;
  start_time: string;
  end_time: string;
};

type RawScheduleRow = {
  id: string;
  work_date: string;
  shift_id: string | null;
  shift: ShiftRow | ShiftRow[] | null;
};

type ScheduleRow = {
  id: string;
  work_date: string;
  shift_id: string | null;
  shift: ShiftRow | null;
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

function StatusBadge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "blue" | "green";
}) {
  const colors =
    tone === "blue"
      ? { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" }
      : tone === "green"
      ? { bg: "#ecfdf5", border: "#86efac", text: "#166534" }
      : { bg: "#fff", border: "#d1d5db", text: "#111827" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <Text
        style={{
          color: colors.text,
          fontWeight: "800",
          fontSize: 12,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function normalizeShift(value: ShiftRow | ShiftRow[] | null): ShiftRow | null {
  if (!value) return null;
  if (Array.isArray(value)) return value[0] ?? null;
  return value;
}

export default function MeShiftsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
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

      const { data, error } = await supabase
        .from("work_employee_schedules")
        .select(
          `
            id,
            work_date,
            shift_id,
            shift:work_shifts (
              id,
              name,
              start_time,
              end_time
            )
          `
        )
        .eq("user_id", uid)
        .order("work_date", { ascending: false });

      if (error) {
        setErrorText(error.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const rawRows = (data ?? []) as RawScheduleRow[];

      const normalizedRows: ScheduleRow[] = rawRows.map((row) => ({
        id: row.id,
        work_date: row.work_date,
        shift_id: row.shift_id,
        shift: normalizeShift(row.shift),
      }));

      setSchedules(normalizedRows);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Something went wrong.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const upcomingSchedules = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return schedules.filter((item) => item.work_date >= today);
  }, [schedules]);

  const pastSchedules = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return schedules.filter((item) => item.work_date < today);
  }, [schedules]);

  const formatShiftTime = (shift: ShiftRow | null) => {
    if (!shift) return "No shift time";
    return `${shift.start_time} - ${shift.end_time}`;
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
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
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company/me");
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
          My Shifts
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          See your assigned work shifts. This will connect directly to smart clock and schedule rules.
        </Text>

        <View
          style={{
            backgroundColor: "#081534",
            borderRadius: 28,
            padding: 20,
            marginBottom: 16,
          }}
        >
          <Text
            style={{
              color: "#cbd5e1",
              fontSize: 13,
              fontWeight: "800",
              marginBottom: 10,
              letterSpacing: 0.6,
            }}
          >
            SHIFT OVERVIEW
          </Text>

          <Text
            style={{
              color: "#fff",
              fontSize: 28,
              fontWeight: "900",
              marginBottom: 8,
            }}
          >
            My Assigned Shifts
          </Text>

          <Text
            style={{
              color: "#dbeafe",
              fontSize: 14,
              lineHeight: 22,
            }}
          >
            Upcoming: {upcomingSchedules.length}
          </Text>

          <Text
            style={{
              color: "#dbeafe",
              fontSize: 14,
              lineHeight: 22,
              marginTop: 6,
            }}
          >
            Past: {pastSchedules.length}
          </Text>
        </View>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading my shifts...
            </Text>
          </View>
        ) : (
          <>
            <Card title={`Upcoming Shifts (${upcomingSchedules.length})`}>
              {upcomingSchedules.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No upcoming shifts assigned yet.
                </Text>
              ) : (
                upcomingSchedules.map((item, index) => (
                  <View
                    key={item.id}
                    style={{
                      paddingVertical: 14,
                      borderBottomWidth: index === upcomingSchedules.length - 1 ? 0 : 1,
                      borderBottomColor: "#eef2f7",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 17,
                        fontWeight: "900",
                        color: "#111827",
                        marginBottom: 8,
                      }}
                    >
                      {item.shift?.name || "Unnamed Shift"}
                    </Text>

                    <View style={{ marginBottom: 10 }}>
                      <StatusBadge label="Upcoming" tone="blue" />
                    </View>

                    <Text style={{ fontSize: 15, color: "#374151", lineHeight: 24 }}>
                      <Text style={{ fontWeight: "800" }}>Date: </Text>
                      {item.work_date}
                    </Text>

                    <Text style={{ fontSize: 15, color: "#374151", lineHeight: 24 }}>
                      <Text style={{ fontWeight: "800" }}>Time: </Text>
                      {formatShiftTime(item.shift)}
                    </Text>
                  </View>
                ))
              )}
            </Card>

            <Card title={`Past Shifts (${pastSchedules.length})`}>
              {pastSchedules.length === 0 ? (
                <Text style={{ color: "#6b7280", fontSize: 16 }}>
                  No past shifts yet.
                </Text>
              ) : (
                pastSchedules.map((item, index) => (
                  <View
                    key={item.id}
                    style={{
                      paddingVertical: 14,
                      borderBottomWidth: index === pastSchedules.length - 1 ? 0 : 1,
                      borderBottomColor: "#eef2f7",
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 17,
                        fontWeight: "900",
                        color: "#111827",
                        marginBottom: 8,
                      }}
                    >
                      {item.shift?.name || "Unnamed Shift"}
                    </Text>

                    <View style={{ marginBottom: 10 }}>
                      <StatusBadge label="Past" tone="green" />
                    </View>

                    <Text style={{ fontSize: 15, color: "#374151", lineHeight: 24 }}>
                      <Text style={{ fontWeight: "800" }}>Date: </Text>
                      {item.work_date}
                    </Text>

                    <Text style={{ fontSize: 15, color: "#374151", lineHeight: 24 }}>
                      <Text style={{ fontWeight: "800" }}>Time: </Text>
                      {formatShiftTime(item.shift)}
                    </Text>
                  </View>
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