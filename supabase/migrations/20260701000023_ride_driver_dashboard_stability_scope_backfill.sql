-- Defensive cleanup for Berries Ride driver dashboards.
-- Older ride provider profiles can predate city/country scoped ride requests.
-- Backfill city from service_area so drivers can receive city-scoped requests.

DO $$
BEGIN
  IF to_regclass('public.transport_provider_profiles') IS NOT NULL THEN
    ALTER TABLE public.transport_provider_profiles
      ADD COLUMN IF NOT EXISTS country_code TEXT,
      ADD COLUMN IF NOT EXISTS city TEXT,
      ADD COLUMN IF NOT EXISTS is_accepting_rides BOOLEAN DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS current_lat DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS current_lng DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS current_heading DOUBLE PRECISION DEFAULT 0;

    UPDATE public.transport_provider_profiles
    SET city = NULLIF(BTRIM(service_area), '')
    WHERE NULLIF(BTRIM(COALESCE(city, '')), '') IS NULL
      AND NULLIF(BTRIM(COALESCE(service_area, '')), '') IS NOT NULL
      AND COALESCE(provider_type, '') IN ('ride', 'ride_driver', 'transport');

    UPDATE public.transport_provider_profiles
    SET is_accepting_rides = COALESCE(is_available, is_accepting_rides, FALSE)
    WHERE COALESCE(provider_type, '') IN ('ride', 'ride_driver', 'transport');

    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_transport_provider_profiles_ride_available_scope
      ON public.transport_provider_profiles(country_code, city, is_available, verification_status)
      WHERE COALESCE(provider_type, '''') IN (''ride'', ''ride_driver'', ''transport'')';
  END IF;

  IF to_regclass('public.transport_vehicles') IS NOT NULL THEN
    ALTER TABLE public.transport_vehicles
      ADD COLUMN IF NOT EXISTS vehicle_verification_status TEXT,
      ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT FALSE;

    UPDATE public.transport_vehicles
    SET is_active = TRUE
    WHERE COALESCE(is_active, FALSE) = FALSE
      AND LOWER(COALESCE(vehicle_verification_status, '')) = 'approved';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.berries_get_available_ride_drivers(
  p_pickup_lat DOUBLE PRECISION DEFAULT NULL,
  p_pickup_lng DOUBLE PRECISION DEFAULT NULL,
  p_country_code TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL,
  p_limit INTEGER DEFAULT 80
)
RETURNS TABLE (
  provider_id UUID,
  full_name TEXT,
  display_name TEXT,
  service_area TEXT,
  city TEXT,
  country_code TEXT,
  provider_type TEXT,
  is_available BOOLEAN,
  is_accepting_rides BOOLEAN,
  current_lat DOUBLE PRECISION,
  current_lng DOUBLE PRECISION,
  current_heading DOUBLE PRECISION,
  provider_updated_at TIMESTAMPTZ,
  vehicle_id UUID,
  vehicle_type TEXT,
  make TEXT,
  model TEXT,
  color TEXT,
  plate_number TEXT,
  vehicle_is_active BOOLEAN,
  vehicle_verification_status TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  heading DOUBLE PRECISION,
  location_updated_at TIMESTAMPTZ,
  distance_km DOUBLE PRECISION
)
LANGUAGE SQL
SECURITY DEFINER
SET search_path = public
AS $$
  WITH latest_locations AS (
    SELECT DISTINCT ON (provider_id)
      provider_id,
      COALESCE(latitude, lat) AS latitude,
      COALESCE(longitude, lng) AS longitude,
      heading,
      updated_at
    FROM public.transport_live_locations
    WHERE provider_id IS NOT NULL
      AND COALESCE(latitude, lat) IS NOT NULL
      AND COALESCE(longitude, lng) IS NOT NULL
    ORDER BY provider_id, updated_at DESC NULLS LAST
  ),
  available_vehicles AS (
    SELECT DISTINCT ON (provider_id)
      id,
      provider_id,
      vehicle_type,
      make,
      model,
      color,
      plate_number,
      is_active,
      vehicle_verification_status
    FROM public.transport_vehicles
    WHERE provider_id IS NOT NULL
      AND (
        COALESCE(is_active, FALSE) = TRUE
        OR LOWER(COALESCE(vehicle_verification_status, '')) = 'approved'
      )
    ORDER BY
      provider_id,
      CASE WHEN COALESCE(is_active, FALSE) = TRUE THEN 0 ELSE 1 END,
      CASE WHEN LOWER(COALESCE(vehicle_verification_status, '')) = 'approved' THEN 0 ELSE 1 END,
      created_at DESC NULLS LAST,
      id DESC
  ),
  driver_rows AS (
    SELECT
      p.id AS provider_id,
      p.full_name,
      p.display_name,
      p.service_area,
      p.city,
      p.country_code,
      p.provider_type,
      p.is_available,
      p.is_accepting_rides,
      p.current_lat,
      p.current_lng,
      p.current_heading,
      p.updated_at AS provider_updated_at,
      v.id AS vehicle_id,
      v.vehicle_type,
      v.make,
      v.model,
      v.color,
      v.plate_number,
      v.is_active AS vehicle_is_active,
      v.vehicle_verification_status,
      COALESCE(
        CASE WHEN l.updated_at >= NOW() - INTERVAL '5 minutes' THEN l.latitude END,
        CASE WHEN p.updated_at >= NOW() - INTERVAL '30 minutes' THEN p.current_lat END
      ) AS latitude,
      COALESCE(
        CASE WHEN l.updated_at >= NOW() - INTERVAL '5 minutes' THEN l.longitude END,
        CASE WHEN p.updated_at >= NOW() - INTERVAL '30 minutes' THEN p.current_lng END
      ) AS longitude,
      COALESCE(l.heading, p.current_heading, 0) AS heading,
      COALESCE(l.updated_at, p.updated_at) AS location_updated_at
    FROM public.transport_provider_profiles p
    JOIN available_vehicles v ON v.provider_id = p.id
    LEFT JOIN latest_locations l ON l.provider_id = p.id
    WHERE COALESCE(p.provider_type, 'ride_driver') IN ('ride', 'ride_driver', 'transport')
      AND p.verification_status = 'approved'
      AND COALESCE(p.can_receive_jobs, FALSE) = TRUE
      AND COALESCE(p.is_available, FALSE) = TRUE
      AND COALESCE(p.is_accepting_rides, TRUE) = TRUE
  ),
  distance_rows AS (
    SELECT
      d.*,
      CASE
        WHEN p_pickup_lat IS NULL OR p_pickup_lng IS NULL THEN NULL
        ELSE
          6371 * 2 * ASIN(
            SQRT(
              POWER(SIN(RADIANS((d.latitude - p_pickup_lat) / 2)), 2) +
              COS(RADIANS(p_pickup_lat)) *
              COS(RADIANS(d.latitude)) *
              POWER(SIN(RADIANS((d.longitude - p_pickup_lng) / 2)), 2)
            )
          )
      END AS distance_km
    FROM driver_rows d
    WHERE d.latitude IS NOT NULL
      AND d.longitude IS NOT NULL
      AND ABS(d.latitude) <= 90
      AND ABS(d.longitude) <= 180
  )
  SELECT
    d.provider_id,
    d.full_name,
    d.display_name,
    d.service_area,
    d.city,
    d.country_code,
    d.provider_type,
    d.is_available,
    d.is_accepting_rides,
    d.current_lat,
    d.current_lng,
    d.current_heading,
    d.provider_updated_at,
    d.vehicle_id,
    d.vehicle_type,
    d.make,
    d.model,
    d.color,
    d.plate_number,
    d.vehicle_is_active,
    d.vehicle_verification_status,
    d.latitude,
    d.longitude,
    d.heading,
    d.location_updated_at,
    d.distance_km
  FROM distance_rows d
  WHERE d.distance_km IS NULL OR d.distance_km <= 100
  ORDER BY d.distance_km NULLS LAST, d.location_updated_at DESC NULLS LAST
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 80), 200));
$$;

GRANT EXECUTE ON FUNCTION public.berries_get_available_ride_drivers(
  DOUBLE PRECISION,
  DOUBLE PRECISION,
  TEXT,
  TEXT,
  INTEGER
) TO authenticated;

NOTIFY pgrst, 'reload schema';
