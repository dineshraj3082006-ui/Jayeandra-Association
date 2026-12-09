import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';

// Public pages
import HomePage from './pages/public/HomePage';
import MembersPage from './pages/public/MembersPage';
import PaymentStatusPage from './pages/public/PaymentStatusPage';

// Member pages
import MemberLoginPage    from './pages/member/MemberLoginPage';
import MemberRegisterPage from './pages/member/MemberRegisterPage';
import MemberDashboard    from './pages/member/MemberDashboard';

// Admin pages
import LoginPage          from './pages/admin/LoginPage';
import Dashboard          from './pages/admin/Dashboard';
import MemberManagement   from './pages/admin/MemberManagement';
import PaymentManagement  from './pages/admin/PaymentManagement';
import TransactionHistory from './pages/admin/TransactionHistory';
import Reports            from './pages/admin/Reports';
import WebsiteSettings    from './pages/admin/WebsiteSettings';

// Guards
import ProtectedRoute       from './components/ProtectedRoute';
import MemberProtectedRoute from './components/MemberProtectedRoute';

function App() {
  return (
    <AuthProvider>
      <Router>
        <Routes>
          {/* ── Public Routes (Home is accessible to everyone) ── */}
          <Route path="/" element={<HomePage />} />

          {/* ── Member/Login Protected Directory & Payment Status ── */}
          <Route 
            path="/members" 
            element={
              <MemberProtectedRoute>
                <MembersPage />
              </MemberProtectedRoute>
            } 
          />
          <Route 
            path="/payment-status" 
            element={
              <MemberProtectedRoute>
                <PaymentStatusPage />
              </MemberProtectedRoute>
            } 
          />

          {/* ── Member Auth & Dashboard ── */}
          <Route path="/member/login"    element={<MemberLoginPage />} />
          <Route path="/member/register" element={<MemberRegisterPage />} />
          <Route
            path="/member/dashboard"
            element={<MemberProtectedRoute><MemberDashboard /></MemberProtectedRoute>}
          />

          {/* ── Admin Auth ── */}
          <Route path="/admin/login" element={<LoginPage />} />

          {/* ── Protected Admin Routes ── */}
          <Route
            path="/admin"
            element={<ProtectedRoute><Navigate to="/admin/dashboard" replace /></ProtectedRoute>}
          />
          <Route
            path="/admin/dashboard"
            element={<ProtectedRoute><Dashboard /></ProtectedRoute>}
          />
          <Route
            path="/admin/members"
            element={<ProtectedRoute><MemberManagement /></ProtectedRoute>}
          />
          <Route
            path="/admin/payments"
            element={<ProtectedRoute><PaymentManagement /></ProtectedRoute>}
          />
          <Route
            path="/admin/transactions"
            element={<ProtectedRoute><TransactionHistory /></ProtectedRoute>}
          />
          <Route
            path="/admin/reports"
            element={<ProtectedRoute><Reports /></ProtectedRoute>}
          />
          <Route
            path="/admin/website"
            element={<ProtectedRoute><WebsiteSettings mode="website" /></ProtectedRoute>}
          />
          <Route
            path="/admin/settings"
            element={<ProtectedRoute><WebsiteSettings mode="settings" /></ProtectedRoute>}
          />

          {/* ── Catch-all ── */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
