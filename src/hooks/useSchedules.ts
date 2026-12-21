import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, normalizeSettings } from '../constants/settings';
import {
  createSampleSchedules,
  createSampleSchoolDemo,
} from '../constants/sampleData';
import type {
  Classroom,
  ClassroomPlannerState,
  ClassroomScheduleBundle,
  DuplicateScheduleOptions,
  SchoolClass,
  StudentPreferences,
  StudentProfile,
  SocialRule,
  TeacherProfile,
  WeeklySeatingPlan,
} from '../types/classroom';
import { createDefaultStudentPreferences } from '../types/classroom';
import type {
  AppSettings,
  DayOfWeek,
  EventKind,
  ExamEntry,
  ModuleColorId,
  ModuleItem,
  Schedule,
  ScheduleEvent,
  TimeSlot,
} from '../types/schedule';
import {
  applyClassroomResize,
  createLayoutSnapshot,
} from '../utils/classroomGeometry';
import {
  type ClassroomPresetId,
  buildClassroomFromPreset,
} from '../utils/classroomPresets';
import { createId } from '../utils/id';
import {
  evaluateSeatingPlan,
  generateWeeklySeatingPlan,
} from '../utils/seatingOptimizer';
import {
  FILE_SYNCED_KEY,
  type PersistedAppState,
  fetchPortableFile,
  loadAppState,
  mergeClassroomPlanners,
  mergePersistedStates,
  normalizeClassroomPlanner,
  saveAppState,
  savePortableFile,
} from '../utils/storage';
import { getIsoMonday } from '../utils/weekDates';

const MAX_HISTORY = 30;

export interface CreateScheduleInput {
  name: string;
  subtitle: string;
  activeDays: DayOfWeek[];
  timeSlots: TimeSlot[];
}

export interface UpdateScheduleInput {
  name?: string;
  subtitle?: string;
  activeDays?: DayOfWeek[];
  timeSlots?: TimeSlot[];
}

export interface ModuleInput {
  name: string;
  shortCode: string;
  color: ModuleColorId;
  credits?: number;
  description?: string;
  exams?: ExamEntry[];
}

export interface EventInput {
  moduleId: string | null;
  title: string;
  kind: EventKind;
  day: DayOfWeek;
  startMinutes: number;
  endMinutes: number;
  slotId: string | null;
  location: string;
  notes: string;
  customColor?: ModuleColorId;
}

interface HistoryState {
  past: PersistedAppState[];
  present: PersistedAppState;
  future: PersistedAppState[];
}

export interface StorageInfo {
  mode: 'file' | 'browser';
  filePath: string | null;
  hydrated: boolean;
  migratedNotice: boolean;
}

export interface SchoolClassSlotInput {
  id?: string;
  day: DayOfWeek;
  startMinutes: number;
  endMinutes: number;
  slotId: string | null;
  kind?: EventKind;
  notes?: string;
}

export interface SchoolClassInput {
  name: string;
  shortCode: string;
  color: ModuleColorId;
  teacherId: string | null;
  classroomId: string | null;
  studentIds: string[];
  notes?: string;
  slots: SchoolClassSlotInput[];
}

export interface TeacherInput {
  name: string;
  shortCode?: string;
  notes?: string;
  assignedClassIds?: string[];
}

export interface StudentInput {
  name: string;
  notes?: string;
  preferences?: StudentPreferences;
  likes?: SocialRule[];
  dislikes?: SocialRule[];
  enrolledClassIds?: string[];
}

function getDefaultAppState(): PersistedAppState {
  const defaults = createSampleSchedules();
  const demo = createSampleSchoolDemo();
  return {
    schedules: [...defaults, demo.schedule],
    activeScheduleId: defaults[0].id,
    settings: DEFAULT_SETTINGS,
    classroomPlanner: demo.classroomPlanner,
  };
}

export function useSchedules() {
  const initialLocalRef = useRef<PersistedAppState | null>(null);
  if (initialLocalRef.current === null) {
    initialLocalRef.current = loadAppState();
  }

  const [history, setHistory] = useState<HistoryState>(() => ({
    past: [],
    present: initialLocalRef.current ?? getDefaultAppState(),
    future: [],
  }));
  const state = history.present;

  const [storageInfo, setStorageInfo] = useState<StorageInfo>({
    mode: 'browser',
    filePath: null,
    hydrated: false,
    migratedNotice: false,
  });

  const latestStateRef = useRef<PersistedAppState>(state);
  latestStateRef.current = state;

  const skipNextFileWriteRef = useRef(false);
  const pendingFileSaveRef = useRef(false);

  // Hydrate from portable file storage (/api/data) on mount with zero-loss migration
  useEffect(() => {
    let cancelled = false;

    async function hydrateFromFile() {
      const res = await fetchPortableFile();
      if (cancelled) return;

      if (!res.connected) {
        setStorageInfo({
          mode: 'browser',
          filePath: null,
          hydrated: true,
          migratedNotice: false,
        });
        return;
      }

      const localSnapshot = initialLocalRef.current;
      let alreadySynced = false;
      try {
        alreadySynced = localStorage.getItem(FILE_SYNCED_KEY) === '1';
      } catch {
        alreadySynced = false;
      }

      if (!res.exists || !res.data) {
        // File does not exist yet: persist current state (preserving user's localStorage!)
        const saveRes = await savePortableFile(latestStateRef.current);
        if (cancelled) return;
        if (saveRes.ok) {
          try {
            localStorage.setItem(FILE_SYNCED_KEY, '1');
          } catch {
            // Ignore
          }
        }
        setStorageInfo({
          mode: 'file',
          filePath: saveRes.filePath ?? res.filePath,
          hydrated: true,
          migratedNotice: Boolean(localSnapshot),
        });
        return;
      }

      if (!alreadySynced && localSnapshot) {
        // First time syncing while both localStorage and file exist -> non-destructive union merge
        const merged = mergePersistedStates(localSnapshot, res.data);
        skipNextFileWriteRef.current = true;
        setHistory((h) => ({ ...h, present: merged }));
        await savePortableFile(merged);
        if (cancelled) return;
        try {
          localStorage.setItem(FILE_SYNCED_KEY, '1');
        } catch {
          // Ignore
        }
        setStorageInfo({
          mode: 'file',
          filePath: res.filePath,
          hydrated: true,
          migratedNotice: true,
        });
        return;
      }

      // Portable file is authoritative
      skipNextFileWriteRef.current = true;
      setHistory((h) => ({ ...h, present: res.data! }));
      try {
        localStorage.setItem(FILE_SYNCED_KEY, '1');
      } catch {
        // Ignore
      }
      setStorageInfo({
        mode: 'file',
        filePath: res.filePath,
        hydrated: true,
        migratedNotice: false,
      });
    }

    hydrateFromFile();
    return () => {
      cancelled = true;
    };
  }, []);

  // Mirror to localStorage immediately, and write to portable file when hydrated
  useEffect(() => {
    saveAppState(state);

    if (storageInfo.mode !== 'file' || !storageInfo.hydrated) {
      return;
    }

    if (skipNextFileWriteRef.current) {
      skipNextFileWriteRef.current = false;
      return;
    }

    pendingFileSaveRef.current = true;
    const timer = window.setTimeout(() => {
      pendingFileSaveRef.current = false;
      void savePortableFile(latestStateRef.current);
    }, 150);

    return () => {
      window.clearTimeout(timer);
    };
  }, [state, storageInfo.mode, storageInfo.hydrated]);

  // Flush any pending file write if user closes/refreshes tab immediately after an edit
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (pendingFileSaveRef.current && storageInfo.mode === 'file') {
        pendingFileSaveRef.current = false;
        void savePortableFile(latestStateRef.current, true);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [storageInfo.mode]);

  const dismissMigratedNotice = useCallback(() => {
    setStorageInfo((prev) =>
      prev.migratedNotice ? { ...prev, migratedNotice: false } : prev
    );
  }, []);

  const commit = useCallback(
    (updater: (prev: PersistedAppState) => PersistedAppState, recordHistory = true) => {
      setHistory((h) => {
        const next = updater(h.present);
        if (next === h.present) return h;
        if (!recordHistory) {
          return { ...h, present: next };
        }
        return {
          past: [...h.past.slice(-(MAX_HISTORY - 1)), h.present],
          present: next,
          future: [],
        };
      });
    },
    []
  );

  const settings = useMemo(
    () => normalizeSettings(state.settings),
    [state.settings]
  );

  const classroomPlanner = useMemo(
    () => normalizeClassroomPlanner(state.classroomPlanner),
    [state.classroomPlanner]
  );

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      commit((prev) => {
        const current = normalizeSettings(prev.settings);
        const next = normalizeSettings({
          ...current,
          ...patch,
          prepThresholds: patch.prepThresholds
            ? { ...current.prepThresholds, ...patch.prepThresholds }
            : current.prepThresholds,
        });
        return { ...prev, settings: next };
      }, false);
    },
    [commit]
  );

  const resetSettings = useCallback(() => {
    commit((prev) => ({
      ...prev,
      settings: DEFAULT_SETTINGS,
    }), false);
  }, [commit]);

  const activeSchedule = useMemo(
    () =>
      state.schedules.find((s) => s.id === state.activeScheduleId) ??
      state.schedules[0] ??
      null,
    [state]
  );

  const selectSchedule = useCallback(
    (id: string) => {
      commit((prev) => {
        if (prev.activeScheduleId === id) return prev;
        if (!prev.schedules.some((s) => s.id === id)) return prev;
        return { ...prev, activeScheduleId: id };
      }, false);
    },
    [commit]
  );

  const createSchedule = useCallback(
    (input: CreateScheduleInput): Schedule => {
      const now = new Date().toISOString();
      const sortedSlots = [...input.timeSlots].sort(
        (a, b) => a.startMinutes - b.startMinutes
      );
      const newSchedule: Schedule = {
        id: createId('sched'),
        name: input.name.trim() || 'Untitled Schedule',
        subtitle: input.subtitle.trim(),
        activeDays:
          input.activeDays.length > 0
            ? [...input.activeDays].sort((a, b) => a - b)
            : [0, 1, 2, 3, 4],
        timeSlots: sortedSlots,
        modules: [],
        events: [],
        createdAt: now,
        updatedAt: now,
      };
      commit((prev) => ({
        ...prev,
        schedules: [...prev.schedules, newSchedule],
        activeScheduleId: newSchedule.id,
      }));
      return newSchedule;
    },
    [commit]
  );

  const updateSchedule = useCallback(
    (id: string, patch: UpdateScheduleInput) => {
      commit((prev) => ({
        ...prev,
        schedules: prev.schedules.map((s) => {
          if (s.id !== id) return s;
          const nextSlots = patch.timeSlots
            ? [...patch.timeSlots].sort((a, b) => a.startMinutes - b.startMinutes)
            : s.timeSlots;
          const slotMap = new Map(nextSlots.map((sl) => [sl.id, sl]));

          const nextEvents = patch.timeSlots
            ? s.events.map((evt) => {
                if (!evt.slotId) return evt;
                const matched = slotMap.get(evt.slotId);
                if (!matched) {
                  return { ...evt, slotId: null };
                }
                return {
                  ...evt,
                  startMinutes: matched.startMinutes,
                  endMinutes: matched.endMinutes,
                };
              })
            : s.events;

          return {
            ...s,
            name: patch.name !== undefined ? patch.name.trim() || s.name : s.name,
            subtitle: patch.subtitle !== undefined ? patch.subtitle.trim() : s.subtitle,
            activeDays: patch.activeDays
              ? [...patch.activeDays].sort((a, b) => a - b)
              : s.activeDays,
            timeSlots: nextSlots,
            events: nextEvents,
            updatedAt: new Date().toISOString(),
          };
        }),
      }));
    },
    [commit]
  );

  const duplicateSchedule = useCallback(
    (id: string, options?: DuplicateScheduleOptions): Schedule | null => {
      const source = state.schedules.find((s) => s.id === id);
      if (!source) return null;
      const now = new Date().toISOString();
      const newScheduleId = createId('sched');
      const copyClasses = options?.copyClasses ?? true;
      const keepStudentRosters = options?.keepStudentRosters ?? true;

      const moduleIdMap = new Map<string, string>();
      const classIdMap = new Map<string, string>();

      const sourceClasses = classroomPlanner.classes.filter(
        (c) => c.scheduleId === source.id
      );

      for (const mod of source.modules) {
        moduleIdMap.set(mod.id, createId('mod'));
      }
      if (copyClasses) {
        for (const cls of sourceClasses) {
          classIdMap.set(cls.id, createId('cls'));
        }
      }

      const clonedModules: ModuleItem[] = source.modules
        .filter((mod) => copyClasses || !mod.classId)
        .map((mod) => ({
          ...structuredClone(mod),
          id: moduleIdMap.get(mod.id) ?? createId('mod'),
          classId:
            mod.classId && copyClasses ? classIdMap.get(mod.classId) : undefined,
        }));

      const validNewModuleIds = new Set(clonedModules.map((m) => m.id));
      const clonedEvents: ScheduleEvent[] = source.events
        .map((evt) => {
          const nextModuleId = evt.moduleId
            ? moduleIdMap.get(evt.moduleId) ?? null
            : null;
          if (evt.moduleId && (!nextModuleId || !validNewModuleIds.has(nextModuleId))) {
            return null;
          }
          return {
            ...structuredClone(evt),
            id: createId('evt'),
            moduleId: nextModuleId,
          };
        })
        .filter((e): e is ScheduleEvent => e !== null);

      const duplicated: Schedule = {
        ...structuredClone(source),
        id: newScheduleId,
        name: options?.name?.trim() || `${source.name} (Copy)`,
        subtitle:
          options?.subtitle !== undefined ? options.subtitle.trim() : source.subtitle,
        modules: clonedModules,
        events: clonedEvents,
        createdAt: now,
        updatedAt: now,
      };

      const clonedClasses: SchoolClass[] = copyClasses
        ? sourceClasses.map((cls) => ({
            ...structuredClone(cls),
            id: classIdMap.get(cls.id) ?? createId('cls'),
            scheduleId: newScheduleId,
            moduleId: moduleIdMap.get(cls.moduleId) ?? createId('mod'),
            studentIds: keepStudentRosters ? [...cls.studentIds] : [],
            pinnedTables: keepStudentRosters ? { ...(cls.pinnedTables ?? {}) } : {},
          }))
        : [];

      commit((prev) => {
        const prevPlanner = normalizeClassroomPlanner(prev.classroomPlanner);
        return {
          ...prev,
          schedules: [...prev.schedules, duplicated],
          activeScheduleId: duplicated.id,
          classroomPlanner: {
            ...prevPlanner,
            classes: [...prevPlanner.classes, ...clonedClasses],
          },
        };
      });
      return duplicated;
    },
    [classroomPlanner.classes, commit, state.schedules]
  );

  const deleteSchedule = useCallback(
    (id: string) => {
      commit((prev) => {
        const remaining = prev.schedules.filter((s) => s.id !== id);
        const nextActive =
          prev.activeScheduleId === id
            ? remaining[0]?.id ?? ''
            : prev.activeScheduleId;
        const prevPlanner = normalizeClassroomPlanner(prev.classroomPlanner);
        const removedClassIds = new Set(
          prevPlanner.classes.filter((c) => c.scheduleId === id).map((c) => c.id)
        );
        return {
          ...prev,
          schedules: remaining,
          activeScheduleId: nextActive,
          classroomPlanner: {
            ...prevPlanner,
            classes: prevPlanner.classes.filter((c) => c.scheduleId !== id),
            seatingPlans: prevPlanner.seatingPlans.filter(
              (p) => !removedClassIds.has(p.classId)
            ),
          },
        };
      });
    },
    [commit]
  );

  const importSchedule = useCallback(
    (schedule: Schedule, bundle?: ClassroomScheduleBundle) => {
      commit((prev) => {
        const prevPlanner = normalizeClassroomPlanner(prev.classroomPlanner);
        if (!bundle || bundle.classes.length === 0) {
          return {
            ...prev,
            schedules: [...prev.schedules, schedule],
            activeScheduleId: schedule.id,
          };
        }

        // Remap teachers, students, classrooms if IDs collide; reuse if identical ID absent
        const teacherIdMap = new Map<string, string>();
        const studentIdMap = new Map<string, string>();
        const roomIdMap = new Map<string, string>();
        const classIdMap = new Map<string, string>();
        const moduleIdMap = new Map<string, string>();

        const existingTeacherIds = new Set(prevPlanner.teachers.map((t) => t.id));
        const newTeachers: TeacherProfile[] = [];
        for (const t of bundle.teachers) {
          if (existingTeacherIds.has(t.id)) {
            teacherIdMap.set(t.id, t.id);
          } else {
            teacherIdMap.set(t.id, t.id);
            newTeachers.push(t);
          }
        }

        const existingStudentIds = new Set(prevPlanner.students.map((s) => s.id));
        const newStudents: StudentProfile[] = [];
        for (const s of bundle.students) {
          studentIdMap.set(s.id, s.id);
          if (!existingStudentIds.has(s.id)) {
            newStudents.push(s);
          }
        }

        const existingRoomIds = new Set(prevPlanner.classrooms.map((r) => r.id));
        const newRooms: Classroom[] = [];
        for (const r of bundle.classrooms) {
          roomIdMap.set(r.id, r.id);
          if (!existingRoomIds.has(r.id)) {
            newRooms.push(r);
          }
        }

        for (const mod of schedule.modules) {
          moduleIdMap.set(mod.id, createId('mod'));
        }
        for (const cls of bundle.classes) {
          classIdMap.set(cls.id, createId('cls'));
        }

        const remappedModules = schedule.modules.map((mod) => ({
          ...mod,
          id: moduleIdMap.get(mod.id) ?? mod.id,
          classId: mod.classId ? classIdMap.get(mod.classId) ?? mod.classId : undefined,
        }));
        const remappedEvents = schedule.events.map((evt) => ({
          ...evt,
          id: createId('evt'),
          moduleId: evt.moduleId ? moduleIdMap.get(evt.moduleId) ?? evt.moduleId : null,
        }));
        const remappedSchedule: Schedule = {
          ...schedule,
          modules: remappedModules,
          events: remappedEvents,
        };

        const newClasses: SchoolClass[] = bundle.classes.map((cls) => ({
          ...cls,
          id: classIdMap.get(cls.id) ?? createId('cls'),
          scheduleId: remappedSchedule.id,
          moduleId: moduleIdMap.get(cls.moduleId) ?? cls.moduleId,
          teacherId: cls.teacherId ? teacherIdMap.get(cls.teacherId) ?? cls.teacherId : null,
          classroomId: cls.classroomId
            ? roomIdMap.get(cls.classroomId) ?? cls.classroomId
            : null,
          studentIds: cls.studentIds.map((sid) => studentIdMap.get(sid) ?? sid),
        }));

        const newPlans: WeeklySeatingPlan[] = bundle.seatingPlans.map((plan) => ({
          ...plan,
          id: createId('seatplan'),
          classId: classIdMap.get(plan.classId) ?? plan.classId,
        }));

        return {
          ...prev,
          schedules: [...prev.schedules, remappedSchedule],
          activeScheduleId: remappedSchedule.id,
          classroomPlanner: {
            teachers: [...prevPlanner.teachers, ...newTeachers],
            students: [...prevPlanner.students, ...newStudents],
            classrooms: [...prevPlanner.classrooms, ...newRooms],
            classes: [...prevPlanner.classes, ...newClasses],
            seatingPlans: [...prevPlanner.seatingPlans, ...newPlans],
          },
        };
      });
    },
    [commit]
  );

  const updateActiveSchedule = useCallback(
    (transform: (schedule: Schedule) => Schedule, recordHistory = true) => {
      commit((prev) => {
        const targetId = prev.activeScheduleId;
        let changed = false;
        const schedules = prev.schedules.map((s) => {
          if (s.id !== targetId) return s;
          changed = true;
          return {
            ...transform(s),
            updatedAt: new Date().toISOString(),
          };
        });
        return changed ? { ...prev, schedules } : prev;
      }, recordHistory);
    },
    [commit]
  );

  const addModule = useCallback(
    (input: ModuleInput): ModuleItem => {
      const mod: ModuleItem = {
        id: createId('mod'),
        name: input.name.trim(),
        shortCode: input.shortCode.trim(),
        color: input.color,
        visible: true,
        credits: input.credits,
        description: input.description?.trim() || undefined,
        exams: input.exams ?? [],
      };
      updateActiveSchedule((s) => ({
        ...s,
        modules: [...s.modules, mod],
      }));
      return mod;
    },
    [updateActiveSchedule]
  );

  const updateModule = useCallback(
    (moduleId: string, patch: Partial<ModuleInput & { visible: boolean }>) => {
      commit((prev) => {
        const targetScheduleId = prev.activeScheduleId;
        let linkedClassId: string | undefined;
        let nextNameVal = '';
        let nextShortCodeVal: string | undefined;
        let nextColorVal: ModuleColorId | undefined;

        const schedules = prev.schedules.map((s) => {
          if (s.id !== targetScheduleId) return s;
          const prevMod = s.modules.find((m) => m.id === moduleId);
          if (!prevMod) return s;
          linkedClassId = prevMod.classId;
          const nextName =
            patch.name !== undefined
              ? patch.name.trim() || prevMod.name || ''
              : prevMod.name || '';
          nextNameVal = nextName;
          nextShortCodeVal =
            patch.shortCode !== undefined ? patch.shortCode.trim() : undefined;
          nextColorVal = patch.color;

          return {
            ...s,
            modules: s.modules.map((m) =>
              m.id === moduleId
                ? {
                    ...m,
                    ...patch,
                    name: patch.name !== undefined ? nextName : m.name,
                    shortCode:
                      patch.shortCode !== undefined
                        ? patch.shortCode.trim()
                        : m.shortCode,
                    description:
                      patch.description !== undefined
                        ? patch.description.trim() || undefined
                        : m.description,
                  }
                : m
            ),
            events:
              patch.name !== undefined
                ? s.events.map((e) =>
                    e.moduleId === moduleId && e.title === prevMod.name
                      ? { ...e, title: nextName }
                      : e
                  )
                : s.events,
            updatedAt: new Date().toISOString(),
          };
        });

        if (!linkedClassId) {
          return { ...prev, schedules };
        }

        const prevPlanner = normalizeClassroomPlanner(prev.classroomPlanner);
        return {
          ...prev,
          schedules,
          classroomPlanner: {
            ...prevPlanner,
            classes: prevPlanner.classes.map((cls) =>
              cls.id === linkedClassId
                ? {
                    ...cls,
                    name: patch.name !== undefined ? nextNameVal : cls.name,
                    shortCode:
                      nextShortCodeVal !== undefined ? nextShortCodeVal : cls.shortCode,
                    color: nextColorVal ?? cls.color,
                  }
                : cls
            ),
          },
        };
      });
    },
    [commit]
  );

  const toggleModule = useCallback(
    (moduleId: string) => {
      updateActiveSchedule((s) => ({
        ...s,
        modules: s.modules.map((m) =>
          m.id === moduleId ? { ...m, visible: !m.visible } : m
        ),
      }));
    },
    [updateActiveSchedule]
  );

  const toggleAllModules = useCallback(
    (visible: boolean) => {
      updateActiveSchedule((s) => ({
        ...s,
        modules: s.modules.map((m) => ({ ...m, visible })),
      }));
    },
    [updateActiveSchedule]
  );

  const deleteModule = useCallback(
    (moduleId: string) => {
      commit((prev) => {
        let removedClassId: string | undefined;
        const schedules = prev.schedules.map((s) => {
          if (s.id !== prev.activeScheduleId) return s;
          const mod = s.modules.find((m) => m.id === moduleId);
          removedClassId = mod?.classId;
          return {
            ...s,
            modules: s.modules.filter((m) => m.id !== moduleId),
            events: s.events.filter((e) => e.moduleId !== moduleId),
            updatedAt: new Date().toISOString(),
          };
        });
        if (!removedClassId) {
          return { ...prev, schedules };
        }
        const prevPlanner = normalizeClassroomPlanner(prev.classroomPlanner);
        return {
          ...prev,
          schedules,
          classroomPlanner: {
            ...prevPlanner,
            classes: prevPlanner.classes.filter((c) => c.id !== removedClassId),
            seatingPlans: prevPlanner.seatingPlans.filter(
              (p) => p.classId !== removedClassId
            ),
          },
        };
      });
    },
    [commit]
  );

  const addEvent = useCallback(
    (input: EventInput): ScheduleEvent => {
      const evt: ScheduleEvent = {
        id: createId('evt'),
        ...input,
        title: input.title.trim(),
        location: input.location.trim(),
        notes: input.notes.trim(),
      };
      updateActiveSchedule((s) => ({
        ...s,
        events: [...s.events, evt],
      }));
      return evt;
    },
    [updateActiveSchedule]
  );

  const updateEvent = useCallback(
    (eventId: string, patch: Partial<EventInput>) => {
      updateActiveSchedule((s) => ({
        ...s,
        events: s.events.map((e) =>
          e.id === eventId
            ? {
                ...e,
                ...patch,
                title: patch.title !== undefined ? patch.title.trim() : e.title,
                location:
                  patch.location !== undefined ? patch.location.trim() : e.location,
                notes: patch.notes !== undefined ? patch.notes.trim() : e.notes,
              }
            : e
        ),
      }));
    },
    [updateActiveSchedule]
  );

  const deleteEvent = useCallback(
    (eventId: string) => {
      updateActiveSchedule((s) => ({
        ...s,
        events: s.events.filter((e) => e.id !== eventId),
      }));
    },
    [updateActiveSchedule]
  );

  const moveEventToSlot = useCallback(
    (eventId: string, day: DayOfWeek, slot: TimeSlot) => {
      updateActiveSchedule((s) => ({
        ...s,
        events: s.events.map((e) =>
          e.id === eventId
            ? {
                ...e,
                day,
                slotId: slot.id,
                startMinutes: slot.startMinutes,
                endMinutes: slot.endMinutes,
              }
            : e
        ),
      }));
    },
    [updateActiveSchedule]
  );

  const addModuleExam = useCallback(
    (moduleId: string, exam: Omit<ExamEntry, 'id'>): ExamEntry => {
      const created: ExamEntry = {
        id: createId('exam'),
        date: exam.date,
        label: exam.label.trim() || 'Exam',
        startTime: exam.startTime?.trim() || undefined,
        durationMinutes: exam.durationMinutes,
        location: exam.location?.trim() || undefined,
        notes: exam.notes?.trim() || undefined,
      };
      updateActiveSchedule((s) => ({
        ...s,
        modules: s.modules.map((m) =>
          m.id === moduleId
            ? { ...m, exams: [...(m.exams ?? []), created] }
            : m
        ),
      }));
      return created;
    },
    [updateActiveSchedule]
  );

  const updateModuleExam = useCallback(
    (
      moduleId: string,
      examId: string,
      patch: Partial<Omit<ExamEntry, 'id'>>,
      targetModuleId?: string
    ) => {
      updateActiveSchedule((s) => {
        const destModuleId = targetModuleId ?? moduleId;
        if (destModuleId === moduleId) {
          return {
            ...s,
            modules: s.modules.map((m) =>
              m.id === moduleId
                ? {
                    ...m,
                    exams: (m.exams ?? []).map((ex) =>
                      ex.id === examId
                        ? {
                            ...ex,
                            ...patch,
                            label:
                              patch.label !== undefined
                                ? patch.label.trim() || ex.label
                                : ex.label,
                            location:
                              patch.location !== undefined
                                ? patch.location.trim() || undefined
                                : ex.location,
                            notes:
                              patch.notes !== undefined
                                ? patch.notes.trim() || undefined
                                : ex.notes,
                          }
                        : ex
                    ),
                  }
                : m
            ),
          };
        }

        const sourceMod = s.modules.find((m) => m.id === moduleId);
        const existingExam = sourceMod?.exams?.find((ex) => ex.id === examId);
        if (!existingExam) return s;

        const movedExam: ExamEntry = {
          ...existingExam,
          ...patch,
          label:
            patch.label !== undefined
              ? patch.label.trim() || existingExam.label
              : existingExam.label,
          location:
            patch.location !== undefined
              ? patch.location.trim() || undefined
              : existingExam.location,
          notes:
            patch.notes !== undefined
              ? patch.notes.trim() || undefined
              : existingExam.notes,
        };

        return {
          ...s,
          modules: s.modules.map((m) => {
            if (m.id === moduleId) {
              return {
                ...m,
                exams: (m.exams ?? []).filter((ex) => ex.id !== examId),
              };
            }
            if (m.id === destModuleId) {
              return {
                ...m,
                exams: [...(m.exams ?? []), movedExam],
              };
            }
            return m;
          }),
        };
      });
    },
    [updateActiveSchedule]
  );

  const deleteModuleExam = useCallback(
    (moduleId: string, examId: string) => {
      updateActiveSchedule((s) => ({
        ...s,
        modules: s.modules.map((m) =>
          m.id === moduleId
            ? { ...m, exams: (m.exams ?? []).filter((ex) => ex.id !== examId) }
            : m
        ),
      }));
    },
    [updateActiveSchedule]
  );

  const setModuleVisibilities = useCallback(
    (visibleModuleIds: Set<string>) => {
      updateActiveSchedule((s) => ({
        ...s,
        modules: s.modules.map((m) => ({
          ...m,
          visible: visibleModuleIds.has(m.id),
        })),
      }));
    },
    [updateActiveSchedule]
  );

  const importWorkspaceMerge = useCallback(
    (imported: PersistedAppState): number => {
      let addedCount = 0;
      commit((prev) => {
        const existingIds = new Set(prev.schedules.map((s) => s.id));
        const now = new Date().toISOString();
        const additions: Schedule[] = [];

        for (const s of imported.schedules) {
          if (existingIds.has(s.id)) {
            additions.push({
              ...s,
              id: createId('sched'),
              name: `${s.name} (Imported)`,
              updatedAt: now,
            });
          } else {
            additions.push(s);
          }
          addedCount += 1;
        }

        if (additions.length === 0) return prev;
        return {
          ...prev,
          schedules: [...prev.schedules, ...additions],
          activeScheduleId: additions[0].id,
          classroomPlanner: mergeClassroomPlanners(
            imported.classroomPlanner,
            prev.classroomPlanner
          ),
        };
      });
      return addedCount;
    },
    [commit]
  );

  // ---- Classroom Planner Actions ----

  const updatePlanner = useCallback(
    (transform: (planner: ClassroomPlannerState) => ClassroomPlannerState) => {
      commit((prev) => {
        const current = normalizeClassroomPlanner(prev.classroomPlanner);
        const next = transform(current);
        return { ...prev, classroomPlanner: next };
      });
    },
    [commit]
  );

  const addTeacher = useCallback(
    (input: TeacherInput): TeacherProfile => {
      const created: TeacherProfile = {
        id: createId('teacher'),
        name: input.name.trim() || 'New Teacher',
        shortCode: input.shortCode?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
      };
      updatePlanner((p) => {
        const assignedSet = new Set(input.assignedClassIds ?? []);
        return {
          ...p,
          teachers: [...p.teachers, created],
          classes:
            assignedSet.size > 0
              ? p.classes.map((cls) =>
                  assignedSet.has(cls.id) ? { ...cls, teacherId: created.id } : cls
                )
              : p.classes,
        };
      });
      return created;
    },
    [updatePlanner]
  );

  const updateTeacher = useCallback(
    (teacherId: string, patch: Partial<TeacherInput>) => {
      updatePlanner((p) => {
        const nextTeachers = p.teachers.map((t) =>
          t.id === teacherId
            ? {
                ...t,
                name: patch.name !== undefined ? patch.name.trim() || t.name : t.name,
                shortCode:
                  patch.shortCode !== undefined
                    ? patch.shortCode.trim() || undefined
                    : t.shortCode,
                notes:
                  patch.notes !== undefined
                    ? patch.notes.trim() || undefined
                    : t.notes,
              }
            : t
        );
        const nextClasses =
          patch.assignedClassIds !== undefined
            ? p.classes.map((cls) => {
                const shouldTeach = patch.assignedClassIds!.includes(cls.id);
                if (shouldTeach) return { ...cls, teacherId };
                if (cls.teacherId === teacherId) return { ...cls, teacherId: null };
                return cls;
              })
            : p.classes;
        return {
          ...p,
          teachers: nextTeachers,
          classes: nextClasses,
        };
      });
    },
    [updatePlanner]
  );

  const deleteTeacher = useCallback(
    (teacherId: string) => {
      updatePlanner((p) => ({
        ...p,
        teachers: p.teachers.filter((t) => t.id !== teacherId),
        classes: p.classes.map((cls) =>
          cls.teacherId === teacherId ? { ...cls, teacherId: null } : cls
        ),
        seatingPlans: p.seatingPlans.map((plan) =>
          plan.teacherId === teacherId ? { ...plan, teacherId: null } : plan
        ),
      }));
    },
    [updatePlanner]
  );

  const addStudent = useCallback(
    (input: StudentInput): StudentProfile => {
      const created: StudentProfile = {
        id: createId('student'),
        name: input.name.trim() || 'New Student',
        notes: input.notes?.trim() || undefined,
        preferences: input.preferences ?? createDefaultStudentPreferences(),
        likes: input.likes ?? [],
        dislikes: input.dislikes ?? [],
      };
      updatePlanner((p) => {
        const enrollSet = new Set(input.enrolledClassIds ?? []);
        return {
          ...p,
          students: [...p.students, created],
          classes:
            enrollSet.size > 0
              ? p.classes.map((cls) =>
                  enrollSet.has(cls.id) && !cls.studentIds.includes(created.id)
                    ? { ...cls, studentIds: [...cls.studentIds, created.id] }
                    : cls
                )
              : p.classes,
        };
      });
      return created;
    },
    [updatePlanner]
  );

  const addStudentsBatch = useCallback(
    (rawNames: string[], enrollClassId?: string | null): StudentProfile[] => {
      const names = rawNames
        .map((n) => n.trim())
        .filter((n) => n.length > 0);
      if (names.length === 0) return [];
      const created: StudentProfile[] = names.map((name) => ({
        id: createId('student'),
        name,
        preferences: createDefaultStudentPreferences(),
        likes: [],
        dislikes: [],
      }));
      const createdIds = created.map((s) => s.id);
      updatePlanner((p) => ({
        ...p,
        students: [...p.students, ...created],
        classes: enrollClassId
          ? p.classes.map((cls) =>
              cls.id === enrollClassId
                ? { ...cls, studentIds: [...cls.studentIds, ...createdIds] }
                : cls
            )
          : p.classes,
      }));
      return created;
    },
    [updatePlanner]
  );

  const updateStudent = useCallback(
    (studentId: string, patch: Partial<StudentInput>) => {
      updatePlanner((p) => {
        const nextStudents = p.students.map((s) =>
          s.id === studentId
            ? {
                ...s,
                name: patch.name !== undefined ? patch.name.trim() || s.name : s.name,
                notes:
                  patch.notes !== undefined
                    ? patch.notes.trim() || undefined
                    : s.notes,
                preferences: patch.preferences ?? s.preferences,
                likes: patch.likes ?? s.likes,
                dislikes: patch.dislikes ?? s.dislikes,
              }
            : s
        );

        const nextClasses =
          patch.enrolledClassIds !== undefined
            ? p.classes.map((cls) => {
                const shouldEnroll = patch.enrolledClassIds!.includes(cls.id);
                const isEnrolled = cls.studentIds.includes(studentId);
                if (shouldEnroll && !isEnrolled) {
                  return { ...cls, studentIds: [...cls.studentIds, studentId] };
                }
                if (!shouldEnroll && isEnrolled) {
                  const nextPinned = { ...(cls.pinnedTables ?? {}) };
                  delete nextPinned[studentId];
                  return {
                    ...cls,
                    studentIds: cls.studentIds.filter((id) => id !== studentId),
                    pinnedTables: nextPinned,
                  };
                }
                return cls;
              })
            : p.classes;

        return {
          ...p,
          students: nextStudents,
          classes: nextClasses,
        };
      });
    },
    [updatePlanner]
  );

  const deleteStudent = useCallback(
    (studentId: string) => {
      updatePlanner((p) => ({
        ...p,
        students: p.students
          .filter((s) => s.id !== studentId)
          .map((s) => ({
            ...s,
            likes: s.likes.filter((r) => r.studentId !== studentId),
            dislikes: s.dislikes.filter((r) => r.studentId !== studentId),
          })),
        classes: p.classes.map((cls) => {
          const nextPinned = { ...(cls.pinnedTables ?? {}) };
          delete nextPinned[studentId];
          return {
            ...cls,
            studentIds: cls.studentIds.filter((id) => id !== studentId),
            pinnedTables: nextPinned,
          };
        }),
        seatingPlans: p.seatingPlans.map((plan) => {
          const nextAssignments: Record<string, string> = {};
          for (const [tid, sid] of Object.entries(plan.assignments)) {
            if (sid !== studentId) nextAssignments[tid] = sid;
          }
          return { ...plan, assignments: nextAssignments };
        }),
      }));
    },
    [updatePlanner]
  );

  const addClassroom = useCallback(
    (
      presetId: ClassroomPresetId,
      nx: number,
      ny: number,
      name?: string
    ): Classroom => {
      const created: Classroom = {
        id: createId('room'),
        ...buildClassroomFromPreset(presetId, nx, ny, name),
      };
      updatePlanner((p) => ({
        ...p,
        classrooms: [...p.classrooms, created],
      }));
      return created;
    },
    [updatePlanner]
  );

  const updateClassroom = useCallback(
    (roomId: string, updater: (room: Classroom) => Classroom) => {
      commit((prev) => {
        const prevPlanner = normalizeClassroomPlanner(prev.classroomPlanner);
        let nextRoomName: string | null = null;
        const classrooms = prevPlanner.classrooms.map((r) => {
          if (r.id !== roomId) return r;
          const updated = updater(r);
          if (updated.name !== r.name) nextRoomName = updated.name;
          return updated;
        });

        const affectedModuleIds = new Set(
          prevPlanner.classes
            .filter((c) => c.classroomId === roomId)
            .map((c) => c.moduleId)
        );

        const schedules =
          nextRoomName !== null && affectedModuleIds.size > 0
            ? prev.schedules.map((s) => ({
                ...s,
                events: s.events.map((evt) =>
                  evt.moduleId && affectedModuleIds.has(evt.moduleId)
                    ? { ...evt, location: nextRoomName! }
                    : evt
                ),
                updatedAt: new Date().toISOString(),
              }))
            : prev.schedules;

        return {
          ...prev,
          schedules,
          classroomPlanner: {
            ...prevPlanner,
            classrooms,
          },
        };
      });
    },
    [commit]
  );

  const resizeClassroom = useCallback(
    (roomId: string, newNx: number, newNy: number) => {
      updateClassroom(roomId, (room) => applyClassroomResize(room, newNx, newNy));
    },
    [updateClassroom]
  );

  const applyPresetToClassroom = useCallback(
    (roomId: string, presetId: ClassroomPresetId) => {
      updateClassroom(roomId, (room) => ({
        ...room,
        ...buildClassroomFromPreset(presetId, room.nx, room.ny, room.name),
      }));
    },
    [updateClassroom]
  );

  const duplicateClassroom = useCallback(
    (roomId: string): Classroom | null => {
      const source = classroomPlanner.classrooms.find((r) => r.id === roomId);
      if (!source) return null;
      const copy: Classroom = {
        ...structuredClone(source),
        id: createId('room'),
        name: `${source.name} (Copy)`,
        tables: source.tables.map((t) => ({
          ...t,
          id: createId(t.kind === 'teacher' ? 'tdesk' : 'tbl'),
        })),
      };
      updatePlanner((p) => ({
        ...p,
        classrooms: [...p.classrooms, copy],
      }));
      return copy;
    },
    [classroomPlanner.classrooms, updatePlanner]
  );

  const deleteClassroom = useCallback(
    (roomId: string) => {
      updatePlanner((p) => ({
        ...p,
        classrooms: p.classrooms.filter((r) => r.id !== roomId),
        classes: p.classes.map((cls) =>
          cls.classroomId === roomId ? { ...cls, classroomId: null } : cls
        ),
      }));
    },
    [updatePlanner]
  );

  const addSchoolClass = useCallback(
    (input: SchoolClassInput): SchoolClass | null => {
      if (!activeSchedule) return null;
      const classId = createId('cls');
      const moduleId = createId('mod');
      const cleanName = input.name.trim() || 'Untitled Class';
      const cleanShort = input.shortCode.trim();
      const roomName = input.classroomId
        ? classroomPlanner.classrooms.find((r) => r.id === input.classroomId)?.name ?? ''
        : '';

      const schoolClass: SchoolClass = {
        id: classId,
        scheduleId: activeSchedule.id,
        moduleId,
        name: cleanName,
        shortCode: cleanShort,
        color: input.color,
        teacherId: input.teacherId,
        classroomId: input.classroomId,
        studentIds: [...input.studentIds],
        pinnedTables: {},
        notes: input.notes?.trim() || undefined,
      };

      const mod: ModuleItem = {
        id: moduleId,
        classId,
        name: cleanName,
        shortCode: cleanShort,
        color: input.color,
        visible: true,
        description: schoolClass.notes,
        exams: [],
      };

      const newEvents: ScheduleEvent[] = input.slots.map((slot) => ({
        id: createId('evt'),
        moduleId,
        title: cleanName,
        kind: slot.kind ?? 'seminar',
        day: slot.day,
        startMinutes: slot.startMinutes,
        endMinutes: slot.endMinutes,
        slotId: slot.slotId,
        location: roomName,
        notes: slot.notes?.trim() ?? '',
      }));

      commit((prev) => {
        const prevPlanner = normalizeClassroomPlanner(prev.classroomPlanner);
        return {
          ...prev,
          schedules: prev.schedules.map((s) =>
            s.id === activeSchedule.id
              ? {
                  ...s,
                  modules: [...s.modules, mod],
                  events: [...s.events, ...newEvents],
                  updatedAt: new Date().toISOString(),
                }
              : s
          ),
          classroomPlanner: {
            ...prevPlanner,
            classes: [...prevPlanner.classes, schoolClass],
          },
        };
      });

      return schoolClass;
    },
    [activeSchedule, classroomPlanner.classrooms, commit]
  );

  const updateSchoolClass = useCallback(
    (classId: string, input: SchoolClassInput) => {
      commit((prev) => {
        const prevPlanner = normalizeClassroomPlanner(prev.classroomPlanner);
        const existing = prevPlanner.classes.find((c) => c.id === classId);
        if (!existing) return prev;

        const cleanName = input.name.trim() || existing.name;
        const cleanShort = input.shortCode.trim();
        const roomName = input.classroomId
          ? prevPlanner.classrooms.find((r) => r.id === input.classroomId)?.name ?? ''
          : '';

        const validStudentSet = new Set(input.studentIds);
        const nextPinned: Record<string, string> = {};
        for (const [sid, tid] of Object.entries(existing.pinnedTables ?? {})) {
          if (validStudentSet.has(sid)) nextPinned[sid] = tid;
        }

        const updatedClass: SchoolClass = {
          ...existing,
          name: cleanName,
          shortCode: cleanShort,
          color: input.color,
          teacherId: input.teacherId,
          classroomId: input.classroomId,
          studentIds: [...input.studentIds],
          pinnedTables: existing.classroomId === input.classroomId ? nextPinned : {},
          notes: input.notes?.trim() || undefined,
        };

        const syncedEvents: ScheduleEvent[] = input.slots.map((slot) => ({
          id: slot.id ?? createId('evt'),
          moduleId: existing.moduleId,
          title: cleanName,
          kind: slot.kind ?? 'seminar',
          day: slot.day,
          startMinutes: slot.startMinutes,
          endMinutes: slot.endMinutes,
          slotId: slot.slotId,
          location: roomName,
          notes: slot.notes?.trim() ?? '',
        }));

        const schedules = prev.schedules.map((s) => {
          if (s.id !== existing.scheduleId) return s;
          return {
            ...s,
            modules: s.modules.map((m) =>
              m.id === existing.moduleId
                ? {
                    ...m,
                    name: cleanName,
                    shortCode: cleanShort,
                    color: input.color,
                    description: updatedClass.notes,
                  }
                : m
            ),
            events: [
              ...s.events.filter((e) => e.moduleId !== existing.moduleId),
              ...syncedEvents,
            ],
            updatedAt: new Date().toISOString(),
          };
        });

        return {
          ...prev,
          schedules,
          classroomPlanner: {
            ...prevPlanner,
            classes: prevPlanner.classes.map((c) =>
              c.id === classId ? updatedClass : c
            ),
          },
        };
      });
    },
    [commit]
  );

  const deleteSchoolClass = useCallback(
    (classId: string) => {
      commit((prev) => {
        const prevPlanner = normalizeClassroomPlanner(prev.classroomPlanner);
        const target = prevPlanner.classes.find((c) => c.id === classId);
        if (!target) return prev;
        return {
          ...prev,
          schedules: prev.schedules.map((s) =>
            s.id === target.scheduleId
              ? {
                  ...s,
                  modules: s.modules.filter((m) => m.id !== target.moduleId),
                  events: s.events.filter((e) => e.moduleId !== target.moduleId),
                  updatedAt: new Date().toISOString(),
                }
              : s
          ),
          classroomPlanner: {
            ...prevPlanner,
            classes: prevPlanner.classes.filter((c) => c.id !== classId),
            seatingPlans: prevPlanner.seatingPlans.filter(
              (p) => p.classId !== classId
            ),
          },
        };
      });
    },
    [commit]
  );

  const togglePinStudentTable = useCallback(
    (classId: string, studentId: string, tableId: string | null) => {
      updatePlanner((p) => ({
        ...p,
        classes: p.classes.map((cls) => {
          if (cls.id !== classId) return cls;
          const nextPinned = { ...(cls.pinnedTables ?? {}) };
          if (tableId === null) {
            delete nextPinned[studentId];
          } else {
            // Remove any other student previously pinned to this exact table
            for (const [sid, tid] of Object.entries(nextPinned)) {
              if (tid === tableId && sid !== studentId) {
                delete nextPinned[sid];
              }
            }
            nextPinned[studentId] = tableId;
          }
          return { ...cls, pinnedTables: nextPinned };
        }),
      }));
    },
    [updatePlanner]
  );

  const generateClassSeatingPlan = useCallback(
    (
      classId: string,
      isoDate: string,
      varietyWeight: number,
      seed?: number
    ): WeeklySeatingPlan | null => {
      const cls = classroomPlanner.classes.find((c) => c.id === classId);
      if (!cls || !cls.classroomId) return null;
      const room = classroomPlanner.classrooms.find((r) => r.id === cls.classroomId);
      if (!room) return null;

      const weekStartDate = getIsoMonday(isoDate);
      const existing = classroomPlanner.seatingPlans.find(
        (p) => p.classId === classId && p.weekStartDate === weekStartDate
      );
      const previousPlans = classroomPlanner.seatingPlans
        .filter((p) => p.classId === classId && p.weekStartDate < weekStartDate)
        .sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate));

      const plan = generateWeeklySeatingPlan({
        schoolClass: cls,
        classroom: room,
        students: classroomPlanner.students,
        weekStartDate,
        varietyWeight,
        previousPlans,
        existingPlanId: existing?.id,
        existingCreatedAt: existing?.createdAt,
        seed,
      });

      updatePlanner((p) => {
        const idx = p.seatingPlans.findIndex(
          (item) => item.classId === classId && item.weekStartDate === weekStartDate
        );
        if (idx === -1) {
          return { ...p, seatingPlans: [...p.seatingPlans, plan] };
        }
        const nextPlans = [...p.seatingPlans];
        nextPlans[idx] = plan;
        return { ...p, seatingPlans: nextPlans };
      });
      return plan;
    },
    [classroomPlanner, updatePlanner]
  );

  const swapOrMoveSeatingAssignment = useCallback(
    (planId: string, sourceStudentId: string, targetTableId: string | null) => {
      updatePlanner((p) => {
        const plan = p.seatingPlans.find((item) => item.id === planId);
        if (!plan) return p;
        const cls = p.classes.find((c) => c.id === plan.classId);
        if (!cls) return p;

        const nextAssignments: Record<string, string> = { ...plan.assignments };
        let sourceTableId: string | null = null;
        for (const [tid, sid] of Object.entries(nextAssignments)) {
          if (sid === sourceStudentId) {
            sourceTableId = tid;
            break;
          }
        }

        if (targetTableId === null) {
          // Move student to unseated bench
          if (sourceTableId) delete nextAssignments[sourceTableId];
        } else {
          const targetStudentId = nextAssignments[targetTableId];
          if (targetStudentId === sourceStudentId) return p;
          if (sourceTableId) {
            delete nextAssignments[sourceTableId];
          }
          nextAssignments[targetTableId] = sourceStudentId;
          if (targetStudentId && sourceTableId) {
            nextAssignments[sourceTableId] = targetStudentId;
          }
        }

        const enrolledIds = new Set(cls.studentIds);
        const enrolledStudents = p.students.filter((s) => enrolledIds.has(s.id));
        const previousPlans = p.seatingPlans
          .filter(
            (item) =>
              item.classId === plan.classId &&
              item.weekStartDate < plan.weekStartDate
          )
          .sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate));

        const summary = evaluateSeatingPlan({
          assignments: nextAssignments,
          layoutSnapshot: plan.layoutSnapshot,
          students: enrolledStudents,
          previousPlans,
        });

        // Also sync snapshot if classroom tables still exist unchanged
        const updatedPlan: WeeklySeatingPlan = {
          ...plan,
          assignments: nextAssignments,
          layoutSnapshot: plan.layoutSnapshot ?? createLayoutSnapshot(p.classrooms[0]),
          summary,
          updatedAt: new Date().toISOString(),
        };

        return {
          ...p,
          seatingPlans: p.seatingPlans.map((item) =>
            item.id === planId ? updatedPlan : item
          ),
        };
      });
    },
    [updatePlanner]
  );

  const deleteSeatingPlan = useCallback(
    (planId: string) => {
      updatePlanner((p) => ({
        ...p,
        seatingPlans: p.seatingPlans.filter((item) => item.id !== planId),
      }));
    },
    [updatePlanner]
  );

  const undo = useCallback(() => {
    setHistory((h) => {
      if (h.past.length === 0) return h;
      const previous = h.past[h.past.length - 1];
      return {
        past: h.past.slice(0, -1),
        present: previous,
        future: [h.present, ...h.future.slice(0, MAX_HISTORY - 1)],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((h) => {
      if (h.future.length === 0) return h;
      const next = h.future[0];
      return {
        past: [...h.past.slice(-(MAX_HISTORY - 1)), h.present],
        present: next,
        future: h.future.slice(1),
      };
    });
  }, []);

  return {
    schedules: state.schedules,
    activeSchedule,
    activeScheduleId: state.activeScheduleId,
    settings,
    classroomPlanner,
    updateSettings,
    resetSettings,
    storageInfo,
    dismissMigratedNotice,
    selectSchedule,
    createSchedule,
    updateSchedule,
    duplicateSchedule,
    deleteSchedule,
    importSchedule,
    importWorkspaceMerge,
    addModule,
    updateModule,
    toggleModule,
    toggleAllModules,
    setModuleVisibilities,
    deleteModule,
    addEvent,
    updateEvent,
    deleteEvent,
    moveEventToSlot,
    addModuleExam,
    updateModuleExam,
    deleteModuleExam,
    addTeacher,
    updateTeacher,
    deleteTeacher,
    addStudent,
    addStudentsBatch,
    updateStudent,
    deleteStudent,
    addClassroom,
    updateClassroom,
    resizeClassroom,
    applyPresetToClassroom,
    duplicateClassroom,
    deleteClassroom,
    addSchoolClass,
    updateSchoolClass,
    deleteSchoolClass,
    togglePinStudentTable,
    generateClassSeatingPlan,
    swapOrMoveSeatingAssignment,
    deleteSeatingPlan,
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  };
}
