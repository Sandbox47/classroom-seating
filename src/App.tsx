import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { EVENT_KIND_MAP } from './constants/colors';
import { ExamOverview } from './components/ExamOverview';
import { Header } from './components/Header';
import { ModuleSidebar } from './components/ModuleSidebar';
import { QuickPlaceBar } from './components/QuickPlaceBar';
import {
  TimetableGrid,
  type TimetableFilterState,
} from './components/TimetableGrid';
import { ClassroomWorkspace } from './components/classroom/ClassroomWorkspace';
import { CalendarExportModal } from './components/modals/CalendarExportModal';
import { DuplicateScheduleModal } from './components/modals/DuplicateScheduleModal';
import { EventModal, type EventModalDraft } from './components/modals/EventModal';
import { ExamModal, type ExamModalDraft } from './components/modals/ExamModal';
import { LegalModal, type LegalTab } from './components/modals/LegalModal';
import { ModuleModal } from './components/modals/ModuleModal';
import { OptimizerModal } from './components/modals/OptimizerModal';
import { ScheduleWizardModal } from './components/modals/ScheduleWizardModal';
import { SeatingPlanModal } from './components/modals/SeatingPlanModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { useSchedules } from './hooks/useSchedules';
import type {
  AppView,
  DayOfWeek,
  ModuleItem,
  QuickPlaceState,
  TimeSlot,
} from './types/schedule';
import {
  computeExamGaps,
  computeExamSummary,
  getActiveExams,
} from './utils/exams';
import type { OptimizerScope } from './utils/optimizer';
import { exportScheduleToIcs } from './utils/icsExport';
import {
  computeScheduleLayout,
  createClassroomConflictEvaluator,
} from './utils/overlap';
import { exportExamsToPdf, exportScheduleToPdf } from './utils/pdfExport';
import {
  THEME_STORAGE_KEY,
  exportScheduleJson,
  exportWorkspaceJson,
  parseImportedData,
} from './utils/storage';
import { getTodayIsoDate } from './utils/weekDates';

type ScheduleModalState = { mode: 'create' | 'edit' } | null;
type ModuleModalState =
  | { mode: 'create' }
  | { mode: 'edit'; module: ModuleItem }
  | null;

export function App() {
  const {
    schedules,
    activeSchedule,
    activeScheduleId,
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
    canUndo,
    canRedo,
  } = useSchedules();

  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const darkMode =
    settings.theme === 'dark' ||
    (settings.theme === 'system' && systemPrefersDark);

  const [activeView, setActiveView] = useState<AppView>('timetable');
  const [sidebarOpenMobile, setSidebarOpenMobile] = useState(false);
  const [quickPlace, setQuickPlace] = useState<QuickPlaceState>(null);

  const [scheduleModal, setScheduleModal] = useState<ScheduleModalState>(null);
  const [moduleModal, setModuleModal] = useState<ModuleModalState>(null);
  const [eventModalDraft, setEventModalDraft] = useState<EventModalDraft | null>(
    null
  );
  const [examModalDraft, setExamModalDraft] = useState<ExamModalDraft | null>(null);
  const [optimizerScope, setOptimizerScope] = useState<OptimizerScope | null>(null);
  const [calendarExportOpen, setCalendarExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [timetableDateIso, setTimetableDateIso] = useState<string>(() =>
    getTodayIsoDate()
  );
  const [timetableFilter, setTimetableFilter] = useState<TimetableFilterState>({
    kind: 'all',
    id: '',
  });
  const [seatingModalTarget, setSeatingModalTarget] = useState<{
    classId: string;
    dateIso: string;
  } | null>(null);
  const [classroomFocus, setClassroomFocus] = useState<{
    classId: string;
    dateIso: string;
  } | null>(null);
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (storageInfo.migratedNotice) {
      showToast('Saved your existing schedule(s) to schedulus-data.json');
      dismissMigratedNotice();
    }
  }, [storageInfo.migratedNotice, dismissMigratedNotice, showToast]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [darkMode]);

  // Clear quickPlace if active schedule changes or quickPlace module no longer exists
  useEffect(() => {
    if (!quickPlace || !activeSchedule) return;
    if (!activeSchedule.modules.some((m) => m.id === quickPlace.moduleId)) {
      setQuickPlace(null);
    }
  }, [activeSchedule, quickPlace]);

  // Global keyboard shortcuts (Esc, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (seatingModalTarget) {
          setSeatingModalTarget(null);
          return;
        }
        if (duplicateModalOpen) {
          setDuplicateModalOpen(false);
          return;
        }
        if (legalTab) {
          setLegalTab(null);
          return;
        }
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        if (calendarExportOpen) {
          setCalendarExportOpen(false);
          return;
        }
        if (optimizerScope) {
          setOptimizerScope(null);
          return;
        }
        if (examModalDraft) {
          setExamModalDraft(null);
          return;
        }
        if (eventModalDraft) {
          setEventModalDraft(null);
          return;
        }
        if (moduleModal) {
          setModuleModal(null);
          return;
        }
        if (scheduleModal) {
          setScheduleModal(null);
          return;
        }
        if (quickPlace) {
          setQuickPlace(null);
          return;
        }
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      const isEditingText =
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (isEditingText) return;

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (canRedo) {
            redo();
            showToast('Redone');
          }
        } else if (canUndo) {
          undo();
          showToast('Undone');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    seatingModalTarget,
    duplicateModalOpen,
    legalTab,
    settingsOpen,
    calendarExportOpen,
    optimizerScope,
    examModalDraft,
    eventModalDraft,
    moduleModal,
    scheduleModal,
    quickPlace,
    canUndo,
    canRedo,
    undo,
    redo,
    showToast,
  ]);

  const visibleEvents = useMemo(() => {
    if (!activeSchedule) return [];
    const moduleMap = new Map(activeSchedule.modules.map((m) => [m.id, m]));
    const classById = new Map(classroomPlanner.classes.map((c) => [c.id, c]));

    return activeSchedule.events.filter((evt) => {
      if (!evt.moduleId) return timetableFilter.kind === 'all';
      const mod = moduleMap.get(evt.moduleId);
      if (!mod?.visible) return false;

      if (timetableFilter.kind === 'all' || !timetableFilter.id) return true;
      const cls = mod.classId ? classById.get(mod.classId) : undefined;
      if (!cls) return false;

      if (timetableFilter.kind === 'teacher') {
        return cls.teacherId === timetableFilter.id;
      }
      if (timetableFilter.kind === 'room') {
        return cls.classroomId === timetableFilter.id;
      }
      if (timetableFilter.kind === 'student') {
        return cls.studentIds.includes(timetableFilter.id);
      }
      return true;
    });
  }, [activeSchedule, classroomPlanner.classes, timetableFilter]);

  const conflictEvaluator = useMemo(
    () =>
      activeSchedule
        ? createClassroomConflictEvaluator(activeSchedule, classroomPlanner)
        : undefined,
    [activeSchedule, classroomPlanner]
  );

  const layout = useMemo(
    () => computeScheduleLayout(visibleEvents, conflictEvaluator),
    [visibleEvents, conflictEvaluator]
  );

  const examSummary = useMemo(() => {
    if (!activeSchedule) {
      return { totalActiveExams: 0, sameDayCollisionCount: 0 };
    }
    const active = getActiveExams(activeSchedule);
    const gaps = computeExamGaps(active, settings.prepThresholds);
    return computeExamSummary(activeSchedule, active, gaps);
  }, [activeSchedule, settings.prepThresholds]);

  const quickPlaceModule = useMemo(() => {
    if (!quickPlace || !activeSchedule) return null;
    return (
      activeSchedule.modules.find((m) => m.id === quickPlace.moduleId) ?? null
    );
  }, [quickPlace, activeSchedule]);

  const handleChangeView = (view: AppView) => {
    if (view !== 'timetable') {
      setQuickPlace(null);
    }
    setActiveView(view);
  };

  const handleQuickDropInSlot = (day: DayOfWeek, slot: TimeSlot) => {
    if (!quickPlace || !quickPlaceModule) return;
    addEvent({
      moduleId: quickPlaceModule.id,
      title: quickPlaceModule.name,
      kind: quickPlace.kind,
      day,
      startMinutes: slot.startMinutes,
      endMinutes: slot.endMinutes,
      slotId: slot.id,
      location: quickPlace.defaultLocation,
      notes: '',
    });
    if (!quickPlaceModule.visible) {
      toggleModule(quickPlaceModule.id);
    }
    showToast(
      `Added ${quickPlaceModule.shortCode || quickPlaceModule.name} (${EVENT_KIND_MAP[quickPlace.kind].label})`
    );
  };

  const handleDropModuleInSlot = (
    moduleId: string,
    day: DayOfWeek,
    slot: TimeSlot
  ) => {
    if (!activeSchedule) return;
    const mod = activeSchedule.modules.find((m) => m.id === moduleId);
    if (!mod) return;
    addEvent({
      moduleId: mod.id,
      title: mod.name,
      kind: 'lecture',
      day,
      startMinutes: slot.startMinutes,
      endMinutes: slot.endMinutes,
      slotId: slot.id,
      location: '',
      notes: '',
    });
    if (!mod.visible) {
      toggleModule(mod.id);
    }
    showToast(`Dropped ${mod.shortCode || mod.name} into ${slot.label}`);
  };

  const handleMoveEventToSlot = (
    eventId: string,
    day: DayOfWeek,
    slot: TimeSlot
  ) => {
    moveEventToSlot(eventId, day, slot);
    showToast(`Moved event to ${slot.label}`);
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseImportedData(text);
      if (parsed.kind === 'workspace') {
        const count = importWorkspaceMerge(parsed.state);
        showToast(`Imported ${count} schedule${count === 1 ? '' : 's'}`);
      } else {
        importSchedule(parsed.schedule, parsed.bundle);
        showToast(`Imported "${parsed.schedule.name}"`);
      }
    } catch {
      showToast('Failed to import schedule JSON file');
    }
  };

  const handleExportPdf = () => {
    if (!activeSchedule) return;
    if (activeView === 'exams') {
      exportExamsToPdf(activeSchedule, settings);
      showToast('Exam overview PDF exported');
    } else {
      exportScheduleToPdf(activeSchedule, settings);
      showToast('Timetable PDF exported');
    }
  };

  const legalFooter = (
    <footer className="sticky left-0 shrink-0 px-3 sm:px-5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <nav
        aria-label="Legal and licenses"
        className="mx-auto flex max-w-[1440px] items-center justify-center gap-3 border-t border-slate-200/70 dark:border-slate-800/80 pt-3 text-[11px] text-slate-400 dark:text-slate-500"
      >
        <button
          type="button"
          onClick={() => setLegalTab('privacy')}
          className="hover:text-slate-700 dark:hover:text-slate-200 hover:underline transition-colors"
        >
          Privacy Policy
        </button>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
          ·
        </span>
        <button
          type="button"
          onClick={() => setLegalTab('impressum')}
          className="hover:text-slate-700 dark:hover:text-slate-200 hover:underline transition-colors"
        >
          Legal Notice
        </button>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
          ·
        </span>
        <button
          type="button"
          onClick={() => setLegalTab('licenses')}
          className="hover:text-slate-700 dark:hover:text-slate-200 hover:underline transition-colors"
        >
          Licenses
        </button>
      </nav>
    </footer>
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <Header
        schedules={schedules}
        activeSchedule={activeSchedule}
        activeView={activeView}
        activeExamCount={examSummary.totalActiveExams}
        sameDayExamCollisions={examSummary.sameDayCollisionCount}
        conflicts={layout.conflicts}
        storageInfo={storageInfo}
        timeFormat={settings.timeFormat}
        canUndo={canUndo}
        canRedo={canRedo}
        onChangeView={handleChangeView}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleSidebar={() => setSidebarOpenMobile((o) => !o)}
        onSelectSchedule={(id) => {
          setQuickPlace(null);
          setTimetableFilter({ kind: 'all', id: '' });
          selectSchedule(id);
        }}
        onNewSchedule={() => setScheduleModal({ mode: 'create' })}
        onEditSchedule={() => setScheduleModal({ mode: 'edit' })}
        onDuplicateSchedule={() => {
          if (!activeSchedule) return;
          const classCount = classroomPlanner.classes.filter(
            (c) => c.scheduleId === activeSchedule.id
          ).length;
          if (classCount > 0) {
            setDuplicateModalOpen(true);
            return;
          }
          const dup = duplicateSchedule(activeSchedule.id);
          if (dup) showToast(`Duplicated "${dup.name}"`);
        }}
        onDeleteSchedule={(id) => {
          deleteSchedule(id);
          showToast('Schedule deleted');
        }}
        onExportJson={() => {
          if (activeSchedule) {
            exportScheduleJson(activeSchedule, classroomPlanner);
            showToast('Schedule backup downloaded');
          }
        }}
        onExportWorkspace={() => {
          exportWorkspaceJson({
            schedules,
            activeScheduleId,
            settings,
            classroomPlanner,
          });
          showToast('Exported all schedules to schedulus-data.json');
        }}
        onImportJson={handleImportJson}
        onUndo={() => {
          undo();
          showToast('Undone');
        }}
        onRedo={() => {
          redo();
          showToast('Redone');
        }}
        onOptimize={() => setOptimizerScope('all')}
        onAutoResolveConflicts={() => setOptimizerScope('active-only')}
        onAddCustomEvent={() => setEventModalDraft({ customMode: true })}
        onAddExam={() => setExamModalDraft({})}
        onExportPdf={handleExportPdf}
        onExportCalendar={() => setCalendarExportOpen(true)}
        onSelectEvent={(evt) => setEventModalDraft({ event: evt })}
      />

      {activeSchedule ? (
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {activeView !== 'classroom' && (
            <ModuleSidebar
              schedule={activeSchedule}
              settings={settings}
              activeView={activeView}
              quickPlace={quickPlace}
              isOpenMobile={sidebarOpenMobile}
              onCloseMobile={() => setSidebarOpenMobile(false)}
              onSetQuickPlace={setQuickPlace}
              onToggleModule={toggleModule}
              onToggleAllModules={toggleAllModules}
              onAddModule={() => setModuleModal({ mode: 'create' })}
              onEditModule={(mod) => setModuleModal({ mode: 'edit', module: mod })}
              onDeleteModule={(id) => {
                deleteModule(id);
                showToast('Module deleted');
              }}
              onEditEvent={(evt) => setEventModalDraft({ event: evt })}
            />
          )}

          <main className="flex flex-1 flex-col min-w-0 min-h-0">
            {activeView === 'timetable' && quickPlace && quickPlaceModule && (
              <QuickPlaceBar
                quickPlace={quickPlace}
                module={quickPlaceModule}
                onChange={setQuickPlace}
                onExit={() => setQuickPlace(null)}
              />
            )}

            <div className="flex-1 overflow-auto bg-slate-50/70 dark:bg-slate-950">
              <div className="flex min-h-full flex-col">
                <div className="flex-1">
                  {activeView === 'timetable' ? (
                    <TimetableGrid
                      schedule={activeSchedule}
                      settings={settings}
                      layout={layout}
                      visibleEvents={visibleEvents}
                      quickPlace={quickPlace}
                      darkMode={darkMode}
                      classroomPlanner={classroomPlanner}
                      selectedDateIso={timetableDateIso}
                      filter={timetableFilter}
                      onChangeDate={setTimetableDateIso}
                      onChangeFilter={setTimetableFilter}
                      onOpenSeatingPlan={(classId, dateIso) =>
                        setSeatingModalTarget({ classId, dateIso })
                      }
                      onQuickDropInSlot={handleQuickDropInSlot}
                      onClickEmptySlot={(day, slot) =>
                        setEventModalDraft({
                          day,
                          slotId: slot.id,
                          startMinutes: slot.startMinutes,
                          endMinutes: slot.endMinutes,
                          customMode: false,
                        })
                      }
                      onClickEvent={(evt, columnDateIso) =>
                        setEventModalDraft({ event: evt, columnDateIso })
                      }
                      onDeleteEvent={(eventId) => {
                        deleteEvent(eventId);
                        showToast('Event removed');
                      }}
                      onDropModuleInSlot={handleDropModuleInSlot}
                      onMoveEventToSlot={handleMoveEventToSlot}
                      onEditTimeSlots={() => setScheduleModal({ mode: 'edit' })}
                      onAddCustomEvent={() => setEventModalDraft({ customMode: true })}
                    />
                  ) : activeView === 'exams' ? (
                    <ExamOverview
                      schedule={activeSchedule}
                      settings={settings}
                      darkMode={darkMode}
                      onAddExam={(defaultDate, moduleId) =>
                        setExamModalDraft({ defaultDate, moduleId })
                      }
                      onEditExam={(mod, exam) =>
                        setExamModalDraft({ moduleId: mod.id, exam })
                      }
                      onEditModule={(mod) =>
                        setModuleModal({ mode: 'edit', module: mod })
                      }
                    />
                  ) : (
                    <ClassroomWorkspace
                      schedule={activeSchedule}
                      settings={settings}
                      planner={classroomPlanner}
                      focusClassId={classroomFocus?.classId}
                      focusDateIso={classroomFocus?.dateIso}
                      onAddTeacher={addTeacher}
                      onUpdateTeacher={updateTeacher}
                      onDeleteTeacher={deleteTeacher}
                      onAddStudent={addStudent}
                      onAddStudentsBatch={addStudentsBatch}
                      onUpdateStudent={updateStudent}
                      onDeleteStudent={deleteStudent}
                      onAddClassroom={addClassroom}
                      onUpdateClassroom={updateClassroom}
                      onResizeClassroom={resizeClassroom}
                      onApplyPreset={applyPresetToClassroom}
                      onDuplicateClassroom={duplicateClassroom}
                      onDeleteClassroom={deleteClassroom}
                      onAddClass={addSchoolClass}
                      onUpdateClass={updateSchoolClass}
                      onDeleteClass={deleteSchoolClass}
                      onTogglePin={togglePinStudentTable}
                      onGeneratePlan={generateClassSeatingPlan}
                      onSwapStudent={swapOrMoveSeatingAssignment}
                      onDeletePlan={deleteSeatingPlan}
                      onNotify={showToast}
                    />
                  )}
                </div>
                {legalFooter}
              </div>
            </div>
          </main>
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-auto bg-slate-50/70 dark:bg-slate-950">
          <div className="flex min-h-full flex-col">
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 max-w-md shadow-xs">
                <CalendarPlus className="mx-auto h-9 w-9 text-slate-400 mb-3" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  No Schedules Yet
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Create your first semester schedule and configure your university time slots.
                </p>
                <button
                  type="button"
                  onClick={() => setScheduleModal({ mode: 'create' })}
                  className="mt-4 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900"
                >
                  Create Schedule
                </button>
              </div>
            </div>
            {legalFooter}
          </div>
        </div>
      )}

      {/* Modals */}
      {scheduleModal && (
        <ScheduleWizardModal
          mode={scheduleModal.mode}
          weekStartsOn={settings.weekStartsOn}
          initialSchedule={
            scheduleModal.mode === 'edit' ? activeSchedule ?? undefined : undefined
          }
          onSubmit={(data) => {
            if (scheduleModal.mode === 'create') {
              const created = createSchedule(data);
              setQuickPlace(null);
              showToast(`Created "${created.name}"`);
            } else if (activeSchedule) {
              updateSchedule(activeSchedule.id, data);
              showToast('Schedule updated');
            }
            setScheduleModal(null);
          }}
          onClose={() => setScheduleModal(null)}
        />
      )}

      {moduleModal && activeSchedule && (
        <ModuleModal
          mode={moduleModal.mode}
          settings={settings}
          initialModule={
            moduleModal.mode === 'edit' ? moduleModal.module : undefined
          }
          moduleEvents={
            moduleModal.mode === 'edit'
              ? activeSchedule.events.filter(
                  (e) => e.moduleId === moduleModal.module.id
                )
              : []
          }
          onSubmit={(data) => {
            if (moduleModal.mode === 'create') {
              const created = addModule(data);
              if (activeView === 'timetable') {
                setQuickPlace({
                  moduleId: created.id,
                  kind: 'lecture',
                  defaultLocation: '',
                });
                showToast(`Added "${created.name}" — click slots to place!`);
              } else {
                showToast(`Added "${created.name}"`);
              }
            } else {
              updateModule(moduleModal.module.id, data);
              showToast('Module updated');
            }
            setModuleModal(null);
          }}
          onEditEvent={(evt) => {
            setModuleModal(null);
            setEventModalDraft({ event: evt });
          }}
          onDeleteEvent={(eventId) => {
            deleteEvent(eventId);
            showToast('Session removed');
          }}
          onClose={() => setModuleModal(null)}
        />
      )}

      {eventModalDraft && activeSchedule && (
        <EventModal
          schedule={activeSchedule}
          settings={settings}
          draft={eventModalDraft}
          onOpenSeatingPlan={(classId, dateIso) => {
            setEventModalDraft(null);
            setSeatingModalTarget({
              classId,
              dateIso: dateIso ?? timetableDateIso,
            });
          }}
          onSave={(data) => {
            if (eventModalDraft.event) {
              updateEvent(eventModalDraft.event.id, data);
              showToast('Event updated');
            } else {
              addEvent(data);
              showToast('Event added');
            }
            setEventModalDraft(null);
          }}
          onDelete={(eventId) => {
            deleteEvent(eventId);
            setEventModalDraft(null);
            showToast('Event deleted');
          }}
          onAddModuleExam={(modId, exam) => {
            addModuleExam(modId, exam);
            showToast('Exam date added');
          }}
          onDeleteModuleExam={(modId, examId) => {
            deleteModuleExam(modId, examId);
            showToast('Exam date removed');
          }}
          onClose={() => setEventModalDraft(null)}
        />
      )}

      {examModalDraft && activeSchedule && (
        <ExamModal
          schedule={activeSchedule}
          draft={examModalDraft}
          onSave={(targetModuleId, data, originalModuleId, examId) => {
            if (examId && originalModuleId) {
              updateModuleExam(originalModuleId, examId, data, targetModuleId);
              showToast('Exam updated');
            } else {
              addModuleExam(targetModuleId, data);
              showToast('Exam added');
            }
            setExamModalDraft(null);
          }}
          onDelete={(modId, examId) => {
            deleteModuleExam(modId, examId);
            setExamModalDraft(null);
            showToast('Exam deleted');
          }}
          onClose={() => setExamModalDraft(null)}
        />
      )}

      {optimizerScope && activeSchedule && (
        <OptimizerModal
          schedule={activeSchedule}
          settings={settings}
          initialScope={optimizerScope}
          onApply={(visibleIds) => {
            setModuleVisibilities(visibleIds);
            setOptimizerScope(null);
            showToast(
              `Applied optimal plan (${visibleIds.size} module${visibleIds.size === 1 ? '' : 's'})`
            );
          }}
          onClose={() => setOptimizerScope(null)}
        />
      )}

      {calendarExportOpen && activeSchedule && (
        <CalendarExportModal
          schedule={activeSchedule}
          settings={settings}
          activeView={activeView}
          onExport={(options) => {
            exportScheduleToIcs(activeSchedule, options);
            setCalendarExportOpen(false);
            showToast('Calendar (.ics) exported');
          }}
          onClose={() => setCalendarExportOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onUpdate={updateSettings}
          onReset={() => {
            resetSettings();
            showToast('Settings reset to defaults');
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {legalTab && (
        <LegalModal initialTab={legalTab} onClose={() => setLegalTab(null)} />
      )}

      {seatingModalTarget && (
        <SeatingPlanModal
          classId={seatingModalTarget.classId}
          dateIso={seatingModalTarget.dateIso}
          planner={classroomPlanner}
          settings={settings}
          onGeneratePlan={generateClassSeatingPlan}
          onSwapStudent={swapOrMoveSeatingAssignment}
          onTogglePin={togglePinStudentTable}
          onOpenInWorkspace={(classId, dateIso) => {
            setClassroomFocus({ classId, dateIso });
            setActiveView('classroom');
          }}
          onNotify={showToast}
          onClose={() => setSeatingModalTarget(null)}
        />
      )}

      {duplicateModalOpen && activeSchedule && (
        <DuplicateScheduleModal
          source={activeSchedule}
          classCount={
            classroomPlanner.classes.filter(
              (c) => c.scheduleId === activeSchedule.id
            ).length
          }
          onConfirm={(options) => {
            const dup = duplicateSchedule(activeSchedule.id, options);
            setDuplicateModalOpen(false);
            if (dup) showToast(`Duplicated "${dup.name}"`);
          }}
          onClose={() => setDuplicateModalOpen(false)}
        />
      )}

      {/* Subtle Toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-[max(1rem,env(safe-area-inset-bottom))] inset-x-4 sm:inset-x-auto sm:right-4 z-50 rounded-xl bg-slate-900 dark:bg-slate-100 px-3.5 py-2 text-center sm:text-left text-xs font-medium text-white dark:text-slate-900 shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

export default App;
