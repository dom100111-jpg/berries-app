import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

type JobProfileRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  profile_photo_path?: string | null;
  country?: string | null;
  region?: string | null;
  city?: string | null;
  preferred_job_title?: string | null;
  preferred_job_type?: string | null;
  preferred_work_style?: string | null;
  qualifications?: string | null;
  skills?: string | null;
  experience_summary?: string | null;
  highest_education?: string | null;
  major?: string | null;
  profile_completed?: boolean | null;
  cv_generated?: boolean | null;
};

type RawJobPostRow = {
  id: string;
  company_id: string;
  created_by?: string | null;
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

  education_required?: string | null;
  experience_level?: string | null;
  years_required?: number | null;
  qualifications?: string | null;
  skills?: string | null;
  benefits?: string | null;
  starts_at?: string | null;
};

type JobPostRow = {
  id: string;
  company_id: string;
  created_by?: string | null;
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
  education_required?: string | null;
  experience_level?: string | null;
  years_required?: number | null;
  qualifications?: string | null;
  skills?: string | null;
  benefits?: string | null;
  starts_at?: string | null;
};

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
  description?: string | null;
};

type RawJobApplicationRow = {
  id: string;
  job_id: string;
  company_id: string;

  user_id?: string | null;
  applicant_user_id?: string | null;

  job_profile_id?: string | null;
  applicant_profile_id?: string | null;

  status?: string | null;
  cv_path?: string | null;
  applicant_note?: string | null;
  cover_note?: string | null;
  company_note?: string | null;

  selected_cv_document_id?: string | null;
  attached_document_ids?: string[] | null;

  created_at?: string | null;
  updated_at?: string | null;
};

type JobApplicationRow = {
  id: string;
  job_id: string;
  company_id: string;
  applicant_user_id: string;
  applicant_profile_id?: string | null;
  status?: string | null;
  applicant_note?: string | null;
  company_note?: string | null;
  selected_cv_document_id?: string | null;
  attached_document_ids?: string[] | null;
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

type JobApplicationUpdateRow = {
  id: string;
  application_id: string;
  job_id: string;
  company_id: string;
  applicant_user_id: string;
  applicant_profile_id?: string | null;
  created_by: string;
  update_type:
    | "interview"
    | "hired"
    | "rejected"
    | "reviewing"
    | "shortlisted"
    | "note";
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

function InfoLine({
  label,
  value,
}: {
  label: string;
  value?: string | null;
}) {
  return (
    <Text style={styles.infoLine}>
      {label}: {value && String(value).trim() ? value : "—"}
    </Text>
  );
}

function Section({
  title,
  children,
  right,
}: {
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

function StatusPill({
  label,
  tone = "default",
}: {
  label: string;
  tone?: "default" | "success" | "warning" | "info" | "danger";
}) {
  const palette =
    tone === "success"
      ? { bg: "#ecfdf5", border: "#86efac", text: "#166534" }
      : tone === "warning"
      ? { bg: "#fef3c7", border: "#fde68a", text: "#92400e" }
      : tone === "info"
      ? { bg: "#eef4ff", border: "#c9dcff", text: "#23408e" }
      : tone === "danger"
      ? { bg: "#fef2f2", border: "#fecaca", text: "#b91c1c" }
      : { bg: "#ffffff", border: "#c9dcff", text: "#081534" };

  return (
    <View
      style={[
        styles.statusPill,
        { backgroundColor: palette.bg, borderColor: palette.border },
      ]}
    >
      <Text style={[styles.statusPillText, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

function normalizeJob(row: RawJobPostRow): JobPostRow {
  return {
    id: row.id,
    company_id: row.company_id,
    created_by: row.created_by || null,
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
    education_required: row.education_required || null,
    experience_level: row.experience_level || null,
    years_required: row.years_required ?? null,
    qualifications: row.qualifications || null,
    skills: row.skills || null,
    benefits: row.benefits || null,
    starts_at: row.starts_at || null,
  };
}

function normalizeApplication(row: RawJobApplicationRow | null): JobApplicationRow | null {
  if (!row?.id) return null;

  return {
    id: row.id,
    job_id: row.job_id,
    company_id: row.company_id,
    applicant_user_id: row.applicant_user_id || row.user_id || "",
    applicant_profile_id: row.applicant_profile_id || row.job_profile_id || null,
    status: row.status || "pending",
    applicant_note: row.applicant_note || row.cover_note || null,
    company_note: row.company_note || null,
    selected_cv_document_id: row.selected_cv_document_id || null,
    attached_document_ids: row.attached_document_ids || [],
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

function formatDocumentName(doc?: JobSeekerDocumentRow | null) {
  if (!doc) return "Document";
  return doc.title || doc.file_name || doc.document_type || "Document";
}

function getApplicationTone(status?: string | null): "success" | "warning" | "info" | "danger" {
  const safe = String(status || "").toLowerCase();

  if (safe === "accepted" || safe === "hired") return "success";
  if (safe === "rejected") return "danger";
  if (safe === "interview" || safe === "shortlisted" || safe === "reviewing") return "info";
  return "warning";
}

function getUpdateTone(type?: string | null): "success" | "warning" | "info" | "danger" {
  const safe = String(type || "").toLowerCase();

  if (safe === "hired") return "success";
  if (safe === "rejected") return "danger";
  if (safe === "interview" || safe === "shortlisted" || safe === "reviewing") return "info";
  return "warning";
}

function formatDateTime(date?: string | null, time?: string | null) {
  const parts = [date, time].filter(Boolean);
  return parts.length ? parts.join(" • ") : "—";
}

export default function JobDetailScreen() {
  const params = useLocalSearchParams<{ jobId?: string | string[] }>();
  const jobId = Array.isArray(params.jobId) ? params.jobId[0] : params.jobId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [job, setJob] = useState<JobPostRow | null>(null);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [jobProfile, setJobProfile] = useState<JobProfileRow | null>(null);
  const [existingApplication, setExistingApplication] = useState<JobApplicationRow | null>(null);
  const [documents, setDocuments] = useState<JobSeekerDocumentRow[]>([]);
  const [applicationUpdates, setApplicationUpdates] = useState<JobApplicationUpdateRow[]>([]);
  const [selectedCvDocumentId, setSelectedCvDocumentId] = useState("");
  const [selectedDocumentIds, setSelectedDocumentIds] = useState<string[]>([]);
  const [applicantNote, setApplicantNote] = useState("");

  const loadData = useCallback(async () => {
    if (!jobId) {
      setErrorText("Missing job id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const { data: profileRow, error: profileError } = await supabase
        .from("job_profiles")
        .select(
          "id, user_id, full_name, profile_photo_path, country, region, city, preferred_job_title, preferred_job_type, preferred_work_style, qualifications, skills, experience_summary, highest_education, major, profile_completed, cv_generated"
        )
        .eq("user_id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (!profileRow) {
        router.replace("/job-seeker/profile-create");
        return;
      }

      const safeProfile = profileRow as JobProfileRow;
      setJobProfile(safeProfile);

      const { data: jobRow, error: jobError } = await supabase
        .from("job_posts")
        .select("*")
        .eq("id", jobId)
        .maybeSingle();

      if (jobError) throw jobError;

      if (!jobRow) {
        setJob(null);
        setCompany(null);
        setExistingApplication(null);
        setDocuments([]);
        setApplicationUpdates([]);
        setErrorText("Job not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeJob = normalizeJob(jobRow as RawJobPostRow);
      setJob(safeJob);

      const [
        { data: companyRow, error: companyError },
        { data: appRow, error: appError },
        { data: savedDocs, error: docsError },
      ] = await Promise.all([
        supabase
          .from("companies")
          .select("id, name, code, description")
          .eq("id", safeJob.company_id)
          .maybeSingle(),

        supabase
          .from("job_applications")
          .select("*")
          .eq("job_id", safeJob.id)
          .or(`user_id.eq.${user.id},applicant_user_id.eq.${user.id}`)
          .maybeSingle(),

        supabase
          .from("job_seeker_documents")
          .select("id, user_id, title, document_type, file_name, storage_path, file_path, mime_type, created_at")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false }),
      ]);

      if (companyError) throw companyError;
      if (appError) throw appError;
      if (docsError) throw docsError;

      setCompany((companyRow as CompanyRow | null) || null);

      const safeApplication = normalizeApplication((appRow as RawJobApplicationRow | null) || null);
      setExistingApplication(safeApplication);
      setApplicantNote(safeApplication?.applicant_note || "");

      const safeDocs = (savedDocs as JobSeekerDocumentRow[]) || [];
      setDocuments(safeDocs);

      if (safeApplication?.selected_cv_document_id) {
        setSelectedCvDocumentId(safeApplication.selected_cv_document_id);
      } else if (!selectedCvDocumentId) {
        const firstCv =
          safeDocs.find((doc) =>
            String(doc.document_type || "").toLowerCase().includes("cv")
          ) || safeDocs[0];

        setSelectedCvDocumentId(firstCv?.id || "");
      }

      if (safeApplication?.attached_document_ids?.length) {
        setSelectedDocumentIds(safeApplication.attached_document_ids);
      } else {
        setSelectedDocumentIds([]);
      }

      if (safeApplication?.id) {
        const { data: updatesRows, error: updatesError } = await supabase
          .from("job_application_updates")
          .select("*")
          .eq("application_id", safeApplication.id)
          .order("created_at", { ascending: false });

        if (updatesError) throw updatesError;

        setApplicationUpdates((updatesRows as JobApplicationUpdateRow[]) || []);
      } else {
        setApplicationUpdates([]);
      }
    } catch (error: any) {
      console.error("job detail error:", error);
      setErrorText(error?.message || "Failed to load job.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [jobId, selectedCvDocumentId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const canApplyProfile = useMemo(() => {
    if (!jobProfile) return false;

    return (
      !!jobProfile.profile_completed &&
      !!jobProfile.full_name &&
      !!jobProfile.country &&
      !!jobProfile.city &&
      !!jobProfile.preferred_job_title &&
      !!jobProfile.qualifications &&
      !!jobProfile.skills &&
      !!jobProfile.highest_education &&
      !!jobProfile.major &&
      !!jobProfile.profile_photo_path
    );
  }, [jobProfile]);

  const hasSelectedCv = useMemo(() => !!selectedCvDocumentId, [selectedCvDocumentId]);

  const canApply = useMemo(() => {
    return canApplyProfile && hasSelectedCv;
  }, [canApplyProfile, hasSelectedCv]);

  const locationText = useMemo(() => {
    return [job?.location_city, job?.location_region, job?.location_country]
      .filter((x) => String(x || "").trim())
      .join(", ");
  }, [job?.location_city, job?.location_region, job?.location_country]);

  const isExpired = useMemo(() => {
    if (!job?.expires_at) return false;
    const exp = new Date(job.expires_at).getTime();
    if (Number.isNaN(exp)) return false;
    return exp < Date.now();
  }, [job?.expires_at]);

  const applicationTone = useMemo(() => {
    return getApplicationTone(existingApplication?.status);
  }, [existingApplication?.status]);

  const selectedCvDocument = useMemo(
    () => documents.find((doc) => doc.id === selectedCvDocumentId) || null,
    [documents, selectedCvDocumentId]
  );

  const selectedAttachmentDocs = useMemo(
    () => documents.filter((doc) => selectedDocumentIds.includes(doc.id)),
    [documents, selectedDocumentIds]
  );

  const toggleAttachment = useCallback((docId: string) => {
    setSelectedDocumentIds((current) => {
      if (current.includes(docId)) {
        return current.filter((id) => id !== docId);
      }
      return [...current, docId];
    });
  }, []);

  const applyForJob = useCallback(async () => {
    try {
      if (!job || !jobProfile) {
        Alert.alert("Missing data", "Job or profile information is missing.");
        return;
      }

      if (existingApplication) {
        Alert.alert("Already applied", "You have already applied for this job.");
        return;
      }

      if (!canApplyProfile) {
        Alert.alert(
          "Complete profile first",
          "Please complete your Job Seeker profile, including photo and main qualifications, before applying."
        );
        return;
      }

      if (!selectedCvDocumentId) {
        Alert.alert("Select CV first", "Please select one saved CV document before applying.");
        return;
      }

      if (isExpired) {
        Alert.alert("Expired", "This job has already expired.");
        return;
      }

      setApplying(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const payload = {
        job_id: job.id,
        company_id: job.company_id,

        user_id: user.id,
        applicant_user_id: user.id,

        job_profile_id: jobProfile.id,
        applicant_profile_id: jobProfile.id,

        status: "pending",

        cv_path:
          selectedCvDocument?.storage_path ||
          selectedCvDocument?.file_path ||
          null,

        selected_cv_document_id: selectedCvDocumentId,
        attached_document_ids: selectedDocumentIds,

        applicant_note: applicantNote.trim() || null,
        cover_note: applicantNote.trim() || null,
      };

      const { error } = await supabase.from("job_applications").insert(payload);

      if (error) throw error;

      Alert.alert("Application sent", "Your application was sent successfully.");
      await loadData();
    } catch (error: any) {
      console.error("apply job error:", error);
      Alert.alert("Apply failed", error?.message || "Could not apply for this job.");
    } finally {
      setApplying(false);
    }
  }, [
    applicantNote,
    canApplyProfile,
    existingApplication,
    isExpired,
    job,
    jobProfile,
    loadData,
    selectedCvDocument,
    selectedCvDocumentId,
    selectedDocumentIds,
  ]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading job...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!job) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/job-seeker/feed");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Job not found</Text>
            <Text style={styles.emptyText}>{errorText || "Could not open this job."}</Text>
          </View>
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
          <Text style={styles.heroMini}>JOB DETAIL</Text>
          <Text style={styles.heroTitle}>{job.title || "Untitled Job"}</Text>
          <Text style={styles.heroSub}>
            {company?.name || company?.code || "Company"}
          </Text>

          <View style={styles.heroPills}>
            <StatusPill label={job.job_type || "Job"} tone="info" />
            <StatusPill label={job.work_style || "Work"} tone="default" />
            <StatusPill
              label={isExpired ? "Expired" : "Open"}
              tone={isExpired ? "warning" : "success"}
            />
          </View>
        </View>

        <Section title="Job Summary">
          <InfoLine label="Company" value={company?.name || company?.code || "—"} />
          <InfoLine label="Department" value={job.department} />
          <InfoLine label="Location" value={locationText || "—"} />
          <InfoLine label="Address" value={job.location_address} />
          <InfoLine label="Salary" value={job.salary_range} />
          <InfoLine
            label="Posted"
            value={job.created_at ? new Date(job.created_at).toLocaleString() : "—"}
          />
          <InfoLine
            label="Expires"
            value={job.expires_at ? new Date(job.expires_at).toLocaleString() : "—"}
          />
        </Section>

        <Section title="Description">
          <Text style={styles.bodyText}>
            {job.description || "No job description added yet."}
          </Text>

          <View style={{ height: 10 }} />

          <InfoLine label="Department" value={job.department} />
          <InfoLine label="Location" value={locationText || "—"} />
          <InfoLine label="Experience Level" value={job.experience_level} />
          <InfoLine
            label="Years Required"
            value={job.years_required != null ? String(job.years_required) : "—"}
          />
          <InfoLine label="Education Required" value={job.education_required} />
          <InfoLine label="Qualifications" value={job.qualifications} />
          <InfoLine label="Skills" value={job.skills} />
          <InfoLine label="Benefits" value={job.benefits} />
          <InfoLine
            label="Start Date"
            value={job.starts_at ? new Date(job.starts_at).toLocaleDateString() : "—"}
          />
        </Section>

        <Section title="Requirements">
          <Text style={styles.bodyText}>
            {job.requirements || "No requirements added yet."}
          </Text>
        </Section>

        <Section title="Your Job Seeker Profile">
          <InfoLine label="Full name" value={jobProfile?.full_name} />
          <InfoLine label="Preferred job" value={jobProfile?.preferred_job_title} />
          <InfoLine label="Country" value={jobProfile?.country} />
          <InfoLine label="City" value={jobProfile?.city} />
          <InfoLine label="Highest education" value={jobProfile?.highest_education} />
          <InfoLine label="Major" value={jobProfile?.major} />

          <View style={styles.readyWrap}>
            <Text style={styles.readyLabel}>Application readiness</Text>
            <StatusPill
              label={
                canApply
                  ? "Ready to apply"
                  : canApplyProfile
                  ? "Select CV first"
                  : "Profile incomplete"
              }
              tone={canApply ? "success" : "warning"}
            />
          </View>

          {!canApplyProfile ? (
            <Pressable
              onPress={() => router.push("/job-seeker/profile-create")}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Complete Job Profile</Text>
            </Pressable>
          ) : null}
        </Section>

        {existingApplication ? (
          <>
            <Section
              title="Your Application"
              right={
                <StatusPill
                  label={String(existingApplication.status || "pending")}
                  tone={applicationTone}
                />
              }
            >
              <InfoLine
                label="Applied"
                value={
                  existingApplication.created_at
                    ? new Date(existingApplication.created_at).toLocaleString()
                    : "—"
                }
              />
              <InfoLine label="Your note" value={existingApplication.applicant_note || "—"} />
              <InfoLine label="Company note" value={existingApplication.company_note || "—"} />
              <InfoLine label="Selected CV" value={formatDocumentName(selectedCvDocument)} />
              <InfoLine
                label="Extra files"
                value={String(existingApplication.attached_document_ids?.length || 0)}
              />
            </Section>

            <Section title="Company Updates">
              {applicationUpdates.length === 0 ? (
                <Text style={styles.noteText}>
                  No company updates yet. When the company sends interview, hired, or rejected updates, they will appear here.
                </Text>
              ) : (
                <View style={styles.updateListWrap}>
                  {applicationUpdates.map((update) => (
                    <View key={update.id} style={styles.updateCard}>
                      <View style={styles.updateHeader}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.updateTitle}>
                            {update.title || "Application Update"}
                          </Text>
                          <Text style={styles.updateMeta}>
                            {update.created_at
                              ? new Date(update.created_at).toLocaleString()
                              : "—"}
                          </Text>
                        </View>

                        <StatusPill
                          label={String(update.update_type || "note")}
                          tone={getUpdateTone(update.update_type)}
                        />
                      </View>

                      {!!update.message ? (
                        <Text style={styles.updateMessage}>{update.message}</Text>
                      ) : null}

                      {update.update_type === "interview" ? (
                        <View style={styles.interviewBox}>
                          <InfoLine
                            label="Interview date"
                            value={formatDateTime(update.interview_date, update.interview_time)}
                          />
                          <InfoLine label="Mode" value={update.interview_mode || "—"} />
                          <InfoLine label="Location" value={update.interview_location || "—"} />
                          <InfoLine label="Meeting link" value={update.meeting_link || "—"} />
                        </View>
                      ) : null}
                    </View>
                  ))}
                </View>
              )}
            </Section>
          </>
        ) : (
          <>
            <Section title="Choose CV">
              {documents.length === 0 ? (
                <>
                  <Text style={styles.noteText}>
                    You do not have saved documents yet. Please upload your CV in Store first.
                  </Text>
                  <Pressable
                    onPress={() => router.push("/job-seeker/store")}
                    style={styles.secondaryButton}
                  >
                    <Text style={styles.secondaryButtonText}>Open My Documents</Text>
                  </Pressable>
                </>
              ) : (
                <View style={styles.docListWrap}>
                  {documents.map((doc) => {
                    const isSelected = selectedCvDocumentId === doc.id;
                    return (
                      <Pressable
                        key={doc.id}
                        onPress={() => setSelectedCvDocumentId(doc.id)}
                        style={[styles.docCard, isSelected && styles.docCardSelected]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.docTitle, isSelected && styles.docTitleSelected]}>
                            {formatDocumentName(doc)}
                          </Text>
                          <Text style={[styles.docMeta, isSelected && styles.docMetaSelected]}>
                            {doc.document_type || "document"}
                          </Text>
                        </View>

                        <View style={styles.selectBubble}>
                          <Text style={styles.selectBubbleText}>
                            {isSelected ? "CV" : "Pick"}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </Section>

            <Section title="Attach Extra Documents">
              <Text style={styles.noteText}>
                Optional. Select certificates or other saved files to send with your application.
              </Text>

              {documents.length === 0 ? (
                <Text style={styles.bodyText}>No saved documents yet.</Text>
              ) : (
                <View style={styles.docListWrap}>
                  {documents
                    .filter((doc) => doc.id !== selectedCvDocumentId)
                    .map((doc) => {
                      const selected = selectedDocumentIds.includes(doc.id);
                      return (
                        <Pressable
                          key={doc.id}
                          onPress={() => toggleAttachment(doc.id)}
                          style={[styles.docCard, selected && styles.docCardSelected]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.docTitle, selected && styles.docTitleSelected]}>
                              {formatDocumentName(doc)}
                            </Text>
                            <Text style={[styles.docMeta, selected && styles.docMetaSelected]}>
                              {doc.document_type || "document"}
                            </Text>
                          </View>

                          <View style={styles.selectBubble}>
                            <Text style={styles.selectBubbleText}>
                              {selected ? "✓" : "+"}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                </View>
              )}
            </Section>

            <Section title="Apply to this Job">
              <Text style={styles.noteText}>
                Apply inside Berries. Your selected CV and saved documents will be linked to this application.
              </Text>

              <InfoLine label="Main CV" value={formatDocumentName(selectedCvDocument)} />
              <InfoLine label="Extra files" value={String(selectedAttachmentDocs.length)} />

              <Text style={styles.inputLabel}>Applicant note</Text>
              <TextInput
                value={applicantNote}
                onChangeText={setApplicantNote}
                placeholder="Write a short note to the company..."
                placeholderTextColor="#94a3b8"
                multiline
                style={styles.textArea}
              />

              <Pressable
                onPress={applyForJob}
                disabled={applying || !canApply || isExpired}
                style={[
                  styles.primaryButton,
                  (applying || !canApply || isExpired) && styles.primaryButtonDisabled,
                ]}
              >
                <Text style={styles.primaryButtonText}>
                  {applying
                    ? "Applying..."
                    : isExpired
                    ? "Job Expired"
                    : !selectedCvDocumentId
                    ? "Select CV first"
                    : "Apply Now"}
                </Text>
              </Pressable>
            </Section>
          </>
        )}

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
    marginBottom: 8,
  },
  heroSub: {
    color: "#23408e",
    lineHeight: 21,
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 14,
  },
  heroPills: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  sectionCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 12,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    flex: 1,
  },
  infoLine: {
    color: "#374151",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 6,
    fontWeight: "600",
  },
  bodyText: {
    color: "#475569",
    fontSize: 14,
    lineHeight: 22,
    fontWeight: "600",
  },
  noteText: {
    color: "#64748b",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
    marginBottom: 12,
  },
  statusPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 7,
    paddingHorizontal: 11,
    alignSelf: "flex-start",
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  readyWrap: {
    marginTop: 8,
    marginBottom: 12,
    gap: 8,
  },
  readyLabel: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "900",
  },
  inputLabel: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 6,
  },
  textArea: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: "#111827",
    fontSize: 14,
    fontWeight: "600",
    minHeight: 110,
    textAlignVertical: "top",
    marginBottom: 12,
  },
  docListWrap: {
    gap: 10,
  },
  docCard: {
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
  docCardSelected: {
    backgroundColor: "rgba(230,240,255,0.92)",
    borderColor: "#3556a8",
  },
  docTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 14,
    marginBottom: 2,
  },
  docTitleSelected: {
    color: "#081534",
  },
  docMeta: {
    color: "#64748b",
    fontWeight: "600",
    fontSize: 12,
    textTransform: "capitalize",
  },
  docMetaSelected: {
    color: "#23408e",
  },
  selectBubble: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  selectBubbleText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 12,
  },
  updateListWrap: {
    gap: 10,
  },
  updateCard: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 16,
    padding: 12,
  },
  updateHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 8,
  },
  updateTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 2,
  },
  updateMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
  },
  updateMessage: {
    color: "#334155",
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "600",
    marginBottom: 8,
  },
  interviewBox: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#dbe7ff",
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonDisabled: {
    opacity: 0.55,
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 16,
  },
  secondaryButton: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#c9dcff",
    marginTop: 6,
  },
  secondaryButtonText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 15,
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
});