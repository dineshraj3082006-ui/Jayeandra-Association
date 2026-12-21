/**
 * Shared lazy route importers & idempotent hover/idle prefetching.
 * Warms JS chunks before click or during browser idle without blocking initial paint.
 */

export const routeLoaders = {
  '/members': () => import('../pages/public/MembersPage'),
  '/events': () => import('../pages/public/EventsPage'),
  '/payment-status': () => import('../pages/public/PaymentStatusPage'),
  '/member/dashboard': () => import('../pages/member/MemberDashboard'),
  '/admin/dashboard': () => import('../pages/admin/Dashboard'),
  '/admin/members': () => import('../pages/admin/MemberManagement'),
  '/admin/payments': () => import('../pages/admin/PaymentManagement'),
  '/admin/transactions': () => import('../pages/admin/TransactionHistory'),
  '/admin/reports': () => import('../pages/admin/Reports'),
  '/admin/website': () => import('../pages/admin/WebsiteSettings'),
  '/admin/settings': () => import('../pages/admin/WebsiteSettings'),
};

const prefetchedPaths = new Set();

export function prefetchRoute(path) {
  if (!path || prefetchedPaths.has(path)) return;
  if (typeof navigator !== 'undefined') {
    if (navigator.onLine === false) return;
    if (navigator.connection?.saveData) return;
  }
  const loader = routeLoaders[path];
  if (!loader) return;
  prefetchedPaths.add(path);
  loader().catch(() => {
    prefetchedPaths.delete(path);
  });
}

export function prefetchRoutesOnIdle(paths = ['/members', '/events', '/payment-status', '/member/dashboard']) {
  if (typeof window === 'undefined') return () => {};
  const run = () => {
    paths.forEach((p) => prefetchRoute(p));
  };
  if (typeof window.requestIdleCallback === 'function') {
    const idleId = window.requestIdleCallback(run, { timeout: 2500 });
    return () => window.cancelIdleCallback?.(idleId);
  }
  const timerId = window.setTimeout(run, 1800);
  return () => window.clearTimeout(timerId);
}
