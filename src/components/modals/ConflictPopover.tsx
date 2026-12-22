import { AlertTriangle, Sparkles, X } from 'lucide-react';
import { DAYS_OF_WEEK, MODULE_COLORS } from '../../constants/colors';
import type { ModuleItem, ScheduleEvent, TimeFormatId } from '../../types/schedule';
import type { ConflictPair } from '../../utils/overlap';
import { formatTimeRange } from '../../utils/time';

interface ConflictPopoverProps {
  conflicts: ConflictPair[];
  modules: ModuleItem[];
  timeFormat: TimeFormatId;
  onSelectEvent: (evt: ScheduleEvent) => void;
  onAutoResolve: () => void;
  onClose: () => void;
}

export function ConflictPopover({
  conflicts,
  modules,
  timeFormat,
  onSelectEvent,
  onAutoResolve,
  onClose,
}: ConflictPopoverProps) {
  const moduleMap = new Map(modules.map((m) => [m.id, m]));

  const getColor = (evt: ScheduleEvent) => {
    const mod = evt.moduleId ? moduleMap.get(evt.moduleId) : undefined;
    return MODULE_COLORS[mod?.color ?? evt.customColor ?? 'slate'];
  };

  return (
    <div className="fixed inset-x-3 top-16 z-50 sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 shadow-xl ring-1 ring-black/5">
      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
          <AlertTriangle className="h-4 w-4" />
          <span className="text-sm font-semibold">
            {conflicts.length} Time Overlap{conflicts.length === 1 ? '' : 's'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-md p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-600 dark:hover:text-slate-200"
          aria-label="Close overlaps list"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
        {conflicts.map((conflict) => {
          const dayMeta = DAYS_OF_WEEK.find((d) => d.index === conflict.day);
          const colorA = getColor(conflict.eventA);
          const colorB = getColor(conflict.eventB);

          return (
            <div key={conflict.id} className="px-4 py-3 text-xs">
              <div className="mb-1.5 flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {dayMeta?.full}
                </span>
                <span className="tabular-nums text-rose-600 dark:text-rose-400 font-medium">
                  Overlap {formatTimeRange(conflict.overlapStart, conflict.overlapEnd, timeFormat)}
                </span>
              </div>
              {conflict.reasons && conflict.reasons.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1">
                  {conflict.reasons.map((reason) => (
                    <span
                      key={reason}
                      className="rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200/80 dark:border-rose-900/60 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 dark:text-rose-300"
                    >
                      {reason}
                    </span>
                  ))}
                </div>
              )}
              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectEvent(conflict.eventA);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-150 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 px-2.5 py-1.5 text-left hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                >
                  <span className="flex items-center gap-2 truncate font-medium text-slate-800 dark:text-slate-100">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: colorA.swatchHex }}
                    />
                    <span className="truncate">{conflict.eventA.title}</span>
                  </span>
                  <span className="ml-2 shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
                    {formatTimeRange(
                      conflict.eventA.startMinutes,
                      conflict.eventA.endMinutes,
                      timeFormat
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectEvent(conflict.eventB);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-150 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60 px-2.5 py-1.5 text-left hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
                >
                  <span className="flex items-center gap-2 truncate font-medium text-slate-800 dark:text-slate-100">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: colorB.swatchHex }}
                    />
                    <span className="truncate">{conflict.eventB.title}</span>
                  </span>
                  <span className="ml-2 shrink-0 tabular-nums text-slate-500 dark:text-slate-400">
                    {formatTimeRange(
                      conflict.eventB.startMinutes,
                      conflict.eventB.endMinutes,
                      timeFormat
                    )}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 px-4 py-2.5 text-[11px] text-slate-500 dark:text-slate-400 rounded-b-xl">
        <span>Click an event to move it</span>
        <button
          type="button"
          onClick={() => {
            onClose();
            onAutoResolve();
          }}
          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200"
        >
          <Sparkles className="h-3 w-3" />
          Auto-resolve
        </button>
      </div>
    </div>
  );
}
