const path = require('path');
const dotenv = require('dotenv');
const Razorpay = require('razorpay');
const { createClient } = require('@supabase/supabase-js');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

function cleanEnvValue(raw) {
  let value = String(raw ?? '').trim();
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
  ) {
    value = value.slice(1, -1).trim();
  }
  return value;
}

const port = Number(process.env.PORT || 5000);
const razorpayKeyId = cleanEnvValue(process.env.RAZORPAY_KEY_ID);
const razorpayKeySecret = cleanEnvValue(process.env.RAZORPAY_KEY_SECRET);
const razorpayWebhookSecret = cleanEnvValue(process.env.RAZORPAY_WEBHOOK_SECRET);

const supabaseUrl = cleanEnvValue(process.env.SUPABASE_URL).replace(/\/+$/, '');
const supabaseServiceRoleKey = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
const supabaseAnonKey = cleanEnvValue(process.env.SUPABASE_ANON_KEY);
const supabaseKey = cleanEnvValue(supabaseServiceRoleKey || supabaseAnonKey);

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
  cleanEnvValue,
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
