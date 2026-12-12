import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuthenticatedUser } from '../_shared/auth.ts';
import {
  hmacSha256Hex,
  razorpayBasicAuthHeader,
  timingSafeEqualHex,
} from '../_shared/razorpayCrypto.ts';
import { applyVerifiedUpiPayment, sanitizeWeekKeys, WEEKLY_AMOUNT } from '../_shared/paymentDb.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authResult = await requireAuthenticatedUser(req);
    if (!authResult.auth) {
      return jsonResponse({ error: authResult.errorMessage || 'Unauthorized' }, authResult.errorStatus || 401);
    }
    const { auth } = authResult;
    const keyId = Deno.env.get('RAZORPAY_KEY_ID') || '';
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET') || '';

    if (!keyId || !keySecret) {
      return jsonResponse({ error: 'Razorpay secrets are not configured.' }, 503);
    }

    const body = await req.json();
    const orderId = String(body.razorpay_order_id || '').trim();
    const paymentId = String(body.razorpay_payment_id || '').trim();
    const signature = String(body.razorpay_signature || '').trim();

    if (!orderId || !paymentId || !signature) {
      return jsonResponse({ error: 'Missing Razorpay payment verification parameters.' }, 400);
    }

    // 1. Verify HMAC-SHA256 signature
    const expectedSig = await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`);
    if (!timingSafeEqualHex(expectedSig.toLowerCase(), signature.toLowerCase())) {
      return jsonResponse({ error: 'Payment signature verification failed.' }, 400);
    }

    // 2. Fetch order & payment from Razorpay to get authoritative notes and status
    const authHeader = razorpayBasicAuthHeader(keyId, keySecret);
    const [orderRes, paymentRes] = await Promise.all([
      fetch(`https://api.razorpay.com/v1/orders/${orderId}`, { headers: { Authorization: authHeader } }),
      fetch(`https://api.razorpay.com/v1/payments/${paymentId}`, { headers: { Authorization: authHeader } }),
    ]);

    const orderData = await orderRes.json();
    const paymentData = await paymentRes.json();

    if (!paymentRes.ok || !orderRes.ok) {
      return jsonResponse({ error: 'Could not verify payment with Razorpay API.' }, 502);
    }

    if (paymentData.status !== 'captured' && paymentData.status !== 'authorized') {
      return jsonResponse({ error: `Payment status is '${paymentData.status}', not completed.` }, 400);
    }

    const notes = orderData.notes || paymentData.notes || {};
    const memberId = String(notes.memberId || '').trim();
    const memberName = String(notes.memberName || memberId).trim();
    const month = Number(notes.month);
    const year = Number(notes.year);
    const parsedWeeks = typeof notes.weekKeys === 'string' ? JSON.parse(notes.weekKeys) : notes.weekKeys;
    const weekKeys = sanitizeWeekKeys(parsedWeeks);

    if (!memberId || !month || !year || weekKeys.length === 0) {
      return jsonResponse({ error: 'Missing authoritative order metadata for updating member payment.' }, 400);
    }

    if (!auth.isAdmin && auth.member?.member_id !== memberId) {
      return jsonResponse({ error: 'Forbidden: Order belongs to a different member.' }, 403);
    }

    const expectedInr = Number(notes.amountInr) > 0 ? Number(notes.amountInr) : weekKeys.length * WEEKLY_AMOUNT;
    const paidInr = Math.round(Number(paymentData.amount || 0) / 100);
    if (paidInr !== expectedInr || paymentData.currency !== 'INR') {
      return jsonResponse({ error: `Payment amount or currency mismatch (expected INR ${expectedInr}).` }, 400);
    }

    const mode = keyId.startsWith('rzp_live_') ? 'live' : 'test';
    const result = await applyVerifiedUpiPayment({
      memberId,
      memberName,
      month,
      year,
      weekKeys,
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature,
      upiVpa: paymentData.vpa || null,
      mode,
    });

    return jsonResponse({
      verified: true,
      mode,
      upiVpa: paymentData.vpa || null,
      paymentId,
      orderId,
      weekKeys,
      ...result,
    });
  } catch (err) {
    return jsonResponse({ error: (err as Error).message || 'Verification failed.' }, 500);
  }
});
