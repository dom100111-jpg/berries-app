import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";

const ACTIVE_COMPANY_KEY = "berries_active_company_id";

export async function linkImportedEmployee(userId: string, email?: string | null) {
  const cleanEmail = String(email || "").trim().toLowerCase();

  if (!userId || !cleanEmail) return null;

  const { data: importedMember, error: findError } = await supabase
    .from("company_members")
    .select("id, company_id, user_id, email, role, member_status")
    .eq("email", cleanEmail)
    .is("user_id", null)
    .limit(1)
    .maybeSingle();

  if (findError) throw findError;

  if (!importedMember) {
    const { data: existingMember } = await supabase
      .from("company_members")
      .select("id, company_id, user_id, email, role, member_status")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle();

    if (existingMember?.company_id) {
      await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, existingMember.company_id);
    }

    return existingMember ?? null;
  }

  const { data: updatedMember, error: updateError } = await supabase
    .from("company_members")
    .update({
      user_id: userId,
      member_status: importedMember.member_status || "active",
      updated_at: new Date().toISOString(),
    })
    .eq("id", importedMember.id)
    .select("id, company_id, user_id, email, role, member_status")
    .single();

  if (updateError) throw updateError;

  await AsyncStorage.setItem(ACTIVE_COMPANY_KEY, updatedMember.company_id);

  return updatedMember;
}