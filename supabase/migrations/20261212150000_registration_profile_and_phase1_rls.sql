-- ============================================================================
-- Local Migration (DO NOT AUTO-EXECUTE AGAINST PRODUCTION/STAGING)
-- Phase 1 + Phase 1.1: Member Profile Schema, Privacy-Preserving Directory,
-- Concurrency-Safe Member IDs, Revocable Admin Authorization & Strict RLS
-- ============================================================================

-- ── 1. Extend public.members with nullable academic & professional fields ──
ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS current_status TEXT,
  ADD COLUMN IF NOT EXISTS institution_name TEXT,
  ADD COLUMN IF NOT EXISTS degree TEXT,
  ADD COLUMN IF NOT EXISTS department TEXT,
  ADD COLUMN IF NOT EXISTS current_year_of_study TEXT,
  ADD COLUMN IF NOT EXISTS expected_graduation_year TEXT,
  ADD COLUMN IF NOT EXISTS register_number TEXT,
  ADD COLUMN IF NOT EXISTS college_location TEXT,
  ADD COLUMN IF NOT EXISTS company_name TEXT,
  ADD COLUMN IF NOT EXISTS job_title TEXT,
  ADD COLUMN IF NOT EXISTS industry TEXT,
  ADD COLUMN IF NOT EXISTS work_location TEXT,
  ADD COLUMN IF NOT EXISTS business_name TEXT,
  ADD COLUMN IF NOT EXISTS business_category TEXT,
  ADD COLUMN IF NOT EXISTS profession TEXT,
  ADD COLUMN IF NOT EXISTS startup_name TEXT,
  ADD COLUMN IF NOT EXISTS specialization TEXT,
  ADD COLUMN IF NOT EXISTS skills TEXT,
  ADD COLUMN IF NOT EXISTS preferred_job_domain TEXT,
  ADD COLUMN IF NOT EXISTS current_occupation TEXT,
  ADD COLUMN IF NOT EXISTS additional_description TEXT,
  ADD COLUMN IF NOT EXISTS professional_website TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'members_current_status_check'
      AND conrelid = 'public.members'::regclass
  ) THEN
    ALTER TABLE public.members
      ADD CONSTRAINT members_current_status_check
      CHECK (
        current_status IS NULL OR current_status IN (
          'Student',
          'Employee',
          'Self-employed / Business Owner',
          'Entrepreneur',
          'Freelancer',
          'Looking for Opportunities',
          'Other'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_members_current_status
  ON public.members (current_status);

CREATE INDEX IF NOT EXISTS idx_members_user_id
  ON public.members (user_id);

-- ── 2. Authoritative Server-Managed Admin Allowlist (with revocation state) ─
CREATE TABLE IF NOT EXISTS public.admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  revoked_at TIMESTAMPTZ,
  revoked_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed existing legitimate admin accounts (only active verified server admins)
INSERT INTO public.admin_users (user_id, email, is_active)
SELECT au.id, LOWER(BTRIM(au.email)), TRUE
FROM auth.users au
WHERE COALESCE(au.raw_app_meta_data ->> 'role', '') = 'admin'
ON CONFLICT (email) DO UPDATE
SET user_id = COALESCE(public.admin_users.user_id, EXCLUDED.user_id);

INSERT INTO public.admin_users (user_id, email, is_active)
SELECT
  COALESCE(m.user_id, au.id),
  LOWER(BTRIM(m.email)),
  m.is_active
FROM public.members m
LEFT JOIN auth.users au ON LOWER(BTRIM(au.email)) = LOWER(BTRIM(m.email))
WHERE m.role = 'admin' AND COALESCE(BTRIM(m.email), '') <> ''
ON CONFLICT (email) DO UPDATE
SET user_id = COALESCE(public.admin_users.user_id, EXCLUDED.user_id);

-- ── 3. Authoritative Administrator Role Check (Single Source of Truth) ──────
-- Never trusts user_metadata.role and rejects revoked/deactivated admins even
-- if an existing JWT still contains stale app_metadata.role = 'admin'.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  uid UUID := auth.uid();
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN TRUE;
  END IF;

  IF uid IS NULL THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.admin_users au
    WHERE au.user_id = uid
      AND au.is_active = TRUE
      AND au.revoked_at IS NULL
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE SQL
SECURITY DEFINER
STABLE
SET search_path = pg_catalog, public
AS $$
  SELECT CASE WHEN public.is_admin() THEN 'admin' ELSE 'member' END;
$$;

-- ── 4. Concurrency-Safe Member ID Sequence Generator ────────────────────────
CREATE SEQUENCE IF NOT EXISTS public.member_id_seq
  AS BIGINT
  START WITH 1
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

DO $$
DECLARE
  existing_max BIGINT := 0;
  seq_last BIGINT := 0;
  seq_called BOOLEAN := FALSE;
BEGIN
  SELECT COALESCE(MAX(sub.seq), 0)
  INTO existing_max
  FROM (
    SELECT (pg_catalog.regexp_match(member_id, '^ALM(\d+)$', 'i'))[1]::BIGINT AS seq
    FROM public.members
    WHERE member_id ~* '^ALM\d+$'
    UNION ALL
    SELECT (pg_catalog.regexp_match(member_id, '^ALM(\d+)$', 'i'))[1]::BIGINT AS seq
    FROM public.payments
    WHERE member_id ~* '^ALM\d+$'
  ) sub
  WHERE sub.seq < 1000;

  SELECT last_value, is_called
  INTO seq_last, seq_called
  FROM public.member_id_seq;

  IF existing_max > 0 AND (NOT seq_called OR existing_max > seq_last) THEN
    PERFORM pg_catalog.setval('public.member_id_seq', existing_max, TRUE);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.next_member_id()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  seq_num BIGINT;
  candidate TEXT;
BEGIN
  IF auth.uid() IS NULL AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Authentication required to generate member ID.';
  END IF;

  LOOP
    seq_num := pg_catalog.nextval('public.member_id_seq');
    candidate := 'ALM' || pg_catalog.lpad(seq_num::TEXT, 3, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.members m WHERE m.member_id = candidate
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.payments p WHERE p.member_id = candidate
    );
  END LOOP;

  RETURN candidate;
END;
$$;

-- ── 5. Safe Account Linking Requiring Verified Auth Email Ownership ─────────
CREATE OR REPLACE FUNCTION public.link_my_member_profile()
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  uid UUID := auth.uid();
  auth_email TEXT;
  auth_confirmed TIMESTAMPTZ;
  linked_id UUID;
BEGIN
  IF uid IS NULL THEN
    RETURN NULL;
  END IF;

  -- Check if already linked to this authenticated user
  SELECT m.id
  INTO linked_id
  FROM public.members m
  WHERE m.user_id = uid
  LIMIT 1;

  IF linked_id IS NOT NULL THEN
    RETURN linked_id;
  END IF;

  -- Read authoritative email + verification status directly from auth.users
  SELECT LOWER(pg_catalog.btrim(au.email)), au.email_confirmed_at
  INTO auth_email, auth_confirmed
  FROM auth.users au
  WHERE au.id = uid;

  IF auth_email IS NULL OR auth_email = '' OR auth_confirmed IS NULL THEN
    RAISE EXCEPTION 'Verified email ownership is required before linking a member profile.';
  END IF;

  PERFORM pg_catalog.set_config('app.linking_member_profile', '1', TRUE);

  UPDATE public.members
  SET user_id = uid,
      updated_at = NOW()
  WHERE id = (
    SELECT m.id
    FROM public.members m
    WHERE m.user_id IS NULL
      AND m.role = 'member'
      AND LOWER(pg_catalog.btrim(m.email)) = auth_email
    ORDER BY m.created_at ASC
    LIMIT 1
  )
  RETURNING id INTO linked_id;

  RETURN linked_id;
END;
$$;

-- ── 6. Trigger Protecting All Administrator-Controlled Member Fields ─────────
-- Note on existing approval workflow:
-- Existing schema defaults is_active = TRUE and registration immediately joins
-- members. Self-registration sets is_active = TRUE on INSERT, while ordinary
-- members can NEVER change is_active, role, member_id, user_id, email, joining_date,
-- id, or created_at on UPDATE (reserving deactivation/reactivation strictly for Admins).
CREATE OR REPLACE FUNCTION public.enforce_member_update_security()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  is_safe_link BOOLEAN := (pg_catalog.current_setting('app.linking_member_profile', true) = '1');
BEGIN
  IF auth.role() = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.role IS DISTINCT FROM 'member' THEN
      RAISE EXCEPTION 'Forbidden: Self-registration cannot assign non-member role.';
    END IF;
    IF NEW.is_active IS NOT NULL AND NEW.is_active IS DISTINCT FROM TRUE THEN
      RAISE EXCEPTION 'Forbidden: Invalid activation status on self-registration.';
    END IF;
    IF auth.uid() IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Forbidden: Member profile must belong to the authenticated user.';
    END IF;

    NEW.role := 'member';
    NEW.is_active := TRUE;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Forbidden: Cannot modify member primary ID.';
    END IF;
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Forbidden: Cannot modify membership role.';
    END IF;
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Forbidden: Cannot modify membership active status.';
    END IF;
    IF NEW.member_id IS DISTINCT FROM OLD.member_id THEN
      RAISE EXCEPTION 'Forbidden: Cannot modify member_id.';
    END IF;
    IF NEW.joining_date IS DISTINCT FROM OLD.joining_date THEN
      RAISE EXCEPTION 'Forbidden: Cannot modify joining_date.';
    END IF;
    IF NEW.email IS DISTINCT FROM OLD.email THEN
      RAISE EXCEPTION 'Forbidden: Cannot modify registered email directly.';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Forbidden: Cannot modify created_at.';
    END IF;
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      IF NOT (is_safe_link AND OLD.user_id IS NULL AND NEW.user_id = auth.uid()) THEN
        RAISE EXCEPTION 'Forbidden: Cannot reassign user_id.';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_member_update_security ON public.members;
CREATE TRIGGER trg_enforce_member_update_security
  BEFORE INSERT OR UPDATE ON public.members
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_member_update_security();

-- ── 7. Privacy-Preserving Member Directory RPC (No PII / No Payment Data) ────
CREATE OR REPLACE FUNCTION public.get_member_directory()
RETURNS TABLE (
  id UUID,
  member_id TEXT,
  name TEXT,
  photo_url TEXT,
  batch TEXT,
  school_group TEXT,
  joining_date DATE,
  is_active BOOLEAN,
  current_status TEXT,
  notes TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF auth.uid() IS NULL AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Authentication required to view alumni directory.';
  END IF;

  RETURN QUERY
  SELECT
    m.id,
    m.member_id,
    m.name,
    m.photo_url,
    m.batch,
    m.school_group,
    m.joining_date,
    m.is_active,
    m.current_status,
    m.notes
  FROM public.members m
  WHERE m.is_active = TRUE
    AND m.role = 'member'
    AND m.member_id <> 'ADMIN001'
  ORDER BY m.member_id ASC;
END;
$$;

-- ── 8. Aggregate Payment Status Overview RPC (Protects Other Members' Amounts) ─
CREATE OR REPLACE FUNCTION public.get_payment_status_overview(p_month INT, p_year INT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  uid UUID := auth.uid();
  caller_member_id TEXT;
  total_members INT := 0;
  full_paid_count INT := 0;
  partial_paid_count INT := 0;
  unpaid_count INT := 0;
  total_collected NUMERIC := 0;
  my_payment JSONB := NULL;
  member_statuses JSONB := '[]'::jsonb;
BEGIN
  IF uid IS NULL AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF p_month < 1 OR p_month > 12 OR p_year < 2000 THEN
    RAISE EXCEPTION 'Invalid month or year parameter.';
  END IF;

  SELECT m.member_id
  INTO caller_member_id
  FROM public.members m
  WHERE m.user_id = uid
  LIMIT 1;

  WITH active_m AS (
    SELECT m.member_id
    FROM public.members m
    WHERE m.is_active = TRUE
      AND m.role = 'member'
      AND m.member_id <> 'ADMIN001'
  ),
  month_p AS (
    SELECT
      p.member_id,
      COALESCE(p.is_paid, FALSE) AS raw_paid,
      COALESCE(p.amount, 0) AS raw_amount,
      p.weeks
    FROM public.payments p
    WHERE p.month = p_month
      AND p.year = p_year
  ),
  classified AS (
    SELECT
      am.member_id,
      CASE
        WHEN mp.member_id IS NULL THEN 0
        WHEN mp.raw_paid OR mp.raw_amount >= 100 THEN 100
        ELSE GREATEST(0, mp.raw_amount)
      END AS effective_amount,
      CASE
        WHEN mp.member_id IS NULL THEN 'unpaid'
        WHEN mp.raw_paid OR mp.raw_amount >= 100 THEN 'paid'
        WHEN mp.raw_amount > 0 THEN 'partial'
        ELSE 'unpaid'
      END AS status_bucket
    FROM active_m am
    LEFT JOIN month_p mp ON mp.member_id = am.member_id
  )
  SELECT
    COUNT(*)::INT,
    COUNT(*) FILTER (WHERE status_bucket = 'paid')::INT,
    COUNT(*) FILTER (WHERE status_bucket = 'partial')::INT,
    COUNT(*) FILTER (WHERE status_bucket = 'unpaid')::INT,
    COALESCE(SUM(effective_amount), 0),
    COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'memberId', member_id,
          'status', status_bucket
        )
        ORDER BY member_id ASC
      ),
      '[]'::jsonb
    )
  INTO
    total_members,
    full_paid_count,
    partial_paid_count,
    unpaid_count,
    total_collected,
    member_statuses
  FROM classified;

  IF caller_member_id IS NOT NULL THEN
    SELECT pg_catalog.to_jsonb(p.*)
    INTO my_payment
    FROM public.payments p
    WHERE p.member_id = caller_member_id
      AND p.month = p_month
      AND p.year = p_year
    LIMIT 1;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'summary', pg_catalog.jsonb_build_object(
      'totalMembers', total_members,
      'fullPaidCount', full_paid_count,
      'partialPaidCount', partial_paid_count,
      'unpaidCount', unpaid_count,
      'totalCollected', total_collected,
      'totalTarget', total_members * 100
    ),
    'myPayment', my_payment,
    'memberStatuses', member_statuses
  );
END;
$$;

-- ── 9. Public Home Aggregate Stats RPC (Zero PII / Zero Individual Rows) ───
CREATE OR REPLACE FUNCTION public.get_public_home_summary()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog, public
AS $$
DECLARE
  cur_month INT := EXTRACT(MONTH FROM (NOW() AT TIME ZONE 'Asia/Kolkata'))::INT;
  cur_year INT := EXTRACT(YEAR FROM (NOW() AT TIME ZONE 'Asia/Kolkata'))::INT;
  active_count INT := 0;
  month_total NUMERIC := 0;
BEGIN
  SELECT COUNT(*)::INT
  INTO active_count
  FROM public.members m
  WHERE m.is_active = TRUE
    AND m.role = 'member'
    AND m.member_id <> 'ADMIN001';

  SELECT COALESCE(SUM(
    CASE WHEN COALESCE(p.is_paid, FALSE) OR COALESCE(p.amount, 0) >= 100 THEN 100 ELSE GREATEST(0, COALESCE(p.amount, 0)) END
  ), 0)
  INTO month_total
  FROM public.payments p
  WHERE p.month = cur_month
    AND p.year = cur_year;

  RETURN pg_catalog.jsonb_build_object(
    'activeMemberCount', active_count,
    'currentMonthCollected', month_total
  );
END;
$$;

-- ── 10. Revoke Unrestricted Grants, Secure Function EXECUTE & Enable RLS ─────
REVOKE ALL ON TABLE public.members FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.payments FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.payment_transactions FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.notification_logs FROM PUBLIC, anon;
REVOKE ALL ON TABLE public.admin_users FROM PUBLIC, anon;
REVOKE ALL ON SEQUENCE public.member_id_seq FROM PUBLIC, anon, authenticated;

-- Lock down SECURITY DEFINER functions from PUBLIC & anon by default
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_my_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.next_member_id() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.link_my_member_profile() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.enforce_member_update_security() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_member_directory() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_payment_status_overview(INT, INT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_public_home_summary() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.next_member_id() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.link_my_member_profile() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_member_directory() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_payment_status_overview(INT, INT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_public_home_summary() TO anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.members TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.payments TO authenticated, service_role;
GRANT SELECT ON TABLE public.payment_transactions TO authenticated;
GRANT ALL ON TABLE public.payment_transactions TO service_role;
GRANT SELECT ON TABLE public.notification_logs TO authenticated;
GRANT ALL ON TABLE public.notification_logs TO service_role;
GRANT SELECT ON TABLE public.admin_users TO authenticated;
GRANT ALL ON TABLE public.admin_users TO service_role;

ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

-- Drop legacy & earlier policies cleanly
DROP POLICY IF EXISTS "Allow all operations on members" ON public.members;
DROP POLICY IF EXISTS "Allow all operations on payments" ON public.payments;
DROP POLICY IF EXISTS "Public read members" ON public.members;
DROP POLICY IF EXISTS "Allow member insert" ON public.members;
DROP POLICY IF EXISTS "Allow member update" ON public.members;
DROP POLICY IF EXISTS "Public read payments" ON public.payments;
DROP POLICY IF EXISTS "Allow payment write" ON public.payments;
DROP POLICY IF EXISTS "Authenticated users can read members" ON public.members;
DROP POLICY IF EXISTS "Authenticated users can manage members" ON public.members;
DROP POLICY IF EXISTS "Authenticated users can read payments" ON public.payments;
DROP POLICY IF EXISTS "Authenticated users can manage payments" ON public.payments;
DROP POLICY IF EXISTS "Members select directory or own or admin" ON public.members;
DROP POLICY IF EXISTS "Members select own or admin" ON public.members;
DROP POLICY IF EXISTS "Members insert own or admin" ON public.members;
DROP POLICY IF EXISTS "Members update own or admin" ON public.members;
DROP POLICY IF EXISTS "Members delete admin only" ON public.members;
DROP POLICY IF EXISTS "Payments select own or admin" ON public.payments;
DROP POLICY IF EXISTS "Payments write admin only" ON public.payments;
DROP POLICY IF EXISTS "Transactions select own or admin" ON public.payment_transactions;
DROP POLICY IF EXISTS "Notification logs admin select only" ON public.notification_logs;
DROP POLICY IF EXISTS "Admin users select own" ON public.admin_users;

-- ── 11. Least-Privilege RLS Policies ────────────────────────────────────────

-- admin_users: non-writable from client; authenticated users see only their own row
CREATE POLICY "Admin users select own"
  ON public.admin_users
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

-- members: FULL profile rows accessible ONLY to owner or verified active Admin
CREATE POLICY "Members select own or admin"
  ON public.members
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR user_id = auth.uid()
  );

CREATE POLICY "Members insert own or admin"
  ON public.members
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (user_id = auth.uid() AND role = 'member' AND is_active = TRUE)
  );

-- Active members can update only their own permitted profile fields (trigger blocks admin fields)
CREATE POLICY "Members update own or admin"
  ON public.members
  FOR UPDATE
  TO authenticated
  USING (public.is_admin() OR (user_id = auth.uid() AND is_active = TRUE))
  WITH CHECK (public.is_admin() OR (user_id = auth.uid() AND is_active = TRUE));

CREATE POLICY "Members delete admin only"
  ON public.members
  FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- payments: Members read ONLY their own rows; Admins read & write all
CREATE POLICY "Payments select own or admin"
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.member_id = payments.member_id
        AND m.user_id = auth.uid()
    )
  );

CREATE POLICY "Payments write admin only"
  ON public.payments
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- payment_transactions: Members read ONLY their own receipts; writes restricted to service_role
CREATE POLICY "Transactions select own or admin"
  ON public.payment_transactions
  FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1
      FROM public.members m
      WHERE m.member_id = payment_transactions.member_id
        AND m.user_id = auth.uid()
    )
  );

-- notification_logs: Admin read-only (writes restricted to service_role)
CREATE POLICY "Notification logs admin select only"
  ON public.notification_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin());
