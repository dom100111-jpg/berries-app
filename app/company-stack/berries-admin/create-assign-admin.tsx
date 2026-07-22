// app/company-stack/berries-admin/create-assign-admin.tsx
// BERRIES OWNER - CREATE / ASSIGN SERVICE ADMINS
// Direct creation page: country -> city -> service -> Berries profile -> create.

import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { supabase } from "../../../src/lib/supabase";

const Icon = MaterialCommunityIcons as any;

const BLUE = "#8b5cf6";
const GREEN = "#10b981";
const DARK = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const BG = "#f7fbff";
const CARD = "#ffffff";
const WORLD_COUNTRY_URL = "https://countriesnow.space/api/v0.1/countries/iso";
const WORLD_COUNTRY_CURRENCY_URL = "https://countriesnow.space/api/v0.1/countries/currency";
const WORLD_COUNTRY_FLAG_URL = "https://countriesnow.space/api/v0.1/countries/flag/unicode";
const WORLD_COUNTRY_CITY_DATA_URL = "https://countriesnow.space/api/v0.1/countries";
const WORLD_CITY_URL = "https://countriesnow.space/api/v0.1/countries/cities";

const SERVICES = [
  { key: "ride", title: "Ride", icon: "car-outline" },
  { key: "delivery", title: "Delivery", icon: "truck-delivery-outline" },
  { key: "towing", title: "Towing", icon: "tow-truck" },
  { key: "ambulance", title: "Ambulance", icon: "ambulance" },
  { key: "logistics", title: "Logistics", icon: "warehouse" },
  { key: "truck", title: "Truck", icon: "truck-outline" },
  { key: "bus", title: "Bus", icon: "bus" },
  { key: "motorcycle", title: "Motorcycle", icon: "motorbike" },
  { key: "electrician", title: "Electrician", icon: "lightning-bolt-outline" },
  { key: "plumbing", title: "Plumbing", icon: "pipe-wrench" },
  { key: "cleaning", title: "Cleaning", icon: "broom" },
  { key: "mechanic", title: "Mechanic", icon: "wrench-outline" },
  { key: "gardening", title: "Gardening", icon: "flower-outline" },
  { key: "education", title: "Education", icon: "school-outline" },
  { key: "private-teacher", title: "Teacher", icon: "account-school-outline" },
  { key: "nursing", title: "Nursing", icon: "stethoscope" },
  { key: "babysitting", title: "Babysitting", icon: "baby-face-outline" },
];

type CountryRow = {
  id?: string;
  country_name?: string | null;
  country_code?: string | null;
  currency_code?: string | null;
  currency_symbol?: string | null;
  flag?: string | null;
  source?: string | null;
};

type CityRow = {
  id?: string;
  country_code?: string | null;
  city_name?: string | null;
  city?: string | null;
  source?: string | null;
};

type ProfileRow = {
  id?: string;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  username?: string | null;
  email?: string | null;
  phone?: string | null;
  avatar_url?: string | null;
  profile_image_url?: string | null;
  photo_url?: string | null;
  source?: string | null;
};

type CountriesNowResponse<T> = {
  error?: boolean;
  msg?: string;
  data?: T[] | null;
};

type CountriesNowIsoRow = {
  name?: string;
  country?: string;
  Iso2?: string;
  Iso3?: string;
  iso2?: string;
  iso3?: string;
};

type CountriesNowCurrencyRow = {
  name?: string;
  country?: string;
  currency?: string;
  iso2?: string;
  iso3?: string;
};

type CountriesNowFlagRow = {
  name?: string;
  iso2?: string;
  iso3?: string;
  unicodeFlag?: string;
};

type CountriesNowCityDataRow = {
  country?: string;
  iso2?: string;
  iso3?: string;
  cities?: string[];
};

type ApplicationRow = {
  id: string;
  provider_id?: string | null;
  user_id?: string | null;
  full_name?: string | null;
  display_name?: string | null;
  service_type?: string | null;
  requested_role?: string | null;
  city?: string | null;
  country_code?: string | null;
  status?: string | null;
};

function clean(value: string) {
  return value.replace(/-/g, " ").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function cityName(row: CityRow) {
  return String(row.city_name || row.city || "").trim();
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function profileName(user: ProfileRow | null) {
  if (!user) return "No Berries profile selected";
  return user.display_name || user.full_name || user.username || user.email || user.phone || user.user_id || user.id || "Berries profile";
}

function profileAvatar(user: ProfileRow | null) {
  return user?.avatar_url || user?.profile_image_url || user?.photo_url || "";
}

function countryCodeFlag(code: string) {
  const safeCode = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(safeCode)) return "";
  return safeCode
    .split("")
    .map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0)))
    .join("");
}

async function fetchCountriesNowRows<T>(url: string): Promise<T[]> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Country lookup failed (${response.status}).`);
  const payload = (await response.json()) as CountriesNowResponse<T>;
  if (payload?.error) throw new Error(payload.msg || "Country lookup returned an error.");
  return Array.isArray(payload?.data) ? payload.data : [];
}

export default function CreateAssignAdminScreen() {
  const { preselectedService, preselectedCity } = useLocalSearchParams<{
    preselectedService?: string;
    preselectedCity?: string;
  }>();

  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [worldCountries, setWorldCountries] = useState<CountryRow[]>([]);
  const [cities, setCities] = useState<CityRow[]>([]);
  const [applications, setApplications] = useState<ApplicationRow[]>([]);

  const [countryCode, setCountryCode] = useState("");
  const [countryName, setCountryName] = useState("");
  const [countrySearch, setCountrySearch] = useState("");
  const [citySearch, setCitySearch] = useState("");
  const [city, setCity] = useState(preselectedCity || "");
  const [role, setRole] = useState<"city_admin" | "country_admin">("city_admin");
  const [serviceType, setServiceType] = useState(preselectedService || "");
  const [commissionPercent, setCommissionPercent] = useState("");

  const [searchText, setSearchText] = useState("");
  const [foundUsers, setFoundUsers] = useState<ProfileRow[]>([]);
  const [selectedUser, setSelectedUser] = useState<ProfileRow | null>(null);
  const [manualUserId, setManualUserId] = useState("");
  const [countryPickerOpen, setCountryPickerOpen] = useState(false);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [profilePickerOpen, setProfilePickerOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [countriesLoading, setCountriesLoading] = useState(false);
  const [citiesLoading, setCitiesLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);

  const selectedUserId = selectedUser?.user_id || selectedUser?.id || manualUserId.trim();
  const allCountries = useMemo(() => {
    const merged = new Map<string, CountryRow>();
    [...worldCountries, ...countries].forEach((country) => {
      const code = String(country.country_code || "").trim().toUpperCase();
      const name = String(country.country_name || "").trim();
      if (!code && !name) return;
      const key = code || name.toLowerCase();
      const current = merged.get(key);
      merged.set(key, {
        ...country,
        ...current,
        country_code: current?.country_code || code,
        country_name: current?.country_name || name,
        currency_code: current?.currency_code || country.currency_code || "USD",
        currency_symbol: current?.currency_symbol || country.currency_symbol || "$",
        flag: current?.flag || country.flag || null,
      });
    });
    return Array.from(merged.values()).sort((a, b) =>
      String(a.country_name || a.country_code || "").localeCompare(String(b.country_name || b.country_code || ""))
    );
  }, [countries, worldCountries]);
  const safeCountryCode = useMemo(() => {
    const typedCode = countryCode.trim().toLowerCase();
    const typedName = countryName.trim().toLowerCase();
    const savedCountry = allCountries.find((country) => {
      const code = String(country.country_code || "").trim().toLowerCase();
      const name = String(country.country_name || "").trim().toLowerCase();
      return Boolean((typedCode && (typedCode === code || typedCode === name)) || (typedName && (typedName === code || typedName === name)));
    });
    return String(savedCountry?.country_code || countryCode.trim()).toUpperCase();
  }, [allCountries, countryCode, countryName]);
  const safeCountryName = useMemo(() => {
    const savedCountry = allCountries.find(
      (country) => String(country.country_code || "").trim().toUpperCase() === safeCountryCode
    );
    return countryName.trim() || savedCountry?.country_name || safeCountryCode;
  }, [allCountries, countryName, safeCountryCode]);
  const selectedCountry = useMemo(() => {
    return allCountries.find((country) => String(country.country_code || "").trim().toUpperCase() === safeCountryCode) || null;
  }, [allCountries, safeCountryCode]);
  const countryResults = useMemo(() => {
    const query = countrySearch.trim().toLowerCase();
    const rows = allCountries.filter((country) => {
      const code = String(country.country_code || "").toLowerCase();
      const name = String(country.country_name || "").toLowerCase();
      if (!query) return true;
      return name.startsWith(query) || code.startsWith(query) || name.includes(query);
    });
    return rows.slice(0, query ? 80 : 120);
  }, [allCountries, countrySearch]);
  const safeCity = city.trim();

  const countryCities = useMemo(() => {
    const unique = new Map<string, CityRow>();
    cities
      .filter((item) => String(item.country_code || "").toUpperCase() === safeCountryCode)
      .forEach((item) => {
        const name = cityName(item);
        if (name) unique.set(name.toLowerCase(), item);
      });
    return Array.from(unique.values()).sort((a, b) => cityName(a).localeCompare(cityName(b)));
  }, [cities, safeCountryCode]);
  const cityResults = useMemo(() => {
    const query = citySearch.trim().toLowerCase();
    const filtered = query
      ? countryCities.filter((item) => cityName(item).toLowerCase().includes(query))
      : countryCities;
    return filtered.slice(0, query ? 500 : 350);
  }, [citySearch, countryCities]);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [countryRes, appRes] = await Promise.all([
        supabase.from("berries_countries").select("id,country_name,country_code,currency_code,currency_symbol").order("country_name", { ascending: true }),
        supabase.from("berries_admin_applications").select("*").eq("status", "pending").order("created_at", { ascending: false }).limit(30),
      ]);

      setCountries((countryRes.data || []) as CountryRow[]);
      setApplications((appRes.data || []) as ApplicationRow[]);
    } catch (error: any) {
      Alert.alert("Create Admin", error?.message || "Could not load setup data.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadWorldCountries = useCallback(async () => {
    try {
      setCountriesLoading(true);
      const [isoRows, currencyRows, flagRows] = await Promise.all([
        fetchCountriesNowRows<CountriesNowIsoRow>(WORLD_COUNTRY_URL),
        fetchCountriesNowRows<CountriesNowCurrencyRow>(WORLD_COUNTRY_CURRENCY_URL).catch(() => []),
        fetchCountriesNowRows<CountriesNowFlagRow>(WORLD_COUNTRY_FLAG_URL).catch(() => []),
      ]);

      let countryRows = isoRows;
      if (!countryRows.length) {
        const cityDataRows = await fetchCountriesNowRows<CountriesNowCityDataRow>(WORLD_COUNTRY_CITY_DATA_URL);
        countryRows = cityDataRows.map((row) => ({
          name: row.country,
          Iso2: row.iso2,
          Iso3: row.iso3,
        }));
      }

      const currencyByCode = new Map<string, string>();
      currencyRows.forEach((row) => {
        const code = String(row.iso2 || "").toUpperCase();
        const currency = String(row.currency || "").toUpperCase();
        if (code && currency) currencyByCode.set(code, currency);
      });

      const flagByCode = new Map<string, string>();
      flagRows.forEach((row) => {
        const code = String(row.iso2 || "").toUpperCase();
        const flag = String(row.unicodeFlag || "");
        if (code && flag) flagByCode.set(code, flag);
      });

      const unique = new Map<string, CountryRow>();
      countryRows.forEach((row) => {
        const code = String(row.Iso2 || row.iso2 || "").trim().toUpperCase();
        const name = String(row.name || row.country || code).trim();
        if (!code || !name) return;
        const currencyCode = currencyByCode.get(code) || "USD";
        unique.set(code, {
          country_name: name,
          country_code: code,
          currency_code: currencyCode,
          currency_symbol: currencyCode,
          flag: flagByCode.get(code) || countryCodeFlag(code),
          source: "countries_now",
        });
      });

      setWorldCountries(Array.from(unique.values()));
    } catch (error: any) {
      console.warn("World country lookup failed:", error?.message || error);
      Alert.alert("Countries", error?.message || "Could not connect the global country list.");
    } finally {
      setCountriesLoading(false);
    }
  }, []);

  const loadCitiesForCountry = useCallback(async (country: string, name?: string) => {
    if (!country) {
      setCities([]);
      return;
    }

    try {
      setCitiesLoading(true);
      const { data, error } = await supabase
        .from("berries_country_cities")
        .select("*")
        .eq("country_code", country)
        .eq("status", "active")
        .order("city_name", { ascending: true })
        .limit(500);

      if (error) throw error;
      const collectedCities = ((data || []) as CityRow[]).map((item) => ({ ...item, source: item.source || "berries" }));
      let worldCityRows: CityRow[] = [];

      if (name) {
        try {
          const response = await fetch(WORLD_CITY_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ country: name }),
          });
          if (response.ok) {
            const payload = await response.json();
            const names = Array.isArray(payload?.data) ? payload.data : [];
            worldCityRows = names
              .map((cityNameValue: unknown) => String(cityNameValue || "").trim())
              .filter(Boolean)
              .map((cityNameValue: string) => ({
                country_code: country,
                city_name: cityNameValue,
                source: "countries_now",
              }));
          }
        } catch (cityError) {
          console.warn("World city lookup failed:", cityError);
        }
      }

      const unique = new Map<string, CityRow>();
      [...collectedCities, ...worldCityRows].forEach((item) => {
        const nameKey = cityName(item);
        if (nameKey) unique.set(nameKey.toLowerCase(), item);
      });
      setCities(Array.from(unique.values()));
    } catch (error: any) {
      Alert.alert("Cities", error?.message || "Could not load cities for this country.");
    } finally {
      setCitiesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    loadWorldCountries();
  }, [loadWorldCountries]);

  useEffect(() => {
    loadCitiesForCountry(safeCountryCode, safeCountryName);
  }, [loadCitiesForCountry, safeCountryCode, safeCountryName]);

  const chooseCountry = useCallback((country: CountryRow) => {
    setCountryCode(String(country.country_code || "").toUpperCase());
    setCountryName(country.country_name || "");
    setCountrySearch(country.country_name || country.country_code || "");
    setCity("");
    setCitySearch("");
    setCountryPickerOpen(false);
    if (role === "city_admin") setCityPickerOpen(true);
  }, [role]);

  const openCityPicker = useCallback(() => {
    if (!safeCountryCode) {
      Alert.alert("Choose Country", "Type or select the country first, then choose the city from the list.");
      return;
    }
    setCityPickerOpen(true);
  }, [safeCountryCode]);

  const chooseCity = useCallback((name: string) => {
    setCity(name);
    setCitySearch("");
    setCityPickerOpen(false);
  }, []);

  const chooseProfile = useCallback((user: ProfileRow) => {
    setSelectedUser(user);
    setManualUserId("");
    setProfilePickerOpen(false);
  }, []);

  const searchProfiles = useCallback(async () => {
    const safe = searchText.trim();
    if (!safe) {
      Alert.alert("Search", "Type an email, name, phone, or user ID.");
      return;
    }

    try {
      setSearching(true);
      const { data: rpcRows, error: rpcError } = await supabase.rpc("berries_search_users_for_admin", {
        p_search: safe,
      });

      let rows = (rpcRows || []) as ProfileRow[];

      if (rpcError) {
        console.warn("berries_search_users_for_admin fallback:", rpcError.message);
        const ilike = [
          `full_name.ilike.%${safe}%`,
          `username.ilike.%${safe}%`,
          `email.ilike.%${safe}%`,
          `phone.ilike.%${safe}%`,
        ].join(",");

        const { data, error } = await supabase
          .from("profiles")
          .select("id,full_name,username,email,phone,avatar_url,profile_image_url,photo_url")
          .or(ilike)
          .limit(20);

        if (error) throw error;

        let exactRows: ProfileRow[] = [];
        if (isUuid(safe)) {
          const { data: exactData, error: exactError } = await supabase
            .from("profiles")
            .select("id,full_name,username,email,phone,avatar_url,profile_image_url,photo_url")
            .eq("id", safe)
            .limit(5);

          if (exactError) throw exactError;

          exactRows = ((exactData || []) as ProfileRow[]).map((item) => ({
            ...item,
            user_id: item.id || null,
            display_name: item.full_name || item.username || null,
            source: "profile",
          }));
        }

        rows = [
          ...(((data || []) as ProfileRow[]).map((item) => ({
            ...item,
            user_id: item.id || null,
            display_name: item.full_name || item.username || null,
            source: "profile",
          }))),
          ...exactRows,
        ];
      }

      const unique = new Map<string, ProfileRow>();
      rows.forEach((item) => {
        const key = item.user_id || item.id;
        if (key) unique.set(key, item);
      });

      const uniqueRows = Array.from(unique.values());
      setFoundUsers(uniqueRows);
      if (uniqueRows.length) {
        setProfilePickerOpen(true);
      } else {
        Alert.alert("No user found", "Search by the user's verified email or phone number. If the backend search migration is not applied yet, apply it first.");
      }
    } catch (error: any) {
      Alert.alert("User Search", error?.message || "Could not search Berries users.");
    } finally {
      setSearching(false);
    }
  }, [searchText]);

  const createAssignment = useCallback(async () => {
    try {
      if (!safeCountryCode) {
        Alert.alert("Missing country", "Enter or select a country code first.");
        return;
      }
      if (role === "city_admin" && !safeCity) {
        Alert.alert("Missing city", "Choose the city for this city admin from the city list.");
        return;
      }
      if (!serviceType) {
        Alert.alert("Missing service", "Choose the service this admin will manage.");
        return;
      }
      if (!selectedUserId) {
        Alert.alert("Missing user", "Select a Berries profile or paste the user's auth ID.");
        return;
      }

      setSaving(true);
      const { data: authData } = await supabase.auth.getUser();
      const ownerId = authData.user?.id || null;

      if (countryName.trim() || safeCountryCode) {
        const { error: countryError } = await supabase.from("berries_countries").upsert(
          {
            country_code: safeCountryCode,
            country_name: safeCountryName,
            currency_code: selectedCountry?.currency_code || "USD",
            currency_symbol: selectedCountry?.currency_symbol || "$",
            status: "active",
          },
          { onConflict: "country_code" }
        );
        if (countryError) throw countryError;
      }

      if (role === "city_admin" && safeCity) {
        const { error: cityError } = await supabase.from("berries_country_cities").upsert(
          {
            country_code: safeCountryCode,
            city_name: safeCity,
            source: "admin_assignment",
            status: "active",
          },
          { onConflict: "country_code,city_name" }
        );
        if (cityError) throw cityError;
      }

      const { error } = await supabase.from("berries_service_admins").insert({
        user_id: selectedUserId,
        service_type: serviceType,
        role,
        country_code: safeCountryCode,
        city: role === "city_admin" ? safeCity : null,
        status: "active",
        commission_percent: commissionPercent ? Number(commissionPercent) : null,
        created_by: ownerId,
      });

      if (error) throw error;

      Alert.alert(
        "Admin Created",
        `${profileName(selectedUser)} is now ${clean(serviceType)} ${clean(role)} for ${role === "city_admin" ? `${safeCity}, ` : ""}${safeCountryCode}.`,
        [{ text: "OK", onPress: () => router.back() }]
      );
    } catch (error: any) {
      Alert.alert("Create Failed", error?.message || "Could not create this admin.");
    } finally {
      setSaving(false);
    }
  }, [commissionPercent, countryName, role, safeCity, safeCountryCode, safeCountryName, selectedCountry, selectedUser, selectedUserId, serviceType]);

  const promoteApplication = useCallback(async (app: ApplicationRow) => {
    try {
      const appService = app.service_type || serviceType;
      const appUserId = app.user_id || app.provider_id;
      const appCountry = String(app.country_code || "").toUpperCase();
      const appCity = app.city || "";
      const appRole = (app.requested_role || "city_admin") as "city_admin" | "country_admin";

      if (!appService || !appUserId || !appCountry || (appRole === "city_admin" && !appCity)) {
        Alert.alert("Missing data", "This application must include user, service, country, and city before approval.");
        return;
      }

      setSaving(true);
      const { data: authData } = await supabase.auth.getUser();
      const ownerId = authData.user?.id || null;

      const { error: reviewError } = await supabase
        .from("berries_admin_applications")
        .update({ status: "approved", reviewed_by: ownerId, reviewed_at: new Date().toISOString() })
        .eq("id", app.id);
      if (reviewError) throw reviewError;

      const { error } = await supabase.from("berries_service_admins").insert({
        application_id: app.id,
        user_id: appUserId,
        service_type: appService,
        role: appRole,
        country_code: appCountry,
        city: appRole === "city_admin" ? appCity : null,
        status: "active",
        created_by: ownerId,
      });

      if (error) throw error;
      Alert.alert("Approved", "Application approved and admin created.");
      loadData();
    } catch (error: any) {
      Alert.alert("Approve Failed", error?.message || "Could not approve this application.");
    } finally {
      setSaving(false);
    }
  }, [loadData, serviceType]);

  if (loading) {
    return (
      <SafeAreaView style={styles.center}>
        <ActivityIndicator color={BLUE} size="large" />
        <Text style={styles.loadingText}>Opening creator...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={() => router.back()}>
          <Icon name="chevron-left" size={22} color={DARK} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Create Admin</Text>
          <Text style={styles.headerSub}>Country, city, service, profile, create</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Section title="1. Country">
          <Pressable style={styles.selectBox} onPress={() => setCountryPickerOpen(true)}>
            {selectedCountry?.flag ? (
              <Text style={styles.countryFlag}>{selectedCountry.flag}</Text>
            ) : (
              <Icon name="earth" size={21} color={safeCountryCode ? BLUE : MUTED} />
            )}
            <View style={{ flex: 1 }}>
              <Text style={[styles.selectLabel, safeCountryCode && styles.selectLabelActive]}>
                {safeCountryName && safeCountryCode ? `${safeCountryName} (${safeCountryCode})` : "Choose a country"}
              </Text>
              <Text style={styles.selectMeta}>
                {countriesLoading
                  ? "Loading real-world countries..."
                  : allCountries.length
                  ? `${allCountries.length} countries available`
                  : "Tap to search countries"}
              </Text>
            </View>
            <Icon name="chevron-down" size={22} color={MUTED} />
          </Pressable>

          <Text style={styles.helpText}>Country is selected from a live country list, then city is selected from that country.</Text>
        </Section>

        <Section title="2. Role and City">
          <View style={styles.roleRow}>
            <Pressable
              style={[styles.roleBtn, role === "city_admin" && styles.roleBtnActive]}
              onPress={() => setRole("city_admin")}
            >
              <Icon name="city" size={18} color={role === "city_admin" ? "#fff" : BLUE} />
              <Text style={[styles.roleText, role === "city_admin" && styles.roleTextActive]}>City Admin</Text>
            </Pressable>
            <Pressable
              style={[styles.roleBtn, role === "country_admin" && styles.roleBtnActive]}
              onPress={() => {
                setRole("country_admin");
                setCity("");
              }}
            >
              <Icon name="flag-outline" size={18} color={role === "country_admin" ? "#fff" : BLUE} />
              <Text style={[styles.roleText, role === "country_admin" && styles.roleTextActive]}>Country Admin</Text>
            </Pressable>
          </View>

          {role === "city_admin" ? (
            <>
              <Pressable
                style={[styles.selectBox, !safeCountryCode && styles.selectBoxDisabled]}
                onPress={openCityPicker}
              >
                <Icon name="map-marker-radius-outline" size={21} color={safeCity ? BLUE : MUTED} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.selectLabel, safeCity && styles.selectLabelActive]}>
                    {safeCity || "Choose a city"}
                  </Text>
                  <Text style={styles.selectMeta}>
                    {citiesLoading
                      ? "Loading cities..."
                      : safeCountryCode
                      ? `${countryCities.length} cities available in ${safeCountryCode}`
                      : "Choose a country first"}
                  </Text>
                </View>
                <Icon name="chevron-down" size={22} color={MUTED} />
              </Pressable>
              {safeCountryCode ? (
                <Text style={styles.helpText}>Tap the city box and choose from the real-world city list for this country.</Text>
              ) : (
                <Text style={styles.helpText}>Country comes first. After that this page opens the city list for that country.</Text>
              )}
            </>
          ) : (
            <Text style={styles.helpText}>Country admin will manage this service across every city in {safeCountryCode || "the selected country"}.</Text>
          )}
        </Section>

        <Section title="3. Service">
          <View style={styles.serviceGrid}>
            {SERVICES.map((service) => {
              const active = serviceType === service.key;
              return (
                <Pressable
                  key={service.key}
                  style={[styles.serviceItem, active && styles.serviceItemActive]}
                  onPress={() => setServiceType(service.key)}
                >
                  <Icon name={service.icon} size={22} color={active ? BLUE : MUTED} />
                  <Text style={[styles.serviceText, active && styles.serviceTextActive]}>{service.title}</Text>
                </Pressable>
              );
            })}
          </View>
        </Section>

        <Section title="4. Berries Profile">
          <View style={styles.searchRow}>
            <TextInput
              style={[styles.input, { flex: 1 }]}
              value={searchText}
              onChangeText={setSearchText}
              placeholder="Email, name, phone, or user ID"
              placeholderTextColor="#94a3b8"
              autoCapitalize="none"
              keyboardType="email-address"
              returnKeyType="search"
              onSubmitEditing={searchProfiles}
            />
            <Pressable style={styles.searchBtn} onPress={searchProfiles} disabled={searching}>
              {searching ? <ActivityIndicator color="#fff" size="small" /> : <Icon name="magnify" size={18} color="#fff" />}
            </Pressable>
          </View>

          {foundUsers.length ? (
            <Pressable style={styles.resultsBtn} onPress={() => setProfilePickerOpen(true)}>
              <Icon name="account-search-outline" size={18} color={BLUE} />
              <Text style={styles.resultsText}>
                {foundUsers.length} profile{foundUsers.length === 1 ? "" : "s"} found. Tap to choose.
              </Text>
              <Icon name="chevron-right" size={20} color={MUTED} />
            </Pressable>
          ) : null}

          <Text style={styles.manualLabel}>Or paste exact auth/user ID</Text>
          <TextInput
            style={styles.input}
            value={manualUserId}
            onChangeText={(value) => {
              setManualUserId(value);
              if (value.trim()) setSelectedUser(null);
            }}
            placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            placeholderTextColor="#94a3b8"
            autoCapitalize="none"
          />

          <View style={styles.selectedBox}>
            <ProfileAvatar user={selectedUser} selected={Boolean(selectedUserId)} />
            <View style={{ flex: 1 }}>
              <Text style={styles.selectedTitle}>{selectedUser ? profileName(selectedUser) : selectedUserId ? "Manual user ID selected" : "No user selected"}</Text>
              <Text style={styles.selectedMeta}>{selectedUserId || "Search a Berries profile or paste a user ID."}</Text>
            </View>
          </View>
        </Section>

        <Section title="5. Create">
          <TextInput
            style={styles.input}
            value={commissionPercent}
            onChangeText={setCommissionPercent}
            placeholder="Commission % optional"
            placeholderTextColor="#94a3b8"
            keyboardType="numeric"
          />

          <View style={styles.summaryBox}>
            <Summary label="Country" value={safeCountryCode || "-"} />
            <Summary label="Role" value={clean(role)} />
            <Summary label="City" value={role === "city_admin" ? safeCity || "-" : "All cities"} />
            <Summary label="Service" value={serviceType ? clean(serviceType) : "-"} />
            <Summary label="User" value={selectedUserId ? `${selectedUserId.slice(0, 14)}...` : "-"} />
          </View>

          <Pressable style={[styles.createBtn, saving && { opacity: 0.5 }]} onPress={createAssignment} disabled={saving}>
            {saving ? <ActivityIndicator color="#fff" size="small" /> : <Icon name="account-plus" size={18} color="#fff" />}
            <Text style={styles.createText}>Create Admin Assignment</Text>
          </Pressable>
        </Section>

        {applications.length ? (
          <Section title="Pending Applications">
            {applications.map((app) => (
              <View key={app.id} style={styles.appCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.appName}>{app.full_name || app.display_name || "Applicant"}</Text>
                  <Text style={styles.appMeta}>
                    {clean(app.service_type || "service")} · {app.city || "City"}, {app.country_code || "Country"}
                  </Text>
                </View>
                <Pressable style={[styles.approveBtn, saving && { opacity: 0.5 }]} onPress={() => promoteApplication(app)} disabled={saving}>
                  <Text style={styles.approveText}>Approve</Text>
                </Pressable>
              </View>
            ))}
          </Section>
        ) : null}

        <View style={{ height: 34 }} />
      </ScrollView>

      <Modal
        visible={countryPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCountryPickerOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 14 : 0}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalSheet, styles.keyboardSafeSheet]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Choose Country</Text>
                <Text style={styles.modalSub}>Search by country name or country code.</Text>
              </View>
              <Pressable style={styles.closeBtn} onPress={() => setCountryPickerOpen(false)}>
                <Icon name="close" size={20} color={DARK} />
              </Pressable>
            </View>

            <View style={styles.modalSearchWrap}>
              <Icon name="magnify" size={18} color={MUTED} />
              <TextInput
                style={styles.modalSearchInput}
                value={countrySearch}
                onChangeText={setCountrySearch}
                placeholder="Start typing a country..."
                placeholderTextColor="#94a3b8"
                autoCapitalize="words"
              />
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              {countriesLoading && !allCountries.length ? (
                <View style={styles.emptyBox}>
                  <ActivityIndicator color={BLUE} />
                  <Text style={styles.emptyTitle}>Loading countries</Text>
                </View>
              ) : countryResults.length ? (
                countryResults.map((country) => {
                  const code = String(country.country_code || "").toUpperCase();
                  const active = code === safeCountryCode;
                  return (
                    <Pressable
                      key={`${code}-${country.country_name}`}
                      style={[styles.pickerItem, active && styles.pickerItemActive]}
                      onPress={() => chooseCountry(country)}
                    >
                      {country.flag ? <Text style={styles.countryFlagSmall}>{country.flag}</Text> : <Icon name="earth" size={18} color={MUTED} />}
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.pickerText, active && styles.pickerTextActive]}>{country.country_name || code}</Text>
                        <Text style={styles.pickerMeta}>
                          {code} · {country.currency_code || "USD"}
                        </Text>
                      </View>
                      {active ? <Icon name="check-circle" size={18} color={BLUE} /> : null}
                    </Pressable>
                  );
                })
              ) : (
                <View style={styles.emptyBox}>
                  <Icon name="earth-off" size={28} color={MUTED} />
                  <Text style={styles.emptyTitle}>No countries found</Text>
                  <Text style={styles.emptyText}>Check your spelling or internet connection, then try again.</Text>
                </View>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={cityPickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCityPickerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Choose City</Text>
                <Text style={styles.modalSub}>
                  {safeCountryCode ? `${safeCountryCode} city administration scope` : "Choose a country first"}
                </Text>
              </View>
              <Pressable style={styles.closeBtn} onPress={() => setCityPickerOpen(false)}>
                <Icon name="close" size={20} color={DARK} />
              </Pressable>
            </View>

            <View style={styles.modalSearchWrap}>
              <Icon name="magnify" size={18} color={MUTED} />
              <TextInput
                style={styles.modalSearchInput}
                value={citySearch}
                onChangeText={setCitySearch}
                placeholder="Search city..."
                placeholderTextColor="#94a3b8"
                autoCapitalize="words"
              />
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent} keyboardShouldPersistTaps="handled">
              {citiesLoading ? (
                <View style={styles.emptyBox}>
                  <ActivityIndicator color={BLUE} />
                  <Text style={styles.emptyTitle}>Loading cities</Text>
                </View>
              ) : cityResults.length ? (
                <>
                  {countryCities.length > cityResults.length ? (
                    <Text style={styles.resultHint}>
                      Showing {cityResults.length} of {countryCities.length} cities. Search to narrow the list.
                    </Text>
                  ) : null}
                  {cityResults.map((item) => {
                  const name = cityName(item);
                  const active = name.toLowerCase() === safeCity.toLowerCase();
                  return (
                    <Pressable
                      key={`${item.country_code || safeCountryCode}-${name}`}
                      style={[styles.pickerItem, active && styles.pickerItemActive]}
                      onPress={() => chooseCity(name)}
                    >
                      <Icon name={active ? "check-circle" : "city-variant-outline"} size={18} color={active ? BLUE : MUTED} />
                      <Text style={[styles.pickerText, active && styles.pickerTextActive]}>{name}</Text>
                    </Pressable>
                  );
                  })}
                </>
              ) : (
                <View style={styles.emptyBox}>
                  <Icon name="map-search-outline" size={28} color={MUTED} />
                  <Text style={styles.emptyTitle}>No cities found</Text>
                  <Text style={styles.emptyText}>Try another city search, or check your internet connection so the world city list can load.</Text>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <Modal
        visible={profilePickerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setProfilePickerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Choose Berries Profile</Text>
                <Text style={styles.modalSub}>Tap the profile you want to assign as admin.</Text>
              </View>
              <Pressable style={styles.closeBtn} onPress={() => setProfilePickerOpen(false)}>
                <Icon name="close" size={20} color={DARK} />
              </Pressable>
            </View>

            <ScrollView style={styles.modalScroll} contentContainerStyle={styles.modalContent}>
              {foundUsers.length ? (
                foundUsers.map((user) => {
                  const userId = user.user_id || user.id || "";
                  const active = selectedUserId === userId;
                  return (
                    <Pressable
                      key={userId}
                      style={[styles.userItem, styles.modalUserItem, active && styles.userItemActive]}
                      onPress={() => chooseProfile(user)}
                    >
                      <ProfileAvatar user={user} selected={active} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.userName}>{profileName(user)}</Text>
                        <Text style={styles.userMeta}>{user.email || user.phone || userId}</Text>
                      </View>
                      {active ? <Icon name="check-circle" size={18} color={GREEN} /> : null}
                    </Pressable>
                  );
                })
              ) : (
                <View style={styles.emptyBox}>
                  <Icon name="account-search-outline" size={28} color={MUTED} />
                  <Text style={styles.emptyTitle}>No profiles loaded</Text>
                  <Text style={styles.emptyText}>Search by email, name, phone, or user ID first.</Text>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function ProfileAvatar({ user, selected }: { user: ProfileRow | null; selected?: boolean }) {
  const avatar = profileAvatar(user);
  const initial = profileName(user).trim().slice(0, 1).toUpperCase() || "U";

  return (
    <View style={[styles.profileAvatar, selected && styles.profileAvatarSelected]}>
      {avatar ? (
        <Image source={{ uri: avatar }} style={styles.profileAvatarImage} />
      ) : (
        <Text style={[styles.profileAvatarText, selected && styles.profileAvatarTextSelected]}>{initial}</Text>
      )}
    </View>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.summaryRow}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BG },
  center: { flex: 1, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  loadingText: { marginTop: 8, color: MUTED, fontSize: 11, fontWeight: "800" },
  header: {
    backgroundColor: CARD,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  backBtn: { width: 38, height: 38, borderRadius: 19, backgroundColor: BG, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 17, fontWeight: "900", color: DARK },
  headerSub: { marginTop: 1, fontSize: 10, fontWeight: "800", color: MUTED },
  content: { padding: 12, paddingBottom: 36 },
  section: {
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 18,
    padding: 12,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 14, fontWeight: "900", color: DARK, marginBottom: 10 },
  row: { flexDirection: "row", gap: 8 },
  halfInput: { flex: 1 },
  input: {
    minHeight: 46,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    paddingHorizontal: 12,
    fontSize: 12,
    fontWeight: "800",
    color: DARK,
  },
  chipRow: { gap: 7, paddingTop: 9 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#f8fafc",
  },
  chipActive: { borderColor: BLUE, backgroundColor: "#eff6ff" },
  chipText: { fontSize: 10, fontWeight: "900", color: MUTED },
  chipTextActive: { color: BLUE },
  roleRow: { flexDirection: "row", gap: 8, marginBottom: 10 },
  roleBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: BORDER,
    backgroundColor: CARD,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  roleBtnActive: { backgroundColor: BLUE, borderColor: BLUE },
  roleText: { fontSize: 12, fontWeight: "900", color: BLUE },
  roleTextActive: { color: "#fff" },
  selectBox: {
    minHeight: 58,
    borderWidth: 1.5,
    borderColor: BORDER,
    borderRadius: 14,
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  selectBoxDisabled: { backgroundColor: "#f8fafc", opacity: 0.8 },
  selectLabel: { color: MUTED, fontSize: 13, fontWeight: "900" },
  selectLabelActive: { color: DARK },
  selectMeta: { marginTop: 2, color: MUTED, fontSize: 9, fontWeight: "800" },
  countryFlag: { width: 24, fontSize: 22, textAlign: "center" },
  countryFlagSmall: { width: 22, fontSize: 18, textAlign: "center" },
  helpText: { marginTop: 8, color: MUTED, fontSize: 10, fontWeight: "800", lineHeight: 14 },
  serviceGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  serviceItem: {
    minWidth: 76,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: BORDER,
    paddingHorizontal: 10,
    paddingVertical: 9,
    alignItems: "center",
    gap: 4,
  },
  serviceItemActive: { borderColor: BLUE, backgroundColor: "#eff6ff" },
  serviceText: { fontSize: 9, fontWeight: "900", color: MUTED },
  serviceTextActive: { color: BLUE },
  searchRow: { flexDirection: "row", gap: 8 },
  searchBtn: { width: 48, borderRadius: 14, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  resultsBtn: {
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#c4b5fd",
    backgroundColor: "#f5f3ff",
    minHeight: 44,
    paddingHorizontal: 11,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  resultsText: { flex: 1, color: BLUE, fontSize: 11, fontWeight: "900" },
  userItem: {
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  userItemActive: { borderColor: GREEN, backgroundColor: "#ecfdf5" },
  profileAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#eff6ff",
    borderWidth: 1,
    borderColor: BORDER,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  profileAvatarSelected: { borderColor: GREEN, backgroundColor: "#ecfdf5" },
  profileAvatarImage: { width: 38, height: 38, borderRadius: 19 },
  profileAvatarText: { color: BLUE, fontSize: 14, fontWeight: "900" },
  profileAvatarTextSelected: { color: GREEN },
  userName: { color: DARK, fontSize: 12, fontWeight: "900" },
  userMeta: { marginTop: 2, color: MUTED, fontSize: 9, fontWeight: "800" },
  manualLabel: { marginTop: 12, marginBottom: 5, color: MUTED, fontSize: 10, fontWeight: "900" },
  selectedBox: {
    marginTop: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#bbf7d0",
    backgroundColor: "#ecfdf5",
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  selectedTitle: { color: "#065f46", fontSize: 12, fontWeight: "900" },
  selectedMeta: { marginTop: 2, color: "#047857", fontSize: 9, fontWeight: "800" },
  summaryBox: { marginTop: 10, borderRadius: 14, backgroundColor: "#f8fafc", padding: 10, gap: 6 },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
  summaryLabel: { color: MUTED, fontSize: 10, fontWeight: "900" },
  summaryValue: { flex: 1, color: DARK, fontSize: 10, fontWeight: "900", textAlign: "right" },
  createBtn: {
    marginTop: 12,
    minHeight: 50,
    borderRadius: 999,
    backgroundColor: GREEN,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  createText: { color: "#fff", fontSize: 13, fontWeight: "900" },
  appCard: {
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    padding: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 7,
  },
  appName: { color: DARK, fontSize: 12, fontWeight: "900" },
  appMeta: { marginTop: 2, color: MUTED, fontSize: 9, fontWeight: "800" },
  approveBtn: { borderRadius: 999, backgroundColor: BLUE, paddingHorizontal: 12, paddingVertical: 8 },
  approveText: { color: "#fff", fontSize: 10, fontWeight: "900" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.36)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "78%",
    backgroundColor: CARD,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 12,
    borderWidth: 1,
    borderColor: BORDER,
  },
  keyboardSafeSheet: {
    maxHeight: "72%",
  },
  modalHeader: {
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  modalTitle: { color: DARK, fontSize: 15, fontWeight: "900" },
  modalSub: { marginTop: 2, color: MUTED, fontSize: 10, fontWeight: "800" },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: BG,
    alignItems: "center",
    justifyContent: "center",
  },
  modalSearchWrap: {
    marginHorizontal: 12,
    marginTop: 10,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  modalSearchInput: { flex: 1, color: DARK, fontSize: 12, fontWeight: "800", paddingVertical: 8 },
  modalScroll: { maxHeight: 460 },
  modalContent: { padding: 12, paddingBottom: 26 },
  pickerItem: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 12,
    marginBottom: 8,
    backgroundColor: "#fff",
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  pickerItemActive: { borderColor: BLUE, backgroundColor: "#eff6ff" },
  pickerText: { flex: 1, color: DARK, fontSize: 12, fontWeight: "900" },
  pickerTextActive: { color: BLUE },
  pickerMeta: { marginTop: 2, color: MUTED, fontSize: 9, fontWeight: "800" },
  resultHint: { marginBottom: 8, color: MUTED, fontSize: 10, fontWeight: "800", textAlign: "center" },
  modalUserItem: { marginTop: 0, marginBottom: 8 },
  emptyBox: {
    minHeight: 130,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 16,
    backgroundColor: "#f8fafc",
    padding: 18,
  },
  emptyTitle: { marginTop: 8, color: DARK, fontSize: 13, fontWeight: "900" },
  emptyText: { marginTop: 4, color: MUTED, fontSize: 10, fontWeight: "800", textAlign: "center", lineHeight: 15 },
});
