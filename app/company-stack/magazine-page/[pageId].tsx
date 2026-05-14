import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const MAGAZINE_IMAGES_BUCKET = "magazine-images";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type MagazineRow = {
  id: string;
  company_id: string;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  cover_image_path?: string | null;
  total_pages?: number | null;
  status?: string | null;
  visibility?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type MagazinePageRow = {
  id: string;
  company_id: string;
  magazine_id: string;
  page_number: number;
  title?: string | null;
  subtitle?: string | null;
  body?: string | null;
  product_id?: string | null;
  page_type?: string | null;
  status_label?: string | null;
  hero_image_path?: string | null;
  search_keywords?: string | null;
  metadata_json?: Record<string, any> | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type WorkProductRow = {
  id: string;
  name?: string | null;
  product_name?: string | null;
  title?: string | null;
  item_name?: string | null;
  category?: string | null;
  status?: string | null;
};

type PageImageRow = {
  id: string;
  company_id: string;
  magazine_id: string;
  page_id: string;
  image_path: string;
  position: number;
  caption?: string | null;
  is_primary: boolean;
  created_by?: string | null;
  created_at?: string | null;
};

type PickedImage = {
  uri: string;
  fileName: string;
  mimeType: string;
};

const PAGE_TYPES = [
  "cover",
  "intro",
  "product",
  "gallery",
  "specification",
  "pricing",
  "stock",
  "history",
  "contact",
  "closing",
] as const;

function getPublicImageUrl(path?: string | null) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  const { data } = supabase.storage.from(MAGAZINE_IMAGES_BUCKET).getPublicUrl(path);
  return data.publicUrl || "";
}

function Card({
  title,
  children,
  right,
}: {
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "#fff",
        borderRadius: 24,
        padding: 20,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 16,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 12,
          gap: 12,
        }}
      >
        <Text
          style={{
            fontSize: 18,
            fontWeight: "900",
            color: "#111827",
            flex: 1,
          }}
        >
          {title}
        </Text>
        {right}
      </View>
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
        backgroundColor: active ? "#081534" : "#fff",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#d1d5db",
        borderRadius: 14,
        paddingVertical: 12,
        paddingHorizontal: 12,
        marginRight: 10,
        marginBottom: 10,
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

function StatusPill({ label }: { label: string }) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderWidth: 1,
        borderColor: "#cbd5e1",
        backgroundColor: "#f8fafc",
      }}
    >
      <Text
        style={{
          color: "#334155",
          fontSize: 12,
          fontWeight: "900",
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function getProductTitle(product?: WorkProductRow | null) {
  if (!product) return "Unlinked";
  return (
    product.product_name ||
    product.name ||
    product.title ||
    product.item_name ||
    "Untitled Product"
  );
}

export default function MagazinePageDetailScreen() {
  const params = useLocalSearchParams<{ pageId?: string | string[] }>();
  const pageId = Array.isArray(params.pageId) ? params.pageId[0] : params.pageId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingHero, setSavingHero] = useState(false);
  const [addingImage, setAddingImage] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [magazine, setMagazine] = useState<MagazineRow | null>(null);
  const [page, setPage] = useState<MagazinePageRow | null>(null);
  const [products, setProducts] = useState<WorkProductRow[]>([]);
  const [pageImages, setPageImages] = useState<PageImageRow[]>([]);

  const [pageNumber, setPageNumber] = useState("");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [body, setBody] = useState("");
  const [pageType, setPageType] =
    useState<(typeof PAGE_TYPES)[number]>("product");
  const [statusLabel, setStatusLabel] = useState("");
  const [searchKeywords, setSearchKeywords] = useState("");
  const [linkedProductId, setLinkedProductId] = useState("");

  const loadData = useCallback(async () => {
    if (!pageId) {
      setErrorText("Missing page id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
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
        setErrorText(memberError?.message || "No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembership = memberRow as CompanyMemberRow;
      setMembership(safeMembership);

      const { data: pageRow, error: pageError } = await supabase
        .from("work_magazine_pages")
        .select(
          "id, company_id, magazine_id, page_number, title, subtitle, body, product_id, page_type, status_label, hero_image_path, search_keywords, metadata_json, created_by, created_at, updated_at"
        )
        .eq("id", pageId)
        .eq("company_id", safeMembership.company_id)
        .maybeSingle();

      if (pageError) {
        setErrorText(pageError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!pageRow) {
        setErrorText("Page not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safePage = pageRow as MagazinePageRow;
      setPage(safePage);

      setPageNumber(String(safePage.page_number || ""));
      setTitle(safePage.title || "");
      setSubtitle(safePage.subtitle || "");
      setBody(safePage.body || "");
      setPageType(
        PAGE_TYPES.includes((safePage.page_type as any) || "product")
          ? ((safePage.page_type as (typeof PAGE_TYPES)[number]) || "product")
          : "product"
      );
      setStatusLabel(safePage.status_label || "");
      setSearchKeywords(safePage.search_keywords || "");
      setLinkedProductId(safePage.product_id || "");

      const { data: magazineRow } = await supabase
        .from("work_magazines")
        .select(
          "id, company_id, title, subtitle, description, cover_image_path, total_pages, status, visibility, created_by, created_at, updated_at"
        )
        .eq("id", safePage.magazine_id)
        .maybeSingle();

      setMagazine((magazineRow as MagazineRow) || null);

      const { data: productRows } = await supabase
        .from("work_products")
        .select("id, name, product_name, title, item_name, category, status")
        .eq("company_id", safeMembership.company_id)
        .order("updated_at", { ascending: false });

      setProducts((productRows as WorkProductRow[]) ?? []);

      const { data: imageRows, error: imageError } = await supabase
        .from("work_magazine_page_images")
        .select(
          "id, company_id, magazine_id, page_id, image_path, position, caption, is_primary, created_by, created_at"
        )
        .eq("page_id", safePage.id)
        .order("position", { ascending: true });

      if (imageError) {
        setErrorText(imageError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setPageImages((imageRows as PageImageRow[]) ?? []);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [pageId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const linkedProduct = useMemo(() => {
    return products.find((item) => item.id === linkedProductId) || null;
  }, [products, linkedProductId]);

  const heroUrl = useMemo(() => getPublicImageUrl(page?.hero_image_path), [page]);

  const uploadImageToStorage = async ({
    image,
    suffix,
  }: {
    image: PickedImage;
    suffix: string;
  }) => {
    if (!page || !membership) throw new Error("Page not loaded.");

    const extension = image.fileName.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${membership.company_id}/${page.magazine_id}/${page.id}/${suffix}-${Date.now()}.${extension}`;

    const response = await fetch(image.uri);
    const blob = await response.blob();

    const { error: uploadError } = await supabase.storage
      .from(MAGAZINE_IMAGES_BUCKET)
      .upload(path, blob, {
        contentType: image.mimeType,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(uploadError.message);
    }

    return path;
  };

  const chooseImage = async (mode: "camera" | "gallery") => {
    if (mode === "camera") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow camera access.");
        return null;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.9,
        aspect: [4, 3],
      });

      if (result.canceled) return null;
      const asset = result.assets[0];
      if (!asset?.uri) return null;

      return {
        uri: asset.uri,
        fileName: asset.fileName || `magazine-image-${Date.now()}.jpg`,
        mimeType: asset.mimeType || "image/jpeg",
      } as PickedImage;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Please allow photo library access.");
      return null;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.9,
      aspect: [4, 3],
    });

    if (result.canceled) return null;
    const asset = result.assets[0];
    if (!asset?.uri) return null;

    return {
      uri: asset.uri,
      fileName: asset.fileName || `magazine-image-${Date.now()}.jpg`,
      mimeType: asset.mimeType || "image/jpeg",
    } as PickedImage;
  };

  const saveChanges = async () => {
    if (!page || !membership) return;

    const pageNumberValue = Number(pageNumber || 0);
    if (!Number.isFinite(pageNumberValue) || pageNumberValue <= 0) {
      Alert.alert("Invalid page", "Please enter a valid page number.");
      return;
    }

    if (!title.trim()) {
      Alert.alert("Missing title", "Please enter the page title.");
      return;
    }

    try {
      setSaving(true);

      const metadata = {
        ...(page.metadata_json || {}),
        linked_product_id: linkedProductId || null,
      };

      const { error } = await supabase
        .from("work_magazine_pages")
        .update({
          page_number: pageNumberValue,
          title: title.trim(),
          subtitle: subtitle.trim() || null,
          body: body.trim() || null,
          product_id: linkedProductId || null,
          page_type: pageType,
          status_label: statusLabel.trim() || null,
          search_keywords: searchKeywords.trim() || null,
          metadata_json: metadata,
          updated_at: new Date().toISOString(),
        })
        .eq("id", page.id);

      if (error) {
        setSaving(false);
        Alert.alert("Save failed", error.message);
        return;
      }

      if (magazine) {
        const { data: allPages } = await supabase
          .from("work_magazine_pages")
          .select("page_number")
          .eq("magazine_id", magazine.id);

        const maxPage = Math.max(
          0,
          ...((allPages as { page_number: number }[] | null)?.map((p) => Number(p.page_number || 0)) || [])
        );

        await supabase
          .from("work_magazines")
          .update({
            total_pages: maxPage,
            updated_at: new Date().toISOString(),
          })
          .eq("id", magazine.id);
      }

      setSaving(false);
      await loadData();
      Alert.alert("Saved", "Page updated successfully.");
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message || "Could not save page.");
    }
  };

  const replaceHeroImage = async (mode: "camera" | "gallery") => {
    if (!page || !membership) return;

    try {
      const picked = await chooseImage(mode);
      if (!picked) return;

      setSavingHero(true);

      const path = await uploadImageToStorage({
        image: picked,
        suffix: "hero",
      });

      const { error: updatePageError } = await supabase
        .from("work_magazine_pages")
        .update({
          hero_image_path: path,
          updated_at: new Date().toISOString(),
        })
        .eq("id", page.id);

      if (updatePageError) {
        setSavingHero(false);
        Alert.alert("Hero update failed", updatePageError.message);
        return;
      }

      const existingPrimary = pageImages.find((img) => img.is_primary);

      if (existingPrimary) {
        await supabase
          .from("work_magazine_page_images")
          .update({
            image_path: path,
            caption: title.trim() || existingPrimary.caption || null,
          })
          .eq("id", existingPrimary.id);
      } else {
        await supabase.from("work_magazine_page_images").insert({
          company_id: membership.company_id,
          magazine_id: page.magazine_id,
          page_id: page.id,
          image_path: path,
          position: 1,
          caption: title.trim() || null,
          is_primary: true,
          created_by: membership.user_id,
        });
      }

      setSavingHero(false);
      await loadData();
      Alert.alert("Updated", "Hero image updated.");
    } catch (err: any) {
      setSavingHero(false);
      Alert.alert("Error", err?.message || "Could not update hero image.");
    }
  };

  const addExtraImage = async (mode: "camera" | "gallery") => {
    if (!page || !membership) return;

    try {
      const picked = await chooseImage(mode);
      if (!picked) return;

      setAddingImage(true);

      const path = await uploadImageToStorage({
        image: picked,
        suffix: "extra",
      });

      const nextPosition =
        pageImages.length > 0
          ? Math.max(...pageImages.map((img) => Number(img.position || 0))) + 1
          : 1;

      const { error } = await supabase.from("work_magazine_page_images").insert({
        company_id: membership.company_id,
        magazine_id: page.magazine_id,
        page_id: page.id,
        image_path: path,
        position: nextPosition,
        caption: title.trim() || null,
        is_primary: false,
        created_by: membership.user_id,
      });

      if (error) {
        setAddingImage(false);
        Alert.alert("Add image failed", error.message);
        return;
      }

      setAddingImage(false);
      await loadData();
      Alert.alert("Added", "Extra page image added.");
    } catch (err: any) {
      setAddingImage(false);
      Alert.alert("Error", err?.message || "Could not add image.");
    }
  };

  const removePageImage = async (image: PageImageRow) => {
    Alert.alert("Remove Image", "Do you want to remove this page image?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            const { error } = await supabase
              .from("work_magazine_page_images")
              .delete()
              .eq("id", image.id);

            if (error) {
              Alert.alert("Delete failed", error.message);
              return;
            }

            if (image.is_primary && page) {
              await supabase
                .from("work_magazine_pages")
                .update({
                  hero_image_path: null,
                  updated_at: new Date().toISOString(),
                })
                .eq("id", page.id);
            }

            await loadData();
            Alert.alert("Removed", "Image removed.");
          } catch (err: any) {
            Alert.alert("Error", err?.message || "Could not remove image.");
          }
        },
      },
    ]);
  };

  const deletePage = async () => {
    if (!page || !magazine) return;

    Alert.alert(
      "Delete Page",
      "Are you sure you want to delete this page? This action cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const { error } = await supabase
                .from("work_magazine_pages")
                .delete()
                .eq("id", page.id);

              if (error) {
                Alert.alert("Delete failed", error.message);
                return;
              }

              const { data: remainingPages } = await supabase
                .from("work_magazine_pages")
                .select("page_number")
                .eq("magazine_id", magazine.id);

              const maxPage = Math.max(
                0,
                ...((remainingPages as { page_number: number }[] | null)?.map((p) => Number(p.page_number || 0)) || [])
              );

              await supabase
                .from("work_magazines")
                .update({
                  total_pages: maxPage,
                  updated_at: new Date().toISOString(),
                })
                .eq("id", magazine.id);

              Alert.alert("Deleted", "Page deleted successfully.", [
                {
                  text: "Back to Magazine",
                  onPress: () =>
                    router.replace({
                      pathname: "/company-stack/magazine/[magazineId]",
                      params: { magazineId: magazine.id },
                    }),
                },
              ]);
            } catch (err: any) {
              Alert.alert("Error", err?.message || "Could not delete page.");
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "#f3f4f6" }}
      >
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading page...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!page) {
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "#f3f4f6" }}
      >
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Text
            style={{
              fontSize: 20,
              fontWeight: "900",
              color: "#111827",
              marginBottom: 10,
            }}
          >
            Page not found
          </Text>

          {!!errorText && (
            <Text style={{ color: "#7f1d1d", textAlign: "center", marginBottom: 16 }}>
              {errorText}
            </Text>
          )}

          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company-stack/magazines");
            }}
            style={{
              backgroundColor: "#081534",
              paddingHorizontal: 18,
              paddingVertical: 12,
              borderRadius: 14,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900" }}>Go Back</Text>
          </Pressable>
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
          paddingHorizontal: 20,
          paddingTop: 20,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else if (magazine) {
              router.replace({
                pathname: "/company-stack/magazine/[magazineId]",
                params: { magazineId: magazine.id },
              });
            } else {
              router.replace("/company-stack/magazines");
            }
          }}
          style={{
            alignSelf: "flex-start",
            marginBottom: 16,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: "#fff",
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
          Manage Page
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Edit page details, replace hero image, add more images, or delete the page.
        </Text>

        <Card
          title={`Page ${page.page_number}`}
          right={<StatusPill label={page.page_type || "page"} />}
        >
          <Text
            style={{
              color: "#111827",
              fontWeight: "900",
              fontSize: 18,
              marginBottom: 6,
            }}
          >
            {page.title || "Untitled Page"}
          </Text>
          <Text style={{ color: "#64748b", marginBottom: 10 }}>
            {magazine?.title || "Magazine"}
          </Text>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {magazine ? (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/magazine/[magazineId]",
                    params: { magazineId: magazine.id },
                  })
                }
                style={{
                  backgroundColor: "#081534",
                  borderRadius: 12,
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "800" }}>
                  Open Magazine
                </Text>
              </Pressable>
            ) : null}

            {magazine ? (
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/magazine-reader/[magazineId]",
                    params: { magazineId: magazine.id, page: String(page.page_number) },
                  })
                }
                style={{
                  backgroundColor: "#fff",
                  borderRadius: 12,
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  borderWidth: 1,
                  borderColor: "#cbd5e1",
                }}
              >
                <Text style={{ color: "#081534", fontWeight: "800" }}>
                  Read This Page
                </Text>
              </Pressable>
            ) : null}
          </View>
        </Card>

        <Card title="Hero Image">
          {heroUrl ? (
            <Image
              source={{ uri: heroUrl }}
              style={{
                width: "100%",
                height: 230,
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
                height: 190,
                borderRadius: 18,
                backgroundColor: "#eef2f7",
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 20,
                marginBottom: 14,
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
                No hero image yet
              </Text>
            </View>
          )}

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Pressable
              onPress={() => replaceHeroImage("camera")}
              disabled={savingHero}
              style={{
                backgroundColor: savingHero ? "#94a3b8" : "#081534",
                borderRadius: 14,
                paddingVertical: 12,
                paddingHorizontal: 14,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>
                {savingHero ? "Working..." : "Take Hero Photo"}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => replaceHeroImage("gallery")}
              disabled={savingHero}
              style={{
                backgroundColor: "#fff",
                borderRadius: 14,
                paddingVertical: 12,
                paddingHorizontal: 14,
                borderWidth: 1,
                borderColor: "#cbd5e1",
              }}
            >
              <Text style={{ color: "#081534", fontWeight: "800" }}>
                Gallery Hero
              </Text>
            </Pressable>
          </View>
        </Card>

        <Card title="Page Details">
          <TextInput
            value={pageNumber}
            onChangeText={setPageNumber}
            keyboardType="number-pad"
            placeholder="Page number"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Page title"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={subtitle}
            onChangeText={setSubtitle}
            placeholder="Page subtitle"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder="Page body"
            placeholderTextColor="#9ca3af"
            multiline
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              minHeight: 120,
              textAlignVertical: "top",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={statusLabel}
            onChangeText={setStatusLabel}
            placeholder="Status label"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={searchKeywords}
            onChangeText={setSearchKeywords}
            placeholder="Search keywords"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
            }}
          />
        </Card>

        <Card title="Page Type">
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {PAGE_TYPES.map((type) => (
              <SelectButton
                key={type}
                active={pageType === type}
                label={type}
                onPress={() => setPageType(type)}
              />
            ))}
          </View>
        </Card>

        <Card title="Linked Product">
          {products.length === 0 ? (
            <Text style={{ color: "#6b7280" }}>No products found yet.</Text>
          ) : (
            <>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 4 }}
              >
                <SelectButton
                  active={linkedProductId === ""}
                  label="none"
                  onPress={() => setLinkedProductId("")}
                />

                {products.map((product) => (
                  <SelectButton
                    key={product.id}
                    active={linkedProductId === product.id}
                    label={getProductTitle(product)}
                    onPress={() => setLinkedProductId(product.id)}
                  />
                ))}
              </ScrollView>

              <View
                style={{
                  marginTop: 12,
                  backgroundColor: "#f8fafc",
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: "#e2e8f0",
                  padding: 14,
                }}
              >
                <Text
                  style={{
                    color: "#111827",
                    fontWeight: "800",
                    marginBottom: 6,
                  }}
                >
                  Selected Product
                </Text>
                <Text style={{ color: "#475569", lineHeight: 21 }}>
                  {linkedProduct ? getProductTitle(linkedProduct) : "No product linked"}
                </Text>
              </View>
            </>
          )}
        </Card>

        <Card title={`Page Images (${pageImages.length})`}>
          <View
            style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 14 }}
          >
            <Pressable
              onPress={() => addExtraImage("camera")}
              disabled={addingImage}
              style={{
                backgroundColor: addingImage ? "#94a3b8" : "#081534",
                borderRadius: 14,
                paddingVertical: 12,
                paddingHorizontal: 14,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>
                {addingImage ? "Working..." : "Take Extra Photo"}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => addExtraImage("gallery")}
              disabled={addingImage}
              style={{
                backgroundColor: "#fff",
                borderRadius: 14,
                paddingVertical: 12,
                paddingHorizontal: 14,
                borderWidth: 1,
                borderColor: "#cbd5e1",
              }}
            >
              <Text style={{ color: "#081534", fontWeight: "800" }}>
                Add From Gallery
              </Text>
            </Pressable>
          </View>

          {pageImages.length === 0 ? (
            <Text style={{ color: "#6b7280" }}>No page images yet.</Text>
          ) : (
            pageImages.map((image) => {
              const imageUrl = getPublicImageUrl(image.image_path);

              return (
                <View
                  key={image.id}
                  style={{
                    marginBottom: 14,
                    borderWidth: 1,
                    borderColor: "#e5e7eb",
                    borderRadius: 18,
                    overflow: "hidden",
                    backgroundColor: "#fff",
                  }}
                >
                  {imageUrl ? (
                    <Image
                      source={{ uri: imageUrl }}
                      style={{
                        width: "100%",
                        height: 200,
                        backgroundColor: "#e5e7eb",
                      }}
                      resizeMode="cover"
                    />
                  ) : null}

                  <View style={{ padding: 14 }}>
                    <Text
                      style={{
                        color: "#111827",
                        fontWeight: "800",
                        marginBottom: 6,
                      }}
                    >
                      {image.is_primary ? "Primary Image" : `Image ${image.position}`}
                    </Text>

                    <Text style={{ color: "#475569", marginBottom: 4 }}>
                      Position: {image.position}
                    </Text>

                    <Text style={{ color: "#475569", marginBottom: 10 }}>
                      Caption: {image.caption || "—"}
                    </Text>

                    <Pressable
                      onPress={() => removePageImage(image)}
                      style={{
                        alignSelf: "flex-start",
                        backgroundColor: "#fee2e2",
                        borderRadius: 12,
                        paddingVertical: 10,
                        paddingHorizontal: 14,
                        borderWidth: 1,
                        borderColor: "#fecaca",
                      }}
                    >
                      <Text style={{ color: "#991b1b", fontWeight: "800" }}>
                        Remove Image
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}
        </Card>

        <Card title="Page Info">
          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Created:{" "}
            {page.created_at ? new Date(page.created_at).toLocaleString() : "—"}
          </Text>
          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Updated:{" "}
            {page.updated_at ? new Date(page.updated_at).toLocaleString() : "—"}
          </Text>
          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Page ID: {page.id}
          </Text>
          {magazine ? (
            <Text style={{ color: "#374151" }}>
              Magazine: {magazine.title}
            </Text>
          ) : null}
        </Card>

        <Pressable
          onPress={saveChanges}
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
              Save Changes
            </Text>
          )}
        </Pressable>

        {magazine ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/company-stack/magazine-reader/[magazineId]",
                params: { magazineId: magazine.id, page: String(page.page_number) },
              })
            }
            style={{
              backgroundColor: "#fff",
              borderRadius: 18,
              paddingVertical: 16,
              alignItems: "center",
              marginBottom: 12,
              borderWidth: 1,
              borderColor: "#cbd5e1",
            }}
          >
            <Text style={{ color: "#081534", fontWeight: "900", fontSize: 16 }}>
              Open In Reader
            </Text>
          </Pressable>
        ) : null}

        <Pressable
          onPress={deletePage}
          style={{
            backgroundColor: "#fee2e2",
            borderRadius: 18,
            paddingVertical: 16,
            alignItems: "center",
            marginBottom: 12,
            borderWidth: 1,
            borderColor: "#fecaca",
          }}
        >
          <Text style={{ color: "#991b1b", fontWeight: "900", fontSize: 16 }}>
            Delete Page
          </Text>
        </Pressable>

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