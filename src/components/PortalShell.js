import React, { useState } from 'react';
import { Button, Offcanvas, Badge } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { FaBars, FaSignOutAlt, FaGlobe, FaShieldAlt, FaUserGraduate } from 'react-icons/fa';

/**
 * Shared responsive application shell providing a sticky desktop sidebar,
 * mobile Offcanvas drawer, and clean top bar for Member and Admin portals.
 */
export default function PortalShell({
  portalTitle = 'Member Portal',
  portalSubtitle = 'Sri Jayeandra Saraswathy Vidyaalayaa',
  roleLabel = 'MEMBER',
  isAdminShell = false,
  userName = 'Member',
  userMeta = '',
  navItems = [],
  activeKey = '',
  onSelectNav,
  onLogout,
  headerTitle = '',
  headerSubtitle = '',
  headerActions = null,
  children,
}) {
  const [showMobileNav, setShowMobileNav] = useState(false);
  const quickMobileItems = navItems.slice(0, 4);

  function renderNavList(isMobile = false) {
    return (
      <div className="d-flex flex-column h-100 p-3">
        {/* Brand Header */}
        <Link
          to={isAdminShell ? '/admin/dashboard' : '/'}
          onClick={() => isMobile && setShowMobileNav(false)}
          className="d-flex align-items-center gap-2 text-decoration-none pb-3 mb-3 border-bottom"
          style={{ borderColor: 'var(--border-navy)' }}
        >
          <div
            className="rounded-circle overflow-hidden flex-shrink-0"
            style={{
              width: 42,
              height: 42,
              border: '1.5px solid rgba(197, 155, 39, 0.75)',
              background: '#07090e',
            }}
          >
            <img
              src="/logo.png"
              alt="Jayeandra Association Logo"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>
          <div className="overflow-hidden">
            <div
              className="fw-bold text-white text-truncate"
              style={{ fontFamily: 'Cinzel, Georgia, serif', fontSize: '0.94rem', letterSpacing: '0.02em' }}
            >
              {portalTitle}
            </div>
            <div className="text-truncate" style={{ fontSize: '0.7rem', color: '#dfb74c' }}>
              {portalSubtitle}
            </div>
          </div>
        </Link>

        {/* Identity Summary */}
        <div
          className="p-3 rounded-3 mb-3"
          style={{
            background: '#0c1324',
            border: isAdminShell
              ? '1px solid rgba(245, 158, 11, 0.32)'
              : '1px solid rgba(197, 155, 39, 0.28)',
          }}
        >
          <div className="d-flex align-items-center gap-2 mb-1">
            <span
              className="rounded-circle d-inline-flex align-items-center justify-content-center flex-shrink-0"
              style={{
                width: 30,
                height: 30,
                background: isAdminShell ? 'rgba(245, 158, 11, 0.18)' : 'rgba(56, 189, 248, 0.16)',
                color: isAdminShell ? '#fbbf24' : '#38bdf8',
              }}
            >
              {isAdminShell ? <FaShieldAlt size={14} /> : <FaUserGraduate size={14} />}
            </span>
            <div className="overflow-hidden">
              <div className="fw-semibold text-white text-truncate small">{userName}</div>
              {userMeta && (
                <div className="text-muted text-truncate" style={{ fontSize: '0.72rem' }}>
                  {userMeta}
                </div>
              )}
            </div>
          </div>
          <Badge
            bg={isAdminShell ? 'warning' : 'info'}
            text="dark"
            style={{ fontSize: '0.65rem', letterSpacing: '0.05em' }}
          >
            {roleLabel}
          </Badge>
        </div>

        {/* Navigation Links */}
        <div className="d-flex flex-column gap-1 flex-grow-1">
          {navItems.map((item) => {
            const isActive = activeKey === item.key;
            const content = (
              <>
                <span className="d-inline-flex align-items-center justify-content-center" style={{ width: 18 }}>
                  {item.icon}
                </span>
                <span className="flex-grow-1 text-truncate">{item.label}</span>
                {item.badge !== undefined && item.badge !== null && (
                  <Badge bg={item.badgeBg || 'warning'} text={item.badgeText || 'dark'} pill style={{ fontSize: '0.68rem' }}>
                    {item.badge}
                  </Badge>
                )}
              </>
            );

            if (item.to) {
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  onClick={() => isMobile && setShowMobileNav(false)}
                  className={`sidebar-nav-link ${isActive ? 'active' : ''}`}
                >
                  {content}
                </Link>
              );
            }

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  if (onSelectNav) onSelectNav(item.key);
                  if (isMobile) setShowMobileNav(false);
                }}
                className={`sidebar-nav-link ${isActive ? 'active' : ''}`}
              >
                {content}
              </button>
            );
          })}
        </div>

        {/* Bottom Footer Actions */}
        <div className="pt-3 mt-3 border-top d-flex flex-column gap-2" style={{ borderColor: 'var(--border-navy)' }}>
          <Link
            to="/"
            onClick={() => isMobile && setShowMobileNav(false)}
            className="sidebar-nav-link"
          >
            <FaGlobe className="text-info" />
            <span>Public Website</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              if (isMobile) setShowMobileNav(false);
              if (onLogout) onLogout();
            }}
            className="sidebar-nav-link text-danger"
          >
            <FaSignOutAlt />
            <span>Logout</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="portal-shell">
      {/* Desktop Sticky Sidebar */}
      <aside className="portal-sidebar d-none d-lg-flex">
        {renderNavList(false)}
      </aside>

      {/* Main Portal Content */}
      <div className={`portal-main ${navItems.length > 0 ? 'portal-main-with-bottom-nav' : ''}`}>
        <a href="#portal-main-content" className="skip-link">
          Skip to portal content
        </a>
        {/* Top Bar */}
        <header className="portal-topbar">
          <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
            <div className="d-flex align-items-center gap-2 gap-sm-3 overflow-hidden">
              <Button
                variant="outline-warning"
                size="sm"
                className="d-lg-none d-inline-flex align-items-center justify-content-center"
                onClick={() => setShowMobileNav(true)}
                aria-label="Open portal navigation"
                style={{ width: 44, height: 44, borderRadius: 10 }}
              >
                <FaBars />
              </Button>
              <div className="overflow-hidden">
                <h1
                  className="mb-0 fw-bold text-white text-truncate"
                  style={{ fontSize: 'clamp(1.05rem, 3vw, 1.4rem)', fontFamily: 'Cinzel, Georgia, serif' }}
                >
                  {headerTitle || portalTitle}
                </h1>
                {headerSubtitle && (
                  <div className="small text-muted text-truncate">{headerSubtitle}</div>
                )}
              </div>
            </div>

            {headerActions && (
              <div className="d-flex align-items-center gap-2 flex-wrap">
                {headerActions}
              </div>
            )}
          </div>
        </header>

        {/* Page Body */}
        <main id="portal-main-content" className="flex-grow-1 p-3 p-md-4 subtle-fade-in">
          <div className="mx-auto" style={{ maxWidth: 1180 }}>
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      {quickMobileItems.length > 0 && (
        <nav className="portal-bottom-nav d-lg-none" aria-label="Quick portal navigation">
          {quickMobileItems.map((item) => {
            const isActive = activeKey === item.key;
            const inner = (
              <>
                <span aria-hidden="true" style={{ fontSize: '1rem', lineHeight: 1 }}>{item.icon}</span>
                <span className="text-truncate" style={{ maxWidth: '100%' }}>
                  {item.mobileLabel || item.label.split(' ')[0]}
                </span>
              </>
            );
            if (item.to) {
              return (
                <Link
                  key={`bot-${item.key}`}
                  to={item.to}
                  className={`portal-bottom-nav-item ${isActive ? 'active' : ''}`}
                >
                  {inner}
                </Link>
              );
            }
            return (
              <button
                key={`bot-${item.key}`}
                type="button"
                onClick={() => onSelectNav && onSelectNav(item.key)}
                className={`portal-bottom-nav-item ${isActive ? 'active' : ''}`}
              >
                {inner}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowMobileNav(true)}
            className="portal-bottom-nav-item"
            aria-label="Open full navigation menu"
          >
            <FaBars aria-hidden="true" style={{ fontSize: '1rem', lineHeight: 1 }} />
            <span>Menu</span>
          </button>
        </nav>
      )}

      {/* Mobile Navigation Offcanvas Drawer */}
      <Offcanvas
        show={showMobileNav}
        onHide={() => setShowMobileNav(false)}
        placement="start"
        className="offcanvas-dark"
        style={{ width: 280 }}
      >
        <Offcanvas.Header closeButton closeVariant="white" className="pb-1 border-bottom" style={{ borderColor: 'var(--border-navy)' }}>
          <Offcanvas.Title className="fs-6 fw-bold text-white">{portalTitle}</Offcanvas.Title>
        </Offcanvas.Header>
        <Offcanvas.Body className="p-0">
          {renderNavList(true)}
        </Offcanvas.Body>
      </Offcanvas>
    </div>
  );
}
