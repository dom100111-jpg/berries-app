import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../../src/lib/supabase";

type ConversationMembershipRow = {
  membership_id: string;
  conversation_id: string;
  company_id: string;
  user_id: string;
  can_manage?: boolean | null;
  can_post?: boolean | null;
  is_active?: boolean | null;
  conversation_type:
    | "company_announcement"
    | "company_group"
    | "unit_group"
    | "team_group"
    | "direct_message"
    | "reporting_thread"
    | "workflow_thread";
  title?: string | null;
  description?: string | null;
  updated_at?: string | null;
  created_at?: string | null;
};

type TVSettingsRow = {
  id: string;
  company_id: string;
  conversation_id: string;
  is_enabled: boolean;
  loop_mode: "loop_all" | "play_once";
  play_order: "sequential" | "random";
  text_duration_seconds: number;
  image_duration_seconds: number;
  video_mode: "play_full" | "limit_time";
  video_limit_seconds: number | null;
  mute_videos: boolean;
  is_paused: boolean;
  updated_at?: string | null;
};

type PlaylistRow = {
  tv_item_id: string;
  company_id: string;
  conversation_id: string;
  message_id: string;
  is_active: boolean;
  is_deleted: boolean;
  sort_order: number;
  display_title?: string | null;
  display_body?: string | null;
  show_on_notice_board: boolean;
  duration_override_seconds?: number | null;
  play_mode_override?: "text" | "image" | "video" | null;
  tv_item_created_at?: string | null;
  tv_item_updated_at?: string | null;

  message_body?: string | null;
  message_kind?: string | null;
  sender_user_id?: string | null;
  message_created_at?: string | null;

  conversation_title?: string | null;
  conversation_description?: string | null;

  attachment_id?: string | null;
  attachment_kind?: string | null;
  file_name?: string | null;
  mime_type?: string | null;
  storage_bucket?: string | null;
  storage_path?: string | null;
  public_url?: string | null;

  is_enabled?: boolean | null;
  is_paused?: boolean | null;
  loop_mode?: "loop_all" | "play_once" | null;
  play_order?: "sequential" | "random" | null;
  text_duration_seconds?: number | null;
  image_duration_seconds?: number | null;
  video_mode?: "play_full" | "limit_time" | null;
  video_limit_seconds?: number | null;
  mute_videos?: boolean | null;
};

function formatDateShort(value?: string | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString([], {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function normalizePositiveInt(value: string, fallback: number) {
  const n = Number(String(value || "").trim());
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.round(n);
}

function inferMediaType(row: PlaylistRow): "video" | "image" | "text" {
  const kind = String(row.message_kind || row.attachment_kind || "").trim().toLowerCase();
  const mime = String(row.mime_type || "").trim().toLowerCase();

  if (row.play_mode_override === "video") return "video";
  if (row.play_mode_override === "image") return "image";
  if (row.play_mode_override === "text") return "text";

  if (kind === "video" || mime.startsWith("video/")) return "video";
  if (
    kind === "image" ||
    kind === "photo" ||
    mime.startsWith("image/")
  ) {
    return "image";
  }

  return "text";
}

export default function TVManageScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingItems, setSavingItems] = useState(false);
  // FIX 1: added deletingId so we can show loading state per item during DB delete
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [errorText, setErrorText] = useState("");
  const [manageableChannels, setManageableChannels] = useState<ConversationMembershipRow[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState("");
  const [selectedCompanyId, setSelectedCompanyId] = useState("");

  const [settingsId, setSettingsId] = useState<string>("");
  const [isEnabled, setIsEnabled] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [loopMode, setLoopMode] = useState<"loop_all" | "play_once">("loop_all");
  const [playOrder, setPlayOrder] = useState<"sequential" | "random">("sequential");
  const [textDuration, setTextDuration] = useState("6");
  const [imageDuration, setImageDuration] = useState("6");
  const [videoMode, setVideoMode] = useState<"play_full" | "limit_time">("play_full");
  const [videoLimit, setVideoLimit] = useState("");

  const [muteVideos, setMuteVideos] = useState(false);
  const [items, setItems] = useState<PlaylistRow[]>([]);

  const selectedChannel = useMemo(() => {
    return manageableChannels.find(
      (item) => item.conversation_id === selectedConversationId
    );
  }, [manageableChannels, selectedConversationId]);

  const loadManageableChannels = useCallback(async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) throw authError;

    const user = authData.user;
    if (!user) {
      router.replace("/auth/login");
      // FIX 2: always return a safe object so loadData destructure never crashes
      return {
        companyId: "",
        conversationId: "",
        channels: [] as ConversationMembershipRow[],
      };
    }

    const { data, error } = await supabase
      .from("work_conversation_current_memberships")
      .select("*")
      .eq("user_id", user.id)
      .eq("conversation_type", "company_announcement")
      .eq("is_active", true)
      .eq("can_manage", true)
      .order("updated_at", { ascending: false });

    if (error) throw error;

    const rows = (data as ConversationMembershipRow[]) || [];
    setManageableChannels(rows);

    const companyId = rows[0]?.company_id || "";
    const conversationId = rows[0]?.conversation_id || "";

    if (!selectedConversationId && conversationId) {
      setSelectedConversationId(conversationId);
      setSelectedCompanyId(companyId);
    }

    return {
      companyId,
      conversationId,
      channels: rows,
    };
  }, [selectedConversationId]);

  const loadChannelData = useCallback(
    async (conversationId: string, companyId: string) => {
      if (!conversationId || !companyId) {
        setSettingsId("");
        setItems([]);
        return;
      }

      const { data: settingsRow, error: settingsError } = await supabase
        .from("work_announcement_tv_settings")
        .select("*")
        .eq("company_id", companyId)
        .eq("conversation_id", conversationId)
        .maybeSingle();

      if (settingsError) throw settingsError;

      if (settingsRow) {
        const s = settingsRow as TVSettingsRow;
        setSettingsId(s.id);
        setIsEnabled(!!s.is_enabled);
        setIsPaused(!!s.is_paused);
        setLoopMode(s.loop_mode || "loop_all");
        setPlayOrder(s.play_order || "sequential");
        setTextDuration(String(s.text_duration_seconds ?? 6));
        setImageDuration(String(s.image_duration_seconds ?? 6));
        setVideoMode(s.video_mode || "play_full");
        setVideoLimit(s.video_limit_seconds ? String(s.video_limit_seconds) : "");
        setMuteVideos(!!s.mute_videos);
      } else {
        setSettingsId("");
        setIsEnabled(true);
        setIsPaused(false);
        setLoopMode("loop_all");
        setPlayOrder("sequential");
        setTextDuration("6");
        setImageDuration("6");
        setVideoMode("play_full");
        setVideoLimit("");
        setMuteVideos(false);
      }

      const { data: playlistRows, error: playlistError } = await supabase
        .from("work_announcement_tv_playlist")
        .select("*")
        .eq("company_id", companyId)
        .eq("conversation_id", conversationId)
        .eq("is_deleted", false)
        .order("sort_order", { ascending: true })
        .order("message_created_at", { ascending: true });

      if (playlistError) throw playlistError;

      setItems((playlistRows as PlaylistRow[]) || []);
    },
    []
  );

  const loadData = useCallback(async () => {
    try {
      setErrorText("");

      // FIX 2: null-safe destructure — loadManageableChannels always returns an object now
      const result = await loadManageableChannels();
      const {
        companyId = "",
        conversationId = "",
        channels = [],
      } = result ?? {};

      const effectiveConversationId = selectedConversationId || conversationId;
      const effectiveCompanyId = selectedCompanyId || companyId || channels[0]?.company_id || "";

      if (!effectiveConversationId || !effectiveCompanyId) {
        setErrorText("No managed company announcement channel found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (!selectedConversationId) setSelectedConversationId(effectiveConversationId);
      if (!selectedCompanyId) setSelectedCompanyId(effectiveCompanyId);

      await loadChannelData(effectiveConversationId, effectiveCompanyId);
    } catch (error: any) {
      console.error("tv manage load error:", error);
      setErrorText(error?.message || "Failed to load TV manage.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    loadManageableChannels,
    loadChannelData,
    selectedConversationId,
    selectedCompanyId,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadData();
  }, [loadData]);

  const onSelectChannel = useCallback(
    async (row: ConversationMembershipRow) => {
      try {
        setSelectedConversationId(row.conversation_id);
        setSelectedCompanyId(row.company_id);
        setLoading(true);
        await loadChannelData(row.conversation_id, row.company_id);
      } catch (error: any) {
        console.error("tv manage select channel error:", error);
        Alert.alert("Load failed", error?.message || "Could not load selected channel.");
      } finally {
        setLoading(false);
      }
    },
    [loadChannelData]
  );

  const moveItem = useCallback((index: number, direction: "up" | "down") => {
    setItems((prev) => {
      const next = [...prev];
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= next.length) return prev;

      const current = next[index];
      next[index] = next[targetIndex];
      next[targetIndex] = current;

      return next.map((item, idx) => ({
        ...item,
        sort_order: (idx + 1) * 10,
      }));
    });
  }, []);

  const toggleItemActive = useCallback((tvItemId: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.tv_item_id === tvItemId
          ? { ...item, is_active: !item.is_active }
          : item
      )
    );
  }, []);

  const toggleItemNoticeBoard = useCallback((tvItemId: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.tv_item_id === tvItemId
          ? { ...item, show_on_notice_board: !item.show_on_notice_board }
          : item
      )
    );
  }, []);

  const setItemDuration = useCallback((tvItemId: string, value: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.tv_item_id === tvItemId
          ? {
              ...item,
              duration_override_seconds:
                String(value).trim() === ""
                  ? null
                  : normalizePositiveInt(value, 6),
            }
          : item
      )
    );
  }, []);

  // FIX 3: deleteItem now immediately persists is_deleted:true to the database.
  // Previously it only removed from local state — so after any refresh the item
  // came back because the DB record was never touched.
  const deleteItem = useCallback(
    (tvItemId: string) => {
      Alert.alert(
        "Delete from TV",
        "This will permanently remove this post from the TV playlist. Continue?",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: async () => {
              try {
                setDeletingId(tvItemId);

                const { error } = await supabase
                  .from("work_announcement_tv_items")
                  .update({
                    is_deleted: true,
                    is_active: false,
                    updated_at: new Date().toISOString(),
                  })
                  .eq("id", tvItemId);

                if (error) throw error;

                // Only remove from local state AFTER the DB confirms the delete
                setItems((prev) =>
                  prev.filter((item) => item.tv_item_id !== tvItemId)
                );
              } catch (error: any) {
                console.error("tv manage delete item error:", error);
                Alert.alert(
                  "Delete failed",
                  error?.message || "Could not delete this item. Please try again."
                );
              } finally {
                setDeletingId(null);
              }
            },
          },
        ]
      );
    },
    []
  );

  const saveSettings = useCallback(async () => {
    try {
      if (!selectedConversationId || !selectedCompanyId) {
        Alert.alert("Missing channel", "No company announcement channel selected.");
        return;
      }

      setSavingSettings(true);

      const payload = {
        company_id: selectedCompanyId,
        conversation_id: selectedConversationId,
        is_enabled: isEnabled,
        is_paused: isPaused,
        loop_mode: loopMode,
        play_order: playOrder,
        text_duration_seconds: normalizePositiveInt(textDuration, 6),
        image_duration_seconds: normalizePositiveInt(imageDuration, 6),
        video_mode: videoMode,
        video_limit_seconds:
          videoMode === "limit_time"
            ? normalizePositiveInt(videoLimit, 8)
            : null,
        mute_videos: muteVideos,
      };

      const { data, error } = await supabase
        .from("work_announcement_tv_settings")
        .upsert(payload, {
          onConflict: "company_id,conversation_id",
        })
        .select("*")
        .single();

      if (error) throw error;

      setSettingsId((data as TVSettingsRow)?.id || "");
      Alert.alert("Saved", "TV settings updated.");
    } catch (error: any) {
      console.error("tv manage save settings error:", error);
      Alert.alert("Save failed", error?.message || "Could not save TV settings.");
    } finally {
      setSavingSettings(false);
    }
  }, [
    selectedConversationId,
    selectedCompanyId,
    isEnabled,
    isPaused,
    loopMode,
    playOrder,
    textDuration,
    imageDuration,
    videoMode,
    videoLimit,
    muteVideos,
  ]);

  // FIX 4: savePlaylist no longer tries to handle deletes here.
  // Deletes are now handled immediately inside deleteItem() above.
  // This function only needs to update the remaining items (sort_order,
  // is_active, show_on_notice_board, duration_override_seconds).
  const savePlaylist = useCallback(async () => {
    try {
      if (!selectedConversationId || !selectedCompanyId) {
        Alert.alert("Missing channel", "No company announcement channel selected.");
        return;
      }

      setSavingItems(true);

      for (const item of items) {
        const { error } = await supabase
          .from("work_announcement_tv_items")
          .update({
            is_active: item.is_active,
            sort_order: item.sort_order,
            show_on_notice_board: item.show_on_notice_board,
            duration_override_seconds: item.duration_override_seconds ?? null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", item.tv_item_id);

        if (error) throw error;
      }

      Alert.alert("Saved", "TV playlist updated.");
      await loadChannelData(selectedConversationId, selectedCompanyId);
    } catch (error: any) {
      console.error("tv manage save playlist error:", error);
      Alert.alert("Save failed", error?.message || "Could not save TV playlist.");
    } finally {
      setSavingItems(false);
    }
  }, [items, loadChannelData, selectedCompanyId, selectedConversationId]);

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerBox}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading TV manage...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>COMMUNICATION</Text>
          <Text style={styles.heroTitle}>Company Announcement TV Manage</Text>
          <Text style={styles.heroSub}>
            Control the company announcement billboard, playlist, loop, order, speed, and visibility.
          </Text>
        </View>

        {!!errorText ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Company Announcement Channel</Text>

          {manageableChannels.length === 0 ? (
            <Text style={styles.emptyText}>No managed company announcement channel found.</Text>
          ) : (
            manageableChannels.map((row) => {
              const active = row.conversation_id === selectedConversationId;
              return (
                <Pressable
                  key={row.membership_id}
                  onPress={() => onSelectChannel(row)}
                  style={[styles.channelRow, active && styles.channelRowActive]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.channelTitle, active && styles.channelTitleActive]}>
                      {row.title?.trim() || "Company Announcement"}
                    </Text>
                    <Text style={styles.channelSub}>
                      {row.description?.trim() || "Billboard channel"}
                    </Text>
                  </View>

                  <View style={[styles.radio, active && styles.radioActive]} />
                </Pressable>
              );
            })
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>TV Controls</Text>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>TV Enabled</Text>
              <Text style={styles.switchSub}>Show or hide the whole billboard.</Text>
            </View>
            <Switch value={isEnabled} onValueChange={setIsEnabled} />
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Pause TV</Text>
              <Text style={styles.switchSub}>Freeze billboard without deleting posts.</Text>
            </View>
            <Switch value={isPaused} onValueChange={setIsPaused} />
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.switchTitle}>Mute Videos</Text>
              <Text style={styles.switchSub}>Play videos silently on the billboard.</Text>
            </View>
            <Switch value={muteVideos} onValueChange={setMuteVideos} />
          </View>

          <Text style={styles.label}>Loop Mode</Text>
          <View style={styles.segmentRow}>
            <Pressable
              onPress={() => setLoopMode("loop_all")}
              style={[styles.segmentButton, loopMode === "loop_all" && styles.segmentButtonActive]}
            >
              <Text
                style={[
                  styles.segmentText,
                  loopMode === "loop_all" && styles.segmentTextActive,
                ]}
              >
                Keep Running
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setLoopMode("play_once")}
              style={[styles.segmentButton, loopMode === "play_once" && styles.segmentButtonActive]}
            >
              <Text
                style={[
                  styles.segmentText,
                  loopMode === "play_once" && styles.segmentTextActive,
                ]}
              >
                Play Once
              </Text>
            </Pressable>
          </View>

          <Text style={styles.label}>Play Order</Text>
          <View style={styles.segmentRow}>
            <Pressable
              onPress={() => setPlayOrder("sequential")}
              style={[
                styles.segmentButton,
                playOrder === "sequential" && styles.segmentButtonActive,
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  playOrder === "sequential" && styles.segmentTextActive,
                ]}
              >
                Sequential
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setPlayOrder("random")}
              style={[styles.segmentButton, playOrder === "random" && styles.segmentButtonActive]}
            >
              <Text
                style={[
                  styles.segmentText,
                  playOrder === "random" && styles.segmentTextActive,
                ]}
              >
                Random
              </Text>
            </Pressable>
          </View>

          <Text style={styles.label}>Text Duration (seconds)</Text>
          <TextInput
            value={textDuration}
            onChangeText={setTextDuration}
            keyboardType="number-pad"
            style={styles.input}
            placeholder="6"
            placeholderTextColor="#94a3b8"
          />

          <Text style={styles.label}>Image Duration (seconds)</Text>
          <TextInput
            value={imageDuration}
            onChangeText={setImageDuration}
            keyboardType="number-pad"
            style={styles.input}
            placeholder="6"
            placeholderTextColor="#94a3b8"
          />

          <Text style={styles.label}>Video Mode</Text>
          <View style={styles.segmentRow}>
            <Pressable
              onPress={() => setVideoMode("play_full")}
              style={[
                styles.segmentButton,
                videoMode === "play_full" && styles.segmentButtonActive,
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  videoMode === "play_full" && styles.segmentTextActive,
                ]}
              >
                Play Full
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setVideoMode("limit_time")}
              style={[
                styles.segmentButton,
                videoMode === "limit_time" && styles.segmentButtonActive,
              ]}
            >
              <Text
                style={[
                  styles.segmentText,
                  videoMode === "limit_time" && styles.segmentTextActive,
                ]}
              >
                Limit Time
              </Text>
            </Pressable>
          </View>

          {videoMode === "limit_time" ? (
            <>
              <Text style={styles.label}>Video Limit (seconds)</Text>
              <TextInput
                value={videoLimit}
                onChangeText={setVideoLimit}
                keyboardType="number-pad"
                style={styles.input}
                placeholder="8"
                placeholderTextColor="#94a3b8"
              />
            </>
          ) : null}

          <Pressable
            onPress={saveSettings}
            disabled={savingSettings || !selectedConversationId}
            style={[styles.primaryButton, savingSettings && styles.buttonDisabled]}
          >
            {savingSettings ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.primaryButtonText}>Save TV Controls</Text>
            )}
          </Pressable>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Playlist Items</Text>

            <Pressable
              onPress={() =>
                router.push("/company-stack/communication/company-announcements/tv-create")
              }
              style={styles.smallDarkButton}
            >
              <Text style={styles.smallDarkButtonText}>+ Add / Create</Text>
            </Pressable>
          </View>

          {!selectedConversationId ? (
            <Text style={styles.emptyText}>Select a company announcement channel first.</Text>
          ) : items.length === 0 ? (
            <Text style={styles.emptyText}>No TV items yet.</Text>
          ) : (
            items.map((item, index) => {
              const mediaType = inferMediaType(item);
              const isDeleting = deletingId === item.tv_item_id;
              return (
                <View
                  key={`${item.tv_item_id}-${item.message_id}-${index}`}
                  style={styles.itemCard}
                >
                  <View style={styles.itemTopRow}>
                    <View style={styles.itemBadge}>
                      <Text style={styles.itemBadgeText}>{index + 1}</Text>
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={styles.itemTitle}>
                        {item.display_title?.trim() ||
                          item.conversation_title?.trim() ||
                          "Company Announcement"}
                      </Text>
                      <Text numberOfLines={2} style={styles.itemBody}>
                        {item.display_body?.trim() ||
                          item.message_body?.trim() ||
                          item.file_name ||
                          "TV item"}
                      </Text>
                      <Text style={styles.itemMeta}>
                        {mediaType.toUpperCase()}{" "}
                        {item.message_created_at ? `• ${formatDateShort(item.message_created_at)}` : ""}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.itemSwitchRow}>
                    <View style={styles.itemSwitchBlock}>
                      <Text style={styles.itemSwitchLabel}>Active</Text>
                      <Switch
                        value={!!item.is_active}
                        onValueChange={() => toggleItemActive(item.tv_item_id)}
                      />
                    </View>

                    <View style={styles.itemSwitchBlock}>
                      <Text style={styles.itemSwitchLabel}>Notice Board</Text>
                      <Switch
                        value={!!item.show_on_notice_board}
                        onValueChange={() => toggleItemNoticeBoard(item.tv_item_id)}
                      />
                    </View>
                  </View>

                  <Text style={styles.labelSmall}>Custom duration override (seconds)</Text>
                  <TextInput
                    value={
                      item.duration_override_seconds
                        ? String(item.duration_override_seconds)
                        : ""
                    }
                    onChangeText={(value) => setItemDuration(item.tv_item_id, value)}
                    keyboardType="number-pad"
                    style={styles.smallInput}
                    placeholder="Leave blank to use TV controls"
                    placeholderTextColor="#94a3b8"
                  />

                  <View style={styles.itemActionsRow}>
                    <Pressable
                      onPress={() => moveItem(index, "up")}
                      disabled={index === 0}
                      style={[
                        styles.secondaryButton,
                        index === 0 && styles.buttonDisabledLight,
                      ]}
                    >
                      <Text style={styles.secondaryButtonText}>Move Up</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => moveItem(index, "down")}
                      disabled={index === items.length - 1}
                      style={[
                        styles.secondaryButton,
                        index === items.length - 1 && styles.buttonDisabledLight,
                      ]}
                    >
                      <Text style={styles.secondaryButtonText}>Move Down</Text>
                    </Pressable>

                    {/* FIX 3: Delete button now shows loading state and calls DB immediately */}
                    <Pressable
                      onPress={() => deleteItem(item.tv_item_id)}
                      disabled={isDeleting}
                      style={[styles.deleteButton, isDeleting && styles.buttonDisabled]}
                    >
                      {isDeleting ? (
                        <ActivityIndicator color="#be123c" />
                      ) : (
                        <Text style={styles.deleteButtonText}>Delete</Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              );
            })
          )}

          <Pressable
            onPress={savePlaylist}
            disabled={savingItems || !selectedConversationId}
            style={[styles.primaryButton, savingItems && styles.buttonDisabled]}
          >
            {savingItems ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.primaryButtonText}>Save Playlist</Text>
            )}
          </Pressable>
        </View>

        <View style={{ height: 28 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 24,
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },

  backButton: {
    alignSelf: "flex-start",
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 14,
  },
  backButtonText: {
    color: "#111827",
    fontWeight: "800",
  },

  heroCard: {
    backgroundColor: "rgba(230,240,255,0.76)",
    borderRadius: 24,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  heroMini: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    marginBottom: 8,
  },
  heroTitle: {
    color: "#081534",
    fontSize: 26,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroSub: {
    color: "#475569",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
  },

  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    padding: 16,
    marginBottom: 14,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 14,
  },
  cardTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 14,
    flexShrink: 1,
  },

  channelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    backgroundColor: "#f8fbff",
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 12,
    marginBottom: 10,
  },
  channelRowActive: {
    borderColor: "#3556a8",
    backgroundColor: "#eef4ff",
  },
  channelTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 4,
  },
  channelTitleActive: {
    color: "#17325d",
  },
  channelSub: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 18,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: "#cbd5e1",
    backgroundColor: "#ffffff",
  },
  radioActive: {
    borderColor: "#3556a8",
    backgroundColor: "#3556a8",
  },

  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderColor: "#e6eefc",
    borderRadius: 16,
    backgroundColor: "#f8fbff",
    padding: 12,
    marginBottom: 10,
  },
  switchTitle: {
    color: "#111827",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 3,
  },
  switchSub: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "600",
    lineHeight: 18,
  },

  label: {
    color: "#17325d",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 8,
    marginTop: 6,
  },
  labelSmall: {
    color: "#17325d",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 8,
    marginTop: 10,
  },

  input: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#111827",
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 10,
  },
  smallInput: {
    backgroundColor: "#f8fbff",
    borderWidth: 1,
    borderColor: "#dbe7ff",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#111827",
    fontSize: 14,
    fontWeight: "600",
  },

  segmentRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 10,
  },
  segmentButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  segmentButtonActive: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  segmentText: {
    color: "#081534",
    fontSize: 13,
    fontWeight: "900",
    textAlign: "center",
  },
  segmentTextActive: {
    color: "#ffffff",
  },

  primaryButton: {
    backgroundColor: "#081534",
    borderRadius: 18,
    minHeight: 54,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 14,
  },
  primaryButtonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "900",
  },
  secondaryButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c9dcff",
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  secondaryButtonText: {
    color: "#081534",
    fontSize: 13,
    fontWeight: "900",
  },
  smallDarkButton: {
    backgroundColor: "#081534",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  smallDarkButtonText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },

  deleteButton: {
    minHeight: 44,
    borderRadius: 14,
    backgroundColor: "#fff1f2",
    borderWidth: 1,
    borderColor: "#fecdd3",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  deleteButtonText: {
    color: "#be123c",
    fontSize: 13,
    fontWeight: "900",
  },

  buttonDisabled: {
    opacity: 0.6,
  },
  buttonDisabledLight: {
    opacity: 0.45,
  },

  itemCard: {
    borderWidth: 1,
    borderColor: "#dbe7ff",
    backgroundColor: "#f8fbff",
    borderRadius: 18,
    padding: 12,
    marginBottom: 12,
  },
  itemTopRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
  },
  itemBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: "#081534",
    alignItems: "center",
    justifyContent: "center",
  },
  itemBadgeText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "900",
  },
  itemTitle: {
    color: "#111827",
    fontSize: 15,
    fontWeight: "900",
    marginBottom: 4,
  },
  itemBody: {
    color: "#475569",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
    marginBottom: 4,
  },
  itemMeta: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "700",
  },
  itemSwitchRow: {
    flexDirection: "row",
    gap: 14,
    marginTop: 12,
    marginBottom: 2,
  },
  itemSwitchBlock: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#e6eefc",
    borderRadius: 14,
    backgroundColor: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  itemSwitchLabel: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 8,
  },
  itemActionsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 12,
  },

  emptyText: {
    color: "#64748b",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 20,
  },

  errorBox: {
    backgroundColor: "#fef2f2",
    borderWidth: 1,
    borderColor: "#fecaca",
    borderRadius: 16,
    padding: 12,
    marginBottom: 12,
  },
  errorTitle: {
    color: "#b91c1c",
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 4,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "600",
  },
});
