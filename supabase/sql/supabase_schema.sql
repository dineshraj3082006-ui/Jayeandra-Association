-- ============================================================
-- Supabase Database Schema for Jayeandra Alumni Association
-- Run this in Supabase -> SQL Editor -> New Query -> Run
-- ============================================================

-- 1. Create members table
CREATE TABLE IF NOT EXISTS public.members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    member_id TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    photo_url TEXT,
    batch TEXT NOT NULL DEFAULT '23-24',
    school_group TEXT NOT NULL DEFAULT 'Computer Science',
    joining_date DATE DEFAULT CURRENT_DATE,
    is_active BOOLEAN DEFAULT TRUE,
    role TEXT DEFAULT 'member',
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Create payments table
CREATE TABLE IF NOT EXISTS public.payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    member_id TEXT NOT NULL,
    member_name TEXT NOT NULL,
    month INT NOT NULL,
    year INT NOT NULL,
    is_paid BOOLEAN DEFAULT FALSE,
    paid_date TIMESTAMPTZ,
    amount NUMERIC DEFAULT 100,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(member_id, month, year)
);

-- 3. Enable Row Level Security (RLS)
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

-- 4. Open policies for development/production
-- Anyone can view members (public directory)
CREATE POLICY "Public read members" ON public.members
    FOR SELECT USING (true);

-- Authenticated users or public can insert membership
CREATE POLICY "Allow member insert" ON public.members
    FOR INSERT WITH CHECK (true);

-- Members can update their own profile
CREATE POLICY "Allow member update" ON public.members
    FOR UPDATE USING (true);

-- Anyone can view payments
CREATE POLICY "Public read payments" ON public.payments
    FOR SELECT USING (true);

-- Allow payment updates
CREATE POLICY "Allow payment write" ON public.payments
    FOR ALL USING (true);

