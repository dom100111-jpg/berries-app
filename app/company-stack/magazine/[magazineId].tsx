import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../../src/lib/supabase";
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
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const MAGAZINE_IMAGES_BUCKET = "magazine-images";
const PRODUCT_IMAGES_BUCKET = "product-images";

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
  price?: number | string | null;
  currency?: string | null;
};

type ProductImageRow = {
  product_id: string;
  image_path: string;
  is_cover?: boolean | null;
  position?: number | null;
};

function sanitizePath(path?: string | null) {
  if (!path) return "";
  return String(path).trim().replace(/^\/+/, "");
}

function getStorageUrl(
  bucket: string,
  path?: string | null,
  updatedAt?: string | null
) {
  const cleanPath = sanitizePath(path);
  if (!cleanPath) return "";

  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    const version = updatedAt
      ? encodeURIComponent(updatedAt)
      : encodeURIComponent(cleanPath);
    return `${cleanPath}${cleanPath.includes("?") ? "&" : "?"}v=${version}`;
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(cleanPath);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt
    ? encodeURIComponent(updatedAt)
    : encodeURIComponent(cleanPath);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function getProductTitle(product?: WorkProductRow | null) {
  if (!product) return "Product";
  return (
    product.product_name ||
    product.name ||
    product.title ||
    product.item_name ||
    "Product"
  );
}

function formatMoney(value?: number | string | null, currency?: string | null) {
  const num = Number(value || 0);
  return `${currency || "SZL"} ${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
}

function StatusPill({
  label,
  tone = "default",
}: {
  label: string;
  tone?: "default" | "draft" | "published" | "archived";
}) {
  const toneStyle =
    tone === "published"
      ? {
          bg: "rgba(220,252,231,0.88)",
          border: "rgba(134,239,172,0.95)",
          text: "#166534",
        }
      : tone === "archived"
      ? {
          bg: "rgba(254,226,226,0.88)",
          border: "rgba(252,165,165,0.95)",
          text: "#991b1b",
        }
      : tone === "draft"
      ? {
          bg: "rgba(254,243,199,0.88)",
          border: "rgba(252,211,77,0.95)",
          text: "#92400e",
        }
      : {
          bg: "rgba(226,232,240,0.88)",
          border: "rgba(203,213,225,0.95)",
          text: "#334155",
        };

  return (
    <View
      style={{
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderWidth: 1,
        borderColor: toneStyle.border,
        backgroundColor: toneStyle.bg,
      }}
    >
      <Text
        style={{
          color: toneStyle.text,
          fontSize: 11,
          fontWeight: "700",
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function SmallStat({
  value,
  label,
}: {
  value: string | number;
  label: string;
}) {
  return (
    <View
      style={{
        minWidth: 74,
        borderRadius: 14,
        paddingVertical: 10,
        paddingHorizontal: 10,
        alignItems: "center",
        backgroundColor: "rgba(255,255,255,0.55)",
        borderWidth: 1,
        borderColor: "rgba(226,232,240,0.9)",
      }}
    >
      <Text
        style={{
          color: "#081534",
          fontWeight: "700",
          fontSize: 14,
        }}
      >
        {value}
      </Text>
      <Text
        style={{
          color: "#64748b",
          fontWeight: "600",
          fontSize: 10,
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function IconAction({
  icon,
  label,
  onPress,
  danger = false,
  success = false,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  danger?: boolean;
  success?: boolean;
}) {
  const bg = danger
    ? "rgba(254,226,226,0.78)"
    : success
    ? "rgba(220,252,231,0.78)"
    : "rgba(255,255,255,0.55)";

  const border = danger
    ? "rgba(252,165,165,0.95)"
    : success
    ? "rgba(134,239,172,0.95)"
    : "rgba(226,232,240,0.95)";

  const color = danger ? "#991b1b" : success ? "#166534" : "#081534";

  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderRadius: 999,
        paddingVertical: 9,
        paddingHorizontal: 12,
        backgroundColor: bg,
        borderWidth: 1,
        borderColor: border,
      }}
    >
      <Text style={{ fontSize: 12 }}>{icon}</Text>
      <Text
        style={{
          color,
          fontWeight: "700",
          fontSize: 12,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export default function MagazineDetailScreen() {
  const params = useLocalSearchParams<{ magazineId?: string | string[] }>();

  const magazineId = Array.isArray(params.magazineId)
    ? params.magazineId[0]
    : params.magazineId;

  const { width } = useWindowDimensions();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [magazine, setMagazine] = useState<MagazineRow | null>(null);
  const [pages, setPages] = useState<MagazinePageRow[]>([]);
  const [productsById, setProductsById] = useState<Record<string, WorkProductRow>>(
    {}
  );
  const [productImageById, setProductImageById] = useState<Record<string, string>>(
    {}
  );
  const [infoOpen, setInfoOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!magazineId) {
      setErrorText("Missing magazine id.");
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

      const { data: magazineRow, error: magazineError } = await supabase
        .from("work_magazines")
        .select(
          "id, company_id, title, subtitle, description, cover_image_path, total_pages, status, visibility, created_by, created_at, updated_at"
        )
        .eq("id", magazineId)
        .eq("company_id", safeMembership.company_id)
        .maybeSingle();

      if (magazineError) {
        setErrorText(magazineError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!magazineRow) {
        setErrorText("Magazine not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMagazine = magazineRow as MagazineRow;
      setMagazine(safeMagazine);

      const { data: pageRows, error: pageError } = await supabase
        .from("work_magazine_pages")
        .select(
          "id, company_id, magazine_id, page_number, title, subtitle, body, product_id, page_type, status_label, hero_image_path, search_keywords, metadata_json, created_by, created_at, updated_at"
        )
        .eq("magazine_id", safeMagazine.id)
        .order("page_number", { ascending: true });

      if (pageError) {
        setErrorText(pageError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safePages = ((pageRows as MagazinePageRow[]) ?? []).sort(
        (a, b) => Number(a.page_number || 0) - Number(b.page_number || 0)
      );
      setPages(safePages);

      const allProductIds = [
        ...new Set(
          safePages.flatMap((page) => {
            const manyIds = Array.isArray(page.metadata_json?.linked_product_ids)
              ? (page.metadata_json?.linked_product_ids as string[])
              : [];
            const singleId = page.product_id ? [page.product_id] : [];
            return [...singleId, ...manyIds];
          })
        ),
      ].filter(Boolean) as string[];

      if (allProductIds.length > 0) {
        const { data: productRows } = await supabase
          .from("work_products")
          .select(
            "id, name, product_name, title, item_name, category, status, price, currency"
          )
          .in("id", allProductIds);

        const productMap: Record<string, WorkProductRow> = {};
        for (const row of (productRows as WorkProductRow[]) ?? []) {
          productMap[row.id] = row;
        }
        setProductsById(productMap);

        const { data: imageRows } = await supabase
          .from("work_product_images")
          .select("product_id, image_path, is_cover, position")
          .in("product_id", allProductIds)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true });

        const imageMap: Record<string, string> = {};
        for (const row of (imageRows as ProductImageRow[]) ?? []) {
          if (!imageMap[row.product_id]) {
            imageMap[row.product_id] = row.image_path;
          }
        }
        setProductImageById(imageMap);
      } else {
        setProductsById({});
        setProductImageById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [magazineId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const pageCount = pages.length;

  const productCount = useMemo(() => {
    const allIds = new Set<string>();
    for (const page of pages) {
      const manyIds = Array.isArray(page.metadata_json?.linked_product_ids)
        ? (page.metadata_json?.linked_product_ids as string[])
        : [];
      const singleId = page.product_id ? [page.product_id] : [];
      for (const id of [...singleId, ...manyIds]) {
        if (id) allIds.add(id);
      }
    }
    return allIds.size;
  }, [pages]);

  const previewStatusTone = useMemo(() => {
    const current = magazine?.status || "draft";
    if (current === "published") return "published";
    if (current === "archived") return "archived";
    return "draft";
  }, [magazine?.status]);

  const coverUrl = useMemo(() => {
    const directCover = getStorageUrl(
      MAGAZINE_IMAGES_BUCKET,
      magazine?.cover_image_path,
      magazine?.updated_at
    );
    if (directCover) return directCover;

    const firstPage = pages[0];
    if (!firstPage) return "";

    const heroFromPage = getStorageUrl(
      MAGAZINE_IMAGES_BUCKET,
      firstPage.hero_image_path,
      firstPage.updated_at || firstPage.created_at || magazine?.updated_at
    );
    if (heroFromPage) return heroFromPage;

    const linkedIds = Array.isArray(firstPage.metadata_json?.linked_product_ids)
      ? (firstPage.metadata_json?.linked_product_ids as string[])
      : [];

    const ids = [
      ...new Set([
        ...(firstPage.product_id ? [firstPage.product_id] : []),
        ...linkedIds,
      ]),
    ];

    for (const id of ids) {
      const productImage = getStorageUrl(PRODUCT_IMAGES_BUCKET, productImageById[id]);
      if (productImage) return productImage;
    }

    return "";
  }, [magazine?.cover_image_path, magazine?.updated_at, pages, productImageById]);

  const syncTotalPages = async () => {
    if (!magazine) return;

    try {
      const { error } = await supabase
        .from("work_magazines")
        .update({
          total_pages: pageCount,
          updated_at: new Date().toISOString(),
        })
        .eq("id", magazine.id);

      if (error) {
        Alert.alert("Update failed", error.message);
        return;
      }

      await loadData();
      Alert.alert("Updated", "Total pages synced.");
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not sync pages.");
    }
  };

  const togglePublishState = async () => {
    if (!magazine) return;

    const nextStatus =
      (magazine.status || "draft") === "published" ? "draft" : "published";

    try {
      const { error } = await supabase
        .from("work_magazines")
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", magazine.id);

      if (error) {
        Alert.alert("Update failed", error.message);
        return;
      }

      await loadData();
      Alert.alert("Success", `Magazine status changed to ${nextStatus}.`);
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not update magazine.");
    }
  };

  const archiveMagazine = async () => {
    if (!magazine) return;

    Alert.alert(
      "Archive Magazine",
      "Are you sure you want to archive this magazine?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Archive",
          style: "destructive",
          onPress: async () => {
            try {
              const { error } = await supabase
                .from("work_magazines")
                .update({
                  status: "archived",
                  updated_at: new Date().toISOString(),
                })
                .eq("id", magazine.id);

              if (error) {
                Alert.alert("Archive failed", error.message);
                return;
              }

              await loadData();
              Alert.alert("Archived", "Magazine archived successfully.");
            } catch (err: any) {
              Alert.alert("Error", err?.message || "Could not archive magazine.");
            }
          },
        },
      ]
    );
  };

  const columns = width >= 900 ? 4 : width >= 700 ? 3 : 4;
  const gap = 8;
  const cardWidth = useMemo(() => {
    const usableWidth = width - 28;
    const totalGap = gap * (columns - 1);
    return (usableWidth - totalGap) / columns;
  }, [width, columns]);

  const pageRows = useMemo(() => {
    const rows: MagazinePageRow[][] = [];
    for (let i = 0; i < pages.length; i += columns) {
      rows.push(pages.slice(i, i + columns));
    }
    return rows;
  }, [pages, columns]);

  if (loading) {
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}
      >
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#6b7280", fontWeight: "600" }}>
            Loading magazine...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!magazine) {
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}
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
              fontWeight: "800",
              color: "#111827",
              marginBottom: 10,
            }}
          >
            Magazine not found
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
            <Text style={{ color: "#fff", fontWeight: "800" }}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 14,
          paddingTop: 14,
          paddingBottom: 26,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View
          style={{
            backgroundColor: "transparent",
            paddingTop: 2,
            marginBottom: 14,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              marginBottom: 12,
            }}
          >
            <Pressable
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace("/company-stack/magazines");
              }}
              style={{
                paddingHorizontal: 6,
                paddingVertical: 6,
              }}
            >
              <Text style={{ color: "#111827", fontWeight: "700", fontSize: 13 }}>
                ← Back
              </Text>
            </Pressable>

            <View style={{ flex: 1 }}>
              <Text style={{ color: "#64748b", fontWeight: "700", fontSize: 13 }}>
                Company Magazine
              </Text>
            </View>

            <StatusPill
              label={magazine.status || "draft"}
              tone={previewStatusTone as "draft" | "published" | "archived"}
            />
          </View>

          <Text
            style={{
              color: "#0f172a",
              fontWeight: "700",
              fontSize: 24,
              marginBottom: 10,
            }}
          >
            {magazine.title}
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            <SmallStat value={pageCount} label="Pages" />
            <SmallStat value={productCount} label="Products" />
            <SmallStat value={magazine.visibility || "internal"} label="Visibility" />
            <SmallStat value={magazine.status || "draft"} label="Status" />
          </ScrollView>
        </View>

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 8,
            marginBottom: 14,
          }}
        >
          <IconAction icon="↻" label="Sync" onPress={syncTotalPages} />
          <IconAction
            icon="⬆"
            label={(magazine.status || "draft") === "published" ? "Unpublish" : "Publish"}
            onPress={togglePublishState}
            success
          />
          <IconAction
            icon="🗄"
            label="Archive"
            onPress={archiveMagazine}
            danger
          />
        </View>

        <Pressable
          onPress={() => setInfoOpen((prev) => !prev)}
          style={{
            backgroundColor: "rgba(255,255,255,0.58)",
            borderRadius: 18,
            borderWidth: 1,
            borderColor: "rgba(229,231,235,0.92)",
            padding: 14,
            marginBottom: 14,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text style={{ color: "#111827", fontWeight: "700", fontSize: 15 }}>
              Magazine Information
            </Text>
            <Text style={{ color: "#64748b", fontWeight: "700", fontSize: 16 }}>
              {infoOpen ? "▾" : "▸"}
            </Text>
          </View>

          {infoOpen ? (
            <View style={{ marginTop: 12 }}>
              <Text style={{ color: "#475569", marginBottom: 6, fontSize: 13 }}>
                <Text style={{ color: "#111827", fontWeight: "700" }}>Title: </Text>
                {magazine.title || "—"}
              </Text>
              <Text style={{ color: "#475569", marginBottom: 6, fontSize: 13 }}>
                <Text style={{ color: "#111827", fontWeight: "700" }}>Subtitle: </Text>
                {magazine.subtitle || "—"}
              </Text>
              <Text style={{ color: "#475569", marginBottom: 6, fontSize: 13 }}>
                <Text style={{ color: "#111827", fontWeight: "700" }}>Description: </Text>
                {magazine.description || "—"}
              </Text>
              <Text style={{ color: "#475569", marginBottom: 6, fontSize: 13 }}>
                <Text style={{ color: "#111827", fontWeight: "700" }}>Visibility: </Text>
                {magazine.visibility || "internal"}
              </Text>
              <Text style={{ color: "#475569", marginBottom: 6, fontSize: 13 }}>
                <Text style={{ color: "#111827", fontWeight: "700" }}>Saved Pages: </Text>
                {magazine.total_pages || 0}
              </Text>
            </View>
          ) : null}
        </Pressable>

        {coverUrl ? (
          <View
            style={{
              backgroundColor: "rgba(255,255,255,0.58)",
              borderRadius: 20,
              borderWidth: 1,
              borderColor: "rgba(229,231,235,0.92)",
              padding: 12,
              marginBottom: 14,
            }}
          >
            <Text
              style={{
                color: "#111827",
                fontWeight: "700",
                fontSize: 14,
                marginBottom: 10,
              }}
            >
              Cover
            </Text>

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/magazine-reader/[magazineId]",
                  params: { magazineId: magazine.id },
                })
              }
            >
              <Image
                source={{ uri: coverUrl }}
                style={{
                  width: "100%",
                  height: 120,
                  borderRadius: 14,
                  backgroundColor: "#e5e7eb",
                }}
                resizeMode="cover"
              />
            </Pressable>
          </View>
        ) : null}

        {pages.length === 0 ? (
          <View
            style={{
              backgroundColor: "rgba(255,255,255,0.58)",
              borderRadius: 20,
              borderWidth: 1,
              borderColor: "rgba(229,231,235,0.92)",
              padding: 18,
            }}
          >
            <Text style={{ color: "#6b7280", marginBottom: 12, fontSize: 13 }}>
              No pages added yet.
            </Text>

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/magazine-page-create/[magazineId]",
                  params: { magazineId: magazine.id },
                })
              }
              style={{
                alignSelf: "flex-start",
                backgroundColor: "#081534",
                borderRadius: 12,
                paddingVertical: 10,
                paddingHorizontal: 14,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "700", fontSize: 12 }}>
                Create First Page
              </Text>
            </Pressable>
          </View>
        ) : (
          pageRows.map((row, rowIndex) => (
            <View key={`row-${rowIndex}`} style={{ marginBottom: 12 }}>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "nowrap",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                }}
              >
                {row.map((page) => {
                  const linkedIds = Array.isArray(page.metadata_json?.linked_product_ids)
                    ? (page.metadata_json?.linked_product_ids as string[])
                    : [];

                  const allIds = [
                    ...new Set([...(page.product_id ? [page.product_id] : []), ...linkedIds]),
                  ];

                  const pageProducts = allIds
                    .map((id) => productsById[id])
                    .filter(Boolean) as WorkProductRow[];

                  const firstProduct = pageProducts[0] || null;
                  const imageUrl = firstProduct
                    ? getStorageUrl(PRODUCT_IMAGES_BUCKET, productImageById[firstProduct.id])
                    : "";

                  return (
                    <Pressable
                      key={page.id}
                      onPress={() =>
                        router.push({
                          pathname: "/company-stack/magazine-reader/[magazineId]",
                          params: {
                            magazineId: magazine.id,
                            page: String(page.page_number),
                          },
                        })
                      }
                      style={{
                        width: cardWidth,
                      }}
                    >
                      <View
                        style={{
                          width: "100%",
                          borderRadius: 14,
                          backgroundColor: "transparent",
                        }}
                      >
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "flex-start",
                            justifyContent: "space-between",
                            marginBottom: 6,
                          }}
                        >
                          <View style={{ flex: 1, paddingRight: 6 }}>
                            <Text
                              style={{
                                color: "#111827",
                                fontSize: 12,
                                fontWeight: "700",
                              }}
                              numberOfLines={1}
                            >
                              Page {page.page_number}
                            </Text>
                            {!!page.title && (
                              <Text
                                style={{
                                  color: "#64748b",
                                  fontSize: 11,
                                  fontWeight: "600",
                                }}
                                numberOfLines={1}
                              >
                                {page.title}
                              </Text>
                            )}
                          </View>

                          <View
                            style={{
                              minWidth: 22,
                              height: 22,
                              borderRadius: 999,
                              backgroundColor: "rgba(226,232,240,0.85)",
                              alignItems: "center",
                              justifyContent: "center",
                              borderWidth: 1,
                              borderColor: "rgba(203,213,225,0.95)",
                            }}
                          >
                            <Text
                              style={{
                                color: "#334155",
                                fontWeight: "700",
                                fontSize: 10,
                              }}
                            >
                              {pageProducts.length}
                            </Text>
                          </View>
                        </View>

                        {imageUrl ? (
                          <Image
                            source={{ uri: imageUrl }}
                            style={{
                              width: "100%",
                              aspectRatio: 1,
                              borderRadius: 10,
                              backgroundColor: "#e5e7eb",
                              marginBottom: 5,
                            }}
                            resizeMode="cover"
                          />
                        ) : (
                          <View
                            style={{
                              width: "100%",
                              aspectRatio: 1,
                              borderRadius: 10,
                              backgroundColor: "rgba(238,242,247,0.9)",
                              alignItems: "center",
                              justifyContent: "center",
                              paddingHorizontal: 6,
                              marginBottom: 5,
                            }}
                          >
                            <Text
                              style={{
                                color: "#64748b",
                                fontWeight: "600",
                                fontSize: 10,
                                textAlign: "center",
                              }}
                              numberOfLines={3}
                            >
                              {page.title || `Page ${page.page_number}`}
                            </Text>
                          </View>
                        )}

                        {firstProduct ? (
                          <>
                            <Text
                              style={{
                                color: "#111827",
                                fontWeight: "700",
                                fontSize: 10,
                              }}
                              numberOfLines={1}
                            >
                              {getProductTitle(firstProduct)}
                            </Text>
                            <Text
                              style={{
                                color: "#64748b",
                                fontWeight: "600",
                                fontSize: 9,
                              }}
                              numberOfLines={1}
                            >
                              {formatMoney(firstProduct.price, firstProduct.currency)}
                            </Text>
                          </>
                        ) : (
                          <Text
                            style={{
                              color: "#94a3b8",
                              fontWeight: "600",
                              fontSize: 9,
                            }}
                            numberOfLines={1}
                          >
                            Open page
                          </Text>
                        )}
                      </View>
                    </Pressable>
                  );
                })}

                {Array.from({ length: Math.max(0, columns - row.length) }).map((_, idx) => (
                  <View key={`empty-${rowIndex}-${idx}`} style={{ width: cardWidth }} />
                ))}
              </View>

              {rowIndex !== pageRows.length - 1 ? (
                <View
                  style={{
                    marginTop: 12,
                    height: 1,
                    backgroundColor: "rgba(203,213,225,0.65)",
                  }}
                />
              ) : null}
            </View>
          ))
        )}

        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "rgba(254,242,242,0.92)",
              borderRadius: 20,
              padding: 18,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "800", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", fontSize: 14, lineHeight: 22 }}>
              {errorText}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}