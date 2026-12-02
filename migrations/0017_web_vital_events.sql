CREATE TABLE IF NOT EXISTS public.web_vital_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  value double precision NOT NULL,
  rating text NOT NULL,
  navigation_type text NOT NULL,
  navigation_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT web_vital_events_name_check
    CHECK (name IN ('TTFB', 'FCP', 'LCP', 'CLS', 'INP')),
  CONSTRAINT web_vital_events_value_check
    CHECK (value >= 0 AND value <= 600000),
  CONSTRAINT web_vital_events_rating_check
    CHECK (rating IN ('good', 'needs-improvement', 'poor')),
  CONSTRAINT web_vital_events_navigation_type_check
    CHECK (navigation_type IN (
      'navigate',
      'reload',
      'back_forward',
      'back-forward',
      'prerender',
      'back-forward-cache',
      'restore',
      'soft-navigation'
    )),
  CONSTRAINT web_vital_events_navigation_url_check
    CHECK (
      navigation_url IS NULL
      OR (
        char_length(navigation_url) <= 256
        AND navigation_url NOT LIKE '%?%'
        AND navigation_url NOT LIKE '%#%'
      )
    )
);

ALTER TABLE public.web_vital_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.web_vital_events
  FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT ON public.web_vital_events TO service_role;

DROP POLICY IF EXISTS "Web Vitals can be inserted"
  ON public.web_vital_events;
CREATE POLICY "Web Vitals service insert"
  ON public.web_vital_events
  FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE INDEX IF NOT EXISTS web_vital_events_created_at_idx
  ON public.web_vital_events (created_at DESC);

CREATE INDEX IF NOT EXISTS web_vital_events_name_created_at_idx
  ON public.web_vital_events (name, created_at DESC);
