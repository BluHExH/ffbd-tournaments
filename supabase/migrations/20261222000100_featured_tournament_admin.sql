-- Preserve the existing singleton featured settings table and add dedicated invite-only squad slots.
INSERT INTO public.featured_tournament_settings(id, title, title_bn, tag, status, start_at, prize_pool, mode, map, cover, squads)
VALUES (true, 'Weekend Grand Squad', 'Weekend Grand Squad', 'SPECIAL', 'SPECIAL', now(), 0, 'Squad', 'Bermuda', NULL, '[]'::jsonb)
ON CONFLICT (id) DO NOTHING;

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

INSERT INTO public.featured_tournament_teams(slot_number)
SELECT n FROM generate_series(1, 12) AS n
ON CONFLICT (slot_number) DO NOTHING;

ALTER TABLE public.featured_tournament_teams ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public can read featured tournament teams" ON public.featured_tournament_teams;
CREATE POLICY "Public can read featured tournament teams"
  ON public.featured_tournament_teams FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Admins manage featured tournament teams" ON public.featured_tournament_teams;
CREATE POLICY "Admins manage featured tournament teams"
  ON public.featured_tournament_teams FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.featured_tournament_teams TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.featured_tournament_teams TO authenticated;
NOTIFY pgrst, 'reload schema';
