import React, { useState, useEffect, useCallback } from 'react';
import { Navbar, Nav, Container, Button, NavDropdown, Modal } from 'react-bootstrap';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { usePwa } from '../contexts/PwaContext';
import { scrollToSection } from '../utils/scrollHelpers';
import { prefetchRoute } from '../utils/routePrefetch';
import {
  FaUserGraduate, FaSignOutAlt, FaTachometerAlt,
  FaUsers, FaCalendarCheck, FaShieldAlt,
  FaExchangeAlt, FaExclamationTriangle, FaMoneyBillWave,
  FaChartBar, FaCog, FaGlobe, FaDownload, FaHome,
  FaInfoCircle, FaEnvelope, FaImages
} from 'react-icons/fa';

const NAV_SPRING = { type: 'spring', stiffness: 440, damping: 34, mass: 0.85 };

function getInitials(name, isAdmin) {
  if (!name) return isAdmin ? 'AD' : 'AL';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return isAdmin ? 'AD' : 'AL';
  return parts.slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}

function NavHighlightPill({ layoutId }) {
  return (
    <motion.span
      layoutId={layoutId}
      transition={NAV_SPRING}
      className="public-nav-active-pill"
      aria-hidden="true"
    />
  );
}

export default function PublicNavbar({
  introStage = 'done',
  crestTargetRef = null,
  navbarRef = null,
} = {}) {
  const [expanded, setExpanded] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [hoveredKey, setHoveredKey] = useState(null);
  const [showSwitchModal, setShowSwitchModal] = useState(false);
  const [targetSwitchRole, setTargetSwitchRole] = useState(null); // 'admin' | 'member'
  const [activeAnchor, setActiveAnchor] = useState('');

  const { currentUser, isAdmin, isAuthenticated, logout } = useAuth();
  const { showInstallAction, promptInstall } = usePwa();
  const { pathname, hash } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (pathname !== '/') {
      setActiveAnchor('');
    } else if (hash === '#about' || hash === '#contact') {
      setActiveAnchor(hash.slice(1));
    } else {
      setActiveAnchor('');
    }
    setExpanded(false);
    setAccountOpen(false);
    setHoveredKey(null);
  }, [pathname, hash]);

  const closeMenus = useCallback(() => {
    setExpanded(false);
    setAccountOpen(false);
  }, []);

  useEffect(() => {
    if (!expanded) return undefined;

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        closeMenus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded, closeMenus]);

  const fullName =
    currentUser?.displayName ||
    currentUser?.memberProfile?.name ||
    currentUser?.email?.split('@')[0] ||
    (isAdmin ? 'Administrator' : 'Member');
  const firstName = fullName.split(' ')[0];
  const initials = getInitials(fullName, isAdmin);
  const photoURL = currentUser?.memberProfile?.photoURL || currentUser?.photoURL;
  const memberId = currentUser?.memberProfile?.memberId;

  const isHomeActive = pathname === '/' && !activeAnchor;
  const isAboutActive = pathname === '/' && activeAnchor === 'about';
  const isContactActive = pathname === '/' && activeAnchor === 'contact';
  const isDirectoryActive = pathname === '/members';
  const isEventsActive = pathname === '/events' || pathname === '/memories';
  const isContributionsActive = pathname === '/payment-status';

  const activeNavKey = isAuthenticated && isAdmin
    ? (isHomeActive ? 'home'
      : pathname === '/admin/dashboard' ? 'admin-dashboard'
      : pathname === '/admin/members' ? 'admin-members'
      : pathname === '/admin/payments' ? 'admin-payments'
      : pathname === '/admin/reports' ? 'admin-reports'
      : null)
    : (isHomeActive ? 'home'
      : isAboutActive ? 'about'
      : isDirectoryActive ? 'directory'
      : isEventsActive ? 'events'
      : isContributionsActive ? 'contributions'
      : isContactActive ? 'contact'
      : null);

  const highlightTargetKey = hoveredKey || activeNavKey;

  async function handleLogout() {
    closeMenus();
    navigate('/', { replace: true });
    try {
      await logout();
    } catch (err) {
      console.warn('Signout warning:', err);
    }
  }

  function handlePromptSwitch(targetRole) {
    setTargetSwitchRole(targetRole);
    setShowSwitchModal(true);
    closeMenus();
  }

  async function handleConfirmSwitch() {
    setShowSwitchModal(false);
    const target = targetSwitchRole;
    setTargetSwitchRole(null);
    await logout();
    if (target === 'member') {
      navigate('/member/login', {
        state: { message: 'Switched from Administrator. Please log in with your Alumni Member account.' },
      });
    } else {
      navigate('/admin/login', {
        state: { message: 'Switched from Alumni Member. Please log in with your Administrator account.' },
      });
    }
  }

  function handleHomeNav(e) {
    closeMenus();
    setActiveAnchor('');
    if (pathname === '/') {
      e.preventDefault();
      if (window.location.hash) {
        window.history.replaceState(null, '', '/');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleSectionNav(e, sectionId) {
    e.preventDefault();
    closeMenus();
    setActiveAnchor(sectionId);
    if (pathname === '/') {
      window.history.replaceState(null, '', `/#${sectionId}`);
      scrollToSection(sectionId, 'smooth');
    } else {
      navigate(`/#${sectionId}`);
    }
  }

  const introNavbarClass =
    introStage === 'splash' || introStage === 'fill'
      ? 'navbar-intro-pre-dock'
      : introStage === 'morph'
      ? 'navbar-intro-morphing'
      : introStage === 'hero'
      ? 'navbar-intro-docked'
      : '';

  const navItems = isAuthenticated && isAdmin
    ? [
        { key: 'home', label: 'Home', to: '/', icon: <FaHome size={14} />, onClick: handleHomeNav, isActive: isHomeActive },
        { key: 'admin-dashboard', label: 'Dashboard', to: '/admin/dashboard', icon: <FaShieldAlt size={13} />, onClick: closeMenus, isActive: pathname === '/admin/dashboard' },
        { key: 'admin-members', label: 'Member Management', to: '/admin/members', icon: <FaUsers size={13} />, onClick: closeMenus, isActive: pathname === '/admin/members' },
        { key: 'admin-payments', label: 'Payments', to: '/admin/payments', icon: <FaMoneyBillWave size={13} />, onClick: closeMenus, isActive: pathname === '/admin/payments' },
        { key: 'admin-reports', label: 'Reports', to: '/admin/reports', icon: <FaChartBar size={13} />, onClick: closeMenus, isActive: pathname === '/admin/reports' },
      ]
    : [
        { key: 'home', label: 'Home', to: '/', icon: <FaHome size={14} />, onClick: handleHomeNav, isActive: isHomeActive },
        { key: 'about', label: 'About', href: '/#about', icon: <FaInfoCircle size={13} />, onClick: (e) => handleSectionNav(e, 'about'), isActive: isAboutActive, currentType: 'location' },
        { key: 'directory', label: 'Alumni Directory', to: '/members', icon: <FaUsers size={13} />, onClick: closeMenus, isActive: isDirectoryActive },
        { key: 'events', label: 'Events & Memories', to: '/events', icon: <FaImages size={13} />, onClick: closeMenus, isActive: isEventsActive },
        ...(isAuthenticated
          ? [
              { key: 'contributions', label: 'Contributions', to: '/payment-status', icon: <FaCalendarCheck size={13} />, onClick: closeMenus, isActive: isContributionsActive },
            ]
          : []),
        { key: 'contact', label: 'Contact', href: '/#contact', icon: <FaEnvelope size={13} />, onClick: (e) => handleSectionNav(e, 'contact'), isActive: isContactActive, currentType: 'location' },
      ];

  return (
    <>
      <Navbar
        ref={navbarRef}
        expand="lg"
        className={`public-navbar ${introNavbarClass}`.trim()}
        variant="dark"
        sticky="top"
      >
        <Container fluid="xl" className="d-flex align-items-center justify-content-between">
          {/* Brand Logo & Wordmark */}
          <Navbar.Brand
            as={Link}
            to="/"
            onClick={handleHomeNav}
            className="d-flex align-items-center gap-2 gap-sm-3 text-decoration-none py-0 m-0"
            style={{ minHeight: 46 }}
          >
            <div
              ref={crestTargetRef}
              data-intro-brand-target="true"
              className="rounded-circle overflow-hidden flex-shrink-0 shadow-sm navbar-intro-brand-crest"
              style={{
                width: 44,
                height: 44,
                border: '1.5px solid rgba(195, 161, 92, 0.75)',
                background: 'var(--brand-navy-deep)',
              }}
            >
              <img
                src="/logo.png"
                alt="Jayeandra Alumni Logo"
                width={44}
                height={44}
                decoding="async"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
            <div className="d-flex flex-column justify-content-center overflow-hidden">
              <div
                className="text-truncate navbar-intro-brand-title"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 'clamp(0.92rem, 3.8vw, 1.18rem)',
                  letterSpacing: '0.02em',
                  lineHeight: 1.15,
                  color: '#ffffff',
                }}
              >
                JAYEANDRA ALUMNI ASSOCIATION
              </div>
              <div
                className="text-truncate tamil-text navbar-intro-brand-subtitle"
                title="Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School • Villupuram"
                style={{
                  fontSize: 'clamp(0.66rem, 2.2vw, 0.74rem)',
                  fontWeight: 500,
                  color: '#E5CF97',
                  lineHeight: 1.25,
                  marginTop: 2,
                  maxWidth: 'min(calc(100vw - 120px), 380px)',
                }}
              >
                Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School <span className="opacity-50 mx-1 d-none d-xl-inline">•</span>{' '}
                <span className="d-none d-xl-inline">Villupuram</span>
              </div>
            </div>
          </Navbar.Brand>

          {/* Animated Morphing Hamburger-to-X Mobile Toggle */}
          <button
            type="button"
            aria-controls="public-nav"
            aria-expanded={expanded}
            aria-label={expanded ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setExpanded((prev) => !prev)}
            className="navbar-toggler d-lg-none ms-2"
          >
            <span className="nav-burger-box" aria-hidden="true">
              <motion.span
                className="nav-burger-line"
                animate={expanded ? { rotate: 45, y: 6 } : { rotate: 0, y: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              />
              <motion.span
                className="nav-burger-line"
                animate={expanded ? { opacity: 0, scaleX: 0 } : { opacity: 1, scaleX: 1 }}
                transition={{ duration: 0.16 }}
              />
              <motion.span
                className="nav-burger-line"
                animate={expanded ? { rotate: -45, y: -6 } : { rotate: 0, y: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              />
            </span>
          </button>

          {/* Desktop Unified Navigation Bar (Animate UI Sliding Pill Highlight) */}
          <div className="d-none d-lg-flex align-items-center gap-2 ms-auto">
            <LayoutGroup id="public-desktop-nav">
              <Nav
                className="public-nav-track align-items-center gap-1"
                onMouseLeave={() => setHoveredKey(null)}
              >
                {navItems.map((item) => {
                  const showPill = highlightTargetKey === item.key;
                  const linkProps = item.to
                    ? { as: Link, to: item.to }
                    : { href: item.href };
                  return (
                      <Nav.Link
                        key={item.key}
                        {...linkProps}
                        onClick={item.onClick}
                        onMouseEnter={() => {
                          setHoveredKey(item.key);
                          if (item.to) prefetchRoute(item.to);
                        }}
                        onFocus={() => {
                          setHoveredKey(item.key);
                          if (item.to) prefetchRoute(item.to);
                        }}
                        className={`public-nav-item ${item.isActive ? 'active' : ''}`}
                        aria-current={item.isActive ? (item.currentType || 'page') : undefined}
                      >
                        {showPill && <NavHighlightPill layoutId="public-nav-pill" />}
                        <span className="position-relative z-1 d-inline-flex align-items-center gap-2">
                          {isAuthenticated && item.key !== 'home' && item.key !== 'about' && item.key !== 'contact' && (
                            <span style={{ color: 'var(--brand-gold)' }} aria-hidden="true">
                              {item.icon}
                            </span>
                          )}
                          <span>{item.label}</span>
                        </span>
                      </Nav.Link>
                  );
                })}
              </Nav>
            </LayoutGroup>

            {showInstallAction && (
              <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
                <Button
                  type="button"
                  onClick={() => {
                    closeMenus();
                    promptInstall();
                  }}
                  className="btn-nav-install nav-auth-btn text-nowrap d-inline-flex align-items-center gap-1"
                  aria-label="Install Jayeandra App"
                >
                  <FaDownload size={12} aria-hidden="true" />
                  <span>Install App</span>
                </Button>
              </motion.div>
            )}

            {isAuthenticated ? (
              <NavDropdown
                show={accountOpen}
                onToggle={(isOpen) => setAccountOpen(isOpen)}
                align="end"
                className="user-nav-dropdown ms-1"
                id="member-nav-dropdown"
                title={
                  <span className="d-inline-flex align-items-center gap-2 overflow-hidden">
                    {photoURL ? (
                      <img
                        src={photoURL}
                        alt={firstName}
                        width={26}
                        height={26}
                        className="rounded-circle flex-shrink-0"
                        style={{
                          width: 26,
                          height: 26,
                          objectFit: 'cover',
                          border: '1.5px solid var(--brand-gold)',
                        }}
                      />
                    ) : (
                      <span className="nav-avatar-initials" aria-hidden="true">
                        {initials}
                      </span>
                    )}
                    <span className="text-truncate" style={{ maxWidth: 110 }}>
                      {firstName}
                    </span>
                  </span>
                }
              >
                <div className="nav-account-summary">
                  <div className="fw-bold small text-truncate" style={{ color: 'var(--brand-navy)' }}>
                    {fullName}
                  </div>
                  <div className="d-flex align-items-center gap-2 mt-1" style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    <span style={{ color: 'var(--brand-maroon)', fontWeight: 600 }}>
                      {isAdmin ? 'Association Admin' : 'Alumni Member'}
                    </span>
                    {memberId && (
                      <code className="ui-mono-id" style={{ color: 'var(--brand-navy)', fontSize: '0.72rem' }}>
                        {memberId}
                      </code>
                    )}
                  </div>
                </div>

                <NavDropdown.Divider />

                {isAdmin ? (
                  <>
                    <NavDropdown.Item as={Link} to="/admin/website" onClick={closeMenus}>
                      <FaGlobe size={14} style={{ color: 'var(--brand-navy)' }} aria-hidden="true" />
                      <span>Website Management</span>
                    </NavDropdown.Item>
                    <NavDropdown.Item as={Link} to="/admin/settings" onClick={closeMenus}>
                      <FaCog size={14} style={{ color: 'var(--brand-navy)' }} aria-hidden="true" />
                      <span>Settings</span>
                    </NavDropdown.Item>
                    <NavDropdown.Divider />
                    <NavDropdown.Item onClick={() => handlePromptSwitch('member')}>
                      <FaExchangeAlt size={14} style={{ color: 'var(--brand-maroon)' }} aria-hidden="true" />
                      <span>Switch to Member Account</span>
                    </NavDropdown.Item>
                  </>
                ) : (
                  <NavDropdown.Item as={Link} to="/member/dashboard" onClick={closeMenus}>
                    <FaTachometerAlt size={14} style={{ color: 'var(--brand-navy)' }} aria-hidden="true" />
                    <span>Member Dashboard</span>
                  </NavDropdown.Item>
                )}

                <NavDropdown.Divider />

                <NavDropdown.Item onClick={handleLogout} className="nav-signout-item">
                  <FaSignOutAlt size={14} aria-hidden="true" />
                  <span>Sign Out</span>
                </NavDropdown.Item>
              </NavDropdown>
            ) : (
              <div className="nav-guest-actions d-flex align-items-center gap-2 ms-1 flex-shrink-0">
                <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
                  <Button
                    as={Link}
                    to="/member/register"
                    onClick={closeMenus}
                    className="btn-nav-ghost nav-auth-btn text-nowrap"
                  >
                    Join Association
                  </Button>
                </motion.div>
                <motion.div whileHover={{ y: -1 }} whileTap={{ scale: 0.97 }}>
                  <Button
                    as={Link}
                    to="/member/login"
                    onClick={closeMenus}
                    className="btn-nav-primary nav-auth-btn text-nowrap"
                  >
                    <FaUserGraduate size={13} aria-hidden="true" />
                    <span>Member Login</span>
                  </Button>
                </motion.div>
              </div>
            )}
          </div>
        </Container>

        {/* Mobile Spring Slide-Down Drawer (Clean, Ergonomic, Unified Brand) */}
        <AnimatePresence>
          {expanded && (
            <>
              <motion.div
                key="mobile-nav-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="mobile-nav-backdrop d-lg-none"
                onClick={closeMenus}
                aria-hidden="true"
              />
              <motion.div
                key="mobile-nav-drawer"
                id="public-nav"
                initial={{ opacity: 0, y: -12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                className="mobile-nav-drawer d-lg-none"
              >
                <div className="container-xl">
                  <div className="mobile-nav-drawer-panel">
                    <nav aria-label="Mobile navigation">
                      <ul className="list-unstyled mb-0 d-flex flex-column gap-1">
                        {navItems.map((item, idx) => (
                          <motion.li
                            key={`mob-${item.key}`}
                            initial={{ opacity: 0, x: -8 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: 0.04 + idx * 0.03, duration: 0.2 }}
                          >
                            {item.to ? (
                              <Link
                                to={item.to}
                                onClick={item.onClick}
                                className={`mobile-nav-link ${item.isActive ? 'active' : ''}`}
                                aria-current={item.isActive ? 'page' : undefined}
                              >
                                <span className="mobile-nav-icon" aria-hidden="true">{item.icon}</span>
                                <span>{item.label}</span>
                              </Link>
                            ) : (
                              <a
                                href={item.href}
                                onClick={item.onClick}
                                className={`mobile-nav-link ${item.isActive ? 'active' : ''}`}
                                aria-current={item.isActive ? (item.currentType || 'location') : undefined}
                              >
                                <span className="mobile-nav-icon" aria-hidden="true">{item.icon}</span>
                                <span>{item.label}</span>
                              </a>
                            )}
                          </motion.li>
                        ))}
                      </ul>
                    </nav>

                    {showInstallAction && (
                      <div className="mt-2 pt-2" style={{ borderTop: '1px solid rgba(195, 161, 92, 0.25)' }}>
                        <Button
                          type="button"
                          onClick={() => {
                            closeMenus();
                            promptInstall();
                          }}
                          className="btn-academic-outline w-100 d-flex align-items-center justify-content-center gap-2"
                          aria-label="Install Jayeandra App"
                        >
                          <FaDownload size={13} aria-hidden="true" />
                          <span>Install App</span>
                        </Button>
                      </div>
                    )}

                    {isAuthenticated ? (
                      <div
                        className="mt-3 pt-3"
                        style={{ borderTop: '1px solid rgba(195, 161, 92, 0.35)' }}
                      >
                        <div
                          className="p-3 rounded-3"
                          style={{
                            background: 'rgba(255, 255, 255, 0.06)',
                            border: '1px solid rgba(195, 161, 92, 0.4)',
                          }}
                        >
                          <div className="d-flex align-items-center gap-3 pb-2 mb-3" style={{ borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
                            {photoURL ? (
                              <img
                                src={photoURL}
                                alt={fullName}
                                width={40}
                                height={40}
                                className="rounded-circle flex-shrink-0"
                                style={{
                                  width: 40,
                                  height: 40,
                                  objectFit: 'cover',
                                  border: '2px solid var(--brand-gold)',
                                }}
                              />
                            ) : (
                              <span
                                className="nav-avatar-initials"
                                style={{ width: 40, height: 40, fontSize: '0.88rem' }}
                                aria-hidden="true"
                              >
                                {initials}
                              </span>
                            )}
                            <div className="overflow-hidden">
                              <div className="fw-bold text-white text-truncate" style={{ fontSize: '0.94rem' }}>
                                {fullName}
                              </div>
                              <div className="d-flex align-items-center gap-2 mt-1" style={{ fontSize: '0.74rem' }}>
                                <span style={{ color: 'var(--brand-gold)', fontWeight: 600 }}>
                                  {isAdmin ? 'Association Admin' : 'Alumni Member'}
                                </span>
                                {memberId && (
                                  <span style={{ color: '#CBD5E1' }}>• {memberId}</span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="d-flex flex-column gap-2">
                            {isAdmin ? (
                              <>
                                <Button
                                  as={Link}
                                  to="/admin/settings"
                                  onClick={closeMenus}
                                  className="btn-academic-gold w-100 d-flex align-items-center justify-content-center gap-2"
                                >
                                  <FaCog size={14} aria-hidden="true" />
                                  <span>Settings &amp; Website</span>
                                </Button>
                                <Button
                                  variant="outline-light"
                                  size="sm"
                                  onClick={() => handlePromptSwitch('member')}
                                  className="w-100 d-flex align-items-center justify-content-center gap-2"
                                  style={{ minHeight: 42 }}
                                >
                                  <FaExchangeAlt size={13} aria-hidden="true" />
                                  <span>Switch to Member Account</span>
                                </Button>
                              </>
                            ) : (
                              <Button
                                as={Link}
                                to="/member/dashboard"
                                onClick={closeMenus}
                                className="btn-academic-gold w-100 d-flex align-items-center justify-content-center gap-2"
                              >
                                <FaTachometerAlt size={14} aria-hidden="true" />
                                <span>Member Dashboard</span>
                              </Button>
                            )}

                            <Button
                              variant="outline-danger"
                              size="sm"
                              onClick={handleLogout}
                              className="w-100 d-flex align-items-center justify-content-center gap-2 fw-semibold"
                              style={{ minHeight: 42, color: '#FCA5A5', borderColor: 'rgba(248, 113, 113, 0.5)' }}
                            >
                              <FaSignOutAlt size={14} aria-hidden="true" />
                              <span>Sign Out</span>
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="nav-guest-actions d-flex flex-column gap-2 mt-2 pt-3">
                        <Button
                          as={Link}
                          to="/member/register"
                          onClick={closeMenus}
                          className="btn-academic-outline w-100"
                        >
                          Join Association
                        </Button>
                        <Button
                          as={Link}
                          to="/member/login"
                          onClick={closeMenus}
                          className="btn-academic-gold w-100"
                        >
                          <FaUserGraduate size={13} aria-hidden="true" />
                          <span>Member Login</span>
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </Navbar>

      {/* Confirmation Modal for Role Switching */}
      <Modal
        show={showSwitchModal}
        onHide={() => setShowSwitchModal(false)}
        centered
      >
        <Modal.Header closeButton closeVariant="white">
          <Modal.Title className="fw-bold fs-5 d-flex align-items-center gap-2">
            <FaExchangeAlt style={{ color: 'var(--brand-gold)' }} aria-hidden="true" /> Confirm Account Switch
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4">
          <div className="d-flex align-items-start gap-3">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
              style={{ width: 48, height: 48, background: 'var(--brand-gold-soft)', color: 'var(--brand-maroon)' }}
            >
              <FaExclamationTriangle size={22} aria-hidden="true" />
            </div>
            <div>
              <p className="mb-2 fw-semibold" style={{ color: 'var(--brand-navy)' }}>
                {targetSwitchRole === 'member'
                  ? 'Switch from Administrator to Alumni Member?'
                  : 'Switch from Alumni Member to Administrator?'}
              </p>
              <p className="text-muted small mb-0">
                {targetSwitchRole === 'member'
                  ? 'Switching will sign you out of your current Administrator session so you can log into a personal alumni member account.'
                  : 'Switching will sign you out of your current Member session and take you to the Administrator Sign In portal.'}
              </p>
            </div>
          </div>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" size="sm" onClick={() => setShowSwitchModal(false)}>
            Cancel
          </Button>
          <Button
            className="btn-heritage-maroon"
            size="sm"
            onClick={handleConfirmSwitch}
          >
            Yes, Sign Out &amp; Switch
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
