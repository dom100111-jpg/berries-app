// app/company-stack/berries-admin/platform-settings.tsx
// BERRIES ADMIN - PLATFORM SETTINGS
// Owner-only platform configuration screen.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../../src/lib/supabase";

const Icon = MaterialCommunityIcons as any;

export default function PlatformSettingsScreen() {
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [allowNewProviders, setAllowNewProviders] = useState(true);
  const [driverDebtDays, setDriverDebtDays] = useState("30");
  const [driverSuspensionDays, setDriverSuspensionDays] = useState("60");
  const [cityAdminCars, setCityAdminCars] = useState("1000");
  const [lifetimeCars, setLifetimeCars] = useState("5000");

  useEffect(() => {
    loadSettings();
  }, []);

  async function loadSettings() {
    const { data } = await supabase
      .from("berries_platform_settings")
      .select("*")
      .limit(1)
      .maybeSingle();

    if (!data) return;

    setMaintenanceMode(Boolean(data.maintenance_mode));
    setAllowNewProviders(Boolean(data.allow_new_providers));
    setDriverDebtDays(String(data.driver_debt_days || 30));
    setDriverSuspensionDays(String(data.driver_suspension_days || 60));
    setCityAdminCars(String(data.city_admin_cars || 1000));
    setLifetimeCars(String(data.lifetime_admin_cars || 5000));
  }

  async function saveSettings() {
    const payload = {
      id: "global",
      maintenance_mode: maintenanceMode,
      allow_new_providers: allowNewProviders,
      driver_debt_days: Number(driverDebtDays),
      driver_suspension_days: Number(driverSuspensionDays),
      city_admin_cars: Number(cityAdminCars),
      lifetime_admin_cars: Number(lifetimeCars),
    };

    const { error } = await supabase
      .from("berries_platform_settings")
      .upsert(payload);

    if (error) {
      Alert.alert("Error", error.message);
      return;
    }

    Alert.alert("Success", "Platform settings saved.");
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()}>
          <Icon name="chevron-left" size={24} />
        </Pressable>

        <Text style={styles.title}>Platform Settings</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.section}>Platform Controls</Text>

          <Row
            label="Maintenance Mode"
            value={
              <Switch
                value={maintenanceMode}
                onValueChange={setMaintenanceMode}
              />
            }
          />

          <Row
            label="Allow New Providers"
            value={
              <Switch
                value={allowNewProviders}
                onValueChange={setAllowNewProviders}
              />
            }
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.section}>Debt Rules</Text>

          <Label text="Debt Warning Days" />
          <TextInput
            value={driverDebtDays}
            onChangeText={setDriverDebtDays}
            keyboardType="numeric"
            style={styles.input}
          />

          <Label text="Dashboard Suspension Days" />
          <TextInput
            value={driverSuspensionDays}
            onChangeText={setDriverSuspensionDays}
            keyboardType="numeric"
            style={styles.input}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.section}>Admin Promotion Rules</Text>

          <Label text="Cars Required For City Admin" />
          <TextInput
            value={cityAdminCars}
            onChangeText={setCityAdminCars}
            keyboardType="numeric"
            style={styles.input}
          />

          <Label text="Cars Required For Lifetime Commission" />
          <TextInput
            value={lifetimeCars}
            onChangeText={setLifetimeCars}
            keyboardType="numeric"
            style={styles.input}
          />
        </View>

        <Pressable style={styles.saveBtn} onPress={saveSettings}>
          <Icon name="content-save" size={18} color="#fff" />
          <Text style={styles.saveText}>Save Settings</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value }: any) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      {value}
    </View>
  );
}

function Label({ text }: any) {
  return <Text style={styles.label}>{text}</Text>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
  },
  title: { fontSize: 18, fontWeight: "900" },
  content: { padding: 12 },
  card: {
    backgroundColor: "#fff",
    borderRadius: 18,
    padding: 12,
    marginBottom: 12,
  },
  section: {
    fontWeight: "900",
    fontSize: 14,
    marginBottom: 12,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
  },
  rowLabel: { fontWeight: "700" },
  label: {
    fontSize: 11,
    color: "#64748b",
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
  },
  saveBtn: {
    backgroundColor: "#0f67ff",
    borderRadius: 999,
    padding: 14,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  saveText: {
    color: "#fff",
    fontWeight: "900",
  },
});
