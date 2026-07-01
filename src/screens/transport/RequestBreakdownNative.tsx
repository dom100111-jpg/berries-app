// src/screens/transport/RequestBreakdownNative.tsx
// LEGACY REDIRECT
// This old transport breakdown screen must not create MapView or control the camera.
// Trip breakdown/navigation should be handled by the Berries Ride engine-driven screens.

import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

export default function RequestBreakdownNative() {
  const params = useLocalSearchParams();

  useEffect(() => {
    const requestId = String(params?.requestId || params?.id || "");
    if (requestId) {
      router.replace({
        pathname: "/company-stack/berries-services/ride/searching/[requestId]",
        params: { requestId },
      } as any);
      return;
    }

    router.replace("/company-stack/berries-services/ride/request" as any);
  }, [params]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="small" />
      <Text style={styles.text}>Opening Berries Ride request...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
    padding: 24,
  },
  text: {
    marginTop: 10,
    fontSize: 13,
    color: "#475569",
    fontWeight: "700",
  },
});
