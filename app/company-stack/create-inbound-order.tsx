import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../src/lib/supabase";
import { useLocalSearchParams, router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

export default function CreateInboundOrderScreen() {
  const params = useLocalSearchParams<any>();

  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);

  const [companyId, setCompanyId] = useState<string>("");

  const [quantity, setQuantity] = useState("1");
  const [price, setPrice] = useState("0");
  const [deliveryType, setDeliveryType] = useState<"pickup" | "delivery">("pickup");
  const [note, setNote] = useState("");

  const supplierName = params?.supplierName || "Supplier";

  useEffect(() => {
    const init = async () => {
      const savedCompany = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);
      if (savedCompany) setCompanyId(savedCompany);
      setLoading(false);
    };

    init();
  }, []);

  const total = useMemo(() => {
    return Number(quantity || 0) * Number(price || 0);
  }, [quantity, price]);

  const createOrder = async () => {
    if (!companyId) {
      Alert.alert("Error", "No active company.");
      return;
    }

    try {
      setPlacing(true);

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData.user?.id;

      if (!uid) {
        Alert.alert("Error", "Not logged in");
        return;
      }

      const orderNumber = `CO-${Date.now()}`;

      const { data: newOrder, error } = await supabase
        .from("work_orders")
        .insert({
          company_id: companyId,
          client_id: params.supplierProfileId || null,
          assigned_to: null,
          order_number: orderNumber,
          order_type: deliveryType,
          status: "pending",
          payment_status: "unpaid",
          subtotal: Number(price) * Number(quantity),
          delivery_fee: 0,
          total_amount: total,
          currency: "SZL",
          created_by: uid,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select("id")
        .single();

      if (error) {
        Alert.alert("Error", error.message);
        return;
      }

      Alert.alert("Success", "Order created", [
        {
          text: "Open Orders",
          onPress: () => router.replace("/company-stack/inbound-orders"),
        },
      ]);
    } catch (err: any) {
      Alert.alert("Error", err.message);
    } finally {
      setPlacing(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView contentContainerStyle={{ padding: 20 }}>
        {/* BACK */}
        <Pressable
          onPress={() => router.back()}
          style={{
            marginBottom: 16,
            padding: 10,
            backgroundColor: "#fff",
            borderRadius: 12,
            borderWidth: 1,
            borderColor: "#e5e7eb",
          }}
        >
          <Text style={{ fontWeight: "800" }}>← Back</Text>
        </Pressable>

        {/* TITLE */}
        <Text style={{ fontSize: 30, fontWeight: "900", marginBottom: 10 }}>
          Create Order
        </Text>

        <Text style={{ color: "#6b7280", marginBottom: 20 }}>
          Ordering from: {supplierName}
        </Text>

        {/* INPUTS */}
        <View style={{ gap: 12 }}>
          <Text>Quantity</Text>
          <TextInput
            value={quantity}
            onChangeText={setQuantity}
            keyboardType="numeric"
            style={inputStyle}
          />

          <Text>Price per item</Text>
          <TextInput
            value={price}
            onChangeText={setPrice}
            keyboardType="numeric"
            style={inputStyle}
          />

          <Text>Delivery Type</Text>
          <View style={{ flexDirection: "row", gap: 10 }}>
            {["pickup", "delivery"].map((type) => (
              <Pressable
                key={type}
                onPress={() => setDeliveryType(type as any)}
                style={{
                  padding: 10,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: "#ccc",
                  backgroundColor: deliveryType === type ? "#081534" : "#fff",
                }}
              >
                <Text style={{ color: deliveryType === type ? "#fff" : "#000" }}>
                  {type}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text>Note</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            multiline
            style={[inputStyle, { height: 100 }]}
          />
        </View>

        {/* TOTAL */}
        <View style={{ marginTop: 20 }}>
          <Text style={{ fontSize: 18, fontWeight: "800" }}>
            Total: SZL {total.toFixed(2)}
          </Text>
        </View>

        {/* BUTTON */}
        <Pressable
          onPress={createOrder}
          disabled={placing}
          style={{
            marginTop: 20,
            backgroundColor: "#081534",
            padding: 16,
            borderRadius: 14,
            alignItems: "center",
          }}
        >
          {placing ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: "#fff", fontWeight: "900" }}>
              Create Order
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const inputStyle = {
  borderWidth: 1,
  borderColor: "#d1d5db",
  borderRadius: 12,
  padding: 12,
  backgroundColor: "#fff",
};