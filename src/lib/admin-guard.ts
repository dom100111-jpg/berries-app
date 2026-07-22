// src/lib/admin-guard.ts
// Service‑Admin Guard Hook
//
// useServiceAdmin(serviceType) -> service/country/city scoped admin access.
//
// Checks the berries_service_admins table for an active admin row
// matching the current user and the given service_type.
// City admins are scoped to one city. Country admins are scoped to one
// country for one service. Platform admins can see every service/location.

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase";

export interface ServiceAdminInfo {
  /** true when the current user has active admin access for this service */
  isAdmin: boolean;
  /** true when the current user can see all services and locations */
  isPlatformAdmin: boolean;
  /** true when the current user administers this service country-wide */
  isCountryAdmin: boolean;
  /** true when the current user administers this service in one city */
  isCityAdmin: boolean;
  /** the admin's assigned city (may be null for global admins) */
  city: string | null;
  /** the admin's assigned country code */
  countryCode: string | null;
  /** role from the table, e.g. "city_admin" or "service_admin" */
  role: string | null;
  /** human friendly scope text for headers */
  scopeLabel: string;
  /** true while the hook is still fetching the admin status */
  loading: boolean;
}

export function normalizeAdminValue(value?: string | null) {
  return String(value || "").trim().toLowerCase();
}

export function adminCanSeeCountry(
  admin: Pick<ServiceAdminInfo, "isAdmin" | "isPlatformAdmin" | "countryCode">,
  countryCode?: string | null
) {
  if (!admin.isAdmin) return false;
  if (admin.isPlatformAdmin) return true;
  return normalizeAdminValue(admin.countryCode) === normalizeAdminValue(countryCode);
}

export function adminCanSeeCity(
  admin: Pick<ServiceAdminInfo, "isAdmin" | "isPlatformAdmin" | "isCountryAdmin" | "countryCode" | "city">,
  countryCode?: string | null,
  city?: string | null
) {
  if (!adminCanSeeCountry(admin, countryCode)) return false;
  if (admin.isPlatformAdmin || admin.isCountryAdmin) return true;
  return normalizeAdminValue(admin.city) === normalizeAdminValue(city);
}

export function applyAdminScopeToQuery<T extends { eq: (column: string, value: string) => T }>(
  query: T,
  admin: Pick<ServiceAdminInfo, "isAdmin" | "isPlatformAdmin" | "loading" | "role" | "countryCode" | "city">,
  fields: { country?: string; city?: string } = {}
) {
  const countryField = fields.country || "country_code";
  const cityField = fields.city || "city";
  const role = normalizeAdminValue(admin.role);

  if (admin.loading || !admin.isAdmin) {
    return query.eq(countryField, "__no_admin_scope__");
  }

  if (admin.isPlatformAdmin || role === "platform_admin" || role === "owner") {
    return query;
  }

  let scoped = query;
  if (admin.countryCode) scoped = scoped.eq(countryField, admin.countryCode);
  if (role === "city_admin" && admin.city) scoped = scoped.eq(cityField, admin.city);
  return scoped;
}

export function useServiceAdmin(serviceType: string): ServiceAdminInfo {
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [isCountryAdmin, setIsCountryAdmin] = useState(false);
  const [isCityAdmin, setIsCityAdmin] = useState(false);
  const [city, setCity] = useState<string | null>(null);
  const [countryCode, setCountryCode] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [scopeLabel, setScopeLabel] = useState("No admin access");
  const [loading, setLoading] = useState(true);

  const checkAdmin = useCallback(async () => {
    try {
      setLoading(true);
      setIsAdmin(false); setIsPlatformAdmin(false); setIsCountryAdmin(false); setIsCityAdmin(false);
      setCity(null); setCountryCode(null); setRole(null); setScopeLabel("No admin access");

      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user?.id) return;

      const { data: scopeRows, error: scopeError } = await supabase.rpc(
        "berries_current_service_admin_scope",
        { p_service_type: serviceType }
      );
      if (scopeError) throw scopeError;
      const selected = Array.isArray(scopeRows) ? scopeRows[0] : scopeRows;
      if (selected) {
        const selectedRole = selected.role || null;
        const roleValue = normalizeAdminValue(selectedRole);
        const platform = ["platform_admin", "owner"].includes(roleValue);
        const country = roleValue === "country_admin";
        const cityAdmin = roleValue === "city_admin";
        setIsAdmin(true); setIsPlatformAdmin(platform); setIsCountryAdmin(country); setIsCityAdmin(cityAdmin);
        setRole(selectedRole); setCity(selected.city || null); setCountryCode(selected.country_code || null);
        setScopeLabel(platform ? "Platform administration" : country ? `${selected.country_code || "Country"} ${serviceType} administration` : cityAdmin ? `${selected.city || "City"} ${serviceType} administration` : `${serviceType} administration`);
        return;
      }

      const { data: ownerRows } = await supabase.from("transport_admins").select("id,role,is_active").eq("user_id", authData.user.id).eq("is_active", true).in("role", ["owner","admin","manager"]).limit(1);
      if (ownerRows?.[0]) { setIsAdmin(true); setIsPlatformAdmin(true); setRole(ownerRows[0].role || "owner"); setScopeLabel("Platform administration"); }
    } catch {
      // Access remains denied.
    } finally { setLoading(false); }
  }, [serviceType]);

  useEffect(() => {
    checkAdmin();
  }, [checkAdmin]);

  return useMemo(
    () => ({
      isAdmin,
      isPlatformAdmin,
      isCountryAdmin,
      isCityAdmin,
      city,
      countryCode,
      role,
      scopeLabel,
      loading,
    }),
    [
      isAdmin,
      isPlatformAdmin,
      isCountryAdmin,
      isCityAdmin,
      city,
      countryCode,
      role,
      scopeLabel,
      loading,
    ]
  );
}
