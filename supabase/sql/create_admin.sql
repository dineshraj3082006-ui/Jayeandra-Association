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
            confirmation_token,
            recovery_token,
            email_change_token_new,
            email_change,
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
            '',
            '',
            '',
            '',
            '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
            '{"display_name":"Jayeandra Admin"}'::jsonb,
            NOW(),
            NOW()
        );
    ELSE
        UPDATE auth.users
        SET encrypted_password = crypt(admin_pass, gen_salt('bf')),
            email_confirmed_at = COALESCE(email_confirmed_at, NOW()),
            confirmation_token = COALESCE(confirmation_token, ''),
            recovery_token = COALESCE(recovery_token, ''),
            email_change_token_new = COALESCE(email_change_token_new, ''),
            email_change = COALESCE(email_change, ''),
            raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"provider":"email","providers":["email"],"role":"admin"}'::jsonb,
            updated_at = NOW()
        WHERE id = resolved_user_id;
    END IF;

    -- Repair nullable GoTrue string token columns if created by an older SQL script
    UPDATE auth.users
    SET confirmation_token = COALESCE(confirmation_token, ''),
        recovery_token = COALESCE(recovery_token, ''),
        email_change_token_new = COALESCE(email_change_token_new, ''),
        email_change = COALESCE(email_change, '')
    WHERE id = resolved_user_id;

    -- Ensure an email identity exists in auth.identities for GoTrue password sign-in
    INSERT INTO auth.identities (
        id,
        user_id,
        identity_data,
        provider,
        provider_id,
        last_sign_in_at,
        created_at,
        updated_at
    )
    SELECT
        gen_random_uuid(),
        resolved_user_id,
        jsonb_build_object('sub', resolved_user_id::text, 'email', LOWER(admin_email)),
        'email',
        resolved_user_id::text,
        NOW(),
        NOW(),
        NOW()
    WHERE NOT EXISTS (
        SELECT 1
        FROM auth.identities i
        WHERE i.user_id = resolved_user_id
          AND i.provider = 'email'
    );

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
