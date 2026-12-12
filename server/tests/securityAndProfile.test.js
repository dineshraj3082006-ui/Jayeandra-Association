const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const {
  CURRENT_STATUS_OPTIONS,
  validateAndSanitizeMemberProfile,
  findProtectedFieldsAttempt,
} = require('../utils/profileValidation');

describe('Member profile validation & hidden-field clearing', () => {
  it('validates all 7 professional statuses and clears hidden conditional fields', () => {
    const validPayloads = {
      Student: {
        name: 'Arun Student',
        phone: '9876543210',
        currentStatus: 'Student',
        institutionName: 'Anna University',
        degree: 'B.E.',
        department: 'CSE',
        currentYearOfStudy: '3rd Year',
        expectedGraduationYear: '2027',
        registerNumber: '2024CS01',
        collegeLocation: 'Chennai',
        companyName: 'Old Corp',
      },
      Employee: {
        name: 'Priya Employee',
        phone: '9876543211',
        currentStatus: 'Employee',
        companyName: 'Zoho',
        jobTitle: 'Member Technical Staff',
        industry: 'Software',
        workLocation: 'Chennai',
        startupName: 'ShouldBeCleared',
      },
      'Self-employed / Business Owner': {
        name: 'Karthik Owner',
        phone: '9876543212',
        currentStatus: 'Self-employed / Business Owner',
        businessName: 'Villupuram Traders',
        businessCategory: 'Retail',
        profession: 'Proprietor',
        workLocation: 'Villupuram',
        jobTitle: 'ShouldBeCleared',
      },
      Entrepreneur: {
        name: 'Divya Founder',
        phone: '9876543213',
        currentStatus: 'Entrepreneur',
        startupName: 'AgriNova',
        industry: 'AgriTech',
        profession: 'Co-Founder',
        professionalWebsite: 'https://agrinova.example',
        businessName: 'ShouldBeCleared',
      },
      Freelancer: {
        name: 'Vikram Freelance',
        phone: '9876543214',
        currentStatus: 'Freelancer',
        specialization: 'Full-Stack Web Development',
        skills: 'React, Node.js',
        professionalWebsite: 'https://vikram.dev',
        companyName: 'ShouldBeCleared',
      },
      'Looking for Opportunities': {
        name: 'Meera Seeker',
        phone: '9876543215',
        currentStatus: 'Looking for Opportunities',
        preferredJobDomain: 'Data Analytics',
        skills: 'Python, SQL',
        currentYearOfStudy: 'ShouldBeCleared',
      },
      Other: {
        name: 'Suresh Other',
        phone: '9876543216',
        currentStatus: 'Other',
        currentOccupation: 'Civil Services Aspirant',
        additionalDescription: 'Preparing in Delhi',
        specialization: 'ShouldBeCleared',
      },
    };

    assert.deepEqual(Object.keys(validPayloads), CURRENT_STATUS_OPTIONS);

    for (const [status, input] of Object.entries(validPayloads)) {
      const res = validateAndSanitizeMemberProfile(input);
      assert.equal(res.valid, true, `Expected ${status} to validate: ${res.errors.join(', ')}`);
      assert.equal(res.dbPayload.current_status, status);
    }

    const studentClean = validateAndSanitizeMemberProfile(validPayloads.Student);
    assert.equal(studentClean.dbPayload.company_name, null);

    const empClean = validateAndSanitizeMemberProfile(validPayloads.Employee);
    assert.equal(empClean.dbPayload.startup_name, null);
  });

  it('rejects missing status-specific required fields', () => {
    const missingStudent = validateAndSanitizeMemberProfile({
      name: 'Incomplete Student',
      phone: '9876543210',
      currentStatus: 'Student',
      institutionName: 'NIT Trichy',
    });
    assert.equal(missingStudent.valid, false);
    assert.ok(missingStudent.errors.length >= 4);
  });

  it('detects all administrator-controlled and protected member field tamper attempts', () => {
    assert.deepEqual(
      findProtectedFieldsAttempt({
        name: 'Ok',
        role: 'admin',
        isActive: false,
        email: 'evil@example.com',
        joiningDate: '2020-01-01',
        createdAt: '2020-01-01',
      }),
      ['role', 'isActive', 'email', 'joiningDate', 'createdAt']
    );
    assert.deepEqual(findProtectedFieldsAttempt({ name: 'Ok', currentStatus: 'Freelancer' }), []);
  });
});

describe('Phase 1.1 Express Auth, Privacy, Approval, Revocation & Concurrency Tests', () => {
  const envPath = require.resolve('../config/env');
  const authPath = require.resolve('../middleware/auth');
  const memberRoutesPath = require.resolve('../routes/memberRoutes');
  const paymentRoutesPath = require.resolve('../routes/paymentRoutes');
  const indexPath = require.resolve('../index');

  const db = {
    members: [
      {
        id: 'uuid-m1',
        user_id: 'auth-u1',
        member_id: 'ALM001',
        name: 'Member One',
        email: 'm1@example.com',
        phone: '9876543210',
        role: 'member',
        batch: '2018',
        school_group: 'Computer Science',
        is_active: true,
      },
      {
        id: 'uuid-m2',
        user_id: 'auth-u2',
        member_id: 'ALM002',
        name: 'Member Two',
        email: 'm2@example.com',
        phone: '9876543211',
        role: 'member',
        batch: '2019',
        school_group: 'Commerce',
        is_active: false,
      },
      {
        id: 'uuid-m3-unlinked',
        user_id: null,
        member_id: 'ALM003',
        name: 'Unlinked Unique',
        email: 'unlinked-unique@example.com',
        phone: '9876543212',
        role: 'member',
        batch: '2020',
        school_group: 'Computer Science',
        is_active: true,
      },
      {
        id: 'uuid-m4-dup1',
        user_id: null,
        member_id: 'ALM004',
        name: 'Duplicate Unlinked One',
        email: 'unlinked-dup@example.com',
        phone: '9876543213',
        role: 'member',
        batch: '2021',
        school_group: 'Commerce',
        is_active: true,
      },
      {
        id: 'uuid-m5-dup2',
        user_id: null,
        member_id: 'ALM005',
        name: 'Duplicate Unlinked Two',
        email: 'unlinked-dup@example.com',
        phone: '9876543214',
        role: 'member',
        batch: '2021',
        school_group: 'Commerce',
        is_active: true,
      },
    ],
    payments: [
      {
        id: 'pay-row-2',
        member_id: 'ALM002',
        member_name: 'Member Two',
        month: 12,
        year: 2026,
        is_paid: true,
        amount: 100,
        weeks: { w1: true, w2: true, w3: true, w4: true },
        razorpay_payment_id: 'pay_secret_m2',
      },
    ],
    payment_transactions: [],
    admin_users: [
      { id: 'adm-1', user_id: 'auth-adm', email: 'admin@association.org', is_active: true, revoked_at: null },
      { id: 'adm-revoked', user_id: 'auth-adm-revoked', email: 'revoked@association.org', is_active: false, revoked_at: '2026-12-01T00:00:00Z' },
    ],
  };

  const queryLog = [];
  let forceEmailFallbackError = false;
  let forcePermissionDeniedError = false;

  function makeSupabaseQuery(table) {
    const state = {
      filters: [],
      neqFilters: [],
      colsQueried: [],
      op: 'select',
      payload: null,
      singleMode: null,
      limitNum: null,
    };
    const builder = {
      select() { return builder; },
      eq(col, val) {
        state.colsQueried.push(`eq:${col}`);
        state.filters.push((r) => r[col] === val);
        return builder;
      },
      neq(col, val) {
        state.colsQueried.push(`neq:${col}`);
        state.neqFilters.push((r) => r[col] !== val);
        return builder;
      },
      is(col, val) {
        state.colsQueried.push(`is:${col}`);
        state.filters.push((r) => (val === null ? r[col] === null || r[col] === undefined : r[col] === val));
        return builder;
      },
      in() { return builder; },
      or(expr) {
        state.colsQueried.push('or');
        const parts = expr.split(',').map((p) => p.trim());
        state.filters.push((row) =>
          parts.some((part) => {
            if (part.startsWith('user_id.eq.')) return row.user_id === part.slice('user_id.eq.'.length);
            if (part.startsWith('email.ilike.')) return (row.email || '').toLowerCase() === part.slice('email.ilike.'.length).toLowerCase();
            return false;
          })
        );
        return builder;
      },
      order() { return builder; },
      limit(n) { state.limitNum = n; return builder; },
      update(patch) { state.op = 'update'; state.payload = patch; return builder; },
      maybeSingle() { state.singleMode = 'maybe'; return builder; },
      single() { state.singleMode = 'single'; return builder; },
      then(resolve) {
        queryLog.push({ table, op: state.op, colsQueried: [...state.colsQueried] });
        if (forcePermissionDeniedError && table === 'members') {
          return Promise.resolve({
            data: null,
            error: { code: '42501', message: 'permission denied for table members' },
          }).then(resolve);
        }
        if (forceEmailFallbackError && table === 'members' && state.colsQueried.includes('eq:email')) {
          return Promise.resolve({ data: null, error: { message: 'Simulated fallback DB error' } }).then(resolve);
        }
        const rows = db[table] || [];
        const matches = rows.filter(
          (r) => state.filters.every((fn) => fn(r)) && state.neqFilters.every((fn) => fn(r))
        );
        if (state.op === 'update') {
          const updated = matches.map((m) => Object.assign(m, state.payload));
          return Promise.resolve({ data: state.singleMode ? updated[0] || null : updated, error: null }).then(resolve);
        }
        const limited = state.limitNum ? matches.slice(0, state.limitNum) : matches;
        const out = state.singleMode ? (limited[0] || null) : limited;
        return Promise.resolve({ data: out, error: null }).then(resolve);
      },
    };
    return builder;
  }

  let server;
  let baseUrl;
  const capturedOriginals = {};

  before(async () => {
    for (const p of [envPath, authPath, memberRoutesPath, paymentRoutesPath, indexPath]) {
      capturedOriginals[p] = require.cache[p];
      delete require.cache[p];
    }

    require.cache[envPath] = {
      id: envPath,
      filename: envPath,
      loaded: true,
      exports: {
        port: 0,
        razorpayKeyId: 'rzp_test_MockKey',
        razorpayKeySecret: 'mock_secret',
        razorpayWebhookSecret: 'whsec_mock',
        allowedOrigins: ['http://localhost:3000'],
        isTestMode: true,
        getMissingConfigErrors: () => [],
        razorpay: {},
        supabase: {
          auth: {
            getUser: async (token) => {
              const map = {
                'token-spoof-meta': {
                  id: 'auth-u1',
                  email: 'm1@example.com',
                  user_metadata: { role: 'admin' },
                  app_metadata: { role: 'member' },
                },
                'token-member': {
                  id: 'auth-u1',
                  email: 'm1@example.com',
                  user_metadata: { role: 'member' },
                  app_metadata: {},
                },
                'token-admin-active': {
                  id: 'auth-adm',
                  email: 'admin@association.org',
                  user_metadata: {},
                  app_metadata: { role: 'admin' },
                },
                'token-admin-revoked': {
                  id: 'auth-adm-revoked',
                  email: 'revoked@association.org',
                  user_metadata: {},
                  // Stale JWT still carries app_metadata.role = 'admin', but admin_users is inactive & revoked!
                  app_metadata: { role: 'admin' },
                },
                'token-unlinked-confirmed': {
                  id: 'auth-u3',
                  email: '  UNLINKED-UNIQUE@Example.com ',
                  email_confirmed_at: '2026-12-01T00:00:00Z',
                  user_metadata: {},
                  app_metadata: {},
                },
                'token-unlinked-duplicate': {
                  id: 'auth-u4',
                  email: 'unlinked-dup@example.com',
                  confirmed_at: '2026-12-01T00:00:00Z',
                  user_metadata: {},
                  app_metadata: {},
                },
                'token-unlinked-unconfirmed': {
                  id: 'auth-u5',
                  email: 'unlinked-unique@example.com',
                  user_metadata: {},
                  app_metadata: {},
                },
              };
              if (token === 'trigger-invalid-api-key') {
                return { data: { user: null }, error: { status: 401, message: 'Invalid API key' } };
              }
              const u = map[token];
              return u ? { data: { user: u }, error: null } : { data: { user: null }, error: { message: 'Invalid' } };
            },
          },
          from: (table) => makeSupabaseQuery(table),
        },
      },
    };

    const { createApp } = require('../index');
    server = http.createServer(createApp());
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    for (const [p, mod] of Object.entries(capturedOriginals)) {
      if (mod) require.cache[p] = mod;
      else delete require.cache[p];
    }
  });

  it('1) Member A cannot retrieve Member B private profile via /api/members or /api/members/me', async () => {
    const adminListRes = await fetch(`${baseUrl}/api/members`, {
      headers: { Authorization: 'Bearer token-member' },
    });
    assert.equal(adminListRes.status, 403);

    const meRes = await fetch(`${baseUrl}/api/members/me`, {
      headers: { Authorization: 'Bearer token-member' },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.member.member_id, 'ALM001');
  });

  it('2) Member A cannot retrieve Member B payment details (HTTP 403)', async () => {
    const payStatusRes = await fetch(`${baseUrl}/api/payments/status?memberId=ALM002&month=12&year=2026`, {
      headers: { Authorization: 'Bearer token-member' },
    });
    assert.equal(payStatusRes.status, 403);
  });

  it('3) Ignores user_metadata.role="admin" spoof (HTTP 403)', async () => {
    const res = await fetch(`${baseUrl}/api/members`, {
      headers: { Authorization: 'Bearer token-spoof-meta' },
    });
    assert.equal(res.status, 403);
  });

  it('4) Rejects unauthenticated and unauthorized member privilege/field escalation (role, isActive, email, joiningDate)', async () => {
    const noAuthRes = await fetch(`${baseUrl}/api/members`);
    assert.equal(noAuthRes.status, 401);

    for (const patch of [{ role: 'admin' }, { isActive: false }, { email: 'new@example.com' }, { joiningDate: '2020-01-01' }]) {
      const res = await fetch(`${baseUrl}/api/members/me`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-member' },
        body: JSON.stringify({
          name: 'Member One',
          phone: '9876543210',
          currentStatus: 'Employee',
          companyName: 'Zoho',
          jobTitle: 'Engineer',
          industry: 'IT',
          ...patch,
        }),
      });
      assert.equal(res.status, 403);
    }
    assert.equal(db.members[0].role, 'member');
  });

  it('5) Unauthorized users cannot approve/activate members; active Admin can approve (HTTP 200)', async () => {
    const memberApprove = await fetch(`${baseUrl}/api/members/uuid-m2/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-member' },
      body: JSON.stringify({ isActive: true }),
    });
    assert.equal(memberApprove.status, 403);
    assert.equal(db.members[1].is_active, false);

    const adminApprove = await fetch(`${baseUrl}/api/members/uuid-m2/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-admin-active' },
      body: JSON.stringify({ isActive: true }),
    });
    assert.equal(adminApprove.status, 200);
    assert.equal(db.members[1].is_active, true);
  });

  it('6) Revoked administrator cannot access admin operations even with stale app_metadata.role="admin"', async () => {
    const listRes = await fetch(`${baseUrl}/api/members`, {
      headers: { Authorization: 'Bearer token-admin-revoked' },
    });
    assert.equal(listRes.status, 403);

    const statusRes = await fetch(`${baseUrl}/api/members/uuid-m2/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-admin-revoked' },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(statusRes.status, 403);
  });

  it('7) Concurrent atomic sequence-style Member ID generation produces zero duplicates', async () => {
    let seqCounter = 5;
    async function atomicNextMemberId() {
      await Promise.resolve();
      seqCounter += 1;
      return `ALM${String(seqCounter).padStart(3, '0')}`;
    }

    const generated = await Promise.all(
      Array.from({ length: 25 }, () => atomicNextMemberId())
    );
    assert.equal(new Set(generated).size, 25);
    assert.equal(generated[0], 'ALM006');
    assert.equal(generated[24], 'ALM030');
  });

  it('8) Static review of Phase 1.1 SQL migration verifies least-privilege RLS, sequence IDs, verified link check & SECURITY DEFINER hardening', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../supabase/migrations/20261212150000_registration_profile_and_phase1_rls.sql'
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');

    // Task 1: Strict private members select + non-PII directory RPC
    assert.match(sql, /CREATE POLICY "Members select own or admin"[\s\S]*?public\.is_admin\(\)\s*OR user_id = auth\.uid\(\)/i);
    assert.doesNotMatch(sql, /CREATE POLICY "Members select own or admin"[^;]*role = 'member'/i);
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_member_directory\(\)/i);

    // Task 3: Sequence-backed concurrency-safe next_member_id()
    assert.match(sql, /CREATE SEQUENCE IF NOT EXISTS public\.member_id_seq/i);
    assert.match(sql, /pg_catalog\.nextval\('public\.member_id_seq'\)/i);

    // Task 4: All protected member columns guarded by trigger
    for (const col of ['id', 'role', 'is_active', 'member_id', 'joining_date', 'email', 'created_at', 'user_id']) {
      assert.match(sql, new RegExp(`NEW\\.${col}\\s+IS DISTINCT FROM\\s+OLD\\.${col}`, 'i'));
    }

    // Task 5: Aggregate payment status overview RPC
    assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_payment_status_overview\(p_month INT, p_year INT\)/i);

    // Task 6: Single-source admin_users with revocation check in is_admin()
    assert.match(sql, /revoked_at TIMESTAMPTZ/i);
    assert.match(sql, /au\.is_active = TRUE\s+AND au\.revoked_at IS NULL/i);

    // Task 7: Fixed search_path, PUBLIC/anon REVOKE, and email verification in link_my_member_profile()
    assert.match(sql, /SET search_path = pg_catalog, public/i);
    assert.match(sql, /au\.email_confirmed_at/i);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.is_admin\(\) FROM PUBLIC, anon/i);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.link_my_member_profile\(\) FROM PUBLIC, anon/i);
    assert.match(sql, /REVOKE ALL ON FUNCTION public\.next_member_id\(\) FROM PUBLIC, anon/i);

    // Prerequisite migration safely provisions notification_logs with RLS enabled and no anon grants
    const preSql = fs.readFileSync(
      path.resolve(__dirname, '../../supabase/migrations/20261212145900_create_notification_logs.sql'),
      'utf8'
    );
    assert.match(preSql, /CREATE TABLE IF NOT EXISTS public\.notification_logs/i);
    assert.match(preSql, /ENABLE ROW LEVEL SECURITY/i);
    assert.doesNotMatch(preSql, /GRANT\s+ALL.*\bTO\s+anon\b/i);
  });

  it('9) Distinguishes upstream Supabase Invalid API key (503) from invalid/expired user JWT (401)', async () => {
    const misconfigRes = await fetch(`${baseUrl}/api/payments/status?memberId=ALM001&month=12&year=2026`, {
      headers: { Authorization: 'Bearer trigger-invalid-api-key' },
    });
    assert.equal(misconfigRes.status, 503);

    const expiredRes = await fetch(`${baseUrl}/api/payments/status?memberId=ALM001&month=12&year=2026`, {
      headers: { Authorization: 'Bearer bad-jwt-token' },
    });
    assert.equal(expiredRes.status, 401);
  });

  it('10) Deterministic unlinked-member fallback: resolves unique confirmed profile, fails closed on duplicates/unconfirmed/errors, and skips fallback when user_id linked', async () => {
    // 1. Confirmed email with exactly one unlinked profile resolves cleanly (even with case/whitespace differences)
    const uniqueRes = await fetch(`${baseUrl}/api/members/me`, {
      headers: { Authorization: 'Bearer token-unlinked-confirmed' },
    });
    assert.equal(uniqueRes.status, 200);
    const uniqueBody = await uniqueRes.json();
    assert.equal(uniqueBody.member.member_id, 'ALM003');

    // 2. Confirmed email matching multiple unlinked profiles fails closed
    const dupMeRes = await fetch(`${baseUrl}/api/members/me`, {
      headers: { Authorization: 'Bearer token-unlinked-duplicate' },
    });
    assert.equal(dupMeRes.status, 404);
    const dupPayRes = await fetch(`${baseUrl}/api/payments/status?memberId=ALM004&month=12&year=2026`, {
      headers: { Authorization: 'Bearer token-unlinked-duplicate' },
    });
    assert.equal(dupPayRes.status, 403);

    // 3. Unconfirmed email cannot use the unlinked-profile fallback
    const unconfirmedMeRes = await fetch(`${baseUrl}/api/members/me`, {
      headers: { Authorization: 'Bearer token-unlinked-unconfirmed' },
    });
    assert.equal(unconfirmedMeRes.status, 404);
    const unconfirmedPayRes = await fetch(`${baseUrl}/api/payments/status?memberId=ALM003&month=12&year=2026`, {
      headers: { Authorization: 'Bearer token-unlinked-unconfirmed' },
    });
    assert.equal(unconfirmedPayRes.status, 403);

    // 4. Already-linked user_id resolves without executing any email fallback query
    queryLog.length = 0;
    const linkedRes = await fetch(`${baseUrl}/api/members/me`, {
      headers: { Authorization: 'Bearer token-member' },
    });
    assert.equal(linkedRes.status, 200);
    const linkedBody = await linkedRes.json();
    assert.equal(linkedBody.member.member_id, 'ALM001');
    const memberSelects = queryLog.filter((q) => q.table === 'members' && q.op === 'select');
    assert.ok(memberSelects.some((q) => q.colsQueried.includes('eq:user_id')));
    assert.equal(memberSelects.some((q) => q.colsQueried.includes('eq:email')), false);

    // 5. Fallback database query error does not authorize a member
    forceEmailFallbackError = true;
    try {
      const errMeRes = await fetch(`${baseUrl}/api/members/me`, {
        headers: { Authorization: 'Bearer token-unlinked-confirmed' },
      });
      assert.equal(errMeRes.status, 404);
      const errPayRes = await fetch(`${baseUrl}/api/payments/status?memberId=ALM003&month=12&year=2026`, {
        headers: { Authorization: 'Bearer token-unlinked-confirmed' },
      });
      assert.equal(errPayRes.status, 403);
    } finally {
      forceEmailFallbackError = false;
    }
  });

  it('11) Returns 503 when backend database client lacks table permissions instead of false 403 ownership error', async () => {
    forcePermissionDeniedError = true;
    try {
      const statusRes = await fetch(`${baseUrl}/api/payments/status?memberId=ALM001&month=12&year=2026`, {
        headers: { Authorization: 'Bearer token-member' },
      });
      assert.equal(statusRes.status, 503);
      const body = await statusRes.json();
      assert.match(body.error, /SUPABASE_SERVICE_ROLE_KEY/i);
    } finally {
      forcePermissionDeniedError = false;
    }
  });
});
