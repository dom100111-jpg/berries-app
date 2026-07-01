// app/company-stack/berries-services/ride/searching/[requestId].tsx
// Compatibility route shim for older ride-search deep links.
// It redirects to the unified rider request flow so the app stays stable.

import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

export default function RideSearchingCompatScreen() {
  const params = useLocalSearchParams<{ requestId?: string }>();
  const requestId = Array.isArray(params.requestId)
    ? params.requestId[0]
    : String(params.requestId || "");

  useEffect(() => {
    if (requestId) {
      router.replace({
        pathname: "/company-stack/berries-services/ride/request",
        params: { activeRequestId: requestId, openLiveTrip: "true" },
      } as any);
    } else {
      router.replace("/company-stack/berries-services/ride/request" as any);
    }
  }, [requestId]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#0f67ff" />
      <Text style={styles.text}>Opening ride request...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
  },
  text: {
    marginTop: 12,
    color: "#64748b",
    fontSize: 14,
    fontWeight: "700",
  },
});
