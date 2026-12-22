-- Dedicated, invite-only homepage featured tournament configuration.
CREATE TABLE IF NOT EXISTS public.featured_tournament_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  title text NOT NULL DEFAULT 'Weekend Grand Squad',
  title_bn text NOT NULL DEFAULT 'Weekend Grand Squad',
  tag text NOT NULL DEFAULT 'SPECIAL',
  status text NOT NULL DEFAULT 'SPECIAL',
  start_at timestamptz NOT NULL DEFAULT now(),
  prize_pool bigint NOT NULL DEFAULT 0 CHECK (prize_pool >= 0),
  mode text NOT NULL DEFAULT 'Squad',
  map text NOT NULL DEFAULT 'Bermuda',
  cover text,
  squads jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(squads) = 'array'),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.featured_tournament_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS featured_tournament_public_read ON public.featured_tournament_settings;
DROP POLICY IF EXISTS featured_tournament_admin_manage ON public.featured_tournament_settings;
CREATE POLICY featured_tournament_public_read ON public.featured_tournament_settings
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY featured_tournament_admin_manage ON public.featured_tournament_settings
  FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
GRANT SELECT ON public.featured_tournament_settings TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.featured_tournament_settings TO authenticated;
INSERT INTO public.featured_tournament_settings (id, title, title_bn, tag, status, squads)
VALUES (true, 'Weekend Grand Squad', 'Weekend Grand Squad', 'SPECIAL', 'SPECIAL',
  (SELECT jsonb_agg(jsonb_build_object('slot', n, 'teamName', '', 'iglName', '', 'player2', '', 'player3', '', 'player4', ''))
   FROM generate_series(1,12) n))
ON CONFLICT (id) DO NOTHING;
