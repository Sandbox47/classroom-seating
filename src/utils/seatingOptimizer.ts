import type {
  Classroom,
  ClassroomTable,
  LayoutSnapshot,
  SchoolClass,
  SeatingPlanSummary,
  SocialPriority,
  StudentProfile,
  StudentSeatingDiagnostic,
  WeeklySeatingPlan,
} from '../types/classroom';
import {
  classifyTableAdjacency,
  computeTableAttributes,
  createLayoutSnapshot,
} from './classroomGeometry';
import { createId } from './id';

const HARD_PENALTY = 1_000_000;
const HARD_DIST_SLOPE = 10_000;
const HISTORY_WEEKS = 4;

type AdjacencyCode = 0 | 1 | 2; // 0 = none, 1 = nearby, 2 = direct

interface PairRelation {
  kind: 'none' | 'like' | 'dislike';
  dislikePriority: SocialPriority | null;
  likePriorities: SocialPriority[];
}

function socialPriorityMult(priority: SocialPriority): number {
  switch (priority) {
    case 'low':
      return 1.0;
    case 'high':
      return 2.6;
    case 'hard':
      return 4.0;
  }
}

function constraintPriorityMult(priority: 'off' | 'low' | 'high' | 'hard'): number {
  switch (priority) {
    case 'off':
      return 0;
    case 'low':
      return 1.0;
    case 'high':
      return 2.8;
    case 'hard':
      return 0; // handled separately as hard penalty
  }
}

function maxSocialPriority(a: SocialPriority, b: SocialPriority): SocialPriority {
  const rank = { low: 1, high: 2, hard: 3 };
  return rank[a] >= rank[b] ? a : b;
}

/**
 * Computes symmetric pair relation with dislike veto:
 * if either student dislikes the other, any one-way like is ignored.
 */
function resolvePairRelation(a: StudentProfile, b: StudentProfile): PairRelation {
  const aDislikesB = a.dislikes.find((r) => r.studentId === b.id)?.priority ?? null;
  const bDislikesA = b.dislikes.find((r) => r.studentId === a.id)?.priority ?? null;

  if (aDislikesB || bDislikesA) {
    const dislikePriority =
      aDislikesB && bDislikesA
        ? maxSocialPriority(aDislikesB, bDislikesA)
        : (aDislikesB ?? bDislikesA)!;
    return {
      kind: 'dislike',
      dislikePriority,
      likePriorities: [],
    };
  }

  const likePriorities: SocialPriority[] = [];
  const aLikesB = a.likes.find((r) => r.studentId === b.id)?.priority;
  const bLikesA = b.likes.find((r) => r.studentId === a.id)?.priority;
  if (aLikesB) likePriorities.push(aLikesB);
  if (bLikesA) likePriorities.push(bLikesA);

  if (likePriorities.length > 0) {
    return {
      kind: 'like',
      dislikePriority: null,
      likePriorities,
    };
  }

  return {
    kind: 'none',
    dislikePriority: null,
    likePriorities: [],
  };
}

function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function createPrng(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function extractStudentTableCoords(plan: WeeklySeatingPlan): Map<string, { x: number; y: number; tableId: string; table: ClassroomTable }> {
  const byId = new Map(plan.layoutSnapshot.tables.map((t) => [t.id, t]));
  const result = new Map<string, { x: number; y: number; tableId: string; table: ClassroomTable }>();
  for (const [tableId, studentId] of Object.entries(plan.assignments)) {
    const tbl = byId.get(tableId);
    if (tbl && tbl.kind === 'student') {
      result.set(studentId, { x: tbl.x, y: tbl.y, tableId, table: tbl });
    }
  }
  return result;
}

function getPreviousAdjacencyMatrix(
  plan: WeeklySeatingPlan
): Map<string, AdjacencyCode> {
  const tableById = new Map(plan.layoutSnapshot.tables.map((t) => [t.id, t]));
  const entries = Object.entries(plan.assignments);
  const adj = new Map<string, AdjacencyCode>();

  for (let i = 0; i < entries.length; i++) {
    const [tidA, sidA] = entries[i];
    const tblA = tableById.get(tidA);
    if (!tblA) continue;
    for (let j = i + 1; j < entries.length; j++) {
      const [tidB, sidB] = entries[j];
      const tblB = tableById.get(tidB);
      if (!tblB) continue;
      const kind = classifyTableAdjacency(tblA, tblB);
      if (kind === 'none') continue;
      const code: AdjacencyCode = kind === 'direct' ? 2 : 1;
      const key = sidA < sidB ? `${sidA}::${sidB}` : `${sidB}::${sidA}`;
      adj.set(key, code);
    }
  }
  return adj;
}

function countHardConstraintWeight(s: StudentProfile): number {
  let w = 0;
  if (s.preferences.windowPriority === 'hard') w += 3;
  if (s.preferences.minFrontPriority === 'hard') w += 2;
  if (s.preferences.maxFrontPriority === 'hard') w += 2;
  if (s.preferences.orientationPriority === 'hard') w += 2;
  w += s.dislikes.filter((d) => d.priority === 'hard').length * 2;
  w += s.likes.filter((l) => l.priority === 'hard').length * 2;
  w += s.dislikes.length * 0.5 + s.likes.length * 0.3;
  return w;
}

export interface EvaluateSeatingParams {
  assignments: Record<string, string>; // tableId -> studentId
  layoutSnapshot: LayoutSnapshot;
  students: StudentProfile[];
  previousPlans: WeeklySeatingPlan[];
}

/**
 * Evaluates an existing seating plan (used both after generation and live after manual swaps).
 */
export function evaluateSeatingPlan(
  params: EvaluateSeatingParams
): SeatingPlanSummary {
  const { assignments, layoutSnapshot, students, previousPlans } = params;
  const studentTables = layoutSnapshot.tables.filter((t) => t.kind === 'student');
  const tableById = new Map(studentTables.map((t) => [t.id, t]));
  const attrsByTableId = new Map(
    studentTables.map((t) => [t.id, computeTableAttributes(t, layoutSnapshot)])
  );

  const studentById = new Map(students.map((s) => [s.id, s]));
  const studentToTableId = new Map<string, string>();
  for (const [tableId, studentId] of Object.entries(assignments)) {
    if (tableById.has(tableId) && studentById.has(studentId)) {
      studentToTableId.set(studentId, tableId);
    }
  }

  const unseatedStudentIds = students
    .filter((s) => !studentToTableId.has(s.id))
    .map((s) => s.id);

  // Build adjacency between occupied tables
  const hasAnyDirectPairInRoom = (() => {
    for (let i = 0; i < studentTables.length; i++) {
      for (let j = i + 1; j < studentTables.length; j++) {
        if (classifyTableAdjacency(studentTables[i], studentTables[j]) === 'direct') {
          return true;
        }
      }
    }
    return false;
  })();

  const prevPlan = previousPlans[0] ?? null;
  const prevCoords = prevPlan ? extractStudentTableCoords(prevPlan) : null;
  const prevAdj = prevPlan ? getPreviousAdjacencyMatrix(prevPlan) : null;

  const recentAdjs = previousPlans.slice(0, HISTORY_WEEKS).map(getPreviousAdjacencyMatrix);
  const recentCoords = previousPlans
    .slice(0, HISTORY_WEEKS)
    .map(extractStudentTableCoords);

  const hasWindowTiles = layoutSnapshot.wallTiles.some((w) => w.type === 'window');

  let prefEarned = 0;
  let prefPossible = 0;
  let noveltyEarned = 0;
  let noveltyPossible = 0;

  let changedSeatsCount = 0;
  let newPartnersCount = 0;
  const hardViolations: string[] = [];
  const diagnostics: Record<string, StudentSeatingDiagnostic> = {};

  for (const student of students) {
    const tableId = studentToTableId.get(student.id) ?? null;
    const metNotes: string[] = [];
    const unmetNotes: string[] = [];
    let hardMet = true;
    let movedCells: number | null = null;
    let hasNewDirectPartners = true;

    if (!tableId) {
      unmetNotes.push('Unseated (room full)');
      diagnostics[student.id] = {
        studentId: student.id,
        tableId: null,
        hardMet: false,
        metNotes,
        unmetNotes,
        movedCells: null,
        hasNewDirectPartners: false,
      };
      if (countHardConstraintWeight(student) >= 2) {
        hardViolations.push(`${student.name} could not be seated`);
      }
      continue;
    }

    const tbl = tableById.get(tableId)!;
    const attrs = attrsByTableId.get(tableId)!;
    const prefs = student.preferences;

    // 1. Window preference
    if (prefs.windowPriority !== 'off') {
      const wantNear = prefs.windowPreference === 'near';
      const satisfied = wantNear ? attrs.nextToWindow : !attrs.nextToWindow;
      const weight =
        prefs.windowPriority === 'hard'
          ? 3
          : constraintPriorityMult(prefs.windowPriority);
      prefPossible += weight;
      if (satisfied) {
        prefEarned += weight;
        metNotes.push(wantNear ? 'Next to window' : 'Away from window');
      } else if (
        wantNear &&
        attrs.nearestWindowDistance !== null &&
        attrs.nearestWindowDistance <= 2.2 &&
        prefs.windowPriority !== 'hard'
      ) {
        prefEarned += weight * 0.45;
        unmetNotes.push(
          `Not directly at window (${attrs.nearestWindowDistance.toFixed(1)} cells)`
        );
      } else {
        const msg = wantNear
          ? hasWindowTiles
            ? 'Not next to window'
            : 'No windows in room'
          : 'Too close to window';
        unmetNotes.push(msg);
        if (prefs.windowPriority === 'hard') {
          hardMet = false;
          hardViolations.push(`${student.name}: ${msg}`);
        }
      }
    }

    // 2. Min distance from front
    if (
      prefs.minFrontPriority !== 'off' &&
      typeof prefs.minFrontDistance === 'number'
    ) {
      const target = prefs.minFrontDistance;
      const satisfied = attrs.distanceFromFront >= target;
      const weight =
        prefs.minFrontPriority === 'hard'
          ? 3
          : constraintPriorityMult(prefs.minFrontPriority);
      prefPossible += weight;
      if (satisfied) {
        prefEarned += weight;
        metNotes.push(`Row ${attrs.distanceFromFront} (≥ ${target})`);
      } else {
        const msg = `Row ${attrs.distanceFromFront} < min ${target}`;
        unmetNotes.push(msg);
        if (prefs.minFrontPriority === 'hard') {
          hardMet = false;
          hardViolations.push(`${student.name}: ${msg}`);
        }
      }
    }

    // 3. Max distance from front
    if (
      prefs.maxFrontPriority !== 'off' &&
      typeof prefs.maxFrontDistance === 'number'
    ) {
      const target = prefs.maxFrontDistance;
      const satisfied = attrs.distanceFromFront <= target;
      const weight =
        prefs.maxFrontPriority === 'hard'
          ? 3
          : constraintPriorityMult(prefs.maxFrontPriority);
      prefPossible += weight;
      if (satisfied) {
        prefEarned += weight;
        metNotes.push(`Row ${attrs.distanceFromFront} (≤ ${target})`);
      } else {
        const msg = `Row ${attrs.distanceFromFront} > max ${target}`;
        unmetNotes.push(msg);
        if (prefs.maxFrontPriority === 'hard') {
          hardMet = false;
          hardViolations.push(`${student.name}: ${msg}`);
        }
      }
    }

    // 4. Table orientation
    if (prefs.orientationPriority !== 'off') {
      const satisfied = attrs.orientation === prefs.preferredOrientation;
      const weight =
        prefs.orientationPriority === 'hard'
          ? 2.5
          : constraintPriorityMult(prefs.orientationPriority);
      prefPossible += weight;
      if (satisfied) {
        prefEarned += weight;
        metNotes.push(
          prefs.preferredOrientation === 'horizontal'
            ? 'Horizontal desk'
            : 'Vertical desk'
        );
      } else {
        const msg = `Wanted ${prefs.preferredOrientation} desk`;
        unmetNotes.push(msg);
        if (prefs.orientationPriority === 'hard') {
          hardMet = false;
          hardViolations.push(`${student.name}: ${msg}`);
        }
      }
    }

    // 5. History (seat movement & partner variety)
    if (prevCoords) {
      const oldPos = prevCoords.get(student.id);
      if (oldPos) {
        const dist = Math.hypot(tbl.x - oldPos.x, tbl.y - oldPos.y);
        movedCells = Math.round(dist * 10) / 10;
        if (dist > 0.1) {
          changedSeatsCount += 1;
          metNotes.push(`Moved ${movedCells} cell${movedCells === 1 ? '' : 's'}`);
        } else {
          unmetNotes.push('Same seat as last week');
        }
      }
    }

    if (recentCoords.length > 0) {
      noveltyPossible += 1;
      let seatScore = 1;
      for (let k = 0; k < recentCoords.length; k++) {
        const pos = recentCoords[k].get(student.id);
        if (!pos) continue;
        const dist = Math.hypot(tbl.x - pos.x, tbl.y - pos.y);
        const wk = k === 0 ? 0.6 : 0.4 / Math.max(1, recentCoords.length - 1);
        if (dist < 0.1) seatScore -= wk;
        else if (dist <= 1.42) seatScore -= wk * 0.4;
      }
      noveltyEarned += Math.max(0, seatScore);
    }

    // 6. Direct & nearby social neighbors
    const directPeers: StudentProfile[] = [];
    const nearbyPeers: StudentProfile[] = [];
    for (const other of students) {
      if (other.id === student.id) continue;
      const otherTid = studentToTableId.get(other.id);
      if (!otherTid) continue;
      const otherTbl = tableById.get(otherTid)!;
      const kind = classifyTableAdjacency(tbl, otherTbl);
      if (kind === 'direct') directPeers.push(other);
      else if (kind === 'nearby') nearbyPeers.push(other);
    }

    // Partner novelty check
    if (prevAdj && directPeers.length > 0) {
      let repeatedLastWeek = false;
      for (const peer of directPeers) {
        const key =
          student.id < peer.id
            ? `${student.id}::${peer.id}`
            : `${peer.id}::${student.id}`;
        if (prevAdj.get(key) === 2) {
          repeatedLastWeek = true;
          break;
        }
      }
      if (!repeatedLastWeek) {
        hasNewDirectPartners = true;
        newPartnersCount += 1;
        metNotes.push('New desk partner');
      } else {
        hasNewDirectPartners = false;
        unmetNotes.push('Repeated last week partner');
      }
    }

    if (recentAdjs.length > 0) {
      noveltyPossible += 1;
      let partnerScore = 1;
      for (let k = 0; k < recentAdjs.length; k++) {
        const wk = k === 0 ? 0.65 : 0.35 / Math.max(1, recentAdjs.length - 1);
        for (const peer of directPeers) {
          const key =
            student.id < peer.id
              ? `${student.id}::${peer.id}`
              : `${peer.id}::${student.id}`;
          if (recentAdjs[k].get(key) === 2) {
            partnerScore -= wk;
            break;
          }
        }
      }
      noveltyEarned += Math.max(0, partnerScore);
    }

    // Social rule diagnostics (with dislike veto)
    const hardLikePeers = student.likes
      .filter((l) => l.priority === 'hard')
      .map((l) => studentById.get(l.studentId))
      .filter((p): p is StudentProfile => {
        if (!p || !studentToTableId.has(p.id)) return false;
        return resolvePairRelation(student, p).kind === 'like';
      });

    if (hardLikePeers.length > 0 && hasAnyDirectPairInRoom) {
      const satWithHardLike = hardLikePeers.some((p) =>
        directPeers.some((dp) => dp.id === p.id)
      );
      prefPossible += 3;
      if (satWithHardLike) {
        prefEarned += 3;
        metNotes.push('With required partner');
      } else {
        hardMet = false;
        const msg = `Not beside ${hardLikePeers.map((p) => p.name).join(' / ')}`;
        unmetNotes.push(msg);
        hardViolations.push(`${student.name}: ${msg}`);
      }
    }

    for (const rule of student.likes) {
      if (rule.priority === 'hard') continue;
      const other = studentById.get(rule.studentId);
      if (!other || !studentToTableId.has(other.id)) continue;
      if (resolvePairRelation(student, other).kind !== 'like') continue;
      const w = socialPriorityMult(rule.priority);
      prefPossible += w;
      if (directPeers.some((p) => p.id === other.id)) {
        prefEarned += w;
        metNotes.push(`Beside ${other.name}`);
      } else if (nearbyPeers.some((p) => p.id === other.id)) {
        prefEarned += w * 0.45;
      }
    }

    for (const rule of student.dislikes) {
      const other = studentById.get(rule.studentId);
      if (!other || !studentToTableId.has(other.id)) continue;
      const w = rule.priority === 'hard' ? 3 : socialPriorityMult(rule.priority);
      prefPossible += w;
      const isDirect = directPeers.some((p) => p.id === other.id);
      const isNearby = nearbyPeers.some((p) => p.id === other.id);
      if (!isDirect && !isNearby) {
        prefEarned += w;
      } else if (isDirect) {
        const msg = `Direct neighbor with disliked ${other.name}`;
        unmetNotes.push(msg);
        if (rule.priority === 'hard') {
          hardMet = false;
          const pairKey =
            student.id < other.id
              ? `${student.name} & ${other.name}: hard dislike violation`
              : `${other.name} & ${student.name}: hard dislike violation`;
          if (!hardViolations.includes(pairKey)) {
            hardViolations.push(pairKey);
          }
        }
      } else if (isNearby) {
        prefEarned += w * (rule.priority === 'hard' ? 0.55 : 0.4);
      }
    }

    diagnostics[student.id] = {
      studentId: student.id,
      tableId,
      hardMet,
      metNotes,
      unmetNotes,
      movedCells,
      hasNewDirectPartners,
    };
  }

  const preferenceScorePct =
    prefPossible > 0
      ? Math.round(Math.max(0, Math.min(100, (prefEarned / prefPossible) * 100)))
      : 100;
  const noveltyScorePct =
    noveltyPossible > 0
      ? Math.round(
          Math.max(0, Math.min(100, (noveltyEarned / noveltyPossible) * 100))
        )
      : 100;

  return {
    preferenceScorePct,
    noveltyScorePct,
    hardViolationCount: hardViolations.length,
    hardViolations,
    changedSeatsCount,
    newPartnersCount,
    unseatedStudentIds,
    diagnostics,
  };
}

export interface GenerateSeatingPlanParams {
  schoolClass: SchoolClass;
  classroom: Classroom;
  students: StudentProfile[];
  weekStartDate: string; // ISO Monday YYYY-MM-DD
  varietyWeight: number; // 0..100
  previousPlans: WeeklySeatingPlan[];
  existingPlanId?: string;
  existingCreatedAt?: string;
  seed?: number;
}

/**
 * Generates an optimal weekly seating plan using multi-start Constrained Initialization
 * + Simulated Annealing + 2-Opt Swap local search over the 1x1 table graph.
 */
export function generateWeeklySeatingPlan(
  params: GenerateSeatingPlanParams
): WeeklySeatingPlan {
  const {
    schoolClass,
    classroom,
    weekStartDate,
    previousPlans,
    existingPlanId,
    existingCreatedAt,
  } = params;
  const varietyWeight = Math.min(100, Math.max(0, Math.round(params.varietyWeight)));
  const prefScale = 0.2 + 1.6 * ((100 - varietyWeight) / 100);
  const varietyScale = 0.15 + 1.85 * (varietyWeight / 100);

  const layoutSnapshot = createLayoutSnapshot(classroom);
  const studentTables = layoutSnapshot.tables.filter((t) => t.kind === 'student');
  const teacherTable = layoutSnapshot.tables.find((t) => t.kind === 'teacher') ?? null;

  const enrolledIds = new Set(schoolClass.studentIds);
  const students = params.students.filter((s) => enrolledIds.has(s.id));

  const now = new Date().toISOString();
  const N = students.length;
  const M = studentTables.length;

  if (N === 0 || M === 0) {
    const emptyAssignments: Record<string, string> = {};
    const summary = evaluateSeatingPlan({
      assignments: emptyAssignments,
      layoutSnapshot,
      students,
      previousPlans,
    });
    return {
      id: existingPlanId ?? createId('seatplan'),
      classId: schoolClass.id,
      weekStartDate,
      varietyWeight,
      assignments: emptyAssignments,
      teacherId: schoolClass.teacherId,
      teacherTableId: teacherTable?.id ?? null,
      layoutSnapshot,
      summary,
      createdAt: existingCreatedAt ?? now,
      updatedAt: now,
    };
  }

  const slotCount = Math.max(N, M); // slots 0..M-1 are real tables, M..slotCount-1 are unseated
  const attrs = studentTables.map((t) => computeTableAttributes(t, layoutSnapshot));

  // Adjacency matrix between real tables
  const tableAdj: AdjacencyCode[][] = Array.from({ length: M }, () =>
    new Array<AdjacencyCode>(M).fill(0)
  );
  const neighborsOfTable: Array<Array<{ t: number; code: 1 | 2 }>> = Array.from(
    { length: M },
    () => []
  );
  let hasAnyDirectPair = false;
  for (let i = 0; i < M; i++) {
    for (let j = i + 1; j < M; j++) {
      const kind = classifyTableAdjacency(studentTables[i], studentTables[j]);
      if (kind !== 'none') {
        const code: 1 | 2 = kind === 'direct' ? 2 : 1;
        tableAdj[i][j] = code;
        tableAdj[j][i] = code;
        neighborsOfTable[i].push({ t: j, code });
        neighborsOfTable[j].push({ t: i, code });
        if (code === 2) hasAnyDirectPair = true;
      }
    }
  }

  // History data for up to K previous weeks
  const recentPlans = previousPlans.slice(0, HISTORY_WEEKS);
  const recentWeights = recentPlans.map((_, idx) => Math.pow(0.5, idx));
  const recentCoords = recentPlans.map(extractStudentTableCoords);
  const recentAdjs = recentPlans.map(getPreviousAdjacencyMatrix);

  // Unary score matrix: unary[studentIdx][slotIdx]
  const unary: number[][] = Array.from({ length: N }, () =>
    new Array<number>(slotCount).fill(0)
  );

  for (let sIdx = 0; sIdx < N; sIdx++) {
    const student = students[sIdx];
    const prefs = student.preferences;
    const hardWeight = countHardConstraintWeight(student);

    for (let tIdx = 0; tIdx < M; tIdx++) {
      const tbl = studentTables[tIdx];
      const attr = attrs[tIdx];
      let score = 0;

      // Window preference
      if (prefs.windowPriority !== 'off') {
        const wantNear = prefs.windowPreference === 'near';
        const met = wantNear ? attr.nextToWindow : !attr.nextToWindow;
        if (prefs.windowPriority === 'hard') {
          if (!met) {
            const distPenalty = wantNear
              ? attr.nearestWindowDistance !== null
                ? attr.nearestWindowDistance
                : 10
              : 1;
            score -= HARD_PENALTY + HARD_DIST_SLOPE * distPenalty;
          }
        } else {
          const mult = constraintPriorityMult(prefs.windowPriority) * prefScale;
          if (met) {
            score += 42 * mult;
          } else if (
            wantNear &&
            attr.nearestWindowDistance !== null &&
            attr.nearestWindowDistance <= 2.2
          ) {
            score += 14 * mult;
          } else {
            score -= 22 * mult;
          }
        }
      }

      // Min distance from front
      if (
        prefs.minFrontPriority !== 'off' &&
        typeof prefs.minFrontDistance === 'number'
      ) {
        const deficit = prefs.minFrontDistance - attr.distanceFromFront;
        if (prefs.minFrontPriority === 'hard') {
          if (deficit > 0) {
            score -= HARD_PENALTY + HARD_DIST_SLOPE * deficit;
          }
        } else {
          const mult = constraintPriorityMult(prefs.minFrontPriority) * prefScale;
          score += deficit <= 0 ? 32 * mult : -20 * mult * Math.min(deficit, 4);
        }
      }

      // Max distance from front
      if (
        prefs.maxFrontPriority !== 'off' &&
        typeof prefs.maxFrontDistance === 'number'
      ) {
        const excess = attr.distanceFromFront - prefs.maxFrontDistance;
        if (prefs.maxFrontPriority === 'hard') {
          if (excess > 0) {
            score -= HARD_PENALTY + HARD_DIST_SLOPE * excess;
          }
        } else {
          const mult = constraintPriorityMult(prefs.maxFrontPriority) * prefScale;
          score += excess <= 0 ? 32 * mult : -20 * mult * Math.min(excess, 4);
        }
      }

      // Orientation preference
      if (prefs.orientationPriority !== 'off') {
        const met = attr.orientation === prefs.preferredOrientation;
        if (prefs.orientationPriority === 'hard') {
          if (!met) score -= HARD_PENALTY;
        } else {
          const mult = constraintPriorityMult(prefs.orientationPriority) * prefScale;
          score += met ? 26 * mult : -16 * mult;
        }
      }

      // Mild tie-breaker preferring front rows over far empty corners
      score -= attr.distanceFromFront * 0.25;

      // Multi-week spatial novelty
      for (let k = 0; k < recentCoords.length; k++) {
        const old = recentCoords[k].get(student.id);
        if (!old) continue;
        const wk = recentWeights[k] * varietyScale;
        const dist = Math.hypot(tbl.x - old.x, tbl.y - old.y);
        if (dist < 0.1) {
          score -= 65 * wk;
        } else if (dist <= 1.42) {
          score -= 20 * wk;
        } else {
          score += 6 * Math.min(5, dist) * wk;
        }
      }

      unary[sIdx][tIdx] = score;
    }

    // Overflow unseated slots (if N > M)
    for (let u = M; u < slotCount; u++) {
      unary[sIdx][u] = -5000 - hardWeight * 50_000;
    }
  }

  // Pairwise score matrix: pairScore[s1][s2][adjCode] (only non-zero for real tables)
  const pairScore: Array<Array<[number, number, number]>> = Array.from(
    { length: N },
    () =>
      Array.from({ length: N }, () => [0, 0, 0] as [number, number, number])
  );

  // Track hard-like requirements (vetoed dislikes excluded)
  const hardLikeTargets: number[][] = Array.from({ length: N }, () => []);

  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      const sA = students[i];
      const sB = students[j];
      const rel = resolvePairRelation(sA, sB);

      let nearby = 0;
      let direct = 0;

      if (rel.kind === 'dislike' && rel.dislikePriority) {
        if (rel.dislikePriority === 'hard') {
          direct -= HARD_PENALTY;
          nearby -= 35 * prefScale;
        } else {
          const mult = socialPriorityMult(rel.dislikePriority) * prefScale;
          direct -= 55 * mult;
          nearby -= 22 * mult;
        }
      } else if (rel.kind === 'like') {
        for (const prio of rel.likePriorities) {
          const mult = socialPriorityMult(prio) * prefScale;
          direct += 28 * mult;
          nearby += 10 * mult;
        }
        if (sA.likes.some((l) => l.studentId === sB.id && l.priority === 'hard')) {
          hardLikeTargets[i].push(j);
        }
        if (sB.likes.some((l) => l.studentId === sA.id && l.priority === 'hard')) {
          hardLikeTargets[j].push(i);
        }
      }

      // Multi-week partner rotation penalty
      const key = sA.id < sB.id ? `${sA.id}::${sB.id}` : `${sB.id}::${sA.id}`;
      for (let k = 0; k < recentAdjs.length; k++) {
        const oldAdj = recentAdjs[k].get(key) ?? 0;
        if (oldAdj === 0) continue;
        const wk = recentWeights[k] * varietyScale;
        if (oldAdj === 2) {
          direct -= 75 * wk;
          nearby -= 20 * wk;
        } else if (oldAdj === 1) {
          direct -= 18 * wk;
          nearby -= 10 * wk;
        }
      }

      pairScore[i][j] = [0, nearby, direct];
      pairScore[j][i] = [0, nearby, direct];
    }
  }

  // Pinning map
  const studentIndexById = new Map(students.map((s, idx) => [s.id, idx]));
  const tableIndexById = new Map(studentTables.map((t, idx) => [t.id, idx]));
  const pinnedSlotToStudent = new Map<number, number>();
  const pinnedStudentToSlot = new Map<number, number>();

  for (const [studentId, tableId] of Object.entries(schoolClass.pinnedTables ?? {})) {
    const sIdx = studentIndexById.get(studentId);
    const tIdx = tableIndexById.get(tableId);
    if (
      sIdx !== undefined &&
      tIdx !== undefined &&
      !pinnedSlotToStudent.has(tIdx) &&
      !pinnedStudentToSlot.has(sIdx)
    ) {
      pinnedSlotToStudent.set(tIdx, sIdx);
      pinnedStudentToSlot.set(sIdx, tIdx);
    }
  }

  const freeSlots: number[] = [];
  for (let slot = 0; slot < slotCount; slot++) {
    if (!pinnedSlotToStudent.has(slot)) freeSlots.push(slot);
  }

  const evaluateTotal = (slotOfStudent: number[], studentOfSlot: number[]): number => {
    let total = 0;
    for (let s = 0; s < N; s++) {
      const slot = slotOfStudent[s];
      total += unary[s][slot];
      if (slot < M) {
        const nbrs = neighborsOfTable[slot];
        for (let n = 0; n < nbrs.length; n++) {
          const { t, code } = nbrs[n];
          const other = studentOfSlot[t];
          if (other > s) {
            total += pairScore[s][other][code];
          }
        }
      }
    }
    if (hasAnyDirectPair) {
      for (let s = 0; s < N; s++) {
        const targets = hardLikeTargets[s];
        if (targets.length === 0) continue;
        const slot = slotOfStudent[s];
        if (slot >= M) {
          total -= HARD_PENALTY;
          continue;
        }
        let sat = false;
        for (let k = 0; k < targets.length; k++) {
          const targetSlot = slotOfStudent[targets[k]];
          if (targetSlot < M && tableAdj[slot][targetSlot] === 2) {
            sat = true;
            break;
          }
        }
        if (!sat) total -= HARD_PENALTY;
      }
    }
    return total;
  };

  const baseSeed = hashSeed(
    `${schoolClass.id}:${weekStartDate}:${varietyWeight}:${params.seed ?? 0}`
  );
  const RESTARTS = freeSlots.length <= 1 ? 1 : 8;
  const SA_STEPS = Math.min(3000, Math.max(800, slotCount * 90));

  let bestScore = -Infinity;
  let bestStudentOfSlot: number[] = new Array<number>(slotCount).fill(-1);

  for (let r = 0; r < RESTARTS; r++) {
    const rand = createPrng(baseSeed + r * 9973);

    const studentOfSlot = new Array<number>(slotCount).fill(-1);
    const slotOfStudent = new Array<number>(N).fill(-1);

    for (const [slot, sIdx] of pinnedSlotToStudent.entries()) {
      studentOfSlot[slot] = sIdx;
      slotOfStudent[sIdx] = slot;
    }

    // Order unpinned students: most constrained first with mild jitter
    const unpinnedStudents = [];
    for (let s = 0; s < N; s++) {
      if (!pinnedStudentToSlot.has(s)) {
        unpinnedStudents.push({
          s,
          priority: countHardConstraintWeight(students[s]) + rand() * 1.5,
        });
      }
    }
    unpinnedStudents.sort((a, b) => b.priority - a.priority);

    const availableSlots = new Set(freeSlots);

    // Greedy randomized placement
    for (const { s } of unpinnedStudents) {
      let chosenSlot = -1;
      let chosenVal = -Infinity;
      const candidates = Array.from(availableSlots);

      for (const slot of candidates) {
        let val = unary[s][slot] + (rand() - 0.5) * 18;
        if (slot < M) {
          for (const { t, code } of neighborsOfTable[slot]) {
            const other = studentOfSlot[t];
            if (other !== -1) {
              val += pairScore[s][other][code];
            }
          }
        }
        if (val > chosenVal) {
          chosenVal = val;
          chosenSlot = slot;
        }
      }

      if (chosenSlot === -1) chosenSlot = candidates[0];
      availableSlots.delete(chosenSlot);
      studentOfSlot[chosenSlot] = s;
      slotOfStudent[s] = chosenSlot;
    }

    let currentScore = evaluateTotal(slotOfStudent, studentOfSlot);

    const applySwap = (slotA: number, slotB: number) => {
      const sA = studentOfSlot[slotA];
      const sB = studentOfSlot[slotB];
      studentOfSlot[slotA] = sB;
      studentOfSlot[slotB] = sA;
      if (sA !== -1) slotOfStudent[sA] = slotB;
      if (sB !== -1) slotOfStudent[sB] = slotA;
    };

    // Simulated annealing swaps
    if (freeSlots.length >= 2) {
      for (let step = 0; step < SA_STEPS; step++) {
        const idxA = Math.floor(rand() * freeSlots.length);
        let idxB = Math.floor(rand() * (freeSlots.length - 1));
        if (idxB >= idxA) idxB += 1;
        const slotA = freeSlots[idxA];
        const slotB = freeSlots[idxB];
        if (studentOfSlot[slotA] === -1 && studentOfSlot[slotB] === -1) continue;

        applySwap(slotA, slotB);
        const nextScore = evaluateTotal(slotOfStudent, studentOfSlot);
        const delta = nextScore - currentScore;

        const progress = step / SA_STEPS;
        const temp = 260 * Math.pow(0.015, progress);
        if (delta >= 0 || rand() < Math.exp(Math.max(-40, delta / temp))) {
          currentScore = nextScore;
        } else {
          applySwap(slotA, slotB);
        }
      }

      // Deterministic 2-Opt hill-climbing polish
      let improved = true;
      let passes = 0;
      while (improved && passes < 6) {
        improved = false;
        passes += 1;
        for (let i = 0; i < freeSlots.length; i++) {
          const slotA = freeSlots[i];
          for (let j = i + 1; j < freeSlots.length; j++) {
            const slotB = freeSlots[j];
            if (studentOfSlot[slotA] === -1 && studentOfSlot[slotB] === -1) continue;
            applySwap(slotA, slotB);
            const nextScore = evaluateTotal(slotOfStudent, studentOfSlot);
            if (nextScore > currentScore + 1e-6) {
              currentScore = nextScore;
              improved = true;
            } else {
              applySwap(slotA, slotB);
            }
          }
        }
      }
    }

    if (currentScore > bestScore) {
      bestScore = currentScore;
      bestStudentOfSlot = [...studentOfSlot];
    }
  }

  const assignments: Record<string, string> = {};
  for (let tIdx = 0; tIdx < M; tIdx++) {
    const sIdx = bestStudentOfSlot[tIdx];
    if (sIdx !== -1) {
      assignments[studentTables[tIdx].id] = students[sIdx].id;
    }
  }

  const summary = evaluateSeatingPlan({
    assignments,
    layoutSnapshot,
    students,
    previousPlans,
  });

  return {
    id: existingPlanId ?? createId('seatplan'),
    classId: schoolClass.id,
    weekStartDate,
    varietyWeight,
    assignments,
    teacherId: schoolClass.teacherId,
    teacherTableId: teacherTable?.id ?? null,
    layoutSnapshot,
    summary,
    createdAt: existingCreatedAt ?? now,
    updatedAt: now,
  };
}
