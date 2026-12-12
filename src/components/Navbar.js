import React, { useState } from 'react';
import { Navbar, Nav, Container, Button, NavDropdown, Modal } from 'react-bootstrap';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  FaUserGraduate, FaSignOutAlt, FaLock,
  FaIdCard, FaUsers, FaCreditCard, FaShieldAlt,
  FaExchangeAlt, FaExclamationTriangle
} from 'react-icons/fa';

export default function PublicNavbar() {
  const [expanded, setExpanded] = useState(false);
  const [showSwitchModal, setShowSwitchModal] = useState(false);
  const [targetSwitchRole, setTargetSwitchRole] = useState(null); // 'admin' | 'member'
  const { currentUser, isAdmin, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const fullName = currentUser?.displayName || currentUser?.memberProfile?.name || currentUser?.email?.split('@')[0] || (isAdmin ? 'Administrator' : 'Member');
  const firstName = fullName.split(' ')[0];
  const photoURL = currentUser?.memberProfile?.photoURL || currentUser?.photoURL;
  const memberId = currentUser?.memberProfile?.memberId;

  async function handleLogout() {
    setExpanded(false);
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
    setExpanded(false);
  }

  async function handleConfirmSwitch() {
    setShowSwitchModal(false);
    const target = targetSwitchRole;
    setTargetSwitchRole(null);
    await logout();
    if (target === 'member') {
      navigate('/member/login', {
        state: { message: 'Switched from Administrator. Please log in with your Alumni Member account.' }
      });
    } else {
      navigate('/admin/login', {
        state: { message: 'Switched from Alumni Member. Please log in with your Administrator account.' }
      });
    }
  }

  function handleSectionNav(e, sectionId) {
    e.preventDefault();
    setExpanded(false);
    if (window.location.pathname === '/') {
      const el = document.getElementById(sectionId);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      navigate('/');
      setTimeout(() => {
        const el = document.getElementById(sectionId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    }
  }

  function handleProtectedNav(e, path) {
    if (!isAuthenticated) {
      e.preventDefault();
      setExpanded(false);
      navigate('/member/login', {
        state: {
          from: path,
          message: 'Please log in to access this section.'
        }
      });
    } else {
      setExpanded(false);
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
          {/* Brand with Centered Logo & Typography */}
          <Navbar.Brand
            as={Link}
            to="/"
            onClick={() => setExpanded(false)}
            className="d-flex align-items-center gap-2 gap-sm-3 text-decoration-none py-0 m-0"
            style={{ minHeight: 46 }}
          >
            <div
              className="rounded-circle overflow-hidden flex-shrink-0 shadow-sm"
              style={{
                width: 44,
                height: 44,
                border: '1.5px solid rgba(197, 155, 39, 0.75)',
                background: '#07090e'
              }}
            >
              <img
                src="/logo.png"
                alt="Jayeandra Alumni Logo"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
            <div className="d-flex flex-column justify-content-center overflow-hidden">
              <div
                className="text-truncate"
                style={{
                  fontFamily: 'Cinzel, Georgia, serif',
                  fontWeight: 700,
                  fontSize: 'clamp(0.92rem, 3.8vw, 1.18rem)',
                  letterSpacing: '0.02em',
                  lineHeight: 1.15,
                  color: '#ffffff'
                }}
              >
                JAYEANDRA ASSOCIATION
              </div>
              <div
                className="text-truncate"
                style={{
                  fontSize: 'clamp(0.64rem, 2.3vw, 0.72rem)',
                  fontWeight: 500,
                  color: '#dfb74c',
                  letterSpacing: '0.01em',
                  lineHeight: 1.2,
                  marginTop: 2,
                  maxWidth: 'calc(100vw - 120px)'
                }}
              >
                Sri Jayeandra Saraswathy Vidyaalayaa <span className="opacity-50 mx-1 d-none d-xl-inline">•</span> <span className="d-none d-xl-inline">Villupuram</span>
              </div>
            </div>
          </Navbar.Brand>

          <Navbar.Toggle
            aria-controls="public-nav"
            onClick={() => setExpanded(prev => !prev)}
            aria-label="Toggle navigation"
            className="ms-2"
          />

          <Navbar.Collapse id="public-nav">
            <Nav className="ms-auto align-items-lg-center gap-1 pt-3 pt-lg-0">
              <Nav.Link
                as={NavLink}
                to="/"
                end
                onClick={() => setExpanded(false)}
                className={({ isActive }) => `${isActive ? 'active' : ''}`}
              >
                Home
              </Nav.Link>

              <Nav.Link
                href="/#about"
                onClick={(e) => handleSectionNav(e, 'about')}
              >
                About
              </Nav.Link>

              <Nav.Link
                as={NavLink}
                to="/members"
                onClick={(e) => handleProtectedNav(e, '/members')}
                className={({ isActive }) => `${isActive ? 'active' : ''}`}
              >
                {!isAuthenticated && <FaLock className="opacity-60" size={11} style={{ color: '#dfb74c' }} />}
                Members
              </Nav.Link>

              <Nav.Link
                as={NavLink}
                to="/payment-status"
                onClick={(e) => handleProtectedNav(e, '/payment-status')}
                className={({ isActive }) => `${isActive ? 'active' : ''}`}
              >
                {!isAuthenticated && <FaLock className="opacity-60" size={11} style={{ color: '#dfb74c' }} />}
                Payments
              </Nav.Link>

              <Nav.Link
                href="/#contact"
                onClick={(e) => handleSectionNav(e, 'contact')}
              >
                Contact
              </Nav.Link>

              {/* Authenticated State */}
              {isAuthenticated ? (
                <>
                  {/* Desktop Dropdown: Shown on lg and larger screens */}
                  <NavDropdown
                    title={
                      <span className="d-inline-flex align-items-center gap-2 fw-semibold" style={{ color: isAdmin ? '#fbbf24' : '#dfb74c' }}>
                        {photoURL ? (
                          <img
                            src={photoURL}
                            alt="Profile"
                            className="rounded-circle shadow-sm"
                            style={{
                              width: 24,
                              height: 24,
                              objectFit: 'cover',
                              border: isAdmin ? '1.5px solid #f59e0b' : '1.5px solid #dfb74c'
                            }}
                          />
                        ) : isAdmin ? (
                          <FaShieldAlt style={{ color: '#f59e0b' }} />
                        ) : (
                          <FaUserGraduate />
                        )}
                        <span>{firstName}</span>
                        <span
                          className="badge px-1 py-0 ms-1"
                          style={{
                            background: isAdmin ? 'rgba(245, 158, 11, 0.25)' : 'rgba(56, 189, 248, 0.25)',
                            color: isAdmin ? '#fbbf24' : '#38bdf8',
                            fontSize: '0.65rem'
                          }}
                        >
                          {isAdmin ? 'ADMIN' : 'MEMBER'}
                        </span>
                      </span>
                    }
                    id="member-nav-dropdown"
                    align="end"
                    className="user-nav-dropdown d-none d-lg-block ms-lg-2"
                  >
                    {isAdmin ? (
                      <>
                        <NavDropdown.Item as={Link} to="/admin/dashboard" onClick={() => setExpanded(false)} className="text-warning fw-semibold">
                          <FaShieldAlt className="me-2 text-warning" /> Admin Dashboard
                        </NavDropdown.Item>
                        <NavDropdown.Item as={Link} to="/members" onClick={() => setExpanded(false)}>
                          <FaUsers className="me-2 text-info" /> Member Directory
                        </NavDropdown.Item>
                        <NavDropdown.Item as={Link} to="/payment-status" onClick={() => setExpanded(false)}>
                          <FaCreditCard className="me-2 text-success" /> Payment Status
                        </NavDropdown.Item>
                        <NavDropdown.Divider />
                        <NavDropdown.Item onClick={() => handlePromptSwitch('member')} className="text-info">
                          <FaExchangeAlt className="me-2 text-info" /> Switch to Member Account
                        </NavDropdown.Item>
                      </>
                    ) : (
                      <>
                        <NavDropdown.Item as={Link} to="/member/dashboard" onClick={() => setExpanded(false)}>
                          <FaIdCard className="me-2 text-warning" /> Member Dashboard
                        </NavDropdown.Item>
                        <NavDropdown.Item as={Link} to="/members" onClick={() => setExpanded(false)}>
                          <FaUsers className="me-2 text-info" /> Member Directory
                        </NavDropdown.Item>
                        <NavDropdown.Item as={Link} to="/payment-status" onClick={() => setExpanded(false)}>
                          <FaCreditCard className="me-2 text-success" /> Payment Status
                        </NavDropdown.Item>
                      </>
                    )}
                    <NavDropdown.Divider />
                    <NavDropdown.Item onClick={handleLogout} className="text-danger fw-semibold">
                      <FaSignOutAlt className="me-2" /> Sign Out
                    </NavDropdown.Item>
                  </NavDropdown>

                  {/* Mobile Account Card: Built inside drawer */}
                  <div
                    className="d-lg-none mt-3 p-3 rounded-3"
                    style={{
                      background: '#0d1322',
                      border: isAdmin ? '1px solid rgba(245, 158, 11, 0.45)' : '1px solid rgba(197, 155, 39, 0.35)',
                      boxShadow: '0 8px 24px rgba(0,0,0,0.5)'
                    }}
                  >
                    {/* Account Header */}
                    <div className="d-flex align-items-center gap-3 pb-2 mb-2 border-bottom border-secondary border-opacity-25">
                      {photoURL ? (
                        <img
                          src={photoURL}
                          alt="Profile"
                          className="rounded-circle shadow-sm flex-shrink-0"
                          style={{
                            width: 44,
                            height: 44,
                            objectFit: 'cover',
                            border: isAdmin ? '2px solid #f59e0b' : '2px solid #dfb74c'
                          }}
                        />
                      ) : (
                        <div
                          className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                          style={{
                            width: 44,
                            height: 44,
                            background: isAdmin ? 'rgba(245, 158, 11, 0.2)' : 'rgba(223, 183, 76, 0.2)',
                            border: isAdmin ? '1.5px solid #f59e0b' : '1.5px solid #dfb74c',
                            color: isAdmin ? '#f59e0b' : '#dfb74c'
                          }}
                        >
                          {isAdmin ? <FaShieldAlt size={20} /> : <FaUserGraduate size={20} />}
                        </div>
                      )}
                      <div className="overflow-hidden">
                        <div className="fw-bold text-white text-truncate" style={{ fontSize: '0.96rem' }}>
                          {fullName}
                        </div>
                        <div className="d-flex align-items-center gap-1 mt-1">
                          <span
                            className="badge rounded-pill px-2 py-0"
                            style={{
                              background: isAdmin ? 'rgba(245, 158, 11, 0.2)' : 'rgba(56, 189, 248, 0.2)',
                              color: isAdmin ? '#fbbf24' : '#38bdf8',
                              border: isAdmin ? '1px solid rgba(245, 158, 11, 0.4)' : '1px solid rgba(56, 189, 248, 0.4)',
                              fontSize: '0.68rem',
                              letterSpacing: '0.04em'
                            }}
                          >
                            {isAdmin ? 'ASSOCIATION ADMIN' : 'ALUMNI MEMBER'}
                          </span>
                          {memberId && (
                            <span className="text-muted" style={{ fontSize: '0.72rem' }}>
                              • {memberId}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Account Mobile Nav Links */}
                    <div className="d-flex flex-column gap-1">
                      {isAdmin ? (
                        <>
                          <Link
                            to="/admin/dashboard"
                            onClick={() => setExpanded(false)}
                            className="text-decoration-none px-2 py-2 rounded-2 d-flex align-items-center gap-2 text-warning fw-semibold"
                            style={{ fontSize: '0.88rem' }}
                          >
                            <FaShieldAlt className="text-warning" /> Admin Dashboard
                          </Link>
                          <Link
                            to="/members"
                            onClick={() => setExpanded(false)}
                            className="text-decoration-none px-2 py-2 rounded-2 d-flex align-items-center gap-2"
                            style={{ color: '#f1f5f9', fontSize: '0.88rem' }}
                          >
                            <FaUsers className="text-info" /> Member Directory
                          </Link>
                          <Link
                            to="/payment-status"
                            onClick={() => setExpanded(false)}
                            className="text-decoration-none px-2 py-2 rounded-2 d-flex align-items-center gap-2"
                            style={{ color: '#f1f5f9', fontSize: '0.88rem' }}
                          >
                            <FaCreditCard className="text-success" /> Payment Status
                          </Link>
                          <Button
                            variant="outline-info"
                            size="sm"
                            onClick={() => handlePromptSwitch('member')}
                            className="w-100 py-2 d-flex align-items-center justify-content-center gap-2 rounded-3 mt-1"
                            style={{ fontSize: '0.84rem' }}
                          >
                            <FaExchangeAlt /> Switch to Member Account
                          </Button>
                        </>
                      ) : (
                        <>
                          <Link
                            to="/member/dashboard"
                            onClick={() => setExpanded(false)}
                            className="text-decoration-none px-2 py-2 rounded-2 d-flex align-items-center gap-2"
                            style={{ color: '#f1f5f9', fontSize: '0.88rem' }}
                          >
                            <FaIdCard className="text-warning" /> Member Dashboard
                          </Link>
                          <Link
                            to="/members"
                            onClick={() => setExpanded(false)}
                            className="text-decoration-none px-2 py-2 rounded-2 d-flex align-items-center gap-2"
                            style={{ color: '#f1f5f9', fontSize: '0.88rem' }}
                          >
                            <FaUsers className="text-info" /> Member Directory
                          </Link>
                          <Link
                            to="/payment-status"
                            onClick={() => setExpanded(false)}
                            className="text-decoration-none px-2 py-2 rounded-2 d-flex align-items-center gap-2"
                            style={{ color: '#f1f5f9', fontSize: '0.88rem' }}
                          >
                            <FaCreditCard className="text-success" /> Payment Status
                          </Link>
                        </>
                      )}

                      <Button
                        variant="outline-danger"
                        size="sm"
                        onClick={handleLogout}
                        className="w-100 py-2 d-flex align-items-center justify-content-center gap-2 fw-semibold rounded-3 mt-2"
                        style={{ minHeight: 40 }}
                      >
                        <FaSignOutAlt /> Sign Out
                      </Button>
                    </div>
                  </div>
                </>
              ) : (
                /* Unauthenticated Auth Buttons - Consistent Height & Touch Targets */
                <div className="d-flex flex-column flex-lg-row align-items-stretch align-items-lg-center gap-2 ms-lg-2 mt-3 mt-lg-0 flex-shrink-0">
                  <Button
                    as={Link}
                    to="/member/register"
                    onClick={() => setExpanded(false)}
                    className="btn-academic-outline text-nowrap d-lg-none"
                    style={{ minHeight: 44 }}
                  >
                    Register as Member
                  </Button>
                  <Button
                    as={Link}
                    to="/member/login"
                    onClick={() => setExpanded(false)}
                    className="btn-academic-gold text-nowrap"
                    style={{ minHeight: 44 }}
                  >
                    <FaUserGraduate size={13} className="me-1" /> Member Login
                  </Button>
                  <Button
                    as={Link}
                    to="/admin/login"
                    onClick={() => setExpanded(false)}
                    className="btn-academic-outline text-nowrap"
                    style={{ minHeight: 44 }}
                  >
                    Admin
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
        contentClassName="dark-card text-white border"
        style={{ borderColor: '#1f293d' }}
      >
        <Modal.Header closeButton closeVariant="white" style={{ borderColor: '#1f293d', background: '#0b101c' }}>
          <Modal.Title className="fw-bold fs-5 text-white d-flex align-items-center gap-2">
            <FaExchangeAlt style={{ color: '#dfb74c' }} /> Confirm Account Switch
          </Modal.Title>
        </Modal.Header>
        <Modal.Body style={{ background: '#111827' }} className="p-4">
          <div className="d-flex align-items-start gap-3">
            <div
              className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
              style={{ width: 48, height: 48, background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}
            >
              <FaExclamationTriangle size={22} />
            </div>
            <div>
              <p className="mb-2 text-white fw-semibold">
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
        <Modal.Footer style={{ borderColor: '#1f293d', background: '#0b101c' }}>
          <Button variant="outline-secondary" size="sm" onClick={() => setShowSwitchModal(false)}>
            Cancel
          </Button>
          <Button
            className="hero-btn-primary"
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
