-- Allow completed ride requests from the picked_up state so driver completion works.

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

  IF OLD.status = 'open' AND NEW.status = 'accepted' THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'accepted' AND NEW.status = 'driver_to_pickup' THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'driver_to_pickup' AND NEW.status = 'arrived' THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'arrived' AND NEW.status = 'picked_up' THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'picked_up' AND NEW.status IN ('in_progress', 'to_dropoff', 'completed') THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'in_progress' AND NEW.status IN ('to_dropoff', 'completed') THEN
    RETURN NEW;
  END IF;

  IF OLD.status = 'to_dropoff' AND NEW.status = 'completed' THEN
    RETURN NEW;
  END IF;

  IF NEW.status IN ('cancelled', 'expired') THEN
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
