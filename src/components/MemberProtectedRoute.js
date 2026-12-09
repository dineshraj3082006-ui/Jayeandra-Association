import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Spinner } from 'react-bootstrap';
import { useAuth } from '../contexts/AuthContext';

/**
 * MemberProtectedRoute – allows any authenticated member or admin to view
 * protected member directory and payment status pages. If unauthenticated,
 * redirects to member login with a prompt message.
 */
export default function MemberProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center min-vh-100" style={{ backgroundColor: '#090d16' }}>
        <Spinner animation="border" variant="warning" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <Navigate
        to="/member/login"
        state={{
          from: location.pathname,
          message: 'Please login to access member and payment details.'
        }}
        replace
      />
    );
  }

  return children;
}
