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
  full_name?: string | null;
  username?: string | null;
  bio?: string | null;
  country?: string | null;
  city?: string | null;
  avatar_url?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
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

function isFullUrl(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();
  return safe.startsWith("http://") || safe.startsWith("https://");
}

function getPublicAvatarUrl(value?: string | null) {
  const safe = String(value || "").trim();
  if (!safe) return "";

  if (isFullUrl(safe)) return safe;

  const cleanPath = safe.replace(/^\/+/, "");
  const { data } = supabase.storage.from("avatars").getPublicUrl(cleanPath);
  return data?.publicUrl || "";
}

export default function CreateProfileScreen() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");

  const [avatarPath, setAvatarPath] = useState("");
  const [avatarVersion, setAvatarVersion] = useState<number>(Date.now());

  const [errorText, setErrorText] = useState("");

  const avatarPreviewUrl = useMemo(() => {
    const base = getPublicAvatarUrl(avatarPath);
    if (!base) return "";
    return `${base}${base.includes("?") ? "&" : "?"}v=${avatarVersion}`;
  }, [avatarPath, avatarVersion]);

  const previewName = useMemo(() => {
    return fullName.trim() || "Your Name";
  }, [fullName]);

  const previewUsername = useMemo(() => {
    return username.trim() || "username";
  }, [username]);

  const loadProfile = async () => {
    try {
      setErrorText("");
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        return;
      }

      const user = authData.user;
      if (!user) {
        setErrorText("No logged in user found.");
        setLoading(false);
        return;
      }

      const { data: profileRow, error: profileError } = await supabase
        .from("profiles")
        .select("id, full_name, username, bio, country, city, avatar_url, created_at, updated_at")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) {
        setErrorText(profileError.message);
        setLoading(false);
        return;
      }

      const profile = profileRow as ExistingProfile | null;

      if (profile) {
        setFullName(profile.full_name || "");
        setUsername(profile.username || "");
        setBio(profile.bio || "");
        setCountry(profile.country || "");
        setCity(profile.city || "");
        setAvatarPath(String(profile.avatar_url || "").trim());
        setAvatarVersion(Date.now());
      }

      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load profile.");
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

      const { error: uploadError } = await supabase.storage.from("avatars").upload(filePath, fileBytes, {
        contentType: asset.mimeType || "image/jpeg",
        upsert: true,
      });

      if (uploadError) throw uploadError;

      const { error: updateError } = await supabase
        .from("profiles")
        .upsert(
          {
            id: user.id,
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
    if (!fullName.trim()) {
      Alert.alert("Missing name", "Please enter your full name.");
      return;
    }

    try {
      setSaving(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setSaving(false);
        Alert.alert("Auth error", authError.message);
        return;
      }

      const user = authData.user;
      if (!user) {
        setSaving(false);
        Alert.alert("Error", "You must be logged in.");
        return;
      }

      const payload = {
        id: user.id,
        full_name: fullName.trim(),
        username: username.trim() || null,
        bio: bio.trim() || null,
        country: country.trim() || null,
        city: city.trim() || null,
        avatar_url: avatarPath || null,
        updated_at: new Date().toISOString(),
      };

      const { error: upsertError } = await supabase
        .from("profiles")
        .upsert(payload, { onConflict: "id" });

      if (upsertError) {
        setSaving(false);
        Alert.alert("Save failed", upsertError.message);
        return;
      }

      setSaving(false);

      Alert.alert("Profile Saved", "Your profile has been updated.", [
        {
          text: "Continue",
          onPress: () => {
            if (router.canGoBack()) router.back();
            else router.replace("/auth/company-entry");
          },
        },
      ]);
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message || "Something went wrong.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f6f9ff" }}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 24,
          }}
        >
          <ActivityIndicator color="#3556a8" />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading profile form...
          </Text>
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
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            marginBottom: 18,
          }}
        >
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/auth/login");
            }}
            style={{
              alignSelf: "flex-start",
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

          <View
            style={{
              flex: 1,
              alignItems: "center",
              paddingTop: 2,
            }}
          >
            <Text
              style={{
                fontSize: 18,
                fontWeight: "900",
                color: "#3556a8",
                marginBottom: 10,
              }}
            >
              Profile Photo
            </Text>

            {avatarPreviewUrl ? (
              <Image
                source={{ uri: avatarPreviewUrl }}
                resizeMode="cover"
                onError={(e) => {
                  console.log("avatar load error:", e.nativeEvent);
                  console.log("avatar path:", avatarPath);
                  console.log("avatar preview url:", avatarPreviewUrl);
                }}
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
                <Text
                  style={{
                    fontSize: 28,
                    fontWeight: "900",
                    color: "#1d4ed8",
                  }}
                >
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
                justifyContent: "center",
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

        <View
          style={{
            backgroundColor: "rgba(255,255,255,0.35)",
            borderRadius: 24,
            padding: 16,
            borderWidth: 1,
            borderColor: "#dbe7ff",
            marginBottom: 16,
          }}
        >
          <Text
            style={{
              fontSize: 20,
              fontWeight: "900",
              color: "#111827",
              marginBottom: 14,
            }}
          >
            Your Basic Identity
          </Text>

          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontWeight: "700", marginBottom: 6, color: "#111827" }}>
              Full Name
            </Text>
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="Enter your full name"
              placeholderTextColor="#8aa0c8"
              style={{
                backgroundColor: "rgba(230,240,255,0.9)",
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: "#c9dcff",
                color: "#111827",
                fontSize: 15,
              }}
            />
          </View>

          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontWeight: "700", marginBottom: 6, color: "#111827" }}>
              Username
            </Text>
            <TextInput
              value={username}
              onChangeText={setUsername}
              placeholder="Choose a username"
              placeholderTextColor="#8aa0c8"
              autoCapitalize="none"
              style={{
                backgroundColor: "rgba(230,240,255,0.9)",
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: "#c9dcff",
                color: "#111827",
                fontSize: 15,
              }}
            />
          </View>

          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontWeight: "700", marginBottom: 6, color: "#111827" }}>
              Country
            </Text>
            <TextInput
              value={country}
              onChangeText={setCountry}
              placeholder="Country"
              placeholderTextColor="#8aa0c8"
              style={{
                backgroundColor: "rgba(230,240,255,0.9)",
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: "#c9dcff",
                color: "#111827",
                fontSize: 15,
              }}
            />
          </View>

          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontWeight: "700", marginBottom: 6, color: "#111827" }}>
              City
            </Text>
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder="City"
              placeholderTextColor="#8aa0c8"
              style={{
                backgroundColor: "rgba(230,240,255,0.9)",
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: "#c9dcff",
                color: "#111827",
                fontSize: 15,
              }}
            />
          </View>

          <View>
            <Text style={{ fontWeight: "700", marginBottom: 6, color: "#111827" }}>
              Short Bio
            </Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              placeholder="Tell us a little about yourself"
              placeholderTextColor="#8aa0c8"
              multiline
              style={{
                backgroundColor: "rgba(230,240,255,0.9)",
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: "#c9dcff",
                color: "#111827",
                fontSize: 15,
                minHeight: 110,
                textAlignVertical: "top",
              }}
            />
          </View>
        </View>

        <View
          style={{
            backgroundColor: "rgba(255,255,255,0.35)",
            borderRadius: 24,
            padding: 16,
            borderWidth: 1,
            borderColor: "#dbe7ff",
            marginBottom: 16,
          }}
        >
          <Text
            style={{
              fontSize: 20,
              fontWeight: "900",
              color: "#111827",
              marginBottom: 12,
            }}
          >
            Preview
          </Text>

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
                  onError={(e) => {
                    console.log("preview avatar load error:", e.nativeEvent);
                    console.log("preview avatar path:", avatarPath);
                    console.log("preview avatar url:", avatarPreviewUrl);
                  }}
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
                  <Text
                    style={{
                      color: "#ffffff",
                      fontSize: 24,
                      fontWeight: "900",
                    }}
                  >
                    {getInitials(previewName)}
                  </Text>
                </View>
              )}

              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    color: "#14315f",
                    fontSize: 22,
                    fontWeight: "900",
                    marginBottom: 6,
                  }}
                >
                  {previewName}
                </Text>

                <Text
                  style={{
                    color: "#4d6797",
                    fontSize: 15,
                    fontWeight: "700",
                  }}
                >
                  @{previewUsername}
                </Text>
              </View>
            </View>

            <Text
              style={{
                color: "#24456f",
                fontSize: 14,
                lineHeight: 21,
                marginBottom: 8,
              }}
            >
              {bio.trim() || "No bio yet"}
            </Text>

            <Text style={{ color: "#4d6797", fontSize: 13 }}>
              {city.trim() || "City"}
              {city.trim() && country.trim() ? ", " : ""}
              {country.trim() || "Country"}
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
              alignItems: "center",
              justifyContent: "center",
              minWidth: 140,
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