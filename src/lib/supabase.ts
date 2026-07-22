import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = "https://izypoumijotguixznldf.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_AWTCZmINXPGPeuN8UQPD-A_i55c4b71";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
