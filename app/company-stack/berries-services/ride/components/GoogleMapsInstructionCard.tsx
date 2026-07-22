// app/company-stack/berries-services/ride/components/GoogleMapsInstructionCard.tsx
// Google Maps-style instruction card for top-left corner of map

import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  BERRIES_SIGN_ICONS,
  BerriesSignKind,
} from "../../../../../src/BerriesNavigation";

const { width } = Dimensions.get("window");
type MaterialIconName = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

export type GoogleMapsInstructionCardProps = {
  visible?: boolean;
  sign: BerriesSignKind;
  distance: string; // e.g., "300 m"
  instruction: string; // e.g., "Turn left onto 5th Avenue"
  roadName: string; // e.g., "5th Avenue", "Highway 101"
  roadShield?: string | null; // e.g., "101" for highway signs
  laneGuidance?: MaterialIconName[]; // Lane icons
  laneText?: string; // e.g., "Use left lane"
  nextInstruction?: string; // Next turn info
  nextDistance?: string;
  nextSign?: BerriesSignKind | null; // Distance to next turn
};

function isRecommendedLaneIcon(value?: string | null) {
  const icon = String(value || "").toLowerCase();
  return !!icon && icon !== "minus" && icon !== "arrow-up-thin";
}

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
  nextSign,
}) => {
  if (!visible) return null;

  // Normalize API string formats (e.g., convert "turn-left" or "turn left" to matches)
  const normalizedSign = sign.toLowerCase().replace(/[-\s]/g, "_") as BerriesSignKind;
  const signIcon = (BERRIES_SIGN_ICONS[normalizedSign] ||
    BERRIES_SIGN_ICONS.straight) as MaterialIconName;
  const normalizedNextSign = nextSign?.toLowerCase().replace(/[-\s]/g, "_") as BerriesSignKind | undefined;
  const nextSignIcon = normalizedNextSign
    ? (BERRIES_SIGN_ICONS[normalizedNextSign] as MaterialIconName)
    : null;

  return (
    <View style={styles.container}>
      {/* Main Instruction Card */}
      <View style={styles.card}>
        <View style={styles.signContainer}>
          <MaterialCommunityIcons
            name={signIcon}
            size={34}
            color="#0f172a"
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
                <View
                  key={idx}
                  style={[
                    styles.laneIconBox,
                    isRecommendedLaneIcon(String(lane)) && styles.laneIconBoxActive,
                  ]}
                >
                  <MaterialCommunityIcons
                    name={lane}
                    size={17}
                    color={isRecommendedLaneIcon(String(lane)) ? "#0f172a" : "#94a3b8"}
                    style={styles.laneIcon}
                  />
                </View>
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
          {nextSignIcon ? (
            <View style={styles.nextSignBox}>
              <MaterialCommunityIcons name={nextSignIcon} size={22} color="#0f172a" />
            </View>
          ) : null}
          <View style={styles.nextTextBox}>
            <Text style={styles.nextLabel}>THEN</Text>
            <Text style={styles.nextDistance}>{nextDistance || ""}</Text>
            <Text style={styles.nextInstruction}>{nextInstruction}</Text>
          </View>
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
    backgroundColor: "rgba(15,23,42,0.82)",
    borderRadius: 18,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.24)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 5,
  },

  signContainer: {
    width: 58,
    height: 58,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    backgroundColor: "#ffffff",
    justifyContent: "center",
    alignItems: "center",
    padding: 6,
    marginLeft: 10,
    marginVertical: 10,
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
    fontWeight: "900",
    color: "#ffffff",
    marginBottom: 2,
  },

  instruction: {
    fontSize: 15,
    fontWeight: "700",
    color: "#e2e8f0",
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
    color: "#ffffff",
    flex: 1,
  },

  laneGuidance: {
    flexDirection: "row",
    marginBottom: 4,
    justifyContent: "flex-start",
    gap: 4,
  },

  laneIconBox: {
    width: 28,
    height: 24,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
    alignItems: "center",
    justifyContent: "center",
  },

  laneIconBoxActive: {
    backgroundColor: "#ffffff",
    borderColor: "#ffffff",
  },

  laneIcon: {},

  laneText: {
    fontSize: 12,
    color: "#cbd5e1",
    fontWeight: "500",
  },

  // Next Instruction Preview
  nextInstructionCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#f9f9f9",
    borderLeftWidth: 3,
    borderLeftColor: "#0066CC",
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginTop: 4,
    borderRadius: 8,
  },

  nextSignBox: { width: 38, height: 38, borderRadius: 10, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center", marginRight: 9 },
  nextTextBox: { flex: 1 },
  nextLabel: { fontSize: 9, fontWeight: "900", color: "#64748b", letterSpacing: 0.8 },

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
