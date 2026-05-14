import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type MyDocumentRow = {
  id: string;
  company_id: string;
  user_id: string;
  title: string;
  document_type: string;
  file_name: string;
  file_type: string | null;
  storage_path: string;
  created_at: string;
  notes: string | null;
};

function SectionCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "#ffffff",
        borderRadius: 24,
        padding: 18,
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

function Badge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "blue" | "green";
}) {
  const colors =
    tone === "blue"
      ? { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" }
      : tone === "green"
      ? { bg: "#ecfdf5", border: "#86efac", text: "#166534" }
      : { bg: "#fff", border: "#d1d5db", text: "#111827" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text
        style={{
          color: colors.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function formatDocumentType(value: string) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function MeDocumentsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [companyMember, setCompanyMember] = useState<CompanyMemberRow | null>(null);
  const [documents, setDocuments] = useState<MyDocumentRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [docType, setDocType] = useState<
    "general" | "proof" | "certificate" | "contract" | "id_copy"
  >("general");

  const groupedDocuments = useMemo(() => {
    return {
      general: documents.filter((d) => d.document_type === "general"),
      proof: documents.filter((d) => d.document_type === "proof"),
      certificate: documents.filter((d) => d.document_type === "certificate"),
      contract: documents.filter((d) => d.document_type === "contract"),
      id_copy: documents.filter((d) => d.document_type === "id_copy"),
    };
  }, [documents]);

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user?.id;

      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: profileRow } = await supabase
        .from("profiles")
        .select("id, full_name")
        .eq("id", uid)
        .limit(1)
        .maybeSingle();

      setProfile((profileRow as ProfileRow) ?? null);

      const { data: memberRow, error: memberError } = await supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberError) {
        setErrorText(`Membership error: ${memberError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!memberRow) {
        setCompanyMember(null);
        setDocuments([]);
        setErrorText("No active company membership found for this user.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCompanyMember(memberRow as CompanyMemberRow);

      const { data: documentRows, error: documentsError } = await supabase
        .from("employee_documents")
        .select(
          "id, company_id, user_id, title, document_type, file_name, file_type, storage_path, created_at, notes"
        )
        .eq("company_id", memberRow.company_id)
        .eq("user_id", uid)
        .order("created_at", { ascending: false });

      if (documentsError) {
        setErrorText(`Documents error: ${documentsError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setDocuments((documentRows as MyDocumentRow[]) ?? []);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown documents screen error.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const pickAndUploadDocument = async () => {
    if (!companyMember?.company_id || !companyMember?.user_id) {
      Alert.alert("Missing data", "No active company membership found.");
      return;
    }

    try {
      setUploading(true);

      const picked = await DocumentPicker.getDocumentAsync({
        multiple: false,
        copyToCacheDirectory: true,
      });

      if (picked.canceled || !picked.assets?.[0]) {
        setUploading(false);
        return;
      }

      const file = picked.assets[0];
      const safeTitle =
        title.trim() || file.name?.replace(/\.[^/.]+$/, "") || "My Document";
      const safeNotes = notes.trim() || null;
      const ext =
        file.name?.includes(".") ? file.name.split(".").pop()?.toLowerCase() : "file";
      const storagePath = `${companyMember.company_id}/${companyMember.user_id}/${Date.now()}-${file.name || `document.${ext}`}`;

      const response = await fetch(file.uri);
      const arrayBuffer = await response.arrayBuffer();

      const { error: uploadError } = await supabase.storage
        .from("employee-documents")
        .upload(storagePath, arrayBuffer, {
          contentType: file.mimeType || "application/octet-stream",
          upsert: false,
        });

      if (uploadError) {
        setUploading(false);
        Alert.alert("Upload failed", uploadError.message);
        return;
      }

      const { error: insertError } = await supabase.from("employee_documents").insert({
        company_id: companyMember.company_id,
        user_id: companyMember.user_id,
        title: safeTitle,
        document_type: docType,
        file_name: file.name || safeTitle,
        file_type: file.mimeType || null,
        storage_path: storagePath,
        notes: safeNotes,
      });

      if (insertError) {
        setUploading(false);
        Alert.alert("Save failed", insertError.message);
        return;
      }

      setTitle("");
      setNotes("");
      setDocType("general");
      setUploading(false);
      await loadData();
      Alert.alert("Uploaded", "Your document was uploaded successfully.");
    } catch (err: any) {
      setUploading(false);
      Alert.alert("Error", err?.message || "Could not upload document.");
    }
  };

  const openDocument = async (item: MyDocumentRow) => {
    try {
      setOpeningId(item.id);

      const { data, error } = await supabase.storage
        .from("employee-documents")
        .createSignedUrl(item.storage_path, 60 * 60);

      if (error || !data?.signedUrl) {
        setOpeningId(null);
        Alert.alert("Open failed", error?.message || "Could not create file link.");
        return;
      }

      const safeFileName =
        item.file_name?.replace(/[^a-zA-Z0-9._-]/g, "_") || `document-${Date.now()}`;

      const localUri = `${FileSystem.cacheDirectory}${safeFileName}`;

      const downloaded = await FileSystem.downloadAsync(data.signedUrl, localUri);

      if (!downloaded?.uri) {
        setOpeningId(null);
        Alert.alert("Open failed", "Could not download file.");
        return;
      }

      const canShare = await Sharing.isAvailableAsync();

      if (!canShare) {
        setOpeningId(null);
        Alert.alert("Open failed", "This device cannot open the file.");
        return;
      }

      await Sharing.shareAsync(downloaded.uri, {
        mimeType: item.file_type || undefined,
        dialogTitle: item.file_name,
      });

      setOpeningId(null);
    } catch (err: any) {
      setOpeningId(null);
      Alert.alert("Error", err?.message || "Could not open document.");
    }
  };

  const deleteDocument = async (item: MyDocumentRow) => {
    Alert.alert("Delete Document", `Delete "${item.title}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const { error: storageError } = await supabase.storage
              .from("employee-documents")
              .remove([item.storage_path]);

            if (storageError) {
              Alert.alert("Delete failed", storageError.message);
              return;
            }

            const { error: deleteError } = await supabase
              .from("employee_documents")
              .delete()
              .eq("id", item.id);

            if (deleteError) {
              Alert.alert("Delete failed", deleteError.message);
              return;
            }

            setDocuments((prev) => prev.filter((doc) => doc.id !== item.id));
            Alert.alert("Deleted", "Document removed.");
          } catch (err: any) {
            Alert.alert("Error", err?.message || "Could not delete document.");
          }
        },
      },
    ]);
  };

  const renderDocumentList = (items: MyDocumentRow[]) => {
    if (items.length === 0) {
      return <Text style={{ color: "#6b7280", fontSize: 16 }}>No documents here yet.</Text>;
    }

    return items.map((item, index) => (
      <View
        key={item.id}
        style={{
          paddingVertical: 14,
          borderBottomWidth: index === items.length - 1 ? 0 : 1,
          borderBottomColor: "#eef2f7",
        }}
      >
        <Text
          style={{
            fontSize: 17,
            fontWeight: "800",
            color: "#111827",
            marginBottom: 8,
          }}
        >
          {item.title}
        </Text>

        <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 4 }}>
          <Badge label={formatDocumentType(item.document_type)} tone="blue" />
          <Badge label={item.file_type || "file"} tone="neutral" />
        </View>

        <Text style={{ color: "#374151", lineHeight: 22 }}>
          File Name: {item.file_name}
        </Text>

        <Text style={{ color: "#374151", lineHeight: 22 }}>
          Uploaded: {item.created_at}
        </Text>

        {!!item.notes && (
          <Text style={{ color: "#374151", lineHeight: 22, marginTop: 4 }}>
            Notes: {item.notes}
          </Text>
        )}

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            marginTop: 12,
          }}
        >
          <Pressable
            onPress={() => openDocument(item)}
            disabled={openingId === item.id}
            style={{
              backgroundColor: "#081534",
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 14,
              marginRight: 10,
              marginBottom: 10,
              opacity: openingId === item.id ? 0.7 : 1,
            }}
          >
            {openingId === item.id ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontWeight: "800" }}>Open</Text>
            )}
          </Pressable>

          <Pressable
            onPress={() => deleteDocument(item)}
            style={{
              backgroundColor: "#fff1f2",
              borderWidth: 1,
              borderColor: "#fda4af",
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 14,
              marginBottom: 10,
            }}
          >
            <Text style={{ color: "#be123c", fontWeight: "800" }}>Delete</Text>
          </Pressable>
        </View>
      </View>
    ));
  };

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
            fontSize: 34,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          My Documents
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          My personal work files, proofs, records, and uploaded documents.
        </Text>

        <View
          style={{
            backgroundColor: "#081534",
            borderRadius: 28,
            padding: 20,
            marginBottom: 16,
          }}
        >
          <Text
            style={{
              color: "#cbd5e1",
              fontSize: 13,
              fontWeight: "800",
              marginBottom: 10,
              letterSpacing: 0.6,
            }}
          >
            DOCUMENT SPACE
          </Text>

          <Text
            style={{
              color: "#fff",
              fontSize: 28,
              fontWeight: "900",
              marginBottom: 8,
            }}
          >
            {profile?.full_name || "Employee"}
          </Text>

          <Text
            style={{
              color: "#dbeafe",
              fontSize: 15,
              lineHeight: 24,
            }}
          >
            Active Company: {companyMember?.company_id || "None"}
          </Text>

          <Text
            style={{
              color: "#dbeafe",
              fontSize: 14,
              lineHeight: 22,
              marginTop: 8,
            }}
          >
            Keep your own work proofs, certificates, contracts, ID copies, and general files here.
          </Text>
        </View>

        {loading ? (
          <View style={{ paddingTop: 40, alignItems: "center" }}>
            <ActivityIndicator />
            <Text style={{ marginTop: 10, color: "#6b7280" }}>
              Loading my documents...
            </Text>
          </View>
        ) : (
          <>
            <View style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
              <View
                style={{
                  flex: 1,
                  backgroundColor: "#fff",
                  borderRadius: 22,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                }}
              >
                <Text style={{ fontSize: 28, fontWeight: "900", color: "#081534" }}>
                  {documents.length}
                </Text>
                <Text style={{ marginTop: 6, color: "#6b7280", fontWeight: "700" }}>
                  Total Docs
                </Text>
              </View>

              <View
                style={{
                  flex: 1,
                  backgroundColor: "#fff",
                  borderRadius: 22,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                }}
              >
                <Text style={{ fontSize: 28, fontWeight: "900", color: "#1d4ed8" }}>
                  {groupedDocuments.proof.length}
                </Text>
                <Text style={{ marginTop: 6, color: "#6b7280", fontWeight: "700" }}>
                  Proofs
                </Text>
              </View>

              <View
                style={{
                  flex: 1,
                  backgroundColor: "#fff",
                  borderRadius: 22,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                }}
              >
                <Text style={{ fontSize: 28, fontWeight: "900", color: "#166534" }}>
                  {groupedDocuments.certificate.length}
                </Text>
                <Text style={{ marginTop: 6, color: "#6b7280", fontWeight: "700" }}>
                  Certificates
                </Text>
              </View>
            </View>

            <SectionCard title="Upload Document">
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "800",
                  color: "#111827",
                  marginBottom: 8,
                }}
              >
                Document Type
              </Text>

              <View style={{ flexDirection: "row", flexWrap: "wrap", marginBottom: 10 }}>
                {(["general", "proof", "certificate", "contract", "id_copy"] as const).map(
                  (type) => (
                    <Pressable
                      key={type}
                      onPress={() => setDocType(type)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 999,
                        backgroundColor: docType === type ? "#081534" : "#fff",
                        borderWidth: 1,
                        borderColor: docType === type ? "#081534" : "#d1d5db",
                        marginRight: 8,
                        marginBottom: 8,
                      }}
                    >
                      <Text
                        style={{
                          color: docType === type ? "#fff" : "#111827",
                          fontWeight: "800",
                          fontSize: 13,
                          textTransform: "capitalize",
                        }}
                      >
                        {formatDocumentType(type)}
                      </Text>
                    </Pressable>
                  )
                )}
              </View>

              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Document title"
                placeholderTextColor="#9ca3af"
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 15,
                  marginBottom: 12,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                }}
              />

              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Notes (optional)"
                placeholderTextColor="#9ca3af"
                multiline
                style={{
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 18,
                  paddingHorizontal: 16,
                  paddingVertical: 15,
                  minHeight: 100,
                  textAlignVertical: "top",
                  marginBottom: 12,
                  backgroundColor: "#fff",
                  fontSize: 16,
                  color: "#111827",
                }}
              />

              <Pressable
                onPress={pickAndUploadDocument}
                disabled={uploading}
                style={{
                  backgroundColor: "#081534",
                  paddingVertical: 16,
                  borderRadius: 18,
                  alignItems: "center",
                  opacity: uploading ? 0.7 : 1,
                }}
              >
                {uploading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text
                    style={{
                      color: "#fff",
                      fontWeight: "900",
                      fontSize: 16,
                    }}
                  >
                    Upload Document
                  </Text>
                )}
              </Pressable>
            </SectionCard>

            <SectionCard title={`General Documents (${groupedDocuments.general.length})`}>
              {renderDocumentList(groupedDocuments.general)}
            </SectionCard>

            <SectionCard title={`Proof Documents (${groupedDocuments.proof.length})`}>
              {renderDocumentList(groupedDocuments.proof)}
            </SectionCard>

            <SectionCard title={`Certificates (${groupedDocuments.certificate.length})`}>
              {renderDocumentList(groupedDocuments.certificate)}
            </SectionCard>

            <SectionCard title={`Contracts (${groupedDocuments.contract.length})`}>
              {renderDocumentList(groupedDocuments.contract)}
            </SectionCard>

            <SectionCard title={`ID Copies (${groupedDocuments.id_copy.length})`}>
              {renderDocumentList(groupedDocuments.id_copy)}
            </SectionCard>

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
                <Text
                  style={{
                    color: "#b91c1c",
                    fontWeight: "900",
                    marginBottom: 6,
                  }}
                >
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