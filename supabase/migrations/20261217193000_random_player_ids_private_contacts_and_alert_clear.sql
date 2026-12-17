BEGIN;

-- Replace sequential IDs with unique random 8-digit public IDs.
CREATE OR REPLACE FUNCTION public.generate_player_public_id()
RETURNS bigint
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_id bigint;
BEGIN
  -- Serialize allocation so concurrent signups cannot choose the same ID.
  PERFORM pg_advisory_xact_lock(hashtext('public.player_profiles.public_player_id'));
  LOOP
    v_id := floor(10000000 + random() * 90000000)::bigint;
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.player_profiles p WHERE p.public_player_id = v_id
    );
  END LOOP;
  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.generate_player_public_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.generate_player_public_id() TO authenticated, service_role;
ALTER TABLE public.player_profiles
  ALTER COLUMN public_player_id SET DEFAULT public.generate_player_public_id();

-- Reassign existing IDs as well; internal auth UUIDs and all wallet/match
-- foreign keys remain unchanged.
DO $block$
DECLARE
  v_player record;
  v_id bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('public.player_profiles.public_player_id'));
  FOR v_player IN
    SELECT user_id FROM public.player_profiles ORDER BY random()
  LOOP
    LOOP
      v_id := floor(10000000 + random() * 90000000)::bigint;
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM public.player_profiles p
        WHERE p.public_player_id = v_id AND p.user_id <> v_player.user_id
      );
    END LOOP;
    UPDATE public.player_profiles
    SET public_player_id = v_id
    WHERE user_id = v_player.user_id;
  END LOOP;
END;
$block$;

-- Private admin-only contact lookup. Never expose auth.users email to clients
-- except through this AAL2-gated function.
CREATE OR REPLACE FUNCTION public.admin_list_private_player_contacts()
RETURNS TABLE (
  public_player_id bigint,
  username text,
  phone_number text,
  email text,
  game_uid text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Elevated administrator access required';
  END IF;

  RETURN QUERY
  SELECT
    pp.public_player_id,
    pp.username::text,
    ppp.phone_number::text,
    au.email::text,
    pp.game_uid::text
  FROM public.player_profiles pp
  LEFT JOIN public.player_private_profiles ppp ON ppp.user_id = pp.user_id
  LEFT JOIN auth.users au ON au.id = pp.user_id
  ORDER BY pp.username NULLS LAST, pp.public_player_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_list_private_player_contacts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_private_player_contacts() TO authenticated;

-- Allow AAL2 admins to clear alert rows only; wallet request rows are untouched.
DROP POLICY IF EXISTS admin_notifications_delete_admin ON public.admin_notifications;
CREATE POLICY admin_notifications_delete_admin
ON public.admin_notifications
FOR DELETE
TO authenticated
USING (public.is_admin_aal2());

COMMIT;
