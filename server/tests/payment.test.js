const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');

const { createApp } = require('../index');
const {
  verifyRazorpaySignature,
  verifyWebhookSignature,
  resolveWeeksFromRow,
  sanitizeWeekKeys,
} = require('../services/paymentRecordService');

describe('Razorpay Signature & Week Calculation Helpers', () => {
  it('verifies valid Razorpay HMAC SHA256 payment signature', () => {
    const orderId = 'order_Test1234567890';
    const paymentId = 'pay_Test1234567890';
    const secret = 'test_secret_key_xyz';
    const validSig = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    assert.equal(
      verifyRazorpaySignature({ orderId, paymentId, signature: validSig, secret }),
      true
    );
  });

  it('rejects tampered or mismatched Razorpay payment signatures', () => {
    const orderId = 'order_Test1234567890';
    const paymentId = 'pay_Test1234567890';
    const secret = 'test_secret_key_xyz';
    const validSig = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    assert.equal(
      verifyRazorpaySignature({ orderId, paymentId, signature: validSig.replace(/^./, 'f'), secret }),
      false
    );
    assert.equal(
      verifyRazorpaySignature({ orderId: 'order_Other', paymentId, signature: validSig, secret }),
      false
    );
    assert.equal(
      verifyRazorpaySignature({ orderId, paymentId, signature: '', secret }),
      false
    );
  });

  it('verifies Razorpay webhook HMAC SHA256 against exact raw body Buffer', () => {
    const rawBody = Buffer.from(JSON.stringify({ event: 'payment.captured', payload: { amount: 10000 } }), 'utf8');
    const webhookSecret = 'whsec_test_secret';
    const validWebhookSig = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex');

    assert.equal(
      verifyWebhookSignature({
        rawBodyBuffer: rawBody,
        signatureHeader: validWebhookSig,
        webhookSecret,
      }),
      true
    );

    const alteredRawBody = Buffer.from(JSON.stringify({ event: 'payment.captured', payload: { amount: 2500 } }), 'utf8');
    assert.equal(
      verifyWebhookSignature({
        rawBodyBuffer: alteredRawBody,
        signatureHeader: validWebhookSig,
        webhookSecret,
      }),
      false
    );
  });

  it('sanitizes week keys and resolves partial/full weekly breakdown', () => {
    assert.deepEqual(sanitizeWeekKeys(['w1', 'w1', 'invalid', 'w3']), ['w1', 'w3']);
    assert.deepEqual(resolveWeeksFromRow({ amount: 50, is_paid: false }), {
      w1: true,
      w2: true,
      w3: false,
      w4: false,
    });
    assert.deepEqual(resolveWeeksFromRow({ amount: 100, is_paid: true }), {
      w1: true,
      w2: true,
      w3: true,
      w4: true,
    });
  });
});

describe('Razorpay Express API Security & Health Endpoints', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('GET /api/health confirms Test Mode and backend configuration', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.mode, 'test');
    assert.equal(body.keyConfigured, true);
    assert.equal(body.webhookConfigured, false);
    assert.deepEqual(body.missing, []);
  });

  it('POST /api/payments/create-order rejects unauthenticated requests with 401', async () => {
    const res = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId: 'ALM001', month: 12, year: 2026 }),
    });
    assert.equal(res.status, 401);
  });

  it('POST /api/payments/verify rejects unauthenticated requests with 401', async () => {
    const res = await fetch(`${baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        razorpay_order_id: 'order_1',
        razorpay_payment_id: 'pay_1',
        razorpay_signature: 'sig_1',
      }),
    });
    assert.equal(res.status, 401);
  });

  it('GET /api/payments/status rejects unauthenticated requests with 401', async () => {
    const res = await fetch(`${baseUrl}/api/payments/status?memberId=ALM001&month=12&year=2026`);
    assert.equal(res.status, 401);
  });

  it('POST /api/razorpay/webhook returns 503 cleanly when RAZORPAY_WEBHOOK_SECRET is not yet set', async () => {
    const res = await fetch(`${baseUrl}/api/razorpay/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': 'dummy_sig',
      },
      body: JSON.stringify({ event: 'payment.captured' }),
    });
    assert.equal(res.status, 503);
    const body = await res.json();
    assert.match(body.error, /RAZORPAY_WEBHOOK_SECRET/);
  });
});

describe('Full Payment Lifecycle & Webhook Integration (Isolated Store)', () => {
  const TEST_SECRET = 'rzp_test_secret_integration';
  const TEST_WEBHOOK_SECRET = 'whsec_integration_secret';
  const envPath = require.resolve('../config/env');
  const authPath = require.resolve('../middleware/auth');
  const servicePath = require.resolve('../services/paymentRecordService');
  const paymentRoutesPath = require.resolve('../routes/paymentRoutes');
  const webhookRoutesPath = require.resolve('../routes/webhookRoutes');
  const indexPath = require.resolve('../index');

  const db = {
    members: [
      { id: 'uuid-m1', user_id: 'auth-u1', member_id: 'ALM001', name: 'Member One', email: 'm1@example.com', phone: '9876543210', role: 'member', batch: '2018', school_group: 'CSC', is_active: true },
      { id: 'uuid-m2', user_id: 'auth-u2', member_id: 'ALM002', name: 'Member Two', email: 'm2@example.com', phone: '9876543211', role: 'member', batch: '2019', school_group: 'BIO', is_active: true },
      { id: 'uuid-adm', user_id: 'auth-adm', member_id: 'ADMIN001', name: 'Admin User', email: 'jayeandraassociation@gmail.com', phone: '9000000000', role: 'admin', batch: 'Staff', school_group: 'Admin', is_active: true },
    ],
    payments: [],
    payment_transactions: [],
  };

  const mockOrders = new Map();
  const mockPayments = new Map();
  let nextSeq = 1;

  function makeSupabaseQuery(table) {
    const state = { filters: [], op: 'select', payload: null, inFilter: null, singleMode: null };
    const builder = {
      select() { return builder; },
      eq(col, val) { state.filters.push((row) => row[col] === val); return builder; },
      in(col, vals) { state.inFilter = { col, vals }; return builder; },
      or(expr) {
        const parts = expr.split(',').map((p) => p.trim());
        state.filters.push((row) => parts.some((part) => {
          if (part.startsWith('user_id.eq.')) return row.user_id === part.slice('user_id.eq.'.length);
          if (part.startsWith('email.ilike.')) return (row.email || '').toLowerCase() === part.slice('email.ilike.'.length).toLowerCase();
          return false;
        }));
        return builder;
      },
      order() { return builder; },
      limit() { return builder; },
      insert(rows) { state.op = 'insert'; state.payload = rows; return builder; },
      update(patch) { state.op = 'update'; state.payload = patch; return builder; },
      maybeSingle() { state.singleMode = 'maybe'; return builder; },
      single() { state.singleMode = 'single'; return builder; },
      then(resolve) {
        let rows = db[table] || [];
        const matches = rows.filter((r) => state.filters.every((fn) => fn(r)));

        if (state.op === 'insert') {
          const inserted = state.payload.map((item) => ({ id: `${table}_${nextSeq++}`, ...item }));
          db[table].push(...inserted);
          const out = state.singleMode ? inserted[0] : inserted;
          return Promise.resolve({ data: out, error: null }).then(resolve);
        }

        if (state.op === 'update') {
          const updated = matches.map((m) => Object.assign(m, state.payload));
          const out = state.singleMode ? updated[0] || null : updated;
          return Promise.resolve({ data: out, error: null }).then(resolve);
        }

        let selected = matches;
        if (state.inFilter) {
          selected = selected.filter((r) => state.inFilter.vals.includes(r[state.inFilter.col]));
        }
        const out = state.singleMode ? (selected[0] || null) : selected;
        return Promise.resolve({ data: out, error: null }).then(resolve);
      },
    };
    return builder;
  }

  let server;
  let baseUrl;
  let capturedOriginals = {};
  let nextOrderCreateError = null;
  let nextOrderFetchError = null;
  let nextPaymentFetchError = null;
  let nextPaymentCaptureError = null;

  before(async () => {
    for (const p of [envPath, authPath, servicePath, paymentRoutesPath, webhookRoutesPath, indexPath]) {
      capturedOriginals[p] = require.cache[p];
      delete require.cache[p];
    }

    const mockEnv = {
      port: 0,
      razorpayKeyId: 'rzp_test_MockKey123',
      razorpayKeySecret: TEST_SECRET,
      razorpayWebhookSecret: TEST_WEBHOOK_SECRET,
      allowedOrigins: ['http://localhost:3000'],
      isTestMode: true,
      getMissingConfigErrors: () => [],
      razorpay: {
        orders: {
          create: async (opts) => {
            if (nextOrderCreateError) {
              const err = nextOrderCreateError;
              nextOrderCreateError = null;
              throw err;
            }
            const id = `order_mock_${nextSeq++}`;
            const order = { id, ...opts, status: 'created' };
            mockOrders.set(id, order);
            return order;
          },
          fetch: async (id) => {
            if (nextOrderFetchError) {
              const err = nextOrderFetchError;
              nextOrderFetchError = null;
              throw err;
            }
            return mockOrders.get(id) || null;
          },
        },
        payments: {
          fetch: async (id) => {
            if (nextPaymentFetchError) {
              const err = nextPaymentFetchError;
              nextPaymentFetchError = null;
              throw err;
            }
            return mockPayments.get(id) || null;
          },
          capture: async (id, amount, currency) => {
            if (nextPaymentCaptureError) {
              const err = nextPaymentCaptureError;
              nextPaymentCaptureError = null;
              throw err;
            }
            const existing = mockPayments.get(id);
            const updated = { ...existing, amount, currency, status: 'captured' };
            mockPayments.set(id, updated);
            return updated;
          },
        },
      },
      supabase: {
        auth: {
          getUser: async (token) => {
            const map = {
              'token-m1': { id: 'auth-u1', email: 'm1@example.com', user_metadata: { role: 'member' } },
              'token-m2': { id: 'auth-u2', email: 'm2@example.com', user_metadata: { role: 'member' } },
              'token-adm': { id: 'auth-adm', email: 'jayeandraassociation@gmail.com', user_metadata: { role: 'admin' } },
            };
            const user = map[token];
            return user ? { data: { user }, error: null } : { data: { user: null }, error: { message: 'Invalid token' } };
          },
        },
        from: (table) => makeSupabaseQuery(table),
      },
    };

    require.cache[envPath] = { id: envPath, filename: envPath, loaded: true, exports: mockEnv };
    const { createApp: createIsolatedApp } = require('../index');

    server = http.createServer(createIsolatedApp());
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    for (const [p, mod] of Object.entries(capturedOriginals)) {
      if (mod) require.cache[p] = mod;
      else delete require.cache[p];
    }
  });

  it('enforces member ownership (403) while permitting admin access (200)', async () => {
    const crossRes = await fetch(`${baseUrl}/api/payments/status?memberId=ALM002&month=12&year=2026`, {
      headers: { Authorization: 'Bearer token-m1' },
    });
    assert.equal(crossRes.status, 403);

    const adminRes = await fetch(`${baseUrl}/api/payments/status?memberId=ALM002&month=12&year=2026`, {
      headers: { Authorization: 'Bearer token-adm' },
    });
    assert.equal(adminRes.status, 200);
    const adminBody = await adminRes.json();
    assert.equal(adminBody.voluntary, true);
    assert.equal(adminBody.outstandingBalance, 0);
  });

  it('handles partial weekly order -> invalid signature rejection -> auto-capture verify -> duplicate replay -> final balance settlement', async () => {
    // 1. Member ALM001 creates a ₹25 voluntary order
    const orderRes1 = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m1' },
      body: JSON.stringify({ memberId: 'ALM001', month: 12, year: 2026, amount: 25 }),
    });
    assert.equal(orderRes1.status, 201);
    const order1 = await orderRes1.json();
    assert.equal(order1.amount, 25);
    assert.equal(order1.amountInPaise, 2500);

    // Simulate Razorpay authorized payment in Test Mode
    const payId1 = 'pay_mock_w1_001';
    mockPayments.set(payId1, {
      id: payId1,
      order_id: order1.orderId,
      amount: 2500,
      currency: 'INR',
      status: 'authorized',
      method: 'upi',
      vpa: 'success@razorpay',
    });

    // 2. Reject invalid HMAC signature without modifying DB
    const badVerify = await fetch(`${baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m1' },
      body: JSON.stringify({
        razorpay_order_id: order1.orderId,
        razorpay_payment_id: payId1,
        razorpay_signature: 'invalid_hex_signature',
      }),
    });
    assert.equal(badVerify.status, 400);
    assert.equal(db.payments.length, 0);

    // 3. Valid signature triggers auto-capture + updates DB to ₹25 (no outstanding balance)
    const validSig1 = crypto
      .createHmac('sha256', TEST_SECRET)
      .update(`${order1.orderId}|${payId1}`)
      .digest('hex');

    const okVerify = await fetch(`${baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m1' },
      body: JSON.stringify({
        razorpay_order_id: order1.orderId,
        razorpay_payment_id: payId1,
        razorpay_signature: validSig1,
      }),
    });
    assert.equal(okVerify.status, 200);
    const verified1 = await okVerify.json();
    assert.equal(verified1.verified, true);
    assert.equal(verified1.alreadyProcessed, false);
    assert.equal(verified1.payment.amount, 25);
    assert.equal(verified1.payment.isPaid, true);
    assert.equal(verified1.invoiceSummary.outstandingBalance, 0);

    // 4. Duplicate payment replay returns alreadyProcessed=true without doubling amount
    const replayVerify = await fetch(`${baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m1' },
      body: JSON.stringify({
        razorpay_order_id: order1.orderId,
        razorpay_payment_id: payId1,
        razorpay_signature: validSig1,
      }),
    });
    assert.equal(replayVerify.status, 200);
    const replayed = await replayVerify.json();
    assert.equal(replayed.alreadyProcessed, true);
    assert.equal(replayed.payment.amount, 25);

    // 5. Creating a second voluntary request (₹75) accumulates to ₹100
    const orderRes2 = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m1' },
      body: JSON.stringify({ memberId: 'ALM001', month: 12, year: 2026, amount: 75 }),
    });
    assert.equal(orderRes2.status, 201);
    const order2 = await orderRes2.json();
    assert.equal(order2.amount, 75);

    const payId2 = 'pay_mock_rest_002';
    mockPayments.set(payId2, {
      id: payId2,
      order_id: order2.orderId,
      amount: 7500,
      currency: 'INR',
      status: 'captured',
      method: 'card',
    });
    const validSig2 = crypto
      .createHmac('sha256', TEST_SECRET)
      .update(`${order2.orderId}|${payId2}`)
      .digest('hex');

    const okVerify2 = await fetch(`${baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m1' },
      body: JSON.stringify({
        razorpay_order_id: order2.orderId,
        razorpay_payment_id: payId2,
        razorpay_signature: validSig2,
      }),
    });
    assert.equal(okVerify2.status, 200);
    const verified2 = await okVerify2.json();
    assert.equal(verified2.payment.amount, 100);
    assert.equal(verified2.payment.isPaid, true);

    // 6. Voluntary self-interest contribution above ₹100 is also allowed anytime (e.g. +₹250 -> ₹350 total)
    const extraRes = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m1' },
      body: JSON.stringify({ memberId: 'ALM001', month: 12, year: 2026, amount: 250 }),
    });
    assert.equal(extraRes.status, 201);
    const extraOrder = await extraRes.json();
    assert.equal(extraOrder.amount, 250);
    mockPayments.set('pay_mock_extra_250', {
      id: 'pay_mock_extra_250',
      order_id: extraOrder.orderId,
      amount: 25000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    });
    const sigExtra = crypto
      .createHmac('sha256', TEST_SECRET)
      .update(`${extraOrder.orderId}|pay_mock_extra_250`)
      .digest('hex');
    const vExtra = await fetch(`${baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m1' },
      body: JSON.stringify({
        razorpay_order_id: extraOrder.orderId,
        razorpay_payment_id: 'pay_mock_extra_250',
        razorpay_signature: sigExtra,
      }),
    });
    assert.equal(vExtra.status, 200);
    const vExtraJson = await vExtra.json();
    assert.equal(vExtraJson.payment.amount, 350);

    // 7. Custom voluntary amounts (₹40 then ₹80 -> cumulative ₹120) for January 2027
    const customRes1 = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m1' },
      body: JSON.stringify({ memberId: 'ALM001', month: 1, year: 2027, amount: 40 }),
    });
    assert.equal(customRes1.status, 201);
    const customOrder1 = await customRes1.json();
    assert.equal(customOrder1.amount, 40);
    assert.equal(customOrder1.amountInPaise, 4000);

    mockPayments.set('pay_custom_40', {
      id: 'pay_custom_40',
      order_id: customOrder1.orderId,
      amount: 4000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    });
    const sigCustom1 = crypto
      .createHmac('sha256', TEST_SECRET)
      .update(`${customOrder1.orderId}|pay_custom_40`)
      .digest('hex');

    const vCustom1 = await fetch(`${baseUrl}/api/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m1' },
      body: JSON.stringify({
        razorpay_order_id: customOrder1.orderId,
        razorpay_payment_id: 'pay_custom_40',
        razorpay_signature: sigCustom1,
      }),
    });
    assert.equal(vCustom1.status, 200);
    const vCustomJson1 = await vCustom1.json();
    assert.equal(vCustomJson1.payment.amount, 40);

    const additionalRes = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m1' },
      body: JSON.stringify({ memberId: 'ALM001', month: 1, year: 2027, amount: 80 }),
    });
    assert.equal(additionalRes.status, 201);
  });

  it('processes payment.captured & payment.failed webhooks with raw-body HMAC verification and event idempotency', async () => {
    const capturedPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_001',
            order_id: 'order_wh_001',
            amount: 10000,
            method: 'upi',
            vpa: 'success@razorpay',
            notes: {
              memberId: 'ALM002',
              memberName: 'Member Two',
              month: '12',
              year: '2026',
              weekKeys: JSON.stringify(['w1', 'w2', 'w3', 'w4']),
            },
          },
        },
      },
    });

    // Invalid webhook signature -> 401
    const invalidWh = await fetch(`${baseUrl}/api/razorpay/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': 'wrong_signature',
        'x-razorpay-event-id': 'evt_1',
      },
      body: capturedPayload,
    });
    assert.equal(invalidWh.status, 401);

    const validWhSig = crypto
      .createHmac('sha256', TEST_WEBHOOK_SECRET)
      .update(Buffer.from(capturedPayload, 'utf8'))
      .digest('hex');

    // Valid webhook -> 200 & marks ALM002 paid
    const okWh = await fetch(`${baseUrl}/api/razorpay/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validWhSig,
        'x-razorpay-event-id': 'evt_1',
      },
      body: capturedPayload,
    });
    assert.equal(okWh.status, 200);
    const whBody1 = await okWh.json();
    assert.equal(whBody1.processed, true);

    // Replay same event ID -> idempotent duplicate: true
    const dupWh = await fetch(`${baseUrl}/api/razorpay/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': validWhSig,
        'x-razorpay-event-id': 'evt_1',
      },
      body: capturedPayload,
    });
    assert.equal(dupWh.status, 200);
    const dupBody = await dupWh.json();
    assert.equal(dupBody.duplicate, true);

    // Failed webhook logs failure audit without changing paid status
    const failedPayload = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_wh_fail_002',
            order_id: 'order_wh_fail_002',
            amount: 2500,
            error_description: 'Payment declined by bank',
            notes: {
              memberId: 'ALM002',
              memberName: 'Member Two',
              month: '11',
              year: '2026',
              weekKeys: JSON.stringify(['w1']),
            },
          },
        },
      },
    });
    const failedSig = crypto
      .createHmac('sha256', TEST_WEBHOOK_SECRET)
      .update(Buffer.from(failedPayload, 'utf8'))
      .digest('hex');

    const failWh = await fetch(`${baseUrl}/api/razorpay/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-razorpay-signature': failedSig,
        'x-razorpay-event-id': 'evt_2',
      },
      body: failedPayload,
    });
    assert.equal(failWh.status, 200);
    const failBody = await failWh.json();
    assert.equal(failBody.recordedFailure, true);
  });

  it('maps upstream Razorpay 401 and 403 errors to 502 with secret-free diagnostic logs and no transaction record', async () => {
    const cases = [
      {
        upstreamStatus: 401,
        err: {
          statusCode: 401,
          error: {
            code: 'BAD_REQUEST_ERROR',
            description: 'Access Denied',
            reason: 'invalid_api_key',
            source: 'business',
          },
        },
      },
      {
        upstreamStatus: 403,
        err: {
          statusCode: 403,
          error: {
            code: 'BAD_REQUEST_ERROR',
            description: 'Access Denied',
            reason: 'ip_not_allowed',
            source: 'gateway',
          },
        },
      },
    ];

    for (const { upstreamStatus, err } of cases) {
      const txCountBefore = db.payment_transactions.length;
      const loggedLines = [];
      const origConsoleError = console.error;
      console.error = (...args) => loggedLines.push(args.map(String).join(' '));
      nextOrderCreateError = err;

      try {
        const res = await fetch(`${baseUrl}/api/payments/create-order`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
          body: JSON.stringify({ memberId: 'ALM002', month: 10, year: 2026, weekKeys: ['w1'] }),
        });

        assert.equal(res.status, 502);
        const body = await res.json();
        assert.equal(body.error, 'Payment gateway could not create the order at this time. Please try again later.');
        assert.ok(!JSON.stringify(body).includes('Access Denied'));
        assert.equal(db.payment_transactions.length, txCountBefore);

        assert.equal(loggedLines.length, 1);
        const parsed = JSON.parse(loggedLines[0]);
        assert.equal(parsed.event, 'razorpay_order_create_failed');
        assert.equal(parsed.step, 'razorpay.orders.create');
        assert.equal(parsed.upstreamStatus, upstreamStatus);
        assert.equal(parsed.errorCode, 'BAD_REQUEST_ERROR');
        assert.equal(parsed.reason, err.error.reason);
        assert.equal(parsed.source, err.error.source);
        assert.equal(parsed.mode, 'test');
        assert.ok(parsed.vercelRegion);

        const rawLog = loggedLines[0];
        for (const forbidden of [
          TEST_SECRET,
          TEST_WEBHOOK_SECRET,
          'rzp_test_MockKey123',
          'token-m2',
          'Bearer',
          'ALM002',
          'Member Two',
          'm2@example.com',
          '9876543211',
          'Access Denied',
        ]) {
          assert.ok(!rawLog.includes(forbidden), `Diagnostic log must not expose "${forbidden}"`);
        }
      } finally {
        nextOrderCreateError = null;
        console.error = origConsoleError;
      }
    }
  });

  it('maps upstream Razorpay 5xx errors to 502 without creating transaction records or exposing secrets', async () => {
    const txCountBefore = db.payment_transactions.length;
    const loggedLines = [];
    const origConsoleError = console.error;
    console.error = (...args) => loggedLines.push(args.map(String).join(' '));
    nextOrderCreateError = {
      statusCode: 503,
      error: {
        code: 'SERVER_ERROR',
        description: 'Razorpay upstream service temporarily unavailable',
        reason: 'upstream_timeout',
        source: 'internal',
      },
    };

    try {
      const res = await fetch(`${baseUrl}/api/payments/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
        body: JSON.stringify({ memberId: 'ALM002', month: 10, year: 2026, weekKeys: ['w2'] }),
      });

      assert.equal(res.status, 502);
      const body = await res.json();
      assert.equal(body.error, 'Payment gateway could not create the order at this time. Please try again later.');
      assert.ok(!JSON.stringify(body).includes('Razorpay upstream'));
      assert.equal(db.payment_transactions.length, txCountBefore);

      assert.equal(loggedLines.length, 1);
      const parsed = JSON.parse(loggedLines[0]);
      assert.equal(parsed.event, 'razorpay_order_create_failed');
      assert.equal(parsed.step, 'razorpay.orders.create');
      assert.equal(parsed.upstreamStatus, 503);
      assert.equal(parsed.errorCode, 'SERVER_ERROR');
      assert.equal(parsed.reason, 'upstream_timeout');
      assert.equal(parsed.source, 'internal');
      assert.equal(parsed.mode, 'test');
      assert.ok(!loggedLines[0].includes(TEST_SECRET));
      assert.ok(!loggedLines[0].includes('token-m2'));
    } finally {
      nextOrderCreateError = null;
      console.error = origConsoleError;
    }
  });

  it('maps Razorpay network failures without HTTP statusCode to 502 without leaking raw messages, credentials, or creating transactions', async () => {
    const txCountBefore = db.payment_transactions.length;
    const loggedLines = [];
    const origConsoleError = console.error;
    console.error = (...args) => loggedLines.push(args.map(String).join(' '));

    const networkErr = new Error(
      `connect ETIMEDOUT 52.74.12.34:443 key=${'rzp_test_MockKey123'} secret=${TEST_SECRET} auth=token-m2 member=ALM002`
    );
    networkErr.code = 'ETIMEDOUT';
    nextOrderCreateError = networkErr;

    try {
      const res = await fetch(`${baseUrl}/api/payments/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
        body: JSON.stringify({ memberId: 'ALM002', month: 10, year: 2026, weekKeys: ['w3'] }),
      });

      assert.equal(res.status, 502);
      const body = await res.json();
      assert.equal(body.error, 'Payment gateway could not create the order at this time. Please try again later.');
      assert.equal(db.payment_transactions.length, txCountBefore);

      const rawBody = JSON.stringify(body);
      for (const forbidden of [
        'ETIMEDOUT',
        '52.74.12.34',
        TEST_SECRET,
        'rzp_test_MockKey123',
        'token-m2',
        'Bearer',
        'ALM002',
      ]) {
        assert.ok(!rawBody.includes(forbidden), `Client response must not expose "${forbidden}"`);
      }

      assert.equal(loggedLines.length, 1);
      const parsed = JSON.parse(loggedLines[0]);
      assert.equal(parsed.event, 'razorpay_order_create_failed');
      assert.equal(parsed.step, 'razorpay.orders.create');
      assert.equal(parsed.upstreamStatus, null);
      assert.equal(parsed.errorCode, 'ETIMEDOUT');
      assert.equal(parsed.reason, null);
      assert.equal(parsed.source, null);
      assert.equal(parsed.mode, 'test');
      assert.ok(parsed.vercelRegion);

      for (const forbidden of [
        '52.74.12.34',
        TEST_SECRET,
        TEST_WEBHOOK_SECRET,
        'rzp_test_MockKey123',
        'token-m2',
        'Bearer',
        'ALM002',
        'Member Two',
        'm2@example.com',
        '9876543211',
        'w3',
      ]) {
        assert.ok(!loggedLines[0].includes(forbidden), `Diagnostic log must not expose "${forbidden}"`);
      }
    } finally {
      nextOrderCreateError = null;
      console.error = origConsoleError;
    }
  });

  it('maps Razorpay SDK failures in /verify (orders.fetch and payments.capture) to 502 without leaking raw details', async () => {
    const orderId = 'order_verify_err_001';
    const payId = 'pay_verify_err_001';
    mockOrders.set(orderId, {
      id: orderId,
      amount: 2500,
      currency: 'INR',
      status: 'created',
      notes: {
        memberId: 'ALM002',
        memberName: 'Member Two',
        month: '10',
        year: '2026',
        amountInr: '25',
        weekKeys: JSON.stringify(['w4']),
      },
    });
    mockPayments.set(payId, {
      id: payId,
      order_id: orderId,
      amount: 2500,
      currency: 'INR',
      status: 'authorized',
      method: 'upi',
      vpa: 'success@razorpay',
    });

    const sig = crypto
      .createHmac('sha256', TEST_SECRET)
      .update(`${orderId}|${payId}`)
      .digest('hex');

    // Case 1: Network failure without statusCode during orders/payments fetch
    const loggedFetch = [];
    const origConsoleError = console.error;
    console.error = (...args) => loggedFetch.push(args.map(String).join(' '));
    const fetchErr = new Error('socket hang up host=api.razorpay.com token-m2');
    fetchErr.code = 'ECONNRESET';
    nextOrderFetchError = fetchErr;

    try {
      const res1 = await fetch(`${baseUrl}/api/payments/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
        body: JSON.stringify({
          razorpay_order_id: orderId,
          razorpay_payment_id: payId,
          razorpay_signature: sig,
        }),
      });
      assert.equal(res1.status, 502);
      const body1 = await res1.json();
      assert.equal(body1.verified, false);
      assert.equal(body1.status, 'failed');
      assert.equal(body1.error, 'Payment gateway could not verify the payment at this time. Please try again later.');
      assert.ok(!JSON.stringify(body1).includes('ECONNRESET'));
      assert.ok(!JSON.stringify(body1).includes('socket hang up'));

      assert.equal(loggedFetch.length, 1);
      const parsed1 = JSON.parse(loggedFetch[0]);
      assert.equal(parsed1.event, 'razorpay_payment_fetch_failed');
      assert.equal(parsed1.upstreamStatus, null);
      assert.equal(parsed1.errorCode, 'ECONNRESET');
      assert.ok(!loggedFetch[0].includes('socket hang up'));
      assert.ok(!loggedFetch[0].includes(orderId));
      assert.ok(!loggedFetch[0].includes(payId));
      assert.ok(!loggedFetch[0].includes('token-m2'));
    } finally {
      nextOrderFetchError = null;
      console.error = origConsoleError;
    }

    // Case 2: Razorpay 403 error during payments.capture
    const loggedCapture = [];
    console.error = (...args) => loggedCapture.push(args.map(String).join(' '));
    nextPaymentCaptureError = {
      statusCode: 403,
      error: {
        code: 'BAD_REQUEST_ERROR',
        description: 'Access Denied during capture',
        reason: 'capture_forbidden',
        source: 'gateway',
      },
    };

    try {
      const res2 = await fetch(`${baseUrl}/api/payments/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
        body: JSON.stringify({
          razorpay_order_id: orderId,
          razorpay_payment_id: payId,
          razorpay_signature: sig,
        }),
      });
      assert.equal(res2.status, 502);
      const body2 = await res2.json();
      assert.equal(body2.verified, false);
      assert.equal(body2.error, 'Payment gateway could not capture the authorized payment at this time. Please try again later.');
      assert.ok(!JSON.stringify(body2).includes('Access Denied'));

      assert.equal(loggedCapture.length, 1);
      const parsed2 = JSON.parse(loggedCapture[0]);
      assert.equal(parsed2.event, 'razorpay_payment_capture_failed');
      assert.equal(parsed2.upstreamStatus, 403);
      assert.equal(parsed2.reason, 'capture_forbidden');
      assert.ok(!loggedCapture[0].includes('Access Denied'));
      assert.ok(!loggedCapture[0].includes(payId));
      assert.ok(!loggedCapture[0].includes('ALM002'));
    } finally {
      nextPaymentCaptureError = null;
      console.error = origConsoleError;
    }
  });

  it('maps razorpay.payments.fetch 403, network error without statusCode, and sanitizes/caps long diagnostic tokens', async () => {
    const orderId = 'order_payfetch_err_001';
    const payId = 'pay_payfetch_err_001';
    mockOrders.set(orderId, {
      id: orderId,
      amount: 2500,
      currency: 'INR',
      status: 'created',
      notes: {
        memberId: 'ALM002',
        memberName: 'Member Two',
        month: '10',
        year: '2026',
        amountInr: '25',
        weekKeys: JSON.stringify(['w4']),
      },
    });

    const sig = crypto
      .createHmac('sha256', TEST_SECRET)
      .update(`${orderId}|${payId}`)
      .digest('hex');

    // Case 1: payments.fetch returns HTTP 403 with overly long / unsanitized metadata
    const logged403 = [];
    const origConsoleError = console.error;
    console.error = (...args) => logged403.push(args.map(String).join(' '));
    nextPaymentFetchError = {
      statusCode: 403,
      error: {
        code: 'BAD REQUEST ERROR WITH SPACES ' + 'X'.repeat(80),
        description: 'Access Denied fetching payment',
        reason: 'payment_lookup\nwith\tbad chars ' + 'Y'.repeat(80),
        source: 'gateway/edge node ' + 'Z'.repeat(60),
      },
    };

    try {
      const res1 = await fetch(`${baseUrl}/api/payments/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
        body: JSON.stringify({
          razorpay_order_id: orderId,
          razorpay_payment_id: payId,
          razorpay_signature: sig,
        }),
      });
      assert.equal(res1.status, 502);
      const body1 = await res1.json();
      assert.equal(body1.verified, false);
      assert.equal(body1.status, 'failed');
      assert.equal(body1.error, 'Payment gateway could not verify the payment at this time. Please try again later.');
      assert.ok(!JSON.stringify(body1).includes('Access Denied'));

      assert.equal(logged403.length, 1);
      const parsed1 = JSON.parse(logged403[0]);
      assert.equal(parsed1.event, 'razorpay_payment_fetch_failed');
      assert.equal(parsed1.step, 'razorpay.orders_payments.fetch');
      assert.equal(parsed1.upstreamStatus, 403);
      assert.ok(parsed1.errorCode && parsed1.errorCode.length <= 48);
      assert.match(parsed1.errorCode, /^[A-Za-z0-9_.-]+$/);
      assert.ok(parsed1.reason && parsed1.reason.length <= 48);
      assert.match(parsed1.reason, /^[A-Za-z0-9_.-]+$/);
      assert.ok(parsed1.source && parsed1.source.length <= 32);
      assert.match(parsed1.source, /^[A-Za-z0-9_.-]+$/);
      assert.ok(!logged403[0].includes('Access Denied'));
      assert.ok(!logged403[0].includes(payId));
      assert.ok(!logged403[0].includes(orderId));
      assert.ok(!logged403[0].includes('ALM002'));
      assert.ok(!logged403[0].includes('token-m2'));
    } finally {
      nextPaymentFetchError = null;
      console.error = origConsoleError;
    }

    // Case 2: payments.fetch fails with a network error having no HTTP statusCode
    const loggedNet = [];
    console.error = (...args) => loggedNet.push(args.map(String).join(' '));
    const netErr = new Error('read ENETUNREACH 52.74.12.34:443 Bearer token-m2');
    netErr.code = 'ENETUNREACH';
    nextPaymentFetchError = netErr;

    try {
      const res2 = await fetch(`${baseUrl}/api/payments/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
        body: JSON.stringify({
          razorpay_order_id: orderId,
          razorpay_payment_id: payId,
          razorpay_signature: sig,
        }),
      });
      assert.equal(res2.status, 502);
      const body2 = await res2.json();
      assert.equal(body2.verified, false);
      assert.equal(body2.status, 'failed');
      assert.equal(body2.error, 'Payment gateway could not verify the payment at this time. Please try again later.');
      assert.ok(!JSON.stringify(body2).includes('ENETUNREACH'));
      assert.ok(!JSON.stringify(body2).includes('52.74.12.34'));

      assert.equal(loggedNet.length, 1);
      const parsed2 = JSON.parse(loggedNet[0]);
      assert.equal(parsed2.event, 'razorpay_payment_fetch_failed');
      assert.equal(parsed2.upstreamStatus, null);
      assert.equal(parsed2.errorCode, 'ENETUNREACH');
      assert.equal(parsed2.reason, null);
      assert.equal(parsed2.source, null);
      assert.ok(!loggedNet[0].includes('52.74.12.34'));
      assert.ok(!loggedNet[0].includes(payId));
      assert.ok(!loggedNet[0].includes(orderId));
      assert.ok(!loggedNet[0].includes('token-m2'));
    } finally {
      nextPaymentFetchError = null;
      console.error = origConsoleError;
    }
  });

  it('rejects malformed create-order requests with 400 and preserves successful 201 order creation', async () => {
    const txCountBeforeBad = db.payment_transactions.length;
    const badRes = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
      body: JSON.stringify({ memberId: 'ALM002', month: 13, year: 2026 }),
    });
    assert.equal(badRes.status, 400);
    assert.equal(db.payment_transactions.length, txCountBeforeBad);

    const invalidAmountRes = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
      body: JSON.stringify({ memberId: 'ALM002', month: 10, year: 2026, amount: 250000 }),
    });
    assert.equal(invalidAmountRes.status, 400);
    assert.equal(db.payment_transactions.length, txCountBeforeBad);

    const zeroAmountRes = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
      body: JSON.stringify({ memberId: 'ALM002', month: 10, year: 2026, amount: 0 }),
    });
    assert.equal(zeroAmountRes.status, 400);
    assert.equal(db.payment_transactions.length, txCountBeforeBad);

    const okVoluntaryHighRes = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
      body: JSON.stringify({ memberId: 'ALM002', month: 10, year: 2026, amount: 500 }),
    });
    assert.equal(okVoluntaryHighRes.status, 201);
    const highBody = await okVoluntaryHighRes.json();
    assert.equal(highBody.amount, 500);
    assert.equal(highBody.amountInPaise, 50000);
    assert.equal(db.payment_transactions.length, txCountBeforeBad + 1);

    const okRes = await fetch(`${baseUrl}/api/payments/create-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer token-m2' },
      body: JSON.stringify({ memberId: 'ALM002', month: 10, year: 2026, weekKeys: ['w1'] }),
    });
    assert.equal(okRes.status, 201);
    const okBody = await okRes.json();
    assert.ok(okBody.orderId.startsWith('order_mock_'));
    assert.equal(okBody.amount, 25);
    assert.equal(okBody.amountInPaise, 2500);
    assert.equal(okBody.currency, 'INR');
    assert.equal(okBody.mode, 'test');
    assert.equal(db.payment_transactions.length, txCountBeforeBad + 2);
  });

  it('Vercel serverless adapters (api/index.js & api/razorpay/webhook.js) handle /api/health and raw-body HMAC webhooks', async () => {
    const http = require('node:http');
    const fs = require('node:fs');
    const path = require('node:path');
    const apiHandlerPath = require.resolve('../../api/index.js');
    const whHandlerPath = require.resolve('../../api/razorpay/webhook.js');
    delete require.cache[apiHandlerPath];
    delete require.cache[whHandlerPath];

    const apiHandler = require('../../api/index.js');
    const whHandler = require('../../api/razorpay/webhook.js');
    assert.equal(whHandler.config?.api?.bodyParser, false);

    const apiServer = http.createServer((req, res) => apiHandler(req, res));
    const whServer = http.createServer((req, res) => whHandler(req, res));
    await new Promise((resolve) => apiServer.listen(0, '127.0.0.1', resolve));
    await new Promise((resolve) => whServer.listen(0, '127.0.0.1', resolve));

    try {
      const apiAddr = apiServer.address();
      const whAddr = whServer.address();

      const healthRes = await fetch(`http://127.0.0.1:${apiAddr.port}/api/health`);
      assert.equal(healthRes.status, 200);
      const healthJson = await healthRes.json();
      assert.equal(healthJson.mode, 'test');

      // Ensure raw Buffer HMAC verification works cleanly via api/razorpay/webhook.js
      const whPayload = JSON.stringify({
        event: 'payment.captured',
        payload: {
          payment: {
            entity: {
              id: 'pay_wh_serverless_001',
              order_id: 'order_wh_serverless_001',
              amount: 2500,
              method: 'upi',
              vpa: 'serverless@okicici',
              notes: {
                memberId: 'ALM002',
                memberName: 'Member Two',
                month: '10',
                year: '2026',
                weekKeys: JSON.stringify(['w1']),
              },
            },
          },
        },
      });
      const whSig = crypto
        .createHmac('sha256', TEST_WEBHOOK_SECRET)
        .update(Buffer.from(whPayload, 'utf8'))
        .digest('hex');

      const badRes = await fetch(`http://127.0.0.1:${whAddr.port}/api/razorpay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'deadbeef' },
        body: whPayload,
      });
      assert.equal(badRes.status, 401);

      const okRes = await fetch(`http://127.0.0.1:${whAddr.port}/api/razorpay/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-razorpay-signature': whSig,
          'x-razorpay-event-id': 'evt_serverless_1',
        },
        body: whPayload,
      });
      assert.equal(okRes.status, 200);
      const okJson = await okRes.json();
      assert.equal(okJson.received, true);
      assert.equal(okJson.processed, true);

      const vercelCfg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../vercel.json'), 'utf8'));
      assert.equal(vercelCfg.outputDirectory, 'build');
      assert.ok(vercelCfg.rewrites.some((r) => r.source === '/api/razorpay/webhook'));
      assert.ok(vercelCfg.rewrites.some((r) => r.source === '/api/(.*)'));
    } finally {
      await Promise.all([
        new Promise((resolve) => apiServer.close(resolve)),
        new Promise((resolve) => whServer.close(resolve)),
      ]);
    }
  });
});

describe('Environment Variable Normalization', () => {
  it('cleanEnvValue trims whitespace and strips matching surrounding quotes without corrupting valid values', () => {
    const resolvedEnvPath = require.resolve('../config/env');
    const prevCache = require.cache[resolvedEnvPath];
    const savedKeys = [
      'RAZORPAY_KEY_ID',
      'RAZORPAY_KEY_SECRET',
      'RAZORPAY_WEBHOOK_SECRET',
      'SUPABASE_URL',
      'SUPABASE_SERVICE_ROLE_KEY',
      'SUPABASE_ANON_KEY',
    ];
    const savedValues = Object.fromEntries(savedKeys.map((k) => [k, process.env[k]]));

    try {
      delete require.cache[resolvedEnvPath];
      process.env.RAZORPAY_KEY_ID = '  "rzp_test_QuotedKey123"  ';
      process.env.RAZORPAY_KEY_SECRET = "  'secret_quoted_456'  ";
      process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec_plain_789 ';
      process.env.SUPABASE_URL = '"https://example.supabase.co/"';
      process.env.SUPABASE_SERVICE_ROLE_KEY = " 'sb_secret_abc' ";
      process.env.SUPABASE_ANON_KEY = 'sb_anon_plain';

      const envMod = require('../config/env');
      assert.equal(envMod.cleanEnvValue('rzp_test_Plain'), 'rzp_test_Plain');
      assert.equal(envMod.cleanEnvValue('  "rzp_test_Double"  '), 'rzp_test_Double');
      assert.equal(envMod.cleanEnvValue(" 'rzp_test_Single' "), 'rzp_test_Single');
      assert.equal(envMod.cleanEnvValue(''), '');
      assert.equal(envMod.cleanEnvValue(undefined), '');
      assert.equal(envMod.cleanEnvValue('"mismatched\''), '"mismatched\'');

      assert.equal(envMod.razorpayKeyId, 'rzp_test_QuotedKey123');
      assert.equal(envMod.razorpayKeySecret, 'secret_quoted_456');
      assert.equal(envMod.razorpayWebhookSecret, 'whsec_plain_789');
      assert.equal(envMod.supabaseUrl, 'https://example.supabase.co');
      assert.equal(envMod.supabaseKey, 'sb_secret_abc');
      assert.equal(envMod.supabaseAnonKey, 'sb_anon_plain');
      assert.equal(envMod.isTestMode, true);
    } finally {
      for (const key of savedKeys) {
        if (savedValues[key] === undefined) delete process.env[key];
        else process.env[key] = savedValues[key];
      }
      if (prevCache) require.cache[resolvedEnvPath] = prevCache;
      else delete require.cache[resolvedEnvPath];
    }
  });
});
