// delivery/_layout.tsx
import { Stack } from "expo-router";
import React from "react";

export default function DeliveryDriverLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "none",
        contentStyle: { backgroundColor: "#f7fbff" },
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="request" />
      <Stack.Screen name="tracking" />
      <Stack.Screen name="provider/register" />
      <Stack.Screen name="provider/dashboard" />
      <Stack.Screen name="provider/profile" />
      <Stack.Screen name="provider/jobs" />
      <Stack.Screen name="provider/earnings" />
      <Stack.Screen name="provider/job" />
      <Stack.Screen name="admin/index" />
      <Stack.Screen name="admin/provider-verification" />
      <Stack.Screen name="admin/live-monitor" />
      <Stack.Screen name="admin/providers" />
      <Stack.Screen name="admin/customers" />
      <Stack.Screen name="admin/requests" />
      <Stack.Screen name="admin/payouts" />
      <Stack.Screen name="admin/wallet" />
      <Stack.Screen name="admin/disputes" />
      <Stack.Screen name="admin/reports" />
      <Stack.Screen name="admin/settings" />
    </Stack>
  );
}
