-- Privacy basics before charging (docs: 2026 12 09 monetizace report):
-- 1. Health data consent: clients' injuries in client_intake are health data (GDPR
--    art. 9). They are stored only with the client's explicit consent
--    (profiles.health_consent_at); withdrawing the consent erases them.
-- 2. Content reports (EU Digital Services Act notice mechanism): users report a
--    conversation or a person; admins review them.
-- 3. Account deletion (App Store / Google Play / GDPR erasure): the delete-account
--    edge function calls prepare_account_deletion() to release seats the user holds
--    in future lessons, removes their files and deletes the auth user; everything
--    else goes with ON DELETE CASCADE.

-- ─── 1. Health data consent ──────────────────────────────────────────────────

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS health_consent_at timestamptz;

CREATE OR REPLACE FUNCTION private.strip_health_without_consent()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT health_consent_at FROM public.profiles WHERE id = NEW.client_id) IS NULL THEN
    NEW.injuries := '{}';
    NEW.injury_detail := '';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER client_intake_health_consent
  BEFORE INSERT OR UPDATE ON public.client_intake
  FOR EACH ROW EXECUTE FUNCTION private.strip_health_without_consent();

CREATE OR REPLACE FUNCTION public.set_health_consent(_consent boolean)
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _at timestamptz := CASE WHEN _consent THEN now() ELSE NULL END;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'NOT_SIGNED_IN' USING ERRCODE = '42501';
  END IF;
  UPDATE public.profiles SET health_consent_at = _at WHERE id = auth.uid();
  IF NOT _consent THEN
    -- Withdrawal: the trigger above blanks the health fields.
    UPDATE public.client_intake SET injuries = '{}', injury_detail = '' WHERE client_id = auth.uid();
  END IF;
  RETURN _at;
END;
$$;

REVOKE ALL ON FUNCTION public.set_health_consent(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_health_consent(boolean) TO authenticated;

-- ─── 2. Content reports ──────────────────────────────────────────────────────

CREATE TABLE public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  reported_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  context text NOT NULL DEFAULT 'messages' CHECK (context IN ('messages', 'profile', 'other')),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolution text NOT NULL DEFAULT '' CHECK (length(resolution) <= 1000),
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX content_reports_status_idx ON public.content_reports (status, created_at DESC);

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users file reports" ON public.content_reports
  FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid() AND status = 'open' AND resolution = '' AND resolved_at IS NULL);

CREATE POLICY "Users see own reports" ON public.content_reports
  FOR SELECT TO authenticated
  USING (reporter_id = auth.uid() OR public.get_user_role(auth.uid()) = 'admin');

CREATE POLICY "Admins resolve reports" ON public.content_reports
  FOR UPDATE TO authenticated
  USING (public.get_user_role(auth.uid()) = 'admin')
  WITH CHECK (public.get_user_role(auth.uid()) = 'admin');

-- At most 20 reports a day per user (the form is open to everyone signed in).
CREATE OR REPLACE FUNCTION private.limit_content_reports()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT count(*) FROM public.content_reports
      WHERE reporter_id = NEW.reporter_id AND created_at > now() - interval '1 day') >= 20 THEN
    RAISE EXCEPTION 'DAILY_LIMIT' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER content_reports_limit
  BEFORE INSERT ON public.content_reports
  FOR EACH ROW EXECUTE FUNCTION private.limit_content_reports();

-- ─── 3. Account deletion ─────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.prepare_account_deletion(_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _b record;
BEGIN
  -- Seats in future lessons go back to the coach (bookings themselves cascade).
  FOR _b IN
    SELECT b.slot_id FROM public.slot_bookings b
    JOIN public.coach_slots s ON s.id = b.slot_id
    WHERE b.client_id = _user_id AND b.status IN ('pending', 'confirmed') AND s.start_time > now()
  LOOP
    UPDATE public.coach_slots
    SET booked_count = greatest(booked_count - 1, 0),
        status = CASE
          WHEN nullif(btrim(manual_client_name), '') IS NOT NULL THEN status
          WHEN greatest(booked_count - 1, 0) > 0 THEN 'partially_booked'
          ELSE 'available'
        END
    WHERE id = _b.slot_id AND status IN ('available', 'partially_booked', 'booked');
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_account_deletion(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_account_deletion(uuid) TO service_role;
