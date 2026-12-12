import React from 'react';
import { Spinner } from 'react-bootstrap';

export default function LoadingSpinner({ message = 'Loading...' }) {
  return (
    <div className="loading-overlay">
      <div className="text-center">
        <Spinner
          animation="border"
          role="status"
          style={{ width: '2.75rem', height: '2.75rem', color: '#dfb74c' }}
        />
        <p className="mt-3 mb-0 small fw-medium" style={{ color: '#cbd5e1' }}>{message}</p>
      </div>
    </div>
  );
}
