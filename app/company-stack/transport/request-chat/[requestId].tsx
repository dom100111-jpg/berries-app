import { router, useLocalSearchParams } from "expo-router";
import React from "react";
import { Pressable, SafeAreaView, Text, View } from "react-native";

export default function TransportRequestChatWebScreen() {
  const params = useLocalSearchParams<{ requestId?: string | string[] }>();
  const requestId = Array.isArray(params.requestId) ? params.requestId[0] : params.requestId || "";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#081534" }}>
      <View style={{ flex: 1, padding: 22, justifyContent: "center", alignItems: "center" }}>
        <Text style={{ color: "#fff", fontSize: 22, fontWeight: "900" }}>Transport Chat</Text>
        <Text style={{ color: "#dbeafe", marginTop: 12, textAlign: "center", fontWeight: "700" }}>
          Transport chat and live map are available on the iPhone and Android app.
        </Text>
        {!!requestId ? <Text style={{ color: "#93c5fd", marginTop: 14, fontWeight: "800" }}>Request: {requestId}</Text> : null}
        <Pressable onPress={() => router.back()} style={{ marginTop: 24, backgroundColor: "#fff", borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12 }}>
          <Text style={{ color: "#081534", fontWeight: "900" }}>‹ Back</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}