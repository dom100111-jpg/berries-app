import { supabase } from "../../src/lib/supabase";
import { useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Buffer } from "buffer";

type ExistingProfile = {
  id: string;
  email?: string | null;
  phone?: string | null;
  full_name?: string | null;
  username?: string | null;
  bio?: string | null;
  country?: string | null;
  city?: string | null;
  avatar_url?: string | null;
};

function getInitials(name?: string | null) {
  const safe = String(name || "").trim();
  if (!safe) return "U";
  const parts = safe.split(" ").filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

function getFileExtension(uri?: string | null) {
  const safe = String(uri || "").split("?")[0].trim();
  const ext = safe.split(".").pop()?.toLowerCase();
  if (!ext || ext.includes("/")) return "jpg";
  return ext;
}

function getPublicAvatarUrl(value?: string | null) {
  const safe = String(value || "").trim();
  if (!safe) return "";
  if (safe.startsWith("http://") || safe.startsWith("https://")) return safe;
  const cleanPath = safe.replace(/^\/+/, "");
  const { data } = supabase.storage.from("avatars").getPublicUrl(cleanPath);
  return data?.publicUrl || "";
}

function isValidPhone(value: string) {
  if (!value.trim()) return true;
  return /^\+[1-9]\d{7,14}$/.test(value.trim());
}

export default function CreateProfileScreen() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [authEmail, setAuthEmail] = useState("");
  const [emailVerified, setEmailVerified] = useState(false);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");

  const [avatarPath, setAvatarPath] = useState("");
  const [avatarVersion, setAvatarVersion] = useState(Date.now());
  const [errorText, setErrorText] = useState("");

  const avatarPreviewUrl = useMemo(() => {
    const base = getPublicAvatarUrl(avatarPath);
    if (!base) return "";
    return `${base}${base.includes("?") ? "&" : "?"}v=${avatarVersion}`;
  }, [avatarPath, avatarVersion]);

  const previewName = fullName.trim() || "Your Name";
  const previewUsername = username.trim() || "username";

  const loadProfile = async () => {
    try {
      setErrorText("");
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        router.replace("/auth/login");
        return;
      }

      if (!user.email_confirmed_at) {
        await supabase.auth.signOut();
        Alert.alert(
          "Email not verified",
          "Please verify your email before creating your profile.",
          [{ text: "Go to Login", onPress: () => router.replace("/auth/login") }]
        );
        return;
      }

      setAuthEmail(user.email || "");
      setEmailVerified(true);

      const { data: profileRow, error: profileError } = await supabase
        .from("profiles")
        .select("id, email, phone, full_name, username, bio, country, city, avatar_url")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;

      const profile = profileRow as ExistingProfile | null;

      if (profile) {
        setFullName(profile.full_name || "");
        setPhone(profile.phone || "");
        setUsername(profile.username || "");
        setBio(profile.bio || "");
        setCountry(profile.country || "");
        setCity(profile.city || "");
        setAvatarPath(String(profile.avatar_url || "").trim());
        setAvatarVersion(Date.now());
      }
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load profile.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const pickAvatar = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow photo library access first.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.9,
      });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        Alert.alert("Error", "You must be logged in.");
        return;
      }

      setUploadingAvatar(true);

      const extension = getFileExtension(asset.uri);
      const filePath = `${user.id}/avatar.${extension}`;

      const base64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: "base64",
      });

      const fileBytes = Buffer.from(base64, "base64");

      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(filePath, fileBytes, {
          contentType: asset.mimeType || "image/jpeg",
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { error: updateError } = await supabase
        .from("profiles")
        .upsert(
          {
            id: user.id,
            email: user.email || null,
            email_verified: !!user.email_confirmed_at,
            avatar_url: filePath,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );

      if (updateError) throw updateError;

      setAvatarPath(filePath);
      setAvatarVersion(Date.now());

      Alert.alert("Profile photo updated", "Your profile picture was saved.");
    } catch (err: any) {
      Alert.alert("Upload failed", err?.message || "Could not upload profile picture.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const saveProfile = async () => {
    try {
      if (!fullName.trim()) {
        Alert.alert("Missing name", "Please enter your full name.");
        return;
      }

      if (!isValidPhone(phone)) {
        Alert.alert(
          "Invalid phone",
          "Please enter your phone in international format, for example +26876123456."
        );
        return;
      }

      setSaving(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;
      if (!user) {
        Alert.alert("Error", "You must be logged in.");
        return;
      }

      if (!user.email_confirmed_at) {
        await supabase.auth.signOut();
        Alert.alert("Email not verified", "Please verify your email first.");
        router.replace("/auth/login");
        return;
      }

      const { error: upsertError } = await supabase.from("profiles").upsert(
        {
          id: user.id,
          email: user.email || null,
          email_verified: true,
          phone: phone.trim() || null,
          full_name: fullName.trim(),
          username: username.trim() || null,
          bio: bio.trim() || null,
          country: country.trim() || null,
          city: city.trim() || null,
          avatar_url: avatarPath || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

      if (upsertError) throw upsertError;

      Alert.alert("Profile Saved", "Your verified profile has been updated.", [
        {
          text: "Continue",
          onPress: () => router.replace("/auth/choose-space"),
        },
      ]);
    } catch (err: any) {
      Alert.alert("Save failed", err?.message || "Something went wrong.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#3556a8" />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>Loading profile...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 16,
          paddingBottom: 36,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 18 }}>
          <Pressable
            onPress={() => router.replace("/auth/choose-space")}
            style={{
              marginRight: 12,
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.9)",
              borderWidth: 1,
              borderColor: "#d8e6ff",
            }}
          >
            <Text style={{ fontWeight: "800", color: "#3556a8" }}>← Back</Text>
          </Pressable>

          <View style={{ flex: 1, alignItems: "center", paddingTop: 2 }}>
            <Text
              style={{
                fontSize: 18,
                fontWeight: "900",
                color: "#3556a8",
                marginBottom: 10,
              }}
            >
              Verified Profile
            </Text>

            {avatarPreviewUrl ? (
              <Image
                source={{ uri: avatarPreviewUrl }}
                resizeMode="cover"
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 48,
                  marginBottom: 10,
                  backgroundColor: "#dbeafe",
                  borderWidth: 2,
                  borderColor: "#c9dcff",
                }}
              />
            ) : (
              <View
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 48,
                  marginBottom: 10,
                  backgroundColor: "rgba(219,234,254,0.9)",
                  alignItems: "center",
                  justifyContent: "center",
                  borderWidth: 2,
                  borderColor: "#c9dcff",
                }}
              >
                <Text style={{ fontSize: 28, fontWeight: "900", color: "#1d4ed8" }}>
                  {getInitials(fullName || previewName)}
                </Text>
              </View>
            )}

            <Pressable
              onPress={pickAvatar}
              disabled={uploadingAvatar}
              style={{
                backgroundColor: uploadingAvatar ? "#9db6e8" : "#5a8dee",
                borderRadius: 999,
                paddingHorizontal: 14,
                paddingVertical: 9,
                minWidth: 110,
                alignItems: "center",
              }}
            >
              {uploadingAvatar ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontWeight: "900", fontSize: 13 }}>
                  {avatarPreviewUrl ? "Change Photo" : "Upload Photo"}
                </Text>
              )}
            </Pressable>
          </View>
        </View>

        <View style={boxStyle}>
          <Text style={boxTitle}>Account Verification</Text>

          <Text style={labelStyle}>Verified email</Text>
          <TextInput
            value={authEmail}
            editable={false}
            style={[inputStyle, { color: "#64748b" }]}
          />

          <Text style={{ color: emailVerified ? "#166534" : "#991b1b", fontWeight: "900" }}>
            {emailVerified ? "✓ Email verified" : "Email not verified"}
          </Text>

          <Text style={[labelStyle, { marginTop: 14 }]}>Phone number</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="+26876123456"
            placeholderTextColor="#8aa0c8"
            keyboardType="phone-pad"
            style={inputStyle}
          />

          <Text style={{ color: "#64748b", fontSize: 12, lineHeight: 18 }}>
            Phone OTP will be added after we connect Twilio or another SMS provider.
          </Text>
        </View>

        <View style={boxStyle}>
          <Text style={boxTitle}>Your Basic Identity</Text>

          <Text style={labelStyle}>Full Name</Text>
          <TextInput
            value={fullName}
            onChangeText={setFullName}
            placeholder="Enter your full name"
            placeholderTextColor="#8aa0c8"
            style={inputStyle}
          />

          <Text style={labelStyle}>Username</Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            placeholder="Choose a username"
            placeholderTextColor="#8aa0c8"
            autoCapitalize="none"
            style={inputStyle}
          />

          <Text style={labelStyle}>Country</Text>
          <TextInput
            value={country}
            onChangeText={setCountry}
            placeholder="Country"
            placeholderTextColor="#8aa0c8"
            style={inputStyle}
          />

          <Text style={labelStyle}>City</Text>
          <TextInput
            value={city}
            onChangeText={setCity}
            placeholder="City"
            placeholderTextColor="#8aa0c8"
            style={inputStyle}
          />

          <Text style={labelStyle}>Short Bio</Text>
          <TextInput
            value={bio}
            onChangeText={setBio}
            placeholder="Tell us a little about yourself"
            placeholderTextColor="#8aa0c8"
            multiline
            style={[inputStyle, { minHeight: 110, textAlignVertical: "top" }]}
          />
        </View>

        <View style={boxStyle}>
          <Text style={boxTitle}>Preview</Text>

          <View
            style={{
              backgroundColor: "rgba(90,141,238,0.16)",
              borderRadius: 22,
              padding: 18,
              borderWidth: 1,
              borderColor: "#b9d1ff",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 14 }}>
              {avatarPreviewUrl ? (
                <Image
                  source={{ uri: avatarPreviewUrl }}
                  resizeMode="cover"
                  style={{
                    width: 68,
                    height: 68,
                    borderRadius: 34,
                    marginRight: 14,
                    backgroundColor: "#cbd5e1",
                    borderWidth: 1,
                    borderColor: "#c9dcff",
                  }}
                />
              ) : (
                <View
                  style={{
                    width: 68,
                    height: 68,
                    borderRadius: 34,
                    marginRight: 14,
                    backgroundColor: "#5a8dee",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: "#fff", fontSize: 24, fontWeight: "900" }}>
                    {getInitials(previewName)}
                  </Text>
                </View>
              )}

              <View style={{ flex: 1 }}>
                <Text style={{ color: "#14315f", fontSize: 22, fontWeight: "900" }}>
                  {previewName}
                </Text>
                <Text style={{ color: "#4d6797", fontSize: 15, fontWeight: "700" }}>
                  @{previewUsername}
                </Text>
              </View>
            </View>

            <Text style={{ color: "#24456f", fontSize: 14, lineHeight: 21 }}>
              {bio.trim() || "No bio yet"}
            </Text>
          </View>
        </View>

        <View style={{ alignItems: "center", marginBottom: 12 }}>
          <Pressable
            onPress={saveProfile}
            disabled={saving}
            style={{
              backgroundColor: saving ? "#9fd3b0" : "#42b36b",
              borderRadius: 999,
              paddingHorizontal: 22,
              paddingVertical: 13,
              minWidth: 140,
              alignItems: "center",
            }}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
                Save Profile
              </Text>
            )}
          </Pressable>
        </View>

        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 24,
              padding: 20,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", fontSize: 16, lineHeight: 22 }}>
              {errorText}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const boxStyle = {
  backgroundColor: "rgba(255,255,255,0.35)",
  borderRadius: 24,
  padding: 16,
  borderWidth: 1,
  borderColor: "#dbe7ff",
  marginBottom: 16,
};

const boxTitle = {
  fontSize: 20,
  fontWeight: "900" as const,
  color: "#111827",
  marginBottom: 14,
};

const labelStyle = {
  fontWeight: "700" as const,
  marginBottom: 6,
  color: "#111827",
};

const inputStyle = {
  backgroundColor: "rgba(230,240,255,0.9)",
  paddingHorizontal: 14,
  paddingVertical: 14,
  borderRadius: 16,
  borderWidth: 1,
  borderColor: "#c9dcff",
  color: "#111827",
  fontSize: 15,
  marginBottom: 12,
};