import React, { useState, useEffect } from 'react';
import { Row, Col, Button, Badge } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import AdminShell from './AdminShell';
import GatewaySetupModal from '../../components/GatewaySetupModal';
import EmailReminderModal from '../../components/EmailReminderModal';
import { subscribeToActiveMembers } from '../../services/memberService';
import { subscribeToMonthPayments, WEEKLY_AMOUNT, MONTHLY_AMOUNT, WEEKS_LIST } from '../../services/paymentService';
import { checkBackendHealth, getGatewayConfig } from '../../services/upiGatewayService';
import { FaGlobe, FaBolt, FaRobot, FaUsers, FaCalendarCheck, FaExternalLinkAlt, FaCheckCircle } from 'react-icons/fa';

export default function WebsiteSettings({ mode = 'website' }) {
  const now = new Date();
  const [members, setMembers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [health, setHealth] = useState(null);
  const [showGatewayModal, setShowGatewayModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const config = getGatewayConfig();

  useEffect(() => {
    checkBackendHealth().then(setHealth);
    const u1 = subscribeToActiveMembers(setMembers);
    const u2 = subscribeToMonthPayments(now.getMonth() + 1, now.getFullYear(), setPayments);
    return () => { u1(); u2(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const paymentMap = {};
  payments.forEach((p) => { paymentMap[p.memberId] = p; });

  const isWebsiteTab = mode === 'website';

  return (
    <AdminShell
      activeKey={isWebsiteTab ? 'website' : 'settings'}
      headerTitle={isWebsiteTab ? 'Website Management' : 'Portal & Gateway Settings'}
      headerSubtitle={
        isWebsiteTab
          ? 'Public website portals, alumni directory links, and Razorpay checkout diagnostics'
          : 'Contribution rules, Razorpay Test Mode status, and automatic email reminder settings'
      }
    >
      <Row className="g-4">
        <Col lg={6}>
          <div className="surface-card p-4 h-100">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0 d-inline-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
                <FaGlobe style={{ color: 'var(--brand-maroon)' }} /> Public Portal Endpoints
              </h5>
              <Badge bg="success">Live</Badge>
            </div>
            <p className="small mb-3" style={{ color: 'var(--text-muted)' }}>
              Inspect public association pages directly while preserving active session security.
            </p>
            <div className="d-flex flex-column gap-2">
              <Button as={Link} to="/" variant="outline-dark" size="sm" className="d-flex justify-content-between align-items-center px-3 py-2">
                <span>Public Home Page (About, Activities, Contact)</span>
                <FaExternalLinkAlt size={12} />
              </Button>
              <Button as={Link} to="/members" variant="outline-dark" size="sm" className="d-flex justify-content-between align-items-center px-3 py-2">
                <span><FaUsers className="me-2" style={{ color: 'var(--brand-navy)' }} />Alumni Directory</span>
                <FaExternalLinkAlt size={12} />
              </Button>
              <Button as={Link} to="/payment-status" variant="outline-dark" size="sm" className="d-flex justify-content-between align-items-center px-3 py-2">
                <span><FaCalendarCheck className="me-2" style={{ color: 'var(--brand-forest)' }} />Monthly Payment Status Ledger</span>
                <FaExternalLinkAlt size={12} />
              </Button>
            </div>
          </div>
        </Col>

        <Col lg={6}>
          <div className="surface-card p-4 h-100">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="fw-bold mb-0 d-inline-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
                <FaBolt style={{ color: 'var(--brand-maroon)' }} /> Razorpay Gateway Status
              </h5>
              <Badge bg={health?.reachable ? 'success' : 'warning'} text={health?.reachable ? 'white' : 'dark'}>
                {health?.reachable ? `${(health.mode || 'test').toUpperCase()} READY` : 'BACKEND OFFLINE'}
              </Badge>
            </div>
            <div className="small mb-3" style={{ color: 'var(--text-muted)' }}>
              <div>Backend API: <code style={{ color: 'var(--brand-navy)', fontWeight: 600 }}>{config.displayOrigin}/api</code></div>
              <div>Key Mode: <strong style={{ color: 'var(--brand-navy)' }}>{config.isTestKey ? 'Test Mode (rzp_test_...)' : config.isLiveKey ? 'Live Mode' : 'Not Configured'}</strong></div>
              <div>Webhook Secret: <strong style={{ color: 'var(--brand-navy)' }}>{health?.webhookConfigured ? 'Configured' : 'Pending Deployment'}</strong></div>
            </div>
            <Button className="btn-academic-outline" size="sm" onClick={() => setShowGatewayModal(true)}>
              Open Razorpay &amp; Webhook Diagnostics
            </Button>
          </div>
        </Col>

        <Col lg={6}>
          <div className="surface-card p-4 h-100">
            <h5 className="fw-bold mb-3 d-inline-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
              <FaCheckCircle style={{ color: 'var(--brand-forest)' }} /> Weekly &amp; Monthly Rules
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

        <Col lg={6}>
          <div className="surface-card p-4 h-100">
            <h5 className="fw-bold mb-3 d-inline-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
              <FaRobot style={{ color: 'var(--brand-maroon)' }} /> Automatic Email Scheduler
            </h5>
            <p className="small mb-3" style={{ color: 'var(--text-muted)' }}>
              Weekly open announcements and 2-day pending payment alerts run automatically for unpaid members while skipping full ₹100 paid members.
            </p>
            <Button className="btn-academic-gold" size="sm" onClick={() => setShowEmailModal(true)}>
              Open Auto-Email Scheduler &amp; Logs
            </Button>
          </div>
        </Col>
      </Row>

      <GatewaySetupModal show={showGatewayModal} onHide={() => setShowGatewayModal(false)} />
      <EmailReminderModal
        show={showEmailModal}
        onHide={() => setShowEmailModal(false)}
        members={members}
        paymentMap={paymentMap}
        initialCampaign="auto"
      />
    </AdminShell>
  );
}
