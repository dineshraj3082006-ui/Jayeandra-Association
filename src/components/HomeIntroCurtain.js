import React, { useLayoutEffect, useRef, useState } from 'react';

/**
 * Choreographs Stages 1–3 of the Homepage load animation:
 *  - splash (0.0s–1.0s): deep navy full-screen overlay, radial spotlight glow, crest fade-in & SVG stroke draw
 *  - fill   (1.0s–1.7s): solid white fill transition, spotlight glow expansion, brief brand hold
 *  - morph  (1.7s–2.3s): live FLIP glide & scale into sticky navbar top-left crest + curtain-up collapse to navbar height
 */
export default function HomeIntroCurtain({
  stage,
  crestTargetRef,
  navHeight = 72,
  onSkip,
}) {
  const clusterRef = useRef(null);
  const splashCrestRef = useRef(null);
  const [morphStyle, setMorphStyle] = useState(null);

  useLayoutEffect(() => {
    if (stage !== 'morph') return;

    const crestEl = splashCrestRef.current;
    const clusterEl = clusterRef.current;
    const targetEl = crestTargetRef?.current;

    if (!crestEl || !clusterEl || !targetEl) {
      setMorphStyle({ transform: 'translate3d(0, -40vh, 0) scale(0.75)' });
      return;
    }

    const srcCrest = crestEl.getBoundingClientRect();
    const srcCluster = clusterEl.getBoundingClientRect();
    const dstCrest = targetEl.getBoundingClientRect();

    if (!srcCrest.width || !dstCrest.width) return;

    const scale = Math.min(1, Math.max(0.55, dstCrest.width / srcCrest.width));
    const dx = dstCrest.left - srcCluster.left;
    const dstCenterY = dstCrest.top + dstCrest.height / 2;
    const srcCenterY = srcCluster.top + srcCluster.height / 2;
    const dy = dstCenterY - srcCenterY;

    setMorphStyle({
      transform: `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`,
    });
  }, [stage, crestTargetRef]);

  if (stage === 'hero' || stage === 'done') {
    return null;
  }

  const stageClass = `intro-stage-${stage}`;

  return (
    <div
      data-testid="home-intro-curtain"
      data-stage={stage}
      className={`intro-curtain-root ${stageClass}`}
      style={{ '--intro-nav-height': `${Math.max(56, Math.round(navHeight))}px` }}
      role="presentation"
      aria-hidden="true"
    >
      {/* Navy curtain that collapses upward to exact navbar height */}
      <div className="intro-curtain-backdrop" />

      {/* Centered Spotlight & Morphing Logo Stage */}
      <div className="intro-stage-center">
        <div className="intro-radial-glow" />

        <div
          ref={clusterRef}
          className="intro-brand-cluster"
          style={stage === 'morph' && morphStyle ? morphStyle : undefined}
        >
          <div ref={splashCrestRef} className="intro-crest-wrap">
            <img
              src="/logo.png"
              alt=""
              width={64}
              height={64}
              className="intro-crest-img"
            />
            <svg
              className="intro-crest-ring"
              viewBox="0 0 68 68"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <circle
                cx="34"
                cy="34"
                r="32"
                pathLength="1"
                stroke="#C3A15C"
                strokeWidth="2"
                className="intro-crest-ring-circle"
              />
            </svg>
          </div>

          <div className="intro-wordmark-wrap">
            <svg
              className="intro-wordmark-svg"
              viewBox="0 0 600 46"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              preserveAspectRatio="xMinYMid meet"
            >
              <text
                x="2"
                y="32"
                className="intro-wordmark-svg-text"
              >
                JAYEANDRA ALUMNI ASSOCIATION
              </text>
            </svg>
          </div>
        </div>
      </div>

      {/* Keyboard-only accessible skip control (invisible unless focused) */}
      {typeof onSkip === 'function' && (
        <button
          type="button"
          className="intro-skip-focusable"
          onClick={onSkip}
        >
          Skip intro animation
        </button>
      )}
    </div>
  );
}
