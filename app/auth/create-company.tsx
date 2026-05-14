import { supabase } from "../../src/lib/supabase";
import { useRouter } from "expo-router";
import React, { useState } from "react";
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

export default function CreateCompanyScreen() {
  const router = useRouter();

  const [companyName, setCompanyName] = useState("");
  const [description, setDescription] = useState("");

  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");

  const [loading, setLoading] = useState(false);

  const handleCreateCompany = async () => {
    if (!companyName.trim()) {
      Alert.alert("Missing name", "Please enter a company name.");
      return;
    }

    try {
      setLoading(true);

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        Alert.alert("Error", "You must be logged in.");
        setLoading(false);
        return;
      }

      const { data: company, error: companyError } = await supabase
        .from("companies")
        .insert({
          name: companyName.trim(),
          description: description.trim() || null,
          phone: phone.trim() || null,
          address: address.trim() || null,
          city: city.trim() || null,
          country: country.trim() || null,
          founder_user_id: user.id,
        })
        .select()
        .single();

      if (companyError || !company) {
        setLoading(false);
        Alert.alert("Error", companyError?.message || "Failed to create company.");
        return;
      }

      const { error: memberError } = await supabase
        .from("company_members")
        .insert({
          company_id: company.id,
          user_id: user.id,
          role: "ceo",
          member_status: "active",
          is_company_owner: true,
          joined_at: new Date().toISOString(),
        });

      if (memberError) {
        setLoading(false);
        Alert.alert("Error", memberError.message);
        return;
      }

      setLoading(false);

      Alert.alert(
        "Company Created 🎉",
        `Your company code is:\n\n${company.code}\n\nSave it!`,
        [
          {
            text: "Continue",
            onPress: () => router.replace("/company"),
          },
        ]
      );
    } catch (err: any) {
      setLoading(false);
      Alert.alert("Error", err?.message || "Something went wrong.");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <Text style={{ fontSize: 32, fontWeight: "900", marginBottom: 10 }}>
          Create Company
        </Text>

        <Text style={{ color: "#6b7280", marginBottom: 20 }}>
          Start your company inside the app. You will become the CEO.
        </Text>

        <View style={{ marginBottom: 16 }}>
          <Text style={{ fontWeight: "700", marginBottom: 6 }}>Company Name</Text>
          <TextInput
            value={companyName}
            onChangeText={setCompanyName}
            placeholder="Enter company name"
            style={inputStyle}
          />
        </View>

        <View style={{ marginBottom: 16 }}>
          <Text style={{ fontWeight: "700", marginBottom: 6 }}>Phone</Text>
          <TextInput
            value={phone}
            onChangeText={setPhone}
            placeholder="Company phone number"
            keyboardType="phone-pad"
            style={inputStyle}
          />
        </View>

        <View style={{ marginBottom: 16 }}>
          <Text style={{ fontWeight: "700", marginBottom: 6 }}>Address</Text>
          <TextInput
            value={address}
            onChangeText={setAddress}
            placeholder="Company pickup address"
            multiline
            style={[inputStyle, { minHeight: 80, textAlignVertical: "top" }]}
          />
        </View>

        <View style={{ marginBottom: 16 }}>
          <Text style={{ fontWeight: "700", marginBottom: 6 }}>City</Text>
          <TextInput
            value={city}
            onChangeText={setCity}
            placeholder="Company city"
            style={inputStyle}
          />
        </View>

        <View style={{ marginBottom: 16 }}>
          <Text style={{ fontWeight: "700", marginBottom: 6 }}>Country</Text>
          <TextInput
            value={country}
            onChangeText={setCountry}
            placeholder="Company country"
            style={inputStyle}
          />
        </View>

        <View style={{ marginBottom: 20 }}>
          <Text style={{ fontWeight: "700", marginBottom: 6 }}>
            Description (optional)
          </Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="What does your company do?"
            multiline
            style={[inputStyle, { minHeight: 100, textAlignVertical: "top" }]}
          />
        </View>

        <Pressable
          onPress={handleCreateCompany}
          disabled={loading}
          style={{
            backgroundColor: loading ? "#94a3b8" : "#081534",
            padding: 16,
            borderRadius: 16,
            alignItems: "center",
          }}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: "#fff", fontWeight: "900", fontSize: 16 }}>
              Create Company
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const inputStyle = {
  backgroundColor: "#fff",
  padding: 14,
  borderRadius: 14,
  borderWidth: 1,
  borderColor: "#e5e7eb",
  color: "#111827",
};