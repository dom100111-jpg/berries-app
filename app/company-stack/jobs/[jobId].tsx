import AsyncStorage from "@react-native-async-storage/async-storage";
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
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
};

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role?: string | null;
  member_status?: string | null;
};

type JobPostRow = {
  id: string;
  company_id: string;
  created_by?: string | null;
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
  description?: string | null;
  requirements?: string | null;
  benefits?: string | null;
  status?: string | null;
  visibility?: string | null;
  internal_only?: boolean | null;
  expires_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type JobApplicationRow = {
  id: string;
  job_id: string;
  applicant_user_id: string;
  applicant_profile_id?: string | null;
  company_id: string;
  cv_url?: string | null;
  cover_note?: string | null;
  application_status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type JobProfileRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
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
  profile_photo_path?: string | null;
  updated_at?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type FilterKey =
  | "all"
  | "applied"
  | "reviewing"
  | "shortlisted"
  | "interview"
  | "hired"
  | "rejected";

function formatDate(date?: string | null) {
  if (!date) return "—";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "—";
  return `${parsed.toLocaleDateString()} ${parsed.toLocaleTimeString()}`;
}

function formatMoneyRange(job: JobPostRow | null) {
  if (!job) return "Salary not set";

  const currency = job.currency || "SZL";
  const min = Number(job.salary_min || 0);
  const max = Number(job.salary_max || 0);

  if (min > 0 && max > 0) return `${currency} ${min.toFixed(0)} - ${max.toFixed(0)}`;
  if (min > 0) return `${currency} ${min.toFixed(0)}+`;
  if (max > 0) return `${currency} up to ${max.toFixed(0)}`;
  return "Salary not set";
}

function getStatusTone(status?: string | null) {
  const safe = String(status || "").toLowerCase();

  if (safe === "published") {
    return { bg: "#ecfdf5", border: "#86efac", text: "#166534" };
  }

  if (safe === "draft") {
    return { bg: "#fffbeb", border: "#fcd34d", text: "#92400e" };
  }

  if (safe === "closed") {
    return { bg: "#fef2f2", border: "#fecaca", text: "#b91c1c" };
  }

  return { bg: "#eef2ff", border: "#c7d2fe", text: "#3730a3" };
}

function getApplicationTone(status?: string | null) {
  const safe = String(status || "").toLowerCase();

  if (safe === "hired") {
    return { bg: "#ecfdf5", border: "#86efac", text: "#166534" };
  }

  if (safe === "rejected") {
    return { bg: "#fef2f2", border: "#fecaca", text: "#b91c1c" };
  }

  if (safe === "shortlisted") {
    return { bg: "#ede9fe", border: "#ddd6fe", text: "#6d28d9" };
  }

  if (safe === "interview") {
    return { bg: "#dbeafe", border: "#bfdbfe", text: "#1d4ed8" };
  }

  if (safe === "reviewing") {
    return { bg: "#fffbeb", border: "#fde68a", text: "#a16207" };
  }

  return { bg: "#f8fafc", border: "#cbd5e1", text: "#334155" };
}

function StatPill({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.statPill}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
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

export default function CompanyJobDetailScreen() {
  const params = useLocalSearchParams<{ jobId?: string | string[] }>();
  const jobId = Array.isArray(params.jobId) ? params.jobId[0] : params.jobId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingStatus, setSavingStatus] = useState<string | null>(null);

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [member, setMember] = useState<CompanyMemberRow | null>(null);
  const [job, setJob] = useState<JobPostRow | null>(null);
  const [applications, setApplications] = useState<JobApplicationRow[]>([]);
  const [jobProfilesByUserId, setJobProfilesByUserId] = useState<Record<string, JobProfileRow>>({});
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [errorText, setErrorText] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      if (!jobId) {
        throw new Error("Missing job id.");
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const activeCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);
      if (!activeCompanyId) {
        Alert.alert("No company selected", "Please enter a company first.");
        router.replace("/auth/company-entry");
        return;
      }

      const [
        { data: companyRow, error: companyError },
        { data: memberRow, error: memberError },
        { data: jobRow, error: jobError },
      ] = await Promise.all([
        supabase.from("companies").select("id, name, code").eq("id", activeCompanyId).maybeSingle(),
        supabase
          .from("company_members")
          .select("id, company_id, user_id, role, member_status")
          .eq("company_id", activeCompanyId)
          .eq("user_id", user.id)
          .eq("member_status", "active")
          .maybeSingle(),
        supabase.from("job_posts").select("*").eq("id", jobId).eq("company_id", activeCompanyId).maybeSingle(),
      ]);

      if (companyError) throw companyError;
      if (memberError) throw memberError;
      if (jobError) throw jobError;

      if (!companyRow) throw new Error("Company not found.");
      if (!memberRow) throw new Error("You are not an active member of this company.");
      if (!jobRow) throw new Error("Job post not found.");

      setCompany(companyRow as CompanyRow);
      setMember(memberRow as CompanyMemberRow);
      setJob(jobRow as JobPostRow);

      const { data: applicationRows, error: applicationError } = await supabase
        .from("job_applications")
        .select(
          "id, job_id, applicant_user_id, applicant_profile_id, company_id, cv_url, cover_note, application_status, created_at, updated_at"
        )
        .eq("job_id", jobId)
        .order("created_at", { ascending: false });

      if (applicationError) throw applicationError;

      const safeApplications = (applicationRows as JobApplicationRow[]) || [];
      setApplications(safeApplications);

      const applicantUserIds = Array.from(
        new Set(safeApplications.map((item) => item.applicant_user_id).filter(Boolean))
      );

      if (applicantUserIds.length > 0) {
        const [{ data: jobProfileRows, error: jobProfilesError }, { data: profileRows, error: profilesError }] =
          await Promise.all([
            supabase.from("job_profiles").select("*").in("user_id", applicantUserIds),
            supabase.from("profiles").select("id, full_name").in("id", applicantUserIds),
          ]);

        if (jobProfilesError) throw jobProfilesError;
        if (profilesError) throw profilesError;

        const nextJobProfiles: Record<string, JobProfileRow> = {};
        for (const row of (jobProfileRows as JobProfileRow[]) || []) {
          nextJobProfiles[row.user_id] = row;
        }
        setJobProfilesByUserId(nextJobProfiles);

        const nextProfiles: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) || []) {
          nextProfiles[row.id] = row;
        }
        setProfilesById(nextProfiles);
      } else {
        setJobProfilesByUserId({});
        setProfilesById({});
      }
    } catch (error: any) {
      console.error("company job detail load error:", error);
      setErrorText(error?.message || "Failed to load job details.");
      setCompany(null);
      setMember(null);
      setJob(null);
      setApplications([]);
      setJobProfilesByUserId({});
      setProfilesById({});
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [jobId]);

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const canManage = useMemo(() => {
    const role = String(member?.role || "").toLowerCase();
    return ["founder", "owner", "ceo", "director", "admin", "manager", "hr"].includes(role);
  }, [member?.role]);

  const updateApplicationStatus = useCallback(
    async (applicationId: string, nextStatus: string) => {
      try {
        if (!canManage) {
          Alert.alert("Permission denied", "You do not have permission to update applicants.");
          return;
        }

        setSavingStatus(applicationId);

        const { error } = await supabase
          .from("job_applications")
          .update({
            application_status: nextStatus,
            updated_at: new Date().toISOString(),
          })
          .eq("id", applicationId);

        if (error) throw error;

        setApplications((current) =>
          current.map((item) =>
            item.id === applicationId
              ? {
                  ...item,
                  application_status: nextStatus,
                  updated_at: new Date().toISOString(),
                }
              : item
          )
        );
      } catch (error: any) {
        console.error("update application status error:", error);
        Alert.alert("Update failed", error?.message || "Could not update application.");
      } finally {
        setSavingStatus(null);
      }
    },
    [canManage]
  );

  const updateJobStatus = useCallback(
    async (nextStatus: string) => {
      try {
        if (!job) return;

        if (!canManage) {
          Alert.alert("Permission denied", "You do not have permission to update this job.");
          return;
        }

        const { error } = await supabase
          .from("job_posts")
          .update({
            status: nextStatus,
            updated_at: new Date().toISOString(),
          })
          .eq("id", job.id);

        if (error) throw error;

        setJob((current) =>
          current
            ? {
                ...current,
                status: nextStatus,
                updated_at: new Date().toISOString(),
              }
            : current
        );
      } catch (error: any) {
        console.error("update job status error:", error);
        Alert.alert("Update failed", error?.message || "Could not update job status.");
      }
    },
    [canManage, job]
  );

  const filteredApplications = useMemo(() => {
    if (filter === "all") return applications;

    return applications.filter(
      (item) => String(item.application_status || "applied").toLowerCase() === filter
    );
  }, [applications, filter]);

  const applicationStats = useMemo(() => {
    return {
      all: applications.length,
      applied: applications.filter(
        (item) => String(item.application_status || "applied").toLowerCase() === "applied"
      ).length,
      reviewing: applications.filter(
        (item) => String(item.application_status || "").toLowerCase() === "reviewing"
      ).length,
      shortlisted: applications.filter(
        (item) => String(item.application_status || "").toLowerCase() === "shortlisted"
      ).length,
      interview: applications.filter(
        (item) => String(item.application_status || "").toLowerCase() === "interview"
      ).length,
      hired: applications.filter(
        (item) => String(item.application_status || "").toLowerCase() === "hired"
      ).length,
      rejected: applications.filter(
        (item) => String(item.application_status || "").toLowerCase() === "rejected"
      ).length,
    };
  }, [applications]);

  const jobTone = useMemo(() => getStatusTone(job?.status), [job?.status]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading job details...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!job) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Job not found</Text>
          <Text style={styles.emptyText}>{errorText || "Could not find this job."}</Text>

          <Pressable
            onPress={() => router.replace("/company-stack/jobs")}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Back to Jobs</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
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
          <Text style={styles.heroMini}>JOB DETAIL</Text>
          <Text style={styles.heroTitle}>{job.title || "Untitled Job"}</Text>
          <Text style={styles.heroSub}>
            {company?.name || company?.code || "Company"} • {[job.city, job.country].filter(Boolean).join(", ") || "Location not set"}
          </Text>

          <View style={styles.heroBottomRow}>
            <View
              style={[
                styles.heroStatusPill,
                {
                  backgroundColor: jobTone.bg,
                  borderColor: jobTone.border,
                },
              ]}
            >
              <Text style={[styles.heroStatusPillText, { color: jobTone.text }]}>
                {String(job.status || "draft")}
              </Text>
            </View>

            <Text style={styles.salaryText}>{formatMoneyRange(job)}</Text>
          </View>
        </View>

        <View style={styles.actionCard}>
          <Text style={styles.sectionTitle}>Job Status</Text>

          <View style={styles.actionRow}>
            <FilterChip
              label="Published"
              active={String(job.status || "").toLowerCase() === "published"}
              onPress={() => updateJobStatus("published")}
            />
            <FilterChip
              label="Draft"
              active={String(job.status || "").toLowerCase() === "draft"}
              onPress={() => updateJobStatus("draft")}
            />
            <FilterChip
              label="Closed"
              active={String(job.status || "").toLowerCase() === "closed"}
              onPress={() => updateJobStatus("closed")}
            />
          </View>

          <View style={styles.secondaryActions}>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/jobs/create",
                  params: { jobId: job.id },
                })
              }
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Edit Job</Text>
            </Pressable>

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/jobs/[jobId]",
                  params: { jobId: job.id },
                })
              }
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>Open Public View</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.sectionTitle}>Job Summary</Text>

          <Text style={styles.infoLine}>Category: {job.category || "—"}</Text>
          <Text style={styles.infoLine}>Employment: {job.employment_type || "—"}</Text>
          <Text style={styles.infoLine}>Workplace: {job.workplace_type || "—"}</Text>
          <Text style={styles.infoLine}>Vacancies: {job.vacancies || 0}</Text>
          <Text style={styles.infoLine}>Visibility: {job.visibility || "public"}</Text>
          <Text style={styles.infoLine}>Internal only: {job.internal_only ? "Yes" : "No"}</Text>
          <Text style={styles.infoLine}>Created: {formatDate(job.created_at)}</Text>
          <Text style={styles.infoLine}>Updated: {formatDate(job.updated_at)}</Text>
          <Text style={styles.infoLine}>Expires: {formatDate(job.expires_at)}</Text>
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.sectionTitle}>Description</Text>
          <Text style={styles.longText}>{job.description || "No description yet."}</Text>
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.sectionTitle}>Requirements</Text>
          <Text style={styles.longText}>{job.requirements || "No requirements yet."}</Text>
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.sectionTitle}>Benefits</Text>
          <Text style={styles.longText}>{job.benefits || "No benefits yet."}</Text>
        </View>

        <View style={styles.applicationsHero}>
          <Text style={styles.sectionTitle}>Applications</Text>

          <View style={styles.statsRow}>
            <StatPill label="All" value={applicationStats.all} />
            <StatPill label="Applied" value={applicationStats.applied} />
            <StatPill label="Reviewing" value={applicationStats.reviewing} />
            <StatPill label="Shortlisted" value={applicationStats.shortlisted} />
            <StatPill label="Interview" value={applicationStats.interview} />
            <StatPill label="Hired" value={applicationStats.hired} />
            <StatPill label="Rejected" value={applicationStats.rejected} />
          </View>

          <View style={styles.filtersWrap}>
            <FilterChip label="All" active={filter === "all"} onPress={() => setFilter("all")} />
            <FilterChip
              label="Applied"
              active={filter === "applied"}
              onPress={() => setFilter("applied")}
            />
            <FilterChip
              label="Reviewing"
              active={filter === "reviewing"}
              onPress={() => setFilter("reviewing")}
            />
            <FilterChip
              label="Shortlisted"
              active={filter === "shortlisted"}
              onPress={() => setFilter("shortlisted")}
            />
            <FilterChip
              label="Interview"
              active={filter === "interview"}
              onPress={() => setFilter("interview")}
            />
            <FilterChip
              label="Hired"
              active={filter === "hired"}
              onPress={() => setFilter("hired")}
            />
            <FilterChip
              label="Rejected"
              active={filter === "rejected"}
              onPress={() => setFilter("rejected")}
            />
          </View>
        </View>

        {errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        {filteredApplications.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No applications here</Text>
            <Text style={styles.emptyText}>
              There are no applicants under this filter yet.
            </Text>
          </View>
        ) : (
          <View style={styles.listWrap}>
            {filteredApplications.map((application) => {
              const jobProfile = jobProfilesByUserId[application.applicant_user_id];
              const rootProfile = profilesById[application.applicant_user_id];
              const applicantName =
                jobProfile?.full_name ||
                rootProfile?.full_name ||
                "Applicant";

              const applicantTone = getApplicationTone(application.application_status);

              return (
                <View key={application.id} style={styles.applicationCard}>
                  <View style={styles.applicationTop}>
                    <View style={styles.avatarCircle}>
                      <Text style={styles.avatarLetter}>
                        {String(applicantName).trim().charAt(0).toUpperCase() || "A"}
                      </Text>
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text style={styles.applicantName}>{applicantName}</Text>
                      <Text style={styles.applicantMeta}>
                        {jobProfile?.phone || "No phone"} • {jobProfile?.city || "No city"}
                      </Text>
                      <Text style={styles.applicantMeta}>
                        {jobProfile?.email || "No email"}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.applicationStatusBadge,
                        {
                          backgroundColor: applicantTone.bg,
                          borderColor: applicantTone.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.applicationStatusBadgeText,
                          { color: applicantTone.text },
                        ]}
                      >
                        {String(application.application_status || "applied")}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.applicationInfoBlock}>
                    <Text style={styles.smallInfoLine}>
                      Preferred Job: {jobProfile?.preferred_job_title || "—"}
                    </Text>
                    <Text style={styles.smallInfoLine}>
                      Education: {jobProfile?.highest_education || "—"}
                    </Text>
                    <Text style={styles.smallInfoLine}>
                      Major: {jobProfile?.major || "—"}
                    </Text>
                    <Text style={styles.smallInfoLine}>
                      Experience: {jobProfile?.years_of_experience || 0} years
                    </Text>
                    <Text style={styles.smallInfoLine}>
                      Applied: {formatDate(application.created_at)}
                    </Text>
                  </View>

                  {!!jobProfile?.skills ? (
                    <View style={styles.textBlock}>
                      <Text style={styles.textBlockTitle}>Skills</Text>
                      <Text style={styles.textBlockBody}>{jobProfile.skills}</Text>
                    </View>
                  ) : null}

                  {!!jobProfile?.qualifications ? (
                    <View style={styles.textBlock}>
                      <Text style={styles.textBlockTitle}>Qualifications</Text>
                      <Text style={styles.textBlockBody}>{jobProfile.qualifications}</Text>
                    </View>
                  ) : null}

                  {!!jobProfile?.experience_summary ? (
                    <View style={styles.textBlock}>
                      <Text style={styles.textBlockTitle}>Experience Summary</Text>
                      <Text style={styles.textBlockBody}>{jobProfile.experience_summary}</Text>
                    </View>
                  ) : null}

                  {!!application.cover_note ? (
                    <View style={styles.textBlock}>
                      <Text style={styles.textBlockTitle}>Cover Note</Text>
                      <Text style={styles.textBlockBody}>{application.cover_note}</Text>
                    </View>
                  ) : null}

                  <View style={styles.statusButtonsWrap}>
                    <FilterChip
                      label="Applied"
                      active={String(application.application_status || "applied").toLowerCase() === "applied"}
                      onPress={() => updateApplicationStatus(application.id, "applied")}
                    />
                    <FilterChip
                      label="Reviewing"
                      active={String(application.application_status || "").toLowerCase() === "reviewing"}
                      onPress={() => updateApplicationStatus(application.id, "reviewing")}
                    />
                    <FilterChip
                      label="Shortlisted"
                      active={String(application.application_status || "").toLowerCase() === "shortlisted"}
                      onPress={() => updateApplicationStatus(application.id, "shortlisted")}
                    />
                    <FilterChip
                      label="Interview"
                      active={String(application.application_status || "").toLowerCase() === "interview"}
                      onPress={() => updateApplicationStatus(application.id, "interview")}
                    />
                    <FilterChip
                      label="Hired"
                      active={String(application.application_status || "").toLowerCase() === "hired"}
                      onPress={() => updateApplicationStatus(application.id, "hired")}
                    />
                    <FilterChip
                      label="Rejected"
                      active={String(application.application_status || "").toLowerCase() === "rejected"}
                      onPress={() => updateApplicationStatus(application.id, "rejected")}
                    />
                  </View>

                  <View style={styles.applicationBottomActions}>
                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: "/job-seeker/profile/[userId]",
                          params: { userId: application.applicant_user_id },
                        })
                      }
                      style={styles.secondaryButton}
                    >
                      <Text style={styles.secondaryButtonText}>Open Profile</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        if (application.cv_url) {
                          router.push({
                            pathname: "/company-stack/jobs/cv-viewer",
                            params: { url: application.cv_url },
                          });
                        } else {
                          Alert.alert("No CV", "This applicant has not attached a CV yet.");
                        }
                      }}
                      style={styles.secondaryButton}
                    >
                      <Text style={styles.secondaryButtonText}>Open CV</Text>
                    </Pressable>
                  </View>

                  {savingStatus === application.id ? (
                    <Text style={styles.savingText}>Saving update...</Text>
                  ) : null}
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
    marginBottom: 6,
  },
  heroSub: {
    color: "#23408e",
    lineHeight: 21,
    fontSize: 14,
    fontWeight: "700",
  },
  heroBottomRow: {
    marginTop: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    alignItems: "center",
    justifyContent: "space-between",
  },
  heroStatusPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  heroStatusPillText: {
    fontSize: 12,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  salaryText: {
    color: "#081534",
    fontSize: 14,
    fontWeight: "900",
  },

  actionCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  infoCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  applicationsHero: {
    backgroundColor: "rgba(230,240,255,0.52)",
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
  infoLine: {
    color: "#374151",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 6,
    fontWeight: "600",
  },
  longText: {
    color: "#475569",
    lineHeight: 22,
    fontSize: 14,
    fontWeight: "600",
  },

  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  secondaryActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },

  secondaryButton: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    paddingVertical: 11,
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

  statsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  statPill: {
    minWidth: 74,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
  },
  statLabel: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 2,
    textAlign: "center",
  },

  filtersWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  filterChip: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  filterChipActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  filterChipText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 13,
  },
  filterChipTextActive: {
    color: "#ffffff",
  },

  listWrap: {
    gap: 12,
  },
  applicationCard: {
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 22,
    padding: 14,
  },
  applicationTop: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    marginBottom: 12,
  },
  avatarCircle: {
    width: 52,
    height: 52,
    borderRadius: 999,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarLetter: {
    color: "#23408e",
    fontWeight: "900",
    fontSize: 20,
  },
  applicantName: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 4,
  },
  applicantMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
    marginBottom: 3,
  },
  applicationStatusBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  applicationStatusBadgeText: {
    fontSize: 11,
    fontWeight: "900",
    textTransform: "capitalize",
  },

  applicationInfoBlock: {
    marginBottom: 10,
  },
  smallInfoLine: {
    color: "#475569",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 20,
    marginBottom: 4,
  },

  textBlock: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
  },
  textBlockTitle: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "900",
    marginBottom: 6,
  },
  textBlockBody: {
    color: "#475569",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },

  statusButtonsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 2,
    marginBottom: 12,
  },
  applicationBottomActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  savingText: {
    marginTop: 10,
    color: "#64748b",
    fontSize: 12,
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
  },
  emptyTitle: {
    color: "#111827",
    fontSize: 22,
    fontWeight: "900",
    marginBottom: 8,
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 21,
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 14,
  },

  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },
});