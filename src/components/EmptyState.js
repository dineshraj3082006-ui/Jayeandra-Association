import React from 'react';

/**
 * Reusable accessible empty state component with clear visual hierarchy.
 */
export default function EmptyState({ icon = null, title, description = '', action = null }) {
  return (
    <div className="ui-empty-state">
      {icon && (
        <div
          aria-hidden="true"
          className="d-inline-flex align-items-center justify-content-center rounded-circle mb-3"
          style={{
            width: 56,
            height: 56,
            backgroundColor: 'var(--brand-ivory)',
            border: '1px solid var(--border-stone)',
            color: 'var(--brand-maroon)',
          }}
        >
          {icon}
        </div>
      )}
      <h5 className="fw-bold mb-1" style={{ color: 'var(--brand-navy)' }}>{title}</h5>
      {description && (
        <p className="small mx-auto mb-0" style={{ maxWidth: 460, color: 'var(--text-muted)' }}>
          {description}
        </p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
