-- Keep ride live-location coordinate aliases synchronized.
-- Some ride screens write latitude/longitude while the transport_live_locations
-- table also requires lat/lng. This trigger prevents null-coordinate crashes.

CREATE TABLE IF NOT EXISTS public.transport_live_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID,
  driver_id UUID,
  request_id UUID,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  heading DOUBLE PRECISION DEFAULT 0,
  speed DOUBLE PRECISION DEFAULT 0,
  accuracy DOUBLE PRECISION,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.transport_live_locations
  ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS heading DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS speed DOUBLE PRECISION DEFAULT 0,
  ADD COLUMN IF NOT EXISTS accuracy DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE OR REPLACE FUNCTION public.transport_live_locations_sync_coordinates()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.lat = COALESCE(NEW.lat, NEW.latitude);
  NEW.lng = COALESCE(NEW.lng, NEW.longitude);
  NEW.latitude = COALESCE(NEW.latitude, NEW.lat);
  NEW.longitude = COALESCE(NEW.longitude, NEW.lng);
  NEW.updated_at = COALESCE(NEW.updated_at, NOW());

  IF NEW.lat IS NULL OR NEW.lng IS NULL THEN
    RAISE EXCEPTION 'transport_live_locations requires a valid latitude and longitude';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_transport_live_locations_sync_coordinates
  ON public.transport_live_locations;

CREATE TRIGGER trg_transport_live_locations_sync_coordinates
  BEFORE INSERT OR UPDATE ON public.transport_live_locations
  FOR EACH ROW
  EXECUTE FUNCTION public.transport_live_locations_sync_coordinates();

UPDATE public.transport_live_locations
SET
  lat = COALESCE(lat, latitude),
  lng = COALESCE(lng, longitude),
  latitude = COALESCE(latitude, lat),
  longitude = COALESCE(longitude, lng),
  updated_at = COALESCE(updated_at, NOW())
WHERE
  lat IS NULL
  OR lng IS NULL
  OR latitude IS NULL
  OR longitude IS NULL
  OR updated_at IS NULL;

WITH ranked_locations AS (
  SELECT
    ctid,
    ROW_NUMBER() OVER (
      PARTITION BY provider_id, request_id
      ORDER BY updated_at DESC NULLS LAST, id DESC
    ) AS row_number
  FROM public.transport_live_locations
  WHERE provider_id IS NOT NULL
    AND request_id IS NOT NULL
)
DELETE FROM public.transport_live_locations live_location
USING ranked_locations ranked
WHERE live_location.ctid = ranked.ctid
  AND ranked.row_number > 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'transport_live_locations_provider_request_key'
      AND conrelid = 'public.transport_live_locations'::regclass
  ) THEN
    ALTER TABLE public.transport_live_locations
      ADD CONSTRAINT transport_live_locations_provider_request_key
      UNIQUE (provider_id, request_id);
  END IF;
END;
$$;
