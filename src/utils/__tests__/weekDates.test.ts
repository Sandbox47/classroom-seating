import { describe, expect, it } from 'vitest';
import {
  findSeatingPlanForDate,
  getDisplayWeekStart,
  getIsoDateForWeekdayInDisplayWeek,
  getIsoMonday,
} from '../weekDates';
import type { WeeklySeatingPlan } from '../../types/classroom';

describe('weekDates', () => {
  it('normalizes any day of a week to its ISO Monday', () => {
    // Dec 21, 2026 is a Monday
    expect(getIsoMonday('2026-12-21')).toBe('2026-12-21');
    expect(getIsoMonday('2026-12-24')).toBe('2026-12-21');
    expect(getIsoMonday('2026-12-27')).toBe('2026-12-21');
    expect(getIsoMonday('2026-12-20')).toBe('2026-12-14');
  });

  it('maps weekdays accurately for both monday and sunday week starts', () => {
    const monStart = getDisplayWeekStart('2026-12-24', 'monday');
    expect(monStart).toBe('2026-12-21');
    expect(getIsoDateForWeekdayInDisplayWeek(monStart, 0, 'monday')).toBe('2026-12-21');
    expect(getIsoDateForWeekdayInDisplayWeek(monStart, 3, 'monday')).toBe('2026-12-24');
    expect(getIsoDateForWeekdayInDisplayWeek(monStart, 6, 'monday')).toBe('2026-12-27');

    const sunStart = getDisplayWeekStart('2026-12-24', 'sunday');
    expect(sunStart).toBe('2026-12-20');
    expect(getIsoDateForWeekdayInDisplayWeek(sunStart, 6, 'sunday')).toBe('2026-12-20');
    expect(getIsoDateForWeekdayInDisplayWeek(sunStart, 0, 'sunday')).toBe('2026-12-21');
    expect(getIsoDateForWeekdayInDisplayWeek(sunStart, 3, 'sunday')).toBe('2026-12-24');
  });

  it('resolves exact week plan and strictly earlier previous plans sorted newest-first', () => {
    const makePlan = (wk: string) =>
      ({ id: wk, classId: 'c1', weekStartDate: wk } as WeeklySeatingPlan);

    const lookup = findSeatingPlanForDate(
      [makePlan('2026-12-07'), makePlan('2026-12-14'), makePlan('2026-12-21'), makePlan('2026-12-28')],
      'c1',
      '2026-12-23'
    );
    expect(lookup.weekStartDate).toBe('2026-12-21');
    expect(lookup.plan?.id).toBe('2026-12-21');
    expect(lookup.previousPlans.map((p) => p.id)).toEqual([
      '2026-12-14',
      '2026-12-07',
    ]);
  });
});
