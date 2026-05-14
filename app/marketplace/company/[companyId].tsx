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
  founder_user_id?: string | null;
  created_at?: string | null;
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
  company_id?: string | null;
  image_path?: string | null;
  position?: number | null;
  is_cover?: boolean | null;
  created_at?: string | null;
};

type MagazinePageRow = {
  id: string;
  company_id?: string | null;
  magazine_id: string;
  product_id?: string | null;
  page_number?: number | null;
  hero_image_path?: string | null;
  metadata_json?: Record<string, any> | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProductFilter =
  | "all"
  | "latest"
  | "price"
  | "in_stock"
  | "low_price"
  | "high_price";

type MagazineCoverMap = Record<string, string>;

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

function getProductTitle(item: ProductRow) {
  return (
    item.product_name ||
    item.name ||
    item.title ||
    item.item_name ||
    "Unnamed Product"
  );
}

function getPriceText(item: ProductRow) {
  if (item.price === null || item.price === undefined || item.price === "") {
    return "Price on request";
  }

  const numeric = Number(item.price);
  if (!Number.isFinite(numeric)) {
    return `${item.currency || "SZL"} ${String(item.price)}`;
  }

  return `${item.currency || "SZL"} ${numeric.toFixed(2)}`;
}

function getNumericPrice(item: ProductRow) {
  const numeric = Number(item.price);
  return Number.isFinite(numeric) ? numeric : 0;
}

function mergeProductsById(products: ProductRow[]) {
  const map = new Map<string, ProductRow>();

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

function ModeTextButton({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.modeTextButton}>
      <Text style={[styles.modeText, active && styles.modeTextActive]}>
        {label}
      </Text>
      {active ? <View style={styles.modeLine} /> : null}
    </Pressable>
  );
}

function FilterBar({
  selected,
  onSelect,
}: {
  selected: ProductFilter;
  onSelect: (value: ProductFilter) => void;
}) {
  const options: { value: ProductFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "latest", label: "Latest" },
    { value: "in_stock", label: "Stock" },
    { value: "low_price", label: "Low" },
    { value: "high_price", label: "High" },
  ];

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.filterRow}
    >
      {options.map((option) => {
        const active = option.value === selected;

        return (
          <Pressable
            key={option.value}
            onPress={() => onSelect(option.value)}
            style={styles.filterItem}
          >
            <Text style={[styles.filterText, active && styles.filterTextActive]}>
              {option.label}
            </Text>
            {active ? <View style={styles.filterLine} /> : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function MagazineShelfCard({
  item,
  coverUrl,
}: {
  item: MagazineRow;
  coverUrl: string;
}) {
  const [imageFailed, setImageFailed] = useState(false);

  return (
    <Pressable
      style={styles.magazineCard}
      onPress={() =>
        router.push({
          pathname: "/marketplace/public-magazine/[magazineId]",
          params: {
            magazineId: item.id,
            companyId: item.company_id,
          },
        })
      }
    >
      <View style={styles.magazinePosterWrap}>
        {coverUrl && !imageFailed ? (
          <Image
            source={{ uri: coverUrl }}
            style={styles.magazinePoster}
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

      <Text style={styles.magazineTitle} numberOfLines={1}>
        {item.title}
      </Text>
    </Pressable>
  );
}

function ProductGridCard({
  item,
  coverImage,
  buyerMode,
}: {
  item: ProductRow;
  coverImage?: ProductImageRow | null;
  buyerMode: "individual" | "company";
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const imageUrl = useMemo(() => getProductImageUrl(coverImage), [coverImage]);

  const openProduct = () => {
    router.push({
      pathname: "/marketplace/individual-product/[productId]",
      params: {
        productId: item.id,
        companyId: item.company_id,
      },
    });
  };

  const openBuy = () => {
    if (buyerMode === "company") {
      router.push({
        pathname: "/marketplace/company-client-access/[companyId]",
        params: { companyId: item.company_id },
      });
      return;
    }

    openProduct();
  };

  return (
    <Pressable style={styles.productCard} onPress={openProduct}>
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

      <View style={styles.productInfo}>
        <Text style={styles.productTitle} numberOfLines={2}>
          {getProductTitle(item)}
        </Text>

        <Text style={styles.productPrice} numberOfLines={1}>
          {getPriceText(item)}
        </Text>

        <View style={styles.productMiniActions}>
          <Pressable onPress={openProduct}>
            <Text style={styles.productLink}>View</Text>
          </Pressable>

          <Text style={styles.dot}>•</Text>

          <Pressable onPress={openBuy}>
            <Text style={styles.productLink}>
              {buyerMode === "company" ? "Company" : "Buy"}
            </Text>
          </Pressable>
        </View>
      </View>
    </Pressable>
  );
}

export default function CompanyPublicDetailScreen() {
  const params = useLocalSearchParams<{
    companyId?: string | string[];
  }>();

  const companyId = Array.isArray(params.companyId)
    ? params.companyId[0]
    : params.companyId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [magazines, setMagazines] = useState<MagazineRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [buyerMode, setBuyerMode] = useState<"individual" | "company">(
    "individual"
  );
  const [selectedFilter, setSelectedFilter] = useState<ProductFilter>("all");
  const [productCoverById, setProductCoverById] = useState<
    Record<string, ProductImageRow>
  >({});
  const [magazineCoverById, setMagazineCoverById] =
    useState<MagazineCoverMap>({});
  const [publicCartCount, setPublicCartCount] = useState(0);
  const [publicOrderCount, setPublicOrderCount] = useState(0);

  const loadData = useCallback(async () => {
    if (!companyId) {
      setErrorText("Missing company id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id || null;

      if (uid) {
        const [{ count: cartCount }, { count: orderCount }] = await Promise.all([
          supabase
            .from("public_cart_items")
            .select("*", { count: "exact", head: true })
            .eq("user_id", uid),
          supabase
            .from("public_orders")
            .select("*", { count: "exact", head: true })
            .eq("user_id", uid),
        ]);

        setPublicCartCount(cartCount || 0);
        setPublicOrderCount(orderCount || 0);
      } else {
        setPublicCartCount(0);
        setPublicOrderCount(0);
      }

      const { data: companyRow, error: companyError } = await supabase
        .from("companies")
        .select("id, name, description, code, founder_user_id, created_at")
        .eq("id", companyId)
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

      const { data: magazineRows, error: magazineError } = await supabase
        .from("work_magazines")
        .select(
          "id, company_id, title, subtitle, description, cover_image_path, total_pages, status, visibility, created_at, updated_at"
        )
        .eq("company_id", companyId)
        .eq("visibility", "public")
        .neq("status", "archived")
        .order("updated_at", { ascending: false });

      if (magazineError) {
        setErrorText(magazineError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMagazines = (magazineRows as MagazineRow[]) ?? [];
      setMagazines(safeMagazines);

      const initialMagazineCoverMap: MagazineCoverMap = {};
      for (const item of safeMagazines) {
        const direct = buildBucketImageUrl(
          MAGAZINE_IMAGES_BUCKET,
          item.cover_image_path,
          item.updated_at
        );
        if (direct) initialMagazineCoverMap[item.id] = direct;
      }

      const { data: directProductRows, error: productError } = await supabase
        .from("work_products")
        .select(
          "id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility, created_at, updated_at"
        )
        .eq("company_id", companyId)
        .eq("visibility", "public")
        .order("created_at", { ascending: false });

      if (productError) {
        setErrorText(productError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      let magazineProducts: ProductRow[] = [];
      const magazineIds = safeMagazines.map((m) => m.id).filter(Boolean);

      let safePages: MagazinePageRow[] = [];
      if (magazineIds.length > 0) {
        const { data: pageRows, error: pageError } = await supabase
          .from("work_magazine_pages")
          .select(
            "id, company_id, magazine_id, product_id, page_number, hero_image_path, metadata_json, created_at, updated_at"
          )
          .in("magazine_id", magazineIds)
          .order("page_number", { ascending: true })
          .order("created_at", { ascending: true });

        if (!pageError) {
          safePages = (pageRows as MagazinePageRow[]) ?? [];

          const magazineProductIds = [
            ...new Set(
              safePages.flatMap((row) => {
                const linkedIds = Array.isArray(row.metadata_json?.linked_product_ids)
                  ? (row.metadata_json?.linked_product_ids as string[])
                  : [];

                return [
                  ...(row.product_id ? [row.product_id] : []),
                  ...linkedIds,
                ].filter(Boolean);
              })
            ),
          ] as string[];

          if (magazineProductIds.length > 0) {
            const { data: linkedProductRows, error: linkedProductError } =
              await supabase
                .from("work_products")
                .select(
                  "id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility, created_at, updated_at"
                )
                .in("id", magazineProductIds);

            if (!linkedProductError) {
              magazineProducts = (linkedProductRows as ProductRow[]) ?? [];
            }
          }
        }
      }

      const mergedProducts = mergeProductsById([
        ...((directProductRows as ProductRow[]) ?? []),
        ...magazineProducts,
      ]).filter((item) => {
        const v = String(item.visibility || "").toLowerCase();
        return v === "public";
      });

      setProducts(mergedProducts);

      const productIds = mergedProducts.map((p) => p.id).filter(Boolean);
      const coverMap: Record<string, ProductImageRow> = {};

      if (productIds.length > 0) {
        const { data: imageRows, error: imageError } = await supabase
          .from("work_product_images")
          .select(
            "id, product_id, company_id, image_path, position, is_cover, created_at"
          )
          .in("product_id", productIds)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true })
          .order("created_at", { ascending: true });

        if (imageError) {
          setErrorText(imageError.message);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        for (const row of (imageRows as ProductImageRow[]) ?? []) {
          if (!row.product_id || !row.image_path) continue;
          if (!coverMap[row.product_id]) coverMap[row.product_id] = row;
        }

        setProductCoverById(coverMap);
      } else {
        setProductCoverById({});
      }

      if (safePages.length > 0) {
        const firstPageByMagazine: Record<string, MagazinePageRow> = {};
        for (const page of safePages) {
          if (!firstPageByMagazine[page.magazine_id]) {
            firstPageByMagazine[page.magazine_id] = page;
          }
        }

        const finalMagazineCoverMap: MagazineCoverMap = {
          ...initialMagazineCoverMap,
        };

        for (const mag of safeMagazines) {
          if (finalMagazineCoverMap[mag.id]) continue;

          const firstPage = firstPageByMagazine[mag.id];
          if (!firstPage) continue;

          const heroUrl = buildBucketImageUrl(
            MAGAZINE_IMAGES_BUCKET,
            firstPage.hero_image_path,
            firstPage.updated_at || firstPage.created_at || mag.updated_at
          );

          if (heroUrl) {
            finalMagazineCoverMap[mag.id] = heroUrl;
            continue;
          }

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
            const productImage = getProductImageUrl(coverMap[id]);
            if (productImage) {
              finalMagazineCoverMap[mag.id] = productImage;
              break;
            }
          }
        }

        setMagazineCoverById(finalMagazineCoverMap);
      } else {
        setMagazineCoverById(initialMagazineCoverMap);
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [companyId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData();
  }, [loadData]);

  const filteredProducts = useMemo(() => {
    const list = [...products];

    if (selectedFilter === "all") return list;

    if (selectedFilter === "in_stock") {
      return list.filter((item) => Number(item.stock_quantity || 0) > 0);
    }

    if (selectedFilter === "low_price") {
      return list.sort((a, b) => getNumericPrice(a) - getNumericPrice(b));
    }

    if (selectedFilter === "high_price") {
      return list.sort((a, b) => getNumericPrice(b) - getNumericPrice(a));
    }

    if (selectedFilter === "latest") {
      return list.sort((a, b) => {
        const aTime = new Date(a.created_at || 0).getTime();
        const bTime = new Date(b.created_at || 0).getTime();
        return bTime - aTime;
      });
    }

    if (selectedFilter === "price") {
      return list.sort((a, b) => getNumericPrice(a) - getNumericPrice(b));
    }

    return list;
  }, [products, selectedFilter]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.loadingBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading showroom...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!company) {
    return (
      <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
        <View style={styles.loadingBox}>
          <Text style={styles.emptyTitle}>Company not found</Text>
          {!!errorText && <Text style={styles.errorText}>{errorText}</Text>}

          <Pressable
            style={styles.backButton}
            onPress={() => router.replace("/marketplace/company-market")}
          >
            <Text style={styles.backButtonText}>Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.fixedHeader}>
        <Pressable
          onPress={() => router.replace("/marketplace/company-market")}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>‹</Text>
        </Pressable>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle}>Public Showroom</Text>
          <Text style={styles.headerCompany} numberOfLines={1}>
            {company.name || "Company"}
          </Text>
        </View>

        <View style={styles.headerActions}>
          <Pressable onPress={() => router.push("/marketplace/public-cart")}>
            <Text style={styles.headerActionText}>
              Cart{publicCartCount > 0 ? ` ${publicCartCount}` : ""}
            </Text>
          </Pressable>

          <Pressable onPress={() => router.push("/marketplace/public-orders")}>
            <Text style={styles.headerActionText}>
              Orders{publicOrderCount > 0 ? ` ${publicOrderCount}` : ""}
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.modeBar}>
        <ModeTextButton
          active={buyerMode === "company"}
          label="Company"
          onPress={() => {
            setBuyerMode("company");
            router.push({
              pathname: "/marketplace/company-client-access/[companyId]",
              params: { companyId: company.id },
            });
          }}
        />

        <ModeTextButton
          active={buyerMode === "individual"}
          label="Individual"
          onPress={() => setBuyerMode("individual")}
        />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Magazines</Text>
          <Text style={styles.sectionCount}>{magazines.length}</Text>
        </View>

        <View style={styles.thinLine} />

        {magazines.length === 0 ? (
          <Text style={styles.emptyText}>No public magazines yet.</Text>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.magazineShelf}
          >
            {magazines.map((item) => (
              <MagazineShelfCard
                key={item.id}
                item={item}
                coverUrl={magazineCoverById[item.id] || ""}
              />
            ))}
          </ScrollView>
        )}

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Products</Text>
          <Text style={styles.sectionCount}>{filteredProducts.length}</Text>
        </View>

        <View style={styles.thinLine} />

        <FilterBar selected={selectedFilter} onSelect={setSelectedFilter} />

        {filteredProducts.length === 0 ? (
          <Text style={styles.emptyText}>No public products yet.</Text>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.productShelf}
          >
            {filteredProducts.map((item) => (
              <ProductGridCard
                key={item.id}
                item={item}
                buyerMode={buyerMode}
                coverImage={productCoverById[item.id]}
              />
            ))}
          </ScrollView>
        )}

        {!!errorText && <Text style={styles.errorText}>{errorText}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "rgba(234,246,255,0.86)",
  },
  fixedHeader: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 6,
    flexDirection: "row",
    alignItems: "center",
  },
  backButton: {
    width: 38,
    height: 34,
    justifyContent: "center",
  },
  backButtonText: {
    color: "#081534",
    fontSize: 30,
    fontWeight: "900",
  },
  headerCenter: {
    flex: 1,
    alignItems: "center",
  },
  headerTitle: {
    color: "#081534",
    fontSize: 14,
    fontWeight: "900",
  },
  headerCompany: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
    marginTop: 1,
    maxWidth: 180,
  },
  headerActions: {
    width: 82,
    alignItems: "flex-end",
    gap: 2,
  },
  headerActionText: {
    color: "#081534",
    fontSize: 11,
    fontWeight: "900",
  },
  modeBar: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    flexDirection: "row",
    gap: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  modeTextButton: {
    alignItems: "center",
    paddingVertical: 4,
  },
  modeText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "900",
  },
  modeTextActive: {
    color: "#081534",
  },
  modeLine: {
    width: 24,
    height: 3,
    borderRadius: 99,
    backgroundColor: "#081534",
    marginTop: 4,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 36,
  },
  loadingBox: {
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
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    marginTop: 10,
  },
  sectionTitle: {
    color: "#0f172a",
    fontSize: 22,
    fontWeight: "900",
  },
  sectionCount: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "900",
  },
  thinLine: {
    width: 42,
    height: 3,
    borderRadius: 99,
    backgroundColor: "rgba(8,21,52,0.22)",
    marginTop: 8,
    marginBottom: 12,
  },
  magazineShelf: {
    gap: 10,
    paddingRight: 12,
    paddingBottom: 14,
  },
  magazineCard: {
    width: 96,
  },
  magazinePosterWrap: {
    width: 96,
    height: 126,
    borderRadius: 15,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.46)",
    marginBottom: 6,
  },
  magazinePoster: {
    width: "100%",
    height: "100%",
  },
  magazineTitle: {
    color: "#0f172a",
    fontSize: 11,
    fontWeight: "900",
  },
  filterRow: {
    gap: 16,
    paddingBottom: 12,
  },
  filterItem: {
    alignItems: "center",
    paddingVertical: 3,
  },
  filterText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "900",
  },
  filterTextActive: {
    color: "#081534",
  },
  filterLine: {
    width: 20,
    height: 2,
    borderRadius: 99,
    backgroundColor: "#081534",
    marginTop: 4,
  },
  productShelf: {
    gap: 10,
    paddingRight: 16,
    paddingBottom: 18,
  },
  productCard: {
    width: 252,
    flexDirection: "row",
    gap: 9,
  },
  productImageWrap: {
    width: 112,
    height: 112,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.46)",
  },
  productImage: {
    width: "100%",
    height: "100%",
  },
  productInfo: {
    width: 126,
    paddingTop: 2,
  },
  productTitle: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "900",
    lineHeight: 17,
    marginBottom: 5,
  },
  productPrice: {
    color: "#081534",
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 8,
  },
  productMiniActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  productLink: {
    color: "#081534",
    fontSize: 12,
    fontWeight: "900",
  },
  dot: {
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: "900",
  },
  imageFallback: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.46)",
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
  },
  imageFallbackText: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "900",
    textAlign: "center",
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
    marginTop: 10,
  },
});