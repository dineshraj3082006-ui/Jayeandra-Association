-- ============================================================================
-- Local Prerequisite Migration (DO NOT AUTO-EXECUTE AGAINST PRODUCTION/STAGING)
-- Creates public.notification_logs safely with RLS enabled by default so
-- 20261212150000_registration_profile_and_phase1_rls.sql can execute cleanly.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notification_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id TEXT NOT NULL,
  member_email TEXT NOT NULL,
  month INT NOT NULL,
  year INT NOT NULL,
  week_key TEXT NOT NULL,
  campaign_type TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'auto',
  status TEXT NOT NULL DEFAULT 'sent',
  provider_message_id TEXT,
  error_message TEXT,
  sent_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(member_id, month, year, week_key, campaign_type)
);

CREATE INDEX IF NOT EXISTS idx_notification_logs_period
  ON public.notification_logs (year DESC, month DESC, week_key, campaign_type);

ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notification_logs;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
