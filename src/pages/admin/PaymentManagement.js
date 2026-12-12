import React, { useState, useEffect } from 'react';
import {
  Row, Col, Table, Button, Form, Badge,
  Alert, Spinner, InputGroup, Modal
} from 'react-bootstrap';
import AdminShell from './AdminShell';
import GatewaySetupModal from '../../components/GatewaySetupModal';
import EmailReminderModal from '../../components/EmailReminderModal';
import { subscribeToActiveMembers } from '../../services/memberService';
import {
  subscribeToMonthPayments,
  markPaid,
  markUnpaid,
  toggleWeekPayment,
  WEEKS_LIST,
  MONTHLY_AMOUNT
} from '../../services/paymentService';
import { getCurrentWeekSchedule } from '../../services/dueScheduleService';
import {
  buildCampaignAudience,
  runAutomaticEmailScheduler,
} from '../../services/emailReminderService';
import { FaCheck, FaTimes, FaSearch, FaBolt, FaRobot, FaExclamationTriangle, FaBell } from 'react-icons/fa';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function PaymentManagement() {
  const now = new Date();
  const [members, setMembers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState({});
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [actionMsg, setActionMsg] = useState('');
  const [actionErr, setActionErr] = useState('');
  const [resetTarget, setResetTarget] = useState(null);
  const [showGatewayModal, setShowGatewayModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailCampaign, setEmailCampaign] = useState('auto');
  const [autoEmailStatus, setAutoEmailStatus] = useState(null);

  const years = [];
  for (let y = now.getFullYear(); y >= now.getFullYear() - 4; y--) years.push(y);

  useEffect(() => {
    const unsub = subscribeToActiveMembers((data) => {
      setMembers(data);
      setLoading(false);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const unsub = subscribeToMonthPayments(selectedMonth, selectedYear, (data) => {
      setPayments(data);
    });
    return unsub;
  }, [selectedMonth, selectedYear]);

  const paymentMap = {};
  payments.forEach((p) => { paymentMap[p.memberId] = p; });

  function showSuccess(msg) {
    setActionErr('');
    setActionMsg(msg);
    setTimeout(() => setActionMsg(''), 3500);
  }

  // Mark full month ₹100 directly (all 4 weeks paid)
  async function handleMarkPaid(member) {
    setActionErr('');
    setActionLoading((prev) => ({ ...prev, [member.memberId]: 'full-paid' }));
    try {
      await markPaid(member.memberId, member.name, selectedMonth, selectedYear);
      showSuccess(`${member.name} marked as FULLY PAID (₹100 • All 4 weeks) for ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}.`);
    } catch (err) {
      setActionErr('Error: ' + err.message);
    } finally {
      setActionLoading((prev) => ({ ...prev, [member.memberId]: null }));
    }
  }

  // Reset to unpaid (0 weeks) via accessible Modal
  async function confirmMarkUnpaid() {
    if (!resetTarget) return;
    const member = resetTarget;
    setActionErr('');
    setActionLoading((prev) => ({ ...prev, [member.memberId]: 'unpaid' }));
    try {
      await markUnpaid(member.memberId, member.name, selectedMonth, selectedYear);
      showSuccess(`${member.name} reset to UNPAID.`);
      setResetTarget(null);
    } catch (err) {
      setActionErr('Error: ' + err.message);
      setResetTarget(null);
    } finally {
      setActionLoading((prev) => ({ ...prev, [member.memberId]: null }));
    }
  }

  // Toggle individual week (₹25 / week)
  async function handleToggleWeek(member, weekKey) {
    setActionErr('');
    const actionKey = `${member.memberId}-${weekKey}`;
    setActionLoading((prev) => ({ ...prev, [actionKey]: true }));
    try {
      await toggleWeekPayment(member.memberId, member.name, selectedMonth, selectedYear, weekKey);
    } catch (err) {
      setActionErr('Error updating weekly payment: ' + err.message);
    } finally {
      setActionLoading((prev) => ({ ...prev, [actionKey]: false }));
    }
  }

  const rows = members
    .filter((m) => {
      const q = search.toLowerCase();
      return !q || m.name?.toLowerCase().includes(q) || m.memberId?.toLowerCase().includes(q);
    })
    .filter((m) => {
      const p = paymentMap[m.memberId];
      const isFull = Boolean(p && (p.isPaid || p.amount >= MONTHLY_AMOUNT || p.paidWeeksCount === 4));
      const isPart = Boolean(p && p.isPartial);
      const isUnp = !p || (!p.isPaid && (!p.amount || p.amount === 0));

      if (filterStatus === 'all') return true;
      if (filterStatus === 'paid') return isFull;
      if (filterStatus === 'partial') return isPart;
      if (filterStatus === 'unpaid') return isUnp;
      return true;
    });

  // Calculate accurate metrics
  const fullPaidMembers = members.filter((m) => {
    const p = paymentMap[m.memberId];
    return p && (p.isPaid || p.amount >= MONTHLY_AMOUNT || p.paidWeeksCount === 4);
  });
  const partialPaidMembers = members.filter((m) => paymentMap[m.memberId]?.isPartial);
  const unpaidMembers = members.filter((m) => {
    const p = paymentMap[m.memberId];
    return !p || (!p.isPaid && (!p.amount || p.amount === 0));
  });

  const totalCollectedThisMonth = members.reduce((sum, m) => {
    const p = paymentMap[m.memberId];
    return sum + (p ? (p.amount || 0) : 0);
  }, 0);

  const totalTargetThisMonth = members.length * MONTHLY_AMOUNT;
  const pendingAmount = Math.max(0, totalTargetThisMonth - totalCollectedThisMonth);

  const weekSchedule = getCurrentWeekSchedule();
  const isViewingCurrentMonth = selectedMonth === weekSchedule.month && selectedYear === weekSchedule.year;
  const weekOpenAudience = buildCampaignAudience(members, paymentMap, 'week_open');
  const dueReminderAudience = buildCampaignAudience(members, paymentMap, 'due_reminder_2day');

  // Run automatic weekly email scheduler cleanly when viewing current month
  useEffect(() => {
    if (loading || !isViewingCurrentMonth || members.length === 0) return;
    let active = true;
    runAutomaticEmailScheduler({ members, paymentMap }).then((res) => {
      if (active) setAutoEmailStatus(res);
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, isViewingCurrentMonth, members.length, payments.length]);

  function openEmailCampaign(type = 'auto') {
    setEmailCampaign(type);
    setShowEmailModal(true);
  }

  return (
    <AdminShell
      activeKey="payments"
      headerTitle="Payment Management"
      headerSubtitle={`Track weekly ₹25 & monthly ₹100 dues for ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear} (Manual Cash & Razorpay)`}
      headerActions={
        <div className="d-flex gap-2 align-items-center flex-wrap">
          <Button
            variant="info"
            size="sm"
            className="rounded-pill px-3 py-2 fw-semibold d-inline-flex align-items-center gap-1"
            style={{ fontSize: '0.82rem', color: '#07090e' }}
            onClick={() => openEmailCampaign('auto')}
          >
            <FaRobot /> Auto-Email Scheduler
          </Button>
          <Button
            variant="outline-warning"
            size="sm"
            className="rounded-pill px-3 py-2 fw-semibold d-inline-flex align-items-center gap-1"
            style={{ fontSize: '0.82rem' }}
            onClick={() => setShowGatewayModal(true)}
          >
            <FaBolt /> Gateway Status
          </Button>
          <Badge
            className="px-3 py-2 rounded-pill fw-bold"
            style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.35)', fontSize: '0.85rem' }}
          >
            ₹{totalCollectedThisMonth.toLocaleString()} Collected
          </Badge>
        </div>
      }
    >
      {actionMsg && (
        <Alert variant="success" className="mb-3 py-2" dismissible onClose={() => setActionMsg('')}>
          ✅ {actionMsg}
        </Alert>
      )}
        {actionErr && (
          <Alert variant="danger" className="mb-3 py-2" dismissible onClose={() => setActionErr('')} role="alert">
            {actionErr}
          </Alert>
        )}

      {autoEmailStatus && autoEmailStatus.sentCount > 0 && (
        <Alert variant="success" className="mb-3 py-2 small d-flex align-items-center gap-2" dismissible onClose={() => setAutoEmailStatus((prev) => ({ ...prev, sentCount: 0 }))}>
          <FaRobot className="flex-shrink-0" />
          <span>
            <strong>Automatic Scheduler:</strong> Automatically sent{' '}
            <strong>{autoEmailStatus.sentCount}</strong>{' '}
            {autoEmailStatus.campaignType === 'due_reminder_2day' ? '2-day pending reminder' : 'weekly open'}{' '}
            email(s) ({autoEmailStatus.skippedFullPaidCount} paid ₹100 skipped).
          </span>
        </Alert>
      )}

      {/* ── Weekly Due Tracker & Automatic Email Scheduler Bar ── */}
      {isViewingCurrentMonth && (
        <div
          className="dark-card p-3 p-sm-4 mb-4 d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-3"
          style={{
            borderColor: weekSchedule.isEndingSoon ? 'rgba(239, 68, 68, 0.5)' : 'rgba(56, 189, 248, 0.35)',
            background: weekSchedule.isEndingSoon ? 'rgba(127, 29, 29, 0.14)' : '#0d1527',
          }}
        >
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
              {weekSchedule.isEndingSoon ? (
                <FaExclamationTriangle className="text-danger" />
              ) : (
                <FaBell className="text-info" />
              )}
              <span className="fw-bold text-white">
                {weekSchedule.currentWeek.label} Collection Window ({weekSchedule.currentWeek.rangeLabel})
              </span>
              <Badge bg={weekSchedule.isEndingSoon ? 'danger' : 'info'} text={weekSchedule.isEndingSoon ? 'white' : 'dark'}>
                {weekSchedule.daysRemaining === 0
                  ? 'Ends TODAY — 2-Day Pending Alert Active'
                  : weekSchedule.isEndingSoon
                    ? `⚠️ ${weekSchedule.daysRemaining} Day${weekSchedule.daysRemaining > 1 ? 's' : ''} Left — Auto-Reminder Active`
                    : `${weekSchedule.daysRemaining} Days Left (2-Day Auto-Reminder starts ${weekSchedule.warningStartsLabel})`}
              </Badge>
              {autoEmailStatus && (
                <Badge
                  bg={
                    autoEmailStatus.status === 'dispatched_server' ||
                      autoEmailStatus.status === 'dispatched_emailjs' ||
                      autoEmailStatus.status === 'up_to_date'
                      ? 'success'
                      : autoEmailStatus.status === 'paused'
                        ? 'secondary'
                        : 'warning'
                  }
                  text={autoEmailStatus.status === 'awaiting_provider_setup' ? 'dark' : 'white'}
                  style={{ fontSize: '0.72rem' }}
                >
                  {autoEmailStatus.status === 'up_to_date'
                    ? '🤖 Auto-Emails Up To Date'
                    : autoEmailStatus.status === 'dispatched_server' || autoEmailStatus.status === 'dispatched_emailjs'
                      ? '🤖 Auto-Emails Active'
                      : autoEmailStatus.status === 'paused'
                        ? '⏸ Auto-Emails Paused'
                        : `🤖 Auto-Scheduler Ready (${autoEmailStatus.pendingCount} pending)`}
                </Badge>
              )}
            </div>
            <div className="small text-muted">
              <strong>{dueReminderAudience.recipients.length}</strong> member(s) haven't paid {weekSchedule.currentWeek.label} yet •{' '}
              <strong>{weekOpenAudience.recipients.length}</strong> unpaid/partial total •{' '}
              <span className="text-success">{weekOpenAudience.fullPaidSkipped.length} paid ₹100 (auto-skipped)</span>
            </div>
          </div>

          <div className="d-flex flex-wrap gap-2 flex-shrink-0">
            <Button
              variant="outline-info"
              size="sm"
              className="fw-semibold px-3 py-2 d-inline-flex align-items-center gap-2"
              onClick={() => openEmailCampaign('auto')}
            >
              <FaRobot /> Auto-Email Settings &amp; Logs
            </Button>
          </div>
        </div>
      )}

      {/* ── Summary Stats (5 Cards) ── */}
      <Row className="g-2 g-sm-3 mb-4">
        <Col xs={6} md={2}>
          <div className="stat-box-modern">
            <div className="fw-bolder fs-3 text-white mb-1">{members.length}</div>
            <div className="small fw-semibold" style={{ color: '#94a3b8' }}>Members</div>
          </div>
        </Col>
        <Col xs={6} md={2}>
          <div className="stat-box-modern">
            <div className="fw-bolder fs-3 text-success mb-1">{fullPaidMembers.length}</div>
            <div className="small fw-semibold" style={{ color: '#94a3b8' }}>Full Paid (₹100)</div>
          </div>
        </Col>
        <Col xs={6} md={3}>
          <div className="stat-box-modern">
            <div className="fw-bolder fs-3 text-warning mb-1">{partialPaidMembers.length}</div>
            <div className="small fw-semibold" style={{ color: '#94a3b8' }}>Partially Paid (Weekly)</div>
          </div>
        </Col>
        <Col xs={6} md={2}>
          <div className="stat-box-modern">
            <div className="fw-bolder fs-3 text-danger mb-1">{unpaidMembers.length}</div>
            <div className="small fw-semibold" style={{ color: '#94a3b8' }}>Unpaid (₹0)</div>
          </div>
        </Col>
        <Col xs={12} md={3}>
          <div className="stat-box-modern">
            <div className="fw-bolder fs-3" style={{ color: '#dfb74c' }}>
              ₹{totalCollectedThisMonth.toLocaleString()}
            </div>
            <div className="small fw-semibold" style={{ color: '#94a3b8' }}>
              Total Collected (Pending ₹{pendingAmount.toLocaleString()})
            </div>
          </div>
        </Col>
      </Row>

      {/* ── Filters ── */}
      <div className="dark-card p-3 p-sm-4 mb-4">
        <Row className="g-3 align-items-end">
          <Col xs={12} md={4}>
            <Form.Label className="fw-semibold small text-white">Search Member</Form.Label>
            <InputGroup>
              <InputGroup.Text style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f59e0b' }}>
                <FaSearch />
              </InputGroup.Text>
              <Form.Control
                placeholder="Name or Member ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
              />
            </InputGroup>
          </Col>
          <Col xs={6} md={3}>
            <Form.Label className="fw-semibold small text-white">Month</Form.Label>
            <Form.Select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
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
              style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
            >
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </Form.Select>
          </Col>
          <Col xs={12} md={3}>
            <Form.Label className="fw-semibold small text-white">Filter Status</Form.Label>
            <Form.Select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
            >
              <option value="all">All ({rows.length})</option>
              <option value="paid">Full Paid ₹100 ({fullPaidMembers.length})</option>
              <option value="partial">Partially Paid ({partialPaidMembers.length})</option>
              <option value="unpaid">Unpaid ({unpaidMembers.length})</option>
            </Form.Select>
          </Col>
        </Row>
      </div>

      {/* ── Table ── */}
      <div className="dark-card overflow-hidden">
        <div className="p-3 border-bottom d-flex justify-content-between align-items-center flex-wrap gap-2" style={{ borderColor: '#1f293d !important', background: '#0e1422' }}>
          <span className="fw-bold text-white small">
            Weekly &amp; Monthly Payment Checklist — {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
          </span>
          <small style={{ color: '#94a3b8' }}>Click any week (₹25) to toggle or click button to mark full month (₹100)</small>
        </div>
          {loading ? (
            <div className="text-center py-5">
              <Spinner animation="border" variant="warning" />
            </div>
          ) : rows.length === 0 ? (
            <div className="text-center py-5 text-muted small">
              No active members match your filter criteria.
            </div>
          ) : (
            <>
              {/* Mobile Payment Cards */}
              <div className="d-md-none p-3 d-flex flex-column gap-3">
                {rows.map((member) => {
                  const payment = paymentMap[member.memberId];
                  const isFullPaid = Boolean(payment && (payment.isPaid || payment.amount >= MONTHLY_AMOUNT || payment.paidWeeksCount === 4));
                  const isPartial = payment?.isPartial === true;
                  const weeks = payment?.weeks || { w1: false, w2: false, w3: false, w4: false };
                  const busyFull = actionLoading[member.memberId];

                  return (
                    <div
                      key={`mob-pm-${member.id}`}
                      className="p-3 rounded-3"
                      style={{ background: '#080c15', border: '1px solid #1f293d' }}
                    >
                      <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                        <div>
                          <div className="fw-bold text-white">{member.name}</div>
                          <code style={{ color: '#f59e0b', fontSize: '0.75rem' }}>{member.memberId}</code>
                        </div>
                        <div className="text-end">
                          <div className="fw-bold" style={{ color: isFullPaid ? '#10b981' : isPartial ? '#f59e0b' : '#94a3b8' }}>
                            ₹{payment?.amount || 0} / ₹100
                          </div>
                          {isFullPaid ? (
                            <span className="badge-paid" style={{ fontSize: '0.7rem' }}>Paid</span>
                          ) : isPartial ? (
                            <Badge bg="warning" text="dark" style={{ fontSize: '0.7rem' }}>Partial ({payment?.paidWeeksCount}/4)</Badge>
                          ) : (
                            <span className="badge-unpaid" style={{ fontSize: '0.7rem' }}>Unpaid</span>
                          )}
                        </div>
                      </div>

                      <Row className="g-2 mb-3">
                        {WEEKS_LIST.map((w) => {
                          const isWeekPaid = Boolean(weeks[w.key]);
                          const weekBusy = actionLoading[`${member.memberId}-${w.key}`];
                          return (
                            <Col xs={6} key={w.key}>
                              <button
                                type="button"
                                onClick={() => handleToggleWeek(member, w.key)}
                                disabled={weekBusy}
                                className="btn btn-sm w-100 d-flex align-items-center justify-content-center gap-1"
                                style={{
                                  minHeight: 40,
                                  fontSize: '0.78rem',
                                  fontWeight: 600,
                                  borderRadius: 8,
                                  border: isWeekPaid ? '1px solid #10b981' : '1px solid rgba(255,255,255,0.16)',
                                  background: isWeekPaid ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255,255,255,0.03)',
                                  color: isWeekPaid ? '#34d399' : '#cbd5e1',
                                }}
                              >
                                {weekBusy ? <Spinner animation="border" size="sm" /> : isWeekPaid ? <FaCheck size={10} /> : <span>○</span>}
                                <span>{w.label} (₹25)</span>
                              </button>
                            </Col>
                          );
                        })}
                      </Row>

                      <div className="d-flex gap-2">
                        {isFullPaid ? (
                          <Button
                            variant="outline-danger"
                            size="sm"
                            className="w-100"
                            style={{ minHeight: 40 }}
                            disabled={busyFull === 'unpaid'}
                            onClick={() => setResetTarget(member)}
                          >
                            <FaTimes className="me-1" /> Mark Unpaid
                          </Button>
                        ) : (
                          <>
                            <Button
                              variant="success"
                              size="sm"
                              className="flex-grow-1 fw-semibold"
                              style={{ minHeight: 40 }}
                              disabled={busyFull === 'full-paid'}
                              onClick={() => handleMarkPaid(member)}
                            >
                              {busyFull === 'full-paid' ? <Spinner animation="border" size="sm" /> : <><FaCheck className="me-1" /> Mark Full Paid (₹100)</>}
                            </Button>
                            {isPartial && (
                              <Button
                                variant="outline-secondary"
                                size="sm"
                                style={{ minHeight: 40 }}
                                onClick={() => setResetTarget(member)}
                              >
                                Reset
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="table-responsive d-none d-md-block">
                <Table hover className="table-dark-custom mb-0 align-middle">
                  <thead>
                    <tr>
                      <th style={{ width: 44 }}>#</th>
                      <th>Member ID</th>
                      <th style={{ minWidth: 160 }}>Name</th>
                      <th className="text-center" style={{ minWidth: 260 }}>Weekly Status (₹25/Week)</th>
                      <th className="text-center">Total Paid</th>
                      <th className="text-center">Month Status</th>
                      <th className="text-center" style={{ minWidth: 160 }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((member, idx) => {
                      const payment = paymentMap[member.memberId];
                      const isFullPaid = Boolean(payment && (payment.isPaid || payment.amount >= MONTHLY_AMOUNT || payment.paidWeeksCount === 4));
                      const isPartial = payment?.isPartial === true;
                      const weeks = payment?.weeks || { w1: false, w2: false, w3: false, w4: false };
                      const busyFull = actionLoading[member.memberId];

                    return (
                      <tr key={member.id}>
                        <td>{idx + 1}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <code style={{ color: '#f59e0b', background: '#1c2638', padding: '3px 8px', borderRadius: 6, fontSize: '0.82rem' }}>
                            {member.memberId}
                          </code>
                        </td>
                        <td className="fw-semibold text-white">
                          <div>{member.name}</div>
                          {member.batch && <small className="text-muted" style={{ fontSize: '0.72rem' }}>Batch: {member.batch}</small>}
                        </td>

                        {/* ── Interactive 4 Weeks Pills (₹25 each) ── */}
                        <td className="text-center">
                          <div className="d-flex justify-content-center align-items-center gap-1 flex-wrap">
                            {WEEKS_LIST.map((w) => {
                              const isWeekPaid = Boolean(weeks[w.key]);
                              const weekBusy = actionLoading[`${member.memberId}-${w.key}`];

                              return (
                                <button
                                  key={w.key}
                                  type="button"
                                  onClick={() => handleToggleWeek(member, w.key)}
                                  disabled={weekBusy}
                                  className="btn btn-sm py-1 px-2 d-inline-flex align-items-center gap-1"
                                  title={`Click to mark ${w.label} as ${isWeekPaid ? 'UNPAID' : 'PAID (₹25)'}`}
                                  style={{
                                    fontSize: '0.74rem',
                                    fontWeight: 600,
                                    borderRadius: 8,
                                    border: isWeekPaid ? '1px solid #10b981' : '1px solid rgba(255,255,255,0.15)',
                                    background: isWeekPaid ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255,255,255,0.03)',
                                    color: isWeekPaid ? '#34d399' : '#94a3b8',
                                    transition: 'all 0.15s ease',
                                    cursor: 'pointer',
                                  }}
                                >
                                  {weekBusy ? (
                                    <Spinner animation="border" size="sm" style={{ width: 10, height: 10 }} />
                                  ) : isWeekPaid ? (
                                    <FaCheck size={9} />
                                  ) : (
                                    <span style={{ opacity: 0.4 }}>○</span>
                                  )}
                                  <span>{w.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </td>

                        {/* ── Total Paid Amount ── */}
                        <td className="text-center fw-bold" style={{ color: isFullPaid ? '#10b981' : isPartial ? '#f59e0b' : '#94a3b8', whiteSpace: 'nowrap' }}>
                          ₹{payment?.amount || 0} <span className="small text-muted fw-normal">/ ₹100</span>
                        </td>

                        {/* ── Overall Month Status ── */}
                        <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                          <div>
                            {isFullPaid ? (
                              <span className="badge-paid" style={{ fontSize: '0.75rem' }}>✓ Paid ₹100</span>
                            ) : isPartial ? (
                              <Badge bg="warning" text="dark" style={{ fontSize: '0.74rem' }}>
                                ⏳ {payment?.paidWeeksCount}/4 Wks (₹{payment?.amount})
                              </Badge>
                            ) : (
                              <span className="badge-unpaid" style={{ fontSize: '0.75rem' }}>✗ Unpaid</span>
                            )}
                          </div>
                          {isViewingCurrentMonth && !isFullPaid && !weeks[weekSchedule.currentWeek.key] && weekSchedule.isEndingSoon && (
                            <div className="mt-1">
                              <Badge bg="danger" style={{ fontSize: '0.68rem' }}>
                                ⏰ {weekSchedule.currentWeek.label} Pending (≤2d)
                              </Badge>
                            </div>
                          )}
                          {payment?.paymentMethod && payment.paymentMethod !== 'manual' && (
                            <div className="mt-1" title={payment.razorpayPaymentId || ''}>
                              <span
                                className="badge"
                                style={{
                                  background: payment.paymentMethod === 'upi_razorpay' ? 'rgba(56, 189, 248, 0.14)' : 'rgba(245, 158, 11, 0.14)',
                                  color: payment.paymentMethod === 'upi_razorpay' ? '#38bdf8' : '#fbbf24',
                                  border: '1px solid rgba(255,255,255,0.12)',
                                  fontSize: '0.68rem',
                                }}
                              >
                                {payment.paymentMethod === 'upi_razorpay'
                                  ? '⚡ Razorpay UPI'
                                  : payment.paymentMethod === 'upi_razorpay_test'
                                    ? '⚡ Razorpay Test'
                                    : '🧪 Sandbox UPI'}
                              </span>
                            </div>
                          )}
                        </td>

                        {/* ── Action Buttons ── */}
                        <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                          {isFullPaid ? (
                            <Button
                              variant="outline-danger"
                              size="sm"
                              className="rounded-3 py-1 px-2"
                              disabled={busyFull === 'unpaid'}
                              onClick={() => setResetTarget(member)}
                              style={{ fontSize: '0.78rem' }}
                              title="Reset all weeks to unpaid"
                            >
                              {busyFull === 'unpaid' ? (
                                <Spinner animation="border" size="sm" />
                              ) : (
                                <><FaTimes className="me-1" /> Mark Unpaid</>
                              )}
                            </Button>
                          ) : (
                            <div className="d-flex justify-content-center gap-1">
                              <Button
                                variant="success"
                                size="sm"
                                className="rounded-3 fw-semibold py-1 px-2"
                                disabled={busyFull === 'full-paid'}
                                onClick={() => handleMarkPaid(member)}
                                style={{ fontSize: '0.78rem' }}
                                title="Pay full month directly (all 4 weeks = ₹100)"
                              >
                                {busyFull === 'full-paid' ? (
                                  <Spinner animation="border" size="sm" />
                                ) : (
                                  <><FaCheck className="me-1" /> Pay ₹100</>
                                )}
                              </Button>
                              {isPartial && (
                                <Button
                                  variant="outline-secondary"
                                  size="sm"
                                  className="rounded-3 py-1 px-2"
                                  onClick={() => setResetTarget(member)}
                                  style={{ fontSize: '0.78rem' }}
                                  title="Reset to 0"
                                >
                                  Reset
                                </Button>
                              )}
                            </div>
                          )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            </>
          )}
        </div>

      {/* Accessible Confirm Unpaid Modal */}
      <Modal show={Boolean(resetTarget)} onHide={() => setResetTarget(null)} centered contentClassName="dark-card text-white border" style={{ borderColor: '#1f293d' }}>
        <Modal.Header closeButton closeVariant="white" style={{ borderColor: '#1f293d', background: '#0b101c' }}>
          <Modal.Title className="text-warning fw-bold fs-5">Reset Payment Status?</Modal.Title>
        </Modal.Header>
        <Modal.Body style={{ background: '#111827' }}>
          Reset <strong>{resetTarget?.name}</strong>&apos;s {MONTH_NAMES[selectedMonth - 1]} {selectedYear} contribution to <strong>UNPAID (₹0)</strong>?
        </Modal.Body>
        <Modal.Footer style={{ borderColor: '#1f293d', background: '#0b101c' }}>
          <Button variant="outline-secondary" size="sm" onClick={() => setResetTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" onClick={confirmMarkUnpaid}>
            Confirm Reset to Unpaid
          </Button>
        </Modal.Footer>
      </Modal>

      <GatewaySetupModal
        show={showGatewayModal}
        onHide={() => setShowGatewayModal(false)}
      />

      <EmailReminderModal
        show={showEmailModal}
        onHide={() => setShowEmailModal(false)}
        members={members}
        paymentMap={paymentMap}
        initialCampaign={emailCampaign}
        onAutoRunComplete={(res) => setAutoEmailStatus(res)}
      />
    </AdminShell>
  );
}
