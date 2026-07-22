// private-teacher/admin/provider-verification.tsx - Private Teacher Provider Verification
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../../src/lib/supabase";
import { useServiceAdmin } from "../../../../../src/lib/admin-guard";

const BUCKET = "provider-verifications";
const BLUE = "#0f67ff";

type RegistrationRow = {
  id: string;
  user_id: string;
  service_type?: string;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_area?: string | null;
  bio?: string | null;
  years_experience?: string | null;
  certifications?: string[] | null;
  hourly_rate?: number | null;
  service_radius_km?: number | null;
  verification_status?: string | null;
  is_online?: boolean;
  is_available?: boolean;
  rating?: number | null;
  total_jobs?: number | null;
  admin_note?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type VerificationRow = {
  id: string;
  registration_id: string;
  document_type?: string;
  document_url?: string | null;
  file_name?: string | null;
  created_at?: string | null;
  status?: "pending" | "verified" | "rejected" | string | null;
  reviewer_id?: string | null;
  notes?: string | null;
  reviewed_at?: string | null;
  storage_bucket?: string | null;
  mime_type?: string | null;
};

function n(v: any) {
  const num = Number(v || 0);
  return Number.isFinite(num) ? num : 0;
}

function cleanPath(p?: string | null) {
  if (!p) return "";
  const value = String(p).trim();
  if (!value.startsWith("http")) return decodeURIComponent(value);

  const markers = ["/storage/v1/object/sign/", "/storage/v1/object/public/"];
  for (const marker of markers) {
    const index = value.indexOf(marker);
    if (index >= 0) {
      const remainder = value.slice(index + marker.length).split("?")[0] || "";
      const firstSlash = remainder.indexOf("/");
      return decodeURIComponent(
        firstSlash >= 0 ? remainder.slice(firstSlash + 1) : remainder,
      );
    }
  }
  return value;
}

async function getSignedUrlResult(p?: string | null, storageBucket = BUCKET) {
  const fp = cleanPath(p);
  if (!fp) return "";
  if (fp.startsWith("http")) return fp;
  const { data, error } = await supabase.storage
    .from(storageBucket || BUCKET)
    .createSignedUrl(fp, 60 * 30);
  return error
    ? {
        path: fp,
        url: "",
        error: error.message || "Could not create signed URL.",
      }
    : { path: fp, url: data?.signedUrl || "", error: "" };
}

function formatDate(v?: string | null) {
  if (!v) return "No date";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "No date";
  return d.toLocaleString([], {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function docStatusLabel(status?: string | null) {
  if (status === "verified") return "Valid";
  if (status === "rejected") return "Invalid";
  return "Needs review";
}

function docStatusColor(status?: string | null) {
  if (status === "verified") return "#16a34a";
  if (status === "rejected") return "#dc2626";
  return "#f59e0b";
}

function docStatusIcon(
  status?: string | null,
): keyof typeof MaterialCommunityIcons.glyphMap {
  if (status === "verified") return "check-decagram";
  if (status === "rejected") return "close-octagon";
  return "clock-alert-outline";
}

function latestDocumentsByType(docs: VerificationRow[]) {
  const latest = new Map<string, VerificationRow>();
  docs.forEach((doc) => {
    const key = String(doc.document_type || doc.id).toLowerCase();
    const existing = latest.get(key);
    const currentTime = new Date(doc.created_at || "").getTime() || 0;
    const existingTime = new Date(existing?.created_at || "").getTime() || 0;
    if (!existing || currentTime >= existingTime) latest.set(key, doc);
  });
  return Array.from(latest.values());
}

export default function PrivateTeacherProviderVerificationScreen() {
  const adminScope = useServiceAdmin("private-teacher");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState("");
  const [registrations, setRegistrations] = useState<RegistrationRow[]>([]);
  const [verifications, setVerifications] = useState<VerificationRow[]>([]);
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const [documentErrors, setDocumentErrors] = useState<Record<string, string>>(
    {},
  );
  const [expandedId, setExpandedId] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewTitle, setPreviewTitle] = useState("");
  const [reviewingDocId, setReviewingDocId] = useState("");
  const [viewedDocIds, setViewedDocIds] = useState<Record<string, boolean>>({});
  const [visibilityReport, setVisibilityReport] = useState<any>(null);
  const [visibilityError, setVisibilityError] = useState("");
  const [documentLookupError, setDocumentLookupError] = useState("");

  const load = useCallback(async () => {
    if (adminScope.loading) return;
    if (!adminScope.isAdmin) {
      setRegistrations([]);
      setVerifications([]);
      setSignedUrls({});
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setLoading(true);
      setVisibilityError("");
      setDocumentLookupError("");

      const { data: report, error: reportError } = await supabase.rpc(
        "berries_provider_application_visibility_report",
        { p_service_type: "private-teacher" },
      );
      if (reportError)
        setVisibilityError(reportError.message || "Visibility report failed.");
      setVisibilityReport(report || null);

      const { data: scopedRegs, error: scopedError } = await supabase.rpc(
        "berries_get_scoped_provider_applications",
        { p_service_type: "private-teacher", p_status: "pending" },
      );

      let regs = scopedRegs as RegistrationRow[] | null;

      if (scopedError) {
        setVisibilityError(
          scopedError.message || "Scoped provider application lookup failed.",
        );
        const registrationQuery = supabase
          .from("berries_provider_registrations")
          .select("*")
          .eq("service_type", "private-teacher")
          .eq("verification_status", "pending")
          .order("created_at", { ascending: false })
          .limit(300);
        const fallback = await registrationQuery;
        if (fallback.error) throw fallback.error;
        regs = fallback.data as RegistrationRow[] | null;
      }

      setRegistrations((regs || []) as RegistrationRow[]);

      if (regs?.length) {
        const regIds = regs.map((r) => r.id);
        const { data: scopedVers, error: scopedVerificationsError } =
          await supabase.rpc("berries_get_scoped_provider_verifications", {
            p_registration_ids: regIds,
          });
        let vers = scopedVers as VerificationRow[] | null;

        if (scopedVerificationsError) {
          setDocumentLookupError(
            scopedVerificationsError.message ||
              "Scoped document lookup failed.",
          );
          const fallback = await supabase
            .from("berries_provider_verifications")
            .select("*")
            .in("registration_id", regIds);
          if (fallback.error) throw fallback.error;
          vers = fallback.data as VerificationRow[] | null;
        }

        const verList = (vers || []) as VerificationRow[];
        setVerifications(verList);

        const documentSources = verList
          .map((v) => ({
            path: cleanPath(v.document_url),
            bucket: v.storage_bucket || BUCKET,
          }))
          .filter((v) => Boolean(v.path));
        const uniqueSources = Array.from(
          new Map(
            documentSources.map((v) => [`${v.bucket}:${v.path}`, v]),
          ).values(),
        );
        const urlMap: Record<string, string> = {};
        const errorMap: Record<string, string> = {};
        await Promise.all(
          uniqueSources.map(async ({ path, bucket }) => {
            const key = `${bucket}:${path}`;
            const result = await getSignedUrlResult(path, bucket);
            if (typeof result === "string") {
              if (result) urlMap[key] = result;
            } else if (result.url) {
              urlMap[key] = result.url;
            } else if (result.error) {
              errorMap[key] = result.error;
            }
          }),
        );
        setSignedUrls(urlMap);
        setDocumentErrors(errorMap);
      } else {
        setVerifications([]);
        setSignedUrls({});
        setDocumentErrors({});
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to load.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [adminScope]);

  useEffect(() => {
    load();
  }, [load]);

  // Realtime subscription for updates
  useEffect(() => {
    const channel = supabase
      .channel("Private-Teacher-admin-verifications")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "berries_provider_registrations",
        },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  const pending = useMemo(
    () => registrations.filter((r) => r.verification_status === "pending"),
    [registrations],
  );

  async function updateStatus(reg: RegistrationRow, nextStatus: string) {
    try {
      const docs = verifications.filter((v) => v.registration_id === reg.id);
      const currentDocs = latestDocumentsByType(docs);
      const approved = nextStatus === "approved";
      if (approved) {
        if (!currentDocs.length) {
          Alert.alert(
            "Documents required",
            "This provider cannot be approved until verification documents are uploaded and reviewed.",
          );
          return;
        }
        const invalidDocs = currentDocs.filter((d) => d.status === "rejected");
        if (invalidDocs.length) {
          Alert.alert(
            "Invalid documents",
            "This provider has invalid documents. Reject the application or ask the provider to submit new documents.",
          );
          return;
        }
        const unreviewedDocs = currentDocs.filter(
          (d) => d.status !== "verified",
        );
        if (unreviewedDocs.length) {
          Alert.alert(
            "Review documents first",
            "Open each uploaded document and mark it valid before approving this provider.",
          );
          return;
        }
      }

      setSavingId(reg.id);
      const { error } = await supabase.rpc(
        "berries_review_private_teacher_application",
        {
          p_registration_id: reg.id,
          p_status: nextStatus,
          p_note: approved
            ? null
            : "Rejected by private-teacher service admin.",
        },
      );

      if (error) throw error;

      // Teacher profile status is synchronized one-way from the provider master.
      await load();
      Alert.alert("Updated", `Provider marked as ${nextStatus}.`);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not update provider.");
    } finally {
      setSavingId("");
    }
  }

  async function openDoc(doc: VerificationRow) {
    const title = doc.document_type || "Document";
    const fp = cleanPath(doc.document_url);
    if (!fp) {
      Alert.alert("Not uploaded", `${title} was not uploaded.`);
      return;
    }

    try {
      const storageBucket = doc.storage_bucket || BUCKET;
      const sourceKey = `${storageBucket}:${fp}`;
      let url = signedUrls[sourceKey];
      if (!url) {
        const result = await getSignedUrlResult(fp, storageBucket);
        if (typeof result === "string") url = result;
        else {
          url = result.url;
          if (result.error) {
            setDocumentErrors((prev) => ({
              ...prev,
              [sourceKey]: result.error,
            }));
          }
        }
      }

      if (!url) {
        Alert.alert(
          "File missing",
          documentErrors[sourceKey] || `${title} could not be opened.`,
        );
        return;
      }

      const lowerPath = fp.toLowerCase();
      const isPdf =
        lowerPath.endsWith(".pdf") ||
        String(doc.mime_type || "")
          .toLowerCase()
          .includes("pdf");
      if (!isPdf) {
        setPreviewTitle(title);
        setPreviewUrl(url);
        setViewedDocIds((prev) => ({ ...prev, [doc.id]: true }));
        return;
      }

      const safeName = String(
        doc.file_name || fp.split("/").pop() || `${doc.id}.pdf`,
      ).replace(/[^a-zA-Z0-9._-]/g, "_");
      const localUri = `${FileSystem.cacheDirectory || FileSystem.documentDirectory}${doc.id}_${safeName}`;
      const downloaded = await FileSystem.downloadAsync(url, localUri);
      if (!downloaded?.uri)
        throw new Error("The PDF could not be downloaded for review.");

      const sharingAvailable = await Sharing.isAvailableAsync();
      if (!sharingAvailable) {
        throw new Error("No document viewer is available on this device.");
      }

      setViewedDocIds((prev) => ({ ...prev, [doc.id]: true }));
      await Sharing.shareAsync(downloaded.uri, {
        mimeType: "application/pdf",
        dialogTitle: `Review ${title}`,
        UTI: "com.adobe.pdf",
      });
    } catch (error: any) {
      Alert.alert(
        "Unable to open document",
        error?.message || "The document could not be opened.",
      );
    }
  }

  async function reviewDocument(
    doc: VerificationRow,
    nextStatus: "verified" | "rejected",
  ) {
    if (!viewedDocIds[doc.id]) {
      Alert.alert(
        "View document first",
        "Open and inspect this document before marking it valid or rejected.",
      );
      return;
    }

    const applyReview = async () => {
      try {
        setReviewingDocId(doc.id);
        const { error } = await supabase.rpc(
          "berries_review_private_teacher_document",
          {
            p_document_id: doc.id,
            p_status: nextStatus,
            p_notes:
              nextStatus === "rejected"
                ? "Rejected by private-teacher service admin."
                : null,
          },
        );
        if (error) throw error;

        setVerifications((current) =>
          current.map((item) =>
            item.id === doc.id
              ? {
                  ...item,
                  status: nextStatus,
                  reviewed_at: new Date().toISOString(),
                }
              : item,
          ),
        );
        await load();
        Alert.alert(
          "Document updated",
          nextStatus === "verified"
            ? "This document is now valid."
            : "This document has been rejected.",
        );
      } catch (error: any) {
        Alert.alert(
          "Document review failed",
          error?.message || "Could not update this document.",
        );
      } finally {
        setReviewingDocId("");
      }
    };

    if (nextStatus === "rejected") {
      Alert.alert(
        "Reject this document?",
        "The teacher will not be approved until a newer valid document is uploaded.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Reject",
            style: "destructive",
            onPress: () => void applyReview(),
          },
        ],
      );
      return;
    }

    await applyReview();
  }

  if (loading) {
    return (
      <SafeAreaView style={ss.safe}>
        <View style={ss.center}>
          <ActivityIndicator size="large" color={BLUE} />
          <Text style={ss.loadingText}>Loading providers...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!adminScope.isAdmin) {
    return (
      <SafeAreaView style={ss.safe}>
        <View style={ss.topBar}>
          <Pressable style={ss.backButton} onPress={() => router.back()}>
            <MaterialCommunityIcons
              name="chevron-left"
              size={22}
              color="#111827"
            />
          </Pressable>
          <View style={ss.titleBox}>
            <Text style={ss.screenTitle}>Private Teacher Verification</Text>
            <Text style={ss.screenSubtitle}>
              No private teacher admin access
            </Text>
          </View>
          <View style={ss.backButton} />
        </View>
        <View style={ss.center}>
          <MaterialCommunityIcons
            name="shield-alert-outline"
            size={48}
            color="#94a3b8"
          />
          <Text style={ss.emptyTitle}>Admin Access Missing</Text>
          <Text style={ss.emptySub}>
            This account is not assigned as an active private teacher admin for
            this service/location.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={ss.safe}>
      <View style={ss.topBar}>
        <Pressable style={ss.backButton} onPress={() => router.back()}>
          <MaterialCommunityIcons
            name="chevron-left"
            size={22}
            color="#111827"
          />
        </Pressable>
        <View style={ss.titleBox}>
          <Text style={ss.screenTitle}>Private Teacher Verification</Text>
          <Text style={ss.screenSubtitle}>
            {adminScope.scopeLabel} · {pending.length} pending
          </Text>
        </View>
        <Pressable onPress={load}>
          <MaterialCommunityIcons name="refresh" size={18} color={BLUE} />
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={ss.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              load();
            }}
          />
        }
        showsVerticalScrollIndicator={false}
      >
        {pending.length === 0 && registrations.length === 0 ? (
          <>
            <View style={ss.emptyCard}>
              <MaterialCommunityIcons
                name="check-circle-outline"
                size={40}
                color="#94a3b8"
              />
              <Text style={ss.emptyTitle}>
                No provider registrations in your scope
              </Text>
              <Text style={ss.emptySub}>
                New providers will appear here when their service, country, and
                city match this admin assignment.
              </Text>
            </View>
            {visibilityError ? (
              <View style={ss.debugCard}>
                <Text style={ss.debugTitle}>Visibility Error</Text>
                <Text style={ss.debugMono}>{visibilityError}</Text>
              </View>
            ) : null}
            {visibilityReport ? (
              <View style={ss.debugCard}>
                <Text style={ss.debugTitle}>Visibility Check</Text>
                <Text style={ss.debugLine}>
                  Admin access:{" "}
                  {visibilityReport.has_admin_access ? "yes" : "no"}
                </Text>
                <Text style={ss.debugLine}>
                  Pending private-teacher in your scope:{" "}
                  {visibilityReport.scoped_pending_count ?? 0}
                </Text>
                <Text style={ss.debugLine}>
                  Pending private-teacher in database:{" "}
                  {visibilityReport.total_pending_service_count ?? 0}
                </Text>
                <Text style={ss.debugSubTitle}>Your active admin rows</Text>
                {Array.isArray(visibilityReport.admin_rows) &&
                visibilityReport.admin_rows.length ? (
                  visibilityReport.admin_rows.map((row: any, index: number) => (
                    <Text key={`admin-${index}`} style={ss.debugMono}>
                      {row.role || "-"} · {row.service_type || "-"} ·{" "}
                      {row.country_code || "-"} · {row.city || "-"}
                    </Text>
                  ))
                ) : (
                  <Text style={ss.debugMono}>
                    No active private teacher admin assignment found for this
                    account.
                  </Text>
                )}
                {Array.isArray(visibilityReport.outside_scope_samples) &&
                visibilityReport.outside_scope_samples.length ? (
                  <>
                    <Text style={ss.debugSubTitle}>
                      Pending applications outside this scope
                    </Text>
                    {visibilityReport.outside_scope_samples.map(
                      (row: any, index: number) => (
                        <Text key={`outside-${index}`} style={ss.debugMono}>
                          {row.country_code || "-"} · {row.city || "-"} ·
                          normalized: {row.normalized_city || "-"}
                        </Text>
                      ),
                    )}
                  </>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}

        {pending.length === 0 && registrations.length > 0 ? (
          <View style={ss.emptyCard}>
            <MaterialCommunityIcons
              name="check-all"
              size={40}
              color="#10b981"
            />
            <Text style={[ss.emptyTitle, { color: "#10b981" }]}>
              All pending resolved
            </Text>
            <Text style={ss.emptySub}>
              No providers need verification right now.
            </Text>
          </View>
        ) : null}

        {pending.map((reg) => {
          const docs = verifications.filter(
            (v) => v.registration_id === reg.id,
          );
          const expanded = expandedId === reg.id;

          return (
            <View key={reg.id} style={ss.card}>
              <Pressable
                style={ss.cardHeader}
                onPress={() => setExpandedId(expanded ? "" : reg.id)}
              >
                <View style={ss.avatarCircle}>
                  <Text style={ss.avatarText}>
                    {(reg.full_name || "P").trim().slice(0, 1).toUpperCase()}
                  </Text>
                </View>
                <View style={ss.providerInfo}>
                  <Text style={ss.name}>
                    {reg.full_name || "Unknown Provider"}
                  </Text>
                  <Text style={ss.sub}>
                    {reg.phone || "No phone"}{" "}
                    {reg.email ? `· ${reg.email}` : ""}
                  </Text>
                  <Text style={ss.sub}>
                    {reg.service_area || "No service area"}
                  </Text>
                  <View style={ss.metaRow}>
                    <Text style={ss.meta}>
                      ⚡ {reg.years_experience || "0"} yrs
                    </Text>
                    {reg.hourly_rate ? (
                      <Text style={ss.meta}>💰 ${reg.hourly_rate}/hr</Text>
                    ) : null}
                    <Text style={ss.meta}>
                      📍 {reg.service_radius_km || "25"}km
                    </Text>
                  </View>
                  <Text style={ss.date}>
                    Registered {formatDate(reg.created_at)}
                  </Text>
                </View>
                <MaterialCommunityIcons
                  name={expanded ? "chevron-up" : "chevron-down"}
                  size={20}
                  color="#94a3b8"
                />
              </Pressable>

              {expanded && (
                <View style={ss.expandedBody}>
                  {reg.bio ? (
                    <View style={ss.bioCard}>
                      <Text style={ss.bioLabel}>Bio / Experience</Text>
                      <Text style={ss.bioText}>{reg.bio}</Text>
                    </View>
                  ) : null}

                  {reg.certifications && reg.certifications.length > 0 ? (
                    <View style={ss.certCard}>
                      <Text style={ss.certLabel}>Certifications</Text>
                      <View style={ss.certList}>
                        {reg.certifications.map((cert, idx) => (
                          <View key={idx} style={ss.certChip}>
                            <MaterialCommunityIcons
                              name="certificate-outline"
                              size={12}
                              color={BLUE}
                            />
                            <Text style={ss.certText}>{cert}</Text>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}

                  {docs.length > 0 ? (
                    <>
                      <Text style={ss.docSectionTitle}>
                        Uploaded Documents ({docs.length})
                      </Text>
                      <View style={ss.docGrid}>
                        {docs.map((d) => {
                          const path = cleanPath(d.document_url);
                          const storageBucket = d.storage_bucket || BUCKET;
                          const sourceKey = `${storageBucket}:${path}`;
                          const url = signedUrls[sourceKey];
                          const isPdf = path.toLowerCase().endsWith(".pdf");
                          const statusColor = docStatusColor(d.status);
                          const isReviewing = reviewingDocId === d.id;
                          const hasBeenViewed = !!viewedDocIds[d.id];
                          return (
                            <View key={d.id} style={ss.docCard}>
                              <Pressable onPress={() => openDoc(d)}>
                                {url && !isPdf ? (
                                  <Image
                                    source={{ uri: url }}
                                    style={ss.docImage}
                                  />
                                ) : (
                                  <View style={ss.docPlaceholder}>
                                    <MaterialCommunityIcons
                                      name={
                                        isPdf
                                          ? "file-pdf-box"
                                          : "file-document-outline"
                                      }
                                      size={24}
                                      color="#64748b"
                                    />
                                    <Text style={ss.openHint}>Tap to open</Text>
                                  </View>
                                )}
                                <View
                                  style={[
                                    ss.docStatusPill,
                                    { backgroundColor: `${statusColor}18` },
                                  ]}
                                >
                                  <MaterialCommunityIcons
                                    name={docStatusIcon(d.status)}
                                    size={11}
                                    color={statusColor}
                                  />
                                  <Text
                                    style={[
                                      ss.docStatusText,
                                      { color: statusColor },
                                    ]}
                                  >
                                    {docStatusLabel(d.status)}
                                  </Text>
                                </View>
                                <Text style={ss.docLabel}>
                                  {d.document_type || "Document"}
                                </Text>
                                <Text style={ss.docName} numberOfLines={1}>
                                  {d.file_name || "-"}
                                </Text>
                                {documentErrors[sourceKey] ? (
                                  <Text style={ss.docError} numberOfLines={2}>
                                    {documentErrors[sourceKey]}
                                  </Text>
                                ) : null}
                              </Pressable>

                              {!hasBeenViewed ? (
                                <Text style={ss.viewRequiredText}>
                                  View required before review
                                </Text>
                              ) : (
                                <Text style={ss.viewedText}>
                                  Document opened for review
                                </Text>
                              )}
                              <View style={ss.docActionRow}>
                                <Pressable
                                  style={ss.docOpenBtn}
                                  onPress={() => openDoc(d)}
                                >
                                  <MaterialCommunityIcons
                                    name="eye-outline"
                                    size={13}
                                    color={BLUE}
                                  />
                                  <Text style={ss.docOpenText}>View</Text>
                                </Pressable>
                                <Pressable
                                  style={[
                                    ss.docValidBtn,
                                    (!hasBeenViewed ||
                                      isReviewing ||
                                      d.status === "verified") &&
                                      ss.docDisabledBtn,
                                  ]}
                                  onPress={() => reviewDocument(d, "verified")}
                                  disabled={
                                    !hasBeenViewed ||
                                    isReviewing ||
                                    d.status === "verified"
                                  }
                                >
                                  {isReviewing ? (
                                    <ActivityIndicator
                                      color="#16a34a"
                                      size="small"
                                    />
                                  ) : (
                                    <>
                                      <MaterialCommunityIcons
                                        name="check-circle-outline"
                                        size={13}
                                        color="#166534"
                                      />
                                      <Text style={ss.docValidText}>Valid</Text>
                                    </>
                                  )}
                                </Pressable>
                                <Pressable
                                  style={[
                                    ss.docInvalidBtn,
                                    (!hasBeenViewed ||
                                      isReviewing ||
                                      d.status === "rejected") &&
                                      ss.docDisabledBtn,
                                  ]}
                                  onPress={() => reviewDocument(d, "rejected")}
                                  disabled={
                                    !hasBeenViewed ||
                                    isReviewing ||
                                    d.status === "rejected"
                                  }
                                >
                                  <>
                                    <MaterialCommunityIcons
                                      name="close-circle-outline"
                                      size={13}
                                      color="#991b1b"
                                    />
                                    <Text style={ss.docInvalidText}>
                                      Reject
                                    </Text>
                                  </>
                                </Pressable>
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    </>
                  ) : (
                    <View style={ss.noDocsNote}>
                      <MaterialCommunityIcons
                        name="information-outline"
                        size={14}
                        color="#94a3b8"
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={ss.noDocsText}>
                          No document records were found for this application.
                        </Text>
                        <Text style={ss.noDocsHint}>
                          {documentLookupError
                            ? `Document lookup: ${documentLookupError}`
                            : "The provider may need to re-upload because the earlier submission did not save document rows."}
                        </Text>
                      </View>
                    </View>
                  )}

                  <View style={ss.actionRow}>
                    <Pressable
                      style={[
                        ss.approveBtn,
                        savingId === reg.id && { opacity: 0.5 },
                      ]}
                      onPress={() => updateStatus(reg, "approved")}
                      disabled={savingId === reg.id}
                    >
                      {savingId === reg.id ? (
                        <ActivityIndicator color="#fff" size="small" />
                      ) : (
                        <>
                          <MaterialCommunityIcons
                            name="check"
                            size={16}
                            color="#fff"
                          />
                          <Text style={ss.actionText}>Approve</Text>
                        </>
                      )}
                    </Pressable>

                    <Pressable
                      style={[
                        ss.rejectBtn,
                        savingId === reg.id && { opacity: 0.5 },
                      ]}
                      onPress={() => updateStatus(reg, "rejected")}
                      disabled={savingId === reg.id}
                    >
                      <MaterialCommunityIcons
                        name="close"
                        size={16}
                        color="#991b1b"
                      />
                      <Text style={ss.rejectText}>Reject</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          );
        })}

        <View style={{ height: 40 }} />
      </ScrollView>

      {/* Full-Screen Image Preview */}
      <Modal visible={!!previewUrl} transparent animationType="fade">
        <View style={ss.previewOverlay}>
          <Pressable
            style={ss.previewCloseBtn}
            onPress={() => {
              setPreviewUrl("");
              setPreviewTitle("");
            }}
          >
            <MaterialCommunityIcons
              name="close-circle"
              size={32}
              color="#fff"
            />
          </Pressable>
          <Image
            source={{ uri: previewUrl }}
            style={ss.fullPreview}
            resizeMode="contain"
          />
          <Text style={ss.previewTitle}>{previewTitle}</Text>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const ss = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f7fbff" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  loadingText: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
  },
  topBar: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#dbeafe",
  },
  backButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
  },
  titleBox: { flex: 1, marginLeft: 8 },
  screenTitle: { fontSize: 16, fontWeight: "900", color: "#111827" },
  screenSubtitle: {
    fontSize: 10,
    color: "#64748b",
    fontWeight: "700",
    marginTop: 1,
  },
  container: { padding: 10, paddingBottom: 30 },
  emptyCard: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginTop: 12,
  },
  emptyTitle: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: "900",
    color: "#111827",
  },
  emptySub: {
    marginTop: 4,
    fontSize: 10,
    color: "#64748b",
    fontWeight: "600",
    textAlign: "center",
  },
  debugCard: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: "#dbeafe",
    marginTop: 10,
  },
  debugTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 6,
  },
  debugSubTitle: {
    marginTop: 10,
    marginBottom: 4,
    fontSize: 10,
    fontWeight: "900",
    color: "#475569",
    textTransform: "uppercase",
  },
  debugLine: {
    fontSize: 11,
    lineHeight: 17,
    fontWeight: "800",
    color: "#475569",
  },
  debugMono: {
    fontSize: 10,
    lineHeight: 16,
    fontWeight: "700",
    color: "#64748b",
  },
  card: {
    marginBottom: 8,
    borderRadius: 18,
    backgroundColor: "#fff",
    padding: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  cardHeader: { flexDirection: "row", alignItems: "center" },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },
  avatarText: { fontSize: 16, fontWeight: "900", color: BLUE },
  providerInfo: { flex: 1 },
  name: { fontSize: 14, fontWeight: "900", color: "#111827" },
  sub: { fontSize: 10, color: "#64748b", marginTop: 1, fontWeight: "700" },
  metaRow: { flexDirection: "row", gap: 8, marginTop: 3, flexWrap: "wrap" },
  meta: { fontSize: 9, fontWeight: "700", color: "#64748b" },
  date: { fontSize: 9, color: "#94a3b8", marginTop: 3, fontWeight: "600" },
  expandedBody: { marginTop: 10 },
  bioCard: {
    backgroundColor: "#f8fafc",
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
  },
  bioLabel: {
    fontSize: 10,
    fontWeight: "900",
    color: "#475569",
    marginBottom: 4,
  },
  bioText: {
    fontSize: 11,
    color: "#475569",
    fontWeight: "600",
    lineHeight: 16,
  },
  certCard: {
    backgroundColor: "#eff6ff",
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
  },
  certLabel: { fontSize: 10, fontWeight: "900", color: BLUE, marginBottom: 4 },
  certList: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  certChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#fff",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: "#dbeafe",
  },
  certText: { fontSize: 9, fontWeight: "700", color: "#475569" },
  docSectionTitle: {
    fontSize: 11,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
    marginTop: 4,
  },
  docGrid: { gap: 8, marginBottom: 8 },
  docCard: {
    width: "100%",
    borderRadius: 12,
    backgroundColor: "#f8fafc",
    padding: 9,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  docImage: {
    width: "100%",
    height: 180,
    borderRadius: 8,
    backgroundColor: "#e2e8f0",
  },
  docPlaceholder: {
    height: 110,
    borderRadius: 8,
    backgroundColor: "#eef2f7",
    alignItems: "center",
    justifyContent: "center",
  },
  openHint: { marginTop: 4, fontSize: 8, fontWeight: "800", color: "#64748b" },
  docStatusPill: {
    alignSelf: "center",
    marginTop: 6,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  docStatusText: { fontSize: 8, fontWeight: "900" },
  docLabel: {
    marginTop: 6,
    fontSize: 9,
    fontWeight: "900",
    color: "#64748b",
    textAlign: "center",
  },
  docName: {
    marginTop: 2,
    fontSize: 8,
    color: "#94a3b8",
    fontWeight: "600",
    textAlign: "center",
  },
  docError: {
    marginTop: 4,
    fontSize: 8,
    lineHeight: 12,
    color: "#dc2626",
    fontWeight: "700",
    textAlign: "center",
  },
  viewRequiredText: {
    marginTop: 6,
    fontSize: 9,
    fontWeight: "900",
    color: "#dc2626",
  },
  viewedText: {
    marginTop: 6,
    fontSize: 9,
    fontWeight: "900",
    color: "#16a34a",
  },
  docActionRow: { marginTop: 8, flexDirection: "row", gap: 6 },
  docOpenBtn: {
    flex: 1,
    minHeight: 30,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: "#fed7aa",
    backgroundColor: "#fff7ed",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  docOpenText: { fontSize: 9, fontWeight: "900", color: BLUE },
  docValidBtn: {
    flex: 1,
    minHeight: 30,
    borderRadius: 9,
    backgroundColor: "#dcfce7",
    flexDirection: "row",
    gap: 4,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#86efac",
  },
  docValidText: { fontSize: 9, fontWeight: "900", color: "#166534" },
  docInvalidBtn: {
    flex: 1,
    minHeight: 30,
    borderRadius: 9,
    backgroundColor: "#fee2e2",
    flexDirection: "row",
    gap: 4,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#fca5a5",
  },
  docInvalidText: { fontSize: 9, fontWeight: "900", color: "#991b1b" },
  docDisabledBtn: { opacity: 0.45 },
  noDocsNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
  },
  noDocsText: { fontSize: 10, color: "#94a3b8", fontWeight: "600" },
  noDocsHint: {
    marginTop: 3,
    fontSize: 9,
    lineHeight: 13,
    color: "#64748b",
    fontWeight: "700",
  },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  approveBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 999,
    backgroundColor: "#22c55e",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  rejectBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 999,
    backgroundColor: "#fee2e2",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  actionText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  rejectText: { color: "#991b1b", fontSize: 12, fontWeight: "900" },
  previewOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.88)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  previewCloseBtn: { position: "absolute", top: 50, right: 16, zIndex: 10 },
  fullPreview: { width: "100%", height: "72%", borderRadius: 14 },
  previewTitle: {
    marginTop: 14,
    color: "#fff",
    fontSize: 13,
    fontWeight: "900",
  },
});
