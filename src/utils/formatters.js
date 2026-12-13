const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * Normalizes Firestore Timestamps, ISO strings, or Date values into a valid Date.
 */
export function parseDateValue(value) {
  if (!value) return null;
  if (typeof value?.toDate === 'function') {
    const converted = value.toDate();
    return Number.isNaN(converted?.getTime?.()) ? null : converted;
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Formats a date into an unambiguous display string, e.g. "12 Dec 2026".
 */
export function formatDate(value, fallback = '—') {
  const date = parseDateValue(value);
  if (!date) return fallback;
  const day = date.getDate();
  const month = SHORT_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Formats a time portion consistently, e.g. "11:29 AM".
 */
export function formatTime(value, fallback = '') {
  const date = parseDateValue(value);
  if (!date) return fallback;
  const hours24 = date.getHours();
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours12}:${minutes} ${period}`;
}

/**
 * Formats a timestamp consistently across tables, cards, and receipts,
 * e.g. "12 Dec 2026, 11:29 AM".
 */
export function formatDateTime(value, fallback = '—') {
  const date = parseDateValue(value);
  if (!date) return fallback;
  return `${formatDate(date)}, ${formatTime(date)}`;
}

/**
 * Formats long payment/order identifiers cleanly without losing prefix/suffix context.
 */
export function formatShortId(value, head = 8, tail = 4) {
  if (!value) return '—';
  const str = String(value).trim();
  if (str.length <= head + tail + 3) return str;
  return `${str.slice(0, head)}…${str.slice(-tail)}`;
}

/**
 * Formats currency consistently in INR.
 */
export function formatINR(amount) {
  const numeric = Number(amount);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  return `₹${safe.toLocaleString('en-IN')}`;
}
