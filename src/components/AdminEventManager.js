import React, { useState, useEffect, useRef } from 'react';
import { Row, Col, Form, Button, Badge, Alert, Spinner } from 'react-bootstrap';
import {
  fetchEvents,
  createEvent,
  updateEvent,
  deleteEvent,
  compressEventImageFile,
} from '../services/communityService';
import { formatDate } from '../utils/formatters';
import {
  FaCamera, FaUpload, FaLink, FaStar, FaRegStar,
  FaTrash, FaCalendarAlt, FaMapMarkerAlt, FaCheckCircle,
  FaExclamationTriangle, FaTimes
} from 'react-icons/fa';

export default function AdminEventManager() {
  const fileInputRef = useRef(null);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [migrationRequired, setMigrationRequired] = useState(false);

  const [sourceMode, setSourceMode] = useState('upload');
  const [title, setTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [isFeatured, setIsFeatured] = useState(true);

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

  useEffect(() => {
    loadEvents();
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
        imageDataUrl: sourceMode === 'upload' ? imageDataUrl : undefined,
        imageUrl: sourceMode === 'url' ? imageUrl.trim() : undefined,
        isFeatured,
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
      clearSelectedFile();
      setIsFeatured(false);
      setMigrationRequired(false);
      setSuccessMsg(`"${created.title}" is now published on the Member Dashboard.`);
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

  const previewSrc = sourceMode === 'upload' ? imageDataUrl : imageUrl.trim().startsWith('https://') ? imageUrl.trim() : '';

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
            <code>supabase/migrations/20261220140000_events_and_group_chat.sql</code> in Supabase SQL Editor to enable durable event photo uploads and alumni group chat.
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
              Add New Event Photo
            </h6>

            <Form onSubmit={handleSubmit}>
              <div className="d-flex gap-2 mb-3">
                <Button
                  type="button"
                  size="sm"
                  variant={sourceMode === 'upload' ? 'dark' : 'outline-secondary'}
                  className="flex-fill d-inline-flex align-items-center justify-content-center gap-1"
                  onClick={() => setSourceMode('upload')}
                >
                  <FaUpload size={12} /> Upload Photo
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

              {sourceMode === 'upload' ? (
                <Form.Group className="mb-3">
                  <Form.Label className="small fw-semibold mb-1">
                    Event Photo File (JPG, PNG, WebP)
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
              ) : (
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

              {previewSrc && (
                <div className="mb-3 rounded-3 overflow-hidden border" style={{ background: '#102035' }}>
                  <img
                    src={previewSrc}
                    alt="Selected event preview"
                    style={{ width: '100%', height: 150, objectFit: 'cover', display: 'block' }}
                  />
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
                      onChange={(e) => setEventDate(e.target.value)}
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
                className="mb-3 small fw-semibold"
                label="Feature as primary Spotlight on Member Dashboard"
                checked={isFeatured}
                onChange={(e) => setIsFeatured(e.target.checked)}
              />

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
              {events.map((ev) => (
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
                        src={ev.imageUrl}
                        alt={ev.title}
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

                      <div className="d-flex align-items-center gap-2 mt-auto pt-2 border-top">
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
              ))}
            </Row>
          )}
        </Col>
      </Row>
    </div>
  );
}
