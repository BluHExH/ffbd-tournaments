CREATE OR REPLACE FUNCTION public.enforce_admin_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_admin_count integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('public.admins:max-three', 0));

  SELECT count(*)::integer INTO v_admin_count
  FROM public.admins;

  IF TG_OP = 'INSERT' AND v_admin_count >= 3 THEN
    RAISE EXCEPTION 'The maximum of 3 administrators has been reached'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' AND v_admin_count <= 1 THEN
    RAISE EXCEPTION 'At least one administrator must remain'
      USING ERRCODE = '23514';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_admin_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS admins_enforce_maximum_three ON public.admins;
CREATE TRIGGER admins_enforce_maximum_three
BEFORE INSERT OR DELETE ON public.admins
FOR EACH ROW
EXECUTE FUNCTION public.enforce_admin_limit();

CREATE OR REPLACE FUNCTION public.get_my_tournament_room(p_tournament_id uuid)
RETURNS TABLE(room_id text, room_password text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_start_at timestamptz;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT t.start_at INTO v_start_at
  FROM public.tournaments t
  JOIN public.tournament_participants p ON p.tournament_id = t.id
  WHERE t.id = p_tournament_id
    AND p.user_id = v_user_id
    AND p.status = 'confirmed'
    AND t.status <> 'ended'
    AND now() <= t.start_at + interval '6 hours';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You are not registered for this tournament';
  END IF;

  IF v_start_at > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'Room details unlock five minutes before match start';
  END IF;

  RETURN QUERY
  SELECT c.room_id, c.room_password
  FROM public.tournament_room_credentials c
  WHERE c.tournament_id = p_tournament_id
    AND c.is_visible = true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_my_tournament_room_credentials(p_tournament_id uuid)
RETURNS TABLE(room_id text, room_password text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT c.room_id, c.room_password
  FROM public.tournament_room_credentials AS c
  JOIN public.tournaments AS t ON t.id = c.tournament_id
  WHERE c.tournament_id = p_tournament_id
    AND c.is_visible = true
    AND (SELECT auth.uid()) IS NOT NULL
    AND t.status <> 'ended'
    AND now() <= t.start_at + interval '6 hours'
    AND t.start_at <= now() + interval '5 minutes'
    AND EXISTS (
      SELECT 1
      FROM public.tournament_participants AS p
      WHERE p.tournament_id = c.tournament_id
        AND p.user_id = (SELECT auth.uid())
        AND p.status = 'confirmed'
    )
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.get_my_tournament_room(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_tournament_room(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.get_my_tournament_room_credentials(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_tournament_room_credentials(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
