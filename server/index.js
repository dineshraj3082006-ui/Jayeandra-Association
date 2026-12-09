const express = require('express');
const cors = require('cors');
const {
  port,
  allowedOrigins,
  isTestMode,
  razorpayWebhookSecret,
  getMissingConfigErrors,
} = require('./config/env');
const paymentRoutes = require('./routes/paymentRoutes');
const webhookRoutes = require('./routes/webhookRoutes');

function createApp() {
  const app = express();

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
          callback(null, true);
        } else {
          callback(new Error('CORS origin not allowed'));
        }
      },
      credentials: true,
    })
  );

  // Webhook MUST receive raw Buffer body before express.json() parses JSON
  app.use('/api/razorpay/webhook', express.raw({ type: 'application/json' }), webhookRoutes);

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const missing = getMissingConfigErrors();
    res.json({
      ok: missing.length === 0,
      mode: isTestMode ? 'test' : 'live',
      keyConfigured: missing.length === 0,
      webhookConfigured: Boolean(razorpayWebhookSecret),
      missing,
    });
  });

  app.use('/api/payments', paymentRoutes);

  app.use((err, _req, res, _next) => {
    res.status(500).json({ error: err?.message || 'Internal payment server error' });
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
