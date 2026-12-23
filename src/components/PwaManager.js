import React, { useState } from 'react';
import { Button, Modal } from 'react-bootstrap';
import {
  FaDownload,
  FaWifi,
  FaSyncAlt,
  FaTimes,
  FaShareSquare,
  FaPlusSquare,
  FaCheckCircle,
} from 'react-icons/fa';
import { usePwa } from '../contexts/PwaContext';
import { isPaymentWorkflowActive } from '../services/swRegistration';

/**
 * Renders connectivity indicator, safe app-update prompt, install banner,
 * and iOS Safari Add to Home Screen modal.
 */
export default function PwaManager() {
  const {
    isOnline,
    showInstallBanner,
    isIosSafari,
    showIosGuide,
    updateAvailable,
    promptInstall,
    dismissInstallBanner,
    closeIosGuide,
    triggerAppUpdate,
  } = usePwa();

  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [retryingOnline, setRetryingOnline] = useState(false);

  async function handleRetryConnection() {
    setRetryingOnline(true);
    try {
      const res = await fetch(`/manifest.json?ping=${Date.now()}`, { cache: 'no-store' });
      if (res.ok) {
        window.location.reload();
      }
    } catch {
      // Remain in honest offline state
    } finally {
      setRetryingOnline(false);
    }
  }

  const paymentBusy = isPaymentWorkflowActive();

  return (
    <>
      {/* Offline Connectivity Banner */}
      {!isOnline && (
        <div className="pwa-offline-strip" role="status" aria-live="polite">
          <div className="container-xl d-flex align-items-center justify-content-between gap-2 flex-wrap">
            <div className="d-flex align-items-center gap-2 small">
              <FaWifi aria-hidden="true" />
              <span>
                <strong>Offline:</strong> Live balances, login, and Razorpay payments require an internet connection.
              </span>
            </div>
            <Button
              size="sm"
              variant="light"
              disabled={retryingOnline}
              onClick={handleRetryConnection}
              className="fw-semibold px-3"
              style={{ minHeight: 34, fontSize: '0.78rem', color: 'var(--brand-navy)' }}
            >
              {retryingOnline ? 'Checking…' : 'Retry'}
            </Button>
          </div>
        </div>
      )}

      {/* Safe Update Notification (suppressed while Razorpay checkout is open) */}
      {updateAvailable && !updateDismissed && !paymentBusy && (
        <div className="pwa-floating-bar pwa-update-bar" role="status" aria-live="polite">
          <div className="pwa-floating-content d-flex align-items-center gap-2">
            <FaSyncAlt className="flex-shrink-0" style={{ color: 'var(--brand-gold)' }} aria-hidden="true" />
            <div className="pwa-floating-text small text-white">
              <strong>App update ready.</strong> Refresh to load the latest version.
            </div>
          </div>
          <div className="d-flex align-items-center gap-2 flex-shrink-0">
            <Button
              size="sm"
              className="btn-academic-gold py-1 px-3"
              style={{ minHeight: 34, fontSize: '0.78rem' }}
              onClick={triggerAppUpdate}
            >
              Update Now
            </Button>
            <button
              type="button"
              onClick={() => setUpdateDismissed(true)}
              aria-label="Dismiss update notification"
              className="pwa-close-btn"
            >
              <FaTimes size={13} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Install App Banner (only shown when genuinely installable or on iOS Safari) */}
      {showInstallBanner && !updateAvailable && !paymentBusy && isOnline && (
        <aside className="pwa-floating-bar pwa-install-bar" aria-label="Install Jayeandra Alumni Association App">
          <div className="pwa-floating-content d-flex align-items-center gap-2">
            <img
              src="/icons/icon-192.png"
              alt="Jayeandra Alumni Association App Icon"
              width={36}
              height={36}
              className="rounded-2 flex-shrink-0"
              style={{ border: '1px solid rgba(195, 161, 92, 0.7)' }}
            />
            <div className="pwa-floating-text">
              <div className="fw-bold text-white text-truncate" style={{ fontSize: '0.86rem' }}>
                Install Jayeandra Alumni App
              </div>
              <div className="small" style={{ fontSize: '0.73rem', color: '#CBD5E1', lineHeight: 1.3 }}>
                {isIosSafari
                  ? 'Add to iPhone Home Screen for quick access.'
                  : 'Quick launch from your home screen.'}
              </div>
            </div>
          </div>
          <div className="d-flex align-items-center gap-2 flex-shrink-0">
            <Button
              size="sm"
              className="btn-academic-gold py-1 px-3 d-inline-flex align-items-center gap-1"
              style={{ minHeight: 36, fontSize: '0.78rem' }}
              onClick={promptInstall}
            >
              <FaDownload size={11} aria-hidden="true" />
              <span>{isIosSafari ? 'How to Install' : 'Install App'}</span>
            </Button>
            <button
              type="button"
              onClick={dismissInstallBanner}
              aria-label="Dismiss install banner"
              className="pwa-close-btn"
            >
              <FaTimes size={13} aria-hidden="true" />
            </button>
          </div>
        </aside>
      )}

      {/* iOS Safari Add to Home Screen Guide Modal */}
      <Modal show={showIosGuide} onHide={closeIosGuide} centered>
        <Modal.Header closeButton closeVariant="white">
          <Modal.Title className="fs-6 fw-bold text-white d-flex align-items-center gap-2">
            <img
              src="/icons/apple-touch-icon.png"
              alt=""
              width={26}
              height={26}
              className="rounded-2"
              style={{ border: '1px solid var(--brand-gold)' }}
            />
            <span>Install Jayeandra Alumni on iPhone / iPad</span>
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4">
          <p className="small mb-3" style={{ color: 'var(--text-secondary)' }}>
            Safari on iOS installs web apps directly to your Home Screen without an app store download:
          </p>
          <div className="d-flex flex-column gap-2">
            <div className="pwa-ios-step">
              <span className="pwa-ios-step-num">1</span>
              <div className="small">
                Tap the <FaShareSquare className="mx-1" style={{ color: 'var(--brand-navy)' }} aria-hidden="true" /> <strong>Share</strong> button in Safari&apos;s toolbar.
              </div>
            </div>
            <div className="pwa-ios-step">
              <span className="pwa-ios-step-num">2</span>
              <div className="small">
                Scroll down and tap <FaPlusSquare className="mx-1" style={{ color: 'var(--brand-navy)' }} aria-hidden="true" /> <strong>Add to Home Screen</strong>.
              </div>
            </div>
            <div className="pwa-ios-step">
              <span className="pwa-ios-step-num">3</span>
              <div className="small">
                Confirm the name <strong>Jayeandra Alumni</strong> and tap <FaCheckCircle className="mx-1" style={{ color: 'var(--brand-forest)' }} aria-hidden="true" /> <strong>Add</strong> in the top-right corner.
              </div>
            </div>
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button className="btn-academic-gold btn-sm px-4" onClick={closeIosGuide}>
            Got It
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
