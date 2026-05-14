import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: any, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getStripeSecretKey() {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key) throw new Error("Missing STRIPE_SECRET_KEY in Supabase secrets.");
  return key;
}

function toStripeCents(amount: any) {
  return Math.round(Number(amount || 0) * 100);
}

async function stripePost(path: string, body: Record<string, string>) {
  const form = new URLSearchParams();

  Object.entries(body).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      form.append(key, value);
    }
  });

  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getStripeSecretKey()}`,
      "Content-Type": "application/x-www-form-urlencoded",
      "Idempotency-Key": body["metadata[withdrawal_id]"]
        ? `withdrawal-${body["metadata[withdrawal_id]"]}`
        : crypto.randomUUID(),
    },
    body: form.toString(),
  });

  const text = await res.text();
  const json = text ? JSON.parse(text) : {};

  if (!res.ok) {
    console.log("STRIPE PAYOUT ERROR:", JSON.stringify(json, null, 2));
    throw new Error(json?.error?.message || "Stripe payout request failed.");
  }

  return json;
}

async function getConvertedAmount(
  admin: any,
  amount: number,
  fromCurrency: string,
  toCurrency: string
) {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();

  if (from === to) return { convertedAmount: amount, rate: 1 };

  const { data: rateRow, error: rateError } = await admin
    .from("currency_rates")
    .select("rate")
    .eq("from_currency", from)
    .eq("to_currency", to)
    .eq("is_active", true)
    .maybeSingle();

  if (rateError) throw rateError;

  if (!rateRow?.rate) {
    throw new Error(
      `Missing exchange rate from ${from} to ${to}. Please update currency rates first.`
    );
  }

  const rate = Number(rateRow.rate);
  return { convertedAmount: amount * rate, rate };
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse(
      { success: false, error: "Only POST requests are allowed." },
      405
    );
  }

  try {
    const body = await req.json().catch(() => null);
    const withdrawal_id = body?.withdrawal_id;

    if (!withdrawal_id) {
      return jsonResponse(
        { success: false, error: "Missing withdrawal_id." },
        400
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl) throw new Error("Missing SUPABASE_URL.");
    if (!serviceRoleKey) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const now = new Date().toISOString();

    const { data: withdrawal, error: withdrawalError } = await admin
      .from("company_wallet_withdrawals")
      .select("*")
      .eq("id", withdrawal_id)
      .maybeSingle();

    if (withdrawalError) throw withdrawalError;
    if (!withdrawal) throw new Error("Withdrawal request not found.");

    const currentStatus = String(withdrawal.status || "").toLowerCase();

    if (currentStatus === "paid") {
      return jsonResponse({
        success: true,
        message: "Withdrawal was already paid.",
        withdrawal_id,
        stripe_transfer_id: withdrawal.stripe_transfer_id || null,
      });
    }

    if (currentStatus !== "approved") {
      throw new Error("Only approved withdrawals can be paid.");
    }

    await admin
      .from("company_wallet_withdrawals")
      .update({
        status: "processing",
        updated_at: now,
      })
      .eq("id", withdrawal_id)
      .eq("status", "approved");

    const companyId = withdrawal.company_id;
    const amount = Number(withdrawal.amount || 0);
    const withdrawalCurrency = String(withdrawal.currency || "").toUpperCase();

    if (!companyId) throw new Error("Withdrawal is missing company_id.");
    if (!amount || amount <= 0) throw new Error("Invalid withdrawal amount.");
    if (!withdrawalCurrency) throw new Error("Withdrawal is missing currency.");

    const { data: paymentAccount, error: accountError } = await admin
      .from("company_payment_accounts")
      .select("*")
      .eq("company_id", companyId)
      .maybeSingle();

    if (accountError) throw accountError;

    if (!paymentAccount?.stripe_account_id) {
      throw new Error("Company has no Stripe connected account.");
    }

    if (!paymentAccount?.payouts_enabled) {
      throw new Error("Stripe payouts are not enabled for this company.");
    }

    const { data: wallet, error: walletError } = await admin
      .from("company_wallets")
      .select("*")
      .eq("company_id", companyId)
      .maybeSingle();

    if (walletError) throw walletError;
    if (!wallet) throw new Error("Company wallet not found.");

    const stripeAvailableAmount = Number(wallet.stripe_available_amount || 0);
    const stripeCurrency = String(wallet.stripe_currency || "").toUpperCase();

    if (!stripeCurrency) {
      throw new Error("Wallet is missing synced Stripe currency.");
    }

    const { convertedAmount, rate } = await getConvertedAmount(
      admin,
      amount,
      withdrawalCurrency,
      stripeCurrency
    );

    if (convertedAmount > stripeAvailableAmount) {
      throw new Error(
        `Insufficient Stripe available balance. Withdrawal is ${amount.toFixed(
          2
        )} ${withdrawalCurrency}, converted to ${convertedAmount.toFixed(
          2
        )} ${stripeCurrency}. Stripe currently has ${stripeAvailableAmount.toFixed(
          2
        )} ${stripeCurrency}.`
      );
    }

    const stripeAmount = toStripeCents(convertedAmount);

    const transfer = await stripePost("/transfers", {
      amount: String(stripeAmount),
      currency: stripeCurrency.toLowerCase(),
      destination: paymentAccount.stripe_account_id,
      description: `Berries company wallet withdrawal ${withdrawal_id}`,
      "metadata[withdrawal_id]": withdrawal_id,
      "metadata[company_id]": companyId,
      "metadata[wallet_id]": withdrawal.wallet_id || wallet.id,
      "metadata[original_amount]": String(amount),
      "metadata[original_currency]": withdrawalCurrency,
      "metadata[stripe_amount]": String(convertedAmount),
      "metadata[stripe_currency]": stripeCurrency,
      "metadata[exchange_rate]": String(rate),
    });

    const nextAvailableBalance = Math.max(
      0,
      Number(wallet.available_balance || 0) - amount
    );

    const nextPendingBalance = Math.max(
      0,
      Number(wallet.pending_balance || 0) - amount
    );

    const nextTotalWithdrawn =
      Number(wallet.total_withdrawn || 0) + amount;

    const nextStripeAvailable = Math.max(
      0,
      Number(wallet.stripe_available_amount || 0) - convertedAmount
    );

    const { error: updateWalletError } = await admin
      .from("company_wallets")
      .update({
        available_balance: nextAvailableBalance,
        pending_balance: nextPendingBalance,
        total_withdrawn: nextTotalWithdrawn,
        stripe_available_amount: nextStripeAvailable,
        updated_at: now,
      })
      .eq("id", wallet.id);

    if (updateWalletError) throw updateWalletError;

    const { error: updateWithdrawalError } = await admin
      .from("company_wallet_withdrawals")
      .update({
        status: "paid",
        stripe_transfer_id: transfer.id,
        paid_at: now,
        updated_at: now,
        original_amount: amount,
        original_currency: withdrawalCurrency,
        stripe_amount: Number(convertedAmount.toFixed(2)),
        stripe_currency: stripeCurrency,
        exchange_rate: rate,
      })
      .eq("id", withdrawal_id);

    if (updateWithdrawalError) throw updateWithdrawalError;

    await admin.from("company_wallet_transactions").insert({
      wallet_id: withdrawal.wallet_id || wallet.id,
      company_id: companyId,
      amount,
      currency: withdrawalCurrency,
      original_amount: amount,
      original_currency: withdrawalCurrency,
      stripe_amount: Number(convertedAmount.toFixed(2)),
      stripe_currency: stripeCurrency,
      exchange_rate: rate,
      transaction_type: "withdrawal_paid",
      status: "completed",
      note: `Withdrawal paid through Stripe Connect. Converted ${amount} ${withdrawalCurrency} to ${convertedAmount.toFixed(
        2
      )} ${stripeCurrency}.`,
      created_at: now,
    });

    return jsonResponse({
      success: true,
      withdrawal_id,
      stripe_transfer_id: transfer.id,
      original_amount: amount,
      original_currency: withdrawalCurrency,
      stripe_amount: Number(convertedAmount.toFixed(2)),
      stripe_currency: stripeCurrency,
      exchange_rate: rate,
      message: "Withdrawal paid successfully.",
    });
  } catch (err: any) {
    console.log("PAY COMPANY WALLET WITHDRAWAL ERROR:", err?.message || err);

    return jsonResponse(
      {
        success: false,
        error: err?.message || "Something went wrong.",
      },
      400
    );
  }
});