import { supabase } from "../lib/supabase";

export type ServiceAdminScope = {
  assignment_id: string;
  admin_user_id: string;
  service_type: string;
  role: string;
  country_code: string | null;
  city: string | null;
  commission_percent: number;
};

function throwIf(error: any) { if (error) throw error; }

export const berriesManagementService = {
  async getAdminScope(serviceType: string): Promise<ServiceAdminScope | null> {
    const { data, error } = await supabase.rpc("berries_current_service_admin_scope", { p_service_type: serviceType });
    throwIf(error);
    return (Array.isArray(data) ? data[0] : data) || null;
  },

  async getScopedRideProviders(): Promise<any[]> {
    const { data, error } = await supabase.rpc("berries_get_scoped_ride_providers");
    throwIf(error);
    return data || [];
  },

  async getScopedRideRequests(statuses: string[] | null = null, limit = 500): Promise<any[]> {
    const { data, error } = await supabase.rpc("berries_get_scoped_ride_requests", {
      p_statuses: statuses,
      p_limit: limit,
    });
    throwIf(error);
    return data || [];
  },

  async getRideAdminFinance() {
    const scope = await this.getAdminScope("ride");
    if (!scope) throw new Error("You do not have an active ride administration assignment.");
    const providers = await this.getScopedRideProviders();
    const providerIds = providers.map((p: any) => p.provider_id).filter(Boolean);
    const [wallet, commissions, settlements, payouts, debts] = await Promise.all([
      supabase.from("transport_admin_wallets").select("*").eq("service_admin_assignment_id", scope.assignment_id).order("updated_at", { ascending: false }),
      supabase.from("berries_admin_commission_entries").select("*").eq("service_admin_assignment_id", scope.assignment_id).order("created_at", { ascending: false }).limit(1000),
      supabase.from("berries_admin_settlements").select("*").eq("service_admin_assignment_id", scope.assignment_id).order("settled_at", { ascending: false }).limit(300),
      providerIds.length ? supabase.from("transport_payout_requests").select("*").in("provider_id", providerIds).order("created_at", { ascending: false }).limit(500) : Promise.resolve({ data: [], error: null } as any),
      providerIds.length ? supabase.from("berries_provider_debt_status").select("*").in("provider_id", providerIds).eq("service_type", "ride").order("updated_at", { ascending: false }).limit(500) : Promise.resolve({ data: [], error: null } as any),
    ]);
    [wallet, commissions, settlements, payouts, debts].forEach((r: any) => throwIf(r.error));
    return { scope, providers, wallets: wallet.data || [], commissions: commissions.data || [], settlements: settlements.data || [], payouts: payouts.data || [], debts: debts.data || [] };
  },

  async getCurrentRideProvider() {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth.user?.id;
    if (!userId) return null;
    const { data, error } = await supabase.from("transport_provider_profiles").select("*").eq("user_id", userId).in("provider_type", ["ride_driver", "both"]).maybeSingle();
    if (error && error.code !== "PGRST116") throw error;
    return data || null;
  },

  async getTeacherApproval() {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth.user?.id;
    if (!userId) return { approved: false, status: "not_registered", profile: null };
    const { data, error } = await supabase.from("berries_teacher_profiles").select("*").eq("user_id", userId).maybeSingle();
    if (error && error.code !== "PGRST116") throw error;
    const status = String(data?.verification_status || data?.status || "not_registered").toLowerCase();
    return { approved: status === "approved" && data?.is_active !== false, status, profile: data || null };
  },
};
