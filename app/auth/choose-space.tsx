import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../src/lib/supabase";

const Icon = MaterialCommunityIcons as any;

type SpaceKey =
  | "chat"
  | "berries_services"
  | "berries_admin"
  | "company"
  | "buyer"
  | "seller"
  | "job_seeker"
  | "deliverer";

type SpaceOption = {
  key: SpaceKey;
  label: string;
  icon: string;
  ownerOnly?: boolean;
};

const BASE_SPACE_OPTIONS: SpaceOption[] = [
  { key: "chat", label: "Chat", icon: "chat-processing-outline" },
  { key: "berries_services", label: "Berries Services", icon: "apps" },
  { key: "company", label: "Company", icon: "office-building-outline" },
  { key: "buyer", label: "Buyer", icon: "cart-outline" },
  { key: "seller", label: "Seller", icon: "storefront-outline" },
  { key: "deliverer", label: "Deliverer", icon: "truck-delivery-outline" },
  { key: "job_seeker", label: "Job Seeker", icon: "briefcase-search-outline" },
];

const OWNER_SPACE_OPTION: SpaceOption = {
  key: "berries_admin",
  label: "Berries Owner",
  icon: "shield-crown",
  ownerOnly: true,
};

function SpaceRow({
  icon,
  label,
  onPress,
  loading = false,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  loading?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => [
        styles.spaceRow,
        pressed && { opacity: 0.88 },
        loading && { opacity: 0.72 },
      ]}
    >
      <View style={styles.spaceRowLeft}>
        <View style={styles.rowIconCircle}>
          <Icon name={icon} size={17} color="#111827" />
        </View>
        <Text style={styles.spaceRowLabel}>{label}</Text>
      </View>

      {loading ? (
        <ActivityIndicator size="small" color="#081534" />
      ) : (
        <Icon name="chevron-right" size={22} color="#64748b" />
      )}
    </Pressable>
  );
}

export default function ChooseSpaceScreen() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [loadingKey, setLoadingKey] = useState<SpaceKey | null>(null);
  const [checkingOwner, setCheckingOwner] = useState(true);
  const [isOwner, setIsOwner] = useState(false);

  const rotateAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 16000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    ).start();
  }, [rotateAnim]);

  const rotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });

  const counterRotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "-360deg"],
  });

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

  const checkOwnerAccess = useCallback(async () => {
    try {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        setIsOwner(false);
        return;
      }

      const email = String(user.email || "").toLowerCase();

      const { data, error } = await supabase
        .from("berries_owner_users")
        .select("id,role,active,user_id,email")
        .or(`user_id.eq.${user.id},email.eq.${email}`)
        .eq("role", "owner")
        .neq("active", false)
        .limit(1);

      if (error) {
        setIsOwner(false);
        return;
      }

      setIsOwner(Boolean(data?.length));
    } catch {
      setIsOwner(false);
    } finally {
      setCheckingOwner(false);
    }
  }, []);

  useEffect(() => {
    checkOwnerAccess();
  }, [checkOwnerAccess]);

  const spaceOptions = useMemo(() => {
    return isOwner ? [OWNER_SPACE_OPTION, ...BASE_SPACE_OPTIONS] : BASE_SPACE_OPTIONS;
  }, [isOwner]);

  const activeLabel = useMemo(() => {
    if (!loadingKey) return "Open a space";
    return spaceOptions.find((item) => item.key === loadingKey)?.label || "Opening...";
  }, [loadingKey, spaceOptions]);

  const openChat = async () => {
    setMenuOpen(false);
    router.push("/company-stack/chat");
  };

  const openBerriesServices = async () => {
    setMenuOpen(false);
    router.push("/company-stack/berries-services");
  };

  const openBerriesAdmin = async () => {
    try {
      setLoadingKey("berries_admin");

      const user = await getCurrentUser();
      if (!user) return;

      const email = String(user.email || "").toLowerCase();

      const { data, error } = await supabase
        .from("berries_owner_users")
        .select("id,role,active")
        .or(`user_id.eq.${user.id},email.eq.${email}`)
        .eq("role", "owner")
        .neq("active", false)
        .limit(1);

      if (error || !data?.length) {
        Alert.alert("Owner access only", "This area is only visible and accessible to the Berries owner.");
        return;
      }

      setMenuOpen(false);
      router.push("/company-stack/berries-admin");
    } catch (err: any) {
      Alert.alert("Berries Administration", err?.message || "Could not open Berries Administration.");
    } finally {
      setLoadingKey(null);
      setMenuOpen(false);
    }
  };

  const openCompany = async () => {
    setMenuOpen(false);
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

      router.push(data ? "/marketplace" : "/auth/buyer-profile");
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

      router.push(data ? "/marketplace/individual-seller" : "/auth/seller-profile");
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

      router.push(data ? "/company-stack/delivery-driver" : "/company-stack/delivery-profile");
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
    if (key === "chat") return openChat();
    if (key === "berries_services") return openBerriesServices();
    if (key === "berries_admin") return openBerriesAdmin();
    if (key === "company") return openCompany();
    if (key === "buyer") return openBuyer();
    if (key === "seller") return openSeller();
    if (key === "deliverer") return openDeliverer();
    return openJobSeeker();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.topBrand}>Berries</Text>

        <View style={styles.circleStage}>
          <View style={styles.centerCircle}>
            <Text style={styles.centerTitle}>Welcome</Text>
            <Text style={styles.centerSub}>Berries</Text>
          </View>

          <Animated.View style={[styles.orbitRing, { transform: [{ rotate }] }]}>
            {spaceOptions.map((item, index) => {
              const angle = (index / spaceOptions.length) * Math.PI * 2;
              const radius = 112;
              const x = Math.cos(angle) * radius;
              const y = Math.sin(angle) * radius;

              return (
                <Pressable
                  key={item.key}
                  onPress={() => handleOpen(item.key)}
                  disabled={!!loadingKey || checkingOwner}
                  style={[
                    styles.orbitIcon,
                    item.ownerOnly && styles.ownerOrbitIcon,
                    {
                      transform: [
                        { translateX: x },
                        { translateY: y },
                      ],
                    },
                  ]}
                >
                  <Animated.View style={{ transform: [{ rotate: counterRotate }] }}>
                    <Icon
                      name={item.icon}
                      size={22}
                      color={item.ownerOnly ? "#ffffff" : "#111827"}
                    />
                  </Animated.View>
                </Pressable>
              );
            })}
          </Animated.View>
        </View>

        <View style={styles.dropdownBlock}>
          <Pressable
            onPress={() => setMenuOpen((prev) => !prev)}
            disabled={!!loadingKey || checkingOwner}
            style={({ pressed }) => [
              styles.dropdownButton,
              pressed && { opacity: 0.92 },
            ]}
          >
            <Text style={styles.dropdownButtonText}>
              {checkingOwner ? "Checking spaces..." : loadingKey ? activeLabel : "Choose a space"}
            </Text>

            {loadingKey || checkingOwner ? (
              <ActivityIndicator size="small" color="#081534" />
            ) : (
              <Icon
                name={menuOpen ? "chevron-up" : "chevron-down"}
                size={23}
                color="#64748b"
              />
            )}
          </Pressable>

          {menuOpen ? (
            <View style={styles.dropdownMenu}>
              {spaceOptions.map((item) => (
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
    paddingTop: 10,
    paddingBottom: 30,
    alignItems: "center",
  },
  topBrand: {
    fontSize: 15,
    fontWeight: "900",
    color: "#111827",
    marginTop: 4,
    marginBottom: 22,
    letterSpacing: 0.5,
  },
  circleStage: {
    width: 320,
    height: 320,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  centerCircle: {
    width: 158,
    height: 158,
    borderRadius: 79,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  centerTitle: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
  },
  centerSub: {
    marginTop: 2,
    fontSize: 26,
    fontWeight: "900",
    color: "#111827",
  },
  orbitRing: {
    position: "absolute",
    width: 1,
    height: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  orbitIcon: {
    position: "absolute",
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
  },
  ownerOrbitIcon: {
    backgroundColor: "#111827",
    borderColor: "#111827",
  },
  dropdownBlock: {
    width: "100%",
    marginTop: 4,
  },
  dropdownButton: {
    minHeight: 58,
    borderRadius: 20,
    backgroundColor: "#ffffff",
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
    fontSize: 17,
    fontWeight: "900",
  },
  dropdownMenu: {
    marginTop: 12,
    gap: 10,
  },
  spaceRow: {
    minHeight: 62,
    borderRadius: 20,
    backgroundColor: "#ffffff",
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
  rowIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: "#d1d5db",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#f9fafb",
  },
  spaceRowLabel: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
  },
});
