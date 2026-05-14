import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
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

const ACTIVE_COMPANY_KEY = "berries_active_company_id";
const MAGAZINE_IMAGES_BUCKET = "magazine-images";
const PRODUCT_IMAGES_BUCKET = "product-images";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type MagazineRow = {
  id: string;
  company_id: string;
  title: string;
  subtitle?: string | null;
  description?: string | null;
  cover_image_path?: string | null;
  total_pages?: number | null;
  status?: string | null;
  visibility?: string | null;
  created_by?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type MagazinePageRow = {
  id: string;
  magazine_id: string;
  page_number: number;
  product_id?: string | null;
  hero_image_path?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

type ProductImageRow = {
  product_id: string;
  image_path: string;
  is_cover?: boolean | null;
  position?: number | null;
  created_at?: string | null;
};

type ShelfCoverMap = Record<string, string>;

function sanitizePath(path?: string | null) {
  if (!path) return "";
  return String(path).trim().replace(/^\/+/, "");
}

function getPublicImageUrl(
  bucket: string,
  path?: string | null,
  versionSeed?: string | null
) {
  const cleanPath = sanitizePath(path);
  if (!cleanPath) return "";

  if (cleanPath.startsWith("http://") || cleanPath.startsWith("https://")) {
    const version = versionSeed
      ? encodeURIComponent(versionSeed)
      : encodeURIComponent(cleanPath);
    return `${cleanPath}${cleanPath.includes("?") ? "&" : "?"}v=${version}`;
  }

  const { data } = supabase.storage.from(bucket).getPublicUrl(cleanPath);
  const publicUrl = data?.publicUrl || "";
  if (!publicUrl) return "";

  const version = versionSeed
    ? encodeURIComponent(versionSeed)
    : encodeURIComponent(cleanPath);

  return `${publicUrl}${publicUrl.includes("?") ? "&" : "?"}v=${version}`;
}

function StatusPill({
  label,
  tone = "default",
}: {
  label: string;
  tone?: "default" | "draft" | "published" | "archived";
}) {
  const toneStyle =
    tone === "published"
      ? {
          bg: "rgba(220,252,231,0.82)",
          border: "rgba(134,239,172,0.95)",
          text: "#166534",
        }
      : tone === "archived"
      ? {
          bg: "rgba(254,226,226,0.82)",
          border: "rgba(252,165,165,0.95)",
          text: "#991b1b",
        }
      : tone === "draft"
      ? {
          bg: "rgba(254,243,199,0.82)",
          border: "rgba(252,211,77,0.95)",
          text: "#92400e",
        }
      : {
          bg: "rgba(226,232,240,0.82)",
          border: "rgba(203,213,225,0.95)",
          text: "#334155",
        };

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: toneStyle.bg,
          borderColor: toneStyle.border,
        },
      ]}
    >
      <Text style={[styles.pillText, { color: toneStyle.text }]}>{label}</Text>
    </View>
  );
}

function VisibilityPill({ visibility }: { visibility?: string | null }) {
  const safe = (visibility || "internal").toLowerCase();

  const tone =
    safe === "public"
      ? {
          bg: "rgba(220,252,231,0.82)",
          border: "rgba(134,239,172,0.95)",
          text: "#166534",
        }
      : safe === "client"
      ? {
          bg: "rgba(238,242,255,0.82)",
          border: "rgba(199,210,254,0.95)",
          text: "#3730a3",
        }
      : {
          bg: "rgba(241,245,249,0.82)",
          border: "rgba(203,213,225,0.95)",
          text: "#334155",
        };

  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: tone.bg,
          borderColor: tone.border,
        },
      ]}
    >
      <Text style={[styles.pillText, { color: tone.text }]}>{safe}</Text>
    </View>
  );
}

function StatBox({
  value,
  label,
}: {
  value: string | number;
  label: string;
}) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function MagazineBookCard({
  item,
  imageUrl,
  onPress,
}: {
  item: MagazineRow;
  imageUrl: string;
  onPress: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);

  const safeStatus = ((item.status || "draft").toLowerCase() ||
    "draft") as "draft" | "published" | "archived";
  const pages = Number(item.total_pages || 0);
  const visibility = (item.visibility || "internal").toLowerCase();

  return (
    <Pressable onPress={onPress} style={styles.bookCard}>
      <View style={styles.bookCoverWrap}>
        {imageUrl && !imageFailed ? (
          <Image
            source={{ uri: imageUrl }}
            style={styles.bookCover}
            resizeMode="cover"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <View style={styles.bookCoverPlaceholder}>
            <Text style={styles.bookCoverPlaceholderTitle} numberOfLines={3}>
              {item.title || "Untitled"}
            </Text>
            <Text style={styles.bookCoverPlaceholderSub}>Magazine</Text>
          </View>
        )}

        <View style={styles.bookBadgeTop}>
          <VisibilityPill visibility={visibility} />
        </View>
      </View>

      <View style={styles.bookInfo}>
        <Text style={styles.bookTitle} numberOfLines={2}>
          {item.title || "Untitled Magazine"}
        </Text>

        {!!item.subtitle && (
          <Text style={styles.bookSubtitle} numberOfLines={2}>
            {item.subtitle}
          </Text>
        )}

        <Text style={styles.bookMetaText} numberOfLines={1}>
          {pages} page{pages === 1 ? "" : "s"}
        </Text>

        <View style={styles.bookPillWrap}>
          <StatusPill label={safeStatus} tone={safeStatus} />
        </View>
      </View>
    </Pressable>
  );
}

function ShelfSection({
  title,
  items,
  emptyText,
  coverByMagazineId,
  onPressItem,
}: {
  title: string;
  items: MagazineRow[];
  emptyText: string;
  coverByMagazineId: ShelfCoverMap;
  onPressItem: (id: string) => void;
}) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionCount}>{items.length}</Text>
      </View>

      {items.length === 0 ? (
        <Text style={styles.emptyText}>{emptyText}</Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.shelfScrollContent}
        >
          {items.map((item, index) => (
            <View
              key={item.id}
              style={index === items.length - 1 ? undefined : styles.bookSpacing}
            >
              <MagazineBookCard
                item={item}
                imageUrl={coverByMagazineId[item.id] || ""}
                onPress={() => onPressItem(item.id)}
              />
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

export default function MagazinesScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [magazines, setMagazines] = useState<MagazineRow[]>([]);
  const [coverByMagazineId, setCoverByMagazineId] = useState<ShelfCoverMap>({});
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [errorText, setErrorText] = useState("");

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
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
        setErrorText(memberError?.message || "No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembership = memberRow as CompanyMemberRow;
      setMembership(safeMembership);

      const { data: magazineRows, error: magazineError } = await supabase
        .from("work_magazines")
        .select(
          "id, company_id, title, subtitle, description, cover_image_path, total_pages, status, visibility, created_by, created_at, updated_at"
        )
        .eq("company_id", safeMembership.company_id)
        .order("updated_at", { ascending: false });

      if (magazineError) {
        setErrorText(magazineError.message);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMagazines = (magazineRows as MagazineRow[]) ?? [];
      setMagazines(safeMagazines);

      const magazineIds = safeMagazines.map((m) => m.id);
      const initialCoverMap: ShelfCoverMap = {};

      for (const magazine of safeMagazines) {
        const directCover = getPublicImageUrl(
          MAGAZINE_IMAGES_BUCKET,
          magazine.cover_image_path,
          magazine.updated_at
        );

        if (directCover) {
          initialCoverMap[magazine.id] = directCover;
        }
      }

      if (magazineIds.length > 0) {
        const { data: pageRows } = await supabase
          .from("work_magazine_pages")
          .select(
            "id, magazine_id, page_number, product_id, hero_image_path, created_at, updated_at"
          )
          .in("magazine_id", magazineIds)
          .order("page_number", { ascending: true });

        const safePages = (pageRows as MagazinePageRow[]) ?? [];

        const firstPageByMagazine: Record<string, MagazinePageRow> = {};
        const productIdsNeeded: string[] = [];

        for (const page of safePages) {
          if (!firstPageByMagazine[page.magazine_id]) {
            firstPageByMagazine[page.magazine_id] = page;
          }
          if (page.product_id) {
            productIdsNeeded.push(page.product_id);
          }
        }

        const uniqueProductIds = [...new Set(productIdsNeeded)];
        const productImageMap: Record<string, ProductImageRow> = {};

        if (uniqueProductIds.length > 0) {
          const { data: productImageRows } = await supabase
            .from("work_product_images")
            .select("product_id, image_path, is_cover, position, created_at")
            .in("product_id", uniqueProductIds)
            .order("is_cover", { ascending: false })
            .order("position", { ascending: true });

          for (const row of (productImageRows as ProductImageRow[]) ?? []) {
            if (row.product_id && !productImageMap[row.product_id]) {
              productImageMap[row.product_id] = row;
            }
          }
        }

        const finalCoverMap: ShelfCoverMap = { ...initialCoverMap };

        for (const magazine of safeMagazines) {
          if (finalCoverMap[magazine.id]) continue;

          const firstPage = firstPageByMagazine[magazine.id];

          if (firstPage?.hero_image_path) {
            const pageHeroUrl = getPublicImageUrl(
              MAGAZINE_IMAGES_BUCKET,
              firstPage.hero_image_path,
              firstPage.updated_at || firstPage.created_at || magazine.updated_at
            );

            if (pageHeroUrl) {
              finalCoverMap[magazine.id] = pageHeroUrl;
              continue;
            }
          }

          if (firstPage?.product_id) {
            const productImage = productImageMap[firstPage.product_id];

            if (productImage?.image_path) {
              const productCoverUrl = getPublicImageUrl(
                PRODUCT_IMAGES_BUCKET,
                productImage.image_path,
                productImage.created_at || magazine.updated_at
              );

              if (productCoverUrl) {
                finalCoverMap[magazine.id] = productCoverUrl;
              }
            }
          }
        }

        setCoverByMagazineId(finalCoverMap);
      } else {
        setCoverByMagazineId(initialCoverMap);
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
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

  const filteredMagazines = useMemo(() => {
    const term = search.trim().toLowerCase();

    return magazines.filter((magazine) => {
      if (!term) return true;

      return (
        (magazine.title || "").toLowerCase().includes(term) ||
        (magazine.subtitle || "").toLowerCase().includes(term) ||
        (magazine.description || "").toLowerCase().includes(term) ||
        (magazine.visibility || "").toLowerCase().includes(term) ||
        (magazine.status || "").toLowerCase().includes(term)
      );
    });
  }, [magazines, search]);

  const allShelf = useMemo(() => filteredMagazines, [filteredMagazines]);

  const publishedShelf = useMemo(
    () => filteredMagazines.filter((m) => (m.status || "draft") === "published"),
    [filteredMagazines]
  );

  const draftShelf = useMemo(
    () => filteredMagazines.filter((m) => (m.status || "draft") === "draft"),
    [filteredMagazines]
  );

  const archivedShelf = useMemo(
    () => filteredMagazines.filter((m) => (m.status || "draft") === "archived"),
    [filteredMagazines]
  );

  const publicShelf = useMemo(
    () => filteredMagazines.filter((m) => (m.visibility || "") === "public"),
    [filteredMagazines]
  );

  const clientShelf = useMemo(
    () => filteredMagazines.filter((m) => (m.visibility || "") === "client"),
    [filteredMagazines]
  );

  const internalShelf = useMemo(
    () => filteredMagazines.filter((m) => (m.visibility || "") === "internal"),
    [filteredMagazines]
  );

  const stats = useMemo(() => {
    const total = magazines.length;
    const draft = magazines.filter((m) => (m.status || "draft") === "draft").length;
    const published = magazines.filter((m) => m.status === "published").length;
    const archived = magazines.filter((m) => m.status === "archived").length;

    return { total, draft, published, archived };
  }, [magazines]);

  const openMagazine = (magazineId: string) => {
    router.push({
      pathname: "/company-stack/magazine/[magazineId]",
      params: { magazineId },
    });
  };

  const goBackSafe = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace("/company/company");
  };

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <View style={styles.heroCard}>
          <View style={styles.topBar}>
            <Pressable onPress={goBackSafe} hitSlop={10} style={styles.iconButton}>
              <Text style={styles.topIconText}>←</Text>
            </Pressable>

            <Text style={styles.heroMiniTitle}>MAGAZINE SHELF</Text>

            <Pressable
              onPress={() => setShowSearch((prev) => !prev)}
              hitSlop={10}
              style={styles.iconButton}
            >
              <Text style={styles.topIconText}>⌕</Text>
            </Pressable>
          </View>
        </View>

        {showSearch ? (
          <View style={styles.searchWrap}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search title, subtitle, description, status..."
              placeholderTextColor="#94a3b8"
              style={styles.searchInput}
              autoFocus
            />
          </View>
        ) : null}

        <View style={styles.statsWrap}>
          <StatBox value={stats.total} label="All" />
          <StatBox value={stats.draft} label="Draft" />
          <StatBox value={stats.published} label="Published" />
          <StatBox value={stats.archived} label="Archived" />
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color="#081534" />
            <Text style={styles.loadingText}>Loading magazines...</Text>
          </View>
        ) : (
          <>
            <ShelfSection
              title="All Magazines"
              items={allShelf}
              emptyText="No magazines found."
              coverByMagazineId={coverByMagazineId}
              onPressItem={openMagazine}
            />

            <ShelfSection
              title="Published Shelf"
              items={publishedShelf}
              emptyText="No published magazines yet."
              coverByMagazineId={coverByMagazineId}
              onPressItem={openMagazine}
            />

            <ShelfSection
              title="Draft Shelf"
              items={draftShelf}
              emptyText="No draft magazines yet."
              coverByMagazineId={coverByMagazineId}
              onPressItem={openMagazine}
            />

            <ShelfSection
              title="Archived Shelf"
              items={archivedShelf}
              emptyText="No archived magazines yet."
              coverByMagazineId={coverByMagazineId}
              onPressItem={openMagazine}
            />

            <ShelfSection
              title="Public Shelf"
              items={publicShelf}
              emptyText="No public magazines yet."
              coverByMagazineId={coverByMagazineId}
              onPressItem={openMagazine}
            />

            <ShelfSection
              title="Client Shelf"
              items={clientShelf}
              emptyText="No client magazines yet."
              coverByMagazineId={coverByMagazineId}
              onPressItem={openMagazine}
            />

            <ShelfSection
              title="Internal Shelf"
              items={internalShelf}
              emptyText="No internal magazines yet."
              coverByMagazineId={coverByMagazineId}
              onPressItem={openMagazine}
            />
          </>
        )}

        {!!errorText && (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        )}

        {!!membership && (
          <View style={styles.bottomInfoBox}>
            <Text style={styles.bottomInfoText}>Active company connected.</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "rgba(246,248,252,0.82)",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 40,
  },
  heroCard: {
    backgroundColor: "transparent",
    borderRadius: 0,
    padding: 0,
    marginBottom: 10,
    borderWidth: 0,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  iconButton: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  topIconText: {
    fontSize: 22,
    color: "#111827",
    fontWeight: "700",
  },
  heroMiniTitle: {
    color: "#081534",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1,
  },
  searchWrap: {
    marginBottom: 14,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: "rgba(209,213,219,0.82)",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: "rgba(255,255,255,0.92)",
    fontSize: 16,
    color: "#111827",
  },
  statsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginBottom: 14,
  },
  sectionCard: {
    backgroundColor: "transparent",
    borderRadius: 0,
    padding: 0,
    marginBottom: 18,
    borderWidth: 0,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  sectionTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: "900",
    color: "#081534",
  },
  sectionCount: {
    color: "#64748b",
    fontWeight: "800",
    fontSize: 14,
  },
  statBox: {
    flex: 1,
    minWidth: 72,
    backgroundColor: "rgba(255,255,255,0.72)",
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 10,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(226,232,240,0.82)",
    marginRight: 10,
    marginBottom: 10,
  },
  statValue: {
    fontSize: 20,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: "#64748b",
  },
  loadingBox: {
    paddingTop: 50,
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "600",
  },
  shelfScrollContent: {
    paddingRight: 6,
  },
  bookSpacing: {
    marginRight: 12,
  },
  bookCard: {
    width: 136,
  },
  bookCoverWrap: {
    width: 136,
    height: 198,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#081534",
    marginBottom: 10,
    position: "relative",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  bookCover: {
    width: "100%",
    height: "100%",
    backgroundColor: "#e5e7eb",
  },
  bookCoverPlaceholder: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  bookCoverPlaceholderTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 8,
  },
  bookCoverPlaceholderSub: {
    color: "#cbd5e1",
    fontSize: 12,
    fontWeight: "700",
  },
  bookBadgeTop: {
    position: "absolute",
    top: 10,
    left: 10,
  },
  bookInfo: {
    minHeight: 96,
  },
  bookTitle: {
    fontSize: 15,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 4,
  },
  bookSubtitle: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "700",
    marginBottom: 5,
  },
  bookMetaText: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "700",
    marginBottom: 3,
    textTransform: "capitalize",
  },
  bookPillWrap: {
    marginTop: 6,
  },
  emptyText: {
    fontSize: 14,
    color: "#64748b",
    lineHeight: 21,
    paddingHorizontal: 2,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    alignSelf: "flex-start",
  },
  pillText: {
    fontSize: 12,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "rgba(254,242,242,0.82)",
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
    fontSize: 14,
    lineHeight: 21,
  },
  bottomInfoBox: {
    paddingBottom: 8,
  },
  bottomInfoText: {
    color: "#94a3b8",
    fontSize: 12,
    textAlign: "center",
    fontWeight: "600",
  },
});