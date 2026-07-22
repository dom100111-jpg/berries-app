// private-teacher/admin/settings.tsx - Private Teacher Service Settings
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const BLUE = "#0f67ff";

export default function PrivateTeacherAdminSettings() {
   return (
     <SafeAreaView style={s.safe}>
      <View style={s.top}>
        <Pressable style={s.backBtn} onPress={() => router.back()}>
          <MaterialCommunityIcons name="chevron-left" size={22} color="#111827" />
        </Pressable>
        <Text style={s.title}>Service Settings</Text>
      </View>
      <ScrollView contentContainerStyle={s.body}>
        <View style={s.emptyCard}>
          <MaterialCommunityIcons name="tools" size={48} color="#94a3b8" />
          <Text style={s.emptyTitle}>Coming Soon</Text>
          <Text style={s.emptySub}>This Private Teacher admin feature is under construction and will be available soon.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  top: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14, paddingVertical: 10, backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#dbeafe", gap: 10 },
  backBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#eff6ff", alignItems: "center", justifyContent: "center" },
  title: { fontSize: 16, fontWeight: "900", color: "#111827" },
  body: { flex: 1, alignItems: "center", justifyContent: "center", padding: 30 },
  emptyCard: { alignItems: "center", gap: 10 },
  emptyTitle: { fontSize: 18, fontWeight: "900", color: "#111827" },
  emptySub: { fontSize: 11, color: "#64748b", fontWeight: "600", textAlign: "center", paddingHorizontal: 30 },
});
