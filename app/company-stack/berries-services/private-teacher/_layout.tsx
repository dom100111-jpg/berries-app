// app/company-stack/berries-services/private-teacher/_layout.tsx
// PRIVATE TEACHER STACK LAYOUT
// Registers all screens: hub, classroom, profile, request, search, tracking, teacher portal, admin.

import { Stack } from "expo-router";
import React from "react";

export default function PrivateTeacherLayout() {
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
      <Stack.Screen name="classroom-v1" />
      <Stack.Screen name="profile" />
      <Stack.Screen name="request" />
      <Stack.Screen name="search" />
      <Stack.Screen name="tracking" />
      <Stack.Screen name="learning" />
      <Stack.Screen name="parent-learning" />
      <Stack.Screen name="teacher/index" />
      <Stack.Screen name="teacher/earnings" />
      <Stack.Screen name="teacher/lesson" />
      <Stack.Screen name="teacher/materials" />
      <Stack.Screen name="teacher/learning" />
      <Stack.Screen name="teacher/profile" />
      <Stack.Screen name="teacher/verification" />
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
      <Stack.Screen name="admin/learning" />
      <Stack.Screen name="admin/settings" />
    </Stack>
  );
}

