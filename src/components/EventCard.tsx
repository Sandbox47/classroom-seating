import { AlertTriangle, LayoutGrid, MapPin, X } from 'lucide-react';
import { EVENT_KIND_MAP, MODULE_COLORS } from '../constants/colors';
import type { ModuleItem, ScheduleEvent, TimeFormatId } from '../types/schedule';
import type { PositionedEvent } from '../utils/overlap';
import { formatTimeRange } from '../utils/time';

interface EventCardProps {
  positioned: PositionedEvent;
  moduleMap: Map<string, ModuleItem>;
  eventMap: Map<string, ScheduleEvent>;
  gridStartMinutes: number;
  pxPerMinute: number;
  quickPlaceActive: boolean;
  darkMode: boolean;
  timeFormat: TimeFormatId;
  teacherLabel?: string;
  hasSeatingPlan?: boolean;
  onOpenSeating?: (classId: string) => void;
  onClick: (evt: ScheduleEvent) => void;
  onDelete: (eventId: string) => void;
}

export function EventCard({
  positioned,
  moduleMap,
  eventMap,
  gridStartMinutes,
  pxPerMinute,
  quickPlaceActive,
  darkMode,
  timeFormat,
  teacherLabel,
  hasSeatingPlan,
  onOpenSeating,
  onClick,
  onDelete,
}: EventCardProps) {
  const {
    event,
    columnIndex,
    columnCount,
    isConflicting,
    conflictingEventIds,
    conflictReasons,
  } = positioned;

  const mod = event.moduleId ? moduleMap.get(event.moduleId) : undefined;
  const colorId = mod?.color ?? event.customColor ?? 'slate';
  const theme = MODULE_COLORS[colorId];

  const top = (event.startMinutes - gridStartMinutes) * pxPerMinute + 2;
  const height = Math.max(
    26,
    (event.endMinutes - event.startMinutes) * pxPerMinute - 4
  );

  const widthPct = 100 / columnCount;
  const leftPct = columnIndex * widthPct;

  const kindMeta = EVENT_KIND_MAP[event.kind];
  const isCompact = height < 54;
  const isVeryCompact = height < 38;
  const isCustomTime = event.slotId === null;

  const conflictTooltip = isConflicting
    ? conflictReasons && conflictReasons.length > 0
      ? conflictReasons.join(' · ')
      : `Overlaps with: ${conflictingEventIds
          .map((id) => eventMap.get(id)?.title || 'another event')
          .join(', ')}`
    : undefined;

  return (
    <div
      style={{
        top: `${top}px`,
        height: `${height}px`,
        left: `calc(${leftPct}% + 3px)`,
        width: `calc(${widthPct}% - 6px)`,
      }}
      className={`absolute z-20 ${quickPlaceActive ? 'pointer-events-none opacity-85' : ''}`}
    >
      <div
        role="button"
        tabIndex={quickPlaceActive ? -1 : 0}
        draggable={!quickPlaceActive}
        title={conflictTooltip}
        onDragStart={(e) => {
          if (quickPlaceActive) return;
          e.dataTransfer.setData(
            'application/json',
            JSON.stringify({ type: 'event', eventId: event.id })
          );
          e.dataTransfer.effectAllowed = 'move';
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (!quickPlaceActive) onClick(event);
        }}
        onKeyDown={(e) => {
          if (!quickPlaceActive && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onClick(event);
          }
        }}
        style={{
          backgroundColor: darkMode ? theme.darkBgHex : theme.bgHex,
          borderColor: isConflicting
            ? '#F43F5E'
            : darkMode
              ? 'rgba(148, 163, 184, 0.25)'
              : theme.borderHex,
          color: darkMode ? theme.darkTextHex : theme.textHex,
        }}
        className={`group relative flex h-full w-full flex-col overflow-hidden rounded-lg border pl-2.5 pr-1.5 py-1 text-left shadow-xs transition-all hover:shadow-md cursor-pointer ${
          isConflicting
            ? 'conflict-stripes ring-2 ring-rose-500/80 dark:ring-rose-400/80'
            : ''
        }`}
      >
        {/* Left color accent strip */}
        <span
          className="absolute inset-y-0 left-0 w-1"
          style={{ backgroundColor: theme.swatchHex }}
        />

        {/* Top row: Title + Badges */}
        <div className="flex items-start justify-between gap-1 min-w-0">
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold leading-tight">
              {event.title || mod?.name || 'Untitled'}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isConflicting && (
              <span className="inline-flex items-center gap-0.5 rounded bg-rose-600 px-1 py-0.2 text-[9px] font-bold uppercase tracking-wide text-white shadow-2xs">
                <AlertTriangle className="h-2.5 w-2.5" />
                {columnCount === 1 && <span>Overlap</span>}
              </span>
            )}
            {!quickPlaceActive && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(event.id);
                }}
                className="hidden sm:inline-flex opacity-0 group-hover:opacity-100 focus:opacity-100 rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/15 transition-opacity"
                aria-label={`Remove ${event.title}`}
                title="Remove event"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Kind & time line */}
        {!isVeryCompact && (
          <div className="mt-0.5 flex flex-wrap items-center gap-1 text-[10px] opacity-85 leading-tight">
            <span className="font-medium">
              {columnCount > 1 ? kindMeta?.shortLabel : kindMeta?.label}
            </span>
            <span className="tabular-nums">
              · {formatTimeRange(event.startMinutes, event.endMinutes, timeFormat)}
            </span>
            {isCustomTime && (
              <span className="rounded bg-black/10 dark:bg-white/15 px-1 py-0 text-[9px] font-semibold uppercase tracking-wide">
                Custom
              </span>
            )}
          </div>
        )}

        {/* Location & Class Seating line */}
        {!isCompact && (event.location || teacherLabel || (mod?.classId && onOpenSeating)) && (
          <div className="mt-auto pt-0.5 flex items-center justify-between gap-1 text-[10px]">
            <div className="flex items-center gap-1 truncate opacity-75 min-w-0">
              {event.location && (
                <>
                  <MapPin className="h-2.5 w-2.5 shrink-0" />
                  <span className="truncate">{event.location}</span>
                </>
              )}
              {teacherLabel && (
                <span className="truncate">
                  {event.location ? `· ${teacherLabel}` : teacherLabel}
                </span>
              )}
            </div>
            {mod?.classId && onOpenSeating && !quickPlaceActive && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSeating(mod.classId!);
                }}
                title={
                  hasSeatingPlan
                    ? 'Open seating plan for this date'
                    : 'View or generate seating plan for this date'
                }
                className={`inline-flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-[9px] font-semibold transition-colors ${
                  hasSeatingPlan
                    ? 'bg-emerald-600/90 text-white hover:bg-emerald-700'
                    : 'bg-black/10 dark:bg-white/15 hover:bg-black/20 dark:hover:bg-white/25'
                }`}
              >
                <LayoutGrid className="h-2.5 w-2.5" />
                <span>Seating</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
