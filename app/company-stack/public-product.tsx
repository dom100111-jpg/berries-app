import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type ProductRow = {
  id: string;
  company_id: string;
  name?: string | null;
  product_name?: string | null;
  title?: string | null;
  item_name?: string | null;
  description?: string | null;
  category?: string | null;
  price?: number | string | null;
  currency?: string | null;
  stock_quantity?: number | string | null;
  status?: string | null;
  visibility?: string | null;
};

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

export default function PublicProductsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const companyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      if (!companyId) {
        setErrorText("No active company found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data, error } = await supabase
        .from("work_products")
        .select(
          "id, company_id, name, product_name, title, item_name, description, category, price, currency, stock_quantity, status, visibility"
        )
        .eq("company_id", companyId)
        .eq("visibility", "public")
        .order("created_at", { ascending: false });

      if (error) {
        setErrorText(error.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      setProducts((data as ProductRow[]) ?? []);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Unknown error");
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading products...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Public Products</Text>

        <Card title={`Products (${products.length})`}>
          {products.length === 0 ? (
            <Text style={styles.emptyText}>No public products yet.</Text>
          ) : (
            products.map((item, index) => {
              const title =
                item.product_name ||
                item.name ||
                item.title ||
                item.item_name ||
                "Unnamed Product";

              const price =
                item.price === null || item.price === undefined
                  ? "—"
                  : `${item.currency || "SZL"} ${Number(item.price).toFixed(2)}`;

              return (
                <View
                  key={item.id}
                  style={[
                    styles.productCard,
                    index === products.length - 1 && { marginBottom: 0 },
                  ]}
                >
                  <Text style={styles.productTitle}>{title}</Text>

                  {!!item.category && (
                    <Text style={styles.category}>{item.category}</Text>
                  )}

                  {!!item.description && (
                    <Text style={styles.desc} numberOfLines={2}>
                      {item.description}
                    </Text>
                  )}

                  <Text style={styles.meta}>Price: {price}</Text>
                  <Text style={styles.meta}>
                    Stock: {item.stock_quantity ?? "—"}
                  </Text>

                  <View style={styles.actions}>
                    <Pressable
                      style={styles.primaryBtn}
                      onPress={() =>
                        router.push({
                          pathname: "/company-stack/product/[productId]",
                          params: { productId: item.id },
                        })
                      }
                    >
                      <Text style={styles.primaryText}>View</Text>
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}
        </Card>

        {!!errorText && (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f3f4f6" },
  scroll: { padding: 20 },

  title: { fontSize: 28, fontWeight: "900", marginBottom: 6 },

  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  cardTitle: { fontWeight: "900", marginBottom: 12 },

  productCard: {
    padding: 12,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 16,
    marginBottom: 10,
  },

  productTitle: { fontWeight: "900", fontSize: 16 },
  category: { color: "#6b7280", marginTop: 4 },
  desc: { color: "#6b7280", marginTop: 6 },
  meta: { marginTop: 4, color: "#374151" },

  actions: { flexDirection: "row", gap: 8, marginTop: 10 },

  primaryBtn: {
    flex: 1,
    backgroundColor: "#081534",
    padding: 10,
    borderRadius: 12,
    alignItems: "center",
  },
  primaryText: { color: "#fff", fontWeight: "800" },

  emptyText: { color: "#6b7280" },

  centerBox: { flex: 1, justifyContent: "center", alignItems: "center" },
  loadingText: { marginTop: 10 },

  errorBox: {
    marginTop: 12,
    padding: 12,
    backgroundColor: "#fef2f2",
    borderRadius: 14,
  },
  errorTitle: { fontWeight: "900", color: "#b91c1c" },
  errorText: { color: "#7f1d1d" },
});