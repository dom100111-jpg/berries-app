import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";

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

type ProofRow = {
  id: string;
  task_id: string;
  uploaded_by: string;
  file_name?: string | null;
  file_type?: string | null;
  storage_path?: string | null;
  title_path?: string | null;
  review_status?: string | null;
  manager_note?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  created_at: string;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type UnitRow = {
  id: string;
  unit_name: string;
  hierarchy_code: string | null;
};

export default function TaskProofReviewScreen() {
  const { taskId } = useLocalSearchParams<{ taskId: string }>();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openingProofId, setOpeningProofId] = useState<string | null>(null);

  const [task, setTask] = useState<TaskRow | null>(null);
  const [unit, setUnit] = useState<UnitRow | null>(null);
  const [proofs, setProofs] = useState<ProofRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [managerNote, setManagerNote] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");
  const [allowedReviewerId, setAllowedReviewerId] = useState("");
  const [canReview, setCanReview] = useState(false);
  const [errorText, setErrorText] = useState("");

  const mountedRef = useRef(true);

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

  const getProofPath = (proof: ProofRow) => {
    const fromStoragePath = normalizeStoragePath(proof.storage_path);
    if (fromStoragePath) return fromStoragePath;

    const fromTitlePath = normalizeStoragePath(proof.title_path);
    if (fromTitlePath) return fromTitlePath;

    return "";
  };

  const getSafeFileName = (proof: ProofRow) => {
    const fileName =
      proof.file_name?.trim() ||
      getProofPath(proof).split("/").pop() ||
      `proof-${proof.id}`;

    return fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  };

  const getMimeType = (proof: ProofRow, fileName: string) => {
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

  const getAllowedReviewerForTask = async (taskRow: TaskRow) => {
    if (!taskRow.assigned_to) return taskRow.created_by;

    const { data, error } = await supabase
      .from("work_reporting_current")
      .select("manager_user_id, relationship_type, priority_no")
      .eq("employee_user_id", taskRow.assigned_to)
      .eq("relationship_type", "direct")
      .order("priority_no", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (error) {
      return taskRow.created_by;
    }

    return data?.manager_user_id || taskRow.created_by;
  };

  const loadData = async (showLoader = true) => {
    if (!taskId) {
      setErrorText("Missing task ID.");
      setLoading(false);
      return;
    }

    try {
      if (showLoader) setLoading(true);
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(authError.message);
        if (showLoader) setLoading(false);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        if (showLoader) setLoading(false);
        return;
      }

      setCurrentUserId(uid);

      const { data: taskRow, error: taskError } = await supabase
        .from("unit_tasks")
        .select(
          "id, unit_id, assigned_to, created_by, title, description, status, due_date, created_at, updated_at"
        )
        .eq("id", taskId)
        .maybeSingle();

      if (taskError) {
        setErrorText(taskError.message);
        if (showLoader) setLoading(false);
        return;
      }

      if (!taskRow) {
        setErrorText("Task not found.");
        if (showLoader) setLoading(false);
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

      const reviewerId = await getAllowedReviewerForTask(safeTask);
      setAllowedReviewerId(reviewerId);
      const { data: member } = await supabase
  .from("company_members")
  .select("role")
  .eq("user_id", uid)
  .eq("member_status", "active")
  .limit(1)
  .maybeSingle();

const role = String(member?.role || "").toLowerCase();

const isManager =
  role === "ceo" ||
  role === "director" ||
  role === "admin" ||
  role === "owner" ||
  role === "hr" ||
  role === "manager";

setCanReview(isManager && reviewerId === uid);

      const { data: unitRow } = await supabase
        .from("company_units")
        .select("id, unit_name, hierarchy_code")
        .eq("id", safeTask.unit_id)
        .maybeSingle();

      setUnit((unitRow as UnitRow) ?? null);

      const { data: proofRows, error: proofError } = await supabase
        .from("task_proofs")
        .select(
          "id, task_id, uploaded_by, file_name, file_type, storage_path, title_path, review_status, manager_note, reviewed_by, reviewed_at, created_at"
        )
        .eq("task_id", taskId)
        .order("created_at", { ascending: false });

      if (proofError) {
        setErrorText(proofError.message);
        if (showLoader) setLoading(false);
        return;
      }

      const safeProofs = (proofRows as ProofRow[]) ?? [];
      setProofs(safeProofs);

      const profileIds = [
        ...new Set(
          [
            safeTask.created_by,
            safeTask.assigned_to,
            reviewerId,
            ...safeProofs.flatMap((row) => [row.uploaded_by, row.reviewed_by]),
          ].filter(Boolean) as string[]
        ),
      ];

      if (profileIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        const map: Record<string, ProfileRow> = {};
        for (const row of profileRows ?? []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      if (showLoader) setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Something went wrong.");
      if (showLoader) setLoading(false);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    loadData(true);

    return () => {
      mountedRef.current = false;
    };
  }, [taskId]);

  useEffect(() => {
    if (!taskId) return;

    const proofsChannel = supabase
      .channel(`task-proofs-review-${taskId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "task_proofs",
          filter: `task_id=eq.${taskId}`,
        },
        async () => {
          if (!mountedRef.current) return;
          await loadData(false);
        }
      )
      .subscribe();

    const tasksChannel = supabase
      .channel(`unit-tasks-review-${taskId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "unit_tasks",
          filter: `id=eq.${taskId}`,
        },
        async () => {
          if (!mountedRef.current) return;
          await loadData(false);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(proofsChannel);
      supabase.removeChannel(tasksChannel);
    };
  }, [taskId]);

  const latestProof = useMemo(() => {
    return proofs.length > 0 ? proofs[0] : null;
  }, [proofs]);

  const openProof = async (proof: ProofRow) => {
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
          // fallback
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

  const approveProof = async () => {
    if (!task || !latestProof) {
      Alert.alert("Missing", "No proof found.");
      return;
    }

    if (!canReview) {
      Alert.alert("No permission", "You are not allowed to review this task proof.");
      return;
    }

    try {
      setSaving(true);

      const { error: proofError } = await supabase
        .from("task_proofs")
        .update({
          review_status: "approved",
          manager_note: managerNote.trim() || null,
          reviewed_by: currentUserId,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", latestProof.id);

      if (proofError) {
        setSaving(false);
        Alert.alert("Approve failed", proofError.message);
        return;
      }

      const { error: taskError } = await supabase
        .from("unit_tasks")
        .update({
          status: "approved",
          updated_at: new Date().toISOString(),
        })
        .eq("id", task.id);

      if (taskError) {
        setSaving(false);
        Alert.alert("Task update failed", taskError.message);
        return;
      }

      if (task.assigned_to) {
        await supabase.from("work_notifications").insert({
          user_id: task.assigned_to,
          sender_id: currentUserId,
          type: "approved",
          title: "Task approved",
          message: "Your task proof was approved",
          task_id: task.id,
        });
      }

      setSaving(false);
      Alert.alert("Approved", "Proof approved successfully.", [
        { text: "OK", onPress: () => router.back() },
      ]);
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message ?? "Could not approve proof.");
    }
  };

  const rejectProof = async () => {
    if (!task || !latestProof) {
      Alert.alert("Missing", "No proof found.");
      return;
    }

    if (!canReview) {
      Alert.alert("No permission", "You are not allowed to review this task proof.");
      return;
    }

    try {
      setSaving(true);

      const { error: proofError } = await supabase
        .from("task_proofs")
        .update({
          review_status: "rejected",
          manager_note: managerNote.trim() || null,
          reviewed_by: currentUserId,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", latestProof.id);

      if (proofError) {
        setSaving(false);
        Alert.alert("Reject failed", proofError.message);
        return;
      }

      const rejectionText = managerNote.trim()
        ? `REJECTED: ${managerNote.trim()}`
        : "REJECTED: Please review and resubmit proof.";

      const nextDescription = task.description
        ? `${task.description}\n\n${rejectionText}`
        : rejectionText;

      const { error: taskError } = await supabase
        .from("unit_tasks")
        .update({
          status: "in_progress",
          description: nextDescription,
          updated_at: new Date().toISOString(),
        })
        .eq("id", task.id);

      if (taskError) {
        setSaving(false);
        Alert.alert("Task update failed", taskError.message);
        return;
      }

      if (task.assigned_to) {
        await supabase.from("work_notifications").insert({
          user_id: task.assigned_to,
          sender_id: currentUserId,
          type: "rejected",
          title: "Task rejected",
          message: managerNote || "Your proof was rejected",
          task_id: task.id,
        });
      }

      setSaving(false);
      Alert.alert("Rejected", "Proof rejected and task returned.", [
        { text: "OK", onPress: () => router.back() },
      ]);
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message ?? "Could not reject proof.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading review...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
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
            else router.replace("/company-stack/unit-tasks");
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
          Review Task Proof
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Manager proof review before final completion.
        </Text>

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
          <Text style={{ fontSize: 18, fontWeight: "900", color: "#111827", marginBottom: 10 }}>
            Task
          </Text>

          <Text style={{ fontSize: 18, fontWeight: "800", color: "#111827", marginBottom: 8 }}>
            {task?.title || "Untitled"}
          </Text>

          {!!task?.description && (
            <Text style={{ color: "#4b5563", lineHeight: 22, marginBottom: 8 }}>
              {task.description}
            </Text>
          )}

          <Text style={{ color: "#374151", marginBottom: 4 }}>
            From: {task ? profilesById[task.created_by]?.full_name || "Unknown" : "Unknown"}
          </Text>

          <Text style={{ color: "#374151", marginBottom: 4 }}>
            To: {task?.assigned_to ? profilesById[task.assigned_to]?.full_name || "Unknown" : "Unassigned"}
          </Text>

          <Text style={{ color: "#374151", marginBottom: 4 }}>
            Unit: {unit?.unit_name || "Unknown"}
          </Text>

          <Text style={{ color: "#374151", marginBottom: 4 }}>
            Code: {unit?.hierarchy_code || "None"}
          </Text>

          <Text style={{ color: "#374151", marginBottom: 4 }}>
            Current Status: {task?.status}
          </Text>

          <Text style={{ color: "#374151", marginBottom: 4 }}>
            Assigned Reviewer:{" "}
            {allowedReviewerId
              ? profilesById[allowedReviewerId]?.full_name || "Unknown"
              : "None"}
          </Text>

          <Text style={{ color: "#374151" }}>
            Due: {task?.due_date || "No due date"}
          </Text>
        </View>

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
          <Text style={{ fontSize: 18, fontWeight: "900", color: "#111827", marginBottom: 12 }}>
            Latest Proof
          </Text>

          {!latestProof ? (
            <Text style={{ color: "#6b7280" }}>No proof uploaded yet.</Text>
          ) : (
            <>
              <Text style={{ color: "#374151", marginBottom: 4 }}>
                Uploaded By:{" "}
                {profilesById[latestProof.uploaded_by]?.full_name || "Unknown"}
              </Text>

              <Text style={{ color: "#374151", marginBottom: 4 }}>
                Review Status: {latestProof.review_status || "pending"}
              </Text>

              <Text style={{ color: "#374151", marginBottom: 4 }}>
                File: {latestProof.file_name || getSafeFileName(latestProof)}
              </Text>

              <Text style={{ color: "#374151", marginBottom: 12 }}>
                Submitted At: {latestProof.created_at}
              </Text>

              <Pressable
                onPress={() => openProof(latestProof)}
                disabled={openingProofId === latestProof.id}
                style={{
                  alignSelf: "flex-start",
                  backgroundColor:
                    openingProofId === latestProof.id ? "#334155" : "#081534",
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 14,
                  marginBottom: 14,
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "900" }}>
                  {openingProofId === latestProof.id ? "Opening..." : "Open Proof"}
                </Text>
              </Pressable>
            </>
          )}

          {!canReview && (
            <View
              style={{
                borderWidth: 1,
                borderColor: "#fecaca",
                backgroundColor: "#fef2f2",
                borderRadius: 16,
                padding: 14,
                marginBottom: 14,
              }}
            >
              <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 4 }}>
                Review Access
              </Text>
              <Text style={{ color: "#7f1d1d", lineHeight: 20 }}>
                You are not the assigned reviewer for this task.
              </Text>
            </View>
          )}

          <TextInput
            value={managerNote}
            onChangeText={setManagerNote}
            placeholder="Manager note"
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
              marginBottom: 14,
            }}
          />

          <View style={{ flexDirection: "row", gap: 10 }}>
            <Pressable
              onPress={approveProof}
              disabled={saving || !latestProof || !canReview}
              style={{
                flex: 1,
                backgroundColor:
                  saving || !latestProof || !canReview ? "#86efac" : "#16a34a",
                borderRadius: 16,
                paddingVertical: 14,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "900" }}>
                {saving ? "Saving..." : "Approve"}
              </Text>
            </Pressable>

            <Pressable
              onPress={rejectProof}
              disabled={saving || !latestProof || !canReview}
              style={{
                flex: 1,
                backgroundColor:
                  saving || !latestProof || !canReview ? "#fda4af" : "#b91c1c",
                borderRadius: 16,
                paddingVertical: 14,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "900" }}>
                {saving ? "Saving..." : "Reject"}
              </Text>
            </Pressable>
          </View>
        </View>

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