// app/company-stack/berries-services/register.tsx
// UNIVERSAL PROVIDER REGISTRATION HUB
// User first chooses which service they want to register as a provider for,
// then is redirected to that service's specific registration screen.

import { MaterialCommunityIcons } from "@expo/vector-icons";
const Icon = MaterialCommunityIcons as any;

import { router } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";

const { width } = Dimensions.get("window");
const COLUMN_COUNT = 2;
const GAP = 12;
const PADDING = 14;
const CARD_WIDTH = (width - PADDING * 2 - GAP * (COLUMN_COUNT - 1)) / COLUMN_COUNT;

const BLUE = "#0f67ff";
const DARK = "#111827";
const MUTED = "#64748b";
const BG = "#f7fbff";
const CARD_BG = "#ffffff";
const BORDER = "#dbeafe";
const GREEN = "#10b981";
const AMBER = "#f59e0b";

// ── Service registration definitions ──────────────────────────
type RegisterableService = {
  key: string;
  title: string;
  icon: string;
  color: string;
  description: string;
  registerPath: string;
  requirements: string[];
};

const REGISTERABLE_SERVICES: RegisterableService[] = [
  {
    key: "ride",
    title: "Ride Driver",
    icon: "car-outline",
    color: "#16a34a",
    description: "Drive passengers and earn money on your schedule.",
    registerPath: "/company-stack/berries-services/ride/provider/register",
    requirements: [
      "Valid driver's license",
      "Vehicle registration",
      "Clean background check",
      "Vehicle photos (front, back, sides, interior)",
      "Profile photo",
    ],
  },
  {
    key: "plumbing",
    title: "Plumber",
    icon: "pipe-wrench",
    color: "#0f67ff",
    description: "Provide plumbing services to customers nearby.",
    registerPath: "/company-stack/berries-services/plumbing/provider/register",
    requirements: [
      "Plumbing experience",
      "Basic tools",
      "Service area location",
      "Phone number",
    ],
  },
  {
    key: "private-teacher",
    title: "Private Teacher",
    icon: "account-school-outline",
    color: "#7c3aed",
    description: "Teach students online or in-person in your subject.",
    registerPath: "/company-stack/berries-services/private-teacher/teacher/register",
    requirements: [
      "Subject expertise",
      "Teaching experience",
      "Verification documents",
      "Hourly rate setup",
    ],
  },
  {
    key: "electrician",
    title: "Electrician",
    icon: "lightning-bolt-outline",
    color: "#7c3aed",
    description: "Offer electrical repair and installation services.",
    registerPath: "/company-stack/berries-services/electrician/provider/register",
    requirements: [
      "Electrical certification",
      "Experience in electrical work",
      "Service tools",
      "Insurance recommended",
    ],
  },
  {
    key: "cleaning",
    title: "Cleaner",
    icon: "broom",
    color: "#f59e0b",
    description: "Provide cleaning services for homes and offices.",
    registerPath: "/company-stack/berries-services/cleaning/provider/register",
    requirements: [
      "Cleaning experience",
      "Basic supplies",
      "Reliable transportation",
    ],
  },
  {
    key: "mechanic",
    title: "Mechanic",
    icon: "wrench-outline",
    color: "#8b5cf6",
    description: "Repair and maintain vehicles for customers.",
    registerPath: "/company-stack/berries-services/mechanic/provider/register",
    requirements: [
      "Mechanical certification",
      "Workshop or mobile tools",
      "Experience with various vehicles",
    ],
  },
  {
    key: "gardening",
    title: "Gardener",
    icon: "flower-outline",
    color: "#22c55e",
    description: "Provide gardening and landscaping services.",
    registerPath: "/company-stack/berries-services/gardening/provider/register",
    requirements: [
      "Gardening experience",
      "Basic tools and equipment",
      "Plant knowledge",
    ],
  },
  {
    key: "nursing",
    title: "Nurse",
    icon: "stethoscope",
    color: "#ef4444",
    description: "Provide nursing care and medical assistance.",
    registerPath: "/company-stack/berries-services/nursing/provider/register",
    requirements: [
      "Nursing license/certification",
      "Medical experience",
      "First aid certification",
    ],
  },
  {
    key: "babysitting",
    title: "Babysitter",
    icon: "baby-face-outline",
    color: "#f59e0b",
    description: "Care for children in a safe environment.",
    registerPath: "/company-stack/berries-services/babysitting/provider/register",
    requirements: [
      "Childcare experience",
      "Background check",
      "First aid knowledge",
      "References",
    ],
  },
  {
    key: "delivery",
    title: "Delivery Driver",
    icon: "package-variant-closed",
    color: "#0f67ff",
    description: "Deliver packages and goods to customers.",
    registerPath: "/company-stack/berries-services/delivery/provider/register",
    requirements: [
      "Valid driver's license",
      "Vehicle (car, motorcycle, or bicycle)",
      "Smartphone with GPS",
    ],
  },
  {
    key: "ambulance",
    title: "Ambulance Driver",
    icon: "ambulance",
    color: "#ef4444",
    description: "Provide emergency and non-emergency medical transport.",
    registerPath: "/company-stack/berries-services/ambulance/provider/register",
    requirements: [
      "Valid driver's license",
      "Medical transport certification",
      "First aid & CPR certified",
      "Clean driving record",
    ],
  },
  {
    key: "bus",
    title: "Bus Driver",
    icon: "bus",
    color: "#0891b2",
    description: "Drive buses for routes, charters, and events.",
    registerPath: "/company-stack/berries-services/bus/provider/register",
    requirements: [
      "Commercial driver's license (CDL)",
      "Passenger endorsement",
      "Clean driving record",
      "Customer service skills",
    ],
  },
  {
    key: "education",
    title: "Educator",
    icon: "school-outline",
    color: "#8b5cf6",
    description: "Teach academic subjects, skills, and tutoring.",
    registerPath: "/company-stack/berries-services/education/provider/register",
    requirements: [
      "Teaching certification or degree",
      "Subject expertise",
      "Lesson planning skills",
      "Background check",
    ],
  },
  {
    key: "logistics",
    title: "Logistics Provider",
    icon: "warehouse",
    color: "#7c3aed",
    description: "Manage freight, warehousing, and supply chain.",
    registerPath: "/company-stack/berries-services/logistics/provider/register",
    requirements: [
      "Logistics experience",
      "Warehouse or fleet access",
      "Inventory management skills",
      "Insurance coverage",
    ],
  },
  {
    key: "motorcycle",
    title: "Motorcycle Rider",
    icon: "motorbike",
    color: "#ea580c",
    description: "Fast deliveries and transport on motorcycle.",
    registerPath: "/company-stack/berries-services/motorcycle/provider/register",
    requirements: [
      "Motorcycle license",
      "Own motorcycle",
      "Safety gear",
      "Smartphone with GPS mount",
    ],
  },
  {
    key: "towing",
    title: "Tow Truck Driver",
    icon: "tow-truck",
    color: "#f59e0b",
    description: "Provide towing and roadside assistance.",
    registerPath: "/company-stack/berries-services/towing/provider/register",
    requirements: [
      "Valid driver's license",
      "Tow truck or flatbed",
      "Towing equipment",
      "Roadside assistance experience",
    ],
  },
  {
    key: "truck",
    title: "Truck Driver",
    icon: "truck-outline",
    color: "#475569",
    description: "Haul freight and cargo for businesses.",
    registerPath: "/company-stack/berries-services/truck/provider/register",
    requirements: [
      "Commercial driver's license (CDL)",
      "Heavy vehicle experience",
      "Clean driving record",
      "Cargo handling knowledge",
    ],
  },
];

export default function UniversalRegisterScreen() {
  const [loading, setLoading] = useState(true);
  const [existingProfiles, setExistingProfiles] = useState<Set<string>>(new Set());

  // ── Check which services the user is already registered for ──
  const checkExistingProfiles = useCallback(async () => {
    try {
      setLoading(true);
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      if (!userId) {
        setLoading(false);
        return;
      }

      const alreadyRegistered = new Set<string>();

      // Check plumbing
      const { data: plumbingProfile } = await supabase
        .from("plumbing_provider_profiles")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();
      if (plumbingProfile?.id) alreadyRegistered.add("plumbing");

      // Check ride
      const { data: rideProfile } = await supabase
        .from("transport_provider_profiles")
        .select("id")
        .eq("user_id", userId)
        .eq("provider_type", "ride_driver")
        .maybeSingle();
      if (rideProfile?.id) alreadyRegistered.add("ride");

      // Check teacher
      const { data: teacherProfile } = await supabase
        .from("berries_teacher_profiles")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();
      if (teacherProfile?.id) alreadyRegistered.add("private-teacher");

      setExistingProfiles(alreadyRegistered);
    } catch {
      // non-critical
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkExistingProfiles();
  }, [checkExistingProfiles]);

  // ── Handle tapping a service ──
  const handleServicePress = useCallback(
    (service: RegisterableService) => {
      if (existingProfiles.has(service.key)) {
        Alert.alert(
          "Already Registered",
          `You already have a ${service.title} profile. Would you like to go to your dashboard?`,
          [
            { text: "Cancel", style: "cancel" },
            {
              text: "Go to Dashboard",
              onPress: () => {
                const dashboardMap: Record<string, string> = {
                  ride: "/company-stack/berries-services/ride/provider/dashboard",
                  plumbing: "/company-stack/berries-services/plumbing/provider/dashboard",
                  "private-teacher": "/company-stack/berries-services/private-teacher/teacher",
                };
                const dashPath = dashboardMap[service.key];
                if (dashPath) {
                  router.replace(dashPath as any);
                }
              },
            },
          ]
        );
        return;
      }
      router.push(service.registerPath as any);
    },
    [existingProfiles]
  );

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={BLUE} />
          <Text style={styles.loadingText}>Checking your profiles...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={DARK} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Become a Provider</Text>
          <Text style={styles.headerSub}>Choose a service to register for</Text>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Info Banner */}
        <View style={styles.infoBanner}>
          <Icon name="information-outline" size={20} color={BLUE} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>How it works</Text>
            <Text style={styles.infoText}>
              Choose a service below, complete your provider profile with the required
              documents, and start receiving requests from customers.
            </Text>
          </View>
        </View>

        <Text style={styles.sectionTitle}>Available Services</Text>

        {/* Service Grid */}
        <View style={styles.grid}>
          {REGISTERABLE_SERVICES.map((service) => {
            const isRegistered = existingProfiles.has(service.key);

            return (
              <Pressable
                key={service.key}
                style={[
                  styles.serviceCard,
                  { borderColor: service.color + "50" },
                  isRegistered && styles.serviceCardRegistered,
                ]}
                onPress={() => handleServicePress(service)}
              >
                {/* Icon */}
                <View
                  style={[
                    styles.iconCircle,
                    { backgroundColor: service.color + "18" },
                  ]}
                >
                  <Icon name={service.icon} size={28} color={service.color} />
                </View>

                {/* Title */}
                <Text style={styles.serviceTitle}>{service.title}</Text>

                {/* Description */}
                <Text style={styles.serviceDesc} numberOfLines={2}>
                  {service.description}
                </Text>

                {/* Status Badge */}
                {isRegistered ? (
                  <View style={styles.registeredBadge}>
                    <Icon name="check-circle" size={12} color={GREEN} />
                    <Text style={styles.registeredText}>Registered</Text>
                  </View>
                ) : (
                  <View style={styles.registerNowBadge}>
                    <Icon name="account-plus-outline" size={12} color={BLUE} />
                    <Text style={styles.registerNowText}>Register Now</Text>
                  </View>
                )}

                {/* Requirements */}
                <View style={styles.reqContainer}>
                  {service.requirements.slice(0, 3).map((req, i) => (
                    <View key={i} style={styles.reqRow}>
                      <Icon name="circle-small" size={10} color={MUTED} />
                      <Text style={styles.reqText} numberOfLines={1}>
                        {req}
                      </Text>
                    </View>
                  ))}
                  {service.requirements.length > 3 && (
                    <Text style={styles.moreText}>
                      +{service.requirements.length - 3} more requirements
                    </Text>
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={{ height: 30 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },

  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  loadingText: {
    fontSize: 12,
    fontWeight: "700",
    color: MUTED,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: CARD_BG,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 17, fontWeight: "900", color: DARK },
  headerSub: { marginTop: 1, fontSize: 10, fontWeight: "700", color: MUTED },

  scroll: { flex: 1 },
  scrollContent: { padding: PADDING, paddingTop: 10, paddingBottom: 20 },

  infoBanner: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: "#eff6ff",
    borderRadius: 16,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: BORDER,
  },
  infoTitle: { fontSize: 13, fontWeight: "900", color: DARK },
  infoText: {
    marginTop: 3,
    fontSize: 11,
    fontWeight: "600",
    color: MUTED,
    lineHeight: 16,
  },

  sectionTitle: {
    fontSize: 14,
    fontWeight: "900",
    color: DARK,
    marginBottom: 10,
  },

  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GAP,
  },

  serviceCard: {
    width: CARD_WIDTH,
    backgroundColor: CARD_BG,
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 14,
    alignItems: "center",
  },
  serviceCardRegistered: {
    borderColor: GREEN + "60",
    backgroundColor: "#f0fdf4",
  },

  iconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },

  serviceTitle: {
    fontSize: 13,
    fontWeight: "900",
    color: DARK,
    textAlign: "center",
    marginBottom: 4,
  },

  serviceDesc: {
    fontSize: 9.5,
    fontWeight: "600",
    color: MUTED,
    textAlign: "center",
    lineHeight: 13,
    marginBottom: 8,
    minHeight: 26,
  },

  registeredBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: GREEN + "18",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 8,
  },
  registeredText: {
    fontSize: 9,
    fontWeight: "900",
    color: GREEN,
  },

  registerNowBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: BLUE + "15",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 8,
  },
  registerNowText: {
    fontSize: 9,
    fontWeight: "900",
    color: BLUE,
  },

  reqContainer: {
    width: "100%",
    backgroundColor: "#f8fafc",
    borderRadius: 10,
    padding: 8,
    gap: 2,
  },
  reqRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  reqText: {
    fontSize: 8,
    fontWeight: "700",
    color: MUTED,
    flex: 1,
  },
  moreText: {
    fontSize: 7.5,
    fontWeight: "800",
    color: MUTED,
    marginTop: 2,
    textAlign: "center",
  },
});