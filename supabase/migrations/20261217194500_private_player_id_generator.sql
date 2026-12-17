BEGIN;

-- Do not expose the ID allocator as a callable RPC. Assign IDs only through
-- a trusted BEFORE INSERT trigger, which also prevents clients choosing IDs.
ALTER TABLE public.player_profiles
  ALTER COLUMN public_player_id DROP DEFAULT;

CREATE OR REPLACE FUNCTION public.assign_player_public_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  NEW.public_player_id := public.generate_player_public_id();
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.assign_player_public_id() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generate_player_public_id() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS assign_player_public_id_on_insert ON public.player_profiles;
CREATE TRIGGER assign_player_public_id_on_insert
BEFORE INSERT ON public.player_profiles
FOR EACH ROW
EXECUTE FUNCTION public.assign_player_public_id();

COMMIT;
