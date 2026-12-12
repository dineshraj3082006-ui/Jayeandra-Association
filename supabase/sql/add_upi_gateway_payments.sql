-- ============================================================
-- ADD RAZORPAY UPI GATEWAY & WEEKLY TRACKING TO SUPABASE
-- Run this in Supabase -> SQL Editor -> New Query -> Run
-- ============================================================

-- 1. Ensure weekly tracking & UPI metadata columns exist on public.payments
ALTER TABLE public.payments
ADD COLUMN IF NOT EXISTS weeks JSONB DEFAULT '{"w1":false,"w2":false,"w3":false,"w4":false}'::jsonb;

ALTER TABLE public.payments
ADD COLUMN IF NOT EXISTS razorpay_order_id TEXT;

ALTER TABLE public.payments
ADD COLUMN IF NOT EXISTS razorpay_payment_id TEXT;

ALTER TABLE public.payments
ADD COLUMN IF NOT EXISTS payment_method TEXT DEFAULT 'manual';

ALTER TABLE public.payments
ADD COLUMN IF NOT EXISTS upi_vpa TEXT;

-- 2. Backfill existing paid rows so all 4 weeks show paid
UPDATE public.payments
SET weeks = '{"w1":true,"w2":true,"w3":true,"w4":true}'::jsonb
WHERE is_paid = TRUE OR amount >= 100;

-- 3. Create payment_transactions table for itemized UPI receipts (₹25 weekly & ₹100 monthly)
CREATE TABLE IF NOT EXISTS public.payment_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id TEXT NOT NULL,
    member_name TEXT NOT NULL,
    month INT NOT NULL,
    year INT NOT NULL,
    amount NUMERIC NOT NULL,
    week_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
    gateway TEXT NOT NULL DEFAULT 'razorpay',
    mode TEXT NOT NULL DEFAULT 'test',
    razorpay_order_id TEXT,
    razorpay_payment_id TEXT UNIQUE,
    razorpay_signature TEXT,
    upi_vpa TEXT,
    status TEXT NOT NULL DEFAULT 'created',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    captured_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_member
ON public.payment_transactions (member_id, year DESC, month DESC);

CREATE INDEX IF NOT EXISTS idx_payment_tx_order
ON public.payment_transactions (razorpay_order_id);

-- 4. Grant table privileges consistently with members/payments
GRANT ALL ON TABLE public.payment_transactions TO anon, authenticated, service_role;
ALTER TABLE public.payment_transactions DISABLE ROW LEVEL SECURITY;

-- 5. Enable Realtime updates for payment_transactions (ignore if already added)
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_transactions;
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
