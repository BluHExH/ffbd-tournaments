-- Admin wallet adjustments, public 8-digit player IDs, and secure phone-login lookup.
BEGIN;

-- Public IDs are separate from auth UUIDs and are safe to show in Admin UI.
CREATE SEQUENCE IF NOT EXISTS public.player_public_id_seq
  AS bigint MINVALUE 10000000 MAXVALUE 99999999 START WITH 10000000 NO CYCLE;
ALTER TABLE public.player_profiles
  ADD COLUMN IF NOT EXISTS public_player_id bigint;
ALTER TABLE public.player_profiles
  ALTER COLUMN public_player_id SET DEFAULT nextval('public.player_public_id_seq');
UPDATE public.player_profiles
SET public_player_id = nextval('public.player_public_id_seq')
WHERE public_player_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS player_profiles_public_player_id_uidx
  ON public.player_profiles(public_player_id);
ALTER TABLE public.player_profiles
  ALTER COLUMN public_player_id SET NOT NULL;
SELECT setval(
  'public.player_public_id_seq',
  GREATEST(COALESCE((SELECT max(public_player_id) FROM public.player_profiles), 9999999), 9999999),
  true
);

-- Keep the audit trail expressive for all three existing wallet buckets.
ALTER TABLE public.player_account_audit
  ADD COLUMN IF NOT EXISTS balance_bucket text,
  ADD COLUMN IF NOT EXISTS previous_balance_paisa bigint,
  ADD COLUMN IF NOT EXISTS new_balance_paisa bigint;

-- All manual wallet changes go through this AAL2-protected, atomic RPC.
CREATE OR REPLACE FUNCTION public.admin_adjust_player_wallet(
  p_user_id uuid,
  p_bucket text,
  p_amount_paisa bigint,
  p_reason text,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_before bigint;
  v_after bigint;
  v_total_before bigint;
  v_total_after bigint;
  v_transaction_id uuid;
  v_direction text;
  v_column text;
BEGIN
  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Elevated administrator access required';
  END IF;
  IF p_user_id IS NULL OR p_amount_paisa IS NULL OR p_amount_paisa = 0
     OR abs(p_amount_paisa) > 100000000 THEN
    RAISE EXCEPTION 'Enter a non-zero adjustment up to ৳1,000,000';
  END IF;
  IF p_bucket NOT IN ('deposit','winning','referral') THEN
    RAISE EXCEPTION 'Select a valid wallet bucket';
  END IF;
  IF length(trim(coalesce(p_reason, ''))) < 5 OR length(trim(p_reason)) > 500 THEN
    RAISE EXCEPTION 'A reason between 5 and 500 characters is required';
  END IF;
  IF length(trim(coalesce(p_idempotency_key, ''))) < 12
     OR length(p_idempotency_key) > 160 THEN
    RAISE EXCEPTION 'A valid adjustment request key is required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.player_profiles WHERE user_id = p_user_id) THEN
    RAISE EXCEPTION 'Player account not found';
  END IF;

  INSERT INTO public.wallet_accounts(user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT
    CASE p_bucket
      WHEN 'deposit' THEN deposit_balance_paisa
      WHEN 'winning' THEN winning_balance_paisa
      ELSE referral_balance_paisa
    END,
    balance_paisa
  INTO v_before, v_total_before
  FROM public.wallet_accounts
  WHERE user_id = p_user_id
  FOR UPDATE;

  v_after := v_before + p_amount_paisa;
  v_total_after := v_total_before + p_amount_paisa;
  IF v_after < 0 OR v_total_after < 0 THEN
    RAISE EXCEPTION 'This adjustment would make the selected wallet balance negative';
  END IF;

  v_direction := CASE WHEN p_amount_paisa > 0 THEN 'credit' ELSE 'debit' END;
  INSERT INTO public.wallet_transactions(
    user_id, transaction_type, direction, amount_paisa, status,
    idempotency_key, description, metadata, balance_bucket
  )
  VALUES (
    p_user_id, 'admin_adjustment', v_direction, abs(p_amount_paisa), 'completed',
    p_idempotency_key, 'Admin wallet balance adjustment',
    jsonb_build_object(
      'reason', trim(p_reason),
      'admin_user_id', auth.uid(),
      'bucket', p_bucket,
      'previous_balance_paisa', v_before,
      'new_balance_paisa', v_after
    ),
    p_bucket
  )
  ON CONFLICT (user_id, idempotency_key) DO NOTHING
  RETURNING id INTO v_transaction_id;

  IF v_transaction_id IS NULL THEN
    RETURN jsonb_build_object('status', 'already_applied');
  END IF;

  UPDATE public.wallet_accounts
  SET deposit_balance_paisa = deposit_balance_paisa
        + CASE WHEN p_bucket = 'deposit' THEN p_amount_paisa ELSE 0 END,
      winning_balance_paisa = winning_balance_paisa
        + CASE WHEN p_bucket = 'winning' THEN p_amount_paisa ELSE 0 END,
      referral_balance_paisa = referral_balance_paisa
        + CASE WHEN p_bucket = 'referral' THEN p_amount_paisa ELSE 0 END,
      balance_paisa = v_total_after,
      updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO public.player_account_audit(
    player_user_id, admin_user_id, action_type, amount_paisa,
    balance_bucket, previous_balance_paisa, new_balance_paisa,
    previous_referral_balance_paisa, new_referral_balance_paisa,
    reason, idempotency_key, metadata
  )
  VALUES (
    p_user_id, auth.uid(),
    CASE WHEN p_amount_paisa > 0 THEN 'wallet_credit' ELSE 'wallet_debit' END,
    p_amount_paisa, p_bucket, v_before, v_after,
    CASE WHEN p_bucket = 'referral' THEN v_before ELSE NULL END,
    CASE WHEN p_bucket = 'referral' THEN v_after ELSE NULL END,
    trim(p_reason), p_idempotency_key,
    jsonb_build_object('wallet_transaction_id', v_transaction_id,
      'previous_total_paisa', v_total_before, 'new_total_paisa', v_total_after)
  );

  RETURN jsonb_build_object(
    'status', 'applied',
    'bucket', p_bucket,
    'previous_balance_paisa', v_before,
    'new_balance_paisa', v_after,
    'previous_total_paisa', v_total_before,
    'new_total_paisa', v_total_after,
    'transaction_id', v_transaction_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_adjust_player_wallet(uuid,text,bigint,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_player_wallet(uuid,text,bigint,text,text) TO authenticated;

-- Canonical local Bangladesh phone format: 01XXXXXXXXX.
CREATE OR REPLACE FUNCTION public.normalize_bd_phone(p_phone text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
  SELECT CASE
    WHEN regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g') ~ '^01[3-9][0-9]{8}$'
      THEN regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g')
    WHEN regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g') ~ '^8801[3-9][0-9]{8}$'
      THEN '0' || substr(regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g'), 4)
    ELSE NULL
  END;
$function$;

CREATE OR REPLACE FUNCTION public.enforce_unique_player_phone()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_phone text;
BEGIN
  v_phone := public.normalize_bd_phone(NEW.phone_number);
  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'Enter a valid Bangladesh mobile number in 01XXXXXXXXX format';
  END IF;
  -- Serialize concurrent attempts for the same normalized phone number.
  PERFORM pg_advisory_xact_lock(hashtext(v_phone)::bigint);
  IF EXISTS (
    SELECT 1 FROM public.player_private_profiles p
    WHERE p.user_id <> NEW.user_id
      AND public.normalize_bd_phone(p.phone_number) = v_phone
  ) THEN
    RAISE EXCEPTION 'This phone number is already linked to another player account';
  END IF;
  NEW.phone_number := v_phone;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS enforce_unique_player_phone ON public.player_private_profiles;
CREATE TRIGGER enforce_unique_player_phone
BEFORE INSERT OR UPDATE OF phone_number ON public.player_private_profiles
FOR EACH ROW EXECUTE FUNCTION public.enforce_unique_player_phone();

-- Public-safe availability check used by registration; exposes only a boolean.
CREATE OR REPLACE FUNCTION public.is_player_phone_available(p_phone text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.normalize_bd_phone(p_phone) IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.player_private_profiles p
      WHERE public.normalize_bd_phone(p.phone_number) = public.normalize_bd_phone(p_phone)
    );
$function$;
REVOKE ALL ON FUNCTION public.is_player_phone_available(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_player_phone_available(text) TO anon, authenticated;

-- Private resolver: only the Edge Function's service_role can call this.
-- Duplicate legacy numbers intentionally return ambiguous rather than picking
-- one account and risking a login to the wrong player.
CREATE OR REPLACE FUNCTION public.resolve_player_email_for_phone(p_phone text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_email text;
  v_count integer;
BEGIN
  IF public.normalize_bd_phone(p_phone) IS NULL THEN
    RETURN jsonb_build_object('status','invalid');
  END IF;
  SELECT count(*), min(u.email)
  INTO v_count, v_email
  FROM public.player_private_profiles pp
  JOIN auth.users u ON u.id = pp.user_id
  WHERE public.normalize_bd_phone(pp.phone_number) = public.normalize_bd_phone(p_phone)
    AND u.email IS NOT NULL;
  IF v_count = 0 THEN RETURN jsonb_build_object('status','not_found'); END IF;
  IF v_count > 1 THEN RETURN jsonb_build_object('status','ambiguous'); END IF;
  RETURN jsonb_build_object('status','ok','email',v_email);
END;
$function$;
REVOKE ALL ON FUNCTION public.resolve_player_email_for_phone(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_player_email_for_phone(text) TO service_role;

COMMIT;
