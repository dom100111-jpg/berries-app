import { router, useFocusEffect } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import { ArrowLeft, Eye, Radio, RefreshCw, Video } from "lucide-react-native";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { loadActiveLives } from "./StreamLiveEngine";
import type { StreamLiveWithHost } from "./StreamLiveTypes";

function hostName(item: StreamLiveWithHost) {
  return item.host?.full_name || item.host?.username || "Berries creator";
}

export default function StreamLiveLobbyScreen() {
  const [lives, setLives] = useState<StreamLiveWithHost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (refresh = false) => {
    try {
      refresh ? setRefreshing(true) : setLoading(true);
      setLives(await loadActiveLives());
    } catch (error: any) {
      Alert.alert("Berries Live", error?.message || "Could not load live streams.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => void load(), [load]));

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable onPress={() => safeChatBack("/chat/stream")} style={styles.iconButton}><ArrowLeft size={23} color="#0f172a" /></Pressable>
        <View style={{ flex: 1 }}><Text style={styles.eyebrow}>BERRIES STREAM</Text><Text style={styles.title}>Live now</Text></View>
        <Pressable onPress={() => router.push("/chat/live/create" as any)} style={styles.goLiveButton}><Radio size={18} color="#fff" /><Text style={styles.goLiveText}>Go Live</Text></Pressable>
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color="#e11d48" /><Text style={styles.centerText}>Finding live creators…</Text></View>
      ) : (
        <FlatList
          data={lives}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor="#e11d48" />}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push({ pathname: "/chat/live/[liveId]" as any, params: { liveId: item.id } })}
              style={styles.card}
            >
              {item.host?.avatar_url ? <Image source={{ uri: item.host.avatar_url }} style={styles.avatar} /> : <View style={styles.avatarFallback}><Video size={28} color="#fff" /></View>}
              <View style={styles.cardBody}>
                <View style={styles.livePill}><View style={styles.liveDot} /><Text style={styles.livePillText}>LIVE</Text></View>
                <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
                <Text style={styles.hostName}>{hostName(item)}</Text>
                <View style={styles.viewerRow}><Eye size={14} color="#64748b" /><Text style={styles.viewerText}>{item.viewer_count} watching</Text></View>
              </View>
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              <RefreshCw size={42} color="#e11d48" />
              <Text style={styles.emptyTitle}>Nobody is live yet</Text>
              <Text style={styles.emptyText}>Start the first Berries Live broadcast.</Text>
              <Pressable onPress={() => router.push("/chat/live/create" as any)} style={styles.emptyButton}><Text style={styles.emptyButtonText}>Start Live</Text></Pressable>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#f8fafc" },
  header: { height: 68, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, backgroundColor: "#fff", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#e2e8f0" },
  iconButton: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: "#f1f5f9" },
  eyebrow: { color: "#e11d48", fontSize: 10, fontWeight: "900", letterSpacing: 1.1 },
  title: { color: "#0f172a", fontSize: 23, fontWeight: "900" },
  goLiveButton: { flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 10, backgroundColor: "#e11d48" },
  goLiveText: { color: "#fff", fontWeight: "900" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  centerText: { color: "#64748b", fontWeight: "700" },
  list: { padding: 15, paddingBottom: 40 },
  card: { flexDirection: "row", gap: 13, padding: 12, borderRadius: 18, marginBottom: 11, backgroundColor: "#fff", borderWidth: 1, borderColor: "#e2e8f0" },
  avatar: { width: 105, height: 132, borderRadius: 15, backgroundColor: "#e2e8f0" },
  avatarFallback: { width: 105, height: 132, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "#1e293b" },
  cardBody: { flex: 1, justifyContent: "center" },
  livePill: { alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, backgroundColor: "#ffe4e6" },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#e11d48" },
  livePillText: { color: "#be123c", fontSize: 10, fontWeight: "900" },
  cardTitle: { color: "#0f172a", fontSize: 17, lineHeight: 21, fontWeight: "900", marginTop: 9 },
  hostName: { color: "#475569", fontSize: 13, fontWeight: "800", marginTop: 6 },
  viewerRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 8 },
  viewerText: { color: "#64748b", fontSize: 12, fontWeight: "700" },
  empty: { paddingTop: 130, alignItems: "center", paddingHorizontal: 35 },
  emptyTitle: { color: "#0f172a", fontSize: 22, fontWeight: "900", marginTop: 18 },
  emptyText: { color: "#64748b", textAlign: "center", marginTop: 7 },
  emptyButton: { marginTop: 20, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12, backgroundColor: "#e11d48" },
  emptyButtonText: { color: "#fff", fontWeight: "900" },
});
