import { router } from "expo-router";
import React from "react";
import { Pressable, SafeAreaView, Text, View } from "react-native";

export default function RequestRideWebScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#081534" }}>
      <View style={{ flex: 1, padding: 22, justifyContent: "center", alignItems: "center" }}>
        <Text style={{ color: "#fff", fontSize: 22, fontWeight: "900" }}>Request Ride</Text>
        <Text style={{ color: "#dbeafe", marginTop: 12, textAlign: "center", fontWeight: "700" }}>
          Ride requests are available on the iPhone and Android app.
        </Text>
        <Pressable onPress={() => router.back()} style={{ marginTop: 24, backgroundColor: "#fff", borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12 }}>
          <Text style={{ color: "#081534", fontWeight: "900" }}>‹ Back</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}