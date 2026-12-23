/**
 * Controls playback of the 5-stage Jayeandra Association page-load intro.
 *
 * Plays once per full browser load / refresh ONLY on the Homepage ('/').
 * Subsequent in-app route navigations back to '/' do not replay the splash,
 * and non-home entry loads (e.g. /member/dashboard, /admin/dashboard, /member/login)
 * mark the intro consumed so navigating back to '/' in-app goes straight to the page.
 * Browser refresh on '/' resets module state and replays the full intro again.
 */

let homepageIntroConsumedThisLoad = false;

export function isReducedMotionPreferred() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function markHomepageIntroConsumed() {
  homepageIntroConsumedThisLoad = true;
}

export function isSearchCrawler() {
  if (typeof navigator === 'undefined' || !navigator.userAgent) {
    return false;
  }
  return /googlebot|bingbot|slurp|duckduckbot|baiduspider|yandexbot|applebot|petalbot|crawler|spider/i.test(
    navigator.userAgent
  );
}

export function shouldPlayHomepageIntro() {
  if (typeof window === 'undefined') return false;
  if (isReducedMotionPreferred()) return false;
  if (isSearchCrawler()) return false;

  // Keep unrelated unit tests fast unless an intro test explicitly enables playback
  if (
    typeof process !== 'undefined' &&
    process.env?.NODE_ENV === 'test' &&
    window.__FORCE_HOME_INTRO_FOR_TEST__ !== true
  ) {
    return false;
  }

  return !homepageIntroConsumedThisLoad;
}

export function resetHomepageIntroForTest() {
  homepageIntroConsumedThisLoad = false;
}
