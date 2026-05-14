import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { decode } from "base64-arraybuffer";

type TaskRow = {
  id: string;
  unit_id: string;
  assigned_to: string | null;
  created_by: string;
  title: string;
  description: string | null;
  status: "pending" | "in_progress" | "submitted" | "approved" | "done";
  due_date: string | null;
  created_at: string;
  updated_at: string;
};

type UnitRow = {
  id: string;
  unit_name: string;
  hierarchy_code: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type TaskProofRow = {
  id: string;
  task_id: string;
  uploaded_by: string;
  file_name?: string | null;
  file_type?: string | null;
  storage_path?: string | null;
  title_path?: string | null;
  created_at: string;
};

type PendingProof = {
  uri: string;
  name: string;
  mimeType: string;
};

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "#fff",
        borderRadius: 24,
        padding: 20,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 16,
      }}
    >
      <Text
        style={{
          fontSize: 18,
          fontWeight: "900",
          color: "#0f172a",
          marginBottom: 12,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export default function TaskProofScreen() {
  const { taskId } = useLocalSearchParams<{ taskId: string }>();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openingProofId, setOpeningProofId] = useState<string | null>(null);

  const [currentUserId, setCurrentUserId] = useState("");
  const [task, setTask] = useState<TaskRow | null>(null);
  const [unit, setUnit] = useState<UnitRow | null>(null);
  const [creator, setCreator] = useState<ProfileRow | null>(null);
  const [assignee, setAssignee] = useState<ProfileRow | null>(null);
  const [proofs, setProofs] = useState<TaskProofRow[]>([]);
  const [pendingProofs, setPendingProofs] = useState<PendingProof[]>([]);
  const [errorText, setErrorText] = useState("");

  const normalizeStoragePath = (rawPath?: string | null) => {
    if (!rawPath) return "";

    let path = String(rawPath).trim();
    if (!path) return "";

    if (path.includes("/object/sign/task-proofs/")) {
      path = path.split("/object/sign/task-proofs/")[1] || "";
      path = path.split("?")[0] || "";
      return decodeURIComponent(path);
    }

    if (path.includes("/object/public/task-proofs/")) {
      path = path.split("/object/public/task-proofs/")[1] || "";
      path = path.split("?")[0] || "";
      return decodeURIComponent(path);
    }

    if (path.includes("/storage/v1/object/sign/task-proofs/")) {
      path = path.split("/storage/v1/object/sign/task-proofs/")[1] || "";
      path = path.split("?")[0] || "";
      return decodeURIComponent(path);
    }

    if (path.includes("/storage/v1/object/public/task-proofs/")) {
      path = path.split("/storage/v1/object/public/task-proofs/")[1] || "";
      path = path.split("?")[0] || "";
      return decodeURIComponent(path);
    }

    if (path.startsWith("http://") || path.startsWith("https://")) {
      const part = path.split("/task-proofs/")[1];
      if (part) {
        return decodeURIComponent((part.split("?")[0] || "").replace(/^\/+/, ""));
      }
    }

    return path.replace(/^\/+/, "");
  };

  const getProofPath = (proof: TaskProofRow) => {
    const fromStoragePath = normalizeStoragePath(proof.storage_path);
    if (fromStoragePath) return fromStoragePath;

    const fromTitlePath = normalizeStoragePath(proof.title_path);
    if (fromTitlePath) return fromTitlePath;

    return "";
  };

  const getSafeFileName = (proof: TaskProofRow) => {
    const fileNameFromDb =
      proof.file_name?.trim() ||
      getProofPath(proof).split("/").pop() ||
      `proof-${proof.id}`;

    return fileNameFromDb.replace(/[^a-zA-Z0-9._-]/g, "_");
  };

  const getMimeType = (proof: TaskProofRow, fileName: string) => {
    if (proof.file_type?.trim()) return proof.file_type.trim();

    const ext = fileName.split(".").pop()?.toLowerCase();

    switch (ext) {
      case "pdf":
        return "application/pdf";
      case "jpg":
      case "jpeg":
        return "image/jpeg";
      case "png":
        return "image/png";
      case "webp":
        return "image/webp";
      case "doc":
        return "application/msword";
      case "docx":
        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      case "mp4":
        return "video/mp4";
      case "mov":
        return "video/quicktime";
      default:
        return "application/octet-stream";
    }
  };

  const getUti = (mimeType: string, fileName: string) => {
    const lower = fileName.toLowerCase();

    if (mimeType === "application/pdf" || lower.endsWith(".pdf")) {
      return "com.adobe.pdf";
    }

    if (
      mimeType.startsWith("image/") ||
      lower.endsWith(".jpg") ||
      lower.endsWith(".jpeg") ||
      lower.endsWith(".png") ||
      lower.endsWith(".webp")
    ) {
      return "public.image";
    }

    if (
      mimeType.startsWith("video/") ||
      lower.endsWith(".mp4") ||
      lower.endsWith(".mov")
    ) {
      return "public.movie";
    }

    return "public.data";
  };

  const getReviewManagerUserId = async (taskRow: TaskRow) => {
    if (!taskRow.assigned_to) return taskRow.created_by || null;

    const { data, error } = await supabase
      .from("work_reporting_current")
      .select("manager_user_id, relationship_type, priority_no")
      .eq("employee_user_id", taskRow.assigned_to)
      .eq("relationship_type", "direct")
      .order("priority_no", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      return taskRow.created_by || null;
    }

    return data?.manager_user_id || taskRow.created_by || null;
  };

  const loadData = async () => {
    if (!taskId) {
      setErrorText("Missing task id.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user found.");
        setLoading(false);
        return;
      }

      const uid = authData.user.id;
      setCurrentUserId(uid);

      const { data: taskRow, error: taskError } = await supabase
        .from("unit_tasks")
        .select(
          "id, unit_id, assigned_to, created_by, title, description, status, due_date, created_at, updated_at"
        )
        .eq("id", taskId)
        .limit(1)
        .maybeSingle();

      if (taskError) {
        setErrorText(taskError.message);
        setLoading(false);
        return;
      }

      if (!taskRow) {
        setErrorText("Task not found.");
        setLoading(false);
        return;
      }

      const safeTask = {
        ...(taskRow as TaskRow),
        status:
          (taskRow as any).status === "aprooved"
            ? "approved"
            : (taskRow as TaskRow).status,
      } as TaskRow;

      setTask(safeTask);

      const { data: unitRow } = await supabase
        .from("company_units")
        .select("id, unit_name, hierarchy_code")
        .eq("id", safeTask.unit_id)
        .limit(1)
        .maybeSingle();

      setUnit((unitRow as UnitRow) ?? null);

      const profileIds = [safeTask.created_by, safeTask.assigned_to]
        .filter(Boolean)
        .map(String);

      if (profileIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        const profileMap = new Map<string, ProfileRow>();
        (profileRows ?? []).forEach((row: any) => {
          profileMap.set(row.id, row);
        });

        setCreator(profileMap.get(safeTask.created_by) ?? null);
        setAssignee(
          safeTask.assigned_to
            ? profileMap.get(String(safeTask.assigned_to)) ?? null
            : null
        );
      } else {
        setCreator(null);
        setAssignee(null);
      }

      const { data: proofRows, error: proofError } = await supabase
        .from("task_proofs")
        .select(
          "id, task_id, uploaded_by, file_name, file_type, storage_path, title_path, created_at"
        )
        .eq("task_id", taskId)
        .order("created_at", { ascending: false });

      if (proofError) {
        setErrorText(proofError.message);
        setLoading(false);
        return;
      }

      setProofs((proofRows as TaskProofRow[]) ?? []);
      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Something went wrong.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [taskId]);

  const canUpload = useMemo(() => {
    return !!task && currentUserId === task.assigned_to;
  }, [task, currentUserId]);

  const pickDocument = async () => {
    if (!canUpload) return;

    const result = await DocumentPicker.getDocumentAsync({
      multiple: true,
      type: [
        "application/pdf",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ],
      copyToCacheDirectory: true,
    });

    if (result.canceled) return;

    const picked = result.assets.map((asset) => ({
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType || "application/octet-stream",
    }));

    setPendingProofs((prev) => [...prev, ...picked]);
  };

  const pickImageOrVideo = async () => {
    if (!canUpload) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: true,
      quality: 1,
    });

    if (result.canceled) return;

    const picked = result.assets.map((asset, index) => ({
      uri: asset.uri,
      name:
        asset.fileName ||
        `proof-${Date.now()}-${index}.${asset.type === "video" ? "mp4" : "jpg"}`,
      mimeType:
        asset.mimeType ||
        (asset.type === "video" ? "video/mp4" : "image/jpeg"),
    }));

    setPendingProofs((prev) => [...prev, ...picked]);
  };

  const removePendingProof = (index: number) => {
    setPendingProofs((prev) => prev.filter((_, i) => i !== index));
  };

  const uploadOneProof = async (file: PendingProof) => {
    if (!taskId || !currentUserId) throw new Error("Missing task or user.");

    const fileExt =
      file.name.split(".").pop()?.toLowerCase() ||
      file.mimeType.split("/").pop() ||
      "file";

    const randomName = `${Date.now()}-${Math.random()
      .toString(36)
      .slice(2)}.${fileExt}`;

    const storagePath = `${taskId}/${currentUserId}/${randomName}`;

    const base64 = await FileSystem.readAsStringAsync(file.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    const arrayBuffer = decode(base64);

    const { error: uploadError } = await supabase.storage
      .from("task-proofs")
      .upload(storagePath, arrayBuffer, {
        contentType: file.mimeType,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(uploadError.message);
    }

    const { error: insertError } = await supabase.from("task_proofs").insert({
      task_id: taskId,
      uploaded_by: currentUserId,
      file_name: file.name,
      file_type: file.mimeType,
      storage_path: storagePath,
      title_path: storagePath,
    });

    if (insertError) {
      throw new Error(insertError.message);
    }
  };

  const submitProofs = async () => {
    if (!task) {
      Alert.alert("Missing", "Task not found.");
      return;
    }

    if (!canUpload) {
      Alert.alert("No permission", "You are not assigned to this task.");
      return;
    }

    if (pendingProofs.length === 0) {
      Alert.alert("No proof", "Please pick at least one file before submitting.");
      return;
    }

    try {
      setSaving(true);

      for (const file of pendingProofs) {
        await uploadOneProof(file);
      }

      const reviewerUserId = await getReviewManagerUserId(task);

      if (reviewerUserId) {
        await supabase.from("work_notifications").insert({
          user_id: reviewerUserId,
          sender_id: currentUserId,
          type: "proof_submitted",
          title: "New proof submitted",
          message: `${
            assignee?.full_name || creator?.full_name || "Employee"
          } submitted proof`,
          task_id: task.id,
        });
      }

      const { error: taskError } = await supabase
        .from("unit_tasks")
        .update({
          status: "submitted",
          updated_at: new Date().toISOString(),
        })
        .eq("id", task.id)
        .eq("assigned_to", currentUserId);

      if (taskError) {
        setSaving(false);
        Alert.alert("Submit failed", taskError.message);
        return;
      }

      setPendingProofs([]);
      setSaving(false);

      await loadData();

      Alert.alert("Submitted", "Your proof has been submitted for review.");
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message ?? "Could not submit proof.");
    }
  };

  const openProof = async (proof: TaskProofRow) => {
    try {
      setOpeningProofId(proof.id);

      const proofPath = getProofPath(proof);

      if (!proofPath) {
        setOpeningProofId(null);
        Alert.alert("Open failed", "Proof file path is missing.");
        return;
      }

      const { data, error } = await supabase.storage
        .from("task-proofs")
        .createSignedUrl(proofPath, 60 * 60);

      if (error || !data?.signedUrl) {
        setOpeningProofId(null);
        Alert.alert(
          "Open failed",
          error?.message || "Could not create proof link."
        );
        return;
      }

      const signedUrl = data.signedUrl;
      const safeFileName = getSafeFileName(proof);
      const mimeType = getMimeType(proof, safeFileName);
      const localUri = `${FileSystem.cacheDirectory}${Date.now()}-${safeFileName}`;

      const canOpenRemote = await Linking.canOpenURL(signedUrl);

      if (canOpenRemote) {
        try {
          await Linking.openURL(signedUrl);
          setOpeningProofId(null);
          return;
        } catch {
          // continue
        }
      }

      const downloadResult = await FileSystem.downloadAsync(signedUrl, localUri);

      if (!downloadResult?.uri) {
        setOpeningProofId(null);
        Alert.alert("Open failed", "Could not download proof.");
        return;
      }

      const canShare = await Sharing.isAvailableAsync();

      if (canShare) {
        await Sharing.shareAsync(downloadResult.uri, {
          mimeType,
          dialogTitle: proof.file_name || "Task proof",
          UTI: getUti(mimeType, safeFileName),
        });
        setOpeningProofId(null);
        return;
      }

      const canOpenLocal = await Linking.canOpenURL(downloadResult.uri);

      if (canOpenLocal) {
        await Linking.openURL(downloadResult.uri);
        setOpeningProofId(null);
        return;
      }

      setOpeningProofId(null);
      Alert.alert("Open failed", "This device cannot open the proof.");
    } catch (err: any) {
      setOpeningProofId(null);
      Alert.alert("Error", err?.message ?? "Could not open proof.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading task proof...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!task) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Text
            style={{
              fontSize: 20,
              fontWeight: "900",
              color: "#111827",
              marginBottom: 10,
            }}
          >
            Task not found
          </Text>

          {!!errorText && (
            <Text style={{ color: "#7f1d1d", textAlign: "center", marginBottom: 16 }}>
              {errorText}
            </Text>
          )}

          <Pressable
            onPress={() => router.back()}
            style={{
              backgroundColor: "#081534",
              paddingHorizontal: 18,
              paddingVertical: 12,
              borderRadius: 14,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900" }}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/me-task");
          }}
          style={{
            alignSelf: "flex-start",
            marginBottom: 16,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: "#fff",
            borderWidth: 1,
            borderColor: "#e5e7eb",
          }}
        >
          <Text style={{ fontWeight: "800", color: "#111827" }}>← Back</Text>
        </Pressable>

        <Text
          style={{
            fontSize: 32,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          Submit Task Proof
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Upload your proof files and send them for review.
        </Text>

        <Card title="Task Details">
          <Text style={{ fontSize: 18, fontWeight: "900", color: "#111827", marginBottom: 8 }}>
            {task.title}
          </Text>

          {!!task.description && (
            <Text style={{ color: "#4b5563", lineHeight: 22, marginBottom: 10 }}>
              {task.description}
            </Text>
          )}

          <Text style={{ color: "#374151", marginBottom: 4 }}>
            <Text style={{ fontWeight: "800" }}>From:</Text>{" "}
            {creator?.full_name || "Unknown"}
          </Text>

          <Text style={{ color: "#374151", marginBottom: 4 }}>
            <Text style={{ fontWeight: "800" }}>To:</Text>{" "}
            {assignee?.full_name || "Unassigned"}
          </Text>

          <Text style={{ color: "#374151", marginBottom: 4 }}>
            <Text style={{ fontWeight: "800" }}>Unit:</Text>{" "}
            {unit?.unit_name || "Unknown"}
          </Text>

          <Text style={{ color: "#374151", marginBottom: 4 }}>
            <Text style={{ fontWeight: "800" }}>Code:</Text>{" "}
            {unit?.hierarchy_code || "None"}
          </Text>

          <Text style={{ color: "#374151" }}>
            <Text style={{ fontWeight: "800" }}>Status:</Text> {task.status}
          </Text>
        </Card>

        <Card title="Add Proof Files">
          {!canUpload ? (
            <View
              style={{
                backgroundColor: "#fef2f2",
                borderColor: "#fecaca",
                borderWidth: 1,
                borderRadius: 16,
                padding: 14,
              }}
            >
              <Text style={{ color: "#b91c1c", fontWeight: "800", marginBottom: 4 }}>
                No permission
              </Text>
              <Text style={{ color: "#7f1d1d", lineHeight: 20 }}>
                Only the assigned worker can upload proof for this task.
              </Text>
            </View>
          ) : (
            <>
              <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
                <Pressable
                  onPress={pickDocument}
                  disabled={saving}
                  style={{
                    flex: 1,
                    backgroundColor: saving ? "#94a3b8" : "#081534",
                    borderRadius: 16,
                    paddingVertical: 14,
                    alignItems: "center",
                  }}
                >
                  <Text style={{ color: "#fff", fontWeight: "800" }}>
                    Pick PDF / Word
                  </Text>
                </Pressable>

                <Pressable
                  onPress={pickImageOrVideo}
                  disabled={saving}
                  style={{
                    flex: 1,
                    backgroundColor: saving ? "#94a3b8" : "#081534",
                    borderRadius: 16,
                    paddingVertical: 14,
                    alignItems: "center",
                  }}
                >
                  <Text style={{ color: "#fff", fontWeight: "800" }}>
                    Pick Image / Video
                  </Text>
                </Pressable>
              </View>

              {pendingProofs.length === 0 ? (
                <Text style={{ color: "#6b7280" }}>
                  No new files selected yet.
                </Text>
              ) : (
                <View
                  style={{
                    backgroundColor: "#f8fafc",
                    borderRadius: 16,
                    padding: 12,
                    borderWidth: 1,
                    borderColor: "#e5e7eb",
                    marginBottom: 14,
                  }}
                >
                  <Text
                    style={{
                      fontWeight: "800",
                      color: "#111827",
                      marginBottom: 8,
                    }}
                  >
                    Pending Proofs ({pendingProofs.length})
                  </Text>

                  {pendingProofs.map((file, index) => (
                    <View
                      key={`${file.uri}-${index}`}
                      style={{
                        paddingVertical: 10,
                        borderBottomWidth:
                          index === pendingProofs.length - 1 ? 0 : 1,
                        borderBottomColor: "#e5e7eb",
                        flexDirection: "row",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 10,
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text
                          numberOfLines={1}
                          style={{ color: "#111827", fontWeight: "800" }}
                        >
                          {file.name}
                        </Text>
                        <Text style={{ color: "#6b7280", fontSize: 12 }}>
                          {file.mimeType}
                        </Text>
                      </View>

                      <Pressable onPress={() => removePendingProof(index)}>
                        <Text style={{ color: "#b91c1c", fontWeight: "800" }}>
                          Remove
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}

              <Pressable
                onPress={submitProofs}
                disabled={saving || pendingProofs.length === 0}
                style={{
                  backgroundColor:
                    saving || pendingProofs.length === 0 ? "#94a3b8" : "#16a34a",
                  borderRadius: 18,
                  paddingVertical: 16,
                  alignItems: "center",
                }}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
                    Upload and Submit Proof
                  </Text>
                )}
              </Pressable>
            </>
          )}
        </Card>

        <Card title={`Uploaded Proofs (${proofs.length})`}>
          {proofs.length === 0 ? (
            <Text style={{ color: "#6b7280" }}>No proof uploaded yet.</Text>
          ) : (
            proofs.map((proof, index) => (
              <View
                key={proof.id}
                style={{
                  paddingVertical: 12,
                  borderBottomWidth: index === proofs.length - 1 ? 0 : 1,
                  borderBottomColor: "#eef2f7",
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#111827", fontWeight: "800", marginBottom: 4 }}>
                    {proof.file_name || getSafeFileName(proof)}
                  </Text>
                  <Text style={{ color: "#6b7280", fontSize: 12 }}>
                    {proof.file_type || "file"}
                  </Text>
                </View>

                <Pressable
                  onPress={() => openProof(proof)}
                  disabled={openingProofId === proof.id}
                  style={{
                    backgroundColor:
                      openingProofId === proof.id ? "#334155" : "#081534",
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 12,
                  }}
                >
                  <Text style={{ color: "#fff", fontWeight: "800" }}>
                    {openingProofId === proof.id ? "Opening..." : "Open"}
                  </Text>
                </Pressable>
              </View>
            ))
          )}
        </Card>

        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 24,
              padding: 20,
              marginTop: 4,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", fontSize: 16, lineHeight: 22 }}>
              {errorText}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}