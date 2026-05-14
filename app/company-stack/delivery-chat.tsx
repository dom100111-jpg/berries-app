import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;

type LangOption = {
    code: string;
    label: string;
}
const LANGUAGES: LangOption[] = [
  { code: "en", label: "English" },
  { code: "ss", label: "siSwati" },
  { code: "zu", label: "isiZulu" },
  { code: "xh", label: "isiXhosa" },
  { code: "st", label: "Sesotho" },
  { code: "tn", label: "Setswana" },
  { code: "af", label: "Afrikaans" },
  { code: "fr", label: "French" },
  { code: "es", label: "Spanish" },
  { code: "pt", label: "Portuguese" },
  { code: "de", label: "German" },
  { code: "it", label: "Italian" },
  { code: "nl", label: "Dutch" },
  { code: "sv", label: "Swedish" },
  { code: "no", label: "Norwegian" },
  { code: "da", label: "Danish" },
  { code: "fi", label: "Finnish" },
  { code: "pl", label: "Polish" },
  { code: "cs", label: "Czech" },
  { code: "sk", label: "Slovak" },
  { code: "hu", label: "Hungarian" },
  { code: "ro", label: "Romanian" },
  { code: "bg", label: "Bulgarian" },
  { code: "el", label: "Greek" },
  { code: "uk", label: "Ukrainian" },
  { code: "ru", label: "Russian" },
  { code: "tr", label: "Turkish" },
  { code: "ar", label: "Arabic" },
  { code: "he", label: "Hebrew" },
  { code: "fa", label: "Persian" },
  { code: "ur", label: "Urdu" },
  { code: "hi", label: "Hindi" },
  { code: "bn", label: "Bengali" },
  { code: "ta", label: "Tamil" },
  { code: "te", label: "Telugu" },
  { code: "mr", label: "Marathi" },
  { code: "gu", label: "Gujarati" },
  { code: "pa", label: "Punjabi" },
  { code: "sw", label: "Swahili" },
  { code: "am", label: "Amharic" },
  { code: "zh", label: "Chinese" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "vi", label: "Vietnamese" },
  { code: "th", label: "Thai" },
  { code: "id", label: "Indonesian" },
  { code: "ms", label: "Malay" },
  { code: "tl", label: "Filipino" },
];
import ConversationHelper, {
  PickedMedia,
} from "../../src/components/ConversationHelper";



type DeliveryChatRow = {
  id: string;
  shipment_id?: string | null;
  order_id?: string | null;
  buyer_user_id?: string | null;
  seller_user_id?: string | null;
  driver_user_id?: string | null;
  created_at?: string | null;
};

type DeliveryMessageRow = {
  id: string;
  chat_id: string;
  sender_id: string;
  message_text?: string | null;
  translated_text?: string | null;
  message_type?: string | null;
  created_at?: string | null;
  media_url?: string | null;
media_name?: string | null;
media_type?: string | null;
media_mime?: string | null;
};

type ShipmentRow = {
  id: string;
  order_id?: string | null;
  tracking_code?: string | null;
  current_location_label?: string | null;
  current_lat?: number | null;
  current_lng?: number | null;
  current_handler_user_id?: string | null;
  current_status?: string | null;
  delivery_status?: string | null;
};

type PersonLabelRow = {
  name: string;
  phone?: string | null;
};

function openMap(lat?: number | null, lng?: number | null, label?: string | null) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) {
    Alert.alert("No live location", "The driver has not shared a live location yet.");
    return;
  }

  const safeLabel = encodeURIComponent(label || "Delivery location");
  const googleUrl = `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  const appleUrl = `http://maps.apple.com/?ll=${lat},${lng}&q=${safeLabel}`;

  Linking.openURL(googleUrl).catch(() => {
    Linking.openURL(appleUrl).catch(() => {
      Alert.alert("Map error", "Could not open map.");
    });
  });
}

function formatMessageTime(value?: string | null) {
  if (!value) return "";
  try {
    return new Date(value).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function callPhone(phone?: string | null) {
  const safePhone = String(phone || "").trim();

  if (!safePhone) {
    Alert.alert("No phone number", "No phone number is saved for this person.");
    return;
  }

  Linking.openURL(`tel:${safePhone}`).catch(() => {
    Alert.alert("Call failed", "Could not open phone dialer.");
  });
}

function fileExtFromUri(uri: string) {
  const clean = uri.split("?")[0];
  return clean.split(".").pop() || "jpg";
}

async function uploadChatMedia(media: PickedMedia, chatId: string) {
  const uri = (media as any).uri || "";
  if (!uri) throw new Error("No media file found.");

  const res = await fetch(uri);
  const arrayBuffer = await res.arrayBuffer();

  const ext = fileExtFromUri(uri);
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  const path = `${chatId}/${fileName}`;

  const contentType =
    (media as any).mimeType ||
    (media.kind === "photo"
      ? "image/jpeg"
      : media.kind === "video"
      ? "video/mp4"
      : media.kind === "audio"
      ? "audio/mpeg"
      : "application/octet-stream");

  const { error } = await supabase.storage
    .from("delivery-proofs")
    .upload(path, arrayBuffer, {
      contentType,
      upsert: true,
    });

  if (error) throw error;

  const { data } = supabase.storage.from("delivery-proofs").getPublicUrl(path);

  return {
    url: data.publicUrl,
    path,
    name: media.name || fileName,
    mime: contentType,
  };
}

export default function DeliveryChatScreen() {
  const params = useLocalSearchParams<{
    chatId?: string | string[];
    shipmentId?: string | string[];
    deliveryId?: string | string[];
  }>();

  const paramChatId = Array.isArray(params.chatId) ? params.chatId[0] : params.chatId;
  const paramShipmentId = Array.isArray(params.shipmentId)
    ? params.shipmentId[0]
    : params.shipmentId;
  const paramDeliveryId = Array.isArray(params.deliveryId)
    ? params.deliveryId[0]
    : params.deliveryId;

  const safeShipmentId = paramShipmentId || paramDeliveryId || "";

  const listRef = useRef<FlatList<DeliveryMessageRow>>(null);

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [currentUserId, setCurrentUserId] = useState("");
  const [chat, setChat] = useState<DeliveryChatRow | null>(null);
  const [shipment, setShipment] = useState<ShipmentRow | null>(null);
  const [messages, setMessages] = useState<DeliveryMessageRow[]>([]);
  const [text, setText] = useState("");
  const [translatedText, setTranslatedText] = useState("");

  const [buyerLabel, setBuyerLabel] = useState<PersonLabelRow>({
    name: "Buyer",
  });
  const [sellerLabel, setSellerLabel] = useState<PersonLabelRow>({
    name: "Seller",
  });
  const [driverLabel, setDriverLabel] = useState<PersonLabelRow>({
    name: "Driver",
  });

  const loadMessages = async (activeChatId: string) => {
    const { data, error } = await supabase
      .from("delivery_chat_messages")
      .select("*")
      .eq("chat_id", activeChatId)
      .order("created_at", { ascending: true });

    if (error) throw error;

    setMessages((data || []) as DeliveryMessageRow[]);

    setTimeout(() => {
      listRef.current?.scrollToEnd({ animated: false });
    }, 150);
  };

 const loadShipment = async (shipmentId: string) => {
  if (!shipmentId) return;

  const { data, error } = await supabase
    .from("shipments")
    .select(
      "id, order_id, tracking_code, current_location_label, current_lat, current_lng, current_handler_user_id, current_status, delivery_status"
    )
    .eq("id", shipmentId)
    .maybeSingle();

  if (!error) {
    setShipment((data as ShipmentRow) || null);
  }
};

  const loadPeopleNames = async (activeChat: DeliveryChatRow) => {
    try {
      if (activeChat.buyer_user_id) {
  const { data: buyerData } = await supabase
    .from("buyer_profiles")
    .select("display_name, phone")
    .eq("user_id", activeChat.buyer_user_id)
    .maybeSingle();

  if (buyerData) {
    setBuyerLabel({
      name: buyerData.display_name || "Buyer",
      phone: buyerData.phone || null,
    });
  } else {
    const { data: companyMember } = await supabase
      .from("company_members")
      .select("company_id")
      .eq("user_id", activeChat.buyer_user_id)
      .eq("member_status", "active")
      .limit(1)
      .maybeSingle();

    if (companyMember?.company_id) {
      const { data: companyData } = await supabase
        .from("companies")
        .select("name, phone")
        .eq("id", companyMember.company_id)
        .maybeSingle();

      setBuyerLabel({
        name: companyData?.name || "Company Buyer",
        phone: companyData?.phone || null,
      });
    } else {
      setBuyerLabel({
        name: "Company Buyer",
        phone: null,
      });
    }
  }
}

      if (activeChat.seller_user_id) {
        const { data } = await supabase
          .from("seller_profiles")
          .select("store_name, display_name, phone")
          .eq("user_id", activeChat.seller_user_id)
          .maybeSingle();

        if (data) {
          setSellerLabel({
            name: data.store_name || data.display_name || "Seller",
            phone: data.phone || null,
          });
        }
      }

      if (activeChat.driver_user_id) {
        const { data } = await supabase
          .from("delivery_profiles")
          .select("display_name, phone")
          .eq("user_id", activeChat.driver_user_id)
          .maybeSingle();

        if (data) {
          setDriverLabel({
            name: data.display_name || "Driver",
            phone: data.phone || null,
          });
        }
      }
    } catch {
      // keep fallback names
    }
  };

  const loadChat = useCallback(async () => {
    try {
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      let chatRow: DeliveryChatRow | null = null;

      if (paramChatId) {
        const { data, error } = await supabase
          .from("delivery_chats")
          .select("*")
          .eq("id", paramChatId)
          .maybeSingle();

        if (error) throw error;
        chatRow = (data as DeliveryChatRow) || null;
      }

      if (!chatRow && safeShipmentId) {
        const { data, error } = await supabase
          .from("delivery_chats")
          .select("*")
          .eq("shipment_id", safeShipmentId)
          .maybeSingle();

        if (error) throw error;
        chatRow = (data as DeliveryChatRow) || null;
      }

      if (!chatRow) {
        throw new Error("Delivery chat not found yet.");
      }

      setChat(chatRow);

      // 🔥 FORCE CHAT TO FOLLOW CURRENT DRIVER (CRITICAL FIX)
if (chatRow?.shipment_id) {
  const { data: shipmentRow } = await supabase
    .from("shipments")
    .select("current_handler_user_id")
    .eq("id", chatRow.shipment_id)
    .maybeSingle();

  const activeDriver = shipmentRow?.current_handler_user_id;

  if (activeDriver && activeDriver !== chatRow.driver_user_id) {
    await supabase
      .from("delivery_chats")
      .update({
        driver_user_id: activeDriver,
      })
      .eq("id", chatRow.id);

    // update local chat state immediately
    chatRow.driver_user_id = activeDriver;
  }
}

      const finalShipmentId = chatRow.shipment_id || safeShipmentId;
      if (finalShipmentId) {
        await loadShipment(finalShipmentId);
      }

      await loadPeopleNames(chatRow);
      await loadMessages(chatRow.id);
    } catch (err: any) {
      Alert.alert("Chat error", err?.message || "Could not load delivery chat.");
    } finally {
      setLoading(false);
    }
  }, [paramChatId, safeShipmentId]);

  useEffect(() => {
    loadChat();
  }, [loadChat]);

  useEffect(() => {
    if (!chat?.id) return;

    const channel = supabase
      .channel(`delivery-chat-${chat.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "delivery_chat_messages",
          filter: `chat_id=eq.${chat.id}`,
        },
        (payload) => {
          const nextMessage = payload.new as DeliveryMessageRow;

          setMessages((prev) => {
            const withoutTemp = prev.filter(
              (item) =>
                !item.id.startsWith("temp-") ||
                item.message_text !== nextMessage.message_text
            );

            if (withoutTemp.some((item) => item.id === nextMessage.id)) {
              return withoutTemp;
            }

            return [...withoutTemp, nextMessage];
          });

          setTimeout(() => {
            listRef.current?.scrollToEnd({ animated: true });
          }, 120);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [chat?.id]);

 useEffect(() => {
  if (!shipment?.id) return;

  const channel = supabase
    .channel(`delivery-chat-shipment-${shipment.id}`)
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "shipments",
        filter: `id=eq.${shipment.id}`,
      },
      async (payload) => {
        const updatedShipment = payload.new as ShipmentRow;

        setShipment(updatedShipment);

        const activeDriverId = (updatedShipment as any).current_handler_user_id;

if (chat?.id && activeDriverId) {
  await supabase
    .from("delivery_chats")
    .update({
      driver_user_id: activeDriverId,
    })
    .eq("id", chat.id);

  setChat((prev) =>
    prev
      ? {
          ...prev,
          driver_user_id: activeDriverId,
        }
      : prev
  );
}
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}, [shipment?.id, chat?.id]);

  const getSenderName = (senderId: string) => {
    if (!chat) return "Member";
    if (senderId === currentUserId) return "You";
    if (senderId === chat.buyer_user_id) return buyerLabel.name;
    if (senderId === chat.seller_user_id) return sellerLabel.name;
    if (senderId === chat.driver_user_id) return driverLabel.name;
    return "Member";
  };

  const getSenderColor = (senderId: string) => {
    if (!chat) return "#64748b";
    if (senderId === currentUserId) return "#081534";
    if (senderId === chat.buyer_user_id) return "#2563eb";
    if (senderId === chat.seller_user_id) return "#7c3aed";
    if (senderId === chat.driver_user_id) return "#16a34a";
    return "#64748b";
  };

  const callOtherSide = () => {
  if (!chat) return;

  if (currentUserId === chat.driver_user_id) {
    Alert.alert("Call", "Who do you want to call?", [
      {
        text: `Call ${sellerLabel.name}`,
        onPress: () => callPhone(sellerLabel.phone),
      },
      {
        text: `Call ${buyerLabel.name}`,
        onPress: () => callPhone(buyerLabel.phone),
      },
      { text: "Cancel", style: "cancel" },
    ]);
    return;
  }

  callPhone(driverLabel.phone);
};

  const sendMessage = async (body: string, translation?: string | null) => {
    try {
      const clean = String(body || "").trim();
      if (!clean || !chat?.id || !currentUserId) return;

      setSending(true);

      const tempMessage: DeliveryMessageRow = {
        id: `temp-${Date.now()}`,
        chat_id: chat.id,
        sender_id: currentUserId,
        message_type: "text",
        message_text: clean,
        translated_text: translation || null,
        created_at: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, tempMessage]);

      setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 80);

      const { error } = await supabase.from("delivery_chat_messages").insert({
        chat_id: chat.id,
        sender_id: currentUserId,
        message_type: "text",
        message_text: clean,
        translated_text: translation || null,
        created_at: new Date().toISOString(),
      });

      if (error) throw error;

      setText("");
      setTranslatedText("");
    } catch (err: any) {
      Alert.alert("Send failed", err?.message || "Could not send message.");
    } finally {
      setSending(false);
    }
  };

const handlePickMedia = async (media: PickedMedia) => {
  try {
    if (!chat?.id || !currentUserId) return;

    setSending(true);

    const uploaded = await uploadChatMedia(media, chat.id);

    await supabase.from("delivery_chat_messages").insert({
      chat_id: chat.id,
      sender_id: currentUserId,
      message_type: media.kind,
      message_text: uploaded.name,
      translated_text: null,
      media_url: uploaded.url,
      media_name: uploaded.name,
      media_type: media.kind,
      media_mime: uploaded.mime,
      created_at: new Date().toISOString(),
    });
  } catch (err: any) {
    Alert.alert("Media failed", err?.message || "Could not send media.");
  } finally {
    setSending(false);
  }
};
  const sendQuickMessage = async (type: string) => {
  const quickMessages: Record<string, string> = {
    picking_up: "🚚 I am on my way to pick up the order.",
    picked_up: "📦 I have picked up the order.",
    two_minutes: "⏱️ I am about 2 minutes away.",
    five_minutes: "⏱️ I am about 5 minutes away.",
    arrived: "📍 I have arrived.",
    address_help: "📍 Please send your exact address or a screenshot of the location.",
    delayed: "⚠️ I am delayed, but I am still coming.",
  };

  const message = quickMessages[type];
  if (!message) return;

  await sendMessage(message, null);
};

const [translateModalOpen, setTranslateModalOpen] = useState(false);
const [selectedMessage, setSelectedMessage] = useState<DeliveryMessageRow | null>(null);
const [messageTranslations, setMessageTranslations] = useState<Record<string, string>>({});
const [translatingMessageId, setTranslatingMessageId] = useState("");

const openTranslateModal = (message: DeliveryMessageRow) => {
  setSelectedMessage(message);
  setTranslateModalOpen(true);
};

const translateMessageTo = async (toLang: string) => {
  try {
    if (!selectedMessage?.id) return;

    const cleanText = String(selectedMessage.message_text || "").trim();
    if (!cleanText) return;

    setTranslatingMessageId(selectedMessage.id);

    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;

    const accessToken = sessionData.session?.access_token;
    if (!accessToken) throw new Error("No active session found.");

    const response = await fetch(`${SUPABASE_URL}/functions/v1/translate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        text: cleanText,
        to: toLang,
      }),
    });

    const rawText = await response.text();
    const parsed = rawText ? JSON.parse(rawText) : null;

    if (!response.ok) {
      throw new Error(parsed?.error || `Translate failed (${response.status})`);
    }

    const output = String(parsed?.translated || "").trim();

    setMessageTranslations((prev) => ({
      ...prev,
      [selectedMessage.id]: output,
    }));

    setTranslateModalOpen(false);
    setSelectedMessage(null);
  } catch (err: any) {
    Alert.alert("Translate failed", err?.message || "Could not translate message.");
  } finally {
    setTranslatingMessageId("");
  }
};

const updateLiveLocation = async () => {
  try {
    if (!shipment?.id || !currentUserId || !chat?.driver_user_id) return;

    if (currentUserId !== chat.driver_user_id) {
      Alert.alert("Not allowed", "Only the current delivery driver can update location.");
      return;
    }

    const Location = await import("expo-location");

    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== "granted") {
      Alert.alert("Location needed", "Please allow location access.");
      return;
    }

    const position = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });

    const lat = position.coords.latitude;
    const lng = position.coords.longitude;
    const label = `Live location: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;

    const { error } = await supabase
      .from("shipments")
      .update({
        current_lat: lat,
        current_lng: lng,
        current_location_label: label,
        updated_at: new Date().toISOString(),
      })
      .eq("id", shipment.id)
      .eq("current_handler_user_id", currentUserId)
      .neq("delivery_status", "delivered");

    if (error) throw error;

    setShipment({
      ...shipment,
      current_lat: lat,
      current_lng: lng,
      current_location_label: label,
    });

    Alert.alert("Location updated", "Buyer and seller can now see your latest location.");
  } catch (err: any) {
    Alert.alert("Location failed", err?.message || "Could not update location.");
  }
};

    const canUpdatePin =
  !!chat?.id &&
  !!shipment?.id &&
  currentUserId === chat?.driver_user_id &&
  shipment?.delivery_status !== "delivered" &&
  shipment?.current_status !== "delivered";

  const renderMessage = ({ item }: { item: DeliveryMessageRow }) => {
    const mine = item.sender_id === currentUserId;
    const isSystem = item.message_type === "system";
    const senderName = isSystem ? "System" : getSenderName(item.sender_id);
    const color = isSystem ? "#64748b" : getSenderColor(item.sender_id);

    return (
      <View
        style={{
          alignSelf: isSystem ? "center" : mine ? "flex-end" : "flex-start",
          maxWidth: isSystem ? "92%" : "84%",
          marginBottom: 10,
          opacity: item.id.startsWith("temp-") ? 0.72 : 1,
        }}
      >
        {!isSystem ? (
          <View
            style={{
              flexDirection: mine ? "row-reverse" : "row",
              alignItems: "center",
              marginBottom: 4,
              gap: 6,
            }}
          >
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                backgroundColor: color,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: "#fff", fontSize: 11, fontWeight: "900" }}>
                {senderName.charAt(0).toUpperCase()}
              </Text>
            </View>

            <Text style={{ color, fontSize: 11, fontWeight: "900" }}>
              {senderName}
            </Text>

            <Text style={{ color: "#94a3b8", fontSize: 10, fontWeight: "700" }}>
              {formatMessageTime(item.created_at)}
            </Text>
          </View>
        ) : null}

        <View
          style={{
            backgroundColor: isSystem
              ? "rgba(90,141,238,0.12)"
              : mine
                ? "#081534"
                : "rgba(255,255,255,0.92)",
            borderWidth: 1,
            borderColor: isSystem ? "#c9dcff" : mine ? "#081534" : "#dbe7ff",
            borderRadius: 20,
            padding: 12,
          }}
        >
          {isSystem ? (
            <Text
              style={{
                color: "#64748b",
                fontSize: 11,
                fontWeight: "900",
                marginBottom: 4,
                textAlign: "center",
              }}
            >
              SYSTEM • {formatMessageTime(item.created_at)}
            </Text>
          ) : null}

{item.media_url && (item.message_type === "image" || item.message_type === "photo") ? (  <Pressable onPress={() => Linking.openURL(item.media_url || "")}>
    <Image
      source={{ uri: item.media_url }}
      style={{
        width: 220,
        height: 180,
        borderRadius: 16,
        backgroundColor: "#e5e7eb",
        marginBottom: item.message_text ? 8 : 0,
      }}
      resizeMode="cover"
    />
  </Pressable>
) : item.media_url && (item.message_type === "video" || item.message_type === "audio") ? (
  <Pressable
    onPress={() => Linking.openURL(item.media_url || "")}
    style={{
      backgroundColor: mine ? "rgba(255,255,255,0.16)" : "rgba(8,21,52,0.08)",
      borderRadius: 14,
      padding: 12,
      marginBottom: 8,
    }}
  >
    <Text
      style={{
        color: mine && !isSystem ? "#ffffff" : "#081534",
        fontWeight: "900",
      }}
    >
      {item.message_type === "video" ? "🎥 Open video" : "🎧 Open audio"}
    </Text>
  </Pressable>
) : null}

{!!item.message_text ? (
  <Text
    style={{
      color: mine && !isSystem ? "#ffffff" : "#111827",
      fontWeight: "800",
      lineHeight: 20,
    }}
  >
    {item.message_text || ""}
  </Text>
) : null}

          {item.message_text?.includes("Delivery proof submitted") && chat?.shipment_id ? (
  <Pressable
    onPress={() => {
      if (currentUserId !== chat.buyer_user_id) {
        Alert.alert("Buyer only", "Only the buyer can confirm this delivery.");
        return;
      }

      router.push({
        pathname: "/company-stack/delivery-proof",
        params: {
          shipmentId: chat.shipment_id,
          deliveryId: chat.shipment_id,
        },
      });
    }}
    style={{
      marginTop: 10,
      backgroundColor: currentUserId === chat.buyer_user_id ? "#16a34a" : "#e5e7eb",
      borderRadius: 999,
      paddingVertical: 9,
      paddingHorizontal: 14,
      alignItems: "center",
      opacity: currentUserId === chat.buyer_user_id ? 1 : 0.45,
    }}
  >
    <Text
      style={{
        color: currentUserId === chat.buyer_user_id ? "#ffffff" : "#64748b",
        fontWeight: "900",
        fontSize: 12,
      }}
    >
      Confirm Delivery
    </Text>
  </Pressable>
) : null}

          {!!item.translated_text ? (
            <Text
              style={{
                color: mine && !isSystem ? "#dbeafe" : "#64748b",
                fontWeight: "700",
                fontSize: 12,
                marginTop: 6,
                lineHeight: 18,
              }}
            >
              {item.translated_text}
            </Text>
          ) : null}
{messageTranslations[item.id] ? (
  <Text
    style={{
      color: mine && !isSystem ? "#dbeafe" : "#2563eb",
      fontWeight: "800",
      fontSize: 12,
      marginTop: 6,
      lineHeight: 18,
    }}
  >
    {messageTranslations[item.id]}
  </Text>
) : null}

{!isSystem ? (
  <Pressable
    onPress={() => openTranslateModal(item)}
    style={{
      alignSelf: mine ? "flex-end" : "flex-start",
      marginTop: 8,
      backgroundColor: mine ? "rgba(255,255,255,0.16)" : "rgba(8,21,52,0.08)",
      borderRadius: 999,
      paddingHorizontal: 10,
      paddingVertical: 4,
    }}
  >
    <Text
      style={{
        color: mine ? "#ffffff" : "#081534",
        fontSize: 11,
        fontWeight: "900",
      }}
    >
      T
    </Text>
  </Pressable>
) : null}

        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color="#081534" />
          <Text style={{ marginTop: 10, color: "#64748b", fontWeight: "700" }}>
            Loading delivery chat...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <Modal
  visible={translateModalOpen}
  transparent
  animationType="fade"
  onRequestClose={() => setTranslateModalOpen(false)}
>
  <Pressable
    onPress={() => setTranslateModalOpen(false)}
    style={{
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.35)",
      justifyContent: "center",
      padding: 18,
    }}
  >
    <Pressable
      onPress={() => {}}
      style={{
        backgroundColor: "#ffffff",
        borderRadius: 22,
        padding: 16,
        maxHeight: "75%",
      }}
    >
      <Text style={{ color: "#081534", fontSize: 20, fontWeight: "900" }}>
        Translate message
      </Text>

      <ScrollView style={{ marginTop: 14 }}>
        {LANGUAGES.map((lang) => (
          <Pressable
            key={lang.code}
            onPress={() => translateMessageTo(lang.code)}
            disabled={!!translatingMessageId}
            style={{
              borderWidth: 1,
              borderColor: "#dbe7ff",
              borderRadius: 14,
              paddingHorizontal: 12,
              paddingVertical: 12,
              marginBottom: 8,
              backgroundColor: "#ffffff",
            }}
          >
            <Text style={{ color: "#111827", fontWeight: "900" }}>
              {lang.label}
            </Text>
            <Text style={{ color: "#64748b", fontWeight: "700", marginTop: 2 }}>
              {lang.code}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </Pressable>
  </Pressable>
</Modal>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={{ paddingHorizontal: 16, paddingTop: 4 }}>
          <Pressable
  onPress={() => {
    if (router.canGoBack()) router.back();
    else router.replace("/company-stack/delivery-track");
  }}
  style={{
    position: "absolute",
    top: 10,
    left: 10,
    zIndex: 10,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.9)",
    alignItems: "center",
    justifyContent: "center",
  }}
>
  <Text style={{ color: "#081534", fontWeight: "900", fontSize: 18 }}>
    ‹
  </Text>
</Pressable>

 <View style={{ marginBottom: 6 }}>
  {/* Top line */}
  <Text style={{ fontSize: 11, color: "#64748b", fontWeight: "700" }}>
    DELIVERY CHAT
  </Text>

  {/* Names */}
  <Text style={{ fontSize: 15, color: "#081534", fontWeight: "800" }}>
    {buyerLabel.name} • {sellerLabel.name} • {driverLabel.name}
  </Text>

  {/* Icons row */}
  <View style={{ flexDirection: "row", marginTop: 6, gap: 16 }}>
    
    {/* MAP */}
    <Pressable
      disabled={!canUpdatePin}
      onPress={canUpdatePin ? updateLiveLocation : undefined}
      style={{ opacity: canUpdatePin ? 1 : 0.35 }}
    >
      <Text style={{ fontSize: 18 }}>📍</Text>
    </Pressable>

    {/* LIVE MAP VIEW */}
    <Pressable
      onPress={() => {
        if (!shipment?.id) {
          Alert.alert("No order", "No active delivery to view.");
          return;
        }

        router.push({
          pathname: "/company-stack/delivery-live-map",
          params: {
            shipmentId: shipment.id,
            deliveryId: shipment.id,
          },
        });
      }}
    >
      <Text style={{ fontSize: 18 }}>🗺️</Text>
    </Pressable>

    {/* CALL */}
    <Pressable onPress={callOtherSide}>
  <Text style={{ fontSize: 18 }}>📞</Text>
</Pressable>
  </View>
</View>
        </View>

     {currentUserId !== chat?.buyer_user_id ? (
  <View
    style={{
      paddingHorizontal: 16,
      marginBottom: 8,
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 6,
    }}
  >
    {[
      ["picking_up", "Picking up"],
      ["picked_up", "Picked up"],
      ["two_minutes", "2 min away"],
      ["five_minutes", "5 min away"],
      ["arrived", "Arrived"],
      ["address_help", "Need address"],
      ["delayed", "Delayed"],
    ].map(([key, label]) => (
      <Pressable
        key={key}
        onPress={() => sendQuickMessage(key)}
        style={{
          backgroundColor: "#ffffff",
          borderWidth: 1,
          borderColor: "#dbe7ff",
          borderRadius: 999,
          paddingHorizontal: 10,
          paddingVertical: 7,
        }}
      >
        <Text style={{ color: "#081534", fontSize: 11, fontWeight: "900" }}>
          {label}
        </Text>
      </Pressable>
    ))}
  </View>
) : null}

        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={renderMessage}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: 14,
          }}
          onContentSizeChange={() =>
            listRef.current?.scrollToEnd({ animated: true })
          }
          onLayout={() => listRef.current?.scrollToEnd({ animated: false })}
        />

        <View
          style={{
            paddingHorizontal: 10,
            paddingTop: 8,
            paddingBottom: Platform.OS === "ios" ? 10 : 8,
            backgroundColor: "rgba(243,244,246,0.96)",
            borderTopWidth: 1,
            borderTopColor: "#dbe7ff",
          }}
        >
          <ConversationHelper
            originalValue={text}
            onOriginalChange={setText}
            translatedValue={translatedText}
            onTranslatedChange={setTranslatedText}
            originalPlaceholder="Message buyer, seller, driver..."
            translatedPlaceholder="Translation..."
            onSendOriginal={(value) => sendMessage(value, null)}
onSendTranslation={(value) => sendMessage(value, null)}
            onPickMedia={handlePickMedia}
            disabled={sending}
            initialTargetLang="en"
            showTopControls
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}