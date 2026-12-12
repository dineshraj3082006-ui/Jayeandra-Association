import React, { useState, useEffect } from 'react';
import { Container, Row, Col, Button } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import PublicNavbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import { subscribeToActiveMembers, subscribeToDirectoryMembers, getPublicHomeSummary } from '../../services/memberService';
import { getMonthlyTotals, getPaymentStatusOverview } from '../../services/paymentService';
import { getCurrentWeekSchedule } from '../../services/dueScheduleService';
import {
  FaUsers, FaRupeeSign, FaCalendarCheck, FaSchool,
  FaHandHoldingHeart, FaGraduationCap, FaArrowRight,
  FaPhoneAlt, FaEnvelope, FaGlobe, FaShieldAlt, FaChartLine,
  FaCheckCircle, FaQuoteLeft, FaCompass, FaBullseye, FaLock,
  FaBell, FaCreditCard
} from 'react-icons/fa';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function HomePage() {
  const [memberCount, setMemberCount] = useState(null);
  const [recentMonth, setRecentMonth] = useState('');
  const [totalCollected, setTotalCollected] = useState(null);
  const [statsStatus, setStatsStatus] = useState('loading');
  const { currentUser, isAdmin } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    let cancelled = false;
    let unsubMembers = null;
    setStatsStatus('loading');

    getPublicHomeSummary().then((summary) => {
      if (cancelled) return;
      if (summary?.status === 'ok') {
        setMemberCount(summary.activeMemberCount);
        setTotalCollected(summary.currentMonthCollected);
        setStatsStatus('loaded');
        return;
      }

      // Only query authenticated routes when signed in; never bypass RLS for anonymous visitors
      if (currentUser) {
        if (isAdmin) {
          unsubMembers = subscribeToActiveMembers((members) => {
            if (!cancelled) {
              setMemberCount(members.length);
              setStatsStatus('loaded');
            }
          });
          getMonthlyTotals(1)
            .then((data) => {
              if (!cancelled && data.length > 0) setTotalCollected(data[0].total);
            })
            .catch(() => {});
        } else {
          const nowDate = new Date();
          unsubMembers = subscribeToDirectoryMembers((members) => {
            if (!cancelled) {
              setMemberCount(members.length);
              setStatsStatus('loaded');
            }
          });
          getPaymentStatusOverview(nowDate.getMonth() + 1, nowDate.getFullYear())
            .then((ov) => {
              if (!cancelled && ov?.restrictedOverview && ov.summary) {
                setTotalCollected(Number(ov.summary.totalCollected || 0));
              }
            })
            .catch(() => {});
        }
        return;
      }

      setMemberCount(null);
      setTotalCollected(null);
      setStatsStatus('unavailable');
    });

    const now = new Date();
    setRecentMonth(MONTH_NAMES[now.getMonth()]);

    return () => {
      cancelled = true;
      if (typeof unsubMembers === 'function') unsubMembers();
    };
  }, [currentUser, isAdmin]);

  const loggedInUser = currentUser;
  const weekSchedule = getCurrentWeekSchedule();

  function handleActionClick(targetPath, actionName = 'access this section') {
    if (loggedInUser) {
      navigate(targetPath);
    } else {
      navigate('/member/login', {
        state: {
          from: targetPath,
          message: `Please log in to ${actionName}.`
        }
      });
    }
  }

  function handleRegisterCta() {
    if (loggedInUser) {
      navigate(loggedInUser.role === 'admin' ? '/admin/dashboard' : '/member/dashboard');
    } else {
      navigate('/member/register');
    }
  }

  function handleCardKeyDown(e, targetPath, actionName) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleActionClick(targetPath, actionName);
    }
  }

  return (
    <div style={{ backgroundColor: 'var(--bg-deep)', minHeight: '100vh', color: 'var(--text-primary)', overflowX: 'hidden' }}>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <PublicNavbar />

      <main id="main-content">
      {/* ── Regal Hero Section ─────────────────────────────────────────── */}
      <section className="hero-section text-center position-relative">
        <Container>
          <div className="hero-editorial-card">

            {/* Official Jayeandra Alumni Emblem Logo */}
            <div className="mb-3 mb-md-4 d-inline-block position-relative">
              <div
                className="rounded-circle overflow-hidden shadow-lg hero-logo-emblem"
                style={{
                  margin: '0 auto',
                  border: '2.5px solid rgba(197, 155, 39, 0.75)',
                  boxShadow: '0 0 45px rgba(197, 155, 39, 0.3)',
                  background: '#07090e'
                }}
              >
                <img
                  src="/logo.png"
                  alt="Jayeandra Alumni Association Official Emblem"
                  width="155"
                  height="155"
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              </div>
            </div>

            {/* School Formal Nomenclature Badge */}
            <div className="d-flex justify-content-center mb-3">
              <div
                className="d-inline-flex align-items-center justify-content-center gap-2 text-wrap text-center py-2 px-3 px-sm-4"
                style={{
                  background: 'rgba(197, 155, 39, 0.08)',
                  border: '1px solid rgba(197, 155, 39, 0.35)',
                  borderRadius: 50,
                  color: '#dfb74c',
                  fontSize: 'clamp(0.72rem, 2.4vw, 0.86rem)',
                  fontWeight: 600,
                  letterSpacing: '0.03em',
                  maxWidth: '100%',
                  lineHeight: 1.4
                }}
              >
                <FaSchool size={15} style={{ color: '#dfb74c', flexShrink: 0 }} />
                <span>
                  Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric. Hr. Sec. School, Villupuram
                </span>
              </div>
            </div>

            {/* Main Academic Title */}
            <h1 className="academic-title mb-2" style={{ fontSize: 'clamp(1.75rem, 5.5vw, 3.6rem)', lineHeight: 1.2 }}>
              <span className="gold-gradient-title">Jayeandra Association</span>
            </h1>

            <p className="lead mb-4 mx-auto" style={{ maxWidth: 720, fontSize: 'clamp(0.95rem, 2.5vw, 1.15rem)', color: '#94a3b8', fontWeight: 400, lineHeight: 1.75 }}>
              A lifelong fellowship honoring our alma mater, cultivating camaraderie,
              and championing mutual support across generations of scholars.
            </p>

            <div className="mb-4">
              <span
                className="fst-italic px-3 py-1 text-uppercase"
                style={{
                  fontSize: 'clamp(0.72rem, 2vw, 0.82rem)',
                  letterSpacing: '0.12em',
                  color: '#dfb74c',
                  borderTop: '1px solid rgba(197, 155, 39, 0.3)',
                  borderBottom: '1px solid rgba(197, 155, 39, 0.3)'
                }}
              >
                Together We Grow • Together We Stand
              </span>
            </div>

            {/* Structured CTAs with full responsiveness */}
            <div className="d-flex justify-content-center gap-2 gap-sm-3 flex-wrap pt-2">
              <Button
                onClick={handleRegisterCta}
                className="btn-academic-gold d-inline-flex align-items-center justify-content-center gap-2 w-100 w-sm-auto"
              >
                <FaGraduationCap size={16} /> {loggedInUser ? 'Open My Dashboard' : 'Register as a Member'}
              </Button>
              <Button
                onClick={() => handleActionClick('/members', 'view the member directory')}
                className="btn-academic-outline d-inline-flex align-items-center justify-content-center gap-2 w-100 w-sm-auto"
              >
                <FaUsers size={15} /> Member Directory {!loggedInUser && <FaLock className="ms-1 opacity-75" size={12} />}
              </Button>
              <Button
                onClick={() => handleActionClick('/payment-status', 'view payment records')}
                className="btn-academic-outline d-inline-flex align-items-center justify-content-center gap-2 w-100 w-sm-auto"
              >
                <FaCalendarCheck size={15} /> View Payment Status {!loggedInUser && <FaLock className="ms-1 opacity-75" size={12} />}
              </Button>
            </div>
          </div>
        </Container>
      </section>

      {/* ── Key Metrics Staging ─────────────────────────────────────────── */}
      <section style={{ marginTop: '-26px', position: 'relative', zIndex: 10 }} aria-labelledby="key-metrics-heading">
        <h2 id="key-metrics-heading" className="visually-hidden">Association Key Metrics</h2>
        <Container>
          <Row className="g-2 g-sm-3">
            <Col xs={6} lg={3}>
              <div
                className="stat-box-regal"
                role="button"
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => handleActionClick('/members', 'view active alumni')}
                onKeyDown={(e) => handleCardKeyDown(e, '/members', 'view active alumni')}
                aria-label={`Registered Alumni: ${memberCount}. View member directory`}
              >
                <div style={{ color: '#dfb74c', marginBottom: 6 }}>
                  <FaUsers size={24} />
                </div>
                <div className="fw-bold tabular-nums mb-1" style={{ fontSize: 'clamp(1.35rem, 3.5vw, 2rem)', color: '#ffffff', lineHeight: 1.15 }}>
                  {statsStatus === 'loading' ? '...' : memberCount !== null ? memberCount : '—'}
                </div>
                <div style={{ color: '#f8fafc', fontSize: 'clamp(0.68rem, 1.8vw, 0.85rem)', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  Registered Alumni
                </div>
                {statsStatus === 'unavailable' && memberCount === null && (
                  <div className="small text-muted mt-1" style={{ fontSize: '0.72rem' }}>
                    Sign in to view directory
                  </div>
                )}
              </div>
            </Col>

            <Col xs={6} lg={3}>
              <div
                className="stat-box-regal"
                role="button"
                tabIndex={0}
                style={{ cursor: 'pointer' }}
                onClick={() => handleActionClick('/payment-status', 'view collections')}
                onKeyDown={(e) => handleCardKeyDown(e, '/payment-status', 'view collections')}
                aria-label={totalCollected !== null ? `${recentMonth} Collections: ₹${totalCollected.toLocaleString()}. View payment status` : `${recentMonth} Collections: sign in to view payment status`}
              >
                <div style={{ color: '#10b981', marginBottom: 6 }}>
                  <FaRupeeSign size={24} />
                </div>
                <div className="fw-bold tabular-nums mb-1" style={{ fontSize: 'clamp(1.25rem, 3.3vw, 2rem)', color: '#ffffff', lineHeight: 1.15 }}>
                  {statsStatus === 'loading' ? '...' : totalCollected !== null ? `₹${totalCollected.toLocaleString()}` : '—'}
                </div>
                <div style={{ color: '#f8fafc', fontSize: 'clamp(0.68rem, 1.8vw, 0.85rem)', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  {recentMonth} Collections
                </div>
                {statsStatus === 'unavailable' && totalCollected === null && (
                  <div className="small text-muted mt-1" style={{ fontSize: '0.72rem' }}>
                    Sign in to view ledger
                  </div>
                )}
              </div>
            </Col>

            <Col xs={6} lg={3}>
              <div className="stat-box-regal">
                <div style={{ color: '#dfb74c', marginBottom: 6 }}>
                  <FaHandHoldingHeart size={24} />
                </div>
                <div className="fw-bold tabular-nums mb-1" style={{ fontSize: 'clamp(1.35rem, 3.5vw, 2rem)', color: '#ffffff', lineHeight: 1.15 }}>₹100</div>
                <div style={{ color: '#f8fafc', fontSize: 'clamp(0.68rem, 1.8vw, 0.85rem)', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  Monthly Dues
                </div>
              </div>
            </Col>

            <Col xs={6} lg={3}>
              <div className="stat-box-regal">
                <div style={{ color: '#06b6d4', marginBottom: 6 }}>
                  <FaSchool size={24} />
                </div>
                <div className="fw-bold mb-1" style={{ fontSize: 'clamp(1.2rem, 3vw, 1.7rem)', color: '#ffffff', lineHeight: 1.15 }}>Villupuram</div>
                <div style={{ color: '#f8fafc', fontSize: 'clamp(0.68rem, 1.8vw, 0.85rem)', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                  PIN: 605 601
                </div>
              </div>
            </Col>
          </Row>
        </Container>
      </section>

      {/* ── About Association & Editorial Stanza ─────────────────────── */}
      <section id="about" className="py-4 py-md-5 mt-4 mt-md-5" style={{ scrollMarginTop: 84 }}>
        <Container>
          <div className="dark-card p-4 p-md-5 position-relative overflow-hidden">
            <Row className="align-items-center g-4 g-lg-5">
              <Col lg={8}>
                <span className="badge px-3 py-1 rounded-pill fw-semibold text-uppercase mb-3" style={{ background: 'rgba(197, 155, 39, 0.12)', color: '#dfb74c', border: '1px solid rgba(197, 155, 39, 0.3)', letterSpacing: '0.06em' }}>
                  About Association
                </span>
                <h2 className="academic-title mb-3" style={{ fontSize: 'clamp(1.5rem, 3.5vw, 2.1rem)' }}>
                  Our Unity. Our Strength. Our Future.
                </h2>
                <p style={{ color: '#94a3b8', fontSize: '1rem', lineHeight: 1.8 }}>
                  Time may change our paths, careers, and destinations, but the bond we forged at Sri Jayeandra Saraswathy
                  Vidyaalayaa endures. Our association provides a dignified forum to rekindle enduring friendships,
                  extend mentorship to one another, and build a lasting welfare foundation.
                </p>
                <p className="fw-semibold mb-0" style={{ color: '#dfb74c', fontSize: '0.98rem' }}>
                  We believe that even the smallest contribution, combined with collective dedication, fosters enduring generational progress.
                </p>
              </Col>
              <Col lg={4} className="text-center text-lg-end">
                <div className="p-3 p-sm-4 rounded-4" style={{ background: '#07090e', border: '1px solid rgba(255,255,255,0.06)' }}>
                  <FaQuoteLeft size={28} className="mb-2 opacity-40" style={{ color: '#dfb74c' }} />
                  <p className="fst-italic text-white mb-2" style={{ fontSize: '0.94rem', lineHeight: 1.65 }}>
                    "The strength of an association is not measured by how many people belong to it, but by how strongly its members stand together."
                  </p>
                  <small className="fw-bold" style={{ color: '#dfb74c' }}>— Jayeandra Association</small>
                </div>
              </Col>
            </Row>
          </div>
        </Container>
      </section>

      {/* ── Mission & Vision ─────────────────────────────────────────────── */}
      <section className="py-3 py-md-4">
        <Container>
          <Row className="g-3 g-md-4">
            <Col md={6}>
              <div className="pillar-card-regal">
                <div className="rounded-3 p-3 d-inline-block mb-3" style={{ background: 'rgba(197, 155, 39, 0.1)', color: '#dfb74c' }}>
                  <FaBullseye size={26} />
                </div>
                <h3 className="academic-title mb-3" style={{ fontSize: '1.4rem' }}>Our Mission</h3>
                <p style={{ color: '#94a3b8', lineHeight: 1.75, fontSize: '0.95rem' }} className="mb-0">
                  To cultivate a unified, dignified, and proactive association where every alumnus feels acknowledged,
                  supported, and connected. We foster lifelong professional mentorship, mutual assistance, and concerted initiatives for our school community.
                </p>
              </div>
            </Col>

            <Col md={6}>
              <div className="pillar-card-regal">
                <div className="rounded-3 p-3 d-inline-block mb-3" style={{ background: 'rgba(99, 102, 241, 0.1)', color: '#818cf8' }}>
                  <FaCompass size={26} />
                </div>
                <h3 className="academic-title mb-3" style={{ fontSize: '1.4rem' }}>Our Vision</h3>
                <p style={{ color: '#94a3b8', lineHeight: 1.75, fontSize: '0.95rem' }} className="mb-0">
                  To establish an association that stands resilient through decades — an institution founded upon mutual honor,
                  fiscal integrity, and collective responsibility, actively empowering current and future alumni.
                </p>
              </div>
            </Col>
          </Row>
        </Container>
      </section>

      {/* ── One Community. One Responsibility. ──────────────────────────── */}
      <section className="py-4 py-md-5 my-4" style={{ background: '#0a0d16', borderTop: '1px solid var(--border-subtle)', borderBottom: '1px solid var(--border-subtle)' }}>
        <Container>
          <Row className="align-items-center g-4 g-lg-5">
            <Col lg={7}>
              <span className="badge px-3 py-1 rounded-pill fw-semibold text-uppercase mb-3" style={{ background: '#dfb74c', color: '#07090e', letterSpacing: '0.06em' }}>
                Civic Responsibility
              </span>
              <h2 className="academic-title mb-3" style={{ fontSize: 'clamp(1.5rem, 3.5vw, 2.1rem)' }}>
                One Community. One Responsibility.
              </h2>
              <p style={{ color: '#94a3b8', lineHeight: 1.8, fontSize: '0.98rem' }}>
                Every alumnus forms an essential link in our collective chain. The monthly contribution of <strong className="text-white">₹100</strong> is
                a testament of steadfast commitment, active fellowship, and joint stewardship of our shared heritage.
              </p>
              <p style={{ color: '#94a3b8', lineHeight: 1.8, fontSize: '0.98rem' }}>
                When all members contribute consistently, small individual actions solidify into an unyielding financial pillar for upcoming generations.
              </p>

              <div className="d-flex flex-column flex-sm-row gap-2 gap-sm-3 mt-4">
                <Button
                  onClick={() => handleActionClick('/payment-status', 'view payment status')}
                  className="btn-academic-gold d-inline-flex align-items-center justify-content-center gap-2"
                >
                  View Payment Status {!loggedInUser && <FaLock className="ms-1 opacity-75" size={12} />} <FaArrowRight className="ms-1" />
                </Button>
                <Button
                  onClick={() => handleActionClick('/members', 'browse the directory')}
                  className="btn-academic-outline d-inline-flex align-items-center justify-content-center gap-2"
                >
                  Browse Alumni Directory {!loggedInUser && <FaLock className="ms-1 opacity-75" size={12} />}
                </Button>
              </div>
            </Col>

            <Col lg={5}>
              <div
                className="p-4 p-md-5 rounded-4 text-center border shadow-lg mt-3 mt-lg-0"
                style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-gold)' }}
              >
                <div className="badge px-3 py-1 rounded-pill mb-3" style={{ background: 'rgba(16,185,129,0.12)', color: '#34d399', border: '1px solid rgba(16,185,129,0.35)' }}>
                  Transparent &amp; Audited
                </div>
                <h4 className="academic-title mb-2" style={{ fontSize: '1.35rem' }}>Monthly Contribution</h4>
                <div className="display-5 fw-bold gold-gradient-title my-2" style={{ fontFamily: 'Cinzel, serif' }}>₹100</div>
                <p className="text-muted small mb-3">per member, each calendar month</p>
                <p className="small text-muted mb-0" style={{ lineHeight: 1.65 }}>
                  A humble, structured commitment ensuring our welfare corpus remains ready to assist members in need
                  and support school initiatives.
                </p>
              </div>
            </Col>
          </Row>
        </Container>
      </section>

      {/* ── Association Activities & Important Announcements ────────────── */}
      <section id="activities" className="py-4 py-md-5" style={{ scrollMarginTop: 84 }}>
        <Container>
          <Row className="g-3 g-md-4 align-items-stretch">
            <Col lg={7}>
              <div className="dark-card p-4 h-100">
                <span className="badge px-3 py-1 rounded-pill fw-semibold text-uppercase mb-2" style={{ background: 'rgba(56, 189, 248, 0.12)', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.3)', letterSpacing: '0.06em' }}>
                  Association Activities
                </span>
                <h3 className="academic-title mb-3" style={{ fontSize: '1.35rem' }}>Fellowship, Directory &amp; Digital Stewardship</h3>
                <Row className="g-3">
                  <Col sm={6}>
                    <div className="p-3 rounded-3 h-100" style={{ background: '#080c15', border: '1px solid #1d2940' }}>
                      <FaUsers className="text-warning mb-2" size={18} />
                      <div className="fw-bold text-white small mb-1">Verified Alumni Directory</div>
                      <div className="text-muted small">Connect across batches and school groups (Computer Science, Commerce, Bio Maths, Pure Science).</div>
                    </div>
                  </Col>
                  <Col sm={6}>
                    <div className="p-3 rounded-3 h-100" style={{ background: '#080c15', border: '1px solid #1d2940' }}>
                      <FaCreditCard className="text-success mb-2" size={18} />
                      <div className="fw-bold text-white small mb-1">Weekly &amp; Monthly Contributions</div>
                      <div className="text-muted small">Flexible ₹25/week or ₹100/month contributions via Razorpay Checkout with instant digital receipts.</div>
                    </div>
                  </Col>
                </Row>
              </div>
            </Col>

            <Col lg={5}>
              <div id="announcements" className="dark-card p-4 h-100" style={{ borderColor: 'rgba(223, 183, 76, 0.4)' }}>
                <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                  <span className="badge px-3 py-1 rounded-pill fw-semibold text-uppercase" style={{ background: 'rgba(223, 183, 76, 0.14)', color: '#dfb74c', border: '1px solid rgba(223, 183, 76, 0.35)' }}>
                    <FaBell className="me-1" /> Important Notice
                  </span>
                  <small className="text-info fw-semibold">{weekSchedule.currentWeek.label}</small>
                </div>
                <h4 className="academic-title mb-2" style={{ fontSize: '1.15rem' }}>
                  {MONTH_NAMES[weekSchedule.month - 1]} {weekSchedule.year} Collection Window
                </h4>
                <p className="text-muted small mb-3" style={{ lineHeight: 1.65 }}>
                  Current cycle: <strong className="text-white">{weekSchedule.currentWeek.label} ({weekSchedule.currentWeek.rangeLabel})</strong>.{' '}
                  {weekSchedule.daysRemaining === 0
                    ? 'Current week closes today.'
                    : `${weekSchedule.daysRemaining} day(s) remaining (due by ${weekSchedule.dueDateLabel}).`}
                </p>
                <Button
                  onClick={() => handleActionClick('/member/dashboard', 'open your member dashboard & pay contributions')}
                  className="hero-btn-primary btn-sm w-100"
                >
                  {loggedInUser ? 'Go to Member Dashboard' : 'Member Login & Contribute'} <FaArrowRight className="ms-2" size={12} />
                </Button>
              </div>
            </Col>
          </Row>
        </Container>
      </section>

      {/* ── Core Values: What Makes Us Strong ────────────────────────────── */}
      <section className="py-4 py-md-5">
        <Container>
          <div className="text-center mb-4 mb-md-5">
            <span className="badge px-3 py-1 rounded-pill fw-semibold text-uppercase mb-2" style={{ background: 'rgba(197, 155, 39, 0.12)', color: '#dfb74c', border: '1px solid rgba(197, 155, 39, 0.3)', letterSpacing: '0.06em' }}>
              Institutional Pillars
            </span>
            <h2 className="academic-title" style={{ fontSize: 'clamp(1.5rem, 3.5vw, 2.1rem)' }}>What Makes Us Strong?</h2>
            <p className="mx-auto" style={{ maxWidth: 640, color: '#94a3b8', fontSize: '0.95rem' }}>
              The principled values governing our alumni brotherhood.
            </p>
          </div>

          <Row className="g-3 g-md-4">
            {[
              {
                icon: <FaUsers size={22} />,
                color: '#dfb74c',
                title: 'Unity',
                desc: 'Standing firm together regardless of graduation year, background, or geographic distance.'
              },
              {
                icon: <FaShieldAlt size={22} />,
                color: '#10b981',
                title: 'Trust',
                desc: 'Practicing absolute transparency, publishing monthly dues, and maintaining fiscal integrity.'
              },
              {
                icon: <FaHandHoldingHeart size={22} />,
                color: '#ec4899',
                title: 'Support',
                desc: 'Assisting brethren in times of need, cheering personal triumphs, and sharing career pathways.'
              },
              {
                icon: <FaCheckCircle size={22} />,
                color: '#818cf8',
                title: 'Commitment',
                desc: 'Contributing consistently towards our shared goals and upholding the school’s esteemed reputation.'
              },
              {
                icon: <FaChartLine size={22} />,
                color: '#06b6d4',
                title: 'Growth',
                desc: 'Mentoring junior scholars, celebrating alumni achievements, and investing in our collective future.'
              }
            ].map((pillar, i) => (
              <Col xs={12} sm={6} lg={i === 4 ? 12 : 6} key={i}>
                <div className="pillar-card-regal d-flex align-items-start gap-3">
                  <div
                    className="rounded-3 p-3 d-flex align-items-center justify-content-center flex-shrink-0"
                    style={{ background: `${pillar.color}15`, color: pillar.color, width: 48, height: 48 }}
                  >
                    {pillar.icon}
                  </div>
                  <div>
                    <h5 className="fw-bold mb-2" style={{ fontSize: '1.1rem', color: '#ffffff' }}>{pillar.title}</h5>
                    <p className="small mb-0" style={{ color: '#94a3b8', lineHeight: 1.65 }}>
                      {pillar.desc}
                    </p>
                  </div>
                </div>
              </Col>
            ))}
          </Row>
        </Container>
      </section>

      {/* ── Closing Call: Together We Are Stronger ────────────────────────── */}
      <section className="py-4 py-md-5" style={{ background: '#05070c' }}>
        <Container>
          <div className="text-center p-4 p-md-5 rounded-4 dark-card" style={{ borderColor: 'var(--border-gold)' }}>
            <h2 className="academic-title mb-3" style={{ fontSize: 'clamp(1.5rem, 4vw, 2.5rem)' }}>
              Our Members. Our Strength.
            </h2>
            <p className="mx-auto text-muted mb-4" style={{ maxWidth: 740, fontSize: 'clamp(0.92rem, 2.5vw, 1.05rem)', lineHeight: 1.8 }}>
              Every member brings irreplaceable value to our fraternity. Let us preserve our association as an honorable sanctuary
              where no alumnus feels forgotten, where mutual respect thrives, and where brotherhood remains our greatest emblem.
            </p>

            <div className="mb-4">
              <span className="fst-italic fw-semibold text-wrap d-inline-block" style={{ color: '#dfb74c', fontSize: 'clamp(0.85rem, 2.4vw, 1.02rem)' }}>
                Let's stay connected • Let's support each other • Let's build something that lasts
              </span>
            </div>

            <h3 className="academic-title gold-gradient-title mb-4" style={{ fontSize: 'clamp(1.3rem, 3.5vw, 1.8rem)' }}>
              Together, We Are Stronger
            </h3>

            <div className="d-flex flex-column flex-sm-row justify-content-center gap-2 gap-sm-3">
              <Button
                onClick={handleRegisterCta}
                className="btn-academic-gold"
              >
                {loggedInUser ? 'Open Portal Dashboard' : 'Register as a Member'}
              </Button>
              <Button
                onClick={() => handleActionClick('/members', 'meet active members')}
                className="btn-academic-outline"
              >
                Meet Active Members {!loggedInUser && <FaLock className="ms-1 opacity-75" size={12} />}
              </Button>
            </div>
          </div>
        </Container>
      </section>

      {/* ── Official School Contact Bar ─────────────────────────────────── */}
      <section id="contact" className="py-3 py-md-4" style={{ background: '#030407', borderTop: '1px solid var(--border-subtle)', scrollMarginTop: 84 }}>
        <Container>
          <Row className="align-items-center text-white g-3">
            <Col lg={7}>
              <div className="d-flex align-items-center gap-3">
                <div className="rounded-circle p-2 d-flex align-items-center justify-content-center flex-shrink-0" style={{ background: 'var(--bg-surface)', border: '1px solid var(--border-subtle)', width: 44, height: 44 }}>
                  <FaSchool size={20} style={{ color: '#dfb74c' }} />
                </div>
                <div>
                  <h3 className="academic-title mb-0" style={{ fontSize: 'clamp(0.88rem, 2.5vw, 1rem)', letterSpacing: '0.03em' }}>Sri Jayeandra Saraswathy Vidyaalayaa</h3>
                  <small style={{ color: '#94a3b8', fontSize: '0.78rem' }}>
                    Sri Jayeandra Saraswathy Road, Jayeandrapuri, Villupuram — 605 601
                  </small>
                </div>
              </div>
            </Col>

            <Col lg={5}>
              <div className="d-flex flex-wrap justify-content-start justify-content-lg-end gap-2 pt-2 pt-lg-0">
                <a
                  href="tel:+919944759759"
                  className="btn btn-sm btn-outline-light rounded-2 px-3 py-2 d-inline-flex align-items-center gap-2 flex-grow-1 flex-sm-grow-0"
                  style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)', minHeight: 44 }}
                >
                  <FaPhoneAlt style={{ color: '#dfb74c' }} /> +91 99447 59759
                </a>
                <a
                  href="mailto:office@sjsv.in"
                  className="btn btn-sm btn-outline-light rounded-2 px-3 py-2 d-inline-flex align-items-center gap-2 flex-grow-1 flex-sm-grow-0"
                  style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)', minHeight: 44 }}
                >
                  <FaEnvelope style={{ color: '#06b6d4' }} /> office@sjsv.in
                </a>
                <a
                  href="https://sjsv.in"
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-sm rounded-2 px-3 py-2 d-inline-flex align-items-center justify-content-center gap-2 fw-semibold flex-grow-1 flex-sm-grow-0"
                  style={{ background: 'linear-gradient(135deg, #dfb74c, #c59b27)', color: '#07090e', minHeight: 44 }}
                >
                  <FaGlobe /> sjsv.in
                </a>
              </div>
            </Col>
          </Row>
        </Container>
      </section>
      </main>

      <Footer />
    </div>
  );
}
