import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Container, Row, Col, Table, Spinner,
  Button, Alert, Modal, ProgressBar, Badge, Form, InputGroup
} from 'react-bootstrap';
import { useNavigate, Link } from 'react-router-dom';
import { supabase } from '../../supabase';
import { toAppMember, updateOwnMemberProfile } from '../../services/memberService';
import { validateMemberProfileForm, SCHOOL_GROUPS } from '../../services/profileSchema';
import ProfessionalStatusFields from '../../components/ProfessionalStatusFields';
import MemberProfileDetailsGrid from '../../components/MemberProfileDetailsGrid';
import {
  WEEKS_LIST,
  WEEKLY_AMOUNT,
  MONTHLY_AMOUNT,
  subscribeToMemberPayments,
  getMemberTransactions
} from '../../services/paymentService';
import { useAuth } from '../../contexts/AuthContext';
import PublicNavbar from '../../components/Navbar';
import PortalShell from '../../components/PortalShell';
import UpiPaymentModal from '../../components/UpiPaymentModal';
import { fetchVerifiedPaymentStatus } from '../../services/upiGatewayService';
import { evaluateMemberDueStatus } from '../../services/dueScheduleService';
import {
  FaUserGraduate, FaIdCard, FaCalendarCheck,
  FaHistory, FaCheckCircle, FaTimesCircle,
  FaShieldAlt, FaExchangeAlt, FaArrowRight, FaClock,
  FaCreditCard, FaReceipt, FaExclamationTriangle, FaBell,
  FaTachometerAlt, FaSearch, FaChevronLeft, FaChevronRight,
  FaUsers, FaRupeeSign, FaEdit, FaSave
} from 'react-icons/fa';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function MemberDashboard() {
  const { currentUser, isAdmin, isAuthenticated, logout, refreshCurrentUser, loading: authLoading } = useAuth();
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const [memberProfile, setMemberProfile] = useState(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileForm, setProfileForm] = useState({});
  const [profileErrors, setProfileErrors] = useState({});
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileSaveMsg, setProfileSaveMsg] = useState('');
  const [profileSaveErr, setProfileSaveErr] = useState('');
  const [payments, setPayments] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeSection, setActiveSection] = useState('dashboard');

  // Selected contribution month/year navigator
  const [viewMonth, setViewMonth] = useState(currentMonth);
  const [viewYear, setViewYear] = useState(currentYear);

  // Payment History search/filter/sort
  const [txSearch, setTxSearch] = useState('');
  const [txStatusFilter, setTxStatusFilter] = useState('all');
  const [txSort, setTxSort] = useState('newest');

  // Razorpay Checkout Modal state
  const [showPayModal, setShowPayModal] = useState(false);
  const [payTarget, setPayTarget] = useState({ month: currentMonth, year: currentYear, weekKey: null });
  const [upiSuccessMsg, setUpiSuccessMsg] = useState('');

  function openProfileEditor() {
    if (!memberProfile) return;
    setProfileForm({
      name: memberProfile.name || '',
      email: memberProfile.email || '',
      phone: memberProfile.phone || '',
      dateOfBirth: memberProfile.dateOfBirth || '',
      batch: memberProfile.batch || '23-24',
      group: memberProfile.group || 'Computer Science',
      institutionName: memberProfile.institutionName || '',
      degree: memberProfile.degree || '',
      department: memberProfile.department || '',
      currentYearOfStudy: memberProfile.currentYearOfStudy || '',
      expectedGraduationYear: memberProfile.expectedGraduationYear || '',
      registerNumber: memberProfile.registerNumber || '',
      collegeLocation: memberProfile.collegeLocation || '',
      currentStatus: memberProfile.currentStatus || '',
      companyName: memberProfile.companyName || '',
      jobTitle: memberProfile.jobTitle || '',
      industry: memberProfile.industry || '',
      workLocation: memberProfile.workLocation || '',
      businessName: memberProfile.businessName || '',
      businessCategory: memberProfile.businessCategory || '',
      profession: memberProfile.profession || '',
      startupName: memberProfile.startupName || '',
      specialization: memberProfile.specialization || '',
      skills: memberProfile.skills || '',
      preferredJobDomain: memberProfile.preferredJobDomain || '',
      currentOccupation: memberProfile.currentOccupation || '',
      additionalDescription: memberProfile.additionalDescription || '',
      professionalWebsite: memberProfile.professionalWebsite || '',
      notes: memberProfile.notes || '',
    });
    setProfileErrors({});
    setProfileSaveMsg('');
    setProfileSaveErr('');
    setEditingProfile(true);
  }

  function updateProfileField(field, value) {
    setProfileForm((prev) => ({ ...prev, [field]: value }));
    setProfileErrors((prev) => {
      if (!prev[field]) return prev;
      const copy = { ...prev };
      delete copy[field];
      return copy;
    });
  }

  async function handleSaveOwnProfile(e) {
    e.preventDefault();
    if (!memberProfile || profileSaving) return;
    setProfileSaveMsg('');
    setProfileSaveErr('');

    const { valid, errors, sanitized } = validateMemberProfileForm(profileForm, {
      requirePassword: false,
      requireStatus: true,
      requireBatch: false,
    });

    if (!valid) {
      setProfileErrors(errors);
      setProfileSaveErr(Object.values(errors)[0] || 'Please fix the highlighted fields.');
      return;
    }

    setProfileSaving(true);
    try {
      const updated = await updateOwnMemberProfile(memberProfile.id, sanitized);
      setMemberProfile(updated);
      setEditingProfile(false);
      setProfileSaveMsg('Your academic and professional details have been updated.');
      await refreshCurrentUser?.();
    } catch (err) {
      setProfileSaveErr(err.message || 'Could not update profile.');
    } finally {
      setProfileSaving(false);
    }
  }

  // Admin preview switch confirmation
  const [showSwitchModal, setShowSwitchModal] = useState(false);
  const navigate = useNavigate();

  // 1. Auth guard
  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate('/member/login', {
        state: { message: 'Please log in to access the member dashboard.' }
      });
    }
  }, [authLoading, isAuthenticated, navigate]);

  // 2. Load member profile
  useEffect(() => {
    if (!currentUser) return;

    if (isAdmin) {
      setMemberProfile({
        name: currentUser.displayName || 'Association Administrator',
        memberId: 'ADMIN-01',
        email: currentUser.email,
        batch: 'Executive Admin',
        group: 'Association Management',
        isActive: true,
        joiningDate: new Date().toISOString(),
        photoURL: currentUser.photoURL || '',
      });
      setLoading(false);
      return;
    }

    if (currentUser.memberProfile?.memberId) {
      setMemberProfile(currentUser.memberProfile);
      setLoading(false);
      return;
    }

    const isUuid = (id) => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    const emailConfirmed = Boolean(currentUser.email_confirmed_at || currentUser.confirmed_at);
    const cleanEmail = currentUser.email ? currentUser.email.trim().toLowerCase() : '';

    const loadProfile = async () => {
      try {
        let row = null;
        if (isUuid(currentUser.id)) {
          const { data: byUid } = await supabase
            .from('members')
            .select('*')
            .eq('user_id', currentUser.id)
            .maybeSingle();
          row = byUid || null;

          if (!row && cleanEmail && emailConfirmed) {
            const { data: unlinked } = await supabase
              .from('members')
              .select('*')
              .is('user_id', null)
              .eq('email', cleanEmail)
              .maybeSingle();
            row = unlinked || null;
          }
        } else if (cleanEmail) {
          const { data: byEmail } = await supabase
            .from('members')
            .select('*')
            .eq('email', cleanEmail)
            .maybeSingle();
          row = byEmail || null;
        }

        if (!row) {
          setError('Member profile not found. Please contact the association administrator.');
        } else {
          setMemberProfile(toAppMember(row));
        }
      } catch (err) {
        console.error('Profile load error:', err);
        setError('Could not load member record. Please try again.');
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, [currentUser, isAdmin]);

  const refreshTransactions = useCallback(async (memberId) => {
    if (!memberId) return;
    const [dbTxs, serverStatus] = await Promise.all([
      getMemberTransactions(memberId),
      fetchVerifiedPaymentStatus({
        memberId,
        month: currentMonth,
        year: currentYear,
      }).catch(() => null),
    ]);

    const merged = [];
    const seen = new Set();
    for (const tx of [...(serverStatus?.transactions || []), ...(dbTxs || [])]) {
      if (tx?.member_id && tx.member_id !== memberId) continue;
      const key = tx?.razorpay_payment_id || `${tx?.razorpay_order_id || ''}:${tx?.status || ''}` || tx?.id;
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      merged.push(tx);
    }

    merged.sort(
      (a, b) =>
        new Date(b.captured_at || b.created_at || 0).getTime() -
        new Date(a.captured_at || a.created_at || 0).getTime()
    );
    setTransactions(merged);
  }, [currentMonth, currentYear]);

  // 3. Realtime payment history + transaction receipts
  useEffect(() => {
    if (!memberProfile?.memberId || isAdmin) return;

    const unsub = subscribeToMemberPayments(memberProfile.memberId, (list) => {
      setPayments(list);
    });
    refreshTransactions(memberProfile.memberId);

    return unsub;
  }, [memberProfile?.memberId, isAdmin, refreshTransactions]);

  function openPayModal(month = viewMonth, year = viewYear, weekKey = null) {
    setPayTarget({ month, year, weekKey });
    setShowPayModal(true);
  }

  function shiftViewMonth(delta) {
    let nextMonth = viewMonth + delta;
    let nextYear = viewYear;
    if (nextMonth > 12) {
      nextMonth = 1;
      nextYear += 1;
    } else if (nextMonth < 1) {
      nextMonth = 12;
      nextYear -= 1;
    }
    setViewMonth(nextMonth);
    setViewYear(nextYear);
  }

  function handleUpiPaymentSuccess(result) {
    if (memberProfile?.memberId) {
      refreshTransactions(memberProfile.memberId);
      if (result?.transaction) {
        setTransactions((prev) => {
          const key = result.transaction.razorpay_payment_id || result.transaction.razorpay_order_id || result.transaction.id;
          const exists = prev.some(
            (tx) => (tx.razorpay_payment_id || tx.razorpay_order_id || tx.id) === key
          );
          return exists ? prev : [result.transaction, ...prev];
        });
      }
      if (result?.payment) {
        setPayments((prev) => {
          const idx = prev.findIndex(
            (p) => p.month === result.payment.month && p.year === result.payment.year
          );
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = result.payment;
            return copy;
          }
          return [result.payment, ...prev];
        });
      }
    }
    const methodLabel = result?.paymentMethod ? String(result.paymentMethod).toUpperCase() : 'Razorpay';
    const orderPart = result?.orderId ? ` • Order ${result.orderId}` : '';
    setUpiSuccessMsg(
      `₹${result.amount} ${methodLabel} payment verified (${result.paymentId}${orderPart}). Your status has been automatically updated to Paid.`
    );
  }

  async function handleLogout() {
    navigate('/', { replace: true });
    try {
      await logout();
    } catch (err) {
      console.warn('Member dashboard logout error:', err);
    }
  }

  async function handleConfirmSwitch() {
    setShowSwitchModal(false);
    await logout();
    navigate('/member/login', {
      state: { message: 'Signed out of Admin session. You may now sign in with your personal Alumni Member account.' }
    });
  }

  // Metrics
  const fullPaidCount = payments.filter(p => p.isPaid && (p.amount >= MONTHLY_AMOUNT || p.paidWeeksCount === 4)).length;
  const partialCount = payments.filter(p => p.isPartial).length;
  const totalPaid = payments.reduce((sum, p) => sum + (p.amount || (p.isPaid ? 100 : 0)), 0);
  const totalTarget = payments.length * MONTHLY_AMOUNT;
  const pendingDues = Math.max(0, totalTarget - totalPaid);

  const selectedMonthPay = payments.find(p => p.month === viewMonth && p.year === viewYear);
  const selectedMonthFull = Boolean(
    selectedMonthPay && (selectedMonthPay.isPaid || selectedMonthPay.amount >= MONTHLY_AMOUNT || selectedMonthPay.paidWeeksCount === 4)
  );
  const selectedMonthAmount = selectedMonthFull ? MONTHLY_AMOUNT : (selectedMonthPay?.amount || 0);
  const selectedMonthRemaining = Math.max(0, MONTHLY_AMOUNT - selectedMonthAmount);
  const selectedUnpaidWeeks = WEEKS_LIST.filter(w => !(selectedMonthFull || selectedMonthPay?.weeks?.[w.key]));

  const currentMonthPay = payments.find(p => p.month === currentMonth && p.year === currentYear);
  const dueStatus = evaluateMemberDueStatus(currentMonthPay);
  const { schedule: weekSchedule } = dueStatus;

  const lastMonthFailed = useMemo(
    () => transactions.some((tx) => String(tx.status || '').toLowerCase() === 'failed' && tx.month === viewMonth && tx.year === viewYear),
    [transactions, viewMonth, viewYear]
  );

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    const list = transactions.filter((tx) => {
      const status = String(tx.status || 'captured').toLowerCase();
      if (txStatusFilter !== 'all' && status !== txStatusFilter) return false;
      if (!q) return true;
      const monthName = MONTHS[(tx.month || 1) - 1]?.toLowerCase() || '';
      return (
        String(tx.razorpay_payment_id || '').toLowerCase().includes(q) ||
        String(tx.razorpay_order_id || '').toLowerCase().includes(q) ||
        monthName.includes(q) ||
        String(tx.year || '').includes(q)
      );
    });

    list.sort((a, b) => {
      if (txSort === 'oldest') {
        return new Date(a.captured_at || a.created_at || 0).getTime() - new Date(b.captured_at || b.created_at || 0).getTime();
      }
      if (txSort === 'highest') {
        return Number(b.amount || 0) - Number(a.amount || 0);
      }
      return new Date(b.captured_at || b.created_at || 0).getTime() - new Date(a.captured_at || a.created_at || 0).getTime();
    });
    return list;
  }, [transactions, txSearch, txStatusFilter, txSort]);

  const joiningDate = memberProfile?.joiningDate?.toDate
    ? memberProfile.joiningDate.toDate().toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric' })
    : memberProfile?.joiningDate || 'Enrolled';

  const notificationCount = !isAdmin && !dueStatus.isFullMonthPaid ? 1 : 0;

  if (loading || authLoading) {
    return (
      <div className="d-flex justify-content-center align-items-center min-vh-100" style={{ background: 'var(--bg-deep)' }}>
        <Spinner animation="border" style={{ color: '#dfb74c' }} />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ background: 'var(--bg-deep)', minHeight: '100vh', color: 'var(--text-primary)' }}>
        <PublicNavbar />
        <Container className="py-5 text-center">
          <Alert variant="danger" className="d-inline-block p-4 rounded-4">{error}</Alert>
          <div className="mt-3">
            <Button className="btn-academic-gold" onClick={() => navigate('/')}>Return to Home</Button>
          </div>
        </Container>
      </div>
    );
  }

  const sidebarItems = [
    { key: 'dashboard', label: 'Dashboard', mobileLabel: 'Home', icon: <FaTachometerAlt /> },
    { key: 'profile', label: 'My Profile', mobileLabel: 'Profile', icon: <FaUserGraduate /> },
    {
      key: 'payments',
      label: 'Contributions',
      mobileLabel: 'Pay',
      icon: <FaCreditCard />,
      badge: selectedMonthRemaining > 0 && !isAdmin ? `₹${selectedMonthRemaining}` : null,
      badgeBg: 'warning',
    },
    {
      key: 'history',
      label: 'Payment History',
      mobileLabel: 'History',
      icon: <FaHistory />,
      badge: transactions.length > 0 ? transactions.length : null,
      badgeBg: 'info',
    },
    {
      key: 'notifications',
      label: 'Notifications',
      icon: <FaBell />,
      badge: notificationCount > 0 ? notificationCount : null,
      badgeBg: dueStatus.showTwoDayPendingAlert ? 'danger' : 'warning',
      badgeText: dueStatus.showTwoDayPendingAlert ? 'white' : 'dark',
    },
    { key: 'dir', label: 'Alumni Directory', icon: <FaUsers />, to: '/members' },
    { key: 'status', label: 'Public Ledger', icon: <FaCalendarCheck />, to: '/payment-status' },
  ];

  const sectionHeadingMap = {
    dashboard: `Welcome, ${memberProfile?.name}`,
    profile: 'My Member Profile',
    payments: 'Contribution & Online Payment',
    history: 'Payment Ledger & Transaction History',
    notifications: 'Due Alerts & Collection Schedule',
  };

  function renderMonthlyPaymentSection() {
    return (
      <div className="dark-card p-3 p-sm-4 mb-4" style={{ borderColor: selectedMonthFull ? 'rgba(16, 185, 129, 0.35)' : 'rgba(223, 183, 76, 0.4)' }}>
        {/* Header & Month Navigation */}
        <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 pb-3 mb-3 border-bottom" style={{ borderColor: 'var(--border-navy)' }}>
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <h4 className="fw-bold text-white mb-0" style={{ fontSize: '1.12rem' }}>
                {MONTHS[viewMonth - 1]} {viewYear} Contribution
              </h4>
              {selectedMonthFull ? (
                <span className="badge-paid">Paid (₹{MONTHLY_AMOUNT})</span>
              ) : selectedMonthAmount > 0 ? (
                <span className="badge-partial">Partially Paid (₹{selectedMonthAmount}/₹{MONTHLY_AMOUNT})</span>
              ) : lastMonthFailed ? (
                <span className="badge-unpaid">Failed Attempt</span>
              ) : (
                <span className="badge-pending">Pending (₹{MONTHLY_AMOUNT})</span>
              )}
            </div>
            <div className="small text-muted mt-1">
              ₹{WEEKLY_AMOUNT}/week • ₹{MONTHLY_AMOUNT}/month • Navigate months to view weekly breakdown or settle remaining balance
            </div>
          </div>

          <div className="d-flex align-items-center gap-2">
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={() => shiftViewMonth(-1)}
              aria-label="Previous Month"
              title="Previous Month"
              style={{ minHeight: 44, minWidth: 44 }}
            >
              <FaChevronLeft />
            </Button>
            <Badge
              bg="dark"
              className="px-3 py-2"
              style={{ border: '1px solid var(--border-navy)', color: '#dfb74c', fontSize: '0.78rem' }}
            >
              {MONTHS[viewMonth - 1]} {viewYear}
              {viewMonth === currentMonth && viewYear === currentYear ? ' • Auto' : ''}
            </Badge>
            <Button
              variant="outline-secondary"
              size="sm"
              onClick={() => shiftViewMonth(1)}
              aria-label="Next Month"
              title="Next Month"
              style={{ minHeight: 44, minWidth: 44 }}
            >
              <FaChevronRight />
            </Button>
          </div>
        </div>

        {/* Structured Payment Summary Grid (7 required payment details) */}
        <Row className="g-3 align-items-center mb-3">
          <Col xs={6} sm={3}>
            <div className="p-3 rounded-3 text-center" style={{ background: '#080c15', border: '1px solid var(--border-navy)' }}>
              <div className="text-muted" style={{ fontSize: '0.72rem' }}>Monthly Contribution</div>
              <div className="fw-bold text-white fs-5">₹{MONTHLY_AMOUNT}</div>
            </div>
          </Col>
          <Col xs={6} sm={3}>
            <div className="p-3 rounded-3 text-center" style={{ background: '#080c15', border: '1px solid var(--border-navy)' }}>
              <div className="text-muted" style={{ fontSize: '0.72rem' }}>Previously Paid</div>
              <div className="fw-bold text-success fs-5">₹{selectedMonthAmount}</div>
            </div>
          </Col>
          <Col xs={6} sm={3}>
            <div className="p-3 rounded-3 text-center" style={{ background: '#080c15', border: '1px solid var(--border-navy)' }}>
              <div className="text-muted" style={{ fontSize: '0.72rem' }}>Outstanding Balance</div>
              <div className="fw-bold fs-5" style={{ color: selectedMonthRemaining > 0 ? '#dfb74c' : '#10b981' }}>
                ₹{selectedMonthRemaining}
              </div>
            </div>
          </Col>
          <Col xs={6} sm={3}>
            <div className="p-3 rounded-3 text-center" style={{ background: '#080c15', border: '1px solid var(--border-navy)' }}>
              <div className="text-muted" style={{ fontSize: '0.72rem' }}>Payment Method</div>
              <div className="fw-semibold text-info small mt-1">Razorpay Checkout</div>
            </div>
          </Col>
        </Row>

        <ProgressBar
          now={selectedMonthAmount}
          max={MONTHLY_AMOUNT}
          variant={selectedMonthFull ? 'success' : 'warning'}
          style={{ height: 8, background: '#07090e' }}
          className="mb-3"
        />

        {/* Weekly Status Breakdown & Single Pay Now Action */}
        <div className="d-flex flex-column flex-lg-row align-items-stretch align-items-lg-center justify-content-between gap-3">
          <div className="d-flex flex-wrap gap-2">
            {WEEKS_LIST.map((w) => {
              const isWeekPaid = selectedMonthFull || Boolean(selectedMonthPay?.weeks?.[w.key]);
              return (
                <span
                  key={w.key}
                  className="badge d-inline-flex align-items-center gap-1"
                  style={{
                    background: isWeekPaid ? 'rgba(16, 185, 129, 0.16)' : 'rgba(100, 116, 139, 0.12)',
                    color: isWeekPaid ? '#34d399' : '#94a3b8',
                    border: isWeekPaid ? '1px solid rgba(16, 185, 129, 0.4)' : '1px dashed rgba(100, 116, 139, 0.35)',
                    padding: '6px 10px',
                    borderRadius: 8,
                    fontSize: '0.76rem',
                  }}
                >
                  {isWeekPaid ? <FaCheckCircle size={11} /> : <FaClock size={11} />}
                  {w.label}: {isWeekPaid ? `Paid (₹${WEEKLY_AMOUNT})` : 'Pending'}
                </span>
              );
            })}
          </div>

          <div className="d-flex align-items-center justify-content-lg-end gap-2">
            {selectedMonthFull ? (
              <span className="badge-paid px-3 py-2 text-center w-100 w-lg-auto">
                <FaCheckCircle className="me-1" /> Cleared for {MONTHS[viewMonth - 1]} {viewYear}
              </span>
            ) : (
              <Button
                className="hero-btn-primary px-4 py-2 d-inline-flex align-items-center justify-content-center gap-2 w-100 w-lg-auto"
                onClick={() => openPayModal(viewMonth, viewYear, null)}
              >
                <FaCreditCard />
                Pay Now (₹{selectedMonthRemaining})
              </Button>
            )}
          </div>
        </div>

        {!selectedMonthFull && selectedUnpaidWeeks.length > 0 && (
          <div className="small text-muted mt-2">
            Enter custom amount or clear ₹{selectedMonthRemaining} via Razorpay Checkout (UPI, Cards, Netbanking).
          </div>
        )}
      </div>
    );
  }

  function renderTransactionHistoryTable() {
    return (
      <div className="dark-card overflow-hidden mb-4">
        <div className="ui-table-header p-3 d-flex flex-column flex-lg-row align-items-lg-center justify-content-between gap-2">
          <div className="d-flex align-items-center gap-2">
            <FaReceipt style={{ color: '#dfb74c' }} />
            <span className="fw-bold text-white" style={{ fontSize: '0.96rem' }}>
              Transaction History ({filteredTransactions.length})
            </span>
          </div>

          <div className="d-flex flex-wrap gap-2">
            <InputGroup size="sm" className="flex-grow-1 flex-sm-grow-0" style={{ minWidth: 190, maxWidth: 240 }}>
              <InputGroup.Text style={{ minHeight: 40 }}><FaSearch size={12} /></InputGroup.Text>
              <Form.Control
                placeholder="Payment / Order / Month"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
                style={{ minHeight: 40 }}
              />
            </InputGroup>
            <Form.Select
              size="sm"
              value={txStatusFilter}
              onChange={(e) => setTxStatusFilter(e.target.value)}
              style={{ width: 'auto', minWidth: 125, minHeight: 40 }}
            >
              <option value="all">All Status</option>
              <option value="captured">Paid</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </Form.Select>
            <Form.Select
              size="sm"
              value={txSort}
              onChange={(e) => setTxSort(e.target.value)}
              style={{ width: 'auto', minWidth: 135, minHeight: 40 }}
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="highest">Highest Amount</option>
            </Form.Select>
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="p-4 text-center text-muted small">
            {transactions.length === 0
              ? 'No online payment transactions recorded yet.'
              : 'No transactions match your current search or filter.'}
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="d-md-none p-3 d-flex flex-column gap-2">
              {filteredTransactions.map((tx, idx) => {
                const txStatus = String(tx.status || 'captured').toLowerCase();
                return (
                  <div
                    key={`mob-${tx.id || tx.razorpay_payment_id || idx}`}
                    className="p-3 rounded-3"
                    style={{ background: '#080c15', border: '1px solid var(--border-navy)' }}
                  >
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <span className="fw-bold text-white small">{MONTHS[(tx.month || 1) - 1]} {tx.year}</span>
                      {txStatus === 'captured' ? (
                        <span className="badge-paid" style={{ fontSize: '0.7rem' }}>Paid</span>
                      ) : txStatus === 'cancelled' ? (
                        <span className="badge-partial" style={{ fontSize: '0.7rem' }}>Cancelled</span>
                      ) : txStatus === 'created' || txStatus === 'pending' ? (
                        <span className="badge-pending" style={{ fontSize: '0.7rem' }}>Pending</span>
                      ) : (
                        <span className="badge-unpaid" style={{ fontSize: '0.7rem' }}>Failed</span>
                      )}
                    </div>
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <span className="fw-bold fs-5" style={{ color: '#dfb74c' }}>₹{tx.amount}</span>
                      <Badge bg="info" text="dark" style={{ fontSize: '0.68rem' }}>
                        {tx.payment_method ? String(tx.payment_method).toUpperCase() : (tx.mode === 'live' ? 'RAZORPAY' : 'TEST')}
                      </Badge>
                    </div>
                    <div className="small text-muted text-break">
                      Payment: <code style={{ color: txStatus === 'captured' ? '#34d399' : '#fca5a5' }}>{tx.razorpay_payment_id || '—'}</code>
                    </div>
                    {tx.razorpay_order_id && (
                      <div className="small text-muted text-break">Order: <code>{tx.razorpay_order_id}</code></div>
                    )}
                    <div className="small text-muted mt-1">
                      {(tx.captured_at || tx.created_at) ? new Date(tx.captured_at || tx.created_at).toLocaleString('en-IN') : '—'}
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
                    <th className="ps-3">Payment ID</th>
                    <th>Order ID</th>
                    <th>Contribution Month</th>
                    <th>Weeks Covered</th>
                    <th>Amount</th>
                    <th>Payment Method</th>
                    <th>Status</th>
                    <th className="pe-3">Transaction Date</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map((tx, idx) => {
                    const txStatus = String(tx.status || 'captured').toLowerCase();
                    return (
                      <tr key={tx.id || tx.razorpay_payment_id || `${tx.razorpay_order_id}-${idx}`}>
                        <td className="ps-3" style={{ whiteSpace: 'nowrap' }}>
                          <code style={{ color: txStatus === 'captured' ? '#34d399' : '#fca5a5', fontSize: '0.78rem' }}>
                            {tx.razorpay_payment_id || '—'}
                          </code>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <code className="text-muted" style={{ fontSize: '0.76rem' }}>
                            {tx.razorpay_order_id || '—'}
                          </code>
                        </td>
                        <td className="small text-white fw-semibold" style={{ whiteSpace: 'nowrap' }}>
                          {MONTHS[(tx.month || 1) - 1]} {tx.year}
                        </td>
                        <td className="small text-muted">
                          {Array.isArray(tx.week_keys) && tx.week_keys.length === 4
                            ? 'Full Month (W1–W4)'
                            : Array.isArray(tx.week_keys) && tx.week_keys.length > 0
                              ? tx.week_keys.map((k) => k.toUpperCase()).join(', ')
                              : '—'}
                        </td>
                        <td className="fw-bold" style={{ color: '#dfb74c' }}>₹{tx.amount}</td>
                        <td>
                          <Badge bg="info" text="dark" style={{ fontSize: '0.7rem' }}>
                            {tx.payment_method ? String(tx.payment_method).toUpperCase() : (tx.mode === 'live' ? 'RAZORPAY' : 'RAZORPAY TEST')}
                          </Badge>
                        </td>
                        <td>
                          {txStatus === 'captured' ? (
                            <span className="badge-paid" style={{ fontSize: '0.72rem' }}>Paid</span>
                          ) : txStatus === 'cancelled' ? (
                            <span className="badge-partial" style={{ fontSize: '0.72rem' }}>Cancelled</span>
                          ) : txStatus === 'created' || txStatus === 'pending' ? (
                            <span className="badge-pending" style={{ fontSize: '0.72rem' }}>Pending</span>
                          ) : (
                            <span className="badge-unpaid" style={{ fontSize: '0.72rem' }}>Failed</span>
                          )}
                        </td>
                        <td className="pe-3 small text-muted" style={{ whiteSpace: 'nowrap' }}>
                          {(tx.captured_at || tx.created_at)
                            ? new Date(tx.captured_at || tx.created_at).toLocaleString('en-IN')
                            : '—'}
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
    );
  }

  function renderMonthlyLedgerTable() {
    return (
      <div className="dark-card overflow-hidden mb-4">
        <div className="ui-table-header p-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
          <div className="d-flex align-items-center gap-2">
            <FaCalendarCheck style={{ color: '#dfb74c' }} />
            <span className="fw-bold text-white" style={{ fontSize: '0.96rem' }}>
              Contribution Records ({payments.length} Month{payments.length !== 1 ? 's' : ''})
            </span>
          </div>
        </div>

        {payments.length === 0 ? (
          <div className="ui-empty-state small">
            No contribution records recorded yet for your account. Click <strong>Pay Now</strong> above to make your first contribution.
          </div>
        ) : (
          <>
            {/* Mobile Card View */}
            <div className="d-md-none p-3 d-flex flex-column gap-2">
              {payments.map((p) => {
                const isFull = Boolean(p.isPaid || p.amount >= MONTHLY_AMOUNT || p.paidWeeksCount === 4);
                const isPart = Boolean(p.isPartial);
                const amountPaid = isFull ? 100 : (p.amount || 0);
                const balanceDue = Math.max(0, MONTHLY_AMOUNT - amountPaid);

                return (
                  <div
                    key={`mob-pay-${p.id}`}
                    className="p-3 rounded-3"
                    style={{ background: '#080c15', border: '1px solid var(--border-navy)' }}
                  >
                    <div className="d-flex justify-content-between align-items-center mb-2">
                      <span className="fw-bold text-white">{MONTHS[p.month - 1]} {p.year}</span>
                      {isFull ? (
                        <span className="badge-paid">Paid</span>
                      ) : isPart ? (
                        <span className="badge-partial">Partially Paid</span>
                      ) : (
                        <span className="badge-pending">Pending</span>
                      )}
                    </div>
                    <div className="d-flex justify-content-between align-items-center mb-2 small">
                      <span className="text-muted">Paid: <strong className="text-white">₹{amountPaid}</strong> / ₹{MONTHLY_AMOUNT}</span>
                      {balanceDue > 0 && (
                        <Button
                          size="sm"
                          className="hero-btn-primary py-1 px-3"
                          style={{ minHeight: 32, fontSize: '0.78rem' }}
                          onClick={() => openPayModal(p.month, p.year, null)}
                        >
                          Pay Now (₹{balanceDue})
                        </Button>
                      )}
                    </div>
                    <div className="d-flex flex-wrap gap-1">
                      {WEEKS_LIST.map((w) => {
                        const isWeekPaid = isFull || Boolean(p.weeks?.[w.key]);
                        return (
                          <span
                            key={w.key}
                            className="badge"
                            style={{
                              background: isWeekPaid ? 'rgba(16, 185, 129, 0.16)' : 'rgba(100, 116, 139, 0.1)',
                              color: isWeekPaid ? '#10b981' : '#94a3b8',
                              fontSize: '0.68rem',
                            }}
                          >
                            {w.label}
                          </span>
                        );
                      })}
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
                  <th className="ps-3">Month</th>
                  <th>Year</th>
                  <th>Weekly Breakdown</th>
                  <th>Amount Paid</th>
                  <th className="text-center">Status</th>
                  <th>Date</th>
                  <th className="text-center pe-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {payments.map(p => {
                  const paidDate = p.paidDate?.toDate
                    ? p.paidDate.toDate().toLocaleDateString('en-IN')
                    : p.paidDate
                      ? new Date(p.paidDate).toLocaleDateString('en-IN')
                      : '—';
                  const isFull = Boolean(p.isPaid || p.amount >= MONTHLY_AMOUNT || p.paidWeeksCount === 4);
                  const isPart = Boolean(p.isPartial);
                  const amountPaid = isFull ? 100 : (p.amount || 0);
                  const balanceDue = Math.max(0, MONTHLY_AMOUNT - amountPaid);

                  return (
                    <tr key={p.id}>
                      <td className="ps-3 fw-semibold text-white">{MONTHS[p.month - 1]}</td>
                      <td>{p.year}</td>
                      <td>
                        <div className="d-flex align-items-center gap-1 flex-wrap">
                          {WEEKS_LIST.map((w) => {
                            const isWeekPaid = isFull || Boolean(p.weeks?.[w.key]);
                            return (
                              <span
                                key={w.key}
                                className="badge d-inline-flex align-items-center gap-1"
                                style={{
                                  background: isWeekPaid ? 'rgba(16, 185, 129, 0.16)' : 'rgba(100, 116, 139, 0.1)',
                                  color: isWeekPaid ? '#10b981' : '#94a3b8',
                                  border: isWeekPaid ? '1px solid rgba(16, 185, 129, 0.4)' : '1px dashed rgba(100, 116, 139, 0.35)',
                                  fontSize: '0.72rem',
                                  padding: '3px 7px',
                                  borderRadius: 6
                                }}
                              >
                                {isWeekPaid ? <FaCheckCircle size={10} /> : <FaTimesCircle size={10} />}
                                {w.label}
                              </span>
                            );
                          })}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className="fw-bold" style={{ color: isFull ? '#10b981' : isPart ? '#fbbf24' : '#94a3b8' }}>
                          ₹{amountPaid}
                        </span>
                        <span className="text-muted small"> / ₹{MONTHLY_AMOUNT}</span>
                      </td>
                      <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
                        {isFull ? (
                          <span className="badge-paid">Paid</span>
                        ) : isPart ? (
                          <span className="badge-partial">Partially Paid</span>
                        ) : (
                          <span className="badge-pending">Pending</span>
                        )}
                      </td>
                      <td className="text-muted small" style={{ whiteSpace: 'nowrap' }}>
                        {amountPaid > 0 ? paidDate : '—'}
                      </td>
                      <td className="text-center pe-3" style={{ whiteSpace: 'nowrap' }}>
                        {isFull ? (
                          <span className="text-success small fw-semibold">Cleared</span>
                        ) : (
                          <Button
                            size="sm"
                            className="hero-btn-primary py-1 px-2 d-inline-flex align-items-center gap-1"
                            style={{ minHeight: 34, fontSize: '0.76rem' }}
                            onClick={() => openPayModal(p.month, p.year, null)}
                          >
                            <FaCreditCard size={11} /> Pay Now (₹{balanceDue})
                          </Button>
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
    );
  }

  return (
    <>
      <PortalShell
        portalTitle="Jayeandra Member"
        portalSubtitle="Sri Jayeandra Saraswathy Vidyaalayaa"
        roleLabel={isAdmin ? 'ADMIN PREVIEW' : 'ALUMNI MEMBER'}
        isAdminShell={false}
        userName={memberProfile?.name || 'Member'}
        userMeta={memberProfile?.memberId}
        navItems={sidebarItems}
        activeKey={activeSection}
        onSelectNav={setActiveSection}
        onLogout={handleLogout}
        headerTitle={sectionHeadingMap[activeSection]}
        headerSubtitle={`Membership ID: ${memberProfile?.memberId} • ₹${WEEKLY_AMOUNT}/wk • ₹${MONTHLY_AMOUNT}/mo`}
        headerActions={
          !isAdmin ? (
            <Button
              className="hero-btn-primary btn-sm px-3 d-inline-flex align-items-center gap-2"
              style={{ minHeight: 38 }}
              onClick={() => openPayModal(viewMonth, viewYear, null)}
            >
              <FaCreditCard />
              {selectedMonthRemaining > 0
                ? `Pay Now (₹${selectedMonthRemaining})`
                : 'Pay Another Month'}
            </Button>
          ) : (
            <Button
              as={Link}
              to="/admin/dashboard"
              size="sm"
              variant="warning"
              className="fw-bold d-inline-flex align-items-center gap-1"
            >
              <FaShieldAlt /> Admin Console
            </Button>
          )
        }
      >
        {/* Admin notice if viewing in Admin role */}
        {isAdmin && (
          <Alert variant="warning" className="mb-4 d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2">
            <div className="small fw-semibold">
              <FaShieldAlt className="me-2" />
              Viewing Member Portal in Administrator Mode ({currentUser?.email}).
            </div>
            <Button size="sm" variant="outline-dark" onClick={() => setShowSwitchModal(true)}>
              <FaExchangeAlt className="me-1" /> Switch Account
            </Button>
          </Alert>
        )}

        {upiSuccessMsg && (
          <Alert variant="success" dismissible onClose={() => setUpiSuccessMsg('')} className="mb-4 d-flex align-items-center gap-2">
            <FaCheckCircle className="flex-shrink-0" />
            <span>{upiSuccessMsg}</span>
          </Alert>
        )}

        {/* Active Section: DASHBOARD */}
        {activeSection === 'dashboard' && (
          <>
            {/* Urgent / Open Due Alert */}
            {!isAdmin && dueStatus.showTwoDayPendingAlert && (
              <Alert
                variant="danger"
                className="mb-4 p-3 rounded-4 d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3"
                style={{ background: 'rgba(127, 29, 29, 0.25)', borderColor: 'rgba(239, 68, 68, 0.5)', color: '#fee2e2' }}
              >
                <div className="d-flex align-items-start gap-3">
                  <FaExclamationTriangle size={20} className="text-danger mt-1 flex-shrink-0" />
                  <div>
                    <div className="fw-bold text-white mb-1">
                      Payment Pending: {weekSchedule.currentWeek.label} ends {weekSchedule.daysRemaining === 0 ? 'TODAY' : `in ${weekSchedule.daysRemaining} day(s)`}
                    </div>
                    <div className="small">
                      Due by <strong>{weekSchedule.dueDateLabel}</strong>. Pending open weeks: ₹{dueStatus.pendingOpenAmount}.
                    </div>
                  </div>
                </div>
                <Button
                  variant="danger"
                  size="sm"
                  className="fw-bold px-3 py-2 flex-shrink-0"
                  onClick={() => openPayModal(currentMonth, currentYear, weekSchedule.currentWeek.key)}
                >
                  Pay {weekSchedule.currentWeek.label} (₹{WEEKLY_AMOUNT})
                </Button>
              </Alert>
            )}

            {/* 6 Summary KPI Cards */}
            <Row className="g-3 mb-4">
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="text-muted small mb-1"><FaIdCard className="me-1 text-warning" /> Member &amp; ID</div>
                  <div className="fw-bold text-white text-truncate">{memberProfile?.name}</div>
                  <div className="small mt-1"><code style={{ color: '#dfb74c' }}>{memberProfile?.memberId}</code></div>
                </div>
              </Col>
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="text-muted small mb-1"><FaCalendarCheck className="me-1 text-info" /> Enrollment Date</div>
                  <div className="fw-bold text-white">{joiningDate}</div>
                  <div className="small text-muted text-truncate">{memberProfile?.batch} • {memberProfile?.group}</div>
                </div>
              </Col>
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="text-muted small mb-1"><FaRupeeSign className="me-1 text-warning" /> Current Month Plan</div>
                  <div className="fw-bold text-white">₹{MONTHLY_AMOUNT} / month</div>
                  <div className="small text-muted">₹{WEEKLY_AMOUNT} weekly option</div>
                </div>
              </Col>
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="text-muted small mb-1"><FaCheckCircle className="me-1 text-success" /> Amount Paid ({MONTHS[viewMonth - 1]})</div>
                  <div className="fw-bold fs-4 text-success">₹{selectedMonthAmount}</div>
                  <div className="small text-muted">All-time paid: ₹{totalPaid.toLocaleString()}</div>
                </div>
              </Col>
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="text-muted small mb-1"><FaClock className="me-1 text-warning" /> Outstanding Balance</div>
                  <div className="fw-bold fs-4" style={{ color: selectedMonthRemaining > 0 ? '#fbbf24' : '#10b981' }}>
                    ₹{selectedMonthRemaining}
                  </div>
                  <div className="small text-muted">{MONTHS[viewMonth - 1]} {viewYear}</div>
                </div>
              </Col>
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="text-muted small mb-1"><FaHistory className="me-1 text-info" /> Full Months Cleared</div>
                  <div className="fw-bold fs-4 text-white">{fullPaidCount}</div>
                  <div className="small text-muted">{partialCount} partial • ₹{pendingDues} logged pending</div>
                </div>
              </Col>
            </Row>

            {!isAdmin && renderMonthlyPaymentSection()}
            {!isAdmin && renderMonthlyLedgerTable()}
            {!isAdmin && transactions.length > 0 && renderTransactionHistoryTable()}
          </>
        )}

        {/* Active Section: MY PROFILE */}
        {activeSection === 'profile' && (
          <div className="dark-card p-4">
            <div className="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-2 mb-4">
              <div>
                <h4 className="fw-bold text-white mb-1" style={{ fontSize: '1.12rem' }}>Alumni Membership Information</h4>
                <div className="small text-muted">
                  View and keep your academic and current professional details up to date.
                </div>
              </div>
              {!isAdmin && memberProfile && !editingProfile && (
                <Button
                  size="sm"
                  variant="outline-warning"
                  className="d-inline-flex align-items-center gap-1 align-self-start align-self-sm-center"
                  onClick={openProfileEditor}
                >
                  <FaEdit /> Edit Profile Details
                </Button>
              )}
            </div>

            {profileSaveMsg && (
              <Alert variant="success" dismissible onClose={() => setProfileSaveMsg('')} className="mb-3">
                {profileSaveMsg}
              </Alert>
            )}
            {profileSaveErr && (
              <Alert variant="danger" dismissible onClose={() => setProfileSaveErr('')} className="mb-3">
                {profileSaveErr}
              </Alert>
            )}

            {editingProfile ? (
              <Form onSubmit={handleSaveOwnProfile} noValidate>
                <Row className="g-3 mb-4">
                  <Col xs={12} sm={6}>
                    <Form.Label className="fw-semibold small text-white">Full Name *</Form.Label>
                    <Form.Control
                      value={profileForm.name || ''}
                      onChange={(e) => updateProfileField('name', e.target.value)}
                      isInvalid={Boolean(profileErrors.name)}
                      style={{ background: '#080c15', borderColor: '#1f293d', color: '#f3f4f6' }}
                    />
                    {profileErrors.name && (
                      <Form.Control.Feedback type="invalid" className="d-block">{profileErrors.name}</Form.Control.Feedback>
                    )}
                  </Col>
                  <Col xs={12} sm={6}>
                    <Form.Label className="fw-semibold small text-white">Mobile Number *</Form.Label>
                    <Form.Control
                      value={profileForm.phone || ''}
                      onChange={(e) => updateProfileField('phone', e.target.value)}
                      isInvalid={Boolean(profileErrors.phone)}
                      style={{ background: '#080c15', borderColor: '#1f293d', color: '#f3f4f6' }}
                    />
                    {profileErrors.phone && (
                      <Form.Control.Feedback type="invalid" className="d-block">{profileErrors.phone}</Form.Control.Feedback>
                    )}
                  </Col>
                  <Col xs={12} sm={4}>
                    <Form.Label className="fw-semibold small text-white">Date of Birth</Form.Label>
                    <Form.Control
                      type="date"
                      value={profileForm.dateOfBirth || ''}
                      onChange={(e) => updateProfileField('dateOfBirth', e.target.value)}
                      isInvalid={Boolean(profileErrors.dateOfBirth)}
                      style={{ background: '#080c15', borderColor: '#1f293d', color: '#f3f4f6' }}
                    />
                  </Col>
                  <Col xs={6} sm={4}>
                    <Form.Label className="fw-semibold small text-white">School Batch</Form.Label>
                    <Form.Control
                      value={profileForm.batch || ''}
                      onChange={(e) => updateProfileField('batch', e.target.value)}
                      style={{ background: '#080c15', borderColor: '#1f293d', color: '#f3f4f6' }}
                    />
                  </Col>
                  <Col xs={6} sm={4}>
                    <Form.Label className="fw-semibold small text-white">School Group *</Form.Label>
                    <Form.Select
                      value={profileForm.group || ''}
                      onChange={(e) => updateProfileField('group', e.target.value)}
                      isInvalid={Boolean(profileErrors.group)}
                      style={{ background: '#080c15', borderColor: '#1f293d', color: '#f3f4f6' }}
                    >
                      {SCHOOL_GROUPS.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </Form.Select>
                  </Col>

                  {profileForm.currentStatus !== 'Student' && (
                    <>
                      <Col xs={12} sm={6}>
                        <Form.Label className="fw-semibold small text-white">College / Institution</Form.Label>
                        <Form.Control
                          value={profileForm.institutionName || ''}
                          onChange={(e) => updateProfileField('institutionName', e.target.value)}
                          placeholder="Optional"
                          style={{ background: '#080c15', borderColor: '#1f293d', color: '#f3f4f6' }}
                        />
                      </Col>
                      <Col xs={12} sm={6}>
                        <Form.Label className="fw-semibold small text-white">Degree / Course</Form.Label>
                        <Form.Control
                          value={profileForm.degree || ''}
                          onChange={(e) => updateProfileField('degree', e.target.value)}
                          placeholder="Optional"
                          style={{ background: '#080c15', borderColor: '#1f293d', color: '#f3f4f6' }}
                        />
                      </Col>
                      <Col xs={12} sm={4}>
                        <Form.Label className="fw-semibold small text-white">Department</Form.Label>
                        <Form.Control
                          value={profileForm.department || ''}
                          onChange={(e) => updateProfileField('department', e.target.value)}
                          placeholder="Optional"
                          style={{ background: '#080c15', borderColor: '#1f293d', color: '#f3f4f6' }}
                        />
                      </Col>
                      <Col xs={6} sm={4}>
                        <Form.Label className="fw-semibold small text-white">Graduation Year</Form.Label>
                        <Form.Control
                          value={profileForm.expectedGraduationYear || ''}
                          onChange={(e) => updateProfileField('expectedGraduationYear', e.target.value)}
                          placeholder="e.g. 2024"
                          maxLength={4}
                          isInvalid={Boolean(profileErrors.expectedGraduationYear)}
                          style={{ background: '#080c15', borderColor: '#1f293d', color: '#f3f4f6' }}
                        />
                      </Col>
                      <Col xs={6} sm={4}>
                        <Form.Label className="fw-semibold small text-white">Register Number</Form.Label>
                        <Form.Control
                          value={profileForm.registerNumber || ''}
                          onChange={(e) => updateProfileField('registerNumber', e.target.value)}
                          placeholder="Optional"
                          style={{ background: '#080c15', borderColor: '#1f293d', color: '#f3f4f6' }}
                        />
                      </Col>
                    </>
                  )}
                </Row>

                <div className="mb-3">
                  <ProfessionalStatusFields
                    form={profileForm}
                    onFieldChange={updateProfileField}
                    fieldErrors={profileErrors}
                    idPrefix="member-edit"
                  />
                </div>

                <Form.Group className="mb-4">
                  <Form.Label className="fw-semibold small text-white">Remarks / Bio</Form.Label>
                  <Form.Control
                    as="textarea"
                    rows={2}
                    value={profileForm.notes || ''}
                    onChange={(e) => updateProfileField('notes', e.target.value)}
                    style={{ background: '#080c15', borderColor: '#1f293d', color: '#f3f4f6' }}
                  />
                </Form.Group>

                <div className="d-flex gap-2 flex-wrap">
                  <Button type="submit" className="hero-btn-primary btn-sm px-4" disabled={profileSaving}>
                    {profileSaving ? <Spinner animation="border" size="sm" /> : <><FaSave className="me-1" /> Save Profile Changes</>}
                  </Button>
                  <Button
                    type="button"
                    variant="outline-secondary"
                    size="sm"
                    disabled={profileSaving}
                    onClick={() => setEditingProfile(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </Form>
            ) : (
              <>
                <MemberProfileDetailsGrid member={memberProfile} formattedJoiningDate={joiningDate} />
                <div className="mt-4 d-flex gap-2 flex-wrap">
                  <Button className="hero-btn-primary btn-sm" onClick={() => setActiveSection('payments')}>
                    Go to Contribution Payments <FaArrowRight className="ms-1" size={12} />
                  </Button>
                  <Button variant="outline-info" size="sm" onClick={() => setActiveSection('history')}>
                    View Payment History
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Active Section: CONTRIBUTION / PAYMENTS */}
        {activeSection === 'payments' && (
          <>
            {!isAdmin && renderMonthlyPaymentSection()}
            {!isAdmin && renderMonthlyLedgerTable()}
          </>
        )}

        {/* Active Section: PAYMENT HISTORY */}
        {activeSection === 'history' && (
          <>
            {!isAdmin && renderTransactionHistoryTable()}
            {!isAdmin && renderMonthlyLedgerTable()}
          </>
        )}

        {/* Active Section: NOTIFICATIONS */}
        {activeSection === 'notifications' && (
          <div className="dark-card p-4">
            <h4 className="fw-bold text-white mb-3" style={{ fontSize: '1.12rem' }}>Weekly Schedule &amp; Payment Alerts</h4>
            {dueStatus.isFullMonthPaid ? (
              <Alert variant="success" className="mb-3">
                All 4 weeks for <strong>{MONTHS[currentMonth - 1]} {currentYear}</strong> (₹{MONTHLY_AMOUNT}) are paid. No action required.
              </Alert>
            ) : dueStatus.showTwoDayPendingAlert ? (
              <Alert variant="danger" className="mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
                <span>
                  <strong>Pending Payment Reminder:</strong> {weekSchedule.currentWeek.label} due ends on {weekSchedule.dueDateLabel}.
                </span>
                <Button size="sm" variant="danger" onClick={() => openPayModal(currentMonth, currentYear, weekSchedule.currentWeek.key)}>
                  Pay ₹{WEEKLY_AMOUNT} Now
                </Button>
              </Alert>
            ) : (
              <Alert variant="info" className="mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
                <span>
                  <strong>{weekSchedule.currentWeek.label} Open:</strong> Closes on {weekSchedule.dueDateLabel} ({weekSchedule.daysRemaining} days remaining).
                </span>
                <Button size="sm" className="hero-btn-primary" onClick={() => openPayModal(currentMonth, currentYear, weekSchedule.currentWeek.key)}>
                  Pay ₹{WEEKLY_AMOUNT}
                </Button>
              </Alert>
            )}

            <Row className="g-2 mt-2">
              {WEEKS_LIST.map((w) => {
                const paid = dueStatus.isFullMonthPaid || Boolean(currentMonthPay?.weeks?.[w.key]);
                return (
                  <Col xs={6} md={3} key={w.key}>
                    <div className="p-3 rounded-3" style={{ background: '#080c15', border: '1px solid var(--border-navy)' }}>
                      <div className="fw-bold text-white small">{w.label}</div>
                      <div className="text-muted" style={{ fontSize: '0.75rem' }}>₹{w.amount} contribution</div>
                      <div className="mt-2">
                        {paid ? <span className="badge-paid">Paid</span> : <span className="badge-pending">Pending</span>}
                      </div>
                    </div>
                  </Col>
                );
              })}
            </Row>
          </div>
        )}
      </PortalShell>

      {/* Razorpay Checkout Modal */}
      {!isAdmin && memberProfile && (
        <UpiPaymentModal
          show={showPayModal}
          onHide={() => setShowPayModal(false)}
          member={memberProfile}
          initialMonth={payTarget.month}
          initialYear={payTarget.year}
          initialWeekKey={payTarget.weekKey}
          onPaymentSuccess={handleUpiPaymentSuccess}
        />
      )}

      {/* Switch Account Confirmation Modal for Admin Preview */}
      <Modal
        show={showSwitchModal}
        onHide={() => setShowSwitchModal(false)}
        centered
        contentClassName="dark-card text-white border"
        style={{ borderColor: '#1f293d' }}
      >
        <Modal.Header closeButton closeVariant="white" style={{ borderColor: '#1f293d', background: '#0b101c' }}>
          <Modal.Title className="fw-bold fs-5 text-white d-flex align-items-center gap-2">
            <FaExchangeAlt style={{ color: '#dfb74c' }} /> Switch to Member Account
          </Modal.Title>
        </Modal.Header>
        <Modal.Body style={{ background: '#111827' }} className="p-4">
          <p className="text-white mb-2 fw-semibold">
            Are you sure you want to switch to an Alumni Member account?
          </p>
          <p className="text-muted small mb-0">
            You will be signed out of your Administrator session and taken to the Member Login page.
          </p>
        </Modal.Body>
        <Modal.Footer style={{ borderColor: '#1f293d', background: '#0b101c' }}>
          <Button variant="outline-secondary" size="sm" onClick={() => setShowSwitchModal(false)}>
            Cancel
          </Button>
          <Button className="hero-btn-primary" size="sm" onClick={handleConfirmSwitch}>
            Sign Out &amp; Switch
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
