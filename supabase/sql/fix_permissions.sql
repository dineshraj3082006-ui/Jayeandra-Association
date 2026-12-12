-- ============================================================
-- FIX PERMISSIONS FOR JAYEANDRA ALUMNI DATABASE
-- Run this in Supabase -> SQL Editor -> New Query -> Run
-- ============================================================

-- 1. Grant full table privileges to anon (public) and authenticated roles
GRANT ALL ON TABLE public.members TO anon, authenticated, service_role;
GRANT ALL ON TABLE public.payments TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- 2. Disable Row Level Security (RLS) to remove all permission blocks
ALTER TABLE public.members DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments DISABLE ROW LEVEL SECURITY;

