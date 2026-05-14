import AsyncStorage from "@react-native-async-storage/async-storage";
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
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const MAGAZINE_IMAGES_BUCKET = "magazine-images";
const PRODUCT_IMAGES_BUCKET = "product-images";
const COMPANY_CLIENT_SESSION_KEY_PREFIX =
  "berries_marketplace_company_client_session_";

type CompanyRow = {
  id: string;
  name: string;
  description?: string | null;
  code?: string | null;
};

type WorkMagazineRow = {
  id: string;
  company_id: string;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  cover_image_path?: string | null;
  total_pages?: number | null;
  status?: string | null;
  visibility?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type WorkProductRow = {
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
  company_id?: string | null;
  image_path?: string | null;
  position?: number | null;
  is_cover?: boolean | null;
  created_at?: string | null;
};

type StoredCompanyClientSession = {
  clientId: string;
  companyId: string;
  buyerUserId: string;
  email: string;
  clientName: string;
  clientType: string;
  loggedInAt: string;
};

type ProductFilter = "all" | "client" | "public" | "in_stock" | "services" | "items";

type MagazinePageRow = {
  id: string;
  company_id?: string | null;
  magazine_id: string;
  product_id?: string | null;
  page_number?: number | null;
  created_at?: string | null;
};

function getSessionKey(userId: string, companyId: string) {
  return `${COMPANY_CLIENT_SESSION_KEY_PREFIX}${userId}_${companyId}`;
}

function buildBucketImageUrl(bucket: string, path?: string | null, updatedAt?: string | null) {
  if (!path) return "";
  const trimmed = String(path).trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const version = updatedAt ? encodeURIComponent(updatedAt) : encodeURIComponent(trimmed);
    return `${trimmed}${trimmed.includes("?") ? "&" : "?"}v=${version}`;
  }

  const cleanPath = trimmed.replace(/^\/+/, "");
  const { data } = supabase.storage.from(bucket).getPublicUrl(cleanPath);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt ? encodeURIComponent(updatedAt) : encodeURIComponent(cleanPath);
  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function getMagazineImageUrl(item: WorkMagazineRow) {
  return buildBucketImageUrl(MAGAZINE_IMAGES_BUCKET, item.cover_image_path, item.updated_at);
}

function getProductImageUrl(image?: ProductImageRow | null) {
  return buildBucketImageUrl(PRODUCT_IMAGES_BUCKET, image?.image_path, image?.created_at);
}

function getProductTitle(product?: WorkProductRow | null) {
  if (!product) return "Product";
  return product.product_name || product.name || product.title || product.item_name || "Product";
}

function getPriceText(product?: WorkProductRow | null) {
  if (!product) return "Price on request";
  if (product.price === null || product.price === undefined || String(product.price).trim() === "") {
    return "Price on request";
  }

  const num = Number(product.price);
  if (!Number.isFinite(num)) return `${product.currency || "SZL"} ${String(product.price)}`;
  return `${product.currency || "SZL"} ${num.toFixed(2)}`;
}

function isServiceProduct(product?: WorkProductRow | null) {
  const category = String(product?.category || "").toLowerCase();
  const title = getProductTitle(product).toLowerCase();
  const description = String(product?.description || "").toLowerCase();

  return category.includes("service") || title.includes("service") || description.includes("service");
}

function mergeProductsById(products: WorkProductRow[]) {
  const map = new Map<string, WorkProductRow>();

  for (const item of products) {
    if (!item?.id) continue;
    const existing = map.get(item.id);

    if (!existing) {
      map.set(item.id, item);
      continue;
    }

    map.set(item.id, {
      ...existing,
      ...item,
      visibility: item.visibility || existing.visibility,
      updated_at: item.updated_at || existing.updated_at,
      created_at: item.created_at || existing.created_at,
    });
  }

  return Array.from(map.values()).sort((a, b) => {
    const aTime = a.updated_at || a.created_at || "";
    const bTime = b.updated_at || b.created_at || "";
    return String(bTime).localeCompare(String(aTime));
  });
}

function Chip({ label }: { label: string }) {
  return (
    <View style={styles.chip}>
      <Text style={styles.chipText}>{label}</Text>
    </View>
  );
}

function FilterButton({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.filterButton, active && styles.filterButtonActive]}>
      <Text style={[styles.filterButtonText, active && styles.filterButtonTextActive]}>{label}</Text>
    </Pressable>
  );
}

function MagazineCard({
  item,
  fallbackProductImage,
  onOpen,
}: {
  item: WorkMagazineRow;
  fallbackProductImage?: ProductImageRow | null;
  onOpen: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);

  const coverUrl = useMemo(() => getMagazineImageUrl(item), [item]);
  const fallbackImageUrl = useMemo(() => getProductImageUrl(fallbackProductImage), [fallbackProductImage]);
  const finalImageUrl = coverUrl || fallbackImageUrl;

  return (
    <Pressable style={styles.magazineCard} onPress={onOpen}>
      <View style={styles.magazineImageWrap}>
        {finalImageUrl && !imageFailed ? (
          <Image
            source={{ uri: finalImageUrl }}
            style={styles.magazineImage}
            resizeMode="cover"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <View style={styles.imageFallback}>
            <Text style={styles.imageFallbackText} numberOfLines={2}>
              {item.title || "Magazine"}
            </Text>
          </View>
        )}
      </View>

      <Text style={styles.itemTitle} numberOfLines={1}>
        {item.title}
      </Text>
      <Text style={styles.itemMeta}>{item.visibility || "client"}</Text>
    </Pressable>
  );
}

function ProductCard({
  item,
  coverImage,
  onOpen,
  onBuy,
  width,
}: {
  item: WorkProductRow;
  coverImage?: ProductImageRow | null;
  onOpen: () => void;
  onBuy: () => void;
  width: number;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const imageUrl = useMemo(() => getProductImageUrl(coverImage), [coverImage]);

  return (
    <View style={[styles.productCard, { width }]}>
      <Pressable onPress={onOpen}>
        <View style={styles.productImageWrap}>
          {imageUrl && !imageFailed ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.productImage}
              resizeMode="cover"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <View style={styles.imageFallback}>
              <Text style={styles.imageFallbackText} numberOfLines={2}>
                {getProductTitle(item)}
              </Text>
            </View>
          )}
        </View>

        <Text style={styles.itemTitle} numberOfLines={2}>
          {getProductTitle(item)}
        </Text>
        <Text style={styles.itemMeta} numberOfLines={1}>
          {getPriceText(item)}
        </Text>
      </Pressable>

      <View style={styles.productActions}>
        <Pressable style={styles.lightAction} onPress={onOpen}>
          <Text style={styles.lightActionText}>View</Text>
        </Pressable>
        <Pressable style={styles.darkAction} onPress={onBuy}>
          <Text style={styles.darkActionText}>Buy</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function CompanyPrivateSpaceScreen() {
  const { companyId } = useLocalSearchParams<{ companyId?: string | string[] }>();
  const resolvedCompanyId = Array.isArray(companyId) ? companyId[0] : companyId;
  const { width } = useWindowDimensions();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [session, setSession] = useState<StoredCompanyClientSession | null>(null);

  const [clientMagazines, setClientMagazines] = useState<WorkMagazineRow[]>([]);
  const [publicMagazines, setPublicMagazines] = useState<WorkMagazineRow[]>([]);
  const [clientProducts, setClientProducts] = useState<WorkProductRow[]>([]);
  const [publicProducts, setPublicProducts] = useState<WorkProductRow[]>([]);

  const [productCoverById, setProductCoverById] = useState<Record<string, ProductImageRow>>({});
  const [magazineFallbackCoverById, setMagazineFallbackCoverById] = useState<Record<string, ProductImageRow>>({});
  const [selectedFilter, setSelectedFilter] = useState<ProductFilter>("all");

  const productColumns = useMemo(() => {
    if (width >= 1100) return 4;
    if (width >= 780) return 3;
    return 2;
  }, [width]);

  const productGap = 12;

  const productCardWidth = useMemo(() => {
    const usableWidth = width - 32;
    const totalGap = productGap * (productColumns - 1);
    return (usableWidth - totalGap) / productColumns;
  }, [width, productColumns]);

  const loadData = useCallback(async () => {
    if (!resolvedCompanyId) {
      setErrorText("Missing company id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (!uid) {
        setErrorText("Please log in to Berries first.");
        setLoading(false);
        setRefreshing(false);
        router.replace("/login");
        return;
      }

      const sessionKey = getSessionKey(uid, resolvedCompanyId);
      const rawSession = await AsyncStorage.getItem(sessionKey);

      if (!rawSession) {
        setLoading(false);
        setRefreshing(false);
        router.replace({
          pathname: "/marketplace/company-client-login/[companyId]",
          params: { companyId: resolvedCompanyId },
        });
        return;
      }

      let parsedSession: StoredCompanyClientSession | null = null;

      try {
        parsedSession = JSON.parse(rawSession) as StoredCompanyClientSession;
      } catch {
        parsedSession = null;
      }

      if (
        !parsedSession ||
        parsedSession.companyId !== resolvedCompanyId ||
        parsedSession.buyerUserId !== uid
      ) {
        await AsyncStorage.removeItem(sessionKey);
        setLoading(false);
        setRefreshing(false);

        router.replace({
          pathname: "/marketplace/company-client-login/[companyId]",
          params: { companyId: resolvedCompanyId },
        });
        return;
      }

      setSession(parsedSession);

      const { data: companyRow, error: companyError } = await supabase
        .from("companies")
        .select("id, name, description, code")
        .eq("id", resolvedCompanyId)
        .maybeSingle();

      if (companyError) {
        setErrorText(companyError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!companyRow) {
        setErrorText("Company not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setCompany(companyRow as CompanyRow);

      const [clientMagazineResponse, publicMagazineResponse, clientProductResponse, publicProductResponse] =
        await Promise.all([
          supabase
            .from("work_magazines")
            .select("id, company_id, title, subtitle, description, cover_image_path, total_pages, status, visibility, created_at, updated_at")
            .eq("company_id", resolvedCompanyId)
            .eq("visibility", "client")
            .neq("status", "archived")
            .order("updated_at", { ascending: false }),
          supabase
            .from("work_magazines")
            .select("id, company_id, title, subtitle, description, cover_image_path, total_pages, status, visibility, created_at, updated_at")
            .eq("company_id", resolvedCompanyId)
            .eq("visibility", "public")
            .neq("status", "archived")
            .order("updated_at", { ascending: false }),
          supabase
            .from("work_products")
            .select("id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility, created_at, updated_at")
            .eq("company_id", resolvedCompanyId)
            .eq("visibility", "client")
            .order("updated_at", { ascending: false }),
          supabase
            .from("work_products")
            .select("id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility, created_at, updated_at")
            .eq("company_id", resolvedCompanyId)
            .eq("visibility", "public")
            .order("updated_at", { ascending: false }),
        ]);

      if (clientMagazineResponse.error) throw clientMagazineResponse.error;
      if (publicMagazineResponse.error) throw publicMagazineResponse.error;
      if (clientProductResponse.error) throw clientProductResponse.error;
      if (publicProductResponse.error) throw publicProductResponse.error;

      const safeClientMagazines = (clientMagazineResponse.data as WorkMagazineRow[]) ?? [];
      const safePublicMagazines = (publicMagazineResponse.data as WorkMagazineRow[]) ?? [];
      const safeClientProducts = (clientProductResponse.data as WorkProductRow[]) ?? [];
      const safePublicProducts = (publicProductResponse.data as WorkProductRow[]) ?? [];

      setClientMagazines(safeClientMagazines);
      setPublicMagazines(safePublicMagazines);

      const allMagazines = [...safeClientMagazines, ...safePublicMagazines];
      const magazineIds = allMagazines.map((m) => m.id).filter(Boolean);

      let magazineProducts: WorkProductRow[] = [];
      let firstProductIdByMagazineId: Record<string, string> = {};

      if (magazineIds.length > 0) {
        const { data: pageRows, error: pagesError } = await supabase
          .from("work_magazine_pages")
          .select("id, company_id, magazine_id, product_id, page_number, created_at")
          .in("magazine_id", magazineIds)
          .not("product_id", "is", null)
          .order("page_number", { ascending: true })
          .order("created_at", { ascending: true });

        if (!pagesError) {
          const safePages = (pageRows as MagazinePageRow[]) ?? [];

          for (const page of safePages) {
            if (!page.magazine_id || !page.product_id) continue;
            if (!firstProductIdByMagazineId[page.magazine_id]) {
              firstProductIdByMagazineId[page.magazine_id] = page.product_id;
            }
          }

          const magazineProductIds = [
            ...new Set(safePages.map((page) => page.product_id).filter(Boolean)),
          ] as string[];

          if (magazineProductIds.length > 0) {
            const { data: magazineProductRows, error: magazineProductsError } = await supabase
              .from("work_products")
              .select("id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility, created_at, updated_at")
              .in("id", magazineProductIds);

            if (!magazineProductsError) {
              magazineProducts = (magazineProductRows as WorkProductRow[]) ?? [];
            }
          }
        }
      }

      const mergedClientProducts = mergeProductsById([
        ...safeClientProducts,
        ...magazineProducts.filter((item) => String(item.visibility || "").toLowerCase() === "client"),
      ]);

      const mergedPublicProducts = mergeProductsById([
        ...safePublicProducts,
        ...magazineProducts.filter((item) => String(item.visibility || "").toLowerCase() === "public"),
      ]);

      setClientProducts(mergedClientProducts);
      setPublicProducts(mergedPublicProducts);

      const allProducts = [...mergedClientProducts, ...mergedPublicProducts];
      const allProductIds = [...new Set(allProducts.map((p) => p.id).filter(Boolean))];

      if (allProductIds.length > 0) {
        const { data: imageRows, error: imageError } = await supabase
          .from("work_product_images")
          .select("id, product_id, company_id, image_path, position, is_cover, created_at")
          .in("product_id", allProductIds)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true })
          .order("created_at", { ascending: true });

        if (imageError) throw imageError;

        const coverMap: Record<string, ProductImageRow> = {};
        for (const row of (imageRows as ProductImageRow[]) ?? []) {
          if (!row.product_id || !row.image_path) continue;
          if (!coverMap[row.product_id]) coverMap[row.product_id] = row;
        }

        setProductCoverById(coverMap);

        const magazineCoverMap: Record<string, ProductImageRow> = {};
        for (const magazine of allMagazines) {
          const linkedProductId = firstProductIdByMagazineId[magazine.id];
          if (linkedProductId && coverMap[linkedProductId]) {
            magazineCoverMap[magazine.id] = coverMap[linkedProductId];
          }
        }

        setMagazineFallbackCoverById(magazineCoverMap);
      } else {
        setProductCoverById({});
        setMagazineFallbackCoverById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [resolvedCompanyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const combinedMagazines = useMemo(() => [...clientMagazines, ...publicMagazines], [clientMagazines, publicMagazines]);

  const combinedProducts = useMemo(
    () => mergeProductsById([...clientProducts, ...publicProducts]),
    [clientProducts, publicProducts]
  );

  const filteredProducts = useMemo(() => {
    return combinedProducts.filter((product) => {
      const visibility = String(product.visibility || "").toLowerCase();
      const stock = Number(product.stock_quantity || 0);
      const service = isServiceProduct(product);

      if (selectedFilter === "all") return true;
      if (selectedFilter === "client") return visibility === "client";
      if (selectedFilter === "public") return visibility === "public";
      if (selectedFilter === "in_stock") return stock > 0;
      if (selectedFilter === "services") return service;
      if (selectedFilter === "items") return !service;
      return true;
    });
  }, [combinedProducts, selectedFilter]);

  const openMagazine = (item: WorkMagazineRow) => {
    const isPublic = String(item.visibility || "").toLowerCase() === "public";

    router.push({
      pathname: isPublic
        ? "/marketplace/public-magazine/[magazineId]"
        : "/marketplace/private-magazine-reader/[magazineId]",
      params: {
        magazineId: item.id,
        companyId: resolvedCompanyId,
      },
    });
  };

  const openProduct = (item: WorkProductRow) => {
    if (!resolvedCompanyId) return;

    router.push({
      pathname: "/marketplace/individual-product/[productId]",
      params: {
        productId: item.id,
        companyId: resolvedCompanyId,
        access: "client",
      },
    });
  };

  const removeAccessAndExit = async () => {
    if (!resolvedCompanyId) return;

    const { data: authData } = await supabase.auth.getUser();
    const uid = authData.user?.id;

    if (uid) {
      await AsyncStorage.removeItem(getSessionKey(uid, resolvedCompanyId));
    }

    router.replace({
      pathname: "/marketplace/company/[companyId]",
      params: { companyId: resolvedCompanyId },
    });
  };

  const openCart = () => {
    if (!resolvedCompanyId) return;
    router.push({
      pathname: "/marketplace/private-client-cart/[companyId]",
      params: { companyId: resolvedCompanyId },
    });
  };

  const openOrders = () => {
    if (!resolvedCompanyId) return;
    router.push({
      pathname: "/marketplace/private-client-orders/[companyId]",
      params: { companyId: resolvedCompanyId },
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading private space...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!company) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Private space not found</Text>
          {!!errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
          <Pressable
            style={styles.backButton}
            onPress={() =>
              router.replace({
                pathname: "/marketplace/company/[companyId]",
                params: { companyId: resolvedCompanyId },
              })
            }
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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.topHeader}>
          <Pressable
            onPress={() =>
              router.replace({
                pathname: "/marketplace/company/[companyId]",
                params: { companyId: resolvedCompanyId },
              })
            }
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.headerActions}>
            <Pressable onPress={openCart} style={styles.headerAction}>
              <Text style={styles.headerActionText}>Cart</Text>
            </Pressable>
            <Pressable onPress={openOrders} style={styles.headerAction}>
              <Text style={styles.headerActionText}>Orders</Text>
            </Pressable>
          </View>
        </View>

        <View style={styles.hero}>
          <Text style={styles.smallKicker}>PRIVATE CLIENT SPACE</Text>
          <Text style={styles.heroTitle}>{company.name}</Text>

          <View style={styles.shortLine} />

          <View style={styles.clientLine}>
            <Text style={styles.clientLabel}>Client</Text>
            <Text style={styles.clientName}>{session?.clientName || "—"}</Text>
          </View>

          <View style={styles.chipRow}>
            <Chip label={`${clientProducts.length} Client Products`} />
            <Chip label={`${publicProducts.length} Public Products`} />
            <Chip label={`${combinedMagazines.length} Magazines`} />
          </View>
        </View>

        <View style={styles.sectionTop}>
          <Text style={styles.sectionTitle}>Magazines</Text>
          <Text style={styles.sectionRight}>{combinedMagazines.length}</Text>
        </View>

        {combinedMagazines.length === 0 ? (
          <Text style={styles.emptyText}>No magazines available yet.</Text>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalShelf}
          >
            {combinedMagazines.map((item) => (
              <MagazineCard
                key={item.id}
                item={item}
                fallbackProductImage={magazineFallbackCoverById[item.id]}
                onOpen={() => openMagazine(item)}
              />
            ))}
          </ScrollView>
        )}

        <View style={styles.sectionTop}>
          <Text style={styles.sectionTitle}>Products</Text>
          <Text style={styles.sectionRight}>{filteredProducts.length}</Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersRow}
        >
          <FilterButton label="All" active={selectedFilter === "all"} onPress={() => setSelectedFilter("all")} />
          <FilterButton label="Client" active={selectedFilter === "client"} onPress={() => setSelectedFilter("client")} />
          <FilterButton label="Public" active={selectedFilter === "public"} onPress={() => setSelectedFilter("public")} />
          <FilterButton label="In stock" active={selectedFilter === "in_stock"} onPress={() => setSelectedFilter("in_stock")} />
          <FilterButton label="Items" active={selectedFilter === "items"} onPress={() => setSelectedFilter("items")} />
          <FilterButton label="Services" active={selectedFilter === "services"} onPress={() => setSelectedFilter("services")} />
        </ScrollView>

        {filteredProducts.length === 0 ? (
          <Text style={styles.emptyText}>No products match this filter.</Text>
        ) : (
          <View style={[styles.productGrid, { gap: productGap }]}>
            {filteredProducts.map((item) => (
              <ProductCard
                key={item.id}
                item={item}
                width={productCardWidth}
                coverImage={productCoverById[item.id]}
                onOpen={() => openProduct(item)}
                onBuy={() => openProduct(item)}
              />
            ))}
          </View>
        )}

        <Pressable onPress={removeAccessAndExit} style={styles.removeAccess}>
          <Text style={styles.removeAccessText}>Remove private access</Text>
        </Pressable>

        {!!errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "rgba(234,246,255,0.86)",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 36,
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
    fontWeight: "700",
  },
  topHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  backButton: {
    paddingVertical: 8,
    paddingHorizontal: 2,
  },
  backButtonText: {
    color: "#0f172a",
    fontWeight: "900",
    fontSize: 14,
  },
  headerActions: {
    flexDirection: "row",
    gap: 14,
  },
  headerAction: {
    paddingVertical: 8,
  },
  headerActionText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
  },
  hero: {
    paddingVertical: 8,
    marginBottom: 18,
  },
  smallKicker: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 5,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 31,
    fontWeight: "900",
    marginBottom: 10,
  },
  shortLine: {
    width: 42,
    height: 3,
    borderRadius: 99,
    backgroundColor: "rgba(8,21,52,0.22)",
    marginBottom: 12,
  },
  clientLine: {
    borderLeftWidth: 3,
    borderLeftColor: "rgba(8,21,52,0.28)",
    paddingLeft: 10,
    marginBottom: 12,
  },
  clientLabel: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 12,
  },
  clientName: {
    color: "#0f172a",
    fontWeight: "900",
    fontSize: 18,
    marginTop: 2,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.50)",
    borderWidth: 1,
    borderColor: "rgba(148,163,184,0.22)",
  },
  chipText: {
    color: "#334155",
    fontSize: 12,
    fontWeight: "800",
  },
  sectionTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginTop: 10,
    marginBottom: 10,
  },
  sectionTitle: {
    color: "#0f172a",
    fontSize: 22,
    fontWeight: "900",
  },
  sectionRight: {
    color: "#64748b",
    fontWeight: "900",
    fontSize: 13,
  },
  horizontalShelf: {
    gap: 12,
    paddingRight: 12,
    paddingBottom: 10,
  },
  magazineCard: {
    width: 132,
  },
  magazineImageWrap: {
    width: 132,
    height: 168,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.42)",
    marginBottom: 8,
  },
  magazineImage: {
    width: "100%",
    height: "100%",
  },
  productGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  productCard: {
    marginBottom: 16,
  },
  productImageWrap: {
    height: 172,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.42)",
    marginBottom: 8,
  },
  productImage: {
    width: "100%",
    height: "100%",
  },
  imageFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.42)",
    padding: 10,
  },
  imageFallbackText: {
    color: "#64748b",
    fontWeight: "900",
    textAlign: "center",
  },
  itemTitle: {
    color: "#0f172a",
    fontWeight: "900",
    fontSize: 14,
    lineHeight: 18,
  },
  itemMeta: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 12,
    marginTop: 3,
    textTransform: "capitalize",
  },
  productActions: {
    flexDirection: "row",
    gap: 8,
    marginTop: 9,
  },
  lightAction: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.46)",
  },
  lightActionText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 12,
  },
  darkAction: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: "#081534",
  },
  darkActionText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 12,
  },
  filtersRow: {
    gap: 8,
    paddingBottom: 14,
  },
  filterButton: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.42)",
  },
  filterButtonActive: {
    backgroundColor: "#081534",
  },
  filterButtonText: {
    color: "#334155",
    fontWeight: "900",
    fontSize: 12,
  },
  filterButtonTextActive: {
    color: "#fff",
  },
  removeAccess: {
    alignSelf: "center",
    paddingVertical: 14,
    paddingHorizontal: 18,
    marginTop: 8,
  },
  removeAccessText: {
    color: "#64748b",
    fontWeight: "900",
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  emptyText: {
    color: "#64748b",
    fontWeight: "700",
    marginBottom: 16,
  },
  errorText: {
    color: "#b91c1c",
    fontWeight: "700",
    lineHeight: 21,
    textAlign: "center",
  },
});