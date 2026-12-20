-- Store every teammate name while keeping UID and team name on the captain record.
ALTER TABLE public.tournament_participants
  ADD COLUMN IF NOT EXISTS teammate_names text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.tournament_participants
  DROP CONSTRAINT IF EXISTS tournament_participants_teammate_names_check;

ALTER TABLE public.tournament_participants
  ADD CONSTRAINT tournament_participants_teammate_names_check
  CHECK (cardinality(teammate_names) <= 3);

-- Six-argument overload keeps the existing registration RPCs compatible.
-- The original wallet/slot transaction runs first; the teammate update is in
-- the same SQL transaction and therefore rolls back together on any failure.
CREATE OR REPLACE FUNCTION public.register_for_tournament_with_teammates(
  p_tournament_id uuid,
  p_display_name text,
  p_team_name text,
  p_game_uid text,
  p_team_size integer,
  p_teammate_names text[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_participant_id uuid;
BEGIN
  IF p_team_size IS NULL OR p_team_size < 1 OR p_team_size > 4 THEN
    RAISE EXCEPTION 'Player count must be between 1 and 4';
  END IF;

  IF coalesce(cardinality(p_teammate_names), 0) <> p_team_size - 1 THEN
    RAISE EXCEPTION 'Enter a name for every selected team member';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(coalesce(p_teammate_names, ARRAY[]::text[])) AS names(name)
    WHERE length(trim(coalesce(names.name, ''))) < 2
  ) THEN
    RAISE EXCEPTION 'Every team member must have a valid player name';
  END IF;

  v_participant_id := public.register_for_tournament_with_teammates(
    p_tournament_id,
    p_display_name,
    p_team_name,
    p_game_uid,
    p_team_size
  );

  UPDATE public.tournament_participants
  SET teammate_names = coalesce(p_teammate_names, ARRAY[]::text[])
  WHERE id = v_participant_id
    AND user_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unable to save team member names';
  END IF;

  RETURN v_participant_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.register_for_tournament_with_teammates(uuid,text,text,text,integer,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_for_tournament_with_teammates(uuid,text,text,text,integer,text[]) TO authenticated;

-- Extend the public roster response without exposing private contact details.
DROP FUNCTION IF EXISTS public.get_public_tournament_roster_v2(uuid);
CREATE FUNCTION public.get_public_tournament_roster_v2(p_tournament_id uuid)
RETURNS TABLE(
  id uuid,
  display_name text,
  team_name text,
  game_uid text,
  slot_number integer,
  status text,
  team_size integer,
  teammate_names text[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT p.id, p.display_name, p.team_name, p.game_uid, p.slot_number,
         p.status, p.team_size, p.teammate_names
  FROM public.tournament_participants AS p
  WHERE p.tournament_id = p_tournament_id
    AND p.status IN ('registered', 'confirmed')
    AND EXISTS (
      SELECT 1 FROM public.tournaments AS t
      WHERE t.id = p_tournament_id
        AND (public.is_admin_aal2() OR (t.is_hidden = false AND t.deleted_at IS NULL))
    )
  ORDER BY p.slot_number ASC NULLS LAST, p.created_at ASC;
$function$;

REVOKE ALL ON FUNCTION public.get_public_tournament_roster_v2(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_tournament_roster_v2(uuid) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
