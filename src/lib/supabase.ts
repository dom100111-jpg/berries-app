import { createClient } from "@supabase/supabase-js";

const supabaseUrl = "https://izypoumijotguixznldf.supabase.co";
const supabaseAnonKey = "sb_publishable_AWTCZmINXPGPeuN8UQPD-A_i55c4b71";

export const supabase = createClient(supabaseUrl, supabaseAnonKey);