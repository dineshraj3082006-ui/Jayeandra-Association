import React, { useState, useEffect } from 'react';
import { Button, Modal, Spinner } from 'react-bootstrap';
import { formatDate } from '../utils/formatters';
import {
  FaCamera, FaCalendarAlt, FaMapMarkerAlt,
  FaStar, FaExpand, FaChevronLeft, FaChevronRight,
  FaSyncAlt, FaYoutube, FaPlay, FaExternalLinkAlt
} from 'react-icons/fa';
import { resolveEventMedia } from '../utils/youtube';

const FALLBACK_MEDIA_IMAGE = `${process.env.PUBLIC_URL || ''}/images/sjsv.jpeg`;

/**
 * Editorial showcase of campus event photographs managed by administrators.
 * Supports quick spotlight switching and full lightbox inspection.
 */
export default function EventShowcase({
  events = [],
  loading = false,
  error = '',
  migrationRequired = false,
  onRetry,
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  useEffect(() => {
    if (selectedIndex >= events.length) {
      setSelectedIndex(0);
    }
  }, [events.length, selectedIndex]);

  const activeEvent = events[selectedIndex] || events[0] || null;
  const activeMedia = activeEvent ? resolveEventMedia(activeEvent) : { video: null, displayImageUrl: '' };
  const activeSafeYt = activeMedia.video;

  function stepEvent(delta) {
    if (!events.length) return;
    setSelectedIndex((prev) => (prev + delta + events.length) % events.length);
  }

  return (
    <section className="hub-event-card" aria-label="Campus Events & Memories">
      <div className="hub-section-head">
        <div>
          <h3 className="hub-section-title">Campus Events &amp; Memories</h3>
          <p className="hub-section-sub mb-0">
            Reunions, school milestones, and photographs shared by the Association
          </p>
        </div>
        {events.length > 0 && (
          <span className="hub-pill-count">
            {events.length} Photo{events.length === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {loading ? (
        <div className="hub-event-empty">
          <Spinner animation="border" size="sm" className="me-2" />
          <span>Loading campus event gallery…</span>
        </div>
      ) : error && !events.length ? (
        <div className="hub-event-empty flex-column gap-2 text-center">
          <FaCamera size={22} style={{ color: 'var(--brand-gold-deep)' }} />
          <div className="fw-semibold" style={{ color: 'var(--brand-navy)' }}>
            {migrationRequired
              ? 'Event gallery is awaiting database activation'
              : 'Event photos are temporarily unavailable'}
          </div>
          <p className="small mb-1" style={{ color: 'var(--text-muted)', maxWidth: 420 }}>
            {migrationRequired
              ? 'Once an administrator completes the community migration in Supabase, campus event photographs will appear here automatically.'
              : error}
          </p>
          {typeof onRetry === 'function' && (
            <Button size="sm" variant="outline-dark" onClick={onRetry} className="d-inline-flex align-items-center gap-1">
              <FaSyncAlt size={11} /> Refresh Gallery
            </Button>
          )}
        </div>
      ) : !activeEvent ? (
        <div className="hub-event-empty flex-column gap-2 text-center">
          <div className="hub-empty-crest">
            <FaCamera size={22} />
          </div>
          <div className="fw-semibold" style={{ color: 'var(--brand-navy)' }}>
            Campus gallery awaiting highlights
          </div>
          <p className="small mb-0" style={{ color: 'var(--text-muted)', maxWidth: 400 }}>
            Administrators can upload reunion moments and alumni event photos from the Admin Portal to showcase them here.
          </p>
        </div>
      ) : (
        <>
          <div className="hub-spotlight-frame">
            {activeSafeYt ? (
              <a
                href={activeSafeYt.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hub-spotlight-img-btn text-decoration-none"
                aria-label={`Watch ${activeEvent.title} on YouTube`}
              >
                <img
                  src={activeMedia.displayImageUrl || FALLBACK_MEDIA_IMAGE}
                  alt={activeEvent.title}
                  onError={(e) => {
                    if (e.currentTarget.src !== FALLBACK_MEDIA_IMAGE) {
                      e.currentTarget.src = FALLBACK_MEDIA_IMAGE;
                    }
                  }}
                  className="hub-spotlight-img"
                  loading="lazy"
                />
                <div className="video-play-overlay" aria-hidden="true">
                  <span className="video-play-btn">
                    <FaPlay size={18} style={{ marginLeft: 3 }} />
                  </span>
                </div>
                {activeEvent.isFeatured && (
                  <span className="hub-spotlight-badge">
                    <FaStar size={10} /> Featured Highlight
                  </span>
                )}
                <span className="hub-expand-hint" style={{ background: 'rgba(196, 22, 28, 0.92)' }} aria-hidden="true">
                  <FaYoutube size={13} /> Watch on YouTube <FaExternalLinkAlt size={9} />
                </span>
              </a>
            ) : (
              <button
                type="button"
                className="hub-spotlight-img-btn"
                onClick={() => setLightboxOpen(true)}
                aria-label={`Open full view of ${activeEvent.title}`}
              >
                <img
                  src={activeMedia.displayImageUrl || FALLBACK_MEDIA_IMAGE}
                  alt={activeEvent.title}
                  onError={(e) => {
                    if (e.currentTarget.src !== FALLBACK_MEDIA_IMAGE) {
                      e.currentTarget.src = FALLBACK_MEDIA_IMAGE;
                    }
                  }}
                  className="hub-spotlight-img"
                  loading="lazy"
                />
                {activeEvent.isFeatured && (
                  <span className="hub-spotlight-badge">
                    <FaStar size={10} /> Featured Event
                  </span>
                )}
                <span className="hub-expand-hint" aria-hidden="true">
                  <FaExpand size={12} /> View Photo
                </span>
              </button>
            )}

            <div className="hub-spotlight-caption">
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-1">
                <h4 className="hub-spotlight-title mb-0">{activeEvent.title}</h4>
                <div className="d-flex flex-wrap gap-2 small" style={{ color: 'var(--text-muted)' }}>
                  {activeEvent.eventDate && (
                    <span className="d-inline-flex align-items-center gap-1">
                      <FaCalendarAlt size={11} style={{ color: 'var(--brand-maroon)' }} />
                      {formatDate(activeEvent.eventDate, activeEvent.eventDate)}
                    </span>
                  )}
                  {activeEvent.location && (
                    <span className="d-inline-flex align-items-center gap-1">
                      <FaMapMarkerAlt size={11} style={{ color: 'var(--brand-navy)' }} />
                      {activeEvent.location}
                    </span>
                  )}
                </div>
              </div>
              {activeEvent.description && (
                <p className="small mb-0" style={{ color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  {activeEvent.description}
                </p>
              )}
            </div>
          </div>

          {events.length > 1 && (
            <div className="hub-thumb-strip" aria-label="More event photos">
              {events.map((ev, idx) => {
                const isSelected = idx === selectedIndex;
                const { displayImageUrl } = resolveEventMedia(ev);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`hub-thumb-item ${isSelected ? 'active' : ''}`}
                    aria-pressed={isSelected ? 'true' : 'false'}
                    aria-label={`Preview ${ev.title}`}
                  >
                    <img
                      src={displayImageUrl || FALLBACK_MEDIA_IMAGE}
                      alt={ev.title}
                      onError={(e) => {
                        if (e.currentTarget.src !== FALLBACK_MEDIA_IMAGE) {
                          e.currentTarget.src = FALLBACK_MEDIA_IMAGE;
                        }
                      }}
                      loading="lazy"
                    />
                    <span className="hub-thumb-title">{ev.title}</span>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Accessible Photo Lightbox */}
      <Modal
        show={lightboxOpen && Boolean(activeEvent)}
        onHide={() => setLightboxOpen(false)}
        centered
        size="lg"
      >
        {activeEvent && (
          <>
            <Modal.Header closeButton className="border-0 pb-2">
              <Modal.Title className="fw-bold" style={{ fontFamily: 'var(--font-display)', color: 'var(--brand-navy)' }}>
                {activeEvent.title}
              </Modal.Title>
            </Modal.Header>
            <Modal.Body className="pt-0">
              <div className="rounded-3 overflow-hidden mb-3" style={{ background: '#102035' }}>
                <img
                  src={activeEvent.imageUrl}
                  alt={activeEvent.title}
                  style={{ width: '100%', maxHeight: '65vh', objectFit: 'contain', display: 'block' }}
                />
              </div>
              <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-2 small" style={{ color: 'var(--text-muted)' }}>
                <div className="d-flex flex-wrap gap-3">
                  {activeEvent.eventDate && (
                    <span className="d-inline-flex align-items-center gap-1">
                      <FaCalendarAlt /> {formatDate(activeEvent.eventDate, activeEvent.eventDate)}
                    </span>
                  )}
                  {activeEvent.location && (
                    <span className="d-inline-flex align-items-center gap-1">
                      <FaMapMarkerAlt /> {activeEvent.location}
                    </span>
                  )}
                </div>
                <span>Shared by {activeEvent.createdByName || 'Administration'}</span>
              </div>
              {activeEvent.description && (
                <p className="mb-0" style={{ color: 'var(--text-primary)', lineHeight: 1.6 }}>
                  {activeEvent.description}
                </p>
              )}
            </Modal.Body>
            {events.length > 1 && (
              <Modal.Footer className="border-0 pt-0 d-flex justify-content-between">
                <Button size="sm" variant="outline-dark" onClick={() => stepEvent(-1)}>
                  <FaChevronLeft className="me-1" /> Previous
                </Button>
                <span className="small" style={{ color: 'var(--text-muted)' }}>
                  {selectedIndex + 1} of {events.length}
                </span>
                <Button size="sm" variant="outline-dark" onClick={() => stepEvent(1)}>
                  Next <FaChevronRight className="ms-1" />
                </Button>
              </Modal.Footer>
            )}
          </>
        )}
      </Modal>
    </section>
  );
}
