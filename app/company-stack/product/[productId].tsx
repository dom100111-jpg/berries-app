import { supabase } from "../../../src/lib/supabase";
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

const PRODUCT_IMAGES_BUCKET = "product-images";

type ProductStatus = "active" | "inactive" | "out_of_stock" | "archived";
type ProductVisibility = "internal" | "client" | "public";

type ProductRow = {
  id: string;
  company_id: string;
  created_by: string;
  client_id?: string | null;
  product_type: "item" | "service";
  status: ProductStatus;
  visibility?: ProductVisibility | null;
  name: string;
  sku: string | null;
  category: string | null;
  unit_name: string | null;
  description: string | null;
  price: number | string;
  cost: number | string;
  stock_quantity: number | string;
  reorder_level: number | string;
  currency: string | null;
  barcode: string | null;
  location_note: string | null;
  created_at: string;
  updated_at: string;
};

type ProductNoteRow = {
  id: string;
  product_id: string;
  company_id: string;
  created_by: string;
  note: string;
  created_at: string;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

type ProductImageRow = {
  id: string;
  image_path: string;
  position: number | null;
  is_cover: boolean | null;
};

type GalleryImage = ProductImageRow & {
  image_url: string;
};

type ClientRow = {
  id: string;
  display_name?: string | null;
  company_name?: string | null;
  full_name?: string | null;
};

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
        backgroundColor: "rgba(255,255,255,0.72)",
        borderRadius: 24,
        padding: 18,
        borderWidth: 1,
        borderColor: "rgba(203,213,225,0.55)",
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

function Badge({
  label,
  bg,
  color,
  border,
}: {
  label: string;
  bg: string;
  color: string;
  border: string;
}) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: bg,
        borderWidth: 1,
        borderColor: border,
      }}
    >
      <Text
        style={{
          color,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function getVisibilityTone(visibility?: string | null) {
  if (visibility === "public") {
    return {
      bg: "rgba(220,252,231,0.85)",
      color: "#166534",
      border: "#86efac",
    };
  }

  if (visibility === "client") {
    return {
      bg: "rgba(238,242,255,0.85)",
      color: "#3730a3",
      border: "#c7d2fe",
    };
  }

  return {
    bg: "rgba(241,245,249,0.92)",
    color: "#334155",
    border: "#cbd5e1",
  };
}

function formatMoney(value?: number | string | null, currency?: string | null) {
  return `${currency || "SZL"} ${Number(value || 0).toFixed(2)}`;
}

export default function ProductDetailScreen() {
  const params = useLocalSearchParams<{
    productId: string;
    from?: string | string[];
    magazineId?: string | string[];
    page?: string | string[];
  }>();

  const productId = Array.isArray(params.productId)
    ? params.productId[0]
    : params.productId;

  const from = Array.isArray(params.from) ? params.from[0] : params.from;
  const magazineId = Array.isArray(params.magazineId)
    ? params.magazineId[0]
    : params.magazineId;
  const page = Array.isArray(params.page) ? params.page[0] : params.page;

  const [loading, setLoading] = useState(true);
  const [savingNote, setSavingNote] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [product, setProduct] = useState<ProductRow | null>(null);
  const [notes, setNotes] = useState<ProductNoteRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>(
    {}
  );
  const [linkedClient, setLinkedClient] = useState<ClientRow | null>(null);
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  const [newNote, setNewNote] = useState("");
  const [currentUserId, setCurrentUserId] = useState("");
  const [errorText, setErrorText] = useState("");

  const buildImageUrl = async (path: string) => {
    if (!path) return "";

    const cleanPath = String(path).trim().replace(/^\/+/, "");
    if (!cleanPath) return "";

    if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
      return cleanPath;
    }

    const { data } = supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .getPublicUrl(cleanPath);

    return data?.publicUrl || "";
  };

  const closeScreen = () => {
    if (
      (from === "company-magazine-reader" || from === "company-magazine-detail") &&
      magazineId
    ) {
      if (from === "company-magazine-reader") {
        router.replace({
          pathname: "/company-stack/magazine-reader/[magazineId]",
          params: {
            magazineId,
            ...(page ? { page } : {}),
          },
        });
        return;
      }

      router.replace({
        pathname: "/company-stack/magazine/[magazineId]",
        params: { magazineId },
      });
      return;
    }

    if (from === "company-public-products") {
      router.replace("/company-stack/public-product");
      return;
    }

    if (product?.client_id) {
      router.replace({
        pathname: "/company-stack/client/[clientId]",
        params: { clientId: product.client_id },
      });
      return;
    }

    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace("/company/products");
  };

  const loadData = async () => {
    if (!productId) {
      setErrorText("Missing product ID.");
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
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

      setCurrentUserId(uid);

      const { data: productRow, error: productError } = await supabase
        .from("work_products")
        .select("*")
        .eq("id", productId)
        .limit(1)
        .maybeSingle();

      if (productError) {
        setErrorText(`Product error: ${productError.message}`);
        setLoading(false);
        return;
      }

      if (!productRow) {
        setErrorText("Product not found.");
        setLoading(false);
        return;
      }

      const safeProduct = productRow as ProductRow;
      setProduct(safeProduct);

      if (safeProduct.client_id) {
        const { data: clientRow } = await supabase
          .from("work_clients")
          .select("id, display_name, company_name, full_name")
          .eq("id", safeProduct.client_id)
          .maybeSingle();

        setLinkedClient((clientRow as ClientRow) || null);
      } else {
        setLinkedClient(null);
      }

      const { data: imageRows, error: imageError } = await supabase
        .from("work_product_images")
        .select("id, image_path, position, is_cover")
        .eq("product_id", productId)
        .order("is_cover", { ascending: false })
        .order("position", { ascending: true });

      if (imageError) {
        setErrorText(`Images error: ${imageError.message}`);
        setLoading(false);
        return;
      }

      const rawImages = (imageRows as ProductImageRow[]) ?? [];

      const safeImages: GalleryImage[] = await Promise.all(
        rawImages.map(async (row) => ({
          ...row,
          image_url: await buildImageUrl(row.image_path),
        }))
      );

      const finalImages = safeImages.filter((img) => !!img.image_url);
      setGallery(finalImages);
      setSelectedImageIndex(0);

      const { data: noteRows, error: noteError } = await supabase
        .from("work_product_notes")
        .select("id, product_id, company_id, created_by, note, created_at")
        .eq("product_id", productId)
        .order("created_at", { ascending: false });

      if (noteError) {
        setErrorText(`Notes error: ${noteError.message}`);
        setLoading(false);
        return;
      }

      const safeNotes = (noteRows as ProductNoteRow[]) ?? [];
      setNotes(safeNotes);

      const profileIds = [
        ...new Set([safeProduct.created_by, ...safeNotes.map((n) => n.created_by)]),
      ].filter(Boolean) as string[];

      if (profileIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) ?? []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [productId]);

  const addNote = async () => {
    if (!product) {
      Alert.alert("Missing", "Product not found.");
      return;
    }

    const trimmed = newNote.trim();
    if (!trimmed) {
      Alert.alert("Missing note", "Please type a note first.");
      return;
    }

    try {
      setSavingNote(true);

      const { error } = await supabase.from("work_product_notes").insert({
        product_id: product.id,
        company_id: product.company_id,
        created_by: currentUserId,
        note: trimmed,
      });

      setSavingNote(false);

      if (error) {
        Alert.alert("Note failed", error.message);
        return;
      }

      setNewNote("");
      await loadData();
    } catch (err: any) {
      setSavingNote(false);
      Alert.alert("Error", err?.message ?? "Could not save note.");
    }
  };

  const deleteProductNow = async () => {
    if (!product) {
      Alert.alert("Missing", "Product not found.");
      return;
    }

    try {
      setDeleting(true);

      const { data: imageRows, error: imageLoadError } = await supabase
        .from("work_product_images")
        .select("id, image_path")
        .eq("product_id", product.id);

      if (imageLoadError) {
        throw new Error(imageLoadError.message);
      }

      const pathsToRemove = ((imageRows as ProductImageRow[]) ?? [])
        .map((row) => row.image_path)
        .filter(Boolean);

      if (pathsToRemove.length > 0) {
        const { error: storageRemoveError } = await supabase.storage
          .from(PRODUCT_IMAGES_BUCKET)
          .remove(pathsToRemove);

        if (storageRemoveError) {
          console.log("storage remove warning:", storageRemoveError.message);
        }
      }

      const { error: noteDeleteError } = await supabase
        .from("work_product_notes")
        .delete()
        .eq("product_id", product.id);

      if (noteDeleteError) {
        throw new Error(noteDeleteError.message);
      }

      const { error: imageDeleteError } = await supabase
        .from("work_product_images")
        .delete()
        .eq("product_id", product.id);

      if (imageDeleteError) {
        throw new Error(imageDeleteError.message);
      }

      const { error: productDeleteError } = await supabase
        .from("work_products")
        .delete()
        .eq("id", product.id);

      if (productDeleteError) {
        throw new Error(productDeleteError.message);
      }

      setDeleting(false);

      Alert.alert("Removed", "Product removed successfully.", [
        {
          text: "OK",
          onPress: closeScreen,
        },
      ]);
    } catch (err: any) {
      setDeleting(false);
      Alert.alert("Delete failed", err?.message ?? "Could not remove product.");
    }
  };

  const confirmDeleteProduct = () => {
    if (!product) return;

    Alert.alert(
      "Remove Product",
      `Are you sure you want to remove "${product.name}"? This will remove the product, its notes, and its images.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: deleteProductNow,
        },
      ]
    );
  };

  const creatorName = useMemo(() => {
    if (!product) return "Unknown";
    return profilesById[product.created_by]?.full_name || "Unknown";
  }, [product, profilesById]);

  const stockValue = Number(product?.stock_quantity || 0);
  const reorderValue = Number(product?.reorder_level || 0);
  const lowStock =
    product?.product_type === "item" && stockValue <= reorderValue;

  const selectedImage = gallery[selectedImageIndex] || null;

  const linkedClientName =
    linkedClient?.display_name ||
    linkedClient?.company_name ||
    linkedClient?.full_name ||
    "";

  const visibilityTone = getVisibilityTone(product?.visibility);

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading product...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!product) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}>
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
              fontWeight: "900",
              color: "#111827",
              marginBottom: 10,
            }}
          >
            Product not found
          </Text>

          {!!errorText && (
            <Text style={{ color: "#7f1d1d", textAlign: "center", marginBottom: 16 }}>
              {errorText}
            </Text>
          )}

          <Pressable
            onPress={closeScreen}
            style={{
              backgroundColor: "#081534",
              paddingHorizontal: 18,
              paddingVertical: 12,
              borderRadius: 14,
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900" }}>Close</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "rgba(243,244,246,0.82)" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 12,
          paddingBottom: 28,
        }}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={closeScreen}
          style={{
            alignSelf: "flex-start",
            marginBottom: 16,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: "rgba(255,255,255,0.82)",
            borderWidth: 1,
            borderColor: "#e5e7eb",
          }}
        >
          <Text style={{ fontWeight: "800", color: "#111827" }}>✕ Close</Text>
        </Pressable>

        <Text
          style={{
            fontSize: 32,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          {product.name}
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Product detail profile
        </Text>

        <Card title="Product Actions">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            {product.client_id ? (
              <Pressable
                onPress={() =>
                  router.replace({
                    pathname: "/company-stack/client/[clientId]",
                    params: { clientId: product.client_id as string },
                  })
                }
                style={{
                  backgroundColor: "#081534",
                  borderRadius: 16,
                  paddingVertical: 14,
                  paddingHorizontal: 16,
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "800" }}>
                  Open Linked Client
                </Text>
              </Pressable>
            ) : null}

            <Pressable
              onPress={confirmDeleteProduct}
              disabled={deleting}
              style={{
                backgroundColor: deleting ? "#fca5a5" : "#dc2626",
                borderRadius: 16,
                paddingVertical: 14,
                paddingHorizontal: 16,
              }}
            >
              {deleting ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={{ color: "#fff", fontWeight: "800" }}>
                  Remove Product
                </Text>
              )}
            </Pressable>
          </View>
        </Card>

        <Card title="Product Images">
          {selectedImage ? (
            <Image
              source={{ uri: selectedImage.image_url }}
              style={{
                width: "100%",
                height: 260,
                borderRadius: 20,
                backgroundColor: "#e5e7eb",
                marginBottom: 12,
              }}
              resizeMode="cover"
            />
          ) : (
            <View
              style={{
                width: "100%",
                height: 220,
                borderRadius: 20,
                backgroundColor: "#eef2f7",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 12,
              }}
            >
              <Text style={{ color: "#64748b", fontWeight: "700" }}>
                No product images yet
              </Text>
            </View>
          )}

          {gallery.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingTop: 4 }}
            >
              {gallery.map((image, index) => (
                <Pressable
                  key={image.id}
                  onPress={() => setSelectedImageIndex(index)}
                  style={{
                    width: 74,
                    height: 74,
                    borderRadius: 14,
                    padding: 3,
                    backgroundColor: "rgba(255,255,255,0.82)",
                    borderWidth: index === selectedImageIndex ? 2 : 1,
                    borderColor:
                      index === selectedImageIndex ? "#081534" : "#dbe4ee",
                    marginRight: 10,
                  }}
                >
                  <Image
                    source={{ uri: image.image_url }}
                    style={{
                      width: "100%",
                      height: "100%",
                      borderRadius: 10,
                      backgroundColor: "#e5e7eb",
                    }}
                    resizeMode="cover"
                  />
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
        </Card>

        <Card title="Product Overview">
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 8,
              marginBottom: 12,
            }}
          >
            <Badge
              label={product.product_type}
              bg="#eef2ff"
              color="#3730a3"
              border="#c7d2fe"
            />

            <Badge
              label={product.status.replace(/_/g, " ")}
              bg={
                product.status === "active"
                  ? "#ecfdf5"
                  : product.status === "inactive"
                  ? "#fffbeb"
                  : product.status === "archived"
                  ? "#f3f4f6"
                  : "#fef2f2"
              }
              color={
                product.status === "active"
                  ? "#166534"
                  : product.status === "inactive"
                  ? "#b45309"
                  : product.status === "archived"
                  ? "#374151"
                  : "#b91c1c"
              }
              border={
                product.status === "active"
                  ? "#86efac"
                  : product.status === "inactive"
                  ? "#fcd34d"
                  : product.status === "archived"
                  ? "#d1d5db"
                  : "#fca5a5"
              }
            />

            <Badge
              label={product.visibility || "internal"}
              bg={visibilityTone.bg}
              color={visibilityTone.color}
              border={visibilityTone.border}
            />

            {lowStock ? (
              <Badge
                label="low stock"
                bg="#fff7ed"
                color="#c2410c"
                border="#fdba74"
              />
            ) : null}
          </View>

          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Created By: {creatorName}
          </Text>

          {linkedClientName ? (
            <Text style={{ color: "#374151", marginBottom: 6 }}>
              Linked Client: {linkedClientName}
            </Text>
          ) : null}

          {!!product.sku && (
            <Text style={{ color: "#374151", marginBottom: 6 }}>
              SKU: {product.sku}
            </Text>
          )}

          {!!product.category && (
            <Text style={{ color: "#374151", marginBottom: 6 }}>
              Category: {product.category}
            </Text>
          )}

          {!!product.unit_name && (
            <Text style={{ color: "#374151", marginBottom: 6 }}>
              Unit: {product.unit_name}
            </Text>
          )}

          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Price: {formatMoney(product.price, product.currency)}
          </Text>

          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Cost: {formatMoney(product.cost, product.currency)}
          </Text>

          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Stock Quantity: {Number(product.stock_quantity || 0).toFixed(2)}
          </Text>

          <Text style={{ color: "#374151", marginBottom: 6 }}>
            Reorder Level: {Number(product.reorder_level || 0).toFixed(2)}
          </Text>

          {!!product.barcode && (
            <Text style={{ color: "#374151", marginBottom: 6 }}>
              Barcode: {product.barcode}
            </Text>
          )}

          {!!product.location_note && (
            <Text style={{ color: "#374151", marginBottom: 6 }}>
              Location: {product.location_note}
            </Text>
          )}

          {!!product.description && (
            <Text style={{ color: "#374151", marginTop: 8 }}>
              Description: {product.description}
            </Text>
          )}
        </Card>

        <Card title="Add Product Note">
          <TextInput
            value={newNote}
            onChangeText={setNewNote}
            placeholder="Write a product note..."
            placeholderTextColor="#9ca3af"
            multiline
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              paddingHorizontal: 16,
              paddingVertical: 16,
              backgroundColor: "rgba(255,255,255,0.82)",
              fontSize: 16,
              color: "#111827",
              minHeight: 120,
              textAlignVertical: "top",
              marginBottom: 14,
            }}
          />

          <Pressable
            onPress={addNote}
            disabled={savingNote}
            style={{
              backgroundColor: savingNote ? "#94a3b8" : "#081534",
              borderRadius: 18,
              paddingVertical: 16,
              alignItems: "center",
            }}
          >
            {savingNote ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
                Save Note
              </Text>
            )}
          </Pressable>
        </Card>

        <Card title={`Product Notes (${notes.length})`}>
          {notes.length === 0 ? (
            <Text style={{ color: "#6b7280" }}>No notes yet.</Text>
          ) : (
            notes.map((note, index) => (
              <View
                key={note.id}
                style={{
                  paddingVertical: 12,
                  borderBottomWidth: index === notes.length - 1 ? 0 : 1,
                  borderBottomColor: "#eef2f7",
                }}
              >
                <Text
                  style={{
                    color: "#111827",
                    fontWeight: "800",
                    marginBottom: 6,
                  }}
                >
                  {profilesById[note.created_by]?.full_name || "Unknown"}
                </Text>

                <Text style={{ color: "#374151", lineHeight: 22, marginBottom: 6 }}>
                  {note.note}
                </Text>

                <Text style={{ color: "#9ca3af", fontSize: 12 }}>
                  {note.created_at}
                </Text>
              </View>
            ))
          )}
        </Card>

        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "rgba(254,242,242,0.92)",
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