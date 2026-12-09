import { supabase } from '../supabase';
import {
  evaluateMemberDueStatus,
  getAutoCampaignForToday,
  getCurrentWeekSchedule,
} from './dueScheduleService';
import { WEEKLY_AMOUNT } from './paymentService';

const EMAILJS_SETTINGS_KEY = 'jayeandra_emailjs_settings';
const AUTO_SETTINGS_KEY = 'jayeandra_auto_email_settings';
const EMAIL_OUTBOX_LOG_KEY = 'jayeandra_email_outbox_logs';
const SENT_KEYS_STORAGE = 'jayeandra_sent_campaign_keys';
const NOTIFICATION_LOGS_TABLE = 'notification_logs';
const EMAILJS_API_URL = 'https://api.emailjs.com/api/v1.0/email/send';

let notificationLogsTableUnavailable = false;
let autoEdgeFunctionUnavailable = false;
let autoSchedulerInFlight = null;

export function getAutoEmailSettings() {
  try {
    const raw = localStorage.getItem(AUTO_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        autoEnabled: parsed.autoEnabled !== undefined ? Boolean(parsed.autoEnabled) : true,
      };
    }
  } catch {
    // Default enabled
  }
  return { autoEnabled: true };
}

export function saveAutoEmailSettings({ autoEnabled }) {
  const payload = { autoEnabled: Boolean(autoEnabled) };
  localStorage.setItem(AUTO_SETTINGS_KEY, JSON.stringify(payload));
  return payload;
}

export function getEmailJsConfig() {
  let stored = {};
  try {
    const raw = localStorage.getItem(EMAILJS_SETTINGS_KEY);
    if (raw) stored = JSON.parse(raw);
  } catch {
    stored = {};
  }

  const publicKey = (stored.publicKey || process.env.REACT_APP_EMAILJS_PUBLIC_KEY || '').trim();
  const serviceId = (stored.serviceId || process.env.REACT_APP_EMAILJS_SERVICE_ID || '').trim();
  const templateId = (stored.templateId || process.env.REACT_APP_EMAILJS_TEMPLATE_ID || '').trim();
  const senderName = (stored.senderName || 'Jayeandra Alumni Association').trim();

  const isConfigured = Boolean(publicKey && serviceId && templateId);

  return {
    publicKey,
    serviceId,
    templateId,
    senderName,
    isConfigured,
  };
}

export function saveEmailJsConfig({ publicKey, serviceId, templateId, senderName }) {
  const payload = {
    publicKey: (publicKey || '').trim(),
    serviceId: (serviceId || '').trim(),
    templateId: (templateId || '').trim(),
    senderName: (senderName || 'Jayeandra Alumni Association').trim(),
  };
  localStorage.setItem(EMAILJS_SETTINGS_KEY, JSON.stringify(payload));
  return getEmailJsConfig();
}

export function clearEmailJsConfig() {
  localStorage.removeItem(EMAILJS_SETTINGS_KEY);
  return getEmailJsConfig();
}

export function getEmailOutboxLogs() {
  try {
    const raw = localStorage.getItem(EMAIL_OUTBOX_LOG_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function appendEmailOutboxLog(entry) {
  try {
    const prev = getEmailOutboxLogs();
    const updated = [entry, ...prev].slice(0, 30);
    localStorage.setItem(EMAIL_OUTBOX_LOG_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage issues
  }
}

function makeDedupeKey(year, month, weekKey, campaignType, memberId) {
  return `${year}-${month}-${weekKey}-${campaignType}-${memberId}`;
}

function getLocalSentMemberIds({ month, year, weekKey, campaignType }) {
  const set = new Set();
  try {
    const raw = localStorage.getItem(SENT_KEYS_STORAGE);
    const list = raw ? JSON.parse(raw) : [];
    const prefix = `${year}-${month}-${weekKey}-${campaignType}-`;
    for (const k of list) {
      if (typeof k === 'string' && k.startsWith(prefix)) {
        set.add(k.slice(prefix.length));
      }
    }
  } catch {
    // Ignore
  }
  return set;
}

function saveLocalSentKey(dedupeKey) {
  try {
    const raw = localStorage.getItem(SENT_KEYS_STORAGE);
    const list = raw ? JSON.parse(raw) : [];
    if (!list.includes(dedupeKey)) {
      const updated = [dedupeKey, ...list].slice(0, 500);
      localStorage.setItem(SENT_KEYS_STORAGE, JSON.stringify(updated));
    }
  } catch {
    // Ignore
  }
}

export async function fetchSentMemberIdsForCampaign({ month, year, weekKey, campaignType }) {
  const sentSet = getLocalSentMemberIds({ month, year, weekKey, campaignType });

  if (!notificationLogsTableUnavailable) {
    try {
      const { data, error } = await supabase
        .from(NOTIFICATION_LOGS_TABLE)
        .select('member_id')
        .eq('month', month)
        .eq('year', year)
        .eq('week_key', weekKey)
        .eq('campaign_type', campaignType)
        .eq('status', 'sent');

      if (!error && data) {
        for (const row of data) {
          if (row.member_id) sentSet.add(row.member_id);
        }
      } else if (
        error &&
        (error.code === 'PGRST205' ||
          error.code === '42P01' ||
          (error.message && error.message.includes('notification_logs')))
      ) {
        notificationLogsTableUnavailable = true;
      }
    } catch {
      // Fallback safely to local keys
    }
  }

  return sentSet;
}

async function recordMemberEmailSent({
  memberId,
  memberEmail,
  month,
  year,
  weekKey,
  campaignType,
  provider,
  messageId,
}) {
  saveLocalSentKey(makeDedupeKey(year, month, weekKey, campaignType, memberId));

  if (!notificationLogsTableUnavailable) {
    try {
      const { error } = await supabase.from(NOTIFICATION_LOGS_TABLE).upsert(
        [
          {
            member_id: memberId,
            member_email: memberEmail,
            month,
            year,
            week_key: weekKey,
            campaign_type: campaignType,
            provider,
            status: 'sent',
            provider_message_id: messageId || null,
            sent_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'member_id,month,year,week_key,campaign_type' }
      );
      if (
        error &&
        (error.code === 'PGRST205' ||
          error.code === '42P01' ||
          (error.message && error.message.includes('notification_logs')))
      ) {
        notificationLogsTableUnavailable = true;
      }
    } catch {
      // Optional table
    }
  }
}

/**
 * Classifies active members for weekly email notifications:
 * Strictly skips members who already paid the full ₹100 monthly due.
 * - campaignType === 'week_open': targets all unpaid/partial members (not ₹100 paid)
 * - campaignType === 'due_reminder_2day': targets members who haven't paid the current week yet
 */
export function buildCampaignAudience(members, paymentMap, campaignType = 'week_open', referenceDate = new Date()) {
  const schedule = getCurrentWeekSchedule(referenceDate);
  const fullPaidSkipped = [];
  const currentWeekPaidSkipped = [];
  const missingEmail = [];
  const recipients = [];

  for (const member of members) {
    if (member.isActive === false) continue;
    const payment = paymentMap[member.memberId] || null;
    const status = evaluateMemberDueStatus(payment, referenceDate);

    // Skip all members who already paid full ₹100 for the month from BOTH campaigns
    if (status.isFullMonthPaid) {
      fullPaidSkipped.push({ member, status });
      continue;
    }

    if (campaignType === 'due_reminder_2day' && status.isCurrentWeekPaid) {
      currentWeekPaidSkipped.push({ member, status });
      continue;
    }

    if (!member.email || !member.email.includes('@')) {
      missingEmail.push({ member, status });
      continue;
    }

    recipients.push({ member, status });
  }

  return {
    schedule,
    recipients,
    fullPaidSkipped,
    currentWeekPaidSkipped,
    missingEmail,
  };
}

/**
 * Filters out members who were already notified for the active week + campaign.
 */
export function filterUnsentRecipients(audience, sentMemberIdsSet) {
  const unsentRecipients = [];
  const alreadyNotifiedSkipped = [];

  for (const item of audience.recipients) {
    if (sentMemberIdsSet && sentMemberIdsSet.has(item.member.memberId)) {
      alreadyNotifiedSkipped.push(item);
    } else {
      unsentRecipients.push(item);
    }
  }

  return { unsentRecipients, alreadyNotifiedSkipped };
}

/**
 * Composes personalized subject, body message, and EmailJS template_params for one member.
 */
export function composeMemberEmailContent({
  member,
  status,
  campaignType,
  schedule,
  portalUrl,
}) {
  const { currentWeek, monthName, year, daysRemaining, dueDateLabel } = schedule;
  const appUrl = portalUrl || (typeof window !== 'undefined' ? `${window.location.origin}/member/dashboard` : '');
  const unpaidWeeksText = status.unpaidOpenWeeks.length > 0
    ? status.unpaidOpenWeeks.map((w) => `${w.label} (₹${w.amount})`).join(', ')
    : `${currentWeek.label} (₹${WEEKLY_AMOUNT})`;

  const dueCountdownText =
    daysRemaining === 0
      ? 'today (final day)'
      : daysRemaining === 1
      ? 'tomorrow (1 day left)'
      : `in ${daysRemaining} days (on ${dueDateLabel})`;

  if (campaignType === 'due_reminder_2day') {
    const subject = `[Pending Due Reminder] ${currentWeek.label} payment ending ${daysRemaining <= 1 ? 'soon' : `in ${daysRemaining} days`} — ${monthName} ${year}`;
    const message =
`Dear ${member.name} (${member.memberId}),

Your ${currentWeek.label} alumni contribution (₹${WEEKLY_AMOUNT}) for ${monthName} ${year} is still PENDING, and the weekly due ends ${dueCountdownText}.

• Current Week Due: ${currentWeek.label} (${currentWeek.rangeLabel}) — ₹${WEEKLY_AMOUNT}
• Open Pending Weeks: ${unpaidWeeksText}
• Remaining Balance for ${monthName}: ₹${status.remainingMonthAmount}

Please pay via UPI on the Alumni Portal before ${dueDateLabel}. Your status will update to Paid automatically after payment:
${appUrl}

Warm regards,
Jayeandra Alumni Association`;

    return {
      subject,
      message,
      templateParams: {
        to_name: member.name,
        to_email: member.email,
        member_id: member.memberId,
        subject,
        message,
        campaign_type: '2-Day Pending Due Reminder',
        week_label: currentWeek.label,
        week_range: currentWeek.rangeLabel,
        month_year: `${monthName} ${year}`,
        due_date: dueDateLabel,
        days_remaining: String(daysRemaining),
        amount_due: `₹${status.isCurrentWeekPaid ? status.pendingOpenAmount : WEEKLY_AMOUNT}`,
        remaining_month: `₹${status.remainingMonthAmount}`,
        pay_link: appUrl,
      },
    };
  }

  // 'week_open' campaign
  const subject = `[${currentWeek.label} Open] Pay your ₹${WEEKLY_AMOUNT} weekly due for ${monthName} ${year}`;
  const message =
`Dear ${member.name} (${member.memberId}),

${currentWeek.label} payment (${currentWeek.rangeLabel}) for ${monthName} ${year} is now OPEN!

• Weekly Contribution: ₹${WEEKLY_AMOUNT} (${currentWeek.label})
• Full Month Option: ₹${status.remainingMonthAmount} remaining (₹100 clears all 4 weeks)
• Due Date: ${dueDateLabel}

Pay quickly via UPI on the Alumni Portal and your ledger will mark Paid automatically:
${appUrl}

Thank you for your continued support!
Jayeandra Alumni Association`;

  return {
    subject,
    message,
    templateParams: {
      to_name: member.name,
      to_email: member.email,
      member_id: member.memberId,
      subject,
      message,
      campaign_type: 'Weekly Payment Open',
      week_label: currentWeek.label,
      week_range: currentWeek.rangeLabel,
      month_year: `${monthName} ${year}`,
      due_date: dueDateLabel,
      days_remaining: String(daysRemaining),
      amount_due: `₹${WEEKLY_AMOUNT}`,
      remaining_month: `₹${status.remainingMonthAmount}`,
      pay_link: appUrl,
    },
  };
}

/**
 * Dispatches emails via EmailJS REST API or simulates preview delivery when sandboxMode is enabled.
 */
export async function sendWeeklyCampaignEmails({
  audience,
  campaignType,
  sandboxMode = false,
  recordLogs = true,
  triggerSource = 'auto',
  onProgress,
}) {
  const config = getEmailJsConfig();
  const useSandbox = sandboxMode || !config.isConfigured;
  const { recipients, schedule } = audience;

  const sent = [];
  const failed = [];

  for (let i = 0; i < recipients.length; i++) {
    const { member, status } = recipients[i];
    const composed = composeMemberEmailContent({
      member,
      status,
      campaignType,
      schedule,
    });

    if (useSandbox) {
      await new Promise((r) => setTimeout(r, 100));
      sent.push({
        memberId: member.memberId,
        name: member.name,
        email: member.email,
        subject: composed.subject,
        mode: 'sandbox',
      });
    } else {
      try {
        const res = await fetch(EMAILJS_API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            service_id: config.serviceId,
            template_id: config.templateId,
            user_id: config.publicKey,
            template_params: {
              ...composed.templateParams,
              from_name: config.senderName,
            },
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(errText || `EmailJS HTTP ${res.status}`);
        }

        sent.push({
          memberId: member.memberId,
          name: member.name,
          email: member.email,
          subject: composed.subject,
          mode: 'emailjs',
        });

        if (recordLogs) {
          await recordMemberEmailSent({
            memberId: member.memberId,
            memberEmail: member.email,
            month: schedule.month,
            year: schedule.year,
            weekKey: schedule.currentWeek.key,
            campaignType,
            provider: 'emailjs',
            messageId: 'emailjs_sent',
          });
        }
      } catch (err) {
        failed.push({
          memberId: member.memberId,
          name: member.name,
          email: member.email,
          error: err?.message || 'Send failed',
        });
      }
    }

    if (onProgress) {
      onProgress({
        completed: i + 1,
        total: recipients.length,
        currentEmail: member.email,
      });
    }
  }

  const logEntry = {
    id: `mail_${Date.now()}`,
    campaignType,
    weekKey: schedule.currentWeek.key,
    weekLabel: schedule.currentWeek.label,
    month: schedule.month,
    year: schedule.year,
    mode: useSandbox ? 'sandbox' : 'emailjs',
    triggerSource,
    sentCount: sent.length,
    failedCount: failed.length,
    skippedFullPaidCount: audience.fullPaidSkipped.length,
    sentAt: new Date().toISOString(),
  };
  appendEmailOutboxLog(logEntry);

  return {
    mode: useSandbox ? 'sandbox' : 'emailjs',
    sent,
    failed,
    logEntry,
  };
}

/**
 * Automatic Weekly Email Scheduler entry point:
 * 1. Computes today's active campaign ('week_open' OR 'due_reminder_2day' when <= 2 days left).
 * 2. Skips full ₹100 paid members AND skips any member already notified for this week/campaign.
 * 3. Tries Supabase Edge Function (`auto-weekly-emails`) first (if deployed), otherwise dispatches
 *    automatically via configured EmailJS without requiring any manual click.
 */
export async function runAutomaticEmailScheduler({
  members,
  paymentMap,
  referenceDate = new Date(),
  forceEdgeCheck = false,
}) {
  if (autoSchedulerInFlight) {
    return autoSchedulerInFlight;
  }

  autoSchedulerInFlight = (async () => {
    const autoSettings = getAutoEmailSettings();
    const { campaignType, schedule, reason, isEndingSoon } = getAutoCampaignForToday(referenceDate);
    const audience = buildCampaignAudience(members, paymentMap, campaignType, referenceDate);
    const sentSet = await fetchSentMemberIdsForCampaign({
      month: schedule.month,
      year: schedule.year,
      weekKey: schedule.currentWeek.key,
      campaignType,
    });
    const { unsentRecipients, alreadyNotifiedSkipped } = filterUnsentRecipients(audience, sentSet);

    if (!autoSettings.autoEnabled) {
      return {
        status: 'paused',
        campaignType,
        schedule,
        reason,
        isEndingSoon,
        pendingCount: unsentRecipients.length,
        alreadyNotifiedCount: alreadyNotifiedSkipped.length,
        skippedFullPaidCount: audience.fullPaidSkipped.length,
        sentCount: 0,
      };
    }

    if (unsentRecipients.length === 0) {
      return {
        status: 'up_to_date',
        campaignType,
        schedule,
        reason,
        isEndingSoon,
        pendingCount: 0,
        alreadyNotifiedCount: alreadyNotifiedSkipped.length,
        skippedFullPaidCount: audience.fullPaidSkipped.length,
        sentCount: 0,
      };
    }

    // Attempt 1: Server-side Supabase Edge Function (if deployed)
    if (!autoEdgeFunctionUnavailable || forceEdgeCheck) {
      try {
        const { data, error } = await supabase.functions.invoke('auto-weekly-emails', {
          body: { campaignType: 'auto' },
        });
        if (!error && data?.ok) {
          if (data.sentCount > 0) {
            appendEmailOutboxLog({
              id: `srv_${Date.now()}`,
              campaignType: data.campaignType || campaignType,
              weekKey: data.weekKey || schedule.currentWeek.key,
              weekLabel: data.weekLabel || schedule.currentWeek.label,
              month: schedule.month,
              year: schedule.year,
              mode: data.provider || 'server',
              triggerSource: 'auto_edge',
              sentCount: data.sentCount,
              failedCount: data.failedCount || 0,
              skippedFullPaidCount: data.skippedFullPaidCount || audience.fullPaidSkipped.length,
              sentAt: new Date().toISOString(),
            });
          }
          return {
            status: 'dispatched_server',
            provider: data.provider,
            campaignType: data.campaignType || campaignType,
            schedule,
            reason,
            isEndingSoon,
            sentCount: data.sentCount || 0,
            failedCount: data.failedCount || 0,
            alreadyNotifiedCount: data.skippedAlreadyNotifiedCount || alreadyNotifiedSkipped.length,
            skippedFullPaidCount: data.skippedFullPaidCount || audience.fullPaidSkipped.length,
          };
        }
        if (error && !data) {
          autoEdgeFunctionUnavailable = true;
        }
      } catch {
        autoEdgeFunctionUnavailable = true;
      }
    }

    // Attempt 2: Automatic Browser EmailJS Dispatch for remaining unsent recipients
    const config = getEmailJsConfig();
    if (!config.isConfigured) {
      return {
        status: 'awaiting_provider_setup',
        campaignType,
        schedule,
        reason,
        isEndingSoon,
        pendingCount: unsentRecipients.length,
        alreadyNotifiedCount: alreadyNotifiedSkipped.length,
        skippedFullPaidCount: audience.fullPaidSkipped.length,
        sentCount: 0,
      };
    }

    const result = await sendWeeklyCampaignEmails({
      audience: { ...audience, recipients: unsentRecipients },
      campaignType,
      sandboxMode: false,
      recordLogs: true,
      triggerSource: 'auto_portal',
    });

    return {
      status: 'dispatched_emailjs',
      provider: 'emailjs',
      campaignType,
      schedule,
      reason,
      isEndingSoon,
      sentCount: result.sent.length,
      failedCount: result.failed.length,
      alreadyNotifiedCount: alreadyNotifiedSkipped.length,
      skippedFullPaidCount: audience.fullPaidSkipped.length,
    };
  })();

  try {
    return await autoSchedulerInFlight;
  } finally {
    autoSchedulerInFlight = null;
  }
}
