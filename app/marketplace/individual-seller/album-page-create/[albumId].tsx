import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";

const PRODUCT_IMAGES_BUCKET = "marketplace-products";
const MAX_PRODUCTS_PER_PAGE = 20;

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

type AlbumRow = {
  id: string;
  seller_id: string;
  title?: string | null;
  description?: string | null;
  total_pages?: number | null;
  status?: string | null;
  visibility?: string | null;
  company_id?: string | null;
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
};

type ProductImageRow = {
  product_id: string;
  image_path: string;
  is_cover?: boolean | null;
  position?: number | null;
};

type ProductCardRow = MarketplaceProductRow & {
  cover_image_path?: string | null;
};

type PickedImage = {
  uri: string;
  fileName: string;
  mimeType: string;
};

function sanitizePath(path?: string | null) {
  if (!path) return "";
  return String(path).trim().replace(/^\/+/, "");
}

function getPublicImageUrl(bucket: string, path?: string | null) {
  const cleanPath = sanitizePath(path);
  if (!cleanPath) return "";

  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    return cleanPath;
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(cleanPath);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${encodeURIComponent(
    cleanPath
  )}`;
}

function getProductTitle(product?: MarketplaceProductRow | null) {
  if (!product) return "Untitled Product";
  return product.title || "Untitled Product";
}

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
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
      <Text
        style={{
          fontSize: 18,
          fontWeight: "900",
          color: "#111827",
          marginBottom: 12,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function ProductTile({
  product,
  selected,
  onPress,
}: {
  product: ProductCardRow;
  selected: boolean;
  onPress: () => void;
}) {
  const imageUrl = getPublicImageUrl(PRODUCT_IMAGES_BUCKET, product.cover_image_path);

  return (
    <Pressable
      onPress={onPress}
      style={{
        width: "48.5%",
        backgroundColor: selected ? "#081534" : "#fff",
        borderRadius: 18,
        borderWidth: 1.5,
        borderColor: selected ? "#081534" : "#e5e7eb",
        overflow: "hidden",
        marginBottom: 12,
      }}
    >
      {imageUrl ? (
        <Image
          source={{ uri: imageUrl }}
          style={{
            width: "100%",
            height: 110,
            backgroundColor: "#e5e7eb",
          }}
          resizeMode="cover"
        />
      ) : (
        <View
          style={{
            width: "100%",
            height: 110,
            backgroundColor: selected ? "rgba(255,255,255,0.12)" : "#eef2f7",
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 8,
          }}
        >
          <Text
            numberOfLines={3}
            style={{
              color: selected ? "#dbeafe" : "#64748b",
              fontWeight: "800",
              textAlign: "center",
            }}
          >
            {getProductTitle(product)}
          </Text>
        </View>
      )}

      <View style={{ padding: 10 }}>
        <Text
          numberOfLines={2}
          style={{
            color: selected ? "#fff" : "#111827",
            fontWeight: "900",
            fontSize: 14,
            marginBottom: 4,
          }}
        >
          {getProductTitle(product)}
        </Text>

        {!!product.category && (
          <Text
            numberOfLines={1}
            style={{
              color: selected ? "#cbd5e1" : "#64748b",
              fontSize: 12,
              marginBottom: 4,
            }}
          >
            {product.category}
          </Text>
        )}

        {!!product.visibility && (
          <Text
            style={{
              color: selected ? "#dbeafe" : "#334155",
              fontWeight: "800",
              fontSize: 12,
              textTransform: "capitalize",
            }}
          >
            {product.visibility}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

export default function AlbumPageCreateScreen() {
  const params = useLocalSearchParams<{ albumId?: string | string[] }>();
  const albumId = Array.isArray(params.albumId) ? params.albumId[0] : params.albumId;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [seller, setSeller] = useState<SellerProfileRow | null>(null);
  const [album, setAlbum] = useState<AlbumRow | null>(null);
  const [products, setProducts] = useState<ProductCardRow[]>([]);

  const [pageNumber, setPageNumber] = useState("");
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [heroImage, setHeroImage] = useState<PickedImage | null>(null);
  const [productSearch, setProductSearch] = useState("");
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);

  const isPublicAlbum = useMemo(() => {
    return (album?.visibility || "").toLowerCase() === "public";
  }, [album?.visibility]);

  const selectedProducts = useMemo(() => {
    const selectedSet = new Set(selectedProductIds);
    return products.filter((item) => selectedSet.has(item.id));
  }, [products, selectedProductIds]);

  const filteredProducts = useMemo(() => {
    const term = productSearch.trim().toLowerCase();
    if (!term) return products;

    return products.filter((item) => {
      return (
        getProductTitle(item).toLowerCase().includes(term) ||
        String(item.category || "").toLowerCase().includes(term) ||
        String(item.visibility || "").toLowerCase().includes(term)
      );
    });
  }, [products, productSearch]);

  const loadData = async () => {
    if (!albumId) {
      setErrorText("Missing album id.");
      setLoading(false);
      return;
    }

    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        return;
      }

      const { data: sellerRow, error: sellerError } = await supabase
        .from("seller_profiles")
        .select("id, user_id, display_name, store_name, phone, city, country, description")
        .eq("user_id", uid)
        .maybeSingle();

      if (sellerError || !sellerRow) {
        setErrorText(sellerError?.message || "Seller profile not found.");
        setLoading(false);
        return;
      }

      const safeSeller = sellerRow as SellerProfileRow;
      setSeller(safeSeller);

      const { data: albumRow, error: albumError } = await supabase
        .from("marketplace_albums")
        .select("id, seller_id, title, description, total_pages, status, visibility, company_id")
        .eq("id", albumId)
        .eq("seller_id", safeSeller.id)
        .maybeSingle();

      if (albumError) {
        setErrorText(albumError.message);
        setLoading(false);
        return;
      }

      if (!albumRow) {
        setErrorText("Album not found.");
        setLoading(false);
        return;
      }

      const safeAlbum = albumRow as AlbumRow;
      setAlbum(safeAlbum);

      const { data: pageRows, error: pageError } = await supabase
        .from("marketplace_album_pages")
        .select("page_number")
        .eq("album_id", safeAlbum.id)
        .order("page_number", { ascending: false })
        .limit(1);

      if (pageError) {
        setErrorText(pageError.message);
        setLoading(false);
        return;
      }

      const highestPage = Number((pageRows?.[0] as any)?.page_number || 0);
      setPageNumber(String(highestPage + 1));

      let productQuery = supabase
        .from("marketplace_products")
        .select(
          "id, seller_id, album_id, title, description, price, currency, status, visibility, company_id, category, stock_quantity"
        )
        .eq("seller_id", safeSeller.id)
        .order("updated_at", { ascending: false });

      const albumVisibility = (safeAlbum.visibility || "").toLowerCase();

      if (albumVisibility === "public") {
        productQuery = productQuery.eq("visibility", "public").is("company_id", null);
      } else if (albumVisibility === "client") {
        if (safeAlbum.company_id) {
          productQuery = productQuery
            .eq("visibility", "client")
            .eq("company_id", safeAlbum.company_id);
        } else {
          productQuery = productQuery.eq("visibility", "client");
        }
      } else {
        productQuery = productQuery.eq("visibility", "internal");
      }

      const { data: productRows, error: productError } = await productQuery;

      if (productError) {
        setErrorText(productError.message);
        setLoading(false);
        return;
      }

      const safeProducts = (productRows as MarketplaceProductRow[]) ?? [];
      const productIds = safeProducts.map((item) => item.id);

      const imageMap: Record<string, string> = {};

      if (productIds.length > 0) {
        const { data: imageRows } = await supabase
          .from("marketplace_product_images")
          .select("product_id, image_path, is_cover, position")
          .in("product_id", productIds)
          .order("is_cover", { ascending: false })
          .order("position", { ascending: true });

        for (const row of (imageRows as ProductImageRow[]) ?? []) {
          if (!imageMap[row.product_id]) {
            imageMap[row.product_id] = row.image_path;
          }
        }
      }

      const cards: ProductCardRow[] = safeProducts.map((item) => ({
        ...item,
        cover_image_path: imageMap[item.id] || null,
      }));

      setProducts(cards);
      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [albumId]);

  const pickHeroImage = async (mode: "camera" | "gallery") => {
    try {
      if (mode === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          Alert.alert("Permission needed", "Please allow camera access.");
          return;
        }

        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ["images"],
          allowsEditing: false,
          quality: 1,
        });

        if (result.canceled) return;

        const asset = result.assets[0];
        if (!asset?.uri) return;

        setHeroImage({
          uri: asset.uri,
          fileName:
            asset.fileName ||
            `album-page-${Date.now()}.${asset.mimeType?.includes("png") ? "png" : "jpg"}`,
          mimeType: asset.mimeType || "image/jpeg",
        });
        return;
      }

      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow photo library access.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 1,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset?.uri) return;

      setHeroImage({
        uri: asset.uri,
        fileName:
          asset.fileName ||
          `album-page-${Date.now()}.${asset.mimeType?.includes("png") ? "png" : "jpg"}`,
        mimeType: asset.mimeType || "image/jpeg",
      });
    } catch (error: any) {
      Alert.alert("Image Error", error?.message || "Failed to select image.");
    }
  };

  const toggleProduct = (productId: string) => {
    setSelectedProductIds((prev) => {
      if (prev.includes(productId)) {
        return prev.filter((id) => id !== productId);
      }

      if (prev.length >= MAX_PRODUCTS_PER_PAGE) {
        Alert.alert(
          "Page limit reached",
          `A page can only carry up to ${MAX_PRODUCTS_PER_PAGE} products.`
        );
        return prev;
      }

      return [...prev, productId];
    });
  };

  const autoFillTitle = () => {
    if (selectedProducts.length === 0) {
      Alert.alert("No products selected", "Select products first.");
      return;
    }

    if (!title.trim()) {
      setTitle(
        selectedProducts.length === 1
          ? getProductTitle(selectedProducts[0])
          : `${selectedProducts.length} Products`
      );
    }

    if (!subtitle.trim()) {
      setSubtitle(
        selectedProducts.length === 1
          ? selectedProducts[0].category || "Product page"
          : "Product collection"
      );
    }
  };

  const uploadHeroImage = async ({
    pageId,
    sellerId,
  }: {
    pageId: string;
    sellerId: string;
  }) => {
    if (!heroImage || !albumId) return null;

    const extension =
      heroImage.fileName.split(".").pop()?.toLowerCase() ||
      (heroImage.mimeType.includes("png") ? "png" : "jpg");

    const companyPart = album?.company_id ? `/company-${album.company_id}` : "/public";
    const path = `${sellerId}/albums/${albumId}/pages/${pageId}${companyPart}/hero-${Date.now()}.${extension}`;

    const response = await fetch(heroImage.uri);
    const arrayBuffer = await response.arrayBuffer();

    const { error } = await supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .upload(path, arrayBuffer, {
        contentType: heroImage.mimeType,
        upsert: true,
      });

    if (error) {
      throw new Error(error.message);
    }

    return path;
  };

  const savePage = async () => {
    if (!seller) {
      Alert.alert("Missing", "Seller profile not found.");
      return;
    }

    if (!album) {
      Alert.alert("Missing", "Album not found.");
      return;
    }

    const pageNumberValue = Number(pageNumber || 0);
    if (!Number.isFinite(pageNumberValue) || pageNumberValue <= 0) {
      Alert.alert("Invalid page", "Please enter a valid page number.");
      return;
    }

    if (!title.trim()) {
      Alert.alert("Missing title", "Please enter the page title.");
      return;
    }

    if (selectedProductIds.length === 0) {
      Alert.alert("No products", "Please select at least one product.");
      return;
    }

    try {
      setSaving(true);

      const primaryProductId = selectedProductIds[0];

      const metadata = {
        linked_product_ids: selectedProductIds,
        product_count: selectedProductIds.length,
        layout_mode: "product_grid",
        items_per_page: MAX_PRODUCTS_PER_PAGE,
        source: "album_page_create",
        show_in_market: isPublicAlbum,
      };

      const { data: insertedPage, error: insertError } = await supabase
        .from("marketplace_album_pages")
        .insert({
          seller_id: seller.id,
          album_id: album.id,
          page_number: pageNumberValue,
          title: title.trim(),
          subtitle: subtitle.trim() || null,
          body: null,
          product_id: primaryProductId,
          page_type: "gallery",
          status_label: null,
          search_keywords: selectedProducts.map((item) => getProductTitle(item)).join(", "),
          metadata_json: metadata,
          company_id: album.company_id || null,
        })
        .select("id")
        .single();

      if (insertError || !insertedPage) {
        setSaving(false);
        Alert.alert("Create failed", insertError?.message || "Could not create page.");
        return;
      }

      if (heroImage) {
        const heroPath = await uploadHeroImage({
          pageId: insertedPage.id,
          sellerId: seller.id,
        });

        if (heroPath) {
          const { error: heroUpdateError } = await supabase
            .from("marketplace_album_pages")
            .update({
              hero_image_path: heroPath,
              updated_at: new Date().toISOString(),
            })
            .eq("id", insertedPage.id);

          if (heroUpdateError) {
            setSaving(false);
            Alert.alert("Hero save failed", heroUpdateError.message);
            return;
          }

          const { error: pageImageInsertError } = await supabase
            .from("marketplace_album_page_images")
            .insert({
              seller_id: seller.id,
              album_id: album.id,
              page_id: insertedPage.id,
              image_path: heroPath,
              position: 1,
              caption: title.trim(),
              is_primary: true,
              company_id: album.company_id || null,
            });

          if (pageImageInsertError) {
            setSaving(false);
            Alert.alert("Page image save failed", pageImageInsertError.message);
            return;
          }
        }
      }

      const { count } = await supabase
        .from("marketplace_album_pages")
        .select("*", { count: "exact", head: true })
        .eq("album_id", album.id);

      const { error: albumUpdateError } = await supabase
        .from("marketplace_albums")
        .update({
          total_pages: Number(count || 0) as any,
          updated_at: new Date().toISOString(),
        } as any)
        .eq("id", album.id);

      if (albumUpdateError) {
        setSaving(false);
        Alert.alert("Album update failed", albumUpdateError.message);
        return;
      }

      setSaving(false);

      Alert.alert("Success", "Album page created successfully.", [
        {
          text: "Open Album",
          onPress: () =>
            router.replace({
              pathname: "/marketplace/individual-seller/album/[albumId]",
              params: { albumId: album.id },
            }),
        },
      ]);
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message ?? "Something went wrong.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>Loading page form...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 16,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) {
              router.back();
            } else if (album) {
              router.replace({
                pathname: "/marketplace/individual-seller/album/[albumId]",
                params: { albumId: album.id },
              });
            } else {
              router.replace("/marketplace/individual-seller/albums");
            }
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

        <Text
          style={{
            fontSize: 30,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          Create Album Page
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 16,
          }}
        >
          One page can hold up to {MAX_PRODUCTS_PER_PAGE} products.
        </Text>

        <Card title="Album">
          <Text style={{ color: "#111827", fontWeight: "900", fontSize: 17, marginBottom: 4 }}>
            {album?.title || "Album"}
          </Text>
          <Text style={{ color: "#64748b" }}>
            Visibility: {album?.visibility || "internal"}
          </Text>
        </Card>

        <Card title="Page Details">
          <TextInput
            value={pageNumber}
            onChangeText={setPageNumber}
            keyboardType="number-pad"
            placeholder="Page number"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 14,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Page title"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 14,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <TextInput
            value={subtitle}
            onChangeText={setSubtitle}
            placeholder="Page subtitle"
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 14,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
            }}
          />
        </Card>

        <Card title="Page Hero Image">
          <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
            <Pressable
              onPress={() => pickHeroImage("camera")}
              style={{
                flex: 1,
                backgroundColor: "#081534",
                borderRadius: 14,
                paddingVertical: 13,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800" }}>Take Photo</Text>
            </Pressable>

            <Pressable
              onPress={() => pickHeroImage("gallery")}
              style={{
                flex: 1,
                backgroundColor: "#fff",
                borderRadius: 14,
                paddingVertical: 13,
                alignItems: "center",
                borderWidth: 1,
                borderColor: "#cbd5e1",
              }}
            >
              <Text style={{ color: "#081534", fontWeight: "800" }}>Gallery</Text>
            </Pressable>
          </View>

          {heroImage ? (
            <View>
              <Image
                source={{ uri: heroImage.uri }}
                style={{
                  width: "100%",
                  height: 190,
                  borderRadius: 18,
                  backgroundColor: "#e5e7eb",
                  marginBottom: 10,
                }}
                resizeMode="cover"
              />
              <Pressable
                onPress={() => setHeroImage(null)}
                style={{
                  alignSelf: "flex-start",
                  backgroundColor: "#fee2e2",
                  borderWidth: 1,
                  borderColor: "#fecaca",
                  borderRadius: 12,
                  paddingVertical: 10,
                  paddingHorizontal: 12,
                }}
              >
                <Text style={{ color: "#991b1b", fontWeight: "800" }}>Remove</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={{ color: "#6b7280" }}>No hero image selected.</Text>
          )}
        </Card>

        <Card title="Products For This Page">
          <TextInput
            value={productSearch}
            onChangeText={setProductSearch}
            placeholder="Search products..."
            placeholderTextColor="#9ca3af"
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 14,
              backgroundColor: "#fff",
              fontSize: 16,
              color: "#111827",
              marginBottom: 12,
            }}
          />

          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <Text style={{ color: "#111827", fontWeight: "900" }}>
              Selected: {selectedProductIds.length}/{MAX_PRODUCTS_PER_PAGE}
            </Text>

            <Pressable
              onPress={autoFillTitle}
              style={{
                backgroundColor: "#081534",
                borderRadius: 12,
                paddingVertical: 10,
                paddingHorizontal: 12,
              }}
            >
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>
                Auto Fill
              </Text>
            </Pressable>
          </View>

          {selectedProducts.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 8 }}
            >
              {selectedProducts.map((product) => (
                <View
                  key={product.id}
                  style={{
                    backgroundColor: "#081534",
                    borderRadius: 999,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    marginRight: 8,
                  }}
                >
                  <Text style={{ color: "#fff", fontWeight: "800", fontSize: 12 }}>
                    {getProductTitle(product)}
                  </Text>
                </View>
              ))}
            </ScrollView>
          ) : (
            <Text style={{ color: "#6b7280", marginBottom: 8 }}>
              No products selected yet.
            </Text>
          )}

          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              justifyContent: "space-between",
              marginTop: 4,
            }}
          >
            {filteredProducts.map((product) => (
              <ProductTile
                key={product.id}
                product={product}
                selected={selectedProductIds.includes(product.id)}
                onPress={() => toggleProduct(product.id)}
              />
            ))}
          </View>
        </Card>

        <Card title="Preview">
          <Text style={{ color: "#111827", fontWeight: "900", fontSize: 18, marginBottom: 6 }}>
            Page {pageNumber || "1"}: {title.trim() || "Untitled Page"}
          </Text>
          <Text style={{ color: "#64748b", marginBottom: 8 }}>
            {subtitle.trim() || "No subtitle"}
          </Text>
          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Products on page: {selectedProductIds.length}
          </Text>
          <Text style={{ color: "#374151" }}>
            Main product:{" "}
            {selectedProducts[0] ? getProductTitle(selectedProducts[0]) : "None"}
          </Text>
        </Card>

        <Pressable
          onPress={savePage}
          disabled={saving}
          style={{
            backgroundColor: saving ? "#94a3b8" : "#081534",
            borderRadius: 18,
            paddingVertical: 16,
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
              Save Page
            </Text>
          )}
        </Pressable>

        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 24,
              padding: 20,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", fontSize: 16, lineHeight: 22 }}>
              {errorText}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}