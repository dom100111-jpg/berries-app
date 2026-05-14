import { supabase } from "../../../src/lib/supabase";
import { router } from "expo-router";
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
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const PRODUCT_IMAGES_BUCKET = "marketplace-products";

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

type MarketplaceAlbumRow = {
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

type MarketplaceProductRow = {
  id: string;
  seller_id: string;
  album_id?: string | null;
  title?: string | null;
  price?: number | string | null;
  currency?: string | null;
  stock_quantity?: number | string | null;
  visibility?: string | null;
  status?: string | null;
  company_id?: string | null;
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

type AlbumStatsMap = Record<
  string,
  {
    productCount: number;
    stockCount: number;
    coverImageUrl: string;
  }
>;

function sanitizePath(path?: string | null) {
  if (!path) return "";
  return String(path).trim().replace(/^\/+/, "");
}

function getStorageUrl(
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

function getVisibilityLabel(visibility?: string | null) {
  const safe = String(visibility || "internal").toLowerCase();
  if (safe === "client") return "Client";
  if (safe === "public") return "Public";
  return "Internal";
}

function SmallPill({
  value,
  label,
  active = false,
}: {
  value: string | number;
  label: string;
  active?: boolean;
}) {
  return (
    <View
      style={[
        styles.smallPill,
        active && {
          backgroundColor: "rgba(8,21,52,0.92)",
          borderColor: "#081534",
        },
      ]}
    >
      <Text style={[styles.smallPillValue, active && { color: "#fff" }]}>
        {value}
      </Text>
      <Text style={[styles.smallPillLabel, active && { color: "#dbeafe" }]}>
        {label}
      </Text>
    </View>
  );
}

export default function SellerAlbumsScreen() {
  const { width } = useWindowDimensions();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);

  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [albums, setAlbums] = useState<MarketplaceAlbumRow[]>([]);
  const [statsMap, setStatsMap] = useState<AlbumStatsMap>({});

  const gridColumns = useMemo(() => {
    if (width >= 1100) return 5;
    if (width >= 760) return 4;
    return 2;
  }, [width]);

  const gridGap = 10;

  const cardWidth = useMemo(() => {
    const horizontalPadding = 40;
    const usableWidth = width - horizontalPadding;
    const totalGap = gridGap * (gridColumns - 1);
    return (usableWidth - totalGap) / gridColumns;
  }, [width, gridColumns]);

  const loadData = useCallback(async () => {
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

      const { data: sellerRow, error: sellerError } = await supabase
        .from("seller_profiles")
        .select("id, user_id, display_name, store_name, phone, city, country, description")
        .eq("user_id", uid)
        .maybeSingle();

      if (sellerError) {
        setErrorText(sellerError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!sellerRow) {
        setSellerProfile(null);
        setAlbums([]);
        setStatsMap({});
        setErrorText("Seller profile not found. Please create your seller profile first.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeSeller = sellerRow as SellerProfileRow;
      setSellerProfile(safeSeller);

      const { data: albumRows, error: albumError } = await supabase
        .from("marketplace_albums")
        .select(
          "id, seller_id, title, description, visibility, status, company_id, created_at, updated_at"
        )
        .eq("seller_id", safeSeller.id)
        .order("updated_at", { ascending: false });

      if (albumError) {
        setErrorText(albumError.message);
        setAlbums([]);
        setStatsMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeAlbums = (albumRows as MarketplaceAlbumRow[]) ?? [];
      setAlbums(safeAlbums);

      const albumIds = safeAlbums.map((item) => item.id).filter(Boolean);

      if (albumIds.length === 0) {
        setStatsMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: productRows, error: productError } = await supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, album_id, title, price, currency, stock_quantity, visibility, status, company_id, created_at, updated_at"
        )
        .eq("seller_id", safeSeller.id)
        .in("album_id", albumIds);

      if (productError) {
        setErrorText(productError.message);
        setStatsMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeProducts = (productRows as MarketplaceProductRow[]) ?? [];
      const productIds = safeProducts.map((item) => item.id).filter(Boolean);

      let productImages: ProductImageRow[] = [];

      if (productIds.length > 0) {
        const { data: imageRows, error: imageError } = await supabase
          .from("marketplace_product_images")
          .select("id, product_id, image_path, is_cover, position, created_at")
          .in("product_id", productIds)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true })
          .order("created_at", { ascending: true });

        if (imageError) {
          setErrorText(imageError.message);
          setStatsMap({});
          setLoading(false);
          setRefreshing(false);
          return;
        }

        productImages = (imageRows as ProductImageRow[]) ?? [];
      }

      const firstImageByProductId: Record<string, ProductImageRow> = {};
      for (const row of productImages) {
        if (!row.product_id || !row.image_path) continue;
        if (!firstImageByProductId[row.product_id]) {
          firstImageByProductId[row.product_id] = row;
        }
      }

      const nextStats: AlbumStatsMap = {};

      for (const album of safeAlbums) {
        const albumProducts = safeProducts.filter((p) => p.album_id === album.id);

        let coverImageUrl = "";
        const firstProduct = albumProducts[0];
        if (firstProduct) {
          const imageRow = firstImageByProductId[firstProduct.id];
          coverImageUrl = getStorageUrl(
            PRODUCT_IMAGES_BUCKET,
            imageRow?.image_path,
            imageRow?.created_at || firstProduct.updated_at || firstProduct.created_at
          );
        }

        nextStats[album.id] = {
          productCount: albumProducts.length,
          stockCount: albumProducts.reduce(
            (sum, item) => sum + Number(item.stock_quantity || 0),
            0
          ),
          coverImageUrl,
        };
      }

      setStatsMap(nextStats);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load albums.");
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

  const filteredAlbums = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return albums;

    return albums.filter((album) => {
      return (
        String(album.title || "").toLowerCase().includes(term) ||
        String(album.description || "").toLowerCase().includes(term) ||
        String(album.visibility || "").toLowerCase().includes(term) ||
        String(album.status || "").toLowerCase().includes(term) ||
        String(album.company_id || "").toLowerCase().includes(term)
      );
    });
  }, [albums, search]);

  const summary = useMemo(() => {
    return {
      all: albums.length,
      public: albums.filter((a) => a.visibility === "public").length,
      client: albums.filter((a) => a.visibility === "client").length,
      internal: albums.filter((a) => a.visibility === "internal" || !a.visibility).length,
      published: albums.filter((a) => String(a.status || "").toLowerCase() === "published").length,
    };
  }, [albums]);

  const togglePublishState = async (album: MarketplaceAlbumRow) => {
    try {
      setActionLoading(true);

      const nextStatus =
        String(album.status || "draft").toLowerCase() === "published"
          ? "draft"
          : "published";

      const { error } = await supabase
        .from("marketplace_albums")
        .update({
          status: nextStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", album.id);

      if (error) {
        Alert.alert("Update failed", error.message);
        return;
      }

      await loadData();
      Alert.alert("Success", `Album status changed to ${nextStatus}.`);
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not update album.");
    } finally {
      setActionLoading(false);
    }
  };

  const archiveAlbum = async (album: MarketplaceAlbumRow) => {
    Alert.alert("Archive Album", "Are you sure you want to archive this album?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Archive",
        style: "destructive",
        onPress: async () => {
          try {
            setActionLoading(true);

            const { error } = await supabase
              .from("marketplace_albums")
              .update({
                status: "archived",
                updated_at: new Date().toISOString(),
              })
              .eq("id", album.id);

            if (error) {
              Alert.alert("Archive failed", error.message);
              return;
            }

            await loadData();
            Alert.alert("Archived", "Album archived successfully.");
          } catch (err: any) {
            Alert.alert("Error", err?.message || "Could not archive album.");
          } finally {
            setActionLoading(false);
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading albums...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!sellerProfile) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Seller Profile Needed</Text>
          <Text style={styles.emptyText}>
            Create your seller profile first before managing albums.
          </Text>

          {!!errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

          <Pressable
            onPress={() => router.push("/marketplace/seller-profile")}
            style={styles.primaryAction}
          >
            <Text style={styles.primaryActionText}>Open Seller Profile</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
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
            else router.replace("/marketplace/individual-seller");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <Text style={styles.pageTitle}>Albums</Text>

        <View style={styles.heroBox}>
          <Text style={styles.heroMiniTitle}>SELLER ALBUMS</Text>
          <Text style={styles.heroTitle}>
            {sellerProfile.store_name || sellerProfile.display_name || "My Albums"}
          </Text>
        </View>

        <View style={styles.summaryWrap}>
          <SmallPill value={summary.all} label="All" active />
          <SmallPill value={summary.public} label="Public" />
          <SmallPill value={summary.client} label="Client" />
          <SmallPill value={summary.internal} label="Internal" />
          <SmallPill value={summary.published} label="Live" />
        </View>

        <View style={styles.workspaceRow}>
          <Pressable
            onPress={() => setShowSearch((prev) => !prev)}
            style={styles.iconButton}
          >
            <Text style={styles.iconButtonText}>⌕</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push("/marketplace/individual-seller/create-album")}
            style={styles.plusButton}
          >
            <Text style={styles.plusButtonText}>+ Album</Text>
          </Pressable>
        </View>

        {showSearch ? (
          <View style={styles.searchWrap}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search albums..."
              placeholderTextColor="#94a3b8"
              style={styles.searchInput}
            />
          </View>
        ) : null}

        {filteredAlbums.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitleSmall}>No albums</Text>

            <Pressable
              onPress={() => router.push("/marketplace/individual-seller/create-album")}
              style={styles.primaryActionSmall}
            >
              <Text style={styles.primaryActionSmallText}>+ Album</Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.grid, { gap: gridGap }]}>
            {filteredAlbums.map((album) => {
              const stat = statsMap[album.id] || {
                productCount: 0,
                stockCount: 0,
                coverImageUrl: "",
              };

              return (
                <Pressable
                  key={album.id}
                  onPress={() =>
                    router.push({
                      pathname: "/marketplace/individual-seller/album/[albumId]",
                      params: { albumId: album.id },
                    })
                  }
                  style={[
                    styles.albumGridCard,
                    {
                      width: cardWidth,
                    },
                  ]}
                >
                  {stat.coverImageUrl ? (
                    <Image
                      source={{ uri: stat.coverImageUrl }}
                      style={styles.albumThumb}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.albumThumbFallback}>
                      <Text style={styles.albumThumbFallbackText} numberOfLines={2}>
                        {album.title || "Album"}
                      </Text>
                    </View>
                  )}

                  <Text style={styles.gridAlbumTitle} numberOfLines={2}>
                    {album.title || "Untitled"}
                  </Text>

                  <Text style={styles.gridAlbumMeta} numberOfLines={1}>
                    {getVisibilityLabel(album.visibility)}
                  </Text>

                  <Text style={styles.gridAlbumMeta} numberOfLines={1}>
                    {stat.productCount} items
                  </Text>

                  <View style={styles.gridMiniActions}>
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        togglePublishState(album);
                      }}
                      disabled={actionLoading}
                      style={styles.miniGhost}
                    >
                      <Text style={styles.miniGhostText}>
                        {String(album.status || "draft").toLowerCase() === "published"
                          ? "Off"
                          : "Live"}
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        archiveAlbum(album);
                      }}
                      disabled={actionLoading}
                      style={styles.miniDanger}
                    >
                      <Text style={styles.miniDangerText}>Arc</Text>
                    </Pressable>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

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
    backgroundColor: "rgba(243,244,246,0.82)",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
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
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  pageTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 12,
  },
  heroBox: {
    backgroundColor: "rgba(8,21,52,0.88)",
    borderRadius: 24,
    paddingVertical: 16,
    paddingHorizontal: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  heroMiniTitle: {
    color: "#cbd5e1",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  heroTitle: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "900",
  },
  summaryWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 12,
  },
  smallPill: {
    minWidth: 74,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#dbe3ee",
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  smallPillValue: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 14,
    marginBottom: 1,
  },
  smallPillLabel: {
    color: "#64748b",
    fontWeight: "700",
    fontSize: 11,
  },
  workspaceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 10,
  },
  iconButton: {
    width: 46,
    height: 46,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "#dbe3ee",
    alignItems: "center",
    justifyContent: "center",
  },
  iconButtonText: {
    fontSize: 20,
    fontWeight: "900",
    color: "#081534",
  },
  plusButton: {
    backgroundColor: "rgba(8,21,52,0.92)",
    borderRadius: 999,
    paddingVertical: 11,
    paddingHorizontal: 16,
  },
  plusButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 14,
  },
  searchWrap: {
    marginBottom: 12,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "rgba(255,255,255,0.72)",
    fontSize: 15,
    color: "#111827",
  },
  emptyBox: {
    backgroundColor: "rgba(255,255,255,0.5)",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    padding: 16,
    alignItems: "flex-start",
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 10,
    textAlign: "center",
  },
  emptyText: {
    color: "#64748b",
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 18,
  },
  emptyTitleSmall: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 10,
  },
  primaryAction: {
    backgroundColor: "#081534",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 16,
  },
  primaryActionText: {
    color: "#fff",
    fontWeight: "900",
  },
  primaryActionSmall: {
    backgroundColor: "rgba(8,21,52,0.92)",
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  primaryActionSmallText: {
    color: "#fff",
    fontWeight: "800",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
  },
  albumGridCard: {
    backgroundColor: "rgba(255,255,255,0.56)",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 18,
    padding: 10,
    overflow: "hidden",
  },
  albumThumb: {
    width: "100%",
    height: 92,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: "#e5e7eb",
  },
  albumThumbFallback: {
    width: "100%",
    height: 92,
    borderRadius: 12,
    marginBottom: 8,
    backgroundColor: "#eef2f7",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  albumThumbFallbackText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
    textAlign: "center",
  },
  gridAlbumTitle: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "900",
    marginBottom: 4,
    lineHeight: 18,
  },
  gridAlbumMeta: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 2,
  },
  gridMiniActions: {
    flexDirection: "row",
    gap: 6,
    marginTop: 8,
  },
  miniGhost: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingVertical: 7,
    alignItems: "center",
  },
  miniGhostText: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 11,
  },
  miniDanger: {
    backgroundColor: "rgba(254,226,226,0.9)",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 10,
    paddingVertical: 7,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  miniDangerText: {
    color: "#991b1b",
    fontWeight: "900",
    fontSize: 11,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.92)",
    borderRadius: 20,
    padding: 16,
    marginTop: 14,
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