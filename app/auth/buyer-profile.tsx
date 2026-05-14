import { supabase } from "../../src/lib/supabase";
import { useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type BuyerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  full_name?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
  address?: string | null;
  notes?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};
function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: "#fff",
        borderRadius: 24,
        padding: 20,
        borderWidth: 1,
        borderColor: "#e5e7eb",
        marginBottom: 16,
      }}
    >
      <Text
        style={{
          fontSize: 18,
          fontWeight: "900",
          color: "#111827",
          marginBottom: 12,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

export default function BuyerProfileScreen() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");

  const [buyerProfileId, setBuyerProfileId] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");

  const loadBuyerProfile = async () => {
    try {
      setErrorText("");
      setLoading(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(authError.message);
        setLoading(false);
        return;
      }

      const user = authData.user;
      if (!user) {
        setErrorText("You must be logged in.");
        setLoading(false);
        return;
      }

      const { data: profileRow } = await supabase
        .from("profiles")
        .select("full_name, country, city")
        .eq("id", user.id)
        .maybeSingle();

      const { data: buyerRow, error: buyerError } = await supabase
        .from("buyer_profiles")
.select("id, user_id, display_name, full_name, phone, country, city, address, notes, created_at, updated_at")        .eq("user_id", user.id)
        .maybeSingle();

      if (buyerError) {
        setErrorText(buyerError.message);
        setLoading(false);
        return;
      }

      if (buyerRow) {
        const safeBuyer = buyerRow as BuyerProfileRow;
        setBuyerProfileId(safeBuyer.id);
        setDisplayName(safeBuyer.display_name || "");
        setPhone(safeBuyer.phone || "");
        setCountry(safeBuyer.country || "");
        setCity(safeBuyer.city || "");
        setAddress(safeBuyer.address || "");
        setNotes(safeBuyer.notes || "");
      } else {
        setDisplayName((profileRow as any)?.full_name || "");
        setCountry((profileRow as any)?.country || "");
        setCity((profileRow as any)?.city || "");
      }

      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load buyer profile.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBuyerProfile();
  }, []);

  const saveBuyerProfile = async () => {
    if (!displayName.trim()) {
      Alert.alert("Missing name", "Please enter a buyer display name.");
      return;
    }

    try {
      setSaving(true);

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setSaving(false);
        Alert.alert("Auth error", authError.message);
        return;
      }

      const user = authData.user;
      if (!user) {
        setSaving(false);
        Alert.alert("Error", "You must be logged in.");
        return;
      }

      const payload = {
  user_id: user.id,
  display_name: displayName.trim(),
  full_name: displayName.trim(),
  phone: phone.trim() || null,
  country: country.trim() || null,
  city: city.trim() || null,
  address: address.trim() || null,
  notes: notes.trim() || null,
  updated_at: new Date().toISOString(),
};

      if (buyerProfileId) {
        const { error: updateError } = await supabase
          .from("buyer_profiles")
          .update(payload)
          .eq("id", buyerProfileId);

        if (updateError) {
          setSaving(false);
          Alert.alert("Update failed", updateError.message);
          return;
        }
      } else {
        const { data: insertedRow, error: insertError } = await supabase
          .from("buyer_profiles")
          .insert(payload)
          .select("id")
          .single();

        if (insertError || !insertedRow) {
          setSaving(false);
          Alert.alert("Create failed", insertError?.message || "Could not create buyer profile.");
          return;
        }

        setBuyerProfileId(insertedRow.id);
      }

      setSaving(false);

      Alert.alert(
        "Buyer Profile Saved",
        "Your buyer profile is ready. Marketplace will be the next step.",
        [
          {
            text: "Continue",
            onPress: () => router.replace("/marketplace")
          },
        ]
      );
    } catch (err: any) {
      setSaving(false);
      Alert.alert("Error", err?.message || "Something went wrong.");
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 24,
          }}
        >
          <ActivityIndicator />
          <Text style={{ marginTop: 10, color: "#6b7280" }}>
            Loading buyer profile...
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 20,
          paddingBottom: 36,
        }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/auth/company-entry");
          }}
          style={{
            alignSelf: "flex-start",
            marginBottom: 16,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: 14,
            backgroundColor: "#fff",
            borderWidth: 1,
            borderColor: "#e5e7eb",
          }}
        >
          <Text style={{ fontWeight: "800", color: "#111827" }}>← Back</Text>
        </Pressable>

        <Text
          style={{
            fontSize: 32,
            fontWeight: "900",
            color: "#0f172a",
            marginBottom: 6,
          }}
        >
          Buyer Profile
        </Text>

        <Text
          style={{
            fontSize: 15,
            lineHeight: 22,
            color: "#6b7280",
            marginBottom: 18,
          }}
        >
          Set up your buyer identity so you can later browse products, catalogs,
          and company marketplace listings.
        </Text>

        <Card title="Buyer Details">
          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontWeight: "700", marginBottom: 6, color: "#111827" }}>
              Display Name
            </Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Enter your buyer name"
              placeholderTextColor="#9ca3af"
              style={{
                backgroundColor: "#fff",
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: "#e5e7eb",
                color: "#111827",
                fontSize: 15,
              }}
            />
          </View>

          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontWeight: "700", marginBottom: 6, color: "#111827" }}>
              Phone
            </Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="Phone number"
              placeholderTextColor="#9ca3af"
              keyboardType="phone-pad"
              style={{
                backgroundColor: "#fff",
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: "#e5e7eb",
                color: "#111827",
                fontSize: 15,
              }}
            />
          </View>

          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontWeight: "700", marginBottom: 6, color: "#111827" }}>
              Country
            </Text>
            <TextInput
              value={country}
              onChangeText={setCountry}
              placeholder="Country"
              placeholderTextColor="#9ca3af"
              style={{
                backgroundColor: "#fff",
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: "#e5e7eb",
                color: "#111827",
                fontSize: 15,
              }}
            />
          </View>

          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontWeight: "700", marginBottom: 6, color: "#111827" }}>
              City
            </Text>
            <TextInput
              value={city}
              onChangeText={setCity}
              placeholder="City"
              placeholderTextColor="#9ca3af"
              style={{
                backgroundColor: "#fff",
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: "#e5e7eb",
                color: "#111827",
                fontSize: 15,
              }}
            />
          </View>

          <View style={{ marginBottom: 12 }}>
            <Text style={{ fontWeight: "700", marginBottom: 6, color: "#111827" }}>
              Address
            </Text>
            <TextInput
              value={address}
              onChangeText={setAddress}
              placeholder="Address"
              placeholderTextColor="#9ca3af"
              multiline
              style={{
                backgroundColor: "#fff",
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: "#e5e7eb",
                color: "#111827",
                fontSize: 15,
                minHeight: 90,
                textAlignVertical: "top",
              }}
            />
          </View>

          <View>
            <Text style={{ fontWeight: "700", marginBottom: 6, color: "#111827" }}>
              Notes
            </Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Shopping preferences or delivery notes"
              placeholderTextColor="#9ca3af"
              multiline
              style={{
                backgroundColor: "#fff",
                paddingHorizontal: 14,
                paddingVertical: 14,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: "#e5e7eb",
                color: "#111827",
                fontSize: 15,
                minHeight: 110,
                textAlignVertical: "top",
              }}
            />
          </View>
        </Card>

        <Card title="Preview">
          <View
            style={{
              backgroundColor: "#081534",
              borderRadius: 22,
              padding: 20,
            }}
          >
            <Text
              style={{
                color: "#ffffff",
                fontSize: 24,
                fontWeight: "900",
                marginBottom: 8,
              }}
            >
              {displayName.trim() || "Buyer Name"}
            </Text>

            <Text
              style={{
                color: "#dbeafe",
                fontSize: 14,
                lineHeight: 21,
                marginBottom: 8,
              }}
            >
              {phone.trim() || "No phone yet"}
            </Text>

            <Text
              style={{
                color: "#cbd5e1",
                fontSize: 13,
                marginBottom: 8,
              }}
            >
              {(city.trim() || "City") +
                (city.trim() && country.trim() ? ", " : "") +
                (country.trim() || "Country")}
            </Text>

            <Text
              style={{
                color: "#dbeafe",
                fontSize: 14,
                lineHeight: 21,
              }}
            >
              {notes.trim() || "No notes yet"}
            </Text>
          </View>
        </Card>

        <Pressable
          onPress={saveBuyerProfile}
          disabled={saving}
          style={{
            backgroundColor: saving ? "#94a3b8" : "#081534",
            borderRadius: 18,
            paddingVertical: 16,
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
              Save Buyer Profile
            </Text>
          )}
        </Pressable>

        {!!errorText && (
          <View
            style={{
              borderWidth: 1,
              borderColor: "#fecaca",
              backgroundColor: "#fef2f2",
              borderRadius: 24,
              padding: 20,
            }}
          >
            <Text style={{ color: "#b91c1c", fontWeight: "900", marginBottom: 6 }}>
              Error
            </Text>
            <Text style={{ color: "#7f1d1d", fontSize: 16, lineHeight: 22 }}>
              {errorText}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}