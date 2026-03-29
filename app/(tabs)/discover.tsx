import React from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function DiscoverScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f8f8f9" }}>
      <View style={{ flex: 1, padding: 20 }}>
        <Text style={{ fontSize: 28, fontWeight: "900", color: "#111827" }}>
          Discover
        </Text>
        <Text style={{ marginTop: 8, fontSize: 16, color: "#6b7280" }}>
          Discover shell first. Logic later.
        </Text>
      </View>
    </SafeAreaView>
  );
}