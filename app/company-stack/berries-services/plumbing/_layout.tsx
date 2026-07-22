// app/company-stack/berries-services/plumbing/_layout.tsx

import { Stack } from "expo-router";

export default function PlumbingLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="request" />
      <Stack.Screen name="tracking" />
      <Stack.Screen name="provider/register" />
      <Stack.Screen name="provider/dashboard" />
    </Stack>
  );
}
