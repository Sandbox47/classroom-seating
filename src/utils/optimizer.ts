import type { DayOfWeek, ModuleItem, Schedule } from '../types/schedule';
import { type ConflictEvaluator, eventsOverlap } from './overlap';

export type OptimizerGoal = 'most-modules' | 'most-credits';
export type OptimizerScope = 'all' | 'active-only';

export interface OptimizerOptions {
  goal: OptimizerGoal;
  scope: OptimizerScope;
  pinnedModuleIds: string[];
  respectStandaloneEvents: boolean;
  maxAlternatives?: number;
  evaluateConflict?: ConflictEvaluator;
}

export interface ModuleConflictDetail {
  otherModuleId: string | null;
  otherName: string;
  day: DayOfWeek;
  startMinutes: number;
  endMinutes: number;
}

export interface OptimizerSolution {
  includedModuleIds: string[];
  excludedModuleIds: string[];
  moduleCount: number;
  totalCredits: number;
  examSameDayCollisions: number;
  keptCurrentlyVisible: number;
}

export interface OptimizerResult {
  solutions: OptimizerSolution[];
  pinnedConflictWarning: string | null;
  selfConflictingModuleIds: string[];
  standaloneConflictingModuleIds: string[];
  conflictReasonsByModule: Record<string, ModuleConflictDetail[]>;
}

const MAX_BRANCH_NODES = 200_000;

function countSameDayExamCollisions(modules: ModuleItem[]): number {
  const counts = new Map<string, number>();
  for (const mod of modules) {
    for (const ex of mod.exams ?? []) {
      if (!ex.date) continue;
      counts.set(ex.date, (counts.get(ex.date) ?? 0) + 1);
    }
  }
  let collisions = 0;
  for (const c of counts.values()) {
    if (c > 1) collisions += c - 1;
  }
  return collisions;
}

/**
 * Exact Branch-and-Bound Maximum Independent Set optimizer that picks the largest
 * possible set of non-overlapping modules (by module count or total credits).
 */
export function optimizeSchedule(
  schedule: Schedule,
  options: OptimizerOptions
): OptimizerResult {
  const maxAlternatives = options.maxAlternatives ?? 5;
  const candidateModules =
    options.scope === 'active-only'
      ? schedule.modules.filter((m) => m.visible)
      : [...schedule.modules];

  const candidateIds = new Set(candidateModules.map((m) => m.id));
  const moduleById = new Map(candidateModules.map((m) => [m.id, m]));

  // Group events by module and collect standalone events
  const eventsByModule = new Map<string, typeof schedule.events>();
  for (const m of candidateModules) {
    eventsByModule.set(m.id, []);
  }
  const standaloneEvents: typeof schedule.events = [];

  for (const evt of schedule.events) {
    if (evt.moduleId === null) {
      standaloneEvents.push(evt);
    } else if (candidateIds.has(evt.moduleId)) {
      eventsByModule.get(evt.moduleId)!.push(evt);
    }
  }

  // Detect internal self-overlaps and standalone-event overlaps
  const selfConflictingSet = new Set<string>();
  const standaloneConflictingSet = new Set<string>();
  const conflictReasonsByModule: Record<string, ModuleConflictDetail[]> = {};

  for (const m of candidateModules) {
    conflictReasonsByModule[m.id] = [];
    const evts = eventsByModule.get(m.id) ?? [];

    for (let i = 0; i < evts.length; i++) {
      for (let j = i + 1; j < evts.length; j++) {
        if (eventsOverlap(evts[i], evts[j])) {
          selfConflictingSet.add(m.id);
          conflictReasonsByModule[m.id].push({
            otherModuleId: null,
            otherName: 'Self-overlap within module',
            day: evts[i].day,
            startMinutes: Math.max(evts[i].startMinutes, evts[j].startMinutes),
            endMinutes: Math.min(evts[i].endMinutes, evts[j].endMinutes),
          });
        }
      }

      if (options.respectStandaloneEvents) {
        for (const se of standaloneEvents) {
          if (eventsOverlap(evts[i], se)) {
            standaloneConflictingSet.add(m.id);
            conflictReasonsByModule[m.id].push({
              otherModuleId: null,
              otherName: se.title || 'Standalone Event',
              day: evts[i].day,
              startMinutes: Math.max(evts[i].startMinutes, se.startMinutes),
              endMinutes: Math.min(evts[i].endMinutes, se.endMinutes),
            });
          }
        }
      }
    }
  }

  // Build symmetric module conflict graph
  const adjacency = new Map<string, Set<string>>();
  for (const m of candidateModules) {
    adjacency.set(m.id, new Set());
  }

  for (let i = 0; i < candidateModules.length; i++) {
    for (let j = i + 1; j < candidateModules.length; j++) {
      const mA = candidateModules[i];
      const mB = candidateModules[j];
      const evtsA = eventsByModule.get(mA.id) ?? [];
      const evtsB = eventsByModule.get(mB.id) ?? [];

      let firstCollision: {
        day: DayOfWeek;
        startMinutes: number;
        endMinutes: number;
      } | null = null;

      for (const a of evtsA) {
        for (const b of evtsB) {
          if (
            eventsOverlap(a, b) &&
            (!options.evaluateConflict ||
              options.evaluateConflict(a, b).conflicting)
          ) {
            firstCollision = {
              day: a.day,
              startMinutes: Math.max(a.startMinutes, b.startMinutes),
              endMinutes: Math.min(a.endMinutes, b.endMinutes),
            };
            break;
          }
        }
        if (firstCollision) break;
      }

      if (firstCollision) {
        adjacency.get(mA.id)!.add(mB.id);
        adjacency.get(mB.id)!.add(mA.id);
        conflictReasonsByModule[mA.id].push({
          otherModuleId: mB.id,
          otherName: mB.name,
          ...firstCollision,
        });
        conflictReasonsByModule[mB.id].push({
          otherModuleId: mA.id,
          otherName: mA.name,
          ...firstCollision,
        });
      }
    }
  }

  // Process pinned modules
  const validPinned = options.pinnedModuleIds.filter((id) => candidateIds.has(id));
  const pinnedIncluded: string[] = [];
  const pinnedBlocked = new Set<string>();
  let pinnedConflictWarning: string | null = null;

  for (const pinId of validPinned) {
    if (pinnedBlocked.has(pinId)) {
      const conflictingPin = pinnedIncluded.find((p) =>
        adjacency.get(pinId)?.has(p)
      );
      const pinMod = moduleById.get(pinId);
      const otherMod = conflictingPin ? moduleById.get(conflictingPin) : undefined;
      if (!pinnedConflictWarning && pinMod && otherMod) {
        pinnedConflictWarning = `Pinned modules "${otherMod.name}" and "${pinMod.name}" overlap with each other; "${pinMod.name}" could not be included.`;
      }
      continue;
    }
    pinnedIncluded.push(pinId);
    for (const neighbor of adjacency.get(pinId) ?? []) {
      pinnedBlocked.add(neighbor);
    }
  }

  const pinnedSet = new Set(pinnedIncluded);

  // Remaining eligible modules for exact MIS search
  const eligibleModules = candidateModules.filter((m) => {
    if (pinnedSet.has(m.id)) return false;
    if (pinnedBlocked.has(m.id)) return false;
    if (selfConflictingSet.has(m.id)) return false;
    if (options.respectStandaloneEvents && standaloneConflictingSet.has(m.id)) {
      return false;
    }
    return true;
  });

  // Order eligible modules to find high-scoring branches quickly
  eligibleModules.sort((a, b) => {
    const degA = adjacency.get(a.id)?.size ?? 0;
    const degB = adjacency.get(b.id)?.size ?? 0;
    if (options.goal === 'most-credits') {
      const cDiff = (b.credits ?? 0) - (a.credits ?? 0);
      if (cDiff !== 0) return cDiff;
    }
    if (degA !== degB) return degA - degB;
    return (b.credits ?? 0) - (a.credits ?? 0);
  });

  const n = eligibleModules.length;
  const conflictMask: bigint[] = new Array(n).fill(0n);
  const indexById = new Map(eligibleModules.map((m, idx) => [m.id, idx]));

  for (let i = 0; i < n; i++) {
    let mask = 0n;
    for (const neighborId of adjacency.get(eligibleModules[i].id) ?? []) {
      const j = indexById.get(neighborId);
      if (j !== undefined) {
        mask |= 1n << BigInt(j);
      }
    }
    conflictMask[i] = mask;
  }

  const primaryWeight = (m: ModuleItem): number =>
    options.goal === 'most-credits' ? m.credits ?? 0 : 1;
  const secondaryWeight = (m: ModuleItem): number =>
    options.goal === 'most-credits' ? 1 : m.credits ?? 0;

  // Suffix upper bounds on remaining primary weight
  const suffixPrimary = new Array<number>(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    suffixPrimary[i] = suffixPrimary[i + 1] + primaryWeight(eligibleModules[i]);
  }

  let bestPrimary = -1;
  let bestSecondary = -1;
  let bestSets: number[][] = [];
  let nodesVisited = 0;

  const currentChosen: number[] = [];

  function search(
    idx: number,
    blockedMask: bigint,
    curPrimary: number,
    curSecondary: number
  ) {
    if (nodesVisited >= MAX_BRANCH_NODES) return;
    nodesVisited += 1;

    if (curPrimary + suffixPrimary[idx] < bestPrimary) {
      return;
    }

    if (idx === n) {
      if (
        curPrimary > bestPrimary ||
        (curPrimary === bestPrimary && curSecondary > bestSecondary)
      ) {
        bestPrimary = curPrimary;
        bestSecondary = curSecondary;
        bestSets = [[...currentChosen]];
      } else if (
        curPrimary === bestPrimary &&
        curSecondary === bestSecondary &&
        bestSets.length < maxAlternatives * 4
      ) {
        bestSets.push([...currentChosen]);
      }
      return;
    }

    const bit = 1n << BigInt(idx);
    const mod = eligibleModules[idx];
    const pW = primaryWeight(mod);
    const sW = secondaryWeight(mod);

    // Branch 1: include idx if not blocked by earlier chosen modules
    if ((blockedMask & bit) === 0n) {
      currentChosen.push(idx);
      search(
        idx + 1,
        blockedMask | conflictMask[idx],
        curPrimary + pW,
        curSecondary + sW
      );
      currentChosen.pop();
    }

    // Branch 2: exclude idx (skip if zero-conflict module with positive primary weight)
    const hasRemainingConflict = (conflictMask[idx] & ~((1n << BigInt(idx + 1)) - 1n)) !== 0n;
    if (pW === 0 || hasRemainingConflict || (blockedMask & bit) !== 0n) {
      search(idx + 1, blockedMask, curPrimary, curSecondary);
    }
  }

  search(0, 0n, 0, 0);

  if (bestSets.length === 0) {
    bestSets = [[]];
  }

  // Convert to OptimizerSolution objects and rank tied optima cleanly
  const seenKeys = new Set<string>();
  const solutions: OptimizerSolution[] = [];

  for (const chosenIndices of bestSets) {
    const includedIds = [
      ...pinnedIncluded,
      ...chosenIndices.map((idx) => eligibleModules[idx].id),
    ];
    const includedSet = new Set(includedIds);
    const canonicalKey = [...includedIds].sort().join(',');
    if (seenKeys.has(canonicalKey)) continue;
    seenKeys.add(canonicalKey);

    const includedMods = candidateModules.filter((m) => includedSet.has(m.id));
    const excludedIds = candidateModules
      .filter((m) => !includedSet.has(m.id))
      .map((m) => m.id);

    const totalCredits = includedMods.reduce(
      (sum, m) => sum + (m.credits ?? 0),
      0
    );
    const keptCurrentlyVisible = includedMods.filter((m) => m.visible).length;
    const examSameDayCollisions = countSameDayExamCollisions(includedMods);

    solutions.push({
      includedModuleIds: includedMods.map((m) => m.id),
      excludedModuleIds: excludedIds,
      moduleCount: includedMods.length,
      totalCredits,
      examSameDayCollisions,
      keptCurrentlyVisible,
    });
  }

  solutions.sort((a, b) => {
    if (a.examSameDayCollisions !== b.examSameDayCollisions) {
      return a.examSameDayCollisions - b.examSameDayCollisions;
    }
    if (a.keptCurrentlyVisible !== b.keptCurrentlyVisible) {
      return b.keptCurrentlyVisible - a.keptCurrentlyVisible;
    }
    return b.totalCredits - a.totalCredits;
  });

  return {
    solutions: solutions.slice(0, maxAlternatives),
    pinnedConflictWarning,
    selfConflictingModuleIds: Array.from(selfConflictingSet),
    standaloneConflictingModuleIds: Array.from(standaloneConflictingSet),
    conflictReasonsByModule,
  };
}
