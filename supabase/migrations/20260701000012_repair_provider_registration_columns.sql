-- Repair existing provider registration tables that were created before the
-- generic provider registration migration had all current app columns.
-- CREATE TABLE IF NOT EXISTS does not add missing columns to an existing table,
-- so provider registration inserts can fail with PostgREST schema-cache errors.

ALTER TABLE public.berries_provider_registrations
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS service_area TEXT,
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS years_experience TEXT,
  ADD COLUMN IF NOT EXISTS certifications TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS availability TEXT[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS hourly_rate NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS location_lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS service_radius_km INTEGER DEFAULT 25,
  ADD COLUMN IF NOT EXISTS verification_status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS is_available BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_online BOOLEAN DEFAULT false,
  ADD COLUMN IF NOT EXISTS rating NUMERIC(3,2) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_jobs INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_reviews INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS country TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rejected_by UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS rejected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS admin_note TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

UPDATE public.berries_provider_registrations
SET
  service_radius_km = COALESCE(service_radius_km, 25),
  verification_status = COALESCE(verification_status, 'pending'),
  certifications = COALESCE(certifications, '{}'),
  availability = COALESCE(availability, '{}'),
  is_available = COALESCE(is_available, false),
  is_online = COALESCE(is_online, false),
  rating = COALESCE(rating, 0),
  total_jobs = COALESCE(total_jobs, 0),
  total_reviews = COALESCE(total_reviews, 0),
  created_at = COALESCE(created_at, NOW()),
  updated_at = COALESCE(updated_at, NOW());

CREATE INDEX IF NOT EXISTS idx_berries_provider_reg_user
  ON public.berries_provider_registrations(user_id);

CREATE INDEX IF NOT EXISTS idx_berries_provider_reg_service
  ON public.berries_provider_registrations(service_type);

CREATE INDEX IF NOT EXISTS idx_provider_reg_scope
  ON public.berries_provider_registrations(service_type, country_code, city, verification_status);

NOTIFY pgrst, 'reload schema';
