import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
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

type JobPostInsert = {
  company_id: string;
  created_by: string;
  title: string;
  category: string | null;
  employment_type: string | null;
  workplace_type: string | null;
  city: string | null;
  country: string | null;
  salary_min: number | null;
  salary_max: number | null;
  currency: string | null;
  vacancies: number | null;
  description: string | null;
  requirements: string | null;
  benefits: string | null;
  status: string | null;
  visibility: string | null;
  internal_only: boolean;
  expires_at: string | null;
};

function SectionCard({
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

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  keyboardType = "default",
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "email-address" | "numeric" | "phone-pad";
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#94a3b8"
        keyboardType={keyboardType}
        multiline={multiline}
        style={[styles.input, multiline && styles.inputMultiline]}
      />
    </View>
  );
}

function OptionChip({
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
      style={[styles.optionChip, active && styles.optionChipActive]}
    >
      <Text style={[styles.optionChipText, active && styles.optionChipTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function CompanyCreateJobPostScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [member, setMember] = useState<CompanyMemberRow | null>(null);
  const [currentUserId, setCurrentUserId] = useState("");

  const [title, setTitle] = useState("");
  const [department, setDepartment] = useState("");
  const [category, setCategory] = useState("");

  const [jobType, setJobType] = useState("full_time");
  const [workMode, setWorkMode] = useState("onsite");
  const [visibility, setVisibility] = useState("external");
  const [status, setStatus] = useState("published");

  const [country, setCountry] = useState("");
  const [region, setRegion] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");

  const [salaryMin, setSalaryMin] = useState("");
  const [salaryMax, setSalaryMax] = useState("");
  const [salaryCurrency, setSalaryCurrency] = useState("SZL");
  const [salaryPeriod, setSalaryPeriod] = useState("monthly");

  const [positionsCount, setPositionsCount] = useState("1");
  const [experienceLevel, setExperienceLevel] = useState("");
  const [yearsRequired, setYearsRequired] = useState("0");

  const [educationRequired, setEducationRequired] = useState("");
  const [qualifications, setQualifications] = useState("");
  const [skills, setSkills] = useState("");

  const [description, setDescription] = useState("");
  const [responsibilities, setResponsibilities] = useState("");
  const [requirements, setRequirements] = useState("");
  const [benefits, setBenefits] = useState("");

  const [applicationDeadline, setApplicationDeadline] = useState("");
  const [startsAt, setStartsAt] = useState("");

  const [isFeatured, setIsFeatured] = useState(false);
  const [isUrgent, setIsUrgent] = useState(false);

  const [errorText, setErrorText] = useState("");

  const canManageJobs = useMemo(() => {
    const role = String(member?.role || "").toLowerCase();
    return ["founder", "owner", "ceo", "director", "manager", "admin", "hr"].includes(role);
  }, [member?.role]);

  const readiness = useMemo(() => {
    const checks = [
      title.trim(),
      visibility.trim(),
      jobType.trim(),
      workMode.trim(),
      city.trim(),
      country.trim(),
      description.trim(),
      requirements.trim(),
    ];
    const done = checks.filter(Boolean).length;
    return Math.round((done / checks.length) * 100);
  }, [title, visibility, jobType, workMode, city, country, description, requirements]);

  const loadBoot = useCallback(async () => {
    try {
      setErrorText("");

      const companyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);
      if (!companyId) {
        setErrorText("No active company found. Please enter a company first.");
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      const [{ data: companyRow, error: companyError }, { data: memberRow, error: memberError }] =
        await Promise.all([
          supabase
            .from("companies")
            .select("id, name, code")
            .eq("id", companyId)
            .maybeSingle(),
          supabase
            .from("company_members")
            .select("id, company_id, user_id, role, member_status")
            .eq("company_id", companyId)
            .eq("user_id", user.id)
            .maybeSingle(),
        ]);

      if (companyError) throw companyError;
      if (memberError) throw memberError;

      setCompany((companyRow as CompanyRow) || null);
      setMember((memberRow as CompanyMemberRow) || null);
    } catch (error: any) {
      setErrorText(error?.message || "Failed to load company job creator.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadBoot();
  }, [loadBoot]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadBoot();
  }, [loadBoot]);

  const parseNumber = (value: string) => {
    if (!value.trim()) return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  };

  const parseInteger = (value: string, fallback = 0) => {
    const num = parseInt(value || `${fallback}`, 10);
    return Number.isFinite(num) ? num : fallback;
  };

  const toIsoOrNull = (value: string) => {
    const safe = value.trim();
    if (!safe) return null;

    const parsed = new Date(safe);
    if (Number.isNaN(parsed.getTime())) return null;

    return parsed.toISOString();
  };

  const buildDescription = () => {
    const sections: string[] = [];

    if (description.trim()) {
      sections.push(description.trim());
    }

    if (department.trim()) {
      sections.push(`Department: ${department.trim()}`);
    }

    const locationParts = [address.trim(), city.trim(), region.trim(), country.trim()].filter(Boolean);
    if (locationParts.length > 0) {
      sections.push(`Location: ${locationParts.join(", ")}`);
    }

    if (experienceLevel.trim()) {
      sections.push(`Experience Level: ${experienceLevel.trim()}`);
    }

    if (yearsRequired.trim()) {
      sections.push(`Years Required: ${yearsRequired.trim()}`);
    }

    if (educationRequired.trim()) {
      sections.push(`Education Required: ${educationRequired.trim()}`);
    }

    if (salaryPeriod.trim()) {
      sections.push(`Salary Period: ${salaryPeriod.trim()}`);
    }

    if (startsAt.trim()) {
      sections.push(`Start Date: ${startsAt.trim()}`);
    }

    if (isFeatured) {
      sections.push(`Featured: Yes`);
    }

    if (isUrgent) {
      sections.push(`Urgent: Yes`);
    }

    if (responsibilities.trim()) {
      sections.push(`Responsibilities:\n${responsibilities.trim()}`);
    }

    if (qualifications.trim()) {
      sections.push(`Qualifications:\n${qualifications.trim()}`);
    }

    if (skills.trim()) {
      sections.push(`Skills:\n${skills.trim()}`);
    }

    return sections.join("\n\n");
  };

  const buildRequirements = () => {
    const sections: string[] = [];

    if (requirements.trim()) {
      sections.push(requirements.trim());
    }

    if (educationRequired.trim()) {
      sections.push(`Education: ${educationRequired.trim()}`);
    }

    if (experienceLevel.trim()) {
      sections.push(`Experience Level: ${experienceLevel.trim()}`);
    }

    if (yearsRequired.trim()) {
      sections.push(`Years Required: ${yearsRequired.trim()}`);
    }

    if (qualifications.trim()) {
      sections.push(`Qualifications:\n${qualifications.trim()}`);
    }

    if (skills.trim()) {
      sections.push(`Skills:\n${skills.trim()}`);
    }

    return sections.join("\n\n");
  };

  const buildBenefits = () => {
    const sections: string[] = [];

    if (benefits.trim()) {
      sections.push(benefits.trim());
    }

    if (salaryPeriod.trim()) {
      sections.push(`Pay Cycle: ${salaryPeriod.trim()}`);
    }

    return sections.join("\n\n") || null;
  };

  const resetForm = () => {
    setTitle("");
    setDepartment("");
    setCategory("");
    setJobType("full_time");
    setWorkMode("onsite");
    setVisibility("external");
    setStatus("published");
    setCountry("");
    setRegion("");
    setCity("");
    setAddress("");
    setSalaryMin("");
    setSalaryMax("");
    setSalaryCurrency("SZL");
    setSalaryPeriod("monthly");
    setPositionsCount("1");
    setExperienceLevel("");
    setYearsRequired("0");
    setEducationRequired("");
    setQualifications("");
    setSkills("");
    setDescription("");
    setResponsibilities("");
    setRequirements("");
    setBenefits("");
    setApplicationDeadline("");
    setStartsAt("");
    setIsFeatured(false);
    setIsUrgent(false);
  };

  const createJob = async () => {
    try {
      if (!company?.id) {
        Alert.alert("Missing company", "No active company found.");
        return;
      }

      if (!currentUserId) {
        Alert.alert("Missing user", "No logged in user found.");
        return;
      }

      if (!canManageJobs) {
        Alert.alert("Not allowed", "Only company leaders can create job posts.");
        return;
      }

      if (!title.trim()) {
        Alert.alert("Missing title", "Please enter the job title.");
        return;
      }

      if (!description.trim()) {
        Alert.alert("Missing description", "Please enter the job description.");
        return;
      }

      if (!requirements.trim()) {
        Alert.alert("Missing requirements", "Please enter the job requirements.");
        return;
      }

      if (!country.trim() || !city.trim()) {
        Alert.alert("Missing location", "Please enter at least country and city.");
        return;
      }

      setSaving(true);
      setErrorText("");

      const internalOnly = visibility === "internal";

      const payload: JobPostInsert = {
        company_id: company.id,
        created_by: currentUserId,
        title: title.trim(),
        category: category.trim() || null,
        employment_type: jobType,
        workplace_type: workMode,
        city: city.trim() || null,
        country: country.trim() || null,
        salary_min: parseNumber(salaryMin),
        salary_max: parseNumber(salaryMax),
        currency: salaryCurrency.trim() || "SZL",
        vacancies: parseInteger(positionsCount, 1),
        description: buildDescription() || null,
        requirements: buildRequirements() || null,
        benefits: buildBenefits(),
        status: status.trim() || "published",
        visibility: internalOnly ? "internal" : "external",
        internal_only: internalOnly,
        expires_at: toIsoOrNull(applicationDeadline),
      };

      const { data, error } = await supabase
        .from("job_posts")
        .insert(payload)
        .select("id, company_id, title, visibility, internal_only, status")
        .single();

      if (error) throw error;

      Alert.alert(
        "Opening created",
        internalOnly
          ? "Internal opening created successfully."
          : "External opening created successfully.",
        [
          { text: "Stay here", style: "cancel" },
          {
            text: "Open Openings",
            onPress: () => {
              router.replace("/company-stack/jobs");
            },
          },
        ]
      );

      resetForm();

      if (data?.id) {
        router.replace("/company-stack/jobs");
      }
    } catch (error: any) {
      console.error("create opening error:", error);
      setErrorText(error?.message || "Failed to create opening.");
      Alert.alert("Create failed", error?.message || "Could not create opening.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#23408e" />
          <Text style={styles.loadingText}>Loading company job creator...</Text>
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
        keyboardShouldPersistTaps="handled"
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
          <Text style={styles.heroMini}>COMPANY JOBS</Text>
          <Text style={styles.heroTitle}>Create Opening</Text>
          <Text style={styles.heroSub}>
            {company?.name || company?.code || "Your Company"}
          </Text>

          <View style={styles.heroStatsRow}>
            <View style={styles.heroStatPill}>
              <Text style={styles.heroStatValue}>{readiness}%</Text>
              <Text style={styles.heroStatLabel}>Ready</Text>
            </View>

            <View style={styles.heroStatPill}>
              <Text style={styles.heroStatValue}>
                {visibility === "external" ? "External" : "Internal"}
              </Text>
              <Text style={styles.heroStatLabel}>Visibility</Text>
            </View>

            <View style={styles.heroStatPill}>
              <Text style={styles.heroStatValue}>{status}</Text>
              <Text style={styles.heroStatLabel}>Status</Text>
            </View>
          </View>
        </View>

        {!canManageJobs ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Access restricted</Text>
            <Text style={styles.errorText}>
              Only founder, owner, CEO, director, manager, admin, or HR can create openings.
            </Text>
          </View>
        ) : null}

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        <SectionCard title="Opening Identity">
          <Field
            label="Title"
            value={title}
            onChangeText={setTitle}
            placeholder="Teacher, Driver, Sales Assistant..."
          />
          <Field
            label="Department"
            value={department}
            onChangeText={setDepartment}
            placeholder="HR, Sales, Operations..."
          />
          <Field
            label="Category"
            value={category}
            onChangeText={setCategory}
            placeholder="Education, Retail, Transport..."
          />
        </SectionCard>

        <SectionCard title="Opening Type">
          <Text style={styles.groupLabel}>Visibility</Text>
          <View style={styles.chipRow}>
            <OptionChip
              label="External"
              active={visibility === "external"}
              onPress={() => setVisibility("external")}
            />
            <OptionChip
              label="Internal"
              active={visibility === "internal"}
              onPress={() => setVisibility("internal")}
            />
          </View>

          <Text style={styles.groupLabel}>Employment type</Text>
          <View style={styles.chipRow}>
            <OptionChip
              label="Full-time"
              active={jobType === "full_time"}
              onPress={() => setJobType("full_time")}
            />
            <OptionChip
              label="Part-time"
              active={jobType === "part_time"}
              onPress={() => setJobType("part_time")}
            />
            <OptionChip
              label="Contract"
              active={jobType === "contract"}
              onPress={() => setJobType("contract")}
            />
            <OptionChip
              label="Internship"
              active={jobType === "internship"}
              onPress={() => setJobType("internship")}
            />
          </View>

          <Text style={styles.groupLabel}>Workplace type</Text>
          <View style={styles.chipRow}>
            <OptionChip
              label="Onsite"
              active={workMode === "onsite"}
              onPress={() => setWorkMode("onsite")}
            />
            <OptionChip
              label="Hybrid"
              active={workMode === "hybrid"}
              onPress={() => setWorkMode("hybrid")}
            />
            <OptionChip
              label="Remote"
              active={workMode === "remote"}
              onPress={() => setWorkMode("remote")}
            />
          </View>

          <Text style={styles.groupLabel}>Post status</Text>
          <View style={styles.chipRow}>
            <OptionChip
              label="Published"
              active={status === "published"}
              onPress={() => setStatus("published")}
            />
            <OptionChip
              label="Draft"
              active={status === "draft"}
              onPress={() => setStatus("draft")}
            />
            <OptionChip
              label="Closed"
              active={status === "closed"}
              onPress={() => setStatus("closed")}
            />
          </View>
        </SectionCard>

        <SectionCard title="Location">
          <Field
            label="Country"
            value={country}
            onChangeText={setCountry}
            placeholder="Country"
          />
          <Field
            label="Region"
            value={region}
            onChangeText={setRegion}
            placeholder="Region / Province"
          />
          <Field
            label="City"
            value={city}
            onChangeText={setCity}
            placeholder="City"
          />
          <Field
            label="Address"
            value={address}
            onChangeText={setAddress}
            placeholder="Street / area / branch"
            multiline
          />
        </SectionCard>

        <SectionCard title="Salary">
          <Field
            label="Salary minimum"
            value={salaryMin}
            onChangeText={setSalaryMin}
            placeholder="0"
            keyboardType="numeric"
          />
          <Field
            label="Salary maximum"
            value={salaryMax}
            onChangeText={setSalaryMax}
            placeholder="0"
            keyboardType="numeric"
          />
          <Field
            label="Currency"
            value={salaryCurrency}
            onChangeText={setSalaryCurrency}
            placeholder="SZL"
          />

          <Text style={styles.groupLabel}>Salary period</Text>
          <View style={styles.chipRow}>
            <OptionChip
              label="Hourly"
              active={salaryPeriod === "hourly"}
              onPress={() => setSalaryPeriod("hourly")}
            />
            <OptionChip
              label="Daily"
              active={salaryPeriod === "daily"}
              onPress={() => setSalaryPeriod("daily")}
            />
            <OptionChip
              label="Weekly"
              active={salaryPeriod === "weekly"}
              onPress={() => setSalaryPeriod("weekly")}
            />
            <OptionChip
              label="Monthly"
              active={salaryPeriod === "monthly"}
              onPress={() => setSalaryPeriod("monthly")}
            />
            <OptionChip
              label="Yearly"
              active={salaryPeriod === "yearly"}
              onPress={() => setSalaryPeriod("yearly")}
            />
          </View>
        </SectionCard>

        <SectionCard title="Requirements Overview">
          <Field
            label="Positions count"
            value={positionsCount}
            onChangeText={setPositionsCount}
            placeholder="1"
            keyboardType="numeric"
          />
          <Field
            label="Experience level"
            value={experienceLevel}
            onChangeText={setExperienceLevel}
            placeholder="Junior, Mid, Senior..."
          />
          <Field
            label="Years required"
            value={yearsRequired}
            onChangeText={setYearsRequired}
            placeholder="0"
            keyboardType="numeric"
          />
          <Field
            label="Education required"
            value={educationRequired}
            onChangeText={setEducationRequired}
            placeholder="Certificate, Diploma, Degree..."
          />
          <Field
            label="Qualifications"
            value={qualifications}
            onChangeText={setQualifications}
            placeholder="Licenses, certificates, awards..."
            multiline
          />
          <Field
            label="Skills"
            value={skills}
            onChangeText={setSkills}
            placeholder="Excel, driving, teaching, customer care..."
            multiline
          />
        </SectionCard>

        <SectionCard title="Job Content">
          <Field
            label="Description"
            value={description}
            onChangeText={setDescription}
            placeholder="Write a clear job summary"
            multiline
          />
          <Field
            label="Responsibilities"
            value={responsibilities}
            onChangeText={setResponsibilities}
            placeholder="Daily duties and responsibilities"
            multiline
          />
          <Field
            label="Requirements"
            value={requirements}
            onChangeText={setRequirements}
            placeholder="What the applicant must have"
            multiline
          />
          <Field
            label="Benefits"
            value={benefits}
            onChangeText={setBenefits}
            placeholder="Allowances, transport, insurance, housing..."
            multiline
          />
        </SectionCard>

        <SectionCard title="Dates">
          <Field
            label="Application deadline"
            value={applicationDeadline}
            onChangeText={setApplicationDeadline}
            placeholder="2026-05-30 or 2026-05-30 17:00"
          />
          <Field
            label="Start date"
            value={startsAt}
            onChangeText={setStartsAt}
            placeholder="2026-06-15 or 2026-06-15 08:00"
          />
        </SectionCard>

        <SectionCard title="Boost">
          <Text style={styles.groupLabel}>Highlight this post</Text>
          <View style={styles.chipRow}>
            <OptionChip
              label="Featured Off"
              active={!isFeatured}
              onPress={() => setIsFeatured(false)}
            />
            <OptionChip
              label="Featured On"
              active={isFeatured}
              onPress={() => setIsFeatured(true)}
            />
          </View>

          <Text style={styles.groupLabel}>Urgency</Text>
          <View style={styles.chipRow}>
            <OptionChip
              label="Normal"
              active={!isUrgent}
              onPress={() => setIsUrgent(false)}
            />
            <OptionChip
              label="Urgent"
              active={isUrgent}
              onPress={() => setIsUrgent(true)}
            />
          </View>
        </SectionCard>

        <View style={styles.bottomActions}>
          <Pressable
            onPress={createJob}
            disabled={saving || !canManageJobs}
            style={[styles.primaryButton, (saving || !canManageJobs) && styles.buttonDisabled]}
          >
            <Text style={styles.primaryButtonText}>
              {saving ? "Creating..." : "Create Opening"}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => router.replace("/company-stack/jobs")}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Open Openings List</Text>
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
    marginBottom: 12,
  },
  heroStatsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  heroStatPill: {
    minWidth: 88,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  heroStatValue: {
    color: "#081534",
    fontSize: 14,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  heroStatLabel: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    marginTop: 2,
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
    marginBottom: 12,
    gap: 12,
  },
  sectionTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    flex: 1,
  },

  fieldWrap: {
    marginBottom: 12,
  },
  fieldLabel: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 6,
  },
  input: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: "#111827",
    fontSize: 14,
    fontWeight: "600",
  },
  inputMultiline: {
    minHeight: 96,
    textAlignVertical: "top",
  },

  groupLabel: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 8,
    marginTop: 2,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  optionChip: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    borderRadius: 999,
    paddingVertical: 9,
    paddingHorizontal: 14,
  },
  optionChipActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  optionChipText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 12,
    textTransform: "capitalize",
  },
  optionChipTextActive: {
    color: "#ffffff",
  },

  bottomActions: {
    gap: 10,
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
  buttonDisabled: {
    opacity: 0.6,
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