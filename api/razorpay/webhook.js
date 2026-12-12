const { createApp } = require('../../server');

let cachedApp = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApp();
  }
  return cachedApp;
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function webhookHandler(req, res) {
  if (!req.url || !req.url.startsWith('/api/razorpay/webhook')) {
    req.url = '/api/razorpay/webhook';
  }

  if (Buffer.isBuffer(req.rawBody)) {
    req.body = req.rawBody;
    req._body = true;
  } else if (Buffer.isBuffer(req.body)) {
    req.rawBody = req.body;
    req._body = true;
  } else if (typeof req.body === 'string') {
    const buf = Buffer.from(req.body, 'utf8');
    req.rawBody = buf;
    req.body = buf;
    req._body = true;
  } else if (!req.readableEnded) {
    const rawBuffer = await readRawBody(req);
    req.rawBody = rawBuffer;
    req.body = rawBuffer;
    req._body = true;
  } else {
    const serialized = req.body && typeof req.body === 'object' ? JSON.stringify(req.body) : '';
    const buf = Buffer.from(serialized, 'utf8');
    req.rawBody = buf;
    req.body = buf;
    req._body = true;
  }

  const app = getApp();
  return app(req, res);
}

webhookHandler.config = {
  api: {
    bodyParser: false,
  },
};

module.exports = webhookHandler;
