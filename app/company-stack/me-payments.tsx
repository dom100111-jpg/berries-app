import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getMyPayments } from "../../src/lib/payments";
import { supabase } from "../../src/lib/supabase";

type PaymentRow = {
  id: string;
  title?: string | null;
  description?: string | null;
  amount: number;
  currency: string;
  payment_status: string;
  payment_purpose: string;
  payment_method: string;
  payer_type: string;
  receiver_type: string;
  created_at: string;
  paid_at?: string | null;
};

type ProofRow = {
  id: string;
  payment_id: string;
  file_name?: string | null;
  file_type?: string | null;
  storage_path?: string | null;
  public_url?: string | null;
  proof_status: string;
  created_at: string;
};

function statusColor(status: string) {
  if (status === "paid") return "#16a34a";
  if (status === "proof_uploaded") return "#2563eb";
  if (status === "cancelled" || status === "rejected" || status === "failed") return "#dc2626";
  return "#92400e";
}

export default function MyPaymentsScreen() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [proofsByPayment, setProofsByPayment] = useState<Record<string, ProofRow[]>>({});
  const [errorText, setErrorText] = useState("");

  const totalPaid = useMemo(
    () =>
      payments
        .filter((p) => p.payment_status === "paid")
        .reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [payments]
  );

  const totalPending = useMemo(
    () =>
      payments
        .filter((p) => p.payment_status !== "paid" && p.payment_status !== "cancelled")
        .reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [payments]
  );

  const loadData = async () => {
    try {
      setErrorText("");

      const rows = ((await getMyPayments()) || []) as PaymentRow[];
      setPayments(rows);

      const paymentIds = rows.map((p) => p.id).filter(Boolean);

      if (paymentIds.length === 0) {
        setProofsByPayment({});
        return;
      }

      const { data: proofRows, error: proofError } = await supabase
        .from("payment_proofs")
        .select("*")
        .in("payment_id", paymentIds)
        .order("created_at", { ascending: false });

      if (proofError) throw proofError;

      const map: Record<string, ProofRow[]> = {};
      for (const proof of ((proofRows || []) as ProofRow[])) {
        if (!map[proof.payment_id]) map[proof.payment_id] = [];
        map[proof.payment_id].push(proof);
      }

      setProofsByPayment(map);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load my payments.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openProof = async (proof: ProofRow) => {
    try {
      if (proof.public_url) {
        await Linking.openURL(proof.public_url);
        return;
      }

      const path = String(proof.storage_path || "").trim();
      if (!path) {
        Alert.alert("No file", "This payment proof has no file path.");
        return;
      }

      const { data, error } = await supabase.storage
        .from("payment-proofs")
        .createSignedUrl(path, 60 * 10);

      if (error) throw error;
      if (!data?.signedUrl) throw new Error("Could not create proof link.");

      await Linking.openURL(data.signedUrl);
    } catch (err: any) {
      Alert.alert("Open failed", err?.message || "Could not open proof.");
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
        <View style={styles.header}>
          <Pressable
            onPress={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/company/me");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backText}>‹</Text>
          </Pressable>

          <Text style={styles.title}>My Payments</Text>

          <View style={{ width: 40 }} />
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color="#2563eb" />
            <Text style={styles.loadingText}>Loading payments...</Text>
          </View>
        ) : (
          <>
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statValue}>{payments.length}</Text>
                <Text style={styles.statLabel}>Records</Text>
              </View>

              <View style={styles.statBox}>
                <Text style={styles.statValue}>{totalPending.toFixed(0)}</Text>
                <Text style={styles.statLabel}>Pending</Text>
              </View>

              <View style={styles.statBox}>
                <Text style={styles.statValue}>{totalPaid.toFixed(0)}</Text>
                <Text style={styles.statLabel}>Paid</Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Received Payments</Text>

            {payments.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>No payments sent to you yet.</Text>
              </View>
            ) : (
              payments.map((payment) => {
                const proofs = proofsByPayment[payment.id] || [];

                return (
                  <Pressable
                    key={payment.id}
                    onPress={() =>
                      router.push({
                        pathname: "/company-stack/payment/[paymentId]",
                        params: { paymentId: payment.id },
                      })
                    }
                    style={styles.paymentRow}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={styles.paymentTop}>
                        <Text style={styles.paymentTitle}>
                          {payment.title || "Payment"}
                        </Text>

                        <View
                          style={[
                            styles.statusPill,
                            { borderColor: statusColor(payment.payment_status) },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusText,
                              { color: statusColor(payment.payment_status) },
                            ]}
                          >
                            {payment.payment_status}
                          </Text>
                        </View>
                      </View>

                      <Text style={styles.amountText}>
                        {Number(payment.amount || 0).toFixed(2)} {payment.currency}
                      </Text>

                      <Text style={styles.metaText}>
                        From: {payment.payer_type} • Method: {payment.payment_method}
                      </Text>

                      {!!payment.description ? (
                        <Text style={styles.description}>{payment.description}</Text>
                      ) : null}

                      {proofs.length > 0 ? (
                        <View style={styles.proofArea}>
                          <Text style={styles.proofLabel}>Proof</Text>

                          {proofs.map((proof) => (
                            <Pressable
                              key={proof.id}
                              onPress={() => openProof(proof)}
                              style={styles.proofButton}
                            >
                              <Text style={styles.proofButtonText}>
                                View {proof.file_name || "proof"}
                              </Text>
                              <Text style={styles.proofStatus}>
                                {proof.proof_status}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      ) : (
                        <Text style={styles.noProofText}>No proof attached yet.</Text>
                      )}
                    </View>
                  </Pressable>
                );
              })
            )}

            {!!errorText ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorTitle}>Error</Text>
                <Text style={styles.errorText}>{errorText}</Text>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#eef7ff",
  },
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
    bottom: 90,
    left: -90,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: "rgba(186,230,253,0.38)",
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 34,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.62)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  backText: {
    color: "#0f172a",
    fontSize: 25,
    fontWeight: "900",
  },
  title: {
    flex: 1,
    textAlign: "center",
    color: "#0f172a",
    fontSize: 25,
    fontWeight: "900",
    marginLeft: -40,
  },
  statsRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 18,
  },
  statBox: {
    flex: 1,
    minHeight: 45,
    borderRadius: 15,
    backgroundColor: "rgba(255,255,255,0.46)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  statValue: {
    color: "#0f172a",
    fontSize: 15,
    fontWeight: "900",
  },
  statLabel: {
    color: "#64748b",
    fontSize: 9,
    fontWeight: "800",
  },
  sectionTitle: {
    color: "#0f172a",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 8,
  },
  paymentRow: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.28)",
  },
  paymentTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  paymentTitle: {
    flex: 1,
    color: "#0f172a",
    fontSize: 17,
    fontWeight: "900",
  },
  amountText: {
    color: "#2563eb",
    fontSize: 24,
    fontWeight: "900",
    marginTop: 6,
  },
  metaText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 6,
  },
  description: {
    color: "#334155",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 19,
    marginTop: 6,
  },
  statusPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "rgba(255,255,255,0.42)",
  },
  statusText: {
    fontSize: 10,
    fontWeight: "900",
    textTransform: "capitalize",
  },
  proofArea: {
    marginTop: 10,
  },
  proofLabel: {
    color: "#0f172a",
    fontSize: 12,
    fontWeight: "900",
    marginBottom: 5,
  },
  proofButton: {
    alignSelf: "flex-start",
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.55)",
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.45)",
    marginBottom: 6,
  },
  proofButtonText: {
    color: "#2563eb",
    fontSize: 12,
    fontWeight: "900",
  },
  proofStatus: {
    color: "#64748b",
    fontSize: 10,
    fontWeight: "800",
    marginTop: 2,
  },
  noProofText: {
    color: "#94a3b8",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 8,
  },
  loadingBox: {
    paddingTop: 70,
    alignItems: "center",
  },
  loadingText: {
    marginTop: 10,
    color: "#64748b",
    fontWeight: "800",
  },
  emptyBox: {
    paddingVertical: 28,
    alignItems: "center",
  },
  emptyText: {
    color: "#64748b",
    fontWeight: "800",
  },
  errorBox: {
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
    borderRadius: 18,
    padding: 14,
    marginTop: 14,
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
});