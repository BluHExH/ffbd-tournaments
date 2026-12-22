-- Dedicated, non-joinable featured tournament managed separately from public tournaments.
CREATE TABLE IF NOT EXISTS public.featured_tournament_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  singleton_key text NOT NULL UNIQUE DEFAULT 'primary' CHECK (singleton_key = 'primary'),
  title text NOT NULL DEFAULT 'Weekend Grand Squad',
  title_bn text NOT NULL DEFAULT 'Weekend Grand Squad',
  team_name text NOT NULL DEFAULT '',
  start_at timestamptz,
  tag text NOT NULL DEFAULT 'SPECIAL',
  status text NOT NULL DEFAULT 'SPECIAL',
  cover text,
  description text NOT NULL DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.featured_tournament_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_number integer NOT NULL UNIQUE CHECK (slot_number BETWEEN 1 AND 12),
  team_name text NOT NULL DEFAULT '',
  igl_name text NOT NULL DEFAULT '',
  player_2 text NOT NULL DEFAULT '',
  player_3 text NOT NULL DEFAULT '',
  player_4 text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.featured_tournament_settings(singleton_key)
VALUES ('primary') ON CONFLICT (singleton_key) DO NOTHING;
INSERT INTO public.featured_tournament_teams(slot_number)
SELECT n FROM generate_series(1,12) AS n
ON CONFLICT (slot_number) DO NOTHING;

ALTER TABLE public.featured_tournament_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.featured_tournament_teams ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can read active featured tournament" ON public.featured_tournament_settings;
CREATE POLICY "Public can read active featured tournament" ON public.featured_tournament_settings
  FOR SELECT TO anon, authenticated USING (is_active OR public.is_admin_aal2());
DROP POLICY IF EXISTS "Admins manage featured tournament settings" ON public.featured_tournament_settings;
CREATE POLICY "Admins manage featured tournament settings" ON public.featured_tournament_settings
  FOR ALL TO authenticated USING (public.is_admin_aal2()) WITH CHECK (public.is_admin_aal2());
DROP POLICY IF EXISTS "Public can read featured tournament teams" ON public.featured_tournament_teams;
CREATE POLICY "Public can read featured tournament teams" ON public.featured_tournament_teams
  FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Admins manage featured tournament teams" ON public.featured_tournament_teams;
CREATE POLICY "Admins manage featured tournament teams" ON public.featured_tournament_teams
  FOR ALL TO authenticated USING (public.is_admin_aal2()) WITH CHECK (public.is_admin_aal2());
GRANT SELECT ON public.featured_tournament_settings, public.featured_tournament_teams TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.featured_tournament_settings, public.featured_tournament_teams TO authenticated;
NOTIFY pgrst, 'reload schema';
