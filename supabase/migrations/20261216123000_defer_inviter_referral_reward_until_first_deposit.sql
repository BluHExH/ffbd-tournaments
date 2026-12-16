-- Defer inviter referral rewards until the referred player completes their first approved wallet deposit.
-- The new player still receives their welcome reward immediately after signup.
BEGIN;

UPDATE public.website_settings
SET description = CASE key
  WHEN 'referral_inviter_reward_bdt' THEN 'Non-withdrawable BDT reward credited to the inviter after the referred player completes their first approved wallet deposit.'
  WHEN 'referral_referred_reward_bdt' THEN 'Non-withdrawable BDT welcome reward credited to the referred player after successful signup.'
  ELSE description
END
WHERE key IN ('referral_inviter_reward_bdt', 'referral_referred_reward_bdt');

CREATE OR REPLACE FUNCTION public.create_player_profile_for_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_username text;
  v_phone text;
  v_referral_code text;
  v_inviter_id uuid;
  v_inviter_reward_bdt numeric := 10;
  v_referred_reward_bdt numeric := 5;
  v_inviter_reward_paisa bigint := 0;
  v_referred_reward_paisa bigint := 0;
  v_reward_id uuid;
  v_referred_transaction_id uuid;
BEGIN
  v_username := nullif(trim(coalesce(new.raw_user_meta_data ->> 'username', '')), '');
  v_phone := nullif(trim(coalesce(new.raw_user_meta_data ->> 'phone_number', '')), '');
  v_referral_code := upper(trim(coalesce(new.raw_user_meta_data ->> 'referral_code', '')));

  IF v_username IS NULL THEN
    v_username := 'Player' || upper(substr(replace(new.id::text, '-', ''), 1, 8));
  END IF;

  INSERT INTO public.player_profiles(user_id, username)
  VALUES (new.id, v_username)
  ON CONFLICT (user_id) DO UPDATE
    SET username = excluded.username,
        updated_at = now();

  IF v_phone IS NOT NULL THEN
    INSERT INTO public.player_private_profiles(user_id, phone_number)
    VALUES (new.id, v_phone)
    ON CONFLICT (user_id) DO UPDATE
      SET phone_number = excluded.phone_number,
          updated_at = now();
  END IF;

  IF v_referral_code <> '' THEN
    SELECT user_id INTO v_inviter_id
    FROM public.player_profiles
    WHERE upper(referral_code) = v_referral_code
      AND user_id <> new.id
    LIMIT 1;

    IF v_inviter_id IS NOT NULL THEN
      UPDATE public.player_profiles
      SET referred_by = v_inviter_id,
          updated_at = now()
      WHERE user_id = new.id
        AND referred_by IS NULL;

      SELECT COALESCE(
        (SELECT value::numeric FROM public.website_settings WHERE key = 'referral_inviter_reward_bdt'),
        (SELECT value::numeric FROM public.website_settings WHERE key = 'referral_reward_bdt'),
        10
      ) INTO v_inviter_reward_bdt;

      SELECT COALESCE(
        (SELECT value::numeric FROM public.website_settings WHERE key = 'referral_referred_reward_bdt'),
        5
      ) INTO v_referred_reward_bdt;

      IF v_inviter_reward_bdt < 0 OR v_inviter_reward_bdt > 100000
         OR v_referred_reward_bdt < 0 OR v_referred_reward_bdt > 100000 THEN
        RAISE EXCEPTION 'Referral reward settings must be between ৳0 and ৳100000';
      END IF;

      v_inviter_reward_paisa := round(v_inviter_reward_bdt * 100)::bigint;
      v_referred_reward_paisa := round(v_referred_reward_bdt * 100)::bigint;

      INSERT INTO public.referral_rewards(
        inviter_user_id,
        referred_user_id,
        referral_code,
        reward_paisa,
        referred_reward_paisa
      )
      VALUES (
        v_inviter_id,
        new.id,
        v_referral_code,
        v_inviter_reward_paisa,
        v_referred_reward_paisa
      )
      ON CONFLICT (referred_user_id) DO NOTHING
      RETURNING id INTO v_reward_id;

      IF v_reward_id IS NOT NULL AND v_referred_reward_paisa > 0 THEN
        INSERT INTO public.wallet_accounts(user_id)
        VALUES (new.id)
        ON CONFLICT (user_id) DO NOTHING;

        INSERT INTO public.wallet_transactions(
          user_id, transaction_type, direction, amount_paisa, status,
          reference_id, idempotency_key, description, metadata, balance_bucket
        )
        VALUES (
          new.id, 'referral_reward', 'credit', v_referred_reward_paisa,
          'completed', v_reward_id,
          'referral-referred-reward:' || new.id::text,
          'Welcome reward for signing up with a referral code',
          jsonb_build_object(
            'inviter_user_id', v_inviter_id,
            'referral_code', v_referral_code,
            'reward_bdt', v_referred_reward_bdt,
            'reward_side', 'referred'
          ),
          'referral'
        )
        ON CONFLICT (user_id, idempotency_key) DO NOTHING
        RETURNING id INTO v_referred_transaction_id;

        IF v_referred_transaction_id IS NOT NULL THEN
          UPDATE public.wallet_accounts
          SET referral_balance_paisa = referral_balance_paisa + v_referred_reward_paisa,
              balance_paisa = balance_paisa + v_referred_reward_paisa,
              updated_at = now()
          WHERE user_id = new.id;
        END IF;

        UPDATE public.referral_rewards
        SET referred_transaction_id = v_referred_transaction_id
        WHERE id = v_reward_id;
      END IF;
    END IF;
  END IF;

  RETURN new;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_player_profile_for_new_user() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.admin_review_wallet_deposit(
  p_request_id uuid,
  p_approve boolean,
  p_note text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_request public.wallet_deposit_requests%ROWTYPE;
  v_referral public.referral_rewards%ROWTYPE;
  v_referral_transaction_id uuid;
BEGIN
  IF NOT public.is_admin_aal2() THEN
    RAISE EXCEPTION 'Elevated administrator access required';
  END IF;

  SELECT * INTO v_request
  FROM public.wallet_deposit_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Deposit request not found'; END IF;
  IF v_request.status <> 'pending' THEN RAISE EXCEPTION 'Deposit request has already been reviewed'; END IF;

  IF p_approve THEN
    INSERT INTO public.wallet_accounts(user_id)
    VALUES (v_request.user_id)
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE public.wallet_accounts
    SET deposit_balance_paisa = deposit_balance_paisa + v_request.amount_paisa,
        balance_paisa = balance_paisa + v_request.amount_paisa,
        updated_at = now()
    WHERE user_id = v_request.user_id;

    UPDATE public.wallet_transactions
    SET status = 'completed',
        description = 'Deposit approved by admin',
        balance_bucket = 'deposit'
    WHERE id = v_request.transaction_id AND status = 'pending';
    IF NOT FOUND THEN RAISE EXCEPTION 'Pending deposit ledger entry not found'; END IF;

    UPDATE public.wallet_deposit_requests
    SET status = 'approved',
        admin_note = p_note,
        reviewed_by = auth.uid(),
        reviewed_at = now()
    WHERE id = p_request_id;

    -- Lock the referral row so concurrent approvals cannot pay the inviter twice.
    SELECT * INTO v_referral
    FROM public.referral_rewards
    WHERE referred_user_id = v_request.user_id
      AND transaction_id IS NULL
      AND reward_paisa > 0
    FOR UPDATE;

    IF FOUND THEN
      INSERT INTO public.wallet_accounts(user_id)
      VALUES (v_referral.inviter_user_id)
      ON CONFLICT (user_id) DO NOTHING;

      INSERT INTO public.wallet_transactions(
        user_id, transaction_type, direction, amount_paisa, status,
        reference_id, idempotency_key, description, metadata, balance_bucket
      )
      VALUES (
        v_referral.inviter_user_id,
        'referral_reward',
        'credit',
        v_referral.reward_paisa,
        'completed',
        v_referral.id,
        'referral-inviter-deposit-reward:' || v_referral.referred_user_id::text,
        'Referral reward after the referred player first approved wallet deposit',
        jsonb_build_object(
          'referred_user_id', v_referral.referred_user_id,
          'referral_code', v_referral.referral_code,
          'reward_paisa', v_referral.reward_paisa,
          'reward_bdt', v_referral.reward_paisa / 100.0,
          'reward_side', 'inviter',
          'trigger', 'first_approved_deposit',
          'deposit_request_id', v_request.id
        ),
        'referral'
      )
      ON CONFLICT (user_id, idempotency_key) DO NOTHING
      RETURNING id INTO v_referral_transaction_id;

      IF v_referral_transaction_id IS NOT NULL THEN
        UPDATE public.wallet_accounts
        SET referral_balance_paisa = referral_balance_paisa + v_referral.reward_paisa,
            balance_paisa = balance_paisa + v_referral.reward_paisa,
            updated_at = now()
        WHERE user_id = v_referral.inviter_user_id;

        UPDATE public.referral_rewards
        SET transaction_id = v_referral_transaction_id
        WHERE id = v_referral.id
          AND transaction_id IS NULL;
      END IF;
    END IF;
  ELSE
    UPDATE public.wallet_transactions
    SET status = 'rejected',
        description = 'Deposit rejected by admin'
    WHERE id = v_request.transaction_id AND status = 'pending';

    UPDATE public.wallet_deposit_requests
    SET status = 'rejected',
        admin_note = p_note,
        reviewed_by = auth.uid(),
        reviewed_at = now()
    WHERE id = p_request_id;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_review_wallet_deposit(uuid, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_review_wallet_deposit(uuid, boolean, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
