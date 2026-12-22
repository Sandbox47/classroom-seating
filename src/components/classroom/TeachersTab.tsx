import { useMemo, useState } from 'react';
import { GraduationCap, Plus, Trash2 } from 'lucide-react';
import type { TeacherInput } from '../../hooks/useSchedules';
import type { SchoolClass, TeacherProfile } from '../../types/classroom';

interface TeachersTabProps {
  teachers: TeacherProfile[];
  classes: SchoolClass[];
  onAddTeacher: (input: TeacherInput) => TeacherProfile;
  onUpdateTeacher: (teacherId: string, patch: Partial<TeacherInput>) => void;
  onDeleteTeacher: (teacherId: string) => void;
  onNotify: (msg: string) => void;
}

export function TeachersTab({
  teachers,
  classes,
  onAddTeacher,
  onUpdateTeacher,
  onDeleteTeacher,
  onNotify,
}: TeachersTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    () => teachers[0]?.id ?? null
  );

  const selected = useMemo(
    () => teachers.find((t) => t.id === selectedId) ?? teachers[0] ?? null,
    [teachers, selectedId]
  );

  const assignedClassIds = useMemo(() => {
    if (!selected) return new Set<string>();
    return new Set(
      classes.filter((c) => c.teacherId === selected.id).map((c) => c.id)
    );
  }, [classes, selected]);

  const handleAdd = () => {
    const created = onAddTeacher({ name: 'New Teacher' });
    setSelectedId(created.id);
    onNotify('Teacher profile created');
  };

  const toggleClass = (classId: string) => {
    if (!selected) return;
    const next = new Set(assignedClassIds);
    if (next.has(classId)) next.delete(classId);
    else next.add(classId);
    onUpdateTeacher(selected.id, { assignedClassIds: Array.from(next) });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-4 items-start">
      <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-3.5 py-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Teachers ({teachers.length})
          </h3>
          <button
            type="button"
            onClick={handleAdd}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 px-2.5 py-1 text-xs font-semibold text-white dark:text-slate-900"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>

        <div className="p-2 space-y-1 max-h-[540px] overflow-y-auto">
          {teachers.length === 0 ? (
            <p className="p-3 text-center text-xs text-slate-400">
              No teachers yet. Add one to assign them to classes.
            </p>
          ) : (
            teachers.map((t) => {
              const count = classes.filter((c) => c.teacherId === t.id).length;
              const isActive = t.id === selected?.id;
              return (
                <div
                  key={t.id}
                  onClick={() => setSelectedId(t.id)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 cursor-pointer transition-colors ${
                    isActive
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {t.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t.shortCode ? `${t.shortCode} · ` : ''}
                      {count} class{count === 1 ? '' : 'es'}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {selected ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs p-5 space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
                <GraduationCap className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {selected.name}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Workspace teacher profile
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onDeleteTeacher(selected.id);
                setSelectedId(null);
                onNotify('Teacher deleted');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Name
              </label>
              <input
                type="text"
                value={selected.name}
                onChange={(e) =>
                  onUpdateTeacher(selected.id, { name: e.target.value })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Short Code (optional)
              </label>
              <input
                type="text"
                value={selected.shortCode ?? ''}
                onChange={(e) =>
                  onUpdateTeacher(selected.id, { shortCode: e.target.value })
                }
                placeholder="e.g. MUE"
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              Notes
            </label>
            <textarea
              rows={2}
              value={selected.notes ?? ''}
              onChange={(e) =>
                onUpdateTeacher(selected.id, { notes: e.target.value })
              }
              placeholder="Subjects, room preferences, email..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
              Classes Taught
            </label>
            {classes.length === 0 ? (
              <p className="text-xs text-slate-400">
                Create classes in the &ldquo;Classes & Seating&rdquo; tab to assign them here.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {classes.map((cls) => {
                  const checked = assignedClassIds.has(cls.id);
                  return (
                    <label
                      key={cls.id}
                      className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30 font-semibold text-slate-900 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleClass(cls.id)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                      <span className="truncate">{cls.name}</span>
                      {cls.shortCode && (
                        <span className="ml-auto text-[10px] text-slate-400">
                          {cls.shortCode}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Select or create a teacher profile
          </p>
          <button
            type="button"
            onClick={handleAdd}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Teacher
          </button>
        </div>
      )}
    </div>
  );
}
