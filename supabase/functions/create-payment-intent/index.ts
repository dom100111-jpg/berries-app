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
  if (!key) throw new Error("Missing STRIPE_SECRET_KEY.");
  return key;
}

function appendParam(form: URLSearchParams, key: string, value: any) {
  if (value !== undefined && value !== null && value !== "") {
    form.append(key, String(value));
  }
}

async function stripePost(path: string, params: Record<string, any>) {
  const form = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    appendParam(form, key, value);
  });

  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getStripeSecretKey()}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
  });

  const text = await res.text();
  const json = text ? JSON.parse(text) : {};

  if (!res.ok) {
    console.log("STRIPE CHECKOUT ERROR:", JSON.stringify(json, null, 2));
    throw new Error(json?.error?.message || "Stripe checkout failed.");
  }

  return json;
}

async function resolveCurrency(admin: any, rawCurrency: any) {
  const value = String(rawCurrency || "").trim().toUpperCase();

  if (!value) {
    throw new Error("Payment is missing currency.");
  }

  if (value.length === 3) {
    const { data } = await admin
      .from("app_currencies")
      .select("code")
      .eq("code", value)
      .eq("is_active", true)
      .maybeSingle();

    if (!data?.code) {
      throw new Error(`Unsupported currency code: ${value}`);
    }

    return value;
  }

  if (value.length === 2) {
    const { data } = await admin
      .from("app_country_currencies")
      .select("currency_code")
      .eq("country_code", value)
      .eq("is_default", true)
      .maybeSingle();

    if (!data?.currency_code) {
      throw new Error(`Could not find currency for country code: ${value}`);
    }

    return String(data.currency_code).toUpperCase();
  }

  throw new Error(`Invalid currency value: ${value}`);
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
    const body = await req.json();

    const payment_id = body?.payment_id;
    const success_url = body?.success_url;
    const cancel_url = body?.cancel_url;

    if (!payment_id) {
      throw new Error("Missing payment_id.");
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl) throw new Error("Missing SUPABASE_URL.");
    if (!serviceRoleKey) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: payment, error } = await admin
      .from("payments")
      .select("*")
      .eq("id", payment_id)
      .maybeSingle();

    if (error) throw error;
    if (!payment) throw new Error("Payment not found.");
    if (payment.payment_status === "paid") throw new Error("Already paid.");

    const amount = Math.round(Number(payment.amount || 0) * 100);
    if (!amount || amount <= 0) throw new Error("Invalid amount.");

    const currency = await resolveCurrency(admin, payment.currency);

    const finalSuccessUrl =
      success_url ||
      `https://berries.sikhuluma.org/payment-success?payment_id=${payment.id}&session_id={CHECKOUT_SESSION_ID}`;

    const finalCancelUrl =
      cancel_url ||
      `https://berries.sikhuluma.org/payment-cancelled?payment_id=${payment.id}`;

    const session = await stripePost("/checkout/sessions", {
      "payment_method_types[0]": "card",
      mode: "payment",
      success_url: finalSuccessUrl,
      cancel_url: finalCancelUrl,

      "line_items[0][price_data][currency]": currency.toLowerCase(),
      "line_items[0][price_data][product_data][name]":
        payment.title || "Berries Payment",
      "line_items[0][price_data][product_data][description]":
        payment.description || "",
      "line_items[0][price_data][unit_amount]": String(amount),
      "line_items[0][quantity]": "1",

      "metadata[payment_id]": payment.id,
      "metadata[reference_table]": payment.reference_table || "",
      "metadata[reference_id]": payment.reference_id || "",
    });

    await admin
      .from("payments")
      .update({
        payment_method: "card",
        payment_status: "processing",
        currency,
        stripe_session_id: session.id,
        checkout_url: session.url,
        updated_at: new Date().toISOString(),
      })
      .eq("id", payment.id);

    return jsonResponse({
      success: true,
      checkout_url: session.url,
      stripe_session_id: session.id,
      currency,
    });
  } catch (err: any) {
    console.log("CREATE PAYMENT INTENT ERROR:", err?.message || err);

    return jsonResponse(
      {
        success: false,
        error: err?.message || "Something went wrong",
      },
      400
    );
  }
});