import type { ClassroomPlannerState } from '../types/classroom';
import type { DayOfWeek, Schedule, ScheduleEvent } from '../types/schedule';

export interface ConflictEvaluation {
  conflicting: boolean;
  reasons?: string[];
}

export type ConflictEvaluator = (
  a: ScheduleEvent,
  b: ScheduleEvent
) => ConflictEvaluation;

export interface PositionedEvent {
  event: ScheduleEvent;
  columnIndex: number;
  columnCount: number;
  isConflicting: boolean;
  conflictingEventIds: string[];
  conflictReasons?: string[];
}

export interface ConflictPair {
  id: string;
  day: DayOfWeek;
  eventA: ScheduleEvent;
  eventB: ScheduleEvent;
  overlapStart: number;
  overlapEnd: number;
  reasons?: string[];
}

export interface ScheduleLayoutResult {
  byDay: Map<DayOfWeek, PositionedEvent[]>;
  conflicts: ConflictPair[];
  conflictingEventIds: Set<string>;
}

/**
 * Returns true if two events occupy overlapping time ranges on the same day.
 * Touching boundaries (e.g., 09:45 and 09:45) do NOT count as overlapping.
 */
export function eventsOverlap(a: ScheduleEvent, b: ScheduleEvent): boolean {
  if (a.id === b.id || a.day !== b.day) return false;
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

/**
 * Creates a resource-aware conflict evaluator for multi-class schedules.
 * Two overlapping SchoolClass events conflict ONLY if they share the same class,
 * teacher, classroom, or one or more enrolled students.
 * If either event is a personal/regular module or standalone event, falls back to time overlap.
 */
export function createClassroomConflictEvaluator(
  schedule: Pick<Schedule, 'modules'>,
  classroomPlanner?: ClassroomPlannerState | null
): ConflictEvaluator {
  if (!classroomPlanner || classroomPlanner.classes.length === 0) {
    return () => ({ conflicting: true });
  }

  const classById = new Map(classroomPlanner.classes.map((c) => [c.id, c]));
  const moduleToClass = new Map<string, (typeof classroomPlanner.classes)[number]>();
  for (const mod of schedule.modules) {
    if (mod.classId && classById.has(mod.classId)) {
      moduleToClass.set(mod.id, classById.get(mod.classId)!);
    }
  }
  if (moduleToClass.size === 0) {
    return () => ({ conflicting: true });
  }

  const teacherById = new Map(classroomPlanner.teachers.map((t) => [t.id, t]));
  const roomById = new Map(classroomPlanner.classrooms.map((r) => [r.id, r]));
  const studentById = new Map(classroomPlanner.students.map((s) => [s.id, s]));

  return (a, b) => {
    const classA = a.moduleId ? moduleToClass.get(a.moduleId) : undefined;
    const classB = b.moduleId ? moduleToClass.get(b.moduleId) : undefined;

    if (!classA || !classB) {
      return { conflicting: true };
    }

    if (classA.id === classB.id) {
      return {
        conflicting: true,
        reasons: [`Same class scheduled twice: ${classA.name}`],
      };
    }

    const reasons: string[] = [];

    if (classA.teacherId && classA.teacherId === classB.teacherId) {
      const teacherName = teacherById.get(classA.teacherId)?.name ?? 'Teacher';
      reasons.push(`Teacher double-booked: ${teacherName}`);
    }

    if (classA.classroomId && classA.classroomId === classB.classroomId) {
      const roomName = roomById.get(classA.classroomId)?.name ?? 'Room';
      reasons.push(`Room double-booked: ${roomName}`);
    }

    const setB = new Set(classB.studentIds);
    const sharedIds = classA.studentIds.filter((id) => setB.has(id));
    if (sharedIds.length > 0) {
      const names = sharedIds
        .slice(0, 3)
        .map((id) => studentById.get(id)?.name ?? 'Student');
      const suffix =
        sharedIds.length > 3 ? ` +${sharedIds.length - 3} more` : '';
      reasons.push(`Shared student${sharedIds.length === 1 ? '' : 's'}: ${names.join(', ')}${suffix}`);
    }

    return {
      conflicting: reasons.length > 0,
      reasons: reasons.length > 0 ? reasons : undefined,
    };
  };
}

/**
 * Computes side-by-side column positioning and overlap flags for all events on a single day.
 */
export function layoutDayEvents(
  dayEvents: ScheduleEvent[],
  evaluateConflict?: ConflictEvaluator
): PositionedEvent[] {
  if (dayEvents.length === 0) return [];

  const sorted = [...dayEvents].sort((a, b) => {
    if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
    const durA = a.endMinutes - a.startMinutes;
    const durB = b.endMinutes - b.startMinutes;
    if (durA !== durB) return durB - durA;
    return a.id.localeCompare(b.id);
  });

  // Partition into connected overlapping clusters via sweep-line
  const clusters: ScheduleEvent[][] = [];
  let currentCluster: ScheduleEvent[] = [];
  let clusterMaxEnd = -1;

  for (const evt of sorted) {
    if (currentCluster.length === 0 || evt.startMinutes < clusterMaxEnd) {
      currentCluster.push(evt);
      if (evt.endMinutes > clusterMaxEnd) {
        clusterMaxEnd = evt.endMinutes;
      }
    } else {
      clusters.push(currentCluster);
      currentCluster = [evt];
      clusterMaxEnd = evt.endMinutes;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const positioned: PositionedEvent[] = [];

  for (const cluster of clusters) {
    const columnEndTimes: number[] = [];
    const assignedCols = new Map<string, number>();

    for (const evt of cluster) {
      let placedCol = -1;
      for (let col = 0; col < columnEndTimes.length; col++) {
        if (columnEndTimes[col] <= evt.startMinutes) {
          placedCol = col;
          columnEndTimes[col] = evt.endMinutes;
          break;
        }
      }
      if (placedCol === -1) {
        placedCol = columnEndTimes.length;
        columnEndTimes.push(evt.endMinutes);
      }
      assignedCols.set(evt.id, placedCol);
    }

    const columnCount = Math.max(1, columnEndTimes.length);

    for (const evt of cluster) {
      const conflictingEventIds: string[] = [];
      const reasonSet = new Set<string>();
      for (const other of cluster) {
        if (!eventsOverlap(evt, other)) continue;
        const evalResult = evaluateConflict
          ? evaluateConflict(evt, other)
          : { conflicting: true };
        if (evalResult.conflicting) {
          conflictingEventIds.push(other.id);
          for (const r of evalResult.reasons ?? []) {
            reasonSet.add(r);
          }
        }
      }

      positioned.push({
        event: evt,
        columnIndex: assignedCols.get(evt.id) ?? 0,
        columnCount,
        isConflicting: conflictingEventIds.length > 0,
        conflictingEventIds,
        conflictReasons:
          reasonSet.size > 0 ? Array.from(reasonSet) : undefined,
      });
    }
  }

  return positioned;
}

/**
 * Computes full weekly layout and deduplicated conflict pairs across all visible events.
 */
export function computeScheduleLayout(
  visibleEvents: ScheduleEvent[],
  evaluateConflict?: ConflictEvaluator
): ScheduleLayoutResult {
  const byDayGrouped = new Map<DayOfWeek, ScheduleEvent[]>();
  for (const evt of visibleEvents) {
    const list = byDayGrouped.get(evt.day);
    if (list) {
      list.push(evt);
    } else {
      byDayGrouped.set(evt.day, [evt]);
    }
  }

  const byDay = new Map<DayOfWeek, PositionedEvent[]>();
  const conflicts: ConflictPair[] = [];
  const conflictingEventIds = new Set<string>();
  const seenPairs = new Set<string>();

  for (const [day, events] of byDayGrouped.entries()) {
    const laidOut = layoutDayEvents(events, evaluateConflict);
    byDay.set(day, laidOut);

    const eventById = new Map(events.map((e) => [e.id, e]));
    for (const item of laidOut) {
      if (item.isConflicting) {
        conflictingEventIds.add(item.event.id);
      }
      for (const otherId of item.conflictingEventIds) {
        const pairKey =
          item.event.id < otherId
            ? `${item.event.id}::${otherId}`
            : `${otherId}::${item.event.id}`;
        if (seenPairs.has(pairKey)) continue;
        seenPairs.add(pairKey);

        const other = eventById.get(otherId);
        if (!other) continue;
        const evalResult = evaluateConflict
          ? evaluateConflict(item.event, other)
          : { conflicting: true };
        conflicts.push({
          id: pairKey,
          day,
          eventA: item.event,
          eventB: other,
          overlapStart: Math.max(item.event.startMinutes, other.startMinutes),
          overlapEnd: Math.min(item.event.endMinutes, other.endMinutes),
          reasons: evalResult.reasons,
        });
      }
    }
  }

  conflicts.sort((a, b) => {
    if (a.day !== b.day) return a.day - b.day;
    return a.overlapStart - b.overlapStart;
  });

  return { byDay, conflicts, conflictingEventIds };
}
