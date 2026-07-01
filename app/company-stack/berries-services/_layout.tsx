// app/company-stack/berries-services/_layout.tsx
// BERRIES SERVICES LAYOUT
// Keeps Berries Services stable.
// The feed, profile, posts, comments, DMs, and service screens stay under one layout.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Stack, router } from "expo-router";
import React from "react";
import { Pressable } from "react-native";

const DARK = "#111827";

function BackToServices() {
  return (
    <Pressable
      onPress={() => router.replace("/company-stack/berries-services" as any)}
      hitSlop={12}
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <MaterialCommunityIcons name="chevron-left" size={24} color={DARK} />
    </Pressable>
  );
}

export default function BerriesServicesLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "none",
        contentStyle: {
          backgroundColor: "#f7fbff",
        },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="profile" />
      <Stack.Screen name="provider-review-profile" />
      <Stack.Screen name="create-post" />
      <Stack.Screen name="feed-comments" />
      <Stack.Screen name="feed-likes" />
      <Stack.Screen name="feed-shares" />
      <Stack.Screen name="feed-dm" />
      <Stack.Screen name="service-complete" />
      <Stack.Screen name="service-feedback" />
      <Stack.Screen name="requests" />
      <Stack.Screen name="history" />
    </Stack>
  );
}
