-- Telegram for clients without the app, and manual reminders
--
-- A client without the app can connect Telegram once (t.me/<bot>?start=<token>);
-- the telegram-webhook edge function stores their chat id. From then on
-- confirmations and reminders go to Telegram automatically and for free (official
-- Bot API), with e-mail as the fallback. Coaches who remind clients from their own
-- WhatsApp/SMS mark it in the app (mark_slot_reminder_shared), so the "Dnešní
-- připomínky" screen shows who is done.

ALTER TABLE public.offline_clients
  DROP CONSTRAINT IF EXISTS offline_clients_channel_check,
  ADD CONSTRAINT offline_clients_channel_check CHECK (channel IN ('email', 'whatsapp', 'sms', 'telegram')),
  ADD COLUMN IF NOT EXISTS telegram_chat_id bigint,
  ADD COLUMN IF NOT EXISTS telegram_link_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS telegram_linked_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS offline_clients_telegram_link_token_uq ON public.offline_clients (telegram_link_token);

-- ─── Linking (called by the telegram-webhook function only) ──────────────────

CREATE OR REPLACE FUNCTION public.link_offline_client_telegram(_token uuid, _chat_id bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _c public.offline_clients%ROWTYPE;
BEGIN
  UPDATE public.offline_clients
  SET telegram_chat_id = _chat_id, telegram_linked_at = now(),
      -- A used link can't connect a second chat.
      telegram_link_token = gen_random_uuid()
  WHERE telegram_link_token = _token AND NOT archived
  RETURNING * INTO _c;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN jsonb_build_object('client_name', _c.full_name, 'coach_name', private.display_name(_c.coach_id));
END;
$$;

CREATE OR REPLACE FUNCTION public.unlink_telegram_chat(_chat_id bigint)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH u AS (
    UPDATE public.offline_clients SET telegram_chat_id = NULL, telegram_linked_at = NULL
    WHERE telegram_chat_id = _chat_id RETURNING 1
  ) SELECT count(*)::integer FROM u;
$$;

REVOKE ALL ON FUNCTION public.link_offline_client_telegram(uuid, bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.unlink_telegram_chat(bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.link_offline_client_telegram(uuid, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.unlink_telegram_chat(bigint) TO service_role;

-- ─── Confirmation page offers "Připojit Telegram" ────────────────────────────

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
    'closed', s.status = 'cancelled' OR s.start_time <= now(),
    'telegram_linked', o.telegram_chat_id IS NOT NULL,
    'telegram_link_token', CASE WHEN o.telegram_chat_id IS NULL THEN o.telegram_link_token END
  )
  FROM public.slot_confirmations c
  JOIN public.coach_slots s ON s.id = c.slot_id
  JOIN public.profiles p ON p.id = s.coach_id
  LEFT JOIN public.offline_clients o ON o.id = c.offline_client_id
  WHERE c.token = _token
    AND c.status <> 'cancelled'
    AND s.end_time > now() - interval '1 day'
$$;

-- ─── Automatic delivery: Telegram when connected, otherwise e-mail ───────────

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
    AND (o.email IS NOT NULL OR o.telegram_chat_id IS NOT NULL);

DROP FUNCTION IF EXISTS public.claim_due_confirmation_reminders();
CREATE FUNCTION public.claim_due_confirmation_reminders()
RETURNS TABLE (
  token uuid, email text, telegram_chat_id bigint, client_name text, coach_name text, coach_phone text,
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
  SELECT m.token, o.email,
         CASE WHEN o.channel = 'telegram' OR o.email IS NULL THEN o.telegram_chat_id END,
         o.full_name, private.display_name(s.coach_id),
         nullif(btrim(coalesce(p.phone, '')), ''), s.start_time, s.end_time, s.slot_type, m.status
  FROM marked m
  JOIN public.coach_slots s ON s.id = m.slot_id
  JOIN public.profiles p ON p.id = s.coach_id
  JOIN public.offline_clients o ON o.id = m.offline_client_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_due_confirmation_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_confirmation_reminders() TO service_role;

DROP FUNCTION IF EXISTS public.claim_confirmation_sends(uuid, uuid[]);
CREATE FUNCTION public.claim_confirmation_sends(_coach_id uuid, _slot_ids uuid[])
RETURNS TABLE (id uuid, token uuid, email text, telegram_chat_id bigint, start_time timestamptz, end_time timestamptz)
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
      AND (o.email IS NOT NULL OR o.telegram_chat_id IS NOT NULL)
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
  SELECT m.id, m.token, o.email,
         CASE WHEN o.channel = 'telegram' OR o.email IS NULL THEN o.telegram_chat_id END,
         s.start_time, s.end_time
  FROM marked m
  JOIN public.coach_slots s ON s.id = m.slot_id
  JOIN public.offline_clients o ON o.id = m.offline_client_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_confirmation_sends(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_confirmation_sends(uuid, uuid[]) TO service_role;

-- ─── Manual reminders from the coach's phone ─────────────────────────────────

CREATE OR REPLACE FUNCTION public.mark_slot_reminder_shared(_slot_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.slot_confirmations SET reminder_sent_at = now()
  WHERE slot_id = _slot_id AND coach_id = auth.uid() AND status <> 'cancelled';
$$;

REVOKE ALL ON FUNCTION public.mark_slot_reminder_shared(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_slot_reminder_shared(uuid) TO authenticated;
