-- Migration: Country city registry for scoped administrations
-- Platform administration uses this table to list valid cities after a
-- country is selected when creating city-level service admins.

CREATE TABLE IF NOT EXISTS public.berries_countries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  country_name TEXT NOT NULL,
  country_code TEXT NOT NULL,
  currency_code TEXT DEFAULT 'USD',
  currency_symbol TEXT DEFAULT '$',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.berries_countries
  ADD COLUMN IF NOT EXISTS country_name TEXT,
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS currency_code TEXT DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS currency_symbol TEXT DEFAULT '$',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.berries_countries
  ALTER COLUMN currency_code SET DEFAULT 'USD',
  ALTER COLUMN currency_symbol SET DEFAULT '$',
  ALTER COLUMN status SET DEFAULT 'active',
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN updated_at SET DEFAULT NOW();

UPDATE public.berries_countries
SET
  currency_code = COALESCE(NULLIF(TRIM(currency_code), ''), 'USD'),
  currency_symbol = COALESCE(NULLIF(TRIM(currency_symbol), ''), '$'),
  status = COALESCE(NULLIF(TRIM(status), ''), 'active'),
  updated_at = NOW()
WHERE currency_code IS NULL
  OR TRIM(currency_code) = ''
  OR currency_symbol IS NULL
  OR TRIM(currency_symbol) = ''
  OR status IS NULL
  OR TRIM(status) = '';

ALTER TABLE public.berries_countries
  ALTER COLUMN currency_code SET NOT NULL,
  ALTER COLUMN currency_symbol SET NOT NULL,
  ALTER COLUMN status SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_berries_countries_country_code_unique
  ON public.berries_countries(country_code);

ALTER TABLE public.berries_countries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view berries countries" ON public.berries_countries;
CREATE POLICY "Authenticated users can view berries countries"
  ON public.berries_countries
  FOR SELECT
  USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Platform admins manage berries countries" ON public.berries_countries;
CREATE POLICY "Platform admins manage berries countries"
  ON public.berries_countries
  FOR ALL
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

CREATE TABLE IF NOT EXISTS public.berries_country_cities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  country_code TEXT NOT NULL,
  city_name TEXT NOT NULL,
  state_name TEXT,
  source TEXT DEFAULT 'app_activity',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  last_seen_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(country_code, city_name)
);

ALTER TABLE public.berries_country_cities
  ADD COLUMN IF NOT EXISTS state_name TEXT,
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'app_activity',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

UPDATE public.berries_country_cities
SET
  status = COALESCE(status, 'active'),
  source = COALESCE(source, 'app_activity'),
  last_seen_at = COALESCE(last_seen_at, NOW());

CREATE INDEX IF NOT EXISTS idx_berries_country_cities_country
  ON public.berries_country_cities(country_code, status, city_name);

ALTER TABLE public.berries_country_cities ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can view country cities" ON public.berries_country_cities;
CREATE POLICY "Authenticated users can view country cities"
  ON public.berries_country_cities
  FOR SELECT
  USING (auth.role() = 'authenticated');

DROP POLICY IF EXISTS "Platform admins manage country cities" ON public.berries_country_cities;
CREATE POLICY "Platform admins manage country cities"
  ON public.berries_country_cities
  FOR ALL
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

CREATE OR REPLACE FUNCTION public.berries_register_country_city(
  p_country_code TEXT,
  p_city_name TEXT,
  p_source TEXT DEFAULT 'app_activity',
  p_country_name TEXT DEFAULT NULL,
  p_state_name TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_country_code TEXT := UPPER(TRIM(COALESCE(p_country_code, '')));
  v_city_name TEXT := TRIM(COALESCE(p_city_name, ''));
  v_country_name TEXT := NULLIF(TRIM(COALESCE(p_country_name, '')), '');
  v_state_name TEXT := NULLIF(TRIM(COALESCE(p_state_name, '')), '');
  v_source TEXT := COALESCE(NULLIF(TRIM(p_source), ''), 'app_activity');
BEGIN
  IF v_country_code = '' OR v_city_name = '' THEN
    RETURN;
  END IF;

  INSERT INTO public.berries_countries (country_code, country_name, currency_code, currency_symbol, status)
  VALUES (v_country_code, COALESCE(v_country_name, v_country_code), 'USD', '$', 'active')
  ON CONFLICT (country_code) DO UPDATE
  SET
    country_name = COALESCE(NULLIF(EXCLUDED.country_name, EXCLUDED.country_code), public.berries_countries.country_name, EXCLUDED.country_name),
    currency_code = COALESCE(NULLIF(public.berries_countries.currency_code, ''), 'USD'),
    currency_symbol = COALESCE(NULLIF(public.berries_countries.currency_symbol, ''), '$'),
    status = 'active',
    updated_at = NOW();

  INSERT INTO public.berries_country_cities (country_code, city_name, state_name, source, status, last_seen_at)
  VALUES (v_country_code, v_city_name, v_state_name, v_source, 'active', NOW())
  ON CONFLICT (country_code, city_name) DO UPDATE
  SET
    state_name = COALESCE(EXCLUDED.state_name, public.berries_country_cities.state_name),
    source = EXCLUDED.source,
    status = 'active',
    last_seen_at = NOW(),
    updated_at = NOW();
END;
$$;

REVOKE ALL ON FUNCTION public.berries_register_country_city(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.berries_import_country_cities(
  p_country_code TEXT,
  p_country_name TEXT,
  p_city_names TEXT[],
  p_source TEXT DEFAULT 'geodata_import'
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  city_item TEXT;
  imported_count INTEGER := 0;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can import country cities.';
  END IF;

  IF p_city_names IS NULL THEN
    RETURN 0;
  END IF;

  FOREACH city_item IN ARRAY p_city_names
  LOOP
    IF TRIM(COALESCE(city_item, '')) <> '' THEN
      PERFORM public.berries_register_country_city(p_country_code, city_item, p_source, p_country_name);
      imported_count := imported_count + 1;
    END IF;
  END LOOP;

  RETURN imported_count;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_import_country_cities(TEXT, TEXT, TEXT[], TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.berries_import_country_cities(TEXT, TEXT, TEXT[], TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.berries_search_users_for_admin(p_search TEXT)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  full_name TEXT,
  display_name TEXT,
  username TEXT,
  email TEXT,
  phone TEXT,
  avatar_url TEXT,
  source TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_search TEXT := TRIM(COALESCE(p_search, ''));
  v_pattern TEXT;
  v_digits TEXT;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Only platform admins can search Berries users.';
  END IF;

  IF v_search = '' THEN
    RETURN;
  END IF;

  v_pattern := '%' || v_search || '%';
  v_digits := REGEXP_REPLACE(v_search, '[^0-9]', '', 'g');

  IF to_regclass('public.profiles') IS NOT NULL THEN
    RETURN QUERY
    WITH profile_matches AS (
      SELECT
        p.id AS result_id,
        COALESCE(
          CASE
            WHEN (to_jsonb(p)->>'user_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN (to_jsonb(p)->>'user_id')::UUID
            ELSE NULL
          END,
          p.id
        ) AS result_user_id,
        NULLIF(to_jsonb(p)->>'full_name', '') AS result_full_name,
        COALESCE(NULLIF(to_jsonb(p)->>'display_name', ''), NULLIF(to_jsonb(p)->>'full_name', '')) AS result_display_name,
        NULLIF(to_jsonb(p)->>'username', '') AS result_username,
        NULLIF(to_jsonb(p)->>'email', '') AS result_email,
        NULLIF(to_jsonb(p)->>'phone', '') AS result_phone,
        COALESCE(
          NULLIF(to_jsonb(p)->>'avatar_url', ''),
          NULLIF(to_jsonb(p)->>'profile_image_url', ''),
          NULLIF(to_jsonb(p)->>'photo_url', '')
        ) AS result_avatar_url,
        'profile'::TEXT AS result_source,
        CASE
          WHEN LOWER(COALESCE(to_jsonb(p)->>'email', '')) = LOWER(v_search) THEN 0
          WHEN COALESCE(to_jsonb(p)->>'phone', '') = v_search THEN 0
          WHEN p.id::TEXT = v_search OR COALESCE(to_jsonb(p)->>'user_id', '') = v_search THEN 0
          ELSE 2
        END AS result_priority
      FROM public.profiles p
      WHERE
        p.id::TEXT = v_search
        OR COALESCE(to_jsonb(p)->>'user_id', '') = v_search
        OR COALESCE(to_jsonb(p)->>'email', '') ILIKE v_pattern
        OR COALESCE(to_jsonb(p)->>'phone', '') ILIKE v_pattern
        OR COALESCE(to_jsonb(p)->>'full_name', '') ILIKE v_pattern
        OR COALESCE(to_jsonb(p)->>'display_name', '') ILIKE v_pattern
        OR COALESCE(to_jsonb(p)->>'username', '') ILIKE v_pattern
        OR (
          v_digits <> ''
          AND REGEXP_REPLACE(COALESCE(to_jsonb(p)->>'phone', ''), '[^0-9]', '', 'g') LIKE '%' || v_digits || '%'
        )
    ),
    auth_matches AS (
      SELECT
        au.id AS result_id,
        au.id AS result_user_id,
        COALESCE(
          NULLIF(to_jsonb(p)->>'full_name', ''),
          NULLIF(au.raw_user_meta_data->>'full_name', ''),
          NULLIF(au.raw_user_meta_data->>'name', '')
        ) AS result_full_name,
        COALESCE(
          NULLIF(to_jsonb(p)->>'display_name', ''),
          NULLIF(to_jsonb(p)->>'full_name', ''),
          NULLIF(au.raw_user_meta_data->>'display_name', ''),
          NULLIF(au.raw_user_meta_data->>'full_name', ''),
          NULLIF(au.raw_user_meta_data->>'name', '')
        ) AS result_display_name,
        COALESCE(NULLIF(to_jsonb(p)->>'username', ''), NULLIF(au.raw_user_meta_data->>'username', '')) AS result_username,
        COALESCE(NULLIF(to_jsonb(p)->>'email', ''), au.email) AS result_email,
        COALESCE(NULLIF(to_jsonb(p)->>'phone', ''), au.phone) AS result_phone,
        COALESCE(
          NULLIF(to_jsonb(p)->>'avatar_url', ''),
          NULLIF(to_jsonb(p)->>'profile_image_url', ''),
          NULLIF(to_jsonb(p)->>'photo_url', ''),
          NULLIF(au.raw_user_meta_data->>'avatar_url', ''),
          NULLIF(au.raw_user_meta_data->>'picture', '')
        ) AS result_avatar_url,
        'auth'::TEXT AS result_source,
        CASE
          WHEN LOWER(COALESCE(au.email, '')) = LOWER(v_search) THEN 0
          WHEN COALESCE(au.phone, '') = v_search THEN 0
          WHEN au.id::TEXT = v_search THEN 0
          ELSE 1
        END AS result_priority
      FROM auth.users au
      LEFT JOIN public.profiles p ON p.id = au.id
      WHERE
        au.id::TEXT = v_search
        OR COALESCE(au.email, '') ILIKE v_pattern
        OR COALESCE(au.phone, '') ILIKE v_pattern
        OR COALESCE(to_jsonb(p)->>'email', '') ILIKE v_pattern
        OR COALESCE(to_jsonb(p)->>'phone', '') ILIKE v_pattern
        OR COALESCE(to_jsonb(p)->>'full_name', '') ILIKE v_pattern
        OR COALESCE(to_jsonb(p)->>'display_name', '') ILIKE v_pattern
        OR COALESCE(to_jsonb(p)->>'username', '') ILIKE v_pattern
        OR (
          v_digits <> ''
          AND (
            REGEXP_REPLACE(COALESCE(au.phone, ''), '[^0-9]', '', 'g') LIKE '%' || v_digits || '%'
            OR REGEXP_REPLACE(COALESCE(to_jsonb(p)->>'phone', ''), '[^0-9]', '', 'g') LIKE '%' || v_digits || '%'
          )
        )
    ),
    combined AS (
      SELECT * FROM profile_matches
      UNION ALL
      SELECT * FROM auth_matches
    ),
    picked AS (
      SELECT DISTINCT ON (combined.result_user_id)
        combined.result_id,
        combined.result_user_id,
        combined.result_full_name,
        combined.result_display_name,
        combined.result_username,
        combined.result_email,
        combined.result_phone,
        combined.result_avatar_url,
        combined.result_source,
        combined.result_priority
      FROM combined
      WHERE combined.result_user_id IS NOT NULL
      ORDER BY combined.result_user_id, combined.result_priority, combined.result_source
    )
    SELECT
      picked.result_id,
      picked.result_user_id,
      picked.result_full_name,
      picked.result_display_name,
      picked.result_username,
      picked.result_email,
      picked.result_phone,
      picked.result_avatar_url,
      picked.result_source
    FROM picked
    ORDER BY picked.result_priority, picked.result_display_name NULLS LAST, picked.result_email NULLS LAST
    LIMIT 25;
  ELSE
    RETURN QUERY
    SELECT
      au.id,
      au.id,
      COALESCE(NULLIF(au.raw_user_meta_data->>'full_name', ''), NULLIF(au.raw_user_meta_data->>'name', '')),
      COALESCE(NULLIF(au.raw_user_meta_data->>'display_name', ''), NULLIF(au.raw_user_meta_data->>'full_name', ''), NULLIF(au.raw_user_meta_data->>'name', '')),
      NULLIF(au.raw_user_meta_data->>'username', ''),
      au.email,
      au.phone,
      COALESCE(NULLIF(au.raw_user_meta_data->>'avatar_url', ''), NULLIF(au.raw_user_meta_data->>'picture', '')),
      'auth'::TEXT
    FROM auth.users au
    WHERE
      au.id::TEXT = v_search
      OR COALESCE(au.email, '') ILIKE v_pattern
      OR COALESCE(au.phone, '') ILIKE v_pattern
      OR (
        v_digits <> ''
        AND REGEXP_REPLACE(COALESCE(au.phone, ''), '[^0-9]', '', 'g') LIKE '%' || v_digits || '%'
      )
    ORDER BY au.email NULLS LAST
    LIMIT 25;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_search_users_for_admin(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.berries_search_users_for_admin(TEXT) TO authenticated;

CREATE TABLE IF NOT EXISTS public.berries_global_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  notification_type TEXT DEFAULT 'system_alert',
  target_role TEXT DEFAULT 'all',
  target_service TEXT DEFAULT 'all',
  target_country_code TEXT,
  target_city TEXT,
  target_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  priority TEXT DEFAULT 'normal' CHECK (priority IN ('normal', 'important', 'urgent')),
  status TEXT DEFAULT 'sent' CHECK (status IN ('draft', 'sent', 'archived')),
  metadata JSONB DEFAULT '{}'::JSONB,
  read_count INTEGER DEFAULT 0,
  created_by UUID REFERENCES auth.users(id),
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.berries_global_notifications
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS body TEXT,
  ADD COLUMN IF NOT EXISTS notification_type TEXT DEFAULT 'system_alert',
  ADD COLUMN IF NOT EXISTS target_role TEXT DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS target_service TEXT DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS target_country_code TEXT,
  ADD COLUMN IF NOT EXISTS target_city TEXT,
  ADD COLUMN IF NOT EXISTS target_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS priority TEXT DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'sent',
  ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::JSONB,
  ADD COLUMN IF NOT EXISTS read_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_berries_global_notifications_user
  ON public.berries_global_notifications(target_user_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_berries_global_notifications_scope
  ON public.berries_global_notifications(target_role, target_service, target_country_code, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.berries_notification_reads (
  notification_id UUID NOT NULL REFERENCES public.berries_global_notifications(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  read_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (notification_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_berries_notification_reads_user
  ON public.berries_notification_reads(user_id, read_at DESC);

ALTER TABLE public.berries_global_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_notification_reads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their Berries notifications" ON public.berries_global_notifications;
CREATE POLICY "Users can view their Berries notifications"
  ON public.berries_global_notifications
  FOR SELECT
  USING (
    auth.role() = 'authenticated'
    AND status = 'sent'
    AND target_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "Platform admins manage Berries notifications" ON public.berries_global_notifications;
CREATE POLICY "Platform admins manage Berries notifications"
  ON public.berries_global_notifications
  FOR ALL
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "Users manage own Berries notification reads" ON public.berries_notification_reads;
CREATE POLICY "Users manage own Berries notification reads"
  ON public.berries_notification_reads
  FOR ALL
  USING (auth.role() = 'authenticated' AND user_id = auth.uid())
  WITH CHECK (auth.role() = 'authenticated' AND user_id = auth.uid());

DROP POLICY IF EXISTS "Platform admins view Berries notification reads" ON public.berries_notification_reads;
CREATE POLICY "Platform admins view Berries notification reads"
  ON public.berries_notification_reads
  FOR SELECT
  USING (public.is_platform_admin());

CREATE OR REPLACE FUNCTION public.berries_create_user_notification(
  p_user_id UUID,
  p_title TEXT,
  p_body TEXT,
  p_type TEXT DEFAULT 'system_alert',
  p_service TEXT DEFAULT 'all',
  p_country_code TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_priority TEXT DEFAULT 'normal',
  p_metadata JSONB DEFAULT '{}'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_notification_id UUID;
BEGIN
  IF p_user_id IS NULL OR TRIM(COALESCE(p_title, '')) = '' OR TRIM(COALESCE(p_body, '')) = '' THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.berries_global_notifications (
    title,
    body,
    notification_type,
    target_role,
    target_service,
    target_country_code,
    target_city,
    target_user_id,
    priority,
    status,
    sent_at,
    metadata,
    read_count
  )
  VALUES (
    TRIM(p_title),
    TRIM(p_body),
    COALESCE(NULLIF(TRIM(p_type), ''), 'system_alert'),
    'user',
    COALESCE(NULLIF(TRIM(p_service), ''), 'all'),
    NULLIF(TRIM(COALESCE(p_country_code, '')), ''),
    NULLIF(TRIM(COALESCE(p_city, '')), ''),
    p_user_id,
    CASE WHEN p_priority IN ('normal', 'important', 'urgent') THEN p_priority ELSE 'normal' END,
    'sent',
    NOW(),
    COALESCE(p_metadata, '{}'::JSONB),
    0
  )
  RETURNING id INTO v_notification_id;

  RETURN v_notification_id;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_create_user_notification(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.berries_mark_notification_read(p_notification_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_notification_id IS NULL THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.berries_global_notifications n
    WHERE n.id = p_notification_id
      AND n.status = 'sent'
      AND n.target_user_id = auth.uid()
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.berries_notification_reads (notification_id, user_id, read_at)
  VALUES (p_notification_id, auth.uid(), NOW())
  ON CONFLICT (notification_id, user_id) DO UPDATE
  SET read_at = EXCLUDED.read_at;

  UPDATE public.berries_global_notifications n
  SET read_count = (
    SELECT COUNT(*)
    FROM public.berries_notification_reads r
    WHERE r.notification_id = p_notification_id
  )
  WHERE n.id = p_notification_id;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_mark_notification_read(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.berries_mark_notification_read(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.berries_notify_service_admin_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_scope TEXT;
  v_exists BOOLEAN;
BEGIN
  IF NEW.user_id IS NULL OR COALESCE(NEW.status, '') <> 'active' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF COALESCE(OLD.status, '') = COALESCE(NEW.status, '')
      AND COALESCE(OLD.role, '') = COALESCE(NEW.role, '')
      AND COALESCE(OLD.service_type, '') = COALESCE(NEW.service_type, '')
      AND COALESCE(OLD.country_code, '') = COALESCE(NEW.country_code, '')
      AND COALESCE(OLD.city, '') = COALESCE(NEW.city, '')
    THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.berries_global_notifications
    WHERE target_user_id = NEW.user_id
      AND notification_type = 'admin_assignment'
      AND metadata->>'assignment_id' = NEW.id::TEXT
  ) INTO v_exists;

  IF v_exists THEN
    RETURN NEW;
  END IF;

  v_scope := CASE
    WHEN NEW.role = 'city_admin' THEN COALESCE(NULLIF(NEW.city, ''), 'your city') || ', ' || COALESCE(NULLIF(NEW.country_code, ''), 'your country')
    WHEN NEW.role = 'country_admin' THEN COALESCE(NULLIF(NEW.country_code, ''), 'your country')
    ELSE COALESCE(NULLIF(NEW.country_code, ''), 'Berries')
  END;

  PERFORM public.berries_create_user_notification(
    NEW.user_id,
    'Berries admin access approved',
    'You are now assigned as ' || REPLACE(COALESCE(NEW.role, 'admin'), '_', ' ') || ' for ' || COALESCE(NEW.service_type, 'this service') || ' in ' || v_scope || '.',
    'admin_assignment',
    COALESCE(NEW.service_type, 'all'),
    NEW.country_code,
    NEW.city,
    'important',
    jsonb_build_object(
      'assignment_id', NEW.id,
      'application_id', NEW.application_id,
      'service_type', NEW.service_type,
      'role', NEW.role,
      'country_code', NEW.country_code,
      'city', NEW.city
    )
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_notify_service_admin_assignment() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.berries_notify_admin_application_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.user_id IS NULL OR COALESCE(NEW.status, '') = COALESCE(OLD.status, '') THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'rejected' THEN
    PERFORM public.berries_create_user_notification(
      NEW.user_id,
      'Admin application update',
      'Your application to become ' || REPLACE(COALESCE(NEW.requested_role, 'admin'), '_', ' ') || ' for ' || COALESCE(NEW.service_type, 'this service') || ' was not approved.',
      'admin_application_rejected',
      COALESCE(NEW.service_type, 'all'),
      NEW.country_code,
      NEW.city,
      'important',
      jsonb_build_object(
        'application_id', NEW.id,
        'service_type', NEW.service_type,
        'requested_role', NEW.requested_role,
        'country_code', NEW.country_code,
        'city', NEW.city,
        'status', NEW.status
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_notify_admin_application_status() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.berries_notify_provider_registration_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status TEXT := COALESCE(NEW.verification_status, '');
  v_title TEXT;
  v_body TEXT;
BEGIN
  IF NEW.user_id IS NULL OR v_status = COALESCE(OLD.verification_status, '') THEN
    RETURN NEW;
  END IF;

  IF v_status NOT IN ('approved', 'rejected', 'suspended') THEN
    RETURN NEW;
  END IF;

  IF v_status = 'approved' THEN
    v_title := 'Provider application approved';
    v_body := 'Your ' || COALESCE(NEW.service_type, 'service') || ' provider profile has been approved for ' || COALESCE(NULLIF(NEW.city, ''), 'your city') || '. You can now open your provider dashboard.';
  ELSIF v_status = 'rejected' THEN
    v_title := 'Provider application update';
    v_body := 'Your ' || COALESCE(NEW.service_type, 'service') || ' provider application was not approved.';
  ELSE
    v_title := 'Provider access suspended';
    v_body := 'Your ' || COALESCE(NEW.service_type, 'service') || ' provider access has been suspended.';
  END IF;

  PERFORM public.berries_create_user_notification(
    NEW.user_id,
    v_title,
    v_body,
    'provider_' || v_status,
    COALESCE(NEW.service_type, 'all'),
    NEW.country_code,
    NEW.city,
    CASE WHEN v_status = 'approved' THEN 'important' ELSE 'urgent' END,
    jsonb_build_object(
      'registration_id', NEW.id,
      'service_type', NEW.service_type,
      'country_code', NEW.country_code,
      'city', NEW.city,
      'verification_status', NEW.verification_status
    )
  );

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_notify_provider_registration_status() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_berries_notify_service_admin_assignment ON public.berries_service_admins;
CREATE TRIGGER trg_berries_notify_service_admin_assignment
  AFTER INSERT OR UPDATE
  ON public.berries_service_admins
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_notify_service_admin_assignment();

DROP TRIGGER IF EXISTS trg_berries_notify_admin_application_status ON public.berries_admin_applications;
CREATE TRIGGER trg_berries_notify_admin_application_status
  AFTER UPDATE
  ON public.berries_admin_applications
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_notify_admin_application_status();

DROP TRIGGER IF EXISTS trg_berries_notify_provider_registration_status ON public.berries_provider_registrations;
CREATE TRIGGER trg_berries_notify_provider_registration_status
  AFTER UPDATE
  ON public.berries_provider_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_notify_provider_registration_status();

CREATE OR REPLACE FUNCTION public.berries_collect_provider_registration_city()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.berries_register_country_city(NEW.country_code, NEW.city, 'provider_registration');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_collect_provider_registration_city() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.berries_collect_admin_application_city()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.berries_register_country_city(NEW.country_code, NEW.city, 'admin_application');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_collect_admin_application_city() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.berries_collect_service_admin_city()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.berries_register_country_city(NEW.country_code, NEW.city, 'service_admin_assignment');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.berries_collect_service_admin_city() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_berries_collect_provider_registration_city ON public.berries_provider_registrations;
CREATE TRIGGER trg_berries_collect_provider_registration_city
  AFTER INSERT OR UPDATE
  ON public.berries_provider_registrations
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_collect_provider_registration_city();

DROP TRIGGER IF EXISTS trg_berries_collect_admin_application_city ON public.berries_admin_applications;
CREATE TRIGGER trg_berries_collect_admin_application_city
  AFTER INSERT OR UPDATE
  ON public.berries_admin_applications
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_collect_admin_application_city();

DROP TRIGGER IF EXISTS trg_berries_collect_service_admin_city ON public.berries_service_admins;
CREATE TRIGGER trg_berries_collect_service_admin_city
  AFTER INSERT OR UPDATE
  ON public.berries_service_admins
  FOR EACH ROW
  EXECUTE FUNCTION public.berries_collect_service_admin_city();

INSERT INTO public.berries_countries (country_code, country_name, currency_code, currency_symbol, status)
SELECT DISTINCT code, code, 'USD', '$', 'active'
FROM (
  SELECT UPPER(TRIM(country_code)) AS code FROM public.berries_provider_registrations WHERE country_code IS NOT NULL
  UNION
  SELECT UPPER(TRIM(country_code)) AS code FROM public.berries_admin_applications WHERE country_code IS NOT NULL
  UNION
  SELECT UPPER(TRIM(country_code)) AS code FROM public.berries_service_admins WHERE country_code IS NOT NULL
) country_sources
WHERE code <> ''
ON CONFLICT (country_code) DO NOTHING;

DO $$
DECLARE
  item RECORD;
BEGIN
  FOR item IN
    SELECT country_code, city FROM public.berries_provider_registrations
    WHERE country_code IS NOT NULL
      AND city IS NOT NULL
      AND TRIM(country_code) <> ''
      AND TRIM(city) <> ''
  LOOP
    PERFORM public.berries_register_country_city(item.country_code, item.city, 'provider_registration_backfill');
  END LOOP;

  FOR item IN
    SELECT country_code, city FROM public.berries_admin_applications
    WHERE country_code IS NOT NULL
      AND city IS NOT NULL
      AND TRIM(country_code) <> ''
      AND TRIM(city) <> ''
  LOOP
    PERFORM public.berries_register_country_city(item.country_code, item.city, 'admin_application_backfill');
  END LOOP;

  FOR item IN
    SELECT country_code, city FROM public.berries_service_admins
    WHERE country_code IS NOT NULL
      AND city IS NOT NULL
      AND TRIM(country_code) <> ''
      AND TRIM(city) <> ''
  LOOP
    PERFORM public.berries_register_country_city(item.country_code, item.city, 'service_admin_backfill');
  END LOOP;
END $$;

DO $$
BEGIN
  IF to_regclass('public.profiles') IS NOT NULL THEN
    EXECUTE 'DROP POLICY IF EXISTS "Platform admins can search profiles" ON public.profiles';
    EXECUTE 'CREATE POLICY "Platform admins can search profiles"
      ON public.profiles
      FOR SELECT
      USING (public.is_platform_admin())';
  END IF;
END $$;
