import { supabase } from "../../src/lib/supabase";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const DELIVERY_TYPES = [
  { key: "local", label: "Local" },
  { key: "city_to_city", label: "City to City" },
  { key: "international", label: "International" },
];

type MarketplaceOrderRow = any;
type SellerProfileRow = any;
type BuyerProfileRow = any;
type OrderItemRow = any;
type InboundOrderRow = any;
type CompanyRow = any;
type PublicOrderRow = any;

function firstText(...values: any[]) {
  for (const value of values) {
    const safe = String(value ?? "").trim();
    if (safe) return safe;
  }
  return "";
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 18,
        paddingVertical: 14,
        borderRadius: 999,
        backgroundColor: active ? "#081534" : "rgba(255,255,255,0.86)",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#c9dcff",
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text style={{ color: active ? "#fff" : "#081534", fontWeight: "900" }}>
        {label}
      </Text>
    </Pressable>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  keyboardType = "default",
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "phone-pad" | "email-address";
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ fontWeight: "900", color: "#111827", marginBottom: 7, fontSize: 13 }}>
        {label}
      </Text>

      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#94a3b8"
        multiline={multiline}
        keyboardType={keyboardType}
        style={{
          borderWidth: 1,
          borderColor: "#d7e8ff",
          borderRadius: multiline ? 24 : 999,
          paddingHorizontal: 18,
          paddingVertical: 14,
          minHeight: multiline ? 118 : 56,
          backgroundColor: "rgba(255,255,255,0.92)",
          color: "#081534",
          fontWeight: "700",
          fontSize: 15,
          textAlignVertical: multiline ? "top" : "center",
        }}
      />
    </View>
  );
}

export default function DeliveryCreateScreen() {
  const params = useLocalSearchParams<{
    orderId?: string | string[];
    source?: string | string[];
    companyId?: string | string[];
  }>();

  const companyIdParam = Array.isArray(params.companyId) ? params.companyId[0] : params.companyId;
  const orderId = Array.isArray(params.orderId) ? params.orderId[0] : params.orderId;
  const source = Array.isArray(params.source) ? params.source[0] : params.source;

  const [loading, setLoading] = useState(false);
  const [loadingOrder, setLoadingOrder] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [companyId, setCompanyId] = useState<string | null>(null);
  const [loadedOrder, setLoadedOrder] = useState<MarketplaceOrderRow | null>(null);

  const [buyerUserId, setBuyerUserId] = useState<string | null>(null);
  const [sellerUserId, setSellerUserId] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  const [pickupName, setPickupName] = useState("");
  const [pickupPhone, setPickupPhone] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupCity, setPickupCity] = useState("");
  const [pickupCountry, setPickupCountry] = useState("");

  const [destinationName, setDestinationName] = useState("");
  const [destinationPhone, setDestinationPhone] = useState("");
  const [destinationAddress, setDestinationAddress] = useState("");
  const [destinationCity, setDestinationCity] = useState("");
  const [destinationCountry, setDestinationCountry] = useState("");

  const [deliveryType, setDeliveryType] = useState("local");

  const sourceLabel = useMemo(() => {
    if (source === "company_to_company") return "Company order";
    if (source === "company_inbound") return "Inbound order";
    if (source === "public_order") return "Public order";
    if (orderId) return "Marketplace order";
    return "Manual delivery";
  }, [source, orderId]);

  const getBuyerProfileByUserId = async (userId?: string | null) => {
    if (!userId) return null;
    const { data, error } = await supabase
      .from("buyer_profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw error;
    return data as BuyerProfileRow | null;
  };

  const getBuyerProfileById = async (profileId?: string | null) => {
    if (!profileId) return null;
    const { data, error } = await supabase
      .from("buyer_profiles")
      .select("*")
      .eq("id", profileId)
      .maybeSingle();

    if (error) throw error;
    return data as BuyerProfileRow | null;
  };

  const loadOrderData = useCallback(async () => {
    try {
      setLoadingOrder(true);

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (!uid) {
        router.replace("/auth/login");
        return;
      }

      const { data: memberRow } = await supabase
        .from("company_members")
        .select("company_id")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1)
        .maybeSingle();

      if (memberRow?.company_id) setCompanyId(memberRow.company_id);

      if (source === "company_inbound") {
        const { data: inboundRow, error: inboundError } = await supabase
          .from("inbound_orders")
          .select("*")
          .eq("id", orderId)
          .maybeSingle();

        if (inboundError) throw inboundError;
        if (!inboundRow) throw new Error("Inbound order not found.");

        const inbound = inboundRow as InboundOrderRow;

        let seller: SellerProfileRow | null = null;

        if (inbound.supplier_profile_id) {
          const { data: sellerRow } = await supabase
            .from("seller_profiles")
            .select("*")
            .eq("id", inbound.supplier_profile_id)
            .maybeSingle();

          seller = sellerRow || null;
        }

        if (!seller && inbound.supplier_user_id) {
          const { data: sellerRow } = await supabase
            .from("seller_profiles")
            .select("*")
            .eq("user_id", inbound.supplier_user_id)
            .maybeSingle();

          seller = sellerRow || null;
        }

        const { data: itemRows } = await supabase
          .from("inbound_order_items")
          .select("*")
          .eq("order_id", inbound.id);

        const inboundItems = itemRows || [];
        const firstProductId = inboundItems[0]?.product_id || null;
        let firstTitle = "Company order package";

        if (firstProductId) {
          const { data: productRow } = await supabase
            .from("marketplace_products")
            .select("*")
            .eq("id", firstProductId)
            .maybeSingle();

          firstTitle =
            productRow?.title ||
            productRow?.name ||
            productRow?.product_name ||
            productRow?.item_name ||
            firstTitle;
        }

        const totalQty = inboundItems.reduce(
          (sum: number, item: any) => sum + Number(item.quantity || 0),
          0
        );

        const { data: companyRow } = await supabase
          .from("companies")
          .select("*")
          .eq("id", inbound.company_id)
          .maybeSingle();

        const company = companyRow as CompanyRow | null;

        const realBuyerUserId = inbound.created_by || null;
        const realSellerUserId = seller?.user_id || inbound.supplier_user_id || null;

        setCompanyId(inbound.company_id);

        setLoadedOrder({
          id: inbound.id,
          order_number: inbound.id.slice(0, 8),
          total_amount: inbound.order_total,
          buyer_user_id: realBuyerUserId,
          user_id: realBuyerUserId,
        });

        setBuyerUserId(realBuyerUserId);
        setSellerUserId(realSellerUserId);

        setTitle(firstTitle);
        setDescription(
          `Company inbound order ${inbound.id.slice(0, 8)} · ${totalQty || 1} item(s)${
            inbound.order_total ? ` · Total SZL ${inbound.order_total}` : ""
          }`
        );

        setPickupName(firstText(seller?.store_name, seller?.display_name, "Seller pickup"));
        setPickupPhone(firstText(seller?.phone, seller?.contact_phone));
        setPickupAddress(firstText(seller?.address, seller?.store_address));
        setPickupCity(firstText(seller?.city));
        setPickupCountry(firstText(seller?.country));

        setDestinationName(firstText(company?.name, company?.company_name, "Company Delivery"));
        setDestinationPhone(firstText(company?.phone, company?.contact_phone, inbound.buyer_phone));
        setDestinationAddress(
          firstText(
            company?.address,
            company?.company_address,
            inbound.delivery_address,
            inbound.shipping_address,
            inbound.address
          )
        );
        setDestinationCity(firstText(company?.city, inbound.city));
        setDestinationCountry(firstText(company?.country, inbound.country));

        const sellerCountry = String(seller?.country || "").toLowerCase();
        const companyCountry = String(company?.country || "").toLowerCase();

        if (sellerCountry && companyCountry && sellerCountry !== companyCountry) {
          setDeliveryType("international");
        } else if (seller?.city && company?.city && seller.city !== company.city) {
          setDeliveryType("city_to_city");
        } else {
          setDeliveryType("local");
        }

        return;
      }

      if (source === "public_order") {
        const { data: publicOrderRow, error: publicOrderError } = await supabase
          .from("public_orders")
          .select("*")
          .eq("id", orderId)
          .maybeSingle();

        if (publicOrderError) throw publicOrderError;
        if (!publicOrderRow) throw new Error("Public order not found.");

        const publicOrder = publicOrderRow as PublicOrderRow;
        const resolvedCompanyId = publicOrder.company_id || companyIdParam || null;

        let company: CompanyRow | null = null;

        if (resolvedCompanyId) {
          const { data: companyRow, error: companyError } = await supabase
            .from("companies")
            .select("*")
            .eq("id", resolvedCompanyId)
            .maybeSingle();

          if (companyError) throw companyError;
          company = companyRow || null;
        }

        let buyer = await getBuyerProfileById(publicOrder.buyer_profile_id);
        if (!buyer) buyer = await getBuyerProfileByUserId(publicOrder.user_id);

        let productTitle = publicOrder.product_title || "Company public order package";

        if (publicOrder.product_id && !publicOrder.product_title) {
          const { data: productRow } = await supabase
            .from("work_products")
            .select("*")
            .eq("id", publicOrder.product_id)
            .maybeSingle();

          productTitle =
            productRow?.product_name ||
            productRow?.name ||
            productRow?.title ||
            productRow?.item_name ||
            productTitle;
        }

        const quantity = Number(publicOrder.quantity || 1);
        const unitPrice = Number(publicOrder.price_at_time || 0);
        const total = quantity * unitPrice;
        const realBuyerUserId = publicOrder.user_id || buyer?.user_id || null;

        setCompanyId(resolvedCompanyId);
        setLoadedOrder({
          id: publicOrder.id,
          order_number: publicOrder.order_number,
          product_title: productTitle,
          total_amount: total,
          currency: publicOrder.currency || "SZL",
          buyer_user_id: realBuyerUserId,
          user_id: realBuyerUserId,
          delivery_address: publicOrder.delivery_address || "",
          pickup_note: publicOrder.pickup_note || "",
          order_type: publicOrder.order_type || "delivery",
        });

        setBuyerUserId(realBuyerUserId);
        setSellerUserId(uid);

        setTitle(productTitle);
        setDescription(
          `Public order ${publicOrder.order_number || publicOrder.id.slice(0, 8)} · ${quantity} item(s) · Total ${
            publicOrder.currency || "SZL"
          } ${total}`
        );

        setPickupName(firstText(company?.name, company?.company_name, company?.display_name, "Company pickup"));
        setPickupPhone(firstText(company?.phone, company?.contact_phone));
        setPickupAddress(firstText(company?.address, company?.company_address));
        setPickupCity(firstText(company?.city));
        setPickupCountry(firstText(company?.country));

        setDestinationName(firstText(buyer?.display_name, buyer?.full_name, publicOrder.buyer_name, "Public Buyer"));
        setDestinationPhone(firstText(buyer?.phone, buyer?.contact_phone, publicOrder.buyer_phone));
        setDestinationAddress(firstText(publicOrder.delivery_address, buyer?.delivery_address, buyer?.address));
        setDestinationCity(firstText(buyer?.city));
        setDestinationCountry(firstText(buyer?.country));

        return;
      }

      if (!orderId) return;

      const { data: orderRow, error: orderError } = await supabase
        .from("marketplace_orders")
        .select("*")
        .eq("id", orderId)
        .maybeSingle();

      if (orderError) throw orderError;
      if (!orderRow) throw new Error("Order not found.");

      const order = orderRow as MarketplaceOrderRow;
      setLoadedOrder(order);

      let seller: SellerProfileRow | null = null;

      if (order.seller_id) {
        const { data: sellerRow } = await supabase
          .from("seller_profiles")
          .select("*")
          .eq("id", order.seller_id)
          .maybeSingle();

        seller = sellerRow || null;
      }

      let buyer = await getBuyerProfileById(order.buyer_profile_id);
      if (!buyer) buyer = await getBuyerProfileByUserId(order.buyer_user_id || order.user_id);

      const { data: itemRows } = await supabase
        .from("marketplace_order_items")
        .select("*")
        .eq("order_id", order.id);

      const items = itemRows || [];

      const firstItemTitle =
        items[0]?.product_title || order.product_title || order.order_number || "Package";

      const totalQty = items.reduce((sum: number, item: any) => sum + Number(item.quantity || 0), 0);
      const realBuyerUserId = order.buyer_user_id || order.user_id || buyer?.user_id || null;

      setBuyerUserId(realBuyerUserId);
      setSellerUserId(seller?.user_id || null);

      setTitle(firstItemTitle);
      setDescription(
        `Order ${order.order_number || order.id.slice(0, 8)} · ${totalQty || 1} item(s)${
          order.total_amount ? ` · Total ${order.currency || ""} ${order.total_amount}` : ""
        }`
      );

      setPickupName(firstText(seller?.store_name, seller?.display_name, "Seller pickup"));
      setPickupPhone(firstText(seller?.phone));
      setPickupAddress(firstText(seller?.address));
      setPickupCity(firstText(seller?.city));
      setPickupCountry(firstText(seller?.country));

      setDestinationName(firstText(order.buyer_name, buyer?.display_name, buyer?.full_name, "Buyer"));
      setDestinationPhone(firstText(order.buyer_phone, buyer?.phone));
      setDestinationAddress(
        firstText(order.delivery_address, order.shipping_address, order.address, buyer?.delivery_address, buyer?.address)
      );
      setDestinationCity(firstText(buyer?.city));
      setDestinationCountry(firstText(buyer?.country));
    } catch (err: any) {
      Alert.alert("Load failed", err?.message || "Could not load order delivery data.");
    } finally {
      setLoadingOrder(false);
      setRefreshing(false);
    }
  }, [orderId, source, companyIdParam]);

  useEffect(() => {
    loadOrderData();
  }, [loadOrderData]);

  const createShipment = async () => {
    try {
      if (!title || !pickupAddress || !destinationAddress) {
        Alert.alert("Missing fields", "Package title, pickup address, and destination address are required.");
        return;
      }

      setLoading(true);

      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;

      if (!uid) {
        Alert.alert("Error", "Not logged in");
        return;
      }

      let safeCompanyId = companyId;

      if (!safeCompanyId) {
        const { data: member } = await supabase
          .from("company_members")
          .select("company_id")
          .eq("user_id", uid)
          .eq("member_status", "active")
          .limit(1)
          .maybeSingle();

        safeCompanyId = member?.company_id || null;
      }

      const { data, error } = await supabase.rpc("create_shipment_rpc", {
        p_company_id: safeCompanyId,
        p_title: title,
        p_package_description: description,
        p_pickup_name: pickupName,
        p_pickup_phone: pickupPhone,
        p_pickup_address: pickupAddress,
        p_pickup_city: pickupCity,
        p_pickup_country: pickupCountry,
        p_destination_name: destinationName,
        p_destination_phone: destinationPhone,
        p_destination_address: destinationAddress,
        p_destination_city: destinationCity,
        p_destination_country: destinationCountry,
        p_delivery_type: deliveryType,
        p_order_id: loadedOrder?.id || orderId || null,
        p_order_type: source || "marketplace_order",
      });

      if (error) throw error;

      const shipmentId =
        typeof data === "string"
          ? data
          : Array.isArray(data)
          ? String(data[0]?.id || data[0])
          : String((data as any)?.id || data);

      const finalBuyerUserId = buyerUserId || loadedOrder?.buyer_user_id || loadedOrder?.user_id || null;
      const finalSellerUserId = sellerUserId || null;

      await supabase
        .from("shipments")
        .update({
          buyer_user_id: finalBuyerUserId,
          seller_user_id: finalSellerUserId,
        })
        .eq("id", shipmentId);

      Alert.alert("Delivery created", "Assign a driver now", [
        {
          text: "Assign Driver",
          onPress: () =>
            router.push({
              pathname: "/company-stack/delivery-assign",
              params: { shipmentId },
            }),
        },
        {
          text: "Track",
          onPress: () =>
            router.push({
              pathname: "/company-stack/delivery-track",
              params: { shipmentId },
            }),
        },
        { text: "Later" },
      ]);
    } catch (err: any) {
      Alert.alert("Create failed", err?.message || "Could not create shipment.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#eef7ff" }}>
      <View
        style={{
          position: "absolute",
          width: 280,
          height: 280,
          borderRadius: 140,
          backgroundColor: "rgba(125,211,252,0.28)",
          top: -100,
          right: -110,
        }}
      />
      <View
        style={{
          position: "absolute",
          width: 240,
          height: 240,
          borderRadius: 120,
          backgroundColor: "rgba(186,230,253,0.42)",
          bottom: 80,
          left: -130,
        }}
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={90}
      >
        <View
          style={{
            paddingHorizontal: 14,
            paddingTop: 8,
            paddingBottom: 12,
            flexDirection: "row",
            alignItems: "center",
            borderBottomWidth: 1,
            borderBottomColor: "rgba(147,197,253,0.35)",
            backgroundColor: "rgba(238,247,255,0.90)",
          }}
        >
          <Pressable
            onPress={() => router.back()}
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: "rgba(255,255,255,0.88)",
              borderWidth: 1,
              borderColor: "rgba(147,197,253,0.75)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ color: "#0f172a", fontSize: 24, fontWeight: "900", marginTop: -2 }}>
              ‹
            </Text>
          </Pressable>

          <Text
            style={{
              flex: 1,
              textAlign: "center",
              color: "#0f172a",
              fontSize: 14,
              fontWeight: "900",
              letterSpacing: 1,
              textTransform: "uppercase",
            }}
          >
            Create Delivery
          </Text>

          <View style={{ width: 38 }} />
        </View>

        <ScrollView
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadOrderData();
              }}
            />
          }
          contentContainerStyle={{ padding: 18, paddingBottom: 38 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {loadingOrder ? (
            <View style={{ padding: 20, alignItems: "center" }}>
              <ActivityIndicator color="#081534" />
              <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "700" }}>
                Loading order details...
              </Text>
            </View>
          ) : null}

          {orderId ? (
            <View
              style={{
                backgroundColor: "rgba(8,21,52,0.96)",
                borderRadius: 26,
                padding: 16,
                marginBottom: 18,
              }}
            >
              <Text style={{ color: "#cbd5e1", fontWeight: "900", fontSize: 11 }}>
                {sourceLabel.toUpperCase()}
              </Text>
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 18, marginTop: 6 }}>
                {loadedOrder?.order_number || orderId.slice(0, 8)}
              </Text>
              <Text style={{ color: "#dbeafe", fontWeight: "700", marginTop: 4, fontSize: 12 }}>
                Auto-filled from order details
              </Text>
            </View>
          ) : null}

          <View style={{ marginBottom: 20 }}>
            <Text style={sectionTitle}>Package</Text>
            <Field label="Package Title" value={title} onChangeText={setTitle} />
            <Field label="Description" value={description} onChangeText={setDescription} multiline />
          </View>

          <View style={{ marginBottom: 20 }}>
            <Text style={sectionTitle}>Pickup</Text>
            <Field label="Name" value={pickupName} onChangeText={setPickupName} />
            <Field label="Phone" value={pickupPhone} onChangeText={setPickupPhone} keyboardType="phone-pad" />
            <Field label="Address" value={pickupAddress} onChangeText={setPickupAddress} />
            <Field label="City" value={pickupCity} onChangeText={setPickupCity} />
            <Field label="Country" value={pickupCountry} onChangeText={setPickupCountry} />
          </View>

          <View style={{ marginBottom: 20 }}>
            <Text style={sectionTitle}>Destination</Text>
            <Field label="Name" value={destinationName} onChangeText={setDestinationName} />
            <Field label="Phone" value={destinationPhone} onChangeText={setDestinationPhone} keyboardType="phone-pad" />
            <Field label="Address" value={destinationAddress} onChangeText={setDestinationAddress} />
            <Field label="City" value={destinationCity} onChangeText={setDestinationCity} />
            <Field label="Country" value={destinationCountry} onChangeText={setDestinationCountry} />
          </View>

          <View style={{ marginBottom: 20 }}>
            <Text style={sectionTitle}>Delivery Type</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
              {DELIVERY_TYPES.map((t) => (
                <Chip
                  key={t.key}
                  label={t.label}
                  active={deliveryType === t.key}
                  onPress={() => setDeliveryType(t.key)}
                />
              ))}
            </View>
          </View>

          <Pressable
            onPress={createShipment}
            disabled={loading}
            style={{
              marginTop: 8,
              backgroundColor: "#081534",
              paddingVertical: 18,
              borderRadius: 999,
              alignItems: "center",
              opacity: loading ? 0.7 : 1,
            }}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: 15 }}>
                Create Delivery
              </Text>
            )}
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const sectionTitle = {
  color: "#0f172a",
  fontSize: 18,
  fontWeight: "900" as const,
  marginBottom: 12,
};