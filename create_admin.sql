-- ============================================================
-- SECURE ADMIN CREATION IN SUPABASE
-- Run this in Supabase -> SQL Editor -> New Query -> Run
-- ============================================================

-- Ensure pgcrypto extension is available for bcrypt hashing
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
DECLARE
    new_user_id UUID := gen_random_uuid();
    admin_email TEXT := 'jayeandraassociation@gmail.com';
    admin_pass TEXT := 'association@123';
BEGIN
    -- Check if user already exists in auth.users
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE email = admin_email) THEN
        INSERT INTO auth.users (
            instance_id,
            id,
            aud,
            role,
            email,
            encrypted_password,
            email_confirmed_at,
            raw_app_meta_data,
            raw_user_meta_data,
            created_at,
            updated_at
        ) VALUES (
            '00000000-0000-0000-0000-000000000000',
            new_user_id,
            'authenticated',
            'authenticated',
            admin_email,
            crypt(admin_pass, gen_salt('bf')),
            NOW(),
            '{"provider":"email","providers":["email"]}'::jsonb,
            '{"display_name":"Jayeandra Admin","role":"admin"}'::jsonb,
            NOW(),
            NOW()
        );

        -- Insert into public.members as Admin
        INSERT INTO public.members (
            user_id,
            member_id,
            name,
            email,
            phone,
            batch,
            school_group,
            role,
            is_active
        ) VALUES (
            new_user_id,
            'ADMIN001',
            'Jayeandra Admin',
            admin_email,
            '',
            'Staff/Admin',
            'Administration',
            'admin',
            TRUE
        )
        ON CONFLICT (member_id) DO UPDATE 
        SET role = 'admin', is_active = TRUE;

    ELSE
        -- If already in auth.users, update the password to association@123 and confirm email
        UPDATE auth.users
        SET encrypted_password = crypt(admin_pass, gen_salt('bf')),
            email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
            raw_user_meta_data = '{"display_name":"Jayeandra Admin","role":"admin"}'::jsonb,
            updated_at = NOW()
        WHERE email = admin_email;

        -- Ensure member record is set as admin
        UPDATE public.members
        SET role = 'admin', is_active = TRUE
        WHERE email = admin_email;
    END IF;
END $$;

