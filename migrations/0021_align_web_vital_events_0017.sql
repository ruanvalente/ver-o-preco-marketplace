-- Reapply migration 0017 as written (#132).
--
-- The live database still had the previous version of that file: the
-- policy "Web Vitals can be inserted" for anon and authenticated, and a
-- `navigation_type` CHECK accepting only 4 values (navigate, reload,
-- back_forward, prerender). The file is canonical, as decided and approved
-- on 03/12/2026: the policy must be "Web Vitals service insert" for
-- `service_role` only, and the CHECK must list the values from the file.
--
-- Note: issue #132 counts 9 values because its list repeats
-- `back_forward`. The file lists 8 distinct values, which are the ones
-- used here: navigate, reload, back_forward, back-forward, prerender,
-- back-forward-cache, restore, soft-navigation. The only value present in
-- the live rows today is `navigate`, so the new CHECK accepts every
-- existing row.
--
-- The table grant is also restated as in 0017 (and 0018): INSERT only for
-- `service_role`. That grant was already in place in the live database.
--
-- Issue: #132.
-- Apply with the Supabase SQL editor, or:
--   psql "$DATABASE_URL" -f migrations/0021_align_web_vital_events_0017.sql

DROP POLICY IF EXISTS "Web Vitals can be inserted"
  ON public.web_vital_events;
DROP POLICY IF EXISTS "Web Vitals service insert"
  ON public.web_vital_events;

CREATE POLICY "Web Vitals service insert"
  ON public.web_vital_events
  FOR INSERT
  TO service_role
  WITH CHECK (true);

REVOKE ALL ON public.web_vital_events
  FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT ON public.web_vital_events TO service_role;

ALTER TABLE public.web_vital_events
  DROP CONSTRAINT IF EXISTS web_vital_events_navigation_type_check;

ALTER TABLE public.web_vital_events
  ADD CONSTRAINT web_vital_events_navigation_type_check
  CHECK (navigation_type IN (
    'navigate',
    'reload',
    'back_forward',
    'back-forward',
    'prerender',
    'back-forward-cache',
    'restore',
    'soft-navigation'
  ));
