import { useRouter } from "expo-router";
import {
  Briefcase,
  Car,
  CreditCard,
  Film,
  Flame,
  Landmark,
  MessageCircle,
  Mic2,
  Plane,
  Radio,
  ShoppingBag,
  TrendingUp,
  UtensilsCrossed,
} from "lucide-react-native";
import React, { useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

type Room = {
  key: string;
  title: string;
  subtitle: string;
  href?: string;
  live?: boolean;
  icon: React.ReactNode;
};

export default function MallScreen() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const rooms: Room[] = useMemo(
    () => [
      {
        key: "dating",
        title: "Dating",
        subtitle: "Match & chat",
        href: "/rooms/dating",
        live: true,
        icon: <Flame size={20} color="#5b5b5b" />,
      },
      {
        key: "chatting",
        title: "Chatting",
        subtitle: "Translate + chat",
        href: "/rooms/chatting",
        live: true,
        icon: <MessageCircle size={20} color="#5b5b5b" />,
      },
      {
        key: "bank",
        title: "Bank",
        subtitle: "Wallet & balance",
        icon: <Landmark size={20} color="#5b5b5b" />,
      },
      {
        key: "pay",
        title: "Pay",
        subtitle: "Send money",
        icon: <CreditCard size={20} color="#5b5b5b" />,
      },
      {
        key: "invest",
        title: "Invest",
        subtitle: "Grow money",
        icon: <TrendingUp size={20} color="#5b5b5b" />,
      },
      {
        key: "shop",
        title: "Shop",
        subtitle: "Buy & sell",
        icon: <ShoppingBag size={20} color="#5b5b5b" />,
      },
      {
        key: "stream",
        title: "Stream",
        subtitle: "Live & videos",
        icon: <Radio size={20} color="#5b5b5b" />,
      },
      {
        key: "cinema",
        title: "Cinema",
        subtitle: "Movies room",
        icon: <Film size={20} color="#5b5b5b" />,
      },
      {
        key: "drive",
        title: "Drive",
        subtitle: "Transport",
        icon: <Car size={20} color="#5b5b5b" />,
      },
      {
        key: "order",
        title: "Order",
        subtitle: "Food & delivery",
        icon: <UtensilsCrossed size={20} color="#5b5b5b" />,
      },
      {
        key: "work",
        title: "Work",
        subtitle: "Company & staff",
        href: "/rooms/work",
        icon: <Briefcase size={20} color="#5b5b5b" />,
      },
      {
        key: "transit",
        title: "Transit",
        subtitle: "Trips & documents",
        href: "/rooms/transit",
        icon: <Plane size={20} color="#5b5b5b" />,
      },
      {
        key: "stage",
        title: "Berries Stage",
        subtitle: "Creators & rooms",
        icon: <Mic2 size={20} color="#5b5b5b" />,
      },
    ],
    []
  );

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rooms;
    return rooms.filter(
      (room) =>
        room.title.toLowerCase().includes(s) ||
        room.subtitle.toLowerCase().includes(s)
    );
  }, [q, rooms]);

  const columns = width >= 1000 ? 3 : 2;
  const padding = 16;
  const gap = 14;
  const available = width - padding * 2 - gap * (columns - 1);
  const cardWidth = available / columns;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f8f8f9" }}>
      <FlatList
        data={filtered}
        key={columns}
        numColumns={columns}
        keyExtractor={(item) => item.key}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: padding,
          paddingTop: 14,
          paddingBottom: insets.bottom + 24,
        }}
        columnWrapperStyle={columns > 1 ? { gap } : undefined}
        ListHeaderComponent={
          <View style={{ marginBottom: 14 }}>
            <Text style={{ fontSize: 30, fontWeight: "900", color: "#111827" }}>
              Welcome to Berries Mall
            </Text>
            <Text style={{ marginTop: 4, fontSize: 16, color: "#6b7280" }}>
              Choose a room to enter.
            </Text>

            <View
              style={{
                marginTop: 14,
                borderWidth: 1,
                borderColor: "#e5e7eb",
                backgroundColor: "#ffffff",
                borderRadius: 18,
                paddingHorizontal: 14,
                paddingVertical: 12,
              }}
            >
              <TextInput
                value={q}
                onChangeText={setQ}
                placeholder="Search rooms... (Dating, Chatting, Shop...)"
                placeholderTextColor="#9ca3af"
                style={{ fontSize: 16, color: "#111827" }}
              />
            </View>
          </View>
        }
        renderItem={({ item }) => {
          const comingSoon = !item.href;

          return (
            <Pressable
              onPress={() => {
                if (item.href) router.push(item.href as any);
              }}
              style={{
                width: cardWidth,
                backgroundColor: "#ffffff",
                borderWidth: 1,
                borderColor: "#ececec",
                borderRadius: 24,
                padding: 18,
                minHeight: 155,
                marginBottom: gap,
                opacity: comingSoon ? 0.6 : 1,
              }}
            >
              <View
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 16,
                  backgroundColor: "#f3f4f6",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {item.icon}
              </View>

              <Text
                style={{
                  marginTop: 16,
                  fontSize: 18,
                  fontWeight: "900",
                  color: "#111827",
                }}
                numberOfLines={1}
              >
                {item.title}
              </Text>

              <Text
                style={{
                  marginTop: 4,
                  fontSize: 15,
                  color: "#6b7280",
                  fontWeight: "600",
                }}
                numberOfLines={2}
              >
                {item.subtitle}
              </Text>

              <View style={{ marginTop: 14 }}>
                {item.live ? (
                  <View
                    style={{
                      alignSelf: "flex-start",
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 999,
                      backgroundColor: "#e9f8ea",
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "900", color: "#3d7b48" }}>
                      LIVE
                    </Text>
                  </View>
                ) : comingSoon ? (
                  <View
                    style={{
                      alignSelf: "flex-start",
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                      borderRadius: 999,
                      backgroundColor: "#f3f4f6",
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "900", color: "#7c7c86" }}>
                      SOON
                    </Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        }}
        ListFooterComponent={
          <Text
            style={{
              marginTop: 8,
              fontSize: 14,
              color: "#6b7280",
              fontWeight: "700",
            }}
          >
            Tip: Dating is just one room. Public chats will stay outside Dating.
          </Text>
        }
      />
    </SafeAreaView>
  );
}