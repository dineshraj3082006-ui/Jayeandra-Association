import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import LoadingSpinner from './LoadingSpinner';

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, isAdmin, loading, currentUser } = useAuth();
  const location = useLocation();

  if (loading) {
    return <LoadingSpinner />;
  }

  // Not signed in at all
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/admin/login"
        state={{
          from: location.pathname,
          message: 'Please sign in to access the Admin Portal.'
        }}
        replace
      />
    );
  }

  // Signed in, but NOT an admin (e.g. Alumni Member account)
  if (!isAdmin) {
    return (
      <Navigate
        to="/admin/login"
        state={{
          from: location.pathname,
          message: `Access denied. You are signed in as an Alumni Member (${currentUser?.email || 'Member'}). Administrator privileges are required.`,
          unauthorized: true,
          currentEmail: currentUser?.email
        }}
        replace
      />
    );
  }

  return children;
}
