import React from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function WorkRoomScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f8f8f9" }}>
      <View style={{ flex: 1, padding: 20 }}>
        <Text style={{ fontSize: 30, fontWeight: "900", color: "#111827" }}>
          Work Room
        </Text>
        <Text style={{ marginTop: 8, fontSize: 16, color: "#6b7280" }}>
          Walls first. Work logic later.
        </Text>
      </View>
    </SafeAreaView>
  );
}