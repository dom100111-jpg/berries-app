import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

type JobProfileRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  country?: string | null;
  region?: string | null;
  city?: string | null;
  preferred_job_title?: string | null;
  preferred_job_type?: string | null;
  preferred_work_style?: string | null;
  qualifications?: string | null;
  skills?: string | null;
  profile_completed?: boolean | null;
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

  country?: string | null;
  region?: string | null;
  city?: string | null;

  salary_range?: string | null;
  currency?: string | null;
  salary_min?: number | null;
  salary_max?: number | null;

  job_type?: string | null;
  employment_type?: string | null;

  work_style?: string | null;
  workplace_type?: string | null;

  status?: string | null;
  visibility?: string | null;
  internal_only?: boolean | null;
  expires_at?: string | null;
  created_at?: string | null;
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
  salary_range?: string | null;
  job_type?: string | null;
  work_style?: string | null;
  status?: string | null;
  visibility?: string | null;
  internal_only?: boolean | null;
  expires_at?: string | null;
  created_at?: string | null;
};

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
};

type RawJobApplicationRow = {
  id: string;
  job_id: string;
  user_id?: string | null;
  applicant_user_id?: string | null;
  status?: string | null;
};

type JobApplicationRow = {
  id: string;
  job_id: string;
  applicant_user_id: string;
  status?: string | null;
};

type FeedFilter = "all" | "city" | "country" | "region" | "international";

type FeedJob = JobPostRow & {
  company_name: string;
  location_bucket: FeedFilter;
};

function normalize(value?: string | null) {
  return String(value || "").trim().toLowerCase();
}

function matchesText(haystack: string, needle: string) {
  return haystack.toLowerCase().includes(needle.toLowerCase());
}

function SectionChip({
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

function SmallStat({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <View style={styles.smallStat}>
      <Text style={styles.smallStatValue}>{value}</Text>
      <Text style={styles.smallStatLabel}>{label}</Text>
    </View>
  );
}

function normalizeJob(row: RawJobPostRow): JobPostRow {
  const salaryRange =
    row.salary_range ||
    (() => {
      const currency = row.currency || "SZL";
      const min = Number(row.salary_min || 0);
      const max = Number(row.salary_max || 0);

      if (min > 0 && max > 0) return `${currency} ${min.toFixed(0)} - ${max.toFixed(0)}`;
      if (min > 0) return `${currency} ${min.toFixed(0)}+`;
      if (max > 0) return `${currency} up to ${max.toFixed(0)}`;
      return null;
    })();

  return {
    id: row.id,
    company_id: row.company_id,
    title: row.title || null,
    description: row.description || null,
    requirements: row.requirements || null,
    location_country: row.location_country || row.country || null,
    location_region: row.location_region || row.region || null,
    location_city: row.location_city || row.city || null,
    salary_range: salaryRange,
    job_type: row.job_type || row.employment_type || null,
    work_style: row.work_style || row.workplace_type || null,
    status: row.status || null,
    visibility: row.visibility || null,
    internal_only: row.internal_only ?? null,
    expires_at: row.expires_at || null,
    created_at: row.created_at || null,
  };
}

function normalizeApplication(row: RawJobApplicationRow): JobApplicationRow | null {
  const applicantUserId = row.applicant_user_id || row.user_id || "";
  if (!row.id || !row.job_id || !applicantUserId) return null;

  return {
    id: row.id,
    job_id: row.job_id,
    applicant_user_id: applicantUserId,
    status: row.status || null,
  };
}

export default function JobSeekerFeedScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [profile, setProfile] = useState<JobProfileRow | null>(null);
  const [jobs, setJobs] = useState<JobPostRow[]>([]);
  const [companiesById, setCompaniesById] = useState<Record<string, CompanyRow>>({});
  const [applications, setApplications] = useState<JobApplicationRow[]>([]);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FeedFilter>("all");

  const loadFeed = useCallback(async () => {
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
          "id, user_id, full_name, country, region, city, preferred_job_title, preferred_job_type, preferred_work_style, qualifications, skills, profile_completed"
        )
        .eq("user_id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      if (!profileRow) {
        router.replace("/job-seeker/profile-create");
        return;
      }

      const safeProfile = profileRow as JobProfileRow;
      setProfile(safeProfile);

      const [{ data: jobRows, error: jobsError }, { data: applicationRows, error: applicationError }] =
        await Promise.all([
          supabase
            .from("job_posts")
            .select(
              `
              id,
              company_id,
              title,
              description,
              requirements,
              location_country,
              location_region,
              location_city,
              country,
              region,
              city,
              salary_range,
              currency,
              salary_min,
              salary_max,
              job_type,
              employment_type,
              work_style,
              workplace_type,
              status,
              visibility,
              internal_only,
              expires_at,
              created_at
            `
            )
            .eq("status", "published")
            .eq("visibility", "external")
            .eq("internal_only", false)
            .order("created_at", { ascending: false }),

          supabase
            .from("job_applications")
            .select("id, job_id, user_id, applicant_user_id, status")
            .or(`user_id.eq.${user.id},applicant_user_id.eq.${user.id}`),
        ]);

      if (jobsError) throw jobsError;
      if (applicationError) throw applicationError;

      const nowMs = Date.now();

      const safeJobs = ((jobRows as RawJobPostRow[]) ?? [])
        .map(normalizeJob)
        .filter((job) => {
          const notExpired =
            !job.expires_at || new Date(job.expires_at).getTime() > nowMs;
          return notExpired;
        });

      const safeApplications = ((applicationRows as RawJobApplicationRow[]) ?? [])
        .map(normalizeApplication)
        .filter((item): item is JobApplicationRow => !!item);

      setApplications(safeApplications);

      const appliedJobIds = new Set(safeApplications.map((row) => row.job_id));
      const visibleJobs = safeJobs.filter((job) => !appliedJobIds.has(job.id));

      setJobs(visibleJobs);

      const companyIds = Array.from(
        new Set(visibleJobs.map((job) => job.company_id).filter(Boolean))
      );

      if (companyIds.length > 0) {
        const { data: companyRows, error: companyError } = await supabase
          .from("companies")
          .select("id, name, code")
          .in("id", companyIds);

        if (companyError) throw companyError;

        const map: Record<string, CompanyRow> = {};
        for (const row of (companyRows as CompanyRow[]) ?? []) {
          map[row.id] = row;
        }
        setCompaniesById(map);
      } else {
        setCompaniesById({});
      }
    } catch (error: any) {
      console.error("job seeker feed error:", error);
      setErrorText(error?.message || "Failed to load job feed.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadFeed();
  }, [loadFeed]);

  const allMappedJobs = useMemo<FeedJob[]>(() => {
    const userCity = normalize(profile?.city);
    const userCountry = normalize(profile?.country);
    const userRegion = normalize(profile?.region);

    return jobs.map((job) => {
      const city = normalize(job.location_city);
      const country = normalize(job.location_country);
      const region = normalize(job.location_region);

      let locationBucket: FeedFilter = "international";

      if (userCity && city && city === userCity) {
        locationBucket = "city";
      } else if (userCountry && country && country === userCountry) {
        locationBucket = "country";
      } else if (userRegion && region && region === userRegion) {
        locationBucket = "region";
      } else {
        locationBucket = "international";
      }

      return {
        ...job,
        company_name:
          companiesById[job.company_id]?.name ||
          companiesById[job.company_id]?.code ||
          "Company",
        location_bucket: locationBucket,
      };
    });
  }, [jobs, companiesById, profile?.city, profile?.country, profile?.region]);

  const feedJobs = useMemo<FeedJob[]>(() => {
    const q = search.trim().toLowerCase();

    const searched = !q
      ? allMappedJobs
      : allMappedJobs.filter((job) => {
          const bigText = [
            job.title,
            job.description,
            job.requirements,
            job.location_city,
            job.location_country,
            job.location_region,
            job.salary_range,
            job.job_type,
            job.work_style,
            job.company_name,
          ]
            .filter(Boolean)
            .join(" ");

          return matchesText(bigText, q);
        });

    const filtered =
      filter === "all"
        ? searched
        : searched.filter((job) => job.location_bucket === filter);

    const orderRank: Record<FeedFilter, number> = {
      city: 0,
      country: 1,
      region: 2,
      international: 3,
      all: 4,
    };

    return filtered.sort((a, b) => {
      const byLocation = orderRank[a.location_bucket] - orderRank[b.location_bucket];
      if (byLocation !== 0) return byLocation;

      const aDate = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bDate = b.created_at ? new Date(b.created_at).getTime() : 0;
      return bDate - aDate;
    });
  }, [allMappedJobs, search, filter]);

  const counts = useMemo(() => {
    return {
      all: allMappedJobs.length,
      city: allMappedJobs.filter((job) => job.location_bucket === "city").length,
      country: allMappedJobs.filter((job) => job.location_bucket === "country").length,
      region: allMappedJobs.filter((job) => job.location_bucket === "region").length,
      international: allMappedJobs.filter((job) => job.location_bucket === "international").length,
      applied: applications.length,
    };
  }, [allMappedJobs, applications.length]);

  const getBucketLabel = (bucket: FeedFilter) => {
    switch (bucket) {
      case "city":
        return "Nearby";
      case "country":
        return "Country";
      case "region":
        return "Region";
      case "international":
        return "International";
      default:
        return "All";
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading jobs...</Text>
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
            else router.replace("/job-seeker");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>JOB SEEKER</Text>
          <Text style={styles.heroTitle}>Job Feed</Text>
          <Text style={styles.heroSub}>
            Berries is showing jobs starting from your nearest location first.
          </Text>

          <View style={styles.smallStatsRow}>
            <SmallStat label="Nearby" value={counts.city} />
            <SmallStat label="Country" value={counts.country} />
            <SmallStat label="Region" value={counts.region} />
            <SmallStat label="Intl" value={counts.international} />
            <SmallStat label="Applied" value={counts.applied} />
          </View>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Search Jobs</Text>

          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search title, company, location, skills..."
            placeholderTextColor="#94a3b8"
            style={styles.searchInput}
          />

          <View style={styles.filterRow}>
            <SectionChip label="All" active={filter === "all"} onPress={() => setFilter("all")} />
            <SectionChip label="City" active={filter === "city"} onPress={() => setFilter("city")} />
            <SectionChip
              label="Country"
              active={filter === "country"}
              onPress={() => setFilter("country")}
            />
            <SectionChip
              label="Region"
              active={filter === "region"}
              onPress={() => setFilter("region")}
            />
            <SectionChip
              label="International"
              active={filter === "international"}
              onPress={() => setFilter("international")}
            />
          </View>
        </View>

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Your Profile Filters</Text>
          <Text style={styles.infoLine}>City: {profile?.city || "—"}</Text>
          <Text style={styles.infoLine}>Country: {profile?.country || "—"}</Text>
          <Text style={styles.infoLine}>Region: {profile?.region || "—"}</Text>
          <Text style={styles.infoLine}>
            Preferred Job: {profile?.preferred_job_title || "—"}
          </Text>
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        {feedJobs.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No jobs found</Text>
            <Text style={styles.emptyText}>
              There are no matching jobs right now, or you may already have applied to the available ones.
            </Text>
          </View>
        ) : (
          <View style={styles.jobListWrap}>
            {feedJobs.map((job) => {
              return (
                <Pressable
                  key={job.id}
                  onPress={() =>
                    router.push({
                      pathname: "/job-seeker/job/[jobId]",
                      params: { jobId: job.id },
                    })
                  }
                  style={styles.jobCard}
                >
                  <View style={styles.jobCardTop}>
                    <View style={styles.jobIconWrap}>
                      <Text style={styles.jobIconText}>
                        {String(job.title || "J").trim().charAt(0).toUpperCase() || "J"}
                      </Text>
                    </View>

                    <View style={{ flex: 1 }}>
                      <View style={styles.jobTitleRow}>
                        <Text numberOfLines={1} style={styles.jobTitle}>
                          {job.title || "Untitled Job"}
                        </Text>

                        <View style={styles.bucketBadge}>
                          <Text style={styles.bucketBadgeText}>
                            {getBucketLabel(job.location_bucket)}
                          </Text>
                        </View>
                      </View>

                      <Text numberOfLines={1} style={styles.companyText}>
                        {job.company_name}
                      </Text>

                      <Text style={styles.metaText}>
                        {job.location_city || "—"}
                        {job.location_city && job.location_country ? ", " : ""}
                        {job.location_country || ""}
                      </Text>

                      <Text style={styles.metaText}>
                        {job.job_type || "Job"} · {job.work_style || "Work"}
                      </Text>

                      {!!job.salary_range ? (
                        <Text style={styles.salaryText}>{job.salary_range}</Text>
                      ) : null}
                    </View>
                  </View>

                  {!!job.description ? (
                    <Text numberOfLines={3} style={styles.descriptionText}>
                      {job.description}
                    </Text>
                  ) : null}

                  <View style={styles.openRow}>
                    <Text style={styles.openText}>Open Job →</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={styles.bottomActions}>
          <Pressable
            onPress={() => router.push("/job-seeker/profile-create")}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Edit Job Profile</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push("/job-seeker/my-applications")}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>My Applications</Text>
          </Pressable>
        </View>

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
  smallStatsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  smallStat: {
    minWidth: 72,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  smallStatValue: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 1,
  },
  smallStatLabel: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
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
  infoLine: {
    color: "#374151",
    fontSize: 14,
    lineHeight: 22,
    marginBottom: 6,
    fontWeight: "600",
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
  jobListWrap: {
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
    gap: 12,
    alignItems: "flex-start",
  },
  jobIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  jobIconText: {
    color: "#23408e",
    fontWeight: "900",
    fontSize: 20,
  },
  jobTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 4,
  },
  jobTitle: {
    flex: 1,
    color: "#111827",
    fontWeight: "900",
    fontSize: 16,
  },
  bucketBadge: {
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  bucketBadgeText: {
    color: "#23408e",
    fontWeight: "800",
    fontSize: 11,
  },
  companyText: {
    color: "#23408e",
    fontWeight: "800",
    fontSize: 13,
    marginBottom: 4,
  },
  metaText: {
    color: "#475569",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
  },
  salaryText: {
    color: "#081534",
    fontSize: 13,
    fontWeight: "900",
    marginTop: 6,
  },
  descriptionText: {
    color: "#64748b",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
    marginTop: 10,
  },
  openRow: {
    marginTop: 12,
  },
  openText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 13,
  },
  bottomActions: {
    gap: 10,
    marginTop: 4,
  },
  primaryButton: {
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
    fontSize: 16,
  },
  secondaryButton: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  secondaryButtonText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 16,
  },
});