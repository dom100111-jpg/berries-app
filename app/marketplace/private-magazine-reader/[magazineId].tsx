import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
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

const COMPANY_CLIENT_SESSION_KEY_PREFIX =
  "berries_marketplace_company_client_session_";
const MAGAZINE_IMAGES_BUCKET = "magazine-images";
const PRODUCT_IMAGES_BUCKET = "product-images";

type StoredCompanyClientSession = {
  clientId: string;
  companyId: string;
  email: string;
  clientName: string;
  clientType: string;
  loggedInAt: string;
};

type CompanyRow = {
  id: string;
  name: string;
  description?: string | null;
  code?: string | null;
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
  company_id?: string | null;
  name?: string | null;
  product_name?: string | null;
  title?: string | null;
  item_name?: string | null;
  description?: string | null;
  category?: string | null;
  price?: number | string | null;
  currency?: string | null;
  stock_quantity?: number | string | null;
  status?: string | null;
  visibility?: string | null;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  company_id?: string | null;
  image_path?: string | null;
  position?: number | null;
  is_cover?: boolean | null;
  created_at?: string | null;
};

function getSessionKey(companyId: string) {
  return `${COMPANY_CLIENT_SESSION_KEY_PREFIX}${companyId}`;
}

function sanitizePath(path?: string | null) {
  if (!path) return "";
  return String(path).trim().replace(/^\/+/, "");
}

function buildBucketImageUrl(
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

function getMagazineImageUrl(path?: string | null, updatedAt?: string | null) {
  return buildBucketImageUrl(MAGAZINE_IMAGES_BUCKET, path, updatedAt);
}

function getProductImageUrl(path?: string | null, updatedAt?: string | null) {
  return buildBucketImageUrl(PRODUCT_IMAGES_BUCKET, path, updatedAt);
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

function getPriceText(product?: WorkProductRow | null) {
  if (!product) return "Price on request";

  if (
    product.price === null ||
    product.price === undefined ||
    String(product.price).trim() === ""
  ) {
    return "Price on request";
  }

  const num = Number(product.price);
  if (!Number.isFinite(num)) {
    return `${product.currency || "SZL"} ${String(product.price)}`;
  }

  return `${product.currency || "SZL"} ${num.toFixed(2)}`;
}

function getLinkedProductIds(page?: MagazinePageRow | null) {
  if (!page) return [];

  const linkedFromMetadata = Array.isArray(page.metadata_json?.linked_product_ids)
    ? (page.metadata_json?.linked_product_ids as string[])
    : [];

  const ids = [
    ...(page.product_id ? [page.product_id] : []),
    ...linkedFromMetadata,
  ].filter(Boolean);

  return [...new Set(ids)];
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
      ? {
          bg: "rgba(220,252,231,0.92)",
          border: "rgba(134,239,172,0.95)",
          text: "#166534",
        }
      : tone === "archived" || tone === "danger"
      ? {
          bg: "rgba(254,226,226,0.92)",
          border: "rgba(252,165,165,0.95)",
          text: "#991b1b",
        }
      : tone === "draft"
      ? {
          bg: "rgba(254,243,199,0.92)",
          border: "rgba(252,211,77,0.95)",
          text: "#92400e",
        }
      : {
          bg: "rgba(226,232,240,0.92)",
          border: "rgba(203,213,225,0.95)",
          text: "#334155",
        };

  return (
    <View
      style={[
        styles.statusPill,
        {
          backgroundColor: toneStyle.bg,
          borderColor: toneStyle.border,
        },
      ]}
    >
      <Text style={[styles.statusPillText, { color: toneStyle.text }]}>
        {label}
      </Text>
    </View>
  );
}

function ArrowButton({
  label,
  onPress,
  disabled,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.arrowButton, disabled && styles.arrowButtonDisabled]}
    >
      <Text style={styles.arrowButtonText}>{label}</Text>
    </Pressable>
  );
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
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export default function PrivateMagazineReaderScreen() {
  const params = useLocalSearchParams<{
    magazineId?: string | string[];
    companyId?: string | string[];
    page?: string | string[];
  }>();

  const magazineId = Array.isArray(params.magazineId)
    ? params.magazineId[0]
    : params.magazineId;

  const companyId = Array.isArray(params.companyId)
    ? params.companyId[0]
    : params.companyId;

  const initialPageParam = Array.isArray(params.page)
    ? params.page[0]
    : params.page;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [clientSession, setClientSession] =
    useState<StoredCompanyClientSession | null>(null);

  const [magazine, setMagazine] = useState<MagazineRow | null>(null);
  const [pages, setPages] = useState<MagazinePageRow[]>([]);
  const [productsById, setProductsById] = useState<Record<string, WorkProductRow>>(
    {}
  );
  const [productCoverById, setProductCoverById] = useState<
    Record<string, ProductImageRow>
  >({});

  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [search, setSearch] = useState("");
  const [jumpPage, setJumpPage] = useState("");
  const [coverFailed, setCoverFailed] = useState(false);
  const [pageImageFailures, setPageImageFailures] = useState<Record<string, boolean>>(
    {}
  );

  const loadData = useCallback(async () => {
    if (!magazineId) {
      setErrorText("Missing magazine id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    if (!companyId) {
      setErrorText("Missing company id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");
      setCoverFailed(false);
      setPageImageFailures({});

      const rawSession = await AsyncStorage.getItem(getSessionKey(companyId));

      if (!rawSession) {
        setErrorText("No private company session found. Please login first.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      let parsedSession: StoredCompanyClientSession | null = null;

      try {
        parsedSession = JSON.parse(rawSession) as StoredCompanyClientSession;
      } catch {
        parsedSession = null;
      }

      if (!parsedSession || parsedSession.companyId !== companyId) {
        setErrorText("Private session is invalid. Please login again.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setClientSession(parsedSession);

      const { data: companyRow, error: companyError } = await supabase
        .from("companies")
        .select("id, name, description, code")
        .eq("id", companyId)
        .maybeSingle();

      if (companyError) {
        setErrorText(companyError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCompany((companyRow as CompanyRow) || null);

      const { data: magazineRow, error: magazineError } = await supabase
        .from("work_magazines")
        .select(
          "id, company_id, title, subtitle, description, cover_image_path, total_pages, status, visibility, created_by, created_at, updated_at"
        )
        .eq("id", magazineId)
        .eq("company_id", companyId)
        .in("visibility", ["client", "public"])
        .maybeSingle();

      if (magazineError) {
        setErrorText(magazineError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!magazineRow) {
        setErrorText("Client magazine not found.");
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

      const productIds = [
        ...new Set(
          safePages.flatMap((page) => getLinkedProductIds(page)).filter(Boolean)
        ),
      ] as string[];

      if (productIds.length > 0) {
        const [{ data: productRows, error: productError }, { data: imageRows, error: imageError }] =
          await Promise.all([
            supabase
              .from("work_products")
              .select(
                "id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility"
              )
              .in("id", productIds)
              .in("visibility", ["public", "client"]),
            supabase
              .from("work_product_images")
              .select(
                "id, product_id, company_id, image_path, position, is_cover, created_at"
              )
              .in("product_id", productIds)
              .order("is_cover", { ascending: false })
              .order("position", { ascending: true })
              .order("created_at", { ascending: true }),
          ]);

        if (productError) {
          setErrorText(productError.message);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        if (imageError) {
          setErrorText(imageError.message);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const productMap: Record<string, WorkProductRow> = {};
        for (const row of (productRows as WorkProductRow[]) ?? []) {
          productMap[row.id] = row;
        }
        setProductsById(productMap);

        const coverMap: Record<string, ProductImageRow> = {};
        for (const row of (imageRows as ProductImageRow[]) ?? []) {
          if (!row.product_id || !row.image_path) continue;
          if (!coverMap[row.product_id]) {
            coverMap[row.product_id] = row;
          }
        }
        setProductCoverById(coverMap);
      } else {
        setProductsById({});
        setProductCoverById({});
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
          const nextIndex = foundIndex >= 0 ? foundIndex : 0;
          setCurrentIndex(nextIndex);
          setJumpPage(String(safePages[nextIndex].page_number));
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
  }, [magazineId, companyId, initialPageParam]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
  }, [loadData]);

  const firstPage = pages[0] || null;
  const firstPageLinkedProductIds = getLinkedProductIds(firstPage);

  const coverUrl = useMemo(() => {
    const directMagazineCover = getMagazineImageUrl(
      magazine?.cover_image_path,
      magazine?.updated_at
    );
    if (directMagazineCover) return directMagazineCover;

    const firstPageHero = getMagazineImageUrl(
      firstPage?.hero_image_path,
      firstPage?.updated_at || firstPage?.created_at || magazine?.updated_at
    );
    if (firstPageHero) return firstPageHero;

    for (const productId of firstPageLinkedProductIds) {
      const productImage = productCoverById[productId];
      const productUrl = getProductImageUrl(
        productImage?.image_path,
        productImage?.created_at
      );
      if (productUrl) return productUrl;
    }

    return "";
  }, [
    magazine?.cover_image_path,
    magazine?.updated_at,
    firstPage?.hero_image_path,
    firstPage?.updated_at,
    firstPage?.created_at,
    firstPageLinkedProductIds,
    productCoverById,
  ]);

  const currentPage = currentIndex >= 0 ? pages[currentIndex] : null;
  const currentPageLinkedProductIds = getLinkedProductIds(currentPage);

  const currentHeroUrl = useMemo(() => {
    const heroFromMagazineBucket = getMagazineImageUrl(
      currentPage?.hero_image_path,
      currentPage?.updated_at
    );
    if (heroFromMagazineBucket) return heroFromMagazineBucket;

    for (const productId of currentPageLinkedProductIds) {
      const productImage = productCoverById[productId];
      const productUrl = getProductImageUrl(
        productImage?.image_path,
        productImage?.created_at
      );
      if (productUrl) return productUrl;
    }

    return "";
  }, [
    currentPage?.hero_image_path,
    currentPage?.updated_at,
    currentPageLinkedProductIds,
    productCoverById,
  ]);

  const pageCount = pages.length;
  const isCoverView = currentIndex === -1;
  const canGoPrev = !isCoverView;
  const canGoNext = isCoverView ? pageCount > 0 : currentIndex < pageCount - 1;

  const currentProgressText = useMemo(() => {
    if (isCoverView) return `Cover • ${pageCount} page${pageCount === 1 ? "" : "s"}`;
    if (!currentPage) return "No page";
    return `Page ${currentPage.page_number} of ${pageCount}`;
  }, [isCoverView, currentPage, pageCount]);

  const filteredPages = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return pages;

    return pages.filter((page) => {
      const product = page.product_id ? productsById[page.product_id] : null;

      return (
        (page.title || "").toLowerCase().includes(term) ||
        (page.subtitle || "").toLowerCase().includes(term) ||
        (page.body || "").toLowerCase().includes(term) ||
        (page.search_keywords || "").toLowerCase().includes(term) ||
        (page.status_label || "").toLowerCase().includes(term) ||
        (page.page_type || "").toLowerCase().includes(term) ||
        getProductTitle(product).toLowerCase().includes(term) ||
        (product?.category || "").toLowerCase().includes(term) ||
        String(page.page_number).includes(term)
      );
    });
  }, [pages, search, productsById]);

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
      const product = page.product_id ? productsById[page.product_id] : null;

      return (
        (page.title || "").toLowerCase().includes(term) ||
        (page.subtitle || "").toLowerCase().includes(term) ||
        (page.body || "").toLowerCase().includes(term) ||
        (page.search_keywords || "").toLowerCase().includes(term) ||
        (page.status_label || "").toLowerCase().includes(term) ||
        (page.page_type || "").toLowerCase().includes(term) ||
        getProductTitle(product).toLowerCase().includes(term) ||
        (product?.category || "").toLowerCase().includes(term) ||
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
    const current = (magazine?.status || "draft").toLowerCase();
    if (current === "published") return "published";
    if (current === "archived") return "archived";
    return "draft";
  }, [magazine?.status]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading client magazine...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!magazine) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Client magazine not found</Text>

          {!!errorText && <Text style={styles.errorTextCenter}>{errorText}</Text>}

          <Pressable
            onPress={() => {
              if (companyId) {
                router.replace({
                  pathname: "/marketplace/company-private-space/[companyId]",
                  params: { companyId },
                });
              } else {
                router.replace("/marketplace/company-market");
              }
            }}
            style={styles.primaryBackAction}
          >
            <Text style={styles.primaryBackActionText}>Go Back</Text>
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
          <Pressable
            onPress={() => {
              if (companyId) {
                router.replace({
                  pathname: "/marketplace/company-private-space/[companyId]",
                  params: { companyId },
                });
              } else if (router.canGoBack()) {
                router.back();
              } else {
                router.replace("/marketplace/company-market");
              }
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.heroBox}>
            <Text style={styles.heroMiniTitle}>CLIENT MAGAZINE READER</Text>

            <View style={styles.heroTopRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.heroTitle}>{magazine.title}</Text>
                <Text style={styles.heroCompanyText}>
                  {company?.name || "Company"}
                </Text>
              </View>

              <StatusPill label={magazine.status || "draft"} tone={statusTone} />
            </View>

            {!!magazine.subtitle && (
              <Text style={styles.heroSubtitle}>{magazine.subtitle}</Text>
            )}

            {!!magazine.description && (
              <Text style={styles.heroDescription}>{magazine.description}</Text>
            )}

            <View style={styles.heroBottomRow}>
              <View style={styles.progressPill}>
                <Text style={styles.progressPillText}>{currentProgressText}</Text>
              </View>

              <View style={styles.progressPill}>
                <Text style={styles.progressPillText}>
                  {pageCount} page{pageCount === 1 ? "" : "s"}
                </Text>
              </View>
            </View>
          </View>

          <Card title="Search Book">
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search page, title, keyword, product..."
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />

            <View style={styles.rowGap}>
              <Pressable onPress={runSearch} style={styles.primaryButton}>
                <Text style={styles.primaryButtonText}>Search</Text>
              </Pressable>

              <Pressable onPress={openCover} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Open Cover</Text>
              </Pressable>
            </View>

            <View style={styles.rowGap}>
              <TextInput
                value={jumpPage}
                onChangeText={setJumpPage}
                placeholder="Jump to page"
                placeholderTextColor="#94a3b8"
                keyboardType="number-pad"
                style={[styles.input, styles.jumpInput]}
              />

              <Pressable onPress={runJump} style={styles.goButton}>
                <Text style={styles.goButtonText}>Go</Text>
              </Pressable>
            </View>

            {!!search.trim() && (
              <Text style={styles.matchText}>
                Matches found: {filteredPages.length}
              </Text>
            )}
          </Card>

          <Card title={isCoverView ? "Cover Page" : `Page ${currentPage?.page_number || ""}`}>
            {isCoverView ? (
              <>
                <View style={styles.viewerWrap}>
                  {coverUrl && !coverFailed ? (
                    <Image
                      source={{ uri: coverUrl }}
                      style={styles.viewerImage}
                      resizeMode="cover"
                      onError={(e) => {
                        console.log("PRIVATE MAGAZINE COVER LOAD ERROR:", {
                          magazineId: magazine.id,
                          cover_image_path: magazine.cover_image_path,
                          first_page_hero_image_path: firstPage?.hero_image_path,
                          first_page_linked_products: firstPageLinkedProductIds,
                          url: coverUrl,
                          error: e.nativeEvent,
                        });
                        setCoverFailed(true);
                      }}
                    />
                  ) : (
                    <View style={styles.viewerFallbackDark}>
                      <Text style={styles.viewerFallbackTitle}>{magazine.title}</Text>
                      <Text style={styles.viewerFallbackSubtitle}>
                        {magazine.subtitle || "Magazine Cover"}
                      </Text>
                    </View>
                  )}

                  <View style={styles.viewerOverlay}>
                    <View style={styles.viewerOverlayBottom}>
                      <Text style={styles.viewerOverlaySmall}>Cover</Text>
                      <Text style={styles.viewerOverlayTitle}>{magazine.title}</Text>
                      <Text style={styles.viewerOverlayMeta}>
                        {pageCount} page{pageCount === 1 ? "" : "s"} inside
                      </Text>
                    </View>
                  </View>
                </View>

                {!!magazine.description && (
                  <Text style={styles.bodyText}>{magazine.description}</Text>
                )}
              </>
            ) : currentPage ? (
              <>
                <View style={styles.viewerWrap}>
                  {currentHeroUrl && !pageImageFailures[currentPage.id] ? (
                    <Image
                      source={{ uri: currentHeroUrl }}
                      style={styles.viewerImage}
                      resizeMode="cover"
                      onError={(e) => {
                        console.log("PRIVATE MAGAZINE PAGE LOAD ERROR:", {
                          pageId: currentPage.id,
                          hero_image_path: currentPage.hero_image_path,
                          linked_products: currentPageLinkedProductIds,
                          url: currentHeroUrl,
                          error: e.nativeEvent,
                        });

                        setPageImageFailures((prev) => ({
                          ...prev,
                          [currentPage.id]: true,
                        }));
                      }}
                    />
                  ) : (
                    <View style={styles.viewerFallbackLight}>
                      <Text style={styles.viewerFallbackLightText}>No page image</Text>
                    </View>
                  )}

                  <View style={styles.viewerOverlay}>
                    <View style={styles.viewerOverlayTop}>
                      <StatusPill label={currentPage.page_type || "page"} />
                    </View>

                    <View style={styles.viewerOverlayBottom}>
                      {!!currentPage.status_label && (
                        <Text style={styles.viewerOverlaySmall}>
                          {currentPage.status_label}
                        </Text>
                      )}

                      <Text style={styles.viewerOverlayTitle}>
                        {currentPage.title || `Page ${currentPage.page_number}`}
                      </Text>

                      {!!currentPage.subtitle && (
                        <Text style={styles.viewerOverlaySubtitle}>
                          {currentPage.subtitle}
                        </Text>
                      )}
                    </View>
                  </View>
                </View>

                {!!currentPage.product_id && (
                  <View style={styles.linkedProductBox}>
                    <Text style={styles.linkedProductTitle}>Linked Product</Text>

                    <Text style={styles.linkedProductName}>
                      {getProductTitle(productsById[currentPage.product_id])}
                    </Text>

                    {!!productsById[currentPage.product_id]?.category && (
                      <Text style={styles.linkedProductMeta}>
                        Category: {productsById[currentPage.product_id]?.category}
                      </Text>
                    )}

                    <Text style={styles.linkedProductMeta}>
                      Price: {getPriceText(productsById[currentPage.product_id])}
                    </Text>

                    <Pressable
                      onPress={() =>
                        router.push({
                          pathname: "/marketplace/individual-product/[productId]",
                          params: {
                            productId: currentPage.product_id!,
                            companyId: companyId!,
                            access: "client",
                          },
                        })
                      }
                      style={styles.linkedProductButton}
                    >
                      <Text style={styles.linkedProductButtonText}>Open Product</Text>
                    </Pressable>
                  </View>
                )}

                <Text style={styles.bodyText}>
                  {currentPage.body || "No page body yet."}
                </Text>

                {!!currentPage.search_keywords && (
                  <View style={styles.keywordsBox}>
                    <Text style={styles.keywordsTitle}>Search Keywords</Text>
                    <Text style={styles.keywordsText}>
                      {currentPage.search_keywords}
                    </Text>
                  </View>
                )}
              </>
            ) : (
              <Text style={styles.mutedText}>No page selected.</Text>
            )}
          </Card>

          <Card title="Page Navigator">
            <View style={styles.navigatorRow}>
              <ArrowButton label="‹" onPress={previousPage} disabled={!canGoPrev} />

              <View style={styles.navigatorCenter}>
                <Text style={styles.navigatorTitle}>
                  {isCoverView ? "Cover" : `Page ${currentPage?.page_number || ""}`}
                </Text>
                <Text style={styles.navigatorSubtitle}>
                  {pageCount} total page{pageCount === 1 ? "" : "s"}
                </Text>
              </View>

              <ArrowButton label="›" onPress={nextPage} disabled={!canGoNext} />
            </View>

            {filteredPages.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.pageChipScroll}
              >
                <Pressable
                  onPress={openCover}
                  style={[
                    styles.pageChip,
                    isCoverView && styles.pageChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.pageChipText,
                      isCoverView && styles.pageChipTextActive,
                    ]}
                  >
                    Cover
                  </Text>
                </Pressable>

                {filteredPages.map((page) => {
                  const actualIndex = pages.findIndex((p) => p.id === page.id);
                  const active = actualIndex === currentIndex;

                  return (
                    <Pressable
                      key={page.id}
                      onPress={() => {
                        if (actualIndex >= 0) {
                          setCurrentIndex(actualIndex);
                          setJumpPage(String(page.page_number));
                        }
                      }}
                      style={[styles.pageChip, active && styles.pageChipActive]}
                    >
                      <Text
                        style={[
                          styles.pageChipText,
                          active && styles.pageChipTextActive,
                        ]}
                      >
                        {page.page_number}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : (
              <Text style={styles.mutedText}>No pages matched your search.</Text>
            )}
          </Card>

          <Card title="Quick Actions">
            <View style={styles.quickActionsWrap}>
              <Pressable
                onPress={() =>
                  router.replace({
                    pathname: "/marketplace/company-private-space/[companyId]",
                    params: { companyId: companyId! },
                  })
                }
                style={styles.primaryButtonCompact}
              >
                <Text style={styles.primaryButtonText}>Private Space</Text>
              </Pressable>

              {currentPage?.product_id ? (
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/marketplace/individual-product/[productId]",
                      params: {
                        productId: currentPage.product_id!,
                        companyId: companyId!,
                        access: "client",
                      },
                    })
                  }
                  style={styles.secondaryButtonCompact}
                >
                  <Text style={styles.secondaryButtonText}>View Product</Text>
                </Pressable>
              ) : null}
            </View>
          </Card>

          {!!errorText && (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Error</Text>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          )}

          {!!clientSession && (
            <View style={styles.footerWrap}>
              <Text style={styles.footerText}>
                Logged in as {clientSession.clientName}. Client magazine access is active.
              </Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "rgba(243,244,246,0.82)",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 34,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#6b7280",
    fontWeight: "600",
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 10,
  },
  errorTextCenter: {
    color: "#7f1d1d",
    textAlign: "center",
    marginBottom: 16,
    lineHeight: 22,
  },
  primaryBackAction: {
    backgroundColor: "#081534",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
  },
  primaryBackActionText: {
    color: "#fff",
    fontWeight: "900",
  },
  backButton: {
    alignSelf: "flex-start",
    marginBottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "rgba(229,231,235,0.92)",
  },
  backButtonText: {
    fontWeight: "800",
    color: "#111827",
  },
  heroBox: {
    backgroundColor: "rgba(8,21,52,0.94)",
    borderRadius: 30,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 10,
  },
  heroTopRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 30,
    fontWeight: "900",
    marginBottom: 4,
  },
  heroCompanyText: {
    color: "#bfdbfe",
    fontSize: 13,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  heroSubtitle: {
    color: "#dbeafe",
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 22,
    marginBottom: 8,
  },
  heroDescription: {
    color: "#cbd5e1",
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 14,
  },
  heroBottomRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  progressPill: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  progressPillText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 12,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.72)",
    borderRadius: 26,
    padding: 18,
    borderWidth: 1,
    borderColor: "rgba(229,231,235,0.92)",
    marginBottom: 16,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    gap: 12,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    flex: 1,
  },
  input: {
    borderWidth: 1,
    borderColor: "rgba(209,213,219,0.92)",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: "rgba(255,255,255,0.78)",
    fontSize: 16,
    color: "#111827",
    marginBottom: 12,
  },
  jumpInput: {
    flex: 1,
    marginBottom: 0,
  },
  rowGap: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
    alignItems: "center",
  },
  primaryButton: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryButtonCompact: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "800",
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  secondaryButtonCompact: {
    backgroundColor: "rgba(255,255,255,0.72)",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  secondaryButtonText: {
    color: "#081534",
    fontWeight: "800",
  },
  goButton: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  goButtonText: {
    color: "#fff",
    fontWeight: "800",
  },
  matchText: {
    color: "#64748b",
    fontWeight: "700",
  },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  statusPillText: {
    fontSize: 12,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  viewerWrap: {
    width: "100%",
    height: 360,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: "#e5e7eb",
    marginBottom: 14,
    position: "relative",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  viewerImage: {
    width: "100%",
    height: "100%",
    backgroundColor: "#e5e7eb",
  },
  viewerFallbackDark: {
    flex: 1,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  viewerFallbackTitle: {
    color: "#fff",
    fontSize: 32,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 10,
  },
  viewerFallbackSubtitle: {
    color: "#cbd5e1",
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
  },
  viewerFallbackLight: {
    flex: 1,
    backgroundColor: "#eef2f7",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  viewerFallbackLightText: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 16,
  },
  viewerOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "space-between",
    padding: 12,
    backgroundColor: "rgba(0,0,0,0.10)",
  },
  viewerOverlayTop: {
    flexDirection: "row",
    justifyContent: "flex-start",
  },
  viewerOverlayBottom: {
    backgroundColor: "rgba(255,255,255,0.16)",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.18)",
  },
  viewerOverlaySmall: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 4,
    textTransform: "uppercase",
  },
  viewerOverlayTitle: {
    color: "#ffffff",
    fontSize: 22,
    fontWeight: "900",
    lineHeight: 26,
    marginBottom: 4,
  },
  viewerOverlaySubtitle: {
    color: "#f8fafc",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
  },
  viewerOverlayMeta: {
    color: "#f8fafc",
    fontSize: 13,
    fontWeight: "800",
  },
  linkedProductBox: {
    backgroundColor: "rgba(248,250,252,0.84)",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  linkedProductTitle: {
    color: "#111827",
    fontWeight: "800",
    marginBottom: 6,
  },
  linkedProductName: {
    color: "#374151",
    marginBottom: 4,
    fontWeight: "800",
    fontSize: 15,
  },
  linkedProductMeta: {
    color: "#64748b",
    marginBottom: 4,
  },
  linkedProductButton: {
    backgroundColor: "#081534",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 6,
  },
  linkedProductButtonText: {
    color: "#fff",
    fontWeight: "800",
  },
  bodyText: {
    color: "#374151",
    lineHeight: 24,
    fontSize: 16,
    marginBottom: 14,
  },
  keywordsBox: {
    backgroundColor: "rgba(255,255,255,0.76)",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 16,
    padding: 12,
  },
  keywordsTitle: {
    color: "#111827",
    fontWeight: "800",
    marginBottom: 4,
  },
  keywordsText: {
    color: "#64748b",
    lineHeight: 21,
  },
  mutedText: {
    color: "#6b7280",
  },
  navigatorRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 18,
    marginBottom: 14,
  },
  navigatorCenter: {
    minWidth: 120,
    alignItems: "center",
  },
  navigatorTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 16,
    textAlign: "center",
  },
  navigatorSubtitle: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 4,
    textAlign: "center",
  },
  arrowButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#081534",
  },
  arrowButtonDisabled: {
    backgroundColor: "#cbd5e1",
  },
  arrowButtonText: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
    marginTop: -2,
  },
  pageChipScroll: {
    paddingBottom: 4,
  },
  pageChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "rgba(255,255,255,0.72)",
    marginRight: 10,
  },
  pageChipActive: {
    borderColor: "#081534",
    backgroundColor: "#081534",
  },
  pageChipText: {
    color: "#111827",
    fontWeight: "800",
  },
  pageChipTextActive: {
    color: "#fff",
  },
  quickActionsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.9)",
    borderRadius: 24,
    padding: 20,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 16,
    lineHeight: 22,
  },
  footerWrap: {
    paddingBottom: 8,
  },
  footerText: {
    color: "#94a3b8",
    fontSize: 12,
    textAlign: "center",
    fontWeight: "600",
  },
});
