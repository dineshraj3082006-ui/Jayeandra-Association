import React, { useState, useEffect } from 'react';
import {
  Container, Row, Col, Form, InputGroup,
  Spinner, Badge, Button, Alert
} from 'react-bootstrap';
import PublicNavbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import UpiPaymentModal from '../../components/UpiPaymentModal';
import { useAuth } from '../../contexts/AuthContext';
import { subscribeToMembers, subscribeToDirectoryMembers } from '../../services/memberService';
import {
  subscribeToMonthPayments,
  getPaymentStatusOverview,
  WEEKS_LIST,
  MONTHLY_AMOUNT
} from '../../services/paymentService';
import {
  evaluateMemberDueStatus,
  getCurrentWeekSchedule,
} from '../../services/dueScheduleService';
import {
  FaSearch, FaCheckCircle,
  FaClock, FaTimesCircle,
  FaCalendarAlt, FaInfoCircle, FaQrcode,
  FaExclamationTriangle, FaBell, FaCreditCard
} from 'react-icons/fa';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function PaymentStatusPage() {
  const now = new Date();
  const { currentUser, isMember, isAdmin } = useAuth();
  const loggedMember = isMember ? currentUser?.memberProfile : null;

  const [members, setMembers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [overviewData, setOverviewData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [filterStatus, setFilterStatus] = useState('all');

  const [showPayModal, setShowPayModal] = useState(false);
  const [upiSuccessMsg, setUpiSuccessMsg] = useState('');

  const years = [];
  for (let y = now.getFullYear(); y >= now.getFullYear() - 4; y--) years.push(y);

  useEffect(() => {
    const subFn = isAdmin ? subscribeToMembers : subscribeToDirectoryMembers;
    const unsub = subFn((data) => {
      setMembers(data.filter((m) => m.isActive));
      setLoading(false);
    });
    return unsub;
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      setOverviewData(null);
      const unsub = subscribeToMonthPayments(selectedMonth, selectedYear, setPayments);
      return unsub;
    }

    let cancelled = false;
    getPaymentStatusOverview(selectedMonth, selectedYear).then((res) => {
      if (cancelled) return;
      if (res?.restrictedOverview) {
        setOverviewData(res);
        setPayments(res.myPayment ? [res.myPayment] : []);
      } else {
        setOverviewData(null);
        setPayments(res?.fallbackRows || []);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [selectedMonth, selectedYear, isAdmin]);

  const paymentMap = {};
  payments.forEach((p) => { paymentMap[p.memberId] = p; });

  const statusMap = {};
  if (overviewData?.memberStatuses) {
    overviewData.memberStatuses.forEach((item) => {
      statusMap[item.memberId] = item.status;
    });
  }

  function handleUpiPaymentSuccess(result) {
    if (result?.payment) {
      setPayments((prev) => {
        const idx = prev.findIndex((p) => p.memberId === result.payment.memberId);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = result.payment;
          return copy;
        }
        return [result.payment, ...prev];
      });
    }
    if (!isAdmin) {
      getPaymentStatusOverview(selectedMonth, selectedYear).then((res) => {
        if (res?.restrictedOverview) {
          setOverviewData(res);
          if (res.myPayment) setPayments([res.myPayment]);
        }
      });
    }
    setUpiSuccessMsg(
      `₹${result.amount} UPI payment confirmed (${result.paymentId}). Status updated to Paid automatically!`
    );
  }

  const getStatusBucket = (memberId) => {
    if (!isAdmin && overviewData?.restrictedOverview && statusMap[memberId]) {
      return statusMap[memberId];
    }
    const p = paymentMap[memberId];
    if (p && (p.isPaid || p.amount >= MONTHLY_AMOUNT || p.paidWeeksCount === 4)) return 'paid';
    if (p && (p.isPartial || p.amount > 0)) return 'partial';
    return 'unpaid';
  };

  // Aggregate metrics (uses Aggregate Overview RPC for non-admins, full rows for admins)
  const fullPaidCount = overviewData?.restrictedOverview
    ? Number(overviewData.summary?.fullPaidCount || 0)
    : members.filter((m) => getStatusBucket(m.memberId) === 'paid').length;

  const partialPaidCount = overviewData?.restrictedOverview
    ? Number(overviewData.summary?.partialPaidCount || 0)
    : members.filter((m) => getStatusBucket(m.memberId) === 'partial').length;

  const unpaidCount = overviewData?.restrictedOverview
    ? Number(overviewData.summary?.unpaidCount || 0)
    : members.filter((m) => getStatusBucket(m.memberId) === 'unpaid').length;

  const totalCollected = overviewData?.restrictedOverview
    ? Number(overviewData.summary?.totalCollected || 0)
    : members.reduce((sum, m) => {
        const p = paymentMap[m.memberId];
        return sum + (p ? (p.amount || 0) : 0);
      }, 0);

  const totalTarget = overviewData?.restrictedOverview
    ? Number(overviewData.summary?.totalTarget || members.length * MONTHLY_AMOUNT)
    : members.length * MONTHLY_AMOUNT;

  // Logged-in member's own status for the selected month
  const myPayment = loggedMember
    ? (overviewData?.restrictedOverview ? overviewData.myPayment : paymentMap[loggedMember.memberId])
    : null;
  const myIsFullPaid = Boolean(
    myPayment && (myPayment.isPaid || myPayment.amount >= MONTHLY_AMOUNT || myPayment.paidWeeksCount === 4)
  );
  const myAmountPaid = myIsFullPaid ? MONTHLY_AMOUNT : (myPayment?.amount || 0);
  const myBalanceDue = Math.max(0, MONTHLY_AMOUNT - myAmountPaid);
  const weekSchedule = getCurrentWeekSchedule();
  const isViewingCurrentMonth = selectedMonth === weekSchedule.month && selectedYear === weekSchedule.year;
  const myDueStatus = loggedMember && isViewingCurrentMonth ? evaluateMemberDueStatus(myPayment) : null;

  // Filtered rows
  const rows = members
    .filter((m) => {
      const q = search.toLowerCase();
      return !q || m.name?.toLowerCase().includes(q) || m.memberId?.toLowerCase().includes(q);
    })
    .filter((m) => {
      const bucket = getStatusBucket(m.memberId);
      if (filterStatus === 'all') return true;
      return bucket === filterStatus;
    });

  return (
    <div style={{ backgroundColor: 'var(--bg-deep)', minHeight: '100vh', color: 'var(--text-primary)', overflowX: 'hidden' }}>
      <PublicNavbar />

      {/* ── Page Header ── */}
      <div style={{ background: '#0a0f1c', borderBottom: '1px solid var(--border-navy)', padding: '28px 0 22px' }}>
        <Container>
          <div className="d-flex flex-column flex-sm-row align-items-start align-items-sm-center justify-content-between gap-3">
            <div>
              <div className="d-flex align-items-center gap-2 mb-1">
                <h1 className="fw-bold text-white mb-0 d-flex align-items-center gap-2" style={{ fontSize: 'clamp(1.35rem, 3.5vw, 1.85rem)' }}>
                  <FaCreditCard className="text-warning flex-shrink-0" />
                  <span>Payment Status &amp; Weekly Collections</span>
                </h1>
              </div>
              <p className="mb-0 small" style={{ color: '#94a3b8' }}>
                Contribution breakdown for <strong className="text-warning">{MONTH_NAMES[selectedMonth - 1]} {selectedYear}</strong> • Weekly ₹25 / Monthly ₹100
              </p>
            </div>
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <Badge bg="warning" text="dark" className="px-3 py-2 rounded-pill fw-bold" style={{ fontSize: '0.85rem' }}>
                ₹25 / Week (4 Wks)
              </Badge>
              <Badge bg="success" className="px-3 py-2 rounded-pill fw-bold" style={{ fontSize: '0.85rem' }}>
                ₹100 / Month
              </Badge>
            </div>
          </div>
        </Container>
      </div>

      <Container className="py-4">
        {upiSuccessMsg && (
          <Alert variant="success" dismissible onClose={() => setUpiSuccessMsg('')} className="mb-4 d-flex align-items-center gap-2">
            <FaCheckCircle className="flex-shrink-0" />
            <span>{upiSuccessMsg}</span>
          </Alert>
        )}

        {/* ── Logged-In Member Quick UPI Payment Banner ── */}
        {loggedMember && (
          <div
            className="dark-card p-3 p-sm-4 mb-4 d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3"
            style={{
              borderColor: myIsFullPaid
                ? 'rgba(16, 185, 129, 0.45)'
                : myDueStatus?.showTwoDayPendingAlert
                  ? 'rgba(239, 68, 68, 0.65)'
                  : 'rgba(223, 183, 76, 0.5)',
              background: myDueStatus?.showTwoDayPendingAlert ? 'rgba(127, 29, 29, 0.18)' : '#0d1527',
            }}
          >
            <div>
              <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
                <span className="fw-bold text-white">
                  Your {MONTH_NAMES[selectedMonth - 1]} {selectedYear} Status:
                </span>
                <code style={{ color: '#dfb74c', fontSize: '0.8rem' }}>{loggedMember.memberId}</code>
                {myIsFullPaid ? (
                  <span className="badge-paid">✓ Fully Paid (₹100)</span>
                ) : myAmountPaid > 0 ? (
                  <Badge bg="warning" text="dark">Partial: ₹{myAmountPaid} / ₹100</Badge>
                ) : (
                  <span className="badge-unpaid">✗ Unpaid (₹0 / ₹100)</span>
                )}
                {myDueStatus?.showTwoDayPendingAlert && (
                  <Badge bg="danger" className="d-inline-flex align-items-center gap-1">
                    <FaExclamationTriangle size={10} /> Pending: {weekSchedule.currentWeek.label} ends{' '}
                    {weekSchedule.daysRemaining === 0 ? 'today!' : `in ${weekSchedule.daysRemaining}d`}
                  </Badge>
                )}
                {myDueStatus?.showWeekOpenNotice && (
                  <Badge bg="info" text="dark" className="d-inline-flex align-items-center gap-1">
                    <FaBell size={10} /> {weekSchedule.currentWeek.label} Open ({weekSchedule.daysRemaining}d left)
                  </Badge>
                )}
              </div>
              <div className="small text-muted">
                {myIsFullPaid
                  ? 'Thank you! Your contribution for this month is completely cleared.'
                  : myDueStatus?.showTwoDayPendingAlert
                    ? `Reminder: ${weekSchedule.currentWeek.label} due ends on ${weekSchedule.dueDateLabel}. Please clear ₹25 (${weekSchedule.currentWeek.label}) or ₹${myBalanceDue} via UPI.`
                    : `Pay weekly (₹25/wk) or clear the full ₹${myBalanceDue} balance via UPI — updates automatically to Paid.`}
              </div>
            </div>

            {!myIsFullPaid && (
              <Button
                className="hero-btn-primary px-4 py-2 d-inline-flex align-items-center justify-content-center gap-2 flex-shrink-0"
                onClick={() => setShowPayModal(true)}
              >
                <FaQrcode /> Pay Now (₹{myBalanceDue})
              </Button>
            )}
          </div>
        )}

        {/* ── Rule & Weekly Window Callout ── */}
        <div
          className="p-3 rounded-3 mb-4 d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-2"
          style={{ background: '#0d1527', border: '1px solid #1e293b', color: '#94a3b8', fontSize: '0.84rem' }}
        >
          <div className="d-flex align-items-start gap-2">
            <FaInfoCircle className="text-warning flex-shrink-0 mt-1" size={16} />
            <div>
              <strong className="text-white">Payment Policy:</strong> When a member pays the full monthly contribution (<strong>₹100</strong> directly), all 4 weeks (Week 1 to Week 4) are marked as <strong>Paid</strong>. Members paying weekly (<strong>₹25/week</strong>) have their paid and unpaid weeks displayed individually.
            </div>
          </div>
          {isViewingCurrentMonth && (
            <Badge
              bg={weekSchedule.isEndingSoon ? 'danger' : 'warning'}
              text={weekSchedule.isEndingSoon ? 'white' : 'dark'}
              className="px-3 py-2 flex-shrink-0"
              style={{ fontSize: '0.76rem' }}
            >
              {weekSchedule.currentWeek.label} ({weekSchedule.currentWeek.rangeLabel}) •{' '}
              {weekSchedule.daysRemaining === 0 ? 'Ends Today' : `${weekSchedule.daysRemaining}d left`}
            </Badge>
          )}
        </div>

        {/* ── Filters Card ── */}
        <div className="dark-card p-3 p-sm-4 mb-4">
          <Row className="g-3 align-items-end">
            <Col xs={12} md={4}>
              <Form.Label className="fw-semibold small text-white">Search Member</Form.Label>
              <InputGroup>
                <InputGroup.Text style={{ background: '#090d16', borderColor: '#1f293d', color: '#f59e0b' }}>
                  <FaSearch />
                </InputGroup.Text>
                <Form.Control
                  placeholder="Name or Member ID..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{ background: '#090d16', borderColor: '#1f293d', color: '#f3f4f6' }}
                />
              </InputGroup>
            </Col>
            <Col xs={6} md={3}>
              <Form.Label className="fw-semibold small text-white">Month</Form.Label>
              <Form.Select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                style={{ background: '#090d16', borderColor: '#1f293d', color: '#f3f4f6' }}
              >
                {MONTH_NAMES.map((m, i) => (
                  <option key={i} value={i + 1}>{m}</option>
                ))}
              </Form.Select>
            </Col>
            <Col xs={6} md={2}>
              <Form.Label className="fw-semibold small text-white">Year</Form.Label>
              <Form.Select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                style={{ background: '#090d16', borderColor: '#1f293d', color: '#f3f4f6' }}
              >
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </Form.Select>
            </Col>
            <Col xs={12} md={3}>
              <Form.Label className="fw-semibold small text-white">Status Filter</Form.Label>
              <Form.Select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                style={{ background: '#090d16', borderColor: '#1f293d', color: '#f3f4f6' }}
              >
                <option value="all">All ({members.length})</option>
                <option value="paid">Fully Paid ₹100 ({fullPaidCount})</option>
                <option value="partial">Weekly / Partial ({partialPaidCount})</option>
                <option value="unpaid">Unpaid ({unpaidCount})</option>
              </Form.Select>
            </Col>
          </Row>
        </div>

        {/* ── Summary Cards (Balanced 5-grid) ── */}
        <Row className="row-cols-2 row-cols-md-3 row-cols-xl-5 g-2 g-sm-3 mb-4">
          <Col>
            <div className="kpi-card text-center p-3">
              <div className="fw-bold fs-4 text-white mb-1">{members.length}</div>
              <div className="small fw-semibold" style={{ color: '#94a3b8', fontSize: '0.78rem' }}>Total Members</div>
            </div>
          </Col>
          <Col>
            <div className="kpi-card text-center p-3">
              <div className="fw-bold fs-4 text-success mb-1">{fullPaidCount}</div>
              <div className="small fw-semibold" style={{ color: '#94a3b8', fontSize: '0.78rem' }}>Fully Paid (₹100)</div>
            </div>
          </Col>
          <Col>
            <div className="kpi-card text-center p-3">
              <div className="fw-bold fs-4 text-warning mb-1">{partialPaidCount}</div>
              <div className="small fw-semibold" style={{ color: '#94a3b8', fontSize: '0.78rem' }}>Weekly / Partial</div>
            </div>
          </Col>
          <Col>
            <div className="kpi-card text-center p-3">
              <div className="fw-bold fs-4 text-danger mb-1">{unpaidCount}</div>
              <div className="small fw-semibold" style={{ color: '#94a3b8', fontSize: '0.78rem' }}>Unpaid Members</div>
            </div>
          </Col>
          <Col xs={12}>
            <div className="kpi-card text-center p-3">
              <div className="fw-bold fs-4 text-warning mb-1">
                ₹{totalCollected.toLocaleString()} <span style={{ fontSize: '0.8rem', color: '#94a3b8', fontWeight: 500 }}>/ ₹{totalTarget.toLocaleString()}</span>
              </div>
              <div className="small fw-semibold" style={{ color: '#94a3b8', fontSize: '0.78rem' }}>
                Collected ({totalTarget > 0 ? Math.round((totalCollected / totalTarget) * 100) : 0}%)
              </div>
            </div>
          </Col>
        </Row>

        {/* ── Table ── */}
        {loading ? (
          <div className="text-center py-5">
            <Spinner animation="border" variant="warning" />
          </div>
        ) : (
          <div className="dark-card overflow-hidden">
            <div className="ui-table-header p-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
              <div className="d-flex align-items-center gap-2">
                <FaCalendarAlt className="text-warning" />
                <span className="fw-bold text-white small">Payment Ledger — {MONTH_NAMES[selectedMonth - 1]} {selectedYear}</span>
              </div>
              <small style={{ color: '#94a3b8' }}>Showing {rows.length} of {members.length} members</small>
            </div>
            {rows.length === 0 ? (
              <div className="ui-empty-state small">
                No members found matching the selected filters.
              </div>
            ) : (
              <>
                {/* Mobile Card List (Zero Horizontal Scroll) */}
                <div className="d-md-none p-3 d-flex flex-column gap-3">
                  {rows.map((member) => {
                    const isOwnRow = Boolean(loggedMember && member.memberId === loggedMember.memberId);
                    const canViewRowFinancials = isAdmin || isOwnRow;
                    const payment = canViewRowFinancials ? (isOwnRow && myPayment ? myPayment : paymentMap[member.memberId]) : null;
                    const bucket = canViewRowFinancials
                      ? (payment && (payment.isPaid || payment.amount >= MONTHLY_AMOUNT || payment.paidWeeksCount === 4)
                          ? 'paid'
                          : payment && (payment.isPartial || payment.amount > 0)
                          ? 'partial'
                          : 'unpaid')
                      : getStatusBucket(member.memberId);

                    const isFullPaid = bucket === 'paid';
                    const isPartial = bucket === 'partial';
                    const paidWeeksCount = isFullPaid ? 4 : (payment?.paidWeeksCount || 0);
                    const amountPaid = isFullPaid ? 100 : (payment?.amount || 0);

                    return (
                      <div
                        key={`mob-ps-${member.id}`}
                        className="p-3 rounded-3"
                        style={{
                          background: isOwnRow ? 'rgba(223, 183, 76, 0.08)' : '#080c15',
                          border: isOwnRow ? '1px solid rgba(223, 183, 76, 0.45)' : '1px solid #1f293d',
                        }}
                      >
                        <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                          <div className="overflow-hidden">
                            <div className="fw-bold text-white text-truncate">
                              {member.name}
                              {isOwnRow && (
                                <Badge bg="warning" text="dark" className="ms-2" style={{ fontSize: '0.68rem' }}>
                                  You
                                </Badge>
                              )}
                            </div>
                            <code style={{ color: '#f59e0b', fontSize: '0.74rem' }}>{member.memberId}</code>
                            {member.batch && (
                              <span className="ms-2 small text-muted">Batch {member.batch}</span>
                            )}
                          </div>
                          <div>
                            {isFullPaid ? (
                              <span className="badge-paid" style={{ fontSize: '0.72rem' }}>Paid</span>
                            ) : isPartial ? (
                              <span className="badge-partial" style={{ fontSize: '0.72rem' }}>Partial</span>
                            ) : (
                              <span className="badge-unpaid" style={{ fontSize: '0.72rem' }}>Unpaid</span>
                            )}
                          </div>
                        </div>

                        {canViewRowFinancials ? (
                          <div className="d-flex justify-content-between align-items-center small text-muted mb-2">
                            <span>Amount: <strong className="text-white">₹{amountPaid}</strong> / ₹100 ({paidWeeksCount}/4 wks)</span>
                            {isOwnRow && !isFullPaid && (
                              <Button
                                size="sm"
                                className="hero-btn-primary py-1 px-3"
                                style={{ minHeight: 38 }}
                                onClick={() => setShowPayModal(true)}
                              >
                                <FaQrcode className="me-1" /> Pay Now
                              </Button>
                            )}
                          </div>
                        ) : (
                          <div className="small text-muted">
                            {isFullPaid ? 'Monthly contribution cleared' : isPartial ? 'Weekly installments active' : 'Contribution pending'}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="table-responsive d-none d-md-block">
                  <table className="table table-dark-custom mb-0 align-middle">
                <thead>
                  <tr>
                    <th style={{ width: 44 }} className="text-center">#</th>
                    <th style={{ minWidth: 110 }}>Member ID</th>
                    <th style={{ minWidth: 170 }}>Name &amp; Batch</th>
                    <th style={{ minWidth: 260 }}>Weekly Breakdown (₹25/Wk)</th>
                    <th style={{ minWidth: 110 }}>Amount Paid</th>
                    <th className="text-center" style={{ minWidth: 130 }}>Month Status</th>
                    <th style={{ minWidth: 110 }}>Paid On</th>
                    {loggedMember && <th className="text-center">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={loggedMember ? 8 : 7} className="text-center py-5 text-muted">
                        No members found matching the selected filters.
                      </td>
                    </tr>
                  ) : (
                    rows.map((member, idx) => {
                      const isOwnRow = Boolean(loggedMember && member.memberId === loggedMember.memberId);
                      const canViewRowFinancials = isAdmin || isOwnRow;
                      const payment = canViewRowFinancials ? (isOwnRow && myPayment ? myPayment : paymentMap[member.memberId]) : null;
                      const bucket = canViewRowFinancials
                        ? (payment && (payment.isPaid || payment.amount >= MONTHLY_AMOUNT || payment.paidWeeksCount === 4)
                            ? 'paid'
                            : payment && (payment.isPartial || payment.amount > 0)
                            ? 'partial'
                            : 'unpaid')
                        : getStatusBucket(member.memberId);

                      const isFullPaid = bucket === 'paid';
                      const isPartial = bucket === 'partial';
                      const paidWeeksCount = isFullPaid ? 4 : (payment?.paidWeeksCount || 0);
                      const amountPaid = isFullPaid ? 100 : (payment?.amount || 0);

                      return (
                        <tr
                          key={member.id}
                          style={isOwnRow ? { background: 'rgba(223, 183, 76, 0.06)' } : undefined}
                        >
                          <td className="text-center text-muted small">{idx + 1}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <code style={{ color: '#f59e0b', background: '#1c2638', padding: '3px 8px', borderRadius: 6, fontSize: '0.82rem' }}>
                              {member.memberId}
                            </code>
                          </td>
                          <td>
                            <div className="d-flex align-items-center gap-2">
                              {member.photoURL ? (
                                <img
                                  src={member.photoURL}
                                  alt={member.name}
                                  className="rounded-circle flex-shrink-0"
                                  style={{ width: 32, height: 32, objectFit: 'cover', border: '1px solid #dfb74c' }}
                                />
                              ) : null}
                              <div className="text-truncate">
                                <span className="fw-semibold text-white">{member.name}</span>
                                {isOwnRow && (
                                  <Badge bg="warning" text="dark" className="ms-2" style={{ fontSize: '0.68rem' }}>
                                    You
                                  </Badge>
                                )}
                                {member.batch && (
                                  <span className="badge px-2 py-0 ms-2" style={{ background: 'rgba(223, 183, 76, 0.15)', color: '#dfb74c', fontSize: '0.72rem' }}>
                                    {member.batch}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* ── Weekly Breakdown Column ── */}
                          <td>
                            {!canViewRowFinancials ? (
                              <span className="text-muted small">
                                {isFullPaid ? 'Full Month Cleared' : isPartial ? 'Weekly Installments Active' : 'Pending'}
                              </span>
                            ) : isFullPaid ? (
                              <div className="d-flex align-items-center gap-1 flex-wrap">
                                {WEEKS_LIST.map((w) => (
                                  <span
                                    key={w.key}
                                    className="badge d-inline-flex align-items-center gap-1"
                                    style={{
                                      background: 'rgba(16, 185, 129, 0.16)',
                                      color: '#10b981',
                                      border: '1px solid rgba(16, 185, 129, 0.4)',
                                      fontSize: '0.74rem',
                                      padding: '4px 8px',
                                      borderRadius: 6
                                    }}
                                    title="Paid as part of direct ₹100 monthly contribution"
                                  >
                                    <FaCheckCircle size={10} /> {w.label}: Paid (₹25)
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <div className="d-flex align-items-center gap-1 flex-wrap">
                                {WEEKS_LIST.map((w) => {
                                  const isWeekPaid = Boolean(payment?.weeks?.[w.key]);
                                  return isWeekPaid ? (
                                    <span
                                      key={w.key}
                                      className="badge d-inline-flex align-items-center gap-1"
                                      style={{
                                        background: 'rgba(16, 185, 129, 0.16)',
                                        color: '#10b981',
                                        border: '1px solid rgba(16, 185, 129, 0.4)',
                                        fontSize: '0.74rem',
                                        padding: '4px 8px',
                                        borderRadius: 6
                                      }}
                                    >
                                      <FaCheckCircle size={10} /> {w.label}: Paid (₹25)
                                    </span>
                                  ) : (
                                    <span
                                      key={w.key}
                                      className="badge d-inline-flex align-items-center gap-1"
                                      style={{
                                        background: 'rgba(100, 116, 139, 0.1)',
                                        color: '#94a3b8',
                                        border: '1px dashed rgba(100, 116, 139, 0.35)',
                                        fontSize: '0.74rem',
                                        padding: '4px 8px',
                                        borderRadius: 6
                                      }}
                                    >
                                      <FaTimesCircle size={10} /> {w.label}: Unpaid
                                    </span>
                                  );
                                })}
                              </div>
                            )}
                          </td>

                          {/* ── Amount Paid ── */}
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {!canViewRowFinancials ? (
                              <span className="text-muted small">Private</span>
                            ) : (
                              <>
                                <span className="fw-bold" style={{ color: isFullPaid ? '#10b981' : isPartial ? '#f59e0b' : '#94a3b8' }}>
                                  ₹{amountPaid}
                                </span>
                                <span className="text-muted small"> / ₹100</span>
                                {isPartial && (
                                  <div className="text-muted" style={{ fontSize: '0.72rem' }}>
                                    {paidWeeksCount}/4 wks cleared
                                  </div>
                                )}
                              </>
                            )}
                          </td>

                          {/* ── Overall Status Badge ── */}
                          <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                            {isFullPaid ? (
                              <span className="badge-paid d-inline-flex align-items-center gap-1">
                                <FaCheckCircle size={11} /> Paid{canViewRowFinancials ? ' (₹100)' : ''}
                              </span>
                            ) : isPartial ? (
                              <span
                                className="badge d-inline-flex align-items-center gap-1"
                                style={{
                                  background: 'rgba(245, 158, 11, 0.16)',
                                  color: '#fbbf24',
                                  border: '1px solid rgba(245, 158, 11, 0.45)',
                                  padding: '5px 9px',
                                  borderRadius: 20,
                                  fontSize: '0.78rem',
                                  fontWeight: 600
                                }}
                              >
                                <FaClock size={11} /> Partial{canViewRowFinancials ? ` (${paidWeeksCount}/4 Wks)` : ''}
                              </span>
                            ) : (
                              <span className="badge-unpaid d-inline-flex align-items-center gap-1">
                                <FaTimesCircle size={11} /> Unpaid
                              </span>
                            )}
                          </td>

                          {/* ── Paid On Date ── */}
                          <td className="small" style={{ color: '#94a3b8', whiteSpace: 'nowrap' }}>
                            {!canViewRowFinancials
                              ? '—'
                              : amountPaid > 0 && payment?.paidDate
                              ? (payment.paidDate.toDate
                                ? payment.paidDate.toDate().toLocaleDateString('en-IN')
                                : new Date(payment.paidDate).toLocaleDateString('en-IN'))
                              : '—'}
                          </td>

                          {/* ── Own Row UPI Pay Action ── */}
                          {loggedMember && (
                            <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                              {isOwnRow ? (
                                isFullPaid ? (
                                  <span className="text-success small fw-semibold">✓ Cleared</span>
                                ) : (
                                    <Button
                                      size="sm"
                                      className="hero-btn-primary py-1 px-2 d-inline-flex align-items-center gap-1"
                                      style={{ minHeight: 34, fontSize: '0.76rem' }}
                                      onClick={() => setShowPayModal(true)}
                                    >
                                      <FaQrcode size={11} /> Pay Now
                                    </Button>
                                )
                              ) : (
                                <span className="text-muted small">—</span>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
              </>
            )}
          </div>
        )}
      </Container>

      {loggedMember && (
        <UpiPaymentModal
          show={showPayModal}
          onHide={() => setShowPayModal(false)}
          member={loggedMember}
          initialMonth={selectedMonth}
          initialYear={selectedYear}
          onPaymentSuccess={handleUpiPaymentSuccess}
        />
      )}

      <Footer />
    </div>
  );
}
