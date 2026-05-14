import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

type CompanyRow = {
  id: string;
  name: string;
  description?: string | null;
  code?: string | null;
  founder_user_id?: string | null;
  created_at?: string | null;
};

type MagazineRow = {
  id: string;
  company_id: string;
  visibility?: string | null;
};

type ProductRow = {
  id: string;
  company_id: string;
  visibility?: string | null;
};

type CompanyStatsMap = Record<
  string,
  {
    magazineCount: number;
    productCount: number;
  }
>;

function getInitials(name?: string | null) {
  const safe = String(name || "C").trim();
  if (!safe) return "C";

  const parts = safe.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();

  return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
}

function CompanyTinyItem({
  company,
  magazineCount,
  productCount,
}: {
  company: CompanyRow;
  magazineCount: number;
  productCount: number;
}) {
  return (
    <Pressable
      style={styles.companyItem}
      onPress={() =>
        router.push({
          pathname: "/marketplace/company/[companyId]",
          params: { companyId: company.id },
        })
      }
    >
      <View style={styles.companyIcon}>
        <Text style={styles.companyIconText}>{getInitials(company.name)}</Text>
      </View>

      <Text style={styles.companyName} numberOfLines={1}>
        {company.name || "Company"}
      </Text>

      <Text style={styles.companyMeta} numberOfLines={1}>
        {productCount} products · {magazineCount} mags
      </Text>
    </Pressable>
  );
}

export default function CompanyMarketplaceScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);

  const [companies, setCompanies] = useState<CompanyRow[]>([]);
  const [statsMap, setStatsMap] = useState<CompanyStatsMap>({});

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: companyRows, error: companyError } = await supabase
        .from("companies")
        .select("id, name, description, code, founder_user_id, created_at")
        .order("created_at", { ascending: false });

      if (companyError) {
        setErrorText(companyError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeCompanies = (companyRows as CompanyRow[]) ?? [];
      setCompanies(safeCompanies);

      const companyIds = safeCompanies.map((item) => item.id);

      if (companyIds.length === 0) {
        setStatsMap({});
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const { data: magazineRows } = await supabase
        .from("work_magazines")
        .select("id, company_id, visibility")
        .in("company_id", companyIds)
        .eq("visibility", "public");

      const { data: productRows } = await supabase
        .from("work_products")
        .select("id, company_id, visibility")
        .in("company_id", companyIds)
        .eq("visibility", "public");

      const nextStats: CompanyStatsMap = {};

      for (const companyId of companyIds) {
        nextStats[companyId] = {
          magazineCount: 0,
          productCount: 0,
        };
      }

      for (const row of (magazineRows as MagazineRow[]) ?? []) {
        if (!nextStats[row.company_id]) {
          nextStats[row.company_id] = { magazineCount: 0, productCount: 0 };
        }
        nextStats[row.company_id].magazineCount += 1;
      }

      for (const row of (productRows as ProductRow[]) ?? []) {
        if (!nextStats[row.company_id]) {
          nextStats[row.company_id] = { magazineCount: 0, productCount: 0 };
        }
        nextStats[row.company_id].productCount += 1;
      }

      setStatsMap(nextStats);
      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message || "Unknown error.");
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

  const filteredCompanies = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return companies;

    return companies.filter((item) => {
      return (
        (item.name || "").toLowerCase().includes(term) ||
        (item.description || "").toLowerCase().includes(term) ||
        (item.code || "").toLowerCase().includes(term)
      );
    });
  }, [companies, search]);

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.fixedHeader}>
        <Pressable
          onPress={() => router.replace("/marketplace")}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>›</Text>
        </Pressable>

        <View style={styles.headerCenter}>
          <Text style={styles.pageTitle}>Company Marketplace</Text>
          <Text style={styles.pageMini}>Public market</Text>
        </View>

        <Pressable
          onPress={() => setShowSearch((prev) => !prev)}
          style={styles.searchButton}
        >
          <Text style={styles.searchButtonText}>⌕</Text>
        </Pressable>
      </View>

      {showSearch ? (
        <View style={styles.searchBar}>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search company..."
            placeholderTextColor="#94a3b8"
            style={styles.searchInput}
            autoFocus
          />
        </View>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Companies</Text>
          <Text style={styles.sectionCount}>{filteredCompanies.length}</Text>
        </View>

        <View style={styles.thinLine} />

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color="#081534" />
            <Text style={styles.loadingText}>Loading companies...</Text>
          </View>
        ) : filteredCompanies.length === 0 ? (
          <Text style={styles.emptyText}>No companies found.</Text>
        ) : (
          <View style={styles.companyGrid}>
            {filteredCompanies.map((company) => {
              const stat = statsMap[company.id] || {
                magazineCount: 0,
                productCount: 0,
              };

              return (
                <CompanyTinyItem
                  key={company.id}
                  company={company}
                  magazineCount={stat.magazineCount}
                  productCount={stat.productCount}
                />
              );
            })}
          </View>
        )}

        {!!errorText && <Text style={styles.errorText}>{errorText}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "rgba(234,246,255,0.86)",
  },
  fixedHeader: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  backButton: {
    width: 40,
    height: 36,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  backButtonText: {
    color: "#081534",
    fontSize: 34,
    fontWeight: "900",
    transform: [{ rotate: "180deg" }],
  },
  headerCenter: {
    flex: 1,
    alignItems: "center",
  },
  pageTitle: {
    color: "#081534",
    fontSize: 15,
    fontWeight: "900",
  },
  pageMini: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
    marginTop: 1,
  },
  searchButton: {
    width: 40,
    height: 36,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  searchButtonText: {
    color: "#081534",
    fontSize: 25,
    fontWeight: "900",
  },
  searchBar: {
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  searchInput: {
    backgroundColor: "rgba(255,255,255,0.46)",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#0f172a",
    fontSize: 15,
    fontWeight: "700",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 34,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    marginTop: 4,
  },
  sectionTitle: {
    color: "#0f172a",
    fontSize: 22,
    fontWeight: "900",
  },
  sectionCount: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "900",
  },
  thinLine: {
    height: 2,
    width: 46,
    borderRadius: 99,
    backgroundColor: "rgba(8,21,52,0.22)",
    marginTop: 8,
    marginBottom: 14,
  },
  loadingBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 44,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },
  companyGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  companyItem: {
    width: "30.8%",
    marginBottom: 12,
  },
  companyIcon: {
    width: 42,
    height: 42,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.48)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  companyIconText: {
    color: "#081534",
    fontWeight: "900",
    fontSize: 13,
  },
  companyName: {
    color: "#0f172a",
    fontSize: 12,
    fontWeight: "900",
    lineHeight: 15,
  },
  companyMeta: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "700",
    marginTop: 2,
  },
  emptyText: {
    color: "#64748b",
    fontWeight: "700",
    marginTop: 20,
  },
  errorText: {
    color: "#b91c1c",
    fontWeight: "700",
    lineHeight: 21,
    textAlign: "center",
    marginTop: 18,
  },
});