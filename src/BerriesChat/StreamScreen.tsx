import {
  ArrowLeft,
  Plus,
  Radio,
  RefreshCw,
  UserRound,
} from "lucide-react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
  ViewToken,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../lib/supabase";
import {
  blockStreamUser,
  deleteStreamPost,
  loadStreamFeed,
  loadStreamPost,
  markStreamNotInterested,
  recordStreamShare,
  reportStreamPost,
  toggleStreamFollow,
  toggleStreamLike,
  toggleStreamSave,
} from "./StreamEngine";
import StreamPostCard from "./StreamPostCard";
import { openChatCreateMenu, safeChatBack } from "./ChatNavigation";
import type { StreamFeedMode, StreamPost } from "./StreamTypes";

const PAGE_SIZE = 12;

class StreamCardBoundary extends React.Component<
  { children: React.ReactNode; height: number },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { console.log("STREAM CARD RENDER ERROR", error); }
  render() {
    if (this.state.failed) {
      return (
        <View style={{ height: this.props.height, alignItems: "center", justifyContent: "center", backgroundColor: "#111111", paddingHorizontal: 28 }}>
          <Text style={{ color: "#fff", fontSize: 18, fontWeight: "900" }}>This post could not be displayed</Text>
          <Text style={{ color: "#a1a1aa", fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 7 }}>Refresh Stream or open another post.</Text>
        </View>
      );
    }
    return this.props.children;
  }
}


export default function StreamScreen() {
  const params = useLocalSearchParams<{ postId?: string }>();
  const [currentUserId, setCurrentUserId] = useState("");
  const [mode, setMode] = useState<StreamFeedMode>("for_you");
  const [posts, setPosts] = useState<StreamPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [activePostId, setActivePostId] = useState("");
  const [feedHeight, setFeedHeight] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const offsetRef = useRef(0);
  const hasMoreRef = useRef(true);
  const loadingMoreRef = useRef(false);
  const listRef = useRef<FlatList<StreamPost>>(null);

  const replacePost = useCallback(
    (postId: string, update: (post: StreamPost) => StreamPost) => {
      setPosts((current) => current.map((post) => (post.id === postId ? update(post) : post)));
    },
    []
  );

  const load = useCallback(
    async (kind: "initial" | "refresh" | "more" = "initial") => {
      if (kind === "more" && (!hasMoreRef.current || loadingMoreRef.current || !currentUserId)) return;
      try {
        if (kind === "initial") setLoading(true);
        if (kind === "refresh") setRefreshing(true);
        if (kind === "more") {
          setLoadingMore(true);
          loadingMoreRef.current = true;
        }

        let userId = currentUserId;
        if (!userId) {
          const auth = await supabase.auth.getUser();
          userId = auth.data.user?.id || "";
          if (!userId) {
            router.replace("/auth/login" as any);
            return;
          }
          setCurrentUserId(userId);
        }

        const offset = kind === "more" ? offsetRef.current : 0;
        const next = await loadStreamFeed(userId, mode, offset, PAGE_SIZE);

        if (kind === "more") {
          setPosts((current) => {
            const existing = new Set(current.map((post) => post.id));
            return [...current, ...next.filter((post) => !existing.has(post.id))];
          });
          offsetRef.current += PAGE_SIZE;
        } else {
          setPosts(next);
          offsetRef.current = PAGE_SIZE;
          setActivePostId(next[0]?.id || "");
        }
        const moreAvailable = next.length === PAGE_SIZE;
        setHasMore(moreAvailable);
        hasMoreRef.current = moreAvailable;
      } catch (error: any) {
        Alert.alert("Stream", error?.message || "Could not load the Berries Stream.");
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
        loadingMoreRef.current = false;
      }
    },
    [currentUserId, mode]
  );

  useFocusEffect(
    useCallback(() => {
      void load("initial");
    }, [load])
  );

  useEffect(() => {
    if (!currentUserId) return;
    const channel = supabase
      .channel(`berries-stream-${currentUserId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "berries_stream_posts" },
        () => void load("refresh")
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "berries_stream_posts" },
        () => void load("refresh")
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [currentUserId, load]);

  useEffect(() => {
    const requestedPostId = String(params.postId || "");
    if (!requestedPostId || !currentUserId) return;
    let active = true;
    void loadStreamPost(requestedPostId, currentUserId)
      .then((requested) => {
        if (!active || !requested) return;
        setPosts((current) => [requested, ...current.filter((post) => post.id !== requested.id)]);
        setActivePostId(requested.id);
      })
      .catch((error) => console.log("STREAM REQUESTED POST", error));
    return () => { active = false; };
  }, [currentUserId, params.postId]);

  const viewabilityConfig = useMemo(
    () => ({ itemVisiblePercentThreshold: 75, minimumViewTime: 120 }),
    []
  );
  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: Array<ViewToken<StreamPost>> }) => {
      const next = viewableItems.find((item) => item.isViewable)?.item;
      if (next) setActivePostId(next.id);
    }
  ).current;

  const toggleLike = async (post: StreamPost) => {
    const previous = post.viewer_has_liked;
    replacePost(post.id, (current) => ({
      ...current,
      viewer_has_liked: !previous,
      likes_count: Math.max(0, current.likes_count + (previous ? -1 : 1)),
    }));
    try {
      const liked = await toggleStreamLike(post.id, currentUserId);
      replacePost(post.id, (current) => ({ ...current, viewer_has_liked: liked }));
    } catch (error: any) {
      replacePost(post.id, () => post);
      Alert.alert("Like", error?.message || "Could not update this like.");
    }
  };

  const toggleSave = async (post: StreamPost) => {
    const previous = post.viewer_has_saved;
    replacePost(post.id, (current) => ({
      ...current,
      viewer_has_saved: !previous,
      saves_count: Math.max(0, current.saves_count + (previous ? -1 : 1)),
    }));
    try {
      const saved = await toggleStreamSave(post.id, currentUserId);
      replacePost(post.id, (current) => ({ ...current, viewer_has_saved: saved }));
    } catch (error: any) {
      replacePost(post.id, () => post);
      Alert.alert("Save", error?.message || "Could not save this post.");
    }
  };

  const toggleFollow = async (post: StreamPost) => {
    if (post.user_id === currentUserId) return;
    const previous = post.viewer_is_following;
    setPosts((current) =>
      current.map((item) =>
        item.user_id === post.user_id
          ? { ...item, viewer_is_following: !previous }
          : item
      )
    );
    try {
      const following = await toggleStreamFollow(post.user_id, currentUserId);
      setPosts((current) =>
        current.map((item) =>
          item.user_id === post.user_id
            ? { ...item, viewer_is_following: following }
            : item
        )
      );
    } catch (error: any) {
      setPosts((current) =>
        current.map((item) =>
          item.user_id === post.user_id
            ? { ...item, viewer_is_following: previous }
            : item
        )
      );
      Alert.alert("Follow", error?.message || "Could not update this follow.");
    }
  };

  const sharePost = async (post: StreamPost) => {
    try {
      const link = `berries://chat/stream?postId=${post.id}`;
      const result = await Share.share({
        message: `${post.caption || "Watch this on Berries"}\n${link}`,
        url: link,
      });
      if (result.action === Share.sharedAction) {
        await recordStreamShare(post.id, currentUserId);
        replacePost(post.id, (current) => ({
          ...current,
          shares_count: current.shares_count + 1,
        }));
      }
    } catch (error: any) {
      Alert.alert("Share", error?.message || "Could not share this post.");
    }
  };

  const showMore = (post: StreamPost) => {
    if (post.user_id === currentUserId) {
      Alert.alert("Your post", "Choose an action.", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete post",
          style: "destructive",
          onPress: () => {
            Alert.alert("Delete post?", "This removes the post from Stream.", [
              { text: "Keep", style: "cancel" },
              {
                text: "Delete",
                style: "destructive",
                onPress: async () => {
                  try {
                    await deleteStreamPost(post.id, currentUserId);
                    setPosts((current) => current.filter((item) => item.id !== post.id));
                  } catch (error: any) {
                    Alert.alert("Delete", error?.message || "Could not delete this post.");
                  }
                },
              },
            ]);
          },
        },
      ]);
      return;
    }

    Alert.alert("Post options", "Help shape what appears in your Stream.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Not interested",
        onPress: async () => {
          try {
            await markStreamNotInterested(post.id, currentUserId);
            setPosts((current) => current.filter((item) => item.id !== post.id));
          } catch (error: any) {
            Alert.alert("Stream", error?.message || "Could not hide this post.");
          }
        },
      },
      {
        text: "Report",
        onPress: () => {
          Alert.alert("Report post", "Why are you reporting it?", [
            { text: "Cancel", style: "cancel" },
            { text: "Spam", onPress: () => void submitReport(post, "spam") },
            { text: "Harassment", onPress: () => void submitReport(post, "harassment") },
            { text: "Unsafe content", onPress: () => void submitReport(post, "unsafe_content") },
          ]);
        },
      },
      {
        text: "Block creator",
        style: "destructive",
        onPress: async () => {
          try {
            await blockStreamUser(post.user_id, currentUserId);
            setPosts((current) => current.filter((item) => item.user_id !== post.user_id));
          } catch (error: any) {
            Alert.alert("Block", error?.message || "Could not block this creator.");
          }
        },
      },
    ]);
  };

  const submitReport = async (post: StreamPost, reason: string) => {
    try {
      await reportStreamPost(post.id, currentUserId, reason);
      await markStreamNotInterested(post.id, currentUserId);
      setPosts((current) => current.filter((item) => item.id !== post.id));
      Alert.alert("Report received", "Thank you. The post has been hidden while it is reviewed.");
    } catch (error: any) {
      Alert.alert("Report", error?.message || "Could not submit this report.");
    }
  };

  const changeMode = (next: StreamFeedMode) => {
    if (mode === next) return;
    setMode(next);
    setPosts([]);
    setActivePostId("");
    setHasMore(true);
    hasMoreRef.current = true;
    offsetRef.current = 0;
  };


  if (loading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color="#fff" />
        <Text style={styles.loadingText}>Opening Berries Stream…</Text>
      </View>
    );
  }

  return (
    <View
      style={styles.screen}
      onLayout={(event) => setFeedHeight(event.nativeEvent.layout.height)}
    >
      {feedHeight > 0 && posts.length ? (
        <FlatList
          ref={listRef}
          data={posts}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <StreamCardBoundary height={feedHeight}>
            <StreamPostCard
              post={item}
              active={activePostId === item.id}
              height={feedHeight}
              currentUserId={currentUserId}
              onOpenComments={() =>
                router.push({ pathname: "/chat/stream-comments/[postId]" as any, params: { postId: item.id } })
              }
              onShare={() => void sharePost(item)}
              onProfile={() =>
                router.push({ pathname: "/chat/stream-profile/[userId]" as any, params: { userId: item.user_id } })
              }
              onToggleLike={() => void toggleLike(item)}
              onToggleSave={() => void toggleSave(item)}
              onToggleFollow={() => void toggleFollow(item)}
              onMore={() => showMore(item)}
            />
            </StreamCardBoundary>
          )}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          snapToInterval={feedHeight}
          decelerationRate="fast"
          disableIntervalMomentum
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          onEndReached={() => void load("more")}
          onEndReachedThreshold={0.7}
          refreshing={refreshing}
          onRefresh={() => void load("refresh")}
          ListFooterComponent={
            loadingMore ? (
              <View style={[styles.moreLoader, { height: feedHeight }]}>
                <ActivityIndicator color="#fff" />
              </View>
            ) : null
          }
          onScrollToIndexFailed={() => undefined}
        />
      ) : (
        <View style={styles.emptyState}>
          <RefreshCw size={42} color="#fff" />
          <Text style={styles.emptyTitle}>
            {mode === "following" ? "Follow creators to fill this feed" : "No Stream posts yet"}
          </Text>
          <Text style={styles.emptyText}>
            {mode === "following"
              ? "Switch to For You or follow people from their profiles."
              : "Be the first person to share a photo or video."}
          </Text>
          <Pressable onPress={openChatCreateMenu} style={styles.emptyButton}>
            <Plus size={19} color="#050505" />
            <Text style={styles.emptyButtonText}>Create post</Text>
          </Pressable>
        </View>
      )}

      <SafeAreaView pointerEvents="box-none" style={styles.topOverlay} edges={["top", "left", "right"]}>
        <View style={styles.header}>
          <Pressable
            accessibilityLabel="Back to chats"
            onPress={() => safeChatBack("/(tabs)/chat")}
            style={styles.headerButton}
          >
            <ArrowLeft size={24} color="#fff" />
          </Pressable>

          <View style={styles.modeTabs}>
            <Pressable onPress={() => changeMode("following")} style={styles.modeButton}>
              <Text style={[styles.modeText, mode === "following" && styles.modeTextActive]}>Following</Text>
              {mode === "following" ? <View style={styles.modeUnderline} /> : null}
            </Pressable>
            <Pressable onPress={() => changeMode("for_you")} style={styles.modeButton}>
              <Text style={[styles.modeText, mode === "for_you" && styles.modeTextActive]}>For You</Text>
              {mode === "for_you" ? <View style={styles.modeUnderline} /> : null}
            </Pressable>
          </View>

          <View style={styles.headerActions}>
            <Pressable accessibilityLabel="Open Berries Live" onPress={() => router.push("/chat/live" as any)} style={styles.liveHeaderButton}>
              <Radio size={18} color="#fff" />
              <Text style={styles.liveHeaderText}>Live</Text>
            </Pressable>
            <Pressable accessibilityLabel="Open my Stream profile" onPress={() => router.push({ pathname: "/chat/stream-profile/[userId]" as any, params: { userId: currentUserId } })} style={styles.headerButton}>
              <UserRound size={22} color="#fff" />
            </Pressable>
          </View>
        </View>
      </SafeAreaView>

      <SafeAreaView pointerEvents="box-none" style={styles.createOverlay} edges={["bottom"]}>
        <Pressable onPress={openChatCreateMenu} style={styles.createButton}>
          <Plus size={25} color="#050505" strokeWidth={3} />
        </Pressable>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#050505" },
  loadingScreen: { flex: 1, backgroundColor: "#050505", alignItems: "center", justifyContent: "center", gap: 12 },
  loadingText: { color: "rgba(255,255,255,0.78)", fontWeight: "800" },
  moreLoader: { alignItems: "center", justifyContent: "center", backgroundColor: "#050505" },
  emptyState: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 40, backgroundColor: "#050505" },
  emptyTitle: { color: "#fff", fontSize: 22, fontWeight: "900", textAlign: "center", marginTop: 18 },
  emptyText: { color: "rgba(255,255,255,0.66)", fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 8 },
  emptyButton: { marginTop: 22, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fff", borderRadius: 999, paddingHorizontal: 18, paddingVertical: 12 },
  emptyButtonText: { color: "#050505", fontWeight: "900" },
  topOverlay: { position: "absolute", left: 0, right: 0, top: 0 },
  header: { height: 62, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12 },
  headerButton: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.25)" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 6 },
  liveHeaderButton: { height: 40, flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 20, paddingHorizontal: 10, backgroundColor: "rgba(225,29,72,0.9)" },
  liveHeaderText: { color: "#fff", fontSize: 11, fontWeight: "900" },
  modeTabs: { flexDirection: "row", alignItems: "center", gap: 22 },
  modeButton: { minWidth: 72, alignItems: "center", paddingTop: 10, paddingBottom: 8 },
  modeText: { color: "rgba(255,255,255,0.62)", fontSize: 15, fontWeight: "800" },
  modeTextActive: { color: "#fff" },
  modeUnderline: { width: 24, height: 3, borderRadius: 2, backgroundColor: "#fff", marginTop: 6 },
  createOverlay: { position: "absolute", left: 0, right: 0, bottom: 4, alignItems: "center" },
  createButton: { width: 50, height: 42, borderRadius: 12, backgroundColor: "#fff", alignItems: "center", justifyContent: "center", borderLeftWidth: 5, borderLeftColor: "#25f4ee", borderRightWidth: 5, borderRightColor: "#fe2c55" },
});
