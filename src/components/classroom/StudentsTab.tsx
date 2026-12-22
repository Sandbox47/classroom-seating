import { useMemo, useState } from 'react';
import {
  Heart,
  Plus,
  Search,
  ThumbsDown,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { StudentInput } from '../../hooks/useSchedules';
import type {
  ConstraintPriority,
  SchoolClass,
  SocialPriority,
  StudentProfile,
} from '../../types/classroom';

interface StudentsTabProps {
  students: StudentProfile[];
  classes: SchoolClass[];
  onAddStudent: (input: StudentInput) => StudentProfile;
  onAddStudentsBatch: (names: string[], enrollClassId?: string | null) => StudentProfile[];
  onUpdateStudent: (studentId: string, patch: Partial<StudentInput>) => void;
  onDeleteStudent: (studentId: string) => void;
  onNotify: (msg: string) => void;
}

const PRIORITY_LEVELS: Array<{ id: ConstraintPriority; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'low', label: 'Nice to have' },
  { id: 'high', label: 'Important' },
  { id: 'hard', label: 'Hard' },
];

const SOCIAL_LEVELS: Array<{ id: SocialPriority; label: string }> = [
  { id: 'low', label: 'Nice' },
  { id: 'high', label: 'Important' },
  { id: 'hard', label: 'Hard' },
];

function PriorityToggle({
  value,
  onChange,
}: {
  value: ConstraintPriority;
  onChange: (next: ConstraintPriority) => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800 p-0.5">
      {PRIORITY_LEVELS.map((lvl) => (
        <button
          key={lvl.id}
          type="button"
          onClick={() => onChange(lvl.id)}
          className={`rounded-md px-2 py-1 text-[10px] font-semibold transition-colors whitespace-nowrap ${
            value === lvl.id
              ? lvl.id === 'hard'
                ? 'bg-rose-600 text-white shadow-2xs'
                : lvl.id === 'high'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : lvl.id === 'low'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'bg-white dark:bg-slate-700 text-slate-500 shadow-2xs'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          {lvl.label}
        </button>
      ))}
    </div>
  );
}

export function StudentsTab({
  students,
  classes,
  onAddStudent,
  onAddStudentsBatch,
  onUpdateStudent,
  onDeleteStudent,
  onNotify,
}: StudentsTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(
    () => students[0]?.id ?? null
  );
  const [search, setSearch] = useState('');
  const [peerQuery, setPeerQuery] = useState('');
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [batchClassId, setBatchClassId] = useState<string>('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => s.name.toLowerCase().includes(q));
  }, [students, search]);

  const selected = useMemo(
    () => students.find((s) => s.id === selectedId) ?? students[0] ?? null,
    [students, selectedId]
  );

  const enrolledClassIds = useMemo(() => {
    if (!selected) return new Set<string>();
    return new Set(
      classes.filter((c) => c.studentIds.includes(selected.id)).map((c) => c.id)
    );
  }, [classes, selected]);

  const candidatePeers = useMemo(() => {
    if (!selected) return [];
    const excluded = new Set<string>([
      selected.id,
      ...selected.likes.map((l) => l.studentId),
      ...selected.dislikes.map((d) => d.studentId),
    ]);
    const q = peerQuery.trim().toLowerCase();
    return students
      .filter((s) => !excluded.has(s.id))
      .filter((s) => !q || s.name.toLowerCase().includes(q))
      .slice(0, 12);
  }, [students, selected, peerQuery]);

  const studentById = useMemo(
    () => new Map(students.map((s) => [s.id, s])),
    [students]
  );

  const handleAdd = () => {
    const created = onAddStudent({ name: 'New Student' });
    setSelectedId(created.id);
    onNotify('Student profile created');
  };

  const handleBatchSubmit = () => {
    const lines = batchText.split(/\r?\n/);
    const created = onAddStudentsBatch(lines, batchClassId || null);
    if (created.length > 0) {
      setSelectedId(created[0].id);
      onNotify(`Added ${created.length} student${created.length === 1 ? '' : 's'}`);
    }
    setBatchText('');
    setBatchOpen(false);
  };

  const toggleClass = (classId: string) => {
    if (!selected) return;
    const next = new Set(enrolledClassIds);
    if (next.has(classId)) next.delete(classId);
    else next.add(classId);
    onUpdateStudent(selected.id, { enrolledClassIds: Array.from(next) });
  };

  const prefs = selected?.preferences;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-4 items-start">
      {/* Directory */}
      <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 px-3.5 py-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Students ({students.length})
          </h3>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setBatchOpen(true)}
              title="Batch import students (one name per line)"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Upload className="h-3 w-3" />
              Batch
            </button>
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 px-2 py-1 text-xs font-semibold text-white dark:text-slate-900"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        </div>

        <div className="p-2 border-b border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter students..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-8 pr-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="p-2 space-y-1 max-h-[520px] overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="p-3 text-center text-xs text-slate-400">
              No students match.
            </p>
          ) : (
            filtered.map((s) => {
              const isActive = s.id === selected?.id;
              const classCount = classes.filter((c) =>
                c.studentIds.includes(s.id)
              ).length;
              const ruleCount =
                (s.preferences.windowPriority !== 'off' ? 1 : 0) +
                (s.preferences.minFrontPriority !== 'off' ? 1 : 0) +
                (s.preferences.maxFrontPriority !== 'off' ? 1 : 0) +
                (s.preferences.orientationPriority !== 'off' ? 1 : 0) +
                s.likes.length +
                s.dislikes.length;
              return (
                <div
                  key={s.id}
                  onClick={() => setSelectedId(s.id)}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 cursor-pointer transition-colors ${
                    isActive
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {s.name}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400">
                      {classCount} class{classCount === 1 ? '' : 'es'}
                      {ruleCount > 0 ? ` · ${ruleCount} rule${ruleCount === 1 ? '' : 's'}` : ''}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Profile Editor */}
      {selected && prefs ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs p-5 space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400">
                <Users className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {selected.name}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Student profile & seating preferences
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onDeleteStudent(selected.id);
                setSelectedId(null);
                onNotify('Student deleted');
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
                  onUpdateStudent(selected.id, { name: e.target.value })
                }
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Notes (optional)
              </label>
              <input
                type="text"
                value={selected.notes ?? ''}
                onChange={(e) =>
                  onUpdateStudent(selected.id, { notes: e.target.value })
                }
                placeholder="e.g. Left-handed, wears glasses..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Placement Preferences */}
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Table & Placement Preferences
            </h4>

            {/* Window */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Window
                </span>
                <select
                  value={prefs.windowPreference}
                  onChange={(e) =>
                    onUpdateStudent(selected.id, {
                      preferences: {
                        ...prefs,
                        windowPreference: e.target.value as 'near' | 'away',
                      },
                    })
                  }
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                >
                  <option value="near">Close to window (&lt; 1.5 cells)</option>
                  <option value="away">Away from window</option>
                </select>
              </div>
              <PriorityToggle
                value={prefs.windowPriority}
                onChange={(windowPriority) =>
                  onUpdateStudent(selected.id, {
                    preferences: { ...prefs, windowPriority },
                  })
                }
              />
            </div>

            {/* Min distance from front */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Min distance from front
                </span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={prefs.minFrontDistance ?? 1}
                  onChange={(e) =>
                    onUpdateStudent(selected.id, {
                      preferences: {
                        ...prefs,
                        minFrontDistance: Math.max(1, Number(e.target.value) || 1),
                      },
                    })
                  }
                  className="w-16 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs tabular-nums"
                />
                <span className="text-[11px] text-slate-400">rows</span>
              </div>
              <PriorityToggle
                value={prefs.minFrontPriority}
                onChange={(minFrontPriority) =>
                  onUpdateStudent(selected.id, {
                    preferences: { ...prefs, minFrontPriority },
                  })
                }
              />
            </div>

            {/* Max distance from front */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Max distance from front
                </span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={prefs.maxFrontDistance ?? 3}
                  onChange={(e) =>
                    onUpdateStudent(selected.id, {
                      preferences: {
                        ...prefs,
                        maxFrontDistance: Math.max(1, Number(e.target.value) || 1),
                      },
                    })
                  }
                  className="w-16 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs tabular-nums"
                />
                <span className="text-[11px] text-slate-400">rows</span>
              </div>
              <PriorityToggle
                value={prefs.maxFrontPriority}
                onChange={(maxFrontPriority) =>
                  onUpdateStudent(selected.id, {
                    preferences: { ...prefs, maxFrontPriority },
                  })
                }
              />
            </div>

            {/* Table Orientation */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-3">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  Table orientation
                </span>
                <select
                  value={prefs.preferredOrientation}
                  onChange={(e) =>
                    onUpdateStudent(selected.id, {
                      preferences: {
                        ...prefs,
                        preferredOrientation: e.target.value as
                          | 'horizontal'
                          | 'vertical',
                      },
                    })
                  }
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                >
                  <option value="horizontal">Horizontal</option>
                  <option value="vertical">Vertical</option>
                </select>
              </div>
              <PriorityToggle
                value={prefs.orientationPriority}
                onChange={(orientationPriority) =>
                  onUpdateStudent(selected.id, {
                    preferences: { ...prefs, orientationPriority },
                  })
                }
              />
            </div>
          </div>

          {/* Likes & Dislikes */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/30 dark:bg-emerald-950/15 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                <Heart className="h-3.5 w-3.5" />
                <span>Likes ({selected.likes.length})</span>
              </div>
              {selected.likes.length === 0 ? (
                <p className="text-[11px] text-slate-400">None selected yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {selected.likes.map((rule) => {
                    const peer = studentById.get(rule.studentId);
                    if (!peer) return null;
                    return (
                      <div
                        key={rule.studentId}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900/50 px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate font-medium">{peer.name}</span>
                        <div className="flex items-center gap-1">
                          <select
                            value={rule.priority}
                            onChange={(e) =>
                              onUpdateStudent(selected.id, {
                                likes: selected.likes.map((r) =>
                                  r.studentId === rule.studentId
                                    ? { ...r, priority: e.target.value as SocialPriority }
                                    : r
                                ),
                              })
                            }
                            className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-0.5 text-[10px]"
                          >
                            {SOCIAL_LEVELS.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateStudent(selected.id, {
                                likes: selected.likes.filter(
                                  (r) => r.studentId !== rule.studentId
                                ),
                              })
                            }
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/30 dark:bg-rose-950/15 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-800 dark:text-rose-300">
                <ThumbsDown className="h-3.5 w-3.5" />
                <span>Dislikes ({selected.dislikes.length})</span>
              </div>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">
                Hard dislikes block direct desk-partner adjacency (vetoes one-way likes).
              </p>
              {selected.dislikes.length === 0 ? (
                <p className="text-[11px] text-slate-400">None selected yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {selected.dislikes.map((rule) => {
                    const peer = studentById.get(rule.studentId);
                    if (!peer) return null;
                    return (
                      <div
                        key={rule.studentId}
                        className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-rose-200/80 dark:border-rose-900/50 px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate font-medium">{peer.name}</span>
                        <div className="flex items-center gap-1">
                          <select
                            value={rule.priority}
                            onChange={(e) =>
                              onUpdateStudent(selected.id, {
                                dislikes: selected.dislikes.map((r) =>
                                  r.studentId === rule.studentId
                                    ? { ...r, priority: e.target.value as SocialPriority }
                                    : r
                                ),
                              })
                            }
                            className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-1.5 py-0.5 text-[10px]"
                          >
                            {SOCIAL_LEVELS.map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateStudent(selected.id, {
                                dislikes: selected.dislikes.filter(
                                  (r) => r.studentId !== rule.studentId
                                ),
                              })
                            }
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Add peer relation */}
          {students.length > 1 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Add Like / Dislike Rule
                </span>
                <input
                  type="text"
                  value={peerQuery}
                  onChange={(e) => setPeerQuery(e.target.value)}
                  placeholder="Search classmate..."
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs w-44"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {candidatePeers.map((peer) => (
                  <div
                    key={peer.id}
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 pl-2.5 pr-1 py-0.5 text-[11px]"
                  >
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {peer.name}
                    </span>
                    <button
                      type="button"
                      title={`Mark ${peer.name} as liked`}
                      onClick={() =>
                        onUpdateStudent(selected.id, {
                          likes: [
                            ...selected.likes,
                            { studentId: peer.id, priority: 'low' },
                          ],
                        })
                      }
                      className="rounded-full p-1 text-emerald-600 hover:bg-emerald-100 dark:hover:bg-emerald-950"
                    >
                      <Heart className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title={`Mark ${peer.name} as disliked (hard default)`}
                      onClick={() =>
                        onUpdateStudent(selected.id, {
                          dislikes: [
                            ...selected.dislikes,
                            { studentId: peer.id, priority: 'hard' },
                          ],
                        })
                      }
                      className="rounded-full p-1 text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-950"
                    >
                      <ThumbsDown className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Classes Taken (Bidirectional) */}
          <div>
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
              Classes Taken
            </h4>
            {classes.length === 0 ? (
              <p className="text-xs text-slate-400">
                Create classes in the &ldquo;Classes & Seating&rdquo; tab to enroll students here.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {classes.map((cls) => {
                  const checked = enrolledClassIds.has(cls.id);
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
            Select or add a student profile
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <button
              type="button"
              onClick={handleAdd}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Student
            </button>
            <button
              type="button"
              onClick={() => setBatchOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              <Upload className="h-3.5 w-3.5" />
              Batch Import
            </button>
          </div>
        </div>
      )}

      {/* Batch Import Modal */}
      {batchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Batch Import Students
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Paste one student name per line to quickly create profiles.
            </p>
            <textarea
              rows={7}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder={'Alice Meyer\nLukas Weber\nSophie Klein'}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
            />
            {classes.length > 0 && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Also enroll in class (optional)
                </label>
                <select
                  value={batchClassId}
                  onChange={(e) => setBatchClassId(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs"
                >
                  <option value="">Do not enroll yet</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setBatchOpen(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBatchSubmit}
                className="rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-white dark:text-slate-900"
              >
                Import Students
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
