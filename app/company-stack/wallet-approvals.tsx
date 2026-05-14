import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "../../src/lib/supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

type MemberRow = {
  id: string;
  company_id: string;
  user_id: string;
  role?: string | null;
  member_status?: string | null;
};

type WithdrawalRow = {
  id: string;
  wallet_id: string;
  company_id: string;
  requested_by?: string | null;
  amount: number | string;
  currency?: string | null;
  status?: string | null;
  account_name?: string | null;
  bank_name?: string | null;
  account_number?: string | null;
  phone_number?: string | null;
  admin_note?: string | null;
  created_at?: string | null;
};

type ProfileRow = {
  id: string;
  full_name?: string | null;
};

function money(value: any) {
  return Number(value || 0).toFixed(2);
}

function formatDate(value?: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleString();
}

export default function WalletApprovalsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");

  const [member, setMember] = useState<MemberRow | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRow[]>([]);
  const [profilesById, setProfilesById] = useState<Record<string, ProfileRow>>({});
  const [notesById, setNotesById] = useState<Record<string, string>>({});

  const canApprove =
    member?.role === "owner" ||
    member?.role === "ceo" ||
    member?.role === "admin" ||
    member?.role === "director";

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const uid = authData.user?.id;
      if (!uid) throw new Error("No logged in user found.");

      const savedCompanyId = await AsyncStorage.getItem(ACTIVE_COMPANY_KEY);

      let memberQuery = supabase
        .from("company_members")
        .select("id, company_id, user_id, role, member_status")
        .eq("user_id", uid)
        .eq("member_status", "active");

      if (savedCompanyId) {
        memberQuery = memberQuery.eq("company_id", savedCompanyId);
      }

      const { data: memberRows, error: memberError } = await memberQuery.limit(1);
      if (memberError) throw memberError;

      const activeMember = ((memberRows || [])[0] as MemberRow | undefined) || null;
      if (!activeMember) throw new Error("No active company membership found.");

      setMember(activeMember);
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, activeMember.company_id);

      const { data: rows, error: withdrawalsError } = await supabase
        .from("company_wallet_withdrawals")
        .select("*")
        .eq("company_id", activeMember.company_id)
        .order("created_at", { ascending: false });

      if (withdrawalsError) throw withdrawalsError;

      const safeRows = (rows as WithdrawalRow[]) || [];
      setWithdrawals(safeRows);

      const userIds = [
        ...new Set(safeRows.map((row) => row.requested_by).filter(Boolean)),
      ] as string[];

      if (userIds.length > 0) {
        const { data: profileRows } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", userIds);

        const map: Record<string, ProfileRow> = {};
        for (const row of (profileRows as ProfileRow[]) || []) {
          map[row.id] = row;
        }
        setProfilesById(map);
      } else {
        setProfilesById({});
      }
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load withdrawal approvals.");
      setWithdrawals([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const approveWithdrawal = async (withdrawalId: string) => {
    if (!canApprove) {
      Alert.alert("Not Allowed", "Only CEO/Admin/Director can approve withdrawals.");
      return;
    }

    try {
      setSavingId(withdrawalId);

      const { error } = await supabase.rpc("approve_company_wallet_withdrawal", {
        withdrawal_id: withdrawalId,
      });

      if (error) throw error;

      Alert.alert("Approved", "Withdrawal approved and wallet updated.");
      await loadData();
    } catch (err: any) {
      Alert.alert("Approve Error", err?.message || "Failed to approve withdrawal.");
    } finally {
      setSavingId(null);
    }
  };

  const rejectWithdrawal = async (withdrawalId: string) => {
    if (!canApprove) {
      Alert.alert("Not Allowed", "Only CEO/Admin/Director can reject withdrawals.");
      return;
    }

    try {
      setSavingId(withdrawalId);

      const { error } = await supabase.rpc("reject_company_wallet_withdrawal", {
        withdrawal_id: withdrawalId,
        rejection_note: notesById[withdrawalId] || null,
      });

      if (error) throw error;

      Alert.alert("Rejected", "Withdrawal request rejected.");
      await loadData();
    } catch (err: any) {
      Alert.alert("Reject Error", err?.message || "Failed to reject withdrawal.");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View pointerEvents="none" style={styles.bgCircleOne} />
      <View pointerEvents="none" style={styles.bgCircleTwo} />

      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadData();
            }}
          />
        }
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Pressable
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace("/company/company");
          }}
          style={styles.backButton}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </Pressable>

        <Text style={styles.title}>Wallet Approvals</Text>
        <Text style={styles.subtitle}>
          Review company withdrawal requests before money leaves the wallet.
        </Text>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color="#1d4ed8" />
            <Text style={styles.loadingText}>Loading approvals...</Text>
          </View>
        ) : (
          <>
            {!canApprove && (
              <View style={styles.warningBox}>
                <Text style={styles.warningTitle}>View Only</Text>
                <Text style={styles.warningText}>
                  Your role can view this screen, but cannot approve or reject withdrawals.
                </Text>
              </View>
            )}

            {!!errorText && (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>Error</Text>
                <Text style={styles.errorText}>{errorText}</Text>
              </View>
            )}

            {withdrawals.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>No withdrawal requests yet</Text>
                <Text style={styles.emptyText}>
                  Requests from the company wallet will appear here.
                </Text>
              </View>
            ) : (
              withdrawals.map((item) => {
                const requester =
                  item.requested_by && profilesById[item.requested_by]?.full_name
                    ? profilesById[item.requested_by].full_name
                    : "Unknown requester";

                const status = String(item.status || "pending").toLowerCase();
                const isPending = status === "pending";
                const busy = savingId === item.id;

                return (
                  <View key={item.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.amount}>
                          {item.currency || "SZL"} {money(item.amount)}
                        </Text>
                        <Text style={styles.meta}>Requested by: {requester}</Text>
                        <Text style={styles.meta}>Date: {formatDate(item.created_at)}</Text>
                      </View>

                      <View
                        style={[
                          styles.statusBadge,
                          status === "approved"
                            ? styles.statusApproved
                            : status === "rejected"
                            ? styles.statusRejected
                            : styles.statusPending,
                        ]}
                      >
                        <Text style={styles.statusText}>{status}</Text>
                      </View>
                    </View>

                    <View style={styles.detailsBox}>
                      <Text style={styles.detail}>Account: {item.account_name || "-"}</Text>
                      <Text style={styles.detail}>Bank: {item.bank_name || "-"}</Text>
                      <Text style={styles.detail}>
                        Account Number: {item.account_number || "-"}
                      </Text>
                      <Text style={styles.detail}>Phone: {item.phone_number || "-"}</Text>
                    </View>

                    {!!item.admin_note && (
                      <Text style={styles.noteText}>Admin note: {item.admin_note}</Text>
                    )}

                    {isPending && canApprove && (
                      <>
                        <TextInput
                          value={notesById[item.id] || ""}
                          onChangeText={(text) =>
                            setNotesById((prev) => ({ ...prev, [item.id]: text }))
                          }
                          placeholder="Optional rejection note"
                          placeholderTextColor="#94a3b8"
                          style={styles.noteInput}
                        />

                        <View style={styles.actionRow}>
                          <Pressable
                            disabled={busy}
                            onPress={() => approveWithdrawal(item.id)}
                            style={[styles.approveButton, busy && styles.disabledButton]}
                          >
                            {busy ? (
                              <ActivityIndicator color="#fff" />
                            ) : (
                              <Text style={styles.approveText}>Approve</Text>
                            )}
                          </Pressable>

                          <Pressable
                            disabled={busy}
                            onPress={() => rejectWithdrawal(item.id)}
                            style={[styles.rejectButton, busy && styles.disabledButton]}
                          >
                            <Text style={styles.rejectText}>Reject</Text>
                          </Pressable>
                        </View>
                      </>
                    )}
                  </View>
                );
              })
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#eef7ff" },
  bgCircleOne: {
    position: "absolute",
    top: -90,
    right: -80,
    width: 230,
    height: 230,
    borderRadius: 115,
    backgroundColor: "rgba(147,197,253,0.32)",
  },
  bgCircleTwo: {
    position: "absolute",
    bottom: 80,
    left: -90,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: "rgba(186,230,253,0.38)",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 40,
  },
  backButton: {
    alignSelf: "flex-start",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.75)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.45)",
    marginBottom: 16,
  },
  backButtonText: {
    color: "#0f172a",
    fontWeight: "900",
  },
  title: {
    color: "#0f172a",
    fontSize: 30,
    fontWeight: "900",
    marginBottom: 6,
  },
  subtitle: {
    color: "#64748b",
    fontSize: 15,
    fontWeight: "700",
    lineHeight: 22,
    marginBottom: 16,
  },
  loadingBox: {
    paddingTop: 80,
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "800",
  },
  warningBox: {
    backgroundColor: "#fffbeb",
    borderWidth: 1,
    borderColor: "#fde68a",
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  warningTitle: {
    color: "#92400e",
    fontWeight: "900",
    marginBottom: 4,
  },
  warningText: {
    color: "#92400e",
    fontWeight: "700",
    lineHeight: 20,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
  },
  errorTitle: {
    color: "#b91c1c",
    fontWeight: "900",
    marginBottom: 6,
  },
  errorText: {
    color: "#7f1d1d",
    fontSize: 14,
    lineHeight: 20,
  },
  emptyBox: {
    backgroundColor: "rgba(255,255,255,0.60)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    borderRadius: 22,
    padding: 18,
  },
  emptyTitle: {
    color: "#0f172a",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 6,
  },
  emptyText: {
    color: "#64748b",
    fontWeight: "700",
    lineHeight: 20,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.68)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    borderRadius: 22,
    padding: 14,
    marginBottom: 14,
  },
  cardTop: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
  },
  amount: {
    color: "#0f172a",
    fontSize: 24,
    fontWeight: "900",
    marginBottom: 4,
  },
  meta: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 3,
  },
  statusBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusPending: {
    backgroundColor: "#fffbeb",
  },
  statusApproved: {
    backgroundColor: "#dcfce7",
  },
  statusRejected: {
    backgroundColor: "#fee2e2",
  },
  statusText: {
    color: "#0f172a",
    fontSize: 11,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  detailsBox: {
    backgroundColor: "rgba(239,246,255,0.70)",
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
  },
  detail: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 5,
  },
  noteText: {
    color: "#475569",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 10,
  },
  noteInput: {
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#dbeafe",
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#0f172a",
    fontWeight: "700",
    marginBottom: 10,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
  },
  approveButton: {
    flex: 1,
    backgroundColor: "#16a34a",
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: "center",
  },
  approveText: {
    color: "#fff",
    fontWeight: "900",
  },
  rejectButton: {
    flex: 1,
    backgroundColor: "#fee2e2",
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: "center",
  },
  rejectText: {
    color: "#b91c1c",
    fontWeight: "900",
  },
  disabledButton: {
    opacity: 0.65,
  },
});