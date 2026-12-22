import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Download,
  FileDown,
  FileText,
  FolderSync,
  GraduationCap,
  HardDrive,
  LayoutGrid,
  PanelLeft,
  Plus,
  Redo2,
  Settings,
  Settings2,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import type { StorageInfo } from '../hooks/useSchedules';
import type {
  AppView,
  ModuleItem,
  Schedule,
  ScheduleEvent,
  TimeFormatId,
} from '../types/schedule';
import type { ConflictPair } from '../utils/overlap';
import { ConflictPopover } from './modals/ConflictPopover';

interface HeaderProps {
  schedules: Schedule[];
  activeSchedule: Schedule | null;
  activeView: AppView;
  activeExamCount: number;
  sameDayExamCollisions: number;
  conflicts: ConflictPair[];
  storageInfo: StorageInfo;
  timeFormat: TimeFormatId;
  canUndo: boolean;
  canRedo: boolean;
  onChangeView: (view: AppView) => void;
  onOpenSettings: () => void;
  onToggleSidebar: () => void;
  onSelectSchedule: (id: string) => void;
  onNewSchedule: () => void;
  onEditSchedule: () => void;
  onDuplicateSchedule: () => void;
  onDeleteSchedule: (id: string) => void;
  onExportJson: () => void;
  onExportWorkspace: () => void;
  onImportJson: (file: File) => void;
  onUndo: () => void;
  onRedo: () => void;
  onOptimize: () => void;
  onAutoResolveConflicts: () => void;
  onAddCustomEvent: () => void;
  onAddExam: () => void;
  onExportPdf: () => void;
  onExportCalendar: () => void;
  onSelectEvent: (evt: ScheduleEvent) => void;
}

export function Header({
  schedules,
  activeSchedule,
  activeView,
  activeExamCount,
  sameDayExamCollisions,
  conflicts,
  storageInfo,
  timeFormat,
  canUndo,
  canRedo,
  onChangeView,
  onOpenSettings,
  onToggleSidebar,
  onSelectSchedule,
  onNewSchedule,
  onEditSchedule,
  onDuplicateSchedule,
  onDeleteSchedule,
  onExportJson,
  onExportWorkspace,
  onImportJson,
  onUndo,
  onRedo,
  onOptimize,
  onAutoResolveConflicts,
  onAddCustomEvent,
  onAddExam,
  onExportPdf,
  onExportCalendar,
  onSelectEvent,
}: HeaderProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const conflictRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
      if (conflictRef.current && !conflictRef.current.contains(e.target as Node)) {
        setConflictsOpen(false);
      }
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const modules: ModuleItem[] = activeSchedule?.modules ?? [];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
      <div className="flex h-13 sm:h-14 items-center justify-between gap-2 sm:gap-3 px-3 sm:px-5">
        {/* Left: Brand + Schedule Switcher */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          {activeSchedule && (
            <button
              type="button"
              onClick={onToggleSidebar}
              className="lg:hidden rounded-lg p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Toggle module sidebar"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900 dark:bg-slate-100">
              <div className="grid grid-cols-2 gap-0.5">
                <span className="h-1.5 w-1.5 rounded-[2px] bg-indigo-400" />
                <span className="h-1.5 w-1.5 rounded-[2px] bg-teal-400" />
                <span className="h-1.5 w-1.5 rounded-[2px] bg-amber-400" />
                <span className="h-1.5 w-1.5 rounded-[2px] bg-purple-400" />
              </div>
            </div>
            <span className="hidden sm:inline text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Schedulus
            </span>
          </div>

          <span className="hidden sm:inline text-slate-300 dark:text-slate-700">/</span>

          {/* Schedule Switcher Dropdown */}
          <div className="relative min-w-0" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setDropdownOpen((o) => !o)}
              className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors max-w-[155px] sm:max-w-[270px]"
            >
              <span className="truncate">
                {activeSchedule ? activeSchedule.name : 'No Schedule'}
              </span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            </button>

            {dropdownOpen && (
              <div className="absolute left-0 top-full z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl ring-1 ring-black/5">
                <div className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Saved Schedules ({schedules.length})
                </div>
                <div className="max-h-60 overflow-y-auto px-1.5 space-y-0.5">
                  {schedules.map((s) => {
                    const isActive = s.id === activeSchedule?.id;
                    return (
                      <div
                        key={s.id}
                        className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors ${
                          isActive
                            ? 'bg-slate-100 dark:bg-slate-800 font-semibold text-slate-900 dark:text-slate-100'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectSchedule(s.id);
                            setDropdownOpen(false);
                          }}
                          className="flex flex-1 items-center gap-2 text-left min-w-0"
                        >
                          <Check
                            className={`h-3.5 w-3.5 shrink-0 ${
                              isActive ? 'opacity-100 text-indigo-600 dark:text-indigo-400' : 'opacity-0'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="truncate">{s.name}</div>
                            <div className="text-[10px] font-normal text-slate-400">
                              {s.modules.length} modules · {s.events.length} events
                            </div>
                          </div>
                        </button>
                        {schedules.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteSchedule(s.id);
                            }}
                            className="opacity-100 sm:opacity-0 sm:group-hover:opacity-100 rounded p-1.5 sm:p-1 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-600 transition-opacity"
                            title="Delete schedule"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-1.5 border-t border-slate-100 dark:border-slate-800 p-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDropdownOpen(false);
                      onNewSchedule();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    New Schedule
                  </button>
                  {activeSchedule && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setDropdownOpen(false);
                          onEditSchedule();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Settings2 className="h-3.5 w-3.5" />
                        Edit Name & Time Slots
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDropdownOpen(false);
                          onDuplicateSchedule();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Duplicate Current
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDropdownOpen(false);
                          onExportJson();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Export Current (.schedulus.json)
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDropdownOpen(false);
                      onExportWorkspace();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <FolderSync className="h-3.5 w-3.5" />
                    Export All (schedulus-data.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import / Merge File (.json)
                  </button>
                </div>

                {/* Portable Storage Status */}
                <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 px-3 py-2 rounded-b-xl">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        storageInfo.mode === 'file' ? 'bg-emerald-500' : 'bg-amber-400'
                      }`}
                    />
                    <HardDrive className="h-3 w-3 shrink-0" />
                    <span className="truncate font-medium text-slate-700 dark:text-slate-200">
                      {storageInfo.mode === 'file'
                        ? 'Portable file: schedulus-data.json'
                        : 'Browser storage only'}
                    </span>
                  </div>
                  {storageInfo.filePath && (
                    <div
                      title={storageInfo.filePath}
                      className="mt-0.5 truncate pl-3.5 text-[10px] text-slate-400"
                    >
                      {storageInfo.filePath}
                    </div>
                  )}
                </div>
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportJson(file);
                  setDropdownOpen(false);
                  e.target.value = '';
                }
              }}
            />
          </div>
        </div>

        {/* Center: Timetable / Exams / Classroom Slide Switch (desktop) */}
        {activeSchedule && (
          <div
            role="tablist"
            aria-label="Workspace view"
            className="relative hidden md:inline-grid grid-cols-3 rounded-full border border-slate-200/90 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800 p-0.5 shrink-0"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(33.333%-1.5px)] rounded-full bg-white dark:bg-slate-700 shadow-xs transition-transform duration-200 ease-out ${
                activeView === 'exams'
                  ? 'translate-x-full'
                  : activeView === 'classroom'
                    ? 'translate-x-[200%]'
                    : 'translate-x-0'
              }`}
            />
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'timetable'}
              onClick={() => onChangeView('timetable')}
              className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                activeView === 'timetable'
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Timetable</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'exams'}
              onClick={() => onChangeView('exams')}
              className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                activeView === 'exams'
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              <GraduationCap className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Exams</span>
              {activeExamCount > 0 && (
                <span className="rounded-full bg-slate-200/80 dark:bg-slate-600/80 px-1.5 py-0 text-[10px] font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                  {activeExamCount}
                </span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'classroom'}
              onClick={() => onChangeView('classroom')}
              className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                activeView === 'classroom'
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Classroom</span>
            </button>
          </div>
        )}

        {/* Right: Conflict indicator, Undo/Redo, View actions, PDF Export */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {activeSchedule && (
            <>
              {/* Conflict status pill */}
              {activeView === 'timetable' ? (
                <div className="relative" ref={conflictRef}>
                  {conflicts.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setConflictsOpen((o) => !o)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 transition-colors"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span className="hidden xl:inline">
                        {conflicts.length} overlap{conflicts.length === 1 ? '' : 's'}
                      </span>
                      <span className="xl:hidden">{conflicts.length}</span>
                    </button>
                  ) : (
                    <div className="hidden xl:inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>No conflicts</span>
                    </div>
                  )}

                  {conflictsOpen && conflicts.length > 0 && (
                    <ConflictPopover
                      conflicts={conflicts}
                      modules={modules}
                      timeFormat={timeFormat}
                      onSelectEvent={onSelectEvent}
                      onAutoResolve={onAutoResolveConflicts}
                      onClose={() => setConflictsOpen(false)}
                    />
                  )}
                </div>
              ) : sameDayExamCollisions > 0 ? (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span className="hidden xl:inline">
                    {sameDayExamCollisions} same-day
                  </span>
                  <span className="xl:hidden">{sameDayExamCollisions}</span>
                </div>
              ) : null}

              {/* Undo / Redo */}
              <div className="hidden sm:flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5">
                <button
                  type="button"
                  onClick={onUndo}
                  disabled={!canUndo}
                  title="Undo (Ctrl+Z)"
                  className="rounded-md p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 disabled:pointer-events-none"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onRedo}
                  disabled={!canRedo}
                  title="Redo (Ctrl+Shift+Z)"
                  className="rounded-md p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 disabled:pointer-events-none"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {activeView === 'timetable' ? (
                <>
                  <button
                    type="button"
                    onClick={onOptimize}
                    title="Find conflict-free combination with maximum modules"
                    className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/40 px-2.5 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/80 dark:hover:bg-indigo-950/70 transition-colors"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span className="hidden md:inline">Optimize</span>
                  </button>

                  <button
                    type="button"
                    onClick={onEditSchedule}
                    title="Configure university time slots"
                    className="hidden xl:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                  >
                    <Clock className="h-3.5 w-3.5 text-slate-500" />
                    <span>Slots</span>
                  </button>

                  <button
                    type="button"
                    onClick={onAddCustomEvent}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Custom Event</span>
                  </button>
                </>
              ) : activeView === 'exams' ? (
                <button
                  type="button"
                  onClick={onAddExam}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Add Exam</span>
                </button>
              ) : null}

              {/* Unified Export Dropdown (PDF / Calendar .ics) */}
              <div className="relative" ref={exportRef}>
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((o) => !o)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 shadow-xs transition-colors"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Export</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-80" />
                </button>

                {exportMenuOpen && (
                  <div className="absolute right-0 top-full z-50 mt-2 w-60 max-w-[calc(100vw-1.5rem)] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-xl ring-1 ring-black/5">
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportPdf();
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <FileText className="h-4 w-4 shrink-0 mt-0.5 text-slate-600 dark:text-slate-300" />
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Export PDF
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {activeView === 'exams'
                            ? 'Exam overview & prep gaps (A4)'
                            : 'Weekly timetable (A4)'}
                        </div>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        onExportCalendar();
                      }}
                      className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Calendar className="h-4 w-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
                      <div>
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          Export Calendar (.ics)
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Apple, Google, Outlook…
                        </div>
                      </div>
                    </button>
                  </div>
                )}
              </div>
            </>
          )}

          <button
            type="button"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Open settings"
            className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 sm:p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Mobile Sub-Bar: Workspace Switch + Undo/Redo + Optimize */}
      {activeSchedule && (
        <div className="flex md:hidden items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 px-3 py-1.5 overflow-x-auto">
          <div
            role="tablist"
            aria-label="Workspace view (mobile)"
            className="relative inline-grid grid-cols-3 rounded-full border border-slate-200/90 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800 p-0.5 shrink-0"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(33.333%-1.5px)] rounded-full bg-white dark:bg-slate-700 shadow-xs transition-transform duration-200 ease-out ${
                activeView === 'exams'
                  ? 'translate-x-full'
                  : activeView === 'classroom'
                    ? 'translate-x-[200%]'
                    : 'translate-x-0'
              }`}
            />
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'timetable'}
              onClick={() => onChangeView('timetable')}
              className={`relative z-10 inline-flex items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                activeView === 'timetable'
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <CalendarDays className="h-3 w-3" />
              <span>Time</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'exams'}
              onClick={() => onChangeView('exams')}
              className={`relative z-10 inline-flex items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                activeView === 'exams'
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <GraduationCap className="h-3 w-3" />
              <span>Exams</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'classroom'}
              onClick={() => onChangeView('classroom')}
              className={`relative z-10 inline-flex items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                activeView === 'classroom'
                  ? 'text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <LayoutGrid className="h-3 w-3" />
              <span>Room</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={onUndo}
                disabled={!canUndo}
                aria-label="Undo"
                className="rounded-md p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 disabled:pointer-events-none"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onRedo}
                disabled={!canRedo}
                aria-label="Redo"
                className="rounded-md p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-35 disabled:pointer-events-none"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>

            {activeView === 'timetable' && (
              <button
                type="button"
                onClick={onOptimize}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/40 px-2.5 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Optimize</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
