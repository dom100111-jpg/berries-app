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
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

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

function buildImageUrl(path?: string | null, updatedAt?: string | null) {
  if (!path) return "";

  const trimmed = String(path).trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const version = updatedAt
      ? encodeURIComponent(updatedAt)
      : encodeURIComponent(trimmed);
    return `${trimmed}${trimmed.includes("?") ? "&" : "?"}v=${version}`;
  }

  const cleanPath = trimmed.replace(/^\/+/, "");
  if (!cleanPath) return "";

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

function StatusPill({
  label,
  tone = "default",
}: {
  label: string;
  tone?: "default" | "draft" | "published" | "archived";
}) {
  const toneStyle =
    tone === "published"
      ? { bg: "#dcfce7", border: "#86efac", text: "#166534" }
      : tone === "archived"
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
      style={[
        styles.arrowButton,
        disabled ? styles.arrowButtonDisabled : undefined,
      ]}
    >
      <Text style={styles.arrowButtonText}>{label}</Text>
    </Pressable>
  );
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

    try {
      setErrorText("");
      setCoverFailed(false);
      setPageImageFailures({});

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

      const productIds = [
        ...new Set(safePages.map((p) => p.product_id).filter(Boolean)),
      ] as string[];

      if (productIds.length > 0) {
        const { data: productRows } = await supabase
          .from("work_products")
          .select("id, name, product_name, title, item_name, category, status")
          .in("id", productIds);

        const map: Record<string, WorkProductRow> = {};
        for (const row of (productRows as WorkProductRow[]) ?? []) {
          map[row.id] = row;
        }
        setProductsById(map);
      } else {
        setProductsById({});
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

  const coverUrl = useMemo(
    () => buildImageUrl(magazine?.cover_image_path, magazine?.updated_at),
    [magazine?.cover_image_path, magazine?.updated_at]
  );

  const currentPage = currentIndex >= 0 ? pages[currentIndex] : null;

  const currentHeroUrl = useMemo(
    () => buildImageUrl(currentPage?.hero_image_path, currentPage?.updated_at),
    [currentPage?.hero_image_path, currentPage?.updated_at]
  );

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
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "#f3f4f6" }}
      >
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading magazine book...</Text>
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
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Magazine not found</Text>

          {!!errorText && <Text style={styles.errorText}>{errorText}</Text>}

          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else {
                router.replace({
                  pathname: "/company-stack/magazine/[magazineId]",
                  params: { magazineId },
                });
              }
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>Go Back</Text>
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
              if (router.canGoBack()) router.back();
              else {
                router.replace({
                  pathname: "/company-stack/magazine/[magazineId]",
                  params: { magazineId: magazine.id },
                });
              }
            }}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.heroBox}>
            <Text style={styles.heroMiniTitle}>MAGAZINE READER</Text>
            <Text style={styles.heroTitle}>{magazine.title}</Text>

            {!!magazine.subtitle && (
              <Text style={styles.heroSubtitle}>{magazine.subtitle}</Text>
            )}

            {!!magazine.description && (
              <Text style={styles.heroDescription}>{magazine.description}</Text>
            )}

            <View style={styles.heroMetaRow}>
              <StatusPill label={magazine.status || "draft"} tone={statusTone} />

              <View style={styles.pageCounterBox}>
                <Text style={styles.pageCounterText}>{currentProgressText}</Text>
              </View>
            </View>
          </View>

          <Card title="Search Book">
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search page number, title, keyword, product..."
              placeholderTextColor="#94a3b8"
              style={styles.input}
            />

            <View style={styles.searchActionRow}>
              <Pressable onPress={runSearch} style={styles.primaryActionButton}>
                <Text style={styles.primaryActionButtonText}>Search</Text>
              </Pressable>

              <Pressable onPress={openCover} style={styles.secondaryActionButton}>
                <Text style={styles.secondaryActionButtonText}>Open Cover</Text>
              </Pressable>
            </View>

            <View style={styles.jumpRow}>
              <TextInput
                value={jumpPage}
                onChangeText={setJumpPage}
                placeholder="Jump to page"
                placeholderTextColor="#94a3b8"
                keyboardType="number-pad"
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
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

          <Card
            title={isCoverView ? "Cover Page" : `Page ${currentPage?.page_number || ""}`}
          >
            {isCoverView ? (
              <>
                {coverUrl && !coverFailed ? (
                  <Image
                    source={{ uri: coverUrl }}
                    style={styles.readerImage}
                    resizeMode="cover"
                    onError={(e) => {
                      console.log("COMPANY MAGAZINE COVER LOAD ERROR:", {
                        magazineId: magazine.id,
                        title: magazine.title,
                        path: magazine.cover_image_path,
                        url: coverUrl,
                        error: e.nativeEvent,
                      });
                      setCoverFailed(true);
                    }}
                  />
                ) : (
                  <View style={styles.coverFallback}>
                    <Text style={styles.coverFallbackTitle}>{magazine.title}</Text>
                    <Text style={styles.coverFallbackSubtitle}>
                      {magazine.subtitle || "Magazine Cover"}
                    </Text>
                  </View>
                )}

                <View style={styles.detailsPanel}>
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
                    {magazine.visibility || "internal"}
                  </Text>
                </View>
              </>
            ) : currentPage ? (
              <>
                {currentHeroUrl && !pageImageFailures[currentPage.id] ? (
                  <Image
                    source={{ uri: currentHeroUrl }}
                    style={styles.readerImage}
                    resizeMode="cover"
                    onError={(e) => {
                      console.log("COMPANY MAGAZINE PAGE LOAD ERROR:", {
                        pageId: currentPage.id,
                        pageNumber: currentPage.page_number,
                        path: currentPage.hero_image_path,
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
                  <View style={styles.pageFallback}>
                    <Text style={styles.pageFallbackText}>No page image</Text>
                  </View>
                )}

                <View style={styles.detailsPanel}>
                  <Text style={styles.pageNumberText}>
                    Page {currentPage.page_number}
                  </Text>

                  <Text style={styles.pageTitleText}>
                    {currentPage.title || `Page ${currentPage.page_number}`}
                  </Text>

                  {!!currentPage.subtitle && (
                    <Text style={styles.pageSubtitleText}>
                      {currentPage.subtitle}
                    </Text>
                  )}

                  {!!currentPage.status_label && (
                    <View style={{ marginBottom: 10 }}>
                      <StatusPill label={currentPage.status_label} />
                    </View>
                  )}

                  {!!currentPage.product_id && (
                    <View style={styles.linkedProductBox}>
                      <Text style={styles.linkedProductLabel}>Linked Product</Text>

                      <Text style={styles.linkedProductTitle}>
                        {getProductTitle(productsById[currentPage.product_id])}
                      </Text>

                      {!!productsById[currentPage.product_id]?.category && (
                        <Text style={styles.metaText}>
                          Category: {productsById[currentPage.product_id]?.category}
                        </Text>
                      )}

                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: "/company-stack/magazine-page/[pageId]",
                            params: { pageId: currentPage.id },
                          })
                        }
                        style={styles.secondaryInlineButton}
                      >
                        <Text style={styles.secondaryInlineButtonText}>
                          Open Page Details
                        </Text>
                      </Pressable>
                    </View>
                  )}

                  <Text style={styles.pageBodyText}>
                    {currentPage.body || "No page body yet."}
                  </Text>

                  {!!currentPage.search_keywords && (
                    <View style={styles.keywordBox}>
                      <Text style={styles.keywordTitle}>Search Keywords</Text>
                      <Text style={styles.keywordText}>
                        {currentPage.search_keywords}
                      </Text>
                    </View>
                  )}
                </View>
              </>
            ) : (
              <Text style={styles.emptyText}>No page selected.</Text>
            )}
          </Card>

          <Card title="Page Navigator">
            <View style={styles.navigatorTopRow}>
              <ArrowButton label="‹" onPress={previousPage} disabled={!canGoPrev} />

              <View style={styles.navigatorCenter}>
                <Text style={styles.navigatorCenterTitle}>
                  {isCoverView ? "Cover" : `Page ${currentPage?.page_number || ""}`}
                </Text>
                <Text style={styles.navigatorCenterSubtitle}>
                  {pageCount} total page{pageCount === 1 ? "" : "s"}
                </Text>
              </View>

              <ArrowButton label="›" onPress={nextPage} disabled={!canGoNext} />
            </View>

            {filteredPages.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 4 }}
              >
                <Pressable
                  onPress={openCover}
                  style={[
                    styles.dotButton,
                    isCoverView ? styles.dotButtonActive : undefined,
                  ]}
                >
                  <Text
                    style={[
                      styles.dotButtonText,
                      isCoverView ? styles.dotButtonTextActive : undefined,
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
                        setCurrentIndex(actualIndex);
                        setJumpPage(String(page.page_number));
                      }}
                      style={[
                        styles.dotButton,
                        active ? styles.dotButtonActive : undefined,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dotButtonText,
                          active ? styles.dotButtonTextActive : undefined,
                        ]}
                      >
                        {page.page_number}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : (
              <Text style={styles.emptyText}>No pages matched your search.</Text>
            )}
          </Card>

          <Card title="Quick Actions">
            <View style={styles.quickActionsWrap}>
              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/magazine/[magazineId]",
                    params: { magazineId: magazine.id },
                  })
                }
                style={styles.primaryQuickButton}
              >
                <Text style={styles.primaryQuickButtonText}>Manage Magazine</Text>
              </Pressable>

              <Pressable
                onPress={() =>
                  router.push({
                    pathname: "/company-stack/magazine-page-create/[magazineId]",
                    params: { magazineId: magazine.id },
                  })
                }
                style={styles.secondaryQuickButton}
              >
                <Text style={styles.secondaryQuickButtonText}>Add Page</Text>
              </Pressable>

              {currentPage ? (
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/company-stack/magazine-page/[pageId]",
                      params: { pageId: currentPage.id },
                    })
                  }
                  style={styles.secondaryQuickButton}
                >
                  <Text style={styles.secondaryQuickButtonText}>
                    Open This Page
                  </Text>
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

          {!!membership && (
            <View style={{ paddingBottom: 8 }}>
              <Text style={styles.footerText}>
                Internal company magazine reader ready.
              </Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = {
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6" as const,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 34,
  },
  centerBox: {
    flex: 1,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "600" as const,
  },
  backButton: {
    alignSelf: "flex-start" as const,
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
    fontWeight: "800" as const,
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
    fontWeight: "900" as const,
    letterSpacing: 1,
    marginBottom: 10,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 30,
    fontWeight: "900" as const,
    marginBottom: 6,
  },
  heroSubtitle: {
    color: "#dbeafe",
    fontSize: 15,
    fontWeight: "700" as const,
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
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    flexWrap: "wrap" as const,
  },
  pageCounterBox: {
    backgroundColor: "#fff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pageCounterText: {
    color: "#081534",
    fontWeight: "900" as const,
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
  cardHeader: {
    flexDirection: "row" as const,
    justifyContent: "space-between" as const,
    alignItems: "center" as const,
    marginBottom: 14,
    gap: 12,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "900" as const,
    color: "#111827",
    flex: 1,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: "#fff",
    fontSize: 16,
    color: "#111827",
    marginBottom: 12,
  },
  searchActionRow: {
    flexDirection: "row" as const,
    gap: 10,
    marginBottom: 12,
  },
  primaryActionButton: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center" as const,
  },
  primaryActionButtonText: {
    color: "#fff",
    fontWeight: "800" as const,
  },
  secondaryActionButton: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center" as const,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  secondaryActionButtonText: {
    color: "#081534",
    fontWeight: "800" as const,
  },
  jumpRow: {
    flexDirection: "row" as const,
    gap: 10,
  },
  goButton: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  goButtonText: {
    color: "#fff",
    fontWeight: "800" as const,
  },
  matchText: {
    marginTop: 12,
    color: "#64748b",
    fontWeight: "700" as const,
  },
  readerImage: {
    width: "100%" as const,
    height: 240,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
    marginBottom: 12,
  },
  coverFallback: {
    width: "100%" as const,
    height: 240,
    borderRadius: 18,
    backgroundColor: "#081534",
    alignItems: "center" as const,
    justifyContent: "center" as const,
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  coverFallbackTitle: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900" as const,
    textAlign: "center" as const,
    marginBottom: 8,
  },
  coverFallbackSubtitle: {
    color: "#cbd5e1",
    fontSize: 14,
    fontWeight: "700" as const,
    textAlign: "center" as const,
  },
  pageFallback: {
    width: "100%" as const,
    height: 240,
    borderRadius: 18,
    backgroundColor: "#eef2f7",
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 12,
  },
  pageFallbackText: {
    color: "#64748b",
    fontWeight: "800" as const,
  },
  detailsPanel: {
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
    fontWeight: "900" as const,
    color: "#111827",
  },
  pageNumberText: {
    color: "#64748b",
    fontWeight: "800" as const,
    marginBottom: 6,
  },
  pageTitleText: {
    fontSize: 22,
    fontWeight: "900" as const,
    color: "#111827",
    marginBottom: 6,
  },
  pageSubtitleText: {
    color: "#475569",
    fontWeight: "700" as const,
    marginBottom: 8,
  },
  linkedProductBox: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  linkedProductLabel: {
    color: "#081534",
    fontWeight: "800" as const,
    fontSize: 13,
    marginBottom: 6,
  },
  linkedProductTitle: {
    fontSize: 18,
    fontWeight: "900" as const,
    color: "#111827",
    marginBottom: 8,
  },
  metaText: {
    color: "#64748b",
    fontWeight: "600" as const,
    marginBottom: 8,
  },
  secondaryInlineButton: {
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center" as const,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    marginTop: 4,
  },
  secondaryInlineButtonText: {
    color: "#081534",
    fontWeight: "800" as const,
    fontSize: 13,
  },
  pageBodyText: {
    color: "#374151",
    lineHeight: 24,
    fontSize: 16,
    marginBottom: 14,
  },
  keywordBox: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 16,
    padding: 12,
  },
  keywordTitle: {
    color: "#111827",
    fontWeight: "800" as const,
    marginBottom: 4,
  },
  keywordText: {
    color: "#64748b",
    lineHeight: 21,
  },
  navigatorTopRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 18,
    marginBottom: 14,
  },
  navigatorCenter: {
    minWidth: 120,
    alignItems: "center" as const,
  },
  navigatorCenterTitle: {
    color: "#111827",
    fontWeight: "900" as const,
    fontSize: 16,
    textAlign: "center" as const,
  },
  navigatorCenterSubtitle: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700" as const,
    marginTop: 4,
    textAlign: "center" as const,
  },
  arrowButton: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: "#081534",
  },
  arrowButtonDisabled: {
    backgroundColor: "#cbd5e1",
  },
  arrowButtonText: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900" as const,
    marginTop: -2,
  },
  dotButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#d1d5db",
    backgroundColor: "#fff",
    marginRight: 10,
  },
  dotButtonActive: {
    borderColor: "#081534",
    backgroundColor: "#081534",
  },
  dotButtonText: {
    color: "#111827",
    fontWeight: "800" as const,
  },
  dotButtonTextActive: {
    color: "#fff",
  },
  quickActionsWrap: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  primaryQuickButton: {
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  primaryQuickButtonText: {
    color: "#fff",
    fontWeight: "800" as const,
  },
  secondaryQuickButton: {
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  secondaryQuickButtonText: {
    color: "#081534",
    fontWeight: "800" as const,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900" as const,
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
    fontWeight: "900" as const,
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    lineHeight: 21,
  },
  footerText: {
    color: "#94a3b8",
    fontSize: 12,
    textAlign: "center" as const,
    fontWeight: "600" as const,
  },
};