import React, { useState, useEffect } from 'react';
import { Navbar, Nav, Container, Button, NavDropdown, Modal } from 'react-bootstrap';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { usePwa } from '../contexts/PwaContext';
import {
  FaUserGraduate, FaSignOutAlt, FaTachometerAlt,
  FaUsers, FaCalendarCheck, FaShieldAlt,
  FaExchangeAlt, FaExclamationTriangle, FaMoneyBillWave,
  FaChartBar, FaCog, FaGlobe, FaDownload
} from 'react-icons/fa';

function getInitials(name, isAdmin) {
  if (!name) return isAdmin ? 'AD' : 'AL';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return isAdmin ? 'AD' : 'AL';
  return parts.slice(0, 2).map((p) => p[0]).join('').toUpperCase();
}

export default function PublicNavbar() {
  const [expanded, setExpanded] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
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
  }, [pathname, hash]);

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
  const isContributionsActive = pathname === '/payment-status';

  function closeMenus() {
    setExpanded(false);
    setAccountOpen(false);
  }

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
      const el = document.getElementById(sectionId);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      navigate(`/#${sectionId}`);
    }
  }

  return (
    <>
      <Navbar
        expand="lg"
        className="public-navbar"
        variant="dark"
        expanded={expanded}
        onToggle={setExpanded}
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
              className="rounded-circle overflow-hidden flex-shrink-0 shadow-sm"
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
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
            <div className="d-flex flex-column justify-content-center overflow-hidden">
              <div
                className="text-truncate"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 'clamp(0.92rem, 3.8vw, 1.18rem)',
                  letterSpacing: '0.02em',
                  lineHeight: 1.15,
                  color: '#ffffff',
                }}
              >
                JAYEANDRA ASSOCIATION
              </div>
              <div
                className="text-truncate tamil-text"
                style={{
                  fontSize: 'clamp(0.66rem, 2.2vw, 0.74rem)',
                  fontWeight: 500,
                  color: '#E5CF97',
                  lineHeight: 1.25,
                  marginTop: 2,
                  maxWidth: 'calc(100vw - 120px)',
                }}
              >
                Sri Jayeandra Saraswathy Vidyaalayaa <span className="opacity-50 mx-1 d-none d-xl-inline">•</span>{' '}
                <span className="d-none d-xl-inline">Villupuram</span>
              </div>
            </div>
          </Navbar.Brand>

          <Navbar.Toggle
            aria-controls="public-nav"
            onClick={() => setExpanded((prev) => !prev)}
            label={expanded ? 'Close navigation menu' : 'Open navigation menu'}
            aria-label={expanded ? 'Close navigation menu' : 'Open navigation menu'}
            className="ms-2"
          />

          <Navbar.Collapse id="public-nav">
            <Nav className="ms-auto align-items-lg-center gap-1 pt-3 pt-lg-0">
              <Nav.Link
                as={Link}
                to="/"
                onClick={handleHomeNav}
                className={isHomeActive ? 'active' : ''}
                aria-current={isHomeActive ? 'page' : undefined}
              >
                Home
              </Nav.Link>

              {isAuthenticated && isAdmin ? (
                <>
                  <Nav.Link
                    as={Link}
                    to="/admin/dashboard"
                    onClick={closeMenus}
                    className={pathname === '/admin/dashboard' ? 'active' : ''}
                    aria-current={pathname === '/admin/dashboard' ? 'page' : undefined}
                  >
                    <FaShieldAlt size={13} aria-hidden="true" style={{ color: 'var(--brand-gold)' }} />
                    <span>Dashboard</span>
                  </Nav.Link>
                  <Nav.Link
                    as={Link}
                    to="/admin/members"
                    onClick={closeMenus}
                    className={pathname === '/admin/members' ? 'active' : ''}
                    aria-current={pathname === '/admin/members' ? 'page' : undefined}
                  >
                    <FaUsers size={13} aria-hidden="true" style={{ color: 'var(--brand-gold)' }} />
                    <span>Member Management</span>
                  </Nav.Link>
                  <Nav.Link
                    as={Link}
                    to="/admin/payments"
                    onClick={closeMenus}
                    className={pathname === '/admin/payments' ? 'active' : ''}
                    aria-current={pathname === '/admin/payments' ? 'page' : undefined}
                  >
                    <FaMoneyBillWave size={13} aria-hidden="true" style={{ color: 'var(--brand-gold)' }} />
                    <span>Payments</span>
                  </Nav.Link>
                  <Nav.Link
                    as={Link}
                    to="/admin/reports"
                    onClick={closeMenus}
                    className={pathname === '/admin/reports' ? 'active' : ''}
                    aria-current={pathname === '/admin/reports' ? 'page' : undefined}
                  >
                    <FaChartBar size={13} aria-hidden="true" style={{ color: 'var(--brand-gold)' }} />
                    <span>Reports</span>
                  </Nav.Link>
                </>
              ) : (
                <>
                  <Nav.Link
                    href="/#about"
                    onClick={(e) => handleSectionNav(e, 'about')}
                    className={isAboutActive ? 'active' : ''}
                    aria-current={isAboutActive ? 'location' : undefined}
                  >
                    About
                  </Nav.Link>

                  {isAuthenticated && (
                    <>
                      <Nav.Link
                        as={Link}
                        to="/members"
                        onClick={closeMenus}
                        className={isDirectoryActive ? 'active' : ''}
                        aria-current={isDirectoryActive ? 'page' : undefined}
                      >
                        <FaUsers size={13} aria-hidden="true" style={{ color: 'var(--brand-gold)' }} />
                        <span>Alumni Directory</span>
                      </Nav.Link>

                      <Nav.Link
                        as={Link}
                        to="/payment-status"
                        onClick={closeMenus}
                        className={isContributionsActive ? 'active' : ''}
                        aria-current={isContributionsActive ? 'page' : undefined}
                      >
                        <FaCalendarCheck size={13} aria-hidden="true" style={{ color: 'var(--brand-gold)' }} />
                        <span>Contributions</span>
                      </Nav.Link>
                    </>
                  )}

                  <Nav.Link
                    href="/#contact"
                    onClick={(e) => handleSectionNav(e, 'contact')}
                    className={isContactActive ? 'active' : ''}
                    aria-current={isContactActive ? 'location' : undefined}
                  >
                    Contact
                  </Nav.Link>
                </>
              )}

              {showInstallAction && (
                <Button
                  type="button"
                  onClick={() => {
                    closeMenus();
                    promptInstall();
                  }}
                  className="btn-academic-outline nav-auth-btn text-nowrap d-inline-flex align-items-center gap-1 ms-lg-2 my-1 my-lg-0"
                  aria-label="Install Jayeandra App"
                >
                  <FaDownload size={12} aria-hidden="true" />
                  <span>Install App</span>
                </Button>
              )}

              {/* Authenticated State */}
              {isAuthenticated ? (
                <>
                  {/* Desktop Account Dropdown: strictly Account Actions, zero duplicate top-bar routes */}
                  <NavDropdown
                    show={accountOpen}
                    onToggle={(isOpen) => setAccountOpen(isOpen)}
                    align="end"
                    className="user-nav-dropdown d-none d-lg-block ms-lg-2"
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

                  {/* Mobile Drawer Account Section (Cleanly separated from public/member nav links) */}
                  <div
                    className="d-lg-none mt-3 pt-3"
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
                </>
              ) : (
                /* Guest Primary Auth Actions — strictly public auth routes */
                <div className="nav-guest-actions d-flex flex-column flex-lg-row align-items-stretch align-items-lg-center gap-2 ms-lg-2 flex-shrink-0">
                  <Button
                    as={Link}
                    to="/member/register"
                    onClick={closeMenus}
                    className="btn-academic-outline nav-auth-btn text-nowrap"
                  >
                    Join Association
                  </Button>
                  <Button
                    as={Link}
                    to="/member/login"
                    onClick={closeMenus}
                    className="btn-academic-gold nav-auth-btn text-nowrap"
                  >
                    <FaUserGraduate size={13} aria-hidden="true" />
                    <span>Member Login</span>
                  </Button>
                </div>
              )}
            </Nav>
          </Navbar.Collapse>
        </Container>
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
