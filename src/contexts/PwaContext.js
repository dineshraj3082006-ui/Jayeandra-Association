import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  registerServiceWorker,
  applyServiceWorkerUpdate,
  isPaymentWorkflowActive,
} from '../services/swRegistration';

const DISMISS_STORAGE_KEY = 'jayeandra_pwa_install_dismissed_at';
const DISMISS_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;

function detectStandalone() {
  if (typeof window === 'undefined') return false;
  const mediaMatch =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = window.navigator?.standalone === true;
  return Boolean(mediaMatch || iosStandalone);
}

function detectIosSafari() {
  if (typeof window === 'undefined') return false;
  const ua = String(window.navigator?.userAgent || '');
  const isIosDevice =
    /iphone|ipad|ipod/i.test(ua) ||
    (window.navigator?.platform === 'MacIntel' && Number(window.navigator?.maxTouchPoints || 0) > 1);
  if (!isIosDevice) return false;
  const isNonSafariBrowser = /crios|fxios|edgios|opios|duckduckgo|chrome/i.test(ua);
  const isSafari = /safari/i.test(ua) && !isNonSafariBrowser;
  return isSafari;
}

function isBannerDismissedRecently() {
  try {
    const raw = window.localStorage?.getItem(DISMISS_STORAGE_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
}

const DEFAULT_PWA_CONTEXT = {
  isOnline: true,
  isInstalled: false,
  canInstall: false,
  isIosSafari: false,
  showInstallAction: false,
  showInstallBanner: false,
  showIosGuide: false,
  updateAvailable: false,
  promptInstall: async () => ({ outcome: 'unavailable' }),
  dismissInstallBanner: () => {},
  openIosGuide: () => {},
  closeIosGuide: () => {},
  triggerAppUpdate: () => false,
};

const PwaContext = createContext(DEFAULT_PWA_CONTEXT);

export function usePwa() {
  return useContext(PwaContext) || DEFAULT_PWA_CONTEXT;
}

export function PwaProvider({ children }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() => detectStandalone());
  const [isIosSafari] = useState(() => detectIosSafari());
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const [bannerDismissed, setBannerDismissed] = useState(() => isBannerDismissedRecently());
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalled(true);
      setShowIosGuide(false);
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    let mql = null;
    const handleDisplayModeChange = (e) => {
      if (e.matches) {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    };
    if (typeof window.matchMedia === 'function') {
      mql = window.matchMedia('(display-mode: standalone)');
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleDisplayModeChange);
      }
    }

    const cleanupSw = registerServiceWorker({
      onUpdateAvailable: (worker) => setWaitingWorker(worker),
    });

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (mql && typeof mql.removeEventListener === 'function') {
        mql.removeEventListener('change', handleDisplayModeChange);
      }
      cleanupSw();
    };
  }, []);

  const dismissInstallBanner = useCallback(() => {
    setBannerDismissed(true);
    try {
      window.localStorage?.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const promptInstall = useCallback(async () => {
    if (isInstalled) {
      return { outcome: 'already-installed' };
    }
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        setDeferredPrompt(null);
        if (choice?.outcome === 'accepted') {
          setIsInstalled(true);
        } else {
          dismissInstallBanner();
        }
        return { outcome: choice?.outcome || 'dismissed' };
      } catch {
        setDeferredPrompt(null);
        return { outcome: 'error' };
      }
    }
    if (isIosSafari) {
      setShowIosGuide(true);
      return { outcome: 'ios-guide' };
    }
    return { outcome: 'unavailable' };
  }, [deferredPrompt, dismissInstallBanner, isInstalled, isIosSafari]);

  const triggerAppUpdate = useCallback(() => {
    if (!waitingWorker || isPaymentWorkflowActive()) return false;
    const initiated = applyServiceWorkerUpdate(waitingWorker);
    if (initiated) setWaitingWorker(null);
    return initiated;
  }, [waitingWorker]);

  const canInstall = !isInstalled && Boolean(deferredPrompt);
  const showInstallAction = !isInstalled && (canInstall || isIosSafari);
  const showInstallBanner = showInstallAction && !bannerDismissed;

  return (
    <PwaContext.Provider
      value={{
        isOnline,
        isInstalled,
        canInstall,
        isIosSafari,
        showInstallAction,
        showInstallBanner,
        showIosGuide,
        updateAvailable: Boolean(waitingWorker),
        promptInstall,
        dismissInstallBanner,
        openIosGuide: () => setShowIosGuide(true),
        closeIosGuide: () => setShowIosGuide(false),
        triggerAppUpdate,
      }}
    >
      {children}
    </PwaContext.Provider>
  );
}
