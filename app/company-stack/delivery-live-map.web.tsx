import { router, useLocalSearchParams } from "expo-router";
import React from "react";
import { Pressable, SafeAreaView, Text, View } from "react-native";

export default function DeliveryLiveMapWebScreen() {
  const params = useLocalSearchParams<{
    shipmentId?: string | string[];
    deliveryId?: string | string[];
  }>();

  const shipmentId =
    (Array.isArray(params.shipmentId) ? params.shipmentId[0] : params.shipmentId) ||
    (Array.isArray(params.deliveryId) ? params.deliveryId[0] : params.deliveryId) ||
    "";

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#081534" }}>
      <View
        style={{
          flex: 1,
          padding: 22,
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Text
          style={{
            color: "#ffffff",
            fontSize: 22,
            fontWeight: "900",
            textAlign: "center",
          }}
        >
          Live Delivery Map
        </Text>

        <Text
          style={{
            color: "#dbeafe",
            fontSize: 14,
            fontWeight: "700",
            textAlign: "center",
            marginTop: 12,
            lineHeight: 22,
          }}
        >
          The live map is available on the iPhone and Android app. Web support will use a web map later.
        </Text>

        {!!shipmentId ? (
          <Text
            style={{
              color: "#93c5fd",
              fontSize: 12,
              fontWeight: "800",
              textAlign: "center",
              marginTop: 14,
            }}
          >
            Shipment: {shipmentId}
          </Text>
        ) : null}

        <Pressable
          onPress={() => router.back()}
          style={{
            marginTop: 24,
            backgroundColor: "#ffffff",
            borderRadius: 999,
            paddingHorizontal: 18,
            paddingVertical: 12,
          }}
        >
          <Text style={{ color: "#081534", fontWeight: "900" }}>‹ Back</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}