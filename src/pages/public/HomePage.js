import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Container, Row, Col, Button, Modal } from 'react-bootstrap';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import PublicNavbar from '../../components/Navbar';
import HomeIntroCurtain from '../../components/HomeIntroCurtain';
import CircularCarousel, { CAMPUS_CAROUSEL_ITEMS } from '../../components/CircularCarousel';
import Footer from '../../components/Footer';
import {
  shouldPlayHomepageIntro,
  markHomepageIntroConsumed,
} from '../../services/introOrchestrator';
import { subscribeToActiveMembers, subscribeToDirectoryMembers, getPublicHomeSummary } from '../../services/memberService';
import { getMonthlyTotals, getPaymentStatusOverview } from '../../services/paymentService';
import {
  FaUsers, FaRupeeSign, FaCalendarCheck, FaSchool,
  FaHandHoldingHeart, FaGraduationCap, FaArrowRight,
  FaPhoneAlt, FaEnvelope, FaGlobe, FaShieldAlt, FaChartLine,
  FaCheckCircle, FaQuoteLeft, FaCompass, FaBullseye, FaLock,
  FaCreditCard, FaUserGraduate, FaImages, FaChevronLeft, FaChevronRight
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
  const [introStage, setIntroStage] = useState(() =>
    shouldPlayHomepageIntro() ? 'splash' : 'done'
  );
  const [navHeight, setNavHeight] = useState(72);
  const [isMobileCarousel, setIsMobileCarousel] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767.98px)').matches
      : false
  );
  const [carouselPreset, setCarouselPreset] = useState('cylinder');
  const [lightboxIdx, setLightboxIdx] = useState(null);
  const crestTargetRef = useRef(null);
  const navbarRef = useRef(null);
  const { currentUser, isAdmin } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(max-width: 767.98px)');
    const update = (e) => setIsMobileCarousel(e.matches);
    setIsMobileCarousel(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  const handleSkipIntro = useCallback(() => {
    markHomepageIntroConsumed();
    setIntroStage('done');
  }, []);

  useEffect(() => {
    if (introStage === 'done') return undefined;

    const timers = [];
    if (introStage === 'splash') {
      timers.push(
        window.setTimeout(() => setIntroStage('fill'), 1000),
        window.setTimeout(() => {
          if (navbarRef.current) {
            setNavHeight(navbarRef.current.getBoundingClientRect().height || 72);
          }
          setIntroStage('morph');
        }, 1700),
        window.setTimeout(() => {
          markHomepageIntroConsumed();
          setIntroStage('hero');
        }, 2300),
        window.setTimeout(() => setIntroStage('done'), 3350)
      );
    }

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleSkipIntro();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      window.removeEventListener('keydown', onKeyDown);
    };
    // Intentionally schedule once from initial 'splash' mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const curtainActive =
      introStage === 'splash' || introStage === 'fill' || introStage === 'morph';

    if (curtainActive) {
      document.body.dataset.homeIntroCurtain = 'true';
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
    } else {
      delete document.body.dataset.homeIntroCurtain;
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    }

    return () => {
      delete document.body.dataset.homeIntroCurtain;
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    };
  }, [introStage]);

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

      // Query authenticated routes only when signed in; preserve RLS for anonymous visitors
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

  function handleActionClick(targetPath, actionName = 'access this section') {
    if (loggedInUser || targetPath === '/members' || targetPath === '/events') {
      navigate(targetPath);
    } else {
      navigate('/member/login', {
        state: {
          from: targetPath,
          message: `Please sign in to ${actionName}.`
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

  const schoolPhotoUrl = `${process.env.PUBLIC_URL || ''}/images/sjsv.jpeg`;
  const introPreHero =
    introStage === 'splash' || introStage === 'fill' || introStage === 'morph';
  const introHeroRevealing = introStage === 'hero';
  const heroStepClass = introPreHero
    ? 'intro-hero-pre'
    : introHeroRevealing
    ? 'intro-blur-reveal'
    : '';
  const heroWordClass = introPreHero
    ? 'intro-hero-pre d-inline-block'
    : introHeroRevealing
    ? 'intro-word-reveal d-inline-block'
    : '';
  const heroPhotoClass = introPreHero
    ? 'hero-photo-frame mb-0 intro-hero-pre'
    : introHeroRevealing
    ? 'hero-photo-frame mb-0 intro-photo-reveal'
    : 'hero-photo-frame mb-0';

  return (
    <div style={{ backgroundColor: 'var(--brand-ivory)', minHeight: '100vh', color: 'var(--text-primary)', overflowX: 'clip' }}>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <HomeIntroCurtain
        stage={introStage}
        crestTargetRef={crestTargetRef}
        navHeight={navHeight}
        onSkip={handleSkipIntro}
      />
      <PublicNavbar
        introStage={introStage}
        crestTargetRef={crestTargetRef}
        navbarRef={navbarRef}
      />

      <main id="main-content">
        {/* ── Heritage Split Editorial Hero ───────────────────────────────── */}
        <section className="hero-editorial-band">
          <Container>
            <Row className="align-items-center g-4 g-lg-5">
              <Col lg={7} className="text-center text-lg-start">
                <div
                  className={`d-inline-flex align-items-center gap-2 px-3 py-2 rounded-pill mb-3 ${heroStepClass}`.trim()}
                  style={{ backgroundColor: '#FFFFFF', border: '1px solid var(--border-stone)', '--intro-delay': '0ms' }}
                >
                  <img
                    src="/logo.png"
                    alt="Jayeandra Association Crest"
                    width="24"
                    height="24"
                    decoding="async"
                    className="rounded-circle flex-shrink-0"
                    style={{ objectFit: 'cover' }}
                  />
                  <span className="small fw-semibold tamil-text" style={{ color: 'var(--brand-navy)' }}>
                    ஸ்ரீ ஜெயேந்திர சரஸ்வதி வித்யாலயா • Villupuram
                  </span>
                </div>

                <h1
                  className="display-heading mb-3"
                  style={{
                    fontSize: 'clamp(2rem, 4.6vw, 3.25rem)',
                    lineHeight: 1.15,
                    color: 'var(--brand-navy)',
                  }}
                >
                  {introStage !== 'done' ? (
                    <>
                      <span
                        data-testid="hero-title-word-1"
                        className={heroWordClass}
                        style={{ '--intro-delay': '80ms' }}
                      >
                        Jayeandra
                      </span>{' '}
                      <span
                        data-testid="hero-title-word-2"
                        className={heroWordClass}
                        style={{ '--intro-delay': '160ms' }}
                      >
                        Alumni Association
                      </span>
                    </>
                  ) : (
                    'Jayeandra Alumni Association'
                  )}
                </h1>

                <p
                  className={`mb-3 mx-auto mx-lg-0 ${heroStepClass}`.trim()}
                  style={{
                    maxWidth: '58ch',
                    fontSize: 'clamp(1rem, 2.2vw, 1.12rem)',
                    color: 'var(--text-secondary)',
                    lineHeight: 1.72,
                    '--intro-delay': '240ms',
                  }}
                >
                  The official alumni fraternity of Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School, Villupuram — uniting former students in lifelong fellowship, mentorship, and transparent welfare stewardship.
                </p>

                <p
                  className={`fw-semibold mb-4 ${heroStepClass}`.trim()}
                  style={{ color: 'var(--brand-maroon)', fontSize: '0.92rem', '--intro-delay': '320ms' }}
                >
                  Once a Jayeandrian, Always a Jayeandrian
                </p>

                <div
                  className={`d-flex flex-column flex-sm-row justify-content-center justify-content-lg-start gap-2 gap-sm-3 mb-3 ${heroStepClass}`.trim()}
                  style={{ '--intro-delay': '400ms' }}
                >
                  <Button
                    onClick={handleRegisterCta}
                    className="btn-heritage-maroon hero-cta-btn"
                  >
                    <FaGraduationCap size={16} aria-hidden="true" />
                    <span>{loggedInUser ? 'Open My Dashboard' : 'Register as a Member'}</span>
                  </Button>
                  {!loggedInUser && (
                    <Button
                      as={Link}
                      to="/member/login"
                      className="btn-heritage-navy hero-cta-btn"
                    >
                      <FaUserGraduate size={14} aria-hidden="true" />
                      <span>Member Login</span>
                    </Button>
                  )}
                </div>

                <div
                  className={`d-flex flex-wrap justify-content-center justify-content-lg-start gap-3 pt-1 small ${heroStepClass}`.trim()}
                  style={{ '--intro-delay': '480ms' }}
                >
                  <Link
                    to="/members"
                    className="btn btn-link p-0 text-decoration-none fw-semibold d-inline-flex align-items-center gap-1"
                    style={{ color: 'var(--brand-navy)', minHeight: 36 }}
                  >
                    <FaUsers size={13} aria-hidden="true" />
                    <span>Alumni Directory</span>
                  </Link>
                  <span className="d-none d-sm-inline" style={{ color: 'var(--border-stone-strong)' }} aria-hidden="true">|</span>
                  <Link
                    to="/events"
                    className="btn btn-link p-0 text-decoration-none fw-semibold d-inline-flex align-items-center gap-1"
                    style={{ color: 'var(--brand-navy)', minHeight: 36 }}
                  >
                    <FaImages size={13} aria-hidden="true" />
                    <span>Events &amp; Memories</span>
                  </Link>
                  <span className="d-none d-sm-inline" style={{ color: 'var(--border-stone-strong)' }} aria-hidden="true">|</span>
                  <button
                    type="button"
                    onClick={() => handleActionClick('/payment-status', 'view contribution records')}
                    className="btn btn-link p-0 text-decoration-none fw-semibold d-inline-flex align-items-center gap-1"
                    style={{ color: 'var(--brand-navy)', minHeight: 36 }}
                  >
                    <FaCalendarCheck size={13} aria-hidden="true" />
                    <span>Contributions</span>
                    {!loggedInUser && <FaLock size={11} className="opacity-75" aria-hidden="true" />}
                  </button>
                </div>
              </Col>

              <Col lg={5}>
                <figure
                  data-testid="hero-photo-card"
                  className={heroPhotoClass}
                  style={{ '--intro-delay': '280ms' }}
                >
                  <div className="hero-photo-frame-inner">
                    <img
                      src={schoolPhotoUrl}
                      alt="Entrance archway of Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School, Villupuram"
                      width="447"
                      height="447"
                      fetchpriority="high"
                      decoding="async"
                      className="w-100 h-100 d-block"
                      style={{ objectFit: 'cover' }}
                    />
                  </div>
                  <figcaption className="hero-photo-caption">
                    <div className="tamil-text fw-semibold small" style={{ color: 'var(--brand-navy)' }}>
                      ஸ்ரீ ஜெயேந்திர சரஸ்வதி வித்யாலயா
                    </div>
                    <div className="text-muted" style={{ fontSize: '0.78rem' }}>
                      Main Entrance Arch • Villupuram — 605 601
                    </div>
                  </figcaption>
                </figure>
              </Col>
            </Row>
          </Container>
        </section>

        {/* ── Key Metrics Strip ───────────────────────────────────────────── */}
        <section className="py-4" style={{ marginTop: '-22px', position: 'relative', zIndex: 5 }} aria-labelledby="key-metrics-heading">
          <h2 id="key-metrics-heading" className="visually-hidden">Association Key Metrics</h2>
          <Container>
            <Row className="g-3">
              <Col xs={6} lg={3}>
                <div
                  className="stat-box-regal"
                  role="button"
                  tabIndex={0}
                  style={{ cursor: 'pointer' }}
                  onClick={() => handleActionClick('/members', 'view active alumni')}
                  onKeyDown={(e) => handleCardKeyDown(e, '/members', 'view active alumni')}
                  aria-label={`Registered Alumni: ${memberCount !== null ? memberCount : 'sign in to view'}`}
                >
                  <div className="mb-2" style={{ color: 'var(--brand-navy)' }}>
                    <FaUsers size={22} aria-hidden="true" />
                  </div>
                  <div className="fw-bold tabular-nums mb-1" style={{ fontSize: 'clamp(1.35rem, 3.2vw, 1.9rem)', color: 'var(--brand-navy)', lineHeight: 1.15 }}>
                    {statsStatus === 'loading' ? '…' : memberCount !== null ? memberCount : '—'}
                  </div>
                  <div className="small fw-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Registered Alumni
                  </div>
                  {statsStatus === 'unavailable' && memberCount === null && (
                    <div className="text-muted mt-1" style={{ fontSize: '0.75rem' }}>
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
                  style={{ cursor: 'pointer', borderTopColor: 'var(--brand-forest)' }}
                  onClick={() => handleActionClick('/payment-status', 'view collections')}
                  onKeyDown={(e) => handleCardKeyDown(e, '/payment-status', 'view collections')}
                  aria-label={totalCollected !== null ? `${recentMonth} Collections: ₹${totalCollected.toLocaleString()}` : `${recentMonth} Collections: sign in to view ledger`}
                >
                  <div className="mb-2" style={{ color: 'var(--brand-forest)' }}>
                    <FaRupeeSign size={22} aria-hidden="true" />
                  </div>
                  <div className="fw-bold tabular-nums mb-1" style={{ fontSize: 'clamp(1.25rem, 3.1vw, 1.9rem)', color: 'var(--brand-forest)', lineHeight: 1.15 }}>
                    {statsStatus === 'loading' ? '…' : totalCollected !== null ? `₹${totalCollected.toLocaleString('en-IN')}` : '—'}
                  </div>
                  <div className="small fw-semibold" style={{ color: 'var(--text-secondary)' }}>
                    {recentMonth} Collections
                  </div>
                  {statsStatus === 'unavailable' && totalCollected === null && (
                    <div className="text-muted mt-1" style={{ fontSize: '0.75rem' }}>
                      Sign in to view ledger
                    </div>
                  )}
                </div>
              </Col>

              <Col xs={6} lg={3}>
                <div className="stat-box-regal" style={{ borderTopColor: 'var(--brand-maroon)' }}>
                  <div className="mb-2" style={{ color: 'var(--brand-maroon)' }}>
                    <FaHandHoldingHeart size={22} aria-hidden="true" />
                  </div>
                  <div className="fw-bold tabular-nums mb-1" style={{ fontSize: 'clamp(1.35rem, 3.2vw, 1.9rem)', color: 'var(--brand-navy)', lineHeight: 1.15 }}>
                    ₹100
                  </div>
                  <div className="small fw-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Monthly Contribution
                  </div>
                  <div className="text-muted mt-1" style={{ fontSize: '0.75rem' }}>
                    ₹25/week option available
                  </div>
                </div>
              </Col>

              <Col xs={6} lg={3}>
                <div className="stat-box-regal">
                  <div className="mb-2" style={{ color: 'var(--brand-navy)' }}>
                    <FaSchool size={22} aria-hidden="true" />
                  </div>
                  <div className="fw-bold mb-1" style={{ fontSize: 'clamp(1.2rem, 2.8vw, 1.7rem)', color: 'var(--brand-navy)', lineHeight: 1.15 }}>
                    Villupuram
                  </div>
                  <div className="small fw-semibold" style={{ color: 'var(--text-secondary)' }}>
                    PIN: 605 601
                  </div>
                </div>
              </Col>
            </Row>
          </Container>
        </section>

        {/* ── About Association & Editorial Quote ─────────────────────────── */}
        <section id="about" className="py-4 py-md-5">
          <Container>
            <div className="surface-card p-4 p-md-5">
              <Row className="align-items-center g-4 g-lg-5">
                <Col lg={7}>
                  <div className="section-kicker mb-2">About the Association</div>
                  <h2 className="display-heading mb-3" style={{ fontSize: 'clamp(1.5rem, 3.2vw, 2.1rem)' }}>
                    Our Unity. Our Strength. Our Future.
                  </h2>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.98rem', lineHeight: 1.78, maxWidth: '64ch' }}>
                    Time may change our paths, careers, and destinations, yet the bond forged at Sri Jayeandra Saraswathy
                    Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School endures. Our association provides a dignified forum to rekindle friendships,
                    extend mentorship across graduating batches, and sustain a transparent welfare fund.
                  </p>
                  <p className="fw-semibold mb-0" style={{ color: 'var(--brand-maroon)', fontSize: '0.96rem' }}>
                    Every small contribution, combined with collective consistency, strengthens support for fellow alumni and our school community.
                  </p>
                </Col>
                <Col lg={5}>
                  <blockquote
                    className="p-4 rounded-4 mb-0"
                    style={{
                      backgroundColor: 'var(--brand-ivory)',
                      borderLeft: '4px solid var(--brand-maroon)',
                      borderTop: '1px solid var(--border-stone)',
                      borderRight: '1px solid var(--border-stone)',
                      borderBottom: '1px solid var(--border-stone)',
                    }}
                  >
                    <FaQuoteLeft size={22} className="mb-2" style={{ color: 'var(--brand-gold-deep)' }} aria-hidden="true" />
                    <p className="fst-italic mb-3" style={{ color: 'var(--brand-navy)', fontSize: '0.96rem', lineHeight: 1.7, fontFamily: 'var(--font-display)' }}>
                      “The strength of an association is not measured by how many people belong to it, but by how strongly its members stand together.”
                    </p>
                    <footer className="fw-bold small" style={{ color: 'var(--brand-maroon)' }}>
                      — Jayeandra Alumni Association Charter
                    </footer>
                  </blockquote>
                </Col>
              </Row>
            </div>
          </Container>
        </section>

        {/* ── Campus Through the Years (3D Circular Carousel) ─────────────── */}
        <section id="campus-gallery" className="campus-carousel-band py-4" aria-labelledby="campus-gallery-heading">
          <Container>
            <div className="d-flex flex-column flex-md-row align-items-start align-items-md-end justify-content-between gap-2 mb-2">
              <div>
                <div className="campus-carousel-eyebrow">
                  <FaImages aria-hidden="true" />
                  <span>Campus Heritage &amp; Grounds</span>
                </div>
                <h2 id="campus-gallery-heading" className="h3 h2-md mb-1 text-white" style={{ fontWeight: 700 }}>
                  Campus Through the Years
                </h2>
                <p className="mb-0" style={{ color: 'rgba(245, 243, 237, 0.78)', fontSize: '0.92rem', maxWidth: 620 }}>
                  Drag, scroll, or tap any frame to explore Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School, Villupuram.
                </p>
              </div>
              <div className="campus-carousel-mode-group" role="group" aria-label="Gallery view mode">
                <button
                  type="button"
                  className={`campus-mode-btn ${carouselPreset === 'cylinder' ? 'is-active' : ''}`}
                  onClick={() => setCarouselPreset('cylinder')}
                  aria-pressed={carouselPreset === 'cylinder'}
                >
                  3D Ring
                </button>
                <button
                  type="button"
                  className={`campus-mode-btn ${carouselPreset === 'orbit' ? 'is-active' : ''}`}
                  onClick={() => setCarouselPreset('orbit')}
                  aria-pressed={carouselPreset === 'orbit'}
                >
                  Orbit
                </button>
              </div>
            </div>

            <div className="campus-carousel-stage">
              <CircularCarousel
                items={CAMPUS_CAROUSEL_ITEMS}
                preset={carouselPreset}
                intro="rise"
                cardWidth={isMobileCarousel ? 185 : 285}
                aspectRatio={1}
                gap={isMobileCarousel ? 20 : 30}
                speed={12}
                fadeColor="#102035"
                cornerRadius={14}
                captions
                onItemClick={(_, idx) => setLightboxIdx(idx)}
              />
            </div>

            <Modal
              show={lightboxIdx !== null}
              onHide={() => setLightboxIdx(null)}
              centered
              size="lg"
              contentClassName="campus-lightbox-modal"
            >
              {lightboxIdx !== null && CAMPUS_CAROUSEL_ITEMS[lightboxIdx] && (
                <>
                  <Modal.Header closeButton closeVariant="white" className="border-0 pb-2">
                    <div>
                      <Modal.Title className="fs-5 text-white mb-0">
                        {CAMPUS_CAROUSEL_ITEMS[lightboxIdx].title}
                      </Modal.Title>
                      {CAMPUS_CAROUSEL_ITEMS[lightboxIdx].subtitle && (
                        <small style={{ color: '#DFC98E' }}>
                          {CAMPUS_CAROUSEL_ITEMS[lightboxIdx].subtitle}
                        </small>
                      )}
                    </div>
                  </Modal.Header>
                  <Modal.Body className="pt-0 text-center">
                    <img
                      src={CAMPUS_CAROUSEL_ITEMS[lightboxIdx].src}
                      alt={CAMPUS_CAROUSEL_ITEMS[lightboxIdx].alt}
                      className="img-fluid rounded-3"
                      style={{ maxHeight: '68vh', width: '100%', objectFit: 'contain', background: '#091321' }}
                    />
                    <div className="d-flex align-items-center justify-content-between mt-3 pt-2 border-top" style={{ borderColor: 'rgba(195,161,92,0.22)' }}>
                      <Button
                        variant="outline-light"
                        size="sm"
                        className="d-inline-flex align-items-center gap-1"
                        onClick={() =>
                          setLightboxIdx((prev) =>
                            (prev - 1 + CAMPUS_CAROUSEL_ITEMS.length) % CAMPUS_CAROUSEL_ITEMS.length
                          )
                        }
                      >
                        <FaChevronLeft aria-hidden="true" />
                        <span>Previous</span>
                      </Button>
                      <span className="small fw-semibold" style={{ color: '#DFC98E' }}>
                        {lightboxIdx + 1} / {CAMPUS_CAROUSEL_ITEMS.length}
                      </span>
                      <Button
                        variant="outline-light"
                        size="sm"
                        className="d-inline-flex align-items-center gap-1"
                        onClick={() =>
                          setLightboxIdx((prev) => (prev + 1) % CAMPUS_CAROUSEL_ITEMS.length)
                        }
                      >
                        <span>Next</span>
                        <FaChevronRight aria-hidden="true" />
                      </Button>
                    </div>
                  </Modal.Body>
                </>
              )}
            </Modal>
          </Container>
        </section>

        {/* ── Mission & Vision ────────────────────────────────────────────── */}
        <section className="py-3 py-md-4">
          <Container>
            <Row className="g-4">
              <Col md={6}>
                <div className="pillar-card-regal">
                  <div className="rounded-3 p-3 d-inline-flex align-items-center justify-content-center mb-3" style={{ background: 'var(--brand-gold-soft)', color: 'var(--brand-navy)' }}>
                    <FaBullseye size={22} aria-hidden="true" />
                  </div>
                  <h3 className="display-heading mb-2" style={{ fontSize: '1.35rem' }}>Our Mission</h3>
                  <p className="mb-0" style={{ color: 'var(--text-secondary)', lineHeight: 1.75, fontSize: '0.95rem' }}>
                    To cultivate a unified, transparent, and proactive alumni community where every former student feels connected, supported, and engaged in mentorship and school welfare initiatives.
                  </p>
                </div>
              </Col>

              <Col md={6}>
                <div className="pillar-card-regal">
                  <div className="rounded-3 p-3 d-inline-flex align-items-center justify-content-center mb-3" style={{ background: 'var(--brand-forest-soft)', color: 'var(--brand-forest)' }}>
                    <FaCompass size={22} aria-hidden="true" />
                  </div>
                  <h3 className="display-heading mb-2" style={{ fontSize: '1.35rem' }}>Our Vision</h3>
                  <p className="mb-0" style={{ color: 'var(--text-secondary)', lineHeight: 1.75, fontSize: '0.95rem' }}>
                    To uphold an enduring association grounded in mutual respect, accountable financial stewardship, and meaningful service to both alumni families and future scholars.
                  </p>
                </div>
              </Col>
            </Row>
          </Container>
        </section>

        {/* ── Membership & Transparent Contributions ──────────────────────── */}
        <section className="py-4 py-md-5 my-3" style={{ backgroundColor: '#FFFFFF', borderTop: '1px solid var(--border-stone)', borderBottom: '1px solid var(--border-stone)' }}>
          <Container>
            <Row className="align-items-center g-4 g-lg-5">
              <Col lg={7}>
                <div className="section-kicker mb-2">Membership &amp; Contributions</div>
                <h2 className="display-heading mb-3" style={{ fontSize: 'clamp(1.5rem, 3.2vw, 2.05rem)' }}>
                  Voluntary Self-Interest Contributions
                </h2>
                <p style={{ color: 'var(--text-secondary)', lineHeight: 1.75, fontSize: '0.97rem', maxWidth: '62ch' }}>
                  Contributions are <strong style={{ color: 'var(--brand-navy)' }}>100% voluntary &amp; self-interest based</strong>—interested alumni may contribute any amount they wish to support school welfare initiatives, with zero pending fees or reminders.
                </p>
                <p style={{ color: 'var(--text-secondary)', lineHeight: 1.75, fontSize: '0.97rem', maxWidth: '62ch' }}>
                  To join, complete the four-section registration form with your school batch, academic background, and current career status, then sign in to your Member Dashboard.
                </p>

                <div className="d-flex flex-column flex-sm-row gap-2 gap-sm-3 mt-4">
                  <Button
                    onClick={() => handleActionClick('/payment-status', 'view contributions')}
                    className="btn-heritage-maroon"
                  >
                    <span>Contributions</span>
                    {!loggedInUser && <FaLock size={12} aria-hidden="true" />}
                    <FaArrowRight size={12} aria-hidden="true" />
                  </Button>
                  <Button
                    onClick={() => handleActionClick('/members', 'browse the alumni directory')}
                    className="btn-academic-outline"
                  >
                    <span>Alumni Directory</span>
                  </Button>
                </div>
              </Col>

              <Col lg={5}>
                <div
                  className="p-4 p-md-5 rounded-4 text-center"
                  style={{
                    backgroundColor: 'var(--brand-ivory)',
                    border: '1px solid var(--border-stone)',
                    borderTop: '4px solid var(--brand-navy)',
                  }}
                >
                  <span className="badge-paid mb-3">Transparent Ledger</span>
                  <h3 className="display-heading mb-2" style={{ fontSize: '1.3rem' }}>Voluntary Contribution</h3>
                  <div className="display-6 fw-bold tabular-nums my-2" style={{ color: 'var(--brand-navy)', fontFamily: 'var(--font-display)' }}>
                    Self-Interest
                  </div>
                  <p className="text-muted small mb-2">Contribute any amount, anytime you wish</p>
                  <p className="small mb-0" style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                    Every verified online payment and admin cash entry automatically records your contribution total and transaction receipt.
                  </p>
                </div>
              </Col>
            </Row>
          </Container>
        </section>

        {/* ── Activities & Current Collection Window Notice ────────────────── */}
        <section id="activities" className="py-4 py-md-5">
          <Container>
            <Row className="g-4 align-items-stretch">
              <Col lg={7}>
                <div className="surface-card p-4 h-100">
                  <div className="section-kicker mb-2">Alumni Portal Features</div>
                  <h3 className="display-heading mb-3" style={{ fontSize: '1.35rem' }}>
                    Fellowship, Directory &amp; Digital Records
                  </h3>
                  <Row className="g-3">
                    <Col sm={6}>
                      <div className="ui-surface-subcard p-3 h-100">
                        <FaUsers className="mb-2" size={18} style={{ color: 'var(--brand-navy)' }} aria-hidden="true" />
                        <div className="fw-bold small mb-1" style={{ color: 'var(--brand-navy)' }}>Verified Alumni Directory</div>
                        <div className="text-muted small">
                          Browse batches and school groups across Computer Science, Commerce, Bio Maths, and Pure Science.
                        </div>
                      </div>
                    </Col>
                    <Col sm={6}>
                      <div className="ui-surface-subcard p-3 h-100">
                        <FaCreditCard className="mb-2" size={18} style={{ color: 'var(--brand-forest)' }} aria-hidden="true" />
                        <div className="fw-bold small mb-1" style={{ color: 'var(--brand-navy)' }}>Online &amp; Cash Receipts</div>
                        <div className="text-muted small">
                          Contribute any voluntary amount via Razorpay Checkout with verifiable payment receipts.
                        </div>
                      </div>
                    </Col>
                  </Row>
                </div>
              </Col>

              <Col lg={5}>
                <div
                  id="announcements"
                  className="surface-card p-4 h-100 d-flex flex-column justify-content-between"
                  style={{ borderTop: '4px solid var(--brand-maroon)' }}
                >
                  <div>
                    <div className="d-flex align-items-center justify-content-between gap-2 mb-2">
                      <span className="badge-paid">
                        <FaImages size={11} aria-hidden="true" /> Events &amp; Voluntary Support
                      </span>
                      <small className="fw-semibold" style={{ color: 'var(--brand-navy)' }}>Optional</small>
                    </div>
                    <h4 className="display-heading mb-2" style={{ fontSize: '1.15rem' }}>
                      Alumni Meets &amp; Welfare Support
                    </h4>
                    <p className="small mb-3" style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                      Browse past alumni meet memories, register teams for upcoming events, or optionally contribute any amount anytime if interested.
                    </p>
                  </div>
                  <Button
                    as={Link}
                    to="/events"
                    className="btn-heritage-navy btn-sm w-100"
                  >
                    <span>Explore Events &amp; Memories</span>
                    <FaArrowRight size={12} aria-hidden="true" />
                  </Button>
                </div>
              </Col>
            </Row>
          </Container>
        </section>

        {/* ── Core Institutional Pillars ──────────────────────────────────── */}
        <section className="py-4 py-md-5">
          <Container>
            <div className="text-center mb-4">
              <div className="section-kicker justify-content-center mb-1">Core Values</div>
              <h2 className="display-heading" style={{ fontSize: 'clamp(1.5rem, 3.2vw, 2.05rem)' }}>What Makes Us Strong</h2>
              <p className="mx-auto text-muted mb-0" style={{ maxWidth: 620, fontSize: '0.95rem' }}>
                The shared commitments guiding our alumni fraternity.
              </p>
            </div>

            <Row className="g-3 g-md-4">
              {[
                {
                  icon: <FaUsers size={20} aria-hidden="true" />,
                  color: 'var(--brand-navy)',
                  bg: 'var(--brand-gold-soft)',
                  title: 'Unity',
                  desc: 'Standing firm together regardless of graduation year, career field, or geographic distance.'
                },
                {
                  icon: <FaShieldAlt size={20} aria-hidden="true" />,
                  color: 'var(--brand-forest)',
                  bg: 'var(--brand-forest-soft)',
                  title: 'Trust',
                  desc: 'Practicing complete accountability in monthly contribution ledgers and association funds.'
                },
                {
                  icon: <FaHandHoldingHeart size={20} aria-hidden="true" />,
                  color: 'var(--brand-maroon)',
                  bg: 'rgba(118, 43, 55, 0.1)',
                  title: 'Support',
                  desc: 'Assisting fellow alumni in times of need, celebrating milestones, and sharing guidance.'
                },
                {
                  icon: <FaCheckCircle size={20} aria-hidden="true" />,
                  color: 'var(--brand-navy)',
                  bg: '#E7EEF6',
                  title: 'Commitment',
                  desc: 'Contributing steadily toward shared initiatives while upholding our alma mater’s values.'
                },
                {
                  icon: <FaChartLine size={20} aria-hidden="true" />,
                  color: 'var(--brand-forest)',
                  bg: 'var(--brand-forest-soft)',
                  title: 'Growth',
                  desc: 'Mentoring younger graduates and investing in lasting educational and community programs.'
                }
              ].map((pillar, i) => (
                <Col xs={12} sm={6} lg={i === 4 ? 12 : 6} key={pillar.title}>
                  <div className="pillar-card-regal d-flex align-items-start gap-3">
                    <div
                      className="rounded-3 p-3 d-flex align-items-center justify-content-center flex-shrink-0"
                      style={{ background: pillar.bg, color: pillar.color, width: 48, height: 48 }}
                    >
                      {pillar.icon}
                    </div>
                    <div>
                      <h5 className="fw-bold mb-1" style={{ fontSize: '1.08rem', color: 'var(--brand-navy)' }}>{pillar.title}</h5>
                      <p className="small mb-0" style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                        {pillar.desc}
                      </p>
                    </div>
                  </div>
                </Col>
              ))}
            </Row>
          </Container>
        </section>

        {/* ── Frequently Asked Questions (SEO & Alumni Guide) ──────────────── */}
        <section id="faq" className="py-4 py-md-5">
          <Container>
            <div className="text-center mb-4">
              <div className="section-kicker justify-content-center mb-1">Quick Guide</div>
              <h2 className="display-heading" style={{ fontSize: 'clamp(1.45rem, 3vw, 1.95rem)' }}>
                Frequently Asked Questions
              </h2>
              <p className="mx-auto text-muted mb-0" style={{ maxWidth: 640, fontSize: '0.94rem' }}>
                Essential details about Jayeandra Alumni Association for students and graduates.
              </p>
            </div>
            <Row className="g-3 g-md-4">
              <Col md={4}>
                <div className="surface-card p-4 h-100">
                  <h3 className="display-heading h6 fw-bold mb-2" style={{ color: 'var(--brand-navy)' }}>
                    What do Jayendra Association and Jayeandra Alumini refer to?
                  </h3>
                  <p className="small mb-0" style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                    The <strong>Jayeandra Alumni Association</strong> — also searched as <strong>Jayendra Association</strong> or <strong>Jayeandra Alumini Association</strong> (<em>Jayeandra Alumini</em>) — is the official alumni fraternity of <strong>Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School</strong>, Villupuram.
                  </p>
                </div>
              </Col>
              <Col md={4}>
                <div className="surface-card p-4 h-100">
                  <h3 className="display-heading h6 fw-bold mb-2" style={{ color: 'var(--brand-navy)' }}>
                    How can alumni explore members, events, and memories?
                  </h3>
                  <p className="small mb-0" style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                    Browse the public{' '}
                    <Link to="/members" className="fw-semibold" style={{ color: 'var(--brand-maroon)' }}>
                      Alumni Directory
                    </Link>
                    , watch past meet highlights in{' '}
                    <Link to="/memories" className="fw-semibold" style={{ color: 'var(--brand-maroon)' }}>
                      Memories
                    </Link>
                    , or register your batch team under{' '}
                    <Link to="/events" className="fw-semibold" style={{ color: 'var(--brand-maroon)' }}>
                      Events
                    </Link>
                    .
                  </p>
                </div>
              </Col>
              <Col md={4}>
                <div className="surface-card p-4 h-100">
                  <h3 className="display-heading h6 fw-bold mb-2" style={{ color: 'var(--brand-navy)' }}>
                    Are alumni contributions mandatory?
                  </h3>
                  <p className="small mb-0" style={{ color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                    No. Contributions are strictly voluntary and self-interest based — alumni may support association welfare anytime with ₹25/week, ₹100/month, or any preferred amount via Razorpay Checkout.
                  </p>
                </div>
              </Col>
            </Row>
          </Container>
        </section>

        {/* ── Closing Call ────────────────────────────────────────────────── */}
        <section className="py-4 py-md-5">
          <Container>
            <div
              className="surface-card text-center p-4 p-md-5"
              style={{ borderTop: '4px solid var(--brand-gold)' }}
            >
              <h2 className="display-heading mb-3" style={{ fontSize: 'clamp(1.5rem, 3.6vw, 2.25rem)' }}>
                Our Members. Our Strength.
              </h2>
              <p className="mx-auto mb-3" style={{ maxWidth: 680, color: 'var(--text-secondary)', fontSize: '1rem', lineHeight: 1.78 }}>
                Every alumnus brings lasting value to our fraternity. Join the directory, keep your career profile current, and participate in building an enduring support network for Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School.
              </p>
              <p className="fw-semibold mb-4" style={{ color: 'var(--brand-maroon)' }}>
                Together, We Are Stronger
              </p>

              <div className="d-flex flex-column flex-sm-row justify-content-center gap-2 gap-sm-3">
                <Button onClick={handleRegisterCta} className="btn-heritage-maroon">
                  {loggedInUser ? 'Open Portal Dashboard' : 'Register as a Member'}
                </Button>
                <Button
                  as={Link}
                  to="/members"
                  className="btn-academic-outline"
                >
                  Meet Active Members
                </Button>
              </div>
            </div>
          </Container>
        </section>

        {/* ── Official School Contact Bar ─────────────────────────────────── */}
        <section id="contact" className="py-4" style={{ backgroundColor: '#FFFFFF', borderTop: '1px solid var(--border-stone)' }}>
          <Container>
            <Row className="align-items-center g-3">
              <Col lg={7}>
                <div className="d-flex align-items-center gap-3">
                  <div className="rounded-circle p-2 d-flex align-items-center justify-content-center flex-shrink-0" style={{ background: 'var(--brand-ivory)', border: '1px solid var(--border-stone)', width: 46, height: 46 }}>
                    <FaSchool size={20} style={{ color: 'var(--brand-navy)' }} aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="display-heading mb-0" style={{ fontSize: 'clamp(0.95rem, 2.4vw, 1.08rem)' }}>
                      Sri Jayeandra Saraswathy Vidyaalayaa Diamond Jubilee Matric Hr. Sec. School
                    </h3>
                    <small className="text-muted">
                      Sri Jayeandra Saraswathy Road, Jayeandrapuri, Villupuram — 605 601
                    </small>
                  </div>
                </div>
              </Col>

              <Col lg={5}>
                <div className="d-flex flex-wrap justify-content-start justify-content-lg-end gap-2">
                  <a
                    href="tel:+919944759759"
                    className="btn-academic-outline py-2 px-3 small flex-grow-1 flex-sm-grow-0"
                  >
                    <FaPhoneAlt style={{ color: 'var(--brand-maroon)' }} aria-hidden="true" /> +91 99447 59759
                  </a>
                  <a
                    href="mailto:office@sjsv.in"
                    className="btn-academic-outline py-2 px-3 small flex-grow-1 flex-sm-grow-0"
                  >
                    <FaEnvelope style={{ color: 'var(--brand-navy)' }} aria-hidden="true" /> office@sjsv.in
                  </a>
                  <a
                    href="https://sjsv.in"
                    target="_blank"
                    rel="noreferrer"
                    className="btn-heritage-navy py-2 px-3 small flex-grow-1 flex-sm-grow-0"
                  >
                    <FaGlobe aria-hidden="true" /> sjsv.in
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
