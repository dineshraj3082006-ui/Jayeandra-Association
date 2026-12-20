-- ============================================================================
-- Local Migration (DO NOT AUTO-EXECUTE AGAINST PRODUCTION/STAGING)
-- Phase 3: Authenticated Alumni Group Chat & Admin Event Photo Showcase
-- ============================================================================

-- ── 1. Admin-Managed Campus Event Photos ────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.alumni_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 140),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 600),
  event_date DATE,
  location TEXT CHECK (location IS NULL OR char_length(location) <= 120),
  image_url TEXT NOT NULL,
  storage_path TEXT,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alumni_events_featured_created
  ON public.alumni_events (is_featured DESC, event_date DESC NULLS LAST, created_at DESC);

-- ── 2. Authenticated Alumni Group Chat Messages ─────────────────────────────
CREATE TABLE IF NOT EXISTS public.alumni_chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_member_id TEXT,
  sender_name TEXT NOT NULL CHECK (char_length(btrim(sender_name)) BETWEEN 1 AND 120),
  sender_batch TEXT,
  sender_role TEXT NOT NULL DEFAULT 'member' CHECK (sender_role IN ('member', 'admin')),
  message TEXT NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alumni_chat_created_at
  ON public.alumni_chat_messages (created_at DESC);

-- ── 3. Row-Level Security & Least-Privilege Grants ──────────────────────────
ALTER TABLE public.alumni_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alumni_chat_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.alumni_events FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.alumni_chat_messages FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.alumni_events FROM authenticated;
REVOKE ALL ON TABLE public.alumni_chat_messages FROM authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.alumni_events TO authenticated;
GRANT ALL ON TABLE public.alumni_events TO service_role;
GRANT SELECT, INSERT, DELETE ON TABLE public.alumni_chat_messages TO authenticated;
GRANT ALL ON TABLE public.alumni_chat_messages TO service_role;

DROP POLICY IF EXISTS "Alumni events select authenticated" ON public.alumni_events;
DROP POLICY IF EXISTS "Alumni events admin insert" ON public.alumni_events;
DROP POLICY IF EXISTS "Alumni events admin update" ON public.alumni_events;
DROP POLICY IF EXISTS "Alumni events admin delete" ON public.alumni_events;

-- Active members & verified admins can view campus event photos
CREATE POLICY "Alumni events select authenticated"
  ON public.alumni_events
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND (
      public.is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.members m
        WHERE m.is_active = TRUE
          AND (
            m.user_id = auth.uid()
            OR (
              m.user_id IS NULL
              AND LOWER(BTRIM(m.email)) = LOWER(BTRIM(COALESCE(auth.jwt() ->> 'email', '')))
            )
          )
      )
    )
  );

-- Only verified administrators may create, edit, feature, or remove event photos
CREATE POLICY "Alumni events admin insert"
  ON public.alumni_events
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

CREATE POLICY "Alumni events admin update"
  ON public.alumni_events
  FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "Alumni events admin delete"
  ON public.alumni_events
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Alumni chat select authenticated" ON public.alumni_chat_messages;
DROP POLICY IF EXISTS "Alumni chat insert active member or admin" ON public.alumni_chat_messages;
DROP POLICY IF EXISTS "Alumni chat delete owner or admin" ON public.alumni_chat_messages;

-- Signed-in active members and admins can read the group chat
CREATE POLICY "Alumni chat select authenticated"
  ON public.alumni_chat_messages
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IS NOT NULL
    AND (
      public.is_admin()
      OR EXISTS (
        SELECT 1
        FROM public.members m
        WHERE m.is_active = TRUE
          AND (
            m.user_id = auth.uid()
            OR (
              m.user_id IS NULL
              AND LOWER(BTRIM(m.email)) = LOWER(BTRIM(COALESCE(auth.jwt() ->> 'email', '')))
            )
          )
      )
    )
  );

-- Signed-in active members and admins can send messages strictly as themselves
CREATE POLICY "Alumni chat insert active member or admin"
  ON public.alumni_chat_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND sender_user_id = auth.uid()
    AND char_length(btrim(message)) BETWEEN 1 AND 500
    AND (
      (public.is_admin() AND sender_role = 'admin')
      OR (
        sender_role = 'member'
        AND EXISTS (
          SELECT 1
          FROM public.members m
          WHERE m.is_active = TRUE
            AND (
              m.user_id = auth.uid()
              OR (
                m.user_id IS NULL
                AND LOWER(BTRIM(m.email)) = LOWER(BTRIM(COALESCE(auth.jwt() ->> 'email', '')))
              )
            )
        )
      )
    )
  );

-- Message authors or verified admins can delete messages
CREATE POLICY "Alumni chat delete owner or admin"
  ON public.alumni_chat_messages
  FOR DELETE
  TO authenticated
  USING (
    public.is_admin()
    OR sender_user_id = auth.uid()
  );

-- ── 4. Public Read / Admin-Write Storage Bucket for Event Photos ────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'event-photos',
  'event-photos',
  TRUE,
  4194304,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Event photos public read" ON storage.objects;
DROP POLICY IF EXISTS "Event photos admin insert" ON storage.objects;
DROP POLICY IF EXISTS "Event photos admin update" ON storage.objects;
DROP POLICY IF EXISTS "Event photos admin delete" ON storage.objects;

CREATE POLICY "Event photos public read"
  ON storage.objects
  FOR SELECT
  TO public
  USING (bucket_id = 'event-photos');

CREATE POLICY "Event photos admin insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'event-photos' AND public.is_admin());

CREATE POLICY "Event photos admin update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (bucket_id = 'event-photos' AND public.is_admin())
  WITH CHECK (bucket_id = 'event-photos' AND public.is_admin());

CREATE POLICY "Event photos admin delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (bucket_id = 'event-photos' AND public.is_admin());

-- ── 5. Enable Supabase Realtime if publication exists ───────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.alumni_chat_messages;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
    BEGIN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.alumni_events;
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
