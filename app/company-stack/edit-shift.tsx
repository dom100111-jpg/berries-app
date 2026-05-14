import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type WorkShiftRow = {
  id: string;
  company_id: string;
  department_id?: string | null;
  name?: string | null;
  title?: string | null;
  shift_date?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  break_minutes?: number | null;
  notes?: string | null;
  is_active?: boolean | null;
};

export default function EditShiftScreen() {
  const params = useLocalSearchParams<{
    shiftId?: string | string[];
  }>();

  const shiftId =
    typeof params.shiftId === "string"
      ? params.shiftId
      : Array.isArray(params.shiftId)
      ? params.shiftId[0]
      : "";

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [shift, setShift] = useState<WorkShiftRow | null>(null);

  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [breakMin, setBreakMin] = useState("60");
  const [notes, setNotes] = useState("");

  const loadShift = async () => {
    if (!shiftId) return;

    const { data, error } = await supabase
      .from("work_shifts")
      .select("*")
      .eq("id", shiftId)
      .single();

    if (error || !data) {
      Alert.alert("Error", error?.message || "Shift not found.");
      setLoading(false);
      return;
    }

    const s = data as WorkShiftRow;

    setShift(s);
    setName(s.name || s.title || "");
    setDate(s.shift_date || "");
    setStart(s.start_time || "");
    setEnd(s.end_time || "");
    setBreakMin(String(s.break_minutes ?? 60));
    setNotes(s.notes || "");

    setLoading(false);
  };

  useEffect(() => {
    loadShift();
  }, [shiftId]);

  const updateShift = async () => {
    if (!shift) return;

    if (!name.trim() || !date.trim() || !start.trim() || !end.trim()) {
      Alert.alert("Missing fields", "Please fill all required fields.");
      return;
    }

    try {
      setSaving(true);

      const { error } = await supabase
        .from("work_shifts")
        .update({
          name: name.trim(),
          shift_date: date.trim(),
          start_time: start.trim(),
          end_time: end.trim(),
          break_minutes: Number(breakMin || 0),
          notes: notes.trim() || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", shift.id);

      if (error) {
        setSaving(false);
        Alert.alert("Update failed", error.message);
        return;
      }

      setSaving(false);

      Alert.alert("Success", "Shift updated.", [
        {
          text: "OK",
          onPress: () => router.back(),
        },
      ]);
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message || "Could not update shift.");
    }
  };

  const toggleActive = async () => {
    if (!shift) return;

    const next = !shift.is_active;

    const { error } = await supabase
      .from("work_shifts")
      .update({ is_active: next })
      .eq("id", shift.id);

    if (error) {
      Alert.alert("Error", error.message);
      return;
    }

    setShift((prev) => (prev ? { ...prev, is_active: next } : prev));
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator />
        <Text style={{ marginTop: 10 }}>Loading shift...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        <Pressable
          onPress={() => router.back()}
          style={{
            marginBottom: 16,
            padding: 10,
            backgroundColor: "#fff",
            borderRadius: 10,
          }}
        >
          <Text style={{ fontWeight: "800" }}>← Back</Text>
        </Pressable>

        <Text style={{ fontSize: 28, fontWeight: "900", marginBottom: 16 }}>
          Edit Shift
        </Text>

        {/* INPUTS */}
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Shift name"
          style={input}
        />

        <TextInput
          value={date}
          onChangeText={setDate}
          placeholder="YYYY-MM-DD"
          style={input}
        />

        <View style={{ flexDirection: "row", gap: 10 }}>
          <TextInput
            value={start}
            onChangeText={setStart}
            placeholder="Start HH:MM"
            style={[input, { flex: 1 }]}
          />
          <TextInput
            value={end}
            onChangeText={setEnd}
            placeholder="End HH:MM"
            style={[input, { flex: 1 }]}
          />
        </View>

        <TextInput
          value={breakMin}
          onChangeText={setBreakMin}
          placeholder="Break minutes"
          style={input}
        />

        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Notes"
          multiline
          style={[input, { height: 100 }]}
        />

        {/* ACTIONS */}
        <Pressable onPress={updateShift} style={btn}>
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={btnText}>Save Changes</Text>
          )}
        </Pressable>

        <Pressable
          onPress={toggleActive}
          style={[btn, { backgroundColor: "#64748b" }]}
        >
          <Text style={btnText}>
            {shift?.is_active ? "Deactivate Shift" : "Activate Shift"}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const input = {
  backgroundColor: "#fff",
  padding: 14,
  borderRadius: 14,
  borderWidth: 1,
  borderColor: "#ddd",
  marginBottom: 12,
};

const btn = {
  backgroundColor: "#081534",
  padding: 16,
  borderRadius: 14,
  alignItems: "center" as const,
  marginTop: 10,
};

const btnText = {
  color: "#fff",
  fontWeight: "900" as const,
};