import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Form, Button, Spinner, Alert } from 'react-bootstrap';
import {
  fetchChatMessages,
  sendChatMessage,
  deleteChatMessage,
  subscribeToCommunityUpdates,
} from '../services/communityService';
import { formatDate, formatTime } from '../utils/formatters';
import {
  FaComments, FaPaperPlane, FaTrash, FaSyncAlt,
  FaExpandAlt, FaShieldAlt, FaExclamationTriangle
} from 'react-icons/fa';

const POLL_INTERVAL_MS = 12000;

function getInitials(name) {
  const parts = String(name || 'A').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
}

function getDayKey(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function formatDayDivider(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return formatDate(iso, '');
}

/**
 * Authenticated Alumni Group Chat panel shared between the Member Dashboard
 * overview and the dedicated Group Chat tab.
 */
export default function AlumniGroupChat({
  currentUser,
  isAdmin = false,
  compact = false,
  onOpenFullChat,
}) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [deletingId, setDeletingId] = useState('');

  const feedRef = useRef(null);
  const shouldStickBottomRef = useRef(true);

  const loadMessages = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    try {
      const list = await fetchChatMessages(80);
      setMessages(list);
      setError('');
      setMigrationRequired(false);
    } catch (err) {
      if (err.code === 'MIGRATION_REQUIRED') {
        setMigrationRequired(true);
      }
      if (!silent) {
        setError(err.message || 'Unable to load alumni chat.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMessages({ silent: false });
    const unsubRealtime = subscribeToCommunityUpdates({
      onChatChange: () => loadMessages({ silent: true }),
    });

    const intervalId = window.setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        loadMessages({ silent: true });
      }
    }, POLL_INTERVAL_MS);

    return () => {
      unsubRealtime();
      window.clearInterval(intervalId);
    };
  }, [loadMessages]);

  useEffect(() => {
    const el = feedRef.current;
    if (!el || !shouldStickBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  function handleFeedScroll() {
    const el = feedRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    shouldStickBottomRef.current = distFromBottom < 80;
  }

  async function handleSend(e) {
    if (e) e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending || migrationRequired) return;

    setSending(true);
    setSendError('');
    shouldStickBottomRef.current = true;

    try {
      const created = await sendChatMessage(trimmed);
      setMessages((prev) => {
        if (prev.some((m) => m.id === created.id)) return prev;
        return [...prev, created];
      });
      setDraft('');
    } catch (err) {
      if (err.code === 'MIGRATION_REQUIRED') {
        setMigrationRequired(true);
      }
      setSendError(err.message || 'Unable to send message.');
    } finally {
      setSending(false);
    }
  }

  async function handleDelete(msgId) {
    setDeletingId(msgId);
    setSendError('');
    try {
      await deleteChatMessage(msgId);
      setMessages((prev) => prev.filter((m) => m.id !== msgId));
    } catch (err) {
      setSendError(err.message || 'Could not remove message.');
    } finally {
      setDeletingId('');
    }
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  return (
    <section
      className={`hub-chat-card ${compact ? 'hub-chat-compact' : 'hub-chat-full'}`}
      aria-label="Alumni Group Chat"
    >
      <div className="hub-chat-header">
        <div className="d-flex align-items-center gap-2 min-w-0">
          <span className="hub-chat-icon" aria-hidden="true">
            <FaComments size={15} />
          </span>
          <div className="min-w-0">
            <h3 className="hub-section-title mb-0 text-truncate" style={{ fontSize: '1.05rem' }}>
              Alumni Group Chat
            </h3>
            <div className="small text-truncate" style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
              Signed-in Jayeandrians &amp; Admins only
            </div>
          </div>
        </div>

        <div className="d-flex align-items-center gap-1 flex-shrink-0">
          <Button
            type="button"
            size="sm"
            variant="link"
            className="text-decoration-none p-2"
            style={{ color: 'var(--brand-navy)' }}
            aria-label="Refresh chat messages"
            onClick={() => loadMessages({ silent: true })}
            disabled={refreshing}
          >
            <FaSyncAlt size={13} className={refreshing ? 'fa-spin' : ''} />
          </Button>
          {compact && typeof onOpenFullChat === 'function' && (
            <Button
              type="button"
              size="sm"
              className="btn-academic-outline py-1 px-2 d-inline-flex align-items-center gap-1"
              style={{ fontSize: '0.74rem', minHeight: 32 }}
              onClick={onOpenFullChat}
              aria-label="Expand Alumni Group Chat"
            >
              <FaExpandAlt size={10} /> Expand
            </Button>
          )}
        </div>
      </div>

      {/* Chat Messages Viewport */}
      <div
        ref={feedRef}
        onScroll={handleFeedScroll}
        className="hub-chat-feed"
        role="log"
        aria-live="polite"
      >
        {loading ? (
          <div className="h-100 d-flex align-items-center justify-content-center text-muted small">
            <Spinner animation="border" size="sm" className="me-2" />
            Loading group messages…
          </div>
        ) : migrationRequired ? (
          <div className="p-3 my-auto text-center">
            <FaExclamationTriangle size={20} className="mb-2" style={{ color: 'var(--warning)' }} />
            <div className="fw-semibold small mb-1" style={{ color: 'var(--brand-navy)' }}>
              Group chat setup pending
            </div>
            <p className="small mb-0" style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
              An administrator needs to apply the community migration in Supabase to open the alumni chat room.
            </p>
          </div>
        ) : error && !messages.length ? (
          <div className="p-3 my-auto text-center">
            <p className="small mb-2" style={{ color: 'var(--danger)' }}>{error}</p>
            <Button size="sm" variant="outline-dark" onClick={() => loadMessages({ silent: false })}>
              Retry
            </Button>
          </div>
        ) : messages.length === 0 ? (
          <div className="p-3 my-auto text-center">
            <div className="hub-empty-crest mx-auto mb-2">
              <FaComments size={18} />
            </div>
            <div className="fw-semibold small" style={{ color: 'var(--brand-navy)' }}>
              Start the conversation
            </div>
            <p className="small mb-0 mt-1" style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>
              Say hello to fellow alumni, share batch updates, or coordinate campus meetups.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isOwn = Boolean(currentUser?.id && msg.senderUserId === currentUser.id);
            const canDelete = isAdmin || isOwn;
            const prevDay = idx > 0 ? getDayKey(messages[idx - 1].createdAt) : '';
            const curDay = getDayKey(msg.createdAt);
            const showDayDivider = curDay && curDay !== prevDay;
            const showSenderMeta =
              idx === 0 ||
              showDayDivider ||
              messages[idx - 1].senderUserId !== msg.senderUserId;

            return (
              <React.Fragment key={msg.id || `${idx}-${msg.createdAt}`}>
                {showDayDivider && (
                  <div className="hub-chat-divider">
                    <span>{formatDayDivider(msg.createdAt)}</span>
                  </div>
                )}

                <div className={`hub-chat-row ${isOwn ? 'own' : 'other'}`}>
                  {!isOwn && showSenderMeta && (
                    <div
                      className={`hub-chat-avatar ${msg.senderRole === 'admin' ? 'admin' : ''}`}
                      aria-hidden="true"
                    >
                      {getInitials(msg.senderName)}
                    </div>
                  )}
                  {!isOwn && !showSenderMeta && <div className="hub-chat-avatar-spacer" aria-hidden="true" />}

                  <div className={`hub-chat-bubble ${isOwn ? 'own' : 'other'}`}>
                    {showSenderMeta && (
                      <div className="hub-chat-meta">
                        <span className="fw-semibold">
                          {isOwn ? 'You' : msg.senderName}
                        </span>
                        {msg.senderRole === 'admin' ? (
                          <span className="hub-role-tag admin">
                            <FaShieldAlt size={9} /> Admin
                          </span>
                        ) : msg.senderBatch ? (
                          <span className="hub-role-tag">Batch {msg.senderBatch}</span>
                        ) : null}
                      </div>
                    )}

                    <div className="hub-chat-text">{msg.message}</div>

                    <div className="hub-chat-foot">
                      <span>{formatTime(msg.createdAt, '')}</span>
                      {canDelete && (
                        <button
                          type="button"
                          className="hub-chat-del-btn"
                          onClick={() => handleDelete(msg.id)}
                          disabled={deletingId === msg.id}
                          aria-label={`Delete message from ${msg.senderName}`}
                        >
                          <FaTrash size={10} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* Message Composer */}
      <Form onSubmit={handleSend} className="hub-chat-composer">
        {sendError && (
          <Alert variant="danger" dismissible onClose={() => setSendError('')} className="py-1 px-2 mb-2 small">
            {sendError}
          </Alert>
        )}
        <div className="d-flex align-items-end gap-2">
          <Form.Control
            as="textarea"
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={500}
            disabled={sending || migrationRequired}
            placeholder="Write a message to alumni…"
            aria-label="Write a message to alumni"
            className="hub-chat-input"
          />
          <Button
            type="submit"
            className="btn-academic-maroon px-3 d-inline-flex align-items-center justify-content-center flex-shrink-0"
            style={{ minHeight: 42 }}
            disabled={sending || migrationRequired || !draft.trim()}
            aria-label="Send message"
          >
            {sending ? <Spinner animation="border" size="sm" /> : <FaPaperPlane size={14} />}
          </Button>
        </div>
        {draft.length > 380 && (
          <div className="text-end small mt-1" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            {draft.length} / 500
          </div>
        )}
      </Form>
    </section>
  );
}
