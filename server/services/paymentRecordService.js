const crypto = require('crypto');
const { supabase } = require('../config/env');

const WEEKLY_AMOUNT = 25;
const MONTHLY_AMOUNT = 100;
const VALID_WEEK_KEYS = ['w1', 'w2', 'w3', 'w4'];
const PAYMENTS_TABLE = 'payments';
const TRANSACTIONS_TABLE = 'payment_transactions';

// In-memory idempotency & audit fallback when payment_transactions SQL migration hasn't run yet
const processedPaymentIds = new Set();
const processedWebhookEvents = new Set();
const localTransactionFallback = [];
let transactionsTableUnavailable = false;

function timingSafeHexCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a.toLowerCase(), 'utf8');
  const bufB = Buffer.from(b.toLowerCase(), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyRazorpaySignature({ orderId, paymentId, signature, secret }) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return timingSafeHexCompare(expected, signature);
}

function verifyWebhookSignature({ rawBodyBuffer, signatureHeader, webhookSecret }) {
  if (!rawBodyBuffer || !signatureHeader || !webhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBodyBuffer)
    .digest('hex');
  return timingSafeHexCompare(expected, signatureHeader);
}

function resolveWeeksFromRow(row) {
  if (!row) return { w1: false, w2: false, w3: false, w4: false };
  if (row.weeks && typeof row.weeks === 'object') {
    return {
      w1: Boolean(row.weeks.w1),
      w2: Boolean(row.weeks.w2),
      w3: Boolean(row.weeks.w3),
      w4: Boolean(row.weeks.w4),
    };
  }
  const isPaid = Boolean(row.is_paid);
  const rawAmount = Number(row.amount || 0);
  if (isPaid || rawAmount >= 100) return { w1: true, w2: true, w3: true, w4: true };
  if (rawAmount >= 75) return { w1: true, w2: true, w3: true, w4: false };
  if (rawAmount >= 50) return { w1: true, w2: true, w3: false, w4: false };
  if (rawAmount >= 25) return { w1: true, w2: false, w3: false, w4: false };
  return { w1: false, w2: false, w3: false, w4: false };
}

function sanitizeWeekKeys(input) {
  if (!Array.isArray(input)) return [];
  const unique = new Set();
  for (const key of input) {
    if (typeof key === 'string' && VALID_WEEK_KEYS.includes(key)) {
      unique.add(key);
    }
  }
  return Array.from(unique);
}

function toAppPayment(row) {
  if (!row) return null;
  const weeks = resolveWeeksFromRow(row);
  const paidWeeksCount = VALID_WEEK_KEYS.filter((k) => weeks[k]).length;
  const isPaid = Boolean(row.is_paid) || paidWeeksCount === 4 || Number(row.amount || 0) >= MONTHLY_AMOUNT;
  const amount = Number(row.amount || (isPaid ? MONTHLY_AMOUNT : paidWeeksCount * WEEKLY_AMOUNT));

  return {
    id: row.id,
    memberId: row.member_id,
    memberName: row.member_name,
    month: row.month,
    year: row.year,
    isPaid,
    isPartial: paidWeeksCount > 0 && paidWeeksCount < 4,
    paidWeeksCount,
    weeks,
    amount,
    paidDate: row.paid_date || null,
    razorpayOrderId: row.razorpay_order_id || null,
    razorpayPaymentId: row.razorpay_payment_id || null,
    paymentMethod: row.payment_method || 'manual',
    upiVpa: row.upi_vpa || null,
  };
}

async function safeUpsertPaymentRow(payload, existingId = null) {
  const currentPayload = { ...payload };
  for (let attempt = 0; attempt < 8; attempt++) {
    const query = existingId
      ? supabase.from(PAYMENTS_TABLE).update(currentPayload).eq('id', existingId).select().single()
      : supabase.from(PAYMENTS_TABLE).insert([currentPayload]).select().single();

    const { data, error } = await query;
    if (!error) return toAppPayment(data);

    const msg = error.message || '';
    const match =
      msg.match(/Could not find the '([a-zA-Z0-9_]+)' column/i) ||
      msg.match(/column ['"]?(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)['"]? does not exist/i);

    if (match && match[1] && Object.prototype.hasOwnProperty.call(currentPayload, match[1])) {
      delete currentPayload[match[1]];
      continue;
    }
    throw error;
  }
  throw new Error('Failed to persist payment record.');
}

async function getAuthoritativeInvoiceSummary(memberId, month, year) {
  const [{ data: memberRow, error: memErr }, { data: paymentRow, error: payErr }] = await Promise.all([
    supabase.from('members').select('*').eq('member_id', memberId).maybeSingle(),
    supabase
      .from(PAYMENTS_TABLE)
      .select('*')
      .eq('member_id', memberId)
      .eq('month', month)
      .eq('year', year)
      .maybeSingle(),
  ]);

  if (memErr) throw memErr;
  if (payErr) throw payErr;
  if (!memberRow) {
    return null;
  }

  const weeks = resolveWeeksFromRow(paymentRow);
  const paidWeeksCount = VALID_WEEK_KEYS.filter((k) => weeks[k]).length;
  const previouslyPaidAmount = paymentRow
    ? Math.min(MONTHLY_AMOUNT, Number(paymentRow.amount ?? paidWeeksCount * WEEKLY_AMOUNT))
    : 0;
  const outstandingBalance = Math.max(0, MONTHLY_AMOUNT - previouslyPaidAmount);

  const status = outstandingBalance === 0 ? 'paid' : previouslyPaidAmount > 0 ? 'partial' : 'unpaid';

  return {
    member: {
      id: memberRow.id,
      memberId: memberRow.member_id,
      name: memberRow.name,
      email: memberRow.email,
      phone: memberRow.phone || '',
      batch: memberRow.batch,
      group: memberRow.school_group,
      isActive: memberRow.is_active !== false,
    },
    month,
    year,
    invoiceAmount: MONTHLY_AMOUNT,
    previouslyPaidAmount,
    outstandingBalance,
    weeks,
    unpaidWeeks: VALID_WEEK_KEYS.filter((k) => !weeks[k]),
    status,
    payment: toAppPayment(paymentRow),
    existingPaymentRowId: paymentRow?.id || null,
  };
}

async function saveTransactionRecord(txPayload) {
  if (!transactionsTableUnavailable) {
    try {
      let query;
      if (txPayload.razorpay_order_id) {
        const { data: existingByOrder } = await supabase
          .from(TRANSACTIONS_TABLE)
          .select('*')
          .eq('razorpay_order_id', txPayload.razorpay_order_id)
          .maybeSingle();

        if (existingByOrder?.id) {
          if (existingByOrder.status === 'captured') {
            return existingByOrder;
          }
          query = supabase
            .from(TRANSACTIONS_TABLE)
            .update(txPayload)
            .eq('id', existingByOrder.id)
            .select()
            .single();
        }
      }

      if (!query) {
        query = supabase.from(TRANSACTIONS_TABLE).insert([txPayload]).select().single();
      }

      const { data, error } = await query;
      if (!error && data) return data;

      if (
        error &&
        (error.code === 'PGRST205' ||
          error.code === '42P01' ||
          (error.message && error.message.includes(TRANSACTIONS_TABLE)))
      ) {
        transactionsTableUnavailable = true;
      }
    } catch {
      // Fallback safely if table not yet migrated
    }
  }

  const existingIdx = localTransactionFallback.findIndex(
    (t) =>
      (txPayload.razorpay_payment_id && t.razorpay_payment_id === txPayload.razorpay_payment_id) ||
      (txPayload.razorpay_order_id && t.razorpay_order_id === txPayload.razorpay_order_id)
  );
  const record = { id: `srv_tx_${Date.now()}`, ...txPayload };
  if (existingIdx >= 0) {
    localTransactionFallback[existingIdx] = { ...localTransactionFallback[existingIdx], ...record };
    return localTransactionFallback[existingIdx];
  }
  localTransactionFallback.unshift(record);
  return record;
}

async function isPaymentAlreadyProcessed(razorpayPaymentId) {
  if (!razorpayPaymentId) return false;
  if (processedPaymentIds.has(razorpayPaymentId)) return true;

  if (!transactionsTableUnavailable) {
    try {
      const { data, error } = await supabase
        .from(TRANSACTIONS_TABLE)
        .select('id, status')
        .eq('razorpay_payment_id', razorpayPaymentId)
        .maybeSingle();

      if (!error && data?.status === 'captured') {
        processedPaymentIds.add(razorpayPaymentId);
        return true;
      }
    } catch {
      // Ignore missing table
    }
  }

  const { data: row } = await supabase
    .from(PAYMENTS_TABLE)
    .select('id')
    .eq('razorpay_payment_id', razorpayPaymentId)
    .maybeSingle();

  if (row?.id) {
    processedPaymentIds.add(razorpayPaymentId);
    return true;
  }

  return false;
}

async function applyVerifiedPayment({
  memberId,
  memberName,
  month,
  year,
  weekKeys,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature = null,
  paymentMethod = 'upi',
  upiVpa = null,
  amountPaidNowInr,
  mode = 'test',
}) {
  const alreadyProcessed = await isPaymentAlreadyProcessed(razorpayPaymentId);
  const summary = await getAuthoritativeInvoiceSummary(memberId, month, year);
  if (!summary) {
    throw new Error(`Member ${memberId} not found.`);
  }

  if (alreadyProcessed) {
    let existingTx = null;
    if (!transactionsTableUnavailable && razorpayPaymentId) {
      try {
        const { data } = await supabase
          .from(TRANSACTIONS_TABLE)
          .select('*')
          .eq('razorpay_payment_id', razorpayPaymentId)
          .maybeSingle();
        if (data) existingTx = data;
      } catch {
        // Ignore
      }
    }
    return {
      alreadyProcessed: true,
      payment: summary.payment,
      transaction: existingTx,
      invoiceSummary: summary,
    };
  }

  const mergedWeeks = { ...summary.weeks };
  const targetWeeks = sanitizeWeekKeys(weekKeys);
  const effectivePaidNow = Number(amountPaidNowInr || 0);
  const updatedAmount = Math.min(MONTHLY_AMOUNT, summary.previouslyPaidAmount + effectivePaidNow);
  const totalWeeksCovered = Math.min(4, Math.floor(updatedAmount / WEEKLY_AMOUNT));

  if (effectivePaidNow >= targetWeeks.length * WEEKLY_AMOUNT) {
    for (const wk of targetWeeks) {
      mergedWeeks[wk] = true;
    }
  }
  for (let i = 0; i < totalWeeksCovered; i++) {
    mergedWeeks[VALID_WEEK_KEYS[i]] = true;
  }

  const paidWeeksCount = VALID_WEEK_KEYS.filter((k) => mergedWeeks[k]).length;
  const isFullPaid = updatedAmount >= MONTHLY_AMOUNT || paidWeeksCount === 4;
  const nowIso = new Date().toISOString();

  const payload = {
    member_id: memberId,
    member_name: summary.member.name || memberName,
    month,
    year,
    is_paid: isFullPaid,
    paid_date: summary.payment?.paidDate || nowIso,
    amount: updatedAmount,
    weeks: mergedWeeks,
    razorpay_order_id: razorpayOrderId,
    razorpay_payment_id: razorpayPaymentId,
    payment_method: paymentMethod === 'upi' ? 'upi_razorpay' : `razorpay_${paymentMethod}`,
    upi_vpa: upiVpa || null,
  };

  const savedPayment = await safeUpsertPaymentRow(payload, summary.existingPaymentRowId);
  processedPaymentIds.add(razorpayPaymentId);

  const txRecord = await saveTransactionRecord({
    member_id: memberId,
    member_name: summary.member.name || memberName,
    month,
    year,
    amount: amountPaidNowInr,
    week_keys: targetWeeks,
    gateway: 'razorpay',
    mode,
    razorpay_order_id: razorpayOrderId,
    razorpay_payment_id: razorpayPaymentId,
    razorpay_signature: razorpaySignature,
    upi_vpa: upiVpa || null,
    status: 'captured',
    captured_at: nowIso,
    created_at: nowIso,
  });

  const refreshedSummary = await getAuthoritativeInvoiceSummary(memberId, month, year);

  return {
    alreadyProcessed: false,
    payment: savedPayment,
    transaction: txRecord,
    invoiceSummary: refreshedSummary,
  };
}

async function recordAttemptStatus({
  memberId,
  memberName,
  month,
  year,
  weekKeys,
  amountInr,
  razorpayOrderId,
  razorpayPaymentId = null,
  status = 'failed',
  mode = 'test',
  errorReason = null,
}) {
  if (!transactionsTableUnavailable && razorpayPaymentId) {
    try {
      const { data: existing, error } = await supabase
        .from(TRANSACTIONS_TABLE)
        .select('*')
        .eq('razorpay_payment_id', razorpayPaymentId)
        .eq('status', status)
        .maybeSingle();
      if (!error && existing?.id) {
        return existing;
      }
    } catch {
      // Optional table fallback below
    }
  }

  return saveTransactionRecord({
    member_id: memberId,
    member_name: memberName || memberId,
    month,
    year,
    amount: amountInr || 0,
    week_keys: sanitizeWeekKeys(weekKeys),
    gateway: 'razorpay',
    mode,
    razorpay_order_id: razorpayOrderId || null,
    razorpay_payment_id: razorpayPaymentId || `${status}_${Date.now()}`,
    upi_vpa: errorReason ? String(errorReason).slice(0, 120) : null,
    status,
    created_at: new Date().toISOString(),
  });
}

async function getMemberTransactionsFromServer(memberId, month = null, year = null) {
  let dbRows = [];
  if (!transactionsTableUnavailable) {
    try {
      let query = supabase
        .from(TRANSACTIONS_TABLE)
        .select('*')
        .eq('member_id', memberId)
        .in('status', ['captured', 'failed', 'cancelled'])
        .order('created_at', { ascending: false })
        .limit(50);

      if (month) query = query.eq('month', Number(month));
      if (year) query = query.eq('year', Number(year));

      const { data, error } = await query;
      if (!error && data) {
        dbRows = data;
      } else if (
        error &&
        (error.code === 'PGRST205' ||
          error.code === '42P01' ||
          (error.message && error.message.includes(TRANSACTIONS_TABLE)))
      ) {
        transactionsTableUnavailable = true;
      }
    } catch {
      // Optional table
    }
  }

  const localFiltered = localTransactionFallback.filter((t) => {
    if (t.member_id !== memberId) return false;
    if (!['captured', 'failed', 'cancelled'].includes(t.status)) return false;
    if (month && Number(t.month) !== Number(month)) return false;
    if (year && Number(t.year) !== Number(year)) return false;
    return true;
  });

  const seen = new Set(dbRows.map((r) => r.razorpay_payment_id || r.razorpay_order_id).filter(Boolean));
  return [
    ...dbRows,
    ...localFiltered.filter((r) => !seen.has(r.razorpay_payment_id || r.razorpay_order_id)),
  ];
}

module.exports = {
  WEEKLY_AMOUNT,
  MONTHLY_AMOUNT,
  VALID_WEEK_KEYS,
  verifyRazorpaySignature,
  verifyWebhookSignature,
  sanitizeWeekKeys,
  resolveWeeksFromRow,
  getAuthoritativeInvoiceSummary,
  applyVerifiedPayment,
  recordAttemptStatus,
  saveTransactionRecord,
  getMemberTransactionsFromServer,
  processedWebhookEvents,
};
