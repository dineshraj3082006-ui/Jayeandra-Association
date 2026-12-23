import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import { AuthProvider } from './contexts/AuthContext';
import { PwaProvider } from './contexts/PwaContext';
import LoadingSpinner from './components/LoadingSpinner';
import PageMeta from './components/PageMeta';
import PwaManager from './components/PwaManager';
import { markHomepageIntroConsumed } from './services/introOrchestrator';
import { routeLoaders, prefetchRoutesOnIdle } from './utils/routePrefetch';
import { scrollToSection } from './utils/scrollHelpers';

// Public & Auth pages (Home eager for fast initial LCP)
import HomePage from './pages/public/HomePage';
import MemberLoginPage from './pages/member/MemberLoginPage';
import MemberRegisterPage from './pages/member/MemberRegisterPage';
import LoginPage from './pages/admin/LoginPage';

// Guards
import ProtectedRoute from './components/ProtectedRoute';
import MemberProtectedRoute from './components/MemberProtectedRoute';

// Lazy-loaded Member & Admin dashboards backed by shared routeLoaders for prefetching
const MembersPage = lazy(routeLoaders['/members']);
const EventsPage = lazy(routeLoaders['/events']);
const PaymentStatusPage = lazy(routeLoaders['/payment-status']);
const MemberDashboard = lazy(routeLoaders['/member/dashboard']);
const Dashboard = lazy(routeLoaders['/admin/dashboard']);
const MemberManagement = lazy(routeLoaders['/admin/members']);
const PaymentManagement = lazy(routeLoaders['/admin/payments']);
const TransactionHistory = lazy(routeLoaders['/admin/transactions']);
const Reports = lazy(routeLoaders['/admin/reports']);
const WebsiteSettings = lazy(routeLoaders['/admin/website']);

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (hash) {
      if (scrollToSection(hash.slice(1), 'smooth')) {
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);
  return null;
}

const HOME_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Jayeandra Alumni Association — Sri Jayeandra Saraswathy Vidyaalayaa',
  url: 'https://sjsv.in',
  telephone: '+91-99447-59759',
  email: 'office@sjsv.in',
  address: {
    '@type': 'PostalAddress',
    streetAddress: 'Sri Jayeandra Saraswathy Road, Jayeandrapuri',
    addressLocality: 'Villupuram',
    postalCode: '605601',
    addressCountry: 'IN',
  },
};

function RouteMetaHead() {
  const { pathname } = useLocation();

  useEffect(() => {
    if (pathname !== '/') {
      markHomepageIntroConsumed();
    }
  }, [pathname]);

  useEffect(() => prefetchRoutesOnIdle(), []);

  if (pathname === '/') {
    return (
      <PageMeta
        title="Jayeandra Alumni Association — Sri Jayeandra Saraswathy Vidyaalayaa, Villupuram"
        description="Official Jayeandra Alumni Association portal for Sri Jayeandra Saraswathy Vidyaalayaa, Villupuram. Connect with batches, join as an alumnus, and support voluntary welfare initiatives."
        canonicalPath="/"
        noindex={false}
        jsonLd={HOME_JSON_LD}
      />
    );
  }

  const routeTitles = {
    '/member/register': 'Register as a Member | Jayeandra Alumni Association',
    '/member/login': 'Member Login | Jayeandra Alumni Association',
    '/member/dashboard': 'Member Dashboard | Jayeandra Alumni Association',
    '/members': 'Alumni Directory | Jayeandra Alumni Association',
    '/events': 'Events & Memories | Jayeandra Alumni Association',
    '/memories': 'Events & Memories | Jayeandra Alumni Association',
    '/payment-status': 'Contribution Ledger | Jayeandra Alumni Association',
    '/admin/login': 'Administrator Sign In | Jayeandra Alumni Association',
    '/admin/dashboard': 'Admin Dashboard | Jayeandra Alumni Association',
    '/admin/members': 'Member Management | Jayeandra Alumni Association',
    '/admin/payments': 'Payment Management | Jayeandra Alumni Association',
    '/admin/transactions': 'Transaction History | Jayeandra Alumni Association',
    '/admin/reports': 'Financial Audit & Reports | Jayeandra Alumni Association',
    '/admin/website': 'Website Management | Jayeandra Alumni Association',
    '/admin/settings': 'Portal & Gateway Settings | Jayeandra Alumni Association',
  };

  const isPublicPage = pathname === '/members' || pathname === '/events' || pathname === '/memories';

  return (
    <PageMeta
      title={routeTitles[pathname] || 'Jayeandra Alumni Association Portal'}
      description={
        pathname === '/events' || pathname === '/memories'
          ? 'Browse previous Jayeandra alumni meet photos, memories, and register teams for upcoming association events.'
          : pathname === '/members'
          ? 'Public alumni directory for Sri Jayeandra Saraswathy Vidyaalayaa, Villupuram.'
          : 'Authenticated member and administrative portal for Jayeandra Alumni Association.'
      }
      canonicalPath={pathname}
      noindex={!isPublicPage}
    />
  );
}

function App() {
  return (
    <MotionConfig reducedMotion="user">
    <AuthProvider>
      <PwaProvider>
        <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <ScrollToTop />
          <RouteMetaHead />
          <PwaManager />
          <Suspense fallback={<LoadingSpinner />}>
          <Routes>
            {/* Public Routes */}
            <Route path="/" element={<HomePage />} />
            <Route path="/members" element={<MembersPage />} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/memories" element={<Navigate to="/events" replace />} />

            {/* Member-Authenticated Payment Status */}
            <Route
              path="/payment-status"
              element={
                <MemberProtectedRoute>
                  <PaymentStatusPage />
                </MemberProtectedRoute>
              }
            />

            {/* Member Auth & Dashboard */}
            <Route path="/member/login" element={<MemberLoginPage />} />
            <Route path="/member/register" element={<MemberRegisterPage />} />
            <Route
              path="/member/dashboard"
              element={
                <MemberProtectedRoute>
                  <MemberDashboard />
                </MemberProtectedRoute>
              }
            />

            {/* Admin Auth & Protected Portal */}
            <Route path="/admin/login" element={<LoginPage />} />
            <Route
              path="/admin"
              element={
                <ProtectedRoute>
                  <Navigate to="/admin/dashboard" replace />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/dashboard"
              element={
                <ProtectedRoute>
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/members"
              element={
                <ProtectedRoute>
                  <MemberManagement />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/payments"
              element={
                <ProtectedRoute>
                  <PaymentManagement />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/transactions"
              element={
                <ProtectedRoute>
                  <TransactionHistory />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/reports"
              element={
                <ProtectedRoute>
                  <Reports />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/website"
              element={
                <ProtectedRoute>
                  <WebsiteSettings mode="website" />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/settings"
              element={
                <ProtectedRoute>
                  <WebsiteSettings mode="settings" />
                </ProtectedRoute>
              }
            />

            {/* Catch-all */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
        </Router>
      </PwaProvider>
    </AuthProvider>
    </MotionConfig>
  );
}

export default App;
