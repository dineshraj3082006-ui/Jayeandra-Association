/**
 * Returns IST calendar date formatted as YYYY-MM-DD (falls back to local date).
 */
export function getTodayIsoDate(now = new Date()) {
  const d = now instanceof Date ? now : new Date(now);
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback below if Intl timeZone unsupported
  }
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns true if a YYYY-MM-DD event date is strictly before today's date.
 */
export function isPastEventDate(eventDate, now = new Date()) {
  if (!eventDate || typeof eventDate !== 'string') return false;
  const clean = eventDate.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;
  return clean < getTodayIsoDate(now);
}

/**
 * Returns true only when an item is marked as an event AND its date has not yet passed.
 */
export function isEffectiveUpcomingEvent(ev, now = new Date()) {
  if (!ev || (ev.category || 'memory') !== 'event') return false;
  return !isPastEventDate(ev.eventDate || ev.event_date, now);
}

/**
 * Resolves the effective display category ('event' or 'memory') accounting for event date.
 */
export function resolveEffectiveCategory(ev, now = new Date()) {
  return isEffectiveUpcomingEvent(ev, now) ? 'event' : 'memory';
}
