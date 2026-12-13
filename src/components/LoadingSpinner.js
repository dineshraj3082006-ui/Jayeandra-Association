import React from 'react';
import { Spinner } from 'react-bootstrap';

export default function LoadingSpinner({ message = 'Loading…' }) {
  return (
    <div className="loading-overlay" role="status" aria-live="polite">
      <div className="text-center">
        <Spinner
          animation="border"
          style={{ width: '2.75rem', height: '2.75rem', color: 'var(--brand-maroon)' }}
        />
        <p className="mt-3 mb-0 small fw-medium" style={{ color: 'var(--text-secondary)' }}>{message}</p>
      </div>
    </div>
  );
}
