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

function getStripeSecretKey() {
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  if (!key) throw new Error("Missing STRIPE_SECRET_KEY in Supabase secrets.");
  return key;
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
    },
    body: form.toString(),
  });

  const text = await res.text();
  const json = text ? JSON.parse(text) : {};

  if (!res.ok) {
    console.log("STRIPE POST ERROR:", JSON.stringify(json, null, 2));
    throw new Error(json?.error?.message || "Stripe request failed.");
  }

  return json;
}

async function stripeGet(path: string) {
  const res = await fetch(`https://api.stripe.com/v1${path}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${getStripeSecretKey()}`,
    },
  });

  const text = await res.text();
  const json = text ? JSON.parse(text) : {};

  if (!res.ok) {
    console.log("STRIPE GET ERROR:", JSON.stringify(json, null, 2));
    throw new Error(json?.error?.message || "Stripe request failed.");
  }

  return json;
}

function getStripeStatus(account: any) {
  if (account?.payouts_enabled && account?.charges_enabled) return "active";
  if (account?.details_submitted) return "submitted";
  return "created";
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
    let body: any = {};

    try {
      body = await req.json();
    } catch {
      return jsonResponse(
        { success: false, error: "Invalid JSON body sent to function." },
        400
      );
    }

    console.log("STRIPE CONNECT BODY:", JSON.stringify(body, null, 2));

    const company_id = body?.company_id;
    const account_holder_name =
      body?.account_holder_name || body?.business_name || "Berries Company";
    const email = body?.email;
    const phone = body?.phone || null;
    const country = body?.country || "US";

    if (!company_id) {
      return jsonResponse({ success: false, error: "Missing company_id." }, 400);
    }

    if (!email) {
      return jsonResponse(
        { success: false, error: "Missing email. Please enter an email." },
        400
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl) throw new Error("Missing SUPABASE_URL in Supabase secrets.");
    if (!serviceRoleKey)
      throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY in Supabase secrets.");

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: existingAccount, error: findError } = await admin
      .from("company_payment_accounts")
      .select("*")
      .eq("company_id", company_id)
      .maybeSingle();

    if (findError) throw findError;

    let stripeAccountId = existingAccount?.stripe_account_id || null;

    if (!stripeAccountId) {
      const account = await stripePost("/accounts", {
        type: "express",
        country,
        email,
        business_type: "company",
        "capabilities[transfers][requested]": "true",
        "business_profile[name]": account_holder_name,
        "metadata[company_id]": company_id,
      });

      stripeAccountId = account.id;
    }

    const latestStripeAccount = await stripeGet(`/accounts/${stripeAccountId}`);

    const rowPayload = {
      company_id,
      stripe_account_id: stripeAccountId,
      stripe_account_status: getStripeStatus(latestStripeAccount),
      payouts_enabled: !!latestStripeAccount?.payouts_enabled,
      charges_enabled: !!latestStripeAccount?.charges_enabled,
      account_holder_name,
      email,
      phone,
      country,
      updated_at: new Date().toISOString(),
    };

    if (existingAccount?.id) {
      const { error: updateError } = await admin
        .from("company_payment_accounts")
        .update(rowPayload)
        .eq("id", existingAccount.id);

      if (updateError) throw updateError;
    } else {
      const { error: insertError } = await admin
        .from("company_payment_accounts")
        .insert({
          ...rowPayload,
          created_at: new Date().toISOString(),
        });

      if (insertError) throw insertError;
    }

    if (body?.action === "refresh_status") {
  return jsonResponse({
    success: true,
    stripe_account_id: stripeAccountId,
    stripe_account_status: rowPayload.stripe_account_status,
    payouts_enabled: rowPayload.payouts_enabled,
    charges_enabled: rowPayload.charges_enabled,
  });
}

    const accountLink = await stripePost("/account_links", {
      account: stripeAccountId,
      refresh_url: "https://berries.sikhuluma.org/stripe-connect-refresh",
      return_url: "https://berries.sikhuluma.org/stripe-connect-return",
      type: "account_onboarding",
    });

    return jsonResponse({
      success: true,
      stripe_account_id: stripeAccountId,
      stripe_account_status: rowPayload.stripe_account_status,
      payouts_enabled: rowPayload.payouts_enabled,
      charges_enabled: rowPayload.charges_enabled,
      onboarding_url: accountLink.url,
    });
  } catch (err: any) {
    console.log("CREATE STRIPE CONNECT ERROR:", err?.message || err);

    return jsonResponse(
      {
        success: false,
        error: err?.message || "Something went wrong.",
      },
      400
    );
  }
});