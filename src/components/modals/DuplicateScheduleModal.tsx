import { useState } from 'react';
import { Copy, X } from 'lucide-react';
import type { DuplicateScheduleOptions } from '../../types/classroom';
import type { Schedule } from '../../types/schedule';

interface DuplicateScheduleModalProps {
  source: Schedule;
  classCount: number;
  onConfirm: (options: DuplicateScheduleOptions) => void;
  onClose: () => void;
}

export function DuplicateScheduleModal({
  source,
  classCount,
  onConfirm,
  onClose,
}: DuplicateScheduleModalProps) {
  const [name, setName] = useState(`${source.name} (Copy)`);
  const [subtitle, setSubtitle] = useState(source.subtitle);
  const [copyClasses, setCopyClasses] = useState(true);
  const [keepStudentRosters, setKeepStudentRosters] = useState(true);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Copy className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Duplicate Schedule as New Term
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-3.5 text-xs">
          <div>
            <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              New Schedule Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 dark:text-slate-300 mb-1">
              Subtitle
            </label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={copyClasses}
              onChange={(e) => setCopyClasses(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-indigo-600"
            />
            <div>
              <div className="font-semibold text-slate-800 dark:text-slate-100">
                Clone {classCount} class{classCount === 1 ? '' : 'es'}, time slots, teachers & classrooms
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Seating-plan history starts fresh & empty for the new term.
              </div>
            </div>
          </label>

          {copyClasses && (
            <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 p-3 cursor-pointer">
              <input
                type="checkbox"
                checked={keepStudentRosters}
                onChange={(e) => setKeepStudentRosters(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-indigo-600"
              />
              <div>
                <div className="font-semibold text-slate-800 dark:text-slate-100">
                  Keep enrolled student rosters & pinned seats
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Uncheck to start with empty class rosters for the new term.
                </div>
              </div>
            </label>
          )}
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
              onConfirm({
                name: name.trim() || `${source.name} (Copy)`,
                subtitle,
                copyClasses,
                keepStudentRosters: copyClasses && keepStudentRosters,
              })
            }
            className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-1.5 text-xs font-semibold text-white dark:text-slate-900"
          >
            Create Copy
          </button>
        </div>
      </div>
    </div>
  );
}
