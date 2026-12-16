-- Support separate rewards for the inviter and the newly referred player.
BEGIN;

ALTER TABLE public.referral_rewards
  ADD COLUMN IF NOT EXISTS referred_reward_paisa bigint NOT NULL DEFAULT 0
    CHECK (referred_reward_paisa >= 0),
  ADD COLUMN IF NOT EXISTS referred_transaction_id uuid
    REFERENCES public.wallet_transactions(id);

INSERT INTO public.website_settings(key, value, description)
VALUES
  ('referral_inviter_reward_bdt', '10', 'BDT reward credited to the inviter for each successful referred signup. Non-withdrawable.'),
  ('referral_referred_reward_bdt', '5', 'BDT welcome reward credited to the newly referred player after a successful signup. Non-withdrawable.')
ON CONFLICT (key) DO NOTHING;

-- Keep the legacy single-reward setting synchronized for older admin tooling.
UPDATE public.website_settings
SET value = COALESCE(
  (SELECT value FROM public.website_settings WHERE key = 'referral_inviter_reward_bdt'),
  '10'
),
description = 'Legacy compatibility setting. Use the separate inviter and referred-player reward controls.'
WHERE key = 'referral_reward_bdt';

DROP POLICY IF EXISTS ticker_notice_public_read ON public.website_settings;
CREATE POLICY ticker_notice_public_read ON public.website_settings
  FOR SELECT TO anon, authenticated
  USING (
    key = ANY (ARRAY[
      'ticker_notice',
      'platform_rules',
      'payment_bkash_number',
      'payment_nagad_number',
      'payment_rocket_number',
      'referral_inviter_reward_bdt',
      'referral_referred_reward_bdt'
    ])
  );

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
  v_inviter_transaction_id uuid;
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

      -- One successful referred signup creates one immutable reward record
      -- and two independently idempotent credits, one for each account.
      IF v_reward_id IS NOT NULL THEN
        INSERT INTO public.wallet_accounts(user_id)
        VALUES (v_inviter_id), (new.id)
        ON CONFLICT (user_id) DO NOTHING;

        IF v_inviter_reward_paisa > 0 THEN
          INSERT INTO public.wallet_transactions(
            user_id, transaction_type, direction, amount_paisa, status,
            reference_id, idempotency_key, description, metadata, balance_bucket
          )
          VALUES (
            v_inviter_id, 'referral_reward', 'credit', v_inviter_reward_paisa,
            'completed', v_reward_id,
            'referral-inviter-reward:' || new.id::text,
            'Referral reward for inviting a successful signup',
            jsonb_build_object(
              'referred_user_id', new.id,
              'referral_code', v_referral_code,
              'reward_bdt', v_inviter_reward_bdt,
              'reward_side', 'inviter'
            ),
            'referral'
          )
          ON CONFLICT (user_id, idempotency_key) DO NOTHING
          RETURNING id INTO v_inviter_transaction_id;

          IF v_inviter_transaction_id IS NOT NULL THEN
            UPDATE public.wallet_accounts
            SET referral_balance_paisa = referral_balance_paisa + v_inviter_reward_paisa,
                balance_paisa = balance_paisa + v_inviter_reward_paisa,
                updated_at = now()
            WHERE user_id = v_inviter_id;
          END IF;
        END IF;

        IF v_referred_reward_paisa > 0 THEN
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
        END IF;

        UPDATE public.referral_rewards
        SET transaction_id = v_inviter_transaction_id,
            referred_transaction_id = v_referred_transaction_id
        WHERE id = v_reward_id;
      END IF;
    END IF;
  END IF;

  RETURN new;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_player_profile_for_new_user() FROM PUBLIC;

COMMIT;
