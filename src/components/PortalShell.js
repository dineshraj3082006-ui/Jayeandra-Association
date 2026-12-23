import React, { useState } from 'react';
import { Button, Offcanvas, Badge } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { LayoutGroup, motion } from 'motion/react';
import { FaBars, FaSignOutAlt, FaGlobe, FaShieldAlt, FaUserGraduate, FaDownload } from 'react-icons/fa';
import { usePwa } from '../contexts/PwaContext';
import { prefetchRoute } from '../utils/routePrefetch';

/**
 * Shared responsive application shell providing a sticky desktop sidebar,
 * mobile Offcanvas drawer, and clean top bar for Member and Admin portals.
 */
export default function PortalShell({
  portalTitle = 'Member Portal',
  portalSubtitle = 'Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School',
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
  const { showInstallAction, promptInstall } = usePwa();
  const quickMobileItems = navItems.slice(0, 4);

  function renderNavItem(item, isMobile) {
    const isActive = activeKey === item.key;
    const pillId = isMobile ? 'portal-mobile-sidebar-pill' : 'portal-desktop-sidebar-pill';
    const content = (
      <>
        {isActive && (
          <motion.span
            layoutId={pillId}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="sidebar-active-pill"
            aria-hidden="true"
          />
        )}
        <span className="sidebar-nav-icon position-relative z-1" aria-hidden="true">
          {item.icon}
        </span>
        <span className="flex-grow-1 text-truncate position-relative z-1">{item.label}</span>
        {item.badge !== undefined && item.badge !== null && (
          <Badge
            bg={item.badgeBg || 'warning'}
            text={item.badgeText || 'dark'}
            pill
            className="position-relative z-1"
            style={{ fontSize: '0.68rem', flexShrink: 0 }}
          >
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
          onMouseEnter={() => prefetchRoute(item.to)}
          onFocus={() => prefetchRoute(item.to)}
          onClick={() => isMobile && setShowMobileNav(false)}
          className={`sidebar-nav-link ${isActive ? 'active' : ''}`}
          aria-current={isActive ? 'page' : undefined}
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
        aria-current={isActive ? 'page' : undefined}
      >
        {content}
      </button>
    );
  }

  function renderNavList(isMobile = false) {
    const hasGroups = navItems.some((item) => item.group);
    const groupedSections = [];
    if (hasGroups) {
      navItems.forEach((item) => {
        const groupName = item.group || 'Navigation';
        let section = groupedSections.find((g) => g.title === groupName);
        if (!section) {
          section = { title: groupName, items: [] };
          groupedSections.push(section);
        }
        section.items.push(item);
      });
    }

    return (
      <div className="portal-sidebar-inner">
        {/* Brand Header */}
        <Link
          to={isAdminShell ? '/admin/dashboard' : '/'}
          onClick={() => isMobile && setShowMobileNav(false)}
          className="portal-sidebar-brand text-decoration-none"
        >
          <div className="portal-sidebar-logo">
            <img
              src="/logo.png"
              alt="Jayeandra Association Logo"
              width="42"
              height="42"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
          </div>
          <div className="overflow-hidden min-w-0">
            <div
              className="fw-bold text-white text-truncate"
              style={{ fontSize: '0.96rem', letterSpacing: '-0.01em' }}
            >
              {portalTitle}
            </div>
            <div className="text-truncate" title={portalSubtitle} style={{ fontSize: '0.72rem', color: 'var(--brand-gold)' }}>
              {portalSubtitle}
            </div>
          </div>
        </Link>

        {/* Identity Summary */}
        <div className="portal-sidebar-identity">
          <div className="d-flex align-items-center gap-2 mb-2">
            <span className="portal-sidebar-avatar" aria-hidden="true">
              {isAdminShell ? <FaShieldAlt size={14} /> : <FaUserGraduate size={14} />}
            </span>
            <div className="overflow-hidden min-w-0">
              <div className="fw-semibold text-white text-truncate small">{userName}</div>
              {userMeta && (
                <div className="text-truncate" style={{ fontSize: '0.72rem', color: '#CBD5E1' }}>
                  {userMeta}
                </div>
              )}
            </div>
          </div>
          <span
            className="badge fw-semibold"
            style={{
              backgroundColor: isAdminShell ? 'var(--brand-maroon)' : 'var(--brand-gold)',
              color: isAdminShell ? '#FFFFFF' : '#172B46',
              fontSize: '0.68rem',
              letterSpacing: '0.04em',
            }}
          >
            {roleLabel}
          </span>
        </div>

        {/* Navigation Links */}
        <LayoutGroup id={isMobile ? 'portal-mobile-sidebar-group' : 'portal-desktop-sidebar-group'}>
          <nav className="portal-sidebar-nav" aria-label={isAdminShell ? 'Admin navigation' : 'Member portal navigation'}>
            {hasGroups
              ? groupedSections.map((group) => (
                  <div key={group.title} className="portal-sidebar-group">
                    <div className="portal-sidebar-group-label">{group.title}</div>
                    <div className="d-flex flex-column gap-1">
                      {group.items.map((item) => renderNavItem(item, isMobile))}
                    </div>
                  </div>
                ))
              : (
                  <div className="d-flex flex-column gap-1">
                    {navItems.map((item) => renderNavItem(item, isMobile))}
                  </div>
                )}
          </nav>
        </LayoutGroup>

        {/* Bottom Footer Actions */}
        <div className="portal-sidebar-footer">
          {showInstallAction && (
            <button
              type="button"
              onClick={() => {
                if (isMobile) setShowMobileNav(false);
                promptInstall();
              }}
              className="sidebar-nav-link"
              style={{ color: 'var(--brand-gold)' }}
            >
              <span className="sidebar-nav-icon" aria-hidden="true">
                <FaDownload />
              </span>
              <span className="flex-grow-1 text-truncate">Install App</span>
            </button>
          )}
          <Link
            to="/"
            onClick={() => isMobile && setShowMobileNav(false)}
            className="sidebar-nav-link"
          >
            <span className="sidebar-nav-icon" aria-hidden="true">
              <FaGlobe style={{ color: 'var(--brand-gold)' }} />
            </span>
            <span className="flex-grow-1 text-truncate">Public Website</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              if (isMobile) setShowMobileNav(false);
              if (onLogout) onLogout();
            }}
            className="sidebar-nav-link sidebar-nav-logout"
          >
            <span className="sidebar-nav-icon" aria-hidden="true">
              <FaSignOutAlt />
            </span>
            <span className="flex-grow-1 text-truncate">Logout</span>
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
          <div className="portal-topbar-inner d-flex align-items-center justify-content-between gap-2 flex-wrap">
            <div className="d-flex align-items-center gap-2 gap-sm-3 overflow-hidden min-w-0 flex-grow-1">
              <Button
                variant="outline-primary"
                size="sm"
                className="d-lg-none d-inline-flex align-items-center justify-content-center flex-shrink-0"
                onClick={() => setShowMobileNav(true)}
                aria-label="Open portal navigation"
                style={{ width: 44, height: 44, borderRadius: 10, borderColor: 'var(--brand-navy)', color: 'var(--brand-navy)' }}
              >
                <FaBars />
              </Button>
              <div className="overflow-hidden min-w-0">
                <h1
                  className="mb-0 fw-bold text-truncate"
                  style={{ fontSize: 'clamp(1.06rem, 2.5vw, 1.38rem)', color: 'var(--brand-navy)', letterSpacing: '-0.015em' }}
                >
                  {headerTitle || portalTitle}
                </h1>
                {headerSubtitle && (
                  <div className="small text-muted text-truncate">{headerSubtitle}</div>
                )}
              </div>
            </div>

            {headerActions && (
              <div className="d-flex align-items-center gap-2 flex-wrap flex-shrink-0">
                {headerActions}
              </div>
            )}
          </div>
        </header>

        {/* Page Body */}
        <main id="portal-main-content" className="portal-main-body flex-grow-1 subtle-fade-in">
          <div className="portal-content-wrap">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      {quickMobileItems.length > 0 && (
        <LayoutGroup id="portal-bottom-nav-group">
          <nav className="portal-bottom-nav d-lg-none" aria-label="Quick portal navigation">
            {quickMobileItems.map((item) => {
              const isActive = activeKey === item.key;
              const inner = (
                <>
                  {isActive && (
                    <motion.span
                      layoutId="portal-bottom-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="portal-bottom-active-bar"
                      aria-hidden="true"
                    />
                  )}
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
                    onFocus={() => prefetchRoute(item.to)}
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
        </LayoutGroup>
      )}

      {/* Mobile Navigation Offcanvas Drawer */}
      {typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? (
        <Offcanvas
          show={showMobileNav}
          onHide={() => setShowMobileNav(false)}
          placement="start"
          className="offcanvas-dark"
          style={{ width: 280 }}
        >
          <Offcanvas.Header closeButton closeVariant="white" className="pb-2 border-bottom" style={{ borderColor: 'rgba(195, 161, 92, 0.35)' }}>
            <Offcanvas.Title className="fs-6 fw-bold text-white">{portalTitle}</Offcanvas.Title>
          </Offcanvas.Header>
          <Offcanvas.Body className="p-0 d-flex flex-column" style={{ minHeight: 0, overflowY: 'auto' }}>
            {renderNavList(true)}
          </Offcanvas.Body>
        </Offcanvas>
      ) : (
        showMobileNav && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={portalTitle}
            className="offcanvas offcanvas-start show offcanvas-dark"
            style={{ width: 280, visibility: 'visible' }}
          >
            <div className="offcanvas-header pb-2 border-bottom" style={{ borderColor: 'rgba(195, 161, 92, 0.35)' }}>
              <h5 className="offcanvas-title fs-6 fw-bold text-white">{portalTitle}</h5>
              <button
                type="button"
                className="btn-close btn-close-white"
                aria-label="Close"
                onClick={() => setShowMobileNav(false)}
              />
            </div>
            <div className="offcanvas-body p-0 d-flex flex-column" style={{ minHeight: 0, overflowY: 'auto' }}>
              {renderNavList(true)}
            </div>
          </div>
        )
      )}
    </div>
  );
}
