BEGIN;

-- Resolve duplicate legacy phone links only inside the server-side login function.
-- The service-role-only RPC returns candidate emails; Supabase Auth still validates
-- the submitted password and the Edge Function returns only the winning session.
CREATE OR REPLACE FUNCTION public.resolve_player_email_for_phone(p_phone text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_emails text[];
  v_count integer;
BEGIN
  IF public.normalize_bd_phone(p_phone) IS NULL THEN
    RETURN jsonb_build_object('status', 'invalid');
  END IF;

  SELECT array_agg(DISTINCT u.email ORDER BY u.email), count(DISTINCT u.id)
  INTO v_emails, v_count
  FROM public.player_private_profiles pp
  JOIN auth.users u ON u.id = pp.user_id
  WHERE public.normalize_bd_phone(pp.phone_number) = public.normalize_bd_phone(p_phone)
    AND u.email IS NOT NULL;

  IF v_count = 0 THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;

  RETURN jsonb_build_object(
    'status', CASE WHEN v_count = 1 THEN 'ok' ELSE 'multiple' END,
    'email', CASE WHEN v_count = 1 THEN v_emails[1] ELSE NULL END,
    'emails', to_jsonb(v_emails)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.resolve_player_email_for_phone(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_player_email_for_phone(text) TO service_role;

COMMIT;
