BEGIN;

ALTER TABLE public.player_account_audit
  DROP CONSTRAINT IF EXISTS player_account_audit_action_type_check;

ALTER TABLE public.player_account_audit
  ADD CONSTRAINT player_account_audit_action_type_check
  CHECK (action_type = ANY (ARRAY[
    'referral_credit'::text,
    'referral_debit'::text,
    'ban'::text,
    'unban'::text,
    'wallet_credit'::text,
    'wallet_debit'::text,
    'audit_history_cleared'::text
  ]));

CREATE OR REPLACE FUNCTION public.admin_clear_player_account_audit(
  p_user_id uuid,
  p_scope text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_deleted_count integer := 0;
  v_scope_actions text[];
BEGIN
  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Elevated administrator access required';
  END IF;

  IF p_user_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.player_profiles WHERE user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Player account not found';
  END IF;

  IF p_scope = 'ban' THEN
    v_scope_actions := ARRAY['ban', 'unban'];
  ELSIF p_scope = 'referral' THEN
    v_scope_actions := ARRAY['referral_credit', 'referral_debit'];
  ELSE
    RAISE EXCEPTION 'Invalid audit history scope';
  END IF;

  DELETE FROM public.player_account_audit
  WHERE player_user_id = p_user_id
    AND action_type = ANY(v_scope_actions);

  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  INSERT INTO public.player_account_audit(
    player_user_id, admin_user_id, action_type, reason, metadata
  )
  VALUES (
    p_user_id,
    auth.uid(),
    'audit_history_cleared',
    'Administrator cleared player account audit history',
    jsonb_build_object('scope', p_scope, 'deleted_count', v_deleted_count)
  );

  RETURN jsonb_build_object('status', 'cleared', 'deleted_count', v_deleted_count);
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_clear_player_account_audit(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_clear_player_account_audit(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
