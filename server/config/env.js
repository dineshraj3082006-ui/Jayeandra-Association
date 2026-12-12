const path = require('path');
const dotenv = require('dotenv');
const Razorpay = require('razorpay');
const { createClient } = require('@supabase/supabase-js');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const port = Number(process.env.PORT || 5000);
const razorpayKeyId = (process.env.RAZORPAY_KEY_ID || '').trim();
const razorpayKeySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
const razorpayWebhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();

const supabaseUrl = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const supabaseServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
const supabaseKey = (supabaseServiceRoleKey || supabaseAnonKey).trim();

const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

function getVercelOrigins() {
  return [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]
    .map((host) => (host || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, ''))
    .filter(Boolean)
    .map((host) => `https://${host}`);
}

function getMissingConfigErrors() {
  const missing = [];
  if (!razorpayKeyId) missing.push('RAZORPAY_KEY_ID');
  if (!razorpayKeySecret) missing.push('RAZORPAY_KEY_SECRET');
  if (!supabaseUrl) missing.push('SUPABASE_URL');
  if (!supabaseKey) missing.push('SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY');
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

let supabaseAuthClient = supabase;
if (supabaseUrl && supabaseAnonKey && supabaseAnonKey !== supabaseKey) {
  supabaseAuthClient = createClient(supabaseUrl, supabaseAnonKey, {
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
  supabaseAnonKey,
  allowedOrigins,
  getVercelOrigins,
  isTestMode,
  razorpay,
  supabase,
  supabaseAuthClient,
  getMissingConfigErrors,
};
