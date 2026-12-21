import React, { useState, useEffect } from 'react';
import {
  Row, Col, Table, Button, Form,
  Alert, Spinner, InputGroup, Modal
} from 'react-bootstrap';
import AdminShell from './AdminShell';
import LoadingSpinner from '../../components/LoadingSpinner';
import { subscribeToActiveMembers } from '../../services/memberService';
import {
  subscribeToMonthPayments,
  recordVoluntaryContribution,
  markUnpaid,
  MAX_VOLUNTARY_AMOUNT
} from '../../services/paymentService';
import { FaCheck, FaTimes, FaSearch, FaPlus } from 'react-icons/fa';
import { formatINR } from '../../utils/formatters';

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
  const [cashTarget, setCashTarget] = useState(null);
  const [cashAmount, setCashAmount] = useState('100');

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

  // Open modal to record any voluntary cash amount
  function openCashModal(member) {
    setActionErr('');
    setCashAmount('100');
    setCashTarget(member);
  }

  async function confirmRecordCash(e) {
    e.preventDefault();
    if (!cashTarget) return;
    const member = cashTarget;
    const parsed = Math.round(Number(cashAmount || 0));
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > MAX_VOLUNTARY_AMOUNT) {
      setActionErr(`Please enter a valid cash amount between ₹1 and ₹${MAX_VOLUNTARY_AMOUNT.toLocaleString()}.`);
      return;
    }
    setActionErr('');
    setActionLoading((prev) => ({ ...prev, [member.memberId]: 'record' }));
    try {
      await recordVoluntaryContribution(member.memberId, member.name, selectedMonth, selectedYear, parsed, 'add');
      showSuccess(`Recorded ₹${parsed.toLocaleString()} voluntary cash contribution for ${member.name} (${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}).`);
      setCashTarget(null);
    } catch (err) {
      setActionErr('Error: ' + err.message);
    } finally {
      setActionLoading((prev) => ({ ...prev, [member.memberId]: null }));
    }
  }

  // Reset to ₹0 via accessible Modal
  async function confirmMarkUnpaid() {
    if (!resetTarget) return;
    const member = resetTarget;
    setActionErr('');
    setActionLoading((prev) => ({ ...prev, [member.memberId]: 'unpaid' }));
    try {
      await markUnpaid(member.memberId, member.name, selectedMonth, selectedYear);
      showSuccess(`${member.name}'s ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear} entry reset to ₹0.`);
      setResetTarget(null);
    } catch (err) {
      setActionErr('Error: ' + err.message);
      setResetTarget(null);
    } finally {
      setActionLoading((prev) => ({ ...prev, [member.memberId]: null }));
    }
  }

  const rows = members
    .filter((m) => {
      const q = search.toLowerCase();
      return !q || m.name?.toLowerCase().includes(q) || m.memberId?.toLowerCase().includes(q);
    })
    .filter((m) => {
      const p = paymentMap[m.memberId];
      const contributed = Boolean(p && (p.isPaid || Number(p.amount || 0) > 0));

      if (filterStatus === 'all') return true;
      if (filterStatus === 'paid') return contributed;
      if (filterStatus === 'unpaid') return !contributed;
      return true;
    });

  // Calculate accurate metrics
  const contributedMembers = members.filter((m) => {
    const p = paymentMap[m.memberId];
    return p && (p.isPaid || Number(p.amount || 0) > 0);
  });
  const unpaidMembers = members.filter((m) => {
    const p = paymentMap[m.memberId];
    return !p || (!p.isPaid && (!p.amount || Number(p.amount) === 0));
  });

  const totalCollectedThisMonth = members.reduce((sum, m) => {
    const p = paymentMap[m.memberId];
    return sum + (p ? (p.amount || 0) : 0);
  }, 0);

  return (
    <AdminShell
      activeKey="payments"
      headerTitle="Contribution Management"
      headerSubtitle={`Track & record voluntary self-interest contributions for ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear} (Manual Cash & Razorpay)`}
      headerActions={
        <span
          className="badge-paid px-3 py-2 fw-bold tabular-nums"
          style={{ fontSize: '0.82rem' }}
        >
          ₹{totalCollectedThisMonth.toLocaleString()} Collected
        </span>
      }
    >
      {actionMsg && (
        <Alert variant="success" className="mb-3 py-2 d-flex align-items-center gap-2" dismissible onClose={() => setActionMsg('')}>
          <FaCheck className="flex-shrink-0" />
          <span>{actionMsg}</span>
        </Alert>
      )}
      {actionErr && (
        <Alert variant="danger" className="mb-3 py-2" dismissible onClose={() => setActionErr('')} role="alert">
          {actionErr}
        </Alert>
      )}

      {/* ── Summary Stats (4 Cards) ── */}
      <Row className="g-2 g-sm-3 mb-4">
        <Col xs={6} md={3}>
          <div className="stat-box-modern">
            <div className="fw-bolder fs-3 tabular-nums mb-1" style={{ color: 'var(--brand-navy)' }}>{members.length}</div>
            <div className="small fw-semibold" style={{ color: 'var(--text-muted)' }}>Active Members</div>
          </div>
        </Col>
        <Col xs={6} md={3}>
          <div className="stat-box-modern">
            <div className="fw-bolder fs-3 tabular-nums mb-1" style={{ color: 'var(--brand-forest)' }}>{contributedMembers.length}</div>
            <div className="small fw-semibold" style={{ color: 'var(--text-muted)' }}>Contributed</div>
          </div>
        </Col>
        <Col xs={6} md={3}>
          <div className="stat-box-modern">
            <div className="fw-bolder fs-3 tabular-nums mb-1" style={{ color: 'var(--text-muted)' }}>{unpaidMembers.length}</div>
            <div className="small fw-semibold" style={{ color: 'var(--text-muted)' }}>Not Contributed</div>
          </div>
        </Col>
        <Col xs={6} md={3}>
          <div className="stat-box-modern">
            <div className="fw-bolder fs-3 tabular-nums" style={{ color: 'var(--brand-navy)' }}>
              ₹{totalCollectedThisMonth.toLocaleString()}
            </div>
            <div className="small fw-semibold tabular-nums" style={{ color: 'var(--text-muted)' }}>
              Voluntary Contributions
            </div>
          </div>
        </Col>
      </Row>

      {/* ── Filters ── */}
      <div className="surface-card p-3 p-sm-4 mb-4">
        <Row className="g-3 align-items-end">
          <Col xs={12} md={4}>
            <Form.Label className="fw-semibold small">Search Member</Form.Label>
            <InputGroup>
              <InputGroup.Text>
                <FaSearch style={{ color: 'var(--brand-maroon)' }} />
              </InputGroup.Text>
              <Form.Control
                placeholder="Name or Member ID…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </InputGroup>
          </Col>
          <Col xs={6} md={3}>
            <Form.Label className="fw-semibold small">Month</Form.Label>
            <Form.Select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
            >
              {MONTH_NAMES.map((m, i) => (
                <option key={i} value={i + 1}>{m}</option>
              ))}
            </Form.Select>
          </Col>
          <Col xs={6} md={2}>
            <Form.Label className="fw-semibold small">Year</Form.Label>
            <Form.Select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
            >
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </Form.Select>
          </Col>
          <Col xs={12} md={3}>
            <Form.Label className="fw-semibold small">Filter</Form.Label>
            <Form.Select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="all">All ({members.length})</option>
              <option value="paid">Contributed ({contributedMembers.length})</option>
              <option value="unpaid">Optional / Not Contributed ({unpaidMembers.length})</option>
            </Form.Select>
          </Col>
        </Row>
      </div>

      {/* ── Table ── */}
      <div className="surface-card">
        <div className="ui-table-header d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span className="fw-bold text-white" style={{ fontSize: '0.96rem' }}>
            Voluntary Contributions — {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
          </span>
          <small>Record any voluntary cash amount or review online Razorpay receipts</small>
        </div>
        {loading ? (
          <LoadingSpinner variant="inline" message="Loading monthly contributions…" />
        ) : rows.length === 0 ? (
          <div className="ui-empty-state small">
            No active members match your filter criteria.
          </div>
        ) : (
          <>
            {/* Mobile Payment Cards */}
            <div className="d-md-none p-3 d-flex flex-column gap-3">
              {rows.map((member) => {
                const payment = paymentMap[member.memberId];
                const amountPaid = Number(payment?.amount || (payment?.isPaid ? 100 : 0));
                const hasContributed = amountPaid > 0 || Boolean(payment?.isPaid);
                const rowBusy = actionLoading[member.memberId];

                return (
                  <div
                    key={`mob-pm-${member.id}`}
                    className="ui-surface-subcard p-3 rounded-3"
                  >
                    <div className="d-flex justify-content-between align-items-start gap-2 mb-3">
                      <div>
                        <div className="fw-bold" style={{ color: 'var(--brand-navy)' }}>{member.name}</div>
                        <code style={{ color: 'var(--brand-maroon)', fontSize: '0.75rem', fontWeight: 600 }}>{member.memberId}</code>
                      </div>
                      <div className="text-end">
                        <div className="fw-bold tabular-nums" style={{ color: hasContributed ? 'var(--brand-forest)' : 'var(--text-muted)' }}>
                          {formatINR(amountPaid)}
                        </div>
                        {hasContributed ? (
                          <span className="badge-paid" style={{ fontSize: '0.7rem' }}>Contributed</span>
                        ) : (
                          <span className="badge-pending" style={{ fontSize: '0.7rem' }}>Voluntary</span>
                        )}
                      </div>
                    </div>

                    <div className="d-flex gap-2">
                      <Button
                        variant="success"
                        size="sm"
                        className="flex-grow-1 fw-semibold"
                        style={{ minHeight: 40 }}
                        disabled={Boolean(rowBusy)}
                        onClick={() => openCashModal(member)}
                      >
                        <FaPlus className="me-1" /> Record Cash
                      </Button>
                      {hasContributed && (
                        <Button
                          variant="outline-danger"
                          size="sm"
                          style={{ minHeight: 40 }}
                          disabled={rowBusy === 'unpaid'}
                          onClick={() => setResetTarget(member)}
                        >
                          <FaTimes className="me-1" /> Reset
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="table-responsive ui-table-scroll d-none d-md-block">
              <Table hover className="table-dark-custom mb-0 align-middle">
                <thead>
                  <tr>
                    <th style={{ width: 44 }}>#</th>
                    <th>Member ID</th>
                    <th style={{ minWidth: 180 }}>Name</th>
                    <th className="text-center">Amount Paid</th>
                    <th className="text-center">Contribution</th>
                    <th className="text-center" style={{ minWidth: 190 }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((member, idx) => {
                    const payment = paymentMap[member.memberId];
                    const amountPaid = Number(payment?.amount || (payment?.isPaid ? 100 : 0));
                    const hasContributed = amountPaid > 0 || Boolean(payment?.isPaid);
                    const rowBusy = actionLoading[member.memberId];

                    return (
                      <tr key={member.id}>
                        <td>{idx + 1}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <code style={{ color: 'var(--brand-maroon)', background: 'rgba(118, 43, 55, 0.08)', padding: '3px 8px', borderRadius: 6, fontSize: '0.82rem', fontWeight: 600 }}>
                            {member.memberId}
                          </code>
                        </td>
                        <td className="fw-semibold" style={{ color: 'var(--brand-navy)' }}>
                          <div>{member.name}</div>
                          {member.batch && <small style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Batch: {member.batch}</small>}
                        </td>

                        {/* ── Amount Paid ── */}
                        <td className="text-center fw-bold tabular-nums" style={{ color: hasContributed ? 'var(--brand-forest)' : 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {formatINR(amountPaid)}
                        </td>

                        {/* ── Overall Status ── */}
                        <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                          <div>
                            {hasContributed ? (
                              <span className="badge-paid" style={{ fontSize: '0.75rem' }}>Contributed</span>
                            ) : (
                              <span className="badge-pending" style={{ fontSize: '0.75rem' }}>Voluntary</span>
                            )}
                          </div>
                          {payment?.paymentMethod && payment.paymentMethod !== 'manual' && (
                            <div className="mt-1" title={payment.razorpayPaymentId || ''}>
                              <span
                                className="badge"
                                style={{
                                  background: 'rgba(23, 43, 70, 0.08)',
                                  color: 'var(--brand-navy)',
                                  border: '1px solid var(--border-input)',
                                  fontSize: '0.68rem',
                                }}
                              >
                                {payment.paymentMethod === 'upi_razorpay' || String(payment.paymentMethod).startsWith('razorpay')
                                  ? 'Razorpay'
                                  : payment.paymentMethod === 'upi_razorpay_test'
                                    ? 'Razorpay Test'
                                    : 'Online'}
                              </span>
                            </div>
                          )}
                        </td>

                        {/* ── Action Buttons ── */}
                        <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                          <div className="d-flex justify-content-center gap-2">
                            <Button
                              variant="success"
                              size="sm"
                              className="rounded-3 fw-semibold py-1 px-2"
                              disabled={Boolean(rowBusy)}
                              onClick={() => openCashModal(member)}
                              style={{ fontSize: '0.78rem' }}
                              title="Record a voluntary cash contribution"
                            >
                              {rowBusy === 'record' ? (
                                <Spinner animation="border" size="sm" />
                              ) : (
                                <><FaPlus className="me-1" /> Record Cash</>
                              )}
                            </Button>
                            {hasContributed && (
                              <Button
                                variant="outline-danger"
                                size="sm"
                                className="rounded-3 py-1 px-2"
                                disabled={rowBusy === 'unpaid'}
                                onClick={() => setResetTarget(member)}
                                style={{ fontSize: '0.78rem' }}
                                title="Reset month contribution to ₹0"
                              >
                                {rowBusy === 'unpaid' ? (
                                  <Spinner animation="border" size="sm" />
                                ) : (
                                  <><FaTimes className="me-1" /> Reset</>
                                )}
                              </Button>
                            )}
                          </div>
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

      {/* Record Voluntary Cash Modal */}
      <Modal show={Boolean(cashTarget)} onHide={() => setCashTarget(null)} centered>
        <Form onSubmit={confirmRecordCash}>
          <Modal.Header closeButton closeVariant="white">
            <Modal.Title className="fw-bold fs-5 text-white">Record Voluntary Cash Contribution</Modal.Title>
          </Modal.Header>
          <Modal.Body>
            <p className="small text-muted mb-3">
              Add a voluntary cash contribution for <strong>{cashTarget?.name}</strong> ({cashTarget?.memberId}) for{' '}
              <strong>{MONTH_NAMES[selectedMonth - 1]} {selectedYear}</strong>.
            </p>
            <Form.Group className="mb-3" controlId="admin-cash-amount">
              <Form.Label className="small fw-semibold">Cash Amount (₹)</Form.Label>
              <InputGroup>
                <InputGroup.Text>₹</InputGroup.Text>
                <Form.Control
                  type="number"
                  min={1}
                  max={MAX_VOLUNTARY_AMOUNT}
                  step={1}
                  required
                  value={cashAmount}
                  onChange={(e) => setCashAmount(e.target.value)}
                />
              </InputGroup>
            </Form.Group>
            <div className="d-flex flex-wrap gap-2">
              {[50, 100, 250, 500, 1000].map((amt) => (
                <Button
                  key={amt}
                  type="button"
                  size="sm"
                  variant={Number(cashAmount) === amt ? 'dark' : 'outline-secondary'}
                  onClick={() => setCashAmount(String(amt))}
                >
                  ₹{amt}
                </Button>
              ))}
            </div>
          </Modal.Body>
          <Modal.Footer>
            <Button variant="outline-secondary" size="sm" onClick={() => setCashTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="success" size="sm" className="fw-semibold">
              <FaCheck className="me-1" /> Save ₹{Number(cashAmount || 0).toLocaleString()} Cash Entry
            </Button>
          </Modal.Footer>
        </Form>
      </Modal>

      {/* Accessible Confirm Reset Modal */}
      <Modal show={Boolean(resetTarget)} onHide={() => setResetTarget(null)} centered>
        <Modal.Header closeButton closeVariant="white">
          <Modal.Title className="fw-bold fs-5 text-white">Reset Contribution Record?</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          Reset <strong>{resetTarget?.name}</strong>&apos;s {MONTH_NAMES[selectedMonth - 1]} {selectedYear} contribution record to <strong>₹0</strong>?
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" size="sm" onClick={() => setResetTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" onClick={confirmMarkUnpaid}>
            Confirm Reset to ₹0
          </Button>
        </Modal.Footer>
      </Modal>
    </AdminShell>
  );
}
