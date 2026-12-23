-- ============================================================================
-- Local Migration (DO NOT AUTO-EXECUTE AGAINST PRODUCTION/STAGING)
-- Phase 4.1: Add YouTube Video Redirect URL Support to Alumni Events/Memories
-- ============================================================================

ALTER TABLE public.alumni_events
  ADD COLUMN IF NOT EXISTS video_url TEXT
    CHECK (video_url IS NULL OR char_length(video_url) <= 1000);
