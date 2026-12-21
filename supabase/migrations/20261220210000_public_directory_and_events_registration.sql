-- ============================================================================
-- Local Migration (DO NOT AUTO-EXECUTE AGAINST PRODUCTION/STAGING)
-- Phase 4: Public Non-PII Alumni Directory + Events/Memories & Team Registration
-- ============================================================================

-- ── 1. Allow Public (anon) Execution of Safe Non-PII Directory RPC ───────────
-- public.get_member_directory() is SECURITY DEFINER and strictly selects only:
--   id, member_id, name, photo_url, batch, school_group, joining_date,
--   is_active, current_status, notes (zero email/phone/DOB/payment fields).
GRANT EXECUTE ON FUNCTION public.get_member_directory() TO anon, authenticated, service_role;

-- ── 2. Extend alumni_events for Memories vs Upcoming Events & Team Registration
ALTER TABLE public.alumni_events
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'memory'
    CHECK (category IN ('event', 'memory')),
  ADD COLUMN IF NOT EXISTS registration_open BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS max_team_size INT NOT NULL DEFAULT 5
    CHECK (max_team_size BETWEEN 1 AND 50),
  ADD COLUMN IF NOT EXISTS registration_deadline DATE;

CREATE INDEX IF NOT EXISTS idx_alumni_events_category_date
  ON public.alumni_events (category, is_featured DESC, event_date DESC NULLS LAST, created_at DESC);

-- Allow public visitors (anon) + authenticated users to read published events & memories
GRANT SELECT ON TABLE public.alumni_events TO anon, authenticated;
DROP POLICY IF EXISTS "Alumni events select authenticated" ON public.alumni_events;
DROP POLICY IF EXISTS "Alumni events select public" ON public.alumni_events;
CREATE POLICY "Alumni events select public"
  ON public.alumni_events
  FOR SELECT
  TO anon, authenticated
  USING (TRUE);

-- ── 3. Team Registrations Table for Events ──────────────────────────────────
CREATE TABLE IF NOT EXISTS public.alumni_event_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.alumni_events(id) ON DELETE CASCADE,
  team_name TEXT NOT NULL CHECK (char_length(btrim(team_name)) BETWEEN 2 AND 100),
  captain_name TEXT NOT NULL CHECK (char_length(btrim(captain_name)) BETWEEN 2 AND 120),
  captain_email TEXT NOT NULL CHECK (char_length(btrim(captain_email)) BETWEEN 5 AND 160),
  captain_phone TEXT NOT NULL CHECK (char_length(btrim(captain_phone)) BETWEEN 7 AND 25),
  batch TEXT CHECK (batch IS NULL OR char_length(batch) <= 40),
  team_size INT NOT NULL DEFAULT 1 CHECK (team_size BETWEEN 1 AND 50),
  member_names TEXT CHECK (member_names IS NULL OR char_length(member_names) <= 600),
  notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 400),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_alumni_event_team_name
  ON public.alumni_event_registrations (event_id, LOWER(BTRIM(team_name)));

CREATE INDEX IF NOT EXISTS idx_alumni_event_reg_event_created
  ON public.alumni_event_registrations (event_id, created_at DESC);

-- ── 4. Least-Privilege RLS & Safe Public Count RPC for Team Registrations ────
ALTER TABLE public.alumni_event_registrations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.alumni_event_registrations FROM PUBLIC, anon, authenticated;
GRANT INSERT ON TABLE public.alumni_event_registrations TO anon, authenticated;
GRANT SELECT, DELETE ON TABLE public.alumni_event_registrations TO authenticated;
GRANT ALL ON TABLE public.alumni_event_registrations TO service_role;

DROP POLICY IF EXISTS "Event registrations public insert open events" ON public.alumni_event_registrations;
CREATE POLICY "Event registrations public insert open events"
  ON public.alumni_event_registrations
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.alumni_events e
      WHERE e.id = event_id
        AND e.registration_open = TRUE
        AND (e.registration_deadline IS NULL OR e.registration_deadline >= CURRENT_DATE)
    )
    AND (user_id IS NULL OR user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Event registrations admin select" ON public.alumni_event_registrations;
CREATE POLICY "Event registrations admin select"
  ON public.alumni_event_registrations
  FOR SELECT
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Event registrations admin delete" ON public.alumni_event_registrations;
CREATE POLICY "Event registrations admin delete"
  ON public.alumni_event_registrations
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- Non-PII aggregated team counts per event
CREATE OR REPLACE FUNCTION public.get_event_registration_counts()
RETURNS TABLE (
  event_id UUID,
  team_count BIGINT
)
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog, public
AS $$
  SELECT r.event_id, COUNT(*)::BIGINT AS team_count
  FROM public.alumni_event_registrations r
  GROUP BY r.event_id;
$$;

REVOKE ALL ON FUNCTION public.get_event_registration_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_event_registration_counts() TO anon, authenticated, service_role;
