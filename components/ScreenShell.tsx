import React from "react";
import { SafeAreaView, StyleSheet, View } from "react-native";

type Props = {
  children: React.ReactNode;
};

export default function ScreenShell({ children }: Props) {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#f3f4f8",
  },
  container: {
    flex: 1,
    backgroundColor: "#f3f4f8",
  },
});
