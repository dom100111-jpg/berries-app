import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import * as Sharing from "expo-sharing";

type UnitRow = {
  id: string;
  company_id: string;
  parent_unit_id: string | null;
  unit_name: string;
  unit_code: string | null;
  unit_type: string;
  structure_type: string;
  description?: string | null;
  hierarchy_code?: string | null;
  level_no?: number | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type UnitMemberRow = {
  id: string;
  unit_id?: string;
  company_member_id: string;
  user_id: string;
  assignment_role: string;
  assignment_type: string;
  is_primary: boolean;
  member_status: string;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
  city?: string | null;
};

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

type UnitTaskAttachmentRow = {
  id: string;
  task_id: string;
  unit_id: string;
  uploaded_by: string;
  file_name: string;
  file_type: string | null;
  storage_path: string;
  created_at: string;
};

type PendingAttachment = {
  uri: string;
  name: string;
  mimeType: string;
};

type MemberOption = {
  userId: string;
  label: string;
  assignmentRole: string;
  assignmentType: string;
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

function StatusPill({
  label,
  tone,
}: {
  label: string;
  tone: "pending" | "submitted" | "in_progress" | "approved" | "done" | "neutral";
}) {
  const colors =
    tone === "pending"
      ? { bg: "#fef3c7", text: "#92400e" }
      : tone === "submitted"
      ? { bg: "#ede9fe", text: "#6d28d9" }
      : tone === "in_progress"
      ? { bg: "#dbeafe", text: "#1d4ed8" }
      : tone === "approved"
      ? { bg: "#dcfce7", text: "#166534" }
      : tone === "done"
      ? { bg: "#dcfce7", text: "#166534" }
      : { bg: "#f3f4f6", text: "#374151" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: colors.bg,
      }}
    >
      <Text
        style={{
          color: colors.text,
          fontWeight: "900",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

export default function UnitTasksScreen() {
  const params = useLocalSearchParams<{ unitId?: string | string[] }>();
  const unitId =
    typeof params.unitId === "string"
      ? params.unitId
      : Array.isArray(params.unitId)
      ? params.unitId[0]
      : "";

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [openingAttachmentId, setOpeningAttachmentId] = useState<string | null>(null);

  const [currentUserId, setCurrentUserId] = useState("");
  const [viewerMembership, setViewerMembership] = useState<CompanyMemberRow | null>(
    null
  );
  const [unit, setUnit] = useState<UnitRow | null>(null);
  const [unitMembers, setUnitMembers] = useState<UnitMemberRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [tasks, setTasks] = useState<UnitTaskRow[]>([]);
  const [attachmentsByTaskId, setAttachmentsByTaskId] = useState<
    Record<string, UnitTaskAttachmentRow[]>
  >({});
  const [reviewerByTaskId, setReviewerByTaskId] = useState<Record<string, string>>({});
  const [errorText, setErrorText] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [pendingAttachments, setPendingAttachments] = useState<
    PendingAttachment[]
  >([]);

  const viewerRole = String(viewerMembership?.role || "").toLowerCase();

  const canCreateTask = [
    "ceo",
    "director",
    "admin",
    "owner",
    "hr",
    "manager",
  ].includes(viewerRole);

  const canManageAllTasks = canCreateTask;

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

  const getSafeFileName = (attachment: UnitTaskAttachmentRow) => {
    const dbName =
      attachment.file_name?.trim() ||
      normalizeStoragePath(attachment.storage_path).split("/").pop() ||
      `file-${attachment.id}`;

    return dbName.replace(/[^a-zA-Z0-9._-]/g, "_");
  };

  const getMimeType = (attachment: UnitTaskAttachmentRow, fileName: string) => {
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

  const getAssignedReviewerUserId = async (task: UnitTaskRow) => {
    if (!task.assigned_to) return task.created_by;

    const { data } = await supabase
      .from("work_reporting_current")
      .select("manager_user_id, relationship_type, priority_no")
      .eq("employee_user_id", task.assigned_to)
      .eq("relationship_type", "direct")
      .order("priority_no", { ascending: true })
      .limit(1)
      .maybeSingle();

    return data?.manager_user_id || task.created_by;
  };

  const loadData = async () => {
    try {
      setErrorText("");

      if (!unitId) {
        setErrorText("Missing unit id.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user.id;
      setCurrentUserId(uid);

      const { data: activeMembership, error: membershipError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (membershipError || !activeMembership) {
        setErrorText(
          membershipError?.message || "No active company membership found."
        );
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembership = activeMembership as CompanyMemberRow;
      setViewerMembership(safeMembership);

      const { data: unitRow, error: unitError } = await supabase
        .from("company_units")
        .select(
          "id, company_id, parent_unit_id, unit_name, unit_code, unit_type, structure_type, description, hierarchy_code, level_no"
        )
        .eq("id", unitId)
        .eq("company_id", safeMembership.company_id)
        .limit(1)
        .maybeSingle();

      if (unitError || !unitRow) {
        setErrorText(unitError?.message || "Unit not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeUnit = unitRow as UnitRow;
      setUnit(safeUnit);

      const { data: assignedRows, error: assignedError } = await supabase
        .from("company_unit_members")
        .select(
          "id, unit_id, company_member_id, user_id, assignment_role, assignment_type, is_primary, member_status"
        )
        .eq("unit_id", safeUnit.id)
        .eq("member_status", "active")
        .order("created_at", { ascending: true });

      if (assignedError) {
        setErrorText(assignedError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeUnitMembers = (assignedRows as UnitMemberRow[]) ?? [];
      setUnitMembers(safeUnitMembers);

      const memberUserIds = safeUnitMembers.map((m) => m.user_id);

      const { data: taskRows, error: taskError } = await supabase
        .from("unit_tasks")
        .select(
          "id, company_id, unit_id, assigned_to, created_by, title, description, status, due_date, created_at, updated_at"
        )
        .eq("company_id", safeMembership.company_id)
        .eq("unit_id", safeUnit.id)
        .order("created_at", { ascending: false });

      if (taskError) {
        setErrorText(`Tasks error: ${taskError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeTasks = ((taskRows as UnitTaskRow[]) ?? []).map((task) => ({
        ...task,
        status:
          task.status === "approved"
            ? "approved"
            : task.status,
      })) as UnitTaskRow[];

      const role = String(safeMembership.role || "").toLowerCase();

const isManager =
  role === "ceo" ||
  role === "director" ||
  role === "admin" ||
  role === "owner" ||
  role === "hr" ||
  role === "manager";

if (isManager) {
  // 👔 Managers see everything
  setTasks(safeTasks);
} else {
  // 👤 Employees see ONLY their tasks
  const filtered = safeTasks.filter(
    (t) =>
      t.assigned_to === uid ||
      t.created_by === uid
  );

  setTasks(filtered);
}

      const reviewerMap: Record<string, string> = {};
      for (const task of safeTasks) {
        reviewerMap[task.id] = await getAssignedReviewerUserId(task);
      }
      setReviewerByTaskId(reviewerMap);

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
          setRefreshing(false);
          return;
        }

        const grouped: Record<string, UnitTaskAttachmentRow[]> = {};
        for (const row of (attachmentRows as UnitTaskAttachmentRow[]) ?? []) {
          if (!grouped[row.task_id]) grouped[row.task_id] = [];
          grouped[row.task_id].push(row);
        }
        setAttachmentsByTaskId(grouped);
      } else {
        setAttachmentsByTaskId({});
      }

      const extraUserIds = safeTasks
        .flatMap((t) => [t.assigned_to, t.created_by, reviewerMap[t.id]])
        .filter(Boolean) as string[];

      const allProfileIds = [...new Set([...memberUserIds, ...extraUserIds])];

      if (allProfileIds.length > 0) {
        const { data: profileRows, error: profileError } = await supabase
          .from("profiles")
          .select("id, full_name, city")
          .in("id", allProfileIds);

        if (profileError) {
          setErrorText(`Profiles error: ${profileError.message}`);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) ?? []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Something went wrong.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [unitId]);

  const memberOptions = useMemo<MemberOption[]>(() => {
    return unitMembers.map((member) => ({
      userId: member.user_id,
      label: profilesById[member.user_id]?.full_name || "Unnamed employee",
      assignmentRole: member.assignment_role || "member",
      assignmentType: member.assignment_type || "secondary",
    }));
  }, [unitMembers, profilesById]);

  const groupedTasks = useMemo(() => {
    return {
      pending: tasks.filter((t) => t.status === "pending"),
      in_progress: tasks.filter((t) => t.status === "in_progress"),
      submitted: tasks.filter((t) => t.status === "submitted"),
      approved: tasks.filter((t) => t.status === "approved"),
      done: tasks.filter((t) => t.status === "done"),
    };
  }, [tasks]);

  const pickDocument = async () => {
    if (!canCreateTask) return;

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

    setPendingAttachments((prev) => [...prev, ...picked]);
  };

  const pickImageOrVideo = async () => {
    if (!canCreateTask) return;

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
        `media-${Date.now()}-${index}.${asset.type === "video" ? "mp4" : "jpg"}`,
      mimeType:
        asset.mimeType ||
        (asset.type === "video" ? "video/mp4" : "image/jpeg"),
    }));

    setPendingAttachments((prev) => [...prev, ...picked]);
  };

  const removePendingAttachment = (index: number) => {
    setPendingAttachments((prev) => prev.filter((_, i) => i !== index));
  };

  const uploadAttachment = async (
    taskId: string,
    attachment: PendingAttachment,
    uploadedBy: string
  ) => {
    const fileExt =
      attachment.name.split(".").pop()?.toLowerCase() ||
      attachment.mimeType.split("/").pop() ||
      "file";

    const fileName = `${Date.now()}-${Math.random()
      .toString(36)
      .slice(2)}.${fileExt}`;

    const storagePath = `${unitId}/${taskId}/${fileName}`;

    const base64 = await FileSystem.readAsStringAsync(attachment.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    const arrayBuffer = decode(base64);

    const { error: uploadError } = await supabase.storage
      .from("unit-task-files")
      .upload(storagePath, arrayBuffer, {
        contentType: attachment.mimeType,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(uploadError.message);
    }

    const { error: insertError } = await supabase
      .from("unit_task_attachments")
      .insert({
        task_id: taskId,
        unit_id: unitId,
        uploaded_by: uploadedBy,
        file_name: attachment.name,
        file_type: attachment.mimeType,
        storage_path: storagePath,
      });

    if (insertError) {
      throw new Error(insertError.message);
    }
  };

  const saveTask = async () => {
    if (!canCreateTask) {
      Alert.alert("No permission", "You do not have permission to create tasks.");
      return;
    }

    if (!unit || !viewerMembership) {
      Alert.alert("Missing data", "Unit or company data is missing.");
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedDescription = description.trim();

    if (!trimmedTitle) {
      Alert.alert("Missing title", "Please enter a task title.");
      return;
    }

    try {
      setSaving(true);

      const { data: insertedTask, error } = await supabase
        .from("unit_tasks")
        .insert({
          company_id: viewerMembership.company_id,
          unit_id: unit.id,
          assigned_to: assignedTo || null,
          created_by: currentUserId,
          title: trimmedTitle,
          description: trimmedDescription || null,
          due_date: dueDate.trim() || null,
        })
        .select("id")
        .single();

      if (error || !insertedTask) {
        setSaving(false);
        Alert.alert("Create failed", error?.message || "Could not create task.");
        return;
      }

      for (const attachment of pendingAttachments) {
        await uploadAttachment(insertedTask.id, attachment, currentUserId);
      }

      setTitle("");
      setDescription("");
      setAssignedTo("");
      setDueDate("");
      setPendingAttachments([]);
      setSaving(false);

      await loadData();
      Alert.alert("Success", "Unit task created successfully.");
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message ?? "Something went wrong.");
    }
  };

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
        .eq("id", taskId);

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
      Alert.alert("Error", err?.message ?? "Something went wrong.");
    }
  };

  const deleteTask = async (taskId: string) => {
    Alert.alert("Delete Task", "Are you sure you want to delete this task?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const attachments = attachmentsByTaskId[taskId] || [];

            if (attachments.length > 0) {
              const storagePaths = attachments
                .map((attachment) => normalizeStoragePath(attachment.storage_path))
                .filter(Boolean);

              if (storagePaths.length > 0) {
                const { error: storageError } = await supabase.storage
                  .from("unit-task-files")
                  .remove(storagePaths);

                if (storageError) {
                  Alert.alert("Storage delete failed", storageError.message);
                  return;
                }
              }
            }

            const { error: attachmentDeleteError } = await supabase
              .from("unit_task_attachments")
              .delete()
              .eq("task_id", taskId);

            if (attachmentDeleteError) {
              Alert.alert(
                "Attachment delete failed",
                attachmentDeleteError.message
              );
              return;
            }

            const { error: taskDeleteError } = await supabase
              .from("unit_tasks")
              .delete()
              .eq("id", taskId);

            if (taskDeleteError) {
              Alert.alert("Task delete failed", taskDeleteError.message);
              return;
            }

            setTasks((prev) => prev.filter((task) => task.id !== taskId));
            setAttachmentsByTaskId((prev) => {
              const next = { ...prev };
              delete next[taskId];
              return next;
            });
            setReviewerByTaskId((prev) => {
              const next = { ...prev };
              delete next[taskId];
              return next;
            });

            Alert.alert("Deleted", "Task deleted successfully.");
          } catch (err: any) {
            Alert.alert("Error", err?.message ?? "Failed to delete task.");
          }
        },
      },
    ]);
  };

  const openAttachment = async (attachment: UnitTaskAttachmentRow) => {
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
          // fallback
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

  const renderTaskCard = (task: UnitTaskRow, index: number, total: number) => {
    const attachments = attachmentsByTaskId[task.id] || [];
    const assignedName = task.assigned_to
      ? profilesById[task.assigned_to]?.full_name || "Unknown"
      : "Unassigned";
    const creatorName = profilesById[task.created_by]?.full_name || "Unknown";
    const reviewerName = reviewerByTaskId[task.id]
      ? profilesById[reviewerByTaskId[task.id]]?.full_name || "Unknown"
      : "Unknown";
    const isAssignee = currentUserId === task.assigned_to;
    const isCreator = currentUserId === task.created_by;
    const isAssignedReviewer = reviewerByTaskId[task.id] === currentUserId;
    const canDelete = canManageAllTasks || isCreator;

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

          <StatusPill
            label={getStatusLabel(task.status)}
            tone={task.status}
          />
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
          <Text style={{ fontWeight: "800" }}>To:</Text> {assignedName}
        </Text>

        <Text style={{ color: "#374151", marginBottom: 4 }}>
          <Text style={{ fontWeight: "800" }}>Reviewer:</Text> {reviewerName}
        </Text>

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
                    {openingAttachmentId === attachment.id ? "Opening..." : "View"}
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

          {isAssignedReviewer && task.status === "submitted" && (
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/task-proof-review",
                  params: { taskId: task.id },
                })
              }
              style={{
                backgroundColor: "#081534",
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Review Proof</Text>
            </Pressable>
          )}

          {isCreator && task.status === "in_progress" && (
            <Pressable
              onPress={() => updateStatus(task.id, "pending")}
              style={{
                backgroundColor: "#64748b",
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Move Back</Text>
            </Pressable>
          )}

          {isCreator && task.status === "approved" && (
            <Pressable
              onPress={() => updateStatus(task.id, "done")}
              style={{
                backgroundColor: "#16a34a",
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Mark Done</Text>
            </Pressable>
          )}

          {isCreator && task.status === "done" && (
            <View
              style={{
                backgroundColor: "#dcfce7",
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: "#166534", fontWeight: "800" }}>
                Approved Task
              </Text>
            </View>
          )}

          {canDelete && (
            <Pressable
              onPress={() => deleteTask(task.id)}
              style={{
                backgroundColor: "#b91c1c",
                borderRadius: 14,
                paddingHorizontal: 14,
                paddingVertical: 10,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Delete</Text>
            </Pressable>
          )}
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading unit tasks...
          </Text>
          {!!errorText && (
            <Text
              style={{
                marginTop: 10,
                color: "#b91c1c",
                paddingHorizontal: 24,
                textAlign: "center",
              }}
            >
              {errorText}
            </Text>
          )}
        </View>
      </SafeAreaView>
    );
  }

  if (!unit) {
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
              fontSize: 18,
              fontWeight: "800",
              color: "#111827",
              marginBottom: 8,
            }}
          >
            Unit not found
          </Text>
          {!!errorText && (
            <Text
              style={{
                color: "#7f1d1d",
                textAlign: "center",
                marginBottom: 12,
              }}
            >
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
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
          />
        }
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
            else {
              router.replace({
                pathname: "/company-stack/unit/[unitId]",
                params: { unitId: unitId ?? "" },
              });
            }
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
            textAlign: "center",
            marginBottom: 6,
          }}
        >
          {unit.unit_name}
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            textAlign: "center",
            marginBottom: 18,
          }}
        >
          Unit Tasks
        </Text>

        <Card title="Create Task">
          {!canCreateTask && (
            <View
              style={{
                backgroundColor: "#fef2f2",
                borderColor: "#fecaca",
                borderWidth: 1,
                borderRadius: 16,
                padding: 14,
                marginBottom: 14,
              }}
            >
              <Text
                style={{
                  color: "#b91c1c",
                  fontWeight: "800",
                  marginBottom: 4,
                }}
              >
                No permission
              </Text>
              <Text style={{ color: "#7f1d1d", lineHeight: 20 }}>
                You do not have permission to create tasks in this unit.
              </Text>
            </View>
          )}

          <TextInput
            value={title}
            onChangeText={setTitle}
            editable={canCreateTask}
            placeholder="Task title"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
              opacity: canCreateTask ? 1 : 0.6,
            }}
          />

          <TextInput
            value={description}
            onChangeText={setDescription}
            editable={canCreateTask}
            placeholder="Task description"
            placeholderTextColor="#9ca3af"
            multiline
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              minHeight: 100,
              textAlignVertical: "top",
              marginBottom: 12,
              opacity: canCreateTask ? 1 : 0.6,
            }}
          />

          <Text
            style={{
              fontSize: 15,
              fontWeight: "800",
              color: "#111827",
              marginBottom: 10,
            }}
          >
            Assign To
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 8, marginBottom: 12 }}
          >
            <Pressable
              onPress={() => canCreateTask && setAssignedTo("")}
              style={{
                paddingHorizontal: 14,
                paddingVertical: 10,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: assignedTo === "" ? "#081534" : "#d1d5db",
                backgroundColor: assignedTo === "" ? "#081534" : "#fff",
                marginRight: 10,
                opacity: canCreateTask ? 1 : 0.6,
              }}
            >
              <Text
                style={{
                  color: assignedTo === "" ? "#fff" : "#111827",
                  fontWeight: "800",
                }}
              >
                Unassigned
              </Text>
            </Pressable>

            {memberOptions.map((member) => (
              <Pressable
                key={member.userId}
                onPress={() => canCreateTask && setAssignedTo(member.userId)}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor:
                    assignedTo === member.userId ? "#081534" : "#d1d5db",
                  backgroundColor:
                    assignedTo === member.userId ? "#081534" : "#fff",
                  marginRight: 10,
                  opacity: canCreateTask ? 1 : 0.6,
                }}
              >
                <Text
                  style={{
                    color: assignedTo === member.userId ? "#fff" : "#111827",
                    fontWeight: "800",
                  }}
                >
                  {member.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <TextInput
            value={dueDate}
            onChangeText={setDueDate}
            editable={canCreateTask}
            placeholder="Due date (YYYY-MM-DD)"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 14,
              opacity: canCreateTask ? 1 : 0.6,
            }}
          />

          <Text
            style={{
              fontSize: 15,
              fontWeight: "800",
              color: "#111827",
              marginBottom: 10,
            }}
          >
            Attach Files
          </Text>

          <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
            <Pressable
              onPress={pickDocument}
              disabled={!canCreateTask}
              style={{
                flex: 1,
                backgroundColor: canCreateTask ? "#081534" : "#94a3b8",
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
              disabled={!canCreateTask}
              style={{
                flex: 1,
                backgroundColor: canCreateTask ? "#081534" : "#94a3b8",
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

          {pendingAttachments.length > 0 && (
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
                Pending Attachments ({pendingAttachments.length})
              </Text>

              {pendingAttachments.map((file, index) => (
                <View
                  key={`${file.uri}-${index}`}
                  style={{
                    paddingVertical: 10,
                    borderBottomWidth:
                      index === pendingAttachments.length - 1 ? 0 : 1,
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

                  <Pressable onPress={() => removePendingAttachment(index)}>
                    <Text style={{ color: "#b91c1c", fontWeight: "800" }}>
                      Remove
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          <Pressable
            onPress={saveTask}
            disabled={!canCreateTask || saving}
            style={{
              backgroundColor: !canCreateTask || saving ? "#94a3b8" : "#081534",
              borderRadius: 18,
              paddingVertical: 16,
              alignItems: "center",
            }}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
                Create Task
              </Text>
            )}
          </Pressable>
        </Card>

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
            <Text style={{ color: "#6b7280" }}>No approved tasks.</Text>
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
      </ScrollView>
    </SafeAreaView>
  );
}