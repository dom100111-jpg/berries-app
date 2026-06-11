import { router, useLocalSearchParams } from "expo-router";
import React from "react";
import { Pressable, SafeAreaView, Text, View } from "react-native";

export default function TransportLiveMapWebScreen() {
  const params = useLocalSearchParams<{
    requestId?: string | string[];
  }>();

  const requestId = Array.isArray(params.requestId)
    ? params.requestId[0]
    : params.requestId || "";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#081534" }}>
      <View style={{ flex: 1, padding: 22, justifyContent: "center", alignItems: "center" }}>
        <Text style={{ color: "#ffffff", fontSize: 22, fontWeight: "900", textAlign: "center" }}>
          Transport Live Map
        </Text>

        <Text style={{ color: "#dbeafe", fontSize: 14, fontWeight: "700", textAlign: "center", marginTop: 12, lineHeight: 22 }}>
          Live tracking is available on the iPhone and Android app.
        </Text>

        {!!requestId ? (
          <Text style={{ color: "#93c5fd", fontSize: 12, fontWeight: "800", textAlign: "center", marginTop: 14 }}>
            Request: {requestId}
          </Text>
        ) : null}

        <Pressable
          onPress={() => router.back()}
          style={{ marginTop: 24, backgroundColor: "#ffffff", borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12 }}
        >
          <Text style={{ color: "#081534", fontWeight: "900" }}>‹ Back</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}