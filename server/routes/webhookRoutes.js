const express = require('express');
const { razorpayWebhookSecret, isTestMode } = require('../config/env');
const {
  WEEKLY_AMOUNT,
  verifyWebhookSignature,
  sanitizeWeekKeys,
  applyVerifiedPayment,
  recordAttemptStatus,
  processedWebhookEvents,
} = require('../services/paymentRecordService');

const router = express.Router();

// POST /api/razorpay/webhook (uses express.raw({ type: 'application/json' }) mounted in index.js)
router.post('/', async (req, res) => {
  try {
    if (!razorpayWebhookSecret) {
      return res.status(503).json({
        error: 'RAZORPAY_WEBHOOK_SECRET is not configured yet. Set it in server/.env after deploying your backend.',
      });
    }

    const signatureHeader = req.headers['x-razorpay-signature'] || '';
    const rawBodyBuffer = Buffer.isBuffer(req.rawBody)
      ? req.rawBody
      : Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(String(req.body || ''), 'utf8');

    const isValid = verifyWebhookSignature({
      rawBodyBuffer,
      signatureHeader: String(signatureHeader),
      webhookSecret: razorpayWebhookSecret,
    });

    if (!isValid) {
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    const eventId = String(req.headers['x-razorpay-event-id'] || '').trim();
    if (eventId && processedWebhookEvents.has(eventId)) {
      return res.json({ received: true, duplicate: true });
    }

    const event = JSON.parse(rawBodyBuffer.toString('utf8'));
    const eventType = event.event;

    const paymentEntity = event.payload?.payment?.entity;
    const orderEntity = event.payload?.order?.entity;
    const notes = orderEntity?.notes || paymentEntity?.notes || {};

    const memberId = String(notes.memberId || '').trim();
    const memberName = String(notes.memberName || memberId).trim();
    const month = Number(notes.month);
    const year = Number(notes.year);
    let parsedWeekKeys = notes.weekKeys;
    if (typeof parsedWeekKeys === 'string') {
      try {
        parsedWeekKeys = JSON.parse(parsedWeekKeys);
      } catch {
        parsedWeekKeys = [];
      }
    }
    const weekKeys = sanitizeWeekKeys(parsedWeekKeys);
    const hasExplicitAmount = Number(paymentEntity?.amount || 0) > 0 || Number(notes.amountInr || 0) > 0;

    if (!memberId || !month || !year || (weekKeys.length === 0 && !hasExplicitAmount)) {
      if (eventId) processedWebhookEvents.add(eventId);
      return res.json({ received: true, ignored: 'Incomplete alumni association metadata.' });
    }

    const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id || '';
    const razorpayPaymentId = paymentEntity?.id || '';
    const amountInr = paymentEntity?.amount
      ? Math.round(Number(paymentEntity.amount) / 100)
      : weekKeys.length * WEEKLY_AMOUNT;

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      if (!razorpayPaymentId) {
        return res.json({ received: true, ignored: 'Missing payment ID.' });
      }
      const result = await applyVerifiedPayment({
        memberId,
        memberName,
        month,
        year,
        weekKeys,
        razorpayOrderId,
        razorpayPaymentId,
        paymentMethod: paymentEntity?.method || 'upi',
        upiVpa: paymentEntity?.vpa || null,
        amountPaidNowInr: amountInr,
        mode: isTestMode ? 'test' : 'live',
      });
      if (eventId) processedWebhookEvents.add(eventId);
      return res.json({ received: true, processed: true, alreadyProcessed: result.alreadyProcessed });
    }

    if (eventType === 'payment.failed') {
      await recordAttemptStatus({
        memberId,
        memberName,
        month,
        year,
        weekKeys,
        amountInr,
        razorpayOrderId,
        razorpayPaymentId,
        status: 'failed',
        mode: isTestMode ? 'test' : 'live',
        errorReason: paymentEntity?.error_description || 'payment.failed webhook',
      });
      if (eventId) processedWebhookEvents.add(eventId);
      return res.json({ received: true, recordedFailure: true });
    }

    if (eventId) processedWebhookEvents.add(eventId);
    return res.json({ received: true, ignoredEvent: eventType });
  } catch (err) {
    return res.status(500).json({ error: 'Webhook processing error.' });
  }
});

module.exports = router;
