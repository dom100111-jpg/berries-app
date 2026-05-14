import { supabase } from "./supabase";
import * as FileSystem from "expo-file-system/legacy";
import { decode } from "base64-arraybuffer";

const PAYMENT_SUCCESS_URL = "https://berries.sikhuluma.org/payment-success";
const PAYMENT_CANCEL_URL = "https://berries.sikhuluma.org/payment-cancelled";

export type PaymentPartyType = "individual" | "company" | "platform";

export type CreatePaymentInput = {
  company_id?: string | null;

  payer_type: PaymentPartyType;
  payer_user_id?: string | null;
  payer_company_id?: string | null;

  receiver_type: PaymentPartyType;
  receiver_user_id?: string | null;
  receiver_company_id?: string | null;

  receiver_payment_account_id?: string | null;

  amount: number;
  currency?: string | null;

  payment_purpose:
    | "marketplace_order"
    | "invoice"
    | "receipt"
    | "supplier_order"
    | "delivery_fee"
    | "contractor_payment"
    | "salary"
    | "payslip"
    | "service"
    | "subscription"
    | "listing_fee"
    | "other";

  reference_table?: string | null;
  reference_id?: string | null;

  payment_method?:
    | "manual"
    | "cash"
    | "bank_transfer"
    | "mobile_money"
    | "card"
    | "wallet";

  title?: string;
  description?: string;
};

export type PaymentStatus =
  | "pending"
  | "proof_uploaded"
  | "processing"
  | "paid"
  | "failed"
  | "cancelled"
  | "refunded";

function cleanAmount(value: any) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

function cleanCurrency(value?: string | null) {
  const v = String(value || "").trim().toUpperCase();
  if (v === "US") return "USD";
  return v || "USD";
}

export async function getCompanyCurrency(companyId?: string | null) {
  if (!companyId) return "TWD";

  const { data, error } = await supabase
    .from("work_currency_finance_settings")
    .select("default_currency, currency")
    .eq("company_id", companyId)
    .limit(1)
    .maybeSingle();

  if (error) throw error;

  return data?.default_currency || data?.currency || "TWD";
}

export async function createPayment(input: CreatePaymentInput) {
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError) throw authError;
  if (!authData.user) throw new Error("User not authenticated.");

  const userId = authData.user.id;

  const companyId =
    input.company_id ||
    input.payer_company_id ||
    input.receiver_company_id ||
    null;

  const lockedCurrency = cleanCurrency(
    input.currency || (await getCompanyCurrency(companyId))
  );

  const amount = cleanAmount(input.amount);

  if (amount <= 0) {
    throw new Error("Payment amount must be greater than 0.");
  }

  const { data, error } = await supabase
    .from("payments")
    .insert({
      company_id: companyId,

      payer_type: input.payer_type,
      payer_user_id: input.payer_user_id ?? null,
      payer_company_id: input.payer_company_id ?? null,

      receiver_type: input.receiver_type,
      receiver_user_id: input.receiver_user_id ?? null,
      receiver_company_id: input.receiver_company_id ?? null,

      receiver_payment_account_id: input.receiver_payment_account_id ?? null,

      amount,
      currency: lockedCurrency,

      payment_purpose: input.payment_purpose,
      reference_table: input.reference_table ?? null,
      reference_id: input.reference_id ?? null,

      payment_method: input.payment_method ?? "manual",
      payment_status: "pending",

      title: input.title ?? null,
      description: input.description ?? null,

      created_by: userId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) throw error;

  await logPaymentEvent(data.id, "created", null, "pending");

  return data;
}

export async function processWalletPayment(paymentId: string) {
  if (!paymentId) throw new Error("Missing payment id.");

  const { data: payment, error: paymentError } = await supabase
    .from("payments")
    .select("*")
    .eq("id", paymentId)
    .maybeSingle();

  if (paymentError) throw paymentError;
  if (!payment) throw new Error("Payment record not found.");

  if (payment.payment_status === "paid") {
    return {
      success: true,
      message: "Payment already paid.",
      payment_id: paymentId,
    };
  }

  if (payment.payment_method !== "wallet") {
    throw new Error("This payment is not a wallet payment.");
  }

  if (!payment.reference_id) {
    throw new Error("Payment is missing the order reference.");
  }

  const { data, error } = await supabase.functions.invoke(
    "pay-company-wallet-purchase",
    {
      body: {
        payment_id: paymentId,
        order_id: payment.reference_id,
      },
    }
  );

  if (error) {
  throw new Error(
    data?.error ||
      data?.message ||
      error.message ||
      "Wallet payment function failed."
  );
}

if (data?.error) {
  throw new Error(data.error);
}
  if (!data?.success) throw new Error("Wallet payment failed.");

  return data;
}

export async function updatePaymentStatus(
  paymentId: string,
  newStatus: PaymentStatus
) {
  const { data: oldRow, error: oldError } = await supabase
    .from("payments")
    .select("id, payment_status, payment_method, reference_table, reference_id")
    .eq("id", paymentId)
    .single();

  if (oldError) throw oldError;

  const oldStatus = oldRow?.payment_status ?? null;

  if (oldRow?.payment_method === "wallet" && newStatus === "paid") {
    return await processWalletPayment(paymentId);
  }

  const { error } = await supabase
    .from("payments")
    .update({
      payment_status: newStatus,
      updated_at: new Date().toISOString(),
      ...(newStatus === "paid" ? { paid_at: new Date().toISOString() } : {}),
    })
    .eq("id", paymentId);

  if (error) throw error;

  await logPaymentEvent(paymentId, "status_change", oldStatus, newStatus);

  if (
    oldRow?.reference_table === "work_payroll_periods" &&
    oldRow?.reference_id &&
    newStatus === "paid"
  ) {
    await supabase
      .from("work_payroll_periods")
      .update({
        payroll_status: "paid",
        updated_at: new Date().toISOString(),
      })
      .eq("id", oldRow.reference_id);
  }

  if (
    oldRow?.reference_table === "work_orders" &&
    oldRow?.reference_id &&
    newStatus === "paid"
  ) {
    await supabase
      .from("work_orders")
      .update({
        payment_status: "paid",
        updated_at: new Date().toISOString(),
      })
      .eq("id", oldRow.reference_id);
  }

  return true;
}

export async function logPaymentEvent(
  paymentId: string,
  eventType: string,
  oldStatus?: string | null,
  newStatus?: string | null
) {
  const { data: authData } = await supabase.auth.getUser();

  await supabase.from("payment_events").insert({
    payment_id: paymentId,
    event_type: eventType,
    old_status: oldStatus ?? null,
    new_status: newStatus ?? null,
    created_by: authData.user?.id ?? null,
    created_at: new Date().toISOString(),
  });
}

export async function uploadPaymentProof(
  paymentId: string,
  file: {
    uri: string;
    name: string;
    type: string;
  }
) {
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError) throw authError;
  if (!authData.user) throw new Error("Not logged in.");

  const userId = authData.user.id;

  const fileExt = file.name.split(".").pop() || "file";
  const filePath = `${paymentId}/${Date.now()}.${fileExt}`;

  const base64 = await FileSystem.readAsStringAsync(file.uri, {
    encoding: "base64" as any,
  });

  const arrayBuffer = decode(base64);

  const { error: uploadError } = await supabase.storage
    .from("payment-proofs")
    .upload(filePath, arrayBuffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) throw uploadError;

  const { error: insertError } = await supabase.from("payment_proofs").insert({
    payment_id: paymentId,
    uploaded_by: userId,
    file_name: file.name,
    file_type: file.type,
    storage_bucket: "payment-proofs",
    storage_path: filePath,
    proof_status: "pending",
  });

  if (insertError) throw insertError;

  await updatePaymentStatus(paymentId, "proof_uploaded");

  return filePath;
}

export async function getMyPayments() {
  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) throw new Error("Not logged in.");

  const userId = authData.user.id;

  const { data, error } = await supabase
    .from("payments")
    .select("*")
    .or(`payer_user_id.eq.${userId},receiver_user_id.eq.${userId}`)
    .order("created_at", { ascending: false });

  if (error) throw error;

  return data;
}

export async function getCompanyPayments(companyId: string) {
  const { data, error } = await supabase
    .from("payments")
    .select("*")
    .or(
      `payer_company_id.eq.${companyId},receiver_company_id.eq.${companyId},company_id.eq.${companyId}`
    )
    .order("created_at", { ascending: false });

  if (error) throw error;

  return data;
}

export async function reviewPaymentProof(
  proofId: string,
  status: "accepted" | "rejected",
  note?: string
) {
  const { data: authData } = await supabase.auth.getUser();

  const { error } = await supabase
    .from("payment_proofs")
    .update({
      proof_status: status,
      reviewer_id: authData.user?.id ?? null,
      reviewer_note: note ?? null,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", proofId);

  if (error) throw error;

  return true;
}

export async function startCardPayment(paymentId: string) {
  const { data: authData, error: authError } = await supabase.auth.getUser();

  if (authError) throw authError;
  if (!authData.user) throw new Error("User not authenticated.");

  const { data, error } = await supabase.functions.invoke(
    "create-payment-intent",
    {
      body: {
        payment_id: paymentId,
        success_url: `${PAYMENT_SUCCESS_URL}?payment_id=${paymentId}`,
        cancel_url: `${PAYMENT_CANCEL_URL}?payment_id=${paymentId}`,
      },
    }
  );

  if (error) throw error;
  if (data?.error) throw new Error(data.error);

  return data;
}