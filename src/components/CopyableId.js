import React, { useState, useEffect, useRef } from 'react';
import { FaCopy, FaCheck } from 'react-icons/fa';
import { formatShortId } from '../utils/formatters';

/**
 * Compact monospace identifier with tooltip and one-click copy support.
 * Keeps dense financial tables readable while preserving access to the full ID.
 */
export default function CopyableId({
  value,
  label = 'ID',
  head = 8,
  tail = 4,
  fullOnSmall = false,
  color = 'var(--text-secondary)',
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  if (!value) {
    return <span className="text-muted">—</span>;
  }

  const raw = String(value).trim();
  const display = fullOnSmall ? raw : formatShortId(raw, head, tail);

  async function handleCopy() {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(raw);
      } else {
        const el = document.createElement('textarea');
        el.value = raw;
        el.setAttribute('readonly', '');
        el.style.position = 'absolute';
        el.style.left = '-9999px';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard write unavailable in restricted context; tooltip still reveals value
    }
  }

  return (
    <span className={`copy-id-wrap ${fullOnSmall ? 'copy-id-wrap--full' : ''}`}>
      <code
        className="ui-mono-id copy-id-code"
        title={raw}
        style={{ color }}
      >
        {display}
      </code>
      <button
        type="button"
        onClick={handleCopy}
        className={`copy-id-btn ${copied ? 'is-copied' : ''}`}
        title={copied ? `Copied ${label}` : `Copy full ${label}: ${raw}`}
        aria-label={copied ? `Copied ${label}` : `Copy ${label} ${raw}`}
      >
        {copied ? <FaCheck size={10} aria-hidden="true" /> : <FaCopy size={10} aria-hidden="true" />}
      </button>
    </span>
  );
}
