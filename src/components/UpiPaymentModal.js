import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Modal, Button, Row, Col, Form, Spinner, Alert, Badge, InputGroup
} from 'react-bootstrap';
import {
  FaCreditCard, FaCheckCircle, FaTimesCircle, FaShieldAlt,
  FaBan, FaCalendarAlt
} from 'react-icons/fa';
import SlideCommit from './SlideCommit';
import {
  MONTHLY_AMOUNT,
  MAX_VOLUNTARY_AMOUNT,
  findPaymentDoc
} from '../services/paymentService';
import {
  getGatewayConfig,
  checkBackendHealth,
  prepareUpiOrder,
  launchRazorpayUpiCheckout
} from '../services/upiGatewayService';
import { usePwa } from '../contexts/PwaContext';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const QUICK_VOLUNTARY_AMOUNTS = [50, 100, 250, 500, 1000];

const PAYMENT_STATE_META = {
  idle: { label: 'Ready', bg: 'secondary', text: 'white' },
  processing: { label: 'Processing', bg: 'info', text: 'dark' },
  pending: { label: 'Pending Checkout', bg: 'warning', text: 'dark' },
  successful: { label: 'Successful', bg: 'success', text: 'white' },
  failed: { label: 'Failed', bg: 'danger', text: 'white' },
  cancelled: { label: 'Cancelled', bg: 'warning', text: 'dark' },
};

export default function UpiPaymentModal({
  show,
  onHide,
  member,
  initialMonth,
  initialYear,
  onPaymentSuccess,
}) {
  const now = new Date();
  const targetMonth = initialMonth || now.getMonth() + 1;
  const targetYear = initialYear || now.getFullYear();

  const [existingPayment, setExistingPayment] = useState(null);
  const [loadingRecord, setLoadingRecord] = useState(false);

  const [enteredAmount, setEnteredAmount] = useState('');
  const [step, setStep] = useState('select'); // 'select' | 'success'
  const [paymentState, setPaymentState] = useState('idle');
  const [backendStatus, setBackendStatus] = useState(null);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState(null);

  const submitLockRef = useRef(false);
  const doneTimerRef = useRef(null);
  const [compactSlider, setCompactSlider] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 420
  );
  const gatewayConfig = getGatewayConfig();
  const { isOnline } = usePwa();
  const busy = paymentState === 'processing' || paymentState === 'pending';

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setCompactSlider(window.innerWidth <= 420);
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      if (doneTimerRef.current) clearTimeout(doneTimerRef.current);
    };
  }, []);

  const loadTargetPayment = useCallback(async () => {
    if (!member?.memberId) return;
    setLoadingRecord(true);
    try {
      const doc = await findPaymentDoc(member.memberId, targetMonth, targetYear);
      setExistingPayment(doc);
      setEnteredAmount(String(MONTHLY_AMOUNT));
    } catch (err) {
      console.error('Error loading contribution status:', err);
      setEnteredAmount(String(MONTHLY_AMOUNT));
    } finally {
      setLoadingRecord(false);
    }
  }, [member?.memberId, targetMonth, targetYear]);

  useEffect(() => {
    if (show) {
      if (doneTimerRef.current) {
        clearTimeout(doneTimerRef.current);
        doneTimerRef.current = null;
      }
      setStep('select');
      setPaymentState('idle');
      setError('');
      setReceipt(null);
      submitLockRef.current = false;
      loadTargetPayment();
      checkBackendHealth().then(setBackendStatus);
    }
  }, [show, loadTargetPayment]);

  const previouslyPaidAmount = Number(existingPayment?.amount || 0);

  const parsedAmount = Math.round(Number(enteredAmount || 0));
  const isValidAmount = Number.isFinite(parsedAmount) && parsedAmount >= 1 && parsedAmount <= MAX_VOLUNTARY_AMOUNT;
  const monthTotalAfterPay = isValidAmount ? previouslyPaidAmount + parsedAmount : previouslyPaidAmount;

  async function handleProceedToPay() {
    if (submitLockRef.current || busy || !member?.memberId) {
      throw new Error('Payment already in progress.');
    }
    if (!isOnline || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      const offlineErr = new Error('You are currently offline. Online contributions require an active internet connection.');
      setError(offlineErr.message);
      throw offlineErr;
    }
    if (!isValidAmount) {
      const amtErr = new Error(`Please enter a valid voluntary amount between ₹1 and ₹${MAX_VOLUNTARY_AMOUNT.toLocaleString()}.`);
      setError(amtErr.message);
      throw amtErr;
    }

    submitLockRef.current = true;
    setError('');
    setPaymentState('processing');

    try {
      const orderInfo = await prepareUpiOrder({
        member,
        month: targetMonth,
        year: targetYear,
        customAmount: parsedAmount,
      });

      const result = await launchRazorpayUpiCheckout({
        orderInfo,
        member,
        month: targetMonth,
        year: targetYear,
        onStateChange: (nextState) => setPaymentState(nextState),
      });

      setPaymentState('successful');
      setReceipt(result);
      if (onPaymentSuccess) onPaymentSuccess(result);
      doneTimerRef.current = setTimeout(() => {
        setStep('success');
      }, 650);
      return result;
    } catch (err) {
      const nextState = err?.paymentState === 'cancelled' ? 'cancelled' : 'failed';
      setPaymentState(nextState);
      setError(err?.message || 'Unable to complete Razorpay payment.');
      throw err;
    } finally {
      submitLockRef.current = false;
    }
  }

  const stateMeta = PAYMENT_STATE_META[paymentState] || PAYMENT_STATE_META.idle;

  return (
    <Modal
      show={show}
      onHide={busy ? undefined : onHide}
      enforceFocus={false}
      centered
      size="md"
      data-razorpay-active={show ? 'true' : undefined}
    >
      <Modal.Header closeButton={!busy} closeVariant="white">
        <Modal.Title className="fw-bold fs-6 text-white d-flex align-items-center gap-2 flex-wrap">
          <FaCreditCard style={{ color: 'var(--brand-gold)' }} />
          <span>Voluntary Contribution</span>
          <Badge bg={gatewayConfig.isLiveKey ? 'success' : 'light'} text={gatewayConfig.isLiveKey ? 'white' : 'dark'} style={{ fontSize: '0.68rem' }}>
            {gatewayConfig.isLiveKey ? 'Live Mode' : 'Test Mode'}
          </Badge>
          <Badge bg={stateMeta.bg} text={stateMeta.text} style={{ fontSize: '0.68rem' }}>
            {stateMeta.label}
          </Badge>
        </Modal.Title>
      </Modal.Header>

      <Modal.Body className="p-3 p-sm-4">
        {paymentState === 'processing' && step === 'select' && (
          <Alert variant="info" className="py-2 small d-flex align-items-center gap-2">
            <Spinner animation="border" size="sm" />
            <span>Securing order &amp; verifying payment on server…</span>
          </Alert>
        )}

        {error && (
          <Alert
            variant={paymentState === 'cancelled' ? 'warning' : 'danger'}
            className="py-2 small d-flex align-items-center gap-2"
          >
            {paymentState === 'cancelled' ? <FaBan className="flex-shrink-0" /> : <FaTimesCircle className="flex-shrink-0" />}
            <span>{error}</span>
          </Alert>
        )}

        {/* ── STEP 1: VOLUNTARY SELF-INTEREST AMOUNT ── */}
        {step === 'select' && (
          <>
            {/* Member & Selected Month */}
            <div className="ui-surface-subcard p-3 rounded-3 mb-3">
              <div className="d-flex justify-content-between align-items-start gap-2 flex-wrap">
                <div>
                  <div className="fw-bold" style={{ color: 'var(--brand-navy)' }}>{member?.name}</div>
                  <div className="d-flex align-items-center gap-2 flex-wrap mt-1">
                    <code style={{ color: 'var(--brand-maroon)', fontSize: '0.78rem', fontWeight: 600 }}>{member?.memberId}</code>
                    {member?.email && <span style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>{member.email}</span>}
                  </div>
                </div>
                <span
                  className="badge px-2 py-2 d-inline-flex align-items-center gap-1"
                  style={{
                    background: 'rgba(195, 161, 92, 0.16)',
                    border: '1px solid rgba(195, 161, 92, 0.5)',
                    color: 'var(--brand-navy)',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                  }}
                >
                  <FaCalendarAlt size={11} /> {MONTH_NAMES[targetMonth - 1]} {targetYear}
                </span>
              </div>

              <Row className="g-2 mt-3 pt-2 text-center" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                <Col xs={4}>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>Paid This Month</div>
                  <div className="fw-bold tabular-nums" style={{ color: 'var(--brand-forest)' }}>₹{previouslyPaidAmount.toLocaleString()}</div>
                </Col>
                <Col xs={4}>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>Contribution</div>
                  <div className="fw-bold" style={{ color: 'var(--brand-navy)', fontSize: '0.84rem' }}>Self-Interest</div>
                </Col>
                <Col xs={4}>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>Gateway</div>
                  <div className="fw-bold" style={{ color: 'var(--brand-navy)', fontSize: '0.84rem' }}>Razorpay</div>
                </Col>
              </Row>
            </div>

            {loadingRecord ? (
              <div className="text-center py-4">
                <Spinner animation="border" size="sm" style={{ color: 'var(--brand-maroon)' }} />
                <span className="ms-2 small" style={{ color: 'var(--text-muted)' }}>Loading contribution details…</span>
              </div>
            ) : (
              <>
                <Form.Group className="mb-3" controlId="upi-payment-amount">
                  <Form.Label className="small fw-semibold d-flex justify-content-between">
                    <span>Enter Voluntary Amount (₹)</span>
                    <span className="fw-normal" style={{ color: 'var(--text-muted)' }}>Any amount (min ₹1)</span>
                  </Form.Label>
                  <InputGroup size="lg">
                    <InputGroup.Text style={{ fontWeight: 700, color: 'var(--brand-maroon)' }}>₹</InputGroup.Text>
                    <Form.Control
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={MAX_VOLUNTARY_AMOUNT}
                      step={1}
                      disabled={busy}
                      placeholder="Enter any voluntary amount (e.g. 100)"
                      value={enteredAmount}
                      onChange={(e) => {
                        setError('');
                        if (paymentState === 'failed' || paymentState === 'cancelled') setPaymentState('idle');
                        setEnteredAmount(e.target.value);
                      }}
                      className="tabular-nums"
                      style={{ fontSize: '1.25rem', fontWeight: 700 }}
                    />
                  </InputGroup>

                  {/* Quick Amount Tap Chips */}
                  <div className="d-flex flex-wrap gap-2 mt-2">
                    {QUICK_VOLUNTARY_AMOUNTS.map((amt) => {
                      const isSelected = Number(enteredAmount) === amt;
                      return (
                        <button
                          key={amt}
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setError('');
                            if (paymentState === 'failed' || paymentState === 'cancelled') setPaymentState('idle');
                            setEnteredAmount(String(amt));
                          }}
                          className="btn btn-sm px-3 py-1 rounded-pill"
                          style={{
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            background: isSelected ? 'var(--brand-navy)' : '#FAF8F4',
                            color: isSelected ? '#FFFFFF' : 'var(--brand-navy)',
                            border: isSelected ? '1px solid var(--brand-navy)' : '1px solid var(--border-input)',
                          }}
                        >
                          ₹{amt.toLocaleString()}
                        </button>
                      );
                    })}
                  </div>
                </Form.Group>

                {/* Confirmation Preview Box */}
                <div
                  className="ui-surface-subcard p-3 rounded-3 small"
                  style={{ borderColor: 'rgba(195, 161, 92, 0.5)' }}
                >
                  <div className="d-flex justify-content-between mb-1">
                    <span style={{ color: 'var(--text-muted)' }}>Contribution Period</span>
                    <span className="fw-semibold" style={{ color: 'var(--brand-navy)' }}>{MONTH_NAMES[targetMonth - 1]} {targetYear}</span>
                  </div>
                  <div className="d-flex justify-content-between mb-1">
                    <span style={{ color: 'var(--text-muted)' }}>Amount to Send Now</span>
                    <span className="fw-bold tabular-nums" style={{ color: 'var(--brand-maroon)' }}>
                      {isValidAmount ? `₹${parsedAmount.toLocaleString()}` : 'Enter valid amount'}
                    </span>
                  </div>
                  <div className="d-flex justify-content-between mb-2">
                    <span style={{ color: 'var(--text-muted)' }}>Month Total After Payment</span>
                    <span
                      className="fw-semibold tabular-nums"
                      style={{ color: 'var(--brand-forest)' }}
                    >
                      ₹{monthTotalAfterPay.toLocaleString()}
                    </span>
                  </div>
                  <div
                    className="d-flex align-items-center gap-2 pt-2"
                    style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-muted)', fontSize: '0.76rem' }}
                  >
                    <FaShieldAlt style={{ color: 'var(--brand-gold-dark)' }} className="flex-shrink-0" />
                    <span>
                      100% voluntary via Razorpay Standard Checkout (UPI, Cards &amp; Netbanking) •{' '}
                      {backendStatus === null
                        ? 'Checking gateway status…'
                        : backendStatus?.reachable
                          ? 'Gateway Ready'
                          : 'Payment Gateway Unavailable'}
                    </span>
                  </div>
                </div>
              </>
            )}
          </>
        )}

        {/* ── STEP 2: VERIFIED PAYMENT CONFIRMATION RECEIPT ── */}
        {step === 'success' && receipt && (
          <div className="text-center py-2">
            <div
              className="rounded-circle d-inline-flex align-items-center justify-content-center mb-3"
              style={{
                width: 60,
                height: 60,
                background: '#E8F1EC',
                border: '2px solid var(--brand-forest)',
                color: 'var(--brand-forest)',
              }}
            >
              <FaCheckCircle size={30} />
            </div>
            <h5 className="fw-bold mb-1" style={{ color: 'var(--brand-navy)' }}>Payment Verified &amp; Confirmed!</h5>
            <p className="small mb-3" style={{ color: 'var(--text-muted)' }}>
              Thank you for your voluntary contribution for <strong>{MONTH_NAMES[targetMonth - 1]} {targetYear}</strong>.
            </p>

            <div
              className="ui-surface-subcard p-3 rounded-3 text-start"
              style={{ borderColor: 'rgba(52, 70, 60, 0.35)' }}
            >
              <div className="d-flex justify-content-between py-1 small" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <span style={{ color: 'var(--text-muted)' }}>Payment ID</span>
                <code className="ui-mono-id" style={{ color: 'var(--brand-forest)' }}>{receipt.paymentId}</code>
              </div>
              {receipt.orderId && (
                <div className="d-flex justify-content-between py-1 small" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Order ID</span>
                  <code className="ui-mono-id" style={{ color: 'var(--text-muted)' }}>{receipt.orderId}</code>
                </div>
              )}
              <div className="d-flex justify-content-between py-1 small" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <span style={{ color: 'var(--text-muted)' }}>Member</span>
                <span className="fw-semibold" style={{ color: 'var(--brand-navy)' }}>{member?.name} ({member?.memberId})</span>
              </div>
              <div className="d-flex justify-content-between py-1 small" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <span style={{ color: 'var(--text-muted)' }}>Method</span>
                <span className="text-uppercase fw-semibold" style={{ color: 'var(--brand-navy)' }}>{receipt.paymentMethod || 'razorpay'}</span>
              </div>
              <div className="d-flex justify-content-between py-1 small" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <span style={{ color: 'var(--text-muted)' }}>Amount Contributed</span>
                <span className="fw-bold tabular-nums" style={{ color: 'var(--brand-maroon)' }}>₹{Number(receipt.amount || 0).toLocaleString()}</span>
              </div>
              <div className="d-flex justify-content-between py-1 small">
                <span style={{ color: 'var(--text-muted)' }}>Month Total Contributed</span>
                <span className="fw-bold tabular-nums" style={{ color: 'var(--brand-forest)' }}>
                  ₹{Number(receipt.payment?.amount || receipt.amount || 0).toLocaleString()}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal.Body>

      <Modal.Footer className="d-flex flex-column-reverse flex-sm-row align-items-center justify-content-sm-between gap-2">
        {step === 'select' && (
          <>
            <Button variant="outline-secondary" size="sm" className="w-100 w-sm-auto" disabled={busy} onClick={onHide}>
              Cancel
            </Button>
            <div className="d-flex justify-content-center w-100 w-sm-auto">
              <SlideCommit
                key={`${targetMonth}-${targetYear}-${compactSlider ? 'sm' : 'lg'}`}
                label={
                  !isOnline
                    ? 'Offline — connect to pay'
                    : isValidAmount
                      ? paymentState === 'failed' || paymentState === 'cancelled'
                        ? `Slide to retry ₹${parsedAmount}`
                        : `Slide to pay ₹${parsedAmount}`
                      : 'Enter amount to pay'
                }
                doneLabel="Paid"
                errorLabel={paymentState === 'cancelled' ? 'Cancelled' : 'Payment failed'}
                onConfirm={handleProceedToPay}
                onError={() => {}}
                trackColor="#172B46"
                handleColor="#F5F3ED"
                successColor="#34463C"
                dangerColor="#B42318"
                width={compactSlider ? 248 : 280}
                height={52}
                radius={26}
                speed={50}
                returnBounce={0.38}
                landingDip={0.026}
                holdMs={1200}
                disabled={busy || loadingRecord || !isValidAmount || !isOnline}
              />
            </div>
          </>
        )}

        {step === 'success' && (
          <Button className="btn-academic-gold btn-sm px-4 w-100 w-sm-auto" onClick={onHide}>
            Done &amp; Return
          </Button>
        )}
      </Modal.Footer>
    </Modal>
  );
}
