import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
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
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const MAGAZINE_IMAGES_BUCKET = "magazine-images";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type PickedImage = {
  uri: string;
  fileName: string;
  mimeType: string;
};

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "rgba(255,255,255,0.72)",
        borderRadius: 24,
        padding: 18,
        borderWidth: 1,
        borderColor: "rgba(203,213,225,0.55)",
        marginBottom: 14,
      }}
    >
      <Text
        style={{
          fontSize: 18,
          fontWeight: "900",
          color: "#111827",
          marginBottom: 12,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function SelectButton({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flex: 1,
        backgroundColor: active ? "#081534" : "rgba(255,255,255,0.72)",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#d1d5db",
        borderRadius: 16,
        paddingVertical: 13,
        paddingHorizontal: 10,
        alignItems: "center",
      }}
    >
      <Text
        style={{
          color: active ? "#fff" : "#111827",
          fontWeight: "800",
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function sanitizeStoragePath(path?: string | null) {
  if (!path) return "";
  return String(path).trim().replace(/^\/+/, "");
}

function getPublicImageUrl(path?: string | null, updatedAt?: string | null) {
  const cleanPath = sanitizeStoragePath(path);
  if (!cleanPath) return "";

  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    const version = updatedAt
      ? encodeURIComponent(updatedAt)
      : encodeURIComponent(cleanPath);
    return `${cleanPath}${cleanPath.includes("?") ? "&" : "?"}v=${version}`;
  }

  const { data } = supabase.storage
    .from(MAGAZINE_IMAGES_BUCKET)
    .getPublicUrl(cleanPath);

  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt
    ? encodeURIComponent(updatedAt)
    : encodeURIComponent(cleanPath);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

async function ensureBucketExists() {
  const { data, error } = await supabase.storage.listBuckets();

  if (error) {
    throw new Error(`Could not read storage buckets: ${error.message}`);
  }

  const exists = (data || []).some(
    (bucket) => bucket.name === MAGAZINE_IMAGES_BUCKET
  );

  if (!exists) {
    throw new Error(
      `Storage bucket '${MAGAZINE_IMAGES_BUCKET}' does not exist. Please create it in Supabase Storage first.`
    );
  }
}

async function fileUriToArrayBuffer(uri: string) {
  const response = await fetch(uri);

  if (!response.ok) {
    throw new Error("Failed to read selected image.");
  }

  const buffer = await response.arrayBuffer();

  if (!buffer || buffer.byteLength <= 0) {
    throw new Error("Selected image is empty. Please pick the image again.");
  }

  return buffer;
}

function normalizeMimeType(fileName?: string | null, mimeType?: string | null) {
  const lowerName = String(fileName || "").toLowerCase();
  const lowerMime = String(mimeType || "").toLowerCase();

  if (lowerMime.includes("png") || lowerName.endsWith(".png")) {
    return { extension: "png", contentType: "image/png" };
  }

  if (lowerMime.includes("webp") || lowerName.endsWith(".webp")) {
    return { extension: "webp", contentType: "image/webp" };
  }

  return { extension: "jpg", contentType: "image/jpeg" };
}

export default function MagazineCreateScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [errorText, setErrorText] = useState("");

  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<"draft" | "published" | "archived">(
    "draft"
  );
  const [visibility, setVisibility] = useState<"internal" | "client" | "public">(
    "public"
  );

  const [coverImage, setCoverImage] = useState<PickedImage | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [uploadedCoverPath, setUploadedCoverPath] = useState("");
  const [uploadedAt, setUploadedAt] = useState<string>("");

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let membershipQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1);

      if (savedCompanyId) {
        membershipQuery = membershipQuery.eq("company_id", savedCompanyId);
      }

      const { data: memberRow, error: memberError } =
        await membershipQuery.maybeSingle();

      if (memberError || !memberRow) {
        setErrorText(
          memberError?.message || "No active company membership found."
        );
        setLoading(false);
        return;
      }

      setMembership(memberRow as CompanyMemberRow);
      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const previewTitle = useMemo(() => {
    return title.trim() || "Untitled Magazine";
  }, [title]);

  const previewSubtitle = useMemo(() => {
    return subtitle.trim() || "No subtitle yet";
  }, [subtitle]);

  const effectivePreviewUrl = useMemo(() => {
    if (previewUrl) return previewUrl;
    if (uploadedCoverPath) return getPublicImageUrl(uploadedCoverPath, uploadedAt);
    return "";
  }, [previewUrl, uploadedCoverPath, uploadedAt]);

  const pickFromGallery = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow photo library access.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [3, 4],
        quality: 1,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset?.uri) return;

      const normalized = normalizeMimeType(asset.fileName, asset.mimeType);

      setCoverImage({
        uri: asset.uri,
        fileName:
          asset.fileName || `magazine-cover-${Date.now()}.${normalized.extension}`,
        mimeType: normalized.contentType,
      });

      setPreviewUrl(asset.uri);
      setUploadedCoverPath("");
      setUploadedAt("");
    } catch (error: any) {
      Alert.alert("Image Error", error?.message || "Failed to select image.");
    }
  };

  const takePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();

      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow camera access.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [3, 4],
        quality: 1,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset?.uri) return;

      const normalized = normalizeMimeType(asset.fileName, asset.mimeType);

      setCoverImage({
        uri: asset.uri,
        fileName:
          asset.fileName || `magazine-cover-${Date.now()}.${normalized.extension}`,
        mimeType: normalized.contentType,
      });

      setPreviewUrl(asset.uri);
      setUploadedCoverPath("");
      setUploadedAt("");
    } catch (error: any) {
      Alert.alert("Camera Error", error?.message || "Failed to take photo.");
    }
  };

  const removeCoverImage = () => {
    setCoverImage(null);
    setPreviewUrl("");
    setUploadedCoverPath("");
    setUploadedAt("");
  };

  const uploadCoverImage = async ({
    magazineId,
    companyId,
  }: {
    magazineId: string;
    companyId: string;
  }) => {
    if (!coverImage) return null;

    await ensureBucketExists();

    const normalized = normalizeMimeType(coverImage.fileName, coverImage.mimeType);
    const path = sanitizeStoragePath(
      `${companyId}/${magazineId}/cover-${Date.now()}.${normalized.extension}`
    );

    const fileBuffer = await fileUriToArrayBuffer(coverImage.uri);

    if (fileBuffer.byteLength <= 0) {
      throw new Error("Selected image has no data.");
    }

    const { error: uploadError } = await supabase.storage
      .from(MAGAZINE_IMAGES_BUCKET)
      .upload(path, fileBuffer, {
        contentType: normalized.contentType,
        upsert: true,
        cacheControl: "3600",
      });

    if (uploadError) {
      throw new Error(uploadError.message);
    }

    return path;
  };

  const saveMagazine = async () => {
    if (!membership) {
      Alert.alert("Missing", "Company membership not found.");
      return;
    }

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      Alert.alert("Missing title", "Please enter the magazine title.");
      return;
    }

    try {
      setSaving(true);

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (!uid) {
        setSaving(false);
        Alert.alert("No user", "No logged in user found.");
        return;
      }

      const nowIso = new Date().toISOString();

      const { data: insertedMagazine, error: insertError } = await supabase
        .from("work_magazines")
        .insert({
          company_id: membership.company_id,
          title: trimmedTitle,
          subtitle: subtitle.trim() || null,
          description: description.trim() || null,
          status,
          visibility,
          total_pages: 0,
          created_by: uid,
          updated_at: nowIso,
        })
        .select("id")
        .single();

      if (insertError || !insertedMagazine) {
        setSaving(false);
        Alert.alert(
          "Create failed",
          insertError?.message || "Could not create magazine."
        );
        return;
      }

      let finalCoverPath: string | null = null;

      if (coverImage) {
        finalCoverPath = await uploadCoverImage({
          magazineId: insertedMagazine.id,
          companyId: membership.company_id,
        });

        if (finalCoverPath) {
          const coverUpdatedAt = new Date().toISOString();

          const { error: updateError } = await supabase
            .from("work_magazines")
            .update({
              cover_image_path: finalCoverPath,
              updated_at: coverUpdatedAt,
            })
            .eq("id", insertedMagazine.id);

          if (updateError) {
            setSaving(false);
            Alert.alert("Cover save failed", updateError.message);
            return;
          }

          setUploadedCoverPath(finalCoverPath);
          setUploadedAt(coverUpdatedAt);
        }
      }

      setSaving(false);

      Alert.alert("Success", "Magazine created successfully.", [
        {
          text: "Open Magazine",
          onPress: () =>
            router.replace({
              pathname: "/company-stack/magazine/[magazineId]",
              params: { magazineId: insertedMagazine.id },
            }),
        },
      ]);
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message ?? "Something went wrong.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "#f3f4f6" }}
      >
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading magazine form...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: "#f3f4f6" }}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 18,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company-stack/magazines");
          }}
          style={{
            alignSelf: "flex-start",
            marginBottom: 16,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: "rgba(255,255,255,0.82)",
            borderWidth: 1,
            borderColor: "#e5e7eb",
          }}
        >
          <Text style={{ fontWeight: "800", color: "#111827" }}>← Back</Text>
        </Pressable>

        <Text
          style={{
            fontSize: 32,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          Create Magazine
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Create a catalog, product book, or searchable magazine for your company.
        </Text>

        <Card title="Cover Image">
          <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
            <Pressable
              onPress={takePhoto}
              style={{
                flex: 1,
                backgroundColor: "#081534",
                borderRadius: 16,
                paddingVertical: 14,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 15 }}>
                Take Photo
              </Text>
            </Pressable>

            <Pressable
              onPress={pickFromGallery}
              style={{
                flex: 1,
                backgroundColor: "rgba(255,255,255,0.82)",
                borderRadius: 16,
                paddingVertical: 14,
                alignItems: "center",
                borderWidth: 1,
                borderColor: "#cbd5e1",
              }}
            >
              <Text style={{ color: "#081534", fontWeight: "800", fontSize: 15 }}>
                Gallery
              </Text>
            </Pressable>
          </View>

          {effectivePreviewUrl ? (
            <View>
              <Image
                source={{ uri: effectivePreviewUrl }}
                style={{
                  width: "100%",
                  height: 260,
                  borderRadius: 20,
                  backgroundColor: "#e5e7eb",
                  marginBottom: 12,
                }}
                resizeMode="cover"
              />

              <Pressable
                onPress={removeCoverImage}
                style={{
                  alignSelf: "flex-start",
                  backgroundColor: "rgba(254,226,226,0.85)",
                  borderRadius: 12,
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  borderWidth: 1,
                  borderColor: "#fecaca",
                }}
              >
                <Text style={{ color: "#991b1b", fontWeight: "800" }}>
                  Remove Cover
                </Text>
              </Pressable>
            </View>
          ) : (
            <View
              style={{
                width: "100%",
                height: 220,
                borderRadius: 20,
                backgroundColor: "rgba(238,242,247,0.95)",
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 20,
              }}
            >
              <Text
                style={{
                  color: "#64748b",
                  fontWeight: "800",
                  fontSize: 16,
                  marginBottom: 6,
                }}
              >
                No cover image yet
              </Text>
              <Text
                style={{
                  color: "#94a3b8",
                  textAlign: "center",
                  lineHeight: 20,
                }}
              >
                Add a strong cover image so the magazine can show properly in market.
              </Text>
            </View>
          )}
        </Card>

        <Card title="Magazine Details">
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Magazine title"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "rgba(255,255,255,0.82)",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={subtitle}
            onChangeText={setSubtitle}
            placeholder="Subtitle"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "rgba(255,255,255,0.82)",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Description"
            placeholderTextColor="#9ca3af"
            multiline
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "rgba(255,255,255,0.82)",
              fontSize: 16,
              color: "#111827",
              minHeight: 110,
              textAlignVertical: "top",
            }}
          />
        </Card>

        <Card title="Status">
          <View style={{ flexDirection: "row", gap: 10 }}>
            <SelectButton
              active={status === "draft"}
              label="draft"
              onPress={() => setStatus("draft")}
            />
            <SelectButton
              active={status === "published"}
              label="published"
              onPress={() => setStatus("published")}
            />
            <SelectButton
              active={status === "archived"}
              label="archived"
              onPress={() => setStatus("archived")}
            />
          </View>
        </Card>

        <Card title="Visibility">
          <View style={{ flexDirection: "row", gap: 10 }}>
            <SelectButton
              active={visibility === "internal"}
              label="internal"
              onPress={() => setVisibility("internal")}
            />
            <SelectButton
              active={visibility === "client"}
              label="client"
              onPress={() => setVisibility("client")}
            />
            <SelectButton
              active={visibility === "public"}
              label="public"
              onPress={() => setVisibility("public")}
            />
          </View>
        </Card>

        <Card title="Preview">
          {effectivePreviewUrl ? (
            <Image
              source={{ uri: effectivePreviewUrl }}
              style={{
                width: "100%",
                height: 220,
                borderRadius: 18,
                backgroundColor: "#e5e7eb",
                marginBottom: 14,
              }}
              resizeMode="cover"
            />
          ) : (
            <View
              style={{
                width: "100%",
                height: 220,
                borderRadius: 18,
                backgroundColor: "#081534",
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 20,
                marginBottom: 14,
              }}
            >
              <Text
                style={{
                  color: "#fff",
                  fontSize: 28,
                  fontWeight: "900",
                  textAlign: "center",
                  marginBottom: 8,
                }}
              >
                {previewTitle}
              </Text>
              <Text
                style={{
                  color: "#cbd5e1",
                  fontSize: 14,
                  fontWeight: "700",
                  textAlign: "center",
                }}
              >
                {previewSubtitle}
              </Text>
            </View>
          )}

          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Title: {previewTitle}
          </Text>
          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Subtitle: {previewSubtitle}
          </Text>
          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Status: {status}
          </Text>
          <Text style={{ color: "#374151" }}>
            Visibility: {visibility}
          </Text>
        </Card>

        <Pressable
          onPress={saveMagazine}
          disabled={saving}
          style={{
            backgroundColor: saving ? "#94a3b8" : "#081534",
            borderRadius: 18,
            paddingVertical: 16,
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
              Save Magazine
            </Text>
          )}
        </Pressable>

        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "rgba(254,242,242,0.92)",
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
