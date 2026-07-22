-- Keep ride provider profiles aligned with city/country scoped service administration.
-- The table exists in the deployed app schema, but some local migration chains do not
-- create it, so this migration is intentionally defensive.

DO $$
BEGIN
  IF to_regclass('public.transport_provider_profiles') IS NOT NULL THEN
    ALTER TABLE public.transport_provider_profiles
      ADD COLUMN IF NOT EXISTS country_code TEXT,
      ADD COLUMN IF NOT EXISTS city TEXT;

    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_transport_provider_profiles_scope
      ON public.transport_provider_profiles(provider_type, country_code, city, verification_status)';
  END IF;
END $$;
