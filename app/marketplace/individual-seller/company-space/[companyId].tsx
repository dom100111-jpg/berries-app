import { supabase } from "../../../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const PRODUCT_IMAGES_BUCKET = "marketplace-products";

type CompanyRow = {
  id: string;
  name?: string | null;
  code?: string | null;
  description?: string | null;
};

type SellerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  city?: string | null;
  country?: string | null;
  description?: string | null;
};

type SupplierApplicationRow = {
  id: string;
  company_id: string;
  applicant_user_id: string;
  status?: string | null;
  business_name?: string | null;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  country?: string | null;
  goods_summary?: string | null;
  note?: string | null;
  reviewed_at?: string | null;
  reviewed_by?: string | null;
  created_at?: string | null;
};

type CompanySupplierRow = {
  id: string;
  company_id: string;
  supplier_user_id?: string | null;
  supplier_profile_id?: string | null;
  display_name?: string | null;
  business_name?: string | null;
  relationship_status?: string | null;
  goods_summary?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  country?: string | null;
  approved_at?: string | null;
  created_at?: string | null;
};

type AlbumRow = {
  id: string;
  seller_id: string;
  company_id?: string | null;
  title?: string | null;
  subtitle?: string | null;
  description?: string | null;
  visibility?: string | null;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProductRow = {
  id: string;
  seller_id: string;
  album_id?: string | null;
  company_id?: string | null;
  title?: string | null;
  description?: string | null;
  category?: string | null;
  price?: number | string | null;
  currency?: string | null;
  visibility?: string | null;
  status?: string | null;
  stock_quantity?: number | string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProductImageRow = {
  id: string;
  product_id: string;
  image_path?: string | null;
  is_cover?: boolean | null;
  position?: number | null;
  created_at?: string | null;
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

  const clean = trimmed.replace(/^\/+/, "");
  if (!clean) return "";

  const { data } = supabase.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(clean);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt
    ? encodeURIComponent(updatedAt)
    : encodeURIComponent(clean);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function getMoney(value?: number | string | null, currency?: string | null) {
  const num = Number(value || 0);
  return `${currency || "SZL"} ${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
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
        borderRadius: 22,
        padding: 16,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 14,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 12,
          gap: 10,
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

function StatusBadge({ value }: { value?: string | null }) {
  const safe = String(value || "pending").toLowerCase();

  const tone =
    safe === "approved" || safe === "active"
      ? { bg: "#ecfdf5", text: "#166534", border: "#86efac" }
      : safe === "pending"
      ? { bg: "#fffbeb", text: "#b45309", border: "#fcd34d" }
      : safe === "rejected"
      ? { bg: "#fef2f2", text: "#b91c1c", border: "#fca5a5" }
      : safe === "suspended"
      ? { bg: "#fff7ed", text: "#9a3412", border: "#fdba74" }
      : { bg: "#eff6ff", text: "#1d4ed8", border: "#93c5fd" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 6,
        backgroundColor: tone.bg,
        borderWidth: 1,
        borderColor: tone.border,
      }}
    >
      <Text
        style={{
          color: tone.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {safe.replace(/_/g, " ")}
      </Text>
    </View>
  );
}

function SmallStat({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <View
      style={{
        flex: 1,
        minWidth: 74,
        backgroundColor: "#f8fafc",
        borderWidth: 1,
        borderColor: "#e2e8f0",
        borderRadius: 18,
        paddingVertical: 12,
        paddingHorizontal: 10,
        alignItems: "center",
      }}
    >
      <Text
        style={{
          fontSize: 22,
          fontWeight: "900",
          color: "#081534",
          marginBottom: 4,
        }}
      >
        {value}
      </Text>
      <Text
        style={{
          color: "#64748b",
          fontSize: 12,
          fontWeight: "700",
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

export default function SellerCompanySpaceScreen() {
  const params = useLocalSearchParams<{
    companyId?: string | string[];
  }>();

  const companyId = Array.isArray(params.companyId) ? params.companyId[0] : params.companyId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [viewerSellerProfile, setViewerSellerProfile] = useState<SellerProfileRow | null>(null);
  const [application, setApplication] = useState<SupplierApplicationRow | null>(null);
  const [supplier, setSupplier] = useState<CompanySupplierRow | null>(null);

  const [albums, setAlbums] = useState<AlbumRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [coverByProductId, setCoverByProductId] = useState<Record<string, ProductImageRow>>({});

  const loadData = useCallback(async () => {
    if (!companyId) {
      setErrorText("Missing company id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) {
        setErrorText(authError.message);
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

      const [
        { data: companyRow, error: companyError },
        { data: sellerRow, error: sellerError },
        { data: appRow, error: appError },
        { data: supplierRow, error: supplierError },
      ] = await Promise.all([
        supabase
          .from("companies")
          .select("id, name, code, description")
          .eq("id", companyId)
          .maybeSingle(),

        supabase
          .from("seller_profiles")
          .select("id, user_id, display_name, store_name, phone, city, country, description")
          .eq("user_id", uid)
          .maybeSingle(),

        supabase
          .from("company_supplier_applications")
          .select(
            "id, company_id, applicant_user_id, status, business_name, display_name, phone, email, city, country, goods_summary, note, reviewed_at, reviewed_by, created_at"
          )
          .eq("company_id", companyId)
          .eq("applicant_user_id", uid)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),

        supabase
          .from("company_suppliers")
          .select(
            "id, company_id, supplier_user_id, supplier_profile_id, display_name, business_name, relationship_status, goods_summary, phone, email, city, country, approved_at, created_at"
          )
          .eq("company_id", companyId)
          .eq("supplier_user_id", uid)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (companyError) throw new Error(companyError.message);
      if (sellerError) throw new Error(sellerError.message);
      if (appError) throw new Error(appError.message);
      if (supplierError) throw new Error(supplierError.message);

      const safeCompany = (companyRow as CompanyRow) || null;
      const safeSeller = (sellerRow as SellerProfileRow) || null;
      const safeApplication = (appRow as SupplierApplicationRow) || null;
      const safeSupplier = (supplierRow as CompanySupplierRow) || null;

      setCompany(safeCompany);
      setViewerSellerProfile(safeSeller);
      setApplication(safeApplication);
      setSupplier(safeSupplier);

      const applicationStatus = String(safeApplication?.status || "").toLowerCase();
      const supplierStatus = String(safeSupplier?.relationship_status || "").toLowerCase();

      const canOpenCompanySpace =
        supplierStatus === "approved" ||
        supplierStatus === "active" ||
        applicationStatus === "approved";

      if (!safeSeller?.id || !canOpenCompanySpace) {
        setAlbums([]);
        setProducts([]);
        setCoverByProductId({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const [{ data: albumRows, error: albumError }, { data: productRows, error: productError }] =
        await Promise.all([
          supabase
            .from("marketplace_albums")
            .select(
              "id, seller_id, company_id, title, subtitle, description, visibility, status, created_at, updated_at"
            )
            .eq("seller_id", safeSeller.id)
            .eq("company_id", companyId)
            .order("updated_at", { ascending: false }),

          supabase
            .from("marketplace_products")
            .select(
              "id, seller_id, album_id, company_id, title, description, category, price, currency, visibility, status, stock_quantity, created_at, updated_at"
            )
            .eq("seller_id", safeSeller.id)
            .eq("company_id", companyId)
            .order("updated_at", { ascending: false }),
        ]);

      if (albumError) throw new Error(albumError.message);
      if (productError) throw new Error(productError.message);

      const safeAlbums = (albumRows as AlbumRow[]) ?? [];
      const safeProducts = (productRows as ProductRow[]) ?? [];

      setAlbums(safeAlbums);
      setProducts(safeProducts);

      const productIds = safeProducts.map((item) => item.id).filter(Boolean);

      if (productIds.length > 0) {
        const { data: imageRows, error: imageError } = await supabase
          .from("marketplace_product_images")
          .select("id, product_id, image_path, is_cover, position, created_at")
          .in("product_id", productIds)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true });

        if (imageError) throw new Error(imageError.message);

        const map: Record<string, ProductImageRow> = {};
        for (const row of (imageRows as ProductImageRow[]) ?? []) {
          if (!map[row.product_id]) {
            map[row.product_id] = row;
          }
        }
        setCoverByProductId(map);
      } else {
        setCoverByProductId({});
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

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const applicationStatus = String(application?.status || "").toLowerCase();
  const supplierStatus = String(supplier?.relationship_status || "").toLowerCase();

  const isApproved =
    supplierStatus === "approved" ||
    supplierStatus === "active" ||
    applicationStatus === "approved";

  const isPending = !isApproved && (applicationStatus === "pending" || supplierStatus === "pending");

  const isRejected =
    !isApproved && (applicationStatus === "rejected" || supplierStatus === "rejected");

  const pendingCount = isPending ? 1 : 0;
  const approvedCount = isApproved ? 1 : 0;

  const storeName =
    viewerSellerProfile?.store_name ||
    viewerSellerProfile?.display_name ||
    application?.business_name ||
    application?.display_name ||
    "Your Store";

  const profilePhone =
    viewerSellerProfile?.phone || application?.phone || supplier?.phone || "—";
  const profileCity =
    viewerSellerProfile?.city || supplier?.city || application?.city || "—";
  const profileCountry =
    viewerSellerProfile?.country || supplier?.country || application?.country || "—";

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>Loading catalog...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!application && !supplier) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, padding: 24, justifyContent: "center" }}>
          <Text style={{ fontSize: 28, fontWeight: "900", color: "#111827", marginBottom: 8 }}>
            Apply first
          </Text>
          <Text style={{ color: "#6b7280", lineHeight: 22, marginBottom: 18 }}>
            You have not applied to this company yet.
          </Text>

          <Pressable
            onPress={() =>
              router.replace({
                pathname: "/marketplace/individual-seller/apply-supplier/[companyId]",
                params: { companyId: companyId || "" },
              })
            }
            style={{
              backgroundColor: "#081534",
              borderRadius: 16,
              paddingVertical: 15,
              alignItems: "center",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
              Apply to Supply
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (isPending) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <ScrollView
          contentContainerStyle={{ padding: 20, paddingBottom: 30 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <Text style={{ fontSize: 30, fontWeight: "900", color: "#111827", marginBottom: 8 }}>
            Request Pending
          </Text>
          <Text style={{ color: "#6b7280", lineHeight: 22, marginBottom: 16 }}>
            Your supplier request is waiting for review by {company?.name || "this company"}.
          </Text>

          <Card title="Application Status">
            <StatusBadge value={application?.status || supplier?.relationship_status || "pending"} />
          </Card>
        </ScrollView>
      </SafeAreaView>
    );
  }

  if (isRejected) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <ScrollView
          contentContainerStyle={{ padding: 20, paddingBottom: 30 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <Text style={{ fontSize: 30, fontWeight: "900", color: "#111827", marginBottom: 8 }}>
            Application Rejected
          </Text>
          <Text style={{ color: "#6b7280", lineHeight: 22, marginBottom: 16 }}>
            This company has not approved your supplier request.
          </Text>

          <Card title="Status">
            <StatusBadge value={application?.status || supplier?.relationship_status || "rejected"} />
          </Card>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 30 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/marketplace/individual-seller");
          }}
          style={{
            alignSelf: "flex-start",
            marginBottom: 14,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: "#fff",
            borderWidth: 1,
            borderColor: "#e5e7eb",
          }}
        >
          <Text style={{ color: "#111827", fontWeight: "800" }}>← Back</Text>
        </Pressable>

        <View
          style={{
            backgroundColor: "#081534",
            borderRadius: 24,
            padding: 18,
            marginBottom: 14,
          }}
        >
          <Text
            style={{
              color: "#cbd5e1",
              fontSize: 12,
              fontWeight: "800",
              letterSpacing: 0.7,
              marginBottom: 8,
            }}
          >
            COMPANY SPACE
          </Text>

          <Text
            style={{
              color: "#fff",
              fontSize: 28,
              fontWeight: "900",
              marginBottom: 6,
            }}
          >
            {storeName}
          </Text>

          <Text
            style={{
              color: "#dbeafe",
              fontSize: 14,
              lineHeight: 21,
              marginBottom: 10,
            }}
          >
            Albums and products shown here are the seller catalog this company can browse.
          </Text>

          <View style={{ alignSelf: "flex-start" }}>
            <StatusBadge value={supplier?.relationship_status || application?.status || "approved"} />
          </View>
        </View>

        <View
          style={{
            flexDirection: "row",
            gap: 10,
            marginBottom: 14,
            flexWrap: "wrap",
          }}
        >
          <SmallStat label="Albums" value={albums.length} />
          <SmallStat label="Products" value={products.length} />
          <SmallStat label="Pending" value={pendingCount} />
          <SmallStat label="Approved" value={approvedCount} />
        </View>

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 10,
            marginBottom: 14,
          }}
        >
          <Pressable
            onPress={() =>
              router.push({
                pathname: "/marketplace/individual-seller/create-album",
              })
            }
            style={{
              flex: 1,
              minWidth: "47%",
              backgroundColor: "#081534",
              borderRadius: 18,
              paddingVertical: 18,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
              Create Album
            </Text>
          </Pressable>

          <Pressable
            onPress={() =>
              router.push({
                pathname: "/marketplace/individual-seller/myproducts",
              })
            }
            style={{
              flex: 1,
              minWidth: "47%",
              backgroundColor: "#fff",
              borderRadius: 18,
              paddingVertical: 18,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: "#e5e7eb",
            }}
          >
            <Text style={{ color: "#111827", fontWeight: "900", fontSize: 16 }}>
              Manage Products
            </Text>
          </Pressable>
        </View>

        <Card title={`Albums (${albums.length})`}>
          {albums.length === 0 ? (
            <Text style={{ color: "#6b7280" }}>
              No albums yet.
            </Text>
          ) : (
            albums.map((album, index) => (
              <Pressable
                key={album.id}
                onPress={() =>
                  router.push({
                    pathname: "/marketplace/individual-seller/album/[albumId]",
                    params: {
                      albumId: album.id,
                    },
                  })
                }
                style={{
                  paddingVertical: 12,
                  borderBottomWidth: index === albums.length - 1 ? 0 : 1,
                  borderBottomColor: "#eef2f7",
                }}
              >
                <Text
                  style={{
                    color: "#111827",
                    fontWeight: "900",
                    fontSize: 16,
                    marginBottom: 6,
                  }}
                >
                  {album.title || "Untitled Album"}
                </Text>

                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", marginBottom: 6 }}>
                  <StatusBadge value={album.status || "draft"} />
                  <StatusBadge value={album.visibility || "client"} />
                </View>

                <Text style={{ color: "#64748b", lineHeight: 20 }}>
                  {album.description || "No description"}
                </Text>

                <Text
                  style={{
                    color: "#081534",
                    fontWeight: "800",
                    marginTop: 8,
                  }}
                >
                  Open Album →
                </Text>
              </Pressable>
            ))
          )}
        </Card>

        <Card title={`Products (${products.length})`}>
          {products.length === 0 ? (
            <Text style={{ color: "#6b7280" }}>
              No products yet.
            </Text>
          ) : (
            products.slice(0, 8).map((product, index) => {
              const cover = coverByProductId[product.id];
              const imageUrl = buildImageUrl(cover?.image_path, cover?.created_at);

              return (
                <Pressable
                  key={product.id}
                  onPress={() =>
                    router.push({
                      pathname: "/marketplace/individual-seller/product/[productId]",
                      params: {
                        productId: product.id,
                      },
                    })
                  }
                  style={{
                    paddingVertical: 12,
                    borderBottomWidth: index === Math.min(products.length, 8) - 1 ? 0 : 1,
                    borderBottomColor: "#eef2f7",
                  }}
                >
                  <View style={{ flexDirection: "row", gap: 12 }}>
                    {imageUrl ? (
                      <Image
                        source={{ uri: imageUrl }}
                        style={{
                          width: 78,
                          height: 78,
                          borderRadius: 14,
                          backgroundColor: "#e5e7eb",
                        }}
                        resizeMode="cover"
                      />
                    ) : (
                      <View
                        style={{
                          width: 78,
                          height: 78,
                          borderRadius: 14,
                          backgroundColor: "#eef2f7",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text style={{ color: "#64748b", fontWeight: "900" }}>IMG</Text>
                      </View>
                    )}

                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          color: "#111827",
                          fontWeight: "900",
                          fontSize: 16,
                          marginBottom: 4,
                        }}
                      >
                        {product.title || "Untitled Product"}
                      </Text>

                      <Text style={{ color: "#64748b", marginBottom: 4 }}>
                        {product.category || "No category"}
                      </Text>

                      <Text style={{ color: "#081534", fontWeight: "800", marginBottom: 4 }}>
                        {getMoney(product.price, product.currency)}
                      </Text>

                      <Text style={{ color: "#374151", marginBottom: 4 }}>
                        Stock: {Number(product.stock_quantity || 0)}
                      </Text>

                      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                        <StatusBadge value={product.status || "draft"} />
                        <StatusBadge value={product.visibility || "client"} />
                      </View>

                      <Text
                        style={{
                          color: "#081534",
                          fontWeight: "800",
                          marginTop: 8,
                        }}
                      >
                        Open Product →
                      </Text>
                    </View>
                  </View>
                </Pressable>
              );
            })
          )}
        </Card>

        <Card title="Seller Details">
          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Store: {storeName}
          </Text>
          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Phone: {profilePhone}
          </Text>
          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Location: {profileCity}
            {profileCity !== "—" && profileCountry !== "—" ? ", " : ""}
            {profileCountry !== "—" ? profileCountry : ""}
          </Text>
        </Card>

        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 22,
              padding: 16,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", lineHeight: 21 }}>{errorText}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}