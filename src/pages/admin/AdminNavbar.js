import React, { useState } from 'react';
import { Navbar, Nav, Container, Button } from 'react-bootstrap';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  FaTachometerAlt, FaUsers, FaMoneyBillWave,
  FaChartBar, FaSignOutAlt, FaGlobe
} from 'react-icons/fa';

export default function AdminNavbar() {
  const [expanded, setExpanded] = useState(false);
  const { logout, currentUser } = useAuth();
  const navigate = useNavigate();

  async function handleLogout() {
    setExpanded(false);
    navigate('/admin/login', { replace: true });
    try {
      await logout();
    } catch (err) {
      console.warn('Admin logout error:', err);
    }
  }

  return (
    <Navbar
      expand="lg"
      variant="dark"
      className="public-navbar"
      expanded={expanded}
      onToggle={setExpanded}
      sticky="top"
    >
      <Container fluid="xl" className="d-flex align-items-center justify-content-between">
        {/* Brand with Centered Logo & Typography */}
        <Navbar.Brand 
          as={Link} 
          to="/admin/dashboard" 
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
              style={{ 
                fontFamily: 'Cinzel, Georgia, serif',
                fontWeight: 700, 
                fontSize: 'clamp(0.95rem, 3.5vw, 1.18rem)', 
                letterSpacing: '0.02em', 
                lineHeight: 1.15, 
                color: '#ffffff' 
              }}
            >
              Jayeandra Admin
            </div>
            <div 
              className="text-truncate"
              style={{ 
                fontSize: 'clamp(0.64rem, 2.3vw, 0.72rem)', 
                color: '#f59e0b', 
                fontWeight: 600,
                lineHeight: 1.2,
                maxWidth: 'calc(100vw - 120px)',
                marginTop: 2
              }}
            >
              Sri Jayeandra Saraswathy Vidyaalayaa <span className="d-none d-sm-inline">• Villupuram</span>
            </div>
          </div>
        </Navbar.Brand>

        <Navbar.Toggle 
          aria-controls="admin-nav" 
          onClick={() => setExpanded(prev => !prev)} 
          aria-label="Toggle admin navigation"
          className="ms-2"
        />

        <Navbar.Collapse id="admin-nav">
          <Nav className="mx-auto align-items-lg-center gap-1 gap-lg-2 pt-3 pt-lg-0">
            <Nav.Link
              as={NavLink}
              to="/admin/dashboard"
              onClick={() => setExpanded(false)}
              className={({ isActive }) => `px-3 ${isActive ? 'active fw-bold' : ''}`}
            >
              <FaTachometerAlt /> Dashboard
            </Nav.Link>
            <Nav.Link
              as={NavLink}
              to="/admin/members"
              onClick={() => setExpanded(false)}
              className={({ isActive }) => `px-3 ${isActive ? 'active fw-bold' : ''}`}
            >
              <FaUsers /> Members
            </Nav.Link>
            <Nav.Link
              as={NavLink}
              to="/admin/payments"
              onClick={() => setExpanded(false)}
              className={({ isActive }) => `px-3 ${isActive ? 'active fw-bold' : ''}`}
            >
              <FaMoneyBillWave /> Payments
            </Nav.Link>
            <Nav.Link
              as={NavLink}
              to="/admin/reports"
              onClick={() => setExpanded(false)}
              className={({ isActive }) => `px-3 ${isActive ? 'active fw-bold' : ''}`}
            >
              <FaChartBar /> Reports
            </Nav.Link>
          </Nav>

          {/* Right actions: View Site & Admin Profile / Logout */}
          <div className="d-flex flex-column flex-sm-row align-items-stretch align-items-sm-center gap-2 ms-lg-3 mt-3 mt-lg-0">
            <Link
              to="/"
              onClick={() => setExpanded(false)}
              className="btn btn-outline-light d-flex align-items-center justify-content-center gap-2"
              title="View Public Site"
              style={{ height: 40, padding: '0 16px', borderRadius: 10, fontSize: '0.88rem' }}
            >
              <FaGlobe className="text-warning" /> Public Site
            </Link>

            <div 
              className="d-flex align-items-center justify-content-center gap-2 px-3" 
              style={{ 
                height: 40,
                borderRadius: 10,
                background: 'rgba(197, 155, 39, 0.12)', 
                border: '1px solid rgba(197, 155, 39, 0.35)' 
              }}
            >
              <span className="badge rounded-pill bg-warning text-dark px-2 py-1" style={{ fontSize: '0.68rem', letterSpacing: '0.04em' }}>
                ADMIN
              </span>
              <span className="text-truncate" style={{ fontSize: '0.82rem', fontWeight: 600, color: '#f3f4f6', maxWidth: 'calc(100vw - 220px)' }}>
                {currentUser?.email || 'Admin'}
              </span>
            </div>

            <Button
              variant="outline-danger"
              className="d-flex align-items-center justify-content-center gap-2"
              onClick={handleLogout}
              style={{ height: 40, padding: '0 16px', borderRadius: 10, fontSize: '0.88rem' }}
            >
              <FaSignOutAlt /> Logout
            </Button>
          </div>
        </Navbar.Collapse>
      </Container>
    </Navbar>
  );
}
