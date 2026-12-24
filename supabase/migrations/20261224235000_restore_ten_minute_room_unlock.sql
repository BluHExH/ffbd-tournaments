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

  IF v_start_at > now() + interval '10 minutes' THEN
    RAISE EXCEPTION 'Room details unlock ten minutes before match start';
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
    AND t.start_at <= now() + interval '10 minutes'
    AND EXISTS (
      SELECT 1
      FROM public.tournament_participants AS p
      WHERE p.tournament_id = c.tournament_id
        AND p.user_id = (SELECT auth.uid())
        AND p.status = 'confirmed'
    )
  LIMIT 1;
$function$;

NOTIFY pgrst, 'reload schema';
