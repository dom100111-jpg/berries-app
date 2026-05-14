import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useFocusEffect } from "expo-router";
import React, { useCallback, useMemo, useState } from "react";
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
import { supabase } from "../../../../src/lib/supabase";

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
  title?: string | null;
  category?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  employment_type?: string | null;
  workplace_type?: string | null;
  visibility?: string | null;
  internal_only?: boolean | null;
  status?: string | null;
  vacancies?: number | null;
  created_at?: string | null;
  expires_at?: string | null;
};

type JobApplicationRow = {
  id: string;
  job_id: string;
  status?: string | null;
  application_status?: string | null;
  created_at?: string | null;
};

type FilterKey = "all" | "active" | "internal" | "external" | "closed";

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

function TopTab({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.topTab}>
      <Text style={[styles.topTabText, active && styles.topTabTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function BottomTab({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.bottomTab}>
      <Text style={[styles.bottomTabText, active && styles.bottomTabTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function formatDate(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString();
}

function getVisibility(job: JobPostRow) {
  if (job.internal_only) return "Internal";
  return String(job.visibility || "External");
}

function getJobStatus(job: JobPostRow) {
  const safe = String(job.status || "").toLowerCase();
  if (!safe) return "draft";
  return safe;
}

function getStatusTone(status?: string | null) {
  const safe = String(status || "").toLowerCase();

  if (safe === "published" || safe === "open") {
    return {
      bg: "#ecfdf5",
      border: "#86efac",
      text: "#166534",
    };
  }

  if (safe === "draft") {
    return {
      bg: "#fffbeb",
      border: "#fcd34d",
      text: "#92400e",
    };
  }

  if (safe === "closed" || safe === "expired") {
    return {
      bg: "#fef2f2",
      border: "#fecaca",
      text: "#b91c1c",
    };
  }

  return {
    bg: "#eef4ff",
    border: "#c9dcff",
    text: "#23408e",
  };
}

export default function CompanyApplicantsIndexScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [member, setMember] = useState<CompanyMemberRow | null>(null);
  const [jobs, setJobs] = useState<JobPostRow[]>([]);
  const [applications, setApplications] = useState<JobApplicationRow[]>([]);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [errorText, setErrorText] = useState("");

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

      const activeCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);
      if (!activeCompanyId) {
        Alert.alert("No company selected", "Please enter a company first.");
        router.replace("/auth/company-entry");
        return;
      }

      const [{ data: companyRow, error: companyError }, { data: memberRow, error: memberError }] =
        await Promise.all([
          supabase
            .from("companies")
            .select("id, name, code")
            .eq("id", activeCompanyId)
            .maybeSingle(),
          supabase
            .from("company_members")
            .select("id, company_id, user_id, role, member_status")
            .eq("company_id", activeCompanyId)
            .eq("user_id", user.id)
            .eq("member_status", "active")
            .maybeSingle(),
        ]);

      if (companyError) throw companyError;
      if (memberError) throw memberError;

      if (!companyRow) {
        throw new Error("Active company not found.");
      }

      if (!memberRow) {
        throw new Error("You are not an active member of this company.");
      }

      setCompany(companyRow as CompanyRow);
      setMember(memberRow as CompanyMemberRow);

      const { data: jobRows, error: jobsError } = await supabase
        .from("job_posts")
        .select(
          "id, company_id, title, category, city, region, country, employment_type, workplace_type, visibility, internal_only, status, vacancies, created_at, expires_at"
        )
        .eq("company_id", activeCompanyId)
        .order("created_at", { ascending: false });

      if (jobsError) throw jobsError;

      const safeJobs = (jobRows as JobPostRow[]) || [];
      setJobs(safeJobs);

      const jobIds = safeJobs.map((item) => item.id);

      if (jobIds.length > 0) {
        const { data: appRows, error: appError } = await supabase
          .from("job_applications")
          .select("id, job_id, status, application_status, created_at")
          .in("job_id", jobIds);

        if (appError) throw appError;

        setApplications((appRows as JobApplicationRow[]) || []);
      } else {
        setApplications([]);
      }
    } catch (error: any) {
      console.error("company applicants index load error:", error);
      setErrorText(error?.message || "Failed to load applicants.");
      setCompany(null);
      setMember(null);
      setJobs([]);
      setApplications([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      loadData();
    }, [loadData])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const canReviewApplicants = useMemo(() => {
    const role = String(member?.role || "").toLowerCase();
    return ["founder", "owner", "ceo", "director", "admin", "manager", "hr"].includes(role);
  }, [member?.role]);

  const applicationsByJobId = useMemo(() => {
    const map: Record<string, JobApplicationRow[]> = {};
    for (const app of applications) {
      if (!map[app.job_id]) map[app.job_id] = [];
      map[app.job_id].push(app);
    }
    return map;
  }, [applications]);

  const counts = useMemo(() => {
    return {
      all: jobs.length,
      active: jobs.filter((job) => {
        const safe = getJobStatus(job);
        return safe === "open" || safe === "published";
      }).length,
      internal: jobs.filter((job) => !!job.internal_only).length,
      external: jobs.filter((job) => !job.internal_only).length,
      closed: jobs.filter((job) => {
        const safe = getJobStatus(job);
        return safe === "closed" || safe === "expired";
      }).length,
    };
  }, [jobs]);

  const filteredJobs = useMemo(() => {
    let list = [...jobs];

    if (filter === "active") {
      list = list.filter((job) => {
        const safe = getJobStatus(job);
        return safe === "open" || safe === "published";
      });
    } else if (filter === "internal") {
      list = list.filter((job) => !!job.internal_only);
    } else if (filter === "external") {
      list = list.filter((job) => !job.internal_only);
    } else if (filter === "closed") {
      list = list.filter((job) => {
        const safe = getJobStatus(job);
        return safe === "closed" || safe === "expired";
      });
    }

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((job) => {
        return (
          String(job.title || "").toLowerCase().includes(q) ||
          String(job.category || "").toLowerCase().includes(q) ||
          String(job.city || "").toLowerCase().includes(q) ||
          String(job.region || "").toLowerCase().includes(q) ||
          String(job.country || "").toLowerCase().includes(q) ||
          String(job.employment_type || "").toLowerCase().includes(q) ||
          String(job.workplace_type || "").toLowerCase().includes(q)
        );
      });
    }

    return list;
  }, [jobs, filter, search]);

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

  if (!canReviewApplicants) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/jobs");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Access restricted</Text>
            <Text style={styles.errorText}>
              Only leadership roles can review applicants.
            </Text>
          </View>
        </View>

        <View style={styles.bottomTabs}>
          <BottomTab label="Openings" onPress={() => router.replace("/company-stack/jobs")} />
          <BottomTab label="Applicants" active onPress={() => {}} />
          <BottomTab label="Drafts" onPress={() => router.replace("/company-stack/jobs")} />
          <BottomTab label="History" onPress={() => router.replace("/company-stack/jobs")} />
          <BottomTab label="Boost" onPress={() => Alert.alert("Boost", "Coming next")} />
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
          <Text style={styles.heroMini}>COMPANY HIRING</Text>
          <Text style={styles.heroTitle}>Applicants</Text>
          <Text style={styles.heroSub}>
            Review job applicant traffic and open the job you want to inspect.
          </Text>

          <View style={styles.statsRow}>
            <StatPill label="All" value={counts.all} />
            <StatPill label="Active" value={counts.active} />
            <StatPill label="Internal" value={counts.internal} />
            <StatPill label="External" value={counts.external} />
            <StatPill label="Closed" value={counts.closed} />
          </View>
        </View>

        <View style={styles.searchCard}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search opening, city, country, type..."
            placeholderTextColor="#94a3b8"
            style={styles.searchInput}
          />

          <View style={styles.topTabsRow}>
            <TopTab label="all" active={filter === "all"} onPress={() => setFilter("all")} />
            <View style={styles.separator} />
            <TopTab label="active" active={filter === "active"} onPress={() => setFilter("active")} />
            <View style={styles.separator} />
            <TopTab label="internal" active={filter === "internal"} onPress={() => setFilter("internal")} />
            <View style={styles.separator} />
            <TopTab label="external" active={filter === "external"} onPress={() => setFilter("external")} />
            <View style={styles.separator} />
            <TopTab label="closed" active={filter === "closed"} onPress={() => setFilter("closed")} />
          </View>
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        {filteredJobs.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No applicant jobs found</Text>
            <Text style={styles.emptyText}>
              There are no jobs matching your current filter.
            </Text>
          </View>
        ) : (
          <View style={styles.listWrap}>
            {filteredJobs.map((job) => {
              const tone = getStatusTone(job.status);
              const jobApps = applicationsByJobId[job.id] || [];

              const activeApplicants = jobApps.filter((app) => {
                const safe = String(app.application_status || app.status || "").toLowerCase();
                return safe !== "rejected" && safe !== "withdrawn";
              }).length;

              const allApplicants = jobApps.length;

              return (
                <Pressable
                  key={job.id}
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/jobs/applicants/[jobId]",
                      params: { jobId: job.id },
                    })
                  }
                  style={styles.jobCard}
                >
                  <View style={styles.jobCardTop}>
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={styles.jobTitle}>
                        {job.title || "Untitled Opening"}
                      </Text>
                      <Text numberOfLines={1} style={styles.jobMeta}>
                        {[job.city, job.country].filter(Boolean).join(", ") || "Location not set"}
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
                        {String(job.status || "draft")}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.jobInfoRow}>
                    <Text style={styles.jobInfoText}>{job.category || "No category"}</Text>
                    <Text style={styles.dot}>•</Text>
                    <Text style={styles.jobInfoText}>{job.employment_type || "Type not set"}</Text>
                    <Text style={styles.dot}>•</Text>
                    <Text style={styles.jobInfoText}>{job.workplace_type || "Workplace not set"}</Text>
                  </View>

                  <View style={styles.bottomMetaRow}>
                    <View style={styles.metaPill}>
                      <Text style={styles.metaPillText}>{allApplicants} total</Text>
                    </View>

                    <View style={styles.metaPill}>
                      <Text style={styles.metaPillText}>{activeApplicants} active</Text>
                    </View>

                    <View style={styles.metaPill}>
                      <Text style={styles.metaPillText}>{job.vacancies || 0} vacancies</Text>
                    </View>

                    {job.internal_only ? (
                      <View style={styles.internalPill}>
                        <Text style={styles.internalPillText}>Internal</Text>
                      </View>
                    ) : (
                      <View style={styles.publicPill}>
                        <Text style={styles.publicPillText}>{getVisibility(job)}</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.jobFooterRow}>
                    <Text style={styles.footerText}>Created {formatDate(job.created_at)}</Text>
                    <Text style={styles.footerText}>Expires {formatDate(job.expires_at)}</Text>
                  </View>

                  <Text style={styles.openHint}>Open Applicants →</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={{ height: 90 }} />
      </ScrollView>

      <View style={styles.bottomTabs}>
        <BottomTab label="Openings" onPress={() => router.replace("/company-stack/jobs")} />
        <BottomTab label="Applicants" active onPress={() => {}} />
        <BottomTab label="Drafts" onPress={() => router.replace("/company-stack/jobs")} />
        <BottomTab label="History" onPress={() => router.replace("/company-stack/jobs")} />
        <BottomTab label="Boost" onPress={() => Alert.alert("Boost", "Coming next")} />
      </View>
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
    marginBottom: 12,
  },

  statsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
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

  searchCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 14,
    marginBottom: 14,
  },
  searchInput: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: "#111827",
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 12,
  },

  topTabsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    rowGap: 8,
  },
  topTab: {
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  topTabText: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "800",
    textTransform: "lowercase",
  },
  topTabTextActive: {
    color: "#23408e",
  },
  separator: {
    width: 2,
    height: 16,
    borderRadius: 999,
    backgroundColor: "#f0a15d",
    marginHorizontal: 10,
  },

  listWrap: {
    gap: 12,
  },
  jobCard: {
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 22,
    padding: 14,
  },
  jobCardTop: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  jobTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 17,
    marginBottom: 4,
  },
  jobMeta: {
    color: "#64748b",
    fontWeight: "700",
    fontSize: 13,
  },
  statusBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 7,
    paddingHorizontal: 11,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "900",
    textTransform: "capitalize",
  },

  jobInfoRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  jobInfoText: {
    color: "#475569",
    fontSize: 13,
    fontWeight: "700",
  },
  dot: {
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: "900",
  },

  bottomMetaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 2,
    marginBottom: 10,
  },
  metaPill: {
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  metaPillText: {
    color: "#23408e",
    fontWeight: "800",
    fontSize: 11,
  },
  internalPill: {
    backgroundColor: "#fff7ed",
    borderWidth: 1,
    borderColor: "#fdba74",
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  internalPillText: {
    color: "#c2410c",
    fontWeight: "800",
    fontSize: 11,
    textTransform: "capitalize",
  },
  publicPill: {
    backgroundColor: "#ecfdf5",
    borderWidth: 1,
    borderColor: "#86efac",
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  publicPillText: {
    color: "#166534",
    fontWeight: "800",
    fontSize: 11,
    textTransform: "capitalize",
  },

  jobFooterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 4,
  },
  footerText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },
  openHint: {
    color: "#081534",
    fontSize: 13,
    fontWeight: "900",
    marginTop: 10,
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
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 8,
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 21,
    fontSize: 14,
    fontWeight: "600",
  },

  bottomTabs: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderTopWidth: 1,
    borderTopColor: "#c9dcff",
    backgroundColor: "#ffffff",
  },
  bottomTab: {
    flex: 1,
    alignItems: "center",
  },
  bottomTabText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#64748b",
  },
  bottomTabTextActive: {
    color: "#081534",
    fontWeight: "900",
  },
});