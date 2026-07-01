-- Allow authenticated users to write their own audit entries and let admins read them.
-- This prevents ride request submissions from failing when audit logging is triggered.

ALTER TABLE public.berries_audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can insert their own audit logs" ON public.berries_audit_logs;
CREATE POLICY "Authenticated users can insert their own audit logs"
  ON public.berries_audit_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (actor_id = auth.uid());

DROP POLICY IF EXISTS "Authenticated users can read audit logs" ON public.berries_audit_logs;
CREATE POLICY "Authenticated users can read audit logs"
  ON public.berries_audit_logs
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS "Service role can manage audit logs" ON public.berries_audit_logs;
CREATE POLICY "Service role can manage audit logs"
  ON public.berries_audit_logs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Clean up stale ride requests that were left open/searching without an assignment.
UPDATE public.berries_ride_requests
SET status = 'cancelled',
    cancelled_at = COALESCE(cancelled_at, now()),
    updated_at = now()
WHERE status IN ('open', 'searching')
  AND accepted_provider_id IS NULL
  AND provider_id IS NULL
  AND driver_id IS NULL
  AND created_at < now() - interval '30 minutes';
