import { supabase } from "../../../../src/lib/supabase";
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
  description?: string | null;
  price?: number | string | null;
  currency?: string | null;
  status?: string | null;
  visibility?: string | null;
  company_id?: string | null;
  category?: string | null;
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

function formatMoney(value?: number | string | null, currency?: string | null) {
  const num = Number(value || 0);
  return `${currency || "SZL"} ${Number.isFinite(num) ? num.toFixed(2) : "0.00"}`;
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
      ? {
          bg: "rgba(220,252,231,0.88)",
          border: "rgba(134,239,172,0.95)",
          text: "#166534",
        }
      : tone === "archived"
      ? {
          bg: "rgba(254,226,226,0.88)",
          border: "rgba(252,165,165,0.95)",
          text: "#991b1b",
        }
      : tone === "draft"
      ? {
          bg: "rgba(254,243,199,0.88)",
          border: "rgba(252,211,77,0.95)",
          text: "#92400e",
        }
      : {
          bg: "rgba(226,232,240,0.88)",
          border: "rgba(203,213,225,0.95)",
          text: "#334155",
        };

  return (
    <View
      style={{
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderWidth: 1,
        borderColor: toneStyle.border,
        backgroundColor: toneStyle.bg,
      }}
    >
      <Text
        style={{
          color: toneStyle.text,
          fontSize: 11,
          fontWeight: "700",
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function SmallStat({
  value,
  label,
}: {
  value: string | number;
  label: string;
}) {
  return (
    <View
      style={{
        minWidth: 76,
        borderRadius: 14,
        paddingVertical: 10,
        paddingHorizontal: 10,
        alignItems: "center",
        backgroundColor: "rgba(255,255,255,0.55)",
        borderWidth: 1,
        borderColor: "rgba(226,232,240,0.9)",
      }}
    >
      <Text
        style={{
          color: "#081534",
          fontWeight: "700",
          fontSize: 14,
        }}
      >
        {value}
      </Text>
      <Text
        style={{
          color: "#64748b",
          fontWeight: "600",
          fontSize: 10,
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function IconAction({
  icon,
  label,
  onPress,
  danger = false,
  success = false,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  danger?: boolean;
  success?: boolean;
}) {
  const bg = danger
    ? "rgba(254,226,226,0.78)"
    : success
    ? "rgba(220,252,231,0.78)"
    : "rgba(255,255,255,0.55)";

  const border = danger
    ? "rgba(252,165,165,0.95)"
    : success
    ? "rgba(134,239,172,0.95)"
    : "rgba(226,232,240,0.95)";

  const color = danger ? "#991b1b" : success ? "#166534" : "#081534";

  return (
    <Pressable
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderRadius: 999,
        paddingVertical: 9,
        paddingHorizontal: 12,
        backgroundColor: bg,
        borderWidth: 1,
        borderColor: border,
      }}
    >
      <Text style={{ fontSize: 12 }}>{icon}</Text>
      <Text
        style={{
          color,
          fontWeight: "700",
          fontSize: 12,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function getTone(status?: string | null) {
  const current = String(status || "draft").toLowerCase();
  if (current === "published") return "published";
  if (current === "archived") return "archived";
  return "draft";
}

export default function AlbumDetailScreen() {
  const params = useLocalSearchParams<{ albumId?: string | string[] }>();

  const albumId = Array.isArray(params.albumId) ? params.albumId[0] : params.albumId;
  const { width } = useWindowDimensions();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [album, setAlbum] = useState<MarketplaceAlbumRow | null>(null);
  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [products, setProducts] = useState<MarketplaceProductRow[]>([]);
  const [productImageById, setProductImageById] = useState<Record<string, ProductImageRow>>(
    {}
  );
  const [infoOpen, setInfoOpen] = useState(false);

  const loadData = useCallback(async () => {
    if (!albumId) {
      setErrorText("Missing album id.");
      setLoading(false);
      setRefreshing(false);
      return;
    }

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
        setErrorText("Seller profile not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeSeller = sellerRow as SellerProfileRow;
      setSellerProfile(safeSeller);

      const { data: albumRow, error: albumError } = await supabase
        .from("marketplace_albums")
        .select(
          "id, seller_id, title, description, visibility, status, company_id, created_at, updated_at"
        )
        .eq("id", albumId)
        .eq("seller_id", safeSeller.id)
        .maybeSingle();

      if (albumError) {
        setErrorText(albumError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!albumRow) {
        setErrorText("Album not found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeAlbum = albumRow as MarketplaceAlbumRow;
      setAlbum(safeAlbum);

      const { data: productRows, error: productError } = await supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, album_id, title, description, price, currency, status, visibility, company_id, category, stock_quantity, created_at, updated_at"
        )
        .eq("seller_id", safeSeller.id)
        .eq("album_id", safeAlbum.id)
        .order("updated_at", { ascending: false });

      if (productError) {
        setErrorText(productError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeProducts = (productRows as MarketplaceProductRow[]) ?? [];
      setProducts(safeProducts);

      const productIds = safeProducts.map((item) => item.id).filter(Boolean);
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

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [albumId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const productCount = products.length;

  const totalStock = useMemo(() => {
    return products.reduce((sum, item) => sum + Number(item.stock_quantity || 0), 0);
  }, [products]);

  const coverUrl = useMemo(() => {
    const firstProduct = products[0];
    if (!firstProduct) return "";
    const cover = productImageById[firstProduct.id];
    return getStorageUrl(
      PRODUCT_IMAGES_BUCKET,
      cover?.image_path,
      cover?.created_at || firstProduct.updated_at || firstProduct.created_at
    );
  }, [products, productImageById]);

  const togglePublishState = async () => {
    if (!album) return;

    const nextStatus =
      String(album.status || "draft").toLowerCase() === "published"
        ? "draft"
        : "published";

    try {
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
    }
  };

  const archiveAlbum = async () => {
    if (!album) return;

    Alert.alert("Archive Album", "Are you sure you want to archive this album?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Archive",
        style: "destructive",
        onPress: async () => {
          try {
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
          }
        },
      },
    ]);
  };

  const cardColumns = width >= 900 ? 4 : width >= 700 ? 3 : 2;
  const gap = 10;

  const cardWidth = useMemo(() => {
    const usableWidth = width - 28;
    const totalGap = gap * (cardColumns - 1);
    return (usableWidth - totalGap) / cardColumns;
  }, [width, cardColumns]);

  const productRows = useMemo(() => {
    const rows: MarketplaceProductRow[][] = [];
    for (let i = 0; i < products.length; i += cardColumns) {
      rows.push(products.slice(i, i + cardColumns));
    }
    return rows;
  }, [products, cardColumns]);

  if (loading) {
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}
      >
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#6b7280", fontWeight: "600" }}>
            Loading album...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!album) {
    return (
      <SafeAreaView
        edges={["top", "left", "right"]}
        style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}
      >
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Text
            style={{
              fontSize: 20,
              fontWeight: "800",
              color: "#111827",
              marginBottom: 10,
            }}
          >
            Album not found
          </Text>

          {!!errorText && (
            <Text style={{ color: "#7f1d1d", textAlign: "center", marginBottom: 16 }}>
              {errorText}
            </Text>
          )}

          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/marketplace/individual-seller/albums");
            }}
            style={{
              backgroundColor: "#081534",
              paddingHorizontal: 18,
              paddingVertical: 12,
              borderRadius: 14,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "800" }}>Go Back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 14,
          paddingTop: 14,
          paddingBottom: 26,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View
          style={{
            backgroundColor: "transparent",
            paddingTop: 2,
            marginBottom: 14,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              marginBottom: 12,
            }}
          >
            <Pressable
              onPress={() => {
                if (router.canGoBack()) router.back();
                else router.replace("/marketplace/individual-seller/albums");
              }}
              style={{
                paddingHorizontal: 6,
                paddingVertical: 6,
              }}
            >
              <Text style={{ color: "#111827", fontWeight: "700", fontSize: 13 }}>
                ← Back
              </Text>
            </Pressable>

            <View style={{ flex: 1 }}>
              <Text style={{ color: "#64748b", fontWeight: "700", fontSize: 13 }}>
                Seller Album
              </Text>
            </View>

            <StatusPill
              label={album.status || "draft"}
              tone={getTone(album.status) as "draft" | "published" | "archived"}
            />
          </View>

          <Text
            style={{
              color: "#0f172a",
              fontWeight: "700",
              fontSize: 24,
              marginBottom: 10,
            }}
          >
            {album.title || "Untitled Album"}
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            <SmallStat value={productCount} label="Products" />
            <SmallStat value={totalStock} label="Stock" />
            <SmallStat value={album.visibility || "internal"} label="Visibility" />
            <SmallStat value={album.status || "draft"} label="Status" />
          </ScrollView>
        </View>

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 8,
            marginBottom: 14,
          }}
        >
          <IconAction
            icon="＋"
            label="Add Product"
            onPress={() => router.push("/marketplace/individual-seller/create-product")}
          />
          <IconAction
            icon="⬆"
            label={
              String(album.status || "draft").toLowerCase() === "published"
                ? "Unpublish"
                : "Publish"
            }
            onPress={togglePublishState}
            success
          />
          <IconAction icon="🗄" label="Archive" onPress={archiveAlbum} danger />
        </View>

        <Pressable
          onPress={() => setInfoOpen((prev) => !prev)}
          style={{
            backgroundColor: "rgba(255,255,255,0.58)",
            borderRadius: 18,
            borderWidth: 1,
            borderColor: "rgba(229,231,235,0.92)",
            padding: 14,
            marginBottom: 14,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Text style={{ color: "#111827", fontWeight: "700", fontSize: 15 }}>
              Album Information
            </Text>
            <Text style={{ color: "#64748b", fontWeight: "700", fontSize: 16 }}>
              {infoOpen ? "▾" : "▸"}
            </Text>
          </View>

          {infoOpen ? (
            <View style={{ marginTop: 12 }}>
              <Text style={{ color: "#475569", marginBottom: 6, fontSize: 13 }}>
                <Text style={{ color: "#111827", fontWeight: "700" }}>Title: </Text>
                {album.title || "—"}
              </Text>
              <Text style={{ color: "#475569", marginBottom: 6, fontSize: 13 }}>
                <Text style={{ color: "#111827", fontWeight: "700" }}>Description: </Text>
                {album.description || "—"}
              </Text>
              <Text style={{ color: "#475569", marginBottom: 6, fontSize: 13 }}>
                <Text style={{ color: "#111827", fontWeight: "700" }}>Visibility: </Text>
                {album.visibility || "internal"}
              </Text>
              <Text style={{ color: "#475569", marginBottom: 6, fontSize: 13 }}>
                <Text style={{ color: "#111827", fontWeight: "700" }}>Company ID: </Text>
                {album.company_id || "—"}
              </Text>
              <Text style={{ color: "#475569", marginBottom: 6, fontSize: 13 }}>
                <Text style={{ color: "#111827", fontWeight: "700" }}>Seller: </Text>
                {sellerProfile?.store_name ||
                  sellerProfile?.display_name ||
                  "Seller"}
              </Text>
            </View>
          ) : null}
        </Pressable>

        {coverUrl ? (
          <View
            style={{
              backgroundColor: "rgba(255,255,255,0.58)",
              borderRadius: 20,
              borderWidth: 1,
              borderColor: "rgba(229,231,235,0.92)",
              padding: 12,
              marginBottom: 14,
            }}
          >
            <Text
              style={{
                color: "#111827",
                fontWeight: "700",
                fontSize: 14,
                marginBottom: 10,
              }}
            >
              Cover
            </Text>

            <Image
              source={{ uri: coverUrl }}
              style={{
                width: "100%",
                height: 140,
                borderRadius: 14,
                backgroundColor: "#e5e7eb",
              }}
              resizeMode="cover"
            />
          </View>
        ) : null}

        {products.length === 0 ? (
          <View
            style={{
              backgroundColor: "rgba(255,255,255,0.58)",
              borderRadius: 20,
              borderWidth: 1,
              borderColor: "rgba(229,231,235,0.92)",
              padding: 18,
            }}
          >
            <Text style={{ color: "#6b7280", marginBottom: 12, fontSize: 13 }}>
              No products added to this album yet.
            </Text>

            <Pressable
              onPress={() => router.push("/marketplace/individual-seller/create-product")}
              style={{
                alignSelf: "flex-start",
                backgroundColor: "#081534",
                borderRadius: 12,
                paddingVertical: 10,
                paddingHorizontal: 14,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "700", fontSize: 12 }}>
                Create First Product
              </Text>
            </Pressable>
          </View>
        ) : (
          productRows.map((row, rowIndex) => (
            <View key={`row-${rowIndex}`} style={{ marginBottom: 12 }}>
              <View
                style={{
                  flexDirection: "row",
                  flexWrap: "nowrap",
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                }}
              >
                {row.map((product) => {
                  const cover = productImageById[product.id];
                  const imageUrl = getStorageUrl(
                    PRODUCT_IMAGES_BUCKET,
                    cover?.image_path,
                    cover?.created_at || product.updated_at || product.created_at
                  );

                  return (
                    <Pressable
                      key={product.id}
                      onPress={() =>
                        router.push({
                          pathname: "/marketplace/individual-seller/product/[productId]",
                          params: { productId: product.id },
                        })
                      }
                      style={{
                        width: cardWidth,
                      }}
                    >
                      <View
                        style={{
                          width: "100%",
                          borderRadius: 14,
                          backgroundColor: "transparent",
                        }}
                      >
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "flex-start",
                            justifyContent: "space-between",
                            marginBottom: 6,
                          }}
                        >
                          <View style={{ flex: 1, paddingRight: 6 }}>
                            <Text
                              style={{
                                color: "#111827",
                                fontSize: 12,
                                fontWeight: "700",
                              }}
                              numberOfLines={1}
                            >
                              {product.title || "Untitled Product"}
                            </Text>
                            {!!product.category && (
                              <Text
                                style={{
                                  color: "#64748b",
                                  fontSize: 11,
                                  fontWeight: "600",
                                }}
                                numberOfLines={1}
                              >
                                {product.category}
                              </Text>
                            )}
                          </View>

                          <View
                            style={{
                              minWidth: 28,
                              height: 22,
                              borderRadius: 999,
                              backgroundColor: "rgba(226,232,240,0.85)",
                              alignItems: "center",
                              justifyContent: "center",
                              borderWidth: 1,
                              borderColor: "rgba(203,213,225,0.95)",
                            }}
                          >
                            <Text
                              style={{
                                color: "#334155",
                                fontWeight: "700",
                                fontSize: 10,
                              }}
                            >
                              {Number(product.stock_quantity || 0)}
                            </Text>
                          </View>
                        </View>

                        {imageUrl ? (
                          <Image
                            source={{ uri: imageUrl }}
                            style={{
                              width: "100%",
                              aspectRatio: 1,
                              borderRadius: 10,
                              backgroundColor: "#e5e7eb",
                              marginBottom: 5,
                            }}
                            resizeMode="cover"
                          />
                        ) : (
                          <View
                            style={{
                              width: "100%",
                              aspectRatio: 1,
                              borderRadius: 10,
                              backgroundColor: "rgba(238,242,247,0.9)",
                              alignItems: "center",
                              justifyContent: "center",
                              paddingHorizontal: 6,
                              marginBottom: 5,
                            }}
                          >
                            <Text
                              style={{
                                color: "#64748b",
                                fontWeight: "600",
                                fontSize: 10,
                                textAlign: "center",
                              }}
                              numberOfLines={3}
                            >
                              {product.title || "Product"}
                            </Text>
                          </View>
                        )}

                        <Text
                          style={{
                            color: "#111827",
                            fontWeight: "700",
                            fontSize: 10,
                          }}
                          numberOfLines={1}
                        >
                          {formatMoney(product.price, product.currency)}
                        </Text>

                        <Text
                          style={{
                            color: "#64748b",
                            fontWeight: "600",
                            fontSize: 9,
                          }}
                          numberOfLines={1}
                        >
                          {product.status || "draft"}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}

                {Array.from({ length: Math.max(0, cardColumns - row.length) }).map(
                  (_, idx) => (
                    <View key={`empty-${rowIndex}-${idx}`} style={{ width: cardWidth }} />
                  )
                )}
              </View>

              {rowIndex !== productRows.length - 1 ? (
                <View
                  style={{
                    marginTop: 12,
                    height: 1,
                    backgroundColor: "rgba(203,213,225,0.65)",
                  }}
                />
              ) : null}
            </View>
          ))
        )}

        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "rgba(254,242,242,0.92)",
              borderRadius: 20,
              padding: 18,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "800", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", fontSize: 14, lineHeight: 22 }}>
              {errorText}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({});