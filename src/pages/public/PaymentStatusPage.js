import React, { useState, useEffect } from 'react';
import {
  Row, Col, Form, InputGroup,
  Button, Alert
} from 'react-bootstrap';
import MemberShell from '../member/MemberShell';
import AdminShell from '../admin/AdminShell';
import EmptyState from '../../components/EmptyState';
import LoadingSpinner from '../../components/LoadingSpinner';
import UpiPaymentModal from '../../components/UpiPaymentModal';
import { useAuth } from '../../contexts/AuthContext';
import { subscribeToMembers, subscribeToDirectoryMembers } from '../../services/memberService';
import {
  subscribeToMonthPayments,
  getPaymentStatusOverview
} from '../../services/paymentService';
import {
  FaSearch, FaCheckCircle,
  FaClock,
  FaCalendarAlt, FaInfoCircle, FaQrcode
} from 'react-icons/fa';
import { formatDate, formatINR } from '../../utils/formatters';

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
      const s = statusMap[memberId];
      return s === 'paid' || s === 'partial' ? 'paid' : 'unpaid';
    }
    const p = paymentMap[memberId];
    if (p && (p.isPaid || Number(p.amount || 0) > 0)) return 'paid';
    return 'unpaid';
  };

  // Aggregate metrics (uses Aggregate Overview RPC for non-admins, full rows for admins)
  const contributedCount = overviewData?.restrictedOverview
    ? Number(overviewData.summary?.fullPaidCount || 0) + Number(overviewData.summary?.partialPaidCount || 0)
    : members.filter((m) => getStatusBucket(m.memberId) === 'paid').length;

  const unpaidCount = overviewData?.restrictedOverview
    ? Number(overviewData.summary?.unpaidCount || 0)
    : members.filter((m) => getStatusBucket(m.memberId) === 'unpaid').length;

  const totalCollected = overviewData?.restrictedOverview
    ? Number(overviewData.summary?.totalCollected || 0)
    : members.reduce((sum, m) => {
        const p = paymentMap[m.memberId];
        return sum + (p ? (p.amount || 0) : 0);
      }, 0);

  // Logged-in member's own status for the selected month
  const myPayment = loggedMember
    ? (overviewData?.restrictedOverview ? overviewData.myPayment : paymentMap[loggedMember.memberId])
    : null;
  const myAmountPaid = Number(myPayment?.amount || (myPayment?.isPaid ? 100 : 0));
  const myHasContributed = myAmountPaid > 0 || Boolean(myPayment?.isPaid);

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

  const ShellComponent = isAdmin ? AdminShell : MemberShell;

  return (
    <ShellComponent
      activeKey={isAdmin ? 'payments' : 'status'}
      headerTitle="Contribution Ledger"
      headerSubtitle={`Voluntary member contributions for ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear} • 100% self-interest`}
      headerActions={
        <span className="badge-paid" style={{ padding: '6px 12px', fontSize: '0.8rem' }}>
          100% Voluntary • Any Amount
        </span>
      }
    >
        {upiSuccessMsg && (
          <Alert variant="success" dismissible onClose={() => setUpiSuccessMsg('')} className="mb-4 d-flex align-items-center gap-2">
            <FaCheckCircle className="flex-shrink-0" aria-hidden="true" />
            <span>{upiSuccessMsg}</span>
          </Alert>
        )}

        {/* ── Logged-In Member Voluntary Contribution Banner ── */}
        {loggedMember && (
          <div
            className="surface-card p-3 p-sm-4 mb-4 d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3"
            style={{
              borderLeft: myHasContributed
                ? '4px solid var(--brand-forest)'
                : '4px solid var(--brand-gold)',
            }}
          >
            <div>
              <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
                <span className="fw-bold" style={{ color: 'var(--brand-navy)' }}>
                  Your {MONTH_NAMES[selectedMonth - 1]} {selectedYear} Contribution:
                </span>
                <span className="badge tabular-nums" style={{ backgroundColor: 'var(--brand-ivory)', color: 'var(--brand-maroon)', border: '1px solid var(--border-stone)', fontSize: '0.78rem' }}>
                  {loggedMember.memberId}
                </span>
                {myHasContributed ? (
                  <span className="badge-paid">✓ Contributed ({formatINR(myAmountPaid)})</span>
                ) : (
                  <span className="badge-pending">Voluntary (No Pending Fee)</span>
                )}
              </div>
              <div className="small text-muted">
                {myHasContributed
                  ? 'Thank you for your voluntary support! Interested members may contribute any additional amount anytime.'
                  : 'Contributions are 100% self-interest — interested members can contribute any amount online anytime.'}
              </div>
            </div>

            <Button
              className="btn-heritage-maroon px-4 py-2 d-inline-flex align-items-center justify-content-center gap-2 flex-shrink-0"
              onClick={() => setShowPayModal(true)}
            >
              <FaQrcode aria-hidden="true" /> {myHasContributed ? 'Contribute More' : 'Contribute Online'}
            </Button>
          </div>
        )}

        {/* ── Voluntary Contribution Callout ── */}
        <div
          className="ui-surface-subcard p-3 mb-4 d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-2"
          style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}
        >
          <div className="d-flex align-items-start gap-2">
            <FaInfoCircle className="flex-shrink-0 mt-1" size={16} style={{ color: 'var(--brand-navy)' }} aria-hidden="true" />
            <div>
              <strong style={{ color: 'var(--brand-navy)' }}>Voluntary Support Policy:</strong> Alumni contributions are strictly self-interest based with no weekly schedules, fixed targets, or due reminders. Only interested members contribute what they wish.
            </div>
          </div>
        </div>

        {/* ── Filters Card ── */}
        <div className="surface-card p-3 p-sm-4 mb-4">
          <Row className="g-3 align-items-end">
            <Col xs={12} md={4}>
              <Form.Label htmlFor="ps-search" className="fw-semibold small">Search Member</Form.Label>
              <InputGroup>
                <InputGroup.Text>
                  <FaSearch aria-hidden="true" />
                </InputGroup.Text>
                <Form.Control
                  id="ps-search"
                  placeholder="Name or Member ID…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </InputGroup>
            </Col>
            <Col xs={6} md={3}>
              <Form.Label htmlFor="ps-month" className="fw-semibold small">Month</Form.Label>
              <Form.Select
                id="ps-month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
              >
                {MONTH_NAMES.map((m, i) => (
                  <option key={i} value={i + 1}>{m}</option>
                ))}
              </Form.Select>
            </Col>
            <Col xs={6} md={2}>
              <Form.Label htmlFor="ps-year" className="fw-semibold small">Year</Form.Label>
              <Form.Select
                id="ps-year"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
              >
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </Form.Select>
            </Col>
            <Col xs={12} md={3}>
              <Form.Label htmlFor="ps-status" className="fw-semibold small">Filter</Form.Label>
              <Form.Select
                id="ps-status"
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
              >
                <option value="all">All ({members.length})</option>
                <option value="paid">Contributed ({contributedCount})</option>
                <option value="unpaid">Optional / Not Sent ({unpaidCount})</option>
              </Form.Select>
            </Col>
          </Row>
        </div>

        {/* ── Summary Cards (Balanced 4-grid) ── */}
        <Row className="row-cols-2 row-cols-md-4 g-2 g-sm-3 mb-4">
          <Col>
            <div className="kpi-card text-center p-3">
              <div className="fw-bold fs-4 mb-1" style={{ color: 'var(--brand-navy)' }}>{members.length}</div>
              <div className="small fw-semibold text-muted" style={{ fontSize: '0.78rem' }}>Total Members</div>
            </div>
          </Col>
          <Col>
            <div className="kpi-card text-center p-3">
              <div className="fw-bold fs-4 mb-1" style={{ color: 'var(--brand-forest)' }}>{contributedCount}</div>
              <div className="small fw-semibold text-muted" style={{ fontSize: '0.78rem' }}>Contributed</div>
            </div>
          </Col>
          <Col>
            <div className="kpi-card text-center p-3">
              <div className="fw-bold fs-4 mb-1" style={{ color: 'var(--text-muted)' }}>{unpaidCount}</div>
              <div className="small fw-semibold text-muted" style={{ fontSize: '0.78rem' }}>Not Contributed</div>
            </div>
          </Col>
          <Col>
            <div className="kpi-card text-center p-3">
              <div className="fw-bold fs-4 mb-1 tabular-nums" style={{ color: 'var(--brand-navy)' }}>
                {formatINR(totalCollected)}
              </div>
              <div className="small fw-semibold text-muted" style={{ fontSize: '0.78rem' }}>
                Total Collected ({contributedCount} contributor{contributedCount === 1 ? '' : 's'})
              </div>
            </div>
          </Col>
        </Row>

        {/* ── Table ── */}
        {loading ? (
          <LoadingSpinner variant="inline" message="Loading contribution ledger…" />
        ) : (
          <div className="surface-card">
            <div className="ui-table-header">
              <div className="ui-table-header-title">
                <span className="ui-table-header-icon" aria-hidden="true">
                  <FaCalendarAlt />
                </span>
                <span>Contribution Ledger — {MONTH_NAMES[selectedMonth - 1]} {selectedYear}</span>
              </div>
              <small className="ui-table-header-meta">Showing {rows.length} of {members.length} members</small>
            </div>
            {rows.length === 0 ? (
              <EmptyState
                icon={<FaCalendarAlt size={22} />}
                title="No Matching Records"
                description="No members match the selected month or filters."
              />
            ) : (
              <>
                {/* Mobile Card List (Zero Horizontal Scroll) */}
                <div className="d-md-none p-3 d-flex flex-column gap-3">
                  {rows.map((member) => {
                    const isOwnRow = Boolean(loggedMember && member.memberId === loggedMember.memberId);
                    const canViewRowFinancials = isAdmin || isOwnRow;
                    const payment = canViewRowFinancials ? (isOwnRow && myPayment ? myPayment : paymentMap[member.memberId]) : null;
                    const bucket = canViewRowFinancials
                      ? (payment && (payment.isPaid || Number(payment.amount || 0) > 0) ? 'paid' : 'unpaid')
                      : getStatusBucket(member.memberId);

                    const hasContributed = bucket === 'paid';
                    const amountPaid = Number(payment?.amount || (payment?.isPaid ? 100 : 0));

                    return (
                      <div
                        key={`mob-ps-${member.id}`}
                        className="p-3 rounded-3"
                        style={{
                          background: isOwnRow ? '#FDFBF5' : 'var(--bg-surface-subtle)',
                          border: isOwnRow ? '1.5px solid var(--brand-gold)' : '1px solid var(--border-stone)',
                        }}
                      >
                        <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                          <div className="overflow-hidden">
                            <div className="fw-bold text-truncate" style={{ color: 'var(--brand-navy)' }}>
                              {member.name}
                              {isOwnRow && (
                                <span className="badge ms-2" style={{ backgroundColor: 'var(--brand-gold)', color: '#172B46', fontSize: '0.68rem' }}>
                                  You
                                </span>
                              )}
                            </div>
                            <span className="badge tabular-nums" style={{ backgroundColor: '#FFFFFF', color: 'var(--brand-maroon)', border: '1px solid var(--border-stone)', fontSize: '0.72rem' }}>
                              {member.memberId}
                            </span>
                            {member.batch && (
                              <span className="ms-2 small text-muted">Batch {member.batch}</span>
                            )}
                          </div>
                          <div>
                            {hasContributed ? (
                              <span className="badge-paid" style={{ fontSize: '0.72rem' }}>Contributed</span>
                            ) : (
                              <span className="badge-pending" style={{ fontSize: '0.72rem' }}>Voluntary</span>
                            )}
                          </div>
                        </div>

                        {canViewRowFinancials ? (
                          <div className="d-flex justify-content-between align-items-center small text-muted mb-1 flex-wrap gap-2">
                            <span>
                              Amount Paid: <strong style={{ color: 'var(--brand-navy)' }}>{formatINR(amountPaid)}</strong>
                            </span>
                            {isOwnRow && (
                              <Button
                                size="sm"
                                className="btn-heritage-maroon py-1 px-3"
                                style={{ minHeight: 38 }}
                                onClick={() => setShowPayModal(true)}
                              >
                                <FaQrcode className="me-1" aria-hidden="true" /> {hasContributed ? 'Contribute More' : 'Contribute'}
                              </Button>
                            )}
                          </div>
                        ) : (
                          <div className="small text-muted">
                            {hasContributed ? 'Voluntary contribution recorded' : 'Voluntary — optional'}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="table-responsive ui-table-scroll d-none d-md-block">
                  <table className="table table-dark-custom mb-0 align-middle">
                <thead>
                  <tr>
                    <th style={{ width: 44 }} className="text-center">#</th>
                    <th style={{ minWidth: 110 }}>Member ID</th>
                    <th style={{ minWidth: 180 }}>Name &amp; Batch</th>
                    <th style={{ minWidth: 140 }}>Amount Paid</th>
                    <th className="text-center" style={{ minWidth: 140 }}>Contribution</th>
                    <th style={{ minWidth: 120 }}>Paid On</th>
                    {loggedMember && <th className="text-center">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={loggedMember ? 7 : 6} className="text-center py-5 text-muted">
                        No members found matching the selected filters.
                      </td>
                    </tr>
                  ) : (
                    rows.map((member, idx) => {
                      const isOwnRow = Boolean(loggedMember && member.memberId === loggedMember.memberId);
                      const canViewRowFinancials = isAdmin || isOwnRow;
                      const payment = canViewRowFinancials ? (isOwnRow && myPayment ? myPayment : paymentMap[member.memberId]) : null;
                      const bucket = canViewRowFinancials
                        ? (payment && (payment.isPaid || Number(payment.amount || 0) > 0) ? 'paid' : 'unpaid')
                        : getStatusBucket(member.memberId);

                      const hasContributed = bucket === 'paid';
                      const amountPaid = Number(payment?.amount || (payment?.isPaid ? 100 : 0));

                      return (
                        <tr
                          key={member.id}
                          style={isOwnRow ? { backgroundColor: '#FDFBF5' } : undefined}
                        >
                          <td className="text-center text-muted small">{idx + 1}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <span className="badge tabular-nums" style={{ color: 'var(--brand-maroon)', backgroundColor: 'var(--brand-ivory)', border: '1px solid var(--border-stone)', padding: '4px 8px', fontSize: '0.8rem' }}>
                              {member.memberId}
                            </span>
                          </td>
                          <td>
                            <div className="d-flex align-items-center gap-2">
                              {member.photoURL ? (
                                <img
                                  src={member.photoURL}
                                  alt={member.name}
                                  width="32"
                                  height="32"
                                  className="rounded-circle flex-shrink-0"
                                  style={{ width: 32, height: 32, objectFit: 'cover', border: '1px solid var(--brand-gold)' }}
                                />
                              ) : null}
                              <div className="text-truncate">
                                <span className="fw-semibold" style={{ color: 'var(--brand-navy)' }}>{member.name}</span>
                                {isOwnRow && (
                                  <span className="badge ms-2" style={{ backgroundColor: 'var(--brand-gold)', color: '#172B46', fontSize: '0.68rem' }}>
                                    You
                                  </span>
                                )}
                                {member.batch && (
                                  <span className="badge px-2 py-0 ms-2" style={{ backgroundColor: 'var(--brand-gold-soft)', color: 'var(--brand-navy)', fontSize: '0.72rem' }}>
                                    Batch {member.batch}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* ── Amount Paid ── */}
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {!canViewRowFinancials ? (
                              <span className="text-muted small">Private</span>
                            ) : (
                              <span className="fw-bold tabular-nums" style={{ color: hasContributed ? 'var(--brand-forest)' : 'var(--text-muted)' }}>
                                {formatINR(amountPaid)}
                              </span>
                            )}
                          </td>

                          {/* ── Contribution Status Badge ── */}
                          <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                            {hasContributed ? (
                              <span className="badge-paid">
                                <FaCheckCircle size={11} aria-hidden="true" /> Contributed
                              </span>
                            ) : (
                              <span className="badge-pending">
                                <FaClock size={11} aria-hidden="true" /> Voluntary
                              </span>
                            )}
                          </td>

                          {/* ── Paid On Date ── */}
                          <td className="small text-muted tabular-nums" style={{ whiteSpace: 'nowrap' }}>
                            {!canViewRowFinancials
                              ? '—'
                              : amountPaid > 0 && payment?.paidDate
                              ? formatDate(payment.paidDate)
                              : '—'}
                          </td>

                          {/* ── Own Row UPI Pay Action ── */}
                          {loggedMember && (
                            <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                              {isOwnRow ? (
                                <Button
                                  size="sm"
                                  className="btn-heritage-maroon py-1 px-2 d-inline-flex align-items-center gap-1"
                                  style={{ minHeight: 34, fontSize: '0.78rem' }}
                                  onClick={() => setShowPayModal(true)}
                                >
                                  <FaQrcode size={11} aria-hidden="true" /> {hasContributed ? 'Contribute More' : 'Contribute'}
                                </Button>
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
    </ShellComponent>
  );
}
