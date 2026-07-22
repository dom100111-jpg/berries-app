-- Keep ride request status validation compatible with the driver trip engine.
-- The driver engine uses driver_to_dropoff internally; rider-facing requests may
-- still store picked_up/to_dropoff depending on the app version that wrote them.

CREATE OR REPLACE FUNCTION public.validate_ride_status_transition()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.status := lower(trim(coalesce(NEW.status, 'open')));

  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
  END IF;

  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'open' AND NEW.status IN ('searching', 'accepted', 'assigned', 'cancelled', 'expired') THEN
    RETURN NEW;
  END IF;

  IF OLD.status IN ('searching', 'assigned', 'accepted') AND NEW.status IN ('accepted', 'assigned', 'driver_to_pickup', 'cancelled', 'expired') THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'driver_to_pickup' AND NEW.status IN ('arrived', 'cancelled', 'expired') THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'arrived' AND NEW.status IN ('picked_up', 'driver_to_dropoff', 'cancelled', 'expired') THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'picked_up' AND NEW.status IN ('driver_to_dropoff', 'in_progress', 'to_dropoff', 'completed', 'cancelled', 'expired') THEN
    RETURN NEW;
  END IF;

  IF OLD.status IN ('driver_to_dropoff', 'in_progress', 'to_dropoff') AND NEW.status IN ('completed', 'cancelled', 'expired') THEN
    RETURN NEW;
  END IF;

  IF OLD.status IN ('completed', 'cancelled', 'expired') AND NEW.status = OLD.status THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid ride status transition from % to %', OLD.status, NEW.status;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_ride_status_transition
ON public.berries_ride_requests;

CREATE TRIGGER trg_validate_ride_status_transition
BEFORE UPDATE OF status
ON public.berries_ride_requests
FOR EACH ROW
EXECUTE FUNCTION public.validate_ride_status_transition();
