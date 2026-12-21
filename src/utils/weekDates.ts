import type { WeeklySeatingPlan } from '../types/classroom';
import type { DateFormatId, DayOfWeek, WeekStartId } from '../types/schedule';
import {
  addDaysToIsoDate,
  formatIsoDate,
  formatReadableDate,
  getTodayIsoDate,
  parseIsoDate,
} from './exams';

export { getTodayIsoDate, addDaysToIsoDate, formatReadableDate };

/**
 * Returns the ISO Monday ("YYYY-MM-DD") of the week containing `isoDate`.
 * Monday = 0 ... Sunday = 6.
 */
export function getIsoMonday(isoDate: string): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return getIsoMonday(getTodayIsoDate());
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  const utcDay = dt.getUTCDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const mondayOffset = (utcDay + 6) % 7;
  return addDaysToIsoDate(
    formatIsoDate(parsed.year, parsed.month, parsed.day),
    -mondayOffset
  );
}

/**
 * Returns the start date of the 7-day display week matching `weekStartsOn`.
 */
export function getDisplayWeekStart(
  isoDate: string,
  weekStartsOn: WeekStartId
): string {
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return getDisplayWeekStart(getTodayIsoDate(), weekStartsOn);
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  const utcDay = dt.getUTCDay(); // 0 = Sun ... 6 = Sat
  const offset = weekStartsOn === 'sunday' ? utcDay : (utcDay + 6) % 7;
  return addDaysToIsoDate(
    formatIsoDate(parsed.year, parsed.month, parsed.day),
    -offset
  );
}

/**
 * Maps a weekday index (0 = Monday ... 6 = Sunday) to its exact ISO date inside
 * the 7-day window starting at `displayWeekStartIso`.
 */
export function getIsoDateForWeekdayInDisplayWeek(
  displayWeekStartIso: string,
  day: DayOfWeek,
  weekStartsOn: WeekStartId
): string {
  if (weekStartsOn === 'sunday') {
    const offset = day === 6 ? 0 : day + 1;
    return addDaysToIsoDate(displayWeekStartIso, offset);
  }
  return addDaysToIsoDate(displayWeekStartIso, day);
}

export function formatWeekRange(
  weekStartIso: string,
  dateFormat: DateFormatId
): string {
  const endIso = addDaysToIsoDate(weekStartIso, 6);
  const startLabel = formatReadableDate(weekStartIso, {
    dateFormat,
    includeYear: dateFormat === 'iso',
  });
  const endLabel = formatReadableDate(endIso, {
    dateFormat,
    includeYear: true,
  });
  return `${startLabel} – ${endLabel}`;
}

export interface SeatingPlanLookup {
  weekStartDate: string;
  plan: WeeklySeatingPlan | null;
  previousPlans: WeeklySeatingPlan[];
}

/**
 * Resolves the seating plan for `classId` on a specific calendar date `isoDate`
 * by normalizing to ISO Monday. Also returns strictly prior plans sorted newest-first.
 */
export function findSeatingPlanForDate(
  seatingPlans: WeeklySeatingPlan[],
  classId: string,
  isoDate: string
): SeatingPlanLookup {
  const weekStartDate = getIsoMonday(isoDate);
  const forClass = seatingPlans.filter((p) => p.classId === classId);
  const plan = forClass.find((p) => p.weekStartDate === weekStartDate) ?? null;
  const previousPlans = forClass
    .filter((p) => p.weekStartDate < weekStartDate)
    .sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate));

  return {
    weekStartDate,
    plan,
    previousPlans,
  };
}
