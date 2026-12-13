import React, { useState, useEffect, useMemo } from 'react';
import {
  Modal, Button, Row, Col, Form, Badge, Alert, ProgressBar, Spinner
} from 'react-bootstrap';
import {
  FaEnvelope, FaCog, FaCheckCircle, FaExclamationTriangle,
  FaRobot, FaUsers, FaClock, FaHistory, FaBan, FaServer, FaCopy, FaCheck
} from 'react-icons/fa';
import {
  buildCampaignAudience,
  composeMemberEmailContent,
  fetchSentMemberIdsForCampaign,
  filterUnsentRecipients,
  getAutoEmailSettings,
  saveAutoEmailSettings,
  getEmailJsConfig,
  saveEmailJsConfig,
  clearEmailJsConfig,
  getEmailOutboxLogs,
  runAutomaticEmailScheduler,
  sendWeeklyCampaignEmails,
} from '../services/emailReminderService';
import { getAutoCampaignForToday } from '../services/dueScheduleService';

export default function EmailReminderModal({
  show,
  onHide,
  members = [],
  paymentMap = {},
  initialCampaign = 'auto',
  referenceDate,
  onAutoRunComplete,
}) {
  const effectiveDate = useMemo(() => referenceDate || new Date(), [referenceDate]);
  const autoPlan = useMemo(() => getAutoCampaignForToday(effectiveDate), [effectiveDate]);

  const [campaignType, setCampaignType] = useState(
    initialCampaign === 'auto' ? autoPlan.campaignType : initialCampaign
  );
  const [config, setConfig] = useState(getEmailJsConfig);
  const [autoSettings, setAutoSettings] = useState(getAutoEmailSettings);
  const [showSetup, setShowSetup] = useState(false);

  const [formKeys, setFormKeys] = useState({
    publicKey: '',
    serviceId: '',
    templateId: '',
    senderName: 'Jayeandra Alumni Association',
  });
  const [configNotice, setConfigNotice] = useState('');
  const [copiedCmd, setCopiedCmd] = useState('');

  const [sentIdsSet, setSentIdsSet] = useState(new Set());
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState({ completed: 0, total: 0, currentEmail: '' });
  const [sendResult, setSendResult] = useState(null);
  const [sendError, setSendError] = useState('');
  const [outboxLogs, setOutboxLogs] = useState([]);

  useEffect(() => {
    if (show) {
      const targetType = initialCampaign === 'auto' ? autoPlan.campaignType : (initialCampaign || autoPlan.campaignType);
      setCampaignType(targetType);
      const currentCfg = getEmailJsConfig();
      const currentAuto = getAutoEmailSettings();
      setConfig(currentCfg);
      setAutoSettings(currentAuto);
      setFormKeys({
        publicKey: currentCfg.publicKey,
        serviceId: currentCfg.serviceId,
        templateId: currentCfg.templateId,
        senderName: currentCfg.senderName,
      });
      setSendResult(null);
      setSendError('');
      setConfigNotice('');
      setOutboxLogs(getEmailOutboxLogs());
      setShowSetup(!currentCfg.isConfigured);
    }
  }, [show, initialCampaign, autoPlan.campaignType]);

  const audience = useMemo(
    () => buildCampaignAudience(members, paymentMap, campaignType, effectiveDate),
    [members, paymentMap, campaignType, effectiveDate]
  );

  useEffect(() => {
    if (!show) return;
    let active = true;
    fetchSentMemberIdsForCampaign({
      month: audience.schedule.month,
      year: audience.schedule.year,
      weekKey: audience.schedule.currentWeek.key,
      campaignType,
    }).then((set) => {
      if (active) setSentIdsSet(set);
    });
    return () => { active = false; };
  }, [show, audience.schedule.month, audience.schedule.year, audience.schedule.currentWeek.key, campaignType, outboxLogs]);

  const { unsentRecipients, alreadyNotifiedSkipped } = useMemo(
    () => filterUnsentRecipients(audience, sentIdsSet),
    [audience, sentIdsSet]
  );

  const previewSample = useMemo(() => {
    const sample = unsentRecipients[0] || audience.recipients[0];
    if (!sample) return null;
    return composeMemberEmailContent({
      member: sample.member,
      status: sample.status,
      campaignType,
      schedule: audience.schedule,
    });
  }, [unsentRecipients, audience, campaignType]);

  function handleToggleAuto(checked) {
    const updated = saveAutoEmailSettings({ autoEnabled: checked });
    setAutoSettings(updated);
    setConfigNotice(
      checked
        ? 'Automatic weekly & 2-day due reminder emails ENABLED.'
        : 'Automatic email dispatch paused. In-app due alerts remain active.'
    );
  }

  async function handleSaveConfig(e) {
    e.preventDefault();
    const updated = saveEmailJsConfig(formKeys);
    setConfig(updated);
    if (updated.isConfigured) {
      setConfigNotice('EmailJS credentials saved! Running automatic schedule check now...');
      setShowSetup(false);
      if (autoSettings.autoEnabled) {
        await handleRunAutoCheck(false);
      }
    } else {
      setConfigNotice('Saved partial settings. Enter Public Key, Service ID, and Template ID to activate automatic live emails.');
    }
  }

  function handleClearConfig() {
    const updated = clearEmailJsConfig();
    setConfig(updated);
    setFormKeys({
      publicKey: updated.publicKey,
      serviceId: updated.serviceId,
      templateId: updated.templateId,
      senderName: updated.senderName,
    });
    setConfigNotice('Cleared saved EmailJS credentials.');
  }

  async function handleRunAutoCheck(previewOnly = false) {
    setSendError('');
    setSendResult(null);
    setSending(true);

    try {
      if (previewOnly || !config.isConfigured) {
        const targetList = unsentRecipients.length > 0 ? unsentRecipients : audience.recipients;
        if (targetList.length === 0) {
          setSendResult({
            mode: 'up_to_date',
            sent: [],
            failed: [],
            message: 'All eligible unpaid members have already been notified for this cycle (₹100 paid members skipped).',
          });
          return;
        }
        setProgress({ completed: 0, total: targetList.length, currentEmail: '' });
        const result = await sendWeeklyCampaignEmails({
          audience: { ...audience, recipients: targetList },
          campaignType,
          sandboxMode: true,
          recordLogs: false,
          triggerSource: 'auto_preview',
          onProgress: (p) => setProgress(p),
        });
        setSendResult(result);
        setOutboxLogs(getEmailOutboxLogs());
      } else {
        const res = await runAutomaticEmailScheduler({
          members,
          paymentMap,
          referenceDate: effectiveDate,
          forceEdgeCheck: true,
        });
        setOutboxLogs(getEmailOutboxLogs());
        if (onAutoRunComplete) onAutoRunComplete(res);
        setSendResult({
          mode: res.status === 'dispatched_server' ? (res.provider || 'server') : 'emailjs',
          sentCount: res.sentCount || 0,
          failedCount: res.failedCount || 0,
          skippedFullPaidCount: res.skippedFullPaidCount,
          alreadyNotifiedCount: res.alreadyNotifiedCount,
          status: res.status,
          sent: Array.from({ length: res.sentCount || 0 }),
          failed: [],
        });
      }
    } catch (err) {
      setSendError(err?.message || 'Automatic check failed.');
    } finally {
      setSending(false);
    }
  }

  function copyText(id, text) {
    navigator.clipboard.writeText(text);
    setCopiedCmd(id);
    setTimeout(() => setCopiedCmd(''), 2000);
  }

  const { schedule } = audience;
  const cronSecretsCmd = 'supabase secrets set RESEND_API_KEY=re_xxx ALUMNI_PORTAL_URL=https://your-site.web.app';
  const cronDeployCmd = 'supabase functions deploy auto-weekly-emails';

  return (
    <Modal show={show} onHide={sending ? undefined : onHide} centered size="lg">
      <Modal.Header closeButton={!sending} closeVariant="white">
        <Modal.Title className="fw-bold fs-5 text-white d-flex align-items-center gap-2 flex-wrap">
          <FaRobot style={{ color: 'var(--brand-gold)' }} />
          <span>Automatic Weekly Email Scheduler</span>
          <Badge
            bg={autoSettings.autoEnabled ? (config.isConfigured ? 'success' : 'warning') : 'secondary'}
            text={autoSettings.autoEnabled && !config.isConfigured ? 'dark' : 'white'}
            style={{ fontSize: '0.72rem' }}
          >
            {!autoSettings.autoEnabled
              ? 'Paused'
              : config.isConfigured
                ? 'Auto-Send Active (EmailJS)'
                : 'Auto-Ready (Connect Provider Once)'}
          </Badge>
        </Modal.Title>
      </Modal.Header>

      <Modal.Body className="p-3 p-sm-4">
        {/* ── Master Automation Toggle & Rules ── */}
        <div
          className="p-3 rounded-3 mb-3 d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-2"
          style={{
            background: autoSettings.autoEnabled ? '#E8F1EC' : 'var(--bg-ivory-soft)',
            border: autoSettings.autoEnabled ? '1px solid rgba(52, 70, 60, 0.35)' : '1px solid var(--border-card)',
          }}
        >
          <div className="small">
            <div className="fw-bold mb-1" style={{ color: 'var(--brand-navy)' }}>
              Zero Manual Work — Automatic Schedule Rules
            </div>
            <div style={{ color: 'var(--text-muted)' }}>
              • <strong>Week Open Email:</strong> Auto-sent when W1 (1st), W2 (8th), W3 (15th), W4 (22nd) open.<br />
              • <strong>2-Day Pending Reminder:</strong> Auto-sent <strong>2 days before week ends</strong> strictly to unpaid members.<br />
              • <strong>Smart Deduplication:</strong> Full ₹100 payers &amp; already-notified members are automatically skipped.
            </div>
          </div>
          <div className="d-flex flex-column align-items-sm-end gap-2 flex-shrink-0">
            <Form.Check
              type="switch"
              id="auto-email-switch"
              label={autoSettings.autoEnabled ? 'Auto-Send ON' : 'Auto-Send OFF'}
              checked={autoSettings.autoEnabled}
              onChange={(e) => handleToggleAuto(e.target.checked)}
              className="fw-bold small"
              style={{ color: 'var(--brand-navy)' }}
            />
            <Button
              size="sm"
              className="btn-academic-outline px-2 py-1 d-inline-flex align-items-center gap-1"
              style={{ fontSize: '0.75rem' }}
              onClick={() => setShowSetup((prev) => !prev)}
            >
              <FaCog /> {showSetup ? 'Hide Setup' : 'EmailJS / 24x7 Cron Setup'}
            </Button>
          </div>
        </div>

        {/* ── Campaign Preview Switcher ── */}
        <div className="d-flex flex-wrap gap-2 mb-3">
          <Button
            size="sm"
            variant={campaignType === 'week_open' ? 'warning' : 'outline-secondary'}
            className="fw-semibold px-3 py-2 d-inline-flex align-items-center gap-2"
            disabled={sending}
            onClick={() => { setCampaignType('week_open'); setSendResult(null); setSendError(''); }}
          >
            <FaEnvelope /> Week Open Cycle ({schedule.currentWeek.label})
            {autoPlan.campaignType === 'week_open' && (
              <Badge bg="dark" text="warning" style={{ fontSize: '0.66rem' }}>Active Today</Badge>
            )}
          </Button>
          <Button
            size="sm"
            variant={campaignType === 'due_reminder_2day' ? 'danger' : 'outline-secondary'}
            className="fw-semibold px-3 py-2 d-inline-flex align-items-center gap-2"
            disabled={sending}
            onClick={() => { setCampaignType('due_reminder_2day'); setSendResult(null); setSendError(''); }}
          >
            <FaClock /> 2-Day Pending Cycle
            {autoPlan.campaignType === 'due_reminder_2day' && (
              <Badge bg="light" text="dark" style={{ fontSize: '0.66rem' }}>Active Today!</Badge>
            )}
          </Button>
        </div>

        {/* ── Setup Section (EmailJS + Optional 24/7 Server Cron) ── */}
        {showSetup && (
          <div
            className="ui-surface-subcard p-3 rounded-3 mb-3"
            style={{ borderColor: 'rgba(23, 43, 70, 0.25)' }}
          >
            <div className="d-flex justify-content-between align-items-center mb-2">
              <div className="fw-bold small" style={{ color: 'var(--brand-navy)' }}>Option 1: One-Time EmailJS Setup (Auto-Sends on Admin Portal Open)</div>
              {config.isConfigured && (
                <Button variant="link" size="sm" className="text-danger p-0 small" onClick={handleClearConfig}>
                  Reset Keys
                </Button>
              )}
            </div>
            {configNotice && (
              <Alert variant="info" className="py-1 px-2 small mb-2">{configNotice}</Alert>
            )}
            <Form onSubmit={handleSaveConfig} className="mb-3">
              <Row className="g-2 mb-2">
                <Col xs={12} sm={4}>
                  <Form.Label className="small mb-1" style={{ color: 'var(--text-muted)' }}>Public Key</Form.Label>
                  <Form.Control
                    size="sm"
                    placeholder="e.g. XyZ123AbC..."
                    value={formKeys.publicKey}
                    onChange={(e) => setFormKeys((p) => ({ ...p, publicKey: e.target.value }))}
                  />
                </Col>
                <Col xs={12} sm={4}>
                  <Form.Label className="small mb-1" style={{ color: 'var(--text-muted)' }}>Service ID</Form.Label>
                  <Form.Control
                    size="sm"
                    placeholder="e.g. service_gmail123"
                    value={formKeys.serviceId}
                    onChange={(e) => setFormKeys((p) => ({ ...p, serviceId: e.target.value }))}
                  />
                </Col>
                <Col xs={12} sm={4}>
                  <Form.Label className="small mb-1" style={{ color: 'var(--text-muted)' }}>Template ID</Form.Label>
                  <Form.Control
                    size="sm"
                    placeholder="e.g. template_due456"
                    value={formKeys.templateId}
                    onChange={(e) => setFormKeys((p) => ({ ...p, templateId: e.target.value }))}
                  />
                </Col>
              </Row>
              <div className="d-flex flex-column flex-sm-row justify-content-between align-items-sm-center gap-2">
                <small style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                  Template fields: To=<code>{'{{to_email}}'}</code>, Subject=<code>{'{{subject}}'}</code>, Body=<code>{'{{message}}'}</code>
                </small>
                <Button type="submit" className="btn-academic-gold flex-shrink-0" size="sm">
                  Save &amp; Activate Auto-Email
                </Button>
              </div>
            </Form>

            <div className="pt-2 border-top small">
              <div className="fw-bold mb-1 d-flex align-items-center gap-1" style={{ color: 'var(--brand-maroon)' }}>
                <FaServer /> Option 2: 24/7 Background Cron (Sends at 9:00 AM IST Even When Browser is Closed)
              </div>
              <p className="mb-2" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Run <code>supabase/sql/add_auto_email_scheduler.sql</code> in Supabase SQL Editor and deploy <code>auto-weekly-emails</code> Edge Function (supports Resend API or EmailJS secrets):
              </p>
              <div
                className="d-flex align-items-center justify-content-between gap-2 p-2 rounded mb-1"
                style={{ background: '#F3F1EC', border: '1px solid var(--border-subtle)' }}
              >
                <code className="text-break" style={{ fontSize: '0.72rem', color: 'var(--brand-navy)' }}>{cronSecretsCmd}</code>
                <Button variant="outline-secondary" size="sm" onClick={() => copyText('sec', cronSecretsCmd)}>
                  {copiedCmd === 'sec' ? <FaCheck style={{ color: 'var(--brand-forest)' }} /> : <FaCopy />}
                </Button>
              </div>
              <div
                className="d-flex align-items-center justify-content-between gap-2 p-2 rounded"
                style={{ background: '#F3F1EC', border: '1px solid var(--border-subtle)' }}
              >
                <code className="text-break" style={{ fontSize: '0.72rem', color: 'var(--brand-navy)' }}>{cronDeployCmd}</code>
                <Button variant="outline-secondary" size="sm" onClick={() => copyText('dep', cronDeployCmd)}>
                  {copiedCmd === 'dep' ? <FaCheck style={{ color: 'var(--brand-forest)' }} /> : <FaCopy />}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ── Audience Filter Summary ── */}
        <Row className="g-2 mb-3">
          <Col xs={6} sm={3}>
            <div className="ui-surface-subcard p-2 px-3 rounded-3 text-center">
              <div className="fw-bolder fs-4 tabular-nums" style={{ color: 'var(--brand-maroon)' }}>{unsentRecipients.length}</div>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                <FaUsers className="me-1" /> Pending to Send
              </div>
            </div>
          </Col>
          <Col xs={6} sm={3}>
            <div className="ui-surface-subcard p-2 px-3 rounded-3 text-center">
              <div className="fw-bolder fs-4 tabular-nums" style={{ color: 'var(--brand-navy)' }}>{alreadyNotifiedSkipped.length}</div>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                Already Sent (Deduped)
              </div>
            </div>
          </Col>
          <Col xs={6} sm={3}>
            <div className="ui-surface-subcard p-2 px-3 rounded-3 text-center">
              <div className="fw-bolder fs-4 tabular-nums" style={{ color: 'var(--brand-forest)' }}>{audience.fullPaidSkipped.length}</div>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                <FaCheckCircle className="me-1" /> Skipped (Paid ₹100)
              </div>
            </div>
          </Col>
          <Col xs={6} sm={3}>
            <div className="ui-surface-subcard p-2 px-3 rounded-3 text-center">
              <div className="fw-bolder fs-4 tabular-nums" style={{ color: 'var(--text-subtle)' }}>{audience.missingEmail.length}</div>
              <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                <FaBan className="me-1" /> Missing Email
              </div>
            </div>
          </Col>
        </Row>

        {sendError && (
          <Alert variant="danger" className="py-2 small d-flex align-items-center gap-2">
            <FaExclamationTriangle className="flex-shrink-0" />
            <span>{sendError}</span>
          </Alert>
        )}

        {sendResult && (
          <Alert variant="success" className="py-2 small">
            <div className="fw-bold d-flex align-items-center gap-2">
              <FaCheckCircle />
              {sendResult.message
                ? sendResult.message
                : sendResult.mode === 'sandbox'
                  ? `Auto-Schedule Preview: Generated ${sendResult.sent?.length || 0} personalized email(s) (₹100 paid members skipped).`
                  : `Automatic Scheduler Checked: Sent ${sendResult.sentCount || 0} email(s) via ${sendResult.mode}.`}
            </div>
          </Alert>
        )}

        {sending && (
          <div className="ui-surface-subcard p-3 rounded-3 mb-3">
            <div className="d-flex justify-content-between small mb-1">
              <span className="fw-semibold" style={{ color: 'var(--brand-maroon)' }}>Processing {progress.currentEmail || '…'}</span>
              <span style={{ color: 'var(--brand-navy)' }}>{progress.completed} / {progress.total}</span>
            </div>
            <ProgressBar
              animated
              now={progress.total > 0 ? (progress.completed / progress.total) * 100 : 0}
              variant="warning"
              style={{ height: 8 }}
            />
          </div>
        )}

        {/* ── Queue & Message Preview ── */}
        {audience.recipients.length === 0 ? (
          <div
            className="text-center p-4 rounded-3"
            style={{ background: '#E8F1EC', border: '1px solid rgba(52, 70, 60, 0.35)' }}
          >
            <FaCheckCircle size={30} className="mb-2" style={{ color: 'var(--brand-forest)' }} />
            <div className="fw-bold" style={{ color: 'var(--brand-navy)' }}>No Pending Emails Right Now!</div>
            <div className="small" style={{ color: 'var(--text-muted)' }}>
              All active members with email addresses have cleared {campaignType === 'due_reminder_2day' ? schedule.currentWeek.label : 'the ₹100 monthly due'}.
            </div>
          </div>
        ) : (
          <Row className="g-3">
            <Col md={5}>
              <div className="ui-surface-subcard p-3 rounded-3 h-100">
                <div className="fw-bold small mb-2" style={{ color: 'var(--brand-navy)' }}>
                  Auto-Queue ({unsentRecipients.length} pending, {alreadyNotifiedSkipped.length} sent)
                </div>
                <div className="d-flex flex-column gap-2 overflow-auto" style={{ maxHeight: 210 }}>
                  {audience.recipients.map(({ member, status }) => {
                    const alreadySent = sentIdsSet.has(member.memberId);
                    return (
                      <div
                        key={member.id}
                        className="p-2 rounded-2"
                        style={{ background: '#FFFFFF', border: '1px solid var(--border-subtle)', fontSize: '0.78rem' }}
                      >
                        <div className="d-flex justify-content-between align-items-center">
                          <span className="fw-semibold text-truncate" style={{ color: 'var(--brand-navy)' }}>{member.name}</span>
                          <Badge bg={alreadySent ? 'success' : 'warning'} text={alreadySent ? 'white' : 'dark'} style={{ fontSize: '0.68rem' }}>
                            {alreadySent ? '✓ Sent' : `Due ₹${status.remainingMonthAmount}`}
                          </Badge>
                        </div>
                        <div className="text-truncate" style={{ color: 'var(--text-muted)' }}>{member.email}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Col>

            <Col md={7}>
              <div className="ui-surface-subcard p-3 rounded-3 h-100">
                <div className="fw-bold small mb-2" style={{ color: 'var(--brand-navy)' }}>Automated Email Template Preview</div>
                {previewSample && (
                  <>
                    <div className="small mb-1" style={{ color: 'var(--text-muted)' }}>
                      <strong>Subject:</strong> <span style={{ color: 'var(--brand-maroon)', fontWeight: 600 }}>{previewSample.subject}</span>
                    </div>
                    <pre
                      className="mb-0 p-2 rounded-2 small"
                      style={{
                        background: '#FFFFFF',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-subtle)',
                        whiteSpace: 'pre-wrap',
                        fontFamily: 'inherit',
                        fontSize: '0.75rem',
                        maxHeight: 185,
                        overflowY: 'auto',
                      }}
                    >
                      {previewSample.message}
                    </pre>
                  </>
                )}
              </div>
            </Col>
          </Row>
        )}

        {/* ── Recent Automatic Dispatches ── */}
        {outboxLogs.length > 0 && (
          <div className="mt-3 pt-2 border-top">
            <div className="small fw-semibold mb-2 d-flex align-items-center gap-1" style={{ color: 'var(--text-muted)' }}>
              <FaHistory /> Recent Automatic Dispatches
            </div>
            <div className="d-flex flex-wrap gap-2">
              {outboxLogs.slice(0, 4).map((log) => (
                <span
                  key={log.id}
                  className="badge"
                  style={{
                    background: 'var(--bg-ivory-soft)',
                    border: '1px solid var(--border-input)',
                    color: 'var(--brand-navy)',
                    fontSize: '0.72rem',
                    padding: '6px 9px',
                  }}
                >
                  {log.weekLabel} ({log.campaignType === 'due_reminder_2day' ? '2d Pending' : 'Open'}) • Sent {log.sentCount}, Skipped {log.skippedFullPaidCount} ({log.mode})
                </span>
              ))}
            </div>
          </div>
        )}
      </Modal.Body>

      <Modal.Footer>
        <Button variant="outline-secondary" size="sm" disabled={sending} onClick={onHide}>
          Close
        </Button>

        <Button
          className="btn-academic-gold btn-sm px-4 d-inline-flex align-items-center gap-2"
          disabled={sending}
          onClick={() => handleRunAutoCheck(!config.isConfigured)}
        >
          {sending ? (
            <><Spinner animation="border" size="sm" /> Running Auto-Check…</>
          ) : config.isConfigured ? (
            <><FaRobot /> Run Auto-Check Now</>
          ) : (
            <><FaRobot /> Preview Next Auto Batch</>
          )}
        </Button>
      </Modal.Footer>
    </Modal>
  );
}
