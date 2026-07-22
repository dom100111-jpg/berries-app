import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const Icon = MaterialCommunityIcons as any;

const BLUE = "#0f67ff";
const TEXT = "#111827";
const MUTED = "#64748b";
const BORDER = "#dbeafe";
const CARD = "#ffffff";
const BG = "#f7fbff";
const WORLD_COUNTRY_URL = "https://countriesnow.space/api/v0.1/countries/iso";
const WORLD_COUNTRY_CITY_DATA_URL = "https://countriesnow.space/api/v0.1/countries";
const WORLD_CITY_URL = "https://countriesnow.space/api/v0.1/countries/cities";

export type ProviderServiceCountry = {
  code: string;
  name: string;
  flag?: string;
};

type Props = {
  countryCode: string;
  countryName: string;
  city: string;
  onCountryChange: (country: ProviderServiceCountry) => void;
  onCityChange: (city: string) => void;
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
  iso2?: string;
};

type CountriesNowCityDataRow = {
  country?: string;
  iso2?: string;
  cities?: string[];
};

function normalizeText(value?: string | null) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function flagForCode(code: string) {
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

function countryRowsToOptions(rows: CountriesNowIsoRow[]) {
  const unique = new Map<string, ProviderServiceCountry>();
  rows.forEach((row) => {
    const code = String(row.Iso2 || row.iso2 || "").trim().toUpperCase();
    const name = String(row.name || row.country || code).trim();
    if (!code || !name) return;
    unique.set(code, { code, name, flag: flagForCode(code) });
  });
  return Array.from(unique.values()).sort((a, b) => a.name.localeCompare(b.name));
}

function intlCountryOptions() {
  const supportedValuesOf = (Intl as any)?.supportedValuesOf;
  const DisplayNames = (Intl as any)?.DisplayNames;
  if (typeof supportedValuesOf !== "function" || typeof DisplayNames !== "function") return [];

  try {
    const displayNames = new DisplayNames(["en"], { type: "region" });
    return supportedValuesOf("region")
      .map((code: string) => String(code || "").trim().toUpperCase())
      .filter((code: string) => /^[A-Z]{2}$/.test(code))
      .map((code: string) => ({
        code,
        name: String(displayNames.of(code) || code),
        flag: flagForCode(code),
      }))
      .sort((a: ProviderServiceCountry, b: ProviderServiceCountry) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

function citiesFromCountryRows(rows: CountriesNowCityDataRow[], country: ProviderServiceCountry) {
  const code = country.code.trim().toUpperCase();
  const name = normalizeText(country.name);
  const row = rows.find((item) => {
    const rowCode = String(item.iso2 || "").trim().toUpperCase();
    const rowName = normalizeText(item.country);
    return rowCode === code || (!!rowName && !!name && (rowName === name || rowName.includes(name) || name.includes(rowName)));
  });

  const unique = new Map<string, string>();
  (Array.isArray(row?.cities) ? row?.cities : [])
    .map((item: unknown) => String(item || "").trim())
    .filter(Boolean)
    .forEach((cityName: string) => unique.set(normalizeText(cityName), cityName));
  return Array.from(unique.values()).sort((a, b) => a.localeCompare(b));
}

function countryKey(country: ProviderServiceCountry) {
  return `${country.code}:${country.name}`.toLowerCase();
}

export default function ProviderServiceLocationPicker({
  countryCode,
  countryName,
  city,
  onCountryChange,
  onCityChange,
}: Props) {
  const [countries, setCountries] = useState<ProviderServiceCountry[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [citiesForCountry, setCitiesForCountry] = useState("");
  const [countrySearch, setCountrySearch] = useState("");
  const [citySearch, setCitySearch] = useState("");
  const [countryModalOpen, setCountryModalOpen] = useState(false);
  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [loadingCountries, setLoadingCountries] = useState(false);
  const [loadingCities, setLoadingCities] = useState(false);

  const selectedCountryLabel = useMemo(() => {
    const flag = countryCode ? flagForCode(countryCode) : "";
    const name = countryName || countryCode;
    if (!name) return "Choose country";
    return [flag, name, countryCode ? `(${countryCode})` : ""].filter(Boolean).join(" ");
  }, [countryCode, countryName]);

  const filteredCountries = useMemo(() => {
    const query = normalizeText(countrySearch);
    const rows = query
      ? countries.filter((country) => {
          const code = normalizeText(country.code);
          const name = normalizeText(country.name);
          return name.startsWith(query) || code.startsWith(query) || name.includes(query);
        })
      : countries;
    return rows.slice(0, query ? 100 : 180);
  }, [countries, countrySearch]);

  const filteredCities = useMemo(() => {
    const query = normalizeText(citySearch);
    const rows = query ? cities.filter((item) => normalizeText(item).includes(query)) : cities;
    return rows.slice(0, query ? 500 : 350);
  }, [cities, citySearch]);

  const loadCountries = useCallback(async () => {
    if (countries.length || loadingCountries) return;

    try {
      setLoadingCountries(true);
      let rows = await fetchCountriesNowRows<CountriesNowIsoRow>(WORLD_COUNTRY_URL);
      if (!rows.length) {
        const cityDataRows = await fetchCountriesNowRows<CountriesNowCityDataRow>(WORLD_COUNTRY_CITY_DATA_URL);
        rows = cityDataRows.map((row) => ({
          name: row.country,
          Iso2: row.iso2,
        }));
      }

      const nextCountries = countryRowsToOptions(rows);
      setCountries(nextCountries.length ? nextCountries : intlCountryOptions());
    } catch (error: any) {
      const fallbackCountries = intlCountryOptions();
      if (fallbackCountries.length) {
        setCountries(fallbackCountries);
      } else {
        Alert.alert("Countries", error?.message || "Could not load the global country list.");
      }
    } finally {
      setLoadingCountries(false);
    }
  }, [countries.length, loadingCountries]);

  const loadCitiesForCountry = useCallback(
    async (country: ProviderServiceCountry) => {
      const key = countryKey(country);
      if (citiesForCountry === key && cities.length) return;

      try {
        setLoadingCities(true);
        setCities([]);
        setCitiesForCountry(key);
        let nextCities: string[] = [];

        try {
          const cityDataRows = await fetchCountriesNowRows<CountriesNowCityDataRow>(WORLD_COUNTRY_CITY_DATA_URL);
          nextCities = citiesFromCountryRows(cityDataRows, country);
        } catch {
          nextCities = [];
        }

        if (!nextCities.length) {
          const response = await fetch(WORLD_CITY_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ country: country.name }),
          });

          if (!response.ok) throw new Error(`City lookup failed (${response.status}).`);
          const payload = await response.json();
          if (payload?.error) throw new Error(payload.msg || "City lookup returned an error.");

          const unique = new Map<string, string>();
          (Array.isArray(payload?.data) ? payload.data : [])
            .map((item: unknown) => String(item || "").trim())
            .filter(Boolean)
            .forEach((name: string) => unique.set(normalizeText(name), name));
          nextCities = Array.from(unique.values()).sort((a, b) => a.localeCompare(b));
        }

        setCities(nextCities);
      } catch (error: any) {
        Alert.alert("Cities", error?.message || "Could not load cities for this country.");
      } finally {
        setLoadingCities(false);
      }
    },
    [cities.length, citiesForCountry],
  );

  const openCountryPicker = useCallback(() => {
    setCountryModalOpen(true);
    loadCountries();
  }, [loadCountries]);

  const openCityPicker = useCallback(() => {
    if (!countryCode || !countryName) {
      Alert.alert("Choose country", "Choose the country first, then select a city from that country.");
      return;
    }

    const selectedCountry = { code: countryCode, name: countryName, flag: flagForCode(countryCode) };
    setCityModalOpen(true);
    loadCitiesForCountry(selectedCountry);
  }, [countryCode, countryName, loadCitiesForCountry]);

  const chooseCountry = useCallback(
    (country: ProviderServiceCountry) => {
      onCountryChange(country);
      onCityChange("");
      setCountrySearch(country.name);
      setCitySearch("");
      setCountryModalOpen(false);
      setCityModalOpen(true);
      loadCitiesForCountry(country);
    },
    [loadCitiesForCountry, onCityChange, onCountryChange],
  );

  const chooseCity = useCallback(
    (name: string) => {
      onCityChange(name);
      setCitySearch("");
      setCityModalOpen(false);
    },
    [onCityChange],
  );

  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>Service location *</Text>
      <View style={styles.row}>
        <Pressable style={styles.field} onPress={openCountryPicker}>
          <View style={styles.fieldTextWrap}>
            <Text style={styles.fieldLabel}>Country</Text>
            <Text style={[styles.fieldText, !countryCode && styles.placeholder]} numberOfLines={1}>
              {selectedCountryLabel}
            </Text>
          </View>
          <Icon name="chevron-down" size={18} color={MUTED} />
        </Pressable>

        <Pressable style={styles.field} onPress={openCityPicker}>
          <View style={styles.fieldTextWrap}>
            <Text style={styles.fieldLabel}>City</Text>
            <Text style={[styles.fieldText, !city && styles.placeholder]} numberOfLines={1}>
              {city || "Choose city"}
            </Text>
          </View>
          <Icon name="map-marker-outline" size={18} color={MUTED} />
        </Pressable>
      </View>
      <Text style={styles.hint}>Your application will go to this service administration only.</Text>

      <Modal visible={countryModalOpen} transparent animationType="slide" onRequestClose={() => setCountryModalOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Choose country</Text>
              <Pressable style={styles.closeBtn} onPress={() => setCountryModalOpen(false)}>
                <Icon name="close" size={18} color={TEXT} />
              </Pressable>
            </View>

            <TextInput
              value={countrySearch}
              onChangeText={setCountrySearch}
              placeholder="Search country name or code"
              placeholderTextColor="#94a3b8"
              autoCapitalize="words"
              style={styles.searchInput}
            />

            {loadingCountries ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator color={BLUE} />
                <Text style={styles.loadingText}>Loading countries...</Text>
              </View>
            ) : (
              <FlatList
                data={filteredCountries}
                keyExtractor={(item) => item.code}
                keyboardShouldPersistTaps="handled"
                style={styles.list}
                renderItem={({ item }) => (
                  <Pressable style={styles.listRow} onPress={() => chooseCountry(item)}>
                    <Text style={styles.flag}>{item.flag || flagForCode(item.code)}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.listTitle}>{item.name}</Text>
                      <Text style={styles.listSub}>{item.code}</Text>
                    </View>
                    <Icon name="chevron-right" size={18} color={MUTED} />
                  </Pressable>
                )}
                ListEmptyComponent={
                  <Text style={styles.emptyText}>No country found. Check the spelling and try again.</Text>
                }
              />
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal visible={cityModalOpen} transparent animationType="slide" onRequestClose={() => setCityModalOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Choose city</Text>
              <Pressable style={styles.closeBtn} onPress={() => setCityModalOpen(false)}>
                <Icon name="close" size={18} color={TEXT} />
              </Pressable>
            </View>

            <Text style={styles.contextText}>{countryName || countryCode}</Text>
            <TextInput
              value={citySearch}
              onChangeText={setCitySearch}
              placeholder="Search city"
              placeholderTextColor="#94a3b8"
              autoCapitalize="words"
              style={styles.searchInput}
            />

            {loadingCities ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator color={BLUE} />
                <Text style={styles.loadingText}>Loading cities...</Text>
              </View>
            ) : (
              <FlatList
                data={filteredCities}
                keyExtractor={(item) => item}
                keyboardShouldPersistTaps="handled"
                style={styles.list}
                renderItem={({ item }) => (
                  <Pressable style={styles.listRow} onPress={() => chooseCity(item)}>
                    <Icon name="map-marker-outline" size={18} color={BLUE} />
                    <Text style={styles.listTitle}>{item}</Text>
                  </Pressable>
                )}
                ListEmptyComponent={
                  <Text style={styles.emptyText}>No cities loaded for this country yet. Try another spelling or reopen the country list.</Text>
                }
              />
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 16 },
  label: { fontSize: 12, fontWeight: "900", color: TEXT, marginBottom: 6 },
  row: { gap: 8 },
  field: {
    minHeight: 54,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    backgroundColor: CARD,
    paddingHorizontal: 13,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  fieldTextWrap: { flex: 1, minWidth: 0 },
  fieldLabel: { fontSize: 9, fontWeight: "900", color: MUTED, textTransform: "uppercase", marginBottom: 3 },
  fieldText: { fontSize: 13, fontWeight: "800", color: TEXT },
  placeholder: { color: "#94a3b8" },
  hint: { marginTop: 6, fontSize: 10, lineHeight: 15, fontWeight: "700", color: MUTED },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15, 23, 42, 0.36)",
  },
  sheet: {
    maxHeight: "86%",
    minHeight: "60%",
    backgroundColor: BG,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: Platform.OS === "ios" ? 28 : 18,
  },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
  },
  sheetTitle: { fontSize: 16, fontWeight: "900", color: TEXT },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
  },
  searchInput: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 14,
    backgroundColor: CARD,
    paddingHorizontal: 13,
    fontSize: 13,
    fontWeight: "800",
    color: TEXT,
    marginBottom: 10,
  },
  contextText: { fontSize: 11, fontWeight: "800", color: MUTED, marginBottom: 8 },
  list: { flex: 1 },
  listRow: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: BORDER,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  flag: { width: 26, fontSize: 18, textAlign: "center" },
  listTitle: { flex: 1, fontSize: 13, fontWeight: "900", color: TEXT },
  listSub: { marginTop: 2, fontSize: 10, fontWeight: "800", color: MUTED },
  loadingBox: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  loadingText: { fontSize: 12, fontWeight: "800", color: MUTED },
  emptyText: {
    marginTop: 28,
    textAlign: "center",
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "800",
    color: MUTED,
    paddingHorizontal: 18,
  },
});
