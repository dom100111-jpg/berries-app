import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type JobPostRow = {
  id: string;
  company_id: string;
  title?: string | null;
  category?: string | null;
  employment_type?: string | null;
  workplace_type?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  salary_min?: number | null;
  salary_max?: number | null;
  currency?: string | null;
  vacancies?: number | null;
  status?: string | null;
  visibility?: string | null;
  internal_only?: boolean | null;
  created_at?: string | null;
  expires_at?: string | null;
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
  cv_profile_id?: string | null;

  selected_cv_document_id?: string | null;
  attached_document_ids?: string[] | null;

  cover_note?: string | null;
  cover_letter?: string | null;
  note?: string | null;
  applicant_note?: string | null;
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
  cover_note?: string | null;
  company_note?: string | null;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type JobProfileRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  country?: string | null;
  preferred_job_title?: string | null;
  highest_education?: string | null;
  major?: string | null;
  years_of_experience?: number | null;
  skills?: string | null;
  qualifications?: string | null;
  experience_summary?: string | null;
  cv_generated?: boolean | null;
  profile_completed?: boolean | null;
};

type JobSeekerDocumentRow = {
  id: string;
  user_id: string;
  title?: string | null;
  document_type?: string | null;
  file_name?: string | null;
  storage_path?: string | null;
  file_path?: string | null;
  created_at?: string | null;
};

type ApplicationStatus =
  | "pending"
  | "submitted"
  | "reviewing"
  | "shortlisted"
  | "interview"
  | "accepted"
  | "rejected";

type FilterValue =
  | "all"
  | "applied"
  | "reviewing"
  | "shortlisted"
  | "interview"
  | "hired"
  | "rejected";

type ApplicantCard = {
  application: JobApplicationRow;
  profile: JobProfileRow | null;
  selectedCv: JobSeekerDocumentRow | null;
  attachments: JobSeekerDocumentRow[];
};

type ModalMode = "interview" | "rejected" | "accepted" | null;

function normalizeStatus(value?: string | null) {
  const safe = String(value || "pending").toLowerCase().trim();

  if (safe === "submitted" || safe === "pending" || safe === "applied") {
    return "applied";
  }

  if (safe === "accepted" || safe === "hired") {
    return "hired";
  }

  if (
    safe === "reviewing" ||
    safe === "shortlisted" ||
    safe === "interview" ||
    safe === "rejected"
  ) {
    return safe;
  }

  return "applied";
}

function statusLabel(value?: string | null) {
  const normalized = normalizeStatus(value);

  if (normalized === "applied") return "Applied";
  if (normalized === "reviewing") return "Reviewing";
  if (normalized === "shortlisted") return "Shortlisted";
  if (normalized === "interview") return "Interview";
  if (normalized === "hired") return "Hired";
  if (normalized === "rejected") return "Rejected";

  return "Applied";
}

function statusTone(value?: string | null) {
  const safe = normalizeStatus(value);

  if (safe === "hired") {
    return { bg: "#ecfdf5", border: "#86efac", text: "#166534" };
  }

  if (safe === "rejected") {
    return { bg: "#fef2f2", border: "#fca5a5", text: "#b91c1c" };
  }

  if (safe === "shortlisted" || safe === "interview") {
    return { bg: "#eef2ff", border: "#c7d2fe", text: "#3730a3" };
  }

  if (safe === "reviewing") {
    return { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" };
  }

  return { bg: "#fffbeb", border: "#fcd34d", text: "#b45309" };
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
      <Text
        style={[styles.filterChipText, active && styles.filterChipTextActive]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function formatMoneyRange(job?: JobPostRow | null) {
  if (!job) return "Salary not set";

  const currency = job.currency || "SZL";
  const min = Number(job.salary_min || 0);
  const max = Number(job.salary_max || 0);

  if (min > 0 && max > 0) return `${currency} ${min.toFixed(0)} - ${max.toFixed(0)}`;
  if (min > 0) return `${currency} ${min.toFixed(0)}+`;
  if (max > 0) return `${currency} up to ${max.toFixed(0)}`;

  return "Salary not set";
}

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
    applicant_profile_id:
      row.applicant_profile_id || row.job_profile_id || row.cv_profile_id || null,
    selected_cv_document_id: row.selected_cv_document_id || null,
    attached_document_ids: row.attached_document_ids || [],
    cover_note:
      row.cover_note ||
      row.applicant_note ||
      row.cover_letter ||
      row.note ||
      null,
    company_note: row.company_note || null,
    status: row.status || row.application_status || "pending",
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
  };
}

function formatDocLabel(doc?: JobSeekerDocumentRow | null) {
  if (!doc) return "No document";
  return doc.title || doc.file_name || doc.document_type || "Document";
}

function buildInterviewDateTime(dateText: string, timeText: string) {
  const date = dateText.trim();
  const time = timeText.trim();

  if (!date) return null;

  if (!time) {
    const iso = `${date}T09:00:00`;
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  const iso = `${date}T${time}:00`;
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export default function CompanyJobApplicantsScreen() {
  const params = useLocalSearchParams<{ jobId?: string | string[] }>();
  const jobId = Array.isArray(params.jobId) ? params.jobId[0] : params.jobId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [job, setJob] = useState<JobPostRow | null>(null);
  const [applications, setApplications] = useState<JobApplicationRow[]>([]);
  const [profilesByUserId, setProfilesByUserId] = useState<Record<string, JobProfileRow>>({});
  const [profilesByProfileId, setProfilesByProfileId] = useState<Record<string, JobProfileRow>>({});
  const [documentsById, setDocumentsById] = useState<Record<string, JobSeekerDocumentRow>>({});
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterValue>("all");

  const [modalVisible, setModalVisible] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const [modalApplication, setModalApplication] = useState<JobApplicationRow | null>(null);
  const [modalProfile, setModalProfile] = useState<JobProfileRow | null>(null);
  const [modalTitle, setModalTitle] = useState("");
  const [modalMessage, setModalMessage] = useState("");
  const [modalInterviewDate, setModalInterviewDate] = useState("");
  const [modalInterviewTime, setModalInterviewTime] = useState("");
  const [modalInterviewLocation, setModalInterviewLocation] = useState("");
  const [modalInterviewMode, setModalInterviewMode] = useState("");
  const [modalMeetingLink, setModalMeetingLink] = useState("");

  const resetModal = useCallback(() => {
    setModalVisible(false);
    setModalMode(null);
    setModalApplication(null);
    setModalProfile(null);
    setModalTitle("");
    setModalMessage("");
    setModalInterviewDate("");
    setModalInterviewTime("");
    setModalInterviewLocation("");
    setModalInterviewMode("");
    setModalMeetingLink("");
  }, []);

  const loadData = useCallback(async () => {
    if (!jobId) {
      setErrorText("Missing job id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const companyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);
      if (!companyId) {
        throw new Error("No active company selected.");
      }

      const { data: jobRow, error: jobError } = await supabase
        .from("job_posts")
        .select(
          "id, company_id, title, category, employment_type, workplace_type, city, region, country, salary_min, salary_max, currency, vacancies, status, visibility, internal_only, created_at, expires_at"
        )
        .eq("id", jobId)
        .eq("company_id", companyId)
        .maybeSingle();

      if (jobError) throw jobError;

      const safeJob = (jobRow as JobPostRow | null) || null;
      if (!safeJob) throw new Error("Job not found.");

      setJob(safeJob);

      const { data: applicationRows, error: applicationError } = await supabase
        .from("job_applications")
        .select("*")
        .eq("job_id", safeJob.id)
        .order("created_at", { ascending: false });

      if (applicationError) throw applicationError;

      const normalized = ((applicationRows as RawJobApplicationRow[]) || [])
        .map(normalizeApplication)
        .filter((item): item is JobApplicationRow => !!item);

      setApplications(normalized);

      const userIds = Array.from(
        new Set(normalized.map((item) => item.applicant_user_id).filter(Boolean))
      );

      const profileIds = Array.from(
        new Set(normalized.map((item) => item.applicant_profile_id || "").filter(Boolean))
      );

      const [profilesByUserResponse, profilesByIdResponse] = await Promise.all([
        userIds.length > 0
          ? supabase
              .from("job_profiles")
              .select(
                "id, user_id, full_name, phone, email, city, country, preferred_job_title, highest_education, major, years_of_experience, skills, qualifications, experience_summary, cv_generated, profile_completed"
              )
              .in("user_id", userIds)
          : Promise.resolve({ data: [], error: null } as never),

        profileIds.length > 0
          ? supabase
              .from("job_profiles")
              .select(
                "id, user_id, full_name, phone, email, city, country, preferred_job_title, highest_education, major, years_of_experience, skills, qualifications, experience_summary, cv_generated, profile_completed"
              )
              .in("id", profileIds)
          : Promise.resolve({ data: [], error: null } as never),
      ]);

      if ((profilesByUserResponse as any).error) throw (profilesByUserResponse as any).error;
      if ((profilesByIdResponse as any).error) throw (profilesByIdResponse as any).error;

      const nextProfilesByUser: Record<string, JobProfileRow> = {};
      const nextProfilesById: Record<string, JobProfileRow> = {};

      const combinedProfiles = [
        ...((((profilesByUserResponse as any).data as JobProfileRow[]) || [])),
        ...((((profilesByIdResponse as any).data as JobProfileRow[]) || [])),
      ];

      for (const row of combinedProfiles) {
        if (row.user_id) nextProfilesByUser[row.user_id] = row;
        if (row.id) nextProfilesById[row.id] = row;
      }

      setProfilesByUserId(nextProfilesByUser);
      setProfilesByProfileId(nextProfilesById);

      const allDocumentIds = Array.from(
        new Set(
          normalized
            .flatMap((item) => [
              item.selected_cv_document_id || "",
              ...(item.attached_document_ids || []),
            ])
            .filter(Boolean)
        )
      );

      if (allDocumentIds.length > 0) {
        const { data: docRows, error: docError } = await supabase
          .from("job_seeker_documents")
          .select("id, user_id, title, document_type, file_name, storage_path, file_path, created_at")
          .in("id", allDocumentIds);

        if (docError) throw docError;

        const nextDocs: Record<string, JobSeekerDocumentRow> = {};
        for (const row of (docRows as JobSeekerDocumentRow[]) || []) {
          nextDocs[row.id] = row;
        }
        setDocumentsById(nextDocs);
      } else {
        setDocumentsById({});
      }
    } catch (error: any) {
      console.error("company applicants load error:", error);
      setErrorText(error?.message || "Failed to load applicants.");
      setJob(null);
      setApplications([]);
      setProfilesByUserId({});
      setProfilesByProfileId({});
      setDocumentsById({});
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [jobId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const counts = useMemo(() => {
    const applied = applications.filter((item) => {
      const safe = normalizeStatus(item.status);
      return safe === "applied";
    }).length;

    const reviewing = applications.filter((item) => normalizeStatus(item.status) === "reviewing").length;
    const shortlisted = applications.filter((item) => normalizeStatus(item.status) === "shortlisted").length;
    const interview = applications.filter((item) => normalizeStatus(item.status) === "interview").length;
    const hired = applications.filter((item) => normalizeStatus(item.status) === "hired").length;
    const rejected = applications.filter((item) => normalizeStatus(item.status) === "rejected").length;

    return {
      all: applications.length,
      applied,
      reviewing,
      shortlisted,
      interview,
      hired,
      rejected,
    };
  }, [applications]);

  const selectedCount = useMemo(() => {
    if (filter === "all") return counts.all;
    if (filter === "applied") return counts.applied;
    if (filter === "reviewing") return counts.reviewing;
    if (filter === "shortlisted") return counts.shortlisted;
    if (filter === "interview") return counts.interview;
    if (filter === "hired") return counts.hired;
    return counts.rejected;
  }, [counts, filter]);

  const applicantCards = useMemo<ApplicantCard[]>(() => {
    return applications.map((application) => {
      const profile =
        (application.applicant_profile_id
          ? profilesByProfileId[application.applicant_profile_id]
          : null) ||
        profilesByUserId[application.applicant_user_id] ||
        null;

      return {
        application,
        profile,
        selectedCv: application.selected_cv_document_id
          ? documentsById[application.selected_cv_document_id] || null
          : null,
        attachments: (application.attached_document_ids || [])
          .map((id) => documentsById[id])
          .filter((doc): doc is JobSeekerDocumentRow => !!doc),
      };
    });
  }, [applications, profilesByUserId, profilesByProfileId, documentsById]);

  const filteredApplicants = useMemo(() => {
    let result = [...applicantCards];

    if (filter !== "all") {
      result = result.filter(
        (item) => normalizeStatus(item.application.status) === filter
      );
    }

    const q = search.trim().toLowerCase();
    if (q) {
      result = result.filter((item) => {
        const profile = item.profile;
        return (
          String(profile?.full_name || "").toLowerCase().includes(q) ||
          String(profile?.preferred_job_title || "").toLowerCase().includes(q) ||
          String(profile?.city || "").toLowerCase().includes(q) ||
          String(profile?.country || "").toLowerCase().includes(q) ||
          String(profile?.email || "").toLowerCase().includes(q) ||
          String(profile?.phone || "").toLowerCase().includes(q) ||
          String(item.application.status || "").toLowerCase().includes(q) ||
          String(item.selectedCv?.title || "").toLowerCase().includes(q)
        );
      });
    }

    return result;
  }, [applicantCards, filter, search]);

  const updateApplicationStatusOnly = useCallback(
    async (applicationId: string, nextStatus: ApplicationStatus) => {
      const { error } = await supabase
        .from("job_applications")
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", applicationId);

      if (error) throw error;

      setApplications((current) =>
        current.map((item) =>
          item.id === applicationId ? { ...item, status: nextStatus } : item
        )
      );
    },
    []
  );

  const openStatusModal = useCallback(
    (application: JobApplicationRow, profile: JobProfileRow | null, mode: ModalMode) => {
      setModalApplication(application);
      setModalProfile(profile);
      setModalMode(mode);

      if (mode === "interview") {
        setModalTitle("Interview Invitation");
        setModalMessage(
          `Hello ${profile?.full_name || "Applicant"}, you are invited for an interview for the ${job?.title || "position"}.`
        );
        setModalInterviewDate("");
        setModalInterviewTime("");
        setModalInterviewLocation("");
        setModalInterviewMode("");
        setModalMeetingLink("");
      }

      if (mode === "rejected") {
        setModalTitle("Application Result");
        setModalMessage(
          `Hello ${profile?.full_name || "Applicant"}, thank you for applying. After review, we will not proceed with your application at this stage.`
        );
        setModalInterviewDate("");
        setModalInterviewTime("");
        setModalInterviewLocation("");
        setModalInterviewMode("");
        setModalMeetingLink("");
      }

      if (mode === "accepted") {
        setModalTitle("Congratulations");
        setModalMessage(
          `Congratulations ${profile?.full_name || "Applicant"}, you have been selected for the ${job?.title || "position"}.`
        );
        setModalInterviewDate("");
        setModalInterviewTime("");
        setModalInterviewLocation("");
        setModalInterviewMode("");
        setModalMeetingLink("");
      }

      setModalVisible(true);
    },
    [job?.title]
  );

  const submitStatusWithUpdate = useCallback(async () => {
    if (!modalApplication || !modalMode) return;

    const statusToSave: ApplicationStatus =
      modalMode === "accepted"
        ? "accepted"
        : modalMode === "rejected"
        ? "rejected"
        : "interview";

    try {
      setSavingId(modalApplication.id);

      const companyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);
      if (!companyId) throw new Error("No active company selected.");

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;
      if (!user) throw new Error("You must be signed in.");

      await updateApplicationStatusOnly(modalApplication.id, statusToSave);

      const interviewDateIso =
        modalMode === "interview"
          ? buildInterviewDateTime(modalInterviewDate, modalInterviewTime)
          : null;

      const payload = {
        application_id: modalApplication.id,
        job_id: modalApplication.job_id,
        company_id: companyId,
        applicant_user_id: modalApplication.applicant_user_id,
        applicant_profile_id: modalApplication.applicant_profile_id || null,
        created_by: user.id,
        update_type:
          modalMode === "accepted"
            ? "hired"
            : modalMode === "rejected"
            ? "rejected"
            : "interview",
        title: modalTitle.trim() || null,
        message: modalMessage.trim() || null,
        interview_date: modalMode === "interview" ? modalInterviewDate.trim() || null : null,
        interview_time: modalMode === "interview" ? modalInterviewTime.trim() || null : null,
        interview_mode: modalMode === "interview" ? modalInterviewMode.trim() || null : null,
        interview_location:
          modalMode === "interview" ? modalInterviewLocation.trim() || null : null,
        meeting_link: modalMode === "interview" ? modalMeetingLink.trim() || null : null,
        updated_at: new Date().toISOString(),
      };

      const { error: insertError } = await supabase
        .from("job_application_updates")
        .insert(payload);

      if (insertError) throw insertError;

      const hiredProfile = modalProfile;
      const hiredApplication = modalApplication;

      resetModal();

      if (modalMode === "accepted") {
        router.push({
          pathname: "/company-stack/add-company-member",
          params: {
            companyId,
            source: "job_hire",
            applicationId: hiredApplication.id,
            jobId: hiredApplication.job_id,
            applicantUserId: hiredApplication.applicant_user_id,
            applicantProfileId: hiredApplication.applicant_profile_id || "",
            fullName: hiredProfile?.full_name || "",
            city: hiredProfile?.city || "",
            email: hiredProfile?.email || "",
            phone: hiredProfile?.phone || "",
            bio: hiredProfile?.experience_summary || hiredApplication.cover_note || "",
            role: "staff",
            hiredFromJobTitle: job?.title || "",
          },
        });

        Alert.alert(
          "Saved",
          "Applicant marked as hired. The Add Company Employee screen will open with their details filled in."
        );
        return;
      }

      Alert.alert("Saved", "Status updated and applicant message saved.");
    } catch (error: any) {
      Alert.alert(
        "Save failed",
        error?.message || "Could not save applicant update."
      );
    } finally {
      setSavingId(null);
    }
  }, [
    job?.title,
    modalApplication,
    modalInterviewDate,
    modalInterviewLocation,
    modalInterviewMode,
    modalInterviewTime,
    modalMeetingLink,
    modalMessage,
    modalMode,
    modalProfile,
    modalTitle,
    resetModal,
    updateApplicationStatusOnly,
  ]);

  const handleQuickStatus = useCallback(
    async (applicationId: string, nextStatus: ApplicationStatus) => {
      try {
        setSavingId(applicationId);
        await updateApplicationStatusOnly(applicationId, nextStatus);
      } catch (error: any) {
        Alert.alert(
          "Update failed",
          error?.message || "Could not update application status."
        );
      } finally {
        setSavingId(null);
      }
    },
    [updateApplicationStatusOnly]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading applicants...</Text>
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
            else router.replace("/company-stack/jobs");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>APPLICANTS</Text>
          <Text style={styles.heroTitle}>{job?.title || "Applicants"}</Text>
          <Text style={styles.heroSub}>
            {[
              job?.city || "",
              job?.country || "",
              job?.employment_type || "",
              job?.workplace_type || "",
            ]
              .filter(Boolean)
              .join(" • ") || "Manage incoming applications"}
          </Text>
          <Text style={styles.heroSalary}>{formatMoneyRange(job)}</Text>
        </View>

        <View style={styles.applicationSummaryCard}>
          <View style={styles.applicationHeaderRow}>
            <View>
              <Text style={styles.applicationMini}>APPLICATIONS</Text>
              <Text style={styles.applicationTitle}>{statusLabel(filter)}</Text>
            </View>

            <View style={styles.applicationCountCircle}>
              <Text style={styles.applicationCountValue}>{selectedCount}</Text>
            </View>
          </View>

          <View style={styles.filterRow}>
            <FilterChip label="All" active={filter === "all"} onPress={() => setFilter("all")} />
            <FilterChip label="Applied" active={filter === "applied"} onPress={() => setFilter("applied")} />
            <FilterChip label="Reviewing" active={filter === "reviewing"} onPress={() => setFilter("reviewing")} />
            <FilterChip label="Shortlisted" active={filter === "shortlisted"} onPress={() => setFilter("shortlisted")} />
            <FilterChip label="Interview" active={filter === "interview"} onPress={() => setFilter("interview")} />
            <FilterChip label="Hired" active={filter === "hired"} onPress={() => setFilter("hired")} />
            <FilterChip label="Rejected" active={filter === "rejected"} onPress={() => setFilter("rejected")} />
          </View>
        </View>

        <View style={styles.searchHeaderRow}>
          <Pressable
            onPress={() => setSearchOpen((prev) => !prev)}
            style={styles.searchIconOnlyButton}
          >
            <Text style={styles.searchIconOnlyText}>⌕</Text>
          </Pressable>
        </View>

        {searchOpen ? (
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search applicant, role, location..."
            placeholderTextColor="#94a3b8"
            style={styles.searchInput}
          />
        ) : null}

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        {filteredApplicants.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No applicants yet</Text>
            <Text style={styles.emptyText}>
              Once people apply for this job, they will appear here.
            </Text>
          </View>
        ) : (
          <View style={styles.listWrap}>
            {filteredApplicants.map((item) => {
              const application = item.application;
              const profile =
                (application.applicant_profile_id
                  ? profilesByProfileId[application.applicant_profile_id]
                  : null) ||
                profilesByUserId[application.applicant_user_id] ||
                item.profile ||
                null;

              const currentStatus = String(application.status || "pending").toLowerCase();
              const tone = statusTone(currentStatus);
              const expanded = expandedId === application.id;
              const isSaving = savingId === application.id;

              return (
                <Pressable
                  key={application.id}
                  onPress={() =>
                    setExpandedId((prev) =>
                      prev === application.id ? null : application.id
                    )
                  }
                  style={styles.applicantCard}
                >
                  <View style={styles.applicantTopRow}>
                    <View style={styles.avatarCircle}>
                      <Text style={styles.avatarText}>
                        {String(profile?.full_name || "A")
                          .trim()
                          .charAt(0)
                          .toUpperCase() || "A"}
                      </Text>
                    </View>

                    <View style={{ flex: 1 }}>
                      <View style={styles.nameRow}>
                        <Text style={styles.applicantName} numberOfLines={1}>
                          {profile?.full_name || "Applicant"}
                        </Text>

                        <View
                          style={[
                            styles.statusPill,
                            {
                              backgroundColor: tone.bg,
                              borderColor: tone.border,
                            },
                          ]}
                        >
                          <Text style={[styles.statusPillText, { color: tone.text }]}>
                            {statusLabel(currentStatus)}
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.metaText} numberOfLines={1}>
                        {profile?.preferred_job_title || "No preferred role"}
                      </Text>

                      <Text style={styles.metaText} numberOfLines={1}>
                        {[profile?.city, profile?.country].filter(Boolean).join(", ") ||
                          "No location"}
                      </Text>

                      <Text style={styles.metaText}>
                        Applied:{" "}
                        {application.created_at
                          ? new Date(application.created_at).toLocaleDateString()
                          : "—"}
                      </Text>
                    </View>
                  </View>

                  {expanded ? (
                    <View style={styles.expandedWrap}>
                      <View style={styles.infoBox}>
                        <Text style={styles.infoTitle}>Applicant Details</Text>
                        <Text style={styles.infoLine}>Phone: {profile?.phone || "—"}</Text>
                        <Text style={styles.infoLine}>Email: {profile?.email || "—"}</Text>
                        <Text style={styles.infoLine}>
                          Education: {profile?.highest_education || "—"}
                        </Text>
                        <Text style={styles.infoLine}>Major: {profile?.major || "—"}</Text>
                        <Text style={styles.infoLine}>
                          Experience:{" "}
                          {profile?.years_of_experience != null
                            ? `${profile.years_of_experience} years`
                            : "—"}
                        </Text>
                        <Text style={styles.infoLine}>
                          CV Ready: {profile?.cv_generated ? "Yes" : "No"}
                        </Text>
                        <Text style={styles.infoLine}>
                          Profile Ready: {profile?.profile_completed ? "Yes" : "No"}
                        </Text>
                      </View>

                      <View style={styles.infoBox}>
                        <Text style={styles.infoTitle}>Documents</Text>
                        <Text style={styles.infoLine}>
                          Main CV: {formatDocLabel(item.selectedCv)}
                        </Text>
                        <Text style={styles.infoLine}>
                          Extra files: {item.attachments.length}
                        </Text>
                        {item.attachments.map((doc) => (
                          <Text key={doc.id} style={styles.infoLine}>
                            • {formatDocLabel(doc)}
                          </Text>
                        ))}
                      </View>

                      {!!application.cover_note ? (
                        <View style={styles.infoBox}>
                          <Text style={styles.infoTitle}>Cover Note</Text>
                          <Text style={styles.infoLine}>{application.cover_note}</Text>
                        </View>
                      ) : null}

                      {!!application.company_note ? (
                        <View style={styles.infoBox}>
                          <Text style={styles.infoTitle}>Company Note</Text>
                          <Text style={styles.infoLine}>{application.company_note}</Text>
                        </View>
                      ) : null}

                      {!!profile?.experience_summary ? (
                        <View style={styles.infoBox}>
                          <Text style={styles.infoTitle}>Experience Summary</Text>
                          <Text style={styles.infoLine}>{profile.experience_summary}</Text>
                        </View>
                      ) : null}

                      <View style={styles.actionsSection}>
                        <Text style={styles.actionsTitle}>Update Status</Text>

                        <View style={styles.actionRow}>
                          <Pressable
                            disabled={isSaving}
                            onPress={() => handleQuickStatus(application.id, "submitted")}
                            style={[
                              styles.actionChip,
                              normalizeStatus(currentStatus) === "applied" && styles.actionChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.actionChipText,
                                normalizeStatus(currentStatus) === "applied" &&
                                  styles.actionChipTextActive,
                              ]}
                            >
                              Applied
                            </Text>
                          </Pressable>

                          <Pressable
                            disabled={isSaving}
                            onPress={() => handleQuickStatus(application.id, "reviewing")}
                            style={[
                              styles.actionChip,
                              normalizeStatus(currentStatus) === "reviewing" && styles.actionChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.actionChipText,
                                normalizeStatus(currentStatus) === "reviewing" &&
                                  styles.actionChipTextActive,
                              ]}
                            >
                              Reviewing
                            </Text>
                          </Pressable>

                          <Pressable
                            disabled={isSaving}
                            onPress={() => handleQuickStatus(application.id, "shortlisted")}
                            style={[
                              styles.actionChip,
                              normalizeStatus(currentStatus) === "shortlisted" &&
                                styles.actionChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.actionChipText,
                                normalizeStatus(currentStatus) === "shortlisted" &&
                                  styles.actionChipTextActive,
                              ]}
                            >
                              Shortlisted
                            </Text>
                          </Pressable>

                          <Pressable
                            disabled={isSaving}
                            onPress={() => openStatusModal(application, profile, "interview")}
                            style={[
                              styles.actionChip,
                              normalizeStatus(currentStatus) === "interview" &&
                                styles.actionChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.actionChipText,
                                normalizeStatus(currentStatus) === "interview" &&
                                  styles.actionChipTextActive,
                              ]}
                            >
                              Interview
                            </Text>
                          </Pressable>

                          <Pressable
                            disabled={isSaving}
                            onPress={() => openStatusModal(application, profile, "accepted")}
                            style={[
                              styles.actionChip,
                              normalizeStatus(currentStatus) === "hired" &&
                                styles.actionChipActive,
                            ]}
                          >
                            <Text
                              style={[
                                styles.actionChipText,
                                normalizeStatus(currentStatus) === "hired" &&
                                  styles.actionChipTextActive,
                              ]}
                            >
                              Hired
                            </Text>
                          </Pressable>

                          <Pressable
                            disabled={isSaving}
                            onPress={() => openStatusModal(application, profile, "rejected")}
                            style={[
                              styles.actionChip,
                              normalizeStatus(currentStatus) === "rejected" && styles.rejectChip,
                            ]}
                          >
                            <Text
                              style={[
                                styles.actionChipText,
                                normalizeStatus(currentStatus) === "rejected" && styles.rejectChipText,
                              ]}
                            >
                              Rejected
                            </Text>
                          </Pressable>
                        </View>
                      </View>

                      <View style={styles.bottomButtons}>
                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: "/company-stack/jobs/applicant-profile",
                              params: {
                                userId: profile?.user_id || application.applicant_user_id,
                                profileId: application.applicant_profile_id || profile?.id || "",
                                applicationId: application.id,
                                jobId: application.job_id,
                              },
                            })
                          }
                          style={styles.secondaryButton}
                        >
                          <Text style={styles.secondaryButtonText}>Open Profile</Text>
                        </Pressable>

                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: "/company-stack/jobs/cv-viewer",
                              params: {
                                userId: profile?.user_id || application.applicant_user_id,
                                profileId: profile?.id || application.applicant_profile_id || "",
                                jobId: application.job_id,
                                applicationId: application.id,
                                documentId: application.selected_cv_document_id || "",
                              },
                            })
                          }
                          style={styles.primaryButton}
                        >
                          <Text style={styles.primaryButtonText}>Open CV</Text>
                        </Pressable>
                      </View>

                      {isSaving ? (
                        <Text style={styles.savingText}>Saving update...</Text>
                      ) : null}
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={{ height: 40 }} />
      </ScrollView>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={resetModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalContent}
              keyboardShouldPersistTaps="handled"
            >
              <Text style={styles.modalMini}>COMPANY MESSAGE</Text>
              <Text style={styles.modalTitle}>
                {modalMode === "interview"
                  ? "Interview Message"
                  : modalMode === "accepted"
                  ? "Hired Message"
                  : "Rejection Message"}
              </Text>

              <Text style={styles.modalHint}>
                {modalProfile?.full_name || "Applicant"} • {job?.title || "Job"}
              </Text>

              <Text style={styles.modalLabel}>Title</Text>
              <TextInput
                value={modalTitle}
                onChangeText={setModalTitle}
                placeholder="Message title"
                placeholderTextColor="#94a3b8"
                style={styles.modalInput}
              />

              <Text style={styles.modalLabel}>Message</Text>
              <TextInput
                value={modalMessage}
                onChangeText={setModalMessage}
                placeholder="Write the message the job seeker will see"
                placeholderTextColor="#94a3b8"
                multiline
                textAlignVertical="top"
                style={[styles.modalInput, styles.modalTextArea]}
              />

              {modalMode === "interview" ? (
                <>
                  <Text style={styles.modalLabel}>Interview date</Text>
                  <TextInput
                    value={modalInterviewDate}
                    onChangeText={setModalInterviewDate}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor="#94a3b8"
                    style={styles.modalInput}
                  />

                  <Text style={styles.modalLabel}>Interview time</Text>
                  <TextInput
                    value={modalInterviewTime}
                    onChangeText={setModalInterviewTime}
                    placeholder="HH:MM"
                    placeholderTextColor="#94a3b8"
                    style={styles.modalInput}
                  />

                  <Text style={styles.modalLabel}>Mode</Text>
                  <TextInput
                    value={modalInterviewMode}
                    onChangeText={setModalInterviewMode}
                    placeholder="Online / In-person / Phone"
                    placeholderTextColor="#94a3b8"
                    style={styles.modalInput}
                  />

                  <Text style={styles.modalLabel}>Location</Text>
                  <TextInput
                    value={modalInterviewLocation}
                    onChangeText={setModalInterviewLocation}
                    placeholder="Office address or place"
                    placeholderTextColor="#94a3b8"
                    style={styles.modalInput}
                  />

                  <Text style={styles.modalLabel}>Meeting link</Text>
                  <TextInput
                    value={modalMeetingLink}
                    onChangeText={setModalMeetingLink}
                    placeholder="Optional online meeting link"
                    placeholderTextColor="#94a3b8"
                    autoCapitalize="none"
                    style={styles.modalInput}
                  />
                </>
              ) : null}

              <View style={styles.modalButtonRow}>
                <Pressable onPress={resetModal} style={styles.modalCancelButton}>
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </Pressable>

                <Pressable onPress={submitStatusWithUpdate} style={styles.modalSaveButton}>
                  <Text style={styles.modalSaveText}>Save</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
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
    justifyContent: "center",
    alignItems: "center",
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
    borderWidth: 1,
    borderColor: "#d6e4ff",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "900",
  },
  heroCard: {
    backgroundColor: "rgba(230, 240, 255, 0.65)",
    borderRadius: 24,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#bcd2ff",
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
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 8,
  },
  heroSub: {
    color: "#23408e",
    lineHeight: 21,
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 8,
  },
  heroSalary: {
    color: "#081534",
    fontSize: 15,
    fontWeight: "900",
  },
  applicationSummaryCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 22,
    padding: 14,
    marginBottom: 14,
  },
  applicationHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  applicationMini: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 4,
  },
  applicationTitle: {
    color: "#081534",
    fontSize: 16,
    fontWeight: "900",
  },
  applicationCountCircle: {
    width: 52,
    height: 52,
    borderRadius: 999,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
  },
  applicationCountValue: {
    color: "#ffffff",
    fontSize: 18,
    fontWeight: "900",
  },
  searchHeaderRow: {
    alignItems: "flex-start",
    marginBottom: 10,
  },
  searchIconOnlyButton: {
    width: 40,
    height: 40,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  searchIconOnlyText: {
    color: "#23408e",
    fontSize: 16,
    fontWeight: "900",
  },
  searchInput: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: "#111827",
    fontWeight: "600",
    marginBottom: 12,
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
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
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  filterChipText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 12,
  },
  filterChipTextActive: {
    color: "#ffffff",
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
  emptyCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 18,
    padding: 16,
  },
  emptyTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 6,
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
  applicantCard: {
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 22,
    padding: 14,
  },
  applicantTopRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
  },
  avatarCircle: {
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: "#23408e",
    fontWeight: "900",
    fontSize: 22,
  },
  nameRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  applicantName: {
    flex: 1,
    color: "#111827",
    fontWeight: "900",
    fontSize: 16,
  },
  statusPill: {
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderWidth: 1,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: "900",
  },
  metaText: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  expandedWrap: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#dbe7ff",
  },
  infoBox: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
  },
  infoTitle: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "900",
    marginBottom: 8,
  },
  infoLine: {
    color: "#475569",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
    marginBottom: 4,
  },
  actionsSection: {
    marginTop: 2,
    marginBottom: 10,
  },
  actionsTitle: {
    color: "#111827",
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 8,
  },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  actionChip: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  actionChipActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  actionChipText: {
    color: "#111827",
    fontWeight: "800",
    fontSize: 11,
  },
  actionChipTextActive: {
    color: "#ffffff",
  },
  rejectChip: {
    backgroundColor: "#fef2f2",
    borderColor: "#fecaca",
  },
  rejectChipText: {
    color: "#b91c1c",
  },
  bottomButtons: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  secondaryButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 13,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 13,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 13,
  },
  savingText: {
    marginTop: 10,
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(8,21,52,0.28)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "88%",
    backgroundColor: "#f6f9ff",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderColor: "#dbe7ff",
  },
  modalContent: {
    padding: 18,
    paddingBottom: Platform.OS === "ios" ? 36 : 22,
  },
  modalMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  modalTitle: {
    color: "#081534",
    fontSize: 22,
    fontWeight: "900",
    marginBottom: 6,
  },
  modalHint: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 14,
  },
  modalLabel: {
    color: "#111827",
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 6,
    marginTop: 8,
  },
  modalInput: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 13,
    color: "#111827",
    fontWeight: "600",
  },
  modalTextArea: {
    minHeight: 120,
  },
  modalButtonRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 18,
  },
  modalCancelButton: {
    flex: 1,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  modalCancelText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
  },
  modalSaveButton: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  modalSaveText: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 14,
  },
});