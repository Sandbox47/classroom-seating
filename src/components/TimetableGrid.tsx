import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, Filter, Plus } from 'lucide-react';
import { DAYS_OF_WEEK, EVENT_KIND_MAP, MODULE_COLORS } from '../constants/colors';
import { orderDaysForWeekStart } from '../constants/settings';
import type { ClassroomPlannerState } from '../types/classroom';
import type {
  AppSettings,
  DayOfWeek,
  QuickPlaceState,
  Schedule,
  ScheduleEvent,
  TimeSlot,
} from '../types/schedule';
import type { ScheduleLayoutResult } from '../utils/overlap';
import {
  computeGridBounds,
  formatDisplayTime,
  formatTimeRange,
} from '../utils/time';
import {
  addDaysToIsoDate,
  findSeatingPlanForDate,
  formatReadableDate,
  formatWeekRange,
  getDisplayWeekStart,
  getIsoDateForWeekdayInDisplayWeek,
  getTodayIsoDate,
} from '../utils/weekDates';
import { EventCard } from './EventCard';

export interface TimetableFilterState {
  kind: 'all' | 'teacher' | 'room' | 'student';
  id: string;
}

interface TimetableGridProps {
  schedule: Schedule;
  settings: AppSettings;
  layout: ScheduleLayoutResult;
  visibleEvents: ScheduleEvent[];
  quickPlace: QuickPlaceState;
  darkMode: boolean;
  classroomPlanner?: ClassroomPlannerState;
  selectedDateIso: string;
  filter: TimetableFilterState;
  onChangeDate: (isoDate: string) => void;
  onChangeFilter: (next: TimetableFilterState) => void;
  onOpenSeatingPlan: (classId: string, dateIso: string) => void;
  onQuickDropInSlot: (day: DayOfWeek, slot: TimeSlot) => void;
  onClickEmptySlot: (day: DayOfWeek, slot: TimeSlot) => void;
  onClickEvent: (evt: ScheduleEvent, columnDateIso?: string) => void;
  onDeleteEvent: (eventId: string) => void;
  onDropModuleInSlot: (moduleId: string, day: DayOfWeek, slot: TimeSlot) => void;
  onMoveEventToSlot: (eventId: string, day: DayOfWeek, slot: TimeSlot) => void;
  onEditTimeSlots: () => void;
  onAddCustomEvent: () => void;
}

const PX_PER_MINUTE = 1.15;
const MOBILE_PX_PER_MINUTE = 1.25;

function getDefaultDay(activeDays: DayOfWeek[]): DayOfWeek {
  const today = ((new Date().getDay() + 6) % 7) as DayOfWeek;
  if (activeDays.includes(today)) return today;
  return activeDays[0] ?? 0;
}

export function TimetableGrid({
  schedule,
  settings,
  layout,
  visibleEvents,
  quickPlace,
  darkMode,
  classroomPlanner,
  selectedDateIso,
  filter,
  onChangeDate,
  onChangeFilter,
  onOpenSeatingPlan,
  onQuickDropInSlot,
  onClickEmptySlot,
  onClickEvent,
  onDeleteEvent,
  onDropModuleInSlot,
  onMoveEventToSlot,
  onEditTimeSlots,
  onAddCustomEvent,
}: TimetableGridProps) {
  const [dragHoverTarget, setDragHoverTarget] = useState<string | null>(null);
  const [mobileMode, setMobileMode] = useState<'day' | 'week'>('day');

  const activeDays = useMemo(
    () => orderDaysForWeekStart(schedule.activeDays, settings.weekStartsOn),
    [schedule.activeDays, settings.weekStartsOn]
  );

  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(() =>
    getDefaultDay(activeDays)
  );
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (activeDays.length > 0 && !activeDays.includes(selectedDay)) {
      setSelectedDay(activeDays[0]);
    }
  }, [activeDays, selectedDay]);

  const moduleMap = useMemo(
    () => new Map(schedule.modules.map((m) => [m.id, m])),
    [schedule.modules]
  );
  const eventMap = useMemo(
    () => new Map(visibleEvents.map((e) => [e.id, e])),
    [visibleEvents]
  );

  const scheduleClasses = useMemo(
    () =>
      classroomPlanner?.classes.filter((c) => c.scheduleId === schedule.id) ?? [],
    [classroomPlanner, schedule.id]
  );
  const hasClasses = scheduleClasses.length > 0;
  const classById = useMemo(
    () => new Map(scheduleClasses.map((c) => [c.id, c])),
    [scheduleClasses]
  );
  const teacherById = useMemo(
    () =>
      new Map((classroomPlanner?.teachers ?? []).map((t) => [t.id, t])),
    [classroomPlanner]
  );

  const displayWeekStart = useMemo(
    () => getDisplayWeekStart(selectedDateIso, settings.weekStartsOn),
    [selectedDateIso, settings.weekStartsOn]
  );

  const getColumnDate = (day: DayOfWeek) =>
    getIsoDateForWeekdayInDisplayWeek(
      displayWeekStart,
      day,
      settings.weekStartsOn
    );

  const { startMinutes: gridStart, endMinutes: gridEnd } = useMemo(
    () => computeGridBounds(schedule.timeSlots, visibleEvents),
    [schedule.timeSlots, visibleEvents]
  );

  const hourTicks = useMemo(() => {
    const ticks: number[] = [];
    const first = Math.ceil(gridStart / 60) * 60;
    for (let m = first; m <= gridEnd; m += 60) {
      ticks.push(m);
    }
    return ticks;
  }, [gridStart, gridEnd]);

  const quickModule = quickPlace ? moduleMap.get(quickPlace.moduleId) : undefined;
  const quickTheme = quickModule ? MODULE_COLORS[quickModule.color] : null;

  const currentSelectedDay = activeDays.includes(selectedDay)
    ? selectedDay
    : activeDays[0] ?? 0;

  const stepSelectedDay = (delta: -1 | 1) => {
    if (activeDays.length <= 1) return;
    const idx = activeDays.indexOf(currentSelectedDay);
    const nextIdx = (idx + delta + activeDays.length) % activeDays.length;
    setSelectedDay(activeDays[nextIdx]);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      stepSelectedDay(dx < 0 ? 1 : -1);
    }
  };

  const noSlotsBanner = schedule.timeSlots.length === 0 && (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 px-3 sm:px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
      <span>
        No recurring university time slots configured for this schedule yet.
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onEditTimeSlots}
          className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
        >
          Configure Time Slots
        </button>
        <span>·</span>
        <button
          type="button"
          onClick={onAddCustomEvent}
          className="inline-flex items-center gap-1 font-medium text-slate-800 dark:text-slate-200 hover:underline"
        >
          <CalendarPlus className="h-3.5 w-3.5" />
          Add Custom Event
        </button>
      </div>
    </div>
  );

  const renderGridBody = (
    daysToRender: DayOfWeek[],
    pxPerMinute: number,
    isMobileDayView: boolean
  ) => {
    const totalHeight = (gridEnd - gridStart) * pxPerMinute;

    return (
      <div className="flex relative" style={{ height: `${totalHeight}px` }}>
        {/* Left Time Gutter */}
        <div
          className={`relative shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 select-none ${
            isMobileDayView ? 'w-16' : 'w-16 sm:w-24'
          }`}
        >
          {/* Hour tick labels */}
          {hourTicks.map((m) => {
            const top = (m - gridStart) * pxPerMinute;
            const nearSlot = schedule.timeSlots.some(
              (s) => Math.abs(s.startMinutes - m) < 20
            );
            if (schedule.timeSlots.length > 0 && nearSlot) return null;
            return (
              <div
                key={`tick-${m}`}
                style={{ top: `${Math.max(2, top - 7)}px` }}
                className="absolute right-2 sm:right-2.5 text-[10px] tabular-nums text-slate-400 dark:text-slate-500"
              >
                {formatDisplayTime(m, settings.timeFormat)}
              </div>
            );
          })}

          {/* University Time Slot gutter labels */}
          {schedule.timeSlots.map((slot) => {
            const top = (slot.startMinutes - gridStart) * pxPerMinute;
            const height = (slot.endMinutes - slot.startMinutes) * pxPerMinute;
            return (
              <div
                key={`gutter-${slot.id}`}
                style={{ top: `${top}px`, height: `${height}px` }}
                className={`absolute inset-x-0 flex flex-col justify-start text-right border-t border-slate-100 dark:border-slate-800/80 ${
                  isMobileDayView ? 'px-1.5 py-1' : 'px-1.5 sm:px-2.5 py-1.5'
                }`}
              >
                <span className="text-[10px] sm:text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate leading-tight">
                  {slot.label}
                </span>
                <span className="text-[10px] tabular-nums text-slate-400 dark:text-slate-500 leading-tight mt-0.5">
                  {formatDisplayTime(slot.startMinutes, settings.timeFormat)}
                </span>
                {height >= 50 && (
                  <span className="mt-auto text-[10px] tabular-nums text-slate-300 dark:text-slate-600 leading-tight">
                    {formatDisplayTime(slot.endMinutes, settings.timeFormat)}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Day Columns */}
        <div
          className="relative grid flex-1"
          style={{
            gridTemplateColumns: `repeat(${daysToRender.length}, minmax(0, 1fr))`,
          }}
        >
          {/* Faint horizontal hourly gridlines */}
          <div className="pointer-events-none absolute inset-0 z-0">
            {hourTicks.map((m) => (
              <div
                key={`line-${m}`}
                style={{ top: `${(m - gridStart) * pxPerMinute}px` }}
                className="absolute inset-x-0 border-t border-slate-100 dark:border-slate-800/60"
              />
            ))}
          </div>

          {daysToRender.map((dayIdx, colIndex) => {
            const dayEvents = layout.byDay.get(dayIdx) ?? [];

            return (
              <div
                key={dayIdx}
                className={`relative h-full ${
                  colIndex > 0
                    ? 'border-l border-slate-200/80 dark:border-slate-800'
                    : ''
                }`}
              >
                {/* Interactive University Time Slot Bands */}
                {schedule.timeSlots.map((slot) => {
                  const top = (slot.startMinutes - gridStart) * pxPerMinute + 2;
                  const height =
                    (slot.endMinutes - slot.startMinutes) * pxPerMinute - 4;
                  const targetKey = `${dayIdx}-${slot.id}`;
                  const isDragOver = dragHoverTarget === targetKey;

                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => {
                        if (quickPlace) {
                          onQuickDropInSlot(dayIdx, slot);
                        } else {
                          onClickEmptySlot(dayIdx, slot);
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                        if (dragHoverTarget !== targetKey) {
                          setDragHoverTarget(targetKey);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragHoverTarget === targetKey) {
                          setDragHoverTarget(null);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragHoverTarget(null);
                        try {
                          const raw = e.dataTransfer.getData('application/json');
                          if (!raw) return;
                          const payload = JSON.parse(raw) as
                            | { type: 'module'; moduleId: string }
                            | { type: 'event'; eventId: string };
                          if (payload.type === 'module') {
                            onDropModuleInSlot(payload.moduleId, dayIdx, slot);
                          } else if (payload.type === 'event') {
                            onMoveEventToSlot(payload.eventId, dayIdx, slot);
                          }
                        } catch {
                          // Ignore malformed drag payload
                        }
                      }}
                      style={{ top: `${top}px`, height: `${height}px` }}
                      className={`group/slot absolute inset-x-1 z-10 flex items-center justify-center rounded-lg border transition-all text-left ${
                        isDragOver
                          ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-950/50 ring-2 ring-indigo-500/30'
                          : quickPlace
                            ? 'border-dashed border-indigo-300/80 dark:border-indigo-800/80 bg-indigo-50/25 dark:bg-indigo-950/15 hover:border-indigo-500 hover:bg-indigo-50/75 dark:hover:bg-indigo-950/45'
                            : 'border-dashed border-slate-200/85 dark:border-slate-800/90 bg-slate-50/45 dark:bg-slate-800/20 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-100/60 dark:hover:bg-slate-800/45'
                      }`}
                      title={
                        quickPlace
                          ? `Drop ${quickModule?.name ?? 'module'} into ${slot.label} (${formatTimeRange(slot.startMinutes, slot.endMinutes, settings.timeFormat)})`
                          : `Add event in ${slot.label} (${formatTimeRange(slot.startMinutes, slot.endMinutes, settings.timeFormat)})`
                      }
                    >
                      {quickPlace && quickModule && quickTheme ? (
                        <span
                          className={`pointer-events-none flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold shadow-xs transition-opacity ${
                            isMobileDayView
                              ? 'opacity-95'
                              : 'opacity-90 sm:opacity-0 sm:group-hover/slot:opacity-100'
                          }`}
                          style={{
                            backgroundColor: quickTheme.bgHex,
                            color: quickTheme.textHex,
                            border: `1px solid ${quickTheme.borderHex}`,
                          }}
                        >
                          <Plus className="h-3 w-3 shrink-0" />
                          <span className="truncate max-w-[180px] sm:max-w-[120px]">
                            {isMobileDayView ? 'Drop ' : ''}
                            {quickModule.shortCode || quickModule.name} ·{' '}
                            {EVENT_KIND_MAP[quickPlace.kind]?.shortLabel}
                          </span>
                        </span>
                      ) : (
                        <span
                          className={`pointer-events-none inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 dark:text-slate-500 transition-opacity ${
                            isMobileDayView
                              ? 'opacity-85'
                              : 'opacity-0 group-hover/slot:opacity-100'
                          }`}
                        >
                          <Plus className="h-3 w-3" />
                          <span>{slot.label}</span>
                        </span>
                      )}
                    </button>
                  );
                })}

                {/* Scheduled Event Cards */}
                {dayEvents.map((positioned) => {
                  const colDateIso = getColumnDate(dayIdx);
                  const mod = positioned.event.moduleId
                    ? moduleMap.get(positioned.event.moduleId)
                    : undefined;
                  const cls = mod?.classId ? classById.get(mod.classId) : undefined;
                  const teacherLabel = cls?.teacherId
                    ? teacherById.get(cls.teacherId)?.name
                    : undefined;
                  const hasSeatingPlan = Boolean(
                    cls &&
                      classroomPlanner &&
                      findSeatingPlanForDate(
                        classroomPlanner.seatingPlans,
                        cls.id,
                        colDateIso
                      ).plan !== null
                  );

                  return (
                    <EventCard
                      key={positioned.event.id}
                      positioned={positioned}
                      moduleMap={moduleMap}
                      eventMap={eventMap}
                      gridStartMinutes={gridStart}
                      pxPerMinute={pxPerMinute}
                      quickPlaceActive={quickPlace !== null}
                      darkMode={darkMode}
                      timeFormat={settings.timeFormat}
                      teacherLabel={teacherLabel}
                      hasSeatingPlan={hasSeatingPlan}
                      onOpenSeating={(classId) =>
                        onOpenSeatingPlan(classId, colDateIso)
                      }
                      onClick={(evt) => onClickEvent(evt, colDateIso)}
                      onDelete={onDeleteEvent}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const selectedDayMeta = DAYS_OF_WEEK.find((d) => d.index === currentSelectedDay);
  const selectedDayCount = layout.byDay.get(currentSelectedDay)?.length ?? 0;

  return (
    <div className="p-3 sm:p-5 space-y-2.5">
      {/* Week / Date Navigator + Optional Class Filter Bar */}
      {hasClasses && (
        <div className="mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 shadow-2xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeDate(addDaysToIsoDate(displayWeekStart, -7))}
              aria-label="Previous week"
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 px-1 min-w-[155px] text-center">
              {formatWeekRange(displayWeekStart, settings.dateFormat)}
            </span>
            <button
              type="button"
              onClick={() => onChangeDate(addDaysToIsoDate(displayWeekStart, 7))}
              aria-label="Next week"
              className="rounded-lg border border-slate-200 dark:border-slate-700 p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <input
              type="date"
              value={selectedDateIso}
              onChange={(e) => {
                if (e.target.value) onChangeDate(e.target.value);
              }}
              aria-label="Jump to date"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs"
            />
            <button
              type="button"
              onClick={() => onChangeDate(getTodayIsoDate())}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Today
            </button>
          </div>

          {classroomPlanner && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <Filter className="h-3.5 w-3.5 text-slate-400" />
              <select
                value={filter.kind}
                onChange={(e) => {
                  const kind = e.target.value as TimetableFilterState['kind'];
                  const defaultId =
                    kind === 'teacher'
                      ? classroomPlanner.teachers[0]?.id ?? ''
                      : kind === 'room'
                        ? classroomPlanner.classrooms[0]?.id ?? ''
                        : kind === 'student'
                          ? classroomPlanner.students[0]?.id ?? ''
                          : '';
                  onChangeFilter({ kind, id: defaultId });
                }}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs"
              >
                <option value="all">All Classes</option>
                <option value="teacher">By Teacher</option>
                <option value="room">By Classroom</option>
                <option value="student">By Student</option>
              </select>

              {filter.kind !== 'all' && (
                <select
                  value={filter.id}
                  onChange={(e) =>
                    onChangeFilter({ kind: filter.kind, id: e.target.value })
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-xs"
                >
                  {filter.kind === 'teacher' &&
                    classroomPlanner.teachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  {filter.kind === 'room' &&
                    classroomPlanner.classrooms.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  {filter.kind === 'student' &&
                    classroomPlanner.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </select>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mobile Day Pill Selector & Day/Week Switcher */}
      <div className="sm:hidden mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar min-w-0 py-0.5">
          {activeDays.map((dayIdx) => {
            const dayMeta = DAYS_OF_WEEK.find((d) => d.index === dayIdx);
            const dayEvents = layout.byDay.get(dayIdx) ?? [];
            const dayHasConflict = dayEvents.some((p) => p.isConflicting);
            const isSelected =
              mobileMode === 'day' && dayIdx === currentSelectedDay;

            return (
              <button
                key={dayIdx}
                type="button"
                onClick={() => {
                  setSelectedDay(dayIdx);
                  setMobileMode('day');
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                  isSelected
                    ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-2xs'
                    : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                <span>{dayMeta?.short}</span>
                {dayEvents.length > 0 && (
                  <span
                    className={`text-[10px] tabular-nums ${
                      isSelected
                        ? 'text-slate-300 dark:text-slate-600'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {dayEvents.length}
                  </span>
                )}
                {dayHasConflict && (
                  <span
                    aria-label="Has overlap"
                    className="h-1.5 w-1.5 rounded-full bg-rose-500"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Day | Week switcher */}
        <div className="inline-flex shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 p-0.5">
          <button
            type="button"
            onClick={() => setMobileMode('day')}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
              mobileMode === 'day'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Day
          </button>
          <button
            type="button"
            onClick={() => setMobileMode('week')}
            className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
              mobileMode === 'week'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Week
          </button>
        </div>
      </div>

      {/* Mobile Single-Day Timetable Card (no horizontal scrolling) */}
      {mobileMode === 'day' && (
        <div
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          className="sm:hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden"
        >
          {noSlotsBanner}

          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 px-2.5 py-2">
            <div className="flex items-center gap-1 min-w-0">
              <button
                type="button"
                onClick={() => stepSelectedDay(-1)}
                aria-label="Previous day"
                className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                {selectedDayMeta?.full}
                <span className="ml-1.5 font-normal text-slate-400 tabular-nums">
                  · {selectedDayCount} session{selectedDayCount === 1 ? '' : 's'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => stepSelectedDay(1)}
                aria-label="Next day"
                className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onAddCustomEvent}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200"
            >
              <Plus className="h-3 w-3" />
              Custom
            </button>
          </div>

          {renderGridBody([currentSelectedDay], MOBILE_PX_PER_MINUTE, true)}
        </div>
      )}

      {/* Desktop Week View (and Mobile Week Mode) */}
      <div
        className={`mx-auto max-w-[1440px] overflow-x-auto sm:overflow-hidden sm:min-w-[680px] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs ${
          mobileMode === 'week' ? 'block' : 'hidden sm:block'
        }`}
      >
        <div className="min-w-[680px] overflow-hidden">
          {noSlotsBanner}

          {/* Day Column Headers */}
          <div className="sticky top-0 z-20 flex border-b border-slate-200 dark:border-slate-800 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-xs">
            <div className="w-16 sm:w-24 shrink-0 border-r border-slate-200 dark:border-slate-800 px-2 sm:px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 text-right">
              Time
            </div>
            <div
              className="grid flex-1"
              style={{
                gridTemplateColumns: `repeat(${activeDays.length}, minmax(0, 1fr))`,
              }}
            >
              {activeDays.map((dayIdx, i) => {
                const dayMeta = DAYS_OF_WEEK.find((d) => d.index === dayIdx);
                const dayCount = layout.byDay.get(dayIdx)?.length ?? 0;
                return (
                  <div
                    key={dayIdx}
                    className={`flex items-center justify-between px-3 py-2.5 ${
                      i > 0
                        ? 'border-l border-slate-200/80 dark:border-slate-800'
                        : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-tight">
                        {dayMeta?.full}
                      </div>
                      {hasClasses && (
                        <div className="text-[10px] font-normal text-slate-400 tabular-nums leading-tight mt-0.5">
                          {formatReadableDate(getColumnDate(dayIdx), {
                            dateFormat: settings.dateFormat,
                          })}
                        </div>
                      )}
                    </div>
                    {dayCount > 0 && (
                      <span className="rounded-full bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-slate-600 dark:text-slate-300">
                        {dayCount}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {renderGridBody(activeDays, PX_PER_MINUTE, false)}
        </div>
      </div>
    </div>
  );
}
