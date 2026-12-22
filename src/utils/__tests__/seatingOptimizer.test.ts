import { describe, expect, it } from 'vitest';
import {
  createDefaultStudentPreferences,
  type Classroom,
  type SchoolClass,
  type StudentProfile,
  type WeeklySeatingPlan,
} from '../../types/classroom';
import {
  classifyTableAdjacency,
  computeTableAttributes,
} from '../classroomGeometry';
import { buildClassroomFromPreset } from '../classroomPresets';
import { generateWeeklySeatingPlan } from '../seatingOptimizer';

function makeStudent(
  id: string,
  name: string,
  overrides?: Partial<StudentProfile>
): StudentProfile {
  return {
    id,
    name,
    preferences: createDefaultStudentPreferences(),
    likes: [],
    dislikes: [],
    ...overrides,
  };
}

function makeClass(studentIds: string[], classroomId: string): SchoolClass {
  return {
    id: 'cls-test',
    scheduleId: 'sched-test',
    moduleId: 'mod-test',
    name: 'German: A2',
    shortCode: 'DE-A2',
    color: 'emerald',
    teacherId: 't1',
    classroomId,
    studentIds,
    pinnedTables: {},
  };
}

describe('seatingOptimizer', () => {
  it('satisfies hard window, max/min front distance, and orientation constraints', () => {
    const room: Classroom = {
      id: 'r-test',
      ...buildClassroomFromPreset('rows', 6, 5, 'Test Room'),
    };
    // Make one back-row table vertical so orientation constraint is satisfiable
    const lastIdx = room.tables.findIndex((t) => t.kind === 'student' && t.y >= 4);
    expect(lastIdx).toBeGreaterThanOrEqual(0);
    room.tables[lastIdx] = { ...room.tables[lastIdx], rotation: 90 };

    const students = [
      makeStudent('s1', 'Alice', {
        preferences: {
          ...createDefaultStudentPreferences(),
          windowPreference: 'near',
          windowPriority: 'hard',
          maxFrontDistance: 2,
          maxFrontPriority: 'hard',
        },
      }),
      makeStudent('s2', 'Bob', {
        preferences: {
          ...createDefaultStudentPreferences(),
          minFrontDistance: 4,
          minFrontPriority: 'hard',
          preferredOrientation: 'vertical',
          orientationPriority: 'hard',
        },
      }),
      makeStudent('s3', 'Clara'),
      makeStudent('s4', 'David'),
    ];

    const plan = generateWeeklySeatingPlan({
      schoolClass: makeClass(
        students.map((s) => s.id),
        room.id
      ),
      classroom: room,
      students,
      weekStartDate: '2026-12-21',
      varietyWeight: 30,
      previousPlans: [],
      seed: 1,
    });

    expect(plan.summary.hardViolationCount).toBe(0);
    const tblOf = (sid: string) => {
      const tid = Object.entries(plan.assignments).find(([, s]) => s === sid)?.[0];
      return room.tables.find((t) => t.id === tid)!;
    };

    const aliceAttr = computeTableAttributes(tblOf('s1'), room);
    expect(aliceAttr.nextToWindow).toBe(true);
    expect(aliceAttr.distanceFromFront).toBeLessThanOrEqual(2);

    const bobAttr = computeTableAttributes(tblOf('s2'), room);
    expect(bobAttr.distanceFromFront).toBeGreaterThanOrEqual(4);
    expect(bobAttr.orientation).toBe('vertical');
  });

  it('enforces hard dislike veto even when the other student has a hard like', () => {
    const room: Classroom = {
      id: 'r-social',
      ...buildClassroomFromPreset('rows', 5, 4, 'Social Room'),
    };
    const students = [
      makeStudent('a', 'Anna', {
        likes: [{ studentId: 'b', priority: 'hard' }],
      }),
      makeStudent('b', 'Ben', {
        dislikes: [{ studentId: 'a', priority: 'hard' }],
      }),
      makeStudent('c', 'Clara'),
      makeStudent('d', 'David'),
      makeStudent('e', 'Eva'),
      makeStudent('f', 'Felix'),
    ];

    const plan = generateWeeklySeatingPlan({
      schoolClass: makeClass(
        students.map((s) => s.id),
        room.id
      ),
      classroom: room,
      students,
      weekStartDate: '2026-12-21',
      varietyWeight: 20,
      previousPlans: [],
      seed: 7,
    });

    const tidA = Object.entries(plan.assignments).find(([, s]) => s === 'a')![0];
    const tidB = Object.entries(plan.assignments).find(([, s]) => s === 'b')![0];
    const tblA = room.tables.find((t) => t.id === tidA)!;
    const tblB = room.tables.find((t) => t.id === tidB)!;

    // Must not be direct neighbors (dislike vetoes Anna's hard like)
    expect(classifyTableAdjacency(tblA, tblB)).not.toBe('direct');
    expect(plan.summary.hardViolationCount).toBe(0);
  });

  it('respects pinned tables across weeks and rotates other students over 4 weeks', () => {
    const room: Classroom = {
      id: 'r-hist',
      ...buildClassroomFromPreset('rows', 6, 4, 'History Room'),
    };
    const studentTables = room.tables.filter((t) => t.kind === 'student');
    const pinnedTableId = studentTables[0].id;

    const students = Array.from({ length: 8 }, (_, i) =>
      makeStudent(`s${i + 1}`, `Student ${i + 1}`)
    );
    const schoolClass = makeClass(
      students.map((s) => s.id),
      room.id
    );
    schoolClass.pinnedTables = { s1: pinnedTableId };

    const history: WeeklySeatingPlan[] = [];
    const weeks = ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21'];

    for (const wk of weeks) {
      const plan = generateWeeklySeatingPlan({
        schoolClass,
        classroom: room,
        students,
        weekStartDate: wk,
        varietyWeight: 85,
        previousPlans: history,
        seed: 3,
      });
      // Pinned student stays at pinned desk every week
      expect(plan.assignments[pinnedTableId]).toBe('s1');
      if (history.length > 0) {
        expect(plan.summary.changedSeatsCount).toBeGreaterThanOrEqual(6);
      }
      history.unshift(plan);
    }
  });

  it('handles capacity overflow cleanly and reports unseated students', () => {
    const room: Classroom = {
      id: 'r-tiny',
      ...buildClassroomFromPreset('rows', 2, 2, 'Tiny Room'),
    };
    const seatCount = room.tables.filter((t) => t.kind === 'student').length;
    const students = Array.from({ length: seatCount + 2 }, (_, i) =>
      makeStudent(`s${i + 1}`, `Student ${i + 1}`)
    );

    const plan = generateWeeklySeatingPlan({
      schoolClass: makeClass(
        students.map((s) => s.id),
        room.id
      ),
      classroom: room,
      students,
      weekStartDate: '2026-12-21',
      varietyWeight: 50,
      previousPlans: [],
    });

    expect(Object.keys(plan.assignments)).toHaveLength(seatCount);
    expect(plan.summary.unseatedStudentIds).toHaveLength(2);
  });
});
