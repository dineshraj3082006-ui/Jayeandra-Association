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
    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `jayeandra_association_report_${selectedYear}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <AdminShell
      activeKey="reports"
      headerTitle="Financial Audit & Reports"
      headerSubtitle="Annual monthly collection breakdown and CSV audit logs"
      headerActions={
        <Button
          variant="outline-warning"
          className="d-inline-flex align-items-center gap-2 rounded-pill px-4 py-2 btn-sm fw-semibold"
          onClick={exportCSV}
        >
          <FaDownload /> Export CSV Audit
        </Button>
      }
    >
        {/* ── Filters ── */}
        <div className="dark-card p-3 p-sm-4 mb-4">
          <Row className="g-3 align-items-end">
            <Col xs={12} md={4}>
              <Form.Label className="fw-semibold small text-white">Select Financial Year</Form.Label>
              <Form.Select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                style={{ background: '#0b101c', borderColor: '#1f293d', color: '#f3f4f6' }}
              >
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </Form.Select>
            </Col>
            <Col xs={12} md={8} className="text-start text-md-end">
              <div className="d-inline-block p-3 px-4 rounded-4 w-100 w-sm-auto" style={{ background: '#0b101c', border: '1px solid #1f293d' }}>
                <div className="small" style={{ color: '#94a3b8' }}>Total {selectedYear} Collection</div>
                <div className="fs-3 fw-bolder text-gold-gradient">₹{totalYearCollections.toLocaleString()}</div>
              </div>
            </Col>
          </Row>
        </div>

        {/* ── Report Table ── */}
        <div className="dark-card overflow-hidden">
          <div className="p-3 border-bottom d-flex justify-content-between align-items-center flex-wrap gap-2" style={{ borderColor: '#1f293d !important', background: '#0e1422' }}>
            <span className="fw-bold text-white small">Annual Summary — {selectedYear}</span>
            <small style={{ color: '#94a3b8' }}>12-Month aggregation ledger</small>
          </div>
          {loading ? (
            <div className="text-center py-5">
              <Spinner animation="border" variant="warning" />
            </div>
          ) : (
            <div className="table-responsive">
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
                      <td className="fw-semibold text-white" style={{ whiteSpace: 'nowrap' }}>{r.month} {selectedYear}</td>
                      <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                        <span className="badge px-3 py-1 rounded-pill" style={{ background: 'rgba(245,158,11,0.15)', color: '#f59e0b' }}>
                          {r.paidCount}
                        </span>
                      </td>
                      <td className="text-center small" style={{ color: '#94a3b8', whiteSpace: 'nowrap' }}>₹100 / member</td>
                      <td className="text-end pe-3 pe-sm-4 fw-bold text-success" style={{ whiteSpace: 'nowrap' }}>₹{r.amount.toLocaleString()}</td>
                    </tr>
                  ))}
                  <tr style={{ background: '#0a0f1d', borderTop: '2px solid #1f293d' }}>
                    <td className="fw-bolder text-white" style={{ whiteSpace: 'nowrap' }}>Full Year Cumulative</td>
                    <td className="text-center fw-bold text-warning" style={{ whiteSpace: 'nowrap' }}>
                      {monthlyReport.reduce((acc, r) => acc + r.paidCount, 0)} contributions
                    </td>
                    <td></td>
                    <td className="text-end pe-3 pe-sm-4 fw-bolder text-gold-gradient fs-5" style={{ whiteSpace: 'nowrap' }}>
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
