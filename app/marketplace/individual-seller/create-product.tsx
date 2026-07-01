import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { VideoView, useVideoPlayer } from "expo-video";
import { supabase } from "../../../src/lib/supabase";

const PRODUCT_BUCKET = "marketplace-products";
const PRODUCT_VIDEO_BUCKET = "marketplace-product-videos";

type SellerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
};

type AlbumRow = {
  id: string;
  seller_id: string;
  title?: string | null;
  description?: string | null;
  company_id?: string | null;
  visibility?: string | null;
  status?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type MediaItem = {
  id: string;
  type: "image" | "video";
  localUri: string;
  mimeType?: string | null;
  fileName?: string | null;
};

type RecentProductRow = {
  id: string;
  title?: string | null;
  image_path?: string | null;
  status?: string | null;
  visibility?: string | null;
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

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function getAlbumTitle(album?: AlbumRow | null) {
  return album?.title?.trim() || "Untitled Album";
}

function getProductTitle(item?: RecentProductRow | null) {
  return item?.title?.trim() || "Untitled Product";
}

function normalizeVisibility(value?: string | null) {
  const safe = String(value || "").trim().toLowerCase();
  if (safe === "private_client") return "client";
  if (safe === "client") return "client";
  if (safe === "internal") return "internal";
  return "public";
}

function buildPublicUrl(bucket: string, path?: string | null, updatedAt?: string | null) {
  if (!path) return "";

  const trimmed = String(path).trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    const version = updatedAt
      ? encodeURIComponent(updatedAt)
      : encodeURIComponent(trimmed);
    return `${trimmed}${trimmed.includes("?") ? "&" : "?"}v=${version}`;
  }

  const cleanPath = trimmed.replace(/^\/+/, "");
  if (!cleanPath) return "";

  const { data } = supabase.storage.from(bucket).getPublicUrl(cleanPath);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = updatedAt
    ? encodeURIComponent(updatedAt)
    : encodeURIComponent(cleanPath);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function VideoPreview({
  uri,
}: {
  uri: string;
}) {
  const player = useVideoPlayer(uri, (player) => {
    player.loop = false;
  });

  return (
    <VideoView
      player={player}
      style={styles.mediaPreview}
      contentFit="cover"
      nativeControls={false}
    />
  );
}

export default function IndividualSellerCreateProductScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [albums, setAlbums] = useState<AlbumRow[]>([]);
  const [recentProducts, setRecentProducts] = useState<RecentProductRow[]>([]);
  const [recentImageMap, setRecentImageMap] = useState<Record<string, string>>({});

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState("");
  const [conditionLabel, setConditionLabel] = useState("");
  const [stockQuantity, setStockQuantity] = useState("1");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [status, setStatus] = useState<"draft" | "active">("active");

  const [media, setMedia] = useState<MediaItem[]>([]);

  const [albumPickerVisible, setAlbumPickerVisible] = useState(false);
  const [afterCreateVisible, setAfterCreateVisible] = useState(false);
  const [newProductId, setNewProductId] = useState<string | null>(null);
  const [newProductVisibility, setNewProductVisibility] = useState<"public" | "internal" | "client">("public");
  const [linkingAlbum, setLinkingAlbum] = useState(false);

  const loadRecentProducts = useCallback(async (sellerId: string) => {
    const { data: productRows, error: recentError } = await supabase
      .from("marketplace_products")
      .select("id, title, image_path, status, visibility, created_at, updated_at")
      .eq("seller_id", sellerId)
      .order("created_at", { ascending: false })
      .limit(3);

    if (recentError) {
      setRecentProducts([]);
      setRecentImageMap({});
      return;
    }

    const safeRecent = (productRows as RecentProductRow[]) ?? [];
    setRecentProducts(safeRecent);

    if (safeRecent.length === 0) {
      setRecentImageMap({});
      return;
    }

    const recentIds = safeRecent.map((item) => item.id);

    const { data: imageRows } = await supabase
      .from("marketplace_product_images")
      .select("id, product_id, image_path, is_cover, position, created_at")
      .in("product_id", recentIds)
      .order("is_cover", { ascending: false })
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });

    const firstImageMap: Record<string, string> = {};
    for (const row of (imageRows as ProductImageRow[]) ?? []) {
      if (!row.product_id || !row.image_path) continue;
      if (!firstImageMap[row.product_id]) {
        firstImageMap[row.product_id] = row.image_path;
      }
    }

    const resolved: Record<string, string> = {};
    for (const item of safeRecent) {
      const chosenPath = firstImageMap[item.id] || item.image_path || "";
      resolved[item.id] = buildPublicUrl(
        PRODUCT_BUCKET,
        chosenPath,
        item.updated_at || item.created_at || null
      );
    }

    setRecentImageMap(resolved);
  }, []);

  const loadData = useCallback(async () => {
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
        .select("id, user_id, display_name, store_name, phone, country, city")
        .eq("user_id", user.id)
        .maybeSingle();

      if (sellerError) {
        setErrorText(sellerError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!sellerRow) {
        setErrorText("Create your seller profile first.");
        setSellerProfile(null);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeSeller = sellerRow as SellerProfileRow;
      setSellerProfile(safeSeller);
      setPhone((prev) => prev || safeSeller.phone || "");
      setCountry((prev) => prev || safeSeller.country || "");
      setCity((prev) => prev || safeSeller.city || "");

      const { data: albumRows, error: albumError } = await supabase
        .from("marketplace_albums")
        .select("id, seller_id, title, description, company_id, visibility, status, created_at, updated_at")
        .eq("seller_id", safeSeller.id)
        .order("updated_at", { ascending: false });

      if (albumError) {
        setErrorText(albumError.message);
        setAlbums([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setAlbums((albumRows as AlbumRow[]) ?? []);
      await loadRecentProducts(safeSeller.id);

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load.");
      setLoading(false);
      setRefreshing(false);
    }
  }, [loadRecentProducts]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const pickImages = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission needed", "Allow photo library access first.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        quality: 0.85,
        selectionLimit: 8,
      });

      if (result.canceled) return;

      const nextItems: MediaItem[] = result.assets.map((asset) => ({
        id: makeId(),
        type: "image",
        localUri: asset.uri,
        mimeType: asset.mimeType || "image/jpeg",
        fileName: asset.fileName || `image-${Date.now()}.jpg`,
      }));

      setMedia((prev) => [...prev, ...nextItems]);
    } catch (err: any) {
      Alert.alert("Images", err?.message || "Could not pick images.");
    }
  };

  const takePhoto = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission needed", "Allow camera access first.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.85,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset) return;

      const nextItem: MediaItem = {
        id: makeId(),
        type: "image",
        localUri: asset.uri,
        mimeType: asset.mimeType || "image/jpeg",
        fileName: asset.fileName || `camera-${Date.now()}.jpg`,
      };

      setMedia((prev) => [...prev, nextItem]);
    } catch (err: any) {
      Alert.alert("Camera", err?.message || "Could not take photo.");
    }
  };

  const takeVideo = async () => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission needed", "Allow camera access first.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["videos"],
        quality: 0.8,
        videoMaxDuration: 60,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset) return;

      const nextItem: MediaItem = {
        id: makeId(),
        type: "video",
        localUri: asset.uri,
        mimeType: asset.mimeType || "video/mp4",
        fileName: asset.fileName || `camera-video-${Date.now()}.mp4`,
      };

      setMedia((prev) => [...prev, nextItem]);
    } catch (err: any) {
      Alert.alert("Camera Video", err?.message || "Could not record video.");
    }
  };

  const pickVideo = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["video/*"],
        multiple: false,
        copyToCacheDirectory: true,
      });

      if (result.canceled) return;

      const file = result.assets?.[0];
      if (!file) return;

      const nextItem: MediaItem = {
        id: makeId(),
        type: "video",
        localUri: file.uri,
        mimeType: file.mimeType || "video/mp4",
        fileName: file.name || `video-${Date.now()}.mp4`,
      };

      setMedia((prev) => [...prev, nextItem]);
    } catch (err: any) {
      Alert.alert("Video", err?.message || "Could not choose video.");
    }
  };

  const removeMedia = (id: string) => {
    setMedia((prev) => prev.filter((item) => item.id !== id));
  };

  const uploadFileToBucket = async (
    localUri: string,
    bucket: string,
    path: string,
    mimeType?: string | null
  ) => {
    const response = await fetch(localUri);
    const arrayBuffer = await response.arrayBuffer();

    const { error } = await supabase.storage.from(bucket).upload(path, arrayBuffer, {
      contentType: mimeType || "image/jpeg",
      upsert: true,
    });

    if (error) throw new Error(error.message);
  };

  const mediaCountText = useMemo(() => {
    const images = media.filter((m) => m.type === "image").length;
    const videos = media.filter((m) => m.type === "video").length;
    return `${images} photos • ${videos} videos`;
  }, [media]);

  const openAlbumPicker = (productId: string, visibility: "public" | "internal" | "client") => {
    setNewProductId(productId);
    setNewProductVisibility(visibility);

    if (albums.length === 0) {
      setAfterCreateVisible(true);
      return;
    }

    setAfterCreateVisible(true);
  };

  const linkProductToAlbum = async (albumId: string) => {
    if (!newProductId) return;

    try {
      setLinkingAlbum(true);

      const { error } = await supabase
        .from("marketplace_products")
        .update({
          album_id: albumId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", newProductId);

      if (error) {
        Alert.alert("Album link failed", error.message);
        return;
      }

      setAlbumPickerVisible(false);
      setAfterCreateVisible(false);

      if (sellerProfile?.id) {
        await loadRecentProducts(sellerProfile.id);
      }

      Alert.alert("Done", "Product saved to album.");
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not link product to album.");
    } finally {
      setLinkingAlbum(false);
    }
  };

  const openCreatedProductSpace = () => {
    setAfterCreateVisible(false);

    if (newProductVisibility === "client") {
      router.replace("/marketplace/individual-seller");
      return;
    }

    router.replace("/marketplace/individual-seller");
  };

  const openAlbumFlow = () => {
    setAfterCreateVisible(false);
    router.push({
      pathname: "/marketplace/individual-seller/create-album",
      params: { productId: newProductId || "" },
    });
  };

  const clearFormAfterSave = () => {
    setTitle("");
    setDescription("");
    setPrice("");
    setCategory("");
    setConditionLabel("");
    setStockQuantity("1");
    setStatus("active");
    setMedia([]);
  };

  const saveProduct = async () => {
    if (!sellerProfile) {
      Alert.alert("Seller profile", "Please create seller profile first.");
      return;
    }

    if (!title.trim()) {
      Alert.alert("Missing title", "Enter product title.");
      return;
    }

    if (!price.trim()) {
      Alert.alert("Missing price", "Enter price.");
      return;
    }

    try {
      setSaving(true);

      const numericPrice = Number(price || 0);
      const numericStock = Number(stockQuantity || 0);

      const { data: insertedProduct, error: productError } = await supabase
        .from("marketplace_products")
        .insert({
          seller_id: sellerProfile.id,
          title: title.trim(),
          description: description.trim() || null,
          price: Number.isFinite(numericPrice) ? numericPrice : 0,
          status,
          visibility: "public",
          category: category.trim() || null,
          condition_label: conditionLabel.trim() || null,
          stock_quantity: Number.isFinite(numericStock) ? numericStock : 0,
          country: country.trim() || null,
          city: city.trim() || null,
          phone: phone.trim() || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select("id")
        .single();

      if (productError || !insertedProduct) {
        throw new Error(productError?.message || "Could not create product.");
      }

      let coverImagePath: string | null = null;

      for (let i = 0; i < media.length; i++) {
        const item = media[i];

        if (item.type === "image") {
          const ext =
            item.fileName?.split(".").pop()?.toLowerCase() ||
            (item.mimeType?.includes("png") ? "png" : "jpg");

          const storagePath = `${sellerProfile.id}/${insertedProduct.id}/images/${Date.now()}-${i}.${ext}`;

          await uploadFileToBucket(
            item.localUri,
            PRODUCT_BUCKET,
            storagePath,
            item.mimeType
          );

          if (!coverImagePath) {
            coverImagePath = storagePath;
          }

          const { error: imageRowError } = await supabase
            .from("marketplace_product_images")
            .insert({
              product_id: insertedProduct.id,
              seller_id: sellerProfile.id,
              image_path: storagePath,
              position: i + 1,
              is_cover: i === 0,
              created_at: new Date().toISOString(),
            });

          if (imageRowError) {
            throw new Error(imageRowError.message);
          }
        } else if (item.type === "video") {
          const ext =
            item.fileName?.split(".").pop()?.toLowerCase() || "mp4";

          const storagePath = `${sellerProfile.id}/${insertedProduct.id}/videos/${Date.now()}-${i}.${ext}`;

          await uploadFileToBucket(
            item.localUri,
            PRODUCT_VIDEO_BUCKET,
            storagePath,
            item.mimeType
          );

          const { error: videoRowError } = await supabase
            .from("marketplace_product_videos")
            .insert({
              product_id: insertedProduct.id,
              seller_id: sellerProfile.id,
              video_path: storagePath,
              position: i + 1,
              created_at: new Date().toISOString(),
            });

          if (videoRowError) {
            throw new Error(videoRowError.message);
          }
        }
      }

      if (coverImagePath) {
        const { error: coverError } = await supabase
          .from("marketplace_products")
          .update({
            image_path: coverImagePath,
            updated_at: new Date().toISOString(),
          })
          .eq("id", insertedProduct.id);

        if (coverError) {
          throw new Error(coverError.message);
        }
      }

      clearFormAfterSave();
      if (sellerProfile?.id) {
        await loadRecentProducts(sellerProfile.id);
      }

      openAlbumPicker(insertedProduct.id, "public");
    } catch (err: any) {
      Alert.alert("Save failed", err?.message || "Could not save product.");
    } finally {
      setSaving(false);
    }
  };

  const openHistoryProduct = (productId: string) => {
    router.push({
      pathname: "/marketplace/individual-seller/product/[productId]",
      params: { productId },
    });
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator />
          <Text style={styles.loadingText}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!sellerProfile) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <Text style={styles.emptyTitle}>Seller profile needed</Text>
          {!!errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

          <Pressable
            style={styles.primaryButton}
            onPress={() => router.push("/marketplace/seller-profile")}
          >
            <Text style={styles.primaryButtonText}>Open Seller Profile</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.container}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Text style={styles.backButtonText}>← Back</Text>
          </Pressable>

          <Text style={styles.pageTitle}>Create Product</Text>
          <Text style={styles.pageSubtitle}>Photos, video, details</Text>

          <Card
            title="Media"
            right={<Text style={styles.mediaCount}>{mediaCountText}</Text>}
          >
            <View style={styles.mediaActionRow}>
              <Pressable style={styles.actionPill} onPress={takePhoto}>
                <Text style={styles.actionPillText}>📷 Camera Photo</Text>
              </Pressable>

              <Pressable style={styles.actionPill} onPress={pickImages}>
                <Text style={styles.actionPillText}>🖼 Gallery Photos</Text>
              </Pressable>

              <Pressable style={styles.actionPill} onPress={takeVideo}>
                <Text style={styles.actionPillText}>🎥 Camera Video</Text>
              </Pressable>

              <Pressable style={styles.actionPill} onPress={pickVideo}>
                <Text style={styles.actionPillText}>📁 Gallery Video</Text>
              </Pressable>
            </View>

            {media.length === 0 ? (
              <View style={styles.emptyMediaBox}>
                <Text style={styles.emptyMediaText}>No media yet</Text>
              </View>
            ) : (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.mediaList}
              >
                {media.map((item) => (
                  <View key={item.id} style={styles.mediaCard}>
                    {item.type === "image" ? (
                      <Image
                        source={{ uri: item.localUri }}
                        style={styles.mediaPreview}
                        resizeMode="cover"
                      />
                    ) : (
                     <VideoPreview uri={item.localUri} />
                    )}

                    <View style={styles.mediaBadge}>
                      <Text style={styles.mediaBadgeText}>
                        {item.type === "image" ? "Photo" : "Video"}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => removeMedia(item.id)}
                      style={styles.removeMediaButton}
                    >
                      <Text style={styles.removeMediaButtonText}>✕</Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}
          </Card>

          <Card title="Product">
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Title"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />

            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Description"
              placeholderTextColor="#9ca3af"
              style={[styles.input, styles.textArea]}
              multiline
            />

            <View style={styles.twoCol}>
              <TextInput
                value={price}
                onChangeText={setPrice}
                placeholder="Price"
                placeholderTextColor="#9ca3af"
                keyboardType="decimal-pad"
                style={[styles.input, styles.halfInput]}
              />

              <TextInput
                value={stockQuantity}
                onChangeText={setStockQuantity}
                placeholder="Stock"
                placeholderTextColor="#9ca3af"
                keyboardType="number-pad"
                style={[styles.input, styles.halfInput]}
              />
            </View>

            <View style={styles.twoCol}>
              <TextInput
                value={category}
                onChangeText={setCategory}
                placeholder="Category"
                placeholderTextColor="#9ca3af"
                style={[styles.input, styles.halfInput]}
              />

              <TextInput
                value={conditionLabel}
                onChangeText={setConditionLabel}
                placeholder="Condition"
                placeholderTextColor="#9ca3af"
                style={[styles.input, styles.halfInput]}
              />
            </View>
          </Card>

          <Card title="Contact">
            <View style={styles.twoCol}>
              <TextInput
                value={country}
                onChangeText={setCountry}
                placeholder="Country"
                placeholderTextColor="#9ca3af"
                style={[styles.input, styles.halfInput]}
              />

              <TextInput
                value={city}
                onChangeText={setCity}
                placeholder="City"
                placeholderTextColor="#9ca3af"
                style={[styles.input, styles.halfInput]}
              />
            </View>

            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="Phone"
              placeholderTextColor="#9ca3af"
              style={styles.input}
            />
          </Card>

          <Card title="Status">
            <View style={styles.statusRow}>
              <Pressable
                style={[
                  styles.statusButton,
                  status === "active" && styles.statusButtonActive,
                ]}
                onPress={() => setStatus("active")}
              >
                <Text
                  style={[
                    styles.statusButtonText,
                    status === "active" && styles.statusButtonTextActive,
                  ]}
                >
                  Active
                </Text>
              </Pressable>

              <Pressable
                style={[
                  styles.statusButton,
                  status === "draft" && styles.statusButtonActive,
                ]}
                onPress={() => setStatus("draft")}
              >
                <Text
                  style={[
                    styles.statusButtonText,
                    status === "draft" && styles.statusButtonTextActive,
                  ]}
                >
                  Draft
                </Text>
              </Pressable>
            </View>
          </Card>

          <Card
            title="Recent History"
            right={
              recentProducts.length > 0 ? (
                <Pressable onPress={() => router.push("/marketplace/individual-seller/myproducts")}>
                  <Text style={styles.historyLink}>Open All</Text>
                </Pressable>
              ) : null
            }
          >
            {recentProducts.length === 0 ? (
              <Text style={styles.historyEmptyText}>No recent products yet.</Text>
            ) : (
              recentProducts.map((item, index) => {
                const imageUrl = recentImageMap[item.id] || "";
                const visibility = normalizeVisibility(item.visibility);

                return (
                  <Pressable
                    key={item.id}
                    onPress={() => openHistoryProduct(item.id)}
                    style={[
                      styles.historyRow,
                      index === recentProducts.length - 1 && { marginBottom: 0 },
                    ]}
                  >
                    {imageUrl ? (
                      <Image
                        source={{ uri: imageUrl }}
                        style={styles.historyImage}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={styles.historyFallback}>
                        <Text style={styles.historyFallbackText}>IMG</Text>
                      </View>
                    )}

                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={styles.historyTitle}>
                        {getProductTitle(item)}
                      </Text>
                      <Text numberOfLines={1} style={styles.historyMeta}>
                        {visibility} • {item.status || "active"}
                      </Text>
                    </View>

                    <Text style={styles.historyArrow}>›</Text>
                  </Pressable>
                );
              })
            )}
          </Card>

          {!!errorText ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>Error</Text>
              <Text style={styles.errorText}>{errorText}</Text>
            </View>
          ) : null}

          <Pressable
            style={[styles.primaryButtonFull, saving && { opacity: 0.7 }]}
            onPress={saveProduct}
            disabled={saving}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryButtonText}>Post Product</Text>
            )}
          </Pressable>
        </ScrollView>
      </SafeAreaView>

      <Modal
        visible={afterCreateVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setAfterCreateVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Product saved</Text>
            <Text style={styles.modalSubtitle}>
              Your product was created. Choose the next step.
            </Text>

            <View style={styles.nextActionsGrid}>
              <Pressable
                onPress={openCreatedProductSpace}
                style={styles.modalPrimaryButton}
              >
                <Text style={styles.modalPrimaryButtonText}>
                  {newProductVisibility === "client" ? "Open C-space" : "Open I-space"}
                </Text>
              </Pressable>

              <Pressable
                onPress={openAlbumFlow}
                style={styles.modalGhostButton}
              >
                <Text style={styles.modalGhostButtonText}>Create New Album</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  setAfterCreateVisible(false);
                  if (albums.length > 0) setAlbumPickerVisible(true);
                  else openAlbumFlow();
                }}
                style={styles.modalGhostButton}
              >
                <Text style={styles.modalGhostButtonText}>Add to Existing Album</Text>
              </Pressable>

              <Pressable
                onPress={() => setAfterCreateVisible(false)}
                style={styles.modalGhostButton}
              >
                <Text style={styles.modalGhostButtonText}>Stay Here</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={albumPickerVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setAlbumPickerVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Save to album</Text>
            <Text style={styles.modalSubtitle}>
              Choose an existing album for this product.
            </Text>

            <ScrollView
              style={{ maxHeight: 260 }}
              showsVerticalScrollIndicator={false}
            >
              {albums.length === 0 ? (
                <Text style={styles.historyEmptyText}>No albums yet.</Text>
              ) : (
                albums.map((album) => (
                  <Pressable
                    key={album.id}
                    onPress={() => linkProductToAlbum(album.id)}
                    disabled={linkingAlbum}
                    style={styles.albumOption}
                  >
                    <Text style={styles.albumOptionTitle}>{getAlbumTitle(album)}</Text>
                    <Text style={styles.albumOptionMeta}>
                      {normalizeVisibility(album.visibility)} • {album.status || "draft"}
                    </Text>
                  </Pressable>
                ))
              )}
            </ScrollView>

            <Pressable
              onPress={() => setAlbumPickerVisible(false)}
              style={styles.modalGhostButton}
            >
              <Text style={styles.modalGhostButtonText}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "rgba(243,244,246,0.82)",
  },
  container: {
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
    marginBottom: 14,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 4,
  },
  pageSubtitle: {
    color: "#6b7280",
    marginBottom: 16,
    fontSize: 15,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.75)",
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 12,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#111827",
    flex: 1,
  },
  mediaCount: {
    color: "#64748b",
    fontWeight: "700",
    fontSize: 12,
  },
  mediaActionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 12,
  },
  actionPill: {
    backgroundColor: "rgba(255,255,255,0.7)",
    borderColor: "#cbd5e1",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  actionPillText: {
    color: "#081534",
    fontWeight: "800",
  },
  emptyMediaBox: {
    height: 120,
    borderRadius: 16,
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    alignItems: "center",
    justifyContent: "center",
  },
  emptyMediaText: {
    color: "#64748b",
    fontWeight: "700",
  },
  mediaList: {
    paddingTop: 2,
    paddingBottom: 2,
  },
  mediaCard: {
    width: 120,
    height: 120,
    borderRadius: 18,
    overflow: "hidden",
    marginRight: 10,
    backgroundColor: "#e5e7eb",
    position: "relative",
  },
  mediaPreview: {
    width: "100%",
    height: "100%",
  },
  mediaBadge: {
    position: "absolute",
    left: 8,
    bottom: 8,
    backgroundColor: "rgba(8,21,52,0.88)",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  mediaBadgeText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
  },
  removeMediaButton: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.65)",
    alignItems: "center",
    justifyContent: "center",
  },
  removeMediaButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 12,
  },
  input: {
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingHorizontal: 14,
    paddingVertical: 14,
    color: "#111827",
    marginBottom: 10,
  },
  textArea: {
    height: 110,
    textAlignVertical: "top",
  },
  twoCol: {
    flexDirection: "row",
    gap: 10,
  },
  halfInput: {
    flex: 1,
  },
  statusRow: {
    flexDirection: "row",
    gap: 10,
  },
  statusButton: {
    flex: 1,
    backgroundColor: "#fff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#d1d5db",
    paddingVertical: 14,
    alignItems: "center",
  },
  statusButtonActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  statusButtonText: {
    color: "#111827",
    fontWeight: "800",
  },
  statusButtonTextActive: {
    color: "#fff",
  },
  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 4,
    paddingHorizontal: 16,
  },
  primaryButtonFull: {
    backgroundColor: "#081534",
    borderRadius: 18,
    paddingVertical: 16,
    alignItems: "center",
    marginTop: 4,
  },
  primaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
    textAlign: "center",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.92)",
    borderRadius: 20,
    padding: 16,
    marginBottom: 14,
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
  historyLink: {
    color: "#081534",
    fontWeight: "800",
    fontSize: 13,
  },
  historyEmptyText: {
    color: "#64748b",
    fontWeight: "600",
    lineHeight: 20,
  },
  historyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    marginBottom: 4,
  },
  historyImage: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: "#e5e7eb",
  },
  historyFallback: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: "#eef2f7",
    alignItems: "center",
    justifyContent: "center",
  },
  historyFallbackText: {
    color: "#64748b",
    fontWeight: "900",
    fontSize: 11,
  },
  historyTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 14,
    marginBottom: 2,
  },
  historyMeta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
  },
  historyArrow: {
    color: "#94a3b8",
    fontSize: 20,
    fontWeight: "900",
    marginLeft: 4,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.34)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 18,
    paddingBottom: 30,
    maxHeight: "82%",
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 6,
  },
  modalSubtitle: {
    color: "#64748b",
    lineHeight: 21,
    marginBottom: 14,
  },
  nextActionsGrid: {
    gap: 10,
  },
  modalSectionTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 10,
    marginTop: 14,
  },
  modalPrimaryButton: {
    backgroundColor: "#081534",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  modalPrimaryButtonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 15,
  },
  modalGhostButton: {
    marginTop: 10,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  modalGhostButtonText: {
    color: "#081534",
    fontWeight: "800",
  },
  albumOption: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    backgroundColor: "#fff",
  },
  albumOptionTitle: {
    color: "#111827",
    fontWeight: "900",
    fontSize: 15,
    marginBottom: 4,
  },
  albumOptionMeta: {
    color: "#64748b",
    fontSize: 13,
  },
});