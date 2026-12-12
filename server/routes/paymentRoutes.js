const express = require('express');
const {
  razorpay,
  razorpayKeyId,
  razorpayKeySecret,
  isTestMode,
  getMissingConfigErrors,
} = require('../config/env');
const { requireAuth, canAccessMember } = require('../middleware/auth');
const {
  WEEKLY_AMOUNT,
  VALID_WEEK_KEYS,
  verifyRazorpaySignature,
  sanitizeWeekKeys,
  getAuthoritativeInvoiceSummary,
  applyVerifiedPayment,
  recordAttemptStatus,
  saveTransactionRecord,
  getMemberTransactionsFromServer,
} = require('../services/paymentRecordService');

const router = express.Router();

function sanitizeDiagnosticToken(raw, maxLen = 48) {
  if (raw === undefined || raw === null) return null;
  const cleaned = String(raw)
    .trim()
    .replace(/[^A-Za-z0-9_.-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, maxLen);
  return cleaned || null;
}

function logRazorpayDiagnostic(event, step, err) {
  const upstreamStatus = Number(err?.statusCode || err?.status || 0) || null;
  const errorCode = sanitizeDiagnosticToken(err?.error?.code || err?.code, 48);
  const reason = sanitizeDiagnosticToken(err?.error?.reason, 48);
  const source = sanitizeDiagnosticToken(err?.error?.source, 32);

  console.error(
    JSON.stringify({
      event,
      step,
      upstreamStatus,
      errorCode,
      reason,
      source,
      mode: isTestMode ? 'test' : 'live',
      vercelRegion: sanitizeDiagnosticToken(process.env.VERCEL_REGION || 'local', 32) || 'local',
    })
  );
}

function parseNotesWeekKeys(rawNotesWeeks, fallbackBodyWeeks) {
  if (typeof rawNotesWeeks === 'string') {
    try {
      return sanitizeWeekKeys(JSON.parse(rawNotesWeeks));
    } catch {
      return [];
    }
  }
  return sanitizeWeekKeys(rawNotesWeeks || fallbackBodyWeeks);
}

// POST /api/payments/create-order
router.post('/create-order', requireAuth, async (req, res) => {
  try {
    const missing = getMissingConfigErrors();
    if (missing.length > 0 || !razorpay) {
      return res.status(503).json({
        error: `Razorpay backend is missing configuration: ${missing.join(', ')}`,
      });
    }

    const memberId = String(req.body.memberId || req.auth.member?.member_id || '').trim();
    const month = Number(req.body.month);
    const year = Number(req.body.year);
    const requestedWeeks = sanitizeWeekKeys(req.body.weekKeys);

    if (!memberId || !month || !year || month < 1 || month > 12 || year < 2000) {
      return res.status(400).json({ error: 'Valid memberId, month, and year are required.' });
    }

    if (!canAccessMember(req.auth, memberId)) {
      return res.status(403).json({ error: 'Forbidden: You can only create payment orders for your own membership.' });
    }

    const summary = await getAuthoritativeInvoiceSummary(memberId, month, year);
    if (!summary) {
      return res.status(404).json({ error: 'Member record not found.' });
    }
    if (!summary.member.isActive) {
      return res.status(400).json({ error: 'Inactive membership cannot initiate payments.' });
    }
    if (summary.outstandingBalance <= 0) {
      return res.status(400).json({ error: 'This monthly contribution is already fully paid.' });
    }

    const targetWeeks = requestedWeeks.length > 0 ? requestedWeeks : VALID_WEEK_KEYS;
    const unpaidTargetWeeks = targetWeeks.filter((wk) => !summary.weeks[wk]);

    if (unpaidTargetWeeks.length === 0) {
      return res.status(400).json({ error: 'All selected weeks for this month are already paid.' });
    }

    const rawCustomAmount = req.body.amount;
    const hasCustomAmount = rawCustomAmount !== undefined && rawCustomAmount !== null && String(rawCustomAmount).trim() !== '';
    let amountInr = unpaidTargetWeeks.length * WEEKLY_AMOUNT;
    let coveredWeekKeys = unpaidTargetWeeks;

    if (hasCustomAmount) {
      const parsedAmount = Math.round(Number(rawCustomAmount));
      if (!Number.isFinite(parsedAmount) || parsedAmount < 1) {
        return res.status(400).json({ error: 'Please enter a valid amount (minimum ₹1).' });
      }
      if (parsedAmount > summary.outstandingBalance) {
        return res.status(400).json({
          error: `Entered amount ₹${parsedAmount} exceeds outstanding balance of ₹${summary.outstandingBalance}.`,
        });
      }
      amountInr = parsedAmount;
      const totalPaidWeeksAfter = Math.min(4, Math.floor((summary.previouslyPaidAmount + amountInr) / WEEKLY_AMOUNT));
      const alreadyPaidWeeksCount = 4 - summary.unpaidWeeks.length;
      const newlyClearedWeeks = Math.max(0, totalPaidWeeksAfter - alreadyPaidWeeksCount);
      coveredWeekKeys = newlyClearedWeeks > 0
        ? summary.unpaidWeeks.slice(0, newlyClearedWeeks)
        : [summary.unpaidWeeks[0]];
    } else if (amountInr > summary.outstandingBalance) {
      return res.status(400).json({ error: 'Requested amount exceeds outstanding balance.' });
    }

    const amountInPaise = amountInr * 100;
    const receipt = `${memberId}_${year}_${String(month).padStart(2, '0')}_${Date.now()}`.slice(0, 40);

    let rzpOrder;
    try {
      rzpOrder = await razorpay.orders.create({
        amount: amountInPaise,
        currency: 'INR',
        receipt,
        notes: {
          memberId,
          memberName: summary.member.name,
          month: String(month),
          year: String(year),
          amountInr: String(amountInr),
          weekKeys: JSON.stringify(coveredWeekKeys),
          paymentType: amountInr >= summary.outstandingBalance && summary.previouslyPaidAmount === 0 ? 'monthly' : 'partial',
        },
      });
    } catch (rzpErr) {
      logRazorpayDiagnostic('razorpay_order_create_failed', 'razorpay.orders.create', rzpErr);

      return res.status(502).json({
        error: 'Payment gateway could not create the order at this time. Please try again later.',
      });
    }

    await saveTransactionRecord({
      member_id: memberId,
      member_name: summary.member.name,
      month,
      year,
      amount: amountInr,
      week_keys: coveredWeekKeys,
      gateway: 'razorpay',
      mode: isTestMode ? 'test' : 'live',
      razorpay_order_id: rzpOrder.id,
      status: 'created',
      created_at: new Date().toISOString(),
    });

    return res.status(201).json({
      orderId: rzpOrder.id,
      amount: amountInr,
      amountInPaise,
      currency: 'INR',
      keyId: razorpayKeyId,
      mode: isTestMode ? 'test' : 'live',
      weekKeys: coveredWeekKeys,
      invoiceSummary: summary,
    });
  } catch (err) {
    logRazorpayDiagnostic('create_order_internal_error', 'create_order', err);
    return res.status(500).json({ error: 'Unable to process payment order request. Please try again.' });
  }
});

// POST /api/payments/verify
router.post('/verify', requireAuth, async (req, res) => {
  try {
    if (!razorpay || !razorpayKeySecret) {
      return res.status(503).json({ error: 'Razorpay credentials not configured on backend.' });
    }

    const orderId = String(req.body.razorpay_order_id || '').trim();
    const paymentId = String(req.body.razorpay_payment_id || '').trim();
    const signature = String(req.body.razorpay_signature || '').trim();

    if (!orderId || !paymentId || !signature) {
      return res.status(400).json({
        verified: false,
        status: 'failed',
        error: 'Missing Razorpay verification fields (order_id, payment_id, signature).',
      });
    }

    // 1. Cryptographic HMAC SHA256 signature verification
    const signatureValid = verifyRazorpaySignature({
      orderId,
      paymentId,
      signature,
      secret: razorpayKeySecret,
    });

    if (!signatureValid) {
      return res.status(400).json({
        verified: false,
        status: 'failed',
        error: 'Invalid payment signature. Verification rejected.',
      });
    }

    // 2. Fetch authoritative order & payment from Razorpay API
    let rzpOrder;
    let rzpPayment;
    try {
      [rzpOrder, rzpPayment] = await Promise.all([
        razorpay.orders.fetch(orderId),
        razorpay.payments.fetch(paymentId),
      ]);
    } catch (rzpErr) {
      logRazorpayDiagnostic('razorpay_payment_fetch_failed', 'razorpay.orders_payments.fetch', rzpErr);
      return res.status(502).json({
        verified: false,
        status: 'failed',
        error: 'Payment gateway could not verify the payment at this time. Please try again later.',
      });
    }

    if (!rzpOrder || !rzpPayment) {
      return res.status(404).json({ verified: false, status: 'failed', error: 'Order or payment not found in Razorpay.' });
    }

    if (rzpPayment.order_id !== orderId) {
      return res.status(400).json({ verified: false, status: 'failed', error: 'Payment does not belong to this order.' });
    }

    if (rzpPayment.currency !== 'INR' || Number(rzpPayment.amount) !== Number(rzpOrder.amount)) {
      return res.status(400).json({ verified: false, status: 'failed', error: 'Payment amount or currency mismatch.' });
    }

    // Auto-capture if Razorpay returned 'authorized' in Test Mode
    let effectivePayment = rzpPayment;
    if (rzpPayment.status === 'authorized') {
      try {
        effectivePayment = await razorpay.payments.capture(paymentId, rzpPayment.amount, 'INR');
      } catch (rzpErr) {
        logRazorpayDiagnostic('razorpay_payment_capture_failed', 'razorpay.payments.capture', rzpErr);
        return res.status(502).json({
          verified: false,
          status: 'failed',
          error: 'Payment gateway could not capture the authorized payment at this time. Please try again later.',
        });
      }
    }

    if (effectivePayment.status !== 'captured') {
      return res.status(400).json({
        verified: false,
        status: effectivePayment.status === 'failed' ? 'failed' : 'pending',
        error: `Payment is in '${effectivePayment.status}' state and cannot be marked paid.`,
      });
    }

    const notes = rzpOrder.notes || effectivePayment.notes || {};
    const memberId = String(notes.memberId || req.body.memberId || '').trim();
    const month = Number(notes.month || req.body.month);
    const year = Number(notes.year || req.body.year);
    const weekKeys = parseNotesWeekKeys(notes.weekKeys, req.body.weekKeys);

    if (!memberId || !month || !year || weekKeys.length === 0) {
      return res.status(400).json({ verified: false, status: 'failed', error: 'Order metadata incomplete.' });
    }

    if (!canAccessMember(req.auth, memberId)) {
      return res.status(403).json({ verified: false, status: 'failed', error: 'Forbidden: Order belongs to a different member.' });
    }

    const expectedInr = Number(notes.amountInr) > 0
      ? Number(notes.amountInr)
      : weekKeys.length * WEEKLY_AMOUNT;
    const paidInr = Math.round(Number(effectivePayment.amount) / 100);
    if (paidInr !== expectedInr) {
      return res.status(400).json({
        verified: false,
        status: 'failed',
        error: `Amount mismatch: expected ₹${expectedInr}, received ₹${paidInr}.`,
      });
    }

    const result = await applyVerifiedPayment({
      memberId,
      memberName: String(notes.memberName || memberId),
      month,
      year,
      weekKeys,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
      paymentMethod: effectivePayment.method || 'upi',
      upiVpa: effectivePayment.vpa || null,
      amountPaidNowInr: paidInr,
      mode: isTestMode ? 'test' : 'live',
    });

    return res.json({
      verified: true,
      status: 'successful',
      alreadyProcessed: result.alreadyProcessed,
      orderId,
      paymentId,
      paymentMethod: effectivePayment.method || 'upi',
      upiVpa: effectivePayment.vpa || null,
      amount: paidInr,
      weekKeys,
      payment: result.payment,
      transaction: result.transaction,
      invoiceSummary: result.invoiceSummary,
    });
  } catch (err) {
    logRazorpayDiagnostic('verify_payment_internal_error', 'verify_payment', err);
    return res.status(500).json({
      verified: false,
      status: 'failed',
      error: 'Unable to verify payment right now. Please try again.',
    });
  }
});

// POST /api/payments/mark-failed
router.post('/mark-failed', requireAuth, async (req, res) => {
  try {
    const memberId = String(req.body.memberId || req.auth.member?.member_id || '').trim();
    if (!canAccessMember(req.auth, memberId)) {
      return res.status(403).json({ error: 'Forbidden.' });
    }

    const status = req.body.status === 'cancelled' ? 'cancelled' : 'failed';
    const record = await recordAttemptStatus({
      memberId,
      memberName: req.auth.member?.name || memberId,
      month: Number(req.body.month),
      year: Number(req.body.year),
      weekKeys: req.body.weekKeys,
      amountInr: Number(req.body.amount || 0),
      razorpayOrderId: req.body.orderId,
      razorpayPaymentId: req.body.paymentId,
      status,
      mode: isTestMode ? 'test' : 'live',
      errorReason: req.body.reason || status,
    });

    return res.json({ recorded: true, status, transaction: record });
  } catch (err) {
    logRazorpayDiagnostic('mark_failed_internal_error', 'mark_failed', err);
    return res.status(500).json({ error: 'Unable to log payment attempt.' });
  }
});

// GET /api/payments/status?memberId=...&month=...&year=...
router.get('/status', requireAuth, async (req, res) => {
  try {
    const now = new Date();
    const memberId = String(req.query.memberId || req.auth.member?.member_id || '').trim();
    const month = Number(req.query.month || now.getMonth() + 1);
    const year = Number(req.query.year || now.getFullYear());

    if (!memberId) {
      return res.status(400).json({ error: 'memberId is required.' });
    }

    if (!canAccessMember(req.auth, memberId)) {
      return res.status(403).json({ error: 'Forbidden: You may only view your own payment status.' });
    }

    const summary = await getAuthoritativeInvoiceSummary(memberId, month, year);
    if (!summary) {
      return res.status(404).json({ error: 'Member not found.' });
    }

    const transactions = await getMemberTransactionsFromServer(memberId, month, year);

    return res.json({
      ...summary,
      transactions,
    });
  } catch (err) {
    logRazorpayDiagnostic('payment_status_internal_error', 'payment_status', err);
    return res.status(500).json({ error: 'Failed to retrieve payment status.' });
  }
});

module.exports = router;
