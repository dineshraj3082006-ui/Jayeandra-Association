const path = require('path');
const dotenv = require('dotenv');
const Razorpay = require('razorpay');
const { createClient } = require('@supabase/supabase-js');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const port = Number(process.env.PORT || 5000);
const razorpayKeyId = (process.env.RAZORPAY_KEY_ID || '').trim();
const razorpayKeySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
const razorpayWebhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
const supabaseKey = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  ''
).trim();

const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

function getMissingConfigErrors() {
  const missing = [];
  if (!razorpayKeyId) missing.push('RAZORPAY_KEY_ID in server/.env');
  if (!razorpayKeySecret) missing.push('RAZORPAY_KEY_SECRET in server/.env');
  if (!supabaseUrl) missing.push('SUPABASE_URL in server/.env');
  if (!supabaseKey) missing.push('SUPABASE_ANON_KEY or SUPABASE_SERVICE_ROLE_KEY in server/.env');
  return missing;
}

const isTestMode = razorpayKeyId.startsWith('rzp_test_');

let razorpay = null;
if (razorpayKeyId && razorpayKeySecret) {
  razorpay = new Razorpay({
    key_id: razorpayKeyId,
    key_secret: razorpayKeySecret,
  });
}

let supabase = null;
if (supabaseUrl && supabaseKey) {
  supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

module.exports = {
  port,
  razorpayKeyId,
  razorpayKeySecret,
  razorpayWebhookSecret,
  supabaseUrl,
  supabaseKey,
  allowedOrigins,
  isTestMode,
  razorpay,
  supabase,
  getMissingConfigErrors,
};
