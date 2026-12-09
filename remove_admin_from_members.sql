-- ============================================================
-- Remove Admin row from public.members so only Alumni students
-- appear in the Members directory table.
-- (The admin account still exists in auth.users for login!)
-- ============================================================

DELETE FROM public.members 
WHERE role = 'admin' 
   OR member_id = 'ADMIN001' 
   OR email = 'jayeandraassociation@gmail.com';

