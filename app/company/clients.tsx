import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type CompanyMemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role: string;
  member_status?: string | null;
};

type ClientRow = {
  id: string;
  company_id: string;
  created_by: string;
  assigned_to: string | null;
  client_type: "individual" | "company";
  status: "active" | "inactive" | "blocked";
  full_name: string | null;
  company_name: string | null;
  display_name: string;
  phone: string | null;
  email: string | null;
  city: string | null;
  country: string | null;
  contact_person: string | null;
  created_at: string;
  updated_at: string;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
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

function StatusBadge({ status }: { status: ClientRow["status"] }) {
  const tone =
    status === "active"
      ? { bg: "#ecfdf5", text: "#166534", border: "#86efac" }
      : status === "inactive"
      ? { bg: "#fffbeb", text: "#b45309", border: "#fcd34d" }
      : { bg: "#fef2f2", text: "#b91c1c", border: "#fca5a5" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: tone.bg,
        borderWidth: 1,
        borderColor: tone.border,
      }}
    >
      <Text
        style={{
          color: tone.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {status}
      </Text>
    </View>
  );
}

function TypeBadge({ type }: { type: ClientRow["client_type"] }) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: "#eef2ff",
        borderWidth: 1,
        borderColor: "#c7d2fe",
      }}
    >
      <Text
        style={{
          color: "#3730a3",
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {type}
      </Text>
    </View>
  );
}

export default function ClientsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [membership, setMembership] = useState<CompanyMemberRow | null>(null);
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [search, setSearch] = useState("");
  const [errorText, setErrorText] = useState("");

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();

      if (authError) {
        setErrorText(`Auth error: ${authError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const uid = authData.user?.id;
      if (!uid) {
        setErrorText("No logged in user found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let membershipQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active")
        .limit(1);

      if (savedCompanyId) {
        membershipQuery = membershipQuery.eq("company_id", savedCompanyId);
      }

      const { data: memberRow, error: memberError } = await membershipQuery.maybeSingle();

      if (memberError || !memberRow) {
        setErrorText(memberError?.message || "No active company membership found.");
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeMembership = memberRow as CompanyMemberRow;
      setMembership(safeMembership);

      const { data: clientRows, error: clientError } = await supabase
        .from("work_clients")
        .select(
          "id, company_id, created_by, assigned_to, client_type, status, full_name, company_name, display_name, phone, email, city, country, contact_person, created_at, updated_at"
        )
        .eq("company_id", safeMembership.company_id)
        .order("updated_at", { ascending: false });

      if (clientError) {
        setErrorText(`Clients error: ${clientError.message}`);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      const safeClients = (clientRows as ClientRow[]) ?? [];
      setClients(safeClients);

      const profileIds = [
        ...new Set(
          safeClients
            .flatMap((row) => [row.created_by, row.assigned_to])
            .filter(Boolean) as string[]
        ),
      ];

      if (profileIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) ?? []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      setLoading(false);
      setRefreshing(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Unknown error.");
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filteredClients = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return clients;

    return clients.filter((client) => {
      const assignedName =
        (client.assigned_to && profilesById[client.assigned_to]?.full_name) || "";
      return (
        (client.display_name || "").toLowerCase().includes(term) ||
        (client.full_name || "").toLowerCase().includes(term) ||
        (client.company_name || "").toLowerCase().includes(term) ||
        (client.phone || "").toLowerCase().includes(term) ||
        (client.email || "").toLowerCase().includes(term) ||
        (client.city || "").toLowerCase().includes(term) ||
        assignedName.toLowerCase().includes(term)
      );
    });
  }, [clients, profilesById, search]);

  const role = (membership?.role || "").toLowerCase();
  const canCreateClient = [
    "ceo",
    "director",
    "admin",
    "owner",
    "manager",
    "hr",
    "staff",
  ].includes(role);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#f3f4f6" }}>
      <ScrollView
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => {
            setRefreshing(true);
            loadData();
          }} />
        }
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 28,
        }}
      >
        <Text style={{ fontSize: 34, fontWeight: "900", marginBottom: 6 }}>
          Clients
        </Text>

        <Card title="Client Workspace">
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search..."
            style={{
              borderWidth: 1,
              borderColor: "#d1d5db",
              borderRadius: 18,
              padding: 16,
              marginBottom: 14,
            }}
          />

          {/* ✅ FIXED BUTTON */}
          <Pressable
            onPress={() => router.push("/company-stack/create-client")}
            disabled={!canCreateClient}
            style={{
              backgroundColor: canCreateClient ? "#081534" : "#94a3b8",
              borderRadius: 18,
              paddingVertical: 16,
              alignItems: "center",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "900" }}>
              + Create Client
            </Text>
          </Pressable>
        </Card>

        <Card title={`Clients (${filteredClients.length})`}>
          {filteredClients.map((client) => (
            <Pressable
              key={client.id}
              onPress={() =>
                router.push({
                  pathname: "/company-stack/client/[clientId]",
                  params: { clientId: client.id },
                })
              }
              style={{ paddingVertical: 12 }}
            >
              <Text style={{ fontWeight: "800" }}>
                {client.display_name}
              </Text>
            </Pressable>
          ))}
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}