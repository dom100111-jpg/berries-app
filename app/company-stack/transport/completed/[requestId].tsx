// app/company-stack/transport/completed/[requestId].tsx

import { router, useLocalSearchParams } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";
import { createNavigationEvent } from "../../../../src/BerriesMap/BerriesNavigationEvents";

type RequestRow = {
  id: string;
  request_type?: string | null;

  pickup_address?: string | null;
  dropoff_address?: string | null;

  estimated_fare?: number | null;
  estimated_currency?: string | null;

  payment_method?: string | null;
  payment_status?: string | null;

  completed_at?: string | null;
};

type ProviderRow = {
  id: string;
  full_name?: string | null;
};

type VehicleRow = {
  make?: string | null;
  model?: string | null;
  color?: string | null;
  plate_number?: string | null;
};

export default function CompletedTripScreen() {
  const params = useLocalSearchParams<{ requestId?: string }>();

  const requestId = String(params.requestId || "");

  const [loading, setLoading] = useState(true);

  const [request, setRequest] = useState<RequestRow | null>(null);
  const [provider, setProvider] = useState<ProviderRow | null>(null);
  const [vehicle, setVehicle] = useState<VehicleRow | null>(null);

  useEffect(() => {
    loadTrip();
  }, []);

  async function loadTrip() {
    try {
      const { data: requestRow } = await supabase
        .from("transport_requests")
        .select("*")
        .eq("id", requestId)
        .maybeSingle();

      if (!requestRow) {
        setLoading(false);
        return;
      }

      const trip = requestRow as any;

      setRequest(trip);

      await createNavigationEvent({
  requestId,
  providerId:
    trip.accepted_provider_id ||
    trip.provider_id ||
    null,
  eventType: "trip_completed",
  message: "Completed trip screen opened",
});

      const providerId =
        trip.accepted_provider_id ||
        trip.provider_id ||
        "";

      if (providerId) {
        const { data: providerRow } = await supabase
          .from("transport_provider_profiles")
          .select("*")
          .eq("id", providerId)
          .maybeSingle();

        setProvider(providerRow as ProviderRow);

        const { data: vehicleRow } = await supabase
          .from("transport_vehicles")
          .select("*")
          .eq("provider_id", providerId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        setVehicle(vehicleRow as VehicleRow);
      }
    } catch (error) {
      console.log(error);
    } finally {
      setLoading(false);
    }
  }

  function formatMoney(
    amount?: number | null,
    currency?: string | null
  ) {
    if (!amount) return "Not available";

    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: currency || "USD",
        maximumFractionDigits: 0,
      }).format(Number(amount));
    } catch {
      return `${currency || ""} ${amount}`;
    }
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="large" color="#3556a8" />
        <Text style={styles.loadingText}>
          Loading trip...
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.successCircle}>
          <Text style={styles.successIcon}>✓</Text>
        </View>

        <Text style={styles.title}>
          Trip Completed
        </Text>

        <Text style={styles.subtitle}>
          Thank you for using Berries Transport.
        </Text>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            Trip Summary
          </Text>

          <Text style={styles.label}>
            Fare
          </Text>

          <Text style={styles.value}>
            {formatMoney(
              request?.estimated_fare,
              request?.estimated_currency
            )}
          </Text>

          <View style={styles.separator} />

          <Text style={styles.label}>
            Pickup
          </Text>

          <Text style={styles.smallValue}>
            {request?.pickup_address || "-"}
          </Text>

          <View style={{ height: 12 }} />

          <Text style={styles.label}>
            Destination
          </Text>

          <Text style={styles.smallValue}>
            {request?.dropoff_address || "-"}
          </Text>
        </View>

        {provider ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              Driver
            </Text>

            <Text style={styles.value}>
              {provider.full_name || "Driver"}
            </Text>
          </View>
        ) : null}

        {vehicle ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              Vehicle
            </Text>

            <Text style={styles.value}>
              {vehicle.color || ""}{" "}
              {vehicle.make || ""}{" "}
              {vehicle.model || ""}
            </Text>

            <Text style={styles.smallValue}>
              {vehicle.plate_number || ""}
            </Text>
          </View>
        ) : null}

        <Pressable
          style={styles.primaryButton}
          onPress={() =>
            router.replace("/company-stack/transport")
          }
        >
          <Text style={styles.primaryButtonText}>
            Back To Transport
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f7fbff",
  },

  center: {
    flex: 1,
    backgroundColor: "#f7fbff",
    alignItems: "center",
    justifyContent: "center",
  },

  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },

  container: {
    padding: 20,
    paddingBottom: 40,
  },

  successCircle: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: "#dcfce7",
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 30,
  },

  successIcon: {
    fontSize: 40,
    fontWeight: "900",
    color: "#16a34a",
  },

  title: {
    marginTop: 20,
    textAlign: "center",
    fontSize: 28,
    fontWeight: "900",
    color: "#111827",
  },

  subtitle: {
    marginTop: 8,
    textAlign: "center",
    color: "#64748b",
    fontSize: 13,
    fontWeight: "700",
  },

  card: {
    marginTop: 18,
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 16,
  },

  sectionTitle: {
    color: "#3556a8",
    fontWeight: "900",
    fontSize: 14,
    marginBottom: 12,
  },

  label: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
  },

  value: {
    marginTop: 4,
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
  },

  smallValue: {
    marginTop: 4,
    color: "#111827",
    fontSize: 13,
    fontWeight: "700",
  },

  separator: {
    height: 1,
    backgroundColor: "#e5e7eb",
    marginVertical: 14,
  },

  primaryButton: {
    marginTop: 24,
    backgroundColor: "#3556a8",
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: "center",
  },

  primaryButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
});