import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { isAuthorizedInternalOrAdmin, requireAuthenticatedUser } from '../_shared/auth.ts';
import {
  getAdminSupabase,
  MONTHLY_AMOUNT,
  resolveWeeksFromRow,
  WEEKLY_AMOUNT,
} from '../_shared/paymentDb.ts';

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function getIstCalendarSchedule(overrideDateIso?: string) {
  const base = overrideDateIso ? new Date(overrideDateIso) : new Date();
  // Convert to Asia/Kolkata (+05:30) cleanly using UTC offset arithmetic
  const ist = new Date(base.getTime() + 5.5 * 60 * 60 * 1000);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth() + 1;
  const todayDay = ist.getUTCDate();
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const shortMonth = SHORT_MONTHS[month - 1];
  const monthName = FULL_MONTHS[month - 1];

  const windows = [
    { key: 'w1', label: 'Week 1', startDay: 1, endDay: 7, rangeLabel: `${shortMonth} 1 – ${shortMonth} 7` },
    { key: 'w2', label: 'Week 2', startDay: 8, endDay: 14, rangeLabel: `${shortMonth} 8 – ${shortMonth} 14` },
    { key: 'w3', label: 'Week 3', startDay: 15, endDay: 21, rangeLabel: `${shortMonth} 15 – ${shortMonth} 21` },
    { key: 'w4', label: 'Week 4', startDay: 22, endDay: lastDay, rangeLabel: `${shortMonth} 22 – ${shortMonth} ${lastDay}` },
  ];

  const currentWeek = windows.find((w) => todayDay >= w.startDay && todayDay <= w.endDay) || windows[3];
  const daysRemaining = Math.max(0, currentWeek.endDay - todayDay);
  const isEndingSoon = daysRemaining <= 2;

  return {
    year,
    month,
    monthName,
    shortMonth,
    todayDay,
    windows,
    currentWeek,
    daysRemaining,
    isEndingSoon,
    dueDateLabel: `${shortMonth} ${currentWeek.endDay}, ${year}`,
  };
}

async function dispatchEmailViaResend(params: {
  apiKey: string;
  from: string;
  toEmail: string;
  subject: string;
  text: string;
  html: string;
}) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.toEmail],
      subject: params.subject,
      text: params.text,
      html: params.html,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.message || `Resend error (${res.status})`);
  }
  return data?.id || 'resend_ok';
}

async function dispatchEmailViaEmailJs(params: {
  serviceId: string;
  templateId: string;
  publicKey: string;
  privateKey?: string;
  templateParams: Record<string, string>;
}) {
  const payload: Record<string, unknown> = {
    service_id: params.serviceId,
    template_id: params.templateId,
    user_id: params.publicKey,
    template_params: params.templateParams,
  };
  if (params.privateKey) {
    payload.accessToken = params.privateKey;
  }

  const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `EmailJS HTTP ${res.status}`);
  }
  return 'emailjs_ok';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    // Enforce authorization: allow only verified Admin JWT or internal CRON_SECRET/service_role
    if (!isAuthorizedInternalOrAdmin(req)) {
      const authResult = await requireAuthenticatedUser(req);
      if (!authResult.auth) {
        return jsonResponse({ error: authResult.errorMessage || 'Authentication required.' }, authResult.errorStatus || 401);
      }
      if (!authResult.auth.isAdmin) {
        return jsonResponse({ error: 'Forbidden: Administrator privileges are required.' }, 403);
      }
    }

    let body: Record<string, any> = {};
    try {
      body = await req.json();
    } catch {
      body = {};
    }

    const dryRun = Boolean(body.dryRun);
    const force = Boolean(body.force);
    const schedule = getIstCalendarSchedule(body.overrideDateIso);
    const requestedType = String(body.campaignType || 'auto');
    const campaignType =
      requestedType === 'week_open' || requestedType === 'due_reminder_2day'
        ? requestedType
        : schedule.isEndingSoon
        ? 'due_reminder_2day'
        : 'week_open';

    const resendApiKey = Deno.env.get('RESEND_API_KEY') || '';
    const resendFrom = Deno.env.get('RESEND_FROM_EMAIL') || 'Jayeandra Alumni <onboarding@resend.dev>';
    const emailJsService = Deno.env.get('EMAILJS_SERVICE_ID') || '';
    const emailJsTemplate = Deno.env.get('EMAILJS_TEMPLATE_ID') || '';
    const emailJsPublic = Deno.env.get('EMAILJS_PUBLIC_KEY') || '';
    const emailJsPrivate = Deno.env.get('EMAILJS_PRIVATE_KEY') || '';
    const portalUrl = Deno.env.get('ALUMNI_PORTAL_URL') || 'https://sjsv.in';

    const provider = resendApiKey
      ? 'resend'
      : emailJsService && emailJsTemplate && emailJsPublic
      ? 'emailjs'
      : 'unconfigured';

    if (provider === 'unconfigured' && !dryRun) {
      return jsonResponse(
        {
          error:
            'No server email provider configured. Set RESEND_API_KEY (recommended) or EMAILJS_* secrets in Supabase Edge Function secrets.',
        },
        503
      );
    }

    const supabase = getAdminSupabase();

    // 1. Fetch active alumni members and current month payments
    const [{ data: members, error: memErr }, { data: payments, error: payErr }] = await Promise.all([
      supabase
        .from('members')
        .select('*')
        .eq('is_active', true)
        .neq('role', 'admin')
        .neq('member_id', 'ADMIN001'),
      supabase
        .from('payments')
        .select('*')
        .eq('month', schedule.month)
        .eq('year', schedule.year),
    ]);

    if (memErr) throw memErr;
    if (payErr) throw payErr;

    const paymentMap: Record<string, any> = {};
    for (const p of payments || []) {
      paymentMap[p.member_id] = p;
    }

    // 2. Fetch existing notification_logs to prevent duplicate sending per member/week/campaign
    const alreadySentSet = new Set<string>();
    if (!force) {
      try {
        const { data: logs } = await supabase
          .from('notification_logs')
          .select('member_id')
          .eq('month', schedule.month)
          .eq('year', schedule.year)
          .eq('week_key', schedule.currentWeek.key)
          .eq('campaign_type', campaignType)
          .eq('status', 'sent');

        for (const row of logs || []) {
          alreadySentSet.add(row.member_id);
        }
      } catch {
        // notification_logs table may not be created yet
      }
    }

    const sent: Array<{ memberId: string; email: string; messageId: string }> = [];
    const failed: Array<{ memberId: string; email: string; error: string }> = [];
    let skippedFullPaidCount = 0;
    let skippedWeekPaidCount = 0;
    let skippedAlreadyNotifiedCount = 0;

    for (const m of members || []) {
      if (!m.email || !String(m.email).includes('@') || m.email === 'jayeandraassociation@gmail.com') {
        continue;
      }

      const row = paymentMap[m.member_id] || null;
      const weeks = resolveWeeksFromRow(row);
      const paidWeeksCount = Object.values(weeks).filter(Boolean).length;
      const isFullMonthPaid = Boolean(row?.is_paid) || Number(row?.amount || 0) >= MONTHLY_AMOUNT || paidWeeksCount === 4;

      // Always skip full ₹100 paid members from both campaigns
      if (isFullMonthPaid) {
        skippedFullPaidCount++;
        continue;
      }

      const isCurrentWeekPaid = Boolean(weeks[schedule.currentWeek.key as keyof typeof weeks]);
      if (campaignType === 'due_reminder_2day' && isCurrentWeekPaid) {
        skippedWeekPaidCount++;
        continue;
      }

      if (alreadySentSet.has(m.member_id)) {
        skippedAlreadyNotifiedCount++;
        continue;
      }

      const remainingMonth = Math.max(0, MONTHLY_AMOUNT - paidWeeksCount * WEEKLY_AMOUNT);
      const dueCountdown =
        schedule.daysRemaining === 0
          ? 'today (final day)'
          : schedule.daysRemaining === 1
          ? 'tomorrow (1 day left)'
          : `in ${schedule.daysRemaining} days (${schedule.dueDateLabel})`;

      const subject =
        campaignType === 'due_reminder_2day'
          ? `[Pending Due Reminder] ${schedule.currentWeek.label} ends ${schedule.daysRemaining <= 1 ? 'soon' : `in ${schedule.daysRemaining} days`} — ${schedule.monthName} ${schedule.year}`
          : `[${schedule.currentWeek.label} Open] Pay your ₹${WEEKLY_AMOUNT} weekly due for ${schedule.monthName} ${schedule.year}`;

      const text =
        campaignType === 'due_reminder_2day'
          ? `Dear ${m.name} (${m.member_id}),\n\nYour ${schedule.currentWeek.label} contribution (₹${WEEKLY_AMOUNT}) for ${schedule.monthName} ${schedule.year} is still PENDING and ends ${dueCountdown}.\n\nRemaining balance for ${schedule.monthName}: ₹${remainingMonth}\nPay via UPI: ${portalUrl}/member/dashboard\n\nJayeandra Alumni Association`
          : `Dear ${m.name} (${m.member_id}),\n\n${schedule.currentWeek.label} payment (${schedule.currentWeek.rangeLabel}) for ${schedule.monthName} ${schedule.year} is now OPEN!\n\nWeekly due: ₹${WEEKLY_AMOUNT} | Remaining for month: ₹${remainingMonth}\nDue date: ${schedule.dueDateLabel}\nPay via UPI: ${portalUrl}/member/dashboard\n\nJayeandra Alumni Association`;

      const html = `
        <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;background:#0d121c;color:#f8fafc;padding:24px;border-radius:12px;border:1px solid #c59b27;">
          <h2 style="color:#dfb74c;margin-top:0;">Jayeandra Alumni Association</h2>
          <p>Dear <strong>${m.name}</strong> (<code>${m.member_id}</code>),</p>
          <p>${
            campaignType === 'due_reminder_2day'
              ? `Your <strong>${schedule.currentWeek.label}</strong> weekly payment (<strong>₹${WEEKLY_AMOUNT}</strong>) is still <strong style="color:#f87171;">PENDING</strong> and ends <strong>${dueCountdown}</strong>.`
              : `<strong>${schedule.currentWeek.label}</strong> (${schedule.currentWeek.rangeLabel}) payment is now <strong style="color:#34d399;">OPEN</strong> for ${schedule.monthName} ${schedule.year}!`
          }</p>
          <div style="background:#07090e;padding:14px;border-radius:8px;margin:16px 0;border:1px solid #1e293b;">
            <div><strong>Period:</strong> ${schedule.currentWeek.label} (${schedule.currentWeek.rangeLabel})</div>
            <div><strong>Weekly Due:</strong> ₹${WEEKLY_AMOUNT}</div>
            <div><strong>Month Balance Remaining:</strong> ₹${remainingMonth} / ₹100</div>
            <div><strong>Deadline:</strong> ${schedule.dueDateLabel}</div>
          </div>
          <p><a href="${portalUrl}/member/dashboard" style="display:inline-block;background:#dfb74c;color:#07090e;font-weight:bold;padding:10px 20px;border-radius:8px;text-decoration:none;">Pay Now via UPI</a></p>
          <p style="font-size:12px;color:#94a3b8;">Your status marks Paid automatically after UPI payment.</p>
        </div>
      `;

      if (dryRun) {
        sent.push({ memberId: m.member_id, email: m.email, messageId: 'dry_run' });
        continue;
      }

      try {
        let messageId = '';
        if (provider === 'resend') {
          messageId = await dispatchEmailViaResend({
            apiKey: resendApiKey,
            from: resendFrom,
            toEmail: m.email,
            subject,
            text,
            html,
          });
        } else {
          messageId = await dispatchEmailViaEmailJs({
            serviceId: emailJsService,
            templateId: emailJsTemplate,
            publicKey: emailJsPublic,
            privateKey: emailJsPrivate || undefined,
            templateParams: {
              to_name: m.name,
              to_email: m.email,
              member_id: m.member_id,
              subject,
              message: text,
              week_label: schedule.currentWeek.label,
              due_date: schedule.dueDateLabel,
              amount_due: `₹${WEEKLY_AMOUNT}`,
              remaining_month: `₹${remainingMonth}`,
              pay_link: `${portalUrl}/member/dashboard`,
            },
          });
        }

        sent.push({ memberId: m.member_id, email: m.email, messageId });

        try {
          await supabase.from('notification_logs').upsert(
            [
              {
                member_id: m.member_id,
                member_email: m.email,
                month: schedule.month,
                year: schedule.year,
                week_key: schedule.currentWeek.key,
                campaign_type: campaignType,
                provider,
                status: 'sent',
                provider_message_id: messageId,
                sent_at: new Date().toISOString(),
              },
            ],
            { onConflict: 'member_id,month,year,week_key,campaign_type' }
          );
        } catch {
          // Optional notification_logs table
        }
      } catch (err) {
        failed.push({
          memberId: m.member_id,
          email: m.email,
          error: (err as Error).message || 'Email dispatch failed',
        });
      }
    }

    return jsonResponse({
      ok: true,
      provider,
      dryRun,
      campaignType,
      weekKey: schedule.currentWeek.key,
      weekLabel: schedule.currentWeek.label,
      daysRemaining: schedule.daysRemaining,
      sentCount: sent.length,
      failedCount: failed.length,
      skippedFullPaidCount,
      skippedWeekPaidCount,
      skippedAlreadyNotifiedCount,
      sent,
      failed,
    });
  } catch (err) {
    return jsonResponse({ error: (err as Error).message || 'Auto-email scheduler error' }, 500);
  }
});
