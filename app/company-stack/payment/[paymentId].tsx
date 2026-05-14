import { useLocalSearchParams, router } from "expo-router";
import React, { useEffect, useState } from "react";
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
import { startCardPayment } from "../../../src/lib/payments";
import * as DocumentPicker from "expo-document-picker";
import { SafeAreaView } from "react-native-safe-area-context";
import { canAccessCompanyModule } from "../../../src/lib/permissions";
import { supabase } from "../../../src/lib/supabase";
import {
  uploadPaymentProof,
  updatePaymentStatus,
  reviewPaymentProof,
} from "../../../src/lib/payments";

type PaymentRow = {
  id: string;
  company_id?: string | null;
  title?: string | null;
  description?: string | null;
  amount: number;
  currency: string;
  payment_status: string;
  payment_purpose: string;
  payment_method: string;
  payer_type: string;
  receiver_type: string;
  payer_user_id?: string | null;
  receiver_user_id?: string | null;
  payer_company_id?: string | null;
  receiver_company_id?: string | null;
  created_at: string;
  paid_at?: string | null;
};

type ProofRow = {
  id: string;
  payment_id: string;
  file_name?: string | null;
  file_type?: string | null;
  public_url?: string | null;
  storage_path?: string | null;
  proof_status: string;
  reviewer_note?: string | null;
  created_at: string;
};

function statusColor(status: string) {
  if (status === "paid") return "#16a34a";
  if (status === "proof_uploaded") return "#2563eb";
  if (status === "failed" || status === "cancelled" || status === "rejected") return "#dc2626";
  return "#92400e";
}

function proofStatusColor(status: string) {
  if (status === "accepted") return "#16a34a";
  if (status === "rejected") return "#dc2626";
  return "#64748b";
}

export default function PaymentDetailScreen() {
  const { paymentId } = useLocalSearchParams<{ paymentId: string }>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [updating, setUpdating] = useState(false);

  const [canViewPayment, setCanViewPayment] = useState(false);
const [canApprovePayment, setCanApprovePayment] = useState(false);

const [payingNow, setPayingNow] = useState(false);

  const [currentUserId, setCurrentUserId] = useState("");
  const [payment, setPayment] = useState<PaymentRow | null>(null);
  const [proofs, setProofs] = useState<ProofRow[]>([]);
  const [errorText, setErrorText] = useState("");

  const isReceiver = !!payment?.receiver_user_id && payment.receiver_user_id === currentUserId;

  const loadData = async () => {
    try {
      setErrorText("");

      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;

      const uid = authData.user?.id || "";
      setCurrentUserId(uid);

      const cleanId = String(paymentId || "").trim();
      if (!cleanId) throw new Error("Missing payment ID.");

      const { data: paymentRow, error: paymentError } = await supabase
        .from("payments")
        .select("*")
        .eq("id", cleanId)
        .maybeSingle();

      if (paymentError) throw paymentError;
if (!paymentRow) throw new Error("Payment not found.");

const companyId =
  paymentRow.company_id ||
  paymentRow.payer_company_id ||
  paymentRow.receiver_company_id;

if (!companyId) throw new Error("This payment has no company attached.");

// TEMP: payment access while company_module_access table is not ready yet
const canView = true;
const canApprove = true;

setCanViewPayment(canView);
setCanApprovePayment(canApprove);

setPayment(paymentRow as PaymentRow);

      const { data: proofRows, error: proofError } = await supabase
        .from("payment_proofs")
        .select("*")
        .eq("payment_id", cleanId)
        .order("created_at", { ascending: false });

      if (proofError) throw proofError;

      setProofs((proofRows as ProofRow[]) || []);
    } catch (err: any) {
      setErrorText(err?.message || "Failed to load payment.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [paymentId]);

  const openProof = async (proof: ProofRow) => {
    try {
      if (proof.public_url) {
        await Linking.openURL(proof.public_url);
        return;
      }

      const path = String(proof.storage_path || "").trim();

      if (!path) {
        Alert.alert("No file", "This proof has no storage path.");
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

  const pickAndUploadProof = async () => {
    try {
      if (!payment?.id) return;

      const result = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
        type: ["image/*", "application/pdf"],
      });

      if (result.canceled) return;

      const asset = result.assets?.[0];
      if (!asset?.uri) return;

      setUploading(true);

      await uploadPaymentProof(payment.id, {
        uri: asset.uri,
        name: asset.name || `payment-proof-${Date.now()}`,
        type: asset.mimeType || "application/octet-stream",
      });

      await loadData();

      Alert.alert("Proof uploaded", "The payment proof has been uploaded.");
    } catch (err: any) {
      Alert.alert("Upload failed", err?.message || "Could not upload payment proof.");
    } finally {
      setUploading(false);
    }
  };

  const payNow = async () => {
  try {
    if (!payment?.id) return;

    setPayingNow(true);

    const result = await startCardPayment(payment.id);

    if (result?.checkout_url) {
      await Linking.openURL(result.checkout_url);
      return;
    }

    Alert.alert("Payment started", "Card payment was started.");
  } catch (err: any) {
    Alert.alert("Pay Now failed", err?.message || "Could not start card payment.");
  } finally {
    setPayingNow(false);
  }
};

  const markPaid = async () => {
  try {
    if (!payment?.id) return;

    if (!canApprovePayment) {
      Alert.alert("No permission", "You do not have permission to mark this payment as paid.");
      return;
    }

    setUpdating(true);
    await updatePaymentStatus(payment.id, "paid");
    const { error: txError } = await supabase
  .from("payment_transactions")
  .insert({
    payment_id: payment.id,
    company_id:
  payment.company_id ||
  payment.payer_company_id ||
  payment.receiver_company_id,

    payer_account_id: null, // will link later
    receiver_account_id: null, // will link later

    amount: payment.amount,
    currency: payment.currency,

    transaction_type: "transfer",
    transaction_status: "succeeded",

    provider: "manual",
    provider_transaction_id: `manual_${Date.now()}`,

    created_by: currentUserId,
  });

if (txError) {
  console.log("Transaction insert failed:", txError.message);
}
    await loadData();

    Alert.alert("Payment marked paid", "This payment is now marked as paid.");
  } catch (err: any) {
    Alert.alert("Update failed", err?.message || "Could not update payment.");
  } finally {
    setUpdating(false);
  }
};

const cancelPayment = async () => {
  try {
    if (!payment?.id) return;

    if (!canApprovePayment) {
      Alert.alert("No permission", "You do not have permission to cancel this payment.");
      return;
    }

    setUpdating(true);
    await updatePaymentStatus(payment.id, "cancelled");
    await loadData();

    Alert.alert("Payment cancelled", "This payment has been cancelled.");
  } catch (err: any) {
    Alert.alert("Update failed", err?.message || "Could not cancel payment.");
  } finally {
    setUpdating(false);
  }
};

  const handleReviewProof = async (proof: ProofRow, status: "accepted" | "rejected") => {
    try {
        if (!canApprovePayment) {
  Alert.alert("No permission", "You do not have permission to review payment proofs.");
  return;
}
      if (proof.proof_status === "accepted" || proof.proof_status === "rejected") {
        return;
      }

      setUpdating(true);

      await reviewPaymentProof(proof.id, status);

      if (status === "accepted" && payment?.id) {
        await updatePaymentStatus(payment.id, "paid");
      }

      await loadData();

      Alert.alert(
        status === "accepted" ? "Proof accepted" : "Proof rejected",
        status === "accepted"
          ? "This payment proof has been accepted."
          : "This payment proof has been rejected."
      );
    } catch (err: any) {
      Alert.alert("Review failed", err?.message || "Could not review proof.");
    } finally {
      setUpdating(false);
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
              else router.replace("/company-stack/payments");
            }}
            style={styles.backButton}
          >
            <Text style={styles.backText}>‹</Text>
          </Pressable>

          <View style={styles.titleWrap}>
            <Text style={styles.title}>Payment</Text>
          </View>

          <View style={{ width: 40 }} />
        </View>

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator color="#2563eb" />
            <Text style={styles.loadingText}>Loading payment...</Text>
          </View>
        ) : payment ? (
          <>
            <View style={styles.topLine}>
              <Text style={styles.paymentTitle}>{payment.title || "Untitled payment"}</Text>

              <View style={[styles.statusPill, { borderColor: statusColor(payment.payment_status) }]}>
                <Text style={[styles.statusText, { color: statusColor(payment.payment_status) }]}>
                  {payment.payment_status}
                </Text>
              </View>
            </View>

            <Text style={styles.amountText}>
              {Number(payment.amount || 0).toFixed(2)} {payment.currency}
            </Text>

            <View style={styles.metaRow}>
              <Text style={styles.metaText}>Purpose: {payment.payment_purpose}</Text>
              <Text style={styles.metaText}>Method: {payment.payment_method}</Text>
              <Text style={styles.metaText}>
                From: {payment.payer_type} → To: {payment.receiver_type}
              </Text>
            </View>

            {!!payment.description ? (
              <Text style={styles.description}>{payment.description}</Text>
            ) : null}

{payment.payment_status === "paid" ? (
  <View style={styles.paidNotice}>
    <Text style={styles.paidNoticeText}>Already paid</Text>
  </View>
) : payment.payment_method === "cash" ? (
  <View style={styles.cashNotice}>
    <Text style={styles.cashNoticeText}>Pay on delivery</Text>
  </View>
) : (
  <Pressable
    onPress={payNow}
    disabled={payingNow || updating}
    style={[
      styles.primaryButton,
      styles.payNowButton,
      { opacity: payingNow || updating ? 0.6 : 1 },
    ]}
  >
    {payingNow ? (
      <ActivityIndicator color="#ffffff" />
    ) : (
      <Text style={styles.primaryButtonText}>Pay Now</Text>
    )}
  </Pressable>
)}

            {payment.payment_status !== "paid" ? (
  <>

            <Pressable
              onPress={cancelPayment}
              disabled={updating}
              style={styles.dangerButton}
            >
              <Text style={styles.dangerText}>Cancel Payment</Text>
            </Pressable>
              </>
) : null}

            <View style={styles.divider} />

            <Text style={styles.sectionTitle}>Payment Proofs</Text>

            {proofs.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>No proof uploaded yet.</Text>
              </View>
            ) : (
              proofs.map((proof) => {
                const proofDone =
                  proof.proof_status === "accepted" || proof.proof_status === "rejected";

                return (
                  <View
                    key={proof.id}
                    style={[
                      styles.proofRow,
                      proof.proof_status === "accepted" ? styles.acceptedProofRow : null,
                      proof.proof_status === "rejected" ? styles.rejectedProofRow : null,
                    ]}
                  >
                    <Text style={styles.proofTitle}>
                      {proof.file_name || "Payment proof"}
                    </Text>

                    <Text
                      style={[
                        styles.proofMeta,
                        { color: proofStatusColor(proof.proof_status) },
                      ]}
                    >
                      {proof.file_type || "file"} • {proof.proof_status}
                    </Text>

                    {!!proof.reviewer_note ? (
                      <Text style={styles.proofNote}>{proof.reviewer_note}</Text>
                    ) : null}

                    <View style={styles.proofButtons}>
                      <Pressable
                        hitSlop={12}
                        onPress={() => openProof(proof)}
                        style={styles.proofButtonTap}
                      >
                        <Text style={styles.openProofText}>View</Text>
                      </Pressable>

                      {canApprovePayment ? (
                        <>
                          <Pressable
                            hitSlop={12}
                            disabled={updating || proofDone}
                            onPress={() => handleReviewProof(proof, "accepted")}
                            style={[
                              styles.proofButtonTap,
                              proofDone ? styles.disabledAction : null,
                            ]}
                          >
                            <Text
                              style={[
                                styles.acceptText,
                                proofDone ? styles.disabledActionText : null,
                              ]}
                            >
                              Accept
                            </Text>
                          </Pressable>

                          <Pressable
                            hitSlop={12}
                            disabled={updating || proofDone}
                            onPress={() => handleReviewProof(proof, "rejected")}
                            style={[
                              styles.proofButtonTap,
                              proofDone ? styles.disabledAction : null,
                            ]}
                          >
                            <Text
                              style={[
                                styles.rejectText,
                                proofDone ? styles.disabledActionText : null,
                              ]}
                            >
                              Reject
                            </Text>
                          </Pressable>
                        </>
                      ) : null}
                    </View>
                  </View>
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
        ) : (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyText}>Payment not found.</Text>
          </View>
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
    marginRight: 10,
  },
  backText: {
    color: "#0f172a",
    fontSize: 25,
    fontWeight: "900",
  },
  titleWrap: {
    flex: 1,
    alignItems: "center",
    marginLeft: -50,
  },
  title: {
    color: "#0f172a",
    fontSize: 25,
    fontWeight: "900",
  },
  topLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 8,
  },
  paymentTitle: {
    flex: 1,
    color: "#0f172a",
    fontSize: 21,
    fontWeight: "900",
  },
  amountText: {
    color: "#2563eb",
    fontSize: 28,
    fontWeight: "900",
    marginBottom: 12,
  },
  metaRow: {
    gap: 5,
    marginBottom: 10,
  },
  metaText: {
    color: "#64748b",
    fontSize: 12,
    fontWeight: "800",
  },
  description: {
    color: "#334155",
    fontSize: 14,
    fontWeight: "700",
    lineHeight: 20,
    marginBottom: 14,
  },
  actionsRow: {
    flexDirection: "row",
    gap: 9,
    marginTop: 6,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: "#2563eb",
    borderRadius: 16,
    paddingVertical: 13,
    alignItems: "center",
  },
  primaryButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "900",
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: "rgba(255,255,255,0.54)",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(147,197,253,0.45)",
    paddingVertical: 13,
    alignItems: "center",
  },
  secondaryButtonText: {
    color: "#2563eb",
    fontSize: 14,
    fontWeight: "900",
  },
  dangerButton: {
    marginTop: 9,
    alignSelf: "center",
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  dangerText: {
    color: "#dc2626",
    fontSize: 12,
    fontWeight: "900",
  },
  divider: {
    height: 1,
    backgroundColor: "rgba(147,197,253,0.32)",
    marginVertical: 16,
  },
  sectionTitle: {
    color: "#0f172a",
    fontSize: 19,
    fontWeight: "900",
    marginBottom: 10,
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
  proofRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(147,197,253,0.28)",
    zIndex: 20,
    elevation: 20,
  },
  acceptedProofRow: {
    opacity: 0.72,
  },
  rejectedProofRow: {
    backgroundColor: "rgba(254,226,226,0.38)",
    borderRadius: 14,
    paddingHorizontal: 10,
    marginBottom: 6,
  },
  proofTitle: {
    color: "#0f172a",
    fontSize: 15,
    fontWeight: "900",
  },
  proofMeta: {
    fontSize: 12,
    fontWeight: "800",
    marginTop: 4,
  },
  proofNote: {
    color: "#64748b",
    fontSize: 12,
    marginTop: 4,
  },
  proofButtons: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    marginTop: 10,
    zIndex: 30,
    elevation: 30,
  },
  proofButtonTap: {
    paddingVertical: 8,
    paddingRight: 10,
  },
  disabledAction: {
    opacity: 0.45,
  },
  disabledActionText: {
    color: "#94a3b8",
  },
  openProofText: {
    color: "#2563eb",
    fontSize: 13,
    fontWeight: "900",
  },
  acceptText: {
    color: "#16a34a",
    fontSize: 13,
    fontWeight: "900",
  },
  rejectText: {
    color: "#dc2626",
    fontSize: 13,
    fontWeight: "900",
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
  payNowButton: {
  marginTop: 10,
  marginBottom: 8,
},

cashNotice: {
  marginTop: 10,
  marginBottom: 8,
  paddingVertical: 12,
  alignItems: "center",
  borderRadius: 16,
  backgroundColor: "rgba(251,191,36,0.14)",
  borderWidth: 1,
  borderColor: "rgba(251,191,36,0.35)",
},

cashNoticeText: {
  color: "#92400e",
  fontSize: 13,
  fontWeight: "900",
},

paidNotice: {
  marginTop: 10,
  marginBottom: 8,
  paddingVertical: 12,
  alignItems: "center",
  borderRadius: 16,
  backgroundColor: "rgba(22,163,74,0.10)",
  borderWidth: 1,
  borderColor: "rgba(22,163,74,0.25)",
},

paidNoticeText: {
  color: "#16a34a",
  fontSize: 13,
  fontWeight: "900",
},
});