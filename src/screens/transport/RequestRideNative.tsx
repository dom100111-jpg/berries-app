// src/screens/transport/RequestRideNative.tsx
// LEGACY REDIRECT
// This old transport request screen must not create MapView or control the camera.
// Ride requests should use the shared Berries Navigation engine via the Berries Ride request screen.

import { router } from "expo-router";
import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

export default function RequestRideNative() {
  useEffect(() => {
    router.replace("/company-stack/berries-services/ride/request" as any);
  }, []);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="small" />
      <Text style={styles.text}>Opening Berries Ride...</Text>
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
