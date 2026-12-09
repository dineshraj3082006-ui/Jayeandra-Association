import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { razorpayBasicAuthHeader } from '../_shared/razorpayCrypto.ts';
import {
  getAdminSupabase,
  resolveWeeksFromRow,
  sanitizeWeekKeys,
  VALID_WEEK_KEYS,
  WEEKLY_AMOUNT,
} from '../_shared/paymentDb.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const keyId = Deno.env.get('RAZORPAY_KEY_ID') || '';
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET') || '';

    if (!keyId || !keySecret) {
      return jsonResponse(
        { error: 'Razorpay API keys are not configured in Supabase Edge Function secrets.' },
        503
      );
    }

    const body = await req.json();
    const memberId = String(body.memberId || '').trim();
    const memberName = String(body.memberName || '').trim();
    const month = Number(body.month);
    const year = Number(body.year);
    const requestedWeeks = sanitizeWeekKeys(body.weekKeys);

    if (!memberId || !memberName || !month || !year || month < 1 || month > 12) {
      return jsonResponse({ error: 'Invalid member, month, or year parameters.' }, 400);
    }

    const supabase = getAdminSupabase();

    // Verify existing payment status so we only charge for actually unpaid weeks
    const { data: existingRow } = await supabase
      .from('payments')
      .select('*')
      .eq('member_id', memberId)
      .eq('month', month)
      .eq('year', year)
      .maybeSingle();

    const currentWeeks = resolveWeeksFromRow(existingRow);
    const targetWeeks = requestedWeeks.length > 0 ? requestedWeeks : [...VALID_WEEK_KEYS];
    const unpaidTargetWeeks = targetWeeks.filter((k) => !currentWeeks[k]);

    if (unpaidTargetWeeks.length === 0) {
      return jsonResponse({ error: 'Selected weeks/month are already paid.' }, 400);
    }

    const amountInr = unpaidTargetWeeks.length * WEEKLY_AMOUNT;
    const amountInPaise = amountInr * 100;
    const receipt = `${memberId}_${year}_${String(month).padStart(2, '0')}_${Date.now()}`.slice(0, 40);

    const orderPayload = {
      amount: amountInPaise,
      currency: 'INR',
      receipt,
      notes: {
        memberId,
        memberName,
        month: String(month),
        year: String(year),
        weekKeys: JSON.stringify(unpaidTargetWeeks),
        paymentType: unpaidTargetWeeks.length === 4 ? 'monthly' : 'weekly',
      },
    };

    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: razorpayBasicAuthHeader(keyId, keySecret),
      },
      body: JSON.stringify(orderPayload),
    });

    const rzpData = await rzpRes.json();
    if (!rzpRes.ok || !rzpData.id) {
      return jsonResponse(
        { error: rzpData?.error?.description || 'Failed to create Razorpay UPI order.' },
        rzpRes.status || 502
      );
    }

    const mode = keyId.startsWith('rzp_live_') ? 'live' : 'test';

    // Log created transaction (ignore if migration not yet run)
    try {
      await supabase.from('payment_transactions').insert([
        {
          member_id: memberId,
          member_name: memberName,
          month,
          year,
          amount: amountInr,
          week_keys: unpaidTargetWeeks,
          gateway: 'razorpay',
          mode,
          razorpay_order_id: rzpData.id,
          status: 'created',
        },
      ]);
    } catch {
      // Optional table
    }

    return jsonResponse({
      orderId: rzpData.id,
      amount: amountInr,
      amountInPaise,
      currency: 'INR',
      keyId,
      mode,
      weekKeys: unpaidTargetWeeks,
    });
  } catch (err) {
    return jsonResponse({ error: (err as Error).message || 'Unexpected error creating order.' }, 500);
  }
});
