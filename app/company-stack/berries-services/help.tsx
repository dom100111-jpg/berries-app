// app/company-stack/berries-services/help.tsx

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React from "react";
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function BerriesHelpScreen() {
  function sendEmail() {
    Linking.openURL(
      "mailto:support@berries.africa?subject=Berries Service Support"
    );
  }

  function callSupport() {
    Linking.openURL("tel:+886000000000");
  }

  function openWhatsApp() {
    Alert.alert(
      "WhatsApp Support",
      "Replace this number with the official Berries support number."
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12}>
          <MaterialCommunityIcons
            name="chevron-left"
            size={22}
            color="#111827"
          />
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Help & Support</Text>
          <Text style={styles.sub}>
            Contact Berries Services Administration
          </Text>
        </View>
      </View>

      <View style={styles.content}>
        <View style={styles.hero}>
          <MaterialCommunityIcons
            name="lifebuoy"
            size={44}
            color="#0f67ff"
          />

          <Text style={styles.heroTitle}>
            Need Help?
          </Text>

          <Text style={styles.heroText}>
            Questions about rides, deliveries, towing,
            payments, providers, requests or account issues.
          </Text>
        </View>

        <Pressable
          style={styles.card}
          onPress={sendEmail}
        >
          <MaterialCommunityIcons
            name="email-outline"
            size={18}
            color="#0f67ff"
          />

          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>
              Email Support
            </Text>

            <Text style={styles.cardSub}>
              support@berries.africa
            </Text>
          </View>

          <MaterialCommunityIcons
            name="chevron-right"
            size={18}
            color="#64748b"
          />
        </Pressable>

        <Pressable
          style={styles.card}
          onPress={callSupport}
        >
          <MaterialCommunityIcons
            name="phone-outline"
            size={18}
            color="#0f67ff"
          />

          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>
              Call Support
            </Text>

            <Text style={styles.cardSub}>
              Berries customer care
            </Text>
          </View>

          <MaterialCommunityIcons
            name="chevron-right"
            size={18}
            color="#64748b"
          />
        </Pressable>

        <Pressable
          style={styles.card}
          onPress={openWhatsApp}
        >
          <MaterialCommunityIcons
            name="message-outline"
            size={18}
            color="#0f67ff"
          />

          <View style={{ flex: 1 }}>
            <Text style={styles.cardTitle}>
              WhatsApp Support
            </Text>

            <Text style={styles.cardSub}>
              Live help from administration
            </Text>
          </View>

          <MaterialCommunityIcons
            name="chevron-right"
            size={18}
            color="#64748b"
          />
        </Pressable>

        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>
            Berries Services Administration
          </Text>

          <Text style={styles.infoText}>
            This help center manages all services:
          </Text>

          <Text style={styles.serviceLine}>
            Ride • Delivery • Towing • Ambulance
          </Text>

          <Text style={styles.serviceLine}>
            Truck • Bus • Motorcycle
          </Text>

          <Text style={styles.serviceLine}>
            Electrician • Plumbing • Cleaning
          </Text>

          <Text style={styles.serviceLine}>
            Mechanic • Gardening • Education
          </Text>

          <Text style={styles.serviceLine}>
            Nursing • Babysitting
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#f7fbff",
  },

  header: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e5efff",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  title: {
    fontSize: 16,
    fontWeight: "900",
    color: "#111827",
  },

  sub: {
    marginTop: 1,
    fontSize: 10,
    fontWeight: "700",
    color: "#64748b",
  },

  content: {
    padding: 10,
  },

  hero: {
    backgroundColor: "#ffffff",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#dbeafe",
    padding: 18,
    alignItems: "center",
  },

  heroTitle: {
    marginTop: 10,
    fontSize: 15,
    fontWeight: "900",
    color: "#111827",
  },

  heroText: {
    marginTop: 6,
    fontSize: 10,
    lineHeight: 15,
    fontWeight: "700",
    color: "#64748b",
    textAlign: "center",
  },

  card: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#dbeafe",
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  cardTitle: {
    fontSize: 11,
    fontWeight: "900",
    color: "#111827",
  },

  cardSub: {
    marginTop: 2,
    fontSize: 9,
    fontWeight: "700",
    color: "#64748b",
  },

  infoCard: {
    marginTop: 10,
    backgroundColor: "#ffffff",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#dbeafe",
    padding: 14,
  },

  infoTitle: {
    fontSize: 12,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },

  infoText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#64748b",
    marginBottom: 6,
  },

  serviceLine: {
    fontSize: 10,
    fontWeight: "700",
    color: "#475569",
    marginBottom: 4,
  },
});