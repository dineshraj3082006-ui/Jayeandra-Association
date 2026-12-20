import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Container, Row, Col, Table, Spinner,
  Button, Alert, Modal, ProgressBar, Badge, Form, InputGroup
} from 'react-bootstrap';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { supabase } from '../../supabase';
import { toAppMember, updateOwnMemberProfile } from '../../services/memberService';
import { validateMemberProfileForm, SCHOOL_GROUPS } from '../../services/profileSchema';
import ProfessionalStatusFields from '../../components/ProfessionalStatusFields';
import MemberProfileDetailsGrid from '../../components/MemberProfileDetailsGrid';
import CopyableId from '../../components/CopyableId';
import LoadingSpinner from '../../components/LoadingSpinner';
import {
  WEEKS_LIST,
  WEEKLY_AMOUNT,
  MONTHLY_AMOUNT,
  subscribeToMemberPayments,
  getMemberTransactions
} from '../../services/paymentService';
import { useAuth } from '../../contexts/AuthContext';
import PublicNavbar from '../../components/Navbar';
import MemberShell from './MemberShell';
import UpiPaymentModal from '../../components/UpiPaymentModal';
import EventShowcase from '../../components/EventShowcase';
import AlumniGroupChat from '../../components/AlumniGroupChat';
import { fetchEvents, subscribeToCommunityUpdates } from '../../services/communityService';
import { fetchVerifiedPaymentStatus } from '../../services/upiGatewayService';
import { evaluateMemberDueStatus } from '../../services/dueScheduleService';
import { formatDate, formatTime, formatINR } from '../../utils/formatters';
import {
  FaUserGraduate, FaIdCard, FaCalendarCheck,
  FaHistory, FaCheckCircle, FaTimesCircle,
  FaShieldAlt, FaExchangeAlt, FaArrowRight, FaClock,
  FaCreditCard, FaReceipt, FaExclamationTriangle, FaBell,
  FaSearch, FaChevronLeft, FaChevronRight,
  FaRupeeSign, FaEdit, FaSave, FaComments
} from 'react-icons/fa';

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const VALID_SECTIONS = new Set(['dashboard', 'chat', 'profile', 'payments', 'history', 'notifications']);

export default function MemberDashboard() {
  const { currentUser, isAdmin, isAuthenticated, logout, refreshCurrentUser, loading: authLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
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
  const [activeSection, setActiveSection] = useState(() => {
    const tab = new URLSearchParams(location.search).get('tab');
    return VALID_SECTIONS.has(tab) ? tab : 'dashboard';
  });

  useEffect(() => {
    const tab = new URLSearchParams(location.search).get('tab');
    if (VALID_SECTIONS.has(tab)) {
      setActiveSection(tab);
    } else if (!tab) {
      setActiveSection('dashboard');
    }
  }, [location.search]);

  function handleSelectSection(sectionKey) {
    const next = VALID_SECTIONS.has(sectionKey) ? sectionKey : 'dashboard';
    setActiveSection(next);
    const nextSearch = next === 'dashboard' ? '' : `?tab=${encodeURIComponent(next)}`;
    if (location.search !== nextSearch) {
      navigate(`/member/dashboard${nextSearch}`, { replace: true });
    }
  }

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

  // Campus Events Gallery state
  const [events, setEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState('');
  const [eventsMigrationRequired, setEventsMigrationRequired] = useState(false);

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

  // 4. Admin-published Campus Event Photos
  const loadCampusEvents = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setEventsLoading(true);
    }
    try {
      const list = await fetchEvents();
      setEvents(list);
      setEventsError('');
      setEventsMigrationRequired(false);
    } catch (err) {
      if (err.code === 'MIGRATION_REQUIRED') {
        setEventsMigrationRequired(true);
      }
      setEventsError(err.message || 'Unable to load campus events.');
    } finally {
      setEventsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    loadCampusEvents({ silent: false });
    const unsubEvents = subscribeToCommunityUpdates({
      onEventsChange: () => loadCampusEvents({ silent: true }),
    });
    return unsubEvents;
  }, [isAuthenticated, loadCampusEvents]);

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

  const joiningDate = formatDate(memberProfile?.joiningDate, 'Enrolled');

  const notificationCount = !isAdmin && !dueStatus.isFullMonthPaid ? 1 : 0;

  if (loading || authLoading) {
    return <LoadingSpinner variant="fullscreen" message="Loading member portal…" />;
  }

  if (error) {
    return (
      <div style={{ background: 'var(--bg-ivory)', minHeight: '100vh', color: 'var(--text-primary)' }}>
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

  const sectionHeadingMap = {
    dashboard: `Welcome, ${memberProfile?.name}`,
    chat: 'Alumni Group Chat',
    profile: 'My Member Profile',
    payments: 'Contribution & Online Payment',
    history: 'Payment Ledger & Transaction History',
    notifications: 'Due Alerts & Collection Schedule',
  };

  function renderMonthlyPaymentSection() {
    return (
      <div
        className="surface-card p-3 p-sm-4 mb-4"
        style={{ borderColor: selectedMonthFull ? 'rgba(52, 70, 60, 0.35)' : 'rgba(195, 161, 92, 0.55)' }}
      >
        {/* Header & Month Navigation */}
        <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3 pb-3 mb-3 border-bottom">
          <div>
            <div className="d-flex align-items-center gap-2 flex-wrap">
              <h4 className="fw-bold mb-0" style={{ fontSize: '1.12rem', color: 'var(--brand-navy)' }}>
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
            <div className="small mt-1" style={{ color: 'var(--text-muted)' }}>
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
            <span
              className="badge px-3 py-2"
              style={{
                background: 'rgba(23, 43, 70, 0.06)',
                border: '1px solid var(--border-input)',
                color: 'var(--brand-navy)',
                fontSize: '0.78rem',
                fontWeight: 700,
              }}
            >
              {MONTHS[viewMonth - 1]} {viewYear}
              {viewMonth === currentMonth && viewYear === currentYear ? ' • Auto' : ''}
            </span>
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
            <div className="ui-surface-subcard p-3 rounded-3 text-center">
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Monthly Contribution</div>
              <div className="fw-bold fs-5 tabular-nums" style={{ color: 'var(--brand-navy)' }}>₹{MONTHLY_AMOUNT}</div>
            </div>
          </Col>
          <Col xs={6} sm={3}>
            <div className="ui-surface-subcard p-3 rounded-3 text-center">
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Previously Paid</div>
              <div className="fw-bold fs-5 tabular-nums" style={{ color: 'var(--brand-forest)' }}>₹{selectedMonthAmount}</div>
            </div>
          </Col>
          <Col xs={6} sm={3}>
            <div className="ui-surface-subcard p-3 rounded-3 text-center">
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Outstanding Balance</div>
              <div
                className="fw-bold fs-5 tabular-nums"
                style={{ color: selectedMonthRemaining > 0 ? 'var(--brand-maroon)' : 'var(--brand-forest)' }}
              >
                ₹{selectedMonthRemaining}
              </div>
            </div>
          </Col>
          <Col xs={6} sm={3}>
            <div className="ui-surface-subcard p-3 rounded-3 text-center">
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Payment Method</div>
              <div className="fw-semibold small mt-1" style={{ color: 'var(--brand-navy)' }}>Razorpay Checkout</div>
            </div>
          </Col>
        </Row>

        <ProgressBar
          now={selectedMonthAmount}
          max={MONTHLY_AMOUNT}
          variant={selectedMonthFull ? 'success' : 'warning'}
          style={{ height: 8, background: 'rgba(23, 43, 70, 0.08)' }}
          className="mb-3"
        />

        {/* Weekly Status Breakdown & Single Pay Now Action */}
        <div className="d-flex flex-column flex-lg-row align-items-stretch align-items-lg-center justify-content-between gap-3">
          <div className="weekly-chip-list">
            {WEEKS_LIST.map((w) => {
              const isWeekPaid = selectedMonthFull || Boolean(selectedMonthPay?.weeks?.[w.key]);
              return (
                <span
                  key={w.key}
                  className={`weekly-chip ${isWeekPaid ? 'weekly-chip--paid' : 'weekly-chip--pending'}`}
                >
                  {isWeekPaid ? <FaCheckCircle size={11} aria-hidden="true" /> : <FaClock size={11} aria-hidden="true" />}
                  <span>{w.label}: {isWeekPaid ? `Paid (₹${WEEKLY_AMOUNT})` : 'Pending'}</span>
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
                className="btn-academic-gold px-4 py-2 d-inline-flex align-items-center justify-content-center gap-2 w-100 w-lg-auto"
                onClick={() => openPayModal(viewMonth, viewYear, null)}
              >
                <FaCreditCard />
                Pay Now (₹{selectedMonthRemaining})
              </Button>
            )}
          </div>
        </div>

        {!selectedMonthFull && selectedUnpaidWeeks.length > 0 && (
          <div className="small mt-2" style={{ color: 'var(--text-muted)' }}>
            Enter custom amount or clear ₹{selectedMonthRemaining} via Razorpay Checkout (UPI, Cards, Netbanking).
          </div>
        )}
      </div>
    );
  }

  function renderTransactionHistoryTable() {
    return (
      <div className="surface-card mb-4">
        <div className="ui-table-header">
          <div className="ui-table-header-title">
            <span className="ui-table-header-icon" aria-hidden="true">
              <FaReceipt />
            </span>
            <span>Transaction History ({filteredTransactions.length})</span>
          </div>
          <small className="ui-table-header-meta">Online payment receipts &amp; Razorpay verification records</small>
        </div>

        <div className="ui-table-toolbar">
          <div className="ui-toolbar-grid">
            <InputGroup size="sm">
              <InputGroup.Text aria-hidden="true">
                <FaSearch size={12} />
              </InputGroup.Text>
              <Form.Control
                aria-label="Search transactions by payment ID, order ID, or month"
                placeholder="Search Payment ID, Order ID, or Month…"
                value={txSearch}
                onChange={(e) => setTxSearch(e.target.value)}
              />
            </InputGroup>
            <Form.Select
              size="sm"
              aria-label="Filter transactions by status"
              value={txStatusFilter}
              onChange={(e) => setTxStatusFilter(e.target.value)}
            >
              <option value="all">All Status</option>
              <option value="captured">Paid</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
            </Form.Select>
            <Form.Select
              size="sm"
              aria-label="Sort transactions"
              value={txSort}
              onChange={(e) => setTxSort(e.target.value)}
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="highest">Highest Amount</option>
            </Form.Select>
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="ui-empty-state small">
            {transactions.length === 0
              ? 'No online payment transactions recorded yet.'
              : 'No transactions match your current search or filter.'}
          </div>
        ) : (
          <>
            {/* Mobile Card List (< md) */}
            <div className="d-md-none p-3 d-flex flex-column gap-2">
              {filteredTransactions.map((tx, idx) => {
                const txStatus = String(tx.status || 'captured').toLowerCase();
                const txTs = tx.captured_at || tx.created_at;
                const weeksText = Array.isArray(tx.week_keys) && tx.week_keys.length === 4
                  ? 'Full Month (W1–W4)'
                  : Array.isArray(tx.week_keys) && tx.week_keys.length > 0
                    ? tx.week_keys.map((k) => k.toUpperCase()).join(', ')
                    : '—';
                return (
                  <div
                    key={`mob-${tx.id || tx.razorpay_payment_id || idx}`}
                    className="ui-surface-subcard p-3 rounded-3"
                  >
                    <div className="d-flex justify-content-between align-items-center mb-1 gap-2">
                      <span className="fw-bold small" style={{ color: 'var(--brand-navy)' }}>
                        {MONTHS[(tx.month || 1) - 1]} {tx.year}
                      </span>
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
                    <div className="d-flex justify-content-between align-items-center mb-2 gap-2">
                      <span className="fw-bold fs-5 tabular-nums" style={{ color: 'var(--brand-maroon)' }}>
                        {formatINR(tx.amount)}
                      </span>
                      <Badge bg="light" text="dark" className="border" style={{ fontSize: '0.68rem' }}>
                        {tx.payment_method ? String(tx.payment_method).toUpperCase() : (tx.mode === 'live' ? 'RAZORPAY' : 'TEST')}
                      </Badge>
                    </div>
                    <div className="small mb-1" style={{ color: 'var(--text-muted)' }}>
                      Weeks Covered: <strong style={{ color: 'var(--brand-navy)' }}>{weeksText}</strong>
                    </div>
                    <div className="small d-flex flex-column gap-1" style={{ color: 'var(--text-muted)' }}>
                      <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
                        <span>Payment ID:</span>
                        <CopyableId
                          value={tx.razorpay_payment_id}
                          label="Payment ID"
                          fullOnSmall
                          color={txStatus === 'captured' ? 'var(--brand-forest)' : 'var(--status-danger)'}
                        />
                      </div>
                      {tx.razorpay_order_id && (
                        <div className="d-flex align-items-center justify-content-between gap-2 flex-wrap">
                          <span>Order ID:</span>
                          <CopyableId
                            value={tx.razorpay_order_id}
                            label="Order ID"
                            fullOnSmall
                            color="var(--text-muted)"
                          />
                        </div>
                      )}
                    </div>
                    <div className="small mt-2 pt-2 border-top d-flex justify-content-between align-items-center" style={{ color: 'var(--text-subtle)', borderColor: 'var(--border-subtle)' }}>
                      <span>{formatDate(txTs)}</span>
                      <span>{formatTime(txTs)}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop & Tablet Table */}
            <div className="table-responsive ui-table-scroll d-none d-md-block">
              <Table hover className="table-dark-custom table-tx-history mb-0 align-middle">
                <colgroup>
                  <col style={{ width: '15%' }} />
                  <col style={{ width: '14%' }} />
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '14%' }} />
                  <col style={{ width: '9%' }} />
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '11%' }} />
                  <col style={{ width: '15%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th className="ps-3">Payment ID</th>
                    <th>Order ID</th>
                    <th>Period</th>
                    <th>Weeks Covered</th>
                    <th className="text-end">Amount</th>
                    <th>Method</th>
                    <th className="text-center">Status</th>
                    <th className="pe-3">Transaction Date</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map((tx, idx) => {
                    const txStatus = String(tx.status || 'captured').toLowerCase();
                    const txTs = tx.captured_at || tx.created_at;
                    const monthShort = (MONTHS[(tx.month || 1) - 1] || '').slice(0, 3);
                    const weeksFull = Array.isArray(tx.week_keys) && tx.week_keys.length === 4;
                    const weeksListText = Array.isArray(tx.week_keys) && tx.week_keys.length > 0
                      ? tx.week_keys.map((k) => k.toUpperCase()).join(', ')
                      : '—';

                    return (
                      <tr key={tx.id || tx.razorpay_payment_id || `${tx.razorpay_order_id}-${idx}`}>
                        <td className="ps-3">
                          <CopyableId
                            value={tx.razorpay_payment_id}
                            label="Payment ID"
                            head={7}
                            tail={4}
                            color={txStatus === 'captured' ? 'var(--brand-forest)' : 'var(--status-danger)'}
                          />
                        </td>
                        <td>
                          <CopyableId
                            value={tx.razorpay_order_id}
                            label="Order ID"
                            head={7}
                            tail={4}
                            color="var(--text-muted)"
                          />
                        </td>
                        <td className="small fw-semibold" style={{ color: 'var(--brand-navy)', whiteSpace: 'nowrap' }}>
                          {monthShort} {tx.year}
                        </td>
                        <td className="small" style={{ color: 'var(--text-muted)' }}>
                          {weeksFull ? (
                            <>
                              <div className="fw-semibold" style={{ color: 'var(--brand-navy)' }}>Full Month</div>
                              <div style={{ fontSize: '0.72rem' }}>W1–W4</div>
                            </>
                          ) : (
                            <span>{weeksListText}</span>
                          )}
                        </td>
                        <td className="text-end fw-bold tabular-nums" style={{ color: 'var(--brand-maroon)', whiteSpace: 'nowrap' }}>
                          {formatINR(tx.amount)}
                        </td>
                        <td>
                          <Badge bg="light" text="dark" className="border" style={{ fontSize: '0.68rem', whiteSpace: 'nowrap' }}>
                            {tx.payment_method ? String(tx.payment_method).toUpperCase() : (tx.mode === 'live' ? 'RAZORPAY' : 'TEST')}
                          </Badge>
                        </td>
                        <td className="text-center" style={{ whiteSpace: 'nowrap' }}>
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
                        <td className="pe-3 small tabular-nums">
                          <div className="fw-medium" style={{ color: 'var(--brand-navy)', whiteSpace: 'nowrap' }}>
                            {formatDate(txTs)}
                          </div>
                          {formatTime(txTs) && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                              {formatTime(txTs)}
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
    );
  }

  function renderMonthlyLedgerTable() {
    return (
      <div className="surface-card mb-4">
        <div className="ui-table-header">
          <div className="ui-table-header-title">
            <span className="ui-table-header-icon" aria-hidden="true">
              <FaCalendarCheck />
            </span>
            <span>Contribution Records ({payments.length} Month{payments.length !== 1 ? 's' : ''})</span>
          </div>
          <small className="ui-table-header-meta">
            Monthly expectation: {formatINR(MONTHLY_AMOUNT)} ({formatINR(WEEKLY_AMOUNT)}/week)
          </small>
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
                const amountPaid = isFull ? MONTHLY_AMOUNT : (p.amount || 0);
                const balanceDue = Math.max(0, MONTHLY_AMOUNT - amountPaid);
                const paidDateText = amountPaid > 0 ? formatDate(p.paidDate) : '—';

                return (
                  <div
                    key={`mob-pay-${p.id}`}
                    className="ui-surface-subcard p-3 rounded-3"
                  >
                    <div className="d-flex justify-content-between align-items-center mb-2 gap-2">
                      <span className="fw-bold" style={{ color: 'var(--brand-navy)' }}>{MONTHS[p.month - 1]} {p.year}</span>
                      {isFull ? (
                        <span className="badge-paid">Paid</span>
                      ) : isPart ? (
                        <span className="badge-partial">Partially Paid</span>
                      ) : (
                        <span className="badge-pending">Pending</span>
                      )}
                    </div>
                    <div className="d-flex justify-content-between align-items-center mb-2 small flex-wrap gap-2">
                      <div className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                        Paid: <strong style={{ color: 'var(--brand-navy)' }}>{formatINR(amountPaid)}</strong>
                        {' • '}Expected: {formatINR(MONTHLY_AMOUNT)}
                        {' • '}Balance: <strong style={{ color: balanceDue > 0 ? 'var(--brand-maroon)' : 'var(--brand-forest)' }}>{formatINR(balanceDue)}</strong>
                      </div>
                      {balanceDue > 0 && (
                        <Button
                          size="sm"
                          className="btn-academic-gold py-1 px-3"
                          style={{ minHeight: 34, fontSize: '0.78rem' }}
                          onClick={() => openPayModal(p.month, p.year, null)}
                        >
                          Pay Now ({formatINR(balanceDue)})
                        </Button>
                      )}
                    </div>
                    <div className="weekly-chip-list mb-1">
                      {WEEKS_LIST.map((w) => {
                        const isWeekPaid = isFull || Boolean(p.weeks?.[w.key]);
                        return (
                          <span
                            key={w.key}
                            className={`weekly-chip ${isWeekPaid ? 'weekly-chip--paid' : 'weekly-chip--pending'}`}
                          >
                            {isWeekPaid ? <FaCheckCircle size={10} aria-hidden="true" /> : <FaTimesCircle size={10} aria-hidden="true" />}
                            <span>{w.label}</span>
                          </span>
                        );
                      })}
                    </div>
                    {paidDateText !== '—' && (
                      <div className="small mt-1" style={{ color: 'var(--text-subtle)' }}>
                        Paid on: {paidDateText}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop & Tablet Table */}
            <div className="table-responsive ui-table-scroll d-none d-md-block">
              <Table hover className="table-dark-custom table-contribution-ledger mb-0 align-middle">
                <thead>
                  <tr>
                    <th className="ps-3">Period</th>
                    <th>Weekly Breakdown</th>
                    <th className="text-end">Amount Paid</th>
                    <th className="text-end">Expected</th>
                    <th className="text-end">Balance</th>
                    <th className="text-center">Status</th>
                    <th>Paid On</th>
                    <th className="text-center pe-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map(p => {
                    const isFull = Boolean(p.isPaid || p.amount >= MONTHLY_AMOUNT || p.paidWeeksCount === 4);
                    const isPart = Boolean(p.isPartial);
                    const amountPaid = isFull ? MONTHLY_AMOUNT : (p.amount || 0);
                    const balanceDue = Math.max(0, MONTHLY_AMOUNT - amountPaid);
                    const paidDate = amountPaid > 0 ? formatDate(p.paidDate) : '—';

                    return (
                      <tr key={p.id}>
                        <td className="ps-3 fw-semibold" style={{ color: 'var(--brand-navy)', whiteSpace: 'nowrap' }}>
                          {MONTHS[p.month - 1]} {p.year}
                        </td>
                        <td>
                          <div className="weekly-chip-list">
                            {WEEKS_LIST.map((w) => {
                              const isWeekPaid = isFull || Boolean(p.weeks?.[w.key]);
                              return (
                                <span
                                  key={w.key}
                                  className={`weekly-chip ${isWeekPaid ? 'weekly-chip--paid' : 'weekly-chip--pending'}`}
                                >
                                  {isWeekPaid ? <FaCheckCircle size={10} aria-hidden="true" /> : <FaTimesCircle size={10} aria-hidden="true" />}
                                  <span>{w.label}</span>
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="text-end" style={{ whiteSpace: 'nowrap' }}>
                          <span className="fw-bold tabular-nums" style={{ color: isFull ? 'var(--brand-forest)' : isPart ? 'var(--brand-maroon)' : 'var(--text-muted)' }}>
                            {formatINR(amountPaid)}
                          </span>
                        </td>
                        <td className="text-end small tabular-nums" style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                          {formatINR(MONTHLY_AMOUNT)}
                        </td>
                        <td className="text-end fw-semibold tabular-nums" style={{ color: balanceDue > 0 ? 'var(--brand-maroon)' : 'var(--brand-forest)', whiteSpace: 'nowrap' }}>
                          {formatINR(balanceDue)}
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
                        <td className="small tabular-nums" style={{ whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>
                          {paidDate}
                        </td>
                        <td className="text-center pe-3" style={{ whiteSpace: 'nowrap' }}>
                          {isFull ? (
                            <span className="small fw-semibold" style={{ color: 'var(--brand-forest)' }}>Cleared</span>
                          ) : (
                            <Button
                              size="sm"
                              className="btn-academic-gold py-1 px-2 d-inline-flex align-items-center gap-1"
                              style={{ minHeight: 34, fontSize: '0.76rem' }}
                              onClick={() => openPayModal(p.month, p.year, null)}
                            >
                              <FaCreditCard size={11} aria-hidden="true" /> Pay Now ({formatINR(balanceDue)})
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
      <MemberShell
        activeKey={activeSection}
        onSelectSection={handleSelectSection}
        memberProfile={memberProfile}
        badges={{
          payments: selectedMonthRemaining > 0 && !isAdmin ? `₹${selectedMonthRemaining}` : null,
          history: transactions.length > 0 ? transactions.length : null,
          notifications: notificationCount > 0 ? notificationCount : null,
          notificationUrgent: dueStatus.showTwoDayPendingAlert,
        }}
        headerTitle={sectionHeadingMap[activeSection]}
        headerSubtitle={`Membership ID: ${memberProfile?.memberId} • Batch ${memberProfile?.batch || '23-24'} • ${memberProfile?.group || 'Alumni'}`}
        headerActions={
          !isAdmin ? (
            <Button
              className="btn-academic-gold btn-sm px-3 d-inline-flex align-items-center gap-2"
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
              className="btn-academic-outline fw-bold d-inline-flex align-items-center gap-1"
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

        {/* Active Section: DASHBOARD (Unique Heritage Alumni Hub) */}
        {activeSection === 'dashboard' && (
          <div className="heritage-hub">
            {/* Editorial Alumni Identity Strip */}
            <section className="hub-identity-banner" aria-label="Member Overview">
              <div className="hub-identity-left">
                <div className="hub-monogram" aria-hidden="true">
                  {String(memberProfile?.name || 'J')
                    .trim()
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((p) => p[0] || '')
                    .join('')
                    .toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="hub-id-pills">
                    <span className="hub-id-chip">{memberProfile?.memberId}</span>
                    <span className="hub-batch-chip">
                      Batch {memberProfile?.batch || '23-24'} • {memberProfile?.group || 'Alumni'}
                    </span>
                    {memberProfile?.currentStatus && (
                      <span className="hub-status-chip">{memberProfile.currentStatus}</span>
                    )}
                  </div>
                  <h2 className="hub-hero-name text-truncate">{memberProfile?.name}</h2>
                  <div className="hub-hero-meta">
                    <FaCalendarCheck size={12} aria-hidden="true" />
                    <span>Member since {joiningDate}</span>
                    {memberProfile?.companyName && <span>• {memberProfile.companyName}</span>}
                    {!memberProfile?.companyName && memberProfile?.institutionName && (
                      <span>• {memberProfile.institutionName}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="hub-identity-actions">
                <Button
                  size="sm"
                  className="hub-ghost-btn"
                  onClick={() => handleSelectSection('profile')}
                >
                  <FaUserGraduate size={13} /> My Profile
                </Button>
                <Button
                  size="sm"
                  className="hub-gold-btn"
                  onClick={() => handleSelectSection('chat')}
                >
                  <FaComments size={13} /> Alumni Chat
                </Button>
              </div>
            </section>

            {/* Urgent / Open Due Alert */}
            {!isAdmin && dueStatus.showTwoDayPendingAlert && (
              <Alert
                variant="danger"
                className="p-3 rounded-4 d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-3"
              >
                <div className="d-flex align-items-start gap-3">
                  <FaExclamationTriangle size={20} className="text-danger mt-1 flex-shrink-0" />
                  <div>
                    <div className="fw-bold mb-1" style={{ color: '#991B1B' }}>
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

            {/* First: Member Details & Summary KPI Cards */}
            <Row className="g-3">
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="small mb-1" style={{ color: 'var(--text-muted)' }}>
                    <FaIdCard className="me-1" style={{ color: 'var(--brand-maroon)' }} /> Member &amp; ID
                  </div>
                  <div className="fw-bold text-truncate" style={{ color: 'var(--brand-navy)' }}>{memberProfile?.name}</div>
                  <div className="small mt-1"><code style={{ color: 'var(--brand-maroon)', fontWeight: 600 }}>{memberProfile?.memberId}</code></div>
                </div>
              </Col>
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="small mb-1" style={{ color: 'var(--text-muted)' }}>
                    <FaCalendarCheck className="me-1" style={{ color: 'var(--brand-navy)' }} /> Enrollment Date
                  </div>
                  <div className="fw-bold" style={{ color: 'var(--brand-navy)' }}>{joiningDate}</div>
                  <div className="small text-truncate" style={{ color: 'var(--text-muted)' }}>{memberProfile?.batch} • {memberProfile?.group}</div>
                </div>
              </Col>
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="small mb-1" style={{ color: 'var(--text-muted)' }}>
                    <FaRupeeSign className="me-1" style={{ color: 'var(--brand-gold-dark)' }} /> Current Month Plan
                  </div>
                  <div className="fw-bold tabular-nums" style={{ color: 'var(--brand-navy)' }}>₹{MONTHLY_AMOUNT} / month</div>
                  <div className="small" style={{ color: 'var(--text-muted)' }}>₹{WEEKLY_AMOUNT} weekly option</div>
                </div>
              </Col>
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="small mb-1" style={{ color: 'var(--text-muted)' }}>
                    <FaCheckCircle className="me-1" style={{ color: 'var(--brand-forest)' }} /> Amount Paid ({MONTHS[viewMonth - 1]})
                  </div>
                  <div className="fw-bold fs-4 tabular-nums" style={{ color: 'var(--brand-forest)' }}>₹{selectedMonthAmount}</div>
                  <div className="small tabular-nums" style={{ color: 'var(--text-muted)' }}>All-time paid: ₹{totalPaid.toLocaleString()}</div>
                </div>
              </Col>
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="small mb-1" style={{ color: 'var(--text-muted)' }}>
                    <FaClock className="me-1" style={{ color: 'var(--brand-maroon)' }} /> Outstanding Balance
                  </div>
                  <div
                    className="fw-bold fs-4 tabular-nums"
                    style={{ color: selectedMonthRemaining > 0 ? 'var(--brand-maroon)' : 'var(--brand-forest)' }}
                  >
                    ₹{selectedMonthRemaining}
                  </div>
                  <div className="small" style={{ color: 'var(--text-muted)' }}>{MONTHS[viewMonth - 1]} {viewYear}</div>
                </div>
              </Col>
              <Col xs={6} md={4}>
                <div className="kpi-card">
                  <div className="small mb-1" style={{ color: 'var(--text-muted)' }}>
                    <FaHistory className="me-1" style={{ color: 'var(--brand-navy)' }} /> Full Months Cleared
                  </div>
                  <div className="fw-bold fs-4 tabular-nums" style={{ color: 'var(--brand-navy)' }}>{fullPaidCount}</div>
                  <div className="small tabular-nums" style={{ color: 'var(--text-muted)' }}>{partialCount} partial • ₹{pendingDues} logged pending</div>
                </div>
              </Col>
            </Row>

            {/* Next: Campus Event Details & Published Photos */}
            <EventShowcase
              events={events}
              loading={eventsLoading}
              error={eventsError}
              migrationRequired={eventsMigrationRequired}
              onRetry={() => loadCampusEvents({ silent: false })}
            />
          </div>
        )}

        {/* Active Section: DEDICATED GROUP CHAT VIEW */}
        {activeSection === 'chat' && (
          <div className="mb-4">
            <AlumniGroupChat currentUser={currentUser} isAdmin={isAdmin} compact={false} />
          </div>
        )}

        {/* Active Section: MY PROFILE */}
        {activeSection === 'profile' && (
          <div className="surface-card mb-4">
            <div className="ui-table-header">
              <div className="ui-table-header-title">
                <span className="ui-table-header-icon" aria-hidden="true">
                  <FaUserGraduate />
                </span>
                <span>Alumni Membership Information</span>
              </div>
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <small className="ui-table-header-meta">
                  Academic and current professional profile
                </small>
                {!isAdmin && memberProfile && !editingProfile && (
                  <Button
                    size="sm"
                    className="btn-academic-gold py-1 px-3 d-inline-flex align-items-center gap-1"
                    style={{ minHeight: 34, fontSize: '0.78rem' }}
                    onClick={openProfileEditor}
                  >
                    <FaEdit aria-hidden="true" /> Edit Profile
                  </Button>
                )}
              </div>
            </div>
            <div className="p-3 p-sm-4">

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
                    <Form.Label className="fw-semibold small">Full Name *</Form.Label>
                    <Form.Control
                      value={profileForm.name || ''}
                      onChange={(e) => updateProfileField('name', e.target.value)}
                      isInvalid={Boolean(profileErrors.name)}
                    />
                    {profileErrors.name && (
                      <Form.Control.Feedback type="invalid" className="d-block">{profileErrors.name}</Form.Control.Feedback>
                    )}
                  </Col>
                  <Col xs={12} sm={6}>
                    <Form.Label className="fw-semibold small">Mobile Number *</Form.Label>
                    <Form.Control
                      value={profileForm.phone || ''}
                      onChange={(e) => updateProfileField('phone', e.target.value)}
                      isInvalid={Boolean(profileErrors.phone)}
                    />
                    {profileErrors.phone && (
                      <Form.Control.Feedback type="invalid" className="d-block">{profileErrors.phone}</Form.Control.Feedback>
                    )}
                  </Col>
                  <Col xs={12} sm={4}>
                    <Form.Label className="fw-semibold small">Date of Birth</Form.Label>
                    <Form.Control
                      type="date"
                      value={profileForm.dateOfBirth || ''}
                      onChange={(e) => updateProfileField('dateOfBirth', e.target.value)}
                      isInvalid={Boolean(profileErrors.dateOfBirth)}
                    />
                  </Col>
                  <Col xs={6} sm={4}>
                    <Form.Label className="fw-semibold small">School Batch</Form.Label>
                    <Form.Control
                      value={profileForm.batch || ''}
                      onChange={(e) => updateProfileField('batch', e.target.value)}
                    />
                  </Col>
                  <Col xs={6} sm={4}>
                    <Form.Label className="fw-semibold small">School Group *</Form.Label>
                    <Form.Select
                      value={profileForm.group || ''}
                      onChange={(e) => updateProfileField('group', e.target.value)}
                      isInvalid={Boolean(profileErrors.group)}
                    >
                      {SCHOOL_GROUPS.map((g) => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </Form.Select>
                  </Col>

                  {profileForm.currentStatus !== 'Student' && (
                    <>
                      <Col xs={12} sm={6}>
                        <Form.Label className="fw-semibold small">College / Institution</Form.Label>
                        <Form.Control
                          value={profileForm.institutionName || ''}
                          onChange={(e) => updateProfileField('institutionName', e.target.value)}
                          placeholder="Optional"
                        />
                      </Col>
                      <Col xs={12} sm={6}>
                        <Form.Label className="fw-semibold small">Degree / Course</Form.Label>
                        <Form.Control
                          value={profileForm.degree || ''}
                          onChange={(e) => updateProfileField('degree', e.target.value)}
                          placeholder="Optional"
                        />
                      </Col>
                      <Col xs={12} sm={4}>
                        <Form.Label className="fw-semibold small">Department</Form.Label>
                        <Form.Control
                          value={profileForm.department || ''}
                          onChange={(e) => updateProfileField('department', e.target.value)}
                          placeholder="Optional"
                        />
                      </Col>
                      <Col xs={6} sm={4}>
                        <Form.Label className="fw-semibold small">Graduation Year</Form.Label>
                        <Form.Control
                          value={profileForm.expectedGraduationYear || ''}
                          onChange={(e) => updateProfileField('expectedGraduationYear', e.target.value)}
                          placeholder="e.g. 2024"
                          maxLength={4}
                          isInvalid={Boolean(profileErrors.expectedGraduationYear)}
                        />
                      </Col>
                      <Col xs={6} sm={4}>
                        <Form.Label className="fw-semibold small">Register Number</Form.Label>
                        <Form.Control
                          value={profileForm.registerNumber || ''}
                          onChange={(e) => updateProfileField('registerNumber', e.target.value)}
                          placeholder="Optional"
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
                  <Form.Label className="fw-semibold small">Remarks / Bio</Form.Label>
                  <Form.Control
                    as="textarea"
                    rows={2}
                    value={profileForm.notes || ''}
                    onChange={(e) => updateProfileField('notes', e.target.value)}
                  />
                </Form.Group>

                <div className="d-flex gap-2 flex-wrap">
                  <Button type="submit" className="btn-academic-gold btn-sm px-4" disabled={profileSaving}>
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
                  <Button className="btn-academic-gold btn-sm" onClick={() => handleSelectSection('payments')}>
                    Go to Contribution Payments <FaArrowRight className="ms-1" size={12} />
                  </Button>
                  <Button className="btn-academic-outline" size="sm" onClick={() => handleSelectSection('history')}>
                    View Payment History
                  </Button>
                </div>
              </>
            )}
            </div>
          </div>
        )}

        {/* Active Section: CONTRIBUTION / PAYMENTS */}
        {activeSection === 'payments' && (
          <>
            {!isAdmin && renderMonthlyPaymentSection()}
            {!isAdmin && renderMonthlyLedgerTable()}
            {!isAdmin && renderTransactionHistoryTable()}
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
          <div className="surface-card mb-4">
            <div className="ui-table-header">
              <div className="ui-table-header-title">
                <span className="ui-table-header-icon" aria-hidden="true">
                  <FaBell />
                </span>
                <span>Weekly Schedule &amp; Payment Alerts</span>
              </div>
              <small className="ui-table-header-meta">
                {MONTHS[currentMonth - 1]} {currentYear} collection window
              </small>
            </div>
            <div className="p-3 p-sm-4">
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
                <Button size="sm" className="btn-academic-gold" onClick={() => openPayModal(currentMonth, currentYear, weekSchedule.currentWeek.key)}>
                  Pay ₹{WEEKLY_AMOUNT}
                </Button>
              </Alert>
            )}

            <Row className="g-2 mt-2">
              {WEEKS_LIST.map((w) => {
                const paid = dueStatus.isFullMonthPaid || Boolean(currentMonthPay?.weeks?.[w.key]);
                return (
                  <Col xs={6} md={3} key={w.key}>
                    <div className="ui-surface-subcard p-3 rounded-3">
                      <div className="fw-bold small" style={{ color: 'var(--brand-navy)' }}>{w.label}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>₹{w.amount} contribution</div>
                      <div className="mt-2">
                        {paid ? <span className="badge-paid">Paid</span> : <span className="badge-pending">Pending</span>}
                      </div>
                    </div>
                  </Col>
                );
              })}
            </Row>
            </div>
          </div>
        )}
      </MemberShell>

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
      <Modal show={showSwitchModal} onHide={() => setShowSwitchModal(false)} centered>
        <Modal.Header closeButton closeVariant="white">
          <Modal.Title className="fw-bold fs-5 text-white d-flex align-items-center gap-2">
            <FaExchangeAlt style={{ color: 'var(--brand-gold)' }} /> Switch to Member Account
          </Modal.Title>
        </Modal.Header>
        <Modal.Body className="p-4">
          <p className="mb-2 fw-semibold" style={{ color: 'var(--brand-navy)' }}>
            Are you sure you want to switch to an Alumni Member account?
          </p>
          <p className="small mb-0" style={{ color: 'var(--text-muted)' }}>
            You will be signed out of your Administrator session and taken to the Member Login page.
          </p>
        </Modal.Body>
        <Modal.Footer>
          <Button variant="outline-secondary" size="sm" onClick={() => setShowSwitchModal(false)}>
            Cancel
          </Button>
          <Button className="btn-academic-gold" size="sm" onClick={handleConfirmSwitch}>
            Sign Out &amp; Switch
          </Button>
        </Modal.Footer>
      </Modal>
    </>
  );
}
