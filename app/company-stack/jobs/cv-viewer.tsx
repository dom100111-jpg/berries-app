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

function normalizePath(path?: string | null) {
  const clean = String(path || "").trim();
  if (!clean) return "";
  if (clean.startsWith("http://") || clean.startsWith("https://")) return clean;
  return clean.replace(/^\/+/, "");
}

async function tryCreateSignedUrl(bucket: string, path?: string | null) {
  const normalized = normalizePath(path);
  if (!normalized) return "";

  if (normalized.startsWith("http://") || normalized.startsWith("https://")) {
    return normalized;
  }

  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(normalized, 60 * 10);

  if (error) {
    throw error;
  }

  return data?.signedUrl || "";
}

function tryGetPublicUrl(bucket: string, path?: string | null) {
  const normalized = normalizePath(path);
  if (!normalized) return "";

  if (normalized.startsWith("http://") || normalized.startsWith("https://")) {
    return normalized;
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(normalized);
  return data?.publicUrl || "";
}

function documentDisplayName(doc?: JobSeekerDocumentRow | null) {
  if (!doc) return "No document";
  return doc.title || doc.file_name || doc.document_type || "Document";
}

function documentFilePath(doc?: JobSeekerDocumentRow | null) {
  if (!doc) return "";
  return doc.storage_path || doc.file_path || "";
}

function buildBucketCandidates(path?: string | null, preferredBucket?: string | null) {
  const normalized = normalizePath(path).toLowerCase();
  const buckets: string[] = [];

  if (preferredBucket) buckets.push(preferredBucket);

  if (normalized.includes("job-seeker-documents")) buckets.push(DOCUMENT_BUCKET);
  if (normalized.includes("job-cvs")) buckets.push(PROFILE_CV_BUCKET);

  buckets.push(DOCUMENT_BUCKET);
  buckets.push(PROFILE_CV_BUCKET);

  return Array.from(new Set(buckets.filter(Boolean)));
}

function fileKindLabel(doc?: JobSeekerDocumentRow | null) {
  const mime = String(doc?.mime_type || "").toLowerCase();
  const fileName = String(doc?.file_name || "").toLowerCase();
  const type = String(doc?.document_type || "").toLowerCase();
  const joined = `${mime} ${fileName} ${type}`;

  if (
    joined.includes("png") ||
    joined.includes("jpg") ||
    joined.includes("jpeg") ||
    joined.includes("webp") ||
    joined.includes("gif") ||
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
  if (joined.includes("doc") || joined.includes("docx")) return "Word";
  if (joined.includes("ppt") || joined.includes("pptx")) return "Slides";
  if (joined.includes("xls") || joined.includes("xlsx")) return "Sheet";

  return "File";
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

export default function CompanyJobCvViewerScreen() {
  const params = useLocalSearchParams<{
    userId?: string | string[];
    applicantUserId?: string | string[];
    profileId?: string | string[];
    applicationId?: string | string[];
    jobId?: string | string[];
    documentId?: string | string[];
  }>();

  const userId = Array.isArray(params.userId)
    ? params.userId[0]
    : params.userId ||
      (Array.isArray(params.applicantUserId) ? params.applicantUserId[0] : params.applicantUserId);

  const profileId = Array.isArray(params.profileId) ? params.profileId[0] : params.profileId;
  const applicationId = Array.isArray(params.applicationId) ? params.applicationId[0] : params.applicationId;
  const jobId = Array.isArray(params.jobId) ? params.jobId[0] : params.jobId;
  const documentIdParam = Array.isArray(params.documentId) ? params.documentId[0] : params.documentId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [openingId, setOpeningId] = useState<string | null>(null);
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
      }

      setApplication(safeApplication);

      let safeProfile: JobProfileRow | null = null;

      const possibleProfileIds = Array.from(
        new Set([profileId || "", safeApplication?.applicant_profile_id || ""].filter(Boolean))
      );

      const possibleUserIds = Array.from(
        new Set([userId || "", safeApplication?.applicant_user_id || ""].filter(Boolean))
      );

      if (possibleProfileIds.length > 0) {
        const { data: profileByIdRows, error: profileByIdError } = await supabase
          .from("job_profiles")
          .select("*")
          .in("id", possibleProfileIds)
          .limit(1);

        if (profileByIdError) throw profileByIdError;
        safeProfile = ((profileByIdRows as JobProfileRow[]) || [])[0] || null;
      }

      if (!safeProfile && possibleUserIds.length > 0) {
        const { data: profileByUserRows, error: profileByUserError } = await supabase
          .from("job_profiles")
          .select("*")
          .in("user_id", possibleUserIds)
          .limit(1);

        if (profileByUserError) throw profileByUserError;
        safeProfile = ((profileByUserRows as JobProfileRow[]) || [])[0] || null;
      }

      if (!safeProfile) {
        setProfile(null);
        setSelectedCvDocument(null);
        setAttachmentDocs([]);
        setErrorText("Applicant profile not found.");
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
          .select("id, user_id, title, document_type, file_name, storage_path, file_path, mime_type, created_at")
          .in("id", wantedDocumentIds);

        if (docError) throw docError;

        const docs = (docRows as JobSeekerDocumentRow[]) || [];

        const selectedId =
          documentIdParam ||
          safeApplication?.selected_cv_document_id ||
          "";

        const selectedDoc = docs.find((doc) => doc.id === selectedId) || null;
        setSelectedCvDocument(selectedDoc);

        const attachments = docs.filter(
          (doc) =>
            doc.id !== selectedId &&
            (safeApplication?.attached_document_ids || []).includes(doc.id)
        );
        setAttachmentDocs(attachments);
      } else {
        setSelectedCvDocument(null);
        setAttachmentDocs([]);
      }
    } catch (error: any) {
      setProfile(null);
      setApplication(null);
      setSelectedCvDocument(null);
      setAttachmentDocs([]);
      setErrorText(error?.message || "Failed to load applicant CV.");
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
    return [profile?.city, profile?.region, profile?.country]
      .filter(Boolean)
      .join(", ");
  }, [profile?.city, profile?.region, profile?.country]);

  const qualificationItems = useMemo(
    () => splitText(profile?.qualifications),
    [profile?.qualifications]
  );

  const skillItems = useMemo(() => splitText(profile?.skills), [profile?.skills]);

  const openDocument = useCallback(
    async (doc?: JobSeekerDocumentRow | null, fallbackPath?: string | null, preferredBucket?: string | null) => {
      const activeKey = doc?.id || "fallback";

      try {
        setOpeningId(activeKey);

        const rawPath = documentFilePath(doc) || String(fallbackPath || "").trim();
        const normalizedPath = normalizePath(rawPath);

        if (!normalizedPath) {
          throw new Error("No file path found.");
        }

        if (normalizedPath.startsWith("http://") || normalizedPath.startsWith("https://")) {
          const supported = await Linking.canOpenURL(normalizedPath);
          if (!supported) {
            throw new Error("This device cannot open this file.");
          }
          await Linking.openURL(normalizedPath);
          return;
        }

        const bucketCandidates = buildBucketCandidates(normalizedPath, preferredBucket);

        let finalUrl = "";

        for (const bucket of bucketCandidates) {
          try {
            finalUrl = await tryCreateSignedUrl(bucket, normalizedPath);
            if (finalUrl) break;
          } catch {
            try {
              finalUrl = tryGetPublicUrl(bucket, normalizedPath);
              if (finalUrl) break;
            } catch {
              // continue
            }
          }
        }

        if (!finalUrl) {
          throw new Error(
            "File could not be opened. Check whether the document exists in job-seeker-documents or job-cvs bucket."
          );
        }

        const supported = await Linking.canOpenURL(finalUrl);
        if (!supported) {
          throw new Error("This device cannot open this file.");
        }

        await Linking.openURL(finalUrl);
      } catch (error: any) {
        Alert.alert("Open file failed", error?.message || "Could not open this file.");
      } finally {
        setOpeningId(null);
      }
    },
    []
  );

  const openSelectedCv = useCallback(async () => {
    if (selectedCvDocument) {
      await openDocument(selectedCvDocument, null, DOCUMENT_BUCKET);
      return;
    }

    if (profile?.cv_file_path) {
      await openDocument(null, profile.cv_file_path, PROFILE_CV_BUCKET);
      return;
    }

    if (application?.cv_path) {
      await openDocument(null, application.cv_path, DOCUMENT_BUCKET);
      return;
    }

    Alert.alert("Unavailable", "No CV file found for this applicant.");
  }, [application?.cv_path, openDocument, profile?.cv_file_path, selectedCvDocument]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading applicant CV...</Text>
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
            else if (jobId) router.replace({ pathname: "/company-stack/jobs/[jobId]", params: { jobId } });
            else router.replace("/company-stack/jobs");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>APPLICANT CV</Text>
          <Text style={styles.heroTitle}>{profile?.full_name || "Applicant"}</Text>
          <Text style={styles.heroSub}>{preferredLine || "Job seeker profile"}</Text>

          <View style={styles.heroTagsRow}>
            {!!locationLine ? (
              <View style={styles.heroTag}>
                <Text style={styles.heroTagText}>{locationLine}</Text>
              </View>
            ) : null}

            {profile?.years_of_experience !== null &&
            profile?.years_of_experience !== undefined ? (
              <View style={styles.heroTag}>
                <Text style={styles.heroTagText}>
                  {profile.years_of_experience} yrs exp
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.actionRow}>
          <Pressable
            onPress={openSelectedCv}
            disabled={openingId === (selectedCvDocument?.id || "fallback")}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>
              {openingId === (selectedCvDocument?.id || "fallback")
                ? "Opening CV..."
                : "Open CV File"}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => {
              router.push({
                pathname: "/company-stack/jobs/applicant-profile",
                params: {
                  userId: profile?.user_id || application?.applicant_user_id || "",
                  profileId: profile?.id || application?.applicant_profile_id || "",
                  applicationId: application?.id || "",
                  jobId: application?.job_id || jobId || "",
                },
              });
            }}
            style={styles.ghostButton}
          >
            <Text style={styles.ghostButtonText}>Open Profile</Text>
          </Pressable>
        </View>

        <Section title="Selected CV">
          <InfoRow label="Main CV" value={documentDisplayName(selectedCvDocument)} />
          <InfoRow label="Type" value={fileKindLabel(selectedCvDocument)} />
          <InfoRow label="Application status" value={application?.status || "—"} />
          <InfoRow
            label="Applied on"
            value={application?.created_at ? new Date(application.created_at).toLocaleString() : "—"}
          />
          <InfoRow label="Applicant note" value={application?.applicant_note || "—"} />
          <InfoRow label="Company note" value={application?.company_note || "—"} />

          <Pressable
            onPress={openSelectedCv}
            disabled={openingId === (selectedCvDocument?.id || "fallback")}
            style={styles.documentButton}
          >
            <Text style={styles.documentButtonText}>
              {openingId === (selectedCvDocument?.id || "fallback")
                ? "Opening..."
                : `Open ${documentDisplayName(selectedCvDocument)}`}
            </Text>
          </Pressable>
        </Section>

        <Section title="Attached Documents">
          {attachmentDocs.length === 0 ? (
            <Text style={styles.emptyMiniText}>No extra attached documents.</Text>
          ) : (
            <View style={styles.documentsListWrap}>
              {attachmentDocs.map((doc) => (
                <Pressable
                  key={doc.id}
                  onPress={() => openDocument(doc, null, DOCUMENT_BUCKET)}
                  disabled={openingId === doc.id}
                  style={styles.documentCard}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.documentTitle}>{documentDisplayName(doc)}</Text>
                    <Text style={styles.documentMeta}>
                      {fileKindLabel(doc)}
                      {doc.document_type ? ` • ${doc.document_type}` : ""}
                    </Text>
                  </View>

                  <View style={styles.documentOpenPill}>
                    <Text style={styles.documentOpenPillText}>
                      {openingId === doc.id ? "..." : "Open"}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </Section>

        <Section title="Personal Details">
          <InfoRow label="Full name" value={profile?.full_name} />
          <InfoRow label="Gender" value={profile?.gender} />
          <InfoRow label="Age" value={profile?.age} />
          <InfoRow label="Phone" value={profile?.phone} />
          <InfoRow label="Email" value={profile?.email} />
          <InfoRow label="Location" value={locationLine} />
          <InfoRow label="Address" value={profile?.address} />
        </Section>

        <Section title="Job Preferences">
          <InfoRow label="Preferred title" value={profile?.preferred_job_title} />
          <InfoRow label="Job type" value={profile?.preferred_job_type} />
          <InfoRow label="Work style" value={profile?.preferred_work_style} />
        </Section>

        <Section title="Education">
          <InfoRow label="Highest education" value={profile?.highest_education} />
          <InfoRow label="School" value={profile?.school_name} />
          <InfoRow label="Major" value={profile?.major} />
        </Section>

        <Section title="Qualifications">
          <BulletList items={qualificationItems} />
        </Section>

        <Section title="Skills">
          <BulletList items={skillItems} />
        </Section>

        <Section title="Experience Summary">
          {profile?.experience_summary ? (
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

  documentButton: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  documentButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 13,
  },

  documentsListWrap: {
    gap: 10,
  },
  documentCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  documentTitle: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 2,
  },
  documentMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
  },
  documentOpenPill: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  documentOpenPillText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 12,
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