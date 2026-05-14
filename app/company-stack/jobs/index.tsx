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
  status?: string | null;
  application_status?: string | null;
};

type FilterKey =
  | "all"
  | "external"
  | "internal"
  | "draft"
  | "published"
  | "closed";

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
  active = false,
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

function formatMoneyRange(job: JobPostRow) {
  const currency = job.currency || "SZL";
  const min = Number(job.salary_min || 0);
  const max = Number(job.salary_max || 0);

  if (min > 0 && max > 0) {
    return `${currency} ${min.toFixed(0)} - ${max.toFixed(0)}`;
  }

  if (min > 0) {
    return `${currency} ${min.toFixed(0)}+`;
  }

  if (max > 0) {
    return `${currency} up to ${max.toFixed(0)}`;
  }

  return "Salary not set";
}

function formatDate(date?: string | null) {
  if (!date) return "—";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString();
}

function statusTone(status?: string | null) {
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

function getVisibilityLabel(job: JobPostRow) {
  if (job.internal_only) return "Internal";
  return String(job.visibility || "external")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

export default function CompanyJobsIndexScreen() {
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
          "id, company_id, created_by, title, category, employment_type, workplace_type, city, region, country, salary_min, salary_max, currency, vacancies, description, requirements, benefits, status, visibility, internal_only, expires_at, created_at, updated_at"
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
          .select("id, job_id, status, application_status")
          .in("job_id", jobIds);

        if (appError) throw appError;

        setApplications((appRows as JobApplicationRow[]) || []);
      } else {
        setApplications([]);
      }
    } catch (error: any) {
      console.error("company openings load error:", error);
      setErrorText(error?.message || "Failed to load openings.");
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

  const applicationsByJobId = useMemo(() => {
    const map: Record<string, JobApplicationRow[]> = {};
    for (const app of applications) {
      if (!map[app.job_id]) map[app.job_id] = [];
      map[app.job_id].push(app);
    }
    return map;
  }, [applications]);

  const filteredJobs = useMemo(() => {
    let result = [...jobs];

    if (filter === "published") {
      result = result.filter((job) => {
        const safe = String(job.status || "").toLowerCase();
        return safe === "published" || safe === "open";
      });
    } else if (filter === "draft") {
      result = result.filter((job) => String(job.status || "").toLowerCase() === "draft");
    } else if (filter === "closed") {
      result = result.filter((job) => {
        const safe = String(job.status || "").toLowerCase();
        return safe === "closed" || safe === "expired";
      });
    } else if (filter === "internal") {
      result = result.filter((job) => !!job.internal_only);
    } else if (filter === "external") {
      result = result.filter((job) => !job.internal_only);
    }

    const q = search.trim().toLowerCase();
    if (q) {
      result = result.filter((job) => {
        return (
          String(job.title || "").toLowerCase().includes(q) ||
          String(job.category || "").toLowerCase().includes(q) ||
          String(job.city || "").toLowerCase().includes(q) ||
          String(job.region || "").toLowerCase().includes(q) ||
          String(job.country || "").toLowerCase().includes(q) ||
          String(job.employment_type || "").toLowerCase().includes(q) ||
          String(job.workplace_type || "").toLowerCase().includes(q) ||
          String(job.status || "").toLowerCase().includes(q)
        );
      });
    }

    return result;
  }, [jobs, filter, search]);

  const canCreate = useMemo(() => {
    const role = String(member?.role || "").toLowerCase();
    return ["founder", "owner", "ceo", "director", "admin", "manager", "hr"].includes(role);
  }, [member?.role]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading openings...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.pageWrap}>
        <ScrollView
          contentContainerStyle={styles.container}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.headerRow}>
            <Text style={styles.pageTitle}>Openings</Text>

            {canCreate ? (
              <Pressable
                onPress={() => router.push("/company-stack/jobs/create")}
                style={styles.newButton}
              >
                <Text style={styles.newButtonText}>+ New</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.searchCard}>
            <View style={styles.searchIconWrap}>
              <Text style={styles.searchIcon}>⌕</Text>
            </View>

            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search opening, city, country, type..."
              placeholderTextColor="#94a3b8"
              style={styles.searchInput}
            />

            <View style={styles.filterRow}>
              <TopTab label="all" active={filter === "all"} onPress={() => setFilter("all")} />
              <View style={styles.separator} />
              <TopTab
                label="external"
                active={filter === "external"}
                onPress={() => setFilter("external")}
              />
              <View style={styles.separator} />
              <TopTab
                label="internal"
                active={filter === "internal"}
                onPress={() => setFilter("internal")}
              />
              <View style={styles.separator} />
              <TopTab
                label="draft"
                active={filter === "draft"}
                onPress={() => setFilter("draft")}
              />
              <View style={styles.separator} />
              <TopTab
                label="published"
                active={filter === "published"}
                onPress={() => setFilter("published")}
              />
              <View style={styles.separator} />
              <TopTab
                label="closed"
                active={filter === "closed"}
                onPress={() => setFilter("closed")}
              />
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
              <Text style={styles.emptyTitle}>No openings found</Text>
              <Text style={styles.emptyText}>
                {jobs.length === 0
                  ? "This company has not posted any openings yet."
                  : "No openings match your current search or filter."}
              </Text>

              {canCreate ? (
                <Pressable
                  onPress={() => router.push("/company-stack/jobs/create")}
                  style={styles.primaryButton}
                >
                  <Text style={styles.primaryButtonText}>Create First Opening</Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={styles.listWrap}>
              {filteredJobs.map((job) => {
                const tone = statusTone(job.status);
                const jobApplications = applicationsByJobId[job.id] || [];

                const activeApplications = jobApplications.filter((item) => {
                  const safe = String(item.application_status || item.status || "").toLowerCase();
                  return safe !== "rejected" && safe !== "withdrawn";
                }).length;

                return (
                  <Pressable
                    key={job.id}
                    onPress={() =>
                      router.push({
                        pathname: "/company-stack/jobs/[jobId]",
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
                      <Text style={styles.jobInfoText}>
                        {job.employment_type || "Type not set"}
                      </Text>
                      <Text style={styles.dot}>•</Text>
                      <Text style={styles.jobInfoText}>
                        {job.workplace_type || "Workplace not set"}
                      </Text>
                    </View>

                    <View style={styles.jobInfoRow}>
                      <Text style={styles.salaryText}>{formatMoneyRange(job)}</Text>
                    </View>

                    <View style={styles.bottomMetaRow}>
                      <View style={styles.metaPill}>
                        <Text style={styles.metaPillText}>{activeApplications} applicants</Text>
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
                          <Text style={styles.publicPillText}>{getVisibilityLabel(job)}</Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.jobFooterRow}>
                      <Text style={styles.footerText}>Created {formatDate(job.created_at)}</Text>
                      <Text style={styles.footerText}>Expires {formatDate(job.expires_at)}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          <View style={{ height: 18 }} />
        </ScrollView>

        <View style={styles.bottomTabs}>
          <BottomTab label="Openings" active onPress={() => router.replace("/company-stack/jobs")} />
          <BottomTab
            label="Applicants"
            onPress={() => router.push("/company-stack/jobs/applicants")}
          />
          <BottomTab label="Drafts" onPress={() => setFilter("draft")} />
          <BottomTab label="History" onPress={() => setFilter("closed")} />
          <BottomTab label="Boost" onPress={() => Alert.alert("Boost", "Coming next")} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  pageWrap: {
    flex: 1,
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 16,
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

  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 14,
  },
  pageTitle: {
    color: "#081534",
    fontSize: 30,
    fontWeight: "900",
    flex: 1,
  },
  newButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  newButtonText: {
    color: "#ffffff",
    fontWeight: "900",
    fontSize: 13,
  },

  searchCard: {
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 14,
    marginBottom: 14,
  },
  searchIconWrap: {
    marginBottom: 8,
  },
  searchIcon: {
    fontSize: 18,
    color: "#23408e",
    fontWeight: "900",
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

  filterRow: {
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
    fontSize: 14,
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
  salaryText: {
    color: "#23408e",
    fontSize: 14,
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
    marginBottom: 14,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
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