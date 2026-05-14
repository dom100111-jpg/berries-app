import { router, useLocalSearchParams } from "expo-router";
import React from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function CompanyClientAccessScreen() {
  const { companyId } = useLocalSearchParams<{ companyId: string }>();

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.topHeader}>
          <Pressable
            style={styles.backButton}
            onPress={() =>
              router.replace({
                pathname: "/marketplace/company/[companyId]",
                params: { companyId },
              })
            }
          >
            <Text style={styles.backButtonText}>‹</Text>
          </Pressable>
        </View>

        <View style={styles.center}>
          <Text style={styles.kicker}>PRIVATE ACCESS</Text>
          <Text style={styles.title}>Private Company Space</Text>

          <View style={styles.shortLine} />

          <Pressable
            style={styles.primaryButton}
            onPress={() =>
              router.push({
                pathname: "/marketplace/company-client-login/[companyId]",
                params: { companyId },
              })
            }
          >
            <Text style={styles.primaryButtonText}>Login</Text>
          </Pressable>

          <Pressable
            style={styles.textButton}
            onPress={() =>
              router.push({
                pathname: "/marketplace/company-client-create/[companyId]",
                params: { companyId },
              })
            }
          >
            <Text style={styles.textButtonText}>Create</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "rgba(234,246,255,0.86)",
  },
  topHeader: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  backButton: {
    width: 38,
    height: 34,
    justifyContent: "center",
  },
  backButtonText: {
    color: "#081534",
    fontSize: 32,
    fontWeight: "900",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingBottom: 70,
  },
  kicker: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  title: {
    color: "#081534",
    fontSize: 26,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 12,
  },
  shortLine: {
    width: 42,
    height: 3,
    borderRadius: 99,
    backgroundColor: "rgba(8,21,52,0.22)",
    marginBottom: 26,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 54,
    alignItems: "center",
    marginBottom: 14,
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },
  textButton: {
    paddingVertical: 10,
    paddingHorizontal: 22,
  },
  textButtonText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 15,
  },
});