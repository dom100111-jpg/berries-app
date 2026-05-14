import { supabase } from "../../src/lib/supabase";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

type ReportingRow = {
  id: string;
  company_id: string;
  employee_user_id: string;
  manager_user_id: string;
  unit_id: string | null;
  relationship_type: "direct" | "dotted" | "project" | "acting" | "escalation";
  priority_no: number;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

function Badge({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "neutral" | "blue" | "green" | "yellow" | "red" | "dark";
}) {
  const colors =
    tone === "blue"
      ? { bg: "#eff6ff", border: "#93c5fd", text: "#1d4ed8" }
      : tone === "green"
      ? { bg: "#ecfdf5", border: "#86efac", text: "#166534" }
      : tone === "yellow"
      ? { bg: "#fffbeb", border: "#fcd34d", text: "#b45309" }
      : tone === "red"
      ? { bg: "#fef2f2", border: "#fca5a5", text: "#b91c1c" }
      : tone === "dark"
      ? { bg: "#081534", border: "#081534", text: "#ffffff" }
      : { bg: "#ffffff", border: "#d1d5db", text: "#111827" };

  return (
    <View
      style={{
        alignSelf: "flex-start",
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        backgroundColor: colors.bg,
        borderWidth: 1,
        borderColor: colors.border,
        marginRight: 8,
        marginBottom: 8,
      }}
    >
      <Text
        style={{
          color: colors.text,
          fontWeight: "800",
          fontSize: 12,
          textTransform: "capitalize",
        }}
      >
        {label}
      </Text>
    </View>
  );
}

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {children}
    </View>
  );
}

export default function MyManagerScreen() {
  const [loading, setLoading] = useState(true);
  const [directLine, setDirectLine] = useState<ReportingRow | null>(null);
  const [otherLines, setOtherLines] = useState<ReportingRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [errorText, setErrorText] = useState("");

  const loadData = async () => {
    try {
      setLoading(true);
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData.user?.id) {
        setErrorText(authError?.message || "No logged in user found.");
        setLoading(false);
        return;
      }

      const uid = authData.user.id;

      const { data: rows, error: rowsError } = await supabase
        .from("work_reporting_current")
        .select(
          "id, company_id, employee_user_id, manager_user_id, unit_id, relationship_type, priority_no, is_active, starts_at, ends_at"
        )
        .eq("employee_user_id", uid)
        .order("priority_no", { ascending: true });

      if (rowsError) {
        setErrorText(rowsError.message);
        setLoading(false);
        return;
      }

      const safeRows = (rows as ReportingRow[]) ?? [];

      setDirectLine(
        safeRows.find((row) => row.relationship_type === "direct") ?? null
      );
      setOtherLines(
        safeRows.filter((row) => row.relationship_type !== "direct")
      );

      const profileIds = [
        ...new Set(safeRows.map((row) => row.manager_user_id).filter(Boolean)),
      ] as string[];

      if (profileIds.length > 0) {
        const { data: profiles, error: profilesError } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", profileIds);

        if (profilesError) {
          setErrorText(profilesError.message);
          setLoading(false);
          return;
        }

        const map: Record<string, ProfileRow> = {};
        for (const row of (profiles as ProfileRow[]) ?? []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }

      setLoading(false);
    } catch (err: any) {
      setErrorText(err?.message ?? "Something went wrong.");
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const renderOtherRow = (row: ReportingRow, index: number) => {
    const managerName =
      profilesById[row.manager_user_id]?.full_name || "Unknown manager";

    const tone =
      row.relationship_type === "dotted"
        ? "blue"
        : row.relationship_type === "project"
        ? "yellow"
        : row.relationship_type === "acting"
        ? "green"
        : row.relationship_type === "escalation"
        ? "red"
        : "neutral";

    return (
      <View
        key={row.id}
        style={[
          styles.lineRow,
          index === otherLines.length - 1 && { borderBottomWidth: 0, paddingBottom: 0 },
        ]}
      >
        <Text style={styles.managerName}>{managerName}</Text>

        <View style={styles.badgeRow}>
          <Badge label={row.relationship_type} tone={tone as any} />
          <Badge label={`priority ${row.priority_no}`} tone="neutral" />
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingWrap}>
          <ActivityIndicator color="#081534" />
          <Text style={styles.loadingText}>Loading my manager...</Text>
        </View>
      </SafeAreaView>
    );
  }

  const directManagerName = directLine
    ? profilesById[directLine.manager_user_id]?.full_name || "Unknown manager"
    : null;

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company/me");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <Text style={styles.title}>My Manager</Text>
        <Text style={styles.subtitle}>
          View your direct manager and any extra reporting lines.
        </Text>

        <Card title="Direct Manager">
          {!directLine ? (
            <Text style={styles.emptyText}>No direct manager assigned yet.</Text>
          ) : (
            <>
              <Text style={styles.directManagerName}>{directManagerName}</Text>

              <View style={styles.badgeRow}>
                <Badge label={directLine.relationship_type} tone="dark" />
                <Badge label={`priority ${directLine.priority_no}`} tone="neutral" />
              </View>

              <Text style={styles.infoText}>
                This is your main reporting line inside the company.
              </Text>
            </>
          )}
        </Card>

        <Card title={`Other Reporting Lines (${otherLines.length})`}>
          {otherLines.length === 0 ? (
            <Text style={styles.emptyText}>No extra reporting lines.</Text>
          ) : (
            otherLines.map((row, index) => renderOtherRow(row, index))
          )}
        </Card>

        {!!errorText && (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Error</Text>
            <Text style={styles.errorText}>{errorText}</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f6f9ff",
  },
  container: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
  },
  loadingWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "700",
  },
  backButton: {
    alignSelf: "flex-start",
    marginBottom: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#c9dcff",
  },
  backButtonText: {
    fontWeight: "800",
    color: "#111827",
  },
  title: {
    fontSize: 30,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    color: "#64748b",
    marginBottom: 18,
    fontWeight: "600",
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 22,
    padding: 16,
    borderWidth: 1,
    borderColor: "#c9dcff",
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: "900",
    color: "#081534",
    marginBottom: 12,
  },
  directManagerName: {
    fontSize: 22,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 10,
  },
  managerName: {
    fontSize: 17,
    fontWeight: "900",
    color: "#111827",
    marginBottom: 8,
  },
  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginBottom: 4,
  },
  infoText: {
    color: "#475569",
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "600",
    marginTop: 4,
  },
  lineRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e5e7eb",
  },
  emptyText: {
    color: "#64748b",
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "600",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 22,
    padding: 16,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "600",
  },
});