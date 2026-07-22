-- Berries Ride customer requests need city/country scope so ride requests can
-- be matched to the correct city drivers and administrations.

ALTER TABLE public.berries_ride_requests
  ADD COLUMN IF NOT EXISTS country_code TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT;

CREATE INDEX IF NOT EXISTS idx_berries_ride_requests_scope_status_created
  ON public.berries_ride_requests(country_code, city, status, created_at DESC);

NOTIFY pgrst, 'reload schema';
