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

export default function MarketplaceHomeScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      {/* Background blobs */}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={[styles.blob, { width: 300, height: 300, borderRadius: 150, top: -70, right: -70, backgroundColor: "rgba(147,197,253,0.22)" }]} />
        <View style={[styles.blob, { width: 220, height: 220, borderRadius: 110, bottom: 80, left: -60, backgroundColor: "rgba(186,230,255,0.18)" }]} />
        <View style={[styles.blob, { width: 140, height: 140, borderRadius: 70, top: "40%", right: -30, backgroundColor: "rgba(125,211,252,0.13)" }]} />
        <View style={[styles.blob, { width: 90, height: 90, borderRadius: 45, top: "22%", left: -25, backgroundColor: "rgba(186,230,255,0.16)" }]} />
        <View style={[styles.blob, { width: 60, height: 60, borderRadius: 30, top: "62%", left: "45%", backgroundColor: "rgba(147,197,253,0.14)" }]} />
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Top nav row */}
        <View style={styles.topRow}>
          <Pressable
            onPress={() => router.replace("/auth/choose-space")}
            style={styles.backButton}
          >
            <Text style={styles.backButtonText}>{"<"}</Text>
          </Pressable>

          <Text style={styles.pageLabel}>Marketplace</Text>

          <View style={{ width: 36 }} />
        </View>

        {/* Two market entry buttons side by side */}
        <View style={styles.entryRow}>
          <Pressable
            onPress={() => router.push("/marketplace/company-market")}
            style={[styles.entryTile, styles.entryTileDark]}
          >
            <Text style={styles.entryTileEyebrow}>COMPANIES</Text>
            <Text style={styles.entryTileTitleLight}>Company{"\n"}Marketplace</Text>
            <Text style={styles.entryTileSubLight}>
              Browse companies, catalogs and magazines
            </Text>
            <View style={styles.entryArrowLight}>
              <Text style={styles.entryArrowTextLight}>Open</Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => router.push("/marketplace/individual-market")}
            style={[styles.entryTile, styles.entryTileLight]}
          >
            <Text style={styles.entryTileEyebrow}>INDIVIDUALS</Text>
            <Text style={styles.entryTileTitleDark}>Individual{"\n"}Marketplace</Text>
            <Text style={styles.entryTileSubDark}>
              Browse products from individual sellers
            </Text>
            <View style={styles.entryArrowDark}>
              <Text style={styles.entryArrowTextDark}>Open</Text>
            </View>
          </Pressable>
        </View>

        {/* Short note */}
        <Text style={styles.note}>
          Public marketplace. Private client buying stays inside the company system.
        </Text>

        {/* Quiet links row */}
        <View style={styles.quietLinksRow}>
          <Pressable
            onPress={() => router.push("/auth/choose-space")}
            style={styles.quietLink}
          >
            <Text style={styles.quietLinkText}>Choose Space</Text>
          </Pressable>

          <View style={styles.quietDot} />

          <Pressable
            onPress={() => router.push("/auth/buyer-profile")}
            style={styles.quietLink}
          >
            <Text style={styles.quietLinkText}>Buyer Profile</Text>
          </Pressable>

          <View style={styles.quietDot} />

          <Pressable
            onPress={() => router.push("/auth/seller-profile")}
            style={styles.quietLink}
          >
            <Text style={styles.quietLinkText}>Seller Profile</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#ddeeff",
  },
  blob: {
    position: "absolute",
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 36,
  },

  // Top row
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 28,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,255,255,0.55)",
    borderWidth: 1,
    borderColor: "rgba(12,42,82,0.10)",
    alignItems: "center",
    justifyContent: "center",
  },
  backButtonText: {
    color: "#0c2a52",
    fontSize: 18,
    fontWeight: "300",
    lineHeight: 22,
  },
  pageLabel: {
    fontSize: 13,
    fontWeight: "900",
    color: "#0c2a52",
    letterSpacing: 0.4,
    textTransform: "uppercase",
  },

  // Entry tiles
  entryRow: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 20,
  },
  entryTile: {
    flex: 1,
    borderRadius: 24,
    padding: 18,
    minHeight: 220,
    justifyContent: "space-between",
    borderWidth: 1,
  },
  entryTileDark: {
    backgroundColor: "rgba(8,21,52,0.88)",
    borderColor: "rgba(255,255,255,0.06)",
  },
  entryTileLight: {
    backgroundColor: "rgba(255,255,255,0.52)",
    borderColor: "rgba(12,42,82,0.10)",
  },
  entryTileEyebrow: {
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
    color: "#93c5d4",
    marginBottom: 8,
  },
  entryTileTitleLight: {
    fontSize: 17,
    fontWeight: "900",
    color: "#ffffff",
    lineHeight: 22,
    marginBottom: 8,
  },
  entryTileTitleDark: {
    fontSize: 17,
    fontWeight: "900",
    color: "#0c2a52",
    lineHeight: 22,
    marginBottom: 8,
  },
  entryTileSubLight: {
    fontSize: 12,
    color: "rgba(186,220,255,0.80)",
    lineHeight: 18,
    flex: 1,
  },
  entryTileSubDark: {
    fontSize: 12,
    color: "#6496c8",
    lineHeight: 18,
    flex: 1,
  },
  entryArrowLight: {
    marginTop: 14,
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  entryArrowTextLight: {
    color: "#e0f0ff",
    fontWeight: "800",
    fontSize: 13,
  },
  entryArrowDark: {
    marginTop: 14,
    backgroundColor: "rgba(12,42,82,0.82)",
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: "center",
  },
  entryArrowTextDark: {
    color: "#e0f0ff",
    fontWeight: "800",
    fontSize: 13,
  },

  // Note
  note: {
    fontSize: 12,
    color: "#6496c8",
    fontWeight: "600",
    textAlign: "center",
    lineHeight: 18,
    marginBottom: 28,
    paddingHorizontal: 10,
  },

  // Quiet links
  quietLinksRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  quietLink: {
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  quietLinkText: {
    color: "#7aaad4",
    fontSize: 12,
    fontWeight: "700",
  },
  quietDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: "rgba(100,150,200,0.40)",
  },
});
