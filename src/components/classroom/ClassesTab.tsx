import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileText,
  FlipVertical2,
  Pencil,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { DAYS_OF_WEEK, MODULE_COLORS, MODULE_COLOR_ORDER } from '../../constants/colors';
import type { SchoolClassInput, SchoolClassSlotInput } from '../../hooks/useSchedules';
import type {
  Classroom,
  ClassroomPerspective,
  SchoolClass,
  StudentProfile,
  TeacherProfile,
  WeeklySeatingPlan,
} from '../../types/classroom';
import type {
  AppSettings,
  DayOfWeek,
  ModuleColorId,
  Schedule,
} from '../../types/schedule';
import { countStudentSeats } from '../../utils/classroomGeometry';
import { exportSeatingPlanToPdf } from '../../utils/seatingPdfExport';
import { formatTimeRange, minutesToTime, timeToMinutes } from '../../utils/time';
import {
  addDaysToIsoDate,
  findSeatingPlanForDate,
  formatReadableDate,
  formatWeekRange,
  getIsoMonday,
  getTodayIsoDate,
} from '../../utils/weekDates';
import { RoomGridCanvas } from './RoomGridCanvas';

interface ClassesTabProps {
  schedule: Schedule;
  settings: AppSettings;
  teachers: TeacherProfile[];
  students: StudentProfile[];
  classrooms: Classroom[];
  classes: SchoolClass[];
  seatingPlans: WeeklySeatingPlan[];
  focusClassId?: string | null;
  focusDateIso?: string | null;
  onAddClass: (input: SchoolClassInput) => SchoolClass | null;
  onUpdateClass: (classId: string, input: SchoolClassInput) => void;
  onDeleteClass: (classId: string) => void;
  onTogglePin: (classId: string, studentId: string, tableId: string | null) => void;
  onGeneratePlan: (
    classId: string,
    isoDate: string,
    varietyWeight: number,
    seed?: number
  ) => WeeklySeatingPlan | null;
  onSwapStudent: (
    planId: string,
    sourceStudentId: string,
    targetTableId: string | null
  ) => void;
  onDeletePlan: (planId: string) => void;
  onAddStudentsBatch: (names: string[], enrollClassId?: string | null) => StudentProfile[];
  onNotify: (msg: string) => void;
}

export function ClassesTab({
  schedule,
  settings,
  teachers,
  students,
  classrooms,
  classes,
  seatingPlans,
  focusClassId,
  focusDateIso,
  onAddClass,
  onUpdateClass,
  onDeleteClass,
  onTogglePin,
  onGeneratePlan,
  onSwapStudent,
  onDeletePlan,
  onAddStudentsBatch,
  onNotify,
}: ClassesTabProps) {
  const scheduleClasses = useMemo(
    () => classes.filter((c) => c.scheduleId === schedule.id),
    [classes, schedule.id]
  );

  const [selectedClassId, setSelectedClassId] = useState<string | null>(
    () => focusClassId ?? scheduleClasses[0]?.id ?? null
  );
  const [selectedDateIso, setSelectedDateIso] = useState<string>(
    () => focusDateIso ?? getTodayIsoDate()
  );
  const [varietyWeight, setVarietyWeight] = useState(50);
  const [perspective, setPerspective] = useState<ClassroomPerspective>('front-top');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [hoveredStudentId, setHoveredStudentId] = useState<string | null>(null);
  const [seedCounter, setSeedCounter] = useState(1);

  const [classModal, setClassModal] = useState<
    { mode: 'create' } | { mode: 'edit'; schoolClass: SchoolClass } | null
  >(null);

  useEffect(() => {
    if (focusClassId) setSelectedClassId(focusClassId);
  }, [focusClassId]);

  useEffect(() => {
    if (focusDateIso) setSelectedDateIso(focusDateIso);
  }, [focusDateIso]);

  const activeClass = useMemo(
    () =>
      scheduleClasses.find((c) => c.id === selectedClassId) ??
      scheduleClasses[0] ??
      null,
    [scheduleClasses, selectedClassId]
  );

  const teacherById = useMemo(
    () => new Map(teachers.map((t) => [t.id, t])),
    [teachers]
  );
  const roomById = useMemo(
    () => new Map(classrooms.map((r) => [r.id, r])),
    [classrooms]
  );
  const studentsById = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );

  const activeRoom = activeClass?.classroomId
    ? roomById.get(activeClass.classroomId) ?? null
    : null;
  const activeTeacher = activeClass?.teacherId
    ? teacherById.get(activeClass.teacherId) ?? null
    : null;

  const lookup = useMemo(() => {
    if (!activeClass) return null;
    return findSeatingPlanForDate(seatingPlans, activeClass.id, selectedDateIso);
  }, [seatingPlans, activeClass, selectedDateIso]);

  const savedWeeksForClass = useMemo(() => {
    if (!activeClass) return [];
    return seatingPlans
      .filter((p) => p.classId === activeClass.id)
      .sort((a, b) => b.weekStartDate.localeCompare(a.weekStartDate));
  }, [seatingPlans, activeClass]);

  const currentPlan = lookup?.plan ?? null;
  const inspectedStudentId = hoveredStudentId ?? selectedStudentId;
  const inspectedDiag =
    currentPlan && inspectedStudentId
      ? currentPlan.summary.diagnostics[inspectedStudentId]
      : undefined;

  const seatCount = activeRoom ? countStudentSeats(activeRoom) : 0;
  const overCapacity =
    Boolean(activeClass && activeRoom && activeClass.studentIds.length > seatCount);

  const handleGenerate = (bumpSeed: boolean) => {
    if (!activeClass || !activeRoom) return;
    const nextSeed = bumpSeed ? seedCounter + 1 : seedCounter;
    if (bumpSeed) setSeedCounter(nextSeed);
    const created = onGeneratePlan(
      activeClass.id,
      selectedDateIso,
      varietyWeight,
      nextSeed
    );
    if (created) {
      onNotify(
        bumpSeed
          ? `Re-rolled seating plan for week of ${formatReadableDate(created.weekStartDate, { dateFormat: settings.dateFormat })}`
          : `Generated seating plan for week of ${formatReadableDate(created.weekStartDate, { dateFormat: settings.dateFormat })}`
      );
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-4 items-start">
      {/* Left: Classes in active schedule */}
      <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-3.5 py-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Classes ({scheduleClasses.length})
          </h3>
          <button
            type="button"
            onClick={() => setClassModal({ mode: 'create' })}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 px-2.5 py-1 text-xs font-semibold text-white dark:text-slate-900"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
        </div>

        <div className="p-2 space-y-1 max-h-[540px] overflow-y-auto">
          {scheduleClasses.length === 0 ? (
            <div className="p-4 text-center text-xs text-slate-400 space-y-2">
              <p>No classes in this schedule yet.</p>
              <button
                type="button"
                onClick={() => setClassModal({ mode: 'create' })}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                Create First Class
              </button>
            </div>
          ) : (
            scheduleClasses.map((cls) => {
              const theme = MODULE_COLORS[cls.color];
              const isSelected = cls.id === activeClass?.id;
              const teacherName = cls.teacherId
                ? teacherById.get(cls.teacherId)?.name
                : null;
              const roomName = cls.classroomId
                ? roomById.get(cls.classroomId)?.name
                : null;
              const planCount = seatingPlans.filter((p) => p.classId === cls.id).length;

              return (
                <div
                  key={cls.id}
                  onClick={() => {
                    setSelectedClassId(cls.id);
                    setSelectedStudentId(null);
                  }}
                  className={`group rounded-xl border p-2.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: theme.swatchHex }}
                      />
                      <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {cls.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setClassModal({ mode: 'edit', schoolClass: cls });
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
                        title="Edit class"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteClass(cls.id);
                          if (selectedClassId === cls.id) setSelectedClassId(null);
                          onNotify(`Deleted "${cls.name}"`);
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600"
                        title="Delete class"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <div className="mt-1 pl-4.5 text-[10px] text-slate-500 dark:text-slate-400 space-y-0.5">
                    <div className="truncate">
                      {teacherName ?? 'No teacher'} · {roomName ?? 'No room'}
                    </div>
                    <div>
                      {cls.studentIds.length} students · {planCount} week
                      {planCount === 1 ? '' : 's'} saved
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right: Weekly Seating Plan Workspace */}
      {activeClass && lookup ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs p-4 space-y-4">
          {/* Class Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: MODULE_COLORS[activeClass.color].swatchHex }}
                />
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {activeClass.name}
                </h2>
                {activeClass.shortCode && (
                  <span className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">
                    {activeClass.shortCode}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Teacher: <strong className="text-slate-700 dark:text-slate-200">{activeTeacher?.name ?? 'Unassigned'}</strong>
                {' · '}Room:{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {activeRoom ? `${activeRoom.name} (${seatCount} seats)` : 'Unassigned'}
                </strong>
                {' · '}Enrolled:{' '}
                <strong className="text-slate-700 dark:text-slate-200">
                  {activeClass.studentIds.length} students
                </strong>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setClassModal({ mode: 'edit', schoolClass: activeClass })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Class
              </button>
              <button
                type="button"
                onClick={() =>
                  setPerspective((p) =>
                    p === 'front-top' ? 'teacher-pov' : 'front-top'
                  )
                }
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  perspective === 'teacher-pov'
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
                {perspective === 'teacher-pov' ? "Teacher's View" : 'Flip 180°'}
              </button>
              {currentPlan && (
                <button
                  type="button"
                  onClick={() => {
                    exportSeatingPlanToPdf({
                      plan: currentPlan,
                      schoolClass: activeClass,
                      classroom: activeRoom,
                      teacher: activeTeacher,
                      studentsById,
                      perspective,
                      settings,
                    });
                    onNotify('Seating plan PDF exported');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-white dark:text-slate-900"
                >
                  <FileText className="h-3.5 w-3.5" />
                  PDF
                </button>
              )}
            </div>
          </div>

          {overCapacity && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-300/80 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                This class has <strong>{activeClass.studentIds.length}</strong> students, but{' '}
                <strong>{activeRoom?.name}</strong> only has <strong>{seatCount}</strong> student seats.{' '}
                {activeClass.studentIds.length - seatCount} student(s) will remain unseated.
              </span>
            </div>
          )}

          {/* Week Picker + Variety Slider + Generate */}
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDateIso((d) => addDaysToIsoDate(getIsoMonday(d), -7))
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Previous week"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 min-w-[165px] text-center">
                  {formatWeekRange(lookup.weekStartDate, settings.dateFormat)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedDateIso((d) => addDaysToIsoDate(getIsoMonday(d), 7))
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                  title="Next week"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <input
                  type="date"
                  value={selectedDateIso}
                  onChange={(e) => {
                    if (e.target.value) setSelectedDateIso(e.target.value);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setSelectedDateIso(getTodayIsoDate())}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100"
                >
                  Today
                </button>
              </div>

              {savedWeeksForClass.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                    Saved:
                  </span>
                  {savedWeeksForClass.slice(0, 6).map((plan) => (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setSelectedDateIso(plan.weekStartDate)}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium tabular-nums transition-colors ${
                        plan.weekStartDate === lookup.weekStartDate
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {formatReadableDate(plan.weekStartDate, {
                        dateFormat: settings.dateFormat,
                      })}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-slate-200/70 dark:border-slate-700/70">
              <div className="flex flex-1 min-w-[240px] items-center gap-2.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  Preferences
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={varietyWeight}
                  onChange={(e) => setVarietyWeight(Number(e.target.value))}
                  className="flex-1 accent-indigo-600"
                />
                <span className="font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  Weekly Variety ({varietyWeight}%)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!activeRoom}
                  onClick={() => handleGenerate(false)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {currentPlan ? 'Regenerate Plan' : 'Generate Plan'}
                </button>
                {currentPlan && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleGenerate(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100"
                      title="Try a different random seed"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Re-roll
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onDeletePlan(currentPlan.id);
                        onNotify('Deleted seating plan for this week');
                      }}
                      className="rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-1.5 text-rose-600 hover:bg-rose-100"
                      title="Delete this week's plan"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {!activeRoom ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500">
              Assign a classroom to <strong>{activeClass.name}</strong> in &ldquo;Edit Class&rdquo; to generate weekly seating plans.
            </div>
          ) : currentPlan ? (
            <div className="space-y-3">
              {/* Metrics strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Preference Fit
                  </div>
                  <div className="text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {currentPlan.summary.preferenceScorePct}%
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Weekly Variety
                  </div>
                  <div className="text-base font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                    {currentPlan.summary.noveltyScorePct}%
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Moved Seats
                  </div>
                  <div className="text-base font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {lookup.previousPlans.length > 0
                      ? `${currentPlan.summary.changedSeatsCount}/${Object.keys(currentPlan.assignments).length}`
                      : 'First week'}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    Hard Rules
                  </div>
                  <div
                    className={`text-base font-bold tabular-nums ${
                      currentPlan.summary.hardViolationCount > 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {currentPlan.summary.hardViolationCount === 0
                      ? 'All met'
                      : `${currentPlan.summary.hardViolationCount} issue${currentPlan.summary.hardViolationCount === 1 ? '' : 's'}`}
                  </div>
                </div>
              </div>

              {currentPlan.summary.hardViolations.length > 0 && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Unmet hard constraints:
                  </div>
                  <ul className="list-disc pl-5 text-[11px] space-y-0.5">
                    {currentPlan.summary.hardViolations.map((msg) => (
                      <li key={msg}>{msg}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Seating Canvas + Diagnostics */}
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_220px] gap-4 items-start">
                <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3 sm:p-4 overflow-x-auto">
                  <RoomGridCanvas
                    mode="seating"
                    layout={currentPlan.layoutSnapshot}
                    perspective={perspective}
                    assignments={currentPlan.assignments}
                    studentsById={studentsById}
                    teacher={activeTeacher}
                    pinnedTables={activeClass.pinnedTables ?? {}}
                    summary={currentPlan.summary}
                    selectedStudentId={selectedStudentId}
                    hoveredStudentId={hoveredStudentId}
                    onSelectStudent={setSelectedStudentId}
                    onHoverStudent={setHoveredStudentId}
                    onDropStudentOnTable={(sid, tid) =>
                      onSwapStudent(currentPlan.id, sid, tid)
                    }
                    onTogglePin={(sid, tid) => {
                      const currentlyPinned =
                        activeClass.pinnedTables?.[sid] === tid;
                      onTogglePin(activeClass.id, sid, currentlyPinned ? null : tid);
                    }}
                  />
                  <p className="text-[11px] text-slate-400 text-center">
                    Drag students between desks to swap manually, or click two students to swap. Click the lock icon to pin a student across weeks.
                  </p>
                </div>

                {/* Inspector & Unseated Tray */}
                <aside className="space-y-3">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Student Inspector
                    </div>
                    {inspectedStudentId && inspectedDiag ? (
                      <>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {studentsById.get(inspectedStudentId)?.name ?? 'Student'}
                        </div>
                        {inspectedDiag.metNotes.length > 0 && (
                          <ul className="space-y-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                            {inspectedDiag.metNotes.map((n) => (
                              <li key={n}>✓ {n}</li>
                            ))}
                          </ul>
                        )}
                        {inspectedDiag.unmetNotes.length > 0 && (
                          <ul className="space-y-0.5 text-[11px] text-rose-600 dark:text-rose-400">
                            {inspectedDiag.unmetNotes.map((n) => (
                              <li key={n}>! {n}</li>
                            ))}
                          </ul>
                        )}
                        {inspectedDiag.metNotes.length === 0 &&
                          inspectedDiag.unmetNotes.length === 0 && (
                            <p className="text-[11px] text-slate-400">
                              No specific placement constraints.
                            </p>
                          )}
                      </>
                    ) : (
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        Hover or select a seated student to highlight liked (green) and disliked (red) classmates and view rule satisfaction.
                      </p>
                    )}
                  </div>

                  {currentPlan.summary.unseatedStudentIds.length > 0 && (
                    <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 p-3 space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                        Unseated ({currentPlan.summary.unseatedStudentIds.length})
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {currentPlan.summary.unseatedStudentIds.map((sid) => {
                          const st = studentsById.get(sid);
                          if (!st) return null;
                          return (
                            <button
                              key={sid}
                              type="button"
                              draggable
                              onDragStart={(e) => {
                                e.dataTransfer.setData(
                                  'application/json',
                                  JSON.stringify({ type: 'student', studentId: sid })
                                );
                              }}
                              onClick={() =>
                                setSelectedStudentId((prev) =>
                                  prev === sid ? null : sid
                                )
                              }
                              className={`rounded-lg border px-2 py-1 text-[11px] font-medium cursor-grab ${
                                selectedStudentId === sid
                                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                                  : 'border-amber-300 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100'
                              }`}
                            >
                              {st.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </aside>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900 p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No seating plan for this week yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {lookup.previousPlans.length > 0
                  ? `Will rotate away from ${lookup.previousPlans.length} previous week${lookup.previousPlans.length === 1 ? '' : 's'} while respecting preferences.`
                  : 'Will optimize seats using student preferences and social rules.'}
              </p>
              <button
                type="button"
                onClick={() => handleGenerate(false)}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Generate Seating Plan for This Week
              </button>
            </div>
          )}
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Create a class to start planning weekly seating
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Classes link a teacher, enrolled students, a classroom, and weekly schedule slots.
          </p>
          <button
            type="button"
            onClick={() => setClassModal({ mode: 'create' })}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900"
          >
            <Plus className="h-3.5 w-3.5" />
            New Class
          </button>
        </div>
      )}

      {/* Create / Edit Class Modal */}
      {classModal && (
        <ClassFormModal
          schedule={schedule}
          settings={settings}
          teachers={teachers}
          students={students}
          classrooms={classrooms}
          initialClass={
            classModal.mode === 'edit' ? classModal.schoolClass : undefined
          }
          onAddStudentsBatch={onAddStudentsBatch}
          onSubmit={(input) => {
            if (classModal.mode === 'create') {
              const created = onAddClass(input);
              if (created) {
                setSelectedClassId(created.id);
                onNotify(`Created class "${created.name}"`);
              }
            } else {
              onUpdateClass(classModal.schoolClass.id, input);
              onNotify(`Updated class "${input.name}"`);
            }
            setClassModal(null);
          }}
          onClose={() => setClassModal(null)}
        />
      )}
    </div>
  );
}

interface ClassFormModalProps {
  schedule: Schedule;
  settings: AppSettings;
  teachers: TeacherProfile[];
  students: StudentProfile[];
  classrooms: Classroom[];
  initialClass?: SchoolClass;
  onAddStudentsBatch: (names: string[], enrollClassId?: string | null) => StudentProfile[];
  onSubmit: (input: SchoolClassInput) => void;
  onClose: () => void;
}

function ClassFormModal({
  schedule,
  settings,
  teachers,
  students,
  classrooms,
  initialClass,
  onAddStudentsBatch,
  onSubmit,
  onClose,
}: ClassFormModalProps) {
  const [name, setName] = useState(initialClass?.name ?? '');
  const [shortCode, setShortCode] = useState(initialClass?.shortCode ?? '');
  const [color, setColor] = useState<ModuleColorId>(initialClass?.color ?? 'emerald');
  const [teacherId, setTeacherId] = useState<string>(initialClass?.teacherId ?? '');
  const [classroomId, setClassroomId] = useState<string>(
    initialClass?.classroomId ?? ''
  );
  const [studentIds, setStudentIds] = useState<string[]>(
    initialClass?.studentIds ?? []
  );
  const [notes, setNotes] = useState(initialClass?.notes ?? '');
  const [quickStudentName, setQuickStudentName] = useState('');

  const [slots, setSlots] = useState<SchoolClassSlotInput[]>(() => {
    if (initialClass) {
      return schedule.events
        .filter((e) => e.moduleId === initialClass.moduleId)
        .map((e) => ({
          id: e.id,
          day: e.day,
          startMinutes: e.startMinutes,
          endMinutes: e.endMinutes,
          slotId: e.slotId,
          kind: e.kind,
          notes: e.notes,
        }));
    }
    const defaultSlot = schedule.timeSlots[0];
    return [
      {
        day: schedule.activeDays[0] ?? 0,
        startMinutes: defaultSlot?.startMinutes ?? 8 * 60 + 15,
        endMinutes: defaultSlot?.endMinutes ?? 9 * 60 + 45,
        slotId: defaultSlot?.id ?? null,
        kind: 'seminar',
      },
    ];
  });

  const selectedRoom = classroomId
    ? classrooms.find((r) => r.id === classroomId) ?? null
    : null;
  const capacity = selectedRoom ? countStudentSeats(selectedRoom) : 0;

  const toggleStudent = (sid: string) => {
    setStudentIds((prev) =>
      prev.includes(sid) ? prev.filter((id) => id !== sid) : [...prev, sid]
    );
  };

  const handleQuickAddStudent = () => {
    const trimmed = quickStudentName.trim();
    if (!trimmed) return;
    const created = onAddStudentsBatch([trimmed], null);
    if (created.length > 0) {
      setStudentIds((prev) => [...prev, created[0].id]);
    }
    setQuickStudentName('');
  };

  const addSlotRow = () => {
    const defaultSlot = schedule.timeSlots[0];
    setSlots((prev) => [
      ...prev,
      {
        day: schedule.activeDays[0] ?? 0,
        startMinutes: defaultSlot?.startMinutes ?? 10 * 60,
        endMinutes: defaultSlot?.endMinutes ?? 11 * 60 + 30,
        slotId: defaultSlot?.id ?? null,
        kind: 'seminar',
      },
    ]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {initialClass ? `Edit Class: ${initialClass.name}` : 'Create New Class'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Class Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. German: A2"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Short Code
              </label>
              <input
                type="text"
                value={shortCode}
                onChange={(e) => setShortCode(e.target.value)}
                placeholder="DE-A2"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Color palette */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
              Timetable Color
            </label>
            <div className="flex flex-wrap gap-1.5">
              {MODULE_COLOR_ORDER.map((cid) => (
                <button
                  key={cid}
                  type="button"
                  onClick={() => setColor(cid)}
                  className={`h-6 w-6 rounded-full transition-transform ${
                    color === cid ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100 scale-110' : ''
                  }`}
                  style={{ backgroundColor: MODULE_COLORS[cid].swatchHex }}
                  title={MODULE_COLORS[cid].label}
                />
              ))}
            </div>
          </div>

          {/* Teacher & Classroom */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Teacher
              </label>
              <select
                value={teacherId}
                onChange={(e) => setTeacherId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs"
              >
                <option value="">Unassigned</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Classroom
              </label>
              <select
                value={classroomId}
                onChange={(e) => setClassroomId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-2 text-xs"
              >
                <option value="">Unassigned</option>
                {classrooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({countStudentSeats(r)} seats)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedRoom && studentIds.length > capacity && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>
                Capacity warning: {studentIds.length} students enrolled, {capacity} seats available in {selectedRoom.name}.
              </span>
            </div>
          )}

          {/* Weekly Time Slots */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Weekly Time Slots ({slots.length})
              </label>
              <button
                type="button"
                onClick={addSlotRow}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="h-3 w-3" />
                Add Slot
              </button>
            </div>
            <div className="space-y-1.5">
              {slots.map((slot, idx) => (
                <div
                  key={slot.id ?? `new-${idx}`}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-2"
                >
                  <select
                    value={slot.day}
                    onChange={(e) => {
                      const day = Number(e.target.value) as DayOfWeek;
                      setSlots((prev) =>
                        prev.map((s, i) => (i === idx ? { ...s, day } : s))
                      );
                    }}
                    className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d.index} value={d.index}>
                        {d.full}
                      </option>
                    ))}
                  </select>

                  {schedule.timeSlots.length > 0 && (
                    <select
                      value={slot.slotId ?? '__custom__'}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__custom__') {
                          setSlots((prev) =>
                            prev.map((s, i) => (i === idx ? { ...s, slotId: null } : s))
                          );
                        } else {
                          const ts = schedule.timeSlots.find((t) => t.id === val);
                          if (ts) {
                            setSlots((prev) =>
                              prev.map((s, i) =>
                                i === idx
                                  ? {
                                      ...s,
                                      slotId: ts.id,
                                      startMinutes: ts.startMinutes,
                                      endMinutes: ts.endMinutes,
                                    }
                                  : s
                              )
                            );
                          }
                        }
                      }}
                      className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                    >
                      {schedule.timeSlots.map((ts) => (
                        <option key={ts.id} value={ts.id}>
                          {ts.label} (
                          {formatTimeRange(
                            ts.startMinutes,
                            ts.endMinutes,
                            settings.timeFormat
                          )}
                          )
                        </option>
                      ))}
                      <option value="__custom__">Custom time...</option>
                    </select>
                  )}

                  {slot.slotId === null && (
                    <div className="flex items-center gap-1">
                      <input
                        type="time"
                        value={minutesToTime(slot.startMinutes)}
                        onChange={(e) => {
                          const mins = timeToMinutes(e.target.value);
                          setSlots((prev) =>
                            prev.map((s, i) =>
                              i === idx ? { ...s, startMinutes: mins } : s
                            )
                          );
                        }}
                        className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 text-xs"
                      />
                      <span className="text-xs text-slate-400">–</span>
                      <input
                        type="time"
                        value={minutesToTime(slot.endMinutes)}
                        onChange={(e) => {
                          const mins = timeToMinutes(e.target.value);
                          setSlots((prev) =>
                            prev.map((s, i) =>
                              i === idx ? { ...s, endMinutes: mins } : s
                            )
                          );
                        }}
                        className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 text-xs"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setSlots((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="ml-auto rounded p-1 text-slate-400 hover:text-rose-600"
                    title="Remove slot"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Enrolled Students */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Enrolled Students ({studentIds.length})
              </label>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={quickStudentName}
                  onChange={(e) => setQuickStudentName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleQuickAddStudent();
                    }
                  }}
                  placeholder="Quick add student..."
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px] w-40"
                />
                <button
                  type="button"
                  onClick={handleQuickAddStudent}
                  className="rounded-md bg-slate-800 dark:bg-slate-200 px-2 py-1 text-[11px] font-semibold text-white dark:text-slate-900"
                >
                  Add
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 p-2">
              {students.length === 0 ? (
                <p className="col-span-full p-2 text-center text-[11px] text-slate-400">
                  No students yet. Use quick-add above or the Students tab.
                </p>
              ) : (
                students.map((st) => {
                  const checked = studentIds.includes(st.id);
                  return (
                    <label
                      key={st.id}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[11px] cursor-pointer ${
                        checked
                          ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 font-semibold'
                          : 'border-slate-200/80 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStudent(st.id)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span className="truncate">{st.name}</span>
                    </label>
                  );
                })
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 dark:border-slate-800 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() =>
              onSubmit({
                name: name.trim() || 'Untitled Class',
                shortCode,
                color,
                teacherId: teacherId || null,
                classroomId: classroomId || null,
                studentIds,
                notes,
                slots: slots.filter((s) => s.endMinutes > s.startMinutes),
              })
            }
            className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-1.5 text-xs font-semibold text-white dark:text-slate-900"
          >
            {initialClass ? 'Save Changes' : 'Create Class'}
          </button>
        </div>
      </div>
    </div>
  );
}
