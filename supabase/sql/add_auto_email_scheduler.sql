-- ============================================================
-- AUTOMATIC WEEKLY EMAIL LOGS & DAILY CRON SCHEDULER
-- Run this in Supabase -> SQL Editor -> New Query -> Run
-- ============================================================

-- 1. Create notification_logs table (prevents duplicate emails per member/week/campaign)
CREATE TABLE IF NOT EXISTS public.notification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id TEXT NOT NULL,
    member_email TEXT NOT NULL,
    month INT NOT NULL,
    year INT NOT NULL,
    week_key TEXT NOT NULL,
    campaign_type TEXT NOT NULL, -- 'week_open' | 'due_reminder_2day'
    provider TEXT NOT NULL DEFAULT 'auto',
    status TEXT NOT NULL DEFAULT 'sent',
    provider_message_id TEXT,
    error_message TEXT,
    sent_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(member_id, month, year, week_key, campaign_type)
);

CREATE INDEX IF NOT EXISTS idx_notification_logs_period
ON public.notification_logs (year DESC, month DESC, week_key, campaign_type);

-- 2. Grant privileges cleanly
GRANT ALL ON TABLE public.notification_logs TO anon, authenticated, service_role;
ALTER TABLE public.notification_logs DISABLE ROW LEVEL SECURITY;

-- 3. Enable Realtime on notification_logs
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notification_logs;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================
-- OPTIONAL: 24/7 DAILY AUTOMATIC CRON INSIDE SUPABASE
-- Runs automatically every day at 09:00 AM IST (03:30 UTC).
-- Replace YOUR_SUPABASE_ANON_OR_SERVICE_KEY below before running the cron block,
-- or enable Extensions: pg_cron & pg_net in Supabase Dashboard -> Database -> Extensions.
-- ============================================================
-- CREATE EXTENSION IF NOT EXISTS pg_cron;
-- CREATE EXTENSION IF NOT EXISTS pg_net;
--
-- SELECT cron.unschedule('jayeandra-auto-weekly-emails')
-- WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'jayeandra-auto-weekly-emails');
--
-- SELECT cron.schedule(
--   'jayeandra-auto-weekly-emails',
--   '30 3 * * *',
--   $$
--   SELECT net.http_post(
--     url := 'https://msderwhvfqztqhfwcyjc.supabase.co/functions/v1/auto-weekly-emails',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'Authorization', 'Bearer YOUR_SUPABASE_SERVICE_ROLE_KEY'
--     ),
--     body := '{"campaignType": "auto"}'::jsonb
--   ) AS request_id;
--   $$
-- );
