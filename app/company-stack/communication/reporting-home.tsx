import { router } from "expo-router";
import React from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

function MiniPill({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "blue" | "green" | "yellow" | "dark";
}) {
  const toneStyle =
    tone === "blue"
      ? styles.pillBlue
      : tone === "green"
      ? styles.pillGreen
      : tone === "yellow"
      ? styles.pillYellow
      : tone === "dark"
      ? styles.pillDark
      : styles.pillNeutral;

  const toneTextStyle =
    tone === "blue"
      ? styles.pillTextBlue
      : tone === "green"
      ? styles.pillTextGreen
      : tone === "yellow"
      ? styles.pillTextYellow
      : tone === "dark"
      ? styles.pillTextDark
      : styles.pillTextNeutral;

  return (
    <View style={[styles.pill, toneStyle]}>
      <Text style={[styles.pillText, toneTextStyle]}>{label}</Text>
    </View>
  );
}

function ActionCard({
  title,
  subtitle,
  onPress,
  tone = "blue",
}: {
  title: string;
  subtitle: string;
  onPress: () => void;
  tone?: "blue" | "green" | "yellow" | "dark";
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.actionCard,
        pressed && styles.actionCardPressed,
      ]}
      android_ripple={{ color: "#dbe7ff" }}
    >
      <View style={styles.actionCardTop}>
        <MiniPill
          label={tone === "green" ? "Open" : tone === "yellow" ? "Manage" : "Go"}
          tone={tone}
        />
        <Text style={styles.openArrow}>›</Text>
      </View>

      <Text style={styles.actionTitle}>{title}</Text>
      <Text style={styles.actionSubtitle}>{subtitle}</Text>
    </Pressable>
  );
}

export default function ReportingHomeScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => router.replace("/company-stack/communication")}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <View style={styles.heroCard}>
          <Text style={styles.heroMini}>REPORTING</Text>
          <Text style={styles.heroTitle}>Reporting Communication</Text>
          <Text style={styles.heroSub}>
            Open reporting lines, create or open reporting threads, and continue to private manager ↔ employee conversations.
          </Text>

          <View style={styles.heroPillRow}>
            <MiniPill label="Direct" tone="blue" />
            <MiniPill label="Project" tone="green" />
            <MiniPill label="Acting" tone="yellow" />
            <MiniPill label="Private" tone="dark" />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Choose where to go</Text>

          <ActionCard
            title="Reporting Lines"
            subtitle="See who reports to who, then create or open the reporting thread from the selected line."
            tone="blue"
            onPress={() => router.push("/company-stack/communication/reporting")}
          />

          <ActionCard
            title="Reporting Threads"
            subtitle="This opens the reporting thread list inside Communication once threads already exist."
            tone="green"
            onPress={() => router.replace("/company-stack/communication")}
          />

          <ActionCard
            title="Back to Communication Hub"
            subtitle="Return to the main communication screen."
            tone="yellow"
            onPress={() => router.replace("/company-stack/communication")}
          />
        </View>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>How it works</Text>
          <Text style={styles.infoText}>
            1. Open Reporting Lines.{"\n"}
            2. Tap the employee → manager line.{"\n"}
            3. If a thread already exists, it opens.{"\n"}
            4. If it does not exist yet, the app creates the reporting thread first, then opens it.
          </Text>
        </View>

        <View style={{ height: 30 }} />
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
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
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
    fontSize: 28,
    fontWeight: "900",
    marginBottom: 6,
  },
  heroSub: {
    color: "#475569",
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 12,
    lineHeight: 22,
  },
  heroPillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
  },

  card: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
    marginBottom: 14,
  },
  cardTitle: {
    color: "#111827",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 12,
  },

  actionCard: {
    backgroundColor: "#f8fbff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#dbe7ff",
    padding: 14,
    marginBottom: 10,
  },
  actionCardPressed: {
    opacity: 0.75,
    transform: [{ scale: 0.99 }],
  },
  actionCardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  actionTitle: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 6,
  },
  actionSubtitle: {
    color: "#475569",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 20,
  },
  openArrow: {
    color: "#94a3b8",
    fontSize: 24,
    fontWeight: "700",
    marginTop: -2,
  },

  infoCard: {
    backgroundColor: "#ffffff",
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#c9dcff",
    padding: 16,
  },
  infoTitle: {
    color: "#111827",
    fontSize: 17,
    fontWeight: "900",
    marginBottom: 8,
  },
  infoText: {
    color: "#475569",
    fontSize: 13,
    lineHeight: 22,
    fontWeight: "600",
  },

  pill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    marginRight: 8,
    marginBottom: 8,
  },
  pillNeutral: {
    backgroundColor: "#ffffff",
    borderColor: "#d1d5db",
  },
  pillDark: {
    backgroundColor: "#081534",
    borderColor: "#081534",
  },
  pillBlue: {
    backgroundColor: "#eff6ff",
    borderColor: "#93c5fd",
  },
  pillGreen: {
    backgroundColor: "#ecfdf5",
    borderColor: "#86efac",
  },
  pillYellow: {
    backgroundColor: "#fffbeb",
    borderColor: "#fcd34d",
  },

  pillText: {
    fontSize: 11,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  pillTextNeutral: {
    color: "#111827",
  },
  pillTextDark: {
    color: "#ffffff",
  },
  pillTextBlue: {
    color: "#1d4ed8",
  },
  pillTextGreen: {
    color: "#166534",
  },
  pillTextYellow: {
    color: "#b45309",
  },
});