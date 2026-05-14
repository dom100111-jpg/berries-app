import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const PRODUCT_BUCKET = "marketplace-products";

type SellerProfile = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  email?: string | null;
  country?: string | null;
  city?: string | null;
  address?: string | null;
  description?: string | null;
};

type AlbumRow = {
  id: string;
  seller_id: string;
  title?: string | null;
  visibility?: string | null;
  status?: string | null;
  company_id?: string | null;
};

type ProductRow = {
  id: string;
  seller_id: string;
  title?: string | null;
  price?: number | string | null;
  image_path?: string | null;
  visibility?: string | null;
  status?: string | null;
  company_id?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  image_path?: string | null;
  is_cover?: boolean | null;
  position?: number | null;
  created_at?: string | null;
};

type SupplierApplicationRow = {
  id: string;
  company_id: string;
  status?: string | null;
};

type CompanySupplierRow = {
  id: string;
  company_id: string;
  relationship_status?: string | null;
};

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
  description?: string | null;
};

type MarketplaceOrderRow = {
  id: string;
  seller_id: string;
  buyer_profile_id?: string | null;
  order_number?: string | null;
  order_status?: string | null;
  payment_status?: string | null;
  source_type?: string | null;
  created_at?: string | null;
};

type SellerTab = "store" | "cspace" | "ispace" | "product" | "orders";

function normalizeVisibility(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();
  if (safe === "private_client") return "client";
  if (safe === "client") return "client";
  if (safe === "public") return "public";
  if (safe === "internal") return "internal";
  return "";
}

function getMoney(value?: number | string | null) {
  const num = Number(value || 0);
  return `SZL ${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
}

function resolveImageUrl(path?: string | null, updatedAt?: string | null) {
  if (!path) return "";

  const cleanPath = String(path).trim();
  if (!cleanPath) return "";

  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    const version = updatedAt ? encodeURIComponent(updatedAt) : encodeURIComponent(cleanPath);
    return `${cleanPath}${cleanPath.includes("?") ? "&" : "?"}v=${version}`;
  }

  const normalized = cleanPath.replace(/^\/+/, "");
  if (!normalized) return "";

  const { data } = supabase.storage.from(PRODUCT_BUCKET).getPublicUrl(normalized);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt ? encodeURIComponent(updatedAt) : encodeURIComponent(normalized);
  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function getInitials(name?: string | null, code?: string | null) {
  const base = String(name || code || "CO").trim();
  const words = base.split(/\s+/).filter(Boolean);
  if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
  return base.slice(0, 2).toUpperCase();
}

function TabButton({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.bottomTab, active && styles.bottomTabActive]}>
      <Text style={[styles.bottomTabText, active && styles.bottomTabTextActive]}>{label}</Text>
    </Pressable>
  );
}

export default function IndividualSellerHome() {
  const { width } = useWindowDimensions();
  const companiesScrollRef = useRef<ScrollView | null>(null);
  const autoScrollX = useRef(0);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [profile, setProfile] = useState<SellerProfile | null>(null);
  const [albums, setAlbums] = useState<AlbumRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [productImageMap, setProductImageMap] = useState<Record<string, string>>({});

  const [applications, setApplications] = useState<SupplierApplicationRow[]>([]);
  const [suppliers, setSuppliers] = useState<CompanySupplierRow[]>([]);
  const [companiesById, setCompaniesById] = useState<Record<string, CompanyRow>>({});
  const [availableCompanies, setAvailableCompanies] = useState<CompanyRow[]>([]);

  const [individualOrders, setIndividualOrders] = useState<MarketplaceOrderRow[]>([]);
  const [ordersError, setOrdersError] = useState<string | null>(null);

  const [summaryOpen, setSummaryOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<SellerTab>("store");

  const galleryColumns = useMemo(() => {
    if (width >= 900) return 6;
    if (width >= 650) return 5;
    return 4;
  }, [width]);

  const galleryGap = 8;

  const galleryItemWidth = useMemo(() => {
    const horizontalPadding = 28;
    const usable = width - horizontalPadding;
    return (usable - galleryGap * (galleryColumns - 1)) / galleryColumns;
  }, [width, galleryColumns]);

  const loadData = useCallback(async () => {
    try {
      setOrdersError(null);

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const { data: profileRow } = await supabase
        .from("seller_profiles")
        .select("*")
        .eq("user_id", user.id)
        .maybeSingle();

      if (!profileRow) {
        router.replace("/auth/seller-profile");
        return;
      }

      const safeProfile = profileRow as SellerProfile;
      setProfile(safeProfile);

      const [
        { data: albumRows },
        { data: productRows },
        { data: applicationRows },
        { data: supplierRows },
        { data: marketplaceOrderRows, error: marketplaceOrdersError },
        { data: allCompanyRows },
      ] = await Promise.all([
        supabase
          .from("marketplace_albums")
          .select("id, seller_id, title, visibility, status, company_id")
          .eq("seller_id", safeProfile.id),

        supabase
          .from("marketplace_products")
          .select("id, seller_id, title, price, image_path, visibility, status, company_id, updated_at, created_at")
          .eq("seller_id", safeProfile.id),

        supabase
          .from("company_supplier_applications")
          .select("id, company_id, status")
          .eq("applicant_user_id", user.id),

        supabase
          .from("company_suppliers")
          .select("id, company_id, relationship_status")
          .eq("supplier_user_id", user.id),

        supabase
          .from("marketplace_orders")
          .select("id, seller_id, buyer_profile_id, order_number, order_status, payment_status, source_type, created_at")
          .eq("seller_id", safeProfile.id)
          .order("created_at", { ascending: false }),

        supabase
          .from("companies")
          .select("id, name, code, description")
          .order("name", { ascending: true }),
      ]);

      const safeAlbums = (albumRows as AlbumRow[]) ?? [];
      const safeProducts = (productRows as ProductRow[]) ?? [];
      const safeApplications = (applicationRows as SupplierApplicationRow[]) ?? [];
      const safeSuppliers = (supplierRows as CompanySupplierRow[]) ?? [];
      const safeCompanies = (allCompanyRows as CompanyRow[]) ?? [];

      setAlbums(safeAlbums);
      setProducts(safeProducts);
      setApplications(safeApplications);
      setSuppliers(safeSuppliers);
      setAvailableCompanies(safeCompanies);

      const map: Record<string, CompanyRow> = {};
      for (const row of safeCompanies) {
        map[row.id] = row;
      }
      setCompaniesById(map);

      const productIds = safeProducts.map((item) => item.id).filter(Boolean);

      if (productIds.length > 0) {
        const { data: imageRows } = await supabase
          .from("marketplace_product_images")
          .select("id, product_id, image_path, is_cover, position, created_at")
          .in("product_id", productIds)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true })
          .order("created_at", { ascending: true });

        const imageMap: Record<string, string> = {};

        for (const row of ((imageRows as ProductImageRow[]) ?? [])) {
          if (!row.product_id || !row.image_path) continue;
          if (!imageMap[row.product_id]) {
            imageMap[row.product_id] = resolveImageUrl(row.image_path, row.created_at || null);
          }
        }

        for (const product of safeProducts) {
          if (!imageMap[product.id] && product.image_path) {
            imageMap[product.id] = resolveImageUrl(
              product.image_path,
              product.updated_at || product.created_at || null
            );
          }
        }

        setProductImageMap(imageMap);
      } else {
        setProductImageMap({});
      }

      if (marketplaceOrdersError) {
        setOrdersError(marketplaceOrdersError.message || "Could not load orders.");
        setIndividualOrders([]);
      } else {
        const safeOrders = ((marketplaceOrderRows as MarketplaceOrderRow[]) ?? []).filter((order) => {
          const source = String(order.source_type || "").toLowerCase();
          return source.includes("individual") || source === "";
        });

        setIndividualOrders(safeOrders);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const approvedSuppliers = useMemo(() => {
    return suppliers.filter((s) => {
      const status = String(s.relationship_status || "").toLowerCase();
      return status === "approved" || status === "active";
    });
  }, [suppliers]);

  const pendingApplications = useMemo(() => {
    return applications.filter((a) => String(a.status || "").toLowerCase() === "pending");
  }, [applications]);

  const activeIndividualOrders = useMemo(() => {
    return individualOrders.filter((order) => {
      const status = String(order.order_status || "").toLowerCase();
      return ["pending", "confirmed", "processing", "ready", "out_for_delivery"].includes(status);
    });
  }, [individualOrders]);

  const individualPendingOrders = useMemo(() => {
    return individualOrders.filter((order) => {
      const status = String(order.order_status || "").toLowerCase();
      return status === "pending";
    });
  }, [individualOrders]);

  const stats = useMemo(() => {
    const publicAlbums = albums.filter((a) => normalizeVisibility(a.visibility) === "public").length;
    const clientAlbums = albums.filter((a) => normalizeVisibility(a.visibility) === "client").length;
    const internalAlbums = albums.filter((a) => normalizeVisibility(a.visibility) === "internal").length;

    const publicProducts = products.filter((p) => normalizeVisibility(p.visibility) === "public").length;
    const clientProducts = products.filter((p) => normalizeVisibility(p.visibility) === "client").length;
    const internalProducts = products.filter((p) => normalizeVisibility(p.visibility) === "internal").length;

    return {
      totalAlbums: albums.length,
      totalProducts: products.length,
      publicAlbums,
      clientAlbums,
      internalAlbums,
      publicProducts,
      clientProducts,
      internalProducts,
      pendingCompanies: pendingApplications.length,
      approvedCompanies: approvedSuppliers.length,
    };
  }, [albums, products, pendingApplications, approvedSuppliers]);

  const companyStatusMap = useMemo(() => {
    const map: Record<string, "approved" | "pending" | "none"> = {};

    for (const item of suppliers) {
      const status = String(item.relationship_status || "").toLowerCase();
      if (status === "approved" || status === "active") {
        map[item.company_id] = "approved";
      }
    }

    for (const item of applications) {
      if (!map[item.company_id]) {
        const status = String(item.status || "").toLowerCase();
        if (status === "pending") map[item.company_id] = "pending";
      }
    }

    return map;
  }, [applications, suppliers]);

  const movingCompanies = useMemo(() => {
  return availableCompanies;
}, [availableCompanies]);

useEffect(() => {
  if (movingCompanies.length <= 1) return;

  autoScrollX.current = 0;

  const timer = setInterval(() => {
    autoScrollX.current += 0.8;

    if (autoScrollX.current > movingCompanies.length * 72) {
      autoScrollX.current = 0;
    }

    companiesScrollRef.current?.scrollTo({
      x: autoScrollX.current,
      animated: false,
    });
  }, 30);

  return () => clearInterval(timer);
}, [movingCompanies.length]);

  const cSpaceAlbums = useMemo(() => {
    return albums.filter((a) => normalizeVisibility(a.visibility) === "client");
  }, [albums]);

  const cSpaceProducts = useMemo(() => {
    return products.filter((p) => normalizeVisibility(p.visibility) === "client");
  }, [products]);

  const iSpaceAlbums = useMemo(() => {
    return albums.filter((a) => {
      const visibility = normalizeVisibility(a.visibility);
      return visibility === "public" || visibility === "internal";
    });
  }, [albums]);

  const iSpaceProducts = useMemo(() => {
    return products.filter((p) => {
      const visibility = normalizeVisibility(p.visibility);
      return visibility === "public" || visibility === "internal";
    });
  }, [products]);

  const storeTitle = profile?.store_name || profile?.display_name || "Your Store";

  const openCompanyCircle = useCallback(
  async (company: CompanyRow) => {
    const status = companyStatusMap[company.id] || "none";

    if (status === "approved") {
      router.push({
        pathname: "/marketplace/individual-seller/company-orders/[companyId]",
        params: { companyId: company.id },
      });
      return;
    }

    if (status === "pending") {
      Alert.alert(
        company.name || "Company",
        "Your supplier application is still pending review."
      );
      return;
    }

    Alert.alert(
      company.name || "Company",
      "Do you want to apply to supply this company?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Apply",
          onPress: async () => {
            try {
              const { data: authData } = await supabase.auth.getUser();
              const user = authData.user;

              if (!user) {
                router.replace("/auth/login");
                return;
              }

              const { error } = await supabase
                .from("company_supplier_applications")
                .insert({
  company_id: company.id,
  supplier_type: "individual",
  applicant_user_id: user.id,
  supplier_profile_id: profile?.id || null,
  display_name: profile?.display_name || profile?.store_name || null,
  business_name: profile?.store_name || profile?.display_name || null,
  phone: profile?.phone || null,
  country: profile?.country || null,
  city: profile?.city || null,
  goods_summary: profile?.description || null,
  status: "pending",
});

              if (error) throw new Error(error.message);

              Alert.alert("Applied", "Your application was sent.");
              loadData();
            } catch (err: any) {
              Alert.alert(
                "Apply failed",
                err?.message || "Could not send application."
              );
            }
          },
        },
      ]
    );
  },
  [companyStatusMap, loadData]
);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.center}>
          <ActivityIndicator color="#2563eb" />
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={{ flex: 1 }}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/marketplace");
            }}
            style={styles.cleanIconButton}
          >
            <Text style={styles.backText}>‹</Text>
          </Pressable>

          <View style={styles.topCenter}>
            <Pressable
  onPress={() => router.push("/auth/seller-profile")}
  style={styles.topTitleWrap}
>
  <Text style={styles.topTitle}>Your Store</Text>
  <Text style={styles.topSubtitle} numberOfLines={1}>
    {storeTitle}
  </Text>
</Pressable>
            <Text style={styles.topStoreName} numberOfLines={1}>
              {storeTitle}
            </Text>
          </View>

          <View style={styles.topActions}>
            <Pressable
              onPress={() => router.push("/marketplace/individual-seller/seller-wallet")}
              style={styles.cleanIconButton}
            >
              <Text style={styles.topIconText}>◉</Text>
            </Pressable>

            <Pressable
              onPress={() => setSummaryOpen((prev) => !prev)}
              style={styles.cleanIconButton}
            >
              <Text style={styles.topIconText}>☰</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.container}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.softCircleOne} />
          <View style={styles.softCircleTwo} />

          {movingCompanies.length > 0 ? (
            <View style={styles.companyChannelWrap}>
              <ScrollView
                ref={companiesScrollRef}
                horizontal
                scrollEnabled={false}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.companyChannelRow}
              >
                {movingCompanies.map((company, index) => {
                  const status = companyStatusMap[company.id] || "none";

                  return (
                    <Pressable
                      key={`${company.id}-${index}`}
                      onPress={() => openCompanyCircle(company)}
                      style={styles.companyBubbleWrap}
                    >
                      <View style={styles.companyBubble}>
                        <Text style={styles.companyBubbleText}>
                          {getInitials(company.name, company.code)}
                        </Text>

                        {status !== "none" ? (
                          <View
                            style={[
                              styles.companyStatusDot,
                              status === "approved" && styles.companyStatusApproved,
                              status === "pending" && styles.companyStatusPending,
                            ]}
                          />
                        ) : null}
                      </View>

                      <Text numberOfLines={1} style={styles.companyBubbleName}>
                        {company.name || company.code || "Company"}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {summaryOpen ? (
            <View style={styles.dropdownStats}>
              <Text style={styles.dropdownStatText}>Albums: {stats.totalAlbums}</Text>
              <Text style={styles.dropdownStatText}>Products: {stats.totalProducts}</Text>
              <Text style={styles.dropdownStatText}>Pending: {stats.pendingCompanies}</Text>
              <Text style={styles.dropdownStatText}>Approved: {stats.approvedCompanies}</Text>
            </View>
          ) : null}

          {activeTab === "store" ? (
            <>
              <View style={styles.sectionLine}>
                <Text style={styles.sectionTitle}>Products</Text>
              </View>

              {products.length === 0 ? (
                <Text style={styles.emptyText}>No products yet.</Text>
              ) : (
                <View style={styles.galleryGrid}>
                  {products.map((product, index) => {
                    const imageUrl = productImageMap[product.id] || "";
                    const isLastInRow = (index + 1) % galleryColumns === 0;

                    return (
                      <Pressable
                        key={product.id}
                        style={[
                          styles.galleryCard,
                          {
                            width: galleryItemWidth,
                            marginRight: !isLastInRow ? galleryGap : 0,
                          },
                        ]}
                        onPress={() =>
                          router.push({
                            pathname: "/marketplace/individual-seller/product/[productId]",
                            params: { productId: product.id },
                          })
                        }
                      >
                        {imageUrl ? (
                          <Image source={{ uri: imageUrl }} style={styles.galleryImage} resizeMode="cover" />
                        ) : (
                          <View style={styles.galleryImageFallback} />
                        )}

                        <View style={styles.galleryTextArea}>
                          <Text style={styles.galleryOverlayTitle} numberOfLines={1}>
                            {product.title || "Product"}
                          </Text>

                          <Text style={styles.galleryOverlayPrice}>
                            {getMoney(product.price)}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <View style={styles.sectionLine}>
                <Text style={styles.sectionTitle}>Albums</Text>
              </View>

              {albums.length === 0 ? (
                <Text style={styles.emptyText}>No albums yet.</Text>
              ) : (
                <View style={styles.galleryGrid}>
                  {albums.map((album, index) => {
                    const isLastInRow = (index + 1) % galleryColumns === 0;

                    return (
                      <Pressable
                        key={album.id}
                        style={[
                          styles.galleryCard,
                          {
                            width: galleryItemWidth,
                            marginRight: !isLastInRow ? galleryGap : 0,
                          },
                        ]}
                        onPress={() =>
                          router.push({
                            pathname: "/marketplace/individual-seller/album/[albumId]",
                            params: { albumId: album.id },
                          })
                        }
                      >
                        <View style={styles.albumImageFallback} />

                        <View style={styles.galleryTextArea}>
                          <Text style={styles.galleryOverlayTitle} numberOfLines={1}>
                            {album.title || "Album"}
                          </Text>

                          <Text style={styles.galleryOverlayPrice}>
                            {normalizeVisibility(album.visibility) || "album"}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </>
          ) : null}

          {activeTab === "cspace" ? (
            <>
              <View style={styles.sectionLine}>
                <Text style={styles.sectionTitle}>C-space Albums</Text>
              </View>

              <SimpleGalleryAlbums
                albums={cSpaceAlbums}
                columns={galleryColumns}
                gap={galleryGap}
                itemWidth={galleryItemWidth}
              />

              <View style={styles.sectionLine}>
                <Text style={styles.sectionTitle}>C-space Products</Text>
              </View>

              <SimpleGalleryProducts
                products={cSpaceProducts}
                productImageMap={productImageMap}
                columns={galleryColumns}
                gap={galleryGap}
                itemWidth={galleryItemWidth}
              />
            </>
          ) : null}

          {activeTab === "ispace" ? (
            <>
              <View style={styles.sectionLine}>
                <Text style={styles.sectionTitle}>I-space Albums</Text>
              </View>

              <SimpleGalleryAlbums
                albums={iSpaceAlbums}
                columns={galleryColumns}
                gap={galleryGap}
                itemWidth={galleryItemWidth}
              />

              <View style={styles.sectionLine}>
                <Text style={styles.sectionTitle}>I-space Products</Text>
              </View>

              <SimpleGalleryProducts
                products={iSpaceProducts}
                productImageMap={productImageMap}
                columns={galleryColumns}
                gap={galleryGap}
                itemWidth={galleryItemWidth}
              />
            </>
          ) : null}

          {activeTab === "product" ? (
            <>
              <Pressable
                style={styles.plainAction}
                onPress={() => router.push("/marketplace/individual-seller/myproducts")}
              >
                <Text style={styles.plainActionText}>Open My Products</Text>
              </Pressable>

              <Pressable
                style={styles.plainAction}
                onPress={() => router.push("/marketplace/individual-seller/create-album")}
              >
                <Text style={styles.plainActionText}>Create Album</Text>
              </Pressable>
            </>
          ) : null}

          {activeTab === "orders" ? (
            <>
              <Pressable
                style={styles.plainAction}
                onPress={() => router.push("/marketplace/individual-seller/orders")}
              >
                <Text style={styles.plainActionText}>
                  Individual Orders ({activeIndividualOrders.length})
                </Text>
              </Pressable>

              <Text style={styles.orderSmallText}>
                Pending: {individualPendingOrders.length}
              </Text>

              {ordersError ? <Text style={styles.errorText}>{ordersError}</Text> : null}

              {approvedSuppliers.length > 0 ? (
                <>
                  <View style={styles.sectionLine}>
                    <Text style={styles.sectionTitle}>Company Order Channels</Text>
                  </View>

                  {approvedSuppliers.map((item) => {
                    const company = companiesById[item.company_id];
                    const name = company?.name || company?.code || "Company";

                    return (
                      <Pressable
                        key={item.id}
                        style={styles.plainCompanyRow}
                        onPress={() =>
                          router.push({
                            pathname: "/marketplace/individual-seller/company-orders/[companyId]",
                            params: { companyId: item.company_id },
                          })
                        }
                      >
                        <Text style={styles.plainCompanyName}>{name}</Text>
                        <Text style={styles.plainCompanyArrow}>›</Text>
                      </Pressable>
                    );
                  })}
                </>
              ) : null}
            </>
          ) : null}

          <View style={{ height: 95 }} />
        </ScrollView>

        <View style={styles.bottomTabsWrap}>
          <TabButton label="⌂" active={activeTab === "store"} onPress={() => setActiveTab("store")} />
          <TabButton label="◈" active={activeTab === "cspace"} onPress={() => setActiveTab("cspace")} />
          <TabButton label="◎" active={activeTab === "ispace"} onPress={() => setActiveTab("ispace")} />
          <TabButton label="◻" active={activeTab === "product"} onPress={() => setActiveTab("product")} />
          <TabButton label="☰" active={activeTab === "orders"} onPress={() => setActiveTab("orders")} />
        </View>
      </View>
    </SafeAreaView>
  );
}

function SimpleGalleryProducts({
  products,
  productImageMap,
  columns,
  gap,
  itemWidth,
}: {
  products: ProductRow[];
  productImageMap: Record<string, string>;
  columns: number;
  gap: number;
  itemWidth: number;
}) {
  if (products.length === 0) {
    return <Text style={styles.emptyText}>No products yet.</Text>;
  }

  return (
    <View style={styles.galleryGrid}>
      {products.map((product, index) => {
        const imageUrl = productImageMap[product.id] || "";
        const isLastInRow = (index + 1) % columns === 0;

        return (
          <Pressable
            key={product.id}
            style={[
              styles.galleryCard,
              {
                width: itemWidth,
                marginRight: !isLastInRow ? gap : 0,
              },
            ]}
            onPress={() =>
              router.push({
                pathname: "/marketplace/individual-seller/product/[productId]",
                params: { productId: product.id },
              })
            }
          >
            {imageUrl ? (
              <Image source={{ uri: imageUrl }} style={styles.galleryImage} resizeMode="cover" />
            ) : (
              <View style={styles.galleryImageFallback} />
            )}

            <View style={styles.galleryTextArea}>
              <Text style={styles.galleryOverlayTitle} numberOfLines={1}>
                {product.title || "Product"}
              </Text>
              <Text style={styles.galleryOverlayPrice}>{getMoney(product.price)}</Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function SimpleGalleryAlbums({
  albums,
  columns,
  gap,
  itemWidth,
}: {
  albums: AlbumRow[];
  columns: number;
  gap: number;
  itemWidth: number;
}) {
  if (albums.length === 0) {
    return <Text style={styles.emptyText}>No albums yet.</Text>;
  }

  return (
    <View style={styles.galleryGrid}>
      {albums.map((album, index) => {
        const isLastInRow = (index + 1) % columns === 0;

        return (
          <Pressable
            key={album.id}
            style={[
              styles.galleryCard,
              {
                width: itemWidth,
                marginRight: !isLastInRow ? gap : 0,
              },
            ]}
            onPress={() =>
              router.push({
                pathname: "/marketplace/individual-seller/album/[albumId]",
                params: { albumId: album.id },
              })
            }
          >
            <View style={styles.albumImageFallback} />

            <View style={styles.galleryTextArea}>
              <Text style={styles.galleryOverlayTitle} numberOfLines={1}>
                {album.title || "Album"}
              </Text>
              <Text style={styles.galleryOverlayPrice}>
                {normalizeVisibility(album.visibility) || "album"}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#eef7ff",
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },
  topBar: {
    minHeight: 56,
    paddingHorizontal: 14,
    paddingTop: 2,
    paddingBottom: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#eef7ff",
    zIndex: 20,
  },
  cleanIconButton: {
    paddingHorizontal: 2,
    paddingVertical: 2,
  },
  backText: {
    color: "#0f172a",
    fontSize: 31,
    fontWeight: "700",
    marginTop: -3,
  },
  topCenter: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 8,
  },
  topTitle: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "900",
    textAlign: "center",
  },
  topStoreName: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "800",
    marginTop: 2,
    maxWidth: 180,
  },
  topActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 15,
  },
  topIconText: {
    color: "#0f172a",
    fontSize: 21,
    fontWeight: "900",
  },
  container: {
    paddingHorizontal: 14,
    paddingTop: 4,
    paddingBottom: 28,
  },
  softCircleOne: {
    position: "absolute",
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: "rgba(147,197,253,0.34)",
    top: -42,
    right: -55,
  },
  softCircleTwo: {
    position: "absolute",
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: "rgba(59,130,246,0.13)",
    top: 95,
    left: -48,
  },
  companyChannelWrap: {
    height: 82,
    marginTop: 3,
    marginBottom: 8,
  },
  companyChannelRow: {
    alignItems: "center",
    paddingRight: 20,
  },
  companyBubbleWrap: {
    width: 68,
    alignItems: "center",
    marginRight: 10,
  },
  companyBubble: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(37,99,235,0.18)",
    borderWidth: 1,
    borderColor: "rgba(37,99,235,0.28)",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  companyBubbleText: {
    color: "#2563eb",
    fontSize: 13,
    fontWeight: "900",
  },
  companyStatusDot: {
    position: "absolute",
    top: -1,
    right: -1,
    width: 13,
    height: 13,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: "#eef7ff",
  },
  companyStatusApproved: {
    backgroundColor: "#16a34a",
  },
  companyStatusPending: {
    backgroundColor: "#f59e0b",
  },
  companyBubbleName: {
    marginTop: 5,
    color: "#64748b",
    fontSize: 9,
    fontWeight: "800",
    textAlign: "center",
    width: 64,
  },
  dropdownStats: {
    marginBottom: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.25)",
  },
  dropdownStatText: {
    color: "#64748b",
    fontSize: 12,
    lineHeight: 20,
    fontWeight: "700",
  },
  sectionLine: {
    borderTopWidth: 1,
    borderTopColor: "rgba(148,163,184,0.35)",
    paddingTop: 12,
    marginTop: 4,
    marginBottom: 10,
  },
  sectionTitle: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "900",
  },
  emptyText: {
    color: "#64748b",
    fontSize: 12,
    lineHeight: 19,
    fontWeight: "700",
    marginBottom: 12,
  },
  galleryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  galleryCard: {
    aspectRatio: 0.88,
    borderRadius: 13,
    overflow: "hidden",
    marginBottom: 9,
    backgroundColor: "rgba(219,234,254,0.75)",
  },
  galleryImage: {
    width: "100%",
    height: "100%",
  },
  galleryImageFallback: {
    flex: 1,
    backgroundColor: "rgba(59,130,246,0.18)",
  },
  albumImageFallback: {
    flex: 1,
    backgroundColor: "rgba(147,197,253,0.38)",
  },
  galleryTextArea: {
    position: "absolute",
    left: 5,
    right: 5,
    bottom: 5,
  },
  galleryOverlayTitle: {
    color: "#ffffff",
    fontSize: 10,
    lineHeight: 12,
    fontWeight: "900",
    textShadowColor: "rgba(15,23,42,0.75)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  galleryOverlayPrice: {
    marginTop: 1,
    color: "#f8fafc",
    fontSize: 9,
    fontWeight: "900",
    textShadowColor: "rgba(15,23,42,0.75)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  plainAction: {
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.3)",
  },
  plainActionText: {
    color: "#0f172a",
    fontSize: 14,
    fontWeight: "900",
  },
  orderSmallText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 8,
    marginBottom: 10,
  },
  plainCompanyRow: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.3)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  plainCompanyName: {
    color: "#0f172a",
    fontSize: 13,
    fontWeight: "900",
  },
  plainCompanyArrow: {
    color: "#64748b",
    fontSize: 22,
    fontWeight: "800",
  },
  errorText: {
    color: "#b91c1c",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "700",
  },
  bottomTabsWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingTop: 8,
    paddingBottom: 14,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderTopWidth: 1,
    borderTopColor: "rgba(148,163,184,0.18)",
  },
  bottomTab: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: "center",
    justifyContent: "center",
  },
  bottomTabActive: {
    backgroundColor: "rgba(59,130,246,0.14)",
  },
  bottomTabText: {
    color: "#0f172a",
    fontSize: 16,
    fontWeight: "900",
  },
  bottomTabTextActive: {
    color: "#2563eb",
  },
  topTitleWrap: {
  flex: 1,
  alignItems: "center",
},
topSubtitle: {
  color: "#64748b",
  fontSize: 10,
  fontWeight: "800",
  marginTop: 1,
},
});