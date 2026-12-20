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
