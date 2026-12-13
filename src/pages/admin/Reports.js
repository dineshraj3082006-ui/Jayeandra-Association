import React, { useState, useEffect } from 'react';
import { Row, Col, Table, Button, Form, Spinner } from 'react-bootstrap';
import AdminShell from './AdminShell';
import { subscribeToAllPayments } from '../../services/paymentService';
import { FaDownload } from 'react-icons/fa';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function Reports() {
  const now = new Date();
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());

  const years = [];
  for (let y = now.getFullYear(); y >= now.getFullYear() - 4; y--) years.push(y);

  useEffect(() => {
    const unsub = subscribeToAllPayments((data) => {
      setPayments(data);
      setLoading(false);
    });
    return unsub;
  }, []);

  // Compute yearly breakdown
  const yearPayments = payments.filter((p) => p.year === selectedYear && (p.isPaid || (p.amount && p.amount > 0)));

  const monthlyReport = MONTH_NAMES.map((monthName, idx) => {
    const monthNum = idx + 1;
    const paidInMonth = yearPayments.filter((p) => p.month === monthNum);
    const amount = paidInMonth.reduce((acc, p) => acc + (p.amount || (p.isPaid ? 100 : 0)), 0);
    return {
      month: monthName,
      monthNum,
      paidCount: paidInMonth.length,
      amount,
    };
  });

  const totalYearCollections = monthlyReport.reduce((acc, r) => acc + r.amount, 0);

  function exportCSV() {
    const headers = ['Month', 'Paid Members Count', 'Total Amount (INR)'];
    const rows = monthlyReport.map((r) => [r.month, r.paidCount, r.amount]);
    const csvText = '\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jayeandra_association_report_${selectedYear}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <AdminShell
      activeKey="reports"
      headerTitle="Financial Audit & Reports"
      headerSubtitle="Annual monthly collection breakdown and CSV audit logs"
      headerActions={
        <Button
          className="btn-academic-outline d-inline-flex align-items-center gap-2 px-3 py-2 btn-sm fw-semibold"
          style={{ minHeight: 38 }}
          onClick={exportCSV}
        >
          <FaDownload /> Export CSV Audit
        </Button>
      }
    >
      {/* ── Filters ── */}
      <div className="surface-card p-3 p-sm-4 mb-4">
        <Row className="g-3 align-items-end">
          <Col xs={12} md={4}>
            <Form.Label className="fw-semibold small">Select Financial Year</Form.Label>
            <Form.Select
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
            >
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </Form.Select>
          </Col>
          <Col xs={12} md={8} className="text-start text-md-end">
            <div className="ui-surface-subcard d-inline-block p-3 px-4 rounded-3 w-100 w-sm-auto">
              <div className="small" style={{ color: 'var(--text-muted)' }}>Total {selectedYear} Collection</div>
              <div className="fs-3 fw-bold tabular-nums" style={{ color: 'var(--brand-navy)' }}>₹{totalYearCollections.toLocaleString()}</div>
            </div>
          </Col>
        </Row>
      </div>

      {/* ── Report Table ── */}
      <div className="surface-card">
        <div className="ui-table-header d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span className="fw-bold text-white" style={{ fontSize: '0.96rem' }}>Annual Summary — {selectedYear}</span>
          <small>12-Month aggregation ledger</small>
        </div>
        {loading ? (
          <div className="text-center py-5">
            <Spinner animation="border" style={{ color: 'var(--brand-maroon)' }} />
          </div>
        ) : (
          <div className="table-responsive ui-table-scroll">
            <Table hover className="table-dark-custom mb-0">
              <thead>
                <tr>
                  <th>Month</th>
                  <th className="text-center">Paid Members</th>
                  <th className="text-center">Rate</th>
                  <th className="text-end pe-3 pe-sm-4">Total Amount</th>
                </tr>
              </thead>
              <tbody>
                {monthlyReport.map((r, i) => (
                  <tr key={i}>
                    <td className="fw-semibold" style={{ whiteSpace: 'nowrap', color: 'var(--brand-navy)' }}>{r.month} {selectedYear}</td>
                    <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                      <span
                        className="badge px-3 py-1 rounded-pill tabular-nums"
                        style={{ background: 'rgba(195, 161, 92, 0.2)', color: 'var(--brand-navy)', fontWeight: 700 }}
                      >
                        {r.paidCount}
                      </span>
                    </td>
                    <td className="text-center small tabular-nums" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>₹100 / member</td>
                    <td className="text-end pe-3 pe-sm-4 fw-bold tabular-nums" style={{ whiteSpace: 'nowrap', color: 'var(--brand-forest)' }}>₹{r.amount.toLocaleString()}</td>
                  </tr>
                ))}
                <tr style={{ background: 'var(--bg-ivory-soft)', borderTop: '2px solid var(--border-input)' }}>
                  <td className="fw-bolder" style={{ whiteSpace: 'nowrap', color: 'var(--brand-navy)' }}>Full Year Cumulative</td>
                  <td className="text-center fw-bold tabular-nums" style={{ whiteSpace: 'nowrap', color: 'var(--brand-maroon)' }}>
                    {monthlyReport.reduce((acc, r) => acc + r.paidCount, 0)} contributions
                  </td>
                  <td></td>
                  <td className="text-end pe-3 pe-sm-4 fw-bolder fs-5 tabular-nums" style={{ whiteSpace: 'nowrap', color: 'var(--brand-navy)' }}>
                    ₹{totalYearCollections.toLocaleString()}
                  </td>
                </tr>
              </tbody>
            </Table>
          </div>
        )}
      </div>
    </AdminShell>
  );
}
