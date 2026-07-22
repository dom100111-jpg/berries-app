import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const authorization = request.headers.get("Authorization");
    if (!authorization) throw new Error("Authentication required");
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const client = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: auth, error: authError } = await client.auth.getUser();
    if (authError || !auth.user) throw new Error("Invalid session");

    const { classroomId, text, targetLanguage } = await request.json();
    const cleanText = String(text || "").trim();
    if (!classroomId || !cleanText || !targetLanguage) throw new Error("classroomId, text and targetLanguage are required");
    if (cleanText.length > 4000) throw new Error("A classroom translation is limited to 4,000 characters");
    const { data: member, error: memberError } = await client.rpc("is_teacher_classroom_member", { p_classroom_id: classroomId });
    if (memberError || !member) throw new Error("You are not a member of this classroom");

    const azureKey = Deno.env.get("AZURE_TRANSLATOR_KEY");
    if (azureKey) {
      const endpoint = (Deno.env.get("AZURE_TRANSLATOR_ENDPOINT") || "https://api.cognitive.microsofttranslator.com").replace(/\/$/, "");
      const region = Deno.env.get("AZURE_TRANSLATOR_REGION");
      const response = await fetch(`${endpoint}/translate?api-version=3.0&to=${encodeURIComponent(String(targetLanguage))}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Ocp-Apim-Subscription-Key": azureKey, ...(region ? { "Ocp-Apim-Subscription-Region": region } : {}) },
        body: JSON.stringify([{ Text: cleanText }]),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload?.error?.message || "Translation provider rejected the request");
      const translatedText = String(payload?.[0]?.translations?.[0]?.text || "").trim();
      if (!translatedText) throw new Error("Translation provider returned an empty result");
      return Response.json({ translatedText, detectedLanguage: payload?.[0]?.detectedLanguage?.language || null }, { headers: corsHeaders });
    }

    // Berries already uses the secure `translate` Edge Function in ConversationHelper.
    // Reuse it when an Azure key is not supplied, after applying classroom membership checks.
    const response = await fetch(`${supabaseUrl}/functions/v1/translate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: anonKey, Authorization: authorization },
      body: JSON.stringify({ text: cleanText, to: targetLanguage }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload?.error || "The existing Berries translator is not deployed");
    const translatedText = String(payload?.translated || payload?.translatedText || "").trim();
    if (!translatedText) throw new Error("The existing Berries translator returned an empty result");
    return Response.json({ translatedText, detectedLanguage: payload?.detectedLanguage || null }, { headers: corsHeaders });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 400, headers: corsHeaders });
  }
});
