import React from 'react';
import { Container } from 'react-bootstrap';

/**
 * Shared heritage page header band for public/directory/status pages.
 */
export default function PageHeader({ icon = null, title, subtitle = '', badge = null, actions = null }) {
  return (
    <div
      style={{
        backgroundColor: '#FFFFFF',
        borderBottom: '1px solid var(--border-stone)',
        padding: '28px 0 24px',
      }}
    >
      <Container>
        <div className="d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-3">
          <div>
            <h1
              className="display-heading mb-1 d-flex align-items-center gap-2"
              style={{ fontSize: 'clamp(1.4rem, 3.5vw, 1.95rem)', color: 'var(--brand-navy)' }}
            >
              {icon && <span aria-hidden="true" className="d-inline-flex align-items-center" style={{ color: 'var(--brand-maroon)' }}>{icon}</span>}
              <span>{title}</span>
            </h1>
            {subtitle && (
              <p className="mb-0 small" style={{ color: 'var(--text-muted)' }}>
                {subtitle}
              </p>
            )}
          </div>
          {(badge || actions) && (
            <div className="d-flex align-items-center gap-2 flex-wrap">
              {badge}
              {actions}
            </div>
          )}
        </div>
      </Container>
    </div>
  );
}
