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
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function moneyFromStripeSmallestUnit(value: number) {
  return Number(value || 0) / 100;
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
    const body = await req.json().catch(() => ({}));
    const company_id = body?.company_id;

    if (!company_id) {
      return jsonResponse(
        { success: false, error: "Missing company_id." },
        400
      );
    }

    const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!stripeSecretKey) throw new Error("Missing STRIPE_SECRET_KEY.");
    if (!supabaseUrl) throw new Error("Missing SUPABASE_URL.");
    if (!serviceRoleKey) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const stripeRes = await fetch("https://api.stripe.com/v1/balance", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${stripeSecretKey}`,
      },
    });

    const stripeText = await stripeRes.text();
    const stripeJson = stripeText ? JSON.parse(stripeText) : {};

    if (!stripeRes.ok) {
      console.log("STRIPE BALANCE ERROR:", JSON.stringify(stripeJson, null, 2));
      throw new Error(stripeJson?.error?.message || "Failed to fetch Stripe balance.");
    }

    const firstAvailable = stripeJson?.available?.[0] || null;
    const firstPending = stripeJson?.pending?.[0] || null;

    const stripeCurrency =
      String(firstAvailable?.currency || firstPending?.currency || "usd").toLowerCase();

    const stripeAvailableAmount = moneyFromStripeSmallestUnit(firstAvailable?.amount || 0);
    const stripePendingAmount = moneyFromStripeSmallestUnit(firstPending?.amount || 0);

    const now = new Date().toISOString();

    const { data: wallet, error: walletFindError } = await admin
      .from("company_wallets")
      .select("id, company_id")
      .eq("company_id", company_id)
      .maybeSingle();

    if (walletFindError) throw walletFindError;
    if (!wallet) throw new Error("Company wallet not found.");

    const { error: updateError } = await admin
      .from("company_wallets")
      .update({
        stripe_available_amount: stripeAvailableAmount,
        stripe_pending_amount: stripePendingAmount,
        stripe_currency: stripeCurrency,
        last_stripe_sync_at: now,
        updated_at: now,
      })
      .eq("id", wallet.id);

    if (updateError) throw updateError;

    return jsonResponse({
      success: true,
      company_id,
      wallet_id: wallet.id,
      stripe_available_amount: stripeAvailableAmount,
      stripe_pending_amount: stripePendingAmount,
      stripe_currency: stripeCurrency,
      last_stripe_sync_at: now,
    });
  } catch (err: any) {
    console.log("SYNC STRIPE BALANCE ERROR:", err?.message || err);

    return jsonResponse(
      {
        success: false,
        error: err?.message || "Something went wrong.",
      },
      400
    );
  }
});