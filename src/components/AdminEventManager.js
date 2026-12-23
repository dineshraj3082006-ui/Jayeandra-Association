import React, { useState, useEffect, useRef } from 'react';
import { Row, Col, Form, Button, Badge, Alert, Spinner, Table } from 'react-bootstrap';
import {
  fetchEvents,
  createEvent,
  updateEvent,
  deleteEvent,
  fetchAdminRegistrations,
  deleteAdminRegistration,
  compressEventImageFile,
} from '../services/communityService';
import { formatDate } from '../utils/formatters';
import {
  FaCamera, FaUpload, FaLink, FaStar, FaRegStar,
  FaTrash, FaCalendarAlt, FaMapMarkerAlt, FaCheckCircle,
  FaExclamationTriangle, FaTimes, FaUsers, FaTrophy,
  FaYoutube, FaExternalLinkAlt
} from 'react-icons/fa';
import { parseSafeYouTubeUrl, resolveEventMedia } from '../utils/youtube';
import { isPastEventDate, isEffectiveUpcomingEvent } from '../utils/eventClassification';

const FALLBACK_MEDIA_IMAGE = `${process.env.PUBLIC_URL || ''}/images/sjsv.jpeg`;

export default function AdminEventManager() {
  const fileInputRef = useRef(null);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [migrationRequired, setMigrationRequired] = useState(false);

  const [sourceMode, setSourceMode] = useState('upload');
  const [category, setCategory] = useState('memory');
  const [title, setTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [isFeatured, setIsFeatured] = useState(true);
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [maxTeamSize, setMaxTeamSize] = useState(5);
  const [registrationDeadline, setRegistrationDeadline] = useState('');

  const [registrations, setRegistrations] = useState([]);
  const [regLoading, setRegLoading] = useState(false);
  const [selectedEventFilter, setSelectedEventFilter] = useState('all');

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [busyId, setBusyId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  async function loadEvents() {
    setLoading(true);
    setError('');
    try {
      const list = await fetchEvents();
      setEvents(list);
      setMigrationRequired(false);
    } catch (err) {
      if (err.code === 'MIGRATION_REQUIRED') {
        setMigrationRequired(true);
      }
      setError(err.message || 'Unable to load event photos.');
    } finally {
      setLoading(false);
    }
  }

  async function loadRegistrations() {
    setRegLoading(true);
    try {
      const list = await fetchAdminRegistrations();
      setRegistrations(list);
    } catch {
      setRegistrations([]);
    } finally {
      setRegLoading(false);
    }
  }

  useEffect(() => {
    loadEvents();
    loadRegistrations();
  }, []);

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    try {
      const compressed = await compressEventImageFile(file);
      setImageDataUrl(compressed);
      setFileName(file.name);
    } catch (err) {
      setImageDataUrl('');
      setFileName('');
      setFormError(err.message || 'Unable to process selected photo.');
    }
  }

  function clearSelectedFile() {
    setImageDataUrl('');
    setFileName('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    setSuccessMsg('');

    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      setFormError('Please enter an event title (at least 2 characters).');
      return;
    }

    const parsedVideo = videoUrl.trim() ? parseSafeYouTubeUrl(videoUrl) : null;
    if (videoUrl.trim() && !parsedVideo) {
      setFormError('Please enter a valid YouTube video URL (youtube.com or youtu.be).');
      return;
    }

    if (sourceMode === 'youtube' && !parsedVideo) {
      setFormError('Please enter a valid YouTube video URL (e.g. https://www.youtube.com/watch?v=... or https://youtu.be/...).');
      return;
    }

    if (sourceMode === 'upload' && !imageDataUrl) {
      setFormError('Please upload an event photo (JPG, PNG, or WebP).');
      return;
    }

    if (sourceMode === 'url' && !imageUrl.trim().startsWith('https://')) {
      setFormError('Please enter a valid HTTPS image URL (starting with https://).');
      return;
    }

    setSubmitting(true);
    try {
      const created = await createEvent({
        title: cleanTitle,
        description: description.trim(),
        eventDate: eventDate || null,
        location: location.trim(),
        imageDataUrl: (sourceMode === 'upload' || (sourceMode === 'youtube' && imageDataUrl)) ? imageDataUrl : undefined,
        imageUrl: sourceMode === 'url' ? imageUrl.trim() : undefined,
        videoUrl: parsedVideo ? parsedVideo.url : undefined,
        isFeatured,
        category,
        registrationOpen: category === 'event' ? registrationOpen : false,
        maxTeamSize: Number(maxTeamSize || 5),
        registrationDeadline: category === 'event' ? (registrationDeadline || null) : null,
      });

      setEvents((prev) => {
        const updated = isFeatured
          ? prev.map((ev) => ({ ...ev, isFeatured: false }))
          : [...prev];
        return [created, ...updated];
      });

      setTitle('');
      setEventDate('');
      setLocation('');
      setDescription('');
      setImageUrl('');
      setVideoUrl('');
      clearSelectedFile();
      setIsFeatured(false);
      setCategory('memory');
      setRegistrationOpen(false);
      setMaxTeamSize(5);
      setRegistrationDeadline('');
      setMigrationRequired(false);
      setSuccessMsg(`"${created.title}" is now published on the Events & Memories page and Member Dashboard.`);
    } catch (err) {
      if (err.code === 'MIGRATION_REQUIRED') {
        setMigrationRequired(true);
      }
      setFormError(err.message || 'Failed to publish event photo.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleFeatured(eventItem) {
    setBusyId(eventItem.id);
    setFormError('');
    setSuccessMsg('');
    try {
      const updated = await updateEvent(eventItem.id, {
        isFeatured: !eventItem.isFeatured,
      });
      setEvents((prev) =>
        prev.map((ev) => {
          if (ev.id === updated.id) return updated;
          return updated.isFeatured ? { ...ev, isFeatured: false } : ev;
        })
      );
      setSuccessMsg(
        updated.isFeatured
          ? `"${updated.title}" set as the Dashboard Spotlight photo.`
          : `"${updated.title}" removed from spotlight.`
      );
    } catch (err) {
      setFormError(err.message || 'Could not update spotlight status.');
    } finally {
      setBusyId('');
    }
  }

  async function handleToggleCategory(eventItem) {
    const nextCat = eventItem.category === 'event' ? 'memory' : 'event';
    setBusyId(eventItem.id);
    setFormError('');
    setSuccessMsg('');
    try {
      const updated = await updateEvent(eventItem.id, {
        category: nextCat,
        registrationOpen: nextCat === 'event' ? true : false,
      });
      setEvents((prev) => prev.map((ev) => (ev.id === updated.id ? { ...ev, ...updated } : ev)));
      setSuccessMsg(
        nextCat === 'memory'
          ? `"${updated.title}" moved to Past Memories (registration disabled).`
          : `"${updated.title}" moved to Upcoming Events (team registration opened).`
      );
    } catch (err) {
      setFormError(err.message || 'Could not change post type.');
    } finally {
      setBusyId('');
    }
  }

  async function handleToggleRegistration(eventItem) {
    setBusyId(eventItem.id);
    setFormError('');
    setSuccessMsg('');
    try {
      const updated = await updateEvent(eventItem.id, {
        category: 'event',
        registrationOpen: !eventItem.registrationOpen,
      });
      setEvents((prev) => prev.map((ev) => (ev.id === updated.id ? { ...ev, ...updated } : ev)));
      setSuccessMsg(
        updated.registrationOpen
          ? `Team registration opened for "${updated.title}".`
          : `Team registration closed for "${updated.title}".`
      );
    } catch (err) {
      setFormError(err.message || 'Could not toggle team registration.');
    } finally {
      setBusyId('');
    }
  }

  async function handleDeleteRegistration(regId) {
    setBusyId(regId);
    try {
      await deleteAdminRegistration(regId);
      setRegistrations((prev) => prev.filter((r) => r.id !== regId));
      setSuccessMsg('Team registration removed.');
    } catch (err) {
      setFormError(err.message || 'Could not delete registration.');
    } finally {
      setBusyId('');
    }
  }

  async function handleDelete(eventItem) {
    setBusyId(eventItem.id);
    setFormError('');
    setSuccessMsg('');
    try {
      await deleteEvent(eventItem.id);
      setEvents((prev) => prev.filter((ev) => ev.id !== eventItem.id));
      setConfirmDeleteId('');
      setSuccessMsg(`Removed "${eventItem.title}" from the dashboard gallery.`);
    } catch (err) {
      setFormError(err.message || 'Could not delete event photo.');
    } finally {
      setBusyId('');
    }
  }

  const parsedFormYt = videoUrl.trim() ? parseSafeYouTubeUrl(videoUrl) : null;
  const previewSrc = imageDataUrl
    ? imageDataUrl
    : sourceMode === 'url' && imageUrl.trim().startsWith('https://')
      ? imageUrl.trim()
      : sourceMode === 'youtube' && parsedFormYt
        ? parsedFormYt.thumbnailUrl
        : '';

  return (
    <div id="events" className="surface-card p-3 p-sm-4 mb-4">
      <div className="d-flex flex-column flex-md-row align-items-md-center justify-content-between gap-2 pb-3 mb-3 border-bottom">
        <div>
          <h5 className="fw-bold mb-1 d-inline-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
            <FaCamera style={{ color: 'var(--brand-maroon)' }} /> Event Photos &amp; Member Dashboard Showcase
          </h5>
          <p className="small mb-0" style={{ color: 'var(--text-muted)' }}>
            Publish campus reunions, sports days, and milestones. Approved members see these photos live on their dashboard.
          </p>
        </div>
        <Badge bg="dark" className="align-self-start align-self-md-center px-3 py-2">
          {events.length} Published Photo{events.length === 1 ? '' : 's'}
        </Badge>
      </div>

      {migrationRequired && (
        <Alert variant="warning" className="d-flex align-items-start gap-2 mb-3">
          <FaExclamationTriangle className="mt-1 flex-shrink-0" />
          <div className="small">
            <strong>Database migration pending:</strong> Apply{' '}
            <code>supabase/migrations/20261223190000_event_video_url.sql</code> (and{' '}
            <code>20261220210000_public_directory_and_events_registration.sql</code> /{' '}
            <code>20261220140000_events_and_group_chat.sql</code>) in Supabase SQL Editor to enable YouTube video links, public events, team registration, and uploads.
          </div>
        </Alert>
      )}

      {successMsg && (
        <Alert variant="success" dismissible onClose={() => setSuccessMsg('')} className="d-flex align-items-center gap-2 mb-3">
          <FaCheckCircle className="flex-shrink-0" />
          <span className="small fw-semibold">{successMsg}</span>
        </Alert>
      )}

      {formError && (
        <Alert variant="danger" dismissible onClose={() => setFormError('')} className="mb-3 small">
          {formError}
        </Alert>
      )}

      <Row className="g-4">
        {/* Publish New Event Photo */}
        <Col lg={5}>
          <div
            className="p-3 rounded-3 h-100"
            style={{ background: 'var(--bg-surface-subtle)', border: '1px solid var(--border-stone)' }}
          >
            <h6 className="fw-bold mb-3" style={{ color: 'var(--brand-navy)' }}>
              Add New Event or Alumni Memory
            </h6>

            <Form onSubmit={handleSubmit}>
              <div className="d-flex gap-2 mb-3">
                <Button
                  type="button"
                  size="sm"
                  variant={category === 'memory' ? 'dark' : 'outline-secondary'}
                  className="flex-fill d-inline-flex align-items-center justify-content-center gap-1"
                  onClick={() => {
                    setCategory('memory');
                    setRegistrationOpen(false);
                  }}
                >
                  <FaCamera size={12} /> Past Memory
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={category === 'event' ? 'dark' : 'outline-secondary'}
                  className="flex-fill d-inline-flex align-items-center justify-content-center gap-1"
                  disabled={isPastEventDate(eventDate)}
                  onClick={() => {
                    setCategory('event');
                    setRegistrationOpen(true);
                  }}
                >
                  <FaTrophy size={12} /> Upcoming Event
                </Button>
              </div>
              {isPastEventDate(eventDate) && (
                <div className="small mb-2 px-2 py-1 rounded-2" style={{ background: 'rgba(195, 161, 92, 0.16)', color: 'var(--brand-navy)', fontSize: '0.74rem' }}>
                  Event date is in the past — automatically shown as a Past Memory (no registration).
                </div>
              )}

              <div className="d-flex gap-2 mb-3 flex-wrap">
                <Button
                  type="button"
                  size="sm"
                  variant={sourceMode === 'upload' ? 'dark' : 'outline-secondary'}
                  className="flex-fill d-inline-flex align-items-center justify-content-center gap-1"
                  onClick={() => setSourceMode('upload')}
                >
                  <FaUpload size={12} /> Photo
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={sourceMode === 'youtube' ? 'danger' : 'outline-secondary'}
                  className="flex-fill d-inline-flex align-items-center justify-content-center gap-1"
                  onClick={() => setSourceMode('youtube')}
                >
                  <FaYoutube size={13} /> YouTube Video
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={sourceMode === 'url' ? 'dark' : 'outline-secondary'}
                  className="flex-fill d-inline-flex align-items-center justify-content-center gap-1"
                  onClick={() => setSourceMode('url')}
                >
                  <FaLink size={12} /> HTTPS URL
                </Button>
              </div>

              {sourceMode === 'youtube' && (
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold mb-1">YouTube Video Link *</Form.Label>
                  <Form.Control
                    type="url"
                    size="sm"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
                  />
                  <div className="small mt-1" style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                    Thumbnail is captured automatically from YouTube. Clicking this memory redirects directly to YouTube.
                  </div>
                </Form.Group>
              )}

              {(sourceMode === 'upload' || sourceMode === 'youtube') && (
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold mb-1">
                    {sourceMode === 'youtube'
                      ? 'Custom Cover Photo (Optional — defaults to YouTube thumbnail)'
                      : 'Event Photo File (JPG, PNG, WebP)'}
                  </Form.Label>
                  <Form.Control
                    ref={fileInputRef}
                    type="file"
                    size="sm"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileSelect}
                  />
                  {fileName && (
                    <div className="d-flex align-items-center justify-content-between mt-1 small" style={{ color: 'var(--brand-forest)' }}>
                      <span className="text-truncate">{fileName} ready</span>
                      <button
                        type="button"
                        className="btn btn-link btn-sm p-0 text-danger"
                        onClick={clearSelectedFile}
                        aria-label="Clear selected photo"
                      >
                        <FaTimes />
                      </button>
                    </div>
                  )}
                </Form.Group>
              )}

              {sourceMode === 'url' && (
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold mb-1">HTTPS Photo URL</Form.Label>
                  <Form.Control
                    type="url"
                    size="sm"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="https://example.com/campus-reunion.jpg"
                  />
                </Form.Group>
              )}

              {sourceMode !== 'youtube' && (
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold mb-1">YouTube Video Redirect Link (Optional)</Form.Label>
                  <Form.Control
                    type="url"
                    size="sm"
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://youtu.be/... (redirects to YouTube on click)"
                  />
                </Form.Group>
              )}

              {previewSrc && (
                <div className="position-relative mb-3 rounded-3 overflow-hidden border" style={{ background: '#102035' }}>
                  <img
                    src={previewSrc}
                    alt="Selected event preview"
                    style={{ width: '100%', height: 150, objectFit: 'cover', display: 'block' }}
                  />
                  {parsedFormYt && (
                    <div className="video-play-overlay" aria-hidden="true">
                      <span className="video-play-btn video-play-btn--sm">
                        <FaYoutube size={22} />
                      </span>
                    </div>
                  )}
                </div>
              )}

              <Form.Group className="mb-2">
                <Form.Label className="small fw-semibold mb-1">Event Title *</Form.Label>
                <Form.Control
                  type="text"
                  size="sm"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={140}
                  placeholder="e.g., Annual Alumni Meet 2026"
                  required
                />
              </Form.Group>

              <Row className="g-2 mb-2">
                <Col sm={6}>
                  <Form.Group>
                    <Form.Label className="small fw-semibold mb-1">Event Date</Form.Label>
                    <Form.Control
                      type="date"
                      size="sm"
                      value={eventDate}
                      onChange={(e) => {
                        const nextDate = e.target.value;
                        setEventDate(nextDate);
                        if (isPastEventDate(nextDate)) {
                          setCategory('memory');
                          setRegistrationOpen(false);
                        }
                      }}
                    />
                  </Form.Group>
                </Col>
                <Col sm={6}>
                  <Form.Group>
                    <Form.Label className="small fw-semibold mb-1">Venue / Location</Form.Label>
                    <Form.Control
                      type="text"
                      size="sm"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      maxLength={120}
                      placeholder="School Auditorium"
                    />
                  </Form.Group>
                </Col>
              </Row>

              <Form.Group className="mb-3">
                <Form.Label className="small fw-semibold mb-1">Caption / Details</Form.Label>
                <Form.Control
                  as="textarea"
                  rows={2}
                  size="sm"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={600}
                  placeholder="Share highlights from the gathering…"
                />
              </Form.Group>

              <Form.Check
                type="checkbox"
                id="feature-spotlight-check"
                className="mb-2 small fw-semibold"
                label="Feature as primary Spotlight on Member Dashboard"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
              />

              {category === 'event' && (
                <div className="p-2 rounded-3 mb-3" style={{ background: '#FFFFFF', border: '1px solid var(--border-stone)' }}>
                  <Form.Check
                    type="checkbox"
                    id="open-team-reg-check"
                    className="mb-2 small fw-semibold"
                    label="Allow Alumni Teams to Register Online"
                    checked={registrationOpen}
                    onChange={(e) => setRegistrationOpen(e.target.checked)}
                  />
                  {registrationOpen && (
                    <Row className="g-2">
                      <Col xs={6}>
                        <Form.Label className="small fw-semibold mb-1">Max Team Size</Form.Label>
                        <Form.Control
                          type="number"
                          size="sm"
                          min={1}
                          max={50}
                          value={maxTeamSize}
                          onChange={(e) => setMaxTeamSize(e.target.value)}
                        />
                      </Col>
                      <Col xs={6}>
                        <Form.Label className="small fw-semibold mb-1">Reg. Deadline</Form.Label>
                        <Form.Control
                          type="date"
                          size="sm"
                          value={registrationDeadline}
                          onChange={(e) => setRegistrationDeadline(e.target.value)}
                        />
                      </Col>
                    </Row>
                  )}
                </div>
              )}

              <Button
                type="submit"
                className="btn-academic-maroon w-100 fw-semibold"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <Spinner animation="border" size="sm" className="me-2" />
                    Publishing…
                  </>
                ) : (
                  'Publish Event Photo'
                )}
              </Button>
            </Form>
          </div>
        </Col>

        {/* Published Event Gallery List */}
        <Col lg={7}>
          <h6 className="fw-bold mb-3" style={{ color: 'var(--brand-navy)' }}>
            Published Gallery ({events.length})
          </h6>

          {loading ? (
            <div className="p-4 text-center text-muted small">
              <Spinner animation="border" size="sm" className="me-2" />
              Loading event gallery…
            </div>
          ) : error && !migrationRequired ? (
            <Alert variant="warning" className="small d-flex justify-content-between align-items-center">
              <span>{error}</span>
              <Button size="sm" variant="outline-dark" onClick={loadEvents}>Retry</Button>
            </Alert>
          ) : events.length === 0 ? (
            <div
              className="p-4 rounded-3 text-center"
              style={{ border: '1px dashed var(--border-stone-strong)', background: 'var(--bg-surface-subtle)' }}
            >
              <FaCamera size={24} className="mb-2" style={{ color: 'var(--brand-gold-deep)' }} />
              <div className="fw-semibold" style={{ color: 'var(--brand-navy)' }}>No event photos published yet</div>
              <p className="small mb-0 mt-1" style={{ color: 'var(--text-muted)' }}>
                Upload an alumni event photograph on the left to display it on every member&apos;s dashboard.
              </p>
            </div>
          ) : (
            <Row className="g-3">
              {events.map((ev) => {
                const { video: evVideo, displayImageUrl } = resolveEventMedia(ev);
                const isPast = isPastEventDate(ev.eventDate);
                const isUpcoming = isEffectiveUpcomingEvent(ev);
                return (
                <Col sm={6} key={ev.id}>
                  <div
                    className="rounded-3 overflow-hidden h-100 d-flex flex-column"
                    style={{
                      border: ev.isFeatured
                        ? '1.5px solid var(--brand-gold)'
                        : '1px solid var(--border-stone)',
                      background: '#fff',
                    }}
                  >
                    <div className="position-relative" style={{ height: 140, background: '#172B46' }}>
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
                      {ev.isFeatured && (
                        <span
                          className="position-absolute top-0 start-0 m-2 px-2 py-1 rounded-pill fw-semibold"
                          style={{
                            fontSize: '0.7rem',
                            background: 'rgba(16, 32, 53, 0.88)',
                            color: 'var(--brand-gold)',
                            border: '1px solid rgba(195, 161, 92, 0.55)',
                          }}
                        >
                          <FaStar className="me-1" size={10} /> Spotlight
                        </span>
                      )}
                    </div>

                    <div className="p-3 d-flex flex-column flex-grow-1">
                      <div className="fw-bold mb-1" style={{ color: 'var(--brand-navy)', fontSize: '0.94rem' }}>
                        {ev.title}
                      </div>
                      <div className="d-flex flex-wrap gap-2 small mb-2" style={{ color: 'var(--text-muted)', fontSize: '0.76rem' }}>
                        {ev.eventDate && (
                          <span className="d-inline-flex align-items-center gap-1">
                            <FaCalendarAlt size={10} /> {formatDate(ev.eventDate, ev.eventDate)}
                          </span>
                        )}
                        {ev.location && (
                          <span className="d-inline-flex align-items-center gap-1">
                            <FaMapMarkerAlt size={10} /> {ev.location}
                          </span>
                        )}
                      </div>
                      {ev.description && (
                        <p className="small mb-3 flex-grow-1" style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                          {ev.description.length > 96 ? `${ev.description.slice(0, 96)}…` : ev.description}
                        </p>
                      )}

                      <div className="d-flex flex-wrap gap-1 mb-2">
                        <Badge bg={isUpcoming ? 'primary' : 'secondary'} style={{ fontSize: '0.68rem' }}>
                          {isUpcoming ? 'Upcoming Event' : 'Memory'}
                        </Badge>
                        {evVideo && (
                          <a
                            href={evVideo.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="badge bg-danger text-decoration-none d-inline-flex align-items-center gap-1"
                            style={{ fontSize: '0.68rem' }}
                          >
                            <FaYoutube size={10} /> YouTube <FaExternalLinkAlt size={8} />
                          </a>
                        )}
                        {isUpcoming && ev.registrationOpen && (
                          <Badge bg="success" style={{ fontSize: '0.68rem' }}>
                            Teams Open ({ev.teamCount || 0})
                          </Badge>
                        )}
                      </div>
                      <div className="d-flex align-items-center gap-2 mt-auto pt-2 border-top flex-wrap">
                        <Button
                          size="sm"
                          variant={ev.isFeatured ? 'warning' : 'outline-secondary'}
                          className="flex-fill d-inline-flex align-items-center justify-content-center gap-1"
                          style={{ fontSize: '0.76rem' }}
                          disabled={busyId === ev.id}
                          onClick={() => handleToggleFeatured(ev)}
                        >
                          {ev.isFeatured ? <FaStar size={11} /> : <FaRegStar size={11} />}
                          {ev.isFeatured ? 'Spotlighted' : 'Set Spotlight'}
                        </Button>
                        {isUpcoming && (
                          <Button
                            size="sm"
                            variant={ev.registrationOpen ? 'outline-success' : 'outline-dark'}
                            style={{ fontSize: '0.74rem' }}
                            disabled={busyId === ev.id}
                            onClick={() => handleToggleRegistration(ev)}
                            title="Toggle team registration"
                          >
                            {ev.registrationOpen ? 'Close Teams' : 'Open Teams'}
                          </Button>
                        )}
                        {!isPast && (
                          <Button
                            size="sm"
                            variant="outline-secondary"
                            style={{ fontSize: '0.74rem' }}
                            disabled={busyId === ev.id}
                            onClick={() => handleToggleCategory(ev)}
                            title={isUpcoming ? 'Move to Past Memories (removes registration)' : 'Convert to Upcoming Event'}
                          >
                            {isUpcoming ? 'Move to Memory' : 'Make Event'}
                          </Button>
                        )}

                        {confirmDeleteId === ev.id ? (
                          <div className="d-flex gap-1">
                            <Button
                              size="sm"
                              variant="danger"
                              style={{ fontSize: '0.74rem' }}
                              disabled={busyId === ev.id}
                              onClick={() => handleDelete(ev)}
                            >
                              Confirm
                            </Button>
                            <Button
                              size="sm"
                              variant="outline-secondary"
                              style={{ fontSize: '0.74rem' }}
                              onClick={() => setConfirmDeleteId('')}
                            >
                              No
                            </Button>
                          </div>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline-danger"
                            aria-label={`Delete ${ev.title}`}
                            disabled={busyId === ev.id}
                            onClick={() => setConfirmDeleteId(ev.id)}
                          >
                            <FaTrash size={11} />
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </Col>
              );
              })}
            </Row>
          )}
        </Col>
      </Row>

      {/* ── Registered Event Teams Roster (Admin Management) ────────────── */}
      <div className="mt-4 pt-4 border-top">
        <div className="d-flex flex-column flex-sm-row align-items-sm-center justify-content-between gap-2 mb-3">
          <div>
            <h6 className="fw-bold mb-0 d-inline-flex align-items-center gap-2" style={{ color: 'var(--brand-navy)' }}>
              <FaUsers style={{ color: 'var(--brand-maroon)' }} /> Registered Event Teams ({registrations.length})
            </h6>
            <p className="small mb-0 text-muted">
              Teams registered through the public Events &amp; Memories portal.
            </p>
          </div>
          <div className="d-flex align-items-center gap-2">
            <Form.Select
              size="sm"
              aria-label="Filter registrations by event"
              value={selectedEventFilter}
              onChange={(e) => setSelectedEventFilter(e.target.value)}
              style={{ minWidth: 200 }}
            >
              <option value="all">All Events</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>{ev.title}</option>
              ))}
            </Form.Select>
            <Button size="sm" variant="outline-dark" onClick={loadRegistrations} disabled={regLoading}>
              Refresh
            </Button>
          </div>
        </div>

        {regLoading ? (
          <div className="small text-muted py-3">Loading registered teams…</div>
        ) : registrations.length === 0 ? (
          <div className="small text-muted p-3 rounded-3" style={{ background: 'var(--bg-surface-subtle)', border: '1px dashed var(--border-stone)' }}>
            No teams have registered yet.
          </div>
        ) : (
          <div className="table-responsive">
            <Table hover size="sm" className="align-middle mb-0 small">
              <thead>
                <tr>
                  <th>Team</th>
                  <th>Event</th>
                  <th>Captain &amp; Contact</th>
                  <th>Size</th>
                  <th>Members / Notes</th>
                  <th className="text-end">Action</th>
                </tr>
              </thead>
              <tbody>
                {registrations
                  .filter((r) => selectedEventFilter === 'all' || r.eventId === selectedEventFilter)
                  .map((r) => {
                    const evTitle = events.find((e) => e.id === r.eventId)?.title || 'Event';
                    return (
                      <tr key={r.id}>
                        <td>
                          <div className="fw-bold" style={{ color: 'var(--brand-navy)' }}>{r.teamName}</div>
                          {r.batch && <small className="text-muted">Batch {r.batch}</small>}
                        </td>
                        <td>{evTitle}</td>
                        <td>
                          <div className="fw-semibold">{r.captainName}</div>
                          <div className="text-muted">{r.captainEmail}</div>
                          <div className="text-muted">{r.captainPhone}</div>
                        </td>
                        <td><Badge bg="dark">{r.teamSize}</Badge></td>
                        <td>
                          {r.memberNames && <div>{r.memberNames}</div>}
                          {r.notes && <small className="text-muted d-block">{r.notes}</small>}
                        </td>
                        <td className="text-end">
                          <Button
                            size="sm"
                            variant="outline-danger"
                            aria-label={`Remove team ${r.teamName}`}
                            disabled={busyId === r.id}
                            onClick={() => handleDeleteRegistration(r.id)}
                          >
                            <FaTrash size={11} />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
