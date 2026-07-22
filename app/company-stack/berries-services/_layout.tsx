// app/company-stack/berries-services/_layout.tsx
// BERRIES SERVICES LAYOUT
// Registers all service sub-stacks so Expo Router can resolve nested routes.

import { Stack } from "expo-router";
import React from "react";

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
      <Stack.Screen name="feed" />
      <Stack.Screen name="register" />
      <Stack.Screen name="plumbing" />
      <Stack.Screen name="private-teacher" />
      <Stack.Screen name="ride" />
      <Stack.Screen name="towing" />
      <Stack.Screen name="delivery" />
      <Stack.Screen name="truck" />
      <Stack.Screen name="ambulance" />
      <Stack.Screen name="logistics" />
      <Stack.Screen name="bus" />
      <Stack.Screen name="motorcycle" />
      <Stack.Screen name="electrician" />
      <Stack.Screen name="cleaning" />
      <Stack.Screen name="mechanic" />
      <Stack.Screen name="gardening" />
      <Stack.Screen name="education" />
      <Stack.Screen name="nursing" />
      <Stack.Screen name="babysitting" />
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
