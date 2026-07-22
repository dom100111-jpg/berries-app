import { router, useLocalSearchParams } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import { ArrowLeft } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { loadStudioProject } from "./StudioEngine";
import StudioVideoEditorScreen from "./StudioVideoEditorScreen";
import StudioPhotoEditorScreen from "./StudioPhotoEditorScreen";
import type { StudioProject } from "./StudioTypes";

export default function StudioProjectEditorScreen() {
  const params = useLocalSearchParams<{ projectId?: string | string[] }>();
  const projectId = Array.isArray(params.projectId)
    ? params.projectId[0]
    : params.projectId;
  const [project, setProject] = useState<StudioProject | null>(null);
  const [failed, setFailed] = useState("");

  useEffect(() => {
    let active = true;
    if (!projectId) {
      setFailed("The Studio project ID is missing.");
      return;
    }
    loadStudioProject(projectId)
      .then((value) => {
        if (active) setProject(value);
      })
      .catch((error: any) => {
        if (active)
          setFailed(error?.message || "Could not open this Studio project.");
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  if (failed) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <Text style={styles.title}>Studio could not open</Text>
          <Text style={styles.message}>{failed}</Text>
          <Pressable style={styles.button} onPress={() => safeChatBack("/chat/create-post")}>
            <ArrowLeft size={18} color="#ffffff" />
            <Text style={styles.buttonText}>Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!project) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#ffffff" />
          <Text style={styles.message}>Opening Berries Studio…</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (project.project_type === "image") {
    return <StudioPhotoEditorScreen initialProject={project} />;
  }

  return <StudioVideoEditorScreen initialProject={project} />;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#09090b" },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 12,
  },
  title: { color: "#ffffff", fontSize: 20, fontWeight: "900" },
  message: {
    color: "#a1a1aa",
    textAlign: "center",
    lineHeight: 19,
  },
  button: {
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 22,
    backgroundColor: "#27272a",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 4,
  },
  buttonText: { color: "#ffffff", fontWeight: "900" },
});
