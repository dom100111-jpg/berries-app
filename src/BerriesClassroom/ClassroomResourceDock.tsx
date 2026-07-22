import { MaterialCommunityIcons } from "@expo/vector-icons";
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { ClassroomResourceLayer } from "./ClassroomResourceEngine";

type Props = { layers: ClassroomResourceLayer[]; onFocus: (id: string) => void; onClose: (id: string) => void };

export function ClassroomResourceDock({ layers, onFocus, onClose }: Props) {
  if (!layers.length) return null;
  return <View style={styles.dock}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.content}>
      {layers.map((layer) => <Pressable key={layer.id} onPress={() => onFocus(layer.id)} style={[styles.item, layer.active && styles.active]}>
        <MaterialCommunityIcons name={layer.target.icon as any} size={15} color={layer.active ? "#fff" : (layer.target.color || "#0f67ff")} />
        <Text numberOfLines={1} style={[styles.label, layer.active && styles.activeLabel]}>{layer.target.kind === "game" ? layer.target.title : layer.target.query}</Text>
        <Pressable hitSlop={8} onPress={() => onClose(layer.id)}><MaterialCommunityIcons name="close" size={14} color={layer.active ? "#fff" : "#64748b"} /></Pressable>
      </Pressable>)}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  dock: { position: "absolute", zIndex: 120, left: 12, right: 12, bottom: 10, borderRadius: 14, backgroundColor: "#ffffffee", borderWidth: 1, borderColor: "#bfdbfe", shadowColor: "#0f172a", shadowOpacity: 0.16, shadowRadius: 12, elevation: 10 },
  content: { padding: 6, gap: 6 }, item: { maxWidth: 190, height: 32, paddingHorizontal: 9, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#eff6ff" }, active: { backgroundColor: "#0f67ff" }, label: { maxWidth: 130, color: "#334155", fontSize: 9, fontWeight: "800" }, activeLabel: { color: "#fff" },
});
