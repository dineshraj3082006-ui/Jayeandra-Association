-- ============================================================
-- ADD WEEKLY PAYMENTS SUPPORT TO SUPABASE PAYMENTS TABLE
-- Run this in Supabase -> SQL Editor -> New Query -> Run
-- ============================================================

-- 1. Add 'weeks' JSONB column to payments table
ALTER TABLE public.payments 
ADD COLUMN IF NOT EXISTS weeks JSONB DEFAULT '{"w1":false,"w2":false,"w3":false,"w4":false}'::jsonb;

-- 2. Backfill existing paid payments to mark all 4 weeks as paid
UPDATE public.payments
SET weeks = '{"w1":true,"w2":true,"w3":true,"w4":true}'::jsonb
WHERE is_paid = TRUE OR amount >= 100;

-- 3. Confirm column is ready
SELECT id, member_id, member_name, month, year, is_paid, amount, weeks 
FROM public.payments 
LIMIT 5;
