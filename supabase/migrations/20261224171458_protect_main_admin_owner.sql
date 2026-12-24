-- Protect the designated Main Owner account using its immutable Auth UUID.
CREATE OR REPLACE FUNCTION public.protect_main_admin_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_owner_id constant uuid := 'cdbd4524-9da7-47fa-bae0-58a960e1fc0f';
BEGIN
  IF TG_OP = 'DELETE' AND OLD.id = v_owner_id THEN
    RAISE EXCEPTION 'The Main Owner administrator account is protected' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.id = v_owner_id THEN
    RAISE EXCEPTION 'The Main Owner administrator account is protected' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.id = v_owner_id AND OLD.id <> v_owner_id THEN
    RAISE EXCEPTION 'The Main Owner identity cannot be reassigned' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.protect_main_admin_owner() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS admins_protect_main_owner ON public.admins;
CREATE TRIGGER admins_protect_main_owner BEFORE UPDATE OR DELETE ON public.admins FOR EACH ROW EXECUTE FUNCTION public.protect_main_admin_owner();
DO $block$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.admins WHERE id = 'cdbd4524-9da7-47fa-bae0-58a960e1fc0f'::uuid AND lower(email) = 'sawonislammd71@gmail.com') THEN
    RAISE EXCEPTION 'Expected Main Owner account was not found; refusing to apply owner protection';
  END IF;
END;
$block$;
NOTIFY pgrst, 'reload schema';
