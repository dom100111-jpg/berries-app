import { router } from "expo-router";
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
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const DOCUMENT_BUCKET = "job-seeker-documents";

type RawJobApplicationRow = {
  id: string;
  job_id: string;
  company_id?: string | null;

  user_id?: string | null;
  applicant_user_id?: string | null;
  applicant_id?: string | null;

  job_profile_id?: string | null;
  applicant_profile_id?: string | null;

  selected_cv_document_id?: string | null;
  attached_document_ids?: string[] | null;

  applicant_note?: string | null;
  cover_note?: string | null;
  company_note?: string | null;

  status?: string | null;
  application_status?: string | null;

  created_at?: string | null;
  updated_at?: string | null;
};

type JobApplicationRow = {
  id: string;
  job_id: string;
  company_id?: string | null;
  applicant_user_id: string;
  applicant_profile_id?: string | null;
  selected_cv_document_id?: string | null;
  attached_document_ids?: string[] | null;
  applicant_note?: string | null;
  company_note?: string | null;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type RawJobPostRow = {
  id: string;
  company_id: string;
  title?: string | null;
  description?: string | null;
  requirements?: string | null;

  location_country?: string | null;
  location_region?: string | null;
  location_city?: string | null;
  location_address?: string | null;

  country?: string | null;
  region?: string | null;
  city?: string | null;
  address?: string | null;

  salary_range?: string | null;
  currency?: string | null;

  job_type?: string | null;
  employment_type?: string | null;

  work_style?: string | null;
  workplace_type?: string | null;

  department?: string | null;
  status?: string | null;
  visibility?: string | null;
  expires_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type JobPostRow = {
  id: string;
  company_id: string;
  title?: string | null;
  description?: string | null;
  requirements?: string | null;
  location_country?: string | null;
  location_region?: string | null;
  location_city?: string | null;
  location_address?: string | null;
  salary_range?: string | null;
  currency?: string | null;
  job_type?: string | null;
  work_style?: string | null;
  department?: string | null;
  status?: string | null;
  visibility?: string | null;
  expires_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
};

type JobSeekerDocumentRow = {
  id: string;
  user_id: string;
  title?: string | null;
  document_type?: string | null;
  file_name?: string | null;
  storage_path?: string | null;
  file_path?: string | null;
  mime_type?: string | null;
  created_at?: string | null;
};

type JobApplicationUpdateRow = {
  id: string;
  application_id: string;
  job_id: string;
  company_id: string;
  applicant_user_id: string;
  applicant_profile_id?: string | null;
  created_by: string;
  update_type?:
    | "interview"
    | "hired"
    | "rejected"
    | "reviewing"
    | "shortlisted"
    | "note"
    | null;
  title?: string | null;
  message?: string | null;
  interview_date?: string | null;
  interview_time?: string | null;
  interview_mode?: string | null;
  interview_location?: string | null;
  meeting_link?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ApplicationCard = {
  application: JobApplicationRow;
  job: JobPostRow | null;
  company: CompanyRow | null;
  selectedCv: JobSeekerDocumentRow | null;
  attachments: JobSeekerDocumentRow[];
  updates: JobApplicationUpdateRow[];
};

function normalizeApplication(row: RawJobApplicationRow): JobApplicationRow | null {
  const applicantUserId =
    row.applicant_user_id ||
    row.user_id ||
    row.applicant_id ||
    "";

  if (!row.id || !row.job_id || !applicantUserId) return null;

  return {
    id: row.id,
    job_id: row.job_id,
    company_id: row.company_id || null,
    applicant_user_id: applicantUserId,
    applicant_profile_id: row.applicant_profile_id || row.job_profile_id || null,
    selected_cv_document_id: row.selected_cv_document_id || null,
    attached_document_ids: row.attached_document_ids || [],
    applicant_note: row.applicant_note || row.cover_note || null,
    company_note: row.company_note || null,
    status: row.status || row.application_status || "pending",
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

function normalizeJob(row: RawJobPostRow): JobPostRow {
  return {
    id: row.id,
    company_id: row.company_id,
    title: row.title || null,
    description: row.description || null,
    requirements: row.requirements || null,
    location_country: row.location_country || row.country || null,
    location_region: row.location_region || row.region || null,
    location_city: row.location_city || row.city || null,
    location_address: row.location_address || row.address || null,
    salary_range: row.salary_range || null,
    currency: row.currency || null,
    job_type: row.job_type || row.employment_type || null,
    work_style: row.work_style || row.workplace_type || null,
    department: row.department || null,
    status: row.status || null,
    visibility: row.visibility || null,
    expires_at: row.expires_at || null,
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

function statusTone(status?: string | null) {
  const safe = String(status || "pending").toLowerCase().trim();

  if (safe === "accepted" || safe === "hired") {
    return { bg: "#ecfdf5", border: "#86efac", text: "#166534", label: "Hired" };
  }

  if (safe === "rejected") {
    return { bg: "#fef2f2", border: "#fca5a5", text: "#b91c1c", label: "Rejected" };
  }

  if (safe === "interview") {
    return { bg: "#eef2ff", border: "#c7d2fe", text: "#3730a3", label: "Interview" };
  }

  if (safe === "shortlisted") {
    return { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8", label: "Shortlisted" };
  }

  if (safe === "reviewing") {
    return { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8", label: "Reviewing" };
  }

  return { bg: "#fffbeb", border: "#fcd34d", text: "#b45309", label: "Pending" };
}

function updateTone(type?: string | null) {
  const safe = String(type || "note").toLowerCase().trim();

  if (safe === "hired") {
    return { bg: "#ecfdf5", border: "#86efac", text: "#166534", label: "Hired" };
  }

  if (safe === "rejected") {
    return { bg: "#fef2f2", border: "#fca5a5", text: "#b91c1c", label: "Rejected" };
  }

  if (safe === "interview") {
    return { bg: "#eef2ff", border: "#c7d2fe", text: "#3730a3", label: "Interview" };
  }

  if (safe === "shortlisted") {
    return { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8", label: "Shortlisted" };
  }

  if (safe === "reviewing") {
    return { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8", label: "Reviewing" };
  }

  return { bg: "#ffffff", border: "#c9dcff", text: "#081534", label: "Note" };
}

function formatDocumentName(doc?: JobSeekerDocumentRow | null) {
  if (!doc) return "No document";
  return doc.title || doc.file_name || doc.document_type || "Document";
}

function formatInterviewLine(update: JobApplicationUpdateRow) {
  const pieces = [
    update.interview_date || "",
    update.interview_time || "",
    update.interview_mode || "",
  ].filter(Boolean);

  return pieces.length ? pieces.join(" • ") : "Interview details not set";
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

function DocumentButton({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.docButton}>
      <Text style={styles.docButtonText}>{label}</Text>
    </Pressable>
  );
}

export default function MyApplicationsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");
  const [applications, setApplications] = useState<JobApplicationRow[]>([]);
  const [jobsById, setJobsById] = useState<Record<string, JobPostRow>>({});
  const [companiesById, setCompaniesById] = useState<Record<string, CompanyRow>>({});
  const [documentsById, setDocumentsById] = useState<Record<string, JobSeekerDocumentRow>>({});
  const [updatesByApplicationId, setUpdatesByApplicationId] = useState<
    Record<string, JobApplicationUpdateRow[]>
  >({});

  const openDocument = useCallback(async (doc: JobSeekerDocumentRow | null) => {
    if (!doc) {
      Alert.alert("Unavailable", "This document was not found.");
      return;
    }

    try {
      setOpeningDocId(doc.id);

      const path = doc.storage_path || doc.file_path || "";
      if (!path) {
        throw new Error("This document has no saved file path.");
      }

      let url = "";
      try {
        url = await createSignedUrl(DOCUMENT_BUCKET, path);
      } catch {
        url = getPublicUrl(DOCUMENT_BUCKET, path);
      }

      if (!url) {
        throw new Error("Could not generate document link.");
      }

      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        throw new Error("This device cannot open this document.");
      }

      await Linking.openURL(url);
    } catch (error: any) {
      Alert.alert("Open failed", error?.message || "Could not open document.");
    } finally {
      setOpeningDocId(null);
    }
  }, []);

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

      const { data: appRows, error: appError } = await supabase
        .from("job_applications")
        .select("*")
        .or(`user_id.eq.${user.id},applicant_user_id.eq.${user.id}`)
        .order("created_at", { ascending: false });

      if (appError) throw appError;

      const normalizedApps = ((appRows as RawJobApplicationRow[]) || [])
        .map(normalizeApplication)
        .filter((item): item is JobApplicationRow => !!item);

      setApplications(normalizedApps);

      const jobIds = Array.from(
        new Set(normalizedApps.map((item) => item.job_id).filter(Boolean))
      );

      const companyIds = Array.from(
        new Set(normalizedApps.map((item) => item.company_id || "").filter(Boolean))
      );

      const applicationIds = Array.from(
        new Set(normalizedApps.map((item) => item.id).filter(Boolean))
      );

      const documentIds = Array.from(
        new Set(
          normalizedApps
            .flatMap((item) => [
              item.selected_cv_document_id || "",
              ...(item.attached_document_ids || []),
            ])
            .filter(Boolean)
        )
      );

      const [
        jobsResponse,
        companiesResponse,
        documentsResponse,
        updatesResponse,
      ] = await Promise.all([
        jobIds.length > 0
          ? supabase.from("job_posts").select("*").in("id", jobIds)
          : Promise.resolve({ data: [], error: null } as any),

        companyIds.length > 0
          ? supabase.from("companies").select("id, name, code").in("id", companyIds)
          : Promise.resolve({ data: [], error: null } as any),

        documentIds.length > 0
          ? supabase
              .from("job_seeker_documents")
              .select("id, user_id, title, document_type, file_name, storage_path, file_path, mime_type, created_at")
              .in("id", documentIds)
          : Promise.resolve({ data: [], error: null } as any),

        applicationIds.length > 0
          ? supabase
              .from("job_application_updates")
              .select("*")
              .in("application_id", applicationIds)
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: [], error: null } as any),
      ]);

      if (jobsResponse.error) throw jobsResponse.error;
      if (companiesResponse.error) throw companiesResponse.error;
      if (documentsResponse.error) throw documentsResponse.error;
      if (updatesResponse.error) throw updatesResponse.error;

      const nextJobsById: Record<string, JobPostRow> = {};
      for (const row of ((jobsResponse.data as RawJobPostRow[]) || [])) {
        nextJobsById[row.id] = normalizeJob(row);
      }
      setJobsById(nextJobsById);

      const nextCompaniesById: Record<string, CompanyRow> = {};
      for (const row of ((companiesResponse.data as CompanyRow[]) || [])) {
        nextCompaniesById[row.id] = row;
      }
      setCompaniesById(nextCompaniesById);

      const nextDocumentsById: Record<string, JobSeekerDocumentRow> = {};
      for (const row of ((documentsResponse.data as JobSeekerDocumentRow[]) || [])) {
        nextDocumentsById[row.id] = row;
      }
      setDocumentsById(nextDocumentsById);

      const nextUpdatesByApplicationId: Record<string, JobApplicationUpdateRow[]> = {};
      for (const row of ((updatesResponse.data as JobApplicationUpdateRow[]) || [])) {
        if (!nextUpdatesByApplicationId[row.application_id]) {
          nextUpdatesByApplicationId[row.application_id] = [];
        }
        nextUpdatesByApplicationId[row.application_id].push(row);
      }
      setUpdatesByApplicationId(nextUpdatesByApplicationId);
    } catch (error: any) {
      console.error("my applications load error:", error);
      setErrorText(error?.message || "Failed to load applications.");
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

  const applicationCards = useMemo<ApplicationCard[]>(() => {
    return applications.map((application) => {
      const selectedCv = application.selected_cv_document_id
        ? documentsById[application.selected_cv_document_id] || null
        : null;

      const attachments = (application.attached_document_ids || [])
        .map((id) => documentsById[id])
        .filter((doc): doc is JobSeekerDocumentRow => !!doc);

      return {
        application,
        job: jobsById[application.job_id] || null,
        company: application.company_id ? companiesById[application.company_id] || null : null,
        selectedCv,
        attachments,
        updates: updatesByApplicationId[application.id] || [],
      };
    });
  }, [applications, companiesById, documentsById, jobsById, updatesByApplicationId]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading applications...</Text>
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
            else router.replace("/job-seeker/feed");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>JOB SEEKER</Text>
          <Text style={styles.heroTitle}>My Applications</Text>
          <Text style={styles.heroSub}>
            See your applications, company responses, and open your uploaded documents.
          </Text>
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        {applicationCards.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No applications yet</Text>
            <Text style={styles.emptyText}>
              Once you apply for jobs, they will appear here.
            </Text>
          </View>
        ) : (
          <View style={styles.listWrap}>
            {applicationCards.map((card) => {
              const tone = statusTone(card.application.status);

              return (
                <View key={card.application.id} style={styles.applicationCard}>
                  <View style={styles.topRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.jobTitle}>
                        {card.job?.title || "Untitled Job"}
                      </Text>
                      <Text style={styles.companyText}>
                        {card.company?.name || card.company?.code || "Company"}
                      </Text>
                      <Text style={styles.metaText}>
                        {[
                          card.job?.location_city,
                          card.job?.location_country,
                        ]
                          .filter(Boolean)
                          .join(", ") || "No location"}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: tone.bg,
                          borderColor: tone.border,
                        },
                      ]}
                    >
                      <Text style={[styles.statusBadgeText, { color: tone.text }]}>
                        {tone.label}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.infoLine}>
                    Applied:{" "}
                    {card.application.created_at
                      ? new Date(card.application.created_at).toLocaleString()
                      : "—"}
                  </Text>

                  <Text style={styles.infoLine}>
                    Your note: {card.application.applicant_note || "—"}
                  </Text>

                  <Text style={styles.infoLine}>
                    Company note: {card.application.company_note || "—"}
                  </Text>

                  <View style={styles.docSection}>
                    <Text style={styles.sectionMiniTitle}>Documents</Text>

                    <Text style={styles.docLabel}>
                      Main CV: {formatDocumentName(card.selectedCv)}
                    </Text>

                    {card.selectedCv ? (
                      <DocumentButton
                        label={openingDocId === card.selectedCv.id ? "Opening CV..." : "Open Main CV"}
                        onPress={() => openDocument(card.selectedCv)}
                      />
                    ) : null}

                    <Text style={[styles.docLabel, { marginTop: 10 }]}>
                      Extra files: {card.attachments.length}
                    </Text>

                    {card.attachments.map((doc) => (
                      <View key={doc.id} style={styles.attachmentRow}>
                        <Text style={styles.attachmentName}>
                          • {formatDocumentName(doc)}
                        </Text>
                        <DocumentButton
                          label={openingDocId === doc.id ? "Opening..." : "Open"}
                          onPress={() => openDocument(doc)}
                        />
                      </View>
                    ))}
                  </View>

                  <View style={styles.updateSection}>
                    <Text style={styles.sectionMiniTitle}>Company Updates</Text>

                    {card.updates.length === 0 ? (
                      <Text style={styles.noUpdateText}>
                        No updates yet.
                      </Text>
                    ) : (
                      card.updates.map((update) => {
                        const uTone = updateTone(update.update_type);
                        return (
                          <View key={update.id} style={styles.updateCard}>
                            <View style={styles.updateHeader}>
                              <Text style={styles.updateTitle}>
                                {update.title || uTone.label}
                              </Text>
                              <View
                                style={[
                                  styles.smallUpdateBadge,
                                  {
                                    backgroundColor: uTone.bg,
                                    borderColor: uTone.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.smallUpdateBadgeText,
                                    { color: uTone.text },
                                  ]}
                                >
                                  {uTone.label}
                                </Text>
                              </View>
                            </View>

                            <Text style={styles.updateTime}>
                              {update.created_at
                                ? new Date(update.created_at).toLocaleString()
                                : "—"}
                            </Text>

                            {!!update.message ? (
                              <Text style={styles.updateMessage}>
                                {update.message}
                              </Text>
                            ) : null}

                            {String(update.update_type || "") === "interview" ? (
                              <View style={styles.interviewBox}>
                                <Text style={styles.infoLine}>
                                  Interview: {formatInterviewLine(update)}
                                </Text>
                                <Text style={styles.infoLine}>
                                  Location: {update.interview_location || "—"}
                                </Text>
                                <Text style={styles.infoLine}>
                                  Meeting link: {update.meeting_link || "—"}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        );
                      })
                    )}
                  </View>

                  <Pressable
                    onPress={() =>
                      router.push({
                        pathname: "/job-seeker/job/[jobId]",
                        params: { jobId: card.application.job_id },
                      })
                    }
                    style={styles.openJobButton}
                  >
                    <Text style={styles.openJobButtonText}>Open Job</Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        )}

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
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  heroMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 26,
    fontWeight: "900",
    marginBottom: 8,
  },
  heroSub: {
    color: "#23408e",
    lineHeight: 21,
    fontSize: 14,
    fontWeight: "700",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    lineHeight: 20,
  },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 18,
    marginBottom: 14,
  },
  emptyTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 8,
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 21,
    fontSize: 13,
    fontWeight: "600",
  },
  listWrap: {
    gap: 12,
  },
  applicationCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
  },
  topRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    marginBottom: 10,
  },
  jobTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 4,
  },
  companyText: {
    color: "#23408e",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 3,
  },
  metaText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
  },
  statusBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "900",
  },
  infoLine: {
    color: "#374151",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 4,
    fontWeight: "600",
  },
  docSection: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#e5eefc",
  },
  sectionMiniTitle: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 8,
  },
  docLabel: {
    color: "#475569",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 8,
  },
  docButton: {
    alignSelf: "flex-start",
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  docButtonText: {
    color: "#23408e",
    fontWeight: "900",
    fontSize: 12,
  },
  attachmentRow: {
    marginTop: 8,
    marginBottom: 4,
  },
  attachmentName: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 6,
  },
  updateSection: {
    marginTop: 14,
  },
  noUpdateText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "600",
  },
  updateCard: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 16,
    padding: 12,
    marginTop: 8,
  },
  updateHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 6,
  },
  updateTitle: {
    flex: 1,
    color: "#111827",
    fontSize: 14,
    fontWeight: "900",
  },
  smallUpdateBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  smallUpdateBadgeText: {
    fontSize: 11,
    fontWeight: "900",
  },
  updateTime: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 8,
  },
  updateMessage: {
    color: "#334155",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },
  interviewBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#dbe7ff",
  },
  openJobButton: {
    marginTop: 14,
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  openJobButtonText: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 14,
  },
});