-- Scoped provider document lookup for service admins.
-- This lets city/country service admins load document rows for provider
-- applications in their own service/location scope without relying on fragile
-- client-side RLS reads.

CREATE OR REPLACE FUNCTION public.berries_get_scoped_provider_verifications(
  p_registration_ids UUID[] DEFAULT NULL
)
RETURNS SETOF public.berries_provider_verifications
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT d.*
  FROM public.berries_provider_verifications d
  JOIN public.berries_provider_registrations r ON r.id = d.registration_id
  WHERE (p_registration_ids IS NULL OR d.registration_id = ANY(p_registration_ids))
    AND public.can_admin_service_scope(r.service_type, r.country_code, r.city)
  ORDER BY d.created_at DESC;
$$;

REVOKE ALL ON FUNCTION public.berries_get_scoped_provider_verifications(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.berries_get_scoped_provider_verifications(UUID[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
