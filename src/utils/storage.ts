import { normalizeSettings } from '../constants/settings';
import type {
  Classroom,
  ClassroomPlannerState,
  ClassroomScheduleBundle,
  SchoolClass,
  StudentProfile,
  TeacherProfile,
  WeeklySeatingPlan,
} from '../types/classroom';
import { createDefaultStudentPreferences } from '../types/classroom';
import type { AppSettings, Schedule } from '../types/schedule';
import { createId } from './id';

export const STORAGE_KEY = 'schedulus_state_v1';
export const FILE_SYNCED_KEY = 'schedulus_file_synced_v1';
export const THEME_STORAGE_KEY = 'schedulus_theme_v1';
export const PORTABLE_FILE_VERSION = 1;

export const EMPTY_CLASSROOM_PLANNER: ClassroomPlannerState = {
  teachers: [],
  students: [],
  classrooms: [],
  classes: [],
  seatingPlans: [],
};

export interface PersistedAppState {
  schedules: Schedule[];
  activeScheduleId: string;
  settings?: AppSettings;
  classroomPlanner?: ClassroomPlannerState;
}

export interface PortableDataFile {
  version: 1;
  exportedAt: string;
  activeScheduleId: string;
  schedules: Schedule[];
  settings?: AppSettings;
  classroomPlanner?: ClassroomPlannerState;
}

export interface PortableFetchResult {
  connected: boolean;
  exists: boolean;
  filePath: string | null;
  data: PersistedAppState | null;
}

function isValidSchedule(value: unknown): value is Schedule {
  if (!value || typeof value !== 'object') return false;
  const s = value as Partial<Schedule>;
  return (
    typeof s.id === 'string' &&
    typeof s.name === 'string' &&
    Array.isArray(s.activeDays) &&
    Array.isArray(s.timeSlots) &&
    Array.isArray(s.modules) &&
    Array.isArray(s.events)
  );
}

export function normalizeSchedule(schedule: Schedule): Schedule {
  return {
    ...schedule,
    modules: schedule.modules.map((m) => ({
      ...m,
      description: typeof m.description === 'string' ? m.description : undefined,
      exams: Array.isArray(m.exams) ? m.exams : [],
      classId: typeof m.classId === 'string' ? m.classId : undefined,
    })),
  };
}

export function normalizeClassroomPlanner(
  raw?: Partial<ClassroomPlannerState> | null
): ClassroomPlannerState {
  if (!raw || typeof raw !== 'object') {
    return {
      teachers: [],
      students: [],
      classrooms: [],
      classes: [],
      seatingPlans: [],
    };
  }

  const teachers: TeacherProfile[] = Array.isArray(raw.teachers)
    ? raw.teachers.filter(
        (t): t is TeacherProfile =>
          Boolean(t) && typeof t.id === 'string' && typeof t.name === 'string'
      )
    : [];

  const students: StudentProfile[] = Array.isArray(raw.students)
    ? raw.students
        .filter(
          (s): s is StudentProfile =>
            Boolean(s) && typeof s.id === 'string' && typeof s.name === 'string'
        )
        .map((s) => ({
          ...s,
          preferences: {
            ...createDefaultStudentPreferences(),
            ...(s.preferences ?? {}),
          },
          likes: Array.isArray(s.likes) ? s.likes : [],
          dislikes: Array.isArray(s.dislikes) ? s.dislikes : [],
        }))
    : [];

  const classrooms: Classroom[] = Array.isArray(raw.classrooms)
    ? raw.classrooms
        .filter(
          (c): c is Classroom =>
            Boolean(c) &&
            typeof c.id === 'string' &&
            typeof c.name === 'string' &&
            typeof c.nx === 'number' &&
            typeof c.ny === 'number'
        )
        .map((c) => ({
          ...c,
          frontWall: c.frontWall ?? 'top',
          wallTiles: Array.isArray(c.wallTiles) ? c.wallTiles : [],
          tables: Array.isArray(c.tables) ? c.tables : [],
        }))
    : [];

  const classes: SchoolClass[] = Array.isArray(raw.classes)
    ? raw.classes
        .filter(
          (cls): cls is SchoolClass =>
            Boolean(cls) &&
            typeof cls.id === 'string' &&
            typeof cls.scheduleId === 'string' &&
            typeof cls.moduleId === 'string' &&
            typeof cls.name === 'string'
        )
        .map((cls) => ({
          ...cls,
          shortCode: typeof cls.shortCode === 'string' ? cls.shortCode : '',
          teacherId: typeof cls.teacherId === 'string' ? cls.teacherId : null,
          classroomId:
            typeof cls.classroomId === 'string' ? cls.classroomId : null,
          studentIds: Array.isArray(cls.studentIds) ? cls.studentIds : [],
          pinnedTables:
            cls.pinnedTables && typeof cls.pinnedTables === 'object'
              ? cls.pinnedTables
              : {},
        }))
    : [];

  const seatingPlans: WeeklySeatingPlan[] = Array.isArray(raw.seatingPlans)
    ? raw.seatingPlans.filter(
        (p): p is WeeklySeatingPlan =>
          Boolean(p) &&
          typeof p.id === 'string' &&
          typeof p.classId === 'string' &&
          typeof p.weekStartDate === 'string' &&
          Boolean(p.layoutSnapshot) &&
          Boolean(p.assignments)
      )
    : [];

  return { teachers, students, classrooms, classes, seatingPlans };
}

function mergeById<T extends { id: string }>(
  primary: T[],
  secondary: T[],
  getTimestamp?: (item: T) => number
): T[] {
  const byId = new Map<string, T>();
  for (const item of secondary) {
    byId.set(item.id, item);
  }
  for (const item of primary) {
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
    } else if (!getTimestamp || getTimestamp(item) >= getTimestamp(existing)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values());
}

export function mergeClassroomPlanners(
  primary?: ClassroomPlannerState | null,
  secondary?: ClassroomPlannerState | null
): ClassroomPlannerState {
  const p = normalizeClassroomPlanner(primary);
  const s = normalizeClassroomPlanner(secondary);
  return {
    teachers: mergeById(p.teachers, s.teachers),
    students: mergeById(p.students, s.students),
    classrooms: mergeById(p.classrooms, s.classrooms),
    classes: mergeById(p.classes, s.classes),
    seatingPlans: mergeById(
      p.seatingPlans,
      s.seatingPlans,
      (plan) => Date.parse(plan.updatedAt || '') || 0
    ),
  };
}

function readLegacyTheme(): string | null {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function loadAppState(): PersistedAppState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedAppState>;
    if (!parsed || !Array.isArray(parsed.schedules)) return null;
    const validSchedules = parsed.schedules
      .filter(isValidSchedule)
      .map(normalizeSchedule);
    if (validSchedules.length === 0) return null;

    const hasActive = validSchedules.some((s) => s.id === parsed.activeScheduleId);
    return {
      schedules: validSchedules,
      activeScheduleId: hasActive
        ? (parsed.activeScheduleId as string)
        : validSchedules[0].id,
      settings: normalizeSettings(parsed.settings, readLegacyTheme()),
      classroomPlanner: normalizeClassroomPlanner(parsed.classroomPlanner),
    };
  } catch {
    return null;
  }
}

export function saveAppState(state: PersistedAppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota or storage restriction errors silently
  }
}

/**
 * Non-destructively merges two PersistedAppState objects by schedule id
 * and union-merges classroomPlanner entities by id.
 */
export function mergePersistedStates(
  primary: PersistedAppState,
  secondary: PersistedAppState
): PersistedAppState {
  const byId = new Map<string, Schedule>();

  for (const s of secondary.schedules) {
    if (isValidSchedule(s)) {
      byId.set(s.id, normalizeSchedule(s));
    }
  }

  for (const s of primary.schedules) {
    if (!isValidSchedule(s)) continue;
    const normalized = normalizeSchedule(s);
    const existing = byId.get(s.id);
    if (!existing) {
      byId.set(s.id, normalized);
    } else {
      const primaryTime = Date.parse(normalized.updatedAt || '') || 0;
      const existingTime = Date.parse(existing.updatedAt || '') || 0;
      if (primaryTime >= existingTime) {
        byId.set(s.id, normalized);
      }
    }
  }

  const schedules = Array.from(byId.values());
  const activeScheduleId = schedules.some((s) => s.id === primary.activeScheduleId)
    ? primary.activeScheduleId
    : schedules.some((s) => s.id === secondary.activeScheduleId)
      ? secondary.activeScheduleId
      : schedules[0]?.id ?? '';

  const settings = primary.settings
    ? normalizeSettings(primary.settings)
    : secondary.settings
      ? normalizeSettings(secondary.settings)
      : normalizeSettings(null, readLegacyTheme());

  const classroomPlanner = mergeClassroomPlanners(
    primary.classroomPlanner,
    secondary.classroomPlanner
  );

  return { schedules, activeScheduleId, settings, classroomPlanner };
}

export async function fetchPortableFile(): Promise<PortableFetchResult> {
  try {
    const res = await fetch('/api/data', { cache: 'no-store' });
    if (!res.ok) {
      return { connected: false, exists: false, filePath: null, data: null };
    }
    const payload = (await res.json()) as {
      exists?: boolean;
      filePath?: string;
      data?: Partial<PersistedAppState> | null;
    };

    if (!payload.exists || !payload.data || !Array.isArray(payload.data.schedules)) {
      return {
        connected: true,
        exists: false,
        filePath: payload.filePath ?? null,
        data: null,
      };
    }

    const validSchedules = payload.data.schedules
      .filter(isValidSchedule)
      .map(normalizeSchedule);
    if (validSchedules.length === 0) {
      return {
        connected: true,
        exists: false,
        filePath: payload.filePath ?? null,
        data: null,
      };
    }

    const activeScheduleId = validSchedules.some(
      (s) => s.id === payload.data?.activeScheduleId
    )
      ? (payload.data.activeScheduleId as string)
      : validSchedules[0].id;

    return {
      connected: true,
      exists: true,
      filePath: payload.filePath ?? null,
      data: {
        schedules: validSchedules,
        activeScheduleId,
        settings: normalizeSettings(payload.data.settings, readLegacyTheme()),
        classroomPlanner: normalizeClassroomPlanner(payload.data.classroomPlanner),
      },
    };
  } catch {
    return { connected: false, exists: false, filePath: null, data: null };
  }
}

export async function savePortableFile(
  state: PersistedAppState,
  keepalive = false
): Promise<{ ok: boolean; filePath: string | null }> {
  try {
    const body: PortableDataFile = {
      version: PORTABLE_FILE_VERSION,
      exportedAt: new Date().toISOString(),
      activeScheduleId: state.activeScheduleId,
      schedules: state.schedules,
      settings: state.settings,
      classroomPlanner: state.classroomPlanner,
    };
    const res = await fetch('/api/data', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive,
    });
    if (!res.ok) return { ok: false, filePath: null };
    const json = (await res.json()) as { ok?: boolean; filePath?: string };
    return { ok: Boolean(json.ok), filePath: json.filePath ?? null };
  } catch {
    return { ok: false, filePath: null };
  }
}

export function buildClassroomBundleForSchedule(
  scheduleId: string,
  planner?: ClassroomPlannerState | null
): ClassroomScheduleBundle | undefined {
  if (!planner) return undefined;
  const classes = planner.classes.filter((c) => c.scheduleId === scheduleId);
  if (classes.length === 0) return undefined;

  const classIds = new Set(classes.map((c) => c.id));
  const seatingPlans = planner.seatingPlans.filter((p) => classIds.has(p.classId));

  const teacherIds = new Set<string>();
  const roomIds = new Set<string>();
  const studentIds = new Set<string>();

  for (const cls of classes) {
    if (cls.teacherId) teacherIds.add(cls.teacherId);
    if (cls.classroomId) roomIds.add(cls.classroomId);
    for (const sid of cls.studentIds) studentIds.add(sid);
  }
  for (const plan of seatingPlans) {
    if (plan.teacherId) teacherIds.add(plan.teacherId);
    for (const sid of Object.values(plan.assignments)) studentIds.add(sid);
  }

  return {
    classes,
    seatingPlans,
    teachers: planner.teachers.filter((t) => teacherIds.has(t.id)),
    students: planner.students.filter((s) => studentIds.has(s.id)),
    classrooms: planner.classrooms.filter((r) => roomIds.has(r.id)),
  };
}

export function exportScheduleJson(
  schedule: Schedule,
  classroomPlanner?: ClassroomPlannerState
): void {
  const classroomBundle = buildClassroomBundleForSchedule(
    schedule.id,
    classroomPlanner
  );
  const payload = classroomBundle ? { ...schedule, classroomBundle } : schedule;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const slug = schedule.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  anchor.href = url;
  anchor.download = `${slug || 'schedule'}.schedulus.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function exportWorkspaceJson(state: PersistedAppState): void {
  const payload: PortableDataFile = {
    version: PORTABLE_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    activeScheduleId: state.activeScheduleId,
    schedules: state.schedules,
    settings: state.settings,
    classroomPlanner: state.classroomPlanner,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'schedulus-data.json';
  anchor.click();
  URL.revokeObjectURL(url);
}

export function parseImportedScheduleWithBundle(raw: string): {
  schedule: Schedule;
  bundle?: ClassroomScheduleBundle;
} {
  const parsed = JSON.parse(raw) as unknown;
  if (!isValidSchedule(parsed)) {
    throw new Error('Invalid schedule file format.');
  }
  const now = new Date().toISOString();
  const rawBundle = (parsed as { classroomBundle?: unknown }).classroomBundle;
  const rest = { ...(parsed as Schedule & { classroomBundle?: unknown }) };
  delete rest.classroomBundle;

  let bundle: ClassroomScheduleBundle | undefined;
  if (rawBundle && typeof rawBundle === 'object') {
    const normalized = normalizeClassroomPlanner(
      rawBundle as Partial<ClassroomPlannerState>
    );
    if (normalized.classes.length > 0) {
      bundle = normalized;
    }
  }

  return {
    schedule: normalizeSchedule({
      ...rest,
      id: createId('sched'),
      name: `${rest.name} (Imported)`,
      createdAt: now,
      updatedAt: now,
    }),
    bundle,
  };
}

export function parseImportedSchedule(raw: string): Schedule {
  return parseImportedScheduleWithBundle(raw).schedule;
}

export function parseImportedData(
  raw: string
):
  | { kind: 'workspace'; state: PersistedAppState }
  | { kind: 'single'; schedule: Schedule; bundle?: ClassroomScheduleBundle } {
  const parsed = JSON.parse(raw) as unknown;
  if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as Partial<PersistedAppState>).schedules)
  ) {
    const obj = parsed as Partial<PersistedAppState>;
    const valid = (obj.schedules ?? [])
      .filter(isValidSchedule)
      .map(normalizeSchedule);
    if (valid.length === 0) {
      throw new Error('No valid schedules found in workspace file.');
    }
    const activeScheduleId = valid.some((s) => s.id === obj.activeScheduleId)
      ? (obj.activeScheduleId as string)
      : valid[0].id;
    return {
      kind: 'workspace',
      state: {
        schedules: valid,
        activeScheduleId,
        settings: obj.settings ? normalizeSettings(obj.settings) : undefined,
        classroomPlanner: normalizeClassroomPlanner(obj.classroomPlanner),
      },
    };
  }

  const single = parseImportedScheduleWithBundle(raw);
  return {
    kind: 'single',
    schedule: single.schedule,
    bundle: single.bundle,
  };
}
