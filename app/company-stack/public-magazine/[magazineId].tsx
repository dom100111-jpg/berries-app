import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
};

function getPublicImageUrl(path?: string | null) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;

  const { data } = supabase.storage
    .from(MAGAZINE_IMAGES_BUCKET)
    .getPublicUrl(path);

  return data.publicUrl || "";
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

function LabelValue({
  label,
  value,
}: {
  label: string;
  value?: string | number | null;
}) {
  const safe =
    value === null || value === undefined || String(value).trim() === ""
      ? "—"
      : String(value);

  return (
    <Text style={styles.labelValue}>
      <Text style={styles.label}>{label}: </Text>
      {safe}
    </Text>
  );
}

function getProductTitle(item?: ProductRow | null) {
  if (!item) return "Unnamed Product";

  return (
    item.product_name ||
    item.name ||
    item.title ||
    item.item_name ||
    "Unnamed Product"
  );
}

export default function PublicMagazineReaderScreen() {
  const params = useLocalSearchParams<{
    magazineId?: string | string[];
    companyId?: string | string[];
  }>();

  const magazineId = Array.isArray(params.magazineId)
    ? params.magazineId[0]
    : params.magazineId;

  const companyIdParam = Array.isArray(params.companyId)
    ? params.companyId[0]
    : params.companyId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [magazine, setMagazine] = useState<MagazineRow | null>(null);
  const [pages, setPages] = useState<MagazinePageRow[]>([]);
  const [productsById, setProductsById] = useState<Record<string, ProductRow>>(
    {}
  );
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!magazineId) {
      setErrorText("Missing magazine id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: magazineRow, error: magazineError } = await supabase
        .from("work_magazines")
        .select(
          "id, company_id, title, subtitle, description, cover_image_path, total_pages, visibility, created_at, updated_at"
        )
        .eq("id", magazineId)
        .eq("visibility", "public")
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
        ...new Set(safePages.map((p) => p.product_id).filter(Boolean)),
      ] as string[];

      if (productIds.length > 0) {
        const { data: productRows, error: productError } = await supabase
          .from("work_products")
          .select(
            "id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility, created_at"
          )
          .in("id", productIds)
          .eq("visibility", "public");

        if (productError) {
          setErrorText(productError.message);
          setLoading(false);
          setRefreshing(false);
          return;
        }

        const map: Record<string, ProductRow> = {};
        for (const row of (productRows as ProductRow[]) ?? []) {
          map[row.id] = row;
        }
        setProductsById(map);
      } else {
        setProductsById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [magazineId, companyIdParam]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const coverUrl = useMemo(() => {
    return getPublicImageUrl(magazine?.cover_image_path);
  }, [magazine?.cover_image_path]);

  const linkedProductsCount = useMemo(() => {
    return pages.filter((p) => !!p.product_id && !!productsById[p.product_id]).length;
  }, [pages, productsById]);

  const handleAddToCart = async (product: ProductRow) => {
    try {
      setActionLoadingId(product.id);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      const user = authData.user;

      if (authError || !user) {
        setActionLoadingId(null);
        Alert.alert("Login required", "Please log in first.");
        return;
      }

      const { data: buyerRow } = await supabase
        .from("buyer_profiles")
        .select("id, user_id, display_name")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!buyerRow) {
        setActionLoadingId(null);
        Alert.alert(
          "Buyer profile required",
          "Please create your buyer profile first before adding public products to cart.",
          [
            {
              text: "Open Buyer Profile",
              onPress: () => router.push("/auth/buyer-profile"),
            },
            { text: "Cancel", style: "cancel" },
          ]
        );
        return;
      }

      const { data: existingCartRow, error: existingCartError } = await supabase
        .from("public_cart_items")
        .select("id, quantity")
        .eq("user_id", user.id)
        .eq("product_id", product.id)
        .maybeSingle();

      if (existingCartError) {
        setActionLoadingId(null);
        Alert.alert("Cart error", existingCartError.message);
        return;
      }

      const priceValue =
        product.price === null || product.price === undefined
          ? 0
          : Number(product.price || 0);

      if (existingCartRow) {
        const nextQuantity = Number(existingCartRow.quantity || 1) + 1;

        const { error: updateError } = await supabase
          .from("public_cart_items")
          .update({
            quantity: nextQuantity,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingCartRow.id);

        if (updateError) {
          setActionLoadingId(null);
          Alert.alert("Update failed", updateError.message);
          return;
        }
      } else {
        const { error: insertError } = await supabase
          .from("public_cart_items")
          .insert({
            user_id: user.id,
            buyer_profile_id: buyerRow.id,
            company_id: product.company_id || null,
            product_id: product.id,
            quantity: 1,
            price_at_time: priceValue,
            currency: product.currency || "SZL",
            source_type: "company_public",
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          });

        if (insertError) {
          setActionLoadingId(null);
          Alert.alert("Create failed", insertError.message);
          return;
        }
      }

      setActionLoadingId(null);

      Alert.alert("Added to Cart", "This product has been added to your public cart.", [
        {
          text: "Open Cart",
          onPress: () => router.push("/marketplace/public-cart"),
        },
        { text: "OK" },
      ]);
    } catch (err: any) {
      setActionLoadingId(null);
      Alert.alert("Error", err?.message || "Something went wrong.");
    }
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
                  params: { companyId: companyIdParam, tab: "magazines" },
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
                tab: "magazines",
              },
            });
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <Text style={styles.pageTitle}>Public Magazine</Text>
        <Text style={styles.pageSubtitle}>
          Browse the company magazine and choose products from inside it.
        </Text>

        <View style={styles.heroBox}>
          <Text style={styles.heroMiniTitle}>PUBLIC MAGAZINE</Text>
          <Text style={styles.heroTitle}>{magazine.title || "Untitled Magazine"}</Text>
          <Text style={styles.heroText}>{company?.name || "Company"}</Text>
        </View>

        <Card title="Magazine Cover">
          {coverUrl ? (
            <Image
              source={{ uri: coverUrl }}
              style={styles.coverImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.coverPlaceholder}>
              <Text style={styles.coverPlaceholderTitle}>
                {magazine.title || "Untitled Magazine"}
              </Text>
              <Text style={styles.coverPlaceholderSub}>Public Magazine</Text>
            </View>
          )}
        </Card>

        <Card title="Magazine Details">
          <LabelValue label="Title" value={magazine.title} />
          <LabelValue label="Subtitle" value={magazine.subtitle || "—"} />
          <LabelValue label="Pages" value={magazine.total_pages || pages.length || 0} />
          <LabelValue label="Visibility" value={magazine.visibility || "public"} />
          <LabelValue label="Linked Products" value={linkedProductsCount} />
          <Text style={styles.sectionText}>
            {magazine.description || "No magazine description yet."}
          </Text>
        </Card>

        <Card title={`Magazine Pages (${pages.length})`}>
          {pages.length === 0 ? (
            <Text style={styles.emptyText}>No pages inside this public magazine yet.</Text>
          ) : (
            pages.map((page, index) => {
              const pageImage = getPublicImageUrl(page.hero_image_path);
              const linkedProduct = page.product_id ? productsById[page.product_id] : null;
              const productTitle = getProductTitle(linkedProduct);

              const priceText =
                linkedProduct?.price === null || linkedProduct?.price === undefined
                  ? "—"
                  : `${linkedProduct.currency || "SZL"} ${Number(
                      linkedProduct.price || 0
                    ).toFixed(2)}`;

              return (
                <View
                  key={page.id}
                  style={[
                    styles.pageCard,
                    index === pages.length - 1 && { marginBottom: 0 },
                  ]}
                >
                  {pageImage ? (
                    <Image
                      source={{ uri: pageImage }}
                      style={styles.pageImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.pageImagePlaceholder}>
                      <Text style={styles.pageImagePlaceholderText}>
                        Page {page.page_number}
                      </Text>
                    </View>
                  )}

                  <Text style={styles.pageNumber}>Page {page.page_number}</Text>

                  <Text style={styles.pageTitleText}>
                    {page.title || `Page ${page.page_number}`}
                  </Text>

                  {!!page.subtitle && (
                    <Text style={styles.pageSubtitleText}>{page.subtitle}</Text>
                  )}

                  {!!page.body && (
                    <Text style={styles.pageBodyText}>{page.body}</Text>
                  )}

                  {!!page.page_type && (
                    <Text style={styles.metaText}>Type: {page.page_type}</Text>
                  )}

                  {!!page.status_label && (
                    <Text style={styles.metaText}>Label: {page.status_label}</Text>
                  )}

                  {linkedProduct ? (
                    <View style={styles.linkedProductBox}>
                      <Text style={styles.linkedProductTitle}>Linked Product</Text>
                      <Text style={styles.productTitle}>{productTitle}</Text>

                      {!!linkedProduct.category && (
                        <Text style={styles.productCategory}>
                          {linkedProduct.category}
                        </Text>
                      )}

                      {!!linkedProduct.description && (
                        <Text style={styles.productDescription}>
                          {linkedProduct.description}
                        </Text>
                      )}

                      <Text style={styles.metaText}>Price: {priceText}</Text>
                      <Text style={styles.metaText}>
                        Stock: {linkedProduct.stock_quantity ?? "—"}
                      </Text>

                      <View style={styles.productActionRow}>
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
                          <Text style={styles.primaryActionText}>View Product</Text>
                        </Pressable>

                        <Pressable
                          style={[
                            styles.secondaryAction,
                            actionLoadingId === linkedProduct.id && { opacity: 0.7 },
                          ]}
                          onPress={() => handleAddToCart(linkedProduct)}
                          disabled={actionLoadingId === linkedProduct.id}
                        >
                          <Text style={styles.secondaryActionText}>
                            {actionLoadingId === linkedProduct.id
                              ? "Please wait..."
                              : "Add to Cart"}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.noProductBox}>
                      <Text style={styles.noProductText}>
                        No public product linked to this page yet.
                      </Text>
                    </View>
                  )}
                </View>
              );
            })
          )}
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
    backgroundColor: "#fff",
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
  labelValue: {
    color: "#374151",
    marginBottom: 6,
    lineHeight: 22,
  },
  label: {
    fontWeight: "800",
    color: "#111827",
  },
  sectionText: {
    color: "#475569",
    lineHeight: 22,
    marginTop: 10,
  },
  coverImage: {
    width: "100%",
    height: 240,
    borderRadius: 18,
    backgroundColor: "#e5e7eb",
  },
  coverPlaceholder: {
    width: "100%",
    height: 240,
    borderRadius: 18,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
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
  pageCard: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    backgroundColor: "#fff",
  },
  pageImage: {
    width: "100%",
    height: 180,
    borderRadius: 16,
    backgroundColor: "#e5e7eb",
    marginBottom: 12,
  },
  pageImagePlaceholder: {
    width: "100%",
    height: 140,
    borderRadius: 16,
    backgroundColor: "#eef2f7",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  pageImagePlaceholderText: {
    color: "#64748b",
    fontWeight: "800",
  },
  pageNumber: {
    color: "#081534",
    fontWeight: "900",
    marginBottom: 6,
  },
  pageTitleText: {
    fontSize: 20,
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
    marginTop: 12,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 16,
    padding: 14,
  },
  linkedProductTitle: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
    marginBottom: 8,
  },
  productTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 6,
  },
  productCategory: {
    color: "#475569",
    fontWeight: "700",
    marginBottom: 8,
  },
  productDescription: {
    color: "#64748b",
    lineHeight: 21,
    marginBottom: 10,
  },
  productActionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 10,
  },
  primaryAction: {
    flex: 1,
    backgroundColor: "#081534",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
  },
  primaryActionText: {
    color: "#fff",
    fontWeight: "800",
  },
  secondaryAction: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingVertical: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  secondaryActionText: {
    color: "#081534",
    fontWeight: "800",
  },
  noProductBox: {
    marginTop: 12,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 14,
    padding: 12,
  },
  noProductText: {
    color: "#64748b",
    lineHeight: 21,
  },
  metaText: {
    color: "#64748b",
    fontWeight: "600",
    marginBottom: 6,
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