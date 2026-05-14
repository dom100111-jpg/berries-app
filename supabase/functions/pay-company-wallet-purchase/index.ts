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

function cleanCurrency(value: any) {
  const v = String(value || "").trim().toUpperCase();
  if (v === "US") return "USD";
  return v || "USD";
}

function cleanAmount(value: any) {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
}

type RateRow = {
  from_currency?: string | null;
  to_currency?: string | null;
  rate?: number | string | null;
};

function rateFrom(row: RateRow) {
  return cleanCurrency(row.from_currency);
}

function rateTo(row: RateRow) {
  return cleanCurrency(row.to_currency);
}

function findDirectRate(rates: RateRow[], from: string, to: string) {
  if (from === to) return 1;

  const direct = rates.find(
    (r) => rateFrom(r) === from && rateTo(r) === to && cleanAmount(r.rate) > 0
  );

  if (direct) return cleanAmount(direct.rate);

  const reverse = rates.find(
    (r) => rateFrom(r) === to && rateTo(r) === from && cleanAmount(r.rate) > 0
  );

  if (reverse) {
    const value = cleanAmount(reverse.rate);
    return value > 0 ? 1 / value : 0;
  }

  return 0;
}

function findRate(rates: RateRow[], fromRaw: any, toRaw: any) {
  const from = cleanCurrency(fromRaw);
  const to = cleanCurrency(toRaw);

  if (from === to) return 1;

  const direct = findDirectRate(rates, from, to);
  if (direct > 0) return direct;

  const fromToUsd = findDirectRate(rates, from, "USD");
  const usdToTarget = findDirectRate(rates, "USD", to);

  if (fromToUsd > 0 && usdToTarget > 0) {
    return fromToUsd * usdToTarget;
  }

  return 0;
}

function convertAmount(rates: RateRow[], amount: number, from: string, to: string) {
  const cleanFrom = cleanCurrency(from);
  const cleanTo = cleanCurrency(to);

  if (cleanFrom === cleanTo) return amount;

  const rate = findRate(rates, cleanFrom, cleanTo);

  if (!rate || rate <= 0) {
    throw new Error(`Missing exchange rate from ${cleanFrom} to ${cleanTo}.`);
  }

  return amount * rate;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Only POST allowed." }, 405);
  }

  try {
    const body = await req.json().catch(() => null);

    const payment_id = body?.payment_id;
    const order_id = body?.order_id;

    if (!payment_id && !order_id) {
      throw new Error("Missing payment_id or order_id.");
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl) throw new Error("Missing SUPABASE_URL.");
    if (!serviceRoleKey) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const now = new Date().toISOString();

    let payment: any = null;

    if (payment_id) {
      const { data, error } = await admin
        .from("payments")
        .select("*")
        .eq("id", payment_id)
        .maybeSingle();

      if (error) throw error;
      payment = data;
    } else {
      const { data, error } = await admin
        .from("payments")
        .select("*")
        .eq("reference_table", "inbound_orders")
        .eq("reference_id", order_id)
        .maybeSingle();

      if (error) throw error;
      payment = data;
    }

    if (!payment) throw new Error("Payment record not found.");

    if (payment.payment_method !== "wallet") {
      throw new Error("This payment is not a wallet payment.");
    }

    if (payment.payment_status === "paid") {
      return jsonResponse({
        success: true,
        message: "Payment already paid.",
        payment_id: payment.id,
      });
    }

    const payerCompanyId = payment.payer_company_id || payment.company_id;
    if (!payerCompanyId) throw new Error("Payment missing payer company.");

    const paymentAmount = cleanAmount(payment.amount);
    if (paymentAmount <= 0) {
      throw new Error("Payment amount must be greater than 0.");
    }

    const paymentCurrency = cleanCurrency(payment.currency);

    const { data: payerWallet, error: payerWalletError } = await admin
      .from("company_wallets")
      .select("*")
      .eq("company_id", payerCompanyId)
      .maybeSingle();

    if (payerWalletError) throw payerWalletError;
    if (!payerWallet) throw new Error("Company wallet not found.");

    const payerWalletCurrency = cleanCurrency(
      payerWallet.currency || payerWallet.stripe_currency || paymentCurrency
    );

    const { data: ratesData, error: ratesError } = await admin
      .from("currency_rates")
      .select("from_currency, to_currency, rate, is_active")
      .eq("is_active", true)
      .limit(5000);

    if (ratesError) throw ratesError;

    const rates = ((ratesData as RateRow[]) || []).filter(
      (r) => cleanAmount(r.rate) > 0
    );

    const debitAmount = Number(
      convertAmount(rates, paymentAmount, paymentCurrency, payerWalletCurrency).toFixed(2)
    );

    const currentAvailable = cleanAmount(
      payerWallet.available_balance ?? payerWallet.balance
    );

    const currentBalance = cleanAmount(
      payerWallet.balance ?? payerWallet.available_balance
    );

    if (currentAvailable < debitAmount) {
      throw new Error(
        `Company wallet balance is too low. Available ${payerWalletCurrency} ${currentAvailable.toFixed(
          2
        )}, needed ${payerWalletCurrency} ${debitAmount.toFixed(2)}.`
      );
    }

    const { data: existingTx, error: existingTxError } = await admin
      .from("company_wallet_transactions")
      .select("id")
      .eq("payment_id", payment.id)
      .eq("transaction_type", "payment_out")
      .maybeSingle();

    if (existingTxError) throw existingTxError;

    if (existingTx?.id) {
      return jsonResponse({
        success: true,
        message: "Payment already processed.",
        payment_id: payment.id,
      });
    }

    let order: any = null;

    if (payment.reference_table === "inbound_orders" && payment.reference_id) {
      const { data: orderRow, error: orderError } = await admin
        .from("inbound_orders")
        .select("*")
        .eq("id", payment.reference_id)
        .maybeSingle();

      if (orderError) throw orderError;
      order = orderRow;
    }

    const nextBalance = Number((currentBalance - debitAmount).toFixed(2));
    const nextAvailable = Number((currentAvailable - debitAmount).toFixed(2));

    const { error: updateWalletError } = await admin
      .from("company_wallets")
      .update({
        balance: nextBalance,
        available_balance: nextAvailable,
        total_withdrawn: cleanAmount(payerWallet.total_withdrawn) + debitAmount,
        updated_at: now,
      })
      .eq("id", payerWallet.id);

    if (updateWalletError) throw updateWalletError;

    const receiverName =
      payment.title ||
      payment.description ||
      (order?.supplier_profile_id ? "Supplier" : "Receiver");

    const { error: companyTxError } = await admin
      .from("company_wallet_transactions")
      .insert({
        wallet_id: payerWallet.id,
        company_id: payerCompanyId,
        payment_id: payment.id,
        order_id: payment.reference_id || null,
        transaction_type: "payment_out",
        amount: -debitAmount,
        currency: payerWalletCurrency,
        status: "completed",
        note: `Payment successful: ${receiverName}`,
        created_at: now,
      });

    if (companyTxError) throw companyTxError;

    if (order?.supplier_profile_id && order?.supplier_user_id) {
      let { data: sellerWallet, error: sellerWalletError } = await admin
        .from("seller_wallets")
        .select("*")
        .eq("seller_profile_id", order.supplier_profile_id)
        .maybeSingle();

      if (sellerWalletError) throw sellerWalletError;

      if (!sellerWallet) {
        const { data: createdSellerWallet, error: createSellerWalletError } =
          await admin
            .from("seller_wallets")
            .insert({
              seller_profile_id: order.supplier_profile_id,
              seller_user_id: order.supplier_user_id,
              currency: paymentCurrency,
              balance: 0,
              available_balance: 0,
              pending_balance: 0,
              total_received: 0,
              total_withdrawn: 0,
              created_at: now,
              updated_at: now,
            })
            .select("*")
            .single();

        if (createSellerWalletError) throw createSellerWalletError;
        sellerWallet = createdSellerWallet;
      }

      const sellerCurrency = cleanCurrency(sellerWallet.currency || paymentCurrency);

      const sellerCreditAmount = Number(
        convertAmount(rates, paymentAmount, paymentCurrency, sellerCurrency).toFixed(2)
      );

      const { error: updateSellerWalletError } = await admin
        .from("seller_wallets")
        .update({
          balance: cleanAmount(sellerWallet.balance) + sellerCreditAmount,
          available_balance:
            cleanAmount(sellerWallet.available_balance) + sellerCreditAmount,
          total_received:
            cleanAmount(sellerWallet.total_received) + sellerCreditAmount,
          currency: sellerCurrency,
          updated_at: now,
        })
        .eq("id", sellerWallet.id);

      if (updateSellerWalletError) throw updateSellerWalletError;

      const { error: sellerTxError } = await admin
        .from("seller_wallet_transactions")
        .insert({
          seller_wallet_id: sellerWallet.id,
          seller_profile_id: order.supplier_profile_id,
          seller_user_id: order.supplier_user_id,
          transaction_type: "payment_in",
          amount: sellerCreditAmount,
          currency: sellerCurrency,
          status: "completed",
          source_type: "payment",
          source_order_id: payment.reference_id || null,
          buyer_company_id: payerCompanyId,
          buyer_user_id: payment.created_by || null,
          note: "Payment received",
          created_at: now,
        });

      if (sellerTxError) throw sellerTxError;
    }

    const { error: paymentUpdateError } = await admin
      .from("payments")
      .update({
        payment_status: "paid",
        payment_method: "wallet",
        paid_at: now,
        updated_at: now,
      })
      .eq("id", payment.id);

    if (paymentUpdateError) throw paymentUpdateError;

    await admin.from("payment_events").insert({
      payment_id: payment.id,
      event_type: "wallet_payment_completed",
      old_status: payment.payment_status || "pending",
      new_status: "paid",
      created_by: payment.created_by || null,
      created_at: now,
    });

    await admin.from("payment_transactions").insert({
      payment_id: payment.id,
      company_id: payerCompanyId,
      amount: paymentAmount,
      currency: paymentCurrency,
      transaction_type: "wallet_payment",
      transaction_status: "succeeded",
      provider: "wallet",
      provider_transaction_id: payment.id,
      created_at: now,
    });

    if (payment.reference_table === "inbound_orders" && payment.reference_id) {
      const { error: orderUpdateError } = await admin
        .from("inbound_orders")
        .update({
          status: "paid",
          payment_status: "paid",
          payment_method: "wallet",
          paid_at: now,
          updated_at: now,
        })
        .eq("id", payment.reference_id);

      if (orderUpdateError) throw orderUpdateError;
    }

    return jsonResponse({
      success: true,
      payment_id: payment.id,
      message: "Payment successful.",
      company_wallet_id: payerWallet.id,
      company_debited_amount: debitAmount,
      company_currency: payerWalletCurrency,
      remaining_available_balance: nextAvailable,
    });
  } catch (err: any) {
    console.log("PAY COMPANY WALLET PURCHASE ERROR:", err?.message || err);

    return jsonResponse(
      {
        success: false,
        error: err?.message || "Something went wrong.",
      },
      400
    );
  }
});