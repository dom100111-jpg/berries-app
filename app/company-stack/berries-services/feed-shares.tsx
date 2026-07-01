// app/company-stack/berries-services/feed/shares.tsx
// BERRIES SERVICES - FEED SHARES
// Share history screen for TikTok-style Berries Services feed.
// Shows who shared a post, share counts and allows re-sharing.

import { MaterialCommunityIcons } from "@expo/vector-icons";
const Icon = MaterialCommunityIcons as any;

import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";

const BLUE = "#0f67ff";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f8fafc";
const CARD = "#ffffff";
const BORDER = "#e2e8f0";

type ShareRow = {
  id: string;
  post_id?: string | null;
  user_id?: string | null;
  share_type?: string | null;
  created_at?: string | null;
};

type FeedPost = {
  id: string;
  title?: string | null;
  caption?: string | null;
  shares_count?: number | null;
};

function shortId(value?: string | null) {
  if (!value) return "Unknown";
  return value.length > 8 ? `${value.slice(0, 8)}...` : value;
}

function dateText(value?: string | null) {
  if (!value) return "";
  return new Date(value).toLocaleString();
}

export default function FeedSharesScreen() {
  const params = useLocalSearchParams<{ postId?: string }>();
  const postId = String(params.postId || "");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [post, setPost] = useState<FeedPost | null>(null);
  const [shares, setShares] = useState<ShareRow[]>([]);

  const loadData = useCallback(async () => {
    try {
      const [postResult, sharesResult] = await Promise.all([
        supabase
          .from("berries_service_feed_posts")
          .select("*")
          .eq("id", postId)
          .maybeSingle(),

        supabase
          .from("berries_service_feed_shares")
          .select("*")
          .eq("post_id", postId)
          .order("created_at", { ascending: false })
          .limit(1000),
      ]);

      if (postResult.error) throw postResult.error;
      if (sharesResult.error) throw sharesResult.error;

      setPost(postResult.data || null);
      setShares((sharesResult.data || []) as ShareRow[]);
    } catch (e: any) {
      Alert.alert("Shares", e?.message || "Could not load shares.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [postId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const shareAgain = async () => {
    try {
      await Share.share({
        message: `${post?.title || "Berries Service"}\n${post?.caption || ""}`,
      });
    } catch {}
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Icon name="chevron-left" size={24} color={DARK} />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Post Shares</Text>
          <Text style={styles.subtitle}>
            {(post?.shares_count || 0).toLocaleString()} share(s)
          </Text>
        </View>

        <Pressable style={styles.shareBtn} onPress={shareAgain}>
          <Icon name="share-variant" size={18} color="#fff" />
        </Pressable>
      </View>

      <FlatList
        data={shares}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={loadData} />
        }
        contentContainerStyle={{ padding: 12 }}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <View style={styles.avatar}>
              <Icon name="account" size={18} color="#fff" />
            </View>

            <View style={{ flex: 1 }}>
              <Text style={styles.user}>
                User {shortId(item.user_id)}
              </Text>
              <Text style={styles.date}>
                {dateText(item.created_at)}
              </Text>
            </View>

            <View style={styles.type}>
              <Text style={styles.typeText}>
                {item.share_type || "share"}
              </Text>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Icon name="share-outline" size={40} color={MUTED} />
            <Text style={styles.emptyTitle}>No shares yet</Text>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },

  header: {
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  title: {
    color: DARK,
    fontSize: 16,
    fontWeight: "900",
  },

  subtitle: {
    color: MUTED,
    fontSize: 10,
    fontWeight: "800",
  },

  shareBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },

  row: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 18,
    padding: 11,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BLUE,
    justifyContent: "center",
    alignItems: "center",
  },

  user: {
    color: DARK,
    fontWeight: "900",
    fontSize: 12,
  },

  date: {
    color: MUTED,
    fontSize: 9,
    fontWeight: "800",
    marginTop: 2,
  },

  type: {
    backgroundColor: "#e0f2fe",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },

  typeText: {
    color: BLUE,
    fontSize: 9,
    fontWeight: "900",
  },

  empty: {
    alignItems: "center",
    paddingVertical: 80,
  },

  emptyTitle: {
    color: MUTED,
    fontSize: 12,
    fontWeight: "800",
    marginTop: 8,
  },
});
