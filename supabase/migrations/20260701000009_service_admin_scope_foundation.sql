-- Migration: Service administration scope foundation
-- Purpose:
--   Platform admins can see everything.
--   Country admins manage one service in one country.
--   City admins manage one service in one city.
--   Providers are approved for one service/location and only receive jobs for that scope.

-- Admin assignments ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.berries_service_admins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  service_type TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('platform_admin', 'country_admin', 'city_admin', 'service_admin')),
  country_code TEXT,
  city TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'suspended', 'revoked')),
  commission_percent DECIMAL(5,2),
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.berries_service_admins
  ADD COLUMN IF NOT EXISTS application_id UUID,
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS commission_percent DECIMAL(5,2),
  ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE public.berries_service_admins
  DROP CONSTRAINT IF EXISTS berries_service_admins_user_id_service_type_key;

DROP INDEX IF EXISTS berries_service_admins_user_id_service_type_key;
DROP INDEX IF EXISTS uq_berries_service_admins_user_service;

CREATE UNIQUE INDEX IF NOT EXISTS uq_service_admin_assignment
  ON public.berries_service_admins (
    user_id,
    service_type,
    role,
    COALESCE(country_code, ''),
    COALESCE(city, '')
  );

CREATE INDEX IF NOT EXISTS idx_service_admin_scope
  ON public.berries_service_admins(service_type, country_code, city, role, status);

-- Admin applications --------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.berries_admin_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id UUID,
  full_name TEXT,
  display_name TEXT,
  service_type TEXT,
  requested_role TEXT DEFAULT 'city_admin',
  country_code TEXT,
  city TEXT,
  status TEXT DEFAULT 'pending',
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.berries_admin_applications
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS provider_id UUID,
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS display_name TEXT,
  ADD COLUMN IF NOT EXISTS service_type TEXT,
  ADD COLUMN IF NOT EXISTS requested_role TEXT DEFAULT 'city_admin',
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_admin_applications_scope
  ON public.berries_admin_applications(service_type, country_code, city, status);

-- Provider scope ------------------------------------------------------------
ALTER TABLE public.berries_provider_registrations
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS country TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejected_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS admin_note TEXT;

ALTER TABLE public.berries_provider_registrations
  DROP CONSTRAINT IF EXISTS berries_provider_registrations_service_type_check;

ALTER TABLE public.berries_provider_registrations
  ADD CONSTRAINT berries_provider_registrations_service_type_check
  CHECK (
    service_type IN (
      'ambulance', 'babysitting', 'bus', 'cleaning', 'delivery',
      'education', 'electrician', 'gardening', 'logistics',
      'mechanic', 'motorcycle', 'nursing', 'plumbing',
      'private-teacher', 'ride', 'towing', 'truck'
    )
  );

CREATE INDEX IF NOT EXISTS idx_provider_reg_scope
  ON public.berries_provider_registrations(service_type, country_code, city, verification_status);

ALTER TABLE public.berries_provider_jobs
  ADD COLUMN IF NOT EXISTS service_type TEXT,
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT;

CREATE INDEX IF NOT EXISTS idx_provider_jobs_scope
  ON public.berries_provider_jobs(service_type, country_code, city, status);

ALTER TABLE public.berries_global_live_monitor
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT;

ALTER TABLE public.berries_global_live_monitor
  DROP CONSTRAINT IF EXISTS berries_global_live_monitor_service_type_check;

ALTER TABLE public.berries_global_live_monitor
  ADD CONSTRAINT berries_global_live_monitor_service_type_check
  CHECK (
    service_type IN (
      'ambulance', 'babysitting', 'bus', 'cleaning', 'delivery',
      'education', 'electrician', 'gardening', 'logistics',
      'mechanic', 'motorcycle', 'nursing', 'plumbing',
      'private-teacher', 'ride', 'towing', 'truck'
    )
  );

CREATE INDEX IF NOT EXISTS idx_global_monitor_scope
  ON public.berries_global_live_monitor(service_type, country_code, city, is_online);

-- Keep jobs and live monitor aligned with provider registration scope.
CREATE OR REPLACE FUNCTION public.sync_provider_job_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$BEGIN
  SELECT r.service_type, r.country_code, r.city
  INTO NEW.service_type, NEW.country_code, NEW.city
  FROM public.berries_provider_registrations r
  WHERE r.id = NEW.registration_id;
  RETURN NEW;
END;$$;

DROP TRIGGER IF EXISTS trg_provider_jobs_scope ON public.berries_provider_jobs;
CREATE TRIGGER trg_provider_jobs_scope
  BEFORE INSERT OR UPDATE OF registration_id
  ON public.berries_provider_jobs
  FOR EACH ROW EXECUTE FUNCTION public.sync_provider_job_scope();

CREATE OR REPLACE FUNCTION public.sync_global_monitor_scope()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$BEGIN
  SELECT r.country_code, r.city
  INTO NEW.country_code, NEW.city
  FROM public.berries_provider_registrations r
  WHERE r.id = NEW.provider_id;
  RETURN NEW;
END;$$;

DROP TRIGGER IF EXISTS trg_global_monitor_scope ON public.berries_global_live_monitor;
CREATE TRIGGER trg_global_monitor_scope
  BEFORE INSERT OR UPDATE OF provider_id
  ON public.berries_global_live_monitor
  FOR EACH ROW EXECUTE FUNCTION public.sync_global_monitor_scope();

-- Scope helpers -------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.transport_admins ta
    WHERE ta.user_id = auth.uid()
      AND ta.is_active = true
      AND ta.role IN ('owner', 'admin', 'manager')
  )
  OR EXISTS (
    SELECT 1
    FROM public.berries_service_admins ba
    WHERE ba.user_id = auth.uid()
      AND ba.status = 'active'
      AND ba.role = 'platform_admin'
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
          AND LOWER(COALESCE(ba.city, '')) = LOWER(COALESCE(p_city, ''))
        )
      )
  );
$$;

-- RLS extensions ------------------------------------------------------------
ALTER TABLE public.berries_service_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.berries_admin_applications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Platform admins manage service admins" ON public.berries_service_admins;
CREATE POLICY "Platform admins manage service admins"
  ON public.berries_service_admins
  FOR ALL
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "Assigned admins view themselves" ON public.berries_service_admins;
CREATE POLICY "Assigned admins view themselves"
  ON public.berries_service_admins
  FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Applicants can create admin applications" ON public.berries_admin_applications;
CREATE POLICY "Applicants can create admin applications"
  ON public.berries_admin_applications
  FOR INSERT
  WITH CHECK (auth.uid() = user_id OR auth.uid() = provider_id);

DROP POLICY IF EXISTS "Applicants can view own admin applications" ON public.berries_admin_applications;
CREATE POLICY "Applicants can view own admin applications"
  ON public.berries_admin_applications
  FOR SELECT
  USING (auth.uid() = user_id OR auth.uid() = provider_id);

DROP POLICY IF EXISTS "Scoped admins view admin applications" ON public.berries_admin_applications;
CREATE POLICY "Scoped admins view admin applications"
  ON public.berries_admin_applications
  FOR SELECT
  USING (public.can_admin_service_scope(service_type, country_code, city));

DROP POLICY IF EXISTS "Platform admins manage admin applications" ON public.berries_admin_applications;
CREATE POLICY "Platform admins manage admin applications"
  ON public.berries_admin_applications
  FOR ALL
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "Scoped admins can view provider registrations" ON public.berries_provider_registrations;
CREATE POLICY "Scoped admins can view provider registrations"
  ON public.berries_provider_registrations
  FOR SELECT
  USING (public.can_admin_service_scope(service_type, country_code, city));

DROP POLICY IF EXISTS "Scoped admins can update provider registrations" ON public.berries_provider_registrations;
CREATE POLICY "Scoped admins can update provider registrations"
  ON public.berries_provider_registrations
  FOR UPDATE
  USING (public.can_admin_service_scope(service_type, country_code, city))
  WITH CHECK (public.can_admin_service_scope(service_type, country_code, city));

DROP POLICY IF EXISTS "Scoped admins can view provider jobs" ON public.berries_provider_jobs;
CREATE POLICY "Scoped admins can view provider jobs"
  ON public.berries_provider_jobs
  FOR SELECT
  USING (public.can_admin_service_scope(service_type, country_code, city));

DROP POLICY IF EXISTS "Scoped admins can view live monitor" ON public.berries_global_live_monitor;
CREATE POLICY "Scoped admins can view live monitor"
  ON public.berries_global_live_monitor
  FOR SELECT
  USING (public.can_admin_service_scope(service_type, country_code, city));
