-- Secure player polls with one vote per authenticated account.
BEGIN;

CREATE TABLE IF NOT EXISTS public.player_pools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 3 AND 120),
  question text NOT NULL CHECK (char_length(btrim(question)) BETWEEN 3 AND 500),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','closed')),
  expires_at timestamptz,
  results_published_at timestamptz,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.player_pool_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id uuid NOT NULL REFERENCES public.player_pools(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (char_length(btrim(label)) BETWEEN 1 AND 160),
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pool_id, id)
);

CREATE TABLE IF NOT EXISTS public.player_pool_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pool_id uuid NOT NULL,
  option_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT player_pool_votes_one_per_user UNIQUE (pool_id, user_id),
  CONSTRAINT player_pool_votes_option_belongs_to_pool
    FOREIGN KEY (pool_id, option_id)
    REFERENCES public.player_pool_options(pool_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_player_pools_status_created ON public.player_pools(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_player_pool_options_pool_sort ON public.player_pool_options(pool_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_player_pool_votes_pool_option ON public.player_pool_votes(pool_id, option_id);

ALTER TABLE public.player_pools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_pool_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_pool_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS player_pools_public_published_read ON public.player_pools;
CREATE POLICY player_pools_public_published_read ON public.player_pools
  FOR SELECT TO anon, authenticated USING (
    status = 'published' AND (expires_at IS NULL OR expires_at > now())
  );
DROP POLICY IF EXISTS player_pools_admin_all ON public.player_pools;
CREATE POLICY player_pools_admin_all ON public.player_pools
  FOR ALL TO authenticated USING (public.is_admin_aal2())
  WITH CHECK (public.is_admin_aal2());

DROP POLICY IF EXISTS player_pool_options_public_read ON public.player_pool_options;
CREATE POLICY player_pool_options_public_read ON public.player_pool_options
  FOR SELECT TO anon, authenticated USING (
    EXISTS (SELECT 1 FROM public.player_pools p
      WHERE p.id = pool_id AND p.status = 'published'
        AND (p.expires_at IS NULL OR p.expires_at > now()))
  );
DROP POLICY IF EXISTS player_pool_options_admin_all ON public.player_pool_options;
CREATE POLICY player_pool_options_admin_all ON public.player_pool_options
  FOR ALL TO authenticated USING (public.is_admin_aal2())
  WITH CHECK (public.is_admin_aal2());

DROP POLICY IF EXISTS player_pool_votes_own_read ON public.player_pool_votes;
CREATE POLICY player_pool_votes_own_read ON public.player_pool_votes
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS player_pool_votes_admin_read ON public.player_pool_votes;
CREATE POLICY player_pool_votes_admin_read ON public.player_pool_votes
  FOR SELECT TO authenticated USING (public.is_admin_aal2());

GRANT SELECT ON public.player_pools, public.player_pool_options TO anon, authenticated;
GRANT SELECT ON public.player_pool_votes TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.player_pools, public.player_pool_options TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.player_pool_votes FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.cast_player_pool_vote(p_pool_id uuid, p_option_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_pool public.player_pools%ROWTYPE;
  v_vote_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in is required to vote';
  END IF;

  SELECT * INTO v_pool
  FROM public.player_pools
  WHERE id = p_pool_id
  FOR UPDATE;

  IF NOT FOUND OR v_pool.status <> 'published' THEN
    RAISE EXCEPTION 'This poll is not accepting votes';
  END IF;
  IF v_pool.expires_at IS NOT NULL AND v_pool.expires_at <= now() THEN
    RAISE EXCEPTION 'This poll has expired';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.player_pool_options
    WHERE id = p_option_id AND pool_id = p_pool_id
  ) THEN
    RAISE EXCEPTION 'Invalid poll option';
  END IF;

  INSERT INTO public.player_pool_votes(pool_id, option_id, user_id)
  VALUES (p_pool_id, p_option_id, v_user_id)
  RETURNING id INTO v_vote_id;

  RETURN jsonb_build_object('vote_id', v_vote_id, 'pool_id', p_pool_id);
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'You have already voted in this poll';
END;
$function$;

REVOKE ALL ON FUNCTION public.cast_player_pool_vote(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cast_player_pool_vote(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_player_pool_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $function$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS player_pools_updated_at ON public.player_pools;
CREATE TRIGGER player_pools_updated_at BEFORE UPDATE ON public.player_pools
FOR EACH ROW EXECUTE FUNCTION public.set_player_pool_updated_at();

NOTIFY pgrst, 'reload schema';
COMMIT;