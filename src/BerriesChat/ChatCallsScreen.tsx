import { router, useFocusEffect } from "expo-router";
import { safeChatBack } from "./ChatNavigation";
import {
  ChevronLeft,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Video,
} from "lucide-react-native";
import React, { useCallback, useMemo, useState } from "react";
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
import { loadChatCallHistory, startChatCall } from "./ChatCallEngine";
import type { ChatCallHistoryItem, ChatCallType } from "./ChatCallTypes";
import { getChatInitials, normalizeChatAvatarUrl } from "./ChatUtils";

function nameFor(item: ChatCallHistoryItem) {
  return item.title || item.peer?.full_name || item.peer?.username || item.peer?.email || "Berries contact";
}

function formatCallTime(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();
  const sameDay = date.toDateString() === today.toDateString();
  if (sameDay) return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

function durationLabel(seconds?: number | null) {
  const value = Math.max(0, Number(seconds || 0));
  if (!value) return "";
  const minutes = Math.floor(value / 60);
  const remainder = value % 60;
  return minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

function statusCopy(item: ChatCallHistoryItem) {
  const { call, isCaller } = item;
  if (call.status === "missed") return isCaller ? "No answer" : "Missed call";
  if (call.status === "declined") return isCaller ? "Declined" : "You declined";
  if (call.status === "cancelled") return "Cancelled";
  if (call.status === "ringing") return isCaller ? "Calling…" : "Incoming call";
  if (call.status === "accepted") return "In progress";
  const duration = durationLabel(call.duration_seconds);
  return `${isCaller ? "Outgoing" : "Incoming"}${duration ? ` · ${duration}` : ""}`;
}

function HistoryAvatar({ item }: { item: ChatCallHistoryItem }) {
  const avatar = normalizeChatAvatarUrl(item.peer?.avatar_url);
  const name = nameFor(item);
  if (avatar) return <Image source={{ uri: avatar }} style={styles.avatar} />;
  return (
    <View style={styles.avatarFallback}>
      <Text style={styles.initials}>{getChatInitials(name)}</Text>
    </View>
  );
}

function DirectionIcon({ item }: { item: ChatCallHistoryItem }) {
  const missed = item.call.status === "missed" || item.call.status === "declined";
  if (missed && !item.isCaller) return <PhoneMissed size={15} color="#dc2626" />;
  if (item.isCaller) return <PhoneOutgoing size={15} color="#64748b" />;
  return <PhoneIncoming size={15} color="#16a34a" />;
}

export default function ChatCallsScreen() {
  const [items, setItems] = useState<ChatCallHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [startingId, setStartingId] = useState("");

  const load = useCallback(async (refresh = false) => {
    try {
      refresh ? setRefreshing(true) : setLoading(true);
      setItems(await loadChatCallHistory());
    } catch (error: any) {
      Alert.alert("Call history", error?.message || "Could not load your calls.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load(false);
    }, [load])
  );

  const activeCount = useMemo(
    () => items.filter((item) => ["ringing", "accepted"].includes(item.call.status)).length,
    [items]
  );

  async function callAgain(item: ChatCallHistoryItem, type?: ChatCallType) {
    if (startingId) return;
    try {
      setStartingId(item.call.id);
      const call = await startChatCall(item.call.conversation_id, type || item.call.call_type);
      router.push(`/chat/call/${call.id}` as any);
    } catch (error: any) {
      Alert.alert("Could not start call", error?.message || "Please try again.");
    } finally {
      setStartingId("");
    }
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <Pressable onPress={() => safeChatBack("/(tabs)/chat")} style={styles.backButton}>
          <ChevronLeft size={28} color="#0f172a" />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>BERRIES CHAT</Text>
          <Text style={styles.title}>Calls</Text>
        </View>
        {activeCount ? (
          <View style={styles.activeBadge}>
            <Text style={styles.activeBadgeText}>{activeCount}</Text>
          </View>
        ) : (
          <View style={styles.headerSpacer} />
        )}
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#2563eb" />
          <Text style={styles.centerText}>Loading calls…</Text>
        </View>
      ) : items.length ? (
        <FlatList
          data={items}
          keyExtractor={(item) => item.call.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} />}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          renderItem={({ item }) => {
            const failed = ["missed", "declined"].includes(item.call.status) && !item.isCaller;
            return (
              <View style={styles.row}>
                <HistoryAvatar item={item} />
                <View style={styles.body}>
                  <Text style={styles.name} numberOfLines={1}>{nameFor(item)}</Text>
                  <View style={styles.metaLine}>
                    <DirectionIcon item={item} />
                    <Text style={[styles.status, failed && styles.failedStatus]} numberOfLines={1}>
                      {statusCopy(item)}
                    </Text>
                    <Text style={styles.dot}>·</Text>
                    <Text style={styles.time}>{formatCallTime(item.call.created_at)}</Text>
                  </View>
                </View>
                <Pressable
                  disabled={Boolean(startingId)}
                  onPress={() => void callAgain(item)}
                  style={styles.callButton}
                >
                  {item.call.call_type === "video" ? (
                    <Video size={22} color="#2563eb" />
                  ) : (
                    <Phone size={21} color="#2563eb" />
                  )}
                </Pressable>
              </View>
            );
          }}
        />
      ) : (
        <View style={styles.center}>
          <View style={styles.emptyIcon}><Phone size={32} color="#2563eb" /></View>
          <Text style={styles.emptyTitle}>No calls yet</Text>
          <Text style={styles.centerText}>Open a conversation and tap the phone or video button.</Text>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#ffffff" },
  header: { minHeight: 70, flexDirection: "row", alignItems: "center", paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#dbe3ef" },
  backButton: { width: 42, height: 50, alignItems: "center", justifyContent: "center" },
  headerText: { flex: 1 },
  eyebrow: { color: "#2563eb", fontSize: 9, fontWeight: "900", letterSpacing: 1.4 },
  title: { color: "#0f172a", fontSize: 25, fontWeight: "900", marginTop: 1 },
  headerSpacer: { width: 42 },
  activeBadge: { minWidth: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "#dcfce7", marginRight: 8 },
  activeBadgeText: { color: "#15803d", fontSize: 12, fontWeight: "900" },
  list: { paddingVertical: 4 },
  row: { minHeight: 76, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 10 },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: "#e2e8f0" },
  avatarFallback: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: "#dbeafe" },
  initials: { color: "#2563eb", fontSize: 16, fontWeight: "900" },
  body: { flex: 1, marginLeft: 12, minWidth: 0 },
  name: { color: "#0f172a", fontSize: 16, fontWeight: "900" },
  metaLine: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6 },
  status: { maxWidth: 150, color: "#64748b", fontSize: 12, fontWeight: "700" },
  failedStatus: { color: "#dc2626" },
  dot: { color: "#94a3b8", fontSize: 12 },
  time: { color: "#94a3b8", fontSize: 12, fontWeight: "600" },
  callButton: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center", backgroundColor: "#eff6ff" },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: "#e2e8f0", marginLeft: 80 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 34, gap: 10 },
  centerText: { color: "#64748b", fontSize: 14, lineHeight: 21, textAlign: "center", fontWeight: "600" },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: "#dbeafe" },
  emptyTitle: { color: "#0f172a", fontSize: 21, fontWeight: "900" },
});
