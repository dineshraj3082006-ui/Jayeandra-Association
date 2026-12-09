import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { hmacSha256Hex, timingSafeEqualHex } from '../_shared/razorpayCrypto.ts';
import { applyVerifiedUpiPayment, sanitizeWeekKeys } from '../_shared/paymentDb.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET') || '';
    const keyId = Deno.env.get('RAZORPAY_KEY_ID') || '';
    if (!webhookSecret) {
      return jsonResponse({ error: 'RAZORPAY_WEBHOOK_SECRET is not configured.' }, 503);
    }

    const rawBody = await req.text();
    const headerSignature = req.headers.get('x-razorpay-signature') || '';

    const expectedSig = await hmacSha256Hex(webhookSecret, rawBody);
    if (!timingSafeEqualHex(expectedSig.toLowerCase(), headerSignature.toLowerCase())) {
      return jsonResponse({ error: 'Invalid webhook signature.' }, 401);
    }

    const event = JSON.parse(rawBody);
    if (event.event !== 'payment.captured' && event.event !== 'order.paid' && event.event !== 'payment.failed') {
      return jsonResponse({ received: true, ignoredEvent: event.event });
    }

    if (event.event === 'payment.failed') {
      return jsonResponse({ received: true, recordedFailure: true });
    }

    const paymentEntity = event.payload?.payment?.entity;
    const orderEntity = event.payload?.order?.entity;

    const notes = orderEntity?.notes || paymentEntity?.notes || {};
    const memberId = String(notes.memberId || '').trim();
    const memberName = String(notes.memberName || '').trim();
    const month = Number(notes.month);
    const year = Number(notes.year);
    const weekKeys = sanitizeWeekKeys(
      typeof notes.weekKeys === 'string' ? JSON.parse(notes.weekKeys) : notes.weekKeys
    );

    const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id || '';
    const razorpayPaymentId = paymentEntity?.id || '';

    if (!memberId || !month || !year || weekKeys.length === 0 || !razorpayPaymentId) {
      return jsonResponse({ received: true, skipped: 'Non-association or incomplete order notes.' });
    }

    const mode = keyId.startsWith('rzp_live_') ? 'live' : 'test';
    const result = await applyVerifiedUpiPayment({
      memberId,
      memberName: memberName || memberId,
      month,
      year,
      weekKeys,
      razorpayOrderId,
      razorpayPaymentId,
      upiVpa: paymentEntity?.vpa || null,
      mode,
    });

    return jsonResponse({ received: true, processed: true, ...result });
  } catch (err) {
    return jsonResponse({ error: (err as Error).message || 'Webhook error.' }, 500);
  }
});
