// src/screens/transport/TransportRequestChatNative.tsx

import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import MapView, { Callout, Marker, Polyline, Region } from "react-native-maps";
import { SafeAreaView } from "react-native-safe-area-context";

import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";
import { Audio } from "expo-av";

import ConversationHelper, {
  PickedMedia,
} from "../../components/ConversationHelper";
import { supabase } from "../../lib/supabase";
import { BerriesNavigationEngine } from "../../BerriesNavigation";
import {
  BerriesLatLng,
  BerriesRoute,
} from "../../BerriesNavigation/NavigationTypes";

const CHAT_BUCKET = "transport-chat-files";

type AttachmentType = "image" | "video" | "audio" | "pdf" | "document";

type MessageRow = {
  id: string;
  request_id: string;
  sender_user_id: string;
  message_text?: string | null;
  translated_text?: string | null;
  target_language?: string | null;
  message_type?: string | null;
  file_url?: string | null;
  file_name?: string | null;
  mime_type?: string | null;
  attachment_type?: AttachmentType | null;
  created_at?: string | null;
};

type RequestRow = {
  id: string;
  request_type?: string | null;
  pickup_address?: string | null;
  dropoff_address?: string | null;
  breakdown_type?: string | null;
  note?: string | null;
  status?: string | null;
  provider_id?: string | null;
  accepted_provider_id?: string | null;
  vehicle_id?: string | null;
  customer_user_id?: string | null;
  phone?: string | null;
  customer_phone?: string | null;

  pickup_lat?: number | null;
  pickup_lng?: number | null;
  dropoff_lat?: number | null;
  dropoff_lng?: number | null;

  pickup_latitude?: number | null;
  pickup_longitude?: number | null;
  dropoff_latitude?: number | null;
  dropoff_longitude?: number | null;

  created_at?: string | null;
  updated_at?: string | null;
};

type ProviderRow = {
  id: string;
  user_id?: string | null;
  full_name?: string | null;
  phone?: string | null;
  provider_type?: string | null;
  service_area?: string | null;
  is_available?: boolean | null;
  verification_status?: string | null;
};

type VehicleRow = {
  id: string;
  provider_id?: string | null;
  vehicle_type?: string | null;
  service_type?: string | null;
  make?: string | null;
  model?: string | null;
  color?: string | null;
  plate_number?: string | null;
};
type LiveLocationRow = {
  id: string;
  provider_id?: string | null;
  request_id?: string | null;

  latitude?: number | null;
  longitude?: number | null;

  lat?: number | null;
  lng?: number | null;

  heading?: number | null;
  speed?: number | null;
  updated_at?: string | null;
};

type ScreenMode = "split" | "map" | "chat";

type Coordinate = {
  latitude: number;
  longitude: number;
};

function formatTime(value?: string | null) {
  if (!value) return "";

  const d = new Date(value);

  if (Number.isNaN(d.getTime())) return "";

  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatStatus(value?: string | null) {
  return String(value || "tracking").replace(/_/g, " ");
}

function isPickedUpStatus(value?: string | null) {
  const status = String(value || "").toLowerCase();

  return (
    status.includes("picked_up") ||
    status.includes("pickup_done") ||
    status.includes("in_progress") ||
    status.includes("on_trip") ||
    status.includes("to_dropoff") ||
    status.includes("dropoff") ||
    status.includes("completed")
  );
}

function getAttachmentType(
  mimeType?: string | null,
  fileName?: string | null
): AttachmentType {
  const mime = String(mimeType || "").toLowerCase();
  const name = String(fileName || "").toLowerCase();

  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.includes("pdf") || name.endsWith(".pdf")) return "pdf";

  return "document";
}

function distanceKm(a: Coordinate, b: Coordinate) {
  const earthRadiusKm = 6371;

  const dLat = ((b.latitude - a.latitude) * Math.PI) / 180;
  const dLng = ((b.longitude - a.longitude) * Math.PI) / 180;

  const lat1 = (a.latitude * Math.PI) / 180;
  const lat2 = (b.latitude * Math.PI) / 180;

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLng / 2) *
      Math.sin(dLng / 2) *
      Math.cos(lat1) *
      Math.cos(lat2);

  return (
    2 *
    earthRadiusKm *
    Math.asin(Math.sqrt(h))
  );
}

function estimateMinutes(distanceInKm: number) {
  if (!Number.isFinite(distanceInKm)) return "";

  const citySpeedKmPerHour = 30;

  const minutes = Math.max(
    1,
    Math.round((distanceInKm / citySpeedKmPerHour) * 60)
  );

  return `${minutes} min`;
}

async function createChatFileUrl(path?: string | null) {
  if (!path) return "";

  if (
    path.startsWith("http://") ||
    path.startsWith("https://")
  ) {
    return path;
  }

  const { data, error } = await supabase.storage
    .from(CHAT_BUCKET)
    .createSignedUrl(path, 60 * 30);

  if (error) {
    console.log(
      "Signed file URL error:",
      error.message
    );
    return "";
  }

  return data?.signedUrl || "";
}

function ChatImage({
  filePath,
}: {
  filePath?: string | null;
}) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    let mounted = true;

    async function loadImage() {
      const nextUrl = await createChatFileUrl(
        filePath
      );

      if (mounted) {
        setUrl(nextUrl);
      }
    }

    loadImage();

    return () => {
      mounted = false;
    };
  }, [filePath]);

  if (!url) {
    return (
      <View style={styles.imageLoadingBox}>
        <Text style={styles.imageLoadingText}>
          Loading image...
        </Text>
      </View>
    );
  }

  return (
    <Image
      source={{ uri: url }}
      style={styles.chatImage}
    />
  );
}
function getPoint(
  lat?: number | null,
  lng?: number | null
): Coordinate | null {
  if (typeof lat !== "number") return null;
  if (typeof lng !== "number") return null;

  return {
    latitude: lat,
    longitude: lng,
  };
}

function getLivePoint(
  row?: LiveLocationRow | null
): Coordinate | null {
  return (
    getPoint(row?.latitude, row?.longitude) ||
    getPoint(row?.lat, row?.lng)
  );
}

function getPickupPoint(
  request?: RequestRow | null
): Coordinate | null {
  return (
    getPoint(
      request?.pickup_latitude,
      request?.pickup_longitude
    ) ||
    getPoint(request?.pickup_lat, request?.pickup_lng)
  );
}

function getDropoffPoint(
  request?: RequestRow | null
): Coordinate | null {
  return (
    getPoint(
      request?.dropoff_latitude,
      request?.dropoff_longitude
    ) ||
    getPoint(request?.dropoff_lat, request?.dropoff_lng)
  );
}

function toBerriesLatLng(point: Coordinate): BerriesLatLng {
  return {
    latitude: point.latitude,
    longitude: point.longitude,
  };
}

function makeRegion(point: Coordinate): Region {
  return {
    latitude: point.latitude,
    longitude: point.longitude,
    latitudeDelta: 0.04,
    longitudeDelta: 0.04,
  };
}

export default function TransportRequestChatScreen() {
  const params = useLocalSearchParams<{ requestId?: string }>();
  const requestId = String(params.requestId || "");

  const listRef = useRef<FlatList<MessageRow>>(null);
  const mapRef = useRef<MapView | null>(null);
  const navRef = useRef(new BerriesNavigationEngine());

  const [currentUserId, setCurrentUserId] = useState("");
  const [request, setRequest] = useState<RequestRow | null>(null);
  const [provider, setProvider] = useState<ProviderRow | null>(null);
  const [vehicle, setVehicle] = useState<VehicleRow | null>(null);
  const [liveLocation, setLiveLocation] =
    useState<LiveLocationRow | null>(null);

  const [activeRoute, setActiveRoute] =
    useState<BerriesRoute | null>(null);

  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [originalText, setOriginalText] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [screenMode, setScreenMode] =
    useState<ScreenMode>("split");
  const [followingDriver, setFollowingDriver] = useState(true);
    const sortedMessages = useMemo(() => {
    return [...messages].sort((a, b) => {
      return (
        new Date(a.created_at || "").getTime() -
        new Date(b.created_at || "").getTime()
      );
    });
  }, [messages]);

  const pickupCoordinate = useMemo(() => {
    return getPickupPoint(request);
  }, [request]);

  const dropoffCoordinate = useMemo(() => {
    return getDropoffPoint(request);
  }, [request]);

  const providerCoordinate = useMemo(() => {
    return getLivePoint(liveLocation);
  }, [
    liveLocation?.latitude,
    liveLocation?.longitude,
    liveLocation?.lat,
    liveLocation?.lng,
  ]);

  const tripPickedUp = useMemo(() => {
    return isPickedUpStatus(request?.status);
  }, [request?.status]);

  const routeTarget = useMemo(() => {
    if (tripPickedUp) return dropoffCoordinate;
    return pickupCoordinate;
  }, [tripPickedUp, pickupCoordinate, dropoffCoordinate]);

  const routeCoords = useMemo(() => {
    if (activeRoute?.coords?.length) return activeRoute.coords;

    if (providerCoordinate && routeTarget) {
      return [providerCoordinate, routeTarget];
    }

    return [];
  }, [activeRoute, providerCoordinate, routeTarget]);

  const visibleMapPoints = useMemo(() => {
    if (providerCoordinate && routeTarget) {
      return [providerCoordinate, routeTarget];
    }

    return [pickupCoordinate, dropoffCoordinate].filter(Boolean) as Coordinate[];
  }, [providerCoordinate, routeTarget, pickupCoordinate, dropoffCoordinate]);

  const initialRegion = useMemo(() => {
    const first =
      providerCoordinate ||
      pickupCoordinate ||
      dropoffCoordinate || {
        latitude: 24.15954,
        longitude: 120.65412,
      };

    return makeRegion(first);
  }, [providerCoordinate, pickupCoordinate, dropoffCoordinate]);

  const providerName =
    provider?.full_name ||
    vehicle?.plate_number ||
    (request?.request_type === "breakdown" ? "Provider" : "Driver");

  const vehicleText = vehicle
    ? `${vehicle.color || ""} ${vehicle.make || "Vehicle"} ${
        vehicle.model || ""
      }`.trim()
    : "Vehicle details not added";

  const etaText = useMemo(() => {
    if (!providerCoordinate || !routeTarget) return "";

    return estimateMinutes(distanceKm(providerCoordinate, routeTarget));
  }, [providerCoordinate, routeTarget]);

  const buildLiveRoute = useCallback(
    async (origin: Coordinate | null, destination: Coordinate | null) => {
      if (!origin || !destination) {
        setActiveRoute(null);
        return;
      }

      const route = await navRef.current.route.buildRoute(
        toBerriesLatLng(origin),
        toBerriesLatLng(destination)
      );

      setActiveRoute(route);

      if (!followingDriver) return;

      setTimeout(() => {
        mapRef.current?.fitToCoordinates(route.coords, {
          edgePadding: {
            top: 70,
            right: 45,
            bottom: 90,
            left: 45,
          },
          animated: true,
        });
      }, 250);
    },
    [followingDriver]
  );

  const loadProviderData = useCallback(
    async (nextProviderId: string, nextRequestId: string) => {
      if (!nextProviderId) {
        setProvider(null);
        setVehicle(null);
        setLiveLocation(null);
        setActiveRoute(null);
        return;
      }

      const { data: providerRow, error: providerError } = await supabase
        .from("transport_provider_profiles")
        .select("*")
        .eq("id", nextProviderId)
        .maybeSingle();

      if (providerError) throw providerError;

      setProvider((providerRow as ProviderRow) || null);
            const { data: vehicleRow, error: vehicleError } = await supabase
        .from("transport_vehicles")
        .select("*")
        .eq("provider_id", nextProviderId)
        .eq("is_active", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (vehicleError) throw vehicleError;

      setVehicle((vehicleRow as VehicleRow) || null);

      const { data: locationRow, error: locationError } = await supabase
        .from("transport_live_locations")
        .select("*")
        .eq("provider_id", nextProviderId)
        .eq("request_id", nextRequestId)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (locationError) throw locationError;

      const safeLocation = (locationRow as LiveLocationRow) || null;
      setLiveLocation(safeLocation);

      const point = getLivePoint(safeLocation);
      const target = isPickedUpStatus(request?.status)
        ? getDropoffPoint(request)
        : getPickupPoint(request);

      if (point && target) {
        await buildLiveRoute(point, target);
      }
    },
    [buildLiveRoute, request]
  );

  const loadRequestAndMessages = useCallback(async () => {
    try {
      if (!requestId) return;

      setLoading(true);

      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setCurrentUserId(user.id);

      const { data: requestData, error: requestError } = await supabase
        .from("transport_requests")
        .select("*")
        .eq("id", requestId)
        .maybeSingle();

      if (requestError) throw requestError;

      const safeRequest = (requestData as RequestRow) || null;
      setRequest(safeRequest);

      const safeProviderId =
        safeRequest?.accepted_provider_id || safeRequest?.provider_id || "";

      if (safeRequest?.id) {
        await loadProviderData(safeProviderId, safeRequest.id);
      }

      const { data, error } = await supabase
        .from("transport_request_messages")
        .select("*")
        .eq("request_id", requestId)
        .order("created_at", { ascending: true });

      if (error) throw error;

      setMessages((data as MessageRow[]) || []);
    } catch (error: any) {
      Alert.alert("Chat error", error?.message || "Could not load chat.");
    } finally {
      setLoading(false);
    }
  }, [loadProviderData, requestId]);

  useEffect(() => {
    loadRequestAndMessages();
  }, [loadRequestAndMessages]);

  useEffect(() => {
    if (visibleMapPoints.length < 2) return;
    if (!followingDriver) return;

    setTimeout(() => {
      mapRef.current?.fitToCoordinates(visibleMapPoints, {
        edgePadding: {
          top: 70,
          right: 45,
          bottom: 90,
          left: 45,
        },
        animated: true,
      });
    }, 500);
  }, [visibleMapPoints, followingDriver]);
    useEffect(() => {
    if (!requestId) return;

    const requestChannel = supabase
      .channel(`transport-request-updates-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "transport_requests",
          filter: `id=eq.${requestId}`,
        },
        async (payload: any) => {
          const next = payload.new as RequestRow;
          setRequest(next);

          const nextProviderId = next.accepted_provider_id || next.provider_id || "";
          await loadProviderData(nextProviderId, next.id);
        }
      )
      .subscribe();

    const messageChannel = supabase
      .channel(`transport-request-chat-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "transport_request_messages",
          filter: `request_id=eq.${requestId}`,
        },
        (payload: any) => {
          const next = payload.new as MessageRow;

          setMessages((prev) => {
            if (prev.some((item) => item.id === next.id)) return prev;
            return [...prev, next];
          });

          setTimeout(() => {
            listRef.current?.scrollToEnd({ animated: true });
          }, 150);
        }
      )
      .subscribe();

    const locationChannel = supabase
      .channel(`transport-location-${requestId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "transport_live_locations",
          filter: `request_id=eq.${requestId}`,
        },
        async (payload: any) => {
          const next = payload.new as LiveLocationRow;
          setLiveLocation(next);

          const point = getLivePoint(next);

          if (point && routeTarget) {
            await buildLiveRoute(point, routeTarget);

            if (followingDriver) {
              mapRef.current?.animateCamera(
                {
                  center: point,
                  heading: next.heading || 0,
                  pitch: 55,
                  zoom: 16,
                },
                { duration: 650 }
              );
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(requestChannel);
      supabase.removeChannel(messageChannel);
      supabase.removeChannel(locationChannel);
    };
  }, [
    loadProviderData,
    requestId,
    routeTarget,
    buildLiveRoute,
    followingDriver,
  ]);

  async function sendMessage(text: string, translated?: string) {
    try {
      const cleanText = String(text || "").trim();
      const cleanTranslated = String(translated || "").trim();

      if (!cleanText || !requestId || !currentUserId) return;

      setSending(true);

      const { data, error } = await supabase
        .from("transport_request_messages")
        .insert({
          request_id: requestId,
          sender_user_id: currentUserId,
          message_text: cleanText,
          translated_text: cleanTranslated || null,
          target_language: cleanTranslated ? "translated" : null,
          message_type: "text",
        })
        .select("*")
        .single();

      if (error) throw error;

      if (data) {
        const saved = data as MessageRow;

        setMessages((prev) => {
          if (prev.some((item) => item.id === saved.id)) return prev;
          return [...prev, saved];
        });
      }

      setOriginalText("");
      setTranslatedText("");

      setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 150);
    } catch (error: any) {
      Alert.alert("Send failed", error?.message || "Could not send message.");
    } finally {
      setSending(false);
    }
  }
    async function uploadAndSendFile(
    fileUri: string,
    fileName: string,
    mimeType: string
  ) {
    try {
      if (!requestId || !currentUserId) return;

      setUploading(true);

      const base64 = await FileSystem.readAsStringAsync(fileUri, {
        encoding: FileSystem.EncodingType.Base64,
      });

      const arrayBuffer = decode(base64);
      const safeName = fileName.replace(/\s+/g, "_");
      const filePath = `${requestId}/${currentUserId}/${Date.now()}_${safeName}`;
      const attachmentType = getAttachmentType(mimeType, fileName);

      const { error: uploadError } = await supabase.storage
        .from(CHAT_BUCKET)
        .upload(filePath, arrayBuffer, {
          contentType: mimeType || "application/octet-stream",
          upsert: true,
        });

      if (uploadError) throw uploadError;

      const { data, error } = await supabase
        .from("transport_request_messages")
        .insert({
          request_id: requestId,
          sender_user_id: currentUserId,
          message_text: fileName,
          message_type: attachmentType,
          file_url: filePath,
          file_name: fileName,
          mime_type: mimeType,
          attachment_type: attachmentType,
        })
        .select("*")
        .single();

      if (error) throw error;

      if (data) {
        const saved = data as MessageRow;

        setMessages((prev) => {
          if (prev.some((item) => item.id === saved.id)) return prev;
          return [...prev, saved];
        });
      }

      setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 150);
    } catch (error: any) {
      Alert.alert("Upload failed", error?.message || "Could not upload file.");
    } finally {
      setUploading(false);
    }
  }

  async function handlePickMedia(media: PickedMedia) {
    try {
      const fileUri = media.uri;
      const fileName = media.name || `transport_file_${Date.now()}`;
      const mimeType = media.mimeType || "application/octet-stream";

      await uploadAndSendFile(fileUri, fileName, mimeType);
    } catch (error: any) {
      Alert.alert("Media failed", error?.message || "Could not send media.");
    }
  }

  async function openAttachment(item: MessageRow) {
    try {
      const url = await createChatFileUrl(item.file_url);
      if (!url) return;

      if (item.attachment_type === "audio") {
        await Audio.setAudioModeAsync({
          playsInSilentModeIOS: true,
          staysActiveInBackground: false,
        });

        const { sound } = await Audio.Sound.createAsync(
          { uri: url },
          { shouldPlay: true }
        );

        sound.setOnPlaybackStatusUpdate((status) => {
          if (!status.isLoaded) return;
          if (status.didJustFinish) {
            sound.unloadAsync();
          }
        });

        return;
      }

      await Linking.openURL(url);
    } catch {
      Alert.alert("Open failed", "Could not open this attachment.");
    }
  }

  function callPassengerOrDriver() {
    const phone = request?.customer_phone || request?.phone || provider?.phone;

    if (!phone) {
      Alert.alert(
        "No phone number",
        "No phone number is saved for this request."
      );
      return;
    }

    Linking.openURL(`tel:${phone}`);
  }

  const renderMessage = ({ item }: { item: MessageRow }) => {
    const mine = item.sender_user_id === currentUserId;
    const hasFile = !!item.file_url;
    const isImage = item.attachment_type === "image";

    return (
      <View
        style={[
          styles.messageWrap,
          mine ? styles.messageWrapMine : styles.messageWrapOther,
        ]}
      >
        <View
          style={[
            styles.bubble,
            mine ? styles.bubbleMine : styles.bubbleOther,
          ]}
        >
          {hasFile ? (
            <Pressable onPress={() => openAttachment(item)}>
              {isImage ? (
                <ChatImage filePath={item.file_url} />
              ) : (
                <View style={styles.fileCard}>
                  <Text style={styles.fileIcon}>
                    {item.attachment_type === "video"
                      ? "🎬"
                      : item.attachment_type === "audio"
                        ? "🎧"
                        : item.attachment_type === "pdf"
                          ? "📕"
                          : "📎"}
                  </Text>

                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.fileName,
                        mine && styles.fileNameMine,
                      ]}
                      numberOfLines={2}
                    >
                      {item.file_name || item.message_text || "Attachment"}
                    </Text>

                    <Text
                      style={[
                        styles.fileHint,
                        mine && styles.fileHintMine,
                      ]}
                    >
                      Tap to open
                    </Text>
                  </View>
                </View>
              )}
            </Pressable>
          ) : (
            <Text
              style={[
                styles.messageText,
                mine && styles.messageTextMine,
              ]}
            >
              {item.message_text || ""}
            </Text>
          )}

          {!!item.translated_text ? (
            <Text
              style={[
                styles.translatedText,
                mine && styles.translatedTextMine,
              ]}
            >
              {item.translated_text}
            </Text>
          ) : null}

          <Text
            style={[
              styles.timeText,
              mine && styles.timeTextMine,
            ]}
          >
            {formatTime(item.created_at)}
          </Text>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color="#3556a8" />
        <Text style={styles.loadingText}>Loading transport chat...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10}>
            <Text style={styles.backArrow}>‹</Text>
          </Pressable>

          <View style={styles.headerTextBox}>
            <Text style={styles.headerTitle}>Transport Chat</Text>
            <Text style={styles.headerSub}>
              {formatStatus(request?.status)} •{" "}
              {tripPickedUp
                ? "on the way to drop-off"
                : etaText
                  ? `${etaText} away`
                  : "waiting for driver location"}
            </Text>
          </View>

          <Pressable onPress={callPassengerOrDriver} style={styles.callButton}>
            <Text style={styles.callText}>Call</Text>
          </Pressable>
        </View>

        {screenMode !== "chat" ? (
          <View style={screenMode === "map" ? styles.mapFull : styles.mapHalf}>
            <MapView
              ref={mapRef}
              style={styles.map}
              initialRegion={initialRegion}
              showsUserLocation={false}
              showsMyLocationButton={false}
              loadingEnabled
              onPanDrag={() => setFollowingDriver(false)}
            >
              {routeCoords.length >= 2 ? (
                <Polyline
                  coordinates={routeCoords}
                  strokeWidth={6}
                  strokeColor={tripPickedUp ? "#3556a8" : "#16a34a"}
                />
              ) : null}

              {pickupCoordinate ? (
                <Marker coordinate={pickupCoordinate} title="">
                  <View style={styles.pickupPin}>
                    <Text style={styles.pinText}>P</Text>
                  </View>
                </Marker>
              ) : null}

              {dropoffCoordinate ? (
                <Marker coordinate={dropoffCoordinate} title="">
                  <View style={styles.dropoffPin}>
                    <Text style={styles.pinText}>D</Text>
                  </View>
                </Marker>
              ) : null}

              {providerCoordinate ? (
                <Marker
                  coordinate={providerCoordinate}
                  title=""
                  anchor={{ x: 0.5, y: 0.5 }}
                  flat
                >
                  <View
                    style={[
                      styles.driverCarMarker,
                      {
                        transform: [
                          { rotate: `${liveLocation?.heading || 0}deg` },
                        ],
                      },
                    ]}
                  >
                    <Image
                      source={require("../../../assets/images/berries-car-top.png")}
                      style={styles.driverCarImage}
                      resizeMode="contain"
                    />
                  </View>

                  <Callout tooltip>
                    <View style={styles.calloutBox}>
                      <Text style={styles.calloutName}>{providerName}</Text>
                      <Text style={styles.calloutText}>{vehicleText}</Text>

                      {!!vehicle?.plate_number ? (
                        <Text style={styles.calloutText}>{vehicle.plate_number}</Text>
                      ) : null}

                      {!!etaText && !tripPickedUp ? (
                        <Text style={styles.calloutEta}>{etaText} away</Text>
                      ) : null}
                    </View>
                  </Callout>
                </Marker>
              ) : null}
            </MapView>

            {!followingDriver ? (
              <Pressable
                onPress={() => {
                  setFollowingDriver(true);
                  if (visibleMapPoints.length >= 2) {
                    mapRef.current?.fitToCoordinates(visibleMapPoints, {
                      edgePadding: {
                        top: 70,
                        right: 45,
                        bottom: 90,
                        left: 45,
                      },
                      animated: true,
                    });
                  }
                }}
                style={styles.recenterButton}
              >
                <Text style={styles.recenterText}>Recenter</Text>
              </Pressable>
            ) : null}

            <View style={styles.modeRow}>
              <Pressable onPress={() => setScreenMode("split")} style={styles.modeButton}>
                <Text style={styles.modeText}>Split</Text>
              </Pressable>

              <Pressable onPress={() => setScreenMode("map")} style={styles.modeButton}>
                <Text style={styles.modeText}>Map full</Text>
              </Pressable>

              <Pressable onPress={() => setScreenMode("chat")} style={styles.modeButton}>
                <Text style={styles.modeText}>Chat full</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {screenMode !== "map" ? (
          <View style={screenMode === "chat" ? styles.chatFull : styles.chatHalf}>
            <FlatList
              ref={listRef}
              data={sortedMessages}
              keyExtractor={(item) => item.id}
              renderItem={renderMessage}
              contentContainerStyle={styles.messagesContainer}
              showsVerticalScrollIndicator={false}
              onContentSizeChange={() =>
                listRef.current?.scrollToEnd({ animated: true })
              }
            />

            <View style={styles.composerBox}>
              <ConversationHelper
                originalValue={originalText}
                onOriginalChange={setOriginalText}
                translatedValue={translatedText}
                onTranslatedChange={setTranslatedText}
                originalPlaceholder="Message..."
                translatedPlaceholder="Translation..."
                disabled={sending || uploading}
                initialTargetLang="en"
                onSendOriginal={(text) => sendMessage(text)}
                onSendTranslation={(text) => sendMessage(originalText, text)}
                onPickMedia={handlePickMedia}
                showTopControls
              />
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },

  safeArea: {
    flex: 1,
    backgroundColor: "#f7fbff",
  },

  center: {
    flex: 1,
    backgroundColor: "#f7fbff",
    alignItems: "center",
    justifyContent: "center",
  },

  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "800",
  },

  header: {
    minHeight: 58,
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.18)",
    backgroundColor: "rgba(255,255,255,0.92)",
  },

  backArrow: {
    fontSize: 24,
    color: "#1e293b",
    fontWeight: "400",
    marginRight: 12,
  },

  headerTextBox: {
    flex: 1,
  },

  headerTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0f172a",
  },

  headerSub: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
  },

  callButton: {
    backgroundColor: "#3556a8",
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },

  callText: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "900",
  },

  mapHalf: {
    height: "40%",
    backgroundColor: "#dbeafe",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(148,163,184,0.18)",
    overflow: "hidden",
  },

  mapFull: {
    flex: 1,
    backgroundColor: "#dbeafe",
    overflow: "hidden",
  },

  map: {
    ...StyleSheet.absoluteFillObject,
  },

  pickupPin: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#16a34a",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },

  dropoffPin: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#dc2626",
    borderWidth: 3,
    borderColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },

  pinText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "900",
  },

  driverCarMarker: {
    width: 50,
    height: 50,
    alignItems: "center",
    justifyContent: "center",
  },

  driverCarImage: {
    width: 50,
    height: 50,
  },

  calloutBox: {
    width: 210,
    borderRadius: 16,
    backgroundColor: "#ffffff",
    padding: 12,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.55)",
  },

  calloutName: {
    color: "#0f172a",
    fontSize: 14,
    fontWeight: "900",
  },

  calloutText: {
    marginTop: 3,
    color: "#475569",
    fontSize: 11,
    fontWeight: "700",
  },

  calloutEta: {
    marginTop: 7,
    color: "#16a34a",
    fontSize: 12,
    fontWeight: "900",
  },

  recenterButton: {
    position: "absolute",
    right: 12,
    top: 12,
    backgroundColor: "#ffffff",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.45)",
  },

  recenterText: {
    color: "#3556a8",
    fontSize: 11,
    fontWeight: "900",
  },

  modeRow: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 10,
    flexDirection: "row",
    gap: 8,
  },

  modeButton: {
    flex: 1,
    minHeight: 34,
    borderRadius: 999,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.45)",
  },

  modeText: {
    fontSize: 11,
    fontWeight: "900",
    color: "#3556a8",
  },

  chatHalf: {
    flex: 1,
  },

  chatFull: {
    flex: 1,
  },

  messagesContainer: {
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 16,
  },

  messageWrap: {
    width: "100%",
    marginBottom: 10,
  },

  messageWrapMine: {
    alignItems: "flex-end",
  },

  messageWrapOther: {
    alignItems: "flex-start",
  },

  bubble: {
    maxWidth: "82%",
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },

  bubbleMine: {
    backgroundColor: "#3556a8",
    borderBottomRightRadius: 6,
  },

  bubbleOther: {
    backgroundColor: "#ffffff",
    borderBottomLeftRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
  },

  messageText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#0f172a",
    lineHeight: 18,
  },

  messageTextMine: {
    color: "#ffffff",
  },

  chatImage: {
    width: 210,
    height: 160,
    borderRadius: 14,
    backgroundColor: "#e2e8f0",
  },

  imageLoadingBox: {
    width: 210,
    height: 120,
    borderRadius: 14,
    backgroundColor: "rgba(226,232,240,0.8)",
    alignItems: "center",
    justifyContent: "center",
  },

  imageLoadingText: {
    color: "#64748b",
    fontSize: 11,
    fontWeight: "800",
  },

  fileCard: {
    minWidth: 200,
    maxWidth: 230,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  fileIcon: {
    fontSize: 24,
  },

  fileName: {
    color: "#0f172a",
    fontSize: 12,
    fontWeight: "900",
    lineHeight: 16,
  },

  fileNameMine: {
    color: "#ffffff",
  },

  fileHint: {
    marginTop: 2,
    color: "#64748b",
    fontSize: 10,
    fontWeight: "800",
  },

  fileHintMine: {
    color: "rgba(255,255,255,0.75)",
  },

  translatedText: {
    marginTop: 5,
    paddingTop: 5,
    borderTopWidth: 1,
    borderTopColor: "rgba(148,163,184,0.25)",
    fontSize: 11,
    fontWeight: "700",
    color: "#64748b",
    lineHeight: 16,
  },

  translatedTextMine: {
    color: "rgba(255,255,255,0.82)",
    borderTopColor: "rgba(255,255,255,0.22)",
  },

  timeText: {
    marginTop: 5,
    fontSize: 9,
    fontWeight: "800",
    color: "#94a3b8",
    alignSelf: "flex-end",
  },

  timeTextMine: {
    color: "rgba(255,255,255,0.7)",
  },

  composerBox: {
    paddingHorizontal: 10,
    paddingTop: 6,
    paddingBottom: Platform.OS === "ios" ? 10 : 8,
    backgroundColor: "rgba(255,255,255,0.96)",
    borderTopWidth: 1,
    borderTopColor: "rgba(148,163,184,0.18)",
  },
});