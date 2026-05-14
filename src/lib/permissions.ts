import { supabase } from "./supabase";

export type PermissionAction =
  | "view"
  | "create"
  | "update"
  | "delete"
  | "approve"
  | "manage";

export type UnitAction =
  | "view"
  | "members"
  | "tasks"
  | "attendance"
  | "benefits"
  | "payroll"
  | "reporting"
  | "inventory"
  | "orders"
  | "manage";

export async function getActiveCompanyId() {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;

  if (!uid) return null;

  const { data, error } = await supabase
    .from("company_members")
    .select("company_id")
    .eq("user_id", uid)
    .eq("member_status", "active")
    .limit(1)
    .maybeSingle();

  if (error || !data?.company_id) return null;

  return data.company_id as string;
}

export async function canAccessCompanyModule(
  moduleKey: string,
  action: PermissionAction = "view",
  companyId?: string
) {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;

  if (!uid) return false;

  const safeCompanyId = companyId || (await getActiveCompanyId());
  if (!safeCompanyId) return false;

  const { data, error } = await supabase.rpc("can_access_company_module", {
    p_company_id: safeCompanyId,
    p_user_id: uid,
    p_module_key: moduleKey,
    p_action: action,
  });

  if (error) {
    console.log("canAccessCompanyModule error:", error.message);
    return false;
  }

  return data === true;
}

export async function canAccessUnit(
  unitId: string,
  action: UnitAction = "view",
  companyId?: string
) {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;

  if (!uid || !unitId) return false;

  const safeCompanyId = companyId || (await getActiveCompanyId());
  if (!safeCompanyId) return false;

  const { data, error } = await supabase.rpc("can_access_unit", {
    p_company_id: safeCompanyId,
    p_unit_id: unitId,
    p_user_id: uid,
    p_action: action,
  });

  if (error) {
    console.log("canAccessUnit error:", error.message);
    return false;
  }

  return data === true;
}

export async function requireCompanyModuleAccess(
  moduleKey: string,
  action: PermissionAction = "view",
  companyId?: string
) {
  const allowed = await canAccessCompanyModule(moduleKey, action, companyId);

  if (!allowed) {
    throw new Error("You do not have permission to open this area.");
  }

  return true;
}

export async function requireUnitAccess(
  unitId: string,
  action: UnitAction = "view",
  companyId?: string
) {
  const allowed = await canAccessUnit(unitId, action, companyId);

  if (!allowed) {
    throw new Error("You do not have permission to open this unit area.");
  }

  return true;
}