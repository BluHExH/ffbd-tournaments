-- Store Bengali equivalents for tournament rules and organizer content.
BEGIN;

ALTER TABLE public.tournament_content
  ADD COLUMN IF NOT EXISTS rules_bn jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS banned_items_bn jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS organizer_note_bn text,
  ADD COLUMN IF NOT EXISTS matches_description_bn text;

INSERT INTO public.website_settings(key, value, description)
VALUES (
  'platform_rules_bn',
  'সবার সঙ্গে ন্যায্যভাবে খেলুন। হ্যাক, চিট, এমুলেটর বা অন্যায়ভাবে দলবদ্ধ হওয়া নিষিদ্ধ। টুর্নামেন্ট রুমের নির্দেশনা মেনে চলুন। ফলাফল যাচাইয়ের পর অ্যাডমিনের সিদ্ধান্ত চূড়ান্ত।',
  'বাংলা ভাষায় প্ল্যাটফর্মের নিয়ম।'
)
ON CONFLICT (key) DO NOTHING;

COMMIT;
NOTIFY pgrst, 'reload schema';
