// src/lib/berriesProviderAccess.ts
// BERRIES PROVIDER ACCESS / DEBT GATE
// Shared helper for all provider dashboards.
// Use this before showing incoming requests or provider dashboard actions.
// If the provider owes platform commission, send them to provider-debt-payment.tsx.

import { router } from "expo-router";
import { supabase } from "./supabase";

export type BerriesProviderDebtStatus = {
  id: string;
  provider_id: string;
  user_id?: string | null;
  service_type: string;
  country_code?: string | null;
  city?: string | null;
  currency?: string | null;
  debt_balance?: number | null;
  is_blocked?: boolean | null;
  block_stage?: "none" | "request_blocked" | "dashboard_blocked" | "removed_as_provider" | string | null;
  blocked_reason?: string | null;
  blocked_at?: string | null;
  request_block_until?: string | null;
  dashboard_block_until?: string | null;
  removed_as_provider_at?: string | null;
  last_payment_at?: string | null;
  last_payment_amount?: number | null;
};

export type BerriesProviderAccessResult = {
  allowedDashboard: boolean;
  allowedIncomingRequests: boolean;
  shouldRedirectToPayment: boolean;
  shouldRedirectToClientOnly: boolean;
  debt: BerriesProviderDebtStatus | null;
  reason: string | null;
};

function debtNumber(value: any) {
  const num = Number(value || 0);
  return Number.isFinite(num) ? num : 0;
}

export async function getBerriesProviderDebtStatus(params: {
  providerId: string;
  serviceType: string;
}): Promise<BerriesProviderDebtStatus | null> {
  const providerId = String(params.providerId || "").trim();
  const serviceType = String(params.serviceType || "ride").trim().toLowerCase();

  if (!providerId) return null;

  const { data, error } = await supabase
    .from("berries_provider_debt_status")
    .select("*")
    .eq("provider_id", providerId)
    .eq("service_type", serviceType)
    .maybeSingle();

  if (error && error.code !== "PGRST116") throw error;

  return (data || null) as BerriesProviderDebtStatus | null;
}

export function evaluateBerriesProviderAccess(
  debt: BerriesProviderDebtStatus | null
): BerriesProviderAccessResult {
  const balance = debtNumber(debt?.debt_balance);
  const stage = String(debt?.block_stage || "none");

  if (!debt || balance <= 0 || debt?.is_blocked === false || stage === "none") {
    return {
      allowedDashboard: true,
      allowedIncomingRequests: true,
      shouldRedirectToPayment: false,
      shouldRedirectToClientOnly: false,
      debt,
      reason: null,
    };
  }

  if (stage === "request_blocked") {
    return {
      allowedDashboard: true,
      allowedIncomingRequests: false,
      shouldRedirectToPayment: true,
      shouldRedirectToClientOnly: false,
      debt,
      reason: debt.blocked_reason || "Provider has unpaid platform commission.",
    };
  }

  if (stage === "dashboard_blocked") {
    return {
      allowedDashboard: false,
      allowedIncomingRequests: false,
      shouldRedirectToPayment: true,
      shouldRedirectToClientOnly: false,
      debt,
      reason: debt.blocked_reason || "Provider dashboard is blocked until payment is reviewed.",
    };
  }

  if (stage === "removed_as_provider") {
    return {
      allowedDashboard: false,
      allowedIncomingRequests: false,
      shouldRedirectToPayment: false,
      shouldRedirectToClientOnly: true,
      debt,
      reason: "Provider access was removed. Account can only use customer services.",
    };
  }

  return {
    allowedDashboard: false,
    allowedIncomingRequests: false,
    shouldRedirectToPayment: true,
    shouldRedirectToClientOnly: false,
    debt,
    reason: debt.blocked_reason || "Provider account is blocked.",
  };
}

export async function checkBerriesProviderAccess(params: {
  providerId: string;
  serviceType: string;
}): Promise<BerriesProviderAccessResult> {
  const debt = await getBerriesProviderDebtStatus(params);
  return evaluateBerriesProviderAccess(debt);
}

export async function redirectIfProviderBlocked(params: {
  providerId: string;
  serviceType: string;
  clientPath?: string;
}): Promise<BerriesProviderAccessResult> {
  const providerId = String(params.providerId || "").trim();
  const serviceType = String(params.serviceType || "ride").trim().toLowerCase();

  const result = await checkBerriesProviderAccess({
    providerId,
    serviceType,
  });

  if (result.shouldRedirectToClientOnly) {
    router.replace((params.clientPath || "/company-stack/berries-services") as any);
    return result;
  }

  if (result.shouldRedirectToPayment) {
    router.replace({
      pathname: "/company-stack/berries-services/provider-debt-payment" as any,
      params: {
        providerId,
        serviceType,
      },
    });

    return result;
  }

  return result;
}

export async function providerCanSeeIncomingRequests(params: {
  providerId: string;
  serviceType: string;
}): Promise<boolean> {
  const result = await checkBerriesProviderAccess(params);
  return result.allowedIncomingRequests;
}

export async function providerCanOpenDashboard(params: {
  providerId: string;
  serviceType: string;
}): Promise<boolean> {
  const result = await checkBerriesProviderAccess(params);
  return result.allowedDashboard;
}
