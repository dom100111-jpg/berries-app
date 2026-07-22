-- Diagnostic report for provider application visibility.
-- Shows whether pending applications exist, and whether they match the logged-in admin's scope.

CREATE OR REPLACE FUNCTION public.berries_normalize_scope_city(p_city TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(
    regexp_replace(
      lower(trim(COALESCE(p_city, ''))),
      '\s+',
      ' ',
      'g'
    ),
    '(^city of\s+|\s+(city|district|municipality|county|province|prefecture|state|region)$)',
    '',
    'gi'
  );
$$;

CREATE OR REPLACE FUNCTION public.can_admin_service_scope(
  p_service_type TEXT,
  p_country_code TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_platform_admin()
  OR EXISTS (
    SELECT 1
    FROM public.berries_service_admins ba
    WHERE ba.user_id = auth.uid()
      AND ba.status = 'active'
      AND (ba.service_type = p_service_type OR ba.service_type IN ('all', 'platform'))
      AND (
        ba.role IN ('platform_admin', 'service_admin')
        OR (
          ba.role = 'country_admin'
          AND LOWER(COALESCE(ba.country_code, '')) = LOWER(COALESCE(p_country_code, ''))
        )
        OR (
          ba.role = 'city_admin'
          AND LOWER(COALESCE(ba.country_code, '')) = LOWER(COALESCE(p_country_code, ''))
          AND public.berries_normalize_scope_city(ba.city) = public.berries_normalize_scope_city(p_city)
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.berries_get_scoped_provider_applications(
  p_service_type TEXT DEFAULT NULL,
  p_status TEXT DEFAULT 'pending'
)
RETURNS SETOF public.berries_provider_registrations
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.*
  FROM public.berries_provider_registrations r
  WHERE (p_service_type IS NULL OR r.service_type = p_service_type)
    AND (p_status IS NULL OR r.verification_status = p_status)
    AND public.can_admin_service_scope(r.service_type, r.country_code, r.city)
  ORDER BY r.created_at DESC
  LIMIT 500;
$$;

REVOKE ALL ON FUNCTION public.berries_get_scoped_provider_applications(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.berries_get_scoped_provider_applications(TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.berries_provider_application_visibility_report(
  p_service_type TEXT DEFAULT 'cleaning'
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_has_admin BOOLEAN := false;
  v_admin_rows JSONB := '[]'::JSONB;
  v_total_pending INTEGER := 0;
  v_scoped_pending INTEGER := 0;
  v_scoped_samples JSONB := '[]'::JSONB;
  v_outside_scope_samples JSONB := '[]'::JSONB;
BEGIN
  SELECT public.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.berries_service_admins ba
      WHERE ba.user_id = v_user_id
        AND ba.status = 'active'
        AND (ba.service_type = p_service_type OR ba.service_type IN ('all', 'platform'))
    )
  INTO v_has_admin;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'role', role,
        'service_type', service_type,
        'country_code', country_code,
        'city', city,
        'normalized_city', public.berries_normalize_scope_city(city),
        'status', status
      )
      ORDER BY created_at DESC
    ),
    '[]'::JSONB
  )
  INTO v_admin_rows
  FROM public.berries_service_admins ba
  WHERE ba.user_id = v_user_id
    AND ba.status = 'active'
    AND (ba.service_type = p_service_type OR ba.service_type IN ('all', 'platform'));

  IF NOT v_has_admin THEN
    RETURN jsonb_build_object(
      'auth_user_id', v_user_id,
      'has_admin_access', false,
      'admin_rows', v_admin_rows,
      'total_pending_service_count', 0,
      'scoped_pending_count', 0,
      'scoped_samples', '[]'::JSONB,
      'outside_scope_samples', '[]'::JSONB
    );
  END IF;

  SELECT COUNT(*)
  INTO v_total_pending
  FROM public.berries_provider_registrations r
  WHERE r.service_type = p_service_type
    AND r.verification_status = 'pending';

  SELECT COUNT(*)
  INTO v_scoped_pending
  FROM public.berries_provider_registrations r
  WHERE r.service_type = p_service_type
    AND r.verification_status = 'pending'
    AND public.can_admin_service_scope(r.service_type, r.country_code, r.city);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'registration_id', id,
        'country_code', country_code,
        'city', city,
        'normalized_city', public.berries_normalize_scope_city(city),
        'created_at', created_at
      )
      ORDER BY created_at DESC
    ),
    '[]'::JSONB
  )
  INTO v_scoped_samples
  FROM (
    SELECT id, country_code, city, created_at
    FROM public.berries_provider_registrations r
    WHERE r.service_type = p_service_type
      AND r.verification_status = 'pending'
      AND public.can_admin_service_scope(r.service_type, r.country_code, r.city)
    ORDER BY r.created_at DESC
    LIMIT 5
  ) scoped_rows;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'registration_id', id,
        'country_code', country_code,
        'city', city,
        'normalized_city', public.berries_normalize_scope_city(city),
        'created_at', created_at
      )
      ORDER BY created_at DESC
    ),
    '[]'::JSONB
  )
  INTO v_outside_scope_samples
  FROM (
    SELECT id, country_code, city, created_at
    FROM public.berries_provider_registrations r
    WHERE r.service_type = p_service_type
      AND r.verification_status = 'pending'
      AND NOT public.can_admin_service_scope(r.service_type, r.country_code, r.city)
    ORDER BY r.created_at DESC
    LIMIT 5
  ) outside_rows;

  RETURN jsonb_build_object(
    'auth_user_id', v_user_id,
    'has_admin_access', true,
    'admin_rows', v_admin_rows,
    'total_pending_service_count', v_total_pending,
    'scoped_pending_count', v_scoped_pending,
    'scoped_samples', v_scoped_samples,
    'outside_scope_samples', v_outside_scope_samples
  );
END;
$$;

REVOKE ALL ON FUNCTION public.berries_provider_application_visibility_report(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.berries_provider_application_visibility_report(TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
