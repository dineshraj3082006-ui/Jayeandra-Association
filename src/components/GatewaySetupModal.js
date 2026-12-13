import React, { useState, useEffect } from 'react';
import { Modal, Button, Badge } from 'react-bootstrap';
import { FaBolt, FaCopy, FaCheck, FaShieldAlt, FaDatabase, FaServer } from 'react-icons/fa';
import { getGatewayConfig, checkBackendHealth } from '../services/upiGatewayService';

export default function GatewaySetupModal({ show, onHide }) {
  const config = getGatewayConfig();
  const [copied, setCopied] = useState('');
  const [health, setHealth] = useState(null);

  useEffect(() => {
    if (show) {
      checkBackendHealth().then(setHealth);
    }
  }, [show]);

  const webhookEndpoint = `${config.displayOrigin}/api/razorpay/webhook`;
  const backendCmd = 'npm run dev';

  function handleCopy(id, text) {
    navigator.clipboard.writeText(text);
    setCopied(id);
    setTimeout(() => setCopied(''), 2000);
  }

  return (
    <Modal show={show} onHide={onHide} centered size="lg">
      <Modal.Header closeButton closeVariant="white">
        <Modal.Title className="fw-bold fs-5 text-white d-flex align-items-center gap-2">
          <FaBolt style={{ color: 'var(--brand-gold)' }} /> Razorpay Payment Gateway Status &amp; Webhook Setup
        </Modal.Title>
      </Modal.Header>

      <Modal.Body className="p-4">
        <div className="ui-surface-subcard p-3 rounded-3 mb-4 d-flex justify-content-between align-items-center flex-wrap gap-2">
          <div>
            <div className="small" style={{ color: 'var(--text-muted)' }}>Active Payment Gateway Channel</div>
            <div className="fw-bold" style={{ color: 'var(--brand-navy)' }}>
              {config.isTestKey
                ? 'Razorpay Standard Checkout (Test Mode • Official Node SDK)'
                : config.isLiveKey
                  ? 'Razorpay Live Mode'
                  : 'Sandbox Preview'}
            </div>
            <div className="small mt-1" style={{ color: 'var(--text-muted)' }}>
              Backend Server (<code>{config.displayOrigin}/api</code>):{' '}
              {health?.reachable ? (
                <span className="fw-semibold" style={{ color: 'var(--brand-forest)' }}>Connected ({health.mode?.toUpperCase()})</span>
              ) : (
                <span className="fw-semibold" style={{ color: 'var(--brand-maroon)' }}>Offline — Run &quot;npm run dev&quot; locally or check /api deployment</span>
              )}
            </div>
          </div>
          <Badge bg={health?.reachable ? 'success' : 'warning'} text={health?.reachable ? 'white' : 'dark'}>
            {health?.reachable ? 'BACKEND READY' : 'START SERVER'}
          </Badge>
        </div>

        <div className="d-flex flex-column gap-3 small">
          <div className="ui-surface-subcard p-3 rounded-3">
            <div className="fw-bold mb-2 d-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
              <FaServer style={{ color: 'var(--brand-maroon)' }} /> 1. Local Razorpay Backend Server
            </div>
            <p className="mb-2" style={{ color: 'var(--text-muted)' }}>
              Credentials (<code>RAZORPAY_KEY_ID</code> &amp; <code>RAZORPAY_KEY_SECRET</code>) are stored strictly in <code>server/.env</code>. Start the backend alongside React:
            </p>
            <div
              className="d-flex align-items-center justify-content-between gap-2 p-2 rounded"
              style={{ background: '#F3F1EC', border: '1px solid var(--border-subtle)' }}
            >
              <code style={{ color: 'var(--brand-navy)', fontWeight: 600 }}>{backendCmd}</code>
              <Button variant="outline-secondary" size="sm" onClick={() => handleCopy('srv', backendCmd)}>
                {copied === 'srv' ? <FaCheck style={{ color: 'var(--brand-forest)' }} /> : <FaCopy />}
              </Button>
            </div>
          </div>

          <div className="ui-surface-subcard p-3 rounded-3">
            <div className="fw-bold mb-1 d-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
              <FaDatabase style={{ color: 'var(--brand-maroon)' }} /> 2. Optional SQL Columns &amp; Transaction Table
            </div>
            <p className="mb-0" style={{ color: 'var(--text-muted)' }}>
              Run <code>supabase/sql/add_upi_gateway_payments.sql</code> in Supabase SQL Editor to persist <code>weeks</code>, <code>razorpay_order_id</code>, <code>razorpay_payment_id</code>, and itemized <code>payment_transactions</code> rows.
            </p>
          </div>

          <div className="ui-surface-subcard p-3 rounded-3">
            <div className="fw-bold mb-1 d-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
              <FaShieldAlt style={{ color: 'var(--brand-maroon)' }} /> 3. Post-Deployment Webhook Configuration
            </div>
            <p className="mb-2" style={{ color: 'var(--text-muted)' }}>
              After deploying <code>server/</code>, set <code>RAZORPAY_WEBHOOK_SECRET</code> in server environment variables and subscribe to <code>payment.captured</code>, <code>payment.failed</code>, and <code>order.paid</code>:
            </p>
            <div
              className="d-flex align-items-center justify-content-between gap-2 p-2 rounded"
              style={{ background: '#F3F1EC', border: '1px solid var(--border-subtle)' }}
            >
              <code className="text-break" style={{ color: 'var(--brand-forest)', fontWeight: 600 }}>{webhookEndpoint}</code>
              <Button variant="outline-secondary" size="sm" onClick={() => handleCopy('wh', webhookEndpoint)}>
                {copied === 'wh' ? <FaCheck style={{ color: 'var(--brand-forest)' }} /> : <FaCopy />}
              </Button>
            </div>
          </div>
        </div>
      </Modal.Body>

      <Modal.Footer>
        <Button className="btn-academic-gold btn-sm px-4" onClick={onHide}>
          Close
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
