import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Text,
  View,
  Pressable,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type AttendanceDay = {
  id: string;
  work_date: string;
  total_minutes: number;
  total_sessions: number;
  first_clock_in_at: string | null;
  last_clock_out_at: string | null;
  day_status: string;
};

function SectionCard({ title, children }: any) {
  return (
    <View
      style={{
        backgroundColor: "#fff",
        borderRadius: 22,
        padding: 16,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 14,
      }}
    >
      <Text style={{ fontWeight: "900", fontSize: 16, marginBottom: 10 }}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function formatTime(value?: string | null) {
  if (!value) return "--";
  return new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatMinutes(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${h}h ${m}m`;
}

export default function MeAttendanceScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [days, setDays] = useState<AttendanceDay[]>([]);
  const [errorText, setErrorText] = useState("");

  const load = async () => {
    try {
      setErrorText("");

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) return;

      const { data: member } = await supabase
        .from("company_members")
        .select("company_id")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

        if (!member) {
            throw new Error("No company membership found.");
        }

      const { data, error } = await supabase
        .from("work_attendance_days")
        .select("*")
        .eq("user_id", uid)
        .eq("company_id", member.company_id)
        .order("work_date", { ascending: false })
        .limit(30);

      if (error) throw error;

      setDays(data || []);
    } catch (err: any) {
      setErrorText(err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator />
        <Text style={{ marginTop: 10 }}>Loading attendance...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
          />
        }
        contentContainerStyle={{ padding: 16 }}
      >
        {/* HEADER */}
        <Pressable onPress={() => router.back()}>
          <Text style={{ fontWeight: "800", marginBottom: 12 }}>← Back</Text>
        </Pressable>

        <Text style={{ fontSize: 28, fontWeight: "900", marginBottom: 6 }}>
          My Attendance
        </Text>

        {/* LIST */}
        {days.length === 0 ? (
          <Text style={{ color: "#6b7280" }}>No attendance yet</Text>
        ) : (
          days.map((day, index) => (
            <View
              key={day.id}
              style={{
                paddingVertical: 14,
                borderBottomWidth: 1,
                borderBottomColor: "#e5e7eb",
              }}
            >
              {/* TOP ROW */}
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                }}
              >
                <Text style={{ fontWeight: "900" }}>{day.work_date}</Text>
                <Text style={{ color: "#64748b" }}>{day.day_status}</Text>
              </View>

              {/* DETAILS */}
              <Text style={{ marginTop: 6 }}>
                ⏱ {formatMinutes(day.total_minutes)}
              </Text>

              <Text>
                In: {formatTime(day.first_clock_in_at)} | Out:{" "}
                {formatTime(day.last_clock_out_at)}
              </Text>

              <Text style={{ color: "#6b7280", fontSize: 12 }}>
                Sessions: {day.total_sessions}
              </Text>
            </View>
          ))
        )}

        {!!errorText && (
          <View
            style={{
              marginTop: 14,
              backgroundColor: "#fee2e2",
              padding: 12,
              borderRadius: 12,
            }}
          >
            <Text style={{ color: "#b91c1c" }}>{errorText}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}