-- ============================================================================
-- ADMIN ACCOUNT PROVISIONING TEMPLATE (MANUAL USE IN SUPABASE SQL EDITOR)
-- SECURITY: Never replace these placeholders with real credentials in Git!
-- Replace the placeholders ONLY inside the Supabase Dashboard SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
DECLARE
    new_user_id UUID := gen_random_uuid();
    admin_email TEXT := 'replace-with-admin-email@example.com';
    admin_pass  TEXT := 'REPLACE_WITH_STRONG_PASSWORD';
    resolved_user_id UUID;
BEGIN
    IF admin_email LIKE 'replace-with-%' OR admin_pass LIKE 'REPLACE_WITH_%' THEN
        RAISE EXCEPTION 'Replace admin_email and admin_pass placeholders in the SQL Editor before executing.';
    END IF;

    SELECT id INTO resolved_user_id
    FROM auth.users
    WHERE LOWER(email) = LOWER(admin_email)
    LIMIT 1;

    IF resolved_user_id IS NULL THEN
        resolved_user_id := new_user_id;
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
            resolved_user_id,
            'authenticated',
            'authenticated',
            LOWER(admin_email),
            crypt(admin_pass, gen_salt('bf')),
            NOW(),
            '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
            '{"display_name":"Jayeandra Admin"}'::jsonb,
            NOW(),
            NOW()
        );
    ELSE
        UPDATE auth.users
        SET encrypted_password = crypt(admin_pass, gen_salt('bf')),
            email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
            raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb,
            updated_at = NOW()
        WHERE id = resolved_user_id;
    END IF;

    -- Authoritative server-side admin allowlist (used by Phase 1.1 is_admin() RPC/RLS)
    INSERT INTO public.admin_users (user_id, email, is_active, revoked_at, revoked_reason)
    VALUES (resolved_user_id, LOWER(admin_email), TRUE, NULL, NULL)
    ON CONFLICT (email) DO UPDATE
    SET user_id = EXCLUDED.user_id,
        is_active = TRUE,
        revoked_at = NULL,
        revoked_reason = NULL,
        updated_at = NOW();
END $$;
