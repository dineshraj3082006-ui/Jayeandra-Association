import {
  getMonthWeekWindows,
  getCurrentWeekSchedule,
  evaluateMemberDueStatus,
} from './dueScheduleService';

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

  test('disables pending payment reminders and open-week alerts for voluntary contributions', () => {
    const twoDaysBeforeEnd = new Date(2026, 10, 28); // Nov 28, 2026 -> W4 ends Nov 30
    const sched = getCurrentWeekSchedule(twoDaysBeforeEnd);
    expect(sched.currentWeek.key).toBe('w4');
    expect(sched.daysRemaining).toBe(2);
    expect(sched.isEndingSoon).toBe(true);

    // Non-contributing member -> no pending alert, no reminder, 0 forced pending open amount
    const nonContributingEval = evaluateMemberDueStatus(null, twoDaysBeforeEnd);
    expect(nonContributingEval.showTwoDayPendingAlert).toBe(false);
    expect(nonContributingEval.showWeekOpenNotice).toBe(false);
    expect(nonContributingEval.pendingOpenAmount).toBe(0);

    // Partial member -> no pending alert
    const partialEval = evaluateMemberDueStatus(
      { isPaid: false, amount: 75, paidWeeksCount: 3, weeks: { w1: true, w2: true, w3: true, w4: false } },
      twoDaysBeforeEnd
    );
    expect(partialEval.showTwoDayPendingAlert).toBe(false);
    expect(partialEval.pendingOpenAmount).toBe(0);

    // Full ₹100 contributor -> cleared
    const fullPaid = evaluateMemberDueStatus(
      { isPaid: true, amount: 100, paidWeeksCount: 4, weeks: { w1: true, w2: true, w3: true, w4: true } },
      twoDaysBeforeEnd
    );
    expect(fullPaid.showTwoDayPendingAlert).toBe(false);
    expect(fullPaid.isFullMonthPaid).toBe(true);
  });
});
