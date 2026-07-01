// app/company-stack/berries-services/ride/components/GoogleMapsInstructionCard.tsx
// Google Maps-style instruction card for top-left corner of map

import React, { useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  ViewStyle,
  TextStyle,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";

const { width } = Dimensions.get("window");

export type GoogleMapsInstructionCardProps = {
  visible?: boolean;
  sign: string; // e.g., "turn_left", "turn_right", "straight"
  distance: string; // e.g., "300 m"
  instruction: string; // e.g., "Turn left onto 5th Avenue"
  roadName: string; // e.g., "5th Avenue", "Highway 101"
  roadShield?: string | null; // e.g., "101" for highway signs
  laneGuidance?: string[]; // Lane icons
  laneText?: string; // e.g., "Use left lane"
  nextInstruction?: string; // Next turn info
  nextDistance?: string; // Distance to next turn
};

// Material Community Icons mapping for road signs
const SIGN_ICONS: Record<string, string> = {
  straight: "arrow-up-bold",
  turn_left: "arrow-left-bold",
  turn_right: "arrow-right-bold",
  slight_left: "arrow-top-left-bold-outline",
  slight_right: "arrow-top-right-bold-outline",
  sharp_left: "arrow-left-bold",
  sharp_right: "arrow-right-bold",
  u_turn: "arrow-u-left-top",
  merge_left: "merge",
  merge_right: "merge",
  keep_left: "arrow-left-top-bold",
  keep_right: "arrow-right-top-bold",
  roundabout: "rotate-360",
  exit: "exit-run",
  arrive: "flag-checkered",
};

const SIGN_BACKGROUNDS: Record<string, string> = {
  straight: "#3B82F6",      // Blue
  turn_left: "#3B82F6",
  turn_right: "#3B82F6",
  slight_left: "#3B82F6",
  slight_right: "#3B82F6",
  sharp_left: "#EF4444",    // Red for sharp turns
  sharp_right: "#EF4444",
  u_turn: "#EF4444",
  merge_left: "#8B5CF6",    // Purple
  merge_right: "#8B5CF6",
  keep_left: "#3B82F6",
  keep_right: "#3B82F6",
  roundabout: "#F59E0B",    // Amber
  exit: "#10B981",          // Green
  arrive: "#10B981",
};

export const GoogleMapsInstructionCard: React.FC<GoogleMapsInstructionCardProps> = ({
  visible = true,
  sign = "straight",
  distance = "300 m",
  instruction = "Continue",
  roadName = "Route",
  roadShield,
  laneGuidance = [],
  laneText = "Stay in lane",
  nextInstruction,
  nextDistance,
}) => {
  if (!visible) return null;

  const signIcon = SIGN_ICONS[sign] || SIGN_ICONS.straight;
  const signBgColor = SIGN_BACKGROUNDS[sign] || SIGN_BACKGROUNDS.straight;

  return (
    <View style={styles.container}>
      {/* Main Instruction Card */}
      <View style={styles.card}>
        {/* Sign Icon - Large and Bold (Google Maps style) */}
        <View style={[styles.signContainer, { backgroundColor: signBgColor }]}>
          <MaterialCommunityIcons
            name={signIcon}
            size={48}
            color="white"
            style={styles.signIcon}
          />
        </View>

        {/* Instruction Content */}
        <View style={styles.content}>
          {/* Distance at top */}
          <Text style={styles.distance}>{distance}</Text>

          {/* Primary Instruction */}
          <Text style={styles.instruction} numberOfLines={2}>
            {instruction}
          </Text>

          {/* Road Name */}
          <View style={styles.roadContainer}>
            {roadShield ? (
              <View style={styles.roadShield}>
                <Text style={styles.roadShieldText}>{roadShield}</Text>
              </View>
            ) : null}
            <Text style={styles.roadName} numberOfLines={1}>
              {roadName}
            </Text>
          </View>

          {/* Lane Guidance */}
          {laneGuidance.length > 0 ? (
            <View style={styles.laneGuidance}>
              {laneGuidance.map((lane, idx) => (
                <MaterialCommunityIcons
                  key={idx}
                  name={lane}
                  size={20}
                  color={idx === 1 ? "#0066CC" : "#999"}
                  style={styles.laneIcon}
                />
              ))}
            </View>
          ) : null}

          {/* Lane Text */}
          {laneText ? (
            <Text style={styles.laneText}>{laneText}</Text>
          ) : null}
        </View>
      </View>

      {/* Next Instruction Preview (if available) */}
      {nextInstruction ? (
        <View style={styles.nextInstructionCard}>
          <Text style={styles.nextDistance}>{nextDistance || ""}</Text>
          <Text style={styles.nextInstruction}>{nextInstruction}</Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: "absolute",
    top: 16,
    left: 16,
    right: 16,
    maxWidth: Math.min(width - 32, 320),
    zIndex: 10,
  },

  card: {
    flexDirection: "row",
    backgroundColor: "white",
    borderRadius: 12,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 5,
  },

  // Sign Icon - Bold colored background
  signContainer: {
    width: 80,
    height: 80,
    justifyContent: "center",
    alignItems: "center",
    padding: 4,
  },

  signIcon: {
    fontWeight: "800",
  },

  // Content area
  content: {
    flex: 1,
    padding: 12,
    justifyContent: "space-between",
  },

  distance: {
    fontSize: 13,
    fontWeight: "600",
    color: "#666",
    marginBottom: 2,
  },

  instruction: {
    fontSize: 15,
    fontWeight: "700",
    color: "#000",
    marginBottom: 4,
    lineHeight: 20,
  },

  roadContainer: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 6,
  },

  roadShield: {
    width: 24,
    height: 24,
    borderRadius: 4,
    backgroundColor: "#0066CC",
    justifyContent: "center",
    alignItems: "center",
    marginRight: 6,
  },

  roadShieldText: {
    fontSize: 11,
    fontWeight: "700",
    color: "white",
  },

  roadName: {
    fontSize: 13,
    fontWeight: "500",
    color: "#333",
    flex: 1,
  },

  laneGuidance: {
    flexDirection: "row",
    marginBottom: 4,
    justifyContent: "flex-start",
    gap: 4,
  },

  laneIcon: {
    marginRight: 2,
  },

  laneText: {
    fontSize: 12,
    color: "#666",
    fontWeight: "500",
  },

  // Next Instruction Preview
  nextInstructionCard: {
    backgroundColor: "#f9f9f9",
    borderLeftWidth: 3,
    borderLeftColor: "#0066CC",
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginTop: 4,
    borderRadius: 8,
  },

  nextDistance: {
    fontSize: 11,
    fontWeight: "600",
    color: "#999",
    marginBottom: 2,
  },

  nextInstruction: {
    fontSize: 13,
    fontWeight: "500",
    color: "#333",
  },
});

export default GoogleMapsInstructionCard;
