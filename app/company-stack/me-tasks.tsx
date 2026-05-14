import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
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

type UnitTaskRow = {
  id: string;
  company_id: string;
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
  company_id: string;
  unit_name: string;
  unit_code?: string | null;
  hierarchy_code?: string | null;
  unit_type?: string | null;
  structure_type?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type AttachmentRow = {
  id: string;
  task_id: string;
  unit_id: string;
  uploaded_by: string;
  file_name: string;
  file_type: string | null;
  storage_path: string;
  created_at: string;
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

export default function MeTasksScreen() {
  const [loading, setLoading] = useState(true);
  const [openingAttachmentId, setOpeningAttachmentId] = useState<string | null>(
    null
  );

  const [currentUserId, setCurrentUserId] = useState("");
  const [tasks, setTasks] = useState<UnitTaskRow[]>([]);
  const [unitsById, setUnitsById] = useState<Record<string, UnitRow>>({});
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>(
    {}
  );
  const [attachmentsByTaskId, setAttachmentsByTaskId] = useState<
    Record<string, AttachmentRow[]>
  >({});
  const [errorText, setErrorText] = useState("");

  const normalizeStoragePath = (rawPath?: string | null) => {
    if (!rawPath) return "";

    let path = String(rawPath).trim();
    if (!path) return "";

    if (path.includes("/object/sign/unit-task-files/")) {
      path = path.split("/object/sign/unit-task-files/")[1] || "";
      path = path.split("?")[0] || "";
      return decodeURIComponent(path);
    }

    if (path.includes("/object/public/unit-task-files/")) {
      path = path.split("/object/public/unit-task-files/")[1] || "";
      path = path.split("?")[0] || "";
      return decodeURIComponent(path);
    }

    if (path.includes("/storage/v1/object/sign/unit-task-files/")) {
      path = path.split("/storage/v1/object/sign/unit-task-files/")[1] || "";
      path = path.split("?")[0] || "";
      return decodeURIComponent(path);
    }

    if (path.includes("/storage/v1/object/public/unit-task-files/")) {
      path = path.split("/storage/v1/object/public/unit-task-files/")[1] || "";
      path = path.split("?")[0] || "";
      return decodeURIComponent(path);
    }

    if (path.startsWith("http://") || path.startsWith("https://")) {
      const part = path.split("/unit-task-files/")[1];
      if (part) {
        return decodeURIComponent((part.split("?")[0] || "").replace(/^\/+/, ""));
      }
    }

    return path.replace(/^\/+/, "");
  };

  const getSafeFileName = (attachment: AttachmentRow) => {
    const fileName =
      attachment.file_name?.trim() ||
      normalizeStoragePath(attachment.storage_path).split("/").pop() ||
      `file-${attachment.id}`;

    return fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  };

  const getMimeType = (attachment: AttachmentRow, fileName: string) => {
    if (attachment.file_type?.trim()) return attachment.file_type.trim();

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

  const loadTasks = async () => {
    try {
      setLoading(true);
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        return;
      }

      const uid = authData.user?.id;

      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        return;
      }

      setCurrentUserId(uid);

      const { data: taskRows, error: taskError } = await supabase
        .from("unit_tasks")
        .select(
          "id, company_id, unit_id, assigned_to, created_by, title, description, status, due_date, created_at, updated_at"
        )
        .eq("assigned_to", uid)
        .order("created_at", { ascending: false });

      if (taskError) {
        setErrorText(`Tasks error: ${taskError.message}`);
        setLoading(false);
        return;
      }

      const safeTasks = ((taskRows as UnitTaskRow[]) ?? []).map((task) => ({
        ...task,
        status: task.status === ("aprooved" as any) ? "approved" : task.status,
      })) as UnitTaskRow[];

      setTasks(safeTasks);

      const unitIds = [...new Set(safeTasks.map((t) => t.unit_id).filter(Boolean))];

      if (unitIds.length > 0) {
        const { data: unitRows, error: unitError } = await supabase
          .from("company_units")
          .select(
            "id, company_id, unit_name, unit_code, hierarchy_code, unit_type, structure_type"
          )
          .in("id", unitIds);

        if (unitError) {
          setErrorText(`Units error: ${unitError.message}`);
          setLoading(false);
          return;
        }

        const unitMap: Record<string, UnitRow> = {};
        for (const row of (unitRows as UnitRow[]) ?? []) {
          unitMap[row.id] = row;
        }
        setUnitsById(unitMap);
      } else {
        setUnitsById({});
      }

      const profileIds = [
        ...new Set(
          safeTasks
            .flatMap((task) => [task.created_by, task.assigned_to])
            .filter(Boolean)
        ),
      ] as string[];

      if (profileIds.length > 0) {
        const { data: profileRows, error: profileError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        if (profileError) {
          setErrorText(`Profiles error: ${profileError.message}`);
          setLoading(false);
          return;
        }

        const profileMap: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) ?? []) {
          profileMap[row.id] = row;
        }
        setProfilesById(profileMap);
      } else {
        setProfilesById({});
      }

      const taskIds = safeTasks.map((t) => t.id);

      if (taskIds.length > 0) {
        const { data: attachmentRows, error: attachmentError } = await supabase
          .from("unit_task_attachments")
          .select(
            "id, task_id, unit_id, uploaded_by, file_name, file_type, storage_path, created_at"
          )
          .in("task_id", taskIds)
          .order("created_at", { ascending: true });

        if (attachmentError) {
          setErrorText(`Attachments error: ${attachmentError.message}`);
          setLoading(false);
          return;
        }

        const grouped: Record<string, AttachmentRow[]> = {};
        for (const row of (attachmentRows as AttachmentRow[]) ?? []) {
          if (!grouped[row.task_id]) grouped[row.task_id] = [];
          grouped[row.task_id].push(row);
        }
        setAttachmentsByTaskId(grouped);
      } else {
        setAttachmentsByTaskId({});
      }

      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Something went wrong.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTasks();
  }, []);

  const updateStatus = async (
    taskId: string,
    nextStatus: "pending" | "in_progress" | "submitted" | "approved" | "done"
  ) => {
    try {
      const { error } = await supabase
        .from("unit_tasks")
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", taskId)
        .eq("assigned_to", currentUserId);

      if (error) {
        Alert.alert("Update failed", error.message);
        return;
      }

      setTasks((prev) =>
        prev.map((task) =>
          task.id === taskId ? { ...task, status: nextStatus } : task
        )
      );
    } catch (err: any) {
      Alert.alert("Error", err?.message ?? "Could not update task.");
    }
  };

  const openAttachment = async (attachment: AttachmentRow) => {
    try {
      setOpeningAttachmentId(attachment.id);

      const normalizedPath = normalizeStoragePath(attachment.storage_path);

      if (!normalizedPath) {
        setOpeningAttachmentId(null);
        Alert.alert("Open failed", "Attachment path is missing.");
        return;
      }

      const { data, error } = await supabase.storage
        .from("unit-task-files")
        .createSignedUrl(normalizedPath, 60 * 60);

      if (error || !data?.signedUrl) {
        setOpeningAttachmentId(null);
        Alert.alert(
          "Open failed",
          error?.message || "Could not create file link."
        );
        return;
      }

      const signedUrl = data.signedUrl;
      const safeFileName = getSafeFileName(attachment);
      const mimeType = getMimeType(attachment, safeFileName);
      const localUri = `${FileSystem.cacheDirectory}${Date.now()}-${safeFileName}`;

      const canOpenRemote = await Linking.canOpenURL(signedUrl);

      if (canOpenRemote) {
        try {
          await Linking.openURL(signedUrl);
          setOpeningAttachmentId(null);
          return;
        } catch {
          // fallback to download
        }
      }

      const downloadResult = await FileSystem.downloadAsync(signedUrl, localUri);

      if (!downloadResult?.uri) {
        setOpeningAttachmentId(null);
        Alert.alert("Open failed", "Could not download the file.");
        return;
      }

      const canShare = await Sharing.isAvailableAsync();

      if (canShare) {
        await Sharing.shareAsync(downloadResult.uri, {
          mimeType,
          dialogTitle: attachment.file_name || "Attachment",
          UTI: getUti(mimeType, safeFileName),
        });
        setOpeningAttachmentId(null);
        return;
      }

      const canOpenLocal = await Linking.canOpenURL(downloadResult.uri);

      if (canOpenLocal) {
        await Linking.openURL(downloadResult.uri);
        setOpeningAttachmentId(null);
        return;
      }

      setOpeningAttachmentId(null);
      Alert.alert("Open failed", "This device cannot open the file.");
    } catch (err: any) {
      setOpeningAttachmentId(null);
      Alert.alert("Error", err?.message ?? "Could not open attachment.");
    }
  };

  const groupedTasks = useMemo(() => {
    return {
      pending: tasks.filter((t) => t.status === "pending"),
      in_progress: tasks.filter((t) => t.status === "in_progress"),
      submitted: tasks.filter((t) => t.status === "submitted"),
      approved: tasks.filter((t) => t.status === "approved"),
      done: tasks.filter((t) => t.status === "done"),
    };
  }, [tasks]);

  const formatDate = (value: string | null) => {
    if (!value) return "No due date";
    return value;
  };

  const getStatusLabel = (status: UnitTaskRow["status"]) => {
    if (status === "pending") return "Pending";
    if (status === "in_progress") return "In Progress";
    if (status === "submitted") return "Submitted";
    if (status === "approved") return "Approved";
    return "Done";
  };

  const getStatusColors = (status: UnitTaskRow["status"]) => {
    if (status === "pending") {
      return { bg: "#fef3c7", text: "#92400e" };
    }
    if (status === "in_progress") {
      return { bg: "#dbeafe", text: "#1d4ed8" };
    }
    if (status === "submitted") {
      return { bg: "#ede9fe", text: "#6d28d9" };
    }
    if (status === "approved") {
      return { bg: "#dcfce7", text: "#166534" };
    }
    return { bg: "#e5e7eb", text: "#374151" };
  };

  const renderTaskCard = (
    task: UnitTaskRow,
    index: number,
    total: number
  ) => {
    const unit = unitsById[task.unit_id];
    const creatorName = profilesById[task.created_by]?.full_name || "Unknown";
    const attachments = attachmentsByTaskId[task.id] || [];
    const statusColors = getStatusColors(task.status);
    const isAssignee = currentUserId === task.assigned_to;

    return (
      <View
        key={task.id}
        style={{
          paddingVertical: 14,
          borderBottomWidth: index === total - 1 ? 0 : 1,
          borderBottomColor: "#eef2f7",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
            marginBottom: 8,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text
              style={{
                fontSize: 17,
                fontWeight: "800",
                color: "#111827",
                marginBottom: 6,
              }}
            >
              {task.title}
            </Text>
          </View>

          <View
            style={{
              paddingHorizontal: 10,
              paddingVertical: 6,
              borderRadius: 999,
              backgroundColor: statusColors.bg,
            }}
          >
            <Text
              style={{
                color: statusColors.text,
                fontWeight: "900",
                fontSize: 12,
              }}
            >
              {getStatusLabel(task.status)}
            </Text>
          </View>
        </View>

        {!!task.description && (
          <Text style={{ color: "#4b5563", lineHeight: 22, marginBottom: 8 }}>
            {task.description}
          </Text>
        )}

        <Text style={{ color: "#374151", marginBottom: 4 }}>
          <Text style={{ fontWeight: "800" }}>From:</Text> {creatorName}
        </Text>

        <Text style={{ color: "#374151", marginBottom: 4 }}>
          <Text style={{ fontWeight: "800" }}>Unit:</Text>{" "}
          {unit?.unit_name || "Unknown"}
        </Text>

        {!!unit?.hierarchy_code && (
          <Text style={{ color: "#374151", marginBottom: 4 }}>
            <Text style={{ fontWeight: "800" }}>Code:</Text> {unit.hierarchy_code}
          </Text>
        )}

        <Text style={{ color: "#374151", marginBottom: 8 }}>
          <Text style={{ fontWeight: "800" }}>Due:</Text> {formatDate(task.due_date)}
        </Text>

        {attachments.length > 0 && (
          <View
            style={{
              backgroundColor: "#f8fafc",
              borderRadius: 16,
              padding: 12,
              borderWidth: 1,
              borderColor: "#e5e7eb",
              marginBottom: 12,
            }}
          >
            <Text
              style={{
                fontWeight: "800",
                color: "#111827",
                marginBottom: 8,
              }}
            >
              Attachments ({attachments.length})
            </Text>

            {attachments.map((attachment, attachmentIndex) => (
              <View
                key={attachment.id}
                style={{
                  paddingVertical: 10,
                  borderBottomWidth:
                    attachmentIndex === attachments.length - 1 ? 0 : 1,
                  borderBottomColor: "#e5e7eb",
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: "#111827", fontWeight: "800" }}>
                    {attachment.file_name}
                  </Text>
                  <Text style={{ color: "#6b7280", fontSize: 12 }}>
                    {attachment.file_type || "file"}
                  </Text>
                </View>

                <Pressable
                  onPress={() => openAttachment(attachment)}
                  disabled={openingAttachmentId === attachment.id}
                  style={{
                    backgroundColor:
                      openingAttachmentId === attachment.id ? "#334155" : "#081534",
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    borderRadius: 12,
                  }}
                >
                  <Text style={{ color: "#fff", fontWeight: "800" }}>
                    {openingAttachmentId === attachment.id ? "Opening..." : "Open"}
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          {isAssignee && task.status === "pending" && (
            <Pressable
              onPress={() => updateStatus(task.id, "in_progress")}
              style={{
                backgroundColor: "#081534",
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Start</Text>
            </Pressable>
          )}

          {isAssignee && task.status === "in_progress" && (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/task-proof",
                  params: { taskId: task.id },
                })
              }
              style={{
                backgroundColor: "#16a34a",
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Submit Proof</Text>
            </Pressable>
          )}

          {isAssignee && task.status === "submitted" && (
            <View
              style={{
                backgroundColor: "#ede9fe",
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: "#6d28d9", fontWeight: "800" }}>
                Waiting Review
              </Text>
            </View>
          )}

          {isAssignee && task.status === "approved" && (
            <View
              style={{
                backgroundColor: "#dcfce7",
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: "#166534", fontWeight: "800" }}>
                Approved
              </Text>
            </View>
          )}

          {isAssignee && task.status === "done" && (
            <View
              style={{
                backgroundColor: "#dcfce7",
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: "#166534", fontWeight: "800" }}>
                Done
              </Text>
            </View>
          )}
        </View>
      </View>
    );
  };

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
            else router.replace("/company/me");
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
          My Tasks
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Personal task view for the logged-in employee.
        </Text>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading my tasks...
            </Text>
          </View>
        ) : (
          <>
            <Card title={`Pending (${groupedTasks.pending.length})`}>
              {groupedTasks.pending.length === 0 ? (
                <Text style={{ color: "#6b7280" }}>No pending tasks.</Text>
              ) : (
                groupedTasks.pending.map((task, index) =>
                  renderTaskCard(task, index, groupedTasks.pending.length)
                )
              )}
            </Card>

            <Card title={`In Progress (${groupedTasks.in_progress.length})`}>
              {groupedTasks.in_progress.length === 0 ? (
                <Text style={{ color: "#6b7280" }}>No tasks in progress.</Text>
              ) : (
                groupedTasks.in_progress.map((task, index) =>
                  renderTaskCard(task, index, groupedTasks.in_progress.length)
                )
              )}
            </Card>

            <Card title={`Submitted (${groupedTasks.submitted.length})`}>
              {groupedTasks.submitted.length === 0 ? (
                <Text style={{ color: "#6b7280" }}>No submitted tasks.</Text>
              ) : (
                groupedTasks.submitted.map((task, index) =>
                  renderTaskCard(task, index, groupedTasks.submitted.length)
                )
              )}
            </Card>

            <Card title={`Approved (${groupedTasks.approved.length})`}>
              {groupedTasks.approved.length === 0 ? (
                <Text style={{ color: "#6b7280" }}>No approved tasks yet.</Text>
              ) : (
                groupedTasks.approved.map((task, index) =>
                  renderTaskCard(task, index, groupedTasks.approved.length)
                )
              )}
            </Card>

            <Card title={`Done (${groupedTasks.done.length})`}>
              {groupedTasks.done.length === 0 ? (
                <Text style={{ color: "#6b7280" }}>No completed tasks yet.</Text>
              ) : (
                groupedTasks.done.map((task, index) =>
                  renderTaskCard(task, index, groupedTasks.done.length)
                )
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
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}