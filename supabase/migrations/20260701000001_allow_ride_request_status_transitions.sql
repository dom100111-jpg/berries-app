-- Allow ride requests to transition from open to accepted/assigned without being rejected
-- by backend validation triggers.

CREATE OR REPLACE FUNCTION public.allow_ride_request_status_transition()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.status IS NULL THEN
    NEW.status := 'open';
    RETURN NEW;
  END IF;

  NEW.status := lower(trim(NEW.status));

  IF OLD.status IS NULL THEN
    OLD.status := 'open';
  END IF;

  OLD.status := lower(trim(OLD.status));

  IF OLD.status = NEW.status THEN
    RETURN NEW;
  END IF;

  IF (
    OLD.status = 'open' AND NEW.status IN ('accepted', 'assigned', 'cancelled', 'expired', 'searching')
  ) OR (
    OLD.status IN ('searching', 'assigned', 'accepted') AND NEW.status IN ('accepted', 'assigned', 'cancelled', 'expired', 'driver_to_pickup', 'arrived', 'picked_up', 'in_progress', 'completed')
  ) OR (
    OLD.status IN ('driver_to_pickup', 'arrived', 'picked_up', 'in_progress', 'to_dropoff') AND NEW.status IN ('arrived', 'picked_up', 'in_progress', 'to_dropoff', 'completed', 'cancelled', 'expired')
  ) OR (
    OLD.status = 'to_dropoff' AND NEW.status IN ('completed', 'cancelled', 'expired')
  ) OR (
    OLD.status IN ('completed', 'cancelled', 'expired') AND NEW.status = OLD.status
  ) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid ride status transition from % to %', OLD.status, NEW.status;
END;
$$;

DROP TRIGGER IF EXISTS trg_allow_ride_request_status_transition ON public.berries_ride_requests;

CREATE TRIGGER trg_allow_ride_request_status_transition
BEFORE UPDATE OF status ON public.berries_ride_requests
FOR EACH ROW
EXECUTE FUNCTION public.allow_ride_request_status_transition();
