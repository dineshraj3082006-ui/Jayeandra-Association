import React from 'react';
import { Container, Row, Col } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { FaPhoneAlt, FaEnvelope, FaMapMarkerAlt, FaGlobe } from 'react-icons/fa';

export default function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <Container>
        <Row className="g-4">

          {/* ── Brand ── */}
          <Col xs={12} md={4}>
            <div className="d-flex align-items-center gap-3 mb-3">
              <div 
                className="rounded-circle overflow-hidden flex-shrink-0"
                style={{
                  width: 48,
                  height: 48,
                  border: '1.5px solid rgba(197, 155, 39, 0.65)',
                  background: '#07090e'
                }}
              >
                <img src="/logo.png" alt="Jayeandra Alumni Logo" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </div>
              <div>
                <h5 className="mb-0 fw-bold text-white" style={{ fontFamily: 'Cinzel, Georgia, serif', letterSpacing: '0.04em', fontSize: '1.15rem' }}>
                  Jayeandra Association
                </h5>
                <small style={{ color: '#dfb74c', fontWeight: 500, fontSize: '0.8rem' }}>Sri Jayeandra Saraswathy Vidyaalayaa</small>
              </div>
            </div>
            <p style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.88rem', lineHeight: 1.75 }}>
              Connecting alumni across generations. Diamond Jubilee Matric. Hr. Sec. School, Villupuram. 
              Fostering fellowship, empowering students, and building our community.
            </p>
            <a
              href="https://sjsv.in"
              target="_blank"
              rel="noreferrer"
              className="d-inline-flex align-items-center gap-2 text-warning text-decoration-none fw-semibold"
              style={{ fontSize: '0.88rem' }}
            >
              <FaGlobe /> Official School Portal: sjsv.in
            </a>
          </Col>

          {/* ── Quick Links ── */}
          <Col xs={6} md={2}>
            <h5>Quick Links</h5>
            <ul className="list-unstyled mb-0">
              <li className="mb-2"><Link to="/">Home</Link></li>
              <li className="mb-2"><Link to="/members">Members</Link></li>
              <li className="mb-2"><Link to="/payment-status">Payment Status</Link></li>
              <li className="mb-2"><Link to="/member/register">Join Association</Link></li>
              <li className="mb-2"><Link to="/member/login">Member Login</Link></li>
            </ul>
          </Col>

          {/* ── Admin ── */}
          <Col xs={6} md={2}>
            <h5>Admin</h5>
            <ul className="list-unstyled mb-0">
              <li className="mb-2"><Link to="/admin/login">Admin Login</Link></li>
              <li className="mb-2"><Link to="/admin/dashboard">Dashboard</Link></li>
              <li className="mb-2"><Link to="/admin/payments">Manage Payments</Link></li>
              <li className="mb-2"><Link to="/admin/members">Manage Members</Link></li>
              <li className="mb-2"><Link to="/admin/reports">Reports</Link></li>
            </ul>
          </Col>

          {/* ── Contact ── */}
          <Col xs={12} md={4}>
            <h5>Contact Us</h5>
            <div style={{ color: 'rgba(255,255,255,0.75)', fontSize: '0.88rem', lineHeight: 1.8 }}>
              <div className="d-flex align-items-start gap-2 mb-2">
                <FaMapMarkerAlt className="mt-1 flex-shrink-0" style={{ color: '#dfb74c' }} />
                <span>
                  Sri Jayeandra Saraswathy Road, Jayeandrapuri, Villupuram — 605 601
                </span>
              </div>
              <div className="d-flex align-items-center gap-2 mb-2">
                <FaPhoneAlt style={{ color: '#dfb74c' }} />
                <a href="tel:+919944759759" style={{ color: 'rgba(255,255,255,0.85)', textDecoration: 'none' }}>
                  +91 99447 59759
                </a>
              </div>
              <div className="d-flex align-items-center gap-2">
                <FaEnvelope style={{ color: '#06b6d4' }} />
                <a href="mailto:office@sjsv.in" style={{ color: 'rgba(255,255,255,0.85)', textDecoration: 'none' }}>
                  office@sjsv.in
                </a>
              </div>
            </div>
          </Col>
        </Row>

        <div className="footer-bottom">
          <p className="mb-0 text-muted">
            &copy; {year} Jayeandra Association — Sri Jayeandra Saraswathy Vidyaalayaa, Villupuram.
            <span className="d-block d-sm-inline"> | Built with pride for our alumni fraternity.</span>
          </p>
        </div>
      </Container>
    </footer>
  );
}
