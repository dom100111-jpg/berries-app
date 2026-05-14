import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const PHOTO_BUCKET = "job-profile-photos";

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
  profile_completed?: boolean | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type SectionKey =
  | "basic"
  | "location"
  | "preference"
  | "education"
  | "experience";

function getPhotoUrl(path?: string | null, updatedAt?: string | null) {
  if (!path) return "";

  const clean = String(path).trim();
  if (!clean) return "";

  if (clean.startsWith("http://") || clean.startsWith("https://")) {
    const version = updatedAt
      ? encodeURIComponent(updatedAt)
      : encodeURIComponent(clean);
    return `${clean}${clean.includes("?") ? "&" : "?"}v=${version}`;
  }

  const normalized = clean.replace(/^\/+/, "");
  const { data } = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(normalized);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt
    ? encodeURIComponent(updatedAt)
    : encodeURIComponent(normalized);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function SmallInput({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline = false,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: "default" | "email-address" | "phone-pad" | "numeric";
  multiline?: boolean;
}) {
  return (
    <View style={styles.inputWrap}>
      <Text style={styles.inputLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#94a3b8"
        keyboardType={keyboardType || "default"}
        multiline={multiline}
        style={[styles.input, multiline && styles.inputMultiline]}
      />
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
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.topTab,
        active && styles.topTabActive,
        pressed && { opacity: 0.88 },
      ]}
    >
      <Text style={[styles.topTabText, active && styles.topTabTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function JobProfileCreateScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [activeSection, setActiveSection] = useState<SectionKey>("basic");

  const [existingProfile, setExistingProfile] = useState<JobProfileRow | null>(null);

  const [fullName, setFullName] = useState("");
  const [gender, setGender] = useState("");
  const [age, setAge] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [country, setCountry] = useState("");
  const [region, setRegion] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [preferredJobTitle, setPreferredJobTitle] = useState("");
  const [preferredJobType, setPreferredJobType] = useState("");
  const [preferredWorkStyle, setPreferredWorkStyle] = useState("");
  const [qualifications, setQualifications] = useState("");
  const [skills, setSkills] = useState("");
  const [experienceSummary, setExperienceSummary] = useState("");
  const [highestEducation, setHighestEducation] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [major, setMajor] = useState("");
  const [yearsOfExperience, setYearsOfExperience] = useState("");
  const [profilePhotoPath, setProfilePhotoPath] = useState("");

  const loadProfile = useCallback(async () => {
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

      const profile = (data as JobProfileRow | null) || null;
      setExistingProfile(profile);

      if (profile) {
        setFullName(profile.full_name || "");
        setGender(profile.gender || "");
        setAge(profile.age ? String(profile.age) : "");
        setPhone(profile.phone || "");
        setEmail(profile.email || user.email || "");
        setCountry(profile.country || "");
        setRegion(profile.region || "");
        setCity(profile.city || "");
        setAddress(profile.address || "");
        setPreferredJobTitle(profile.preferred_job_title || "");
        setPreferredJobType(profile.preferred_job_type || "");
        setPreferredWorkStyle(profile.preferred_work_style || "");
        setQualifications(profile.qualifications || "");
        setSkills(profile.skills || "");
        setExperienceSummary(profile.experience_summary || "");
        setHighestEducation(profile.highest_education || "");
        setSchoolName(profile.school_name || "");
        setMajor(profile.major || "");
        setYearsOfExperience(
          profile.years_of_experience != null ? String(profile.years_of_experience) : ""
        );
        setProfilePhotoPath(profile.profile_photo_path || "");
      } else {
        setEmail(user.email || "");
      }
    } catch (error: any) {
      setErrorText(error?.message || "Failed to load job profile.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadProfile();
  }, [loadProfile]);

  const photoUrl = useMemo(() => {
    return getPhotoUrl(profilePhotoPath, existingProfile?.updated_at || null);
  }, [profilePhotoPath, existingProfile?.updated_at]);

  const profileReadyPercent = useMemo(() => {
    const checks = [
      fullName.trim(),
      gender.trim(),
      age.trim(),
      phone.trim(),
      email.trim(),
      country.trim(),
      city.trim(),
      preferredJobTitle.trim(),
      qualifications.trim(),
      skills.trim(),
      highestEducation.trim(),
      major.trim(),
      profilePhotoPath.trim(),
    ];
    const done = checks.filter(Boolean).length;
    return Math.round((done / checks.length) * 100);
  }, [
    fullName,
    gender,
    age,
    phone,
    email,
    country,
    city,
    preferredJobTitle,
    qualifications,
    skills,
    highestEducation,
    major,
    profilePhotoPath,
  ]);

  const pickProfilePhoto = useCallback(async () => {
    try {
      setUploadingPhoto(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow photo access first.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.8,
        aspect: [1, 1],
      });

      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];
      const base64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: "base64",
      });

      if (!base64) {
        throw new Error("Could not read image as base64.");
      }

      const extension =
        asset.mimeType?.includes("png") || asset.fileName?.toLowerCase().endsWith(".png")
          ? "png"
          : "jpg";

      const contentType = extension === "png" ? "image/png" : "image/jpeg";
      const filePath = `${user.id}/profile-${Date.now()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from(PHOTO_BUCKET)
        .upload(filePath, decode(base64), {
          contentType,
          upsert: true,
        });

      if (uploadError) throw uploadError;

      setProfilePhotoPath(filePath);

      if (existingProfile?.id) {
        const { error: dbError } = await supabase
          .from("job_profiles")
          .update({
            profile_photo_path: filePath,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingProfile.id);

        if (dbError) throw dbError;
      }

      await loadProfile();
      Alert.alert("Uploaded", "Profile photo uploaded.");
    } catch (error: any) {
      Alert.alert("Upload failed", error?.message || "Could not upload photo.");
    } finally {
      setUploadingPhoto(false);
    }
  }, [existingProfile?.id, loadProfile]);

  const saveProfile = useCallback(async () => {
    try {
      setSaving(true);
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const completed =
        !!fullName.trim() &&
        !!gender.trim() &&
        !!age.trim() &&
        !!phone.trim() &&
        !!email.trim() &&
        !!country.trim() &&
        !!city.trim() &&
        !!preferredJobTitle.trim() &&
        !!qualifications.trim() &&
        !!skills.trim() &&
        !!highestEducation.trim() &&
        !!major.trim() &&
        !!profilePhotoPath.trim();

      const payload = {
        user_id: user.id,
        full_name: fullName.trim() || null,
        profile_photo_path: profilePhotoPath.trim() || null,
        gender: gender.trim() || null,
        age: age ? Number(age) : null,
        phone: phone.trim() || null,
        email: email.trim() || null,
        country: country.trim() || null,
        region: region.trim() || null,
        city: city.trim() || null,
        address: address.trim() || null,
        preferred_job_title: preferredJobTitle.trim() || null,
        preferred_job_type: preferredJobType.trim() || null,
        preferred_work_style: preferredWorkStyle.trim() || null,
        qualifications: qualifications.trim() || null,
        skills: skills.trim() || null,
        experience_summary: experienceSummary.trim() || null,
        highest_education: highestEducation.trim() || null,
        school_name: schoolName.trim() || null,
        major: major.trim() || null,
        years_of_experience: yearsOfExperience ? Number(yearsOfExperience) : 0,
        profile_completed: completed,
      };

      if (existingProfile?.id) {
        const { error } = await supabase
          .from("job_profiles")
          .update(payload)
          .eq("id", existingProfile.id);

        if (error) throw error;
      } else {
        const { error } = await supabase.from("job_profiles").insert(payload);
        if (error) throw error;
      }

      await loadProfile();

      Alert.alert(
        "Saved",
        completed
          ? "Job profile saved. You can move to the next step."
          : "Job profile saved. Some required fields are still missing."
      );
    } catch (error: any) {
      setErrorText(error?.message || "Failed to save job profile.");
      Alert.alert("Save failed", error?.message || "Could not save profile.");
    } finally {
      setSaving(false);
    }
  }, [
    address,
    age,
    city,
    country,
    email,
    existingProfile?.id,
    fullName,
    gender,
    highestEducation,
    loadProfile,
    major,
    phone,
    preferredJobTitle,
    preferredJobType,
    preferredWorkStyle,
    profilePhotoPath,
    qualifications,
    region,
    schoolName,
    skills,
    experienceSummary,
    yearsOfExperience,
  ]);

  const renderSection = () => {
    if (activeSection === "basic") {
      return (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Basic Information</Text>

          <SmallInput
            label="Full name"
            value={fullName}
            onChangeText={setFullName}
            placeholder="Enter full name"
          />
          <SmallInput
            label="Gender"
            value={gender}
            onChangeText={setGender}
            placeholder="Female / Male / Other"
          />
          <SmallInput
            label="Age"
            value={age}
            onChangeText={setAge}
            placeholder="Enter age"
            keyboardType="numeric"
          />
          <SmallInput
            label="Phone"
            value={phone}
            onChangeText={setPhone}
            placeholder="Phone number"
            keyboardType="phone-pad"
          />
          <SmallInput
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="Email address"
            keyboardType="email-address"
          />
        </View>
      );
    }

    if (activeSection === "location") {
      return (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Location</Text>

          <SmallInput
            label="Country"
            value={country}
            onChangeText={setCountry}
            placeholder="Country"
          />
          <SmallInput
            label="Region"
            value={region}
            onChangeText={setRegion}
            placeholder="Region / Province"
          />
          <SmallInput
            label="City"
            value={city}
            onChangeText={setCity}
            placeholder="City"
          />
          <SmallInput
            label="Address"
            value={address}
            onChangeText={setAddress}
            placeholder="Street / area"
            multiline
          />
        </View>
      );
    }

    if (activeSection === "preference") {
      return (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Preference</Text>

          <SmallInput
            label="Preferred job title"
            value={preferredJobTitle}
            onChangeText={setPreferredJobTitle}
            placeholder="Teacher / Driver / Sales / Admin"
          />
          <SmallInput
            label="Preferred job type"
            value={preferredJobType}
            onChangeText={setPreferredJobType}
            placeholder="Full-time / Part-time / Contract"
          />
          <SmallInput
            label="Preferred work style"
            value={preferredWorkStyle}
            onChangeText={setPreferredWorkStyle}
            placeholder="Onsite / Hybrid / Remote"
          />
        </View>
      );
    }

    if (activeSection === "education") {
      return (
        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Education</Text>

          <SmallInput
            label="Highest education"
            value={highestEducation}
            onChangeText={setHighestEducation}
            placeholder="Diploma / Degree / Certificate"
          />
          <SmallInput
            label="School name"
            value={schoolName}
            onChangeText={setSchoolName}
            placeholder="School / College / University"
          />
          <SmallInput
            label="Major"
            value={major}
            onChangeText={setMajor}
            placeholder="Major / specialization"
          />
        </View>
      );
    }

    return (
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Experience</Text>

        <SmallInput
          label="Years of experience"
          value={yearsOfExperience}
          onChangeText={setYearsOfExperience}
          placeholder="0"
          keyboardType="numeric"
        />
        <SmallInput
          label="Qualifications"
          value={qualifications}
          onChangeText={setQualifications}
          placeholder="Certificates, licenses, awards..."
          multiline
        />
        <SmallInput
          label="Skills"
          value={skills}
          onChangeText={setSkills}
          placeholder="Typing, driving, customer care, Excel..."
          multiline
        />
        <SmallInput
          label="Experience summary"
          value={experienceSummary}
          onChangeText={setExperienceSummary}
          placeholder="Describe your work experience"
          multiline
        />
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading profile...</Text>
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
            else router.replace("/");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.profileCard}>
          <View style={styles.profileTopRow}>
            <Pressable
              onPress={() => {
                if (photoUrl) {
                  Alert.alert("Profile photo", "Photo preview view can be added next.");
                }
              }}
              style={styles.photoPreviewWrap}
            >
              {photoUrl ? (
                <Image source={{ uri: photoUrl }} style={styles.avatar} resizeMode="cover" />
              ) : (
                <View style={styles.avatarFallback}>
                  <Text style={styles.avatarFallbackText}>
                    {fullName.trim().charAt(0).toUpperCase() || "J"}
                  </Text>
                </View>
              )}
            </Pressable>

            <View style={styles.profileInfo}>
              <Text numberOfLines={1} style={styles.profileName}>
                {fullName || "Your Name"}
              </Text>
              <Text style={styles.profileMeta}>{phone || "No phone"}</Text>
              <Text style={styles.profileMeta}>
                {[city, country].filter(Boolean).join(", ") || "Location"}
              </Text>
            </View>

            <View style={styles.readyBubble}>
              <Text style={styles.readyPercent}>{profileReadyPercent}%</Text>
              <Text style={styles.readyText}>Ready</Text>
            </View>
          </View>

          <Pressable
            onPress={pickProfilePhoto}
            style={styles.changePhotoButton}
            disabled={uploadingPhoto}
          >
            <Text style={styles.changePhotoButtonText}>
              {uploadingPhoto ? "Uploading..." : "Change Photo"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.tabsWrap}>
          <TopTab
            label="basic"
            active={activeSection === "basic"}
            onPress={() => setActiveSection("basic")}
          />
          <Text style={styles.separator}>|</Text>
          <TopTab
            label="location"
            active={activeSection === "location"}
            onPress={() => setActiveSection("location")}
          />
          <Text style={styles.separator}>|</Text>
          <TopTab
            label="preference"
            active={activeSection === "preference"}
            onPress={() => setActiveSection("preference")}
          />
          <Text style={styles.separator}>|</Text>
          <TopTab
            label="education"
            active={activeSection === "education"}
            onPress={() => setActiveSection("education")}
          />
          <Text style={styles.separator}>|</Text>
          <TopTab
            label="experience"
            active={activeSection === "experience"}
            onPress={() => setActiveSection("experience")}
          />
        </View>

        {renderSection()}

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        <View style={styles.bottomActions}>
          <Pressable
            onPress={saveProfile}
            style={styles.primaryButton}
            disabled={saving}
          >
            <Text style={styles.primaryButtonText}>
              {saving ? "Saving..." : "Save Job Profile"}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => router.push("/job-seeker/feed")}
            style={styles.ghostButton}
          >
            <Text style={styles.ghostButtonText}>Next: Job Feed</Text>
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

  profileCard: {
    backgroundColor: "rgba(255,255,255,0.9)",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 14,
    marginBottom: 12,
  },
  profileTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  photoPreviewWrap: {
    borderRadius: 18,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
  },
  avatarFallback: {
    width: 72,
    height: 72,
    borderRadius: 18,
    backgroundColor: "#e8f0ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    color: "#23408e",
    fontSize: 24,
    fontWeight: "900",
  },
  profileInfo: {
    flex: 1,
  },
  profileName: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 4,
  },
  profileMeta: {
    color: "#475569",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 2,
  },
  readyBubble: {
    width: 64,
    height: 64,
    borderRadius: 999,
    backgroundColor: "#eef4ff",
    borderWidth: 1,
    borderColor: "#c9dcff",
    alignItems: "center",
    justifyContent: "center",
  },
  readyPercent: {
    color: "#081534",
    fontSize: 18,
    fontWeight: "900",
    lineHeight: 20,
  },
  readyText: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
    marginTop: 2,
  },
  changePhotoButton: {
    marginTop: 12,
    alignSelf: "flex-start",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  changePhotoButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 13,
  },

  tabsWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  topTab: {
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 10,
  },
  topTabActive: {
    backgroundColor: "rgba(230,240,255,0.8)",
  },
  topTabText: {
    color: "#334155",
    fontSize: 12,
    fontWeight: "800",
    textTransform: "lowercase",
  },
  topTabTextActive: {
    color: "#081534",
  },
  separator: {
    color: "#f59e0b",
    marginHorizontal: 6,
    fontWeight: "900",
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
  inputWrap: {
    marginBottom: 12,
  },
  inputLabel: {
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