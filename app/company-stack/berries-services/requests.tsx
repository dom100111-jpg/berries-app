// app/company-stack/berries-services/requests.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type RequestItem = {
  id: string;
  service: string;
  status: string;
  title: string;
  created_at: string;
};

export default function BerriesRequestsScreen() {
  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState<RequestItem[]>([]);

  useEffect(() => {
    loadRequests();
  }, []);

  async function loadRequests() {
    try {
      // TODO:
      // Replace with Supabase query later

      const demo: RequestItem[] = [
        {
          id: "1",
          service: "Ride",
          status: "Completed",
          title: "Ride to Taichung Station",
          created_at: "Today",
        },
        {
          id: "2",
          service: "Delivery",
          status: "Searching",
          title: "Package Delivery",
          created_at: "Today",
        },
        {
          id: "3",
          service: "Electrician",
          status: "Pending",
          title: "House Wiring",
          created_at: "Yesterday",
        },
      ];

      setRequests(demo);
    } finally {
      setLoading(false);
    }
  }

  function renderItem({ item }: { item: RequestItem }) {
    return (
      <Pressable style={styles.card}>
        <View style={styles.iconWrap}>
          <MaterialCommunityIcons
            name="clipboard-text-outline"
            size={18}
            color="#0f67ff"
          />
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{item.title}</Text>

          <Text style={styles.sub}>
            {item.service} • {item.created_at}
          </Text>
        </View>

        <View style={styles.statusBadge}>
          <Text style={styles.statusText}>{item.status}</Text>
        </View>
      </Pressable>
    );
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator size="small" color="#0f67ff" />
        <Text style={styles.loading}>Loading requests...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <MaterialCommunityIcons
            name="chevron-left"
            size={22}
            color="#111827"
          />
        </Pressable>

        <Text style={styles.headerTitle}>
          My Requests
        </Text>
      </View>

      <FlatList
        data={requests}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={{
          padding: 10,
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <MaterialCommunityIcons
              name="clipboard-text-outline"
              size={40}
              color="#94a3b8"
            />

            <Text style={styles.emptyTitle}>
              No requests found
            </Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#f7fbff",
  },

  center: {
    flex: 1,
    backgroundColor: "#f7fbff",
    alignItems: "center",
    justifyContent: "center",
  },

  loading: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },

  headerTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: "#111827",
  },

  card: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },

  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#eff6ff",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
  },

  title: {
    fontSize: 11,
    fontWeight: "900",
    color: "#111827",
  },

  sub: {
    marginTop: 3,
    fontSize: 9,
    fontWeight: "700",
    color: "#64748b",
  },

  statusBadge: {
    backgroundColor: "#eff6ff",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },

  statusText: {
    fontSize: 8,
    fontWeight: "900",
    color: "#0f67ff",
  },

  empty: {
    alignItems: "center",
    marginTop: 80,
  },

  emptyTitle: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: "800",
    color: "#64748b",
  },
});