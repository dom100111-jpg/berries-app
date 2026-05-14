import { supabase } from "../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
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

type JobProfileRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  profile_photo_path?: string | null;
  gender?: string | null;
  age?: number | null;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  region?: string | null;
  city?: string | null;
  address?: string | null;
  preferred_job_title?: string | null;
  preferred_job_type?: string | null;
  preferred_work_style?: string | null;
  qualifications?: string | null;
  skills?: string | null;
  experience_summary?: string | null;
  highest_education?: string | null;
  school_name?: string | null;
  major?: string | null;
  years_of_experience?: number | null;
  cv_generated?: boolean | null;
  cv_file_path?: string | null;
  profile_completed?: boolean | null;
  updated_at?: string | null;
  created_at?: string | null;
};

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
  cv_path?: string | null;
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
  cv_path?: string | null;
  applicant_note?: string | null;
  company_note?: string | null;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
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

const PROFILE_CV_BUCKET = "job-cvs";
const DOCUMENT_BUCKET = "job-seeker-documents";

function splitText(value?: string | null) {
  if (!value) return [];
  return String(value)
    .split(/[\n,•]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeApplication(row: RawJobApplicationRow | null): JobApplicationRow | null {
  if (!row?.id) return null;

  const applicantUserId =
    row.applicant_user_id ||
    row.user_id ||
    row.applicant_id ||
    "";

  if (!applicantUserId) return null;

  return {
    id: row.id,
    job_id: row.job_id,
    company_id: row.company_id || null,
    applicant_user_id: applicantUserId,
    applicant_profile_id: row.applicant_profile_id || row.job_profile_id || null,
    selected_cv_document_id: row.selected_cv_document_id || null,
    attached_document_ids: row.attached_document_ids || [],
    cv_path: row.cv_path || null,
    applicant_note: row.applicant_note || row.cover_note || null,
    company_note: row.company_note || null,
    status: row.status || row.application_status || "pending",
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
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

function documentDisplayName(doc?: JobSeekerDocumentRow | null) {
  if (!doc) return "No CV selected";
  return doc.title || doc.file_name || doc.document_type || "Document";
}

function statusLabel(value?: string | null) {
  const safe = String(value || "pending").replace(/_/g, " ").trim();
  return safe.charAt(0).toUpperCase() + safe.slice(1);
}

function InfoRow({
  label,
  value,
}: {
  label: string;
  value?: string | number | null;
}) {
  if (value === null || value === undefined || String(value).trim() === "") return null;

  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{String(value)}</Text>
    </View>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.sectionCard}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function BulletList({ items }: { items: string[] }) {
  if (!items.length) {
    return <Text style={styles.emptyMiniText}>No details added yet.</Text>;
  }

  return (
    <View style={styles.bulletWrap}>
      {items.map((item, index) => (
        <View key={`${item}-${index}`} style={styles.bulletRow}>
          <View style={styles.bulletDot} />
          <Text style={styles.bulletText}>{item}</Text>
        </View>
      ))}
    </View>
  );
}

export default function CompanyApplicantProfileScreen() {
  const params = useLocalSearchParams<{
    userId?: string | string[];
    profileId?: string | string[];
    applicationId?: string | string[];
    jobId?: string | string[];
    documentId?: string | string[];
  }>();

  const userId = Array.isArray(params.userId) ? params.userId[0] : params.userId;
  const profileId = Array.isArray(params.profileId) ? params.profileId[0] : params.profileId;
  const applicationId = Array.isArray(params.applicationId)
    ? params.applicationId[0]
    : params.applicationId;
  const jobId = Array.isArray(params.jobId) ? params.jobId[0] : params.jobId;
  const documentIdParam = Array.isArray(params.documentId)
    ? params.documentId[0]
    : params.documentId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [openingCv, setOpeningCv] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [profile, setProfile] = useState<JobProfileRow | null>(null);
  const [application, setApplication] = useState<JobApplicationRow | null>(null);
  const [selectedCvDocument, setSelectedCvDocument] = useState<JobSeekerDocumentRow | null>(null);
  const [attachmentDocs, setAttachmentDocs] = useState<JobSeekerDocumentRow[]>([]);

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      let safeApplication: JobApplicationRow | null = null;

      if (applicationId) {
        const { data: appData, error: appError } = await supabase
          .from("job_applications")
          .select("*")
          .eq("id", applicationId)
          .maybeSingle();

        if (appError) throw appError;

        safeApplication = normalizeApplication((appData as RawJobApplicationRow | null) || null);
        setApplication(safeApplication);
      } else {
        setApplication(null);
      }

      let profileQuery = supabase.from("job_profiles").select("*").limit(1);

      if (profileId) {
        profileQuery = profileQuery.eq("id", profileId);
      } else if (safeApplication?.applicant_profile_id) {
        profileQuery = profileQuery.eq("id", safeApplication.applicant_profile_id);
      } else if (userId) {
        profileQuery = profileQuery.eq("user_id", userId);
      } else if (safeApplication?.applicant_user_id) {
        profileQuery = profileQuery.eq("user_id", safeApplication.applicant_user_id);
      } else {
        throw new Error("Missing applicant reference.");
      }

      const { data: profileData, error: profileError } = await profileQuery.maybeSingle();
      if (profileError) throw profileError;

      const safeProfile = (profileData as JobProfileRow | null) || null;

      if (!safeProfile) {
        setProfile(null);
        setSelectedCvDocument(null);
        setAttachmentDocs([]);
        setErrorText("Job seeker profile not found.");
        return;
      }

      setProfile(safeProfile);

      const wantedDocumentIds = Array.from(
        new Set(
          [
            documentIdParam || "",
            safeApplication?.selected_cv_document_id || "",
            ...(safeApplication?.attached_document_ids || []),
          ].filter(Boolean)
        )
      );

      if (wantedDocumentIds.length > 0) {
        const { data: docRows, error: docError } = await supabase
          .from("job_seeker_documents")
          .select(
            "id, user_id, title, document_type, file_name, storage_path, file_path, mime_type, created_at"
          )
          .in("id", wantedDocumentIds);

        if (docError) throw docError;

        const docs = (docRows as JobSeekerDocumentRow[]) || [];

        const selectedId = documentIdParam || safeApplication?.selected_cv_document_id || "";

        setSelectedCvDocument(docs.find((doc) => doc.id === selectedId) || null);

        setAttachmentDocs(
          docs.filter(
            (doc) =>
              doc.id !== selectedId &&
              (safeApplication?.attached_document_ids || []).includes(doc.id)
          )
        );
      } else {
        setSelectedCvDocument(null);
        setAttachmentDocs([]);
      }
    } catch (error: any) {
      console.error("company applicant profile load error:", error);
      setProfile(null);
      setApplication(null);
      setSelectedCvDocument(null);
      setAttachmentDocs([]);
      setErrorText(error?.message || "Failed to load applicant profile.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [applicationId, documentIdParam, profileId, userId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const preferredLine = useMemo(() => {
    return [
      profile?.preferred_job_title,
      profile?.preferred_job_type,
      profile?.preferred_work_style,
    ]
      .filter(Boolean)
      .join(" • ");
  }, [profile?.preferred_job_title, profile?.preferred_job_type, profile?.preferred_work_style]);

  const locationLine = useMemo(() => {
    return [profile?.city, profile?.region, profile?.country].filter(Boolean).join(", ");
  }, [profile?.city, profile?.region, profile?.country]);

  const qualificationItems = useMemo(
    () => splitText(profile?.qualifications),
    [profile?.qualifications]
  );

  const skillItems = useMemo(() => splitText(profile?.skills), [profile?.skills]);

  const openCv = useCallback(async () => {
    try {
      setOpeningCv(true);

      let url = "";

      if (selectedCvDocument?.storage_path || selectedCvDocument?.file_path) {
        const path = selectedCvDocument.storage_path || selectedCvDocument.file_path || "";
        try {
          url = await createSignedUrl(DOCUMENT_BUCKET, path);
        } catch {
          url = getPublicUrl(DOCUMENT_BUCKET, path);
        }
      } else if (application?.cv_path) {
        try {
          url = await createSignedUrl(DOCUMENT_BUCKET, application.cv_path);
        } catch {
          url = getPublicUrl(DOCUMENT_BUCKET, application.cv_path);
        }

        if (!url) {
          try {
            url = await createSignedUrl(PROFILE_CV_BUCKET, application.cv_path);
          } catch {
            url = getPublicUrl(PROFILE_CV_BUCKET, application.cv_path);
          }
        }
      } else if (profile?.cv_file_path) {
        try {
          url = await createSignedUrl(PROFILE_CV_BUCKET, profile.cv_file_path);
        } catch {
          url = getPublicUrl(PROFILE_CV_BUCKET, profile.cv_file_path);
        }
      }

      if (!url) {
        throw new Error("No CV file found for this applicant.");
      }

      const supported = await Linking.canOpenURL(url);
      if (!supported) {
        throw new Error("This device cannot open the CV link.");
      }

      await Linking.openURL(url);
    } catch (error: any) {
      Alert.alert("Open CV failed", error?.message || "Could not open CV file.");
    } finally {
      setOpeningCv(false);
    }
  }, [application?.cv_path, profile?.cv_file_path, selectedCvDocument]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading profile...</Text>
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
            else if (jobId) {
              router.replace({
                pathname: "/company-stack/jobs/applicants/[jobId]",
                params: { jobId },
              });
            } else {
              router.replace("/company-stack/jobs");
            }
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        {!!errorText && !profile ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Profile not found</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        {profile ? (
          <>
            <View style={styles.heroCard}>
              <Text style={styles.heroMini}>APPLICANT PROFILE</Text>
              <Text style={styles.heroTitle}>{profile.full_name || "Applicant"}</Text>
              <Text style={styles.heroSub}>{preferredLine || "Job seeker profile"}</Text>

              <View style={styles.heroTagsRow}>
                {!!locationLine ? (
                  <View style={styles.heroTag}>
                    <Text style={styles.heroTagText}>{locationLine}</Text>
                  </View>
                ) : null}

                {profile.years_of_experience !== null &&
                profile.years_of_experience !== undefined ? (
                  <View style={styles.heroTag}>
                    <Text style={styles.heroTagText}>
                      {profile.years_of_experience} yrs exp
                    </Text>
                  </View>
                ) : null}

                {application?.status ? (
                  <View style={styles.heroTag}>
                    <Text style={styles.heroTagText}>{statusLabel(application.status)}</Text>
                  </View>
                ) : null}
              </View>
            </View>

            <View style={styles.actionRow}>
              <Pressable onPress={openCv} disabled={openingCv} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>
                  {openingCv ? "Opening CV..." : "Open CV File"}
                </Text>
              </Pressable>

              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/jobs/cv-viewer",
                    params: {
                      userId: profile.user_id,
                      profileId: profile.id,
                      jobId: jobId || application?.job_id || "",
                      applicationId: application?.id || "",
                      documentId: selectedCvDocument?.id || "",
                    },
                  })
                }
                style={styles.ghostButton}
              >
                <Text style={styles.ghostButtonText}>Open CV Screen</Text>
              </Pressable>
            </View>

            <Section title="Application">
              <InfoRow label="Status" value={statusLabel(application?.status)} />
              <InfoRow
                label="Applied on"
                value={
                  application?.created_at
                    ? new Date(application.created_at).toLocaleString()
                    : "—"
                }
              />
              <InfoRow label="Applicant note" value={application?.applicant_note || "—"} />
              <InfoRow label="Company note" value={application?.company_note || "—"} />
              <InfoRow label="Selected CV" value={documentDisplayName(selectedCvDocument)} />
              <InfoRow label="Extra documents" value={attachmentDocs.length} />
            </Section>

            <Section title="Attached Documents">
              {attachmentDocs.length === 0 ? (
                <Text style={styles.emptyMiniText}>No extra attached documents.</Text>
              ) : (
                <View style={styles.bulletWrap}>
                  {attachmentDocs.map((doc) => (
                    <View key={doc.id} style={styles.bulletRow}>
                      <View style={styles.bulletDot} />
                      <Text style={styles.bulletText}>{documentDisplayName(doc)}</Text>
                    </View>
                  ))}
                </View>
              )}
            </Section>

            <Section title="Personal Details">
              <InfoRow label="Full name" value={profile.full_name} />
              <InfoRow label="Gender" value={profile.gender} />
              <InfoRow label="Age" value={profile.age} />
              <InfoRow label="Phone" value={profile.phone} />
              <InfoRow label="Email" value={profile.email} />
              <InfoRow label="Location" value={locationLine} />
              <InfoRow label="Address" value={profile.address} />
            </Section>

            <Section title="Job Preferences">
              <InfoRow label="Preferred title" value={profile.preferred_job_title} />
              <InfoRow label="Job type" value={profile.preferred_job_type} />
              <InfoRow label="Work style" value={profile.preferred_work_style} />
            </Section>

            <Section title="Education">
              <InfoRow label="Highest education" value={profile.highest_education} />
              <InfoRow label="School" value={profile.school_name} />
              <InfoRow label="Major" value={profile.major} />
            </Section>

            <Section title="Qualifications">
              <BulletList items={qualificationItems} />
            </Section>

            <Section title="Skills">
              <BulletList items={skillItems} />
            </Section>

            <Section title="Experience Summary">
              {profile.experience_summary ? (
                <Text style={styles.paragraphText}>{profile.experience_summary}</Text>
              ) : (
                <Text style={styles.emptyMiniText}>No experience summary added yet.</Text>
              )}
            </Section>

            {!!errorText ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>Error</Text>
                <Text style={styles.errorText}>{errorText}</Text>
              </View>
            ) : null}
          </>
        ) : null}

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
    marginBottom: 6,
  },
  heroSub: {
    color: "#23408e",
    lineHeight: 21,
    fontSize: 14,
    fontWeight: "700",
  },
  heroTagsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 12,
  },
  heroTag: {
    backgroundColor: "#ffffff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  heroTagText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 12,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },
  ghostButton: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  ghostButtonText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 15,
  },
  sectionCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 12,
  },
  infoRow: {
    marginBottom: 10,
  },
  infoLabel: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 4,
    textTransform: "uppercase",
  },
  infoValue: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 22,
  },
  bulletWrap: {
    gap: 10,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  bulletDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: "#3556a8",
    marginTop: 7,
  },
  bulletText: {
    flex: 1,
    color: "#111827",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 21,
  },
  paragraphText: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 22,
  },
  emptyMiniText: {
    color: "#64748b",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 21,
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
});