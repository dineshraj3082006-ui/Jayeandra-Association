const express = require('express');
const cors = require('cors');
const {
  port,
  allowedOrigins,
  getVercelOrigins,
  isTestMode,
  razorpayWebhookSecret,
  getMissingConfigErrors,
} = require('./config/env');
const paymentRoutes = require('./routes/paymentRoutes');
const memberRoutes = require('./routes/memberRoutes');
const communityRoutes = require('./routes/communityRoutes');
const webhookRoutes = require('./routes/webhookRoutes');

function isOriginPermitted(origin, req) {
  if (!origin) return true;
  const normalized = origin.replace(/\/+$/, '');
  if (allowedOrigins.includes(normalized)) return true;
  if (getVercelOrigins().includes(normalized)) return true;

  const requestHost = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').trim();
  if (requestHost && (normalized === `https://${requestHost}` || normalized === `http://${requestHost}`)) {
    return true;
  }

  if (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized)) {
    return true;
  }

  return false;
}

function createApp() {
  const app = express();

  app.use(
    cors((req, callback) => {
      const origin = req.header('Origin');
      if (isOriginPermitted(origin, req)) {
        callback(null, { origin: true, credentials: true });
      } else {
        callback(new Error('CORS origin not allowed'));
      }
    })
  );

  // Webhook MUST receive raw Buffer body before express.json() parses JSON
  app.use('/api/razorpay/webhook', express.raw({ type: 'application/json' }), webhookRoutes);
  app.use('/api/community', express.json({ limit: '5mb' }), communityRoutes);

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const missing = getMissingConfigErrors();
    res.json({
      ok: missing.length === 0,
      mode: isTestMode ? 'test' : 'live',
      keyConfigured: Boolean(process.env.RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_SECRET) && missing.length === 0,
      webhookConfigured: Boolean(razorpayWebhookSecret),
      missing,
    });
  });

  app.use('/api/payments', paymentRoutes);
  app.use('/api/members', memberRoutes);

  app.use((err, _req, res, _next) => {
    if (err?.message === 'CORS origin not allowed') {
      return res.status(403).json({ error: err.message });
    }
    return res.status(500).json({ error: err?.message || 'Internal payment server error' });
  });

  return app;
}

if (require.main === module) {
  const missing = getMissingConfigErrors();
  if (missing.length > 0) {
    console.warn('[Razorpay Backend] Missing configuration:', missing.join('; '));
  }
  const app = createApp();
  app.listen(port, () => {
    console.log(`[Razorpay Backend] Listening on http://localhost:${port} (${isTestMode ? 'TEST MODE' : 'LIVE MODE'})`);
  });
}

module.exports = { createApp };
