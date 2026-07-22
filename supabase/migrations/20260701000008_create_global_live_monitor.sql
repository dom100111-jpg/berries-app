-- Migration: Create global live monitor table for all Berries services
-- This table aggregates live location data for all generic service providers
-- Services: ambulance, babysitting, bus, cleaning, delivery, education,
-- electrician, gardening, logistics, mechanic, motorcycle, nursing, towing, truck

CREATE TABLE IF NOT EXISTS public.berries_global_live_monitor (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id UUID NOT NULL,
  provider_name TEXT,
  service_type TEXT NOT NULL CHECK (
    service_type IN (
      'ambulance', 'babysitting', 'bus', 'cleaning', 'delivery',
      'education', 'electrician', 'gardening', 'logistics',
      'mechanic', 'motorcycle', 'nursing', 'towing', 'truck'
    )
  ),
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  heading DOUBLE PRECISION DEFAULT 0,
  speed DOUBLE PRECISION DEFAULT 0,
  altitude DOUBLE PRECISION DEFAULT 0,
  accuracy DOUBLE PRECISION DEFAULT 0,
  status TEXT DEFAULT 'active' CHECK (status IN ('active', 'idle', 'offline', 'on_job', 'en_route')),
  city TEXT,
  state TEXT,
  country TEXT DEFAULT 'TW',
  is_online BOOLEAN DEFAULT true,
  device_info JSONB DEFAULT '{}',
  last_activity_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(provider_id, service_type)
);

-- ── Indexes ──
CREATE INDEX IF NOT EXISTS idx_global_monitor_service
  ON public.berries_global_live_monitor(service_type);

CREATE INDEX IF NOT EXISTS idx_global_monitor_provider
  ON public.berries_global_live_monitor(provider_id);

CREATE INDEX IF NOT EXISTS idx_global_monitor_online
  ON public.berries_global_live_monitor(service_type, is_online)
  WHERE is_online = true;

CREATE INDEX IF NOT EXISTS idx_global_monitor_updated
  ON public.berries_global_live_monitor(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_global_monitor_coords
  ON public.berries_global_live_monitor(latitude, longitude);

CREATE INDEX IF NOT EXISTS idx_global_monitor_city
  ON public.berries_global_live_monitor(city);

-- ── Geospatial index (PostGIS) ──
CREATE INDEX IF NOT EXISTS idx_global_monitor_geo
  ON public.berries_global_live_monitor
  USING GIST (
    ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)
  );

-- ── Auto-update timestamp ──
CREATE OR REPLACE FUNCTION public.update_global_monitor_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$BEGIN
  NEW.updated_at = NOW();
  IF NEW.is_online = true AND NEW.latitude IS NOT NULL AND NEW.longitude IS NOT NULL THEN
    NEW.last_activity_at = NOW();
  END IF;
  RETURN NEW;
END;$$;

DROP TRIGGER IF EXISTS trg_global_monitor_updated ON public.berries_global_live_monitor;
CREATE TRIGGER trg_global_monitor_updated
  BEFORE UPDATE ON public.berries_global_live_monitor
  FOR EACH ROW EXECUTE FUNCTION public.update_global_monitor_timestamp();

-- ── RLS Policies ──
ALTER TABLE public.berries_global_live_monitor ENABLE ROW LEVEL SECURITY;

-- Providers can update their own location
CREATE POLICY "Providers can upsert their own location"
  ON public.berries_global_live_monitor
  FOR ALL
  USING (
    provider_id IN (
      SELECT id FROM public.berries_provider_registrations WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    provider_id IN (
      SELECT id FROM public.berries_provider_registrations WHERE user_id = auth.uid()
    )
  );

-- Anyone authenticated can view live locations (for customer maps)
CREATE POLICY "Authenticated users can view live monitor"
  ON public.berries_global_live_monitor
  FOR SELECT
  USING (auth.role() = 'authenticated');

-- Admins have full access
CREATE POLICY "Admins have full access to global monitor"
  ON public.berries_global_live_monitor
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.transport_admins
      WHERE user_id = auth.uid() AND is_active = true
      AND role IN ('owner', 'admin', 'manager')
    )
  );

-- ── Function: Upsert provider location ──
CREATE OR REPLACE FUNCTION public.upsert_global_provider_location(
  p_provider_id UUID,
  p_service_type TEXT,
  p_latitude DOUBLE PRECISION,
  p_longitude DOUBLE PRECISION,
  p_heading DOUBLE PRECISION DEFAULT 0,
  p_speed DOUBLE PRECISION DEFAULT 0,
  p_accuracy DOUBLE PRECISION DEFAULT 0,
  p_status TEXT DEFAULT 'active',
  p_city TEXT DEFAULT NULL,
  p_provider_name TEXT DEFAULT NULL
)
RETURNS public.berries_global_live_monitor
LANGUAGE plpgsql
SECURITY DEFINER
AS $$DECLARE
  result_row public.berries_global_live_monitor;
BEGIN
  INSERT INTO public.berries_global_live_monitor (
    provider_id, service_type, latitude, longitude,
    heading, speed, accuracy, status, city, provider_name,
    is_online, last_activity_at
  )
  VALUES (
    p_provider_id, p_service_type, p_latitude, p_longitude,
    p_heading, p_speed, p_accuracy, p_status, p_city, p_provider_name,
    true, NOW()
  )
  ON CONFLICT (provider_id, service_type)
  DO UPDATE SET
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude,
    heading = EXCLUDED.heading,
    speed = EXCLUDED.speed,
    accuracy = EXCLUDED.accuracy,
    status = EXCLUDED.status,
    city = COALESCE(EXCLUDED.city, berries_global_live_monitor.city),
    provider_name = COALESCE(EXCLUDED.provider_name, berries_global_live_monitor.provider_name),
    is_online = true,
    last_activity_at = NOW(),
    updated_at = NOW()
  RETURNING * INTO result_row;

  RETURN result_row;
END;$$;

-- ── Function: Set provider offline ──
CREATE OR REPLACE FUNCTION public.set_global_provider_offline(
  p_provider_id UUID,
  p_service_type TEXT
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$BEGIN
  UPDATE public.berries_global_live_monitor
  SET is_online = false, status = 'offline', updated_at = NOW()
  WHERE provider_id = p_provider_id AND service_type = p_service_type;
END;$$;

-- ── Function: Clean up stale entries (providers offline > 30min) ──
CREATE OR REPLACE FUNCTION public.cleanup_stale_global_monitor()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.berries_global_live_monitor
  WHERE is_online = false
    AND updated_at < NOW() - INTERVAL '30 minutes';

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;$$;