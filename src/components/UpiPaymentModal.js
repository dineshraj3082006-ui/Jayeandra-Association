import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Modal, Button, Row, Col, Form, Spinner, Alert, Badge, InputGroup
} from 'react-bootstrap';
import {
  FaCreditCard, FaCheckCircle, FaTimesCircle, FaShieldAlt,
  FaLock, FaBan, FaCalendarAlt
} from 'react-icons/fa';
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
  const gatewayConfig = getGatewayConfig();
  const busy = paymentState === 'processing' || paymentState === 'pending';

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
    if (submitLockRef.current || busy || !member?.memberId) return;
    if (!isValidAmount) {
      setError(`Please enter a valid amount between ₹1 and ₹${outstandingBalance}.`);
      return;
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
      setStep('success');
      if (onPaymentSuccess) onPaymentSuccess(result);
    } catch (err) {
      const nextState = err?.paymentState === 'cancelled' ? 'cancelled' : 'failed';
      setPaymentState(nextState);
      setError(err?.message || 'Unable to complete Razorpay payment.');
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
      contentClassName="dark-card text-white border"
      style={{ borderColor: '#1f293d' }}
    >
      <Modal.Header
        closeButton={!busy}
        closeVariant="white"
        style={{ borderColor: '#1f293d', background: '#0b101c' }}
      >
        <Modal.Title className="fw-bold fs-6 text-white d-flex align-items-center gap-2 flex-wrap">
          <FaCreditCard style={{ color: '#dfb74c' }} />
          <span>Pay Contribution</span>
          <Badge bg={gatewayConfig.isLiveKey ? 'success' : 'info'} text={gatewayConfig.isLiveKey ? 'white' : 'dark'} style={{ fontSize: '0.68rem' }}>
            {gatewayConfig.isLiveKey ? 'Live Mode' : 'Test Mode'}
          </Badge>
          <Badge bg={stateMeta.bg} text={stateMeta.text} style={{ fontSize: '0.68rem' }}>
            {stateMeta.label}
          </Badge>
        </Modal.Title>
      </Modal.Header>

      <Modal.Body style={{ background: '#0d121c' }} className="p-3 p-sm-4">
        {paymentState === 'processing' && step === 'select' && (
          <Alert variant="info" className="py-2 small d-flex align-items-center gap-2">
            <Spinner animation="border" size="sm" />
            <span>Securing order &amp; verifying payment on server...</span>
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
            <div className="p-3 rounded-3 mb-3" style={{ background: '#080b12', border: '1px solid #1e293b' }}>
              <div className="d-flex justify-content-between align-items-start gap-2 flex-wrap">
                <div>
                  <div className="fw-bold text-white">{member?.name}</div>
                  <div className="d-flex align-items-center gap-2 flex-wrap mt-1">
                    <code style={{ color: '#dfb74c', fontSize: '0.78rem' }}>{member?.memberId}</code>
                    {member?.email && <span className="text-muted" style={{ fontSize: '0.72rem' }}>{member.email}</span>}
                  </div>
                </div>
                <Badge
                  bg="dark"
                  className="px-2 py-2 d-inline-flex align-items-center gap-1"
                  style={{ border: '1px solid rgba(223, 183, 76, 0.45)', color: '#dfb74c', fontSize: '0.76rem' }}
                >
                  <FaCalendarAlt size={11} /> {MONTH_NAMES[targetMonth - 1]} {targetYear} (Auto)
                </Badge>
              </div>

              <Row className="g-2 mt-3 pt-2 border-top border-secondary border-opacity-25 text-center">
                <Col xs={4}>
                  <div className="text-muted" style={{ fontSize: '0.7rem' }}>Monthly Due</div>
                  <div className="fw-bold text-white">₹{MONTHLY_AMOUNT}</div>
                </Col>
                <Col xs={4}>
                  <div className="text-muted" style={{ fontSize: '0.7rem' }}>Paid</div>
                  <div className="fw-bold text-success">₹{previouslyPaidAmount}</div>
                </Col>
                <Col xs={4}>
                  <div className="text-muted" style={{ fontSize: '0.7rem' }}>Balance</div>
                  <div className="fw-bold" style={{ color: outstandingBalance > 0 ? '#dfb74c' : '#10b981' }}>
                    ₹{outstandingBalance}
                  </div>
                </Col>
              </Row>
            </div>

            {loadingRecord ? (
              <div className="text-center py-4">
                <Spinner animation="border" variant="warning" size="sm" />
                <span className="ms-2 small text-muted">Checking balance...</span>
              </div>
            ) : isMonthCleared ? (
              <div className="text-center p-4 rounded-3" style={{ background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                <FaCheckCircle size={32} className="text-success mb-2" />
                <h6 className="text-white fw-bold mb-1">
                  {MONTH_NAMES[targetMonth - 1]} {targetYear} is Fully Paid!
                </h6>
                <p className="text-muted small mb-0">
                  Your ₹{MONTHLY_AMOUNT} monthly contribution is completely cleared.
                </p>
              </div>
            ) : (
              <>
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold text-white d-flex justify-content-between">
                    <span>Enter Payment Amount (₹)</span>
                    <span className="text-muted fw-normal">Max: ₹{outstandingBalance}</span>
                  </Form.Label>
                  <InputGroup size="lg">
                    <InputGroup.Text style={{ fontWeight: 700, color: '#dfb74c' }}>₹</InputGroup.Text>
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
                              background: isSelected ? 'rgba(223, 183, 76, 0.22)' : '#080b12',
                              color: isSelected ? '#fde68a' : '#cbd5e1',
                              border: isSelected ? '1px solid #dfb74c' : '1px solid #1e293b',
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
                <div className="p-3 rounded-3 small" style={{ background: '#080b12', border: '1px solid rgba(223, 183, 76, 0.3)' }}>
                  <div className="d-flex justify-content-between mb-1">
                    <span className="text-muted">Contribution Period</span>
                    <span className="text-white fw-semibold">{MONTH_NAMES[targetMonth - 1]} {targetYear}</span>
                  </div>
                  <div className="d-flex justify-content-between mb-1">
                    <span className="text-muted">Amount to Pay Now</span>
                    <span className="fw-bold" style={{ color: '#dfb74c' }}>
                      {isValidAmount ? `₹${parsedAmount}` : 'Enter valid amount'}
                    </span>
                  </div>
                  <div className="d-flex justify-content-between mb-2">
                    <span className="text-muted">Balance After Payment</span>
                    <span className={remainingAfterPay === 0 ? 'text-success fw-semibold' : 'text-info fw-semibold'}>
                      ₹{remainingAfterPay}
                    </span>
                  </div>
                  <div className="d-flex align-items-center gap-1 pt-2 border-top border-secondary border-opacity-25 text-muted" style={{ fontSize: '0.75rem' }}>
                    <FaShieldAlt className="text-warning flex-shrink-0" />
                    <span>
                      Razorpay Standard Checkout (UPI, Cards &amp; Netbanking) •{' '}
                      {backendStatus === null
                        ? 'Checking gateway status...'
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
                background: 'rgba(16, 185, 129, 0.16)',
                border: '2px solid #10b981',
                color: '#10b981',
              }}
            >
              <FaCheckCircle size={30} />
            </div>
            <h5 className="fw-bold text-white mb-1">Payment Verified &amp; Confirmed!</h5>
            <p className="text-muted small mb-3">
              Receipt recorded for <strong>{MONTH_NAMES[targetMonth - 1]} {targetYear}</strong>.
            </p>

            <div className="p-3 rounded-3 text-start" style={{ background: '#080b12', border: '1px solid rgba(16, 185, 129, 0.35)' }}>
              <div className="d-flex justify-content-between py-1 border-bottom border-secondary border-opacity-25 small">
                <span className="text-muted">Payment ID</span>
                <code style={{ color: '#34d399' }}>{receipt.paymentId}</code>
              </div>
              {receipt.orderId && (
                <div className="d-flex justify-content-between py-1 border-bottom border-secondary border-opacity-25 small">
                  <span className="text-muted">Order ID</span>
                  <code style={{ color: '#94a3b8' }}>{receipt.orderId}</code>
                </div>
              )}
              <div className="d-flex justify-content-between py-1 border-bottom border-secondary border-opacity-25 small">
                <span className="text-muted">Member</span>
                <span className="fw-semibold text-white">{member?.name} ({member?.memberId})</span>
              </div>
              <div className="d-flex justify-content-between py-1 border-bottom border-secondary border-opacity-25 small">
                <span className="text-muted">Method</span>
                <span className="text-uppercase fw-semibold text-info">{receipt.paymentMethod || 'razorpay'}</span>
              </div>
              {Array.isArray(receipt.weekKeys) && receipt.weekKeys.length > 0 && (
                <div className="d-flex justify-content-between py-1 border-bottom border-secondary border-opacity-25 small">
                  <span className="text-muted">Period Covered</span>
                  <span className="text-white fw-semibold">
                    {receipt.weekKeys.length === 4 ? 'Full Month' : receipt.weekKeys.map((k) => weekLabelMap[k] || k).join(', ')}
                  </span>
                </div>
              )}
              <div className="d-flex justify-content-between py-1 border-bottom border-secondary border-opacity-25 small">
                <span className="text-muted">Paid Now</span>
                <span className="fw-bold" style={{ color: '#dfb74c' }}>₹{receipt.amount}</span>
              </div>
              <div className="d-flex justify-content-between py-1 small">
                <span className="text-muted">Remaining Balance</span>
                <span className="fw-bold text-success">
                  ₹{Math.max(0, MONTHLY_AMOUNT - (receipt.payment?.amount || receipt.amount))}
                  {receipt.payment?.isPaid ? ' (Paid)' : ''}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal.Body>

      <Modal.Footer style={{ borderColor: '#1f293d', background: '#0b101c' }} className="d-flex flex-column-reverse flex-sm-row gap-2">
        {step === 'select' && (
          <>
            <Button variant="outline-secondary" size="sm" className="w-100 w-sm-auto" disabled={busy} onClick={onHide}>
              Cancel
            </Button>
            {!isMonthCleared && (
              <Button
                className="hero-btn-primary btn-sm px-4 d-inline-flex align-items-center justify-content-center gap-2 w-100 w-sm-auto"
                disabled={busy || loadingRecord || !isValidAmount}
                onClick={handleProceedToPay}
              >
                {busy ? (
                  <><Spinner animation="border" size="sm" /> {paymentState === 'pending' ? 'Awaiting Payment...' : 'Processing...'}</>
                ) : (
                  <><FaLock size={12} /> {paymentState === 'failed' || paymentState === 'cancelled' ? `Retry Pay Now (₹${isValidAmount ? parsedAmount : 0})` : `Pay Now (₹${isValidAmount ? parsedAmount : 0})`}</>
                )}
              </Button>
            )}
          </>
        )}

        {step === 'success' && (
          <Button className="hero-btn-primary btn-sm px-4 w-100 w-sm-auto" onClick={onHide}>
            Done &amp; Return
          </Button>
        )}
      </Modal.Footer>
    </Modal>
  );
}
