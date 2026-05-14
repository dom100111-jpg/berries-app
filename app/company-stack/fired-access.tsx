import { router } from "expo-router";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function FiredAccessScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#fef2f2" }}>
      <View
        style={{
          flex: 1,
          paddingHorizontal: 24,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: "100%",
            backgroundColor: "#fff",
            borderRadius: 28,
            padding: 24,
            borderWidth: 1,
            borderColor: "#fecaca",
          }}
        >
          <Text
            style={{
              fontSize: 32,
              fontWeight: "900",
              color: "#991b1b",
              marginBottom: 10,
              textAlign: "center",
            }}
          >
            Company Access Removed
          </Text>

          <Text
            style={{
              fontSize: 16,
              lineHeight: 24,
              color: "#7f1d1d",
              textAlign: "center",
              marginBottom: 20,
            }}
          >
            Your employment in this company is no longer active. You cannot enter or
            rejoin this company from this profile.
          </Text>

          <Pressable
            onPress={() => router.replace("/(tabs)/me")}
            style={{
              backgroundColor: "#991b1b",
              borderRadius: 18,
              paddingVertical: 14,
              alignItems: "center",
            }}
          >
            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "900" }}>
              Go Back
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}