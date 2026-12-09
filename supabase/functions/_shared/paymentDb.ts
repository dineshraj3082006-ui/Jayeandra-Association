import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const WEEKLY_AMOUNT = 25;
export const MONTHLY_AMOUNT = 100;
export const VALID_WEEK_KEYS = ['w1', 'w2', 'w3', 'w4'] as const;

export type WeekKey = typeof VALID_WEEK_KEYS[number];

export interface WeeksState {
  w1: boolean;
  w2: boolean;
  w3: boolean;
  w4: boolean;
}

export function getAdminSupabase() {
  const url = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  return createClient(url, serviceKey);
}

export function resolveWeeksFromRow(row: Record<string, any> | null): WeeksState {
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

export function sanitizeWeekKeys(input: unknown): WeekKey[] {
  if (!Array.isArray(input)) return [];
  const unique = new Set<WeekKey>();
  for (const item of input) {
    if (typeof item === 'string' && (VALID_WEEK_KEYS as readonly string[]).includes(item)) {
      unique.add(item as WeekKey);
    }
  }
  return Array.from(unique);
}

async function safeUpsertPaymentRow(
  supabase: ReturnType<typeof createClient>,
  payload: Record<string, any>,
  existingId?: string
) {
  let currentPayload = { ...payload };
  for (let attempt = 0; attempt < 6; attempt++) {
    const query = existingId
      ? supabase.from('payments').update(currentPayload).eq('id', existingId).select().single()
      : supabase.from('payments').insert([currentPayload]).select().single();

    const { data, error } = await query;
    if (!error) return data;

    const msg = error.message || '';
    const match = msg.match(/column ['"]?([a-zA-Z0-9_]+)['"]? (?:of ['"]?payments['"]? )?(?:does not exist|could not be found)/i)
      || msg.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);

    if (match && match[1] && Object.prototype.hasOwnProperty.call(currentPayload, match[1])) {
      delete currentPayload[match[1]];
      continue;
    }
    throw error;
  }
  throw new Error('Failed to save payment record after column fallbacks.');
}

export async function applyVerifiedUpiPayment(params: {
  memberId: string;
  memberName: string;
  month: number;
  year: number;
  weekKeys: WeekKey[];
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature?: string;
  upiVpa?: string | null;
  mode: 'live' | 'test';
}) {
  const supabase = getAdminSupabase();
  const {
    memberId,
    memberName,
    month,
    year,
    weekKeys,
    razorpayOrderId,
    razorpayPaymentId,
    razorpaySignature,
    upiVpa,
    mode,
  } = params;

  // 1. Idempotency check in payment_transactions (ignore if table doesn't exist yet)
  try {
    const { data: existingTx } = await supabase
      .from('payment_transactions')
      .select('*')
      .eq('razorpay_payment_id', razorpayPaymentId)
      .maybeSingle();

    if (existingTx && existingTx.status === 'captured') {
      const { data: existingPay } = await supabase
        .from('payments')
        .select('*')
        .eq('member_id', memberId)
        .eq('month', month)
        .eq('year', year)
        .maybeSingle();
      return { payment: existingPay, transaction: existingTx, alreadyProcessed: true };
    }
  } catch {
    // Table may not exist yet; proceed cleanly
  }

  // 2. Fetch existing payments row and merge weeks
  const { data: existingRow } = await supabase
    .from('payments')
    .select('*')
    .eq('member_id', memberId)
    .eq('month', month)
    .eq('year', year)
    .maybeSingle();

  const mergedWeeks = resolveWeeksFromRow(existingRow);
  const newlyPaidKeys: WeekKey[] = [];
  for (const wk of weekKeys) {
    if (!mergedWeeks[wk]) newlyPaidKeys.push(wk);
    mergedWeeks[wk] = true;
  }

  const paidWeeksCount = VALID_WEEK_KEYS.filter((k) => mergedWeeks[k]).length;
  const totalAmount = paidWeeksCount * WEEKLY_AMOUNT;
  const isFullPaid = paidWeeksCount === 4;
  const nowIso = new Date().toISOString();

  const paymentPayload: Record<string, any> = {
    member_id: memberId,
    member_name: existingRow?.member_name || memberName,
    month,
    year,
    is_paid: isFullPaid,
    paid_date: existingRow?.paid_date || nowIso,
    amount: totalAmount,
    weeks: mergedWeeks,
    razorpay_order_id: razorpayOrderId,
    razorpay_payment_id: razorpayPaymentId,
    payment_method: 'upi_razorpay',
    upi_vpa: upiVpa || null,
  };

  const savedPayment = await safeUpsertPaymentRow(supabase, paymentPayload, existingRow?.id);

  // 3. Upsert payment_transactions log (gracefully ignore if table doesn't exist yet)
  const txAmount = (newlyPaidKeys.length > 0 ? newlyPaidKeys.length : weekKeys.length) * WEEKLY_AMOUNT;
  let savedTx: Record<string, any> | null = null;
  try {
    const { data: txByOrder } = await supabase
      .from('payment_transactions')
      .select('id')
      .eq('razorpay_order_id', razorpayOrderId)
      .maybeSingle();

    const txPayload = {
      member_id: memberId,
      member_name: memberName,
      month,
      year,
      amount: txAmount,
      week_keys: weekKeys,
      gateway: 'razorpay',
      mode,
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
      razorpay_signature: razorpaySignature || null,
      upi_vpa: upiVpa || null,
      status: 'captured',
      captured_at: nowIso,
    };

    if (txByOrder?.id) {
      const { data } = await supabase
        .from('payment_transactions')
        .update(txPayload)
        .eq('id', txByOrder.id)
        .select()
        .single();
      savedTx = data;
    } else {
      const { data } = await supabase
        .from('payment_transactions')
        .insert([txPayload])
        .select()
        .single();
      savedTx = data;
    }
  } catch {
    // payment_transactions migration not run yet
  }

  return { payment: savedPayment, transaction: savedTx, alreadyProcessed: false };
}
