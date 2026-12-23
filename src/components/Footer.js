import React from 'react';
import { Container, Row, Col } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import { FaPhoneAlt, FaEnvelope, FaMapMarkerAlt, FaGlobe } from 'react-icons/fa';
import { useAuth } from '../contexts/AuthContext';

export default function Footer() {
  const year = new Date().getFullYear();
  const { isAuthenticated, isAdmin } = useAuth();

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
                  border: '1.5px solid rgba(195, 161, 92, 0.7)',
                  background: 'var(--brand-navy-deep)'
                }}
              >
                <img src="/logo.png" alt="Jayeandra Alumni Logo" width={48} height={48} decoding="async" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </div>
              <div>
                <div className="display-heading mb-0 fw-bold text-white" style={{ fontSize: '1.15rem' }}>
                  Jayeandra Alumni Association
                </div>
                <small className="tamil-text d-block" style={{ color: 'var(--brand-gold)', fontWeight: 500, fontSize: '0.8rem' }}>
                  Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School • ஸ்ரீ ஜெயேந்திர சரஸ்வதி வித்யாலயா
                </small>
              </div>
            </div>
            <p style={{ color: '#E2DFD6', fontSize: '0.89rem', lineHeight: 1.7 }}>
              Connecting alumni across generations at Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School, Villupuram.
              Fostering fellowship, empowering students, and strengthening our alumni community.
            </p>
            <a
              href="https://sjsv.in"
              target="_blank"
              rel="noreferrer"
              className="d-inline-flex align-items-center gap-2 text-decoration-none fw-semibold"
              style={{ fontSize: '0.89rem', color: 'var(--brand-gold)' }}
            >
              <FaGlobe aria-hidden="true" /> Official School Portal: sjsv.in
            </a>
          </Col>

          {/* ── Quick Links ── */}
          <Col xs={6} md={2}>
            <h5>Quick Links</h5>
            <ul className="list-unstyled mb-0">
              <li className="mb-2"><Link to="/">Home</Link></li>
              <li className="mb-2"><Link to="/members">Alumni Directory</Link></li>
              <li className="mb-2"><Link to="/events">Events &amp; Memories</Link></li>
              <li className="mb-2"><Link to="/#about">About</Link></li>
              <li className="mb-2"><Link to="/#contact">Contact</Link></li>
            </ul>
          </Col>

          {/* ── Portals ── */}
          <Col xs={6} md={2}>
            <h5>{isAuthenticated ? 'Member Area' : 'Portals'}</h5>
            <ul className="list-unstyled mb-0">
              {isAuthenticated ? (
                <>
                  <li className="mb-2">
                    <Link to={isAdmin ? '/admin/dashboard' : '/member/dashboard'}>
                      {isAdmin ? 'Admin Dashboard' : 'Member Dashboard'}
                    </Link>
                  </li>
                  <li className="mb-2"><Link to="/members">Alumni Directory</Link></li>
                  <li className="mb-2"><Link to="/payment-status">Contributions</Link></li>
                </>
              ) : (
                <>
                  <li className="mb-2"><Link to="/member/login">Member Login</Link></li>
                  <li className="mb-2"><Link to="/member/register">Join Association</Link></li>
                  <li className="mb-2"><Link to="/admin/login">Admin Sign In</Link></li>
                </>
              )}
            </ul>
          </Col>

          {/* ── Contact ── */}
          <Col xs={12} md={4}>
            <h5>Contact Us</h5>
            <div style={{ color: '#E2DFD6', fontSize: '0.89rem', lineHeight: 1.8 }}>
              <div className="d-flex align-items-start gap-2 mb-2">
                <FaMapMarkerAlt className="mt-1 flex-shrink-0" style={{ color: 'var(--brand-gold)' }} aria-hidden="true" />
                <span>
                  Sri Jayeandra Saraswathy Road, Jayeandrapuri, Villupuram — 605 601
                </span>
              </div>
              <div className="d-flex align-items-center gap-2 mb-2">
                <FaPhoneAlt style={{ color: 'var(--brand-gold)' }} aria-hidden="true" />
                <a href="tel:+919944759759" style={{ color: '#F5F3ED', textDecoration: 'none' }}>
                  +91 99447 59759
                </a>
              </div>
              <div className="d-flex align-items-center gap-2">
                <FaEnvelope style={{ color: 'var(--brand-gold)' }} aria-hidden="true" />
                <a href="mailto:office@sjsv.in" style={{ color: '#F5F3ED', textDecoration: 'none' }}>
                  office@sjsv.in
                </a>
              </div>
            </div>
          </Col>
        </Row>

        <div className="footer-bottom">
          <p className="mb-0" style={{ color: '#CBD5E1' }}>
            &copy; {year} Jayeandra Alumni Association — Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School, Villupuram.
            <span className="d-block d-sm-inline"> | Built with pride for our alumni fraternity.</span>
          </p>
        </div>
      </Container>
    </footer>
  );
}
