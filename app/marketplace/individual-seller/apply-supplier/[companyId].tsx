import { supabase } from "../../../../src/lib/supabase";
import { Stack, useLocalSearchParams, router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type CompanyRow = {
  id: string;
  name: string;
  description?: string | null;
};

type SellerProfileRow = {
  id: string;
  user_id: string;
  display_name?: string | null;
  store_name?: string | null;
  phone?: string | null;
  city?: string | null;
  country?: string | null;
  description?: string | null;
};

type ExistingApplicationRow = {
  id: string;
  status?: string | null;
  business_name?: string | null;
  display_name?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  country?: string | null;
  goods_summary?: string | null;
  note?: string | null;
  created_at?: string | null;
};

export default function SupplierRequestScreen() {
  const { companyId } = useLocalSearchParams<{ companyId: string }>();

  const [loading, setLoading] = useState(true);
  const [company, setCompany] = useState<CompanyRow | null>(null);
  const [sellerProfile, setSellerProfile] = useState<SellerProfileRow | null>(null);
  const [existingApplication, setExistingApplication] =
    useState<ExistingApplicationRow | null>(null);

  const [businessName, setBusinessName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("");
  const [productType, setProductType] = useState("");
  const [note, setNote] = useState("");

  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    if (!companyId) {
      setLoading(false);
      return;
    }

    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      const user = authData.user;

      if (authError || !user) {
        setLoading(false);
        return;
      }

      const [
        { data: companyData, error: companyError },
        { data: sellerData, error: sellerError },
        { data: appData, error: appError },
      ] = await Promise.all([
        supabase
          .from("companies")
          .select("id, name, description")
          .eq("id", companyId)
          .maybeSingle(),

        supabase
          .from("seller_profiles")
          .select(
            "id, user_id, display_name, store_name, phone, city, country, description"
          )
          .eq("user_id", user.id)
          .maybeSingle(),

        supabase
          .from("company_supplier_applications")
          .select(
            "id, status, business_name, display_name, phone, email, city, country, goods_summary, note, created_at"
          )
          .eq("company_id", companyId)
          .eq("applicant_user_id", user.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (!companyError && companyData) {
        setCompany(companyData as CompanyRow);
      }

      if (!sellerError && sellerData) {
        const safeSeller = sellerData as SellerProfileRow;
        setSellerProfile(safeSeller);

        setBusinessName(safeSeller.store_name || "");
        setContactName(safeSeller.display_name || "");
        setPhone(safeSeller.phone || "");
        setCity(safeSeller.city || "");
        setCountry(safeSeller.country || "");
        setNote(safeSeller.description || "");
      }

      if (!appError && appData) {
        const safeApp = appData as ExistingApplicationRow;
        setExistingApplication(safeApp);

        setBusinessName(
          safeApp.business_name ||
            sellerData?.store_name ||
            businessName ||
            ""
        );
        setContactName(
          safeApp.display_name ||
            sellerData?.display_name ||
            contactName ||
            ""
        );
        setPhone(safeApp.phone || sellerData?.phone || phone || "");
        setEmail(safeApp.email || "");
        setCity(safeApp.city || sellerData?.city || city || "");
        setCountry(safeApp.country || sellerData?.country || country || "");
        setProductType(safeApp.goods_summary || "");
        setNote(safeApp.note || sellerData?.description || note || "");
      }
    } catch (err) {
      // keep screen usable
    } finally {
      setLoading(false);
    }
  };

  const submitApplication = async () => {
    if (!businessName.trim() || !contactName.trim() || !phone.trim() || !productType.trim()) {
      Alert.alert("Missing info", "Please fill all required fields.");
      return;
    }

    try {
      setSubmitting(true);

      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;

      if (!user) {
        Alert.alert("Error", "You must be logged in.");
        return;
      }

      const payload = {
        company_id: companyId,
        applicant_user_id: user.id,
        supplier_profile_id: sellerProfile?.id || null,
        business_name: businessName.trim(),
        display_name: contactName.trim(),
        phone: phone.trim(),
        email: email.trim() || null,
        city: city.trim() || null,
        country: country.trim() || null,
        goods_summary: productType.trim(),
        note: note.trim() || null,
        status: "pending",
        updated_at: new Date().toISOString(),
      };

      if (existingApplication?.id) {
        const existingStatus = String(existingApplication.status || "").toLowerCase();

        if (existingStatus === "approved") {
          Alert.alert(
            "Already approved",
            "You are already approved for this company."
          );
          return;
        }

        const { error } = await supabase
          .from("company_supplier_applications")
          .update(payload)
          .eq("id", existingApplication.id);

        if (error) {
          Alert.alert("Error", error.message);
          return;
        }
      } else {
        const { error } = await supabase
          .from("company_supplier_applications")
          .insert({
            ...payload,
            created_at: new Date().toISOString(),
          });

        if (error) {
          Alert.alert("Error", error.message);
          return;
        }
      }

      Alert.alert("Success", "Application sent to company.", [
        {
          text: "OK",
          onPress: () => router.back(),
        },
      ]);
    } catch (err: any) {
      Alert.alert("Error", err?.message || "Something went wrong.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator />
          <Text style={{ marginTop: 10 }}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const currentStatus = String(existingApplication?.status || "").toLowerCase();

  return (
    <>
      <Stack.Screen
        options={{
          title: "Apply to Supply",
        }}
      />

      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.container}>
          <Text style={styles.title}>
            Apply to {company?.name || "Company"}
          </Text>

          <Text style={styles.subtitle}>
            Submit your supplier request. The company will review and approve you.
          </Text>

          {existingApplication ? (
            <View style={styles.noticeCard}>
              <Text style={styles.noticeTitle}>Current application</Text>
              <Text style={styles.noticeText}>
                Status: {currentStatus || "pending"}
              </Text>
              {!!existingApplication.created_at ? (
                <Text style={styles.noticeText}>
                  Submitted: {new Date(existingApplication.created_at).toLocaleString()}
                </Text>
              ) : null}
            </View>
          ) : null}

          <View style={styles.card}>
            <Text style={styles.label}>Business / Store Name *</Text>
            <TextInput
              value={businessName}
              onChangeText={setBusinessName}
              style={styles.input}
              placeholder="Your business name"
            />

            <Text style={styles.label}>Contact Person *</Text>
            <TextInput
              value={contactName}
              onChangeText={setContactName}
              style={styles.input}
              placeholder="Your name"
            />

            <Text style={styles.label}>Phone *</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              style={styles.input}
              placeholder="Phone number"
            />

            <Text style={styles.label}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              style={styles.input}
              placeholder="Email"
              autoCapitalize="none"
              keyboardType="email-address"
            />

            <Text style={styles.label}>City</Text>
            <TextInput
              value={city}
              onChangeText={setCity}
              style={styles.input}
              placeholder="City"
            />

            <Text style={styles.label}>Country</Text>
            <TextInput
              value={country}
              onChangeText={setCountry}
              style={styles.input}
              placeholder="Country"
            />

            <Text style={styles.label}>What do you supply? *</Text>
            <TextInput
              value={productType}
              onChangeText={setProductType}
              style={styles.input}
              placeholder="e.g Eggs, Drinks, Clothes"
            />

            <Text style={styles.label}>Notes</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              style={[styles.input, { height: 100 }]}
              placeholder="Optional message..."
              multiline
            />
          </View>

          <Pressable
            style={[styles.button, submitting && { opacity: 0.6 }]}
            onPress={submitApplication}
            disabled={submitting}
          >
            <Text style={styles.buttonText}>
              {submitting
                ? "Submitting..."
                : existingApplication
                ? "Update Application"
                : "Apply to Supply"}
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: "#f3f4f6",
  },
  container: {
    padding: 20,
    paddingBottom: 40,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  title: {
    fontSize: 26,
    fontWeight: "900",
    marginBottom: 6,
    color: "#111827",
  },
  subtitle: {
    color: "#6b7280",
    marginBottom: 16,
  },
  noticeCard: {
    backgroundColor: "#eff6ff",
    borderColor: "#bfdbfe",
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    marginBottom: 16,
  },
  noticeTitle: {
    fontWeight: "900",
    color: "#1d4ed8",
    marginBottom: 6,
  },
  noticeText: {
    color: "#1e3a8a",
    lineHeight: 20,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    marginBottom: 20,
  },
  label: {
    fontWeight: "800",
    marginBottom: 6,
    marginTop: 10,
    color: "#111827",
  },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: "#fff",
  },
  button: {
    backgroundColor: "#081534",
    paddingVertical: 16,
    borderRadius: 18,
    alignItems: "center",
  },
  buttonText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 16,
  },
});