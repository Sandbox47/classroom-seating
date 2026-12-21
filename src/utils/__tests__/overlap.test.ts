import { describe, expect, it } from 'vitest';
import { createSampleSchoolDemo } from '../../constants/sampleData';
import {
  computeScheduleLayout,
  createClassroomConflictEvaluator,
  eventsOverlap,
  layoutDayEvents,
} from '../overlap';
import type { ScheduleEvent } from '../../types/schedule';

function makeEvent(
  id: string,
  day: 0 | 1 | 2 | 3 | 4,
  startMinutes: number,
  endMinutes: number
): ScheduleEvent {
  return {
    id,
    moduleId: 'm1',
    title: id,
    kind: 'lecture',
    day,
    startMinutes,
    endMinutes,
    slotId: null,
    location: '',
    notes: '',
  };
}

describe('overlap detection and column layout', () => {
  it('treats touching boundaries as non-overlapping', () => {
    const a = makeEvent('a', 0, 8 * 60 + 15, 9 * 60 + 45);
    const b = makeEvent('b', 0, 9 * 60 + 45, 11 * 60 + 15);
    expect(eventsOverlap(a, b)).toBe(false);

    const laidOut = layoutDayEvents([a, b]);
    expect(laidOut.every((p) => !p.isConflicting)).toBe(true);
    expect(laidOut.every((p) => p.columnCount === 1)).toBe(true);
  });

  it('detects exact same-slot overlaps and assigns 2 columns', () => {
    const a = makeEvent('a', 1, 615, 705);
    const b = makeEvent('b', 1, 615, 705);
    const result = computeScheduleLayout([a, b]);

    expect(result.conflicts).toHaveLength(1);
    expect(result.conflictingEventIds.has('a')).toBe(true);
    expect(result.conflictingEventIds.has('b')).toBe(true);

    const dayLayout = result.byDay.get(1)!;
    expect(dayLayout).toHaveLength(2);
    expect(dayLayout[0].columnCount).toBe(2);
    expect(dayLayout[1].columnCount).toBe(2);
    expect(new Set(dayLayout.map((d) => d.columnIndex))).toEqual(new Set([0, 1]));
  });

  it('handles staggered chain overlaps (A overlaps B, B overlaps C, A does not overlap C)', () => {
    const a = makeEvent('a', 2, 600, 660); // 10:00-11:00
    const b = makeEvent('b', 2, 630, 720); // 10:30-12:00
    const c = makeEvent('c', 2, 690, 750); // 11:30-12:30

    const laidOut = layoutDayEvents([a, b, c]);
    const byId = new Map(laidOut.map((item) => [item.event.id, item]));

    // A and C can share column 0; B gets column 1 -> 2 columns total
    expect(byId.get('a')!.columnCount).toBe(2);
    expect(byId.get('a')!.columnIndex).toBe(0);
    expect(byId.get('b')!.columnIndex).toBe(1);
    expect(byId.get('c')!.columnIndex).toBe(0);

    // Every event in the chain overlaps at least one neighbor
    expect(byId.get('a')!.isConflicting).toBe(true);
    expect(byId.get('b')!.isConflicting).toBe(true);
    expect(byId.get('c')!.isConflicting).toBe(true);
    expect(byId.get('a')!.conflictingEventIds).toEqual(['b']);
    expect(byId.get('b')!.conflictingEventIds.sort()).toEqual(['a', 'c']);
  });

  it('handles 3-way simultaneous overlap with 3 columns and 3 conflict pairs', () => {
    const a = makeEvent('a', 3, 500, 600);
    const b = makeEvent('b', 3, 510, 590);
    const c = makeEvent('c', 3, 520, 580);

    const result = computeScheduleLayout([a, b, c]);
    expect(result.conflicts).toHaveLength(3);
    const dayLayout = result.byDay.get(3)!;
    expect(dayLayout.every((p) => p.columnCount === 3)).toBe(true);
    expect(dayLayout.every((p) => p.isConflicting)).toBe(true);
  });

  it('uses resource-aware conflict evaluation for parallel SchoolClasses', () => {
    const demo = createSampleSchoolDemo();
    const evaluator = createClassroomConflictEvaluator(
      demo.schedule,
      demo.classroomPlanner
    );

    // Parallel German A2 & B1 on Monday 08:15-09:45 have disjoint teacher, room, and students
    const disjointLayout = computeScheduleLayout(demo.schedule.events, evaluator);
    expect(disjointLayout.conflicts).toHaveLength(0);
    const mon = disjointLayout.byDay.get(0)!;
    expect(mon).toHaveLength(2);
    expect(mon.every((p) => p.columnCount === 2)).toBe(true);
    expect(mon.every((p) => !p.isConflicting)).toBe(true);

    // Sharing teacher + room + student triggers conflict with explicit reasons
    const sharedPlanner = {
      ...demo.classroomPlanner,
      classes: demo.classroomPlanner.classes.map((c, idx) =>
        idx === 1
          ? {
              ...c,
              teacherId: demo.classroomPlanner.classes[0].teacherId,
              classroomId: demo.classroomPlanner.classes[0].classroomId,
              studentIds: [demo.classroomPlanner.classes[0].studentIds[0]],
            }
          : c
      ),
    };
    const conflictEval = createClassroomConflictEvaluator(
      demo.schedule,
      sharedPlanner
    );
    const conflictLayout = computeScheduleLayout(demo.schedule.events, conflictEval);
    expect(conflictLayout.conflicts).toHaveLength(1);
    const reasons = conflictLayout.conflicts[0].reasons ?? [];
    expect(reasons.some((r) => r.includes('Teacher double-booked'))).toBe(true);
    expect(reasons.some((r) => r.includes('Room double-booked'))).toBe(true);
    expect(reasons.some((r) => r.includes('Shared student'))).toBe(true);
  });
});
