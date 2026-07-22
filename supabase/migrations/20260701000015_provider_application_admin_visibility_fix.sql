-- Repair provider application visibility for scoped city/country service admins.
-- This is separate from migration 14 because migration 14 may already be applied.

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

CREATE OR REPLACE FUNCTION public.berries_notify_admins_provider_application()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  admin_row RECORD;
  v_service TEXT := COALESCE(NEW.service_type, 'service');
BEGIN
  IF COALESCE(NEW.verification_status, '') <> 'pending' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF COALESCE(OLD.verification_status, '') = COALESCE(NEW.verification_status, '')
      AND COALESCE(OLD.service_type, '') = COALESCE(NEW.service_type, '')
      AND COALESCE(OLD.country_code, '') = COALESCE(NEW.country_code, '')
      AND COALESCE(OLD.city, '') = COALESCE(NEW.city, '')
    THEN
      RETURN NEW;
    END IF;
  END IF;

  FOR admin_row IN
    SELECT ba.user_id
    FROM public.berries_service_admins ba
    WHERE ba.status = 'active'
      AND ba.user_id IS NOT NULL
      AND (ba.service_type = v_service OR ba.service_type IN ('all', 'platform'))
      AND (
        ba.role IN ('platform_admin', 'service_admin')
        OR (
          ba.role = 'country_admin'
          AND LOWER(COALESCE(ba.country_code, '')) = LOWER(COALESCE(NEW.country_code, ''))
        )
        OR (
          ba.role = 'city_admin'
          AND LOWER(COALESCE(ba.country_code, '')) = LOWER(COALESCE(NEW.country_code, ''))
          AND public.berries_normalize_scope_city(ba.city) = public.berries_normalize_scope_city(NEW.city)
        )
      )
    UNION
    SELECT ta.user_id
    FROM public.transport_admins ta
    WHERE ta.is_active = true
      AND ta.role IN ('owner', 'admin', 'manager')
      AND ta.user_id IS NOT NULL
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM public.berries_global_notifications n
      WHERE n.target_user_id = admin_row.user_id
        AND n.notification_type = 'provider_application_pending'
        AND n.metadata ->> 'registration_id' = NEW.id::TEXT
        AND n.status = 'sent'
    ) THEN
      PERFORM public.berries_create_user_notification(
        admin_row.user_id,
        'New ' || v_service || ' provider application',
        COALESCE(NEW.full_name, 'A provider') || ' applied to provide ' || v_service || ' in ' || COALESCE(NULLIF(NEW.city, ''), 'your city') || '.',
        'provider_application_pending',
        v_service,
        NEW.country_code,
        NEW.city,
        'important',
        jsonb_build_object(
          'registration_id', NEW.id,
          'service_type', v_service,
          'country_code', NEW.country_code,
          'city', NEW.city,
          'verification_status', NEW.verification_status
        )
      );
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_notify_admins_provider_application() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_berries_notify_admins_provider_application ON public.berries_provider_registrations;
CREATE TRIGGER trg_berries_notify_admins_provider_application
  AFTER INSERT OR UPDATE OF verification_status, service_type, country_code, city
  ON public.berries_provider_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_notify_admins_provider_application();

NOTIFY pgrst, 'reload schema';
