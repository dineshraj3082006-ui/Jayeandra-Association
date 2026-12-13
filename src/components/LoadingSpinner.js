import React from 'react';

/**
 * Signature Jayeandra Heritage loader used across Suspense boundaries and
 * data-fetching views on public, member, and admin pages.
 */
export default function LoadingSpinner({
  message = 'Loading…',
  variant = 'fullscreen',
}) {
  const isFullscreen = variant === 'fullscreen';
  const crestSize = isFullscreen ? 44 : 36;
  const ringSize = isFullscreen ? 68 : 56;

  return (
    <div
      className={isFullscreen ? 'loading-overlay' : 'loading-inline-panel'}
      role="status"
      aria-live="polite"
    >
      {isFullscreen && <div className="route-top-progress" aria-hidden="true" />}

      <div className="heritage-loader-stack">
        <div
          className="heritage-loader-emblem"
          style={{ width: ringSize, height: ringSize }}
          aria-hidden="true"
        >
          <div className="heritage-loader-ring-wrap">
            <svg
              className="heritage-loader-ring"
              viewBox="0 0 64 64"
              fill="none"
            >
              <circle
                cx="32"
                cy="32"
                r="29"
                stroke="#DDD7CB"
                strokeWidth="2.5"
              />
              <circle
                cx="32"
                cy="32"
                r="29"
                stroke="#C3A15C"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="64 120"
              />
              <circle
                cx="32"
                cy="32"
                r="29"
                stroke="#762B37"
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray="28 156"
                strokeDashoffset="-86"
              />
            </svg>
          </div>
          <img
            src="/logo.png"
            alt=""
            width={crestSize}
            height={crestSize}
            decoding="async"
            className="heritage-loader-crest"
            style={{ width: crestSize, height: crestSize }}
          />
        </div>

        <div className="heritage-loader-bar" aria-hidden="true">
          <span className="heritage-loader-bar-fill" />
        </div>

        <p className="heritage-loader-label">{message}</p>
      </div>
    </div>
  );
}
