import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type SpaceKey =
  | "chat"
  | "transport"
  | "company"
  | "buyer"
  | "seller"
  | "job_seeker"
  | "deliverer";

type SpaceOption = {
  key: SpaceKey;
  label: string;
  icon: string;
};

const SPACE_OPTIONS: SpaceOption[] = [
  { key: "chat", label: "Chat", icon: "💬" },
  { key: "transport", label: "Transport", icon: "🚗" },
  { key: "company", label: "Enter Company", icon: "🏢" },
  { key: "buyer", label: "Buyer", icon: "🛍️" },
  { key: "seller", label: "Seller", icon: "🏪" },
  { key: "deliverer", label: "Deliverer", icon: "🚚" },
  { key: "job_seeker", label: "Job Seeker", icon: "💼" },
];

function SpaceRow({
  icon,
  label,
  onPress,
  loading = false,
  danger = false,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  loading?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => [
        styles.spaceRow,
        pressed && { opacity: 0.88 },
        loading && { opacity: 0.72 },
        danger && { borderColor: "#fecaca" },
      ]}
    >
      <View style={styles.spaceRowLeft}>
        <Text style={styles.spaceRowIcon}>{icon}</Text>
        <Text style={styles.spaceRowLabel}>{label}</Text>
      </View>

      {loading ? (
        <ActivityIndicator size="small" color="#081534" />
      ) : (
        <Text style={styles.spaceRowArrow}>›</Text>
      )}
    </Pressable>
  );
}

export default function ChooseSpaceScreen() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [loadingKey, setLoadingKey] = useState<SpaceKey | null>(null);

  const activeLabel = useMemo(() => {
    if (!loadingKey) return "Open a space";
    return SPACE_OPTIONS.find((item) => item.key === loadingKey)?.label || "Opening...";
  }, [loadingKey]);

  const getCurrentUser = async () => {
    const { data: authData, error: authError } = await supabase.auth.getUser();

    if (authError) {
      Alert.alert("Auth error", authError.message);
      return null;
    }

    const user = authData.user;

    if (!user) {
      Alert.alert("Error", "No logged in user found.");
      return null;
    }

    return user;
  };

  const openChat = async () => {
    setMenuOpen(false);
    router.push("/company-stack/chat");
  };

  const openTransport = async () => {
    setMenuOpen(false);
    router.push("/company-stack/transport");
  };
    const openCompany = async () => {
    router.push("/auth/company-entry");
  };

  const openBuyer = async () => {
    try {
      setLoadingKey("buyer");

      const user = await getCurrentUser();
      if (!user) return;

      const { data, error } = await supabase
        .from("buyer_profiles")
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        Alert.alert("Buyer profile error", error.message);
        return;
      }

      if (data) {
        router.push("/marketplace");
      } else {
        router.push("/auth/buyer-profile");
      }
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not open buyer space.");
    } finally {
      setLoadingKey(null);
      setMenuOpen(false);
    }
  };

  const openSeller = async () => {
    try {
      setLoadingKey("seller");

      const user = await getCurrentUser();
      if (!user) return;

      const { data, error } = await supabase
        .from("seller_profiles")
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        Alert.alert("Seller profile error", error.message);
        return;
      }

      if (data) {
        router.push("/marketplace/individual-seller");
      } else {
        router.push("/auth/seller-profile");
      }
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not open seller space.");
    } finally {
      setLoadingKey(null);
      setMenuOpen(false);
    }
  };

  const openDeliverer = async () => {
    try {
      setLoadingKey("deliverer");

      const user = await getCurrentUser();
      if (!user) return;

      const { data, error } = await supabase
        .from("delivery_profiles")
        .select("id, verification_status")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        Alert.alert("Deliverer profile error", error.message);
        return;
      }

      if (data) {
        router.push("/company-stack/delivery-driver");
      } else {
        router.push("/company-stack/delivery-profile");
      }
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not open deliverer space.");
    } finally {
      setLoadingKey(null);
      setMenuOpen(false);
    }
  };
    const openJobSeeker = async () => {
    try {
      setLoadingKey("job_seeker");

      const user = await getCurrentUser();
      if (!user) return;

      const { error } = await supabase
        .from("job_profiles")
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) {
        Alert.alert("Job seeker profile error", error.message);
        return;
      }

      router.push("/job-seeker");
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Could not open job seeker space.");
    } finally {
      setLoadingKey(null);
      setMenuOpen(false);
    }
  };

  const handleOpen = async (key: SpaceKey) => {
    if (key === "chat") {
      await openChat();
      return;
    }

    if (key === "transport") {
      await openTransport();
      return;
    }

    if (key === "company") {
      setMenuOpen(false);
      await openCompany();
      return;
    }

    if (key === "buyer") {
      await openBuyer();
      return;
    }

    if (key === "seller") {
      await openSeller();
      return;
    }

    if (key === "deliverer") {
      await openDeliverer();
      return;
    }

    await openJobSeeker();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.heroWrap}>
          <Text style={styles.heroBerry}>🍓</Text>
          <Text style={styles.heroTitle}>Welcome to Berries</Text>
          <Text style={styles.heroBerry}>🍓</Text>
        </View>

        <View style={styles.quickIconsRow}>
          {SPACE_OPTIONS.map((item) => {
            const active = loadingKey === item.key;

            return (
              <Pressable
                key={item.key}
                onPress={() => handleOpen(item.key)}
                disabled={!!loadingKey}
                style={({ pressed }) => [
                  styles.quickIconButton,
                  pressed && { opacity: 0.88 },
                  active && styles.quickIconButtonActive,
                ]}
              >
                <Text style={styles.quickIconEmoji}>{item.icon}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.dropdownBlock}>
          <Pressable
            onPress={() => setMenuOpen((prev) => !prev)}
            disabled={!!loadingKey}
            style={({ pressed }) => [
              styles.dropdownButton,
              pressed && { opacity: 0.92 },
            ]}
          >
            <Text style={styles.dropdownButtonText}>
              {loadingKey ? activeLabel : "Choose a space"}
            </Text>

            {loadingKey ? (
              <ActivityIndicator size="small" color="#081534" />
            ) : (
              <Text style={styles.dropdownArrow}>{menuOpen ? "▲" : "▼"}</Text>
            )}
          </Pressable>
                    {menuOpen ? (
            <View style={styles.dropdownMenu}>
              {SPACE_OPTIONS.map((item) => (
                <SpaceRow
                  key={item.key}
                  icon={item.icon}
                  label={item.label}
                  onPress={() => handleOpen(item.key)}
                  loading={loadingKey === item.key}
                />
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f4f6",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 30,
  },
  heroWrap: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginBottom: 22,
  },
  heroBerry: {
    fontSize: 26,
  },
  heroTitle: {
    fontSize: 34,
    fontWeight: "900",
    color: "#0f172a",
    textAlign: "center",
  },
  quickIconsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 12,
    marginBottom: 18,
    flexWrap: "wrap",
  },
  quickIconButton: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.78)",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
  },
  quickIconButtonActive: {
    borderColor: "#081534",
    backgroundColor: "rgba(219,234,254,0.8)",
  },
  quickIconEmoji: {
    fontSize: 26,
  },
  dropdownBlock: {
    marginTop: 6,
  },
  dropdownButton: {
    minHeight: 62,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.78)",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dropdownButtonText: {
    flex: 1,
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
  },
  dropdownArrow: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "900",
    marginLeft: 12,
  },
  dropdownMenu: {
    marginTop: 12,
    gap: 10,
  },
  spaceRow: {
    minHeight: 64,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.78)",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  spaceRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
  },
  spaceRowIcon: {
    fontSize: 22,
  },
  spaceRowLabel: {
    color: "#111827",
    fontSize: 17,
    fontWeight: "900",
  },
  spaceRowArrow: {
    color: "#64748b",
    fontSize: 24,
    fontWeight: "700",
    marginLeft: 10,
  },
});