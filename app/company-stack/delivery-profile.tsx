import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type DeliveryProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  service_type?: string | null;
  vehicle_type?: string | null;
  country?: string | null;
  city?: string | null;
  is_available?: boolean | null;
  verification_status?: string | null;
};

const SERVICE_TYPES = [
  { key: "local", label: "Local" },
  { key: "city_to_city", label: "City to City" },
  { key: "international", label: "International" },
  { key: "warehouse", label: "Warehouse" },
  { key: "airport", label: "Airport" },
  { key: "last_mile", label: "Last Mile" },
];

const VEHICLE_TYPES = [
  { key: "walking", label: "Walking" },
  { key: "bike", label: "Bike" },
  { key: "scooter", label: "Scooter" },
  { key: "car", label: "Car" },
  { key: "van", label: "Van" },
  { key: "truck", label: "Truck" },
  { key: "flight_agent", label: "Flight Agent" },
];

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 13,
        paddingVertical: 10,
        borderRadius: 999,
        backgroundColor: active ? "#081534" : "rgba(255,255,255,0.86)",
        borderWidth: 1,
        borderColor: active ? "#081534" : "#dbe7ff",
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text
        style={{
          color: active ? "#ffffff" : "#081534",
          fontWeight: "900",
          fontSize: 12,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function FieldLabel({ text }: { text: string }) {
  return (
    <Text
      style={{
        color: "#334155",
        fontSize: 13,
        fontWeight: "900",
        marginBottom: 7,
      }}
    >
      {text}
    </Text>
  );
}

export default function DeliveryProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [existingProfile, setExistingProfile] =
    useState<DeliveryProfileRow | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [serviceType, setServiceType] = useState("local");
  const [vehicleType, setVehicleType] = useState("scooter");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [errorText, setErrorText] = useState("");

  const loadProfile = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      setEmail(user.email || "");

      const { data: profileRow } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", user.id)
        .limit(1)
        .maybeSingle();

      if (profileRow?.full_name) {
        setDisplayName(profileRow.full_name);
      }

      const { data, error } = await supabase
        .from("delivery_profiles")
        .select("*")
        .eq("user_id", user.id)
        .limit(1)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        const row = data as DeliveryProfileRow;
        setExistingProfile(row);
        setDisplayName(row.display_name || profileRow?.full_name || "");
        setPhone(row.phone || "");
        setEmail(row.email || user.email || "");
        setServiceType(row.service_type || "local");
        setVehicleType(row.vehicle_type || "scooter");
        setCountry(row.country || "");
        setCity(row.city || "");
      }
    } catch (err: any) {
      setErrorText(err?.message || "Could not load deliverer profile.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const saveProfile = async () => {
    try {
      if (!displayName.trim()) {
        Alert.alert("Missing name", "Enter your delivery display name.");
        return;
      }

      if (!phone.trim()) {
        Alert.alert("Missing phone", "Enter your phone number.");
        return;
      }

      if (!country.trim() || !city.trim()) {
        Alert.alert("Missing location", "Enter your country and city.");
        return;
      }

      setSaving(true);
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const user = authData.user;

      if (!user) {
        router.replace("/auth/login");
        return;
      }

      const payload = {
        user_id: user.id,
        display_name: displayName.trim(),
        phone: phone.trim(),
        email: email.trim().toLowerCase() || user.email || null,
        service_type: serviceType,
        vehicle_type: vehicleType,
        country: country.trim(),
        city: city.trim(),
        is_available: true,
        verification_status: existingProfile?.verification_status || "pending",
        updated_at: new Date().toISOString(),
      };

      if (existingProfile?.id) {
        const { error } = await supabase
          .from("delivery_profiles")
          .update(payload)
          .eq("id", existingProfile.id)
          .eq("user_id", user.id);

        if (error) throw error;
      } else {
        const { error } = await supabase.from("delivery_profiles").insert(payload);

        if (error) throw error;
      }

      Alert.alert(
        existingProfile ? "Profile updated" : "Profile created",
        "Your deliverer profile is ready.",
        [
          {
            text: "Continue",
            onPress: () => router.replace("/company-stack/delivery-driver"),
          },
        ]
      );
    } catch (err: any) {
      Alert.alert("Save failed", err?.message || "Could not save deliverer profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 12,
            paddingBottom: 30,
          }}
          showsVerticalScrollIndicator={false}
        >
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/auth/choose-space");
            }}
            style={{
              alignSelf: "flex-start",
              marginBottom: 14,
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderRadius: 14,
              backgroundColor: "#ffffff",
              borderWidth: 1,
              borderColor: "#e5e7eb",
            }}
          >
            <Text style={{ fontWeight: "900", color: "#111827" }}>← Back</Text>
          </Pressable>

          <Text
            style={{
              fontSize: 34,
              fontWeight: "900",
              color: "#0f172a",
              marginBottom: 6,
            }}
          >
            Deliverer Profile
          </Text>

          <Text
            style={{
              color: "#6b7280",
              fontSize: 15,
              lineHeight: 22,
              marginBottom: 18,
            }}
          >
            Register to deliver local, city-to-city, warehouse, airport, or international packages.
          </Text>

          {loading ? (
            <View style={{ paddingTop: 40, alignItems: "center" }}>
              <ActivityIndicator />
              <Text style={{ marginTop: 10, color: "#6b7280" }}>
                Loading deliverer profile...
              </Text>
            </View>
          ) : (
            <>
              <View
                style={{
                  backgroundColor: "#081534",
                  borderRadius: 28,
                  padding: 20,
                  marginBottom: 16,
                  borderWidth: 1,
                  borderColor: "#28457d",
                }}
              >
                <Text
                  style={{
                    color: "#cbd5e1",
                    fontSize: 12,
                    fontWeight: "900",
                    letterSpacing: 0.7,
                    marginBottom: 10,
                  }}
                >
                  DELIVERY ACCESS
                </Text>

                <Text
                  style={{
                    color: "#ffffff",
                    fontSize: 26,
                    fontWeight: "900",
                    marginBottom: 8,
                  }}
                >
                  {displayName || "New Deliverer"}
                </Text>

                <Text style={{ color: "#dbeafe", lineHeight: 22, fontWeight: "700" }}>
                  Status: {existingProfile?.verification_status || "pending"}
                </Text>

                <Text style={{ color: "#dbeafe", lineHeight: 22, fontWeight: "700" }}>
                  Service: {serviceType.replace(/_/g, " ")}
                </Text>
              </View>

              {!!errorText ? (
                <View
                  style={{
                    backgroundColor: "#fef2f2",
                    borderWidth: 1,
                    borderColor: "#fecaca",
                    borderRadius: 22,
                    padding: 16,
                    marginBottom: 16,
                  }}
                >
                  <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
                    Error
                  </Text>
                  <Text style={{ color: "#7f1d1d", lineHeight: 22 }}>{errorText}</Text>
                </View>
              ) : null}

              <View
                style={{
                  backgroundColor: "rgba(90,141,238,0.12)",
                  borderRadius: 24,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#c9dcff",
                  marginBottom: 16,
                }}
              >
                <FieldLabel text="Display Name" />
                <TextInput
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="Your name or delivery business name"
                  style={inputStyle}
                />

                <FieldLabel text="Phone" />
                <TextInput
                  value={phone}
                  onChangeText={setPhone}
                  placeholder="Phone number"
                  keyboardType="phone-pad"
                  style={inputStyle}
                />

                <FieldLabel text="Email" />
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  placeholder="Email"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  style={inputStyle}
                />

                <FieldLabel text="Country" />
                <TextInput
                  value={country}
                  onChangeText={setCountry}
                  placeholder="Example: Taiwan, South Africa, USA"
                  style={inputStyle}
                />

                <FieldLabel text="City" />
                <TextInput
                  value={city}
                  onChangeText={setCity}
                  placeholder="Example: Taichung, Taipei, Johannesburg"
                  style={inputStyle}
                />
              </View>

              <View
                style={{
                  backgroundColor: "#ffffff",
                  borderRadius: 24,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  marginBottom: 16,
                }}
              >
                <Text
                  style={{
                    color: "#0f172a",
                    fontSize: 18,
                    fontWeight: "900",
                    marginBottom: 12,
                  }}
                >
                  Service Type
                </Text>

                <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                  {SERVICE_TYPES.map((item) => (
                    <Chip
                      key={item.key}
                      label={item.label}
                      active={serviceType === item.key}
                      onPress={() => setServiceType(item.key)}
                    />
                  ))}
                </View>
              </View>

              <View
                style={{
                  backgroundColor: "#ffffff",
                  borderRadius: 24,
                  padding: 18,
                  borderWidth: 1,
                  borderColor: "#e5e7eb",
                  marginBottom: 16,
                }}
              >
                <Text
                  style={{
                    color: "#0f172a",
                    fontSize: 18,
                    fontWeight: "900",
                    marginBottom: 12,
                  }}
                >
                  Vehicle / Delivery Method
                </Text>

                <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                  {VEHICLE_TYPES.map((item) => (
                    <Chip
                      key={item.key}
                      label={item.label}
                      active={vehicleType === item.key}
                      onPress={() => setVehicleType(item.key)}
                    />
                  ))}
                </View>
              </View>

              <Pressable
                onPress={saveProfile}
                disabled={saving}
                style={{
                  backgroundColor: "#081534",
                  borderRadius: 20,
                  minHeight: 56,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: saving ? 0.65 : 1,
                  borderWidth: 1,
                  borderColor: "#28457d",
                }}
              >
                {saving ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text style={{ color: "#ffffff", fontWeight: "900", fontSize: 15 }}>
                    Save Deliverer Profile
                  </Text>
                )}
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const inputStyle = {
  backgroundColor: "rgba(255,255,255,0.9)",
  borderRadius: 16,
  borderWidth: 1,
  borderColor: "#dbe7ff",
  paddingHorizontal: 14,
  paddingVertical: 14,
  fontSize: 15,
  color: "#111827",
  marginBottom: 14,
};