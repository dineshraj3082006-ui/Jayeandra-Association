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
  WEEKS_LIST,
  WEEKLY_AMOUNT,
  MONTHLY_AMOUNT,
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
      const paid = doc?.isPaid ? MONTHLY_AMOUNT : (doc?.amount || 0);
      const balance = Math.max(0, MONTHLY_AMOUNT - paid);
      setEnteredAmount(balance > 0 ? String(balance) : '');
    } catch (err) {
      console.error('Error loading monthly contribution status:', err);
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

  const paidWeeksMap = existingPayment?.weeks || { w1: false, w2: false, w3: false, w4: false };
  const unpaidKeys = WEEKS_LIST.filter((w) => !paidWeeksMap[w.key]).map((w) => w.key);
  const isMonthCleared = unpaidKeys.length === 0 || (existingPayment?.amount || 0) >= MONTHLY_AMOUNT || Boolean(existingPayment?.isPaid);
  const previouslyPaidAmount = isMonthCleared ? MONTHLY_AMOUNT : (existingPayment?.amount || 0);
  const outstandingBalance = Math.max(0, MONTHLY_AMOUNT - previouslyPaidAmount);

  const parsedAmount = Math.round(Number(enteredAmount || 0));
  const isValidAmount = Number.isFinite(parsedAmount) && parsedAmount >= 1 && parsedAmount <= outstandingBalance;
  const remainingAfterPay = isValidAmount ? Math.max(0, outstandingBalance - parsedAmount) : outstandingBalance;
  const quickAmounts = [25, 50, 75, 100].filter((amt) => amt <= outstandingBalance);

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
      const amtErr = new Error(`Please enter a valid amount between ₹1 and ₹${outstandingBalance}.`);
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
        weekKeys: unpaidKeys,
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

  const weekLabelMap = Object.fromEntries(WEEKS_LIST.map((w) => [w.key, w.label]));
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
          <span>Pay Contribution</span>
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

        {/* ── STEP 1: AUTO-SELECTED MONTH + ENTER AMOUNT ── */}
        {step === 'select' && (
          <>
            {/* Member & Auto-Selected Contribution Period */}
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
                  <FaCalendarAlt size={11} /> {MONTH_NAMES[targetMonth - 1]} {targetYear} (Auto)
                </span>
              </div>

              <Row className="g-2 mt-3 pt-2 text-center" style={{ borderTop: '1px solid var(--border-subtle)' }}>
                <Col xs={4}>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>Monthly Due</div>
                  <div className="fw-bold tabular-nums" style={{ color: 'var(--brand-navy)' }}>₹{MONTHLY_AMOUNT}</div>
                </Col>
                <Col xs={4}>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>Paid</div>
                  <div className="fw-bold tabular-nums" style={{ color: 'var(--brand-forest)' }}>₹{previouslyPaidAmount}</div>
                </Col>
                <Col xs={4}>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>Balance</div>
                  <div
                    className="fw-bold tabular-nums"
                    style={{ color: outstandingBalance > 0 ? 'var(--brand-maroon)' : 'var(--brand-forest)' }}
                  >
                    ₹{outstandingBalance}
                  </div>
                </Col>
              </Row>
            </div>

            {loadingRecord ? (
              <div className="text-center py-4">
                <Spinner animation="border" size="sm" style={{ color: 'var(--brand-maroon)' }} />
                <span className="ms-2 small" style={{ color: 'var(--text-muted)' }}>Checking balance…</span>
              </div>
            ) : isMonthCleared ? (
              <div
                className="text-center p-4 rounded-3"
                style={{ background: '#E8F1EC', border: '1px solid rgba(52, 70, 60, 0.35)' }}
              >
                <FaCheckCircle size={32} className="mb-2" style={{ color: 'var(--brand-forest)' }} />
                <h6 className="fw-bold mb-1" style={{ color: 'var(--brand-navy)' }}>
                  {MONTH_NAMES[targetMonth - 1]} {targetYear} is Fully Paid!
                </h6>
                <p className="small mb-0" style={{ color: 'var(--text-muted)' }}>
                  Your ₹{MONTHLY_AMOUNT} monthly contribution is completely cleared.
                </p>
              </div>
            ) : (
              <>
                <Form.Group className="mb-3" controlId="upi-payment-amount">
                  <Form.Label className="small fw-semibold d-flex justify-content-between">
                    <span>Enter Payment Amount (₹)</span>
                    <span className="fw-normal" style={{ color: 'var(--text-muted)' }}>Max: ₹{outstandingBalance}</span>
                  </Form.Label>
                  <InputGroup size="lg">
                    <InputGroup.Text style={{ fontWeight: 700, color: 'var(--brand-maroon)' }}>₹</InputGroup.Text>
                    <Form.Control
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={outstandingBalance}
                      step={1}
                      disabled={busy}
                      placeholder={`Enter ₹1 - ₹${outstandingBalance}`}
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
                  {quickAmounts.length > 0 && (
                    <div className="d-flex flex-wrap gap-2 mt-2">
                      {quickAmounts.map((amt) => {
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
                            {amt === outstandingBalance ? `Full Due ₹${amt}` : amt === WEEKLY_AMOUNT ? `1 Week (₹${amt})` : `₹${amt}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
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
                    <span style={{ color: 'var(--text-muted)' }}>Amount to Pay Now</span>
                    <span className="fw-bold tabular-nums" style={{ color: 'var(--brand-maroon)' }}>
                      {isValidAmount ? `₹${parsedAmount}` : 'Enter valid amount'}
                    </span>
                  </div>
                  <div className="d-flex justify-content-between mb-2">
                    <span style={{ color: 'var(--text-muted)' }}>Balance After Payment</span>
                    <span
                      className="fw-semibold tabular-nums"
                      style={{ color: remainingAfterPay === 0 ? 'var(--brand-forest)' : 'var(--brand-navy)' }}
                    >
                      ₹{remainingAfterPay}
                    </span>
                  </div>
                  <div
                    className="d-flex align-items-center gap-2 pt-2"
                    style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-muted)', fontSize: '0.76rem' }}
                  >
                    <FaShieldAlt style={{ color: 'var(--brand-gold-dark)' }} className="flex-shrink-0" />
                    <span>
                      Razorpay Standard Checkout (UPI, Cards &amp; Netbanking) •{' '}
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
              Receipt recorded for <strong>{MONTH_NAMES[targetMonth - 1]} {targetYear}</strong>.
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
              {Array.isArray(receipt.weekKeys) && receipt.weekKeys.length > 0 && (
                <div className="d-flex justify-content-between py-1 small" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Period Covered</span>
                  <span className="fw-semibold" style={{ color: 'var(--brand-navy)' }}>
                    {receipt.weekKeys.length === 4 ? 'Full Month' : receipt.weekKeys.map((k) => weekLabelMap[k] || k).join(', ')}
                  </span>
                </div>
              )}
              <div className="d-flex justify-content-between py-1 small" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                <span style={{ color: 'var(--text-muted)' }}>Paid Now</span>
                <span className="fw-bold tabular-nums" style={{ color: 'var(--brand-maroon)' }}>₹{receipt.amount}</span>
              </div>
              <div className="d-flex justify-content-between py-1 small">
                <span style={{ color: 'var(--text-muted)' }}>Remaining Balance</span>
                <span className="fw-bold tabular-nums" style={{ color: 'var(--brand-forest)' }}>
                  ₹{Math.max(0, MONTHLY_AMOUNT - (receipt.payment?.amount || receipt.amount))}
                  {receipt.payment?.isPaid ? ' (Paid)' : ''}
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
            {!isMonthCleared && (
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
            )}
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
