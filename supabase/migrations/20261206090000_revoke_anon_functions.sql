-- Security hardening after the move to our own project (Supabase advisor
-- "anon_security_definer_function_executable"): SECURITY DEFINER functions were
-- callable without signing in through /rest/v1/rpc. Only the e-mail invitation
-- page (get_slot_invitation, respond_to_slot_invitation) and the invited sign-up
-- (get_invite_coach_name) need anonymous access.

REVOKE EXECUTE ON FUNCTION
  public.book_coach_slot(uuid),
  public.cancel_client_booking(uuid),
  public.get_assigned_coach_id(uuid),
  public.get_client_last_activity(uuid),
  public.get_user_role(uuid),
  public.is_my_client(uuid),
  public.is_slot_owner(uuid),
  public.mark_conversation_read(uuid, uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.book_coach_slot(uuid),
  public.cancel_client_booking(uuid),
  public.get_assigned_coach_id(uuid),
  public.get_client_last_activity(uuid),
  public.get_user_role(uuid),
  public.is_my_client(uuid),
  public.is_slot_owner(uuid),
  public.mark_conversation_read(uuid, uuid)
TO authenticated, service_role;

-- Trigger functions: fired by the database, never called directly.
REVOKE EXECUTE ON FUNCTION
  public.consume_package_credit(),
  public.handle_new_user(),
  public.protect_profile_privileged_columns()
FROM PUBLIC, anon, authenticated;

-- Advisor "function_search_path_mutable": only built-ins are used.
ALTER FUNCTION private.format_when(timestamptz) SET search_path = '';
