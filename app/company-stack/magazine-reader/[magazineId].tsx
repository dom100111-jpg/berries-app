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
  TextInput,
  View,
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
  description?: string | null;
  price?: number | string | null;
  currency?: string | null;
  visibility?: string | null;
};

type ProductImageRow = {
  product_id: string;
  image_path: string;
  is_cover?: boolean | null;
  position?: number | null;
};

type CartItemPayload = {
  company_id: string;
  product_id: string;
  quantity: number;
  created_by: string;
};

function sanitizeStoragePath(path?: string | null) {
  if (!path) return "";
  return String(path).trim().replace(/^\/+/, "");
}

function getPublicImageUrl(bucket: string, path?: string | null) {
  const cleanPath = sanitizeStoragePath(path);
  if (!cleanPath) return "";

  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    return cleanPath;
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(cleanPath);
  const publicUrl = data?.publicUrl || "";

  if (!publicUrl) return "";
  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${encodeURIComponent(
    cleanPath
  )}`;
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
        padding: 18,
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

function StatusPill({
  label,
  tone = "default",
}: {
  label: string;
  tone?: "default" | "draft" | "published" | "archived" | "success" | "danger";
}) {
  const toneStyle =
    tone === "published" || tone === "success"
      ? { bg: "#dcfce7", border: "#86efac", text: "#166534" }
      : tone === "archived" || tone === "danger"
      ? { bg: "#fee2e2", border: "#fca5a5", text: "#991b1b" }
      : tone === "draft"
      ? { bg: "#fef3c7", border: "#fcd34d", text: "#92400e" }
      : { bg: "#e2e8f0", border: "#cbd5e1", text: "#334155" };

  return (
    <View
      style={{
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderWidth: 1,
        backgroundColor: toneStyle.bg,
        borderColor: toneStyle.border,
        alignSelf: "flex-start",
      }}
    >
      <Text
        style={{
          color: toneStyle.text,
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
  if (!product) return "Linked Product";
  return (
    product.product_name ||
    product.name ||
    product.title ||
    product.item_name ||
    "Linked Product"
  );
}

function formatMoney(value?: number | string | null, currency?: string | null) {
  const num = Number(value || 0);
  return `${currency || "SZL"} ${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
}

export default function MagazineReaderScreen() {
  const params = useLocalSearchParams<{
    magazineId?: string | string[];
    page?: string | string[];
  }>();

  const magazineId = Array.isArray(params.magazineId)
    ? params.magazineId[0]
    : params.magazineId;

  const initialPageParam = Array.isArray(params.page)
    ? params.page[0]
    : params.page;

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
  const [addingProductId, setAddingProductId] = useState<string | null>(null);

  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [search, setSearch] = useState("");
  const [jumpPage, setJumpPage] = useState("");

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

      const pageLinkedIds = safePages.flatMap((page) => {
        const manyIds = Array.isArray(page.metadata_json?.linked_product_ids)
          ? (page.metadata_json?.linked_product_ids as string[])
          : [];
        const singleId = page.product_id ? [page.product_id] : [];
        return [...singleId, ...manyIds];
      });

      const productIds = [...new Set(pageLinkedIds.filter(Boolean))] as string[];

      if (productIds.length > 0) {
        const { data: productRows } = await supabase
          .from("work_products")
          .select(
            "id, name, product_name, title, item_name, category, status, description, price, currency, visibility"
          )
          .in("id", productIds);

        const map: Record<string, WorkProductRow> = {};
        for (const row of (productRows as WorkProductRow[]) ?? []) {
          map[row.id] = row;
        }
        setProductsById(map);

        const { data: imageRows } = await supabase
          .from("work_product_images")
          .select("product_id, image_path, is_cover, position")
          .in("product_id", productIds)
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

      if (safePages.length === 0) {
        setCurrentIndex(-1);
        setJumpPage("");
      } else if (initialPageParam) {
        const requestedPage = Number(initialPageParam);
        if (Number.isFinite(requestedPage) && requestedPage > 0) {
          const foundIndex = safePages.findIndex(
            (p) => Number(p.page_number) === requestedPage
          );
          setCurrentIndex(foundIndex >= 0 ? foundIndex : 0);
          setJumpPage(
            String(
              foundIndex >= 0
                ? safePages[foundIndex].page_number
                : safePages[0].page_number
            )
          );
        } else {
          setCurrentIndex(-1);
          setJumpPage("");
        }
      } else {
        setCurrentIndex(-1);
        setJumpPage("");
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [magazineId, initialPageParam]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const currentPage = currentIndex >= 0 ? pages[currentIndex] : null;

  const currentPageNumber = useMemo(() => {
    if (currentPage?.page_number) return String(currentPage.page_number);
    return "";
  }, [currentPage]);

  const openProductFromReader = useCallback(
    (productId: string) => {
      if (!magazine?.id) return;

      router.push({
        pathname: "/company-stack/product/[productId]",
        params: {
          productId,
          from: "company-magazine-reader",
          magazineId: magazine.id,
          page: currentPageNumber,
        },
      });
    },
    [magazine?.id, currentPageNumber]
  );

  const coverUrl = useMemo(
    () => getPublicImageUrl(MAGAZINE_IMAGES_BUCKET, magazine?.cover_image_path),
    [magazine?.cover_image_path]
  );

  const currentHeroUrl = useMemo(
    () => getPublicImageUrl(MAGAZINE_IMAGES_BUCKET, currentPage?.hero_image_path),
    [currentPage?.hero_image_path]
  );

  const currentPageProductIds = useMemo(() => {
    if (!currentPage) return [];

    const manyIds = Array.isArray(currentPage.metadata_json?.linked_product_ids)
      ? (currentPage.metadata_json?.linked_product_ids as string[])
      : [];

    const singleId = currentPage.product_id ? [currentPage.product_id] : [];

    return [...new Set([...singleId, ...manyIds].filter(Boolean))].slice(0, 20);
  }, [currentPage]);

  const currentPageProducts = useMemo(() => {
    return currentPageProductIds
      .map((id) => productsById[id])
      .filter(Boolean) as WorkProductRow[];
  }, [currentPageProductIds, productsById]);

  const pageCount = pages.length;
  const isCoverView = currentIndex === -1;
  const canGoPrev = !isCoverView;
  const canGoNext = isCoverView ? pageCount > 0 : currentIndex < pageCount - 1;

  const currentProgressText = useMemo(() => {
    if (isCoverView) return `Cover • ${pageCount} page${pageCount === 1 ? "" : "s"}`;
    if (!currentPage) return "No page";
    return `Page ${currentPage.page_number} of ${pageCount}`;
  }, [isCoverView, currentPage, pageCount]);

  const nextPage = () => {
    if (isCoverView) {
      if (pageCount > 0) {
        setCurrentIndex(0);
        setJumpPage(String(pages[0].page_number));
      }
      return;
    }

    if (currentIndex < pageCount - 1) {
      const nextIndex = currentIndex + 1;
      setCurrentIndex(nextIndex);
      setJumpPage(String(pages[nextIndex].page_number));
    }
  };

  const previousPage = () => {
    if (isCoverView) return;

    if (currentIndex === 0) {
      setCurrentIndex(-1);
      setJumpPage("");
      return;
    }

    const prevIndex = currentIndex - 1;
    setCurrentIndex(prevIndex);
    setJumpPage(String(pages[prevIndex].page_number));
  };

  const openCover = () => {
    setCurrentIndex(-1);
    setJumpPage("");
  };

  const runSearch = () => {
    const term = search.trim().toLowerCase();

    if (!term) return;

    const numericTerm = Number(term);
    if (Number.isFinite(numericTerm) && numericTerm > 0) {
      const foundIndex = pages.findIndex((p) => Number(p.page_number) === numericTerm);
      if (foundIndex >= 0) {
        setCurrentIndex(foundIndex);
        setJumpPage(String(pages[foundIndex].page_number));
        return;
      }
    }

    const foundIndex = pages.findIndex((page) => {
      const linkedIds = Array.isArray(page.metadata_json?.linked_product_ids)
        ? (page.metadata_json?.linked_product_ids as string[])
        : [];

      const linkedTitles = linkedIds
        .map((id) => getProductTitle(productsById[id]))
        .join(" ")
        .toLowerCase();

      const singleTitle = page.product_id
        ? getProductTitle(productsById[page.product_id]).toLowerCase()
        : "";

      return (
        (page.title || "").toLowerCase().includes(term) ||
        (page.subtitle || "").toLowerCase().includes(term) ||
        (page.body || "").toLowerCase().includes(term) ||
        (page.search_keywords || "").toLowerCase().includes(term) ||
        (page.status_label || "").toLowerCase().includes(term) ||
        (page.page_type || "").toLowerCase().includes(term) ||
        singleTitle.includes(term) ||
        linkedTitles.includes(term) ||
        String(page.page_number).includes(term)
      );
    });

    if (foundIndex >= 0) {
      setCurrentIndex(foundIndex);
      setJumpPage(String(pages[foundIndex].page_number));
    } else {
      Alert.alert("Not found", "No page matched your search.");
    }
  };

  const runJump = () => {
    const pageNumber = Number(jumpPage || 0);

    if (!Number.isFinite(pageNumber) || pageNumber <= 0) {
      Alert.alert("Invalid page", "Please enter a valid page number.");
      return;
    }

    const foundIndex = pages.findIndex((p) => Number(p.page_number) === pageNumber);
    if (foundIndex >= 0) {
      setCurrentIndex(foundIndex);
      setJumpPage(String(pageNumber));
    } else {
      Alert.alert("Not found", "That page number does not exist.");
    }
  };

  const statusTone: "draft" | "published" | "archived" = useMemo(() => {
    const current = magazine?.status || "draft";
    if (current === "published") return "published";
    if (current === "archived") return "archived";
    return "draft";
  }, [magazine?.status]);

  const addToCart = async (product: WorkProductRow) => {
    if (!membership) {
      Alert.alert("Missing company", "Company membership not found.");
      return;
    }

    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError || !authData.user?.id) {
      Alert.alert("No user", "No logged in user found.");
      return;
    }

    const uid = authData.user.id;

    try {
      setAddingProductId(product.id);

      const { data: existingRow, error: existingError } = await supabase
        .from("work_cart_items")
        .select("id, quantity")
        .eq("company_id", membership.company_id)
        .eq("created_by", uid)
        .eq("product_id", product.id)
        .maybeSingle();

      if (existingError) {
        throw new Error(existingError.message);
      }

      if (existingRow?.id) {
        const nextQty = Number(existingRow.quantity || 0) + 1;

        const { error: updateError } = await supabase
          .from("work_cart_items")
          .update({
            quantity: nextQty,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingRow.id);

        if (updateError) {
          throw new Error(updateError.message);
        }
      } else {
        const payload: CartItemPayload = {
          company_id: membership.company_id,
          product_id: product.id,
          quantity: 1,
          created_by: uid,
        };

        const { error: insertError } = await supabase
          .from("work_cart_items")
          .insert(payload);

        if (insertError) {
          throw new Error(insertError.message);
        }
      }

      setAddingProductId(null);
      Alert.alert("Added", `${getProductTitle(product)} added to cart.`);
    } catch (err: any) {
      setAddingProductId(null);
      Alert.alert(
        "Cart Error",
        err?.message ||
          "Could not add to cart. Create work_cart_items first if it does not exist."
      );
    }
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
            Loading magazine book...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!magazine) {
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
            else {
              router.replace({
                pathname: "/company-stack/magazine/[magazineId]",
                params: { magazineId: magazine.id },
              });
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
          Magazine Reader
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Open the catalog like a book, search inside it, and jump directly to pages.
        </Text>

        <Card
          title={magazine.title}
          right={<StatusPill label={magazine.status || "draft"} tone={statusTone} />}
        >
          <Text style={{ color: "#64748b", marginBottom: 6 }}>
            {magazine.subtitle || "No subtitle"}
          </Text>
          <Text style={{ color: "#374151", lineHeight: 22, marginBottom: 8 }}>
            {magazine.description || "No description"}
          </Text>
          <Text style={{ color: "#475569", fontWeight: "700" }}>
            {currentProgressText}
          </Text>
        </Card>

        <Card title="Search Book">
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search page number, title, color, type, keyword..."
            placeholderTextColor="#94a3b8"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 16,
              paddingHorizontal: 14,
              paddingVertical: 14,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
            <Pressable
              onPress={runSearch}
              style={{
                flex: 1,
                backgroundColor: "#081534",
                borderRadius: 14,
                paddingVertical: 12,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Search</Text>
            </Pressable>

            <Pressable
              onPress={openCover}
              style={{
                flex: 1,
                backgroundColor: "#fff",
                borderRadius: 14,
                paddingVertical: 12,
                alignItems: "center",
                borderWidth: 1,
                borderColor: "#cbd5e1",
              }}
            >
              <Text style={{ color: "#081534", fontWeight: "800" }}>Open Cover</Text>
            </Pressable>
          </View>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <TextInput
              value={jumpPage}
              onChangeText={setJumpPage}
              placeholder="Jump to page"
              placeholderTextColor="#94a3af"
              keyboardType="number-pad"
              style={{
                flex: 1,
                borderWidth: 1,
                borderColor: "#d1d5db",
                borderRadius: 16,
                paddingHorizontal: 14,
                paddingVertical: 14,
                backgroundColor: "#fff",
                fontSize: 16,
                color: "#111827",
              }}
            />

            <Pressable
              onPress={runJump}
              style={{
                backgroundColor: "#081534",
                borderRadius: 14,
                paddingVertical: 12,
                paddingHorizontal: 16,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Go</Text>
            </Pressable>
          </View>
        </Card>

        <Card title={isCoverView ? "Cover Page" : `Page ${currentPage?.page_number || ""}`}>
          {isCoverView ? (
            <>
              {coverUrl ? (
                <Image
                  source={{ uri: coverUrl }}
                  style={{
                    width: "100%",
                    height: 320,
                    borderRadius: 20,
                    backgroundColor: "#e5e7eb",
                    marginBottom: 14,
                  }}
                  resizeMode="cover"
                />
              ) : (
                <View
                  style={{
                    width: "100%",
                    height: 320,
                    borderRadius: 20,
                    backgroundColor: "#081534",
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 24,
                    marginBottom: 14,
                  }}
                >
                  <Text
                    style={{
                      color: "#fff",
                      fontSize: 32,
                      fontWeight: "900",
                      textAlign: "center",
                      marginBottom: 10,
                    }}
                  >
                    {magazine.title}
                  </Text>
                  <Text
                    style={{
                      color: "#cbd5e1",
                      fontSize: 15,
                      fontWeight: "700",
                      textAlign: "center",
                    }}
                  >
                    {magazine.subtitle || "Magazine Cover"}
                  </Text>
                </View>
              )}

              <Text
                style={{
                  fontSize: 24,
                  fontWeight: "900",
                  color: "#111827",
                  marginBottom: 8,
                  textAlign: "center",
                }}
              >
                {magazine.title}
              </Text>

              <Text
                style={{
                  color: "#64748b",
                  fontSize: 15,
                  textAlign: "center",
                  marginBottom: 10,
                }}
              >
                {magazine.subtitle || "No subtitle"}
              </Text>

              <Text
                style={{
                  color: "#374151",
                  fontSize: 15,
                  lineHeight: 22,
                  textAlign: "center",
                  marginBottom: 12,
                }}
              >
                {magazine.description || "No description"}
              </Text>

              <View
                style={{
                  alignSelf: "center",
                  backgroundColor: "#f8fafc",
                  borderWidth: 1,
                  borderColor: "#e2e8f0",
                  borderRadius: 16,
                  paddingVertical: 12,
                  paddingHorizontal: 18,
                }}
              >
                <Text
                  style={{
                    color: "#081534",
                    fontWeight: "900",
                    fontSize: 16,
                  }}
                >
                  {pageCount} page{pageCount === 1 ? "" : "s"} inside
                </Text>
              </View>
            </>
          ) : currentPage ? (
            <>
              {currentHeroUrl ? (
                <Image
                  source={{ uri: currentHeroUrl }}
                  style={{
                    width: "100%",
                    height: 220,
                    borderRadius: 18,
                    backgroundColor: "#e5e7eb",
                    marginBottom: 14,
                  }}
                  resizeMode="cover"
                />
              ) : null}

              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 10,
                  marginBottom: 10,
                }}
              >
                <View style={{ flex: 1 }}>
                  <Text
                    style={{
                      fontSize: 24,
                      fontWeight: "900",
                      color: "#111827",
                      marginBottom: 6,
                    }}
                  >
                    {currentPage.title || `Page ${currentPage.page_number}`}
                  </Text>

                  {!!currentPage.subtitle && (
                    <Text
                      style={{
                        color: "#64748b",
                        fontSize: 15,
                        fontWeight: "700",
                        marginBottom: 6,
                      }}
                    >
                      {currentPage.subtitle}
                    </Text>
                  )}
                </View>

                <StatusPill label={currentPage.page_type || "page"} />
              </View>

              {!!currentPage.status_label && (
                <View style={{ marginBottom: 10 }}>
                  <StatusPill label={currentPage.status_label} />
                </View>
              )}

              {!!currentPage.body && (
                <Text
                  style={{
                    color: "#374151",
                    lineHeight: 24,
                    fontSize: 16,
                    marginBottom: 14,
                  }}
                >
                  {currentPage.body}
                </Text>
              )}

              {currentPageProducts.length > 0 ? (
                <View style={{ marginBottom: 10 }}>
                  <Text
                    style={{
                      color: "#111827",
                      fontWeight: "900",
                      fontSize: 18,
                      marginBottom: 12,
                    }}
                  >
                    Products ({currentPageProducts.length})
                  </Text>

                  <View
                    style={{
                      flexDirection: "row",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                    }}
                  >
                    {currentPageProducts.map((product) => {
                      const imageUrl = getPublicImageUrl(
                        PRODUCT_IMAGES_BUCKET,
                        productImageById[product.id]
                      );
                      const isAdding = addingProductId === product.id;

                      return (
                        <View
                          key={product.id}
                          style={{
                            width: "48.5%",
                            backgroundColor: "#fff",
                            borderWidth: 1,
                            borderColor: "#e5e7eb",
                            borderRadius: 18,
                            overflow: "hidden",
                            marginBottom: 12,
                          }}
                        >
                          <Pressable onPress={() => openProductFromReader(product.id)}>
                            {imageUrl ? (
                              <Image
                                source={{ uri: imageUrl }}
                                style={{
                                  width: "100%",
                                  height: 120,
                                  backgroundColor: "#e5e7eb",
                                }}
                                resizeMode="cover"
                              />
                            ) : (
                              <View
                                style={{
                                  width: "100%",
                                  height: 120,
                                  backgroundColor: "#eef2f7",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  paddingHorizontal: 8,
                                }}
                              >
                                <Text
                                  style={{
                                    color: "#64748b",
                                    fontWeight: "800",
                                    textAlign: "center",
                                  }}
                                  numberOfLines={3}
                                >
                                  {getProductTitle(product)}
                                </Text>
                              </View>
                            )}
                          </Pressable>

                          <View style={{ padding: 10 }}>
                            <Pressable onPress={() => openProductFromReader(product.id)}>
                              <Text
                                style={{
                                  color: "#111827",
                                  fontWeight: "900",
                                  fontSize: 14,
                                  marginBottom: 4,
                                }}
                                numberOfLines={2}
                              >
                                {getProductTitle(product)}
                              </Text>
                            </Pressable>

                            {!!product.category && (
                              <Text
                                style={{
                                  color: "#64748b",
                                  fontSize: 12,
                                  marginBottom: 4,
                                }}
                                numberOfLines={1}
                              >
                                {product.category}
                              </Text>
                            )}

                            <Text
                              style={{
                                color: "#081534",
                                fontWeight: "800",
                                fontSize: 13,
                                marginBottom: 8,
                              }}
                            >
                              {formatMoney(product.price, product.currency)}
                            </Text>

                            <View style={{ flexDirection: "row", gap: 8 }}>
                              <Pressable
                                onPress={() => addToCart(product)}
                                disabled={isAdding}
                                style={{
                                  flex: 1,
                                  backgroundColor: isAdding ? "#94a3b8" : "#081534",
                                  borderRadius: 12,
                                  paddingVertical: 10,
                                  alignItems: "center",
                                }}
                              >
                                {isAdding ? (
                                  <ActivityIndicator color="#fff" size="small" />
                                ) : (
                                  <Text
                                    style={{
                                      color: "#fff",
                                      fontWeight: "800",
                                      fontSize: 12,
                                    }}
                                  >
                                    Add
                                  </Text>
                                )}
                              </Pressable>

                              <Pressable
                                onPress={() => openProductFromReader(product.id)}
                                style={{
                                  flex: 1,
                                  backgroundColor: "#fff",
                                  borderWidth: 1,
                                  borderColor: "#cbd5e1",
                                  borderRadius: 12,
                                  paddingVertical: 10,
                                  alignItems: "center",
                                }}
                              >
                                <Text
                                  style={{
                                    color: "#081534",
                                    fontWeight: "800",
                                    fontSize: 12,
                                  }}
                                >
                                  View
                                </Text>
                              </Pressable>
                            </View>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {!!currentPage.search_keywords && (
                <View
                  style={{
                    backgroundColor: "#fff",
                    borderWidth: 1,
                    borderColor: "#e5e7eb",
                    borderRadius: 16,
                    padding: 12,
                  }}
                >
                  <Text
                    style={{
                      color: "#111827",
                      fontWeight: "800",
                      marginBottom: 4,
                    }}
                  >
                    Search Keywords
                  </Text>
                  <Text style={{ color: "#64748b", lineHeight: 21 }}>
                    {currentPage.search_keywords}
                  </Text>
                </View>
              )}
            </>
          ) : (
            <Text style={{ color: "#6b7280" }}>No page selected.</Text>
          )}
        </Card>

        <Card title="Page Navigator">
          <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
            <Pressable
              onPress={previousPage}
              disabled={!canGoPrev}
              style={{
                flex: 1,
                backgroundColor: canGoPrev ? "#081534" : "#94a3b8",
                borderRadius: 14,
                paddingVertical: 14,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Previous</Text>
            </Pressable>

            <Pressable
              onPress={nextPage}
              disabled={!canGoNext}
              style={{
                flex: 1,
                backgroundColor: canGoNext ? "#081534" : "#94a3b8",
                borderRadius: 14,
                paddingVertical: 14,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Next</Text>
            </Pressable>
          </View>

          {pages.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 4 }}
            >
              <Pressable
                onPress={openCover}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: isCoverView ? "#081534" : "#d1d5db",
                  backgroundColor: isCoverView ? "#081534" : "#fff",
                  marginRight: 10,
                }}
              >
                <Text
                  style={{
                    color: isCoverView ? "#fff" : "#111827",
                    fontWeight: "800",
                  }}
                >
                  Cover
                </Text>
              </Pressable>

              {pages.map((page, idx) => {
                const active = idx === currentIndex;
                return (
                  <Pressable
                    key={page.id}
                    onPress={() => {
                      setCurrentIndex(idx);
                      setJumpPage(String(page.page_number));
                    }}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderRadius: 14,
                      borderWidth: 1,
                      borderColor: active ? "#081534" : "#d1d5db",
                      backgroundColor: active ? "#081534" : "#fff",
                      marginRight: 10,
                    }}
                  >
                    <Text
                      style={{
                        color: active ? "#fff" : "#111827",
                        fontWeight: "800",
                      }}
                    >
                      {page.page_number}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <Text style={{ color: "#6b7280" }}>No pages inside this magazine yet.</Text>
          )}
        </Card>

        <Card title="Quick Actions">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/magazine/[magazineId]",
                  params: { magazineId: magazine.id },
                })
              }
              style={{
                backgroundColor: "#081534",
                borderRadius: 14,
                paddingVertical: 12,
                paddingHorizontal: 14,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Manage Magazine</Text>
            </Pressable>

            <Pressable
              onPress={() =>
                router.push({
                  pathname: "/company-stack/cart",
                })
              }
              style={{
                backgroundColor: "#fff",
                borderRadius: 14,
                paddingVertical: 12,
                paddingHorizontal: 14,
                borderWidth: 1,
                borderColor: "#cbd5e1",
              }}
            >
              <Text style={{ color: "#081534", fontWeight: "800" }}>Open Cart</Text>
            </Pressable>
          </View>
        </Card>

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

        {!!membership && (
          <View style={{ paddingBottom: 8 }}>
            <Text
              style={{
                color: "#94a3b8",
                fontSize: 12,
                textAlign: "center",
                fontWeight: "600",
              }}
            >
              Tap a picture to open product details.
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}