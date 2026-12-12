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
          <div className="dark-card p-4 h-100">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="academic-title text-white mb-0 d-inline-flex align-items-center gap-2">
                <FaGlobe className="text-warning" /> Public Portal Endpoints
              </h5>
              <Badge bg="success">Live</Badge>
            </div>
            <p className="text-muted small mb-3">
              Inspect public association pages directly while preserving active session security.
            </p>
            <div className="d-flex flex-column gap-2">
              <Button as={Link} to="/" variant="outline-light" size="sm" className="d-flex justify-content-between align-items-center px-3 py-2">
                <span>Public Home Page (About, Activities, Contact)</span>
                <FaExternalLinkAlt size={12} />
              </Button>
              <Button as={Link} to="/members" variant="outline-light" size="sm" className="d-flex justify-content-between align-items-center px-3 py-2">
                <span><FaUsers className="me-2 text-info" />Alumni Directory</span>
                <FaExternalLinkAlt size={12} />
              </Button>
              <Button as={Link} to="/payment-status" variant="outline-light" size="sm" className="d-flex justify-content-between align-items-center px-3 py-2">
                <span><FaCalendarCheck className="me-2 text-success" />Monthly Payment Status Ledger</span>
                <FaExternalLinkAlt size={12} />
              </Button>
            </div>
          </div>
        </Col>

        <Col lg={6}>
          <div className="dark-card p-4 h-100">
            <div className="d-flex align-items-center justify-content-between mb-3">
              <h5 className="academic-title text-white mb-0 d-inline-flex align-items-center gap-2">
                <FaBolt className="text-warning" /> Razorpay Gateway Status
              </h5>
              <Badge bg={health?.reachable ? 'success' : 'warning'} text={health?.reachable ? 'white' : 'dark'}>
                {health?.reachable ? `${(health.mode || 'test').toUpperCase()} READY` : 'BACKEND OFFLINE'}
              </Badge>
            </div>
            <div className="small text-muted mb-3">
              <div>Backend API: <code className="text-info">{config.displayOrigin}/api</code></div>
              <div>Key Mode: <strong className="text-white">{config.isTestKey ? 'Test Mode (rzp_test_...)' : config.isLiveKey ? 'Live Mode' : 'Not Configured'}</strong></div>
              <div>Webhook Secret: <strong className="text-white">{health?.webhookConfigured ? 'Configured' : 'Pending Deployment'}</strong></div>
            </div>
            <Button variant="outline-warning" size="sm" onClick={() => setShowGatewayModal(true)}>
              Open Razorpay &amp; Webhook Diagnostics
            </Button>
          </div>
        </Col>

        <Col lg={6}>
          <div className="dark-card p-4 h-100">
            <h5 className="academic-title text-white mb-3 d-inline-flex align-items-center gap-2">
              <FaCheckCircle className="text-success" /> Weekly &amp; Monthly Rules
            </h5>
            <p className="text-muted small mb-3">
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
          <div className="dark-card p-4 h-100">
            <h5 className="academic-title text-white mb-3 d-inline-flex align-items-center gap-2">
              <FaRobot className="text-info" /> Automatic Email Scheduler
            </h5>
            <p className="text-muted small mb-3">
              Weekly open announcements and 2-day pending payment alerts run automatically for unpaid members while skipping full ₹100 paid members.
            </p>
            <Button variant="info" size="sm" className="fw-semibold text-dark" onClick={() => setShowEmailModal(true)}>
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
