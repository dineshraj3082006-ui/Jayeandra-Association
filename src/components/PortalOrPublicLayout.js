import React from 'react';
import { Container } from 'react-bootstrap';
import MemberShell from '../pages/member/MemberShell';
import AdminShell from '../pages/admin/AdminShell';
import PublicNavbar from './Navbar';
import Footer from './Footer';
import { useAuth } from '../contexts/AuthContext';

/**
 * Shared layout switcher:
 * - Admins -> AdminShell
 * - Logged-in Members -> MemberShell
 * - Unauthenticated Guests -> PublicNavbar + styled public page container + Footer
 */
export default function PortalOrPublicLayout({
  memberActiveKey,
  adminActiveKey,
  headerTitle,
  headerSubtitle,
  headerActions,
  children,
}) {
  const { isAuthenticated, isAdmin } = useAuth();

  if (isAuthenticated && isAdmin) {
    return (
      <AdminShell
        activeKey={adminActiveKey || memberActiveKey}
        headerTitle={headerTitle}
        headerSubtitle={headerSubtitle}
        headerActions={headerActions}
      >
        {children}
      </AdminShell>
    );
  }

  if (isAuthenticated) {
    return (
      <MemberShell
        activeKey={memberActiveKey}
        headerTitle={headerTitle}
        headerSubtitle={headerSubtitle}
        headerActions={headerActions}
      >
        {children}
      </MemberShell>
    );
  }

  return (
    <div style={{ backgroundColor: 'var(--brand-ivory)', minHeight: '100dvh', display: 'flex', flexDirection: 'column', overflowX: 'clip' }}>
      <PublicNavbar />
      <main className="flex-grow-1 py-4 py-md-5">
        <Container fluid="xl">
          <div className="d-flex flex-column flex-md-row align-items-start align-items-md-center justify-content-between gap-3 mb-4 pb-3" style={{ borderBottom: '1px solid var(--border-stone)' }}>
            <div>
              <h1 className="academic-title mb-1" style={{ fontSize: 'clamp(1.5rem, 3.6vw, 2rem)', color: 'var(--brand-navy)' }}>
                {headerTitle}
              </h1>
              {headerSubtitle && (
                <p className="mb-0" style={{ color: 'var(--text-secondary)', fontSize: '0.94rem' }}>
                  {headerSubtitle}
                </p>
              )}
            </div>
            {headerActions && <div className="flex-shrink-0">{headerActions}</div>}
          </div>
          {children}
        </Container>
      </main>
      <Footer />
    </div>
  );
}
