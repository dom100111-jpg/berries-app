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

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl) throw new Error("Missing SUPABASE_URL.");
    if (!serviceRoleKey) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY.");

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: currencies, error: currenciesError } = await admin
      .from("app_currencies")
      .select("code")
      .eq("is_active", true);

    if (currenciesError) throw currenciesError;

    const codes = (currencies || [])
      .map((c: any) => String(c.code || "").toUpperCase())
      .filter(Boolean);

    if (!codes.length) throw new Error("No active currencies found.");

    const baseCurrencies = codes;
    const now = new Date().toISOString();

    let insertedOrUpdated = 0;
    const failed: any[] = [];

    for (const base of baseCurrencies) {
      const targets = codes.filter((code) => code !== base);

      if (!targets.length) continue;

      const url = `https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(
        base
      )}&symbols=${encodeURIComponent(targets.join(","))}`;

      try {
        const res = await fetch(url);
        const text = await res.text();
        const json = text ? JSON.parse(text) : {};

        if (!res.ok) {
          failed.push({ base, error: json?.message || text || "API error" });
          continue;
        }

        const rates = json?.rates || {};
        const rows = Object.entries(rates).map(([toCurrency, rate]) => ({
          from_currency: base,
          to_currency: String(toCurrency).toUpperCase(),
          rate: Number(rate),
          source: "frankfurter",
          is_active: true,
          updated_at: now,
        }));

        if (rows.length) {
          const { error: upsertError } = await admin
            .from("currency_rates")
            .upsert(rows, {
              onConflict: "from_currency,to_currency",
            });

          if (upsertError) throw upsertError;

          insertedOrUpdated += rows.length;
        }

        await admin.from("currency_rates").upsert(
          {
            from_currency: base,
            to_currency: base,
            rate: 1,
            source: "system",
            is_active: true,
            updated_at: now,
          },
          { onConflict: "from_currency,to_currency" }
        );
      } catch (err: any) {
        failed.push({ base, error: err?.message || "Unknown error" });
      }
    }

    return jsonResponse({
      success: true,
      provider: "frankfurter",
      active_currencies: codes.length,
      rates_updated: insertedOrUpdated,
      failed,
      updated_at: now,
    });
  } catch (err: any) {
    return jsonResponse(
      {
        success: false,
        error: err?.message || "Failed to update currency rates.",
      },
      400
    );
  }
});