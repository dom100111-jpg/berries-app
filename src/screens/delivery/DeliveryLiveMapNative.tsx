// src/screens/delivery/DeliveryLiveMapNative.tsx
// LEGACY REDIRECT
// This old delivery live-map screen must not create MapView or control the camera.
// Delivery navigation should use the shared Berries Navigation engine instead.

import { router } from "expo-router";
import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

export default function DeliveryLiveMapNative() {
  useEffect(() => {
    router.replace("/company-stack/berries-services" as any);
  }, []);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="small" />
      <Text style={styles.text}>Opening Berries Services...</Text>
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
