import { supabase } from '../supabase';
import {
  WEEKLY_AMOUNT,
  MONTHLY_AMOUNT,
  WEEKS_LIST,
  findPaymentDoc,
} from './paymentService';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const RAZORPAY_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js';
let razorpayLoadPromise = null;
let edgeFunctionUnavailable = false;

export function getGatewayConfig() {
  const keyId = (process.env.REACT_APP_RAZORPAY_KEY_ID || '').trim();
  // Leave blank to use relative same-origin /api routes (CRA proxy locally, Vercel Serverless in production).
  // Set REACT_APP_API_BASE_URL only when hosting the Express server on a separate origin.
  const apiBaseUrl = (process.env.REACT_APP_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const displayOrigin =
    apiBaseUrl ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : '');
  const configuredMode = (process.env.REACT_APP_UPI_GATEWAY_MODE || 'razorpay').trim().toLowerCase();
  const associationName = (process.env.REACT_APP_ASSOCIATION_UPI_NAME || 'Jayeandra Alumni Association').trim();

  const isLiveKey = keyId.startsWith('rzp_live_');
  const isTestKey = keyId.startsWith('rzp_test_');

  return {
    keyId,
    apiBaseUrl,
    displayOrigin,
    configuredMode,
    associationName,
    isLiveKey,
    isTestKey,
    hasClientKey: Boolean(keyId),
  };
}

async function getValidAccessToken(forceRefresh = false) {
  try {
    const { data } = await supabase.auth.getSession();
    const session = data?.session || null;
    const expiresAtMs = session?.expires_at ? Number(session.expires_at) * 1000 : 0;
    const isExpiredOrSoon = Boolean(expiresAtMs && expiresAtMs <= Date.now() + 60 * 1000);

    if (
      (forceRefresh || !session?.access_token || isExpiredOrSoon) &&
      typeof supabase.auth.refreshSession === 'function'
    ) {
      const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
      if (!refreshErr && refreshed?.session?.access_token) {
        return refreshed.session.access_token;
      }
      if (isExpiredOrSoon || forceRefresh) {
        return '';
      }
    }

    return session?.access_token || '';
  } catch {
    return '';
  }
}

async function getAuthHeaders(forceRefresh = false) {
  const token = await getValidAccessToken(forceRefresh);
  const headers = { 'Content-Type': 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchWithAuthRetry(url, init = {}) {
  const firstHeaders = await getAuthHeaders(false);
  let res = await fetch(url, {
    ...init,
    headers: {
      ...firstHeaders,
      ...(init.headers || {}),
    },
  });

  if (res.status === 401) {
    const freshToken = await getValidAccessToken(true);
    if (freshToken) {
      res = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(init.headers || {}),
          Authorization: `Bearer ${freshToken}`,
        },
      });
    }
  }

  return res;
}

export async function checkBackendHealth() {
  const { apiBaseUrl } = getGatewayConfig();
  try {
    const res = await fetch(`${apiBaseUrl}/api/health`);
    if (!res.ok) return { reachable: false };
    const data = await res.json();
    return { reachable: true, ...data };
  } catch {
    return { reachable: false };
  }
}

export function loadRazorpayScript() {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve(true);
  }
  if (razorpayLoadPromise) return razorpayLoadPromise;

  razorpayLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = RAZORPAY_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      razorpayLoadPromise = null;
      reject(new Error('Could not load Razorpay Checkout script. Check your internet connection.'));
    };
    document.body.appendChild(script);
  });

  return razorpayLoadPromise;
}

export function getUnpaidWeeksForTarget(existingPayment, requestedWeekKeys) {
  const currentWeeks = existingPayment?.weeks || { w1: false, w2: false, w3: false, w4: false };
  const target = Array.isArray(requestedWeekKeys) && requestedWeekKeys.length > 0
    ? requestedWeekKeys
    : WEEKS_LIST.map((w) => w.key);

  return target.filter((wk) => !currentWeeks[wk]);
}

/**
 * Retrieves authoritative invoice/payment status from the backend API.
 */
export async function fetchVerifiedPaymentStatus({ memberId, month, year }) {
  const { apiBaseUrl } = getGatewayConfig();
  const params = new URLSearchParams({
    memberId: String(memberId),
    month: String(month),
    year: String(year),
  });

  const res = await fetchWithAuthRetry(`${apiBaseUrl}/api/payments/status?${params.toString()}`, {
    method: 'GET',
  });

  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data?.error || 'Could not retrieve payment status.');
    err.status = res.status;
    if (res.status === 401) err.authExpired = true;
    throw err;
  }
  return data;
}

async function reportAttemptOutcome({ memberId, month, year, weekKeys, amount, orderId, paymentId, status, reason }) {
  try {
    const { apiBaseUrl } = getGatewayConfig();
    await fetchWithAuthRetry(`${apiBaseUrl}/api/payments/mark-failed`, {
      method: 'POST',
      body: JSON.stringify({ memberId, month, year, weekKeys, amount, orderId, paymentId, status, reason }),
    });
  } catch {
    // Best-effort audit logging
  }
}

/**
 * Requests a Razorpay Order from the secure backend API:
 * 1. Express Razorpay backend (`POST /api/payments/create-order`)
 * 2. Supabase Edge Function fallback (`create-razorpay-order`) if Express server isn't used
 */
export async function prepareUpiOrder({ member, month, year, weekKeys, customAmount }) {
  const config = getGatewayConfig();
  const existing = await findPaymentDoc(member.memberId, month, year);
  const unpaidWeeks = getUnpaidWeeksForTarget(existing, weekKeys);
  const previouslyPaid = existing?.amount || 0;
  const outstandingBalance = Math.max(0, MONTHLY_AMOUNT - previouslyPaid);

  if (unpaidWeeks.length === 0 || outstandingBalance <= 0) {
    throw new Error(`Monthly contribution for ${MONTH_NAMES[month - 1]} ${year} is already fully paid.`);
  }

  const parsedCustom = customAmount !== undefined && customAmount !== null && String(customAmount).trim() !== ''
    ? Math.round(Number(customAmount))
    : null;

  if (parsedCustom !== null) {
    if (!Number.isFinite(parsedCustom) || parsedCustom < 1) {
      throw new Error('Please enter a valid payment amount (minimum ₹1).');
    }
    if (parsedCustom > outstandingBalance) {
      throw new Error(`Amount ₹${parsedCustom} exceeds your outstanding balance of ₹${outstandingBalance}.`);
    }
  }

  const amount = parsedCustom !== null ? parsedCustom : unpaidWeeks.length * WEEKLY_AMOUNT;

  // Attempt 1: Local / Deployed Express Backend (official Razorpay Node SDK)
  try {
    const res = await fetchWithAuthRetry(`${config.apiBaseUrl}/api/payments/create-order`, {
      method: 'POST',
      body: JSON.stringify({
        memberId: member.memberId,
        month,
        year,
        weekKeys: unpaidWeeks,
        amount,
      }),
    });

    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data?.error || `Order creation failed (HTTP ${res.status})`);
      err.status = res.status;
      if (res.status === 401) err.authExpired = true;
      throw err;
    }

    return {
      provider: 'razorpay_express',
      mode: data.mode || 'test',
      orderId: data.orderId,
      keyId: data.keyId || config.keyId,
      amount: data.amount || amount,
      amountInPaise: data.amountInPaise || amount * 100,
      currency: data.currency || 'INR',
      weekKeys: data.weekKeys || unpaidWeeks,
      invoiceSummary: data.invoiceSummary || null,
      associationName: config.associationName,
    };
  } catch (err) {
    // Surface HTTP/business/auth errors immediately (do not bypass server validation)
    const msg = err?.message || '';
    const isNetworkOffline =
      err instanceof TypeError ||
      msg.includes('Failed to fetch') ||
      msg.includes('NetworkError') ||
      msg.includes('ECONNREFUSED');

    if (!isNetworkOffline) {
      throw err;
    }
  }

  // Attempt 2: Supabase Edge Function (`create-razorpay-order`) if deployed
  if (!edgeFunctionUnavailable) {
    try {
      const { data, error } = await supabase.functions.invoke('create-razorpay-order', {
        body: {
          memberId: member.memberId,
          memberName: member.name,
          month,
          year,
          weekKeys: unpaidWeeks,
          email: member.email || '',
          phone: member.phone || '',
        },
      });

      if (!error && data?.orderId && data?.keyId) {
        return {
          provider: 'razorpay_edge',
          mode: data.mode || (data.keyId.startsWith('rzp_live_') ? 'live' : 'test'),
          orderId: data.orderId,
          keyId: data.keyId,
          amount: data.amount || amount,
          amountInPaise: data.amountInPaise || amount * 100,
          currency: data.currency || 'INR',
          weekKeys: data.weekKeys || unpaidWeeks,
          associationName: config.associationName,
        };
      }

      if (error && !data) {
        edgeFunctionUnavailable = true;
      }
      if (data?.error && !String(data.error).includes('not configured')) {
        throw new Error(data.error);
      }
    } catch (err) {
      const msg = err?.message || '';
      if (msg.includes('already paid') || msg.includes('Invalid member')) {
        throw err;
      }
      edgeFunctionUnavailable = true;
    }
  }

  throw new Error(
    `Payment backend API (${config.displayOrigin ? `${config.displayOrigin}/api` : '/api'}) is not reachable. Locally, start the backend with "npm run dev"; in production, verify Vercel /api serverless functions and backend environment variables.`
  );
}

/**
 * Opens Razorpay Standard Checkout (UPI, Cards, Netbanking, Wallets) and verifies signature server-side.
 */
export async function launchRazorpayUpiCheckout({ orderInfo, member, month, year, onStateChange }) {
  await loadRazorpayScript();

  const weekSummary = orderInfo.weekKeys.length === 4
    ? 'Full Month (All 4 Weeks)'
    : `${orderInfo.weekKeys.map((k) => k.toUpperCase()).join(', ')} (${orderInfo.weekKeys.length} wk${orderInfo.weekKeys.length > 1 ? 's' : ''})`;

  const config = getGatewayConfig();

  return new Promise((resolve, reject) => {
    let settled = false;

    const options = {
      key: orderInfo.keyId,
      amount: orderInfo.amountInPaise || orderInfo.amount * 100,
      currency: orderInfo.currency || 'INR',
      name: orderInfo.associationName || 'Jayeandra Alumni Association',
      description: `${MONTH_NAMES[month - 1]} ${year} • ${weekSummary}`,
      order_id: orderInfo.orderId,
      prefill: {
        name: member.name || '',
        email: member.email || '',
        contact: member.phone || '',
      },
      notes: {
        memberId: member.memberId,
        memberName: member.name,
        month: String(month),
        year: String(year),
        weekKeys: JSON.stringify(orderInfo.weekKeys),
      },
      theme: {
        color: '#c59b27',
      },
      modal: {
        ondismiss: async () => {
          if (!settled) {
            settled = true;
            if (onStateChange) onStateChange('cancelled');
            if (orderInfo.provider === 'razorpay_express') {
              await reportAttemptOutcome({
                memberId: member.memberId,
                month,
                year,
                weekKeys: orderInfo.weekKeys,
                amount: orderInfo.amount,
                orderId: orderInfo.orderId,
                status: 'cancelled',
                reason: 'Checkout dismissed by member',
              });
            }
            const err = new Error('Payment checkout was cancelled before completion.');
            err.paymentState = 'cancelled';
            reject(err);
          }
        },
      },
      handler: async (response) => {
        try {
          if (onStateChange) onStateChange('processing');

          if (orderInfo.provider === 'razorpay_express') {
            const verifyRes = await fetchWithAuthRetry(`${config.apiBaseUrl}/api/payments/verify`, {
              method: 'POST',
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                memberId: member.memberId,
                month,
                year,
                weekKeys: orderInfo.weekKeys,
              }),
            });

            const data = await verifyRes.json();
            if (!verifyRes.ok || !data?.verified) {
              const err = new Error(data?.error || 'Backend payment signature verification failed.');
              err.status = verifyRes.status;
              if (verifyRes.status === 401) err.authExpired = true;
              throw err;
            }

            if (onStateChange) onStateChange('successful');
            settled = true;
            resolve({
              verified: true,
              status: 'successful',
              mode: orderInfo.mode || 'test',
              paymentId: response.razorpay_payment_id,
              orderId: response.razorpay_order_id,
              paymentMethod: data.paymentMethod || 'upi',
              upiVpa: data.upiVpa || null,
              amount: data.amount || orderInfo.amount,
              weekKeys: orderInfo.weekKeys,
              payment: data.payment,
              transaction: data.transaction,
              invoiceSummary: data.invoiceSummary || null,
            });
            return;
          }

          // Edge Function verification path
          const { data, error } = await supabase.functions.invoke('verify-razorpay-payment', {
            body: {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
              memberId: member.memberId,
              memberName: member.name,
              month,
              year,
              weekKeys: orderInfo.weekKeys,
            },
          });

          if (error || !data?.verified) {
            throw new Error(data?.error || error?.message || 'Razorpay payment signature verification failed.');
          }

          const refreshed = await findPaymentDoc(member.memberId, month, year);
          if (onStateChange) onStateChange('successful');
          settled = true;
          resolve({
            verified: true,
            status: 'successful',
            mode: data.mode || orderInfo.mode,
            paymentId: response.razorpay_payment_id,
            orderId: response.razorpay_order_id,
            paymentMethod: 'upi',
            upiVpa: data.upiVpa || null,
            amount: orderInfo.amount,
            weekKeys: orderInfo.weekKeys,
            payment: refreshed,
          });
        } catch (err) {
          if (!settled) {
            settled = true;
            if (onStateChange) onStateChange('failed');
            err.paymentState = 'failed';
            reject(err);
          }
        }
      },
    };

    const rzp = new window.Razorpay(options);
    rzp.on('payment.failed', async (resp) => {
      if (!settled) {
        settled = true;
        if (onStateChange) onStateChange('failed');
        const desc = resp?.error?.description || 'Payment failed in Razorpay Checkout. Please retry.';
        if (orderInfo.provider === 'razorpay_express') {
          await reportAttemptOutcome({
            memberId: member.memberId,
            month,
            year,
            weekKeys: orderInfo.weekKeys,
            amount: orderInfo.amount,
            orderId: orderInfo.orderId,
            paymentId: resp?.error?.metadata?.payment_id,
            status: 'failed',
            reason: desc,
          });
        }
        const err = new Error(desc);
        err.paymentState = 'failed';
        reject(err);
      }
    });

    if (onStateChange) onStateChange('pending');
    rzp.open();
  });
}
