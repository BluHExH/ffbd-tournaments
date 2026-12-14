-- Keep normal player profile editing available while protecting referral attribution.
BEGIN;

GRANT UPDATE ON public.player_profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.prevent_player_referral_field_changes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NOT NULL
     AND NOT public.is_admin_aal2()
     AND (
       NEW.referral_code IS DISTINCT FROM OLD.referral_code
       OR NEW.referred_by IS DISTINCT FROM OLD.referred_by
     )
  THEN
    RAISE EXCEPTION 'Referral code and inviter attribution cannot be changed by a player.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.prevent_player_referral_field_changes() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS prevent_player_referral_field_changes_trigger ON public.player_profiles;
CREATE TRIGGER prevent_player_referral_field_changes_trigger
  BEFORE UPDATE ON public.player_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_player_referral_field_changes();

COMMIT;
