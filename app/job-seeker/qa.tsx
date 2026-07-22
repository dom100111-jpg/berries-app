import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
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
  city?: string | null;
  region?: string | null;
  country?: string | null;
  preferred_job_title?: string | null;
  profile_photo_path?: string | null;
};

type JobPostRow = {
  id: string;
  title?: string | null;
  company_id?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  location_city?: string | null;
  location_region?: string | null;
  location_country?: string | null;
  visibility?: string | null;
  status?: string | null;
  internal_only?: boolean | null;
  expires_at?: string | null;
  created_at?: string | null;
};

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
};

type QuestionRow = {
  id: string;
  job_id: string;
  asked_by: string;
  question: string;
  details?: string | null;
  status?: "open" | "resolved" | "hidden" | null;
  likes_count?: number | null;
  answers_count?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type AnswerRow = {
  id: string;
  question_id: string;
  answered_by: string;
  answer: string;
  is_company_answer?: boolean | null;
  is_best_answer?: boolean | null;
  likes_count?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProfileMini = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  avatar_url?: string | null;
  bio?: string | null;
  preferred_job_title?: string | null;
  avatar_bucket?: "avatars" | "job-profile-photos" | "job-profile";
};

type PhotoRow = {
  user_id: string;
  image_path?: string | null;
  position?: number | null;
};

type JobProfileMiniRow = {
  id: string;
  user_id: string;
  full_name?: string | null;
  preferred_job_title?: string | null;
  profile_photo_path?: string | null;
};

type FilterMode = "all" | "city" | "country" | "region" | "international";

function formatDate(value?: string | null) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
}

function normalizeText(value?: string | null) {
  return String(value || "").trim().toLowerCase();
}

function getPostCity(post?: JobPostRow | null) {
  return post?.location_city || post?.city || "";
}

function getPostRegion(post?: JobPostRow | null) {
  return post?.location_region || post?.region || "";
}

function getPostCountry(post?: JobPostRow | null) {
  return post?.location_country || post?.country || "";
}

function postIsFeedVisible(post?: JobPostRow | null) {
  if (!post) return false;

  const visibility = normalizeText(post.visibility);
  const status = normalizeText(post.status);
  const internalOnly = !!post.internal_only;

  const visibleStatus = status === "published" || status === "open";
  const visibleVisibility = visibility === "external";

  const notExpired =
    !post.expires_at || new Date(post.expires_at).getTime() > Date.now();

  return visibleStatus && visibleVisibility && !internalOnly && notExpired;
}

function getAvatarUrl(
  path?: string | null,
  bucket: "avatars" | "job-profile-photos" | "job-profile" = "avatars"
) {
  const clean = String(path || "").trim();
  if (!clean) return "";

  if (clean.startsWith("http://") || clean.startsWith("https://")) {
    return clean;
  }

  const normalized = clean.replace(/^\/+/, "");
  const { data } = supabase.storage.from(bucket).getPublicUrl(normalized);
  return data.publicUrl || "";
}

function InlineCountTab({
  label,
  count,
  active,
  isLast,
  onPress,
}: {
  label: string;
  count: number;
  active: boolean;
  isLast?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.inlineTab, !isLast && styles.inlineTabDivider]}
    >
      <Text style={[styles.inlineTabText, active && styles.inlineTabTextActive]}>
        {count} {label}
      </Text>
    </Pressable>
  );
}

function SmallFilterChip({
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

function UserAvatar({
  name,
  avatarUrl,
  avatarBucket = "avatars",
  size = 46,
  textSize = 18,
  rounded = 14,
}: {
  name?: string | null;
  avatarUrl?: string | null;
  avatarBucket?: "avatars" | "job-profile-photos" | "job-profile";
  size?: number;
  textSize?: number;
  rounded?: number;
}) {
  const resolved = getAvatarUrl(avatarUrl, avatarBucket);

  if (resolved) {
    return (
      <Image
        source={{ uri: resolved }}
        style={{
          width: size,
          height: size,
          borderRadius: rounded,
          backgroundColor: "#e8f0ff",
          borderWidth: 1,
          borderColor: "#c9dcff",
        }}
      />
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: rounded,
        backgroundColor: "#e8f0ff",
        borderWidth: 1,
        borderColor: "#c9dcff",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ color: "#23408e", fontWeight: "900", fontSize: textSize }}>
        {String(name || "U").trim().charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

function AvatarStack({
  people,
  onPressPerson,
}: {
  people: ProfileMini[];
  onPressPerson?: (person: ProfileMini) => void;
}) {
  const visible = people.slice(0, 6);

  if (visible.length === 0) return null;

  return (
    <View style={styles.avatarStackWrap}>
      {visible.map((person, index) => {
        const resolved = getAvatarUrl(
          person.avatar_url,
          person.avatar_bucket || "avatars"
        );

        return (
          <Pressable
            key={`${person.id}-${index}`}
            onPress={() => onPressPerson?.(person)}
            style={{ marginLeft: index === 0 ? 0 : -10, zIndex: 20 - index }}
          >
            {resolved ? (
              <Image source={{ uri: resolved }} style={styles.avatarStackImage} />
            ) : (
              <View style={styles.avatarStackItem}>
                <Text style={styles.avatarStackText}>
                  {String(person.full_name || "U").trim().charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}

      {people.length > visible.length ? (
        <View style={[styles.avatarStackItem, { marginLeft: -10 }]}>
          <Text style={styles.avatarStackText}>+{people.length - visible.length}</Text>
        </View>
      ) : null}
    </View>
  );
}

export default function JobSeekerQAScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [jobProfile, setJobProfile] = useState<JobProfileRow | null>(null);

  const [jobPostsById, setJobPostsById] = useState<Record<string, JobPostRow>>({});
  const [companiesById, setCompaniesById] = useState<Record<string, CompanyRow>>(
    {}
  );
  const [questions, setQuestions] = useState<QuestionRow[]>([]);
  const [answers, setAnswers] = useState<AnswerRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileMini>>({});

  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [selectedJobId, setSelectedJobId] = useState("");

  const [errorText, setErrorText] = useState("");
  const [previewProfile, setPreviewProfile] = useState<ProfileMini | null>(null);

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

      const { data: profileData, error: profileError } = await supabase
        .from("job_profiles")
        .select("id, user_id, full_name, city, region, country, preferred_job_title")
        .eq("user_id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;
      setJobProfile((profileData as JobProfileRow | null) || null);

      const { data: postData, error: postError } = await supabase
        .from("job_posts")
        .select(`
          id,
          title,
          company_id,
          city,
          region,
          country,
          location_city,
          location_region,
          location_country,
          visibility,
          status,
          internal_only,
          created_at,
          expires_at
        `)
        .in("status", ["published", "open"])
        .eq("visibility", "external")
        .eq("internal_only", false)
        .order("created_at", { ascending: false });

      if (postError) throw postError;

      const safePosts = ((postData as JobPostRow[]) || []).filter(postIsFeedVisible);

      const postMap: Record<string, JobPostRow> = {};
      for (const row of safePosts) {
        postMap[row.id] = row;
      }

      const { data: questionData, error: questionError } = await supabase
        .from("job_questions")
        .select(
          "id, job_id, asked_by, question, details, status, likes_count, answers_count, created_at, updated_at"
        )
        .neq("status", "hidden")
        .order("created_at", { ascending: false });

      if (questionError) throw questionError;

      const safeQuestions = ((questionData as QuestionRow[]) || []).filter(
        (item) => !!item.job_id
      );

      const allJobIdsNeeded = Array.from(
        new Set([
          ...safePosts.map((item) => item.id),
          ...safeQuestions.map((item) => item.job_id),
        ])
      );

      const missingJobIds = allJobIdsNeeded.filter((id) => !postMap[id]);

      if (missingJobIds.length > 0) {
        const { data: missingPostRows, error: missingPostError } = await supabase
          .from("job_posts")
          .select(`
            id,
            title,
            company_id,
            city,
            region,
            country,
            location_city,
            location_region,
            location_country,
            visibility,
            status,
            internal_only,
            created_at,
            expires_at
          `)
          .in("id", missingJobIds);

        if (missingPostError) throw missingPostError;

        for (const row of ((missingPostRows as JobPostRow[]) || []).filter(
          postIsFeedVisible
        )) {
          postMap[row.id] = row;
        }
      }

      setJobPostsById(postMap);
      setQuestions(safeQuestions);

      const questionIds = safeQuestions.map((item) => item.id);

      let safeAnswers: AnswerRow[] = [];
      if (questionIds.length > 0) {
        const { data: answerData, error: answerError } = await supabase
          .from("job_question_answers")
          .select(
            "id, question_id, answered_by, answer, is_company_answer, is_best_answer, likes_count, created_at, updated_at"
          )
          .in("question_id", questionIds)
          .order("created_at", { ascending: true });

        if (answerError) throw answerError;
        safeAnswers = (answerData as AnswerRow[]) || [];
      }

      setAnswers(safeAnswers);

      const companyIds = Array.from(
        new Set(
          Object.values(postMap)
            .map((item) => item.company_id)
            .filter((value): value is string => !!value)
        )
      );

      if (companyIds.length > 0) {
        const { data: companyData, error: companyError } = await supabase
          .from("companies")
          .select("id, name, code")
          .in("id", companyIds);

        if (companyError) throw companyError;

        const companyMap: Record<string, CompanyRow> = {};
        for (const row of (companyData as CompanyRow[]) || []) {
          companyMap[row.id] = row;
        }
        setCompaniesById(companyMap);
      } else {
        setCompaniesById({});
      }

      const profileIds = Array.from(
        new Set(
          [
            ...safeQuestions.map((item) => item.asked_by),
            ...safeAnswers.map((item) => item.answered_by),
          ].filter(Boolean)
        )
      );

      if (profileIds.length > 0) {
  const { data: profileRows, error: profileRowsError } = await supabase
    .from("profiles")
    .select("id, full_name, avatar_url")
    .in("id", profileIds);

  if (profileRowsError) throw profileRowsError;

  const { data: photoRows, error: photoRowsError } = await supabase
    .from("photos")
    .select("user_id, image_path, position")
    .in("user_id", profileIds)
    .eq("position", 1);

  if (photoRowsError) throw photoRowsError;

  const { data: jobProfileRows, error: jobProfileRowsError } = await supabase
    .from("job_profiles")
    .select("id, user_id, full_name, preferred_job_title, profile_photo_path")
    .in("user_id", profileIds);

  if (jobProfileRowsError) throw jobProfileRowsError;

  const firstPhotoByUserId: Record<string, PhotoRow> = {};
  for (const row of (photoRows as PhotoRow[]) || []) {
    if (!firstPhotoByUserId[row.user_id]) {
      firstPhotoByUserId[row.user_id] = row;
    }
  }

  const jobProfileByUserId: Record<
    string,
    {
      id: string;
      user_id: string;
      full_name?: string | null;
      preferred_job_title?: string | null;
      profile_photo_path?: string | null;
    }
  > = {};

  for (const row of (jobProfileRows as any[]) || []) {
    if (row.user_id) {
      jobProfileByUserId[row.user_id] = row;
    }
  }

  const map: Record<string, ProfileMini> = {};

  for (const row of (profileRows as ProfileMini[]) || []) {
    const firstPhoto = firstPhotoByUserId[row.id];
    const jobProfile = jobProfileByUserId[row.id];

    const finalAvatar =
      firstPhoto?.image_path ||
      jobProfile?.profile_photo_path ||
      row.avatar_url ||
      null;

    let finalBucket: "avatars" | "job-profile-photos" = "avatars";

    if (firstPhoto?.image_path) {
      finalBucket = "job-profile-photos";
    } else if (jobProfile?.profile_photo_path) {
      finalBucket = "job-profile-photos";
    }

    map[row.id] = {
      id: row.id,
      full_name: jobProfile?.full_name || row.full_name || null,
      avatar_url: finalAvatar,
      avatar_bucket: finalBucket,
    };
  }

  for (const row of (jobProfileRows as any[]) || []) {
    if (!map[row.user_id]) {
      map[row.user_id] = {
        id: row.user_id,
        full_name: row.full_name || null,
        avatar_url: row.profile_photo_path || null,
        avatar_bucket: row.profile_photo_path ? "job-profile-photos" : "avatars",
      };
    }
  }

  setProfilesById(map);
} else {
  setProfilesById({});
}

      if (!selectedJobId) {
        const firstVisibleJob = safePosts[0];
        if (firstVisibleJob?.id) {
          setSelectedJobId(firstVisibleJob.id);
        }
      } else if (!postMap[selectedJobId]) {
        const firstVisibleJob = safePosts[0];
        setSelectedJobId(firstVisibleJob?.id || "");
      }
    } catch (error: any) {
      console.error("job seeker qa load error:", error);
      setErrorText(error?.message || "Failed to load Q&A.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedJobId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const visibleJobPosts = useMemo(() => {
    return Object.values(jobPostsById)
      .filter(postIsFeedVisible)
      .sort((a, b) => {
        const aDate = a.created_at ? new Date(a.created_at).getTime() : 0;
        const bDate = b.created_at ? new Date(b.created_at).getTime() : 0;
        return bDate - aDate;
      });
  }, [jobPostsById]);

  const answersByQuestionId = useMemo(() => {
    const map: Record<string, AnswerRow[]> = {};
    for (const item of answers) {
      if (!map[item.question_id]) map[item.question_id] = [];
      map[item.question_id].push(item);
    }
    return map;
  }, [answers]);

  const counts = useMemo(() => {
    const userCity = normalizeText(jobProfile?.city);
    const userCountry = normalizeText(jobProfile?.country);
    const userRegion = normalizeText(jobProfile?.region);

    const cityCount = questions.filter((item) => {
      const post = jobPostsById[item.job_id];
      return !!post && !!userCity && normalizeText(getPostCity(post)) === userCity;
    }).length;

    const countryCount = questions.filter((item) => {
      const post = jobPostsById[item.job_id];
      return !!post && !!userCountry && normalizeText(getPostCountry(post)) === userCountry;
    }).length;

    const regionCount = questions.filter((item) => {
      const post = jobPostsById[item.job_id];
      return !!post && !!userRegion && normalizeText(getPostRegion(post)) === userRegion;
    }).length;

    const internationalCount = questions.filter((item) => {
      const post = jobPostsById[item.job_id];
      if (!post) return false;
      if (!userCountry) return true;
      return normalizeText(getPostCountry(post)) !== userCountry;
    }).length;

    return {
      all: questions.length,
      city: cityCount,
      country: countryCount,
      region: regionCount,
      international: internationalCount,
    };
  }, [questions, jobPostsById, jobProfile?.city, jobProfile?.country, jobProfile?.region]);

  const filteredQuestions = useMemo(() => {
    let result = questions.filter((item) => {
      const post = jobPostsById[item.job_id];
      if (!post) return false;

      if (selectedJobId && item.job_id !== selectedJobId) return false;

      const postCity = normalizeText(getPostCity(post));
      const postCountry = normalizeText(getPostCountry(post));
      const postRegion = normalizeText(getPostRegion(post));

      const userCity = normalizeText(jobProfile?.city);
      const userCountry = normalizeText(jobProfile?.country);
      const userRegion = normalizeText(jobProfile?.region);

      if (filterMode === "city") return !!userCity && postCity === userCity;
      if (filterMode === "country") return !!userCountry && postCountry === userCountry;
      if (filterMode === "region") return !!userRegion && postRegion === userRegion;
      if (filterMode === "international") {
        if (!userCountry) return true;
        return postCountry !== userCountry;
      }

      return true;
    });

    const q = search.trim().toLowerCase();

    if (q) {
      result = result.filter((item) => {
        const post = jobPostsById[item.job_id];
        const company = post?.company_id ? companiesById[post.company_id] : null;

        return (
          String(item.question || "").toLowerCase().includes(q) ||
          String(item.details || "").toLowerCase().includes(q) ||
          String(post?.title || "").toLowerCase().includes(q) ||
          String(getPostCity(post) || "").toLowerCase().includes(q) ||
          String(getPostCountry(post) || "").toLowerCase().includes(q) ||
          String(company?.name || "").toLowerCase().includes(q)
        );
      });
    }

    return result;
  }, [
    questions,
    jobPostsById,
    companiesById,
    filterMode,
    jobProfile?.city,
    jobProfile?.country,
    jobProfile?.region,
    search,
    selectedJobId,
  ]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading Q&A...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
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
          <Text style={styles.heroTitle}>Q&A</Text>

          <View style={styles.inlineTabsWrap}>
            <InlineCountTab
              label="All"
              count={counts.all}
              active={filterMode === "all"}
              onPress={() => setFilterMode("all")}
            />
            <InlineCountTab
              label="City"
              count={counts.city}
              active={filterMode === "city"}
              onPress={() => setFilterMode("city")}
            />
            <InlineCountTab
              label="Country"
              count={counts.country}
              active={filterMode === "country"}
              onPress={() => setFilterMode("country")}
            />
            <InlineCountTab
              label="Region"
              count={counts.region}
              active={filterMode === "region"}
              onPress={() => setFilterMode("region")}
            />
            <InlineCountTab
              label="Intl"
              count={counts.international}
              active={filterMode === "international"}
              onPress={() => setFilterMode("international")}
              isLast
            />
          </View>
        </View>

        <View style={styles.topActionRow}>
          <Pressable
            onPress={() => setSearchOpen((prev) => !prev)}
            style={styles.searchToggleButton}
          >
            <Text style={styles.searchToggleText}>{searchOpen ? "✕" : "⌕"}</Text>
          </Pressable>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.compactJobRow}
            keyboardShouldPersistTaps="handled"
          >
            {visibleJobPosts.map((job) => {
              const active = selectedJobId === job.id;
              return (
                <Pressable
                  key={job.id}
                  onPress={() => setSelectedJobId(job.id)}
                  style={[styles.compactJobChip, active && styles.compactJobChipActive]}
                >
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.compactJobChipText,
                      active && styles.compactJobChipTextActive,
                    ]}
                  >
                    {job.title || "Job"}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {searchOpen ? (
          <View style={styles.sectionCard}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search job, company, question, location..."
              placeholderTextColor="#94a3b8"
              style={styles.searchInput}
            />

            <View style={styles.filterRow}>
              <SmallFilterChip
                label="All"
                active={filterMode === "all"}
                onPress={() => setFilterMode("all")}
              />
              <SmallFilterChip
                label="City"
                active={filterMode === "city"}
                onPress={() => setFilterMode("city")}
              />
              <SmallFilterChip
                label="Country"
                active={filterMode === "country"}
                onPress={() => setFilterMode("country")}
              />
              <SmallFilterChip
                label="Region"
                active={filterMode === "region"}
                onPress={() => setFilterMode("region")}
              />
              <SmallFilterChip
                label="International"
                active={filterMode === "international"}
                onPress={() => setFilterMode("international")}
              />
            </View>
          </View>
        ) : null}

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        {filteredQuestions.length === 0 ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Posts</Text>
            <Text style={styles.emptyText}>No posts found yet.</Text>
          </View>
        ) : (
          <View style={styles.listWrap}>
            {filteredQuestions.map((item) => {
              const job = jobPostsById[item.job_id];
              const company = job?.company_id ? companiesById[job.company_id] : null;
              const asker = profilesById[item.asked_by];
              const askerName = asker?.full_name || "User";
              const itemAnswers = answersByQuestionId[item.id] || [];

              const answererPeople = Array.from(
                new Map(
                  itemAnswers.map((answer) => {
                    const profile = profilesById[answer.answered_by];

                    const merged: ProfileMini = {
                      id: profile?.id || answer.answered_by,
                      user_id: profile?.user_id || answer.answered_by,
                      full_name: profile?.full_name || "User",
                      avatar_url: profile?.avatar_url || null,
                      avatar_bucket: profile?.avatar_bucket || "avatars",
                      bio: profile?.bio || null,
                      preferred_job_title: profile?.preferred_job_title || null,
                    };

                    return [answer.answered_by, merged] as const;
                  })
                ).values()
              );

              return (
                <Pressable
                  key={item.id}
                  onPress={() =>
                    router.push({
                      pathname: "/job-seeker/qa/[questionId]",
                      params: { questionId: item.id },
                    })
                  }
                  style={styles.questionCard}
                >
                  <View style={styles.questionTopRow}>
                    <Pressable
                      onPress={() => {
                        if (asker) setPreviewProfile(asker);
                      }}
                      hitSlop={8}
                    >
                      <UserAvatar
                        name={askerName}
                        avatarUrl={asker?.avatar_url}
                        avatarBucket={asker?.avatar_bucket || "avatars"}
                        size={46}
                        textSize={18}
                        rounded={14}
                      />
                    </Pressable>

                    <View style={{ flex: 1 }}>
                      <View style={styles.questionHeaderRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.questionJobTitle}>{job?.title || "Job"}</Text>
                          <Text style={styles.questionCompany}>
                            {company?.name || company?.code || "Company"}
                          </Text>
                        </View>

                        <View
                          style={[
                            styles.statusPill,
                            String(item.status || "open").toLowerCase() === "resolved"
                              ? styles.statusPillResolved
                              : styles.statusPillOpen,
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusPillText,
                              String(item.status || "open").toLowerCase() === "resolved"
                                ? styles.statusPillTextResolved
                                : styles.statusPillTextOpen,
                            ]}
                          >
                            {String(item.status || "open")}
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.questionText}>{item.question}</Text>

                      {!!item.details ? (
                        <Text numberOfLines={3} style={styles.questionDetails}>
                          {item.details}
                        </Text>
                      ) : null}

                      <View style={styles.peopleRow}>
                        <Text style={styles.questionMeta}>By {askerName}</Text>
                        <Text style={styles.dotText}>•</Text>
                        <Text style={styles.questionMeta}>{itemAnswers.length} answers</Text>
                        <Text style={styles.dotText}>•</Text>
                        <Text style={styles.questionMeta}>{formatDate(item.created_at)}</Text>
                      </View>

                      <View style={styles.answerPreviewRow}>
                        {answererPeople.length > 0 ? (
                          <AvatarStack
                            people={answererPeople}
                            onPressPerson={(person) => setPreviewProfile(person)}
                          />
                        ) : (
                          <View />
                        )}

                        <Pressable
                          onPress={() =>
                            router.push({
                              pathname: "/job-seeker/qa/[questionId]",
                              params: { questionId: item.id },
                            })
                          }
                          style={styles.openButton}
                        >
                          <Text style={styles.openButtonText}>Open</Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        <View style={{ height: 30 }} />
      </ScrollView>

      <Modal
        visible={!!previewProfile}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewProfile(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={styles.modalBackdropTouch} onPress={() => setPreviewProfile(null)} />

          <View style={styles.modalCard}>
            <Pressable onPress={() => setPreviewProfile(null)} style={styles.modalCloseButton}>
              <Text style={styles.modalCloseButtonText}>✕</Text>
            </Pressable>

            <UserAvatar
              name={previewProfile?.full_name}
              avatarUrl={previewProfile?.avatar_url}
              avatarBucket={previewProfile?.avatar_bucket || "avatars"}
              size={120}
              textSize={38}
              rounded={32}
            />

            <Text style={styles.modalName}>
              {previewProfile?.full_name || "Profile"}
            </Text>

            {!!previewProfile?.preferred_job_title ? (
              <Text style={styles.modalRole}>{previewProfile.preferred_job_title}</Text>
            ) : null}

            <View style={styles.modalBioBox}>
              <Text style={styles.modalBioLabel}>Bio</Text>
              <Text style={styles.modalBioText}>
                {previewProfile?.bio?.trim()
                  ? previewProfile.bio
                  : "No bio added yet."}
              </Text>
            </View>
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
  scrollContent: {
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
    marginBottom: 10,
  },

  inlineTabsWrap: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 16,
    overflow: "hidden",
  },
  inlineTab: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  inlineTabDivider: {
    borderRightWidth: 1,
    borderRightColor: "#dbe7ff",
  },
  inlineTabText: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
  },
  inlineTabTextActive: {
    color: "#081534",
  },

  topActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  searchToggleButton: {
    width: 40,
    height: 40,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  searchToggleText: {
    color: "#23408e",
    fontSize: 16,
    fontWeight: "900",
  },

  compactJobRow: {
    gap: 8,
    paddingRight: 8,
  },
  compactJobChip: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 12,
    minWidth: 86,
    maxWidth: 150,
  },
  compactJobChipActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  compactJobChipText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 12,
  },
  compactJobChipTextActive: {
    color: "#ffffff",
  },

  sectionCard: {
    backgroundColor: "rgba(255,255,255,0.92)",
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

  listWrap: {
    gap: 12,
  },
  questionCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 20,
    padding: 14,
  },
  questionTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },

  questionHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    marginBottom: 8,
  },
  questionJobTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 16,
    marginBottom: 2,
  },
  questionCompany: {
    color: "#3556a8",
    fontWeight: "700",
    fontSize: 12,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  statusPillOpen: {
    backgroundColor: "#eef4ff",
    borderColor: "#c9dcff",
  },
  statusPillResolved: {
    backgroundColor: "#ecfdf5",
    borderColor: "#86efac",
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  statusPillTextOpen: {
    color: "#23408e",
  },
  statusPillTextResolved: {
    color: "#166534",
  },

  questionText: {
    color: "#111827",
    fontWeight: "800",
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 6,
  },
  questionDetails: {
    color: "#475569",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
    marginBottom: 8,
  },
  peopleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 6,
  },
  questionMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
  },
  dotText: {
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: "700",
  },

  answerPreviewRow: {
    marginTop: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  avatarStackWrap: {
    flexDirection: "row",
    alignItems: "center",
  },
  avatarStackItem: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarStackImage: {
    width: 30,
    height: 30,
    borderRadius: 999,
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#ffffff",
  },
  avatarStackText: {
    color: "#23408e",
    fontWeight: "900",
    fontSize: 11,
  },

  openButton: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  openButtonText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 12,
  },

  emptyText: {
    color: "#64748b",
    lineHeight: 21,
    fontSize: 13,
    fontWeight: "600",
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

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(8,21,52,0.35)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 18,
  },
  modalBackdropTouch: {
    ...StyleSheet.absoluteFillObject,
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: "rgba(245,249,255,0.98)",
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 20,
    alignItems: "center",
  },
  modalCloseButton: {
    alignSelf: "flex-end",
    width: 34,
    height: 34,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  modalCloseButtonText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
  },
  modalName: {
    marginTop: 14,
    color: "#081534",
    fontSize: 22,
    fontWeight: "900",
    textAlign: "center",
  },
  modalRole: {
    marginTop: 6,
    color: "#3556a8",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  modalBioBox: {
    marginTop: 18,
    width: "100%",
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    padding: 14,
  },
  modalBioLabel: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
    textTransform: "uppercase",
  },
  modalBioText: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 22,
    textAlign: "left",
  },
});
