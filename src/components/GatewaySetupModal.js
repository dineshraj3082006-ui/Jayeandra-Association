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
    <Modal
      show={show}
      onHide={onHide}
      centered
      size="lg"
      contentClassName="dark-card text-white border"
      style={{ borderColor: '#1f293d' }}
    >
      <Modal.Header closeButton closeVariant="white" style={{ borderColor: '#1f293d', background: '#0b101c' }}>
        <Modal.Title className="fw-bold fs-5 text-white d-flex align-items-center gap-2">
          <FaBolt style={{ color: '#dfb74c' }} /> Razorpay Payment Gateway Status &amp; Webhook Setup
        </Modal.Title>
      </Modal.Header>

      <Modal.Body style={{ background: '#0d121c' }} className="p-4">
        <div
          className="p-3 rounded-3 mb-4 d-flex justify-content-between align-items-center flex-wrap gap-2"
          style={{ background: '#080b12', border: '1px solid #1e293b' }}
        >
          <div>
            <div className="small text-muted">Active Payment Gateway Channel</div>
            <div className="fw-bold text-white">
              {config.isTestKey
                ? 'Razorpay Standard Checkout (Test Mode • Official Node SDK)'
                : config.isLiveKey
                  ? 'Razorpay Live Mode'
                  : 'Sandbox Preview'}
            </div>
            <div className="small text-muted mt-1">
              Backend Server (<code>{config.displayOrigin}/api</code>):{' '}
              {health?.reachable ? (
                <span className="text-success fw-semibold">Connected ({health.mode?.toUpperCase()})</span>
              ) : (
                <span className="text-warning fw-semibold">Offline — Run &quot;npm run dev&quot; locally or check /api deployment</span>
              )}
            </div>
          </div>
          <Badge bg={health?.reachable ? 'success' : 'warning'} text={health?.reachable ? 'white' : 'dark'}>
            {health?.reachable ? 'BACKEND READY' : 'START SERVER'}
          </Badge>
        </div>

        <div className="d-flex flex-column gap-3 small">
          <div className="p-3 rounded-3" style={{ background: '#080b12', border: '1px solid #1e293b' }}>
            <div className="fw-bold text-warning mb-2 d-flex align-items-center gap-2">
              <FaServer /> 1. Local Razorpay Backend Server
            </div>
            <p className="text-muted mb-2">
              Credentials (<code>RAZORPAY_KEY_ID</code> &amp; <code>RAZORPAY_KEY_SECRET</code>) are stored strictly in <code>server/.env</code>. Start the backend alongside React:
            </p>
            <div className="d-flex align-items-center justify-content-between gap-2 p-2 rounded" style={{ background: '#05070b' }}>
              <code className="text-info">{backendCmd}</code>
              <Button variant="outline-light" size="sm" onClick={() => handleCopy('srv', backendCmd)}>
                {copied === 'srv' ? <FaCheck className="text-success" /> : <FaCopy />}
              </Button>
            </div>
          </div>

          <div className="p-3 rounded-3" style={{ background: '#080b12', border: '1px solid #1e293b' }}>
            <div className="fw-bold text-warning mb-1 d-flex align-items-center gap-2">
              <FaDatabase /> 2. Optional SQL Columns &amp; Transaction Table
            </div>
            <p className="text-muted mb-0">
              Run <code>supabase/sql/add_upi_gateway_payments.sql</code> in Supabase SQL Editor to persist <code>weeks</code>, <code>razorpay_order_id</code>, <code>razorpay_payment_id</code>, and itemized <code>payment_transactions</code> rows.
            </p>
          </div>

          <div className="p-3 rounded-3" style={{ background: '#080b12', border: '1px solid #1e293b' }}>
            <div className="fw-bold text-warning mb-1 d-flex align-items-center gap-2">
              <FaShieldAlt /> 3. Post-Deployment Webhook Configuration
            </div>
            <p className="text-muted mb-2">
              After deploying <code>server/</code>, set <code>RAZORPAY_WEBHOOK_SECRET</code> in server environment variables and subscribe to <code>payment.captured</code>, <code>payment.failed</code>, and <code>order.paid</code>:
            </p>
            <div className="d-flex align-items-center justify-content-between gap-2 p-2 rounded" style={{ background: '#05070b' }}>
              <code className="text-success text-break">{webhookEndpoint}</code>
              <Button variant="outline-light" size="sm" onClick={() => handleCopy('wh', webhookEndpoint)}>
                {copied === 'wh' ? <FaCheck className="text-success" /> : <FaCopy />}
              </Button>
            </div>
          </div>
        </div>
      </Modal.Body>

      <Modal.Footer style={{ borderColor: '#1f293d', background: '#0b101c' }}>
        <Button className="hero-btn-primary btn-sm px-4" onClick={onHide}>
          Close
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
