import { MONTHLY_AMOUNT, WEEKLY_AMOUNT, WEEKS_LIST } from './paymentService';

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const DUE_WARNING_DAYS_BEFORE_END = 2;

/**
 * Returns the 4 collection week windows for a given month and year:
 * - Week 1 (w1): Days 1 - 7
 * - Week 2 (w2): Days 8 - 14
 * - Week 3 (w3): Days 15 - 21
 * - Week 4 (w4): Days 22 - last day of month (28/29/30/31)
 */
export function getMonthWeekWindows(month, year) {
  const lastDay = new Date(year, month, 0).getDate();
  const shortMonth = SHORT_MONTHS[month - 1];

  return [
    { key: 'w1', label: 'Week 1', amount: WEEKLY_AMOUNT, startDay: 1, endDay: 7, rangeLabel: `${shortMonth} 1 – ${shortMonth} 7` },
    { key: 'w2', label: 'Week 2', amount: WEEKLY_AMOUNT, startDay: 8, endDay: 14, rangeLabel: `${shortMonth} 8 – ${shortMonth} 14` },
    { key: 'w3', label: 'Week 3', amount: WEEKLY_AMOUNT, startDay: 15, endDay: 21, rangeLabel: `${shortMonth} 15 – ${shortMonth} 21` },
    { key: 'w4', label: 'Week 4', amount: WEEKLY_AMOUNT, startDay: 22, endDay: lastDay, rangeLabel: `${shortMonth} 22 – ${shortMonth} ${lastDay}` },
  ];
}

/**
 * Computes active week, days remaining before weekly due ends, and whether
 * we are inside the 2-day-before-due warning window.
 */
export function getCurrentWeekSchedule(referenceDate = new Date()) {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth() + 1;
  const todayDay = referenceDate.getDate();
  const windows = getMonthWeekWindows(month, year);

  const currentWeek = windows.find((w) => todayDay >= w.startDay && todayDay <= w.endDay) || windows[windows.length - 1];
  const daysRemaining = Math.max(0, currentWeek.endDay - todayDay);
  const warningStartsDay = Math.max(currentWeek.startDay, currentWeek.endDay - DUE_WARNING_DAYS_BEFORE_END);
  const isEndingSoon = daysRemaining <= DUE_WARNING_DAYS_BEFORE_END;
  const isWeekOpening = todayDay <= currentWeek.startDay + 1;

  const shortMonth = SHORT_MONTHS[month - 1];
  const monthName = FULL_MONTHS[month - 1];

  return {
    year,
    month,
    monthName,
    shortMonth,
    todayDay,
    windows,
    currentWeek,
    daysRemaining,
    warningStartsDay,
    warningStartsLabel: `${shortMonth} ${warningStartsDay}`,
    dueDateLabel: `${shortMonth} ${currentWeek.endDay}, ${year}`,
    startDateLabel: `${shortMonth} ${currentWeek.startDay}`,
    isEndingSoon,
    isWeekOpening,
  };
}

/**
 * Evaluates a member's payment status against the current weekly due window.
 */
export function evaluateMemberDueStatus(payment, referenceDate = new Date()) {
  const schedule = getCurrentWeekSchedule(referenceDate);
  const { currentWeek, windows, isEndingSoon, daysRemaining } = schedule;

  const isFullMonthPaid = Boolean(
    payment && (payment.isPaid || payment.amount >= MONTHLY_AMOUNT || payment.paidWeeksCount === 4)
  );
  const weeksMap = isFullMonthPaid
    ? { w1: true, w2: true, w3: true, w4: true }
    : (payment?.weeks || { w1: false, w2: false, w3: false, w4: false });

  const isCurrentWeekPaid = isFullMonthPaid || Boolean(weeksMap[currentWeek.key]);

  // Weeks that have already started/opened up to and including the current week
  const openWeeks = windows.filter((w) => w.startDay <= schedule.todayDay);
  const unpaidOpenWeeks = openWeeks.filter((w) => !weeksMap[w.key]);
  const allUnpaidWeeks = WEEKS_LIST.filter((w) => !weeksMap[w.key]);

  const paidAmount = isFullMonthPaid ? MONTHLY_AMOUNT : (payment?.amount || 0);
  const remainingMonthAmount = Math.max(0, MONTHLY_AMOUNT - paidAmount);
  const pendingOpenAmount = unpaidOpenWeeks.length * WEEKLY_AMOUNT;

  // Trigger 2-day pending alert when due ends in <= 2 days and current week (or open week) isn't paid
  const showTwoDayPendingAlert = !isFullMonthPaid && isEndingSoon && !isCurrentWeekPaid;
  const showWeekOpenNotice = !isFullMonthPaid && !isCurrentWeekPaid && !isEndingSoon;

  return {
    schedule,
    isFullMonthPaid,
    isCurrentWeekPaid,
    weeksMap,
    openWeeks,
    unpaidOpenWeeks,
    allUnpaidWeeks,
    paidAmount,
    remainingMonthAmount,
    pendingOpenAmount,
    daysRemaining,
    isEndingSoon,
    showTwoDayPendingAlert,
    showWeekOpenNotice,
  };
}

/**
 * Selects which automated campaign should run for the given calendar day:
 * - When <= 2 days remain in the active week: 'due_reminder_2day'
 * - Otherwise during the open week: 'week_open'
 */
export function getAutoCampaignForToday(referenceDate = new Date()) {
  const schedule = getCurrentWeekSchedule(referenceDate);
  if (schedule.isEndingSoon) {
    return {
      campaignType: 'due_reminder_2day',
      isEndingSoon: true,
      reason:
        schedule.daysRemaining === 0
          ? `${schedule.currentWeek.label} ends TODAY — auto-reminding unpaid members.`
          : `Only ${schedule.daysRemaining} day(s) left before ${schedule.currentWeek.label} ends — auto-reminding unpaid members.`,
      schedule,
    };
  }

  return {
    campaignType: 'week_open',
    isEndingSoon: false,
    reason: `${schedule.currentWeek.label} (${schedule.currentWeek.rangeLabel}) is open — auto-notifying unpaid/partial members.`,
    schedule,
  };
}
