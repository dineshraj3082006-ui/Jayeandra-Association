import {
  getMonthWeekWindows,
  getCurrentWeekSchedule,
  evaluateMemberDueStatus,
  getAutoCampaignForToday,
} from './dueScheduleService';
import {
  buildCampaignAudience,
  composeMemberEmailContent,
  filterUnsentRecipients,
} from './emailReminderService';

describe('dueScheduleService', () => {
  test('computes correct 4 weekly ranges for November 2026 (30 days) and February 2024 (29 days)', () => {
    const novWeeks = getMonthWeekWindows(11, 2026);
    expect(novWeeks[0]).toMatchObject({ key: 'w1', startDay: 1, endDay: 7 });
    expect(novWeeks[1]).toMatchObject({ key: 'w2', startDay: 8, endDay: 14 });
    expect(novWeeks[2]).toMatchObject({ key: 'w3', startDay: 15, endDay: 21 });
    expect(novWeeks[3]).toMatchObject({ key: 'w4', startDay: 22, endDay: 30 });

    const febLeapWeeks = getMonthWeekWindows(2, 2024);
    expect(febLeapWeeks[3]).toMatchObject({ key: 'w4', startDay: 22, endDay: 29 });
  });

  test('triggers 2-day pending alert on Nov 28, 2026 (2 days left) for unpaid member, but NOT for paid member', () => {
    const twoDaysBeforeEnd = new Date(2026, 10, 28); // Nov 28, 2026 -> W4 ends Nov 30
    const sched = getCurrentWeekSchedule(twoDaysBeforeEnd);
    expect(sched.currentWeek.key).toBe('w4');
    expect(sched.daysRemaining).toBe(2);
    expect(sched.isEndingSoon).toBe(true);

    // Unpaid member -> urgent 2-day pending alert
    const unpaidEval = evaluateMemberDueStatus(null, twoDaysBeforeEnd);
    expect(unpaidEval.showTwoDayPendingAlert).toBe(true);
    expect(unpaidEval.showWeekOpenNotice).toBe(false);
    expect(unpaidEval.pendingOpenAmount).toBe(100);

    // Partial member who paid w1+w2+w3 but NOT w4 -> still triggers w4 pending alert
    const partialNoW4 = evaluateMemberDueStatus(
      { isPaid: false, amount: 75, paidWeeksCount: 3, weeks: { w1: true, w2: true, w3: true, w4: false } },
      twoDaysBeforeEnd
    );
    expect(partialNoW4.showTwoDayPendingAlert).toBe(true);
    expect(partialNoW4.pendingOpenAmount).toBe(25);

    // Full ₹100 paid member -> no alert
    const fullPaid = evaluateMemberDueStatus(
      { isPaid: true, amount: 100, paidWeeksCount: 4, weeks: { w1: true, w2: true, w3: true, w4: true } },
      twoDaysBeforeEnd
    );
    expect(fullPaid.showTwoDayPendingAlert).toBe(false);
    expect(fullPaid.isFullMonthPaid).toBe(true);
  });

  test('shows normal Week Open notice when more than 2 days remain (Nov 25, 2026)', () => {
    const nov25 = new Date(2026, 10, 25);
    const evalUnpaid = evaluateMemberDueStatus(null, nov25);
    expect(evalUnpaid.schedule.daysRemaining).toBe(5);
    expect(evalUnpaid.isEndingSoon).toBe(false);
    expect(evalUnpaid.showTwoDayPendingAlert).toBe(false);
    expect(evalUnpaid.showWeekOpenNotice).toBe(true);
  });
});

describe('emailReminderService audience and template composition', () => {
  const members = [
    { id: '1', memberId: 'ALM001', name: 'Full Paid Alice', email: 'alice@example.com', isActive: true },
    { id: '2', memberId: 'ALM002', name: 'Partial Bob', email: 'bob@example.com', isActive: true },
    { id: '3', memberId: 'ALM003', name: 'Unpaid Charlie', email: 'charlie@example.com', isActive: true },
    { id: '4', memberId: 'ALM004', name: 'W4 Paid Dana', email: 'dana@example.com', isActive: true },
    { id: '5', memberId: 'ALM005', name: 'No Email Eve', email: '', isActive: true },
  ];

  const paymentMap = {
    ALM001: { isPaid: true, amount: 100, paidWeeksCount: 4, weeks: { w1: true, w2: true, w3: true, w4: true } },
    ALM002: { isPaid: false, amount: 25, paidWeeksCount: 1, weeks: { w1: true, w2: false, w3: false, w4: false } },
    ALM004: { isPaid: false, amount: 25, paidWeeksCount: 1, weeks: { w1: false, w2: false, w3: false, w4: true } },
  };

  test('skips full ₹100 paid members from BOTH week_open and due_reminder_2day campaigns', () => {
    const nov28 = new Date(2026, 10, 28);

    const openAudience = buildCampaignAudience(members, paymentMap, 'week_open', nov28);
    expect(openAudience.fullPaidSkipped.map((x) => x.member.memberId)).toEqual(['ALM001']);
    expect(openAudience.recipients.map((x) => x.member.memberId)).toEqual(['ALM002', 'ALM003', 'ALM004']);
    expect(openAudience.missingEmail.map((x) => x.member.memberId)).toEqual(['ALM005']);

    const urgentAudience = buildCampaignAudience(members, paymentMap, 'due_reminder_2day', nov28);
    expect(urgentAudience.fullPaidSkipped.map((x) => x.member.memberId)).toEqual(['ALM001']);
    expect(urgentAudience.currentWeekPaidSkipped.map((x) => x.member.memberId)).toEqual(['ALM004']);
    expect(urgentAudience.recipients.map((x) => x.member.memberId)).toEqual(['ALM002', 'ALM003']);
  });

  test('composes personalized week_open and due_reminder_2day emails', () => {
    const nov28 = new Date(2026, 10, 28);
    const audience = buildCampaignAudience(members, paymentMap, 'due_reminder_2day', nov28);
    const charlie = audience.recipients.find((r) => r.member.memberId === 'ALM003');

    const urgentMail = composeMemberEmailContent({
      member: charlie.member,
      status: charlie.status,
      campaignType: 'due_reminder_2day',
      schedule: audience.schedule,
      portalUrl: 'https://example.com/member/dashboard',
    });

    expect(urgentMail.subject).toContain('Pending Due Reminder');
    expect(urgentMail.subject).toContain('Week 4');
    expect(urgentMail.message).toContain('Unpaid Charlie');
    expect(urgentMail.templateParams.to_email).toBe('charlie@example.com');
    expect(urgentMail.templateParams.pay_link).toBe('https://example.com/member/dashboard');
  });

  test('automatically chooses week_open vs due_reminder_2day and deduplicates sent members', () => {
    const nov23 = new Date(2026, 10, 23); // 7 days left -> week_open
    const nov29 = new Date(2026, 10, 29); // 1 day left -> due_reminder_2day

    expect(getAutoCampaignForToday(nov23).campaignType).toBe('week_open');
    expect(getAutoCampaignForToday(nov29).campaignType).toBe('due_reminder_2day');

    const urgentAudience = buildCampaignAudience(members, paymentMap, 'due_reminder_2day', nov29);
    const alreadySent = new Set(['ALM002']);
    const { unsentRecipients, alreadyNotifiedSkipped } = filterUnsentRecipients(urgentAudience, alreadySent);

    expect(alreadyNotifiedSkipped.map((x) => x.member.memberId)).toEqual(['ALM002']);
    expect(unsentRecipients.map((x) => x.member.memberId)).toEqual(['ALM003']);
  });
});
