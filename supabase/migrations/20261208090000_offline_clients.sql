-- Clients without the app
--
-- Many clients don't want the app. The coach keeps them as contacts
-- (offline_clients: name, e-mail, phone, preferred channel), occupies a slot for
-- them and asks them to confirm it: by e-mail (send-slot-confirmations) or with a
-- prepared WhatsApp/SMS sent from the coach's own phone. The client answers on
-- /potvrzeni/<token> without signing in ("Potvrdit" / "Nemůžu přijít" + reason).
-- Before the lesson the client gets an e-mail reminder; how long before is the
-- coach's setting (profiles.client_reminder_minutes, 0 = off).
-- Confirmations are never deleted (cancelled instead) and every e-mail is logged,
-- so the abuse limits can't be reset by freeing and re-occupying a slot.

-- ─── Contacts ────────────────────────────────────────────────────────────────

CREATE TABLE public.offline_clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coach_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 120),
  email text CHECK (email IS NULL OR (length(email) <= 254 AND email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  phone text CHECK (phone IS NULL OR phone ~ '^\+?[0-9 ]{6,20}$'),
  channel text NOT NULL DEFAULT 'email' CHECK (channel IN ('email', 'whatsapp', 'sms')),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 500),
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX offline_clients_coach_idx ON public.offline_clients (coach_id, archived, full_name);

ALTER TABLE public.offline_clients ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Coaches manage own offline clients" ON public.offline_clients
  FOR ALL TO authenticated
  USING (coach_id = auth.uid())
  WITH CHECK (coach_id = auth.uid());

CREATE TRIGGER offline_clients_updated_at
  BEFORE UPDATE ON public.offline_clients
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── Slots and the coach's reminder setting ──────────────────────────────────

ALTER TABLE public.coach_slots
  ADD COLUMN IF NOT EXISTS offline_client_id uuid REFERENCES public.offline_clients(id) ON DELETE SET NULL;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS client_reminder_minutes integer NOT NULL DEFAULT 120
  CHECK (client_reminder_minutes BETWEEN 0 AND 2880);

-- ─── Confirmations ───────────────────────────────────────────────────────────

CREATE TABLE public.slot_confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id uuid NOT NULL UNIQUE REFERENCES public.coach_slots(id) ON DELETE CASCADE,
  coach_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  offline_client_id uuid REFERENCES public.offline_clients(id) ON DELETE SET NULL,
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'declined', 'cancelled')),
  client_message text NOT NULL DEFAULT '' CHECK (length(client_message) <= 500),
  responded_at timestamptz,
  sent_at timestamptz,
  send_error text,
  reminder_sent_at timestamptz,
  send_count integer NOT NULL DEFAULT 0,
  reminder_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Append-only log of e-mails sent to clients without the app (daily limit per coach).
CREATE TABLE private.confirmation_email_log (
  id bigserial PRIMARY KEY,
  coach_id uuid NOT NULL,
  confirmation_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('confirm', 'reminder')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX confirmation_email_log_coach_idx ON private.confirmation_email_log (coach_id, created_at);

CREATE INDEX slot_confirmations_coach_idx ON public.slot_confirmations (coach_id, created_at);

ALTER TABLE public.slot_confirmations ENABLE ROW LEVEL SECURITY;

-- Written only through the functions below. The coach may read the token to share
-- the link through WhatsApp/SMS.
CREATE POLICY "Coaches read own confirmations" ON public.slot_confirmations
  FOR SELECT TO authenticated USING (coach_id = auth.uid());

-- ─── Coach: occupy a slot for an offline client and ask for confirmation ─────

CREATE OR REPLACE FUNCTION public.request_slot_confirmation(_slot_id uuid, _offline_client_id uuid)
RETURNS public.slot_confirmations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _slot public.coach_slots%ROWTYPE;
  _client public.offline_clients%ROWTYPE;
  _row public.slot_confirmations%ROWTYPE;
BEGIN
  SELECT * INTO _slot FROM public.coach_slots WHERE id = _slot_id FOR UPDATE;
  IF NOT FOUND OR _slot.coach_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'SLOT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  IF _slot.status = 'cancelled' OR _slot.start_time <= now() THEN
    RAISE EXCEPTION 'SLOT_CLOSED' USING ERRCODE = 'P0001';
  END IF;
  IF _slot.slot_type = 'group' THEN
    RAISE EXCEPTION 'GROUP_SLOT' USING ERRCODE = 'P0001';
  END IF;
  IF _slot.booked_count > 0
     OR EXISTS (SELECT 1 FROM public.slot_bookings
                WHERE slot_id = _slot_id AND status IN ('pending', 'confirmed'))
     OR EXISTS (SELECT 1 FROM public.slot_invitations
                WHERE slot_id = _slot_id AND status = 'accepted') THEN
    RAISE EXCEPTION 'SLOT_TAKEN' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO _client FROM public.offline_clients
  WHERE id = _offline_client_id AND coach_id = auth.uid() AND NOT archived;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'CLIENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;

  -- Abuse limit: confirmations can e-mail people from our domain.
  IF (SELECT count(*) FROM public.slot_confirmations
      WHERE coach_id = auth.uid() AND created_at > now() - interval '1 day') >= 100 THEN
    RAISE EXCEPTION 'DAILY_LIMIT' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.coach_slots
  SET manual_client_name = _client.full_name, offline_client_id = _client.id, status = 'booked'
  WHERE id = _slot_id;

  INSERT INTO public.slot_confirmations (slot_id, coach_id, offline_client_id)
  VALUES (_slot_id, auth.uid(), _client.id)
  ON CONFLICT (slot_id) DO UPDATE
  SET offline_client_id = EXCLUDED.offline_client_id,
      -- A different person gets a fresh link; the old one stops working.
      token = CASE WHEN slot_confirmations.offline_client_id IS DISTINCT FROM EXCLUDED.offline_client_id
                     OR slot_confirmations.status = 'cancelled'
                   THEN gen_random_uuid() ELSE slot_confirmations.token END,
      status = 'pending', client_message = '', responded_at = NULL,
      sent_at = NULL, send_error = NULL, reminder_sent_at = NULL
  RETURNING * INTO _row;

  RETURN _row;
END;
$$;

REVOKE ALL ON FUNCTION public.request_slot_confirmation(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_slot_confirmation(uuid, uuid) TO authenticated;

-- Coach records that the link went out from their own phone (WhatsApp/SMS).
CREATE OR REPLACE FUNCTION public.mark_slot_confirmation_shared(_slot_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.slot_confirmations SET sent_at = now(), send_error = NULL
  WHERE slot_id = _slot_id AND coach_id = auth.uid() AND status <> 'cancelled';
$$;

REVOKE ALL ON FUNCTION public.mark_slot_confirmation_shared(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_slot_confirmation_shared(uuid) TO authenticated;

-- A moved lesson needs confirming again; a freed, reassigned or cancelled one
-- cancels the request (its link stops working).
CREATE OR REPLACE FUNCTION private.sync_slot_confirmation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.offline_client_id IS NULL OR NEW.status = 'cancelled'
     OR NEW.offline_client_id IS DISTINCT FROM OLD.offline_client_id
     OR NEW.coach_id IS DISTINCT FROM OLD.coach_id THEN
    UPDATE public.slot_confirmations SET status = 'cancelled'
    WHERE slot_id = NEW.id AND status <> 'cancelled';
  ELSIF NEW.start_time IS DISTINCT FROM OLD.start_time OR NEW.end_time IS DISTINCT FROM OLD.end_time THEN
    UPDATE public.slot_confirmations
    SET status = 'pending', client_message = '', responded_at = NULL,
        sent_at = NULL, send_error = NULL, reminder_sent_at = NULL
    WHERE slot_id = NEW.id AND status <> 'cancelled';
  END IF;
  RETURN NULL;
END;
$$;

-- No column list: the BEFORE trigger below may change offline_client_id itself,
-- which "UPDATE OF" would not see.
CREATE TRIGGER coach_slots_sync_confirmation
  AFTER UPDATE ON public.coach_slots
  FOR EACH ROW EXECUTE FUNCTION private.sync_slot_confirmation();

-- Clearing the name ("Uvolnit") also detaches the contact; a slot can only point
-- at the coach's own contact.
CREATE OR REPLACE FUNCTION private.check_slot_offline_client()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF nullif(btrim(NEW.manual_client_name), '') IS NULL THEN
    NEW.offline_client_id := NULL;
  ELSIF TG_OP = 'UPDATE' AND NEW.offline_client_id IS NOT DISTINCT FROM OLD.offline_client_id
        AND (NEW.manual_client_name IS DISTINCT FROM OLD.manual_client_name
             OR NEW.coach_id IS DISTINCT FROM OLD.coach_id) THEN
    -- Renamed to someone else (or moved to another coach) without picking a contact.
    NEW.offline_client_id := NULL;
  END IF;
  IF NEW.offline_client_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.offline_clients WHERE id = NEW.offline_client_id AND coach_id = NEW.coach_id
  ) THEN
    RAISE EXCEPTION 'CLIENT_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER coach_slots_check_offline_client
  BEFORE INSERT OR UPDATE OF manual_client_name, offline_client_id, coach_id ON public.coach_slots
  FOR EACH ROW EXECUTE FUNCTION private.check_slot_offline_client();

-- ─── Client: read / answer by token (no sign-in) ─────────────────────────────

CREATE OR REPLACE FUNCTION public.get_slot_confirmation(_token uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'status', c.status,
    'client_name', coalesce(o.full_name, s.manual_client_name, ''),
    'client_message', c.client_message,
    'coach_name', private.display_name(s.coach_id),
    'coach_phone', nullif(btrim(coalesce(p.phone, '')), ''),
    'coach_email', nullif(btrim(coalesce(p.email, '')), ''),
    'start_time', s.start_time,
    'end_time', s.end_time,
    'slot_type', s.slot_type,
    'notes', coalesce(s.notes, ''),
    'closed', s.status = 'cancelled' OR s.start_time <= now()
  )
  FROM public.slot_confirmations c
  JOIN public.coach_slots s ON s.id = c.slot_id
  JOIN public.profiles p ON p.id = s.coach_id
  LEFT JOIN public.offline_clients o ON o.id = c.offline_client_id
  WHERE c.token = _token
    AND c.status <> 'cancelled'
    AND s.end_time > now() - interval '1 day'
$$;

REVOKE ALL ON FUNCTION public.get_slot_confirmation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_slot_confirmation(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.respond_to_slot_confirmation(_token uuid, _accept boolean, _message text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _c public.slot_confirmations%ROWTYPE;
  _slot public.coach_slots%ROWTYPE;
  _status text := CASE WHEN _accept THEN 'confirmed' ELSE 'declined' END;
  _msg text := left(btrim(coalesce(_message, '')), 500);
  _who text;
  _tag text;
BEGIN
  SELECT * INTO _c FROM public.slot_confirmations WHERE token = _token FOR UPDATE;
  IF NOT FOUND OR _c.status = 'cancelled' THEN
    RAISE EXCEPTION 'CONFIRMATION_NOT_FOUND' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO _slot FROM public.coach_slots WHERE id = _c.slot_id;
  IF _slot.status = 'cancelled' OR _slot.start_time <= now() THEN
    RAISE EXCEPTION 'SLOT_CLOSED' USING ERRCODE = 'P0001';
  END IF;

  IF _c.status = _status AND _c.client_message = _msg THEN
    RETURN public.get_slot_confirmation(_token);
  END IF;

  UPDATE public.slot_confirmations
  SET status = _status, client_message = _msg, responded_at = now()
  WHERE id = _c.id;

  -- One push per lesson per 5 minutes, however often the answer flips.
  _tag := 'confirmation-' || _c.id;
  IF NOT EXISTS (
    SELECT 1 FROM public.notification_events
    WHERE user_id = _slot.coach_id AND tag = _tag AND created_at > now() - interval '5 minutes'
  ) THEN
    _who := coalesce(nullif(btrim(_slot.manual_client_name), ''), 'Klient');
    PERFORM public.enqueue_notification(_slot.coach_id,
      CASE WHEN _accept THEN 'newBooking' ELSE 'cancelledBooking' END,
      CASE WHEN _accept THEN _who || ' potvrdil(a) trénink' ELSE _who || ' nemůže přijít' END,
      private.format_when(_slot.start_time) || CASE WHEN _msg <> '' THEN ' · „' || left(_msg, 120) || '“' ELSE '' END,
      '/calendar', _tag);
  END IF;

  RETURN public.get_slot_confirmation(_token);
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_slot_confirmation(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.respond_to_slot_confirmation(uuid, boolean, text) TO anon, authenticated;

-- ─── Reminders (sent by send-slot-confirmations, kicked from the cron tick) ──

CREATE OR REPLACE VIEW private.due_confirmation_reminders AS
  SELECT c.id
  FROM public.slot_confirmations c
  JOIN public.coach_slots s ON s.id = c.slot_id
  JOIN public.profiles p ON p.id = s.coach_id
  JOIN public.offline_clients o ON o.id = c.offline_client_id
  WHERE c.status IN ('pending', 'confirmed')
    AND c.reminder_sent_at IS NULL
    AND c.reminder_count < 2
    AND s.status <> 'cancelled'
    AND p.client_reminder_minutes > 0
    AND s.start_time > now()
    AND s.start_time <= now() + make_interval(mins => p.client_reminder_minutes)
    AND o.email IS NOT NULL;

CREATE OR REPLACE FUNCTION public.claim_due_confirmation_reminders()
RETURNS TABLE (
  token uuid, email text, client_name text, coach_name text, coach_phone text,
  start_time timestamptz, end_time timestamptz, slot_type text, status text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT c.id FROM public.slot_confirmations c
    WHERE c.id IN (SELECT id FROM private.due_confirmation_reminders)
    FOR UPDATE OF c SKIP LOCKED
    LIMIT 100
  ), marked AS (
    UPDATE public.slot_confirmations c SET reminder_sent_at = now(), reminder_count = c.reminder_count + 1
    FROM due WHERE c.id = due.id
    RETURNING c.*
  ), logged AS (
    INSERT INTO private.confirmation_email_log (coach_id, confirmation_id, kind)
    SELECT coach_id, id, 'reminder' FROM marked
  )
  SELECT m.token, o.email, o.full_name, private.display_name(s.coach_id),
         nullif(btrim(coalesce(p.phone, '')), ''), s.start_time, s.end_time, s.slot_type, m.status
  FROM marked m
  JOIN public.coach_slots s ON s.id = m.slot_id
  JOIN public.profiles p ON p.id = s.coach_id
  JOIN public.offline_clients o ON o.id = m.offline_client_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_due_confirmation_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_confirmation_reminders() TO service_role;

-- Coach mode of send-slot-confirmations: which of the coach's confirmations may be
-- e-mailed now. Each lesson at most 5 times and not more often than every 10
-- minutes; at most 100 e-mails per coach per day (logged, so freeing slots
-- doesn't reset it).
CREATE OR REPLACE FUNCTION public.claim_confirmation_sends(_coach_id uuid, _slot_ids uuid[])
RETURNS TABLE (id uuid, token uuid, email text, start_time timestamptz, end_time timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  _left integer;
BEGIN
  _left := 100 - (SELECT count(*) FROM private.confirmation_email_log
                  WHERE coach_id = _coach_id AND created_at > now() - interval '1 day')::integer;
  IF _left <= 0 THEN
    RETURN;
  END IF;
  RETURN QUERY
  WITH picked AS (
    SELECT c.id FROM public.slot_confirmations c
    JOIN public.coach_slots s ON s.id = c.slot_id
    JOIN public.offline_clients o ON o.id = c.offline_client_id
    WHERE c.coach_id = _coach_id
      AND c.slot_id = ANY(_slot_ids)
      AND c.status <> 'cancelled'
      AND c.send_count < 5
      AND (c.sent_at IS NULL OR c.sent_at < now() - interval '10 minutes')
      AND s.status <> 'cancelled' AND s.start_time > now()
      AND o.email IS NOT NULL
    ORDER BY s.start_time
    LIMIT least(_left, 60)
    FOR UPDATE OF c SKIP LOCKED
  ), marked AS (
    UPDATE public.slot_confirmations c
    SET sent_at = now(), send_count = c.send_count + 1, send_error = NULL
    FROM picked WHERE c.id = picked.id
    RETURNING c.*
  ), logged AS (
    INSERT INTO private.confirmation_email_log (coach_id, confirmation_id, kind)
    SELECT coach_id, id, 'confirm' FROM marked
  )
  SELECT m.id, m.token, o.email, s.start_time, s.end_time
  FROM marked m
  JOIN public.coach_slots s ON s.id = m.slot_id
  JOIN public.offline_clients o ON o.id = m.offline_client_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_confirmation_sends(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_confirmation_sends(uuid, uuid[]) TO service_role;

INSERT INTO private.app_config (key, value)
VALUES ('confirmation_worker_url', 'https://vgkydxpfpnajmdfazcnb.supabase.co/functions/v1/send-slot-confirmations')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;

CREATE OR REPLACE FUNCTION private.kick_confirmation_worker()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _url text;
BEGIN
  IF to_regproc('net.http_post') IS NULL THEN
    RETURN;
  END IF;
  SELECT value INTO _url FROM private.app_config WHERE key = 'confirmation_worker_url';
  IF _url IS NULL THEN
    RETURN;
  END IF;
  EXECUTE 'SELECT net.http_post(url := $1, body := ''{"mode":"reminders"}''::jsonb, headers := ''{"Content-Type": "application/json"}''::jsonb)'
    USING _url;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'kick_confirmation_worker failed: %', SQLERRM;
END;
$$;

CREATE OR REPLACE FUNCTION private.push_cron_tick()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.enqueue_due_reminders();
  IF EXISTS (SELECT 1 FROM public.notification_events WHERE status IN ('pending', 'processing') AND attempts < 3) THEN
    PERFORM private.kick_push_worker();
  END IF;
  IF EXISTS (SELECT 1 FROM private.due_confirmation_reminders) THEN
    PERFORM private.kick_confirmation_worker();
  END IF;
  DELETE FROM public.notification_events WHERE created_at < now() - interval '30 days';
END;
$$;
