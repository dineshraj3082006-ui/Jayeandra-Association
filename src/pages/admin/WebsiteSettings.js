import React, { useState, useEffect } from 'react';
import { Row, Col, Button, Badge } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import AdminShell from './AdminShell';
import AdminEventManager from '../../components/AdminEventManager';
import { WEEKLY_AMOUNT, MONTHLY_AMOUNT, WEEKS_LIST } from '../../services/paymentService';
import { checkBackendHealth, getGatewayConfig } from '../../services/upiGatewayService';
import { FaGlobe, FaBolt, FaUsers, FaCalendarCheck, FaExternalLinkAlt, FaCheckCircle } from 'react-icons/fa';

export default function WebsiteSettings({ mode = 'website' }) {
  const [health, setHealth] = useState(null);
  const config = getGatewayConfig();

  useEffect(() => {
    checkBackendHealth().then(setHealth);
  }, []);

  const isWebsiteTab = mode === 'website';

  return (
    <AdminShell
      activeKey={isWebsiteTab ? 'website' : 'settings'}
      headerTitle={isWebsiteTab ? 'Website Management' : 'Portal & Gateway Settings'}
      headerSubtitle={
        isWebsiteTab
          ? 'Manage dashboard event photos and public association portals'
          : 'Contribution rules and Razorpay gateway configuration status'
      }
    >
      {isWebsiteTab && <AdminEventManager />}
      <Row className="g-4">
        <Col lg={4}>
          <div className="surface-card p-4 h-100">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0 d-inline-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
                <FaGlobe style={{ color: 'var(--brand-maroon)' }} /> Public Portals
              </h5>
              <Badge bg="success">Live</Badge>
            </div>
            <p className="small mb-3" style={{ color: 'var(--text-muted)' }}>
              Quick links to inspect the public website and member-facing pages.
            </p>
            <div className="d-flex flex-column gap-2">
              <Button as={Link} to="/" variant="outline-dark" size="sm" className="d-flex justify-content-between align-items-center px-3 py-2">
                <span>Public Home Page</span>
                <FaExternalLinkAlt size={12} />
              </Button>
              <Button as={Link} to="/members" variant="outline-dark" size="sm" className="d-flex justify-content-between align-items-center px-3 py-2">
                <span><FaUsers className="me-2" style={{ color: 'var(--brand-navy)' }} />Alumni Directory</span>
                <FaExternalLinkAlt size={12} />
              </Button>
              <Button as={Link} to="/payment-status" variant="outline-dark" size="sm" className="d-flex justify-content-between align-items-center px-3 py-2">
                <span><FaCalendarCheck className="me-2" style={{ color: 'var(--brand-forest)' }} />Payment Status Ledger</span>
                <FaExternalLinkAlt size={12} />
              </Button>
            </div>
          </div>
        </Col>

        <Col lg={4}>
          <div className="surface-card p-4 h-100">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0 d-inline-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
                <FaBolt style={{ color: 'var(--brand-maroon)' }} /> Razorpay Status
              </h5>
              <Badge bg={health?.reachable ? 'success' : 'warning'} text={health?.reachable ? 'white' : 'dark'}>
                {health?.reachable ? `${(health.mode || 'test').toUpperCase()} READY` : 'STANDBY'}
              </Badge>
            </div>
            <div className="small d-flex flex-column gap-2" style={{ color: 'var(--text-muted)' }}>
              <div>API Origin: <code style={{ color: 'var(--brand-navy)', fontWeight: 600 }}>{config.displayOrigin}/api</code></div>
              <div>Key Mode: <strong style={{ color: 'var(--brand-navy)' }}>{config.isTestKey ? 'Test Mode (rzp_test_...)' : config.isLiveKey ? 'Live Mode' : 'Not Configured'}</strong></div>
              <div>Webhook Secret: <strong style={{ color: 'var(--brand-navy)' }}>{health?.webhookConfigured ? 'Configured' : 'Pending Deployment'}</strong></div>
            </div>
          </div>
        </Col>

        <Col lg={4}>
          <div className="surface-card p-4 h-100">
            <h5 className="fw-bold mb-3 d-inline-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
              <FaCheckCircle style={{ color: 'var(--brand-forest)' }} /> Contribution Rules
            </h5>
            <p className="small mb-3" style={{ color: 'var(--text-muted)' }}>
              Members contribute <strong>₹{MONTHLY_AMOUNT}/month</strong> in full or <strong>₹{WEEKLY_AMOUNT}/week</strong> across 4 billing weeks:
            </p>
            <div className="d-flex flex-wrap gap-2">
              {WEEKS_LIST.map((w) => (
                <span key={w.key} className="badge-paid" style={{ fontSize: '0.78rem' }}>
                  {w.label} • ₹{w.amount}
                </span>
              ))}
            </div>
          </div>
        </Col>
      </Row>
    </AdminShell>
  );
}
