import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const DOC_BUCKET = "job-seeker-documents";
const PROFILE_CV_BUCKET = "job-cvs";

type JobProfileRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  cv_file_path?: string | null;
  cv_generated?: boolean | null;
};

type JobSeekerDocumentRow = {
  id: string;
  user_id: string;
  title?: string | null;
  document_type?: string | null;
  file_name?: string | null;
  file_path?: string | null;
  storage_path?: string | null;
  mime_type?: string | null;
  created_at?: string | null;
  is_generated_cv?: boolean;
};

type DocFilter = "all" | "cv" | "certificate" | "education" | "identity" | "other";

function SmallStat({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.smallStat}>
      <Text style={styles.smallStatValue}>{value}</Text>
      <Text style={styles.smallStatLabel}>{label}</Text>
    </View>
  );
}

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.filterChip, active && styles.filterChipActive]}
    >
      <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function formatDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.toLocaleDateString()} ${date.toLocaleTimeString()}`;
}

function documentDisplayName(item: JobSeekerDocumentRow) {
  return item.title || item.file_name || item.document_type || "Document";
}

function fileKindLabel(item: JobSeekerDocumentRow) {
  const joined = `${item.mime_type || ""} ${item.file_name || ""} ${item.document_type || ""}`.toLowerCase();

  if (
    joined.includes("png") ||
    joined.includes("jpg") ||
    joined.includes("jpeg") ||
    joined.includes("gif") ||
    joined.includes("webp") ||
    joined.includes("image")
  ) {
    return "Image";
  }

  if (
    joined.includes("mp4") ||
    joined.includes("mov") ||
    joined.includes("avi") ||
    joined.includes("m4v") ||
    joined.includes("video")
  ) {
    return "Video";
  }

  if (joined.includes("pdf")) return "PDF";
  if (joined.includes("docx") || joined.includes("msword") || joined.includes(".doc")) return "Word";
  if (joined.includes("ppt") || joined.includes("presentation")) return "Slides";
  if (joined.includes("xls") || joined.includes("sheet")) return "Sheet";

  return "File";
}

function getPublicUrl(bucket: string, path?: string | null) {
  if (!path) return "";
  const clean = String(path).trim();
  if (!clean) return "";

  if (clean.startsWith("http://") || clean.startsWith("https://")) {
    return clean;
  }

  const normalized = clean.replace(/^\/+/, "");
  const { data } = supabase.storage.from(bucket).getPublicUrl(normalized);
  return data?.publicUrl || "";
}

async function createSignedUrl(bucket: string, path?: string | null) {
  if (!path) return "";
  const clean = String(path).trim();
  if (!clean) return "";

  if (clean.startsWith("http://") || clean.startsWith("https://")) {
    return clean;
  }

  const normalized = clean.replace(/^\/+/, "");
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(normalized, 60 * 10);

  if (error) throw error;
  return data?.signedUrl || "";
}

function normalizeDocPath(item: JobSeekerDocumentRow) {
  return item.storage_path || item.file_path || "";
}

export default function JobSeekerStoreScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");

  const [profile, setProfile] = useState<JobProfileRow | null>(null);
  const [documents, setDocuments] = useState<JobSeekerDocumentRow[]>([]);

  const [title, setTitle] = useState("");
  const [docType, setDocType] = useState<DocFilter>("cv");
  const [filter, setFilter] = useState<DocFilter>("all");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const [{ data: profileRow, error: profileError }, { data: docRows, error: docsError }] =
        await Promise.all([
          supabase
            .from("job_profiles")
            .select("id, user_id, full_name, cv_file_path, cv_generated")
            .eq("user_id", user.id)
            .maybeSingle(),

          supabase
            .from("job_seeker_documents")
            .select("id, user_id, title, document_type, file_name, file_path, storage_path, mime_type, created_at")
            .eq("user_id", user.id)
            .order("created_at", { ascending: false }),
        ]);

      if (profileError) throw profileError;
      if (docsError) throw docsError;

      const safeProfile = (profileRow as JobProfileRow | null) || null;
      const safeDocs = (docRows as JobSeekerDocumentRow[]) || [];

      setProfile(safeProfile);

      let mergedDocs = [...safeDocs];

      const hasGeneratedCvAlready =
        mergedDocs.some((doc) => {
          const path = normalizeDocPath(doc);
          return !!safeProfile?.cv_file_path && path === safeProfile.cv_file_path;
        }) ||
        mergedDocs.some((doc) => doc.is_generated_cv);

      if (safeProfile?.cv_file_path && !hasGeneratedCvAlready) {
        mergedDocs.unshift({
          id: `generated-cv-${safeProfile.id}`,
          user_id: safeProfile.user_id,
          title: "Generated CV",
          document_type: "cv",
          file_name: safeProfile.cv_file_path.split("/").pop() || "Generated CV",
          file_path: safeProfile.cv_file_path,
          storage_path: safeProfile.cv_file_path,
          mime_type: "application/pdf",
          created_at: null,
          is_generated_cv: true,
        });
      }

      setDocuments(mergedDocs);
    } catch (error: any) {
      console.error("load documents error:", error);
      setErrorText(error?.message || "Failed to load documents.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const filteredDocuments = useMemo(() => {
    if (filter === "all") return documents;
    return documents.filter(
      (item) => String(item.document_type || "").toLowerCase() === filter
    );
  }, [documents, filter]);

  const counts = useMemo(() => {
    return {
      all: documents.length,
      cv: documents.filter((d) => String(d.document_type || "").toLowerCase() === "cv").length,
      certificate: documents.filter((d) => String(d.document_type || "").toLowerCase() === "certificate").length,
      education: documents.filter((d) => String(d.document_type || "").toLowerCase() === "education").length,
      identity: documents.filter((d) => String(d.document_type || "").toLowerCase() === "identity").length,
    };
  }, [documents]);

  const pickAndUploadDocument = useCallback(async () => {
    try {
      setUploading(true);
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: "*/*",
      });

      if (picked.canceled || !picked.assets?.length) return;

      const asset = picked.assets[0];
      const uri = asset.uri;
      const name = asset.name || `document-${Date.now()}`;
      const mimeType = asset.mimeType || "application/octet-stream";

      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      if (!base64) {
        throw new Error("Could not read selected document.");
      }

      const safeFileName = `${Date.now()}-${name.replace(/[^\w.\-]+/g, "_")}`;
      const filePath = `${user.id}/${docType}/${safeFileName}`;

      const arrayBuffer = decode(base64);

      const { error: uploadError } = await supabase.storage
        .from(DOC_BUCKET)
        .upload(filePath, arrayBuffer, {
          contentType: mimeType,
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const insertTitle =
        title.trim() ||
        name.replace(/\.[^/.]+$/, "") ||
        `${docType} document`;

      const { error: insertError } = await supabase.from("job_seeker_documents").insert({
        user_id: user.id,
        title: insertTitle,
        document_type: docType,
        file_name: name,
        file_path: filePath,
        storage_path: filePath,
        mime_type: mimeType,
      });

      if (insertError) throw insertError;

      setTitle("");
      await loadData();

      Alert.alert("Uploaded", "Document uploaded successfully.");
    } catch (error: any) {
      console.error("upload document error:", error);
      setErrorText(error?.message || "Could not upload document.");
      Alert.alert("Upload failed", error?.message || "Could not upload document.");
    } finally {
      setUploading(false);
    }
  }, [docType, loadData, title]);

  const openDocument = useCallback(async (item: JobSeekerDocumentRow) => {
    try {
      setOpeningId(item.id);

      const bucket = item.is_generated_cv ? PROFILE_CV_BUCKET : DOC_BUCKET;
      const path = normalizeDocPath(item);

      if (!path) {
        throw new Error("No file path found for this document.");
      }

      let url = "";
      try {
        url = await createSignedUrl(bucket, path);
      } catch {
        url = getPublicUrl(bucket, path);
      }

      if (!url) {
        throw new Error("Could not build file link.");
      }

      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        throw new Error("This device cannot open this file.");
      }

      await Linking.openURL(url);
    } catch (error: any) {
      Alert.alert("Open failed", error?.message || "Could not open document.");
    } finally {
      setOpeningId(null);
    }
  }, []);

  const deleteDocument = useCallback(async (item: JobSeekerDocumentRow) => {
    if (item.is_generated_cv) {
      Alert.alert(
        "Generated CV",
        "This CV came from the CV generator. Remove or replace it from the CV generator flow, not from the store list."
      );
      return;
    }

    Alert.alert(
      "Delete document",
      `Delete "${documentDisplayName(item)}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              setDeletingId(item.id);

              const path = normalizeDocPath(item);

              const { error: dbError } = await supabase
                .from("job_seeker_documents")
                .delete()
                .eq("id", item.id);

              if (dbError) throw dbError;

              if (path) {
                await supabase.storage.from(DOC_BUCKET).remove([path]);
              }

              await loadData();
            } catch (error: any) {
              Alert.alert("Delete failed", error?.message || "Could not delete document.");
            } finally {
              setDeletingId(null);
            }
          },
        },
      ]
    );
  }, [loadData]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#3556a8" />
          <Text style={styles.loadingText}>Loading documents...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/job-seeker");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroTitle}>
            {(profile?.full_name || "My").split(" ")[0]}'s Documents
          </Text>

          <View style={styles.heroStatsRow}>
            <SmallStat label="All" value={counts.all} />
            <SmallStat label="CV" value={counts.cv} />
            <SmallStat label="Cert" value={counts.certificate} />
            <SmallStat label="Edu" value={counts.education} />
            <SmallStat label="ID" value={counts.identity} />
          </View>
        </View>

        <View style={styles.sectionCardSmall}>
          <Text style={styles.sectionTitle}>Upload</Text>

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Document title"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          <View style={styles.uploadTypeRow}>
            <FilterChip label="CV" active={docType === "cv"} onPress={() => setDocType("cv")} />
            <FilterChip
              label="Cert"
              active={docType === "certificate"}
              onPress={() => setDocType("certificate")}
            />
            <FilterChip
              label="Edu"
              active={docType === "education"}
              onPress={() => setDocType("education")}
            />
            <FilterChip
              label="ID"
              active={docType === "identity"}
              onPress={() => setDocType("identity")}
            />
            <FilterChip
              label="Other"
              active={docType === "other"}
              onPress={() => setDocType("other")}
            />
          </View>

          <Pressable
            onPress={pickAndUploadDocument}
            style={styles.uploadButton}
            disabled={uploading}
          >
            <Text style={styles.uploadButtonText}>
              {uploading ? "Uploading..." : "Upload Document"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.sectionCardSmall}>
          <Pressable
            onPress={() => setFiltersOpen((prev) => !prev)}
            style={styles.filterHeaderRow}
          >
            <Text style={styles.sectionTitle}>Filters</Text>
            <Text style={styles.filterToggleText}>{filtersOpen ? "▲" : "▼"}</Text>
          </Pressable>

          {filtersOpen ? (
            <View style={styles.filterRow}>
              <FilterChip label="All" active={filter === "all"} onPress={() => setFilter("all")} />
              <FilterChip label="CV" active={filter === "cv"} onPress={() => setFilter("cv")} />
              <FilterChip
                label="Certificate"
                active={filter === "certificate"}
                onPress={() => setFilter("certificate")}
              />
              <FilterChip
                label="Education"
                active={filter === "education"}
                onPress={() => setFilter("education")}
              />
              <FilterChip
                label="Identity"
                active={filter === "identity"}
                onPress={() => setFilter("identity")}
              />
              <FilterChip
                label="Other"
                active={filter === "other"}
                onPress={() => setFilter("other")}
              />
            </View>
          ) : null}
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Saved Files</Text>

          {filteredDocuments.length === 0 ? (
            <Text style={styles.emptyText}>No documents saved yet.</Text>
          ) : (
            <View style={styles.documentList}>
              {filteredDocuments.map((item) => (
                <View key={item.id} style={styles.documentCard}>
                  <Pressable
                    onPress={() => openDocument(item)}
                    style={styles.documentOpenArea}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.documentTitle}>
                        {documentDisplayName(item)}
                      </Text>
                      <Text style={styles.documentMeta}>
                        {String(item.document_type || "other").toUpperCase()}
                        {item.is_generated_cv ? " • GENERATED CV" : ""}
                      </Text>
                      <Text style={styles.documentMeta}>{fileKindLabel(item)}</Text>
                      <Text style={styles.documentMeta}>{item.file_name || "No file name"}</Text>
                      <Text style={styles.documentMeta}>{formatDate(item.created_at)}</Text>
                    </View>

                    <View style={styles.openPill}>
                      <Text style={styles.openPillText}>
                        {openingId === item.id ? "..." : "Open"}
                      </Text>
                    </View>
                  </Pressable>

                  {!item.is_generated_cv ? (
                    <View style={styles.documentButtonsRow}>
                      <Pressable
                        onPress={() => openDocument(item)}
                        style={styles.secondaryMiniButton}
                      >
                        <Text style={styles.secondaryMiniButtonText}>View</Text>
                      </Pressable>

                      <Pressable
                        onPress={() => deleteDocument(item)}
                        disabled={deletingId === item.id}
                        style={styles.deleteMiniButton}
                      >
                        <Text style={styles.deleteMiniButtonText}>
                          {deletingId === item.id ? "Deleting..." : "Delete"}
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <Text style={styles.generatedHint}>
                      This CV came from the CV generator.
                    </Text>
                  )}
                </View>
              ))}
            </View>
          )}
        </View>

        <View style={{ height: 30 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  heroCard: {
    backgroundColor: "rgba(230,240,255,0.72)",
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  heroTitle: {
    color: "#081534",
    fontSize: 19,
    fontWeight: "900",
    marginBottom: 10,
  },
  heroStatsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  smallStat: {
    flex: 1,
    minWidth: 0,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  smallStatValue: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "900",
    marginBottom: 1,
  },
  smallStatLabel: {
    color: "#64748b",
    fontSize: 9,
    fontWeight: "700",
    textAlign: "center",
  },
  sectionCard: {
    backgroundColor: "rgba(255,255,255,0.9)",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  sectionCardSmall: {
    backgroundColor: "rgba(255,255,255,0.9)",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 14,
    marginBottom: 12,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 17,
    fontWeight: "900",
    marginBottom: 10,
  },
  input: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: "#111827",
    fontWeight: "600",
    marginBottom: 10,
  },
  uploadTypeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 10,
  },
  filterHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  filterToggleText: {
    color: "#3556a8",
    fontSize: 14,
    fontWeight: "900",
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  filterChip: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  filterChipActive: {
    backgroundColor: "#dbeafe",
    borderColor: "#93c5fd",
  },
  filterChipText: {
    color: "#3556a8",
    fontWeight: "800",
    fontSize: 12,
  },
  filterChipTextActive: {
    color: "#1d4ed8",
  },
  uploadButton: {
    backgroundColor: "#6ea8fe",
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  uploadButtonText: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 15,
  },
  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  errorTitle: {
    color: "#b91c1c",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 4,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 21,
    fontSize: 13,
    fontWeight: "600",
  },
  documentList: {
    gap: 10,
  },
  documentCard: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 16,
    padding: 12,
  },
  documentOpenArea: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  documentTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 4,
  },
  documentMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 2,
  },
  openPill: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  openPillText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 12,
  },
  documentButtonsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },
  secondaryMiniButton: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  secondaryMiniButtonText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 13,
  },
  deleteMiniButton: {
    flex: 1,
    backgroundColor: "#fff1f2",
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#fecdd3",
  },
  deleteMiniButtonText: {
    color: "#be123c",
    fontWeight: "900",
    fontSize: 13,
  },
  generatedHint: {
    marginTop: 10,
    color: "#3556a8",
    fontSize: 12,
    fontWeight: "700",
  },
});