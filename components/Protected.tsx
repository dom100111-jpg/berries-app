import React from "react";
import { View } from "react-native";

export default function Protected({ children }: { children: React.ReactNode }) {
  return <View style={{ flex: 1 }}>{children}</View>;
}
