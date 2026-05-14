import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import * as Print from "expo-print";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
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
  created_at?: string | null;
  updated_at?: string | null;
};

type CvTemplateKey = "classic" | "modern" | "compact";

type CvTemplate = {
  key: CvTemplateKey;
  label: string;
  subtitle: string;
};

const CV_TEMPLATES: CvTemplate[] = [
  {
    key: "classic",
    label: "Classic CV",
    subtitle: "Professional and clean",
  },
  {
    key: "modern",
    label: "Modern CV",
    subtitle: "Bold profile-first layout",
  },
  {
    key: "compact",
    label: "Compact CV",
    subtitle: "Short and efficient",
  },
];

const CV_BUCKET = "job-cvs";
const DOC_BUCKET = "job-seeker-documents";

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

function TemplateCard({
  item,
  active,
  onPress,
}: {
  item: CvTemplate;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.templateCard, active && styles.templateCardActive]}
    >
      <Text style={[styles.templateTitle, active && styles.templateTitleActive]}>
        {item.label}
      </Text>
      <Text
        style={[
          styles.templateSubtitle,
          active && styles.templateSubtitleActive,
        ]}
      >
        {item.subtitle}
      </Text>
    </Pressable>
  );
}

function Line({
  label,
  value,
}: {
  label: string;
  value?: string | number | null;
}) {
  if (value === null || value === undefined || String(value).trim() === "") return null;

  return (
    <View style={styles.previewLine}>
      <Text style={styles.previewLabel}>{label}</Text>
      <Text style={styles.previewValue}>{String(value)}</Text>
    </View>
  );
}

function splitList(value?: string | null) {
  if (!value) return [];
  return String(value)
    .split(/[\n,•]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function escapeHtml(value?: string | number | null) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildCvText(params: {
  template: CvTemplateKey;
  summary: string;
  profile: JobProfileRow;
}) {
  const { template, summary, profile } = params;

  const location = [profile.city, profile.region, profile.country]
    .filter(Boolean)
    .join(", ");

  const qualifications = splitList(profile.qualifications);
  const skills = splitList(profile.skills);

  const header =
    template === "modern"
      ? `${profile.full_name || "Applicant"}\n${profile.preferred_job_title || "Professional Profile"}`
      : template === "compact"
      ? `${profile.full_name || "Applicant"} | ${profile.preferred_job_title || "Job Seeker"}`
      : `${profile.full_name || "Applicant"}\nCurriculum Vitae`;

  const contact = [profile.phone || "", profile.email || "", location || ""]
    .filter(Boolean)
    .join(" | ");

  const lines: string[] = [];

  lines.push(header);
  lines.push(contact);
  lines.push("");
  lines.push("PROFESSIONAL SUMMARY");
  lines.push(summary || profile.experience_summary || "No summary added.");
  lines.push("");

  lines.push("JOB PREFERENCES");
  if (profile.preferred_job_title) lines.push(`Preferred role: ${profile.preferred_job_title}`);
  if (profile.preferred_job_type) lines.push(`Job type: ${profile.preferred_job_type}`);
  if (profile.preferred_work_style) lines.push(`Work style: ${profile.preferred_work_style}`);
  lines.push("");

  lines.push("EDUCATION");
  if (profile.highest_education) lines.push(`Level: ${profile.highest_education}`);
  if (profile.school_name) lines.push(`Institution: ${profile.school_name}`);
  if (profile.major) lines.push(`Major: ${profile.major}`);
  lines.push("");

  lines.push("EXPERIENCE");
  if (profile.years_of_experience !== null && profile.years_of_experience !== undefined) {
    lines.push(`Years of experience: ${profile.years_of_experience}`);
  }
  if (profile.experience_summary) {
    lines.push(profile.experience_summary);
  }
  lines.push("");

  lines.push("QUALIFICATIONS");
  if (qualifications.length > 0) {
    qualifications.forEach((item) => lines.push(`• ${item}`));
  } else {
    lines.push("• Not added yet");
  }
  lines.push("");

  lines.push("SKILLS");
  if (skills.length > 0) {
    skills.forEach((item) => lines.push(`• ${item}`));
  } else {
    lines.push("• Not added yet");
  }

  return lines.join("\n");
}

function buildCvHtml(params: {
  title: string;
  template: CvTemplateKey;
  summary: string;
  profile: JobProfileRow;
}) {
  const { title, template, summary, profile } = params;

  const fullName = profile.full_name || "Applicant";
  const role = profile.preferred_job_title || "Professional Profile";
  const location = [profile.city, profile.region, profile.country].filter(Boolean).join(", ");
  const contactLine = [profile.phone, profile.email, location].filter(Boolean).join(" • ");

  const qualifications = splitList(profile.qualifications);
  const skills = splitList(profile.skills);

  const accent =
    template === "classic"
      ? "#1e3a8a"
      : template === "compact"
      ? "#0f172a"
      : "#3556a8";

  const summaryText = summary || profile.experience_summary || "No summary added.";

  const qualificationsHtml =
    qualifications.length > 0
      ? qualifications.map((item) => `<li>${escapeHtml(item)}</li>`).join("")
      : "<li>Not added yet</li>";

  const skillsHtml =
    skills.length > 0
      ? skills.map((item) => `<li>${escapeHtml(item)}</li>`).join("")
      : "<li>Not added yet</li>";

  return `
  <html>
    <head>
      <meta charset="utf-8" />
      <style>
        body {
          font-family: Arial, sans-serif;
          color: #111827;
          padding: 28px;
          font-size: 12px;
          line-height: 1.5;
        }
        .header {
          border-bottom: 2px solid ${accent};
          padding-bottom: 12px;
          margin-bottom: 18px;
        }
        .title {
          font-size: 26px;
          font-weight: 700;
          color: ${accent};
          margin-bottom: 4px;
        }
        .subtitle {
          font-size: 15px;
          font-weight: 600;
          margin-bottom: 8px;
        }
        .contact {
          color: #374151;
          font-size: 12px;
        }
        .section {
          margin-top: 16px;
        }
        .section h2 {
          font-size: 14px;
          color: ${accent};
          border-bottom: 1px solid #dbeafe;
          padding-bottom: 6px;
          margin-bottom: 8px;
        }
        .block {
          margin-bottom: 8px;
        }
        ul {
          margin: 0;
          padding-left: 18px;
        }
        .meta-row {
          margin-bottom: 5px;
        }
        .cv-title {
          font-size: 12px;
          color: #6b7280;
          margin-bottom: 10px;
          text-transform: uppercase;
          letter-spacing: 1px;
        }
      </style>
    </head>
    <body>
      <div class="cv-title">${escapeHtml(title || "Professional CV")}</div>

      <div class="header">
        <div class="title">${escapeHtml(fullName)}</div>
        <div class="subtitle">${escapeHtml(role)}</div>
        <div class="contact">${escapeHtml(contactLine)}</div>
      </div>

      <div class="section">
        <h2>Professional Summary</h2>
        <div class="block">${escapeHtml(summaryText)}</div>
      </div>

      <div class="section">
        <h2>Job Preferences</h2>
        ${
          profile.preferred_job_title
            ? `<div class="meta-row"><strong>Preferred role:</strong> ${escapeHtml(profile.preferred_job_title)}</div>`
            : ""
        }
        ${
          profile.preferred_job_type
            ? `<div class="meta-row"><strong>Job type:</strong> ${escapeHtml(profile.preferred_job_type)}</div>`
            : ""
        }
        ${
          profile.preferred_work_style
            ? `<div class="meta-row"><strong>Work style:</strong> ${escapeHtml(profile.preferred_work_style)}</div>`
            : ""
        }
      </div>

      <div class="section">
        <h2>Education</h2>
        ${
          profile.highest_education
            ? `<div class="meta-row"><strong>Level:</strong> ${escapeHtml(profile.highest_education)}</div>`
            : ""
        }
        ${
          profile.school_name
            ? `<div class="meta-row"><strong>Institution:</strong> ${escapeHtml(profile.school_name)}</div>`
            : ""
        }
        ${
          profile.major
            ? `<div class="meta-row"><strong>Major:</strong> ${escapeHtml(profile.major)}</div>`
            : ""
        }
      </div>

      <div class="section">
        <h2>Experience</h2>
        ${
          profile.years_of_experience !== null && profile.years_of_experience !== undefined
            ? `<div class="meta-row"><strong>Years of experience:</strong> ${escapeHtml(profile.years_of_experience)}</div>`
            : ""
        }
        ${
          profile.experience_summary
            ? `<div class="block">${escapeHtml(profile.experience_summary)}</div>`
            : ""
        }
      </div>

      <div class="section">
        <h2>Qualifications</h2>
        <ul>${qualificationsHtml}</ul>
      </div>

      <div class="section">
        <h2>Skills</h2>
        <ul>${skillsHtml}</ul>
      </div>
    </body>
  </html>
  `;
}

export default function JobSeekerCvGeneratorScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [profile, setProfile] = useState<JobProfileRow | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<CvTemplateKey>("modern");
  const [customSummary, setCustomSummary] = useState("");
  const [cvTitle, setCvTitle] = useState("My Professional CV");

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

      const { data, error } = await supabase
        .from("job_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) throw error;

      const safeProfile = (data as JobProfileRow | null) || null;

      if (!safeProfile) {
        setProfile(null);
        setErrorText("Create your job profile first before generating a CV.");
      } else {
        setProfile(safeProfile);
        setCustomSummary(safeProfile.experience_summary || "");
      }
    } catch (error: any) {
      setProfile(null);
      setErrorText(error?.message || "Failed to load job profile.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const readiness = useMemo(() => {
    if (!profile) return 0;

    const checks = [
      profile.full_name,
      profile.profile_photo_path,
      profile.phone,
      profile.email,
      profile.country,
      profile.city,
      profile.preferred_job_title,
      profile.qualifications,
      profile.skills,
      profile.highest_education,
      profile.major,
    ];

    const done = checks.filter(
      (item) => item !== null && item !== undefined && String(item).trim() !== ""
    ).length;

    return Math.round((done / checks.length) * 100);
  }, [profile]);

  const previewText = useMemo(() => {
    if (!profile) return "";
    return buildCvText({
      template: selectedTemplate,
      summary: customSummary,
      profile,
    });
  }, [customSummary, profile, selectedTemplate]);

  const qualificationItems = useMemo(
    () => splitList(profile?.qualifications),
    [profile?.qualifications]
  );

  const skillItems = useMemo(() => splitList(profile?.skills), [profile?.skills]);

  const saveCvState = useCallback(async () => {
    try {
      if (!profile) {
        Alert.alert("No profile", "Create your job profile first.");
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setSaving(true);

      const html = buildCvHtml({
        title: cvTitle.trim() || "My Professional CV",
        template: selectedTemplate,
        summary: customSummary,
        profile,
      });

      const pdfResult = await Print.printToFileAsync({
        html,
        base64: false,
      });

      if (!pdfResult?.uri) {
        throw new Error("Could not generate CV PDF.");
      }

      const fileNameBase = `${(profile.full_name || "cv")
        .trim()
        .replace(/[^\w\-]+/g, "_")}_${Date.now()}`;

      const bucketPath = `${user.id}/${fileNameBase}.pdf`;

      const base64 = await FileSystem.readAsStringAsync(pdfResult.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      if (!base64) {
        throw new Error("Could not read generated CV file.");
      }

      const arrayBuffer = decode(base64);

      const { error: uploadError } = await supabase.storage
        .from(CV_BUCKET)
        .upload(bucketPath, arrayBuffer, {
          contentType: "application/pdf",
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const payload = {
        cv_generated: true,
        cv_file_path: bucketPath,
        profile_completed: readiness >= 80,
        updated_at: new Date().toISOString(),
      };

      const { error: profileUpdateError } = await supabase
        .from("job_profiles")
        .update(payload)
        .eq("id", profile.id);

      if (profileUpdateError) throw profileUpdateError;

      const documentTitle = cvTitle.trim() || "Generated CV";
      const documentFileName = `${fileNameBase}.pdf`;

      const { data: existingDocs, error: existingDocsError } = await supabase
        .from("job_seeker_documents")
        .select("id")
        .eq("user_id", user.id)
        .eq("storage_path", bucketPath)
        .limit(1);

      if (existingDocsError) throw existingDocsError;

      if ((existingDocs || []).length === 0) {
        const { error: insertDocError } = await supabase
          .from("job_seeker_documents")
          .insert({
            user_id: user.id,
            title: documentTitle,
            document_type: "cv",
            file_name: documentFileName,
            file_path: bucketPath,
            storage_path: bucketPath,
            mime_type: "application/pdf",
          });

        if (insertDocError) throw insertDocError;
      } else {
        const { error: updateDocError } = await supabase
          .from("job_seeker_documents")
          .update({
            title: documentTitle,
            document_type: "cv",
            file_name: documentFileName,
            file_path: bucketPath,
            mime_type: "application/pdf",
          })
          .eq("id", existingDocs[0].id);

        if (updateDocError) throw updateDocError;
      }

      Alert.alert(
        "CV saved",
        "Your CV PDF was generated, uploaded, and added to your Store."
      );
      await loadData();
    } catch (error: any) {
      Alert.alert("Save failed", error?.message || "Could not save CV.");
    } finally {
      setSaving(false);
    }
  }, [customSummary, cvTitle, loadData, profile, readiness, selectedTemplate]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading CV generator...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!profile) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.container}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/job-seeker/profile-create");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Profile required</Text>
            <Text style={styles.errorText}>
              {errorText || "Create your job profile first."}
            </Text>
          </View>

          <Pressable
            onPress={() => router.push("/job-seeker/profile-create")}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Open Job Profile</Text>
          </Pressable>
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
          <Text style={styles.heroMini}>CV GENERATOR</Text>
          <Text style={styles.heroTitle}>Build Your CV</Text>
          <Text style={styles.heroSub}>
            Use your saved profile to prepare a cleaner CV for applications.
          </Text>

          <View style={styles.readyWrap}>
            <Text style={styles.readyText}>Profile readiness: {readiness}%</Text>
          </View>
        </View>

        <Section title="CV Title">
          <TextInput
            value={cvTitle}
            onChangeText={setCvTitle}
            placeholder="Enter CV title"
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />
        </Section>

        <Section title="Choose CV Style">
          <View style={styles.templatesWrap}>
            {CV_TEMPLATES.map((item) => (
              <TemplateCard
                key={item.key}
                item={item}
                active={selectedTemplate === item.key}
                onPress={() => setSelectedTemplate(item.key)}
              />
            ))}
          </View>
        </Section>

        <Section title="AI Summary Base">
          <Text style={styles.helperText}>
            Edit this summary. Later we can connect this to AI so it rewrites the CV in stronger styles.
          </Text>

          <TextInput
            value={customSummary}
            onChangeText={setCustomSummary}
            placeholder="Write a short professional summary"
            placeholderTextColor="#94a3b8"
            multiline
            style={[styles.input, styles.inputMultiline]}
          />
        </Section>

        <Section title="Preview Information">
          <Line label="Full name" value={profile.full_name} />
          <Line label="Preferred role" value={profile.preferred_job_title} />
          <Line label="Phone" value={profile.phone} />
          <Line label="Email" value={profile.email} />
          <Line
            label="Location"
            value={[profile.city, profile.region, profile.country].filter(Boolean).join(", ")}
          />
          <Line label="Highest education" value={profile.highest_education} />
          <Line label="Major" value={profile.major} />
          <Line label="Years of experience" value={profile.years_of_experience} />

          <Text style={styles.previewBlockTitle}>Qualifications</Text>
          {qualificationItems.length > 0 ? (
            qualificationItems.map((item, index) => (
              <View key={`${item}-${index}`} style={styles.bulletRow}>
                <View style={styles.bulletDot} />
                <Text style={styles.bulletText}>{item}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.emptyText}>No qualifications added yet.</Text>
          )}

          <Text style={[styles.previewBlockTitle, { marginTop: 14 }]}>Skills</Text>
          {skillItems.length > 0 ? (
            skillItems.map((item, index) => (
              <View key={`${item}-${index}`} style={styles.bulletRow}>
                <View style={styles.bulletDot} />
                <Text style={styles.bulletText}>{item}</Text>
              </View>
            ))
          ) : (
            <Text style={styles.emptyText}>No skills added yet.</Text>
          )}
        </Section>

        <Section title="Generated CV Draft">
          <Text style={styles.cvTitle}>{cvTitle}</Text>
          <View style={styles.cvPreviewBox}>
            <Text style={styles.cvPreviewText}>{previewText}</Text>
          </View>
        </Section>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        <View style={styles.bottomActions}>
          <Pressable
            onPress={saveCvState}
            style={styles.primaryButton}
            disabled={saving}
          >
            <Text style={styles.primaryButtonText}>
              {saving ? "Saving..." : "Save CV Draft"}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => router.push("/job-seeker/my-applications")}
            style={styles.ghostButton}
          >
            <Text style={styles.ghostButtonText}>Go to My Applications</Text>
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
  readyWrap: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  readyText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 13,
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
  helperText: {
    color: "#64748b",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
    marginBottom: 10,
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
    minHeight: 120,
    textAlignVertical: "top",
  },
  templatesWrap: {
    gap: 10,
  },
  templateCard: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 16,
    padding: 14,
  },
  templateCardActive: {
    backgroundColor: "rgba(230,240,255,0.72)",
    borderColor: "#7ea6ff",
  },
  templateTitle: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 4,
  },
  templateTitleActive: {
    color: "#081534",
  },
  templateSubtitle: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "600",
  },
  templateSubtitleActive: {
    color: "#23408e",
  },
  previewLine: {
    marginBottom: 12,
  },
  previewLabel: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 6,
  },
  previewValue: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "600",
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  previewBlockTitle: {
    color: "#334155",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 8,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 8,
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
  emptyText: {
    color: "#64748b",
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 21,
  },
  cvTitle: {
    color: "#081534",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 10,
  },
  cvPreviewBox: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 16,
    padding: 14,
  },
  cvPreviewText: {
    color: "#111827",
    fontSize: 13,
    lineHeight: 21,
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
  ghostButton: {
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
    fontSize: 16,
  },
});