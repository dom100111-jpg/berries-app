import { supabase } from "../../../../src/lib/supabase";
import { Stack, router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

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

type CompanyRow = {
  id: string;
  name?: string | null;
  description?: string | null;
  code?: string | null;
};

type SupplierApplicationRow = {
  id: string;
  company_id: string;
  applicant_user_id?: string | null;
  supplier_profile_id?: string | null;
  display_name?: string | null;
  business_name?: string | null;
  status?: string | null;
  goods_summary?: string | null;
  note?: string | null;
  created_at?: string | null;
  reviewed_at?: string | null;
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
  created_at?: string | null;
  approved_at?: string | null;
};

type AlbumRow = {
  id: string;
  seller_id: string;
  title?: string | null;
  description?: string | null;
  visibility?: string | null;
  status?: string | null;
  company_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProductRow = {
  id: string;
  seller_id: string;
  album_id?: string | null;
  title?: string | null;
  description?: string | null;
  price?: number | string | null;
  currency?: string | null;
  visibility?: string | null;
  status?: string | null;
  stock_quantity?: number | string | null;
  category?: string | null;
  company_id?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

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

function StatusBadge({ label }: { label: string }) {
  const safe = String(label || "pending").toLowerCase();

  const tone =
    safe === "approved" || safe === "active"
      ? { bg: "#ecfdf5", text: "#166534", border: "#86efac" }
      : safe === "rejected"
      ? { bg: "#fef2f2", text: "#b91c1c", border: "#fca5a5" }
      : safe === "suspended"
      ? { bg: "#fff7ed", text: "#9a3412", border: "#fdba74" }
      : safe === "not_applied"
      ? { bg: "#f8fafc", text: "#475569", border: "#cbd5e1" }
      : { bg: "#fffbeb", text: "#b45309", border: "#fcd34d" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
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

function StatBox({
  value,
  label,
}: {
  value: string | number;
  label: string;
}) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function InfoRow({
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
    <Text style={styles.infoText}>
      <Text style={styles.infoLabel}>{label}: </Text>
      {safe}
    </Text>
  );
}

export default function SellerCompanyCatalogScreen() {
  const params = useLocalSearchParams<{ companyId?: string | string[] }>();
  const companyId = Array.isArray(params.companyId)
    ? params.companyId[0]
    : params.companyId;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [application, setApplication] = useState<SupplierApplicationRow | null>(null);
  const [supplier, setSupplier] = useState<CompanySupplierRow | null>(null);
  const [albums, setAlbums] = useState<AlbumRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);

  const relationshipStatus = useMemo(() => {
    if (supplier?.relationship_status) return supplier.relationship_status;
    if (application?.status) return application.status;
    return "not_applied";
  }, [supplier?.relationship_status, application?.status]);

  const canCompanySeeCatalog = useMemo(() => {
    return ["pending", "approved", "active"].includes(
      String(relationshipStatus || "").toLowerCase()
    );
  }, [relationshipStatus]);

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

      const user = authData.user;
      if (!user) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: sellerRow, error: sellerError } = await supabase
        .from("seller_profiles")
        .select(
          "id, user_id, display_name, store_name, phone, city, country, description"
        )
        .eq("user_id", user.id)
        .maybeSingle();

      if (sellerError) {
        setErrorText(sellerError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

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

      setSellerProfile((sellerRow as SellerProfileRow) || null);
      setCompany((companyRow as CompanyRow) || null);

      if (!sellerRow) {
        setApplication(null);
        setSupplier(null);
        setAlbums([]);
        setProducts([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeSeller = sellerRow as SellerProfileRow;

      const [
        { data: applicationRow, error: applicationError },
        { data: supplierRow, error: supplierError },
        { data: albumRows, error: albumError },
        { data: productRows, error: productError },
      ] = await Promise.all([
        supabase
          .from("company_supplier_applications")
          .select(
            "id, company_id, applicant_user_id, supplier_profile_id, display_name, business_name, status, goods_summary, note, created_at, reviewed_at"
          )
          .eq("company_id", companyId)
          .eq("applicant_user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),

        supabase
          .from("company_suppliers")
          .select(
            "id, company_id, supplier_user_id, supplier_profile_id, display_name, business_name, relationship_status, goods_summary, created_at, approved_at"
          )
          .eq("company_id", companyId)
          .eq("supplier_user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),

        supabase
          .from("marketplace_albums")
          .select(
            "id, seller_id, title, description, visibility, status, company_id, created_at, updated_at"
          )
          .eq("seller_id", safeSeller.id)
          .or(`company_id.eq.${companyId},and(company_id.is.null,visibility.eq.client)`)
          .order("updated_at", { ascending: false }),

        supabase
          .from("marketplace_products")
          .select(
            "id, seller_id, album_id, title, description, price, currency, visibility, status, stock_quantity, category, company_id, created_at, updated_at"
          )
          .eq("seller_id", safeSeller.id)
          .or(`company_id.eq.${companyId},and(company_id.is.null,visibility.eq.client)`)
          .order("updated_at", { ascending: false }),
      ]);

      if (applicationError) {
        setErrorText(applicationError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (supplierError) {
        setErrorText(supplierError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (albumError) {
        setErrorText(albumError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (productError) {
        setErrorText(productError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setApplication((applicationRow as SupplierApplicationRow) || null);
      setSupplier((supplierRow as CompanySupplierRow) || null);
      setAlbums((albumRows as AlbumRow[]) ?? []);
      setProducts((productRows as ProductRow[]) ?? []);

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load company catalog.");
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

  const groupedProductCounts = useMemo(() => {
    return {
      all: products.length,
      client: products.filter((p) => p.visibility === "client").length,
      public: products.filter((p) => p.visibility === "public").length,
      internal: products.filter((p) => p.visibility === "internal").length,
    };
  }, [products]);

  const groupedAlbumCounts = useMemo(() => {
    return {
      all: albums.length,
      client: albums.filter((a) => a.visibility === "client").length,
      public: albums.filter((a) => a.visibility === "public").length,
      internal: albums.filter((a) => a.visibility === "internal").length,
    };
  }, [albums]);

  const markAlbumForThisCompany = async (album: AlbumRow) => {
    if (!companyId) return;

    try {
      setActionLoading(true);

      const nextCompanyId = album.company_id === companyId ? null : companyId;

      const { error } = await supabase
        .from("marketplace_albums")
        .update({
          visibility: "client",
          company_id: nextCompanyId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", album.id);

      if (error) {
        Alert.alert("Update failed", error.message);
        return;
      }

      await loadData();
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not update album.");
    } finally {
      setActionLoading(false);
    }
  };

  const markProductForThisCompany = async (product: ProductRow) => {
    if (!companyId) return;

    try {
      setActionLoading(true);

      const nextCompanyId = product.company_id === companyId ? null : companyId;

      const { error } = await supabase
        .from("marketplace_products")
        .update({
          visibility: "client",
          company_id: nextCompanyId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", product.id);

      if (error) {
        Alert.alert("Update failed", error.message);
        return;
      }

      await loadData();
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not update product.");
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <>
        <Stack.Screen options={{ title: "Company Catalog" }} />
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.centerBox}>
            <ActivityIndicator color="#081534" />
            <Text style={styles.loadingText}>Loading seller company catalog...</Text>
          </View>
        </SafeAreaView>
      </>
    );
  }

  return (
    <>
      <Stack.Screen options={{ title: "Company Catalog" }} />
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <View style={styles.heroBox}>
            <Text style={styles.heroMiniTitle}>PRIVATE COMPANY CATALOG</Text>
            <Text style={styles.heroTitle}>{company?.name || "Company"}</Text>
            <Text style={styles.heroText}>
              This is your seller catalog for one company relationship. Your products
              still belong to you. This screen only controls what this company can review.
            </Text>
          </View>

          <Card title="Relationship">
            <StatusBadge label={relationshipStatus} />

            <View style={{ marginTop: 12 }}>
              <InfoRow label="Company" value={company?.name || "—"} />
              <InfoRow label="Company Code" value={company?.code || "—"} />
              <InfoRow
                label="Seller"
                value={
                  sellerProfile?.store_name ||
                  sellerProfile?.display_name ||
                  "No seller profile"
                }
              />
              <InfoRow label="Application Status" value={application?.status || "Not applied"} />
              <InfoRow
                label="Supplier Status"
                value={supplier?.relationship_status || "Not approved"}
              />
            </View>

            {!canCompanySeeCatalog ? (
              <Text style={styles.noticeText}>
                This company cannot see your catalog yet. They only get access after
                your supplier request reaches review.
              </Text>
            ) : (
              <Text style={styles.noticeText}>
                This company can now review the catalog you assign to it here.
              </Text>
            )}
          </Card>

          <Card title="How it works">
            <Text style={styles.infoText}>
              <Text style={styles.infoLabel}>Important: </Text>
              You do not create products under a company.
            </Text>
            <Text style={styles.infoText}>
              Your products belong to your seller profile.
            </Text>
            <Text style={styles.infoText}>
              This screen only chooses which client albums and client products this
              company can see.
            </Text>
          </Card>

          <Card title="Album Summary">
            <View style={styles.statsRow}>
              <StatBox value={groupedAlbumCounts.all} label="All" />
              <StatBox value={groupedAlbumCounts.client} label="Client" />
              <StatBox value={groupedAlbumCounts.public} label="Public" />
              <StatBox value={groupedAlbumCounts.internal} label="Internal" />
            </View>
          </Card>

          <Card title="Product Summary">
            <View style={styles.statsRow}>
              <StatBox value={groupedProductCounts.all} label="All" />
              <StatBox value={groupedProductCounts.client} label="Client" />
              <StatBox value={groupedProductCounts.public} label="Public" />
              <StatBox value={groupedProductCounts.internal} label="Internal" />
            </View>
          </Card>

          <Card
            title={`Client Albums (${albums.length})`}
            right={
              <Pressable
                onPress={() => router.push("/marketplace/individual-seller/albums")}
                style={styles.smallHeaderButton}
              >
                <Text style={styles.smallHeaderButtonText}>Open Albums</Text>
              </Pressable>
            }
          >
            {albums.length === 0 ? (
              <Text style={styles.emptyText}>No seller albums found for company sharing yet.</Text>
            ) : (
              albums.map((album, index) => {
                const sharedToThisCompany = album.company_id === companyId;

                return (
                  <View
                    key={album.id}
                    style={{
                      paddingVertical: 12,
                      borderBottomWidth: index === albums.length - 1 ? 0 : 1,
                      borderBottomColor: "#eef2f7",
                    }}
                  >
                    <Text style={styles.itemTitle}>{album.title || "Untitled Album"}</Text>
                    <Text style={styles.itemMeta}>
                      Visibility: {album.visibility || "—"}
                    </Text>
                    <Text style={styles.itemMeta}>Status: {album.status || "—"}</Text>
                    <Text style={styles.itemMeta}>
                      Description: {album.description || "—"}
                    </Text>

                    <View style={styles.inlineBadgeRow}>
                      <StatusBadge
                        label={sharedToThisCompany ? "shared" : "not_shared"}
                      />
                    </View>

                    <View style={styles.actionRow}>
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: "/marketplace/individual-seller/album/[albumId]",
                            params: { albumId: album.id },
                          })
                        }
                        style={styles.secondaryButtonInline}
                      >
                        <Text style={styles.secondaryButtonInlineText}>Open Album</Text>
                      </Pressable>

                      <Pressable
                        onPress={() => markAlbumForThisCompany(album)}
                        disabled={actionLoading}
                        style={styles.primaryButtonInline}
                      >
                        <Text style={styles.primaryButtonInlineText}>
                          {sharedToThisCompany ? "Remove from Company" : "Share with Company"}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })
            )}
          </Card>

          <Card
            title={`Client Products (${products.length})`}
            right={
              <Pressable
                onPress={() =>
                  router.push("/marketplace/individual-seller/myproducts")
                }
                style={styles.smallHeaderButton}
              >
                <Text style={styles.smallHeaderButtonText}>Open Products</Text>
              </Pressable>
            }
          >
            {products.length === 0 ? (
              <Text style={styles.emptyText}>No seller products found for company sharing yet.</Text>
            ) : (
              products.map((product, index) => {
                const sharedToThisCompany = product.company_id === companyId;

                return (
                  <View
                    key={product.id}
                    style={{
                      paddingVertical: 12,
                      borderBottomWidth: index === products.length - 1 ? 0 : 1,
                      borderBottomColor: "#eef2f7",
                    }}
                  >
                    <Text style={styles.itemTitle}>{product.title || "Untitled Product"}</Text>
                    <Text style={styles.itemMeta}>
                      Visibility: {product.visibility || "—"}
                    </Text>
                    <Text style={styles.itemMeta}>Status: {product.status || "—"}</Text>
                    <Text style={styles.itemMeta}>
                      Category: {product.category || "—"}
                    </Text>
                    <Text style={styles.itemMeta}>
                      Price: {product.currency || "SZL"}{" "}
                      {Number(product.price || 0).toFixed(2)}
                    </Text>
                    <Text style={styles.itemMeta}>
                      Stock: {Number(product.stock_quantity || 0)}
                    </Text>
                    <Text style={styles.itemMeta}>
                      Description: {product.description || "—"}
                    </Text>

                    <View style={styles.inlineBadgeRow}>
                      <StatusBadge
                        label={sharedToThisCompany ? "shared" : "not_shared"}
                      />
                    </View>

                    <View style={styles.actionRow}>
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: "/marketplace/individual-seller/product/[productId]",
                            params: { productId: product.id },
                          })
                        }
                        style={styles.secondaryButtonInline}
                      >
                        <Text style={styles.secondaryButtonInlineText}>Open Product</Text>
                      </Pressable>

                      <Pressable
                        onPress={() => markProductForThisCompany(product)}
                        disabled={actionLoading}
                        style={styles.primaryButtonInline}
                      >
                        <Text style={styles.primaryButtonInlineText}>
                          {sharedToThisCompany ? "Remove from Company" : "Share with Company"}
                        </Text>
                      </Pressable>
                    </View>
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
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6",
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 15,
    color: "#475569",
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
    borderRadius: 24,
    padding: 20,
    marginBottom: 14,
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroText: {
    color: "#dbeafe",
    fontSize: 14,
    lineHeight: 21,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: "900",
    color: "#081534",
    flex: 1,
  },
  statBox: {
    flex: 1,
    minWidth: 70,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: "center",
  },
  statValue: {
    fontSize: 22,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "700",
    textAlign: "center",
  },
  statsRow: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
  },
  infoText: {
    fontSize: 14,
    color: "#475569",
    marginBottom: 8,
    lineHeight: 21,
  },
  infoLabel: {
    fontWeight: "800",
    color: "#111827",
  },
  noticeText: {
    marginTop: 12,
    color: "#475569",
    lineHeight: 21,
  },
  emptyText: {
    fontSize: 14,
    color: "#64748b",
  },
  itemTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 6,
  },
  itemMeta: {
    fontSize: 14,
    color: "#475569",
    marginBottom: 4,
  },
  inlineBadgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
    marginBottom: 8,
  },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  primaryButtonInline: {
    backgroundColor: "#081534",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  primaryButtonInlineText: {
    color: "#fff",
    fontWeight: "800",
  },
  secondaryButtonInline: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  secondaryButtonInlineText: {
    color: "#081534",
    fontWeight: "800",
  },
  smallHeaderButton: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  smallHeaderButtonText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 12,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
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
});