import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { decode } from "base64-arraybuffer";
import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const PRODUCT_IMAGES_BUCKET = "product-images";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type ClientRow = {
  id: string;
  display_name?: string | null;
  company_name?: string | null;
  full_name?: string | null;
  company_id?: string | null;
};

type PickedImage = {
  uri: string;
  fileName: string;
  mimeType: string;
};

type ProductType = "item" | "service";
type ProductStatus = "active" | "inactive" | "out_of_stock" | "archived";
type ProductVisibility = "internal" | "client" | "public";

type MagazineRow = {
  id: string;
  title: string;
  subtitle?: string | null;
  visibility?: string | null;
  status?: string | null;
  total_pages?: number | null;
};

type SavedProductInfo = {
  id: string;
  name: string;
  visibility: ProductVisibility;
  status: ProductStatus;
  description: string;
  category: string;
  firstImagePath?: string | null;
};

function Section({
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
        borderRadius: 22,
        padding: 16,
        borderWidth: 1,
        borderColor: "rgba(226,232,240,0.9)",
        marginBottom: 14,
      }}
    >
      <Text
        style={{
          fontSize: 17,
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

function SelectButton({
  active,
  label,
  onPress,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        flex: 1,
        minHeight: 48,
        borderRadius: 14,
        borderWidth: 1,
        borderColor: active ? "#081534" : "#d1d5db",
        backgroundColor: active ? "#081534" : "#fff",
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: 10,
      }}
    >
      <Text
        style={{
          color: active ? "#fff" : "#111827",
          fontWeight: "800",
          textTransform: "capitalize",
          textAlign: "center",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function Field({
  value,
  onChangeText,
  placeholder,
  multiline = false,
  keyboardType,
  autoCapitalize,
  editable = true,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  multiline?: boolean;
  keyboardType?: "default" | "number-pad" | "decimal-pad";
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  editable?: boolean;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#9ca3af"
      multiline={multiline}
      keyboardType={keyboardType}
      autoCapitalize={autoCapitalize}
      editable={editable}
      style={{
        borderWidth: 1,
        borderColor: "#d1d5db",
        borderRadius: 16,
        paddingHorizontal: 14,
        paddingVertical: 14,
        backgroundColor: editable ? "#fff" : "#f3f4f6",
        fontSize: 16,
        color: "#111827",
        marginBottom: 12,
        minHeight: multiline ? 96 : undefined,
        textAlignVertical: multiline ? "top" : "center",
        opacity: editable ? 1 : 0.7,
      }}
    />
  );
}

export default function ProductCreateScreen() {
  const params = useLocalSearchParams<{ clientId?: string | string[] }>();

  const clientId = useMemo(() => {
    const raw = params.clientId;
    if (Array.isArray(raw)) return raw[0];
    return raw || "";
  }, [params.clientId]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [linkingMagazine, setLinkingMagazine] = useState(false);

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [linkedClient, setLinkedClient] = useState<ClientRow | null>(null);
  const [errorText, setErrorText] = useState("");

  const [productType, setProductType] = useState<ProductType>("item");
  const [status, setStatus] = useState<ProductStatus>("active");
  const [visibility, setVisibility] = useState<ProductVisibility>(
    clientId ? "client" : "public"
  );

  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [category, setCategory] = useState("");
  const [unitName, setUnitName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [cost, setCost] = useState("");
  const [stockQuantity, setStockQuantity] = useState("");
  const [reorderLevel, setReorderLevel] = useState("");
  const [currency, setCurrency] = useState("SZL");
  const [barcode, setBarcode] = useState("");
  const [locationNote, setLocationNote] = useState("");

  const [pickedImages, setPickedImages] = useState<PickedImage[]>([]);

  const [showMagazinePicker, setShowMagazinePicker] = useState(false);
  const [existingMagazines, setExistingMagazines] = useState<MagazineRow[]>([]);
  const [selectedMagazineId, setSelectedMagazineId] = useState("");
  const [newMagazineTitle, setNewMagazineTitle] = useState("");
  const [savedProductInfo, setSavedProductInfo] = useState<SavedProductInfo | null>(
    null
  );

  const linkedClientName = useMemo(() => {
    return (
      linkedClient?.display_name ||
      linkedClient?.company_name ||
      linkedClient?.full_name ||
      ""
    );
  }, [linkedClient]);

  const safePrice = useMemo(() => {
    const value = Number(price || 0);
    return Number.isFinite(value) ? value : 0;
  }, [price]);

  const safeCost = useMemo(() => {
    const value = Number(cost || 0);
    return Number.isFinite(value) ? value : 0;
  }, [cost]);

  const safeStockQuantity = useMemo(() => {
    const value = Number(stockQuantity || 0);
    return Number.isFinite(value) ? value : 0;
  }, [stockQuantity]);

  const safeReorderLevel = useMemo(() => {
    const value = Number(reorderLevel || 0);
    return Number.isFinite(value) ? value : 0;
  }, [reorderLevel]);

  useEffect(() => {
    loadData();
  }, [clientId]);

  async function loadData() {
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

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let membershipQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1);

      if (savedCompanyId) {
        membershipQuery = membershipQuery.eq("company_id", savedCompanyId);
      }

      const { data: memberRow, error: memberError } =
        await membershipQuery.maybeSingle();

      if (memberError || !memberRow) {
        setErrorText(
          memberError?.message || "No active company membership found."
        );
        setLoading(false);
        return;
      }

      const safeMembership = memberRow as CompanyMemberRow;
      setMembership(safeMembership);

      if (clientId) {
        const { data: clientRow, error: clientError } = await supabase
          .from("work_clients")
          .select("id, display_name, company_name, full_name, company_id")
          .eq("id", clientId)
          .eq("company_id", safeMembership.company_id)
          .maybeSingle();

        if (clientError) {
          setErrorText(clientError.message);
          setLoading(false);
          return;
        }

        if (!clientRow) {
          setErrorText("Linked client not found.");
          setLoading(false);
          return;
        }

        setLinkedClient(clientRow as ClientRow);
      } else {
        setLinkedClient(null);
      }

      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
    }
  }

  async function openGallery() {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow photo library access.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsMultipleSelection: true,
        quality: 0.9,
        selectionLimit: 6,
      });

      if (result.canceled) return;

      const newImages: PickedImage[] = result.assets.map((asset, index) => ({
        uri: asset.uri,
        fileName: asset.fileName || `product-image-${Date.now()}-${index}.jpg`,
        mimeType: asset.mimeType || "image/jpeg",
      }));

      setPickedImages((prev) => [...prev, ...newImages].slice(0, 6));
    } catch (error: any) {
      Alert.alert("Image Error", error?.message || "Failed to pick images.");
    }
  }

  async function openCamera() {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();

      if (!permission.granted) {
        Alert.alert("Permission needed", "Please allow camera access.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 0.92,
      });

      if (result.canceled) return;

      const asset = result.assets[0];
      if (!asset?.uri) return;

      const newImage: PickedImage = {
        uri: asset.uri,
        fileName: asset.fileName || `product-camera-${Date.now()}.jpg`,
        mimeType: asset.mimeType || "image/jpeg",
      };

      setPickedImages((prev) => [...prev, newImage].slice(0, 6));
    } catch (error: any) {
      Alert.alert("Camera Error", error?.message || "Failed to take photo.");
    }
  }

  function removePickedImage(uri: string) {
    setPickedImages((prev) => prev.filter((img) => img.uri !== uri));
  }

  async function normalizeImageToJpeg(
    image: PickedImage,
    index: number
  ): Promise<PickedImage> {
    try {
      const manipulated = await ImageManipulator.manipulateAsync(image.uri, [], {
        compress: 0.9,
        format: ImageManipulator.SaveFormat.JPEG,
      });

      return {
        uri: manipulated.uri,
        fileName: `product-image-${Date.now()}-${index}.jpg`,
        mimeType: "image/jpeg",
      };
    } catch {
      return {
        uri: image.uri,
        fileName: `product-image-${Date.now()}-${index}.jpg`,
        mimeType: "image/jpeg",
      };
    }
  }

  async function uploadProductImages({
    productId,
    companyId,
    userId,
  }: {
    productId: string;
    companyId: string;
    userId: string;
  }): Promise<string | null> {
    if (pickedImages.length === 0) return null;

    const imageRows: {
      company_id: string;
      product_id: string;
      image_path: string;
      position: number;
      is_cover: boolean;
      created_by: string;
    }[] = [];

    let firstImagePath: string | null = null;

    for (let i = 0; i < pickedImages.length; i++) {
      const normalizedImage = await normalizeImageToJpeg(pickedImages[i], i);
      const filePath = `${companyId}/${productId}/${Date.now()}-${i}.jpg`;

      const base64 = await FileSystem.readAsStringAsync(normalizedImage.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const arrayBuffer = decode(base64);

      const { error: uploadError } = await supabase.storage
        .from(PRODUCT_IMAGES_BUCKET)
        .upload(filePath, arrayBuffer, {
          contentType: "image/jpeg",
          upsert: false,
        });

      if (uploadError) {
        if (
          uploadError.message?.toLowerCase().includes("bucket") ||
          uploadError.message?.toLowerCase().includes("not found")
        ) {
          throw new Error(
            "Storage bucket 'product-images' is not reachable from the app."
          );
        }
        throw new Error(uploadError.message);
      }

      if (!firstImagePath) firstImagePath = filePath;

      imageRows.push({
        company_id: companyId,
        product_id: productId,
        image_path: filePath,
        position: i + 1,
        is_cover: i === 0,
        created_by: userId,
      });
    }

    if (imageRows.length > 0) {
      const { error: imageInsertError } = await supabase
        .from("work_product_images")
        .insert(imageRows);

      if (imageInsertError) {
        throw new Error(imageInsertError.message);
      }
    }

    return firstImagePath;
  }

  async function loadMagazinesForSavedProduct(product: SavedProductInfo) {
    if (!membership) return;

    let query = supabase
      .from("work_magazines")
      .select("id, title, subtitle, visibility, status, total_pages")
      .eq("company_id", membership.company_id)
      .neq("status", "archived")
      .order("updated_at", { ascending: false });

    if (product.visibility === "client") {
      query = query.eq("visibility", "client");
    } else if (product.visibility === "public") {
      query = query.eq("visibility", "public");
    } else {
      query = query.eq("visibility", "internal");
    }

    const { data, error } = await query;

    if (error) throw new Error(error.message);

    setExistingMagazines((data as MagazineRow[]) ?? []);
  }

  async function addProductToMagazine({
    magazineId,
    product,
  }: {
    magazineId: string;
    product: SavedProductInfo;
  }) {
    if (!membership) throw new Error("Company membership not found.");

    const { data: authData } = await supabase.auth.getUser();
    const uid = authData.user?.id;
    if (!uid) throw new Error("No logged in user found.");

    const { data: existingPages, error: pagesError } = await supabase
      .from("work_magazine_pages")
      .select("page_number")
      .eq("magazine_id", magazineId)
      .order("page_number", { ascending: false })
      .limit(1);

    if (pagesError) throw new Error(pagesError.message);

    const nextPageNumber = Number((existingPages?.[0] as any)?.page_number || 0) + 1;

    const { error: pageInsertError } = await supabase
      .from("work_magazine_pages")
      .insert({
        company_id: membership.company_id,
        magazine_id: magazineId,
        page_number: nextPageNumber,
        title: product.name,
        subtitle: product.category || null,
        body: product.description || null,
        product_id: product.id,
        page_type: "product",
        status_label: product.status.replace(/_/g, " "),
        hero_image_path: null,
        search_keywords: [product.name, product.category, product.visibility]
          .filter(Boolean)
          .join(", "),
        metadata_json: {
          source: "product_create",
          auto_linked_from_product: true,
          product_visibility: product.visibility,
          linked_product_ids: [product.id],
          product_count: 1,
        },
        created_by: uid,
      });

    if (pageInsertError) throw new Error(pageInsertError.message);

    const { count } = await supabase
      .from("work_magazine_pages")
      .select("*", { count: "exact", head: true })
      .eq("magazine_id", magazineId);

    const { error: updateMagazineError } = await supabase
      .from("work_magazines")
      .update({
        total_pages: Number(count || 0),
        updated_at: new Date().toISOString(),
      })
      .eq("id", magazineId);

    if (updateMagazineError) throw new Error(updateMagazineError.message);
  }

  async function createMagazineAndAttachProduct() {
    if (!membership) {
      Alert.alert("Missing", "Company membership not found.");
      return;
    }

    if (!savedProductInfo) {
      Alert.alert("Missing", "Saved product not found.");
      return;
    }

    const title = newMagazineTitle.trim() || savedProductInfo.name.trim();
    if (!title) {
      Alert.alert("Missing title", "Please enter the magazine title.");
      return;
    }

    try {
      setLinkingMagazine(true);

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;
      if (!uid) {
        setLinkingMagazine(false);
        Alert.alert("No user", "No logged in user found.");
        return;
      }

      const targetVisibility: ProductVisibility =
        savedProductInfo.visibility === "client"
          ? "client"
          : savedProductInfo.visibility === "internal"
          ? "internal"
          : "public";

      const { data: insertedMagazine, error: magazineError } = await supabase
        .from("work_magazines")
        .insert({
          company_id: membership.company_id,
          title,
          subtitle: null,
          description: null,
          cover_image_path: null,
          status: "draft",
          visibility: targetVisibility,
          total_pages: 0,
          created_by: uid,
          updated_at: new Date().toISOString(),
        })
        .select("id")
        .single();

      if (magazineError || !insertedMagazine) {
        setLinkingMagazine(false);
        Alert.alert(
          "Create failed",
          magazineError?.message || "Could not create magazine."
        );
        return;
      }

      await addProductToMagazine({
        magazineId: insertedMagazine.id,
        product: savedProductInfo,
      });

      setLinkingMagazine(false);
      setShowMagazinePicker(false);

      router.replace({
        pathname: "/company-stack/magazine/[magazineId]",
        params: { magazineId: insertedMagazine.id },
      });
    } catch (err: any) {
      setLinkingMagazine(false);
      Alert.alert("Error", err?.message || "Could not create the magazine.");
    }
  }

  async function attachToExistingMagazine() {
    if (!selectedMagazineId) {
      Alert.alert("Choose magazine", "Please select a magazine first.");
      return;
    }

    if (!savedProductInfo) {
      Alert.alert("Missing", "Saved product not found.");
      return;
    }

    try {
      setLinkingMagazine(true);

      await addProductToMagazine({
        magazineId: selectedMagazineId,
        product: savedProductInfo,
      });

      setLinkingMagazine(false);
      setShowMagazinePicker(false);

      router.replace({
        pathname: "/company-stack/magazine/[magazineId]",
        params: { magazineId: selectedMagazineId },
      });
    } catch (err: any) {
      setLinkingMagazine(false);
      Alert.alert("Error", err?.message || "Could not link product to magazine.");
    }
  }

  async function saveProduct() {
    if (!membership) {
      Alert.alert("Missing", "Company membership not found.");
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      Alert.alert("Missing name", "Please enter the product name.");
      return;
    }

    if (clientId && visibility === "public") {
      Alert.alert(
        "Visibility mismatch",
        "A client-linked product should use client visibility."
      );
      return;
    }

    try {
      setSaving(true);

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (!uid) {
        setSaving(false);
        Alert.alert("No user", "No logged in user found.");
        return;
      }

      const payload = {
        company_id: membership.company_id,
        client_id: clientId || null,
        created_by: uid,
        product_type: productType,
        status,
        visibility,
        name: trimmedName,
        sku: sku.trim() || null,
        category: category.trim() || null,
        unit_name: unitName.trim() || null,
        description: description.trim() || null,
        price: safePrice,
        cost: safeCost,
        stock_quantity: productType === "item" ? safeStockQuantity : 0,
        reorder_level: productType === "item" ? safeReorderLevel : 0,
        currency: currency.trim().toUpperCase() || "SZL",
        barcode: barcode.trim() || null,
        location_note: locationNote.trim() || null,
        updated_at: new Date().toISOString(),
      };

      const { data: insertedProduct, error } = await supabase
        .from("work_products")
        .insert(payload)
        .select("id")
        .single();

      if (error || !insertedProduct) {
        setSaving(false);
        Alert.alert(
          "Create failed",
          error?.message || "Could not create product."
        );
        return;
      }

      const firstImagePath = await uploadProductImages({
        productId: insertedProduct.id,
        companyId: membership.company_id,
        userId: uid,
      });

      const savedInfo: SavedProductInfo = {
        id: insertedProduct.id,
        name: trimmedName,
        visibility,
        status,
        description: description.trim(),
        category: category.trim(),
        firstImagePath,
      };

      await loadMagazinesForSavedProduct(savedInfo);

      setSavedProductInfo(savedInfo);
      setNewMagazineTitle(trimmedName);
      setSelectedMagazineId("");
      setSaving(false);
      setShowMagazinePicker(true);
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message ?? "Something went wrong.");
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading product form...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <>
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: 28,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Pressable
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else if (clientId) {
                router.replace({
                  pathname: "/company-stack/client/[clientId]",
                  params: { clientId },
                });
              } else {
                router.replace("/company-stack/products");
              }
            }}
            style={{
              alignSelf: "flex-start",
              marginBottom: 16,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 14,
              backgroundColor: "#fff",
              borderWidth: 1,
              borderColor: "#e5e7eb",
            }}
          >
            <Text style={{ fontWeight: "800", color: "#111827" }}>← Back</Text>
          </Pressable>

          <Text
            style={{
              fontSize: 30,
              fontWeight: "900",
              color: "#0f172a",
              marginBottom: 6,
            }}
          >
            Create Product
          </Text>

          <Text
            style={{
              fontSize: 14,
              lineHeight: 21,
              color: "#6b7280",
              marginBottom: 18,
            }}
          >
            {clientId && linkedClientName
              ? `Create a product for ${linkedClientName}.`
              : "Create a product for this company."}
          </Text>

          {clientId ? (
            <Section title="Client">
              <Text style={{ color: "#374151", fontSize: 15, fontWeight: "700" }}>
                {linkedClientName || "Client"}
              </Text>
            </Section>
          ) : null}

          <Section title="Type">
            <View style={{ flexDirection: "row", gap: 10 }}>
              <SelectButton
                active={productType === "item"}
                label="Item"
                onPress={() => setProductType("item")}
              />
              <SelectButton
                active={productType === "service"}
                label="Service"
                onPress={() => setProductType("service")}
              />
            </View>
          </Section>

          <Section title="Visibility">
            <View style={{ flexDirection: "row", gap: 10 }}>
              <SelectButton
                active={visibility === "internal"}
                label="Internal"
                onPress={() => setVisibility("internal")}
              />
              <SelectButton
                active={visibility === "client"}
                label="Client"
                onPress={() => setVisibility("client")}
              />
              {!clientId ? (
                <SelectButton
                  active={visibility === "public"}
                  label="Public"
                  onPress={() => setVisibility("public")}
                />
              ) : null}
            </View>
          </Section>

          <Section title="Images">
            <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
              <Pressable
                onPress={openCamera}
                style={{
                  flex: 1,
                  backgroundColor: "#081534",
                  borderRadius: 14,
                  paddingVertical: 14,
                  alignItems: "center",
                }}
              >
                <Text style={{ color: "#fff", fontWeight: "800" }}>📷 Camera</Text>
              </Pressable>

              <Pressable
                onPress={openGallery}
                style={{
                  flex: 1,
                  backgroundColor: "#fff",
                  borderRadius: 14,
                  paddingVertical: 14,
                  alignItems: "center",
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                }}
              >
                <Text style={{ color: "#081534", fontWeight: "800" }}>🖼 Gallery</Text>
              </Pressable>
            </View>

            {pickedImages.length === 0 ? (
              <Text style={{ color: "#6b7280" }}>No images selected yet.</Text>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {pickedImages.map((image, index) => (
                  <View key={`${image.uri}-${index}`} style={{ width: 110, marginRight: 10 }}>
                    <Image
                      source={{ uri: image.uri }}
                      style={{
                        width: 110,
                        height: 110,
                        borderRadius: 14,
                        backgroundColor: "#e5e7eb",
                        marginBottom: 6,
                      }}
                    />
                    <Text
                      numberOfLines={1}
                      style={{
                        fontSize: 11,
                        color: "#374151",
                        marginBottom: 6,
                        textAlign: "center",
                      }}
                    >
                      {index === 0 ? "Cover" : `Image ${index + 1}`}
                    </Text>
                    <Pressable
                      onPress={() => removePickedImage(image.uri)}
                      style={{
                        backgroundColor: "#fee2e2",
                        borderRadius: 10,
                        paddingVertical: 7,
                        alignItems: "center",
                      }}
                    >
                      <Text style={{ color: "#991b1b", fontWeight: "800", fontSize: 12 }}>
                        Remove
                      </Text>
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}
          </Section>

          <Section title="Details">
            <Field value={name} onChangeText={setName} placeholder="Product name" />
            <Field value={sku} onChangeText={setSku} placeholder="SKU / code" />
            <Field value={category} onChangeText={setCategory} placeholder="Category" />
            <Field
              value={unitName}
              onChangeText={setUnitName}
              placeholder="Unit name"
            />
            <Field
              value={description}
              onChangeText={setDescription}
              placeholder="Description"
              multiline
            />
          </Section>

          <Section title="Pricing">
            <Field
              value={price}
              onChangeText={setPrice}
              placeholder="Selling price"
              keyboardType="decimal-pad"
            />
            <Field
              value={cost}
              onChangeText={setCost}
              placeholder="Cost price"
              keyboardType="decimal-pad"
            />
            <Field
              value={stockQuantity}
              onChangeText={setStockQuantity}
              placeholder="Stock quantity"
              keyboardType="decimal-pad"
              editable={productType === "item"}
            />
            <Field
              value={reorderLevel}
              onChangeText={setReorderLevel}
              placeholder="Reorder level"
              keyboardType="decimal-pad"
              editable={productType === "item"}
            />
            <Field
              value={currency}
              onChangeText={setCurrency}
              placeholder="Currency"
              autoCapitalize="characters"
            />
          </Section>

          <Section title="Extra">
            <Field value={barcode} onChangeText={setBarcode} placeholder="Barcode" />
            <Field
              value={locationNote}
              onChangeText={setLocationNote}
              placeholder="Location / shelf note"
              multiline
            />

            <Text
              style={{
                fontSize: 15,
                fontWeight: "800",
                color: "#111827",
                marginBottom: 10,
              }}
            >
              Status
            </Text>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {(["active", "inactive", "out_of_stock", "archived"] as const).map(
                (item) => (
                  <Pressable
                    key={item}
                    onPress={() => setStatus(item)}
                    style={{
                      minWidth: "47%",
                      backgroundColor: status === item ? "#081534" : "#fff",
                      borderWidth: 1,
                      borderColor: status === item ? "#081534" : "#d1d5db",
                      borderRadius: 14,
                      paddingVertical: 13,
                      alignItems: "center",
                    }}
                  >
                    <Text
                      style={{
                        color: status === item ? "#fff" : "#111827",
                        fontWeight: "800",
                        textTransform: "capitalize",
                      }}
                    >
                      {item.replace(/_/g, " ")}
                    </Text>
                  </Pressable>
                )
              )}
            </View>
          </Section>

          <Pressable
            onPress={saveProduct}
            disabled={saving}
            style={{
              backgroundColor: saving ? "#94a3b8" : "#081534",
              borderRadius: 16,
              paddingVertical: 16,
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            {saving ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
                Save Product
              </Text>
            )}
          </Pressable>

          {!!errorText && (
            <View
              style={{
                borderWidth: 1,
                borderColor: "#fecaca",
                backgroundColor: "#fef2f2",
                borderRadius: 20,
                padding: 16,
              }}
            >
              <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
                Error
              </Text>
              <Text style={{ color: "#7f1d1d", fontSize: 15, lineHeight: 21 }}>
                {errorText}
              </Text>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>

      <Modal
        visible={showMagazinePicker}
        transparent
        animationType="slide"
        onRequestClose={() => {
          if (linkingMagazine) return;
          setShowMagazinePicker(false);
        }}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(15,23,42,0.38)",
            justifyContent: "flex-end",
          }}
        >
          <View
            style={{
              backgroundColor: "#f8fafc",
              borderTopLeftRadius: 26,
              borderTopRightRadius: 26,
              paddingHorizontal: 16,
              paddingTop: 18,
              paddingBottom: 28,
              maxHeight: "86%",
            }}
          >
            <Text
              style={{
                fontSize: 26,
                fontWeight: "900",
                color: "#0f172a",
                marginBottom: 6,
              }}
            >
              Choose Magazine
            </Text>

            <Text
              style={{
                color: "#64748b",
                lineHeight: 21,
                marginBottom: 16,
              }}
            >
              Save this product into a magazine, then continue there.
            </Text>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Section title="Existing Magazines">
                {existingMagazines.length === 0 ? (
                  <Text style={{ color: "#6b7280" }}>
                    No matching magazines yet.
                  </Text>
                ) : (
                  <View style={{ gap: 10 }}>
                    {existingMagazines.map((item) => {
                      const active = selectedMagazineId === item.id;
                      return (
                        <Pressable
                          key={item.id}
                          onPress={() => setSelectedMagazineId(item.id)}
                          style={{
                            borderWidth: 1,
                            borderColor: active ? "#081534" : "#dbe4ee",
                            backgroundColor: active ? "rgba(8,21,52,0.08)" : "#fff",
                            borderRadius: 14,
                            padding: 14,
                          }}
                        >
                          <Text
                            style={{
                              color: "#111827",
                              fontWeight: "900",
                              fontSize: 15,
                              marginBottom: 4,
                            }}
                          >
                            {item.title}
                          </Text>
                          <Text style={{ color: "#64748b", fontSize: 13 }}>
                            {(item.visibility || "internal").toUpperCase()} •{" "}
                            {Number(item.total_pages || 0)} pages
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}

                <Pressable
                  onPress={attachToExistingMagazine}
                  disabled={linkingMagazine || !selectedMagazineId}
                  style={{
                    backgroundColor:
                      linkingMagazine || !selectedMagazineId ? "#94a3b8" : "#081534",
                    borderRadius: 14,
                    paddingVertical: 14,
                    alignItems: "center",
                    marginTop: 14,
                  }}
                >
                  {linkingMagazine && selectedMagazineId ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}>
                      Save To Selected Magazine
                    </Text>
                  )}
                </Pressable>
              </Section>

              <Section title="Create New Magazine">
                <Field
                  value={newMagazineTitle}
                  onChangeText={setNewMagazineTitle}
                  placeholder="Magazine title"
                />

                <Pressable
                  onPress={createMagazineAndAttachProduct}
                  disabled={linkingMagazine}
                  style={{
                    backgroundColor: linkingMagazine ? "#94a3b8" : "#081534",
                    borderRadius: 14,
                    paddingVertical: 14,
                    alignItems: "center",
                  }}
                >
                  {linkingMagazine && !selectedMagazineId ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}>
                      Create New Magazine
                    </Text>
                  )}
                </Pressable>
              </Section>

              <Pressable
                onPress={() => {
                  if (linkingMagazine) return;
                  setShowMagazinePicker(false);
                }}
                style={{
                  backgroundColor: "#fff",
                  borderWidth: 1,
                  borderColor: "#d1d5db",
                  borderRadius: 14,
                  paddingVertical: 14,
                  alignItems: "center",
                  marginBottom: 10,
                }}
              >
                <Text style={{ color: "#111827", fontWeight: "900", fontSize: 15 }}>
                  Close
                </Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );
}