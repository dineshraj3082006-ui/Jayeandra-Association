import React, { useState, useEffect, useMemo } from 'react';
import { Row, Col, Table, Form, InputGroup, Button, Spinner, Badge } from 'react-bootstrap';
import AdminShell from './AdminShell';
import {
  subscribeToAllTransactions,
  subscribeToAllPayments
} from '../../services/paymentService';
import { FaSearch, FaDownload, FaReceipt } from 'react-icons/fa';
import { formatDateTime, formatINR } from '../../utils/formatters';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function TransactionHistory() {
  const [transactions, setTransactions] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  useEffect(() => {
    const unsub1 = subscribeToAllTransactions((rows) => {
      setTransactions(rows);
      setLoading(false);
    });
    const unsub2 = subscribeToAllPayments((rows) => {
      setPayments(rows);
    });
    return () => { unsub1(); unsub2(); };
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = transactions.filter((tx) => {
      const status = String(tx.status || '').toLowerCase();
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(tx.razorpay_payment_id || '').toLowerCase().includes(q) ||
        String(tx.razorpay_order_id || '').toLowerCase().includes(q) ||
        String(tx.member_id || '').toLowerCase().includes(q) ||
        String(tx.member_name || '').toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.captured_at || a.created_at || 0).getTime() - new Date(b.captured_at || b.created_at || 0).getTime();
      }
      if (sortBy === 'highest') {
        return Number(b.amount || 0) - Number(a.amount || 0);
      }
      return new Date(b.captured_at || b.created_at || 0).getTime() - new Date(a.captured_at || a.created_at || 0).getTime();
    });
    return list;
  }, [transactions, search, statusFilter, sortBy]);

  const capturedList = transactions.filter((t) => String(t.status || '').toLowerCase() === 'captured');
  const capturedVolume = capturedList.reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const failedCount = transactions.filter((t) => ['failed', 'cancelled'].includes(String(t.status || '').toLowerCase())).length;
  const manualEntriesCount = payments.filter((p) => !p.paymentMethod || p.paymentMethod === 'manual').length;

  function exportCsv() {
    if (filtered.length === 0) return;
    const headers = ['Payment ID', 'Order ID', 'Member ID', 'Member Name', 'Month', 'Year', 'Amount (INR)', 'Mode', 'Status', 'Timestamp'];
    const csvRows = filtered.map((t) => [
      t.razorpay_payment_id || '',
      t.razorpay_order_id || '',
      t.member_id || '',
      `"${String(t.member_name || '').replace(/"/g, '""')}"`,
      MONTHS[(t.month || 1) - 1] || t.month,
      t.year || '',
      t.amount || 0,
      t.mode || 'test',
      t.status || '',
      t.captured_at || t.created_at || '',
    ]);
    const csvText = '\uFEFF' + [headers.join(','), ...csvRows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `razorpay_transactions_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <AdminShell
      activeKey="transactions"
      headerTitle="Transaction History"
      headerSubtitle="Razorpay payment verification logs, receipts & audit trail"
      headerActions={
        <Button
          className="btn-academic-outline"
          size="sm"
          disabled={filtered.length === 0}
          style={{ minHeight: 40, borderRadius: 999 }}
          onClick={exportCsv}
        >
          <FaDownload /> Export Transactions CSV
        </Button>
      }
    >
      {/* Summary KPIs */}
      <Row className="g-3 mb-4">
        <Col xs={6} md={3}>
          <div className="kpi-card">
            <div className="small" style={{ color: 'var(--text-muted)' }}>Verified Online Txns</div>
            <div className="fw-bold fs-3 tabular-nums" style={{ color: 'var(--brand-forest)' }}>{capturedList.length}</div>
          </div>
        </Col>
        <Col xs={6} md={3}>
          <div className="kpi-card">
            <div className="small" style={{ color: 'var(--text-muted)' }}>Online Volume</div>
            <div className="fw-bold fs-3 tabular-nums" style={{ color: 'var(--brand-maroon)' }}>₹{capturedVolume.toLocaleString()}</div>
          </div>
        </Col>
        <Col xs={6} md={3}>
          <div className="kpi-card">
            <div className="small" style={{ color: 'var(--text-muted)' }}>Failed / Cancelled</div>
            <div className="fw-bold fs-3 tabular-nums" style={{ color: 'var(--status-danger)' }}>{failedCount}</div>
          </div>
        </Col>
        <Col xs={6} md={3}>
          <div className="kpi-card">
            <div className="small" style={{ color: 'var(--text-muted)' }}>Manual Cash Records</div>
            <div className="fw-bold fs-3 tabular-nums" style={{ color: 'var(--brand-navy)' }}>{manualEntriesCount}</div>
          </div>
        </Col>
      </Row>

      {/* Filters */}
      <div className="surface-card p-3 p-sm-4 mb-4">
        <Row className="g-3 align-items-end">
          <Col xs={12} md={6}>
            <Form.Label className="small fw-semibold">Search Transactions</Form.Label>
            <InputGroup>
              <InputGroup.Text><FaSearch style={{ color: 'var(--brand-maroon)' }} /></InputGroup.Text>
              <Form.Control
                placeholder="Payment ID, Order ID, Member ID or Name…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </InputGroup>
          </Col>
          <Col xs={6} md={3}>
            <Form.Label className="small fw-semibold">Status</Form.Label>
            <Form.Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Status ({transactions.length})</option>
              <option value="captured">Verified / Paid</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </Form.Select>
          </Col>
          <Col xs={6} md={3}>
            <Form.Label className="small fw-semibold">Sort</Form.Label>
            <Form.Select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="highest">Highest Amount</option>
            </Form.Select>
          </Col>
        </Row>
      </div>

      {/* Table */}
      <div className="surface-card">
        <div className="ui-table-header d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span className="fw-bold text-white small d-inline-flex align-items-center gap-2">
            <FaReceipt style={{ color: 'var(--brand-gold)' }} /> Online Gateway Transaction Ledger ({filtered.length})
          </span>
          <small>Verified Razorpay payments &amp; attempts</small>
        </div>

        {loading ? (
          <div className="text-center py-5">
            <Spinner animation="border" style={{ color: 'var(--brand-maroon)' }} />
          </div>
        ) : filtered.length === 0 ? (
          <div className="ui-empty-state small">
            No matching online transactions found.
          </div>
        ) : (
          <>
            {/* Mobile Transaction Cards */}
            <div className="d-md-none p-3 d-flex flex-column gap-2">
              {filtered.map((tx, idx) => {
                const st = String(tx.status || '').toLowerCase();
                return (
                  <div
                    key={`mob-tx-${tx.id || tx.razorpay_payment_id || idx}`}
                    className="ui-surface-subcard p-3 rounded-3"
                  >
                    <div className="d-flex justify-content-between align-items-start gap-2 mb-1">
                      <div className="overflow-hidden">
                        <div className="fw-bold small text-truncate" style={{ color: 'var(--brand-navy)' }}>{tx.member_name || tx.member_id}</div>
                        <code className="ui-mono-id" style={{ color: 'var(--brand-maroon)', fontSize: '0.72rem' }}>{tx.member_id}</code>
                      </div>
                      {st === 'captured' ? (
                        <span className="badge-paid" style={{ fontSize: '0.72rem' }}>Paid</span>
                      ) : st === 'cancelled' ? (
                        <span className="badge-partial" style={{ fontSize: '0.72rem' }}>Cancelled</span>
                      ) : (
                        <span className="badge-unpaid" style={{ fontSize: '0.72rem' }}>Failed</span>
                      )}
                    </div>
                    <div className="d-flex justify-content-between align-items-center my-2">
                      <span className="fw-bold fs-5 tabular-nums" style={{ color: 'var(--brand-maroon)' }}>{formatINR(tx.amount)}</span>
                      <span className="small fw-medium" style={{ color: 'var(--brand-navy)' }}>{MONTHS[(tx.month || 1) - 1]} {tx.year}</span>
                    </div>
                    <div className="small text-break" style={{ color: 'var(--text-muted)' }}>
                      Payment ID: <code className="ui-mono-id" style={{ color: st === 'captured' ? 'var(--brand-forest)' : 'var(--status-danger)' }}>{tx.razorpay_payment_id || '—'}</code>
                    </div>
                    {tx.razorpay_order_id && (
                      <div className="small text-break mt-1" style={{ color: 'var(--text-muted)' }}>Order ID: <code className="ui-mono-id">{tx.razorpay_order_id}</code></div>
                    )}
                    <div className="small mt-2" style={{ color: 'var(--text-subtle)' }}>
                      {formatDateTime(tx.captured_at || tx.created_at)}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Horizontal-Scroll Table */}
            <div className="table-responsive ui-table-scroll d-none d-md-block">
              <Table hover className="table-dark-custom table-ledger-wide mb-0 align-middle">
                <thead>
                  <tr>
                    <th className="ps-3" style={{ minWidth: 165 }}>Payment ID</th>
                    <th style={{ minWidth: 165 }}>Order ID</th>
                    <th style={{ minWidth: 145 }}>Member</th>
                    <th style={{ minWidth: 130 }}>Period</th>
                    <th style={{ minWidth: 120 }}>Weeks Covered</th>
                    <th style={{ minWidth: 95 }}>Amount</th>
                    <th style={{ minWidth: 80 }}>Mode</th>
                    <th className="text-center" style={{ minWidth: 95 }}>Status</th>
                    <th className="pe-3" style={{ minWidth: 165 }}>Date &amp; Time</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((tx, idx) => {
                    const st = String(tx.status || '').toLowerCase();
                    return (
                      <tr key={tx.id || tx.razorpay_payment_id || idx}>
                        <td className="ps-3" style={{ whiteSpace: 'nowrap' }}>
                          <code
                            className="ui-mono-id"
                            title={tx.razorpay_payment_id || ''}
                            style={{ color: st === 'captured' ? 'var(--brand-forest)' : 'var(--status-danger)' }}
                          >
                            {tx.razorpay_payment_id || '—'}
                          </code>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <code
                            className="ui-mono-id"
                            title={tx.razorpay_order_id || ''}
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {tx.razorpay_order_id || '—'}
                          </code>
                        </td>
                        <td>
                          <div className="fw-semibold small" style={{ color: 'var(--brand-navy)' }}>{tx.member_name || tx.member_id}</div>
                          <code className="ui-mono-id" style={{ color: 'var(--brand-maroon)', fontSize: '0.72rem' }}>{tx.member_id}</code>
                        </td>
                        <td className="small fw-medium" style={{ whiteSpace: 'nowrap', color: 'var(--brand-navy)' }}>
                          {MONTHS[(tx.month || 1) - 1]} {tx.year}
                        </td>
                        <td className="small" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {Array.isArray(tx.week_keys) && tx.week_keys.length === 4
                            ? 'Full Month (W1–W4)'
                            : Array.isArray(tx.week_keys) && tx.week_keys.length > 0
                              ? tx.week_keys.map((k) => k.toUpperCase()).join(', ')
                              : '—'}
                        </td>
                        <td className="fw-bold tabular-nums" style={{ color: 'var(--brand-maroon)', whiteSpace: 'nowrap' }}>
                          {formatINR(tx.amount)}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <Badge bg={tx.mode === 'live' ? 'success' : 'light'} text={tx.mode === 'live' ? 'white' : 'dark'} className={tx.mode === 'live' ? '' : 'border'} style={{ fontSize: '0.7rem' }}>
                            {tx.mode === 'live' ? 'LIVE' : 'TEST'}
                          </Badge>
                        </td>
                        <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                          {st === 'captured' ? (
                            <span className="badge-paid" style={{ fontSize: '0.72rem' }}>Paid</span>
                          ) : st === 'cancelled' ? (
                            <span className="badge-partial" style={{ fontSize: '0.72rem' }}>Cancelled</span>
                          ) : (
                            <span className="badge-unpaid" style={{ fontSize: '0.72rem' }}>Failed</span>
                          )}
                        </td>
                        <td className="pe-3 small tabular-nums" style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                          {formatDateTime(tx.captured_at || tx.created_at)}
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
    </AdminShell>
  );
}
