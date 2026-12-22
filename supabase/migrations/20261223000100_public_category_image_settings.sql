-- Allow public clients to read only the six category image settings.
DROP POLICY IF EXISTS category_images_public_read ON public.website_settings;
CREATE POLICY category_images_public_read ON public.website_settings
  FOR SELECT TO anon, authenticated
  USING (key IN (
    'category_image_br_match',
    'category_image_clash_squad',
    'category_image_lone_wolf',
    'category_image_cs_1v1_2v2',
    'category_image_lw_headshot',
    'category_image_cs_headshot'
  ));
