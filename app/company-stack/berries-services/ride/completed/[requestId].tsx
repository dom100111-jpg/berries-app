// app/company-stack/transport/completed/[requestId].tsx
// BERRIES RIDE COMPLETE BRIDGE
// Ride completion now routes into the shared Berries service-complete.tsx screen.
// The shared screen handles ratings/reviews for every Berries service.

import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { createNavigationEvent } from "../../../../../src/BerriesMap/BerriesNavigationEvents";
import { supabase } from "../../../../../src/lib/supabase";

type RideRequestRow = {
  id: string;
  customer_id?: string | null;
  customer_user_id?: string | null;
  user_id?: string | null;
  provider_id?: string | null;
  driver_id?: string | null;
  accepted_provider_id?: string | null;
  estimated_fare?: number | null;
  fare?: number | null;
  total_amount?: number | null;
  estimated_currency?: string | null;
  currency?: string | null;
};

export default function CompletedTripBridgeScreen() {
  const params = useLocalSearchParams<{ requestId?: string }>();
  const requestId = String(params.requestId || "");

  useEffect(() => {
    openSharedCompleteScreen();
  }, [requestId]);

  async function openSharedCompleteScreen() {
    try {
      if (!requestId) {
        router.replace("/company-stack/berries-services" as any);
        return;
      }

      const { data } = await supabase
        .from("berries_ride_requests")
        .select("*")
        .eq("id", requestId)
        .maybeSingle();

      const ride = (data || null) as RideRequestRow | null;

      const providerId =
        ride?.accepted_provider_id ||
        ride?.provider_id ||
        ride?.driver_id ||
        "";

      const customerId =
        ride?.customer_id ||
        ride?.customer_user_id ||
        ride?.user_id ||
        "";

      const fare =
        ride?.total_amount ||
        ride?.fare ||
        ride?.estimated_fare ||
        "";

      const currency =
        ride?.currency ||
        ride?.estimated_currency ||
        "";

      try {
        await createNavigationEvent({
          requestId,
          providerId: providerId || null,
          eventType: "trip_completed",
          message: "Ride completed and opened the enterprise ride completion screen",
        });
      } catch {}

      router.replace({
        pathname: "/company-stack/berries-services/ride/complete" as any,
        params: {
          requestId,
          serviceType: "ride",
          providerId,
          customerId,
          fare: String(fare || ""),
          currency: String(currency || ""),
          returnTo: "/company-stack/berries-services/ride",
        },
      });
    } catch {
      router.replace({
        pathname: "/company-stack/berries-services/ride/complete" as any,
        params: {
          requestId,
          serviceType: "ride",
          returnTo: "/company-stack/berries-services/ride",
        },
      });
    }
  }

  return (
    <SafeAreaView style={styles.center}>
      <View style={styles.card}>
        <ActivityIndicator size="large" color="#0f67ff" />
        <Text style={styles.title}>Opening rating screen...</Text>
        <Text style={styles.text}>Your ride is complete. Please rate your driver.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: "#f8fafc",
    alignItems: "center",
    justifyContent: "center",
    padding: 18,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    padding: 20,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    width: "100%",
  },
  title: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginTop: 12,
  },
  text: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 5,
  },
});
