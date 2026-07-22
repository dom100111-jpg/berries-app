import { useFocusEffect, usePathname, router } from "expo-router";
import {
  CheckCheck,
  Home,
  MessageCircle,
  MessageCirclePlus,
  PhoneCall,
  Plus,
  Pin,
  Settings,
  User,
  Search,
  VolumeX,
  UsersRound,
} from "lucide-react-native";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import { loadChatInbox } from "./ChatEngine";
import { openChatCreateMenu } from "./ChatNavigation";
import type { ChatInboxItem } from "./ChatTypes";
import {
  formatInboxTimestamp,
  getChatInitials,
  getChatSenderId,
  getInboxPreview,
  normalizeChatAvatarUrl,
} from "./ChatUtils";

type InboxFilter = "all" | "unread";

function displayName(item: ChatInboxItem) {
  return (
    item.profile?.full_name ||
    item.profile?.username ||
    item.conversation.title ||
    "Berries user"
  );
}

function ChatAvatar({ item }: { item: ChatInboxItem }) {
  const name = displayName(item);
  const isGroup =
    item.conversation.type === "group" ||
    item.conversation.type === "community" ||
    (item.memberCount || 0) > 2;
  const avatar = normalizeChatAvatarUrl(item.conversation.avatar_url || item.profile?.avatar_url);

  if (avatar) return <Image source={{ uri: avatar }} style={styles.avatarImage} />;
  if (isGroup) {
    return (
      <View style={styles.avatarFallback}>
        <UsersRound size={22} color="#1d4ed8" />
      </View>
    );
  }

  return (
    <View style={styles.avatarFallback}>
      <Text style={styles.avatarInitials}>{getChatInitials(name)}</Text>
    </View>
  );
}

export default function ChatHomeScreen() {
  const pathname = usePathname();
  const showStandaloneNav =
    pathname.startsWith("/company-stack/chat") || pathname.startsWith("/chat");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [items, setItems] = useState<ChatInboxItem[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const mountedRef = useRef(true);

  const load = useCallback(async (mode: "initial" | "refresh" = "initial") => {
    try {
      if (mode === "initial") setLoading(true);
      else setRefreshing(true);

      const auth = await supabase.auth.getUser();
      const user = auth.data.user;
      if (!user) {
        router.replace("/auth/login" as any);
        return;
      }

      setCurrentUserId(user.id);
      const inbox = await loadChatInbox(user.id);
      if (mountedRef.current) setItems(inbox);
    } catch (error) {
      console.log("CHAT INBOX ERROR", error);
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load("initial");
    }, [load])
  );

  useEffect(() => {
    mountedRef.current = true;
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void load("refresh");
    });

    return () => {
      mountedRef.current = false;
      appStateSubscription.remove();
    };
  }, [load]);

  useEffect(() => {
    if (!currentUserId) return;

    const channel = supabase
      .channel(`berries-chat-inbox-${currentUserId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "messages" },
        () => void load("refresh")
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "conversation_members" },
        () => void load("refresh")
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [currentUserId, load]);

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      if (item.membership.archived_at) return false;
      if (filter === "unread" && item.unreadCount === 0) return false;
      if (!query) return true;

      const haystack = `${displayName(item)} ${getInboxPreview(item.lastMessage)}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [filter, items, search]);

  const unreadTotal = useMemo(
    () => items.reduce((total, item) => total + item.unreadCount, 0),
    [items]
  );

  const openConversation = (conversationId: string) => {
    router.push(`/chat/${conversationId}` as any);
  };

  const renderItem = ({ item }: { item: ChatInboxItem }) => {
    const name = displayName(item);
    const preview = getInboxPreview(item.lastMessage);
    const mine = getChatSenderId(item.lastMessage) === currentUserId;
    const muted = Boolean(
      item.membership.muted_until && new Date(item.membership.muted_until).getTime() > Date.now()
    );

    return (
      <Pressable
        onPress={() => openConversation(item.conversation.id)}
        style={({ pressed }) => [styles.chatRow, pressed && styles.chatRowPressed]}
      >
        <ChatAvatar item={item} />

        <View style={styles.chatBody}>
          <View style={styles.chatTopLine}>
            <View style={styles.nameLine}>
              <Text style={styles.chatName} numberOfLines={1}>
                {name}
              </Text>
              {item.membership.pinned_at ? <Pin size={13} color="#64748b" fill="#64748b" /> : null}
            </View>
            <Text style={[styles.chatTime, item.unreadCount > 0 && styles.chatTimeUnread]}>
              {formatInboxTimestamp(
                item.lastMessage?.created_at ||
                  item.conversation.updated_at ||
                  item.conversation.created_at
              )}
            </Text>
          </View>

          <View style={styles.chatBottomLine}>
            <View style={styles.previewLine}>
              {mine ? <CheckCheck size={15} color={item.lastMessage?.read_at ? "#2563eb" : "#94a3b8"} /> : null}
              <Text
                style={[styles.previewText, item.unreadCount > 0 && styles.previewTextUnread]}
                numberOfLines={1}
              >
                {preview}
              </Text>
            </View>

            <View style={styles.rowMeta}>
              {muted ? <VolumeX size={14} color="#94a3b8" /> : null}
              {item.unreadCount > 0 ? (
                <View style={styles.unreadBadge}>
                  <Text style={styles.unreadBadgeText}>
                    {item.unreadCount > 99 ? "99+" : item.unreadCount}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </Pressable>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color="#1d4ed8" />
          <Text style={styles.loadingText}>Opening chats…</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>BERRIES</Text>
          <Text style={styles.title}>Chats</Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            accessibilityLabel="Open communities"
            onPress={() => router.push("/chat/groups" as any)}
            style={styles.callsButton}
          >
            <UsersRound size={22} color="#1d4ed8" />
          </Pressable>
          <Pressable
            accessibilityLabel="Open call history"
            onPress={() => router.push("/chat/calls" as any)}
            style={styles.callsButton}
          >
            <PhoneCall size={22} color="#1d4ed8" />
          </Pressable>
          <Pressable
            accessibilityLabel="Start a new chat"
            onPress={() => router.push("/contacts" as any)}
            style={styles.newChatButton}
          >
            <MessageCirclePlus size={23} color="#ffffff" />
          </Pressable>
        </View>
      </View>

      <View style={styles.searchShell}>
        <Search size={19} color="#64748b" />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search chats"
          placeholderTextColor="#94a3b8"
          style={styles.searchInput}
        />
      </View>

      <View style={styles.filterRow}>
        <FilterChip selected={filter === "all"} label="All" onPress={() => setFilter("all")} />
        <FilterChip
          selected={filter === "unread"}
          label={unreadTotal ? `Unread ${unreadTotal}` : "Unread"}
          onPress={() => setFilter("unread")}
        />
      </View>

      {visibleItems.length ? (
        <FlatList
          data={visibleItems}
          keyExtractor={(item) => item.conversation.id}
          renderItem={renderItem}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void load("refresh")}
              tintColor="#1d4ed8"
            />
          }
          contentContainerStyle={[
            styles.listContent,
            showStandaloneNav && styles.listContentWithNav,
          ]}
          ItemSeparatorComponent={() => <View style={styles.separator} />}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <View style={styles.emptyState}>
          <View style={styles.emptyIcon}>
            <MessageCirclePlus size={34} color="#1d4ed8" />
          </View>
          <Text style={styles.emptyTitle}>
            {search || filter === "unread" ? "No matching chats" : "Start your first conversation"}
          </Text>
          <Text style={styles.emptyText}>
            {search || filter === "unread"
              ? "Try another name or return to all chats."
              : "Find people from your phone contacts, exact email or phone number, or a Berries QR code."}
          </Text>
          {!search && filter === "all" ? (
            <Pressable
              onPress={() => router.push("/contacts" as any)}
              style={styles.emptyButton}
            >
              <Text style={styles.emptyButtonText}>New chat</Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {showStandaloneNav ? (
        <ChatStandaloneNav
          onCreate={openChatCreateMenu}
        />
      ) : null}
    </SafeAreaView>
  );
}

function ChatStandaloneNav({ onCreate }: { onCreate: () => void }) {
  return (
    <SafeAreaView edges={["bottom"]} style={styles.standaloneNavSafe}>
      <View style={styles.standaloneNav}>
        <StandaloneTab
          icon={<Home size={20} color="#64748b" />}
          label="Home"
          onPress={() => router.replace("/chat/stream" as any)}
        />
        <StandaloneTab
          icon={<MessageCircle size={20} color="#111827" />}
          label="Chats"
          active
          onPress={() => undefined}
        />
        <Pressable accessibilityLabel="Create" onPress={onCreate} style={styles.standaloneCreate}>
          <Plus size={25} color="#111827" />
        </Pressable>
        <StandaloneTab
          icon={<Settings size={20} color="#64748b" />}
          label="Settings"
          onPress={() => router.push("/chat/settings" as any)}
        />
        <StandaloneTab
          icon={<User size={20} color="#64748b" />}
          label="Profile"
          onPress={() => router.push("/chat/profile" as any)}
        />
      </View>
    </SafeAreaView>
  );
}

function StandaloneTab({
  icon,
  label,
  active,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.standaloneTab}>
      {icon}
      <Text style={[styles.standaloneTabText, active && styles.standaloneTabTextActive]}>
        {label}
      </Text>
    </Pressable>
  );
}

function FilterChip({
  selected,
  label,
  onPress,
}: {
  selected: boolean;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.filterChip, selected && styles.filterChipSelected]}>
      <Text style={[styles.filterChipText, selected && styles.filterChipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#ffffff" },
  loadingBox: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: { color: "#64748b", fontSize: 14, fontWeight: "700" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 14,
  },
  eyebrow: { color: "#1d4ed8", fontSize: 10, fontWeight: "900", letterSpacing: 1.7 },
  title: { color: "#0f172a", fontSize: 32, lineHeight: 38, fontWeight: "900" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 9 },
  callsButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#eff6ff",
  },
  newChatButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1d4ed8",
  },
  searchShell: {
    height: 46,
    marginHorizontal: 18,
    borderRadius: 15,
    backgroundColor: "#f1f5f9",
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 13,
    gap: 9,
  },
  searchInput: { flex: 1, color: "#0f172a", fontSize: 15, fontWeight: "600" },
  filterRow: { flexDirection: "row", gap: 8, paddingHorizontal: 18, paddingVertical: 13 },
  filterChip: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#f1f5f9",
  },
  filterChipSelected: { backgroundColor: "#dbeafe" },
  filterChipText: { color: "#64748b", fontSize: 13, fontWeight: "800" },
  filterChipTextSelected: { color: "#1d4ed8" },
  listContent: { paddingBottom: 24 },
  listContentWithNav: { paddingBottom: 96 },
  chatRow: {
    minHeight: 82,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  chatRowPressed: { backgroundColor: "#f8fafc" },
  avatarImage: { width: 56, height: 56, borderRadius: 28, backgroundColor: "#e2e8f0" },
  avatarFallback: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#dbeafe",
  },
  avatarInitials: { color: "#1d4ed8", fontSize: 18, fontWeight: "900" },
  chatBody: { flex: 1, marginLeft: 12, gap: 5 },
  chatTopLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  nameLine: { flex: 1, flexDirection: "row", alignItems: "center", gap: 5 },
  chatName: { flexShrink: 1, color: "#0f172a", fontSize: 16, fontWeight: "900" },
  chatTime: { color: "#94a3b8", fontSize: 11, fontWeight: "700" },
  chatTimeUnread: { color: "#1d4ed8" },
  chatBottomLine: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  previewLine: { flex: 1, flexDirection: "row", alignItems: "center", gap: 4 },
  previewText: { flex: 1, color: "#64748b", fontSize: 13, fontWeight: "600" },
  previewTextUnread: { color: "#334155", fontWeight: "800" },
  rowMeta: { flexDirection: "row", alignItems: "center", gap: 6 },
  unreadBadge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1d4ed8",
  },
  unreadBadgeText: { color: "#ffffff", fontSize: 10, fontWeight: "900" },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: "#e2e8f0", marginLeft: 86 },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 38, paddingBottom: 80 },
  emptyIcon: {
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  emptyTitle: { color: "#0f172a", fontSize: 20, fontWeight: "900", textAlign: "center" },
  emptyText: { color: "#64748b", fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 8 },
  emptyButton: { marginTop: 20, borderRadius: 999, backgroundColor: "#1d4ed8", paddingHorizontal: 22, paddingVertical: 12 },
  emptyButtonText: { color: "#ffffff", fontSize: 14, fontWeight: "900" },
  standaloneNavSafe: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#e5e7eb",
    backgroundColor: "#ffffff",
  },
  standaloneNav: {
    height: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    paddingHorizontal: 8,
  },
  standaloneTab: {
    minWidth: 54,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  standaloneTabText: { color: "#94a3b8", fontSize: 8, fontWeight: "800" },
  standaloneTabTextActive: { color: "#111827" },
  standaloneCreate: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    borderColor: "#111827",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
  },
});
