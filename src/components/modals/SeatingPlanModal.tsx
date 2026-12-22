import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FileText,
  FlipVertical2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  ClassroomPerspective,
  ClassroomPlannerState,
  WeeklySeatingPlan,
} from '../../types/classroom';
import type { AppSettings } from '../../types/schedule';
import { exportSeatingPlanToPdf } from '../../utils/seatingPdfExport';
import {
  findSeatingPlanForDate,
  formatReadableDate,
  formatWeekRange,
} from '../../utils/weekDates';
import { RoomGridCanvas } from '../classroom/RoomGridCanvas';

interface SeatingPlanModalProps {
  classId: string;
  dateIso: string;
  planner: ClassroomPlannerState;
  settings: AppSettings;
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
  onTogglePin: (classId: string, studentId: string, tableId: string | null) => void;
  onOpenInWorkspace: (classId: string, dateIso: string) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

export function SeatingPlanModal({
  classId,
  dateIso,
  planner,
  settings,
  onGeneratePlan,
  onSwapStudent,
  onTogglePin,
  onOpenInWorkspace,
  onNotify,
  onClose,
}: SeatingPlanModalProps) {
  const [perspective, setPerspective] = useState<ClassroomPerspective>('front-top');
  const [varietyWeight, setVarietyWeight] = useState(50);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [hoveredStudentId, setHoveredStudentId] = useState<string | null>(null);
  const [seed, setSeed] = useState(1);

  const schoolClass = planner.classes.find((c) => c.id === classId) ?? null;
  const classroom = schoolClass?.classroomId
    ? planner.classrooms.find((r) => r.id === schoolClass.classroomId) ?? null
    : null;
  const teacher = schoolClass?.teacherId
    ? planner.teachers.find((t) => t.id === schoolClass.teacherId) ?? null
    : null;
  const studentsById = useMemo(
    () => new Map(planner.students.map((s) => [s.id, s])),
    [planner.students]
  );

  const lookup = useMemo(
    () => findSeatingPlanForDate(planner.seatingPlans, classId, dateIso),
    [planner.seatingPlans, classId, dateIso]
  );

  if (!schoolClass) return null;
  const plan = lookup.plan;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-3 sm:p-5 backdrop-blur-[1px]">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {schoolClass.name} — Seating Plan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {formatReadableDate(dateIso, {
                includeYear: true,
                weekday: 'short',
                dateFormat: settings.dateFormat,
              })}{' '}
              · Week {formatWeekRange(lookup.weekStartDate, settings.dateFormat)}
              {classroom ? ` · ${classroom.name}` : ''}
              {teacher ? ` · ${teacher.name}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setPerspective((p) =>
                  p === 'front-top' ? 'teacher-pov' : 'front-top'
                )
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                perspective === 'teacher-pov'
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <FlipVertical2 className="h-3.5 w-3.5" />
              {perspective === 'teacher-pov' ? "Teacher's View" : 'Flip 180°'}
            </button>
            {plan && (
              <button
                type="button"
                onClick={() => {
                  exportSeatingPlanToPdf({
                    plan,
                    schoolClass,
                    classroom,
                    teacher,
                    studentsById,
                    perspective,
                    targetDateIso: dateIso,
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
            <button
              type="button"
              onClick={() => {
                onOpenInWorkspace(schoolClass.id, dateIso);
                onClose();
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Open full editor"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              Full View
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!classroom ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500">
              No classroom is assigned to <strong>{schoolClass.name}</strong> yet.
            </div>
          ) : plan ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-3 tabular-nums">
                  <span>
                    Preferences: <strong>{plan.summary.preferenceScorePct}%</strong>
                  </span>
                  <span>
                    Variety: <strong className="text-indigo-600 dark:text-indigo-400">{plan.summary.noveltyScorePct}%</strong>
                  </span>
                  {plan.summary.hardViolationCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {plan.summary.hardViolationCount} hard violation(s)
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const nextSeed = seed + 1;
                    setSeed(nextSeed);
                    onGeneratePlan(schoolClass.id, dateIso, varietyWeight, nextSeed);
                    onNotify('Re-rolled seating plan');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-medium hover:bg-slate-100"
                >
                  <RefreshCw className="h-3 w-3" />
                  Re-roll
                </button>
              </div>

              <div className="flex justify-center overflow-x-auto">
                <RoomGridCanvas
                  mode="seating"
                  layout={plan.layoutSnapshot}
                  perspective={perspective}
                  assignments={plan.assignments}
                  studentsById={studentsById}
                  teacher={teacher}
                  pinnedTables={schoolClass.pinnedTables ?? {}}
                  summary={plan.summary}
                  selectedStudentId={selectedStudentId}
                  hoveredStudentId={hoveredStudentId}
                  onSelectStudent={setSelectedStudentId}
                  onHoverStudent={setHoveredStudentId}
                  onDropStudentOnTable={(sid, tid) =>
                    onSwapStudent(plan.id, sid, tid)
                  }
                  onTogglePin={(sid, tid) => {
                    const currentlyPinned =
                      schoolClass.pinnedTables?.[sid] === tid;
                    onTogglePin(schoolClass.id, sid, currentlyPinned ? null : tid);
                  }}
                  compact
                />
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-4">
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  No seating plan saved for this week
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Generate a seating plan for the week of{' '}
                  {formatReadableDate(lookup.weekStartDate, {
                    includeYear: true,
                    dateFormat: settings.dateFormat,
                  })}
                  {lookup.previousPlans.length > 0
                    ? ` (rotating away from ${lookup.previousPlans.length} earlier week${lookup.previousPlans.length === 1 ? '' : 's'})`
                    : '.'}
                </p>
              </div>

              <div className="mx-auto max-w-sm flex items-center gap-2 text-xs">
                <span className="text-slate-500">Preferences</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={varietyWeight}
                  onChange={(e) => setVarietyWeight(Number(e.target.value))}
                  className="flex-1 accent-indigo-600"
                />
                <span className="text-slate-500">Variety ({varietyWeight}%)</span>
              </div>

              <button
                type="button"
                onClick={() => {
                  onGeneratePlan(schoolClass.id, dateIso, varietyWeight, seed);
                  onNotify('Generated seating plan for this week');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Generate Seating Plan for This Week
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
