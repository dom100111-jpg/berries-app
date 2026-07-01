import { supabase } from "./supabase";

export async function safeInsertAuditLog(payload: Record<string, unknown>) {
  try {
    const { error } = await supabase.from("berries_audit_logs").insert(payload);
    if (error) {
      console.warn("[AuditLogger] Skipped audit insert:", error.message);
    }
  } catch (error: any) {
    console.warn("[AuditLogger] Skipped audit insert:", error?.message || error);
  }
}
