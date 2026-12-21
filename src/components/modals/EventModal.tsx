import { useMemo, useState } from 'react';
import { AlertTriangle, GraduationCap, Plus, Trash2, X } from 'lucide-react';
import {
  DAYS_OF_WEEK,
  EVENT_KINDS,
  MODULE_COLORS,
  MODULE_COLOR_ORDER,
} from '../../constants/colors';
import { orderDaysForWeekStart } from '../../constants/settings';
import type {
  AppSettings,
  DayOfWeek,
  EventKind,
  ExamEntry,
  ModuleColorId,
  Schedule,
  ScheduleEvent,
} from '../../types/schedule';
import { formatReadableDate } from '../../utils/exams';
import { eventsOverlap } from '../../utils/overlap';
import {
  formatTimeRange,
  formatTimeString,
  minutesToTime,
  timeToMinutes,
} from '../../utils/time';

export interface EventModalDraft {
  event?: ScheduleEvent;
  day?: DayOfWeek;
  slotId?: string | null;
  startMinutes?: number;
  endMinutes?: number;
  moduleId?: string | null;
  customMode?: boolean;
  columnDateIso?: string;
}

interface EventModalProps {
  schedule: Schedule;
  settings: AppSettings;
  draft: EventModalDraft;
  onOpenSeatingPlan?: (classId: string, dateIso?: string) => void;
  onSave: (data: {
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
  }) => void;
  onDelete?: (eventId: string) => void;
  onAddModuleExam?: (moduleId: string, exam: Omit<ExamEntry, 'id'>) => void;
  onDeleteModuleExam?: (moduleId: string, examId: string) => void;
  onClose: () => void;
}

export function EventModal({
  schedule,
  settings,
  draft,
  onOpenSeatingPlan,
  onSave,
  onDelete,
  onAddModuleExam,
  onDeleteModuleExam,
  onClose,
}: EventModalProps) {
  const existing = draft.event;
  const isEditing = Boolean(existing);

  const defaultSlot =
    schedule.timeSlots.find((s) => s.id === (existing?.slotId ?? draft.slotId)) ??
    schedule.timeSlots[0] ??
    null;

  const initialUseSlot = existing
    ? existing.slotId !== null && schedule.timeSlots.some((s) => s.id === existing.slotId)
    : !draft.customMode && schedule.timeSlots.length > 0;

  const [moduleId, setModuleId] = useState<string | null>(
    existing
      ? existing.moduleId
      : draft.moduleId !== undefined
        ? draft.moduleId
        : schedule.modules[0]?.id ?? null
  );
  const [customColor, setCustomColor] = useState<ModuleColorId>(
    existing?.customColor ?? 'slate'
  );
  const [kind, setKind] = useState<EventKind>(existing?.kind ?? 'lecture');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [day, setDay] = useState<DayOfWeek>(
    existing?.day ?? draft.day ?? schedule.activeDays[0] ?? 0
  );
  const [useSlot, setUseSlot] = useState<boolean>(initialUseSlot);
  const [selectedSlotId, setSelectedSlotId] = useState<string>(
    existing?.slotId ?? draft.slotId ?? defaultSlot?.id ?? ''
  );
  const [startTime, setStartTime] = useState<string>(
    minutesToTime(
      existing?.startMinutes ??
        draft.startMinutes ??
        defaultSlot?.startMinutes ??
        10 * 60
    )
  );
  const [endTime, setEndTime] = useState<string>(
    minutesToTime(
      existing?.endMinutes ??
        draft.endMinutes ??
        defaultSlot?.endMinutes ??
        11 * 60 + 30
    )
  );
  const [location, setLocation] = useState(existing?.location ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState<string | null>(null);

  // Quick inline exam micro-form state
  const [showAddExam, setShowAddExam] = useState(false);
  const [newExamDate, setNewExamDate] = useState('');
  const [newExamLabel, setNewExamLabel] = useState('Final Exam');
  const [newExamTime, setNewExamTime] = useState('');
  const [newExamDuration, setNewExamDuration] = useState('');

  const selectedModule = schedule.modules.find((m) => m.id === moduleId) ?? null;

  const resolvedTimes = useMemo(() => {
    if (useSlot) {
      const slot = schedule.timeSlots.find((s) => s.id === selectedSlotId);
      if (slot) {
        return {
          startMinutes: slot.startMinutes,
          endMinutes: slot.endMinutes,
          slotId: slot.id,
        };
      }
    }
    return {
      startMinutes: timeToMinutes(startTime),
      endMinutes: timeToMinutes(endTime),
      slotId: null,
    };
  }, [useSlot, selectedSlotId, schedule.timeSlots, startTime, endTime]);

  // Live overlap preview against visible events
  const overlappingEvents = useMemo(() => {
    if (resolvedTimes.endMinutes <= resolvedTimes.startMinutes) return [];
    const candidate: ScheduleEvent = {
      id: existing?.id ?? '__draft__',
      moduleId,
      title: title || selectedModule?.name || 'Event',
      kind,
      day,
      startMinutes: resolvedTimes.startMinutes,
      endMinutes: resolvedTimes.endMinutes,
      slotId: resolvedTimes.slotId,
      location,
      notes,
    };
    const moduleMap = new Map(schedule.modules.map((m) => [m.id, m]));
    return schedule.events.filter((evt) => {
      if (evt.id === existing?.id) return false;
      if (evt.moduleId && moduleMap.get(evt.moduleId)?.visible === false) return false;
      return eventsOverlap(candidate, evt);
    });
  }, [
    resolvedTimes,
    existing?.id,
    moduleId,
    title,
    selectedModule?.name,
    kind,
    day,
    location,
    notes,
    schedule.modules,
    schedule.events,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalTitle = title.trim() || selectedModule?.name || '';
    if (!finalTitle) {
      setError('Please enter a title or select a module.');
      return;
    }
    if (resolvedTimes.endMinutes <= resolvedTimes.startMinutes) {
      setError('End time must be after start time.');
      return;
    }
    if (resolvedTimes.endMinutes - resolvedTimes.startMinutes < 15) {
      setError('Event duration must be at least 15 minutes.');
      return;
    }

    onSave({
      moduleId,
      title: finalTitle,
      kind,
      day,
      startMinutes: resolvedTimes.startMinutes,
      endMinutes: resolvedTimes.endMinutes,
      slotId: resolvedTimes.slotId,
      location: location.trim(),
      notes: notes.trim(),
      customColor: moduleId === null ? customColor : undefined,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-0 sm:p-4">
      <div className="flex max-h-[92dvh] sm:max-h-[88vh] w-full max-w-lg flex-col rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="sm:hidden mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-slate-300 dark:bg-slate-700" />
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 sm:px-5 py-3.5 sm:py-4">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {isEditing ? 'Edit Event' : 'Add Event'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {/* Module selector */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Module
            </label>
            <select
              value={moduleId ?? '__standalone__'}
              onChange={(e) => {
                const val = e.target.value;
                setModuleId(val === '__standalone__' ? null : val);
                setError(null);
              }}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
            >
              {schedule.modules.map((mod) => (
                <option key={mod.id} value={mod.id}>
                  {mod.shortCode ? `[${mod.shortCode}] ` : ''}
                  {mod.name}
                </option>
              ))}
              <option value="__standalone__">Standalone Event (no module)</option>
            </select>
          </div>

          {moduleId === null && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Color
              </label>
              <div className="flex flex-wrap gap-1.5">
                {MODULE_COLOR_ORDER.map((id) => {
                  const theme = MODULE_COLORS[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCustomColor(id)}
                      className={`h-7 w-7 rounded-full border flex items-center justify-center transition-transform ${
                        customColor === id
                          ? 'border-slate-900 dark:border-white scale-110 ring-2 ring-slate-900/15'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                      style={{ backgroundColor: theme.bgHex }}
                      title={theme.label}
                    >
                      <span
                        className="h-3.5 w-3.5 rounded-full"
                        style={{ backgroundColor: theme.swatchHex }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Event Kind */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Type
            </label>
            <div className="flex flex-wrap gap-1.5">
              {EVENT_KINDS.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setKind(k.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    kind === k.id
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Title {selectedModule ? '(optional — defaults to module name)' : '*'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setError(null);
              }}
              placeholder={selectedModule ? selectedModule.name : 'e.g. Study Group / Exam Prep'}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
            />
          </div>

          {/* Day selector */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Day of Week
            </label>
            <div className="flex flex-wrap gap-1.5">
              {orderDaysForWeekStart(
                schedule.activeDays,
                settings.weekStartsOn
              ).map((dayIdx) => {
                const d = DAYS_OF_WEEK.find((item) => item.index === dayIdx)!;
                return (
                  <button
                    key={d.index}
                    type="button"
                    onClick={() => setDay(d.index)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      day === d.index
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {d.short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Time Mode Toggle */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Time
              </label>
              {schedule.timeSlots.length > 0 && (
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setUseSlot(true)}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      useSlot
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Time Slot
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseSlot(false)}
                    className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                      !useSlot
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Manual / Custom
                  </button>
                </div>
              )}
            </div>

            {useSlot && schedule.timeSlots.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {schedule.timeSlots.map((slot) => {
                  const selected = selectedSlotId === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => setSelectedSlotId(slot.id)}
                      className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        selected
                          ? 'border-slate-900 dark:border-slate-200 bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      <div className="text-[11px] font-semibold truncate">{slot.label}</div>
                      <div
                        className={`text-[11px] tabular-nums ${
                          selected
                            ? 'text-slate-300 dark:text-slate-600'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {formatTimeRange(
                          slot.startMinutes,
                          slot.endMinutes,
                          settings.timeFormat
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/50 p-3">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Start Time
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => {
                      setStartTime(e.target.value);
                      setError(null);
                    }}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                    End Time
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => {
                      setEndTime(e.target.value);
                      setError(null);
                    }}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-sm tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Location & Notes */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Room / Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g. Audimax H1"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Notes (optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Bi-weekly / Group B"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-slate-900 dark:focus:border-slate-400 focus:outline-none"
              />
            </div>
          </div>

          {overlappingEvents.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold">Time overlap detected:</span> overlaps with{' '}
                {overlappingEvents.map((e) => e.title).join(', ')}. You can still save it and compare via module toggles.
              </div>
            </div>
          )}

          {/* Exam dates for selected module */}
          {selectedModule && onAddModuleExam && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <GraduationCap className="h-3.5 w-3.5 text-indigo-500" />
                  <span>Exam Dates for {selectedModule.shortCode || selectedModule.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddExam((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                >
                  <Plus className="h-3 w-3" />
                  Add Exam Date
                </button>
              </div>

              {(selectedModule.exams?.length ?? 0) > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedModule.exams!.map((ex) => (
                    <span
                      key={ex.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200"
                    >
                      <span className="font-semibold tabular-nums">
                        {formatReadableDate(ex.date, {
                          includeYear: true,
                          dateFormat: settings.dateFormat,
                        })}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        · {ex.label}
                        {ex.startTime
                          ? ` (${formatTimeString(ex.startTime, settings.timeFormat)})`
                          : ''}
                      </span>
                      {onDeleteModuleExam && (
                        <button
                          type="button"
                          onClick={() => onDeleteModuleExam(selectedModule.id, ex.id)}
                          className="ml-0.5 rounded p-0.5 text-slate-400 hover:text-rose-600"
                          title="Remove exam date"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}

              {showAddExam && (
                <div className="grid grid-cols-2 sm:grid-cols-[130px_1fr_92px_70px_auto] gap-1.5 pt-1">
                  <input
                    type="date"
                    value={newExamDate}
                    onChange={(e) => setNewExamDate(e.target.value)}
                    className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs tabular-nums"
                  />
                  <input
                    type="text"
                    value={newExamLabel}
                    onChange={(e) => setNewExamLabel(e.target.value)}
                    placeholder="Final Exam"
                    className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                  />
                  <input
                    type="time"
                    value={newExamTime}
                    onChange={(e) => setNewExamTime(e.target.value)}
                    title="Optional start time"
                    className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs tabular-nums"
                  />
                  <input
                    type="number"
                    min={15}
                    step={15}
                    value={newExamDuration}
                    onChange={(e) => setNewExamDuration(e.target.value)}
                    placeholder="Min"
                    className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    disabled={!newExamDate}
                    onClick={() => {
                      if (!newExamDate) return;
                      onAddModuleExam(selectedModule.id, {
                        date: newExamDate,
                        label: newExamLabel.trim() || 'Final Exam',
                        startTime: newExamTime || undefined,
                        durationMinutes: newExamDuration
                          ? Number(newExamDuration)
                          : undefined,
                        location: location.trim() || undefined,
                      });
                      setNewExamDate('');
                      setNewExamTime('');
                      setNewExamDuration('');
                      setShowAddExam(false);
                    }}
                    className="col-span-2 sm:col-span-1 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              )}
            </div>
          )}

          {selectedModule?.classId && onOpenSeatingPlan && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/30 px-3 py-2 text-xs">
              <span className="text-indigo-900 dark:text-indigo-200 font-medium">
                Linked Classroom Plan
              </span>
              <button
                type="button"
                onClick={() => onOpenSeatingPlan(selectedModule.classId!, draft.columnDateIso)}
                className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700"
              >
                Open Seating Plan
              </button>
            </div>
          )}

          {selectedModule?.description && (
            <details className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200 select-none">
                Module description & exam formalities
              </summary>
              <div className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-wrap max-h-40 overflow-y-auto">
                {selectedModule.description}
              </div>
            </details>
          )}

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-0">
            <div>
              {isEditing && existing && onDelete && (
                <button
                  type="button"
                  onClick={() => onDelete(existing.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200"
              >
                {isEditing ? 'Save Event' : 'Add to Schedule'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
