import React, { useState, useEffect, useCallback } from 'react';
import {
  Row, Col, Button, Badge, Modal, Form, Alert, Spinner, ButtonGroup,
} from 'react-bootstrap';
import PortalOrPublicLayout from '../../components/PortalOrPublicLayout';
import LoadingSpinner from '../../components/LoadingSpinner';
import EmptyState from '../../components/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { fetchPublicEvents, registerEventTeam } from '../../services/communityService';
import { formatDate } from '../../utils/formatters';
import {
  FaCalendarAlt, FaMapMarkerAlt, FaUsers, FaImages, FaTrophy,
  FaCheckCircle, FaChevronLeft, FaChevronRight, FaUserFriends, FaClock,
  FaYoutube, FaExternalLinkAlt, FaPlay
} from 'react-icons/fa';
import { resolveEventMedia } from '../../utils/youtube';
import { isEffectiveUpcomingEvent, isPastEventDate } from '../../utils/eventClassification';

const FALLBACK_MEDIA_IMAGE = `${process.env.PUBLIC_URL || ''}/images/sjsv.jpeg`;

function isDeadlinePassed(deadline) {
  return isPastEventDate(deadline);
}

export default function EventsPage() {
  const { currentUser } = useAuth();
  const profile = currentUser?.memberProfile || null;

  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filterTab, setFilterTab] = useState('all'); // 'all' | 'events' | 'memories'

  // Lightbox state for memory / event photos
  const [lightboxIdx, setLightboxIdx] = useState(null);

  // Team Registration modal state
  const [regEvent, setRegEvent] = useState(null);
  const [regForm, setRegForm] = useState({
    teamName: '',
    captainName: '',
    captainEmail: '',
    captainPhone: '',
    batch: '',
    teamSize: 2,
    memberNames: '',
    notes: '',
  });
  const [regSubmitting, setRegSubmitting] = useState(false);
  const [regError, setRegError] = useState('');
  const [regSuccess, setRegSuccess] = useState(null);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await fetchPublicEvents();
      setEvents(list);
    } catch (err) {
      setError(err.message || 'Unable to load events and memories right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  function openRegisterModal(ev) {
    setRegEvent(ev);
    setRegError('');
    setRegSuccess(null);
    setRegForm({
      teamName: '',
      captainName: profile?.name || currentUser?.displayName || '',
      captainEmail: profile?.email || currentUser?.email || '',
      captainPhone: profile?.phone || '',
      batch: profile?.batch || '',
      teamSize: Math.min(2, Number(ev.maxTeamSize || 5)),
      memberNames: '',
      notes: '',
    });
  }

  function closeRegisterModal() {
    setRegEvent(null);
    setRegError('');
    setRegSuccess(null);
  }

  async function handleTeamSubmit(e) {
    e.preventDefault();
    if (!regEvent) return;
    setRegError('');
    setRegSubmitting(true);
    try {
      const created = await registerEventTeam(regEvent.id, {
        ...regForm,
        teamSize: Number(regForm.teamSize || 1),
      });
      setRegSuccess(created);
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === regEvent.id
            ? { ...ev, teamCount: Number(ev.teamCount || 0) + 1 }
            : ev
        )
      );
    } catch (err) {
      setRegError(err.message || 'Failed to submit team registration.');
    } finally {
      setRegSubmitting(false);
    }
  }

  const upcomingEvents = events.filter((ev) => isEffectiveUpcomingEvent(ev));
  const memoryPosts = events.filter((ev) => !isEffectiveUpcomingEvent(ev));
  const displayedMemories = filterTab === 'events' ? [] : memoryPosts;
  const displayedEvents = filterTab === 'memories' ? [] : upcomingEvents;

  const photoItems = filterTab === 'events' ? upcomingEvents : filterTab === 'memories' ? memoryPosts : events;

  return (
    <PortalOrPublicLayout
      memberActiveKey="events"
      adminActiveKey="website"
      headerTitle="Events & Memories"
      headerSubtitle="Explore previous alumni meets, campus milestones, and register your team for upcoming association events."
      headerActions={
        <div className="d-flex align-items-center gap-2 flex-wrap">
          <ButtonGroup size="sm" aria-label="Filter events and memories">
            <Button
              variant={filterTab === 'all' ? 'dark' : 'outline-dark'}
              onClick={() => setFilterTab('all')}
            >
              All ({events.length})
            </Button>
            <Button
              variant={filterTab === 'events' ? 'dark' : 'outline-dark'}
              onClick={() => setFilterTab('events')}
            >
              Events ({upcomingEvents.length})
            </Button>
            <Button
              variant={filterTab === 'memories' ? 'dark' : 'outline-dark'}
              onClick={() => setFilterTab('memories')}
            >
              Memories ({memoryPosts.length})
            </Button>
          </ButtonGroup>
        </div>
      }
    >
      {loading ? (
        <LoadingSpinner variant="inline" message="Loading events and alumni memories…" />
      ) : error ? (
        <Alert variant="warning" className="d-flex align-items-center justify-content-between gap-3">
          <span className="small">{error}</span>
          <Button size="sm" variant="outline-dark" onClick={loadEvents}>Retry</Button>
        </Alert>
      ) : events.length === 0 ? (
        <div className="surface-card">
          <EmptyState
            icon={<FaImages size={24} />}
            title="No Events or Memories Posted Yet"
            description="Past alumni meet photos and upcoming registration events posted by the Admin Portal will appear here."
          />
        </div>
      ) : (
        <>
          {/* ── Upcoming Events & Team Registration ───────────────────────── */}
          {displayedEvents.length > 0 && (
            <section className="mb-5" aria-labelledby="upcoming-events-heading">
              <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
                <div>
                  <span className="section-kicker d-block mb-1">Team Registration Open</span>
                  <h2 id="upcoming-events-heading" className="h4 mb-0 fw-bold" style={{ color: 'var(--brand-navy)' }}>
                    <FaTrophy className="me-2" style={{ color: 'var(--brand-maroon)' }} aria-hidden="true" />
                    Alumni Events
                  </h2>
                </div>
              </div>

              <Row className="g-3 g-md-4">
                {displayedEvents.map((ev) => {
                  const deadlineExpired = isDeadlinePassed(ev.registrationDeadline);
                  const canRegister = ev.registrationOpen && !deadlineExpired;
                  const globalIdx = photoItems.findIndex((item) => item.id === ev.id);
                  const { video: safeYt, displayImageUrl } = resolveEventMedia(ev);

                  return (
                    <Col xs={12} md={6} lg={4} key={ev.id}>
                      <div className="surface-card h-100 overflow-hidden d-flex flex-column">
                        {safeYt ? (
                          <a
                            href={safeYt.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="position-relative d-block text-decoration-none"
                            style={{ height: 210, background: '#102035' }}
                            aria-label={`Watch ${ev.title} on YouTube`}
                          >
                            <img
                              src={displayImageUrl || FALLBACK_MEDIA_IMAGE}
                              alt={ev.title}
                              onError={(e) => {
                                if (e.currentTarget.src !== FALLBACK_MEDIA_IMAGE) {
                                  e.currentTarget.src = FALLBACK_MEDIA_IMAGE;
                                }
                              }}
                              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            />
                            <div className="video-play-overlay" aria-hidden="true">
                              <span className="video-play-btn">
                                <FaPlay size={18} style={{ marginLeft: 3 }} />
                              </span>
                            </div>
                            <div className="position-absolute top-0 start-0 m-2 d-flex gap-1 flex-wrap">
                              {ev.registrationOpen ? (
                                <Badge bg={canRegister ? 'success' : 'secondary'}>
                                  {canRegister ? 'Team Registration Open' : 'Registration Deadline Passed'}
                                </Badge>
                              ) : (
                                <Badge bg="primary">Upcoming Event</Badge>
                              )}
                              <Badge bg="danger" className="d-inline-flex align-items-center gap-1">
                                <FaYoutube size={11} /> YouTube Video
                              </Badge>
                            </div>
                          </a>
                        ) : (
                          <div
                            className="position-relative"
                            style={{ height: 210, background: '#102035', cursor: 'pointer' }}
                            onClick={() => globalIdx >= 0 && setLightboxIdx(globalIdx)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if ((e.key === 'Enter' || e.key === ' ') && globalIdx >= 0) {
                                e.preventDefault();
                                setLightboxIdx(globalIdx);
                              }
                            }}
                            aria-label={`View photo for ${ev.title}`}
                          >
                            <img
                              src={displayImageUrl || FALLBACK_MEDIA_IMAGE}
                              alt={ev.title}
                              onError={(e) => {
                                if (e.currentTarget.src !== FALLBACK_MEDIA_IMAGE) {
                                  e.currentTarget.src = FALLBACK_MEDIA_IMAGE;
                                }
                              }}
                              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            />
                            <div className="position-absolute top-0 start-0 m-2 d-flex gap-1 flex-wrap">
                              {ev.registrationOpen ? (
                                <Badge bg={canRegister ? 'success' : 'secondary'}>
                                  {canRegister ? 'Team Registration Open' : 'Registration Deadline Passed'}
                                </Badge>
                              ) : (
                                <Badge bg="primary">Upcoming Event</Badge>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="p-3 p-sm-4 d-flex flex-column flex-grow-1">
                          <h3 className="h6 fw-bold mb-2" style={{ color: 'var(--brand-navy)', fontSize: '1.05rem' }}>
                            {ev.title}
                          </h3>

                          <div className="d-flex flex-wrap gap-2 small mb-2" style={{ color: 'var(--text-muted)' }}>
                            {ev.eventDate && (
                              <span className="d-inline-flex align-items-center gap-1">
                                <FaCalendarAlt size={11} style={{ color: 'var(--brand-maroon)' }} aria-hidden="true" />
                                {formatDate(ev.eventDate, ev.eventDate)}
                              </span>
                            )}
                            {ev.location && (
                              <span className="d-inline-flex align-items-center gap-1">
                                <FaMapMarkerAlt size={11} style={{ color: 'var(--brand-navy)' }} aria-hidden="true" />
                                {ev.location}
                              </span>
                            )}
                          </div>

                          {ev.description && (
                            <p className="small mb-3 flex-grow-1" style={{ color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                              {ev.description}
                            </p>
                          )}

                          {ev.registrationOpen && (
                            <>
                              <div className="d-flex flex-wrap gap-2 mb-3 small">
                                <span className="badge rounded-pill px-2 py-1" style={{ background: 'var(--brand-ivory)', color: 'var(--brand-navy)', border: '1px solid var(--border-stone)' }}>
                                  <FaUserFriends className="me-1" aria-hidden="true" /> Max {ev.maxTeamSize || 5} / team
                                </span>
                                <span className="badge rounded-pill px-2 py-1" style={{ background: '#E7EEF6', color: 'var(--brand-navy)' }}>
                                  <FaUsers className="me-1" aria-hidden="true" /> {ev.teamCount || 0} team{(ev.teamCount || 0) === 1 ? '' : 's'} joined
                                </span>
                                {ev.registrationDeadline && (
                                  <span className="badge rounded-pill px-2 py-1" style={{ background: 'var(--brand-gold-soft)', color: 'var(--brand-navy)' }}>
                                    <FaClock className="me-1" aria-hidden="true" /> Due {formatDate(ev.registrationDeadline, ev.registrationDeadline)}
                                  </span>
                                )}
                              </div>

                              <Button
                                className={canRegister ? 'btn-heritage-maroon w-100 mt-auto' : 'btn-outline-secondary w-100 mt-auto'}
                                disabled={!canRegister}
                                onClick={() => openRegisterModal(ev)}
                              >
                                {canRegister ? 'Register Team' : 'Registration Deadline Passed'}
                              </Button>
                            </>
                          )}
                        </div>
                      </div>
                    </Col>
                  );
                })}
              </Row>
            </section>
          )}

          {/* ── Previous Alumni Meets & Memories Gallery ───────────────────── */}
          {displayedMemories.length > 0 && (
            <section aria-labelledby="memories-gallery-heading">
              <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
                <div>
                  <span className="section-kicker d-block mb-1">Reunions &amp; Milestones</span>
                  <h2 id="memories-gallery-heading" className="h4 mb-0 fw-bold" style={{ color: 'var(--brand-navy)' }}>
                    <FaImages className="me-2" style={{ color: 'var(--brand-gold-deep)' }} aria-hidden="true" />
                    Previous Alumni Meets &amp; Memories
                  </h2>
                </div>
              </div>

              <Row className="g-3 g-md-4">
                {displayedMemories.map((ev) => {
                  const globalIdx = photoItems.findIndex((item) => item.id === ev.id);
                  const { video: safeYt, displayImageUrl } = resolveEventMedia(ev);

                  const cardInner = (
                    <>
                      <div className="position-relative" style={{ height: 220, background: '#102035' }}>
                        <img
                          src={displayImageUrl || FALLBACK_MEDIA_IMAGE}
                          alt={ev.title}
                          onError={(e) => {
                            if (e.currentTarget.src !== FALLBACK_MEDIA_IMAGE) {
                              e.currentTarget.src = FALLBACK_MEDIA_IMAGE;
                            }
                          }}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                        {safeYt && (
                          <div className="video-play-overlay" aria-hidden="true">
                            <span className="video-play-btn">
                              <FaPlay size={18} style={{ marginLeft: 3 }} />
                            </span>
                          </div>
                        )}
                        <div className="position-absolute top-0 start-0 m-2 d-flex gap-1 flex-wrap">
                          {ev.isFeatured && (
                            <span
                              className="px-2 py-1 rounded-pill fw-semibold"
                              style={{
                                fontSize: '0.72rem',
                                background: 'rgba(16, 32, 53, 0.88)',
                                color: '#DFC98E',
                                border: '1px solid rgba(195, 161, 92, 0.55)',
                              }}
                            >
                              Spotlight Memory
                            </span>
                          )}
                          {safeYt && (
                            <span
                              className="px-2 py-1 rounded-pill fw-semibold d-inline-flex align-items-center gap-1"
                              style={{
                                fontSize: '0.72rem',
                                background: 'rgba(196, 22, 28, 0.92)',
                                color: '#FFFFFF',
                              }}
                            >
                              <FaYoutube size={12} aria-hidden="true" /> Video Memory
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="p-3 p-sm-4 d-flex flex-column flex-grow-1">
                        <h3 className="h6 fw-bold mb-2" style={{ color: 'var(--brand-navy)' }}>
                          {ev.title}
                        </h3>
                        <div className="d-flex flex-wrap gap-2 small mb-2" style={{ color: 'var(--text-muted)' }}>
                          {ev.eventDate && (
                            <span className="d-inline-flex align-items-center gap-1">
                              <FaCalendarAlt size={11} aria-hidden="true" />
                              {formatDate(ev.eventDate, ev.eventDate)}
                            </span>
                          )}
                          {ev.location && (
                            <span className="d-inline-flex align-items-center gap-1">
                              <FaMapMarkerAlt size={11} aria-hidden="true" />
                              {ev.location}
                            </span>
                          )}
                        </div>
                        {ev.description && (
                          <p className="small mb-2 flex-grow-1" style={{ color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                            {ev.description}
                          </p>
                        )}
                        {safeYt && (
                          <div className="small fw-semibold mt-auto pt-2 d-inline-flex align-items-center gap-1" style={{ color: '#B42318' }}>
                            <FaYoutube size={14} aria-hidden="true" /> Watch on YouTube <FaExternalLinkAlt size={10} aria-hidden="true" />
                          </div>
                        )}
                      </div>
                    </>
                  );

                  return (
                    <Col xs={12} sm={6} lg={4} key={ev.id}>
                      {safeYt ? (
                        <a
                          href={safeYt.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="surface-card h-100 overflow-hidden d-flex flex-column text-decoration-none"
                          aria-label={`Watch ${ev.title} on YouTube`}
                        >
                          {cardInner}
                        </a>
                      ) : (
                        <div
                          className="surface-card h-100 overflow-hidden d-flex flex-column"
                          style={{ cursor: 'pointer' }}
                          onClick={() => globalIdx >= 0 && setLightboxIdx(globalIdx)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if ((e.key === 'Enter' || e.key === ' ') && globalIdx >= 0) {
                              e.preventDefault();
                              setLightboxIdx(globalIdx);
                            }
                          }}
                        >
                          {cardInner}
                        </div>
                      )}
                    </Col>
                  );
                })}
              </Row>
            </section>
          )}
        </>
      )}

      {/* ── Team Registration Modal ────────────────────────────────────────── */}
      <Modal show={Boolean(regEvent)} onHide={closeRegisterModal} centered size="lg">
        <Modal.Header closeButton>
          <Modal.Title className="fs-5 fw-bold" style={{ color: 'var(--brand-navy)' }}>
            Team Registration — {regEvent?.title}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {regSuccess ? (
            <div className="text-center py-3">
              <div
                className="d-inline-flex align-items-center justify-content-center rounded-circle mb-3"
                style={{ width: 56, height: 56, background: '#EEF5F0', color: 'var(--brand-forest)' }}
              >
                <FaCheckCircle size={28} />
              </div>
              <h4 className="fw-bold mb-2" style={{ color: 'var(--brand-navy)' }}>
                Team Registered Successfully!
              </h4>
              <p className="small mb-3" style={{ color: 'var(--text-secondary)' }}>
                Team <strong>{regSuccess.teamName}</strong> ({regSuccess.teamSize} member{regSuccess.teamSize === 1 ? '' : 's'}) led by{' '}
                <strong>{regSuccess.captainName}</strong> is confirmed for <strong>{regEvent?.title}</strong>.
              </p>
              <Button className="btn-heritage-navy px-4" onClick={closeRegisterModal}>
                Done
              </Button>
            </div>
          ) : (
            <Form onSubmit={handleTeamSubmit}>
              {regError && (
                <Alert variant="danger" className="small">
                  {regError}
                </Alert>
              )}

              <Row className="g-3">
                <Col sm={8}>
                  <Form.Group controlId="team-reg-name">
                    <Form.Label className="small fw-semibold">Team Name *</Form.Label>
                    <Form.Control
                      required
                      maxLength={100}
                      placeholder="e.g., Batch 23-24 Challengers"
                      value={regForm.teamName}
                      onChange={(e) => setRegForm((p) => ({ ...p, teamName: e.target.value }))}
                    />
                  </Form.Group>
                </Col>
                <Col sm={4}>
                  <Form.Group controlId="team-reg-size">
                    <Form.Label className="small fw-semibold">
                      Team Size * (Max {regEvent?.maxTeamSize || 5})
                    </Form.Label>
                    <Form.Control
                      type="number"
                      min={1}
                      max={regEvent?.maxTeamSize || 5}
                      required
                      value={regForm.teamSize}
                      onChange={(e) => setRegForm((p) => ({ ...p, teamSize: e.target.value }))}
                    />
                  </Form.Group>
                </Col>

                <Col sm={6}>
                  <Form.Group controlId="team-reg-captain">
                    <Form.Label className="small fw-semibold">Captain / Lead Name *</Form.Label>
                    <Form.Control
                      required
                      maxLength={120}
                      placeholder="Full name"
                      value={regForm.captainName}
                      onChange={(e) => setRegForm((p) => ({ ...p, captainName: e.target.value }))}
                    />
                  </Form.Group>
                </Col>
                <Col sm={6}>
                  <Form.Group controlId="team-reg-batch">
                    <Form.Label className="small fw-semibold">Batch / Alumni Group</Form.Label>
                    <Form.Control
                      maxLength={40}
                      placeholder="e.g., 23-24 or Multi-batch"
                      value={regForm.batch}
                      onChange={(e) => setRegForm((p) => ({ ...p, batch: e.target.value }))}
                    />
                  </Form.Group>
                </Col>

                <Col sm={6}>
                  <Form.Group controlId="team-reg-email">
                    <Form.Label className="small fw-semibold">Captain Email *</Form.Label>
                    <Form.Control
                      type="email"
                      required
                      maxLength={160}
                      placeholder="name@example.com"
                      value={regForm.captainEmail}
                      onChange={(e) => setRegForm((p) => ({ ...p, captainEmail: e.target.value }))}
                    />
                  </Form.Group>
                </Col>
                <Col sm={6}>
                  <Form.Group controlId="team-reg-phone">
                    <Form.Label className="small fw-semibold">Captain Mobile Number *</Form.Label>
                    <Form.Control
                      type="tel"
                      required
                      maxLength={25}
                      placeholder="10-digit mobile number"
                      value={regForm.captainPhone}
                      onChange={(e) => setRegForm((p) => ({ ...p, captainPhone: e.target.value }))}
                    />
                  </Form.Group>
                </Col>

                <Col xs={12}>
                  <Form.Group controlId="team-reg-members">
                    <Form.Label className="small fw-semibold">Team Member Names (Optional)</Form.Label>
                    <Form.Control
                      as="textarea"
                      rows={2}
                      maxLength={600}
                      placeholder="List your teammates' names and batches"
                      value={regForm.memberNames}
                      onChange={(e) => setRegForm((p) => ({ ...p, memberNames: e.target.value }))}
                    />
                  </Form.Group>
                </Col>

                <Col xs={12}>
                  <Form.Group controlId="team-reg-notes">
                    <Form.Label className="small fw-semibold">Notes (Optional)</Form.Label>
                    <Form.Control
                      type="text"
                      maxLength={400}
                      placeholder="Any special note for the organizers"
                      value={regForm.notes}
                      onChange={(e) => setRegForm((p) => ({ ...p, notes: e.target.value }))}
                    />
                  </Form.Group>
                </Col>
              </Row>

              <div className="d-flex justify-content-end gap-2 mt-4">
                <Button variant="outline-secondary" onClick={closeRegisterModal} disabled={regSubmitting}>
                  Cancel
                </Button>
                <Button type="submit" className="btn-heritage-maroon px-4" disabled={regSubmitting}>
                  {regSubmitting ? (
                    <>
                      <Spinner size="sm" className="me-2" />
                      Submitting…
                    </>
                  ) : (
                    'Submit Team Registration'
                  )}
                </Button>
              </div>
            </Form>
          )}
        </Modal.Body>
      </Modal>

      {/* ── Photo Lightbox Modal ──────────────────────────────────────────── */}
      <Modal
        show={lightboxIdx !== null}
        onHide={() => setLightboxIdx(null)}
        centered
        size="lg"
        contentClassName="campus-lightbox-modal"
      >
        {lightboxIdx !== null && photoItems[lightboxIdx] && (
          <>
            <Modal.Header closeButton closeVariant="white" className="border-0 pb-2">
              <div>
                <Modal.Title className="fs-5 text-white mb-0">
                  {photoItems[lightboxIdx].title}
                </Modal.Title>
                <small style={{ color: '#DFC98E' }}>
                  {[photoItems[lightboxIdx].eventDate ? formatDate(photoItems[lightboxIdx].eventDate, photoItems[lightboxIdx].eventDate) : '', photoItems[lightboxIdx].location]
                    .filter(Boolean)
                    .join(' • ')}
                </small>
              </div>
            </Modal.Header>
            <Modal.Body className="pt-0 text-center">
              <img
                src={photoItems[lightboxIdx].imageUrl}
                alt={photoItems[lightboxIdx].title}
                className="img-fluid rounded-3"
                style={{ maxHeight: '65vh', width: '100%', objectFit: 'contain', background: '#091321' }}
              />
              {photoItems[lightboxIdx].description && (
                <p className="small text-start mt-3 mb-2" style={{ color: '#E2DFD6' }}>
                  {photoItems[lightboxIdx].description}
                </p>
              )}
              <div className="d-flex align-items-center justify-content-between mt-3 pt-2 border-top" style={{ borderColor: 'rgba(195,161,92,0.22)' }}>
                <Button
                  variant="outline-light"
                  size="sm"
                  className="d-inline-flex align-items-center gap-1"
                  onClick={() => setLightboxIdx((prev) => (prev - 1 + photoItems.length) % photoItems.length)}
                >
                  <FaChevronLeft aria-hidden="true" />
                  <span>Previous</span>
                </Button>
                <span className="small fw-semibold" style={{ color: '#DFC98E' }}>
                  {lightboxIdx + 1} / {photoItems.length}
                </span>
                <Button
                  variant="outline-light"
                  size="sm"
                  className="d-inline-flex align-items-center gap-1"
                  onClick={() => setLightboxIdx((prev) => (prev + 1) % photoItems.length)}
                >
                  <span>Next</span>
                  <FaChevronRight aria-hidden="true" />
                </Button>
              </div>
            </Modal.Body>
          </>
        )}
      </Modal>
    </PortalOrPublicLayout>
  );
}
