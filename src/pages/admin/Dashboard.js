import React, { useState, useEffect } from 'react';
import { Row, Col, Button, Badge, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import {
  Chart as ChartJS,
  CategoryScale, LinearScale, BarElement,
  Title, Tooltip, Legend
} from 'chart.js';
import { Bar } from 'react-chartjs-2';
import AdminShell from './AdminShell';
import { subscribeToMembers } from '../../services/memberService';
import {
  subscribeToAllPayments,
  subscribeToAllTransactions,
  getMonthlyTotals
} from '../../services/paymentService';
import { getCurrentWeekSchedule, evaluateMemberDueStatus } from '../../services/dueScheduleService';
import { runAutomaticEmailScheduler } from '../../services/emailReminderService';
import {
  FaUsers, FaUserCheck, FaMoneyBillWave,
  FaChartLine, FaClock, FaUserPlus,
  FaBell, FaExclamationTriangle, FaRobot,
  FaCreditCard, FaWallet, FaReceipt
} from 'react-icons/fa';
import { formatDate } from '../../utils/formatters';

ChartJS.register(CategoryScale, LinearScale, BarElement, Title, Tooltip, Legend);

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function AdminStatCard({ icon, label, value, color, subtitle }) {
  return (
    <div className="kpi-card h-100 p-3 p-sm-4 text-center">
      <div
        className="mx-auto mb-2 mb-sm-3"
        style={{
          width: 48, height: 48, borderRadius: 12,
          background: `${color}14`,
          border: `1px solid ${color}33`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color, fontSize: '1.35rem'
        }}
      >
        {icon}
      </div>
      <div>
        <div className="tabular-nums" style={{ fontSize: 'clamp(1.35rem, 3.2vw, 1.8rem)', fontWeight: 800, color: 'var(--brand-navy)', lineHeight: 1.15 }}>
          {value}
        </div>
        <div className="fw-semibold mt-1" style={{ color: 'var(--text-primary)', fontSize: '0.84rem' }}>{label}</div>
        {subtitle && (
          <div className="text-truncate mt-1" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {subtitle}
          </div>
        )}
      </div>
      {/* Top indicator line */}
      <div
        style={{
          position: 'absolute', top: 0, left: 0, right: 0, height: 3,
          background: color
        }}
      />
    </div>
  );
}

export default function Dashboard() {
  const now = new Date();
  const [allMembers, setAllMembers] = useState([]);
  const [payments, setPayments] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [chartData, setChartData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedMonth] = useState(now.getMonth() + 1);
  const [selectedYear] = useState(now.getFullYear());
  const [autoEmailStatus, setAutoEmailStatus] = useState(null);

  useEffect(() => {
    const unsub1 = subscribeToMembers((data) => {
      setAllMembers(data);
      setLoading(false);
    });
    const unsub2 = subscribeToAllPayments((data) => {
      setPayments(data);
    });
    const unsub3 = subscribeToAllTransactions((rows) => {
      setTransactions(rows);
    });
    return () => { unsub1(); unsub2(); unsub3(); };
  }, []);

  const members = allMembers.filter((m) => m.isActive);

  useEffect(() => {
    getMonthlyTotals(12).then((data) => {
      setChartData({
        labels: data.map((d) => d.label),
        datasets: [{
          label: 'Collections (₹)',
          data: data.map((d) => d.total),
          backgroundColor: 'rgba(118, 43, 55, 0.85)',
          hoverBackgroundColor: '#172B46',
          borderColor: '#762B37',
          borderWidth: 1.5,
          borderRadius: 8,
        }],
      });
    });
  }, []);

  // Compute accurate metrics
  const totalMembersCount = allMembers.length;
  const totalActiveMembers = members.length;
  const totalCollectedAllTime = payments.reduce((sum, p) => sum + (p.amount || (p.isPaid ? 100 : 0)), 0);

  const capturedTxs = transactions.filter((t) => String(t.status || '').toLowerCase() === 'captured');
  const totalOnlineFromTxs = capturedTxs.reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const totalOnlinePayments = totalOnlineFromTxs > 0
    ? totalOnlineFromTxs
    : payments
      .filter((p) => p.paymentMethod && p.paymentMethod !== 'manual')
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const totalManualCollections = Math.max(0, totalCollectedAllTime - totalOnlinePayments);

  const thisMonthPayments = payments.filter(
    (p) => p.month === selectedMonth && p.year === selectedYear
  );
  const collectedThisMonth = thisMonthPayments.reduce((sum, p) => sum + (p.amount || (p.isPaid ? 100 : 0)), 0);
  const targetThisMonth = totalActiveMembers * 100;
  const pendingThisMonth = Math.max(0, targetThisMonth - collectedThisMonth);

  const weekSchedule = getCurrentWeekSchedule();
  const thisMonthPayMap = {};
  thisMonthPayments.forEach((p) => { thisMonthPayMap[p.memberId] = p; });

  const pendingCurrentWeekMembers = members.filter((m) => {
    const pay = thisMonthPayMap[m.memberId];
    return !evaluateMemberDueStatus(pay).isCurrentWeekPaid;
  });

  // Trigger automatic weekly/2-day email check on Dashboard load when configured
  useEffect(() => {
    if (loading || members.length === 0) return;
    let active = true;
    const payMap = {};
    payments
      .filter((p) => p.month === selectedMonth && p.year === selectedYear)
      .forEach((p) => { payMap[p.memberId] = p; });

    runAutomaticEmailScheduler({ members, paymentMap: payMap }).then((res) => {
      if (active) setAutoEmailStatus(res);
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, members.length, payments.length]);

  const recentPayments = payments
    .filter((p) => (p.amount && p.amount > 0) || p.isPaid)
    .sort((a, b) => {
      const ta = a.paidDate?.toDate ? a.paidDate.toDate().getTime() : (a.paidDate ? new Date(a.paidDate).getTime() : 0);
      const tb = b.paidDate?.toDate ? b.paidDate.toDate().getTime() : (b.paidDate ? new Date(b.paidDate).getTime() : 0);
      return tb - ta;
    })
    .slice(0, 8);

  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#172B46',
        titleColor: '#DFC98E',
        bodyColor: '#FFFFFF',
        borderColor: '#C3A15C',
        borderWidth: 1,
        padding: 12,
        callbacks: {
          label: (ctx) => ` ₹${ctx.parsed.y.toLocaleString()} Collected`,
        },
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        ticks: {
          color: '#434B56',
          callback: (v) => `₹${v}`
        },
        grid: { color: 'rgba(23, 43, 70, 0.08)' },
      },
      x: {
        ticks: { color: '#434B56', font: { size: 11 } },
        grid: { display: false }
      },
    },
  };

  return (
    <AdminShell
      activeKey="dashboard"
      headerTitle="Admin Dashboard"
      headerSubtitle={`Overview & collection metrics for ${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`}
      headerActions={
        <div className="d-flex flex-wrap gap-2">
          <Button as={Link} to="/admin/members" className="btn-academic-outline px-3 py-2 btn-sm fw-semibold d-inline-flex align-items-center gap-2" style={{ minHeight: 38 }}>
            <FaUserPlus /> Add Member
          </Button>
          <Button as={Link} to="/admin/payments" className="btn-academic-gold px-3 py-2 btn-sm d-inline-flex align-items-center gap-2" style={{ minHeight: 38 }}>
            <FaMoneyBillWave /> Manage Payments
          </Button>
        </div>
      }
    >
      {loading ? (
        <div className="ui-empty-state">
          <Spinner animation="border" style={{ color: 'var(--brand-maroon)' }} />
          <p className="mt-2 mb-0 small" style={{ color: 'var(--text-muted)' }}>Loading association metrics…</p>
        </div>
      ) : (
        <>
          {/* ── Weekly Due Countdown & Email Reminder Callout ── */}
          <div
            className="surface-card p-3 p-sm-4 mb-4 d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3"
            style={{
              borderColor: weekSchedule.isEndingSoon && pendingCurrentWeekMembers.length > 0
                ? 'rgba(180, 35, 24, 0.45)'
                : 'rgba(195, 161, 92, 0.55)',
              background: weekSchedule.isEndingSoon && pendingCurrentWeekMembers.length > 0
                ? '#FEF2F2'
                : '#FFFFFF',
            }}
          >
            <div className="d-flex align-items-start gap-3">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0 mt-1"
                style={{
                  width: 40,
                  height: 40,
                  background: weekSchedule.isEndingSoon ? 'rgba(180, 35, 24, 0.12)' : 'rgba(23, 43, 70, 0.08)',
                  color: weekSchedule.isEndingSoon ? 'var(--status-danger)' : 'var(--brand-navy)',
                }}
              >
                {weekSchedule.isEndingSoon ? <FaExclamationTriangle size={18} /> : <FaBell size={18} />}
              </div>
              <div>
                <div className="d-flex align-items-center gap-2 flex-wrap mb-1">
                  <span className="fw-bold" style={{ color: 'var(--brand-navy)' }}>
                    {weekSchedule.currentWeek.label} Weekly Due ({weekSchedule.currentWeek.rangeLabel})
                  </span>
                  <Badge bg={weekSchedule.isEndingSoon ? 'danger' : 'warning'} text={weekSchedule.isEndingSoon ? 'white' : 'dark'}>
                    {weekSchedule.daysRemaining === 0
                      ? 'Ends TODAY'
                      : `${weekSchedule.daysRemaining} day${weekSchedule.daysRemaining > 1 ? 's' : ''} left`}
                  </Badge>
                  {autoEmailStatus && (
                    <Badge
                      bg={
                        autoEmailStatus.status === 'dispatched_server' ||
                          autoEmailStatus.status === 'dispatched_emailjs' ||
                          autoEmailStatus.status === 'up_to_date'
                          ? 'success'
                          : 'light'
                      }
                      text={autoEmailStatus.status === 'dispatched_server' || autoEmailStatus.status === 'dispatched_emailjs' || autoEmailStatus.status === 'up_to_date' ? 'white' : 'dark'}
                      className="border"
                      style={{ fontSize: '0.7rem' }}
                    >
                      {autoEmailStatus.sentCount > 0 ? (
                        <><FaRobot className="me-1" /> Auto-Sent {autoEmailStatus.sentCount}</>
                      ) : autoEmailStatus.status === 'up_to_date' ? (
                        <><FaRobot className="me-1" /> Auto-Emails Up To Date</>
                      ) : (
                        <><FaRobot className="me-1" /> Auto-Scheduler Ready</>
                      )}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="small" style={{ color: '#94a3b8' }}>
                <strong>{pendingCurrentWeekMembers.length}</strong> active member(s) haven't cleared {weekSchedule.currentWeek.label} (₹25) yet
                {weekSchedule.isEndingSoon
                  ? ' — within 2-day auto-reminder window!'
                  : ` • 2-day auto-reminder opens ${weekSchedule.warningStartsLabel}.`}
              </div>
            </div>
            <Button
              as={Link}
              to="/admin/payments"
              variant={weekSchedule.isEndingSoon ? 'danger' : 'outline-warning'}
              size="sm"
              className="rounded-pill px-3 py-2 fw-semibold d-inline-flex align-items-center gap-2 flex-shrink-0"
            >
              <FaRobot /> Auto-Email &amp; Payments →
            </Button>
          </div>

          {/* ── Stat Cards Grid (6 Required Cards) ── */}
          <Row className="g-2 g-sm-3 mb-4">
            <Col xs={6} md={4}>
              <AdminStatCard
                icon={<FaUsers />}
                label="Total Members"
                value={totalMembersCount}
                color="#172B46"
                subtitle="Enrolled roster"
              />
            </Col>

            <Col xs={6} md={4}>
              <AdminStatCard
                icon={<FaUserCheck />}
                label="Active Members"
                value={totalActiveMembers}
                color="#34463C"
                subtitle="Active contributors"
              />
            </Col>

            <Col xs={6} md={4}>
              <AdminStatCard
                icon={<FaMoneyBillWave />}
                label="Total Contributions"
                value={`₹${totalCollectedAllTime.toLocaleString()}`}
                color="#2D6A4F"
                subtitle={`₹${collectedThisMonth.toLocaleString()} this month`}
              />
            </Col>

            <Col xs={6} md={4}>
              <AdminStatCard
                icon={<FaCreditCard />}
                label="Total Online Payments"
                value={`₹${totalOnlinePayments.toLocaleString()}`}
                color="#1D4ED8"
                subtitle={`${capturedTxs.length} verified Razorpay txns`}
              />
            </Col>

            <Col xs={6} md={4}>
              <AdminStatCard
                icon={<FaWallet />}
                label="Manual Cash Collections"
                value={`₹${totalManualCollections.toLocaleString()}`}
                color="#9C7A33"
                subtitle="Offline / Admin marked"
              />
            </Col>

            <Col xs={6} md={4}>
              <AdminStatCard
                icon={<FaClock />}
                label="Pending Contributions"
                value={`₹${pendingThisMonth.toLocaleString()}`}
                color="#762B37"
                subtitle={`${pendingCurrentWeekMembers.length} pending current week`}
              />
            </Col>
          </Row>

          {/* ── Charts & Recent Activity Row ── */}
          <Row className="g-3 g-md-4">
            <Col lg={8}>
              <div className="surface-card p-3 p-sm-4 h-100">
                <div className="d-flex justify-content-between align-items-center mb-3 mb-sm-4 flex-wrap gap-2">
                  <div>
                    <h5 className="fw-bold mb-1" style={{ fontSize: 'clamp(1rem, 2.5vw, 1.15rem)', color: 'var(--brand-navy)' }}>
                      <FaChartLine className="me-2" style={{ color: 'var(--brand-maroon)' }} />Monthly Collections
                    </h5>
                    <small style={{ color: 'var(--text-muted)' }}>Real-time alumni collection trends</small>
                  </div>
                  <span
                    className="badge px-3 py-1 rounded-pill"
                    style={{ background: 'rgba(195, 161, 92, 0.18)', color: 'var(--brand-navy)', fontWeight: 700 }}
                  >
                    ₹100 / Member
                  </span>
                </div>

                <div style={{ height: 260 }}>
                  {chartData ? (
                    <Bar data={chartData} options={chartOptions} />
                  ) : (
                    <div className="d-flex align-items-center justify-content-center h-100" style={{ color: 'var(--text-muted)' }}>
                      Loading chart metrics…
                    </div>
                  )}
                </div>
              </div>
            </Col>

            <Col lg={4}>
              <div className="surface-card p-3 p-sm-4 h-100">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h5 className="fw-bold mb-0 d-inline-flex align-items-center gap-2" style={{ fontSize: 'clamp(1rem, 2.5vw, 1.15rem)', color: 'var(--brand-navy)' }}>
                    <FaClock style={{ color: 'var(--brand-maroon)' }} /> Recent Payments
                  </h5>
                  <Link to="/admin/transactions" className="small text-decoration-none fw-semibold d-inline-flex align-items-center gap-1" style={{ color: 'var(--brand-maroon)' }}>
                    <FaReceipt size={12} /> Txn History →
                  </Link>
                </div>

                {recentPayments.length === 0 ? (
                  <div className="ui-empty-state">
                    <FaReceipt size={28} className="opacity-50 mb-2" />
                    <p className="mb-0 small">No payments recorded yet</p>
                  </div>
                ) : (
                  <div className="d-flex flex-column gap-2 overflow-auto" style={{ maxHeight: 260 }}>
                    {recentPayments.map((p) => {
                      const paidDate = formatDate(p.paidDate);
                      return (
                        <div
                          key={p.id}
                          className="ui-surface-subcard p-2 px-3 rounded-3 d-flex align-items-center justify-content-between"
                        >
                          <div className="overflow-hidden me-2">
                            <div className="fw-semibold text-truncate small" style={{ color: 'var(--brand-navy)' }}>
                              {p.memberName || p.memberId}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                              {MONTH_NAMES[(p.month || 1) - 1]} {p.year} • {paidDate}
                            </div>
                          </div>
                          <span className="badge-paid px-2 py-1 small fw-bold flex-shrink-0 tabular-nums">
                            +₹{p.amount || 100}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </Col>
          </Row>
        </>
      )}
    </AdminShell>
  );
}
