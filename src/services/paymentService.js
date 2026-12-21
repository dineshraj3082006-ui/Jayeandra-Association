import { supabase } from '../supabase';

const PAYMENTS_TABLE = 'payments';
const TRANSACTIONS_TABLE = 'payment_transactions';
const LOCAL_TX_FALLBACK_KEY = 'jayeandra_upi_tx_fallback';
let transactionsTableUnavailable = false;

export const MONTHLY_AMOUNT = 100;
export const WEEKLY_AMOUNT = 25;
export const MAX_VOLUNTARY_AMOUNT = 100000;
export const WEEKS_LIST = [
  { key: 'w1', label: 'Week 1', amount: 25 },
  { key: 'w2', label: 'Week 2', amount: 25 },
  { key: 'w3', label: 'Week 3', amount: 25 },
  { key: 'w4', label: 'Week 4', amount: 25 },
];

export function toAppPayment(row) {
  if (!row) return null;

  const hasFlagPaid = Boolean(row.is_paid);
  const rawAmount = row.amount !== undefined && row.amount !== null ? Number(row.amount) : (hasFlagPaid ? MONTHLY_AMOUNT : 0);
  const weeks = row.weeks && typeof row.weeks === 'object'
    ? {
        w1: Boolean(row.weeks.w1),
        w2: Boolean(row.weeks.w2),
        w3: Boolean(row.weeks.w3),
        w4: Boolean(row.weeks.w4),
      }
    : { w1: false, w2: false, w3: false, w4: false };
  const paidWeeksCount = [weeks.w1, weeks.w2, weeks.w3, weeks.w4].filter(Boolean).length;
  const finalAmount = rawAmount > 0 ? rawAmount : (hasFlagPaid ? MONTHLY_AMOUNT : paidWeeksCount * WEEKLY_AMOUNT);
  const isPaid = hasFlagPaid || finalAmount > 0;

  return {
    id: row.id,
    memberId: row.member_id,
    memberName: row.member_name,
    month: row.month,
    year: row.year,
    isPaid,
    isPartial: false,
    paidWeeksCount,
    weeks,
    paidDate: row.paid_date,
    amount: finalAmount,
    razorpayOrderId: row.razorpay_order_id || null,
    razorpayPaymentId: row.razorpay_payment_id || null,
    paymentMethod: row.payment_method || 'manual',
    upiVpa: row.upi_vpa || null,
  };
}

// ── Get payment row for a specific member/month/year ─────────────────────────
export async function findPaymentDoc(memberId, month, year) {
  const { data, error } = await supabase
    .from(PAYMENTS_TABLE)
    .select('*')
    .eq('member_id', memberId)
    .eq('month', month)
    .eq('year', year)
    .maybeSingle();

  if (error || !data) return null;
  return toAppPayment(data);
}

// Helper: Safely insert or update while stripping any optional columns not yet added via SQL migration
async function safeSavePayment(payload, existingId = null) {
  const currentPayload = { ...payload };

  for (let attempt = 0; attempt < 8; attempt++) {
    const query = existingId
      ? supabase.from(PAYMENTS_TABLE).update(currentPayload).eq('id', existingId).select().maybeSingle()
      : supabase.from(PAYMENTS_TABLE).insert([currentPayload]).select().maybeSingle();

    const { data, error } = await query;
    if (!error) return data ? toAppPayment(data) : null;

    const msg = error.message || '';
    const match =
      msg.match(/Could not find the '([a-zA-Z0-9_]+)' column/i) ||
      msg.match(/column ['"]?(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)['"]? does not exist/i);

    if (match && match[1] && Object.prototype.hasOwnProperty.call(currentPayload, match[1])) {
      delete currentPayload[match[1]];
      continue;
    }

    console.error('safeSavePayment error:', error);
    throw error;
  }

  throw new Error('Failed to save payment record after schema fallbacks.');
}

// ── Record any voluntary cash contribution amount (add or set) ─────────────────
export async function recordVoluntaryContribution(memberId, memberName, month, year, amountInr, mode = 'add') {
  const cleanAmount = Math.round(Number(amountInr || 0));
  if (!Number.isFinite(cleanAmount) || cleanAmount < 0 || cleanAmount > MAX_VOLUNTARY_AMOUNT) {
    throw new Error(`Please enter a valid contribution amount between ₹0 and ₹${MAX_VOLUNTARY_AMOUNT.toLocaleString()}.`);
  }

  const existing = await findPaymentDoc(memberId, month, year);
  const currentTotal = Number(existing?.amount || 0);
  const nextTotal = mode === 'set' ? cleanAmount : currentTotal + cleanAmount;
  const hasPaid = nextTotal > 0;
  const nowIso = new Date().toISOString();

  const payload = {
    member_id: memberId,
    member_name: memberName,
    month,
    year,
    is_paid: hasPaid,
    paid_date: hasPaid ? (existing?.paidDate || nowIso) : null,
    amount: nextTotal,
    weeks: { w1: hasPaid, w2: hasPaid, w3: hasPaid, w4: hasPaid },
    payment_method: hasPaid ? (existing?.paymentMethod || 'manual') : 'manual',
  };

  return safeSavePayment(payload, existing?.id);
}

// ── Mark Full Month Paid (₹100 directly) ─────────────────────────────────────
export async function markPaid(memberId, memberName, month, year) {
  const existing = await findPaymentDoc(memberId, month, year);
  const now = new Date().toISOString();
  const allWeeks = { w1: true, w2: true, w3: true, w4: true };

  const payload = {
    member_id: memberId,
    member_name: memberName,
    month,
    year,
    is_paid: true,
    paid_date: now,
    amount: MONTHLY_AMOUNT,
    weeks: allWeeks,
    payment_method: existing?.paymentMethod || 'manual',
  };

  return safeSavePayment(payload, existing?.id);
}

// ── Mark Full Month Unpaid (All 4 weeks unpaid) ──────────────────────────────
export async function markUnpaid(memberId, memberName, month, year) {
  const existing = await findPaymentDoc(memberId, month, year);
  const allWeeks = { w1: false, w2: false, w3: false, w4: false };

  const payload = {
    member_id: memberId,
    member_name: memberName,
    month,
    year,
    is_paid: false,
    paid_date: null,
    amount: 0,
    weeks: allWeeks,
    payment_method: 'manual',
    razorpay_order_id: null,
    razorpay_payment_id: null,
    upi_vpa: null,
  };

  return safeSavePayment(payload, existing?.id);
}

// ── Toggle Single Week Payment (₹25 / week) ──────────────────────────────────
export async function toggleWeekPayment(memberId, memberName, month, year, weekKey) {
  const existing = await findPaymentDoc(memberId, month, year);
  const currentWeeks = existing?.weeks || { w1: false, w2: false, w3: false, w4: false };

  const newWeeks = {
    ...currentWeeks,
    [weekKey]: !currentWeeks[weekKey],
  };

  const paidCount = [newWeeks.w1, newWeeks.w2, newWeeks.w3, newWeeks.w4].filter(Boolean).length;
  const newAmount = paidCount * WEEKLY_AMOUNT;
  const isFullPaid = paidCount === 4;
  const paidDate = paidCount > 0 ? (existing?.paidDate || new Date().toISOString()) : null;

  const payload = {
    member_id: memberId,
    member_name: memberName,
    month,
    year,
    is_paid: isFullPaid,
    paid_date: paidDate,
    amount: newAmount,
    weeks: newWeeks,
  };

  return safeSavePayment(payload, existing?.id);
}

// ── Set Specific Week Payment (true or false) ────────────────────────────────
export async function setWeekPayment(memberId, memberName, month, year, weekKey, isWeekPaid) {
  const existing = await findPaymentDoc(memberId, month, year);
  const currentWeeks = existing?.weeks || { w1: false, w2: false, w3: false, w4: false };

  const newWeeks = {
    ...currentWeeks,
    [weekKey]: Boolean(isWeekPaid),
  };

  const paidCount = [newWeeks.w1, newWeeks.w2, newWeeks.w3, newWeeks.w4].filter(Boolean).length;
  const newAmount = paidCount * WEEKLY_AMOUNT;
  const isFullPaid = paidCount === 4;
  const paidDate = paidCount > 0 ? (existing?.paidDate || new Date().toISOString()) : null;

  const payload = {
    member_id: memberId,
    member_name: memberName,
    month,
    year,
    is_paid: isFullPaid,
    paid_date: paidDate,
    amount: newAmount,
    weeks: newWeeks,
  };

  return safeSavePayment(payload, existing?.id);
}

// ── Record UPI Payment (from Razorpay Client Test Mode or Sandbox Mode) ──────
function saveLocalTxFallback(txRecord) {
  try {
    const raw = localStorage.getItem(LOCAL_TX_FALLBACK_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const updated = [txRecord, ...list.filter((t) => t.razorpay_payment_id !== txRecord.razorpay_payment_id)].slice(0, 50);
    localStorage.setItem(LOCAL_TX_FALLBACK_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota issues
  }
}

function getLocalTxFallback(memberId) {
  if (!memberId) return [];
  try {
    const raw = localStorage.getItem(LOCAL_TX_FALLBACK_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return list.filter((t) => t && t.member_id === memberId);
  } catch {
    return [];
  }
}

export async function recordUpiPayment({
  memberId,
  memberName,
  month,
  year,
  weekKeys,
  gatewayPaymentId,
  gatewayOrderId,
  gatewayMode = 'sandbox',
  paymentMethod = 'upi_sandbox',
  upiVpa = null,
}) {
  const existing = await findPaymentDoc(memberId, month, year);
  const currentWeeks = existing?.weeks || { w1: false, w2: false, w3: false, w4: false };
  const mergedWeeks = { ...currentWeeks };

  const validKeys = ['w1', 'w2', 'w3', 'w4'];
  const appliedWeeks = [];
  for (const key of weekKeys || validKeys) {
    if (validKeys.includes(key)) {
      if (!mergedWeeks[key]) appliedWeeks.push(key);
      mergedWeeks[key] = true;
    }
  }

  const paidCount = validKeys.filter((k) => mergedWeeks[k]).length;
  const totalAmount = paidCount * WEEKLY_AMOUNT;
  const isFullPaid = paidCount === 4;
  const nowIso = new Date().toISOString();

  const paymentPayload = {
    member_id: memberId,
    member_name: existing?.memberName || memberName,
    month,
    year,
    is_paid: isFullPaid,
    paid_date: existing?.paidDate || nowIso,
    amount: totalAmount,
    weeks: mergedWeeks,
    razorpay_order_id: gatewayOrderId || null,
    razorpay_payment_id: gatewayPaymentId || null,
    payment_method: paymentMethod,
    upi_vpa: upiVpa || null,
  };

  const savedPayment = await safeSavePayment(paymentPayload, existing?.id);

  const txAmount = (appliedWeeks.length > 0 ? appliedWeeks.length : weekKeys.length) * WEEKLY_AMOUNT;
  const txRecord = {
    member_id: memberId,
    member_name: memberName,
    month,
    year,
    amount: txAmount,
    week_keys: appliedWeeks.length > 0 ? appliedWeeks : weekKeys,
    gateway: 'razorpay',
    mode: gatewayMode,
    razorpay_order_id: gatewayOrderId || null,
    razorpay_payment_id: gatewayPaymentId,
    upi_vpa: upiVpa || null,
    status: 'captured',
    captured_at: nowIso,
    created_at: nowIso,
  };

  // Attempt persisting receipt in payment_transactions table; fall back to local receipt log if table not migrated yet
  let savedToDb = false;
  if (!transactionsTableUnavailable) {
    try {
      const { data, error } = await supabase
        .from(TRANSACTIONS_TABLE)
        .insert([txRecord])
        .select()
        .maybeSingle();
      if (!error && data) {
        savedToDb = true;
      } else if (error && (error.code === 'PGRST205' || error.code === '42P01' || (error.message && error.message.includes('payment_transactions')))) {
        transactionsTableUnavailable = true;
      }
    } catch {
      // Table may not exist yet
    }
  }

  if (!savedToDb) {
    saveLocalTxFallback({ ...txRecord, id: `local_${Date.now()}` });
  }

  return {
    payment: savedPayment || (await findPaymentDoc(memberId, month, year)),
    transaction: txRecord,
  };
}

// ── Fetch Member UPI Transaction Receipts ────────────────────────────────────
export async function getMemberTransactions(memberId) {
  if (!memberId) return [];
  let dbRows = [];
  if (!transactionsTableUnavailable) {
    try {
      const { data, error } = await supabase
        .from(TRANSACTIONS_TABLE)
        .select('*')
        .eq('member_id', memberId)
        .in('status', ['captured', 'failed', 'cancelled'])
        .order('created_at', { ascending: false })
        .limit(30);
      if (!error && data) {
        dbRows = data.filter((r) => !r.member_id || r.member_id === memberId);
      } else if (error && (error.code === 'PGRST205' || error.code === '42P01' || (error.message && error.message.includes('payment_transactions')))) {
        transactionsTableUnavailable = true;
      }
    } catch {
      // payment_transactions not created yet
    }
  }

  const localRows = getLocalTxFallback(memberId);
  const seenIds = new Set(dbRows.map((r) => r.razorpay_payment_id).filter(Boolean));
  const combined = [...dbRows, ...localRows.filter((r) => !seenIds.has(r.razorpay_payment_id))];
  return combined.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

// ── Real-time listener for a single member's payments ────────────────────────
export function subscribeToMemberPayments(memberId, callback) {
  const fetchMemberPayments = () => {
    supabase
      .from(PAYMENTS_TABLE)
      .select('*')
      .eq('member_id', memberId)
      .order('year', { ascending: false })
      .order('month', { ascending: false })
      .then(({ data, error }) => {
        if (!error && data) callback(data.map(toAppPayment));
      });
  };

  fetchMemberPayments();

  const channel = supabase
    .channel(`payments_member_${memberId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: PAYMENTS_TABLE, filter: `member_id=eq.${memberId}` },
      () => {
        fetchMemberPayments();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ── Real-time listener for all payments in a given month/year ─────────────────
export function subscribeToMonthPayments(month, year, callback) {
  const fetchMonth = () => {
    supabase
      .from(PAYMENTS_TABLE)
      .select('*')
      .eq('month', month)
      .eq('year', year)
      .then(({ data, error }) => {
        if (!error && data) callback(data.map(toAppPayment));
      });
  };

  fetchMonth();

  const channel = supabase
    .channel(`payments_month_${month}_${year}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: PAYMENTS_TABLE }, () => {
      fetchMonth();
    })
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ── Real-time listener for all payments ──────────────────────────────────────
export function subscribeToAllPayments(callback) {
  const fetchAll = () => {
    supabase
      .from(PAYMENTS_TABLE)
      .select('*')
      .order('year', { ascending: false })
      .order('month', { ascending: false })
      .then(({ data, error }) => {
        if (!error && data) callback(data.map(toAppPayment));
      });
  };

  fetchAll();

  const channel = supabase
    .channel('payments_all')
    .on('postgres_changes', { event: '*', schema: 'public', table: PAYMENTS_TABLE }, () => {
      fetchAll();
    })
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ── Fetch all Razorpay transactions (Admin Transaction History) ─────────────
export async function getAllTransactions(limitCount = 200) {
  if (transactionsTableUnavailable) return [];
  try {
    const { data, error } = await supabase
      .from(TRANSACTIONS_TABLE)
      .select('*')
      .in('status', ['captured', 'failed', 'cancelled'])
      .order('created_at', { ascending: false })
      .limit(limitCount);

    if (!error && data) return data;
    if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
      transactionsTableUnavailable = true;
    }
    return [];
  } catch {
    return [];
  }
}

export function subscribeToAllTransactions(callback) {
  const loadAll = () => {
    getAllTransactions(200).then((rows) => callback(rows));
  };
  loadAll();

  const channel = supabase
    .channel('payment_transactions_all')
    .on('postgres_changes', { event: '*', schema: 'public', table: TRANSACTIONS_TABLE }, () => {
      loadAll();
    })
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// ── One-time fetch for a month (Admin ledger / fallback without gateway IDs) ──
export async function getMonthPayments(month, year) {
  const { data, error } = await supabase
    .from(PAYMENTS_TABLE)
    .select('id, member_id, member_name, month, year, is_paid, paid_date, amount, weeks, payment_method')
    .eq('month', month)
    .eq('year', year);
  if (error || !data) return [];
  return data.map(toAppPayment);
}

// ── Privacy-preserving Payment Status Overview RPC (Task 5) ───────────────────
export async function getPaymentStatusOverview(month, year) {
  try {
    const { data, error } = await supabase.rpc('get_payment_status_overview', {
      p_month: month,
      p_year: year,
    });
    if (!error && data && typeof data === 'object') {
      return {
        restrictedOverview: true,
        summary: data.summary || {
          totalMembers: 0,
          fullPaidCount: 0,
          partialPaidCount: 0,
          unpaidCount: 0,
          totalCollected: 0,
          totalTarget: 0,
        },
        myPayment: data.myPayment ? toAppPayment(data.myPayment) : null,
        memberStatuses: Array.isArray(data.memberStatuses) ? data.memberStatuses : [],
      };
    }
  } catch {
    // RPC optional in un-migrated local environment
  }

  return {
    restrictedOverview: false,
    fallbackRows: await getMonthPayments(month, year),
  };
}

// ── One-time fetch of all payments ───────────────────────────────────────────
export async function getAllPayments() {
  const { data, error } = await supabase
    .from(PAYMENTS_TABLE)
    .select('*')
    .order('year', { ascending: true })
    .order('month', { ascending: true });
  if (error || !data) return [];
  return data.map(toAppPayment);
}

// ── Aggregate monthly totals for chart ───────────────────────────────────────
export async function getMonthlyTotals(numMonths = 12) {
  const payments = await getAllPayments();
  const totalsMap = {};

  payments.forEach((p) => {
    const key = `${p.year}-${String(p.month).padStart(2, '0')}`;
    totalsMap[key] = (totalsMap[key] || 0) + (p.amount || 0);
  });

  const result = [];
  const now = new Date();
  for (let i = numMonths - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    result.push({
      label: d.toLocaleString('default', { month: 'short', year: '2-digit' }),
      total: totalsMap[key] || 0,
    });
  }
  return result;
}
