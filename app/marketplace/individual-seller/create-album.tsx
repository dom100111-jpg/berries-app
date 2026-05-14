import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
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

type SellerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
  email?: string | null;
};

type AlbumRow = {
  id: string;
  seller_id: string;
  title?: string | null;
  description?: string | null;
  visibility?: "internal" | "public" | "client" | string | null;
  company_id?: string | null;
  status?: "active" | "draft" | "archived" | string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

function ChoicePill({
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
      style={[styles.choicePill, active && styles.choicePillActive]}
    >
      <Text style={[styles.choicePillText, active && styles.choicePillTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function CreateAlbumScreen() {
  const params = useLocalSearchParams<{
    editAlbumId?: string | string[];
    productId?: string | string[];
  }>();

  const editAlbumId = Array.isArray(params.editAlbumId)
    ? params.editAlbumId[0]
    : params.editAlbumId;

  const productId = Array.isArray(params.productId)
    ? params.productId[0]
    : params.productId;

  const isEditing = !!editAlbumId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<"internal" | "public" | "client">(
    "client"
  );
  const [status, setStatus] = useState<"draft" | "active" | "archived">("draft");

  const sellerLabel = useMemo(() => {
    if (!sellerProfile) return "Seller";
    return (
      sellerProfile.store_name ||
      sellerProfile.display_name ||
      sellerProfile.email ||
      "Seller"
    );
  }, [sellerProfile]);

  const loadSellerAndAlbum = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const user = authData.user;
      if (!user) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: sellerRow, error: sellerError } = await supabase
        .from("seller_profiles")
        .select("id, user_id, display_name, store_name, email")
        .eq("user_id", user.id)
        .maybeSingle();

      if (sellerError) {
        setErrorText(sellerError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!sellerRow) {
        setErrorText("No seller profile found. Please create your seller profile first.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeSeller = sellerRow as SellerProfileRow;
      setSellerProfile(safeSeller);

      if (editAlbumId) {
        const { data: albumRow, error: albumError } = await supabase
          .from("marketplace_albums")
          .select(
            "id, seller_id, title, description, visibility, company_id, status, created_at, updated_at"
          )
          .eq("id", editAlbumId)
          .eq("seller_id", safeSeller.id)
          .maybeSingle();

        if (albumError) {
          setErrorText(albumError.message);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        if (!albumRow) {
          setErrorText("Album not found.");
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const safeAlbum = albumRow as AlbumRow;

        setTitle(safeAlbum.title || "");
        setDescription(safeAlbum.description || "");
        setVisibility(
          safeAlbum.visibility === "public" || safeAlbum.visibility === "internal"
            ? safeAlbum.visibility
            : "client"
        );
        setStatus(
          safeAlbum.status === "active" || safeAlbum.status === "archived"
            ? safeAlbum.status
            : "draft"
        );
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load album form.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [editAlbumId]);

  useEffect(() => {
    loadSellerAndAlbum();
  }, [loadSellerAndAlbum]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadSellerAndAlbum();
  }, [loadSellerAndAlbum]);

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace("/marketplace/individual-seller/albums");
  };

  const saveAlbum = async () => {
    if (!sellerProfile?.id) {
      Alert.alert("Seller profile needed", "Please create your seller profile first.");
      return;
    }

    if (!title.trim()) {
      Alert.alert("Album title required", "Please enter the album title.");
      return;
    }

    try {
      setSaving(true);

      const payload = {
        seller_id: sellerProfile.id,
        title: title.trim(),
        description: description.trim() || null,
        visibility,
        company_id: null,
        status,
        updated_at: new Date().toISOString(),
      };

      if (isEditing && editAlbumId) {
        const { error } = await supabase
          .from("marketplace_albums")
          .update(payload)
          .eq("id", editAlbumId)
          .eq("seller_id", sellerProfile.id);

        if (error) {
          Alert.alert("Save failed", error.message);
          setSaving(false);
          return;
        }

        setSaving(false);
        Alert.alert("Updated", "Album updated successfully.", [
          {
            text: "Open Albums",
            onPress: () => router.replace("/marketplace/individual-seller/albums"),
          },
        ]);
        return;
      }

      const { data, error } = await supabase
        .from("marketplace_albums")
        .insert({
          ...payload,
          created_at: new Date().toISOString(),
        })
        .select("id")
        .single();

      if (error || !data?.id) {
        Alert.alert("Create failed", error?.message || "Could not create album.");
        setSaving(false);
        return;
      }

      if (productId) {
        const { error: linkError } = await supabase
          .from("marketplace_products")
          .update({
            album_id: data.id,
            updated_at: new Date().toISOString(),
          })
          .eq("id", productId)
          .eq("seller_id", sellerProfile.id);

        if (linkError) {
          Alert.alert(
            "Album created",
            `Album was created, but product could not be linked: ${linkError.message}`
          );
          setSaving(false);
          return;
        }
      }

      setSaving(false);

      Alert.alert(
        "Created",
        productId
          ? "Album created and product added to it successfully."
          : "Album created successfully.",
        [
          {
            text: "Open Album",
            onPress: () =>
              router.replace({
                pathname: "/marketplace/individual-seller/album/[albumId]",
                params: { albumId: data.id },
              }),
          },
          {
            text: "Albums",
            onPress: () => router.replace("/marketplace/individual-seller/albums"),
          },
        ]
      );
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message || "Could not save album.");
    }
  };

  const visibilityNote =
    visibility === "internal"
      ? "Internal albums stay private to you."
      : visibility === "public"
      ? "Public albums can be visible in your public seller market."
      : "Client albums go into your company/catalog space for buyers who open your seller catalog.";

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>
            {isEditing ? "Loading album..." : "Preparing album..."}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!sellerProfile) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Seller Profile Needed</Text>
          <Text style={styles.emptyText}>
            Create your seller profile first before creating albums.
          </Text>

          {!!errorText ? <Text style={styles.errorTextOnly}>{errorText}</Text> : null}

          <Pressable
            onPress={() => router.push("/marketplace/seller-profile")}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Open Seller Profile</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          <Pressable onPress={goBack} style={styles.backButton}>
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <Text style={styles.pageTitle}>
            {isEditing ? "Edit Album" : "Create Album"}
          </Text>
          <Text style={styles.pageSubtitle}>
            Build a clear selling shelf for {sellerLabel}.
          </Text>

          <View style={styles.heroBox}>
            <Text style={styles.heroMiniTitle}>
              {isEditing ? "UPDATE SELLER ALBUM" : "NEW SELLER ALBUM"}
            </Text>
            <Text style={styles.heroTitle}>
              {title.trim() || (isEditing ? "Album" : "New Album")}
            </Text>
            <Text style={styles.heroText}>{visibilityNote}</Text>
          </View>

          <Card title="Album Details">
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Album title"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Short album note"
              placeholderTextColor="#9ca3af"
              style={[styles.input, styles.textArea]}
              multiline
              textAlignVertical="top"
            />
          </Card>

          <Card title="Visibility">
            <View style={styles.choicesWrap}>
              <ChoicePill
                label="Internal"
                active={visibility === "internal"}
                onPress={() => setVisibility("internal")}
              />
              <ChoicePill
                label="Public"
                active={visibility === "public"}
                onPress={() => setVisibility("public")}
              />
              <ChoicePill
                label="Client"
                active={visibility === "client"}
                onPress={() => setVisibility("client")}
              />
            </View>

            <Text style={styles.helpText}>{visibilityNote}</Text>
          </Card>

          <Card title="Album Photos">
            <Text style={styles.helpTextNoTop}>
              This screen is currently creating the album container only.
            </Text>
            <Text style={styles.helpTextSmall}>
              Album camera/photo upload is not in this file yet, so after creation
              you will need the album pages/images flow or a cover upload flow.
            </Text>
          </Card>

          <Card title="Album Status">
            <View style={styles.choicesWrap}>
              <ChoicePill
                label="Draft"
                active={status === "draft"}
                onPress={() => setStatus("draft")}
              />
              <ChoicePill
                label="Active"
                active={status === "active"}
                onPress={() => setStatus("active")}
              />
              <ChoicePill
                label="Archived"
                active={status === "archived"}
                onPress={() => setStatus("archived")}
              />
            </View>

            <Text style={styles.helpText}>
              Draft keeps it quiet. Active makes it ready. Archived hides it from current use.
            </Text>
          </Card>

          <Card title="Actions">
            <View style={styles.actionColumn}>
              <Pressable
                onPress={saveAlbum}
                disabled={saving}
                style={[styles.primaryButton, saving && { opacity: 0.7 }]}
              >
                <Text style={styles.primaryButtonText}>
                  {saving
                    ? "Please wait..."
                    : isEditing
                    ? "Save Album"
                    : "Create Album"}
                </Text>
              </Pressable>

              <Pressable onPress={goBack} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Cancel</Text>
              </Pressable>
            </View>
          </Card>

          {!!errorText ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Error</Text>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 30,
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
    fontWeight: "600",
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.78)",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  pageTitle: {
    fontSize: 32,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 6,
  },
  pageSubtitle: {
    fontSize: 15,
    lineHeight: 22,
    color: "#6b7280",
    marginBottom: 18,
  },
  heroBox: {
    backgroundColor: "#081534",
    borderRadius: 28,
    padding: 20,
    marginBottom: 16,
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 28,
    fontWeight: "900",
    marginBottom: 8,
  },
  heroText: {
    color: "#dbeafe",
    fontSize: 15,
    lineHeight: 22,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.78)",
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 16,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 14,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: "rgba(255,255,255,0.92)",
    fontSize: 15,
    color: "#111827",
    marginBottom: 12,
  },
  textArea: {
    minHeight: 110,
    paddingTop: 14,
  },
  choicesWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  choicePill: {
    backgroundColor: "#fff",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "#d1d5db",
  },
  choicePillActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  choicePillText: {
    color: "#111827",
    fontWeight: "800",
  },
  choicePillTextActive: {
    color: "#fff",
  },
  helpText: {
    color: "#64748b",
    lineHeight: 21,
    marginTop: 12,
  },
  helpTextNoTop: {
    color: "#64748b",
    lineHeight: 21,
  },
  helpTextSmall: {
    color: "#64748b",
    lineHeight: 20,
    marginTop: 8,
    fontSize: 13,
  },
  actionColumn: {
    gap: 10,
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 15,
  },
  secondaryButton: {
    backgroundColor: "rgba(255,255,255,0.7)",
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  secondaryButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 15,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
    textAlign: "center",
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 22,
    marginBottom: 14,
    textAlign: "center",
  },
  errorTextOnly: {
    color: "#991b1b",
    lineHeight: 21,
    textAlign: "center",
    marginBottom: 14,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 24,
    padding: 18,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    lineHeight: 21,
  },
});