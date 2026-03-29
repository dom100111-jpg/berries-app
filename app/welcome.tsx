import { router } from "expo-router";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function WelcomeScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f5f5f7" }}>
      <View
        style={{
          flex: 1,
          paddingHorizontal: 24,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Text style={{ fontSize: 64 }}>🍓</Text>

        <Text
          style={{
            marginTop: 18,
            fontSize: 32,
            fontWeight: "900",
            color: "#111827",
            textAlign: "center",
          }}
        >
          Welcome to Berries
        </Text>

        <Text
          style={{
            marginTop: 10,
            fontSize: 16,
            color: "#6b7280",
            textAlign: "center",
          }}
        >
          Choose a room to enter.
        </Text>

        <Pressable
          onPress={() => router.replace("/(tabs)/mall")}
          style={{
            marginTop: 26,
            width: "100%",
            backgroundColor: "#ffffff",
            borderWidth: 1,
            borderColor: "#e5e7eb",
            borderRadius: 24,
            paddingVertical: 18,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontSize: 18,
              fontWeight: "900",
              color: "#111827",
            }}
          >
            Enter Mall
          </Text>
        </Pressable>

        <Text
          style={{
            position: "absolute",
            bottom: 40,
            fontSize: 14,
            fontWeight: "800",
            color: "#6b7280",
            textAlign: "center",
          }}
        >
          (For the love of unlimited service)
        </Text>
      </View>
    </SafeAreaView>
  );
}