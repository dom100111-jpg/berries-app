// app/company-stack/berries-services/ride/_layout.tsx
// BERRIES RIDE STACK LAYOUT
// Keep this as a Stack. The bottom tabs are inside ride/index.tsx.

import { Stack } from "expo-router";
import React from "react";

export default function BerriesRideLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "none",
        contentStyle: {
          backgroundColor: "#f7fbff",
        },
      }}
    />
  );
}
