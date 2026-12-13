/**
 * Safe Service Worker registration & update lifecycle helper.
 * Never forces unexpected reloads while a payment flow or Razorpay checkout is active.
 */

let refreshing = false;

export function isPaymentWorkflowActive() {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector('[data-razorpay-active="true"], .razorpay-container, .razorpay-backdrop')
  );
}

export function registerServiceWorker({ onUpdateAvailable, onRegistered } = {}) {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {};
  }

  const enableInDev = process.env.REACT_APP_ENABLE_SW === 'true';
  if (process.env.NODE_ENV !== 'production' && !enableInDev) {
    return () => {};
  }

  let updateIntervalId = null;

  const attachUpdateListeners = (registration) => {
    if (!registration) return;

    if (registration.waiting && navigator.serviceWorker.controller) {
      if (onUpdateAvailable) onUpdateAvailable(registration.waiting);
    }

    registration.addEventListener('updatefound', () => {
      const installing = registration.installing;
      if (!installing) return;
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          if (onUpdateAvailable) onUpdateAvailable(registration.waiting || installing);
        }
      });
    });
  };

  const handleLoad = () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        attachUpdateListeners(registration);
        if (onRegistered) onRegistered(registration);

        updateIntervalId = window.setInterval(() => {
          registration.update().catch(() => {});
        }, 60 * 60 * 1000);
      })
      .catch((err) => {
        console.warn('[PWA] Service worker registration skipped:', err?.message || err);
      });
  };

  if (document.readyState === 'complete') {
    handleLoad();
  } else {
    window.addEventListener('load', handleLoad, { once: true });
  }

  return () => {
    window.removeEventListener('load', handleLoad);
    if (updateIntervalId) window.clearInterval(updateIntervalId);
  };
}

export function applyServiceWorkerUpdate(waitingWorker) {
  if (!waitingWorker || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }

  if (isPaymentWorkflowActive()) {
    return false;
  }

  navigator.serviceWorker.addEventListener(
    'controllerchange',
    () => {
      if (refreshing || isPaymentWorkflowActive()) return;
      refreshing = true;
      window.location.reload();
    },
    { once: true }
  );

  waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  return true;
}
