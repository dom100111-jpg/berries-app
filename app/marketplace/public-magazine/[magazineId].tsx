import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const MAGAZINE_IMAGES_BUCKET = "magazine-images";
const PRODUCT_IMAGES_BUCKET = "product-images";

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
  visibility?: string | null;
  status?: string | null;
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
  created_at?: string | null;
  updated_at?: string | null;
};

type ProductRow = {
  id: string;
  company_id: string;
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
  created_at?: string | null;
  updated_at?: string | null;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  image_path?: string | null;
  position?: number | null;
  is_cover?: boolean | null;
  created_at?: string | null;
};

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

function getProductImageUrl(image?: ProductImageRow | null) {
  return buildBucketImageUrl(
    PRODUCT_IMAGES_BUCKET,
    image?.image_path,
    image?.created_at
  );
}

function getMagazineImageUrl(path?: string | null, updatedAt?: string | null) {
  return buildBucketImageUrl(MAGAZINE_IMAGES_BUCKET, path, updatedAt);
}

function getProductTitle(product?: ProductRow | null) {
  if (!product) return "Linked Product";

  return (
    product.product_name ||
    product.name ||
    product.title ||
    product.item_name ||
    "Linked Product"
  );
}

function getPriceText(product?: ProductRow | null) {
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

function getAllPageProductIds(page?: MagazinePageRow | null) {
  if (!page) return [];

  const linkedIds = Array.isArray(page.metadata_json?.linked_product_ids)
    ? (page.metadata_json?.linked_product_ids as string[])
    : [];

  return [...new Set([...(page.product_id ? [page.product_id] : []), ...linkedIds])].filter(
    Boolean
  ) as string[];
}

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

function StatusPill({
  label,
  tone = "default",
}: {
  label: string;
  tone?: "default" | "draft" | "published" | "archived" | "public";
}) {
  const toneStyle =
    tone === "published"
      ? { bg: "#dcfce7", border: "#86efac", text: "#166534" }
      : tone === "archived"
      ? { bg: "#fee2e2", border: "#fca5a5", text: "#991b1b" }
      : tone === "draft"
      ? { bg: "#fef3c7", border: "#fcd34d", text: "#92400e" }
      : tone === "public"
      ? { bg: "#dbeafe", border: "#93c5fd", text: "#1d4ed8" }
      : { bg: "#e2e8f0", border: "#cbd5e1", text: "#334155" };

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

export default function PublicMagazineReaderScreen() {
  const params = useLocalSearchParams<{
    magazineId?: string | string[];
    companyId?: string | string[];
    page?: string | string[];
  }>();

  const magazineId = Array.isArray(params.magazineId)
    ? params.magazineId[0]
    : params.magazineId;

  const companyIdParam = Array.isArray(params.companyId)
    ? params.companyId[0]
    : params.companyId;

  const initialPageParam = Array.isArray(params.page)
    ? params.page[0]
    : params.page;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [magazine, setMagazine] = useState<MagazineRow | null>(null);
  const [pages, setPages] = useState<MagazinePageRow[]>([]);
  const [productsById, setProductsById] = useState<Record<string, ProductRow>>(
    {}
  );
  const [productImageById, setProductImageById] = useState<
    Record<string, ProductImageRow>
  >({});

  const [currentIndex, setCurrentIndex] = useState<number>(-1);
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

    try {
      setErrorText("");
      setCoverFailed(false);
      setPageImageFailures({});

      const { data: magazineRow, error: magazineError } = await supabase
        .from("work_magazines")
        .select(
          "id, company_id, title, subtitle, description, cover_image_path, total_pages, visibility, status, created_at, updated_at"
        )
        .eq("id", magazineId)
        .eq("visibility", "public")
        .eq("status", "published")
        .maybeSingle();

      if (magazineError) {
        setErrorText(magazineError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!magazineRow) {
        setErrorText("Public magazine not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMagazine = magazineRow as MagazineRow;
      setMagazine(safeMagazine);

      const effectiveCompanyId = safeMagazine.company_id || companyIdParam || null;

      if (effectiveCompanyId) {
        const { data: companyRow } = await supabase
          .from("companies")
          .select("id, name, description, code")
          .eq("id", effectiveCompanyId)
          .maybeSingle();

        setCompany((companyRow as CompanyRow) || null);
      } else {
        setCompany(null);
      }

      const { data: pageRows, error: pageError } = await supabase
        .from("work_magazine_pages")
        .select(
          "id, company_id, magazine_id, page_number, title, subtitle, body, product_id, page_type, status_label, hero_image_path, search_keywords, metadata_json, created_at, updated_at"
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
          safePages.flatMap((page) => getAllPageProductIds(page))
        ),
      ] as string[];

      if (productIds.length > 0) {
        const { data: productRows, error: productError } = await supabase
          .from("work_products")
          .select(
            "id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility, created_at, updated_at"
          )
          .in("id", productIds)
          .eq("visibility", "public");

        if (productError) {
          setErrorText(productError.message);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const productMap: Record<string, ProductRow> = {};
        for (const row of (productRows as ProductRow[]) ?? []) {
          productMap[row.id] = row;
        }
        setProductsById(productMap);

        const visibleProductIds = Object.keys(productMap);

        if (visibleProductIds.length > 0) {
          const { data: imageRows, error: imageError } = await supabase
            .from("work_product_images")
            .select("id, product_id, image_path, position, is_cover, created_at")
            .in("product_id", visibleProductIds)
            .order("is_cover", { ascending: false })
            .order("position", { ascending: true })
            .order("created_at", { ascending: true });

          if (imageError) {
            setErrorText(imageError.message);
            setLoading(false);
            setRefreshing(false);
            return;
          }

          const imageMap: Record<string, ProductImageRow> = {};
          for (const row of (imageRows as ProductImageRow[]) ?? []) {
            if (!row.product_id || !row.image_path) continue;
            if (!imageMap[row.product_id]) {
              imageMap[row.product_id] = row;
            }
          }
          setProductImageById(imageMap);
        } else {
          setProductImageById({});
        }
      } else {
        setProductsById({});
        setProductImageById({});
      }

      if (safePages.length === 0) {
        setCurrentIndex(-1);
      } else if (initialPageParam) {
        const requestedPage = Number(initialPageParam);
        if (Number.isFinite(requestedPage) && requestedPage > 0) {
          const foundIndex = safePages.findIndex(
            (p) => Number(p.page_number) === requestedPage
          );
          setCurrentIndex(foundIndex >= 0 ? foundIndex : -1);
        } else {
          setCurrentIndex(-1);
        }
      } else {
        setCurrentIndex(-1);
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [magazineId, companyIdParam, initialPageParam]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
  }, [loadData]);

  const coverUrl = useMemo(() => {
    const directCover = getMagazineImageUrl(
      magazine?.cover_image_path,
      magazine?.updated_at
    );
    if (directCover) return directCover;

    const firstPage = pages[0];
    if (!firstPage) return "";

    const heroCover = getMagazineImageUrl(
      firstPage.hero_image_path,
      firstPage.updated_at || firstPage.created_at || magazine?.updated_at
    );
    if (heroCover) return heroCover;

    const pageProductIds = getAllPageProductIds(firstPage);
    for (const id of pageProductIds) {
      const productImage = getProductImageUrl(productImageById[id]);
      if (productImage) return productImage;
    }

    return "";
  }, [magazine, pages, productImageById]);

  const currentPage = currentIndex >= 0 ? pages[currentIndex] : null;

  const currentPageImageUrl = useMemo(() => {
    if (!currentPage) return "";

    const directHero = getMagazineImageUrl(
      currentPage.hero_image_path,
      currentPage.updated_at
    );
    if (directHero) return directHero;

    const pageProductIds = getAllPageProductIds(currentPage);
    for (const id of pageProductIds) {
      const productImage = getProductImageUrl(productImageById[id]);
      if (productImage) return productImage;
    }

    return "";
  }, [currentPage, productImageById]);

  const pageCount = pages.length;
  const isCoverView = currentIndex === -1;
  const canGoPrev = !isCoverView;
  const canGoNext = isCoverView ? pageCount > 0 : currentIndex < pageCount - 1;

  const statusTone: "draft" | "published" | "archived" = useMemo(() => {
    const current = (magazine?.status || "draft").toLowerCase();
    if (current === "published") return "published";
    if (current === "archived") return "archived";
    return "draft";
  }, [magazine?.status]);

  const linkedProduct = useMemo(() => {
    if (!currentPage) return null;

    const pageProductIds = getAllPageProductIds(currentPage);
    for (const id of pageProductIds) {
      if (productsById[id]) return productsById[id];
    }

    return null;
  }, [currentPage, productsById]);

  const openCover = () => {
    setCurrentIndex(-1);
  };

  const nextPage = () => {
    if (isCoverView) {
      if (pageCount > 0) setCurrentIndex(0);
      return;
    }

    if (currentIndex < pageCount - 1) {
      setCurrentIndex((prev) => prev + 1);
    }
  };

  const previousPage = () => {
    if (isCoverView) return;

    if (currentIndex === 0) {
      setCurrentIndex(-1);
      return;
    }

    setCurrentIndex((prev) => prev - 1);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading public magazine...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!magazine) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Magazine not found</Text>
          {!!errorText && <Text style={styles.errorText}>{errorText}</Text>}

          <Pressable
            style={styles.backButton}
            onPress={() => {
              if (companyIdParam) {
                router.replace({
                  pathname: "/marketplace/company/[companyId]",
                  params: { companyId: companyIdParam },
                });
              } else {
                router.replace("/marketplace/company-market");
              }
            }}
          >
            <Text style={styles.backButtonText}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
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
            router.replace({
              pathname: "/marketplace/company/[companyId]",
              params: {
                companyId: magazine.company_id,
              },
            });
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroBox}>
          <Text style={styles.heroMiniTitle}>PUBLIC MAGAZINE</Text>
          <Text style={styles.heroTitle}>{magazine.title || "Untitled Magazine"}</Text>
          <Text style={styles.heroCompany}>{company?.name || "Company"}</Text>

          {!!magazine.subtitle && (
            <Text style={styles.heroSubtitle}>{magazine.subtitle}</Text>
          )}

          {!!magazine.description && (
            <Text style={styles.heroDescription}>{magazine.description}</Text>
          )}

          <View style={styles.heroMetaRow}>
            <StatusPill label={magazine.status || "draft"} tone={statusTone} />
            <StatusPill label={magazine.visibility || "public"} tone="public" />

            <View style={styles.pageCounterBox}>
              <Text style={styles.pageCounterText}>
                {isCoverView
                  ? `Cover • ${pageCount} page${pageCount === 1 ? "" : "s"}`
                  : `Page ${currentPage?.page_number} of ${pageCount}`}
              </Text>
            </View>
          </View>
        </View>

        <Card title={isCoverView ? "Magazine Cover" : `Page ${currentPage?.page_number || ""}`}>
          {isCoverView ? (
            <>
              {coverUrl && !coverFailed ? (
                <Image
                  source={{ uri: coverUrl }}
                  style={styles.readerImage}
                  resizeMode="cover"
                  onError={(e) => {
                    console.log("PUBLIC MAGAZINE COVER LOAD ERROR:", {
                      magazineId: magazine.id,
                      path: magazine.cover_image_path,
                      url: coverUrl,
                      error: e.nativeEvent,
                    });
                    setCoverFailed(true);
                  }}
                />
              ) : (
                <View style={styles.coverPlaceholder}>
                  <Text style={styles.coverPlaceholderTitle}>
                    {magazine.title || "Untitled Magazine"}
                  </Text>
                  <Text style={styles.coverPlaceholderSub}>Public Magazine</Text>
                </View>
              )}

              <View style={styles.detailsBox}>
                <Text style={styles.detailLine}>
                  <Text style={styles.detailLabel}>Title: </Text>
                  {magazine.title}
                </Text>

                <Text style={styles.detailLine}>
                  <Text style={styles.detailLabel}>Subtitle: </Text>
                  {magazine.subtitle || "—"}
                </Text>

                <Text style={styles.detailLine}>
                  <Text style={styles.detailLabel}>Pages: </Text>
                  {pageCount}
                </Text>

                <Text style={styles.detailLine}>
                  <Text style={styles.detailLabel}>Visibility: </Text>
                  {magazine.visibility || "public"}
                </Text>
              </View>
            </>
          ) : currentPage ? (
            <>
              {currentPageImageUrl && !pageImageFailures[currentPage.id] ? (
                <Image
                  source={{ uri: currentPageImageUrl }}
                  style={styles.readerImage}
                  resizeMode="cover"
                  onError={(e) => {
                    console.log("PUBLIC MAGAZINE PAGE LOAD ERROR:", {
                      pageId: currentPage.id,
                      path: currentPage.hero_image_path,
                      url: currentPageImageUrl,
                      error: e.nativeEvent,
                    });

                    setPageImageFailures((prev) => ({
                      ...prev,
                      [currentPage.id]: true,
                    }));
                  }}
                />
              ) : (
                <View style={styles.pageImagePlaceholder}>
                  <Text style={styles.pageImagePlaceholderText}>No page image</Text>
                </View>
              )}

              <View style={styles.detailsBox}>
                <Text style={styles.pageNumberText}>Page {currentPage.page_number}</Text>

                <Text style={styles.pageTitleText}>
                  {currentPage.title || `Page ${currentPage.page_number}`}
                </Text>

                {!!currentPage.subtitle && (
                  <Text style={styles.pageSubtitleText}>{currentPage.subtitle}</Text>
                )}

                {!!currentPage.body && (
                  <Text style={styles.pageBodyText}>{currentPage.body}</Text>
                )}

                {!!currentPage.status_label && (
                  <Text style={styles.detailLine}>
                    <Text style={styles.detailLabel}>Status: </Text>
                    {currentPage.status_label}
                  </Text>
                )}

                {!!linkedProduct && (
                  <View style={styles.linkedProductBox}>
                    <Text style={styles.linkedProductLabel}>Linked Product</Text>

                    <Text style={styles.linkedProductTitle}>
                      {getProductTitle(linkedProduct)}
                    </Text>

                    {!!linkedProduct.category && (
                      <Text style={styles.metaText}>
                        Category: {linkedProduct.category}
                      </Text>
                    )}

                    <Text style={styles.metaText}>
                      Price: {getPriceText(linkedProduct)}
                    </Text>

                    <Text style={styles.metaText}>
                      Stock: {linkedProduct.stock_quantity ?? "—"}
                    </Text>

                    <Pressable
                      style={styles.primaryAction}
                      onPress={() =>
                        router.push({
                          pathname: "/marketplace/individual-product/[productId]",
                          params: {
                            productId: linkedProduct.id,
                            companyId: linkedProduct.company_id,
                          },
                        })
                      }
                    >
                      <Text style={styles.primaryActionText}>Open Product</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </>
          ) : (
            <Text style={styles.emptyText}>No page selected.</Text>
          )}
        </Card>

        <Card title="Page Navigator">
          <View style={styles.navigatorRow}>
            <Pressable
              onPress={previousPage}
              disabled={!canGoPrev}
              style={[styles.arrowButton, !canGoPrev && styles.arrowButtonDisabled]}
            >
              <Text style={styles.arrowButtonText}>←</Text>
            </Pressable>

            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <Pressable
                onPress={openCover}
                style={[styles.dotButton, isCoverView && styles.dotButtonActive]}
              >
                <Text
                  style={[
                    styles.dotButtonText,
                    isCoverView && styles.dotButtonTextActive,
                  ]}
                >
                  Cover
                </Text>
              </Pressable>

              {pages.map((page, idx) => {
                const active = idx === currentIndex;
                return (
                  <Pressable
                    key={page.id}
                    onPress={() => setCurrentIndex(idx)}
                    style={[styles.dotButton, active && styles.dotButtonActive]}
                  >
                    <Text
                      style={[
                        styles.dotButtonText,
                        active && styles.dotButtonTextActive,
                      ]}
                    >
                      {page.page_number}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Pressable
              onPress={nextPage}
              disabled={!canGoNext}
              style={[styles.arrowButton, !canGoNext && styles.arrowButtonDisabled]}
            >
              <Text style={styles.arrowButtonText}>→</Text>
            </Pressable>
          </View>
        </Card>

        {!!errorText && (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6",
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
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "600",
  },
  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#fff",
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
  heroBox: {
    backgroundColor: "#081534",
    borderRadius: 30,
    padding: 18,
    marginBottom: 16,
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 10,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 30,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroCompany: {
    color: "#bfdbfe",
    fontSize: 13,
    fontWeight: "900",
    textTransform: "uppercase",
    marginBottom: 8,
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
  heroMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  pageCounterBox: {
    backgroundColor: "#fff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pageCounterText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 12,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 26,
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
  readerImage: {
    width: "100%",
    height: 260,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
    marginBottom: 12,
  },
  coverPlaceholder: {
    width: "100%",
    height: 260,
    borderRadius: 18,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  coverPlaceholderTitle: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 8,
  },
  coverPlaceholderSub: {
    color: "#cbd5e1",
    fontSize: 14,
    fontWeight: "700",
  },
  pageImagePlaceholder: {
    width: "100%",
    height: 260,
    borderRadius: 18,
    backgroundColor: "#eef2f7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  pageImagePlaceholderText: {
    color: "#64748b",
    fontWeight: "800",
  },
  detailsBox: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 18,
    padding: 14,
  },
  detailLine: {
    color: "#374151",
    marginBottom: 6,
    lineHeight: 21,
  },
  detailLabel: {
    fontWeight: "900",
    color: "#111827",
  },
  pageNumberText: {
    color: "#64748b",
    fontWeight: "800",
    marginBottom: 6,
  },
  pageTitleText: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 6,
  },
  pageSubtitleText: {
    color: "#475569",
    fontWeight: "700",
    marginBottom: 8,
  },
  pageBodyText: {
    color: "#64748b",
    lineHeight: 21,
    marginBottom: 10,
  },
  linkedProductBox: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 16,
    padding: 14,
    marginTop: 10,
  },
  linkedProductLabel: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 13,
    marginBottom: 6,
  },
  linkedProductTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  metaText: {
    color: "#64748b",
    fontWeight: "600",
    marginBottom: 6,
  },
  primaryAction: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 10,
  },
  primaryActionText: {
    color: "#fff",
    fontWeight: "800",
  },
  navigatorRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  arrowButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
  },
  arrowButtonDisabled: {
    backgroundColor: "#94a3b8",
  },
  arrowButtonText: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "900",
  },
  dotButton: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "#fff",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginRight: 8,
  },
  dotButtonActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  dotButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  dotButtonTextActive: {
    color: "#fff",
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  emptyText: {
    color: "#64748b",
    lineHeight: 21,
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