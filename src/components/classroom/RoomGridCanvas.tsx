import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  DoorOpen,
  Lock,
  LockOpen,
  RotateCw,
  User,
} from 'lucide-react';
import type {
  Classroom,
  ClassroomPerspective,
  ClassroomTable,
  LayoutSnapshot,
  SeatingPlanSummary,
  StudentProfile,
  TableRotation,
  TeacherProfile,
} from '../../types/classroom';
import {
  getCellWallType,
  getEffectiveFrontWallForPerspective,
  getTableOrientation,
  isCornerCell,
  transformCoordForPerspective,
  transformRotationForPerspective,
} from '../../utils/classroomGeometry';

interface BaseProps {
  layout: Classroom | LayoutSnapshot;
  perspective: ClassroomPerspective;
  darkMode?: boolean;
  compact?: boolean;
}

interface EditorModeProps extends BaseProps {
  mode: 'editor';
  selectedTableId: string | null;
  onCellClick: (rawX: number, rawY: number) => void;
  onCellPointerEnter?: (rawX: number, rawY: number, isPointerDown: boolean) => void;
  onSelectTable: (tableId: string | null) => void;
  onMoveTable: (tableId: string, toRawX: number, toRawY: number) => void;
  onRotateTable: (tableId: string) => void;
}

interface SeatingModeProps extends BaseProps {
  mode: 'seating';
  assignments: Record<string, string>; // tableId -> studentId
  studentsById: Map<string, StudentProfile>;
  teacher: TeacherProfile | null;
  pinnedTables: Record<string, string>; // studentId -> tableId
  summary?: SeatingPlanSummary;
  selectedStudentId?: string | null;
  hoveredStudentId?: string | null;
  onSelectStudent?: (studentId: string | null) => void;
  onHoverStudent?: (studentId: string | null) => void;
  onDropStudentOnTable?: (studentId: string, tableId: string) => void;
  onTogglePin?: (studentId: string, tableId: string) => void;
}

export type RoomGridCanvasProps = EditorModeProps | SeatingModeProps;

function getChairStyle(rotation: TableRotation, isTeacher: boolean): React.CSSProperties {
  const bg = isTeacher ? 'rgba(99, 102, 241, 0.7)' : 'rgba(100, 116, 139, 0.55)';
  switch (rotation) {
    case 0:
      return {
        bottom: '7%',
        left: '50%',
        transform: 'translateX(-50%)',
        width: '34%',
        height: '13%',
        backgroundColor: bg,
      };
    case 180:
      return {
        top: '7%',
        left: '50%',
        transform: 'translateX(-50%)',
        width: '34%',
        height: '13%',
        backgroundColor: bg,
      };
    case 90:
      return {
        left: '7%',
        top: '50%',
        transform: 'translateY(-50%)',
        width: '13%',
        height: '34%',
        backgroundColor: bg,
      };
    case 270:
      return {
        right: '7%',
        top: '50%',
        transform: 'translateY(-50%)',
        width: '13%',
        height: '34%',
        backgroundColor: bg,
      };
  }
}

function getTableRectStyle(rotation: TableRotation): React.CSSProperties {
  const orient = getTableOrientation(rotation);
  if (orient === 'horizontal') {
    return {
      width: '86%',
      height: '56%',
      left: '7%',
      top: rotation === 0 ? '18%' : '26%',
    };
  }
  return {
    width: '56%',
    height: '86%',
    top: '7%',
    left: rotation === 90 ? '26%' : '18%',
  };
}

function abbreviateName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1][0]}.`;
}

export function RoomGridCanvas(props: RoomGridCanvasProps) {
  const { layout, perspective, compact = false } = props;
  const { nx, ny } = layout;
  const cols = nx + 2;
  const rows = ny + 2;

  const [dragHoverCell, setDragHoverCell] = useState<string | null>(null);
  const [pointerDown, setPointerDown] = useState(false);

  const tableByCoord = useMemo(() => {
    const map = new Map<string, ClassroomTable>();
    for (const t of layout.tables) {
      map.set(`${t.x}:${t.y}`, t);
    }
    return map;
  }, [layout.tables]);

  const effectiveFront = getEffectiveFrontWallForPerspective(
    layout.frontWall,
    perspective
  );

  // Social highlights in seating mode
  const activeStudentId =
    props.mode === 'seating'
      ? props.hoveredStudentId ?? props.selectedStudentId ?? null
      : null;

  const likedIds = useMemo(() => {
    if (props.mode !== 'seating' || !activeStudentId) return new Set<string>();
    const st = props.studentsById.get(activeStudentId);
    if (!st) return new Set<string>();
    return new Set(st.likes.map((l) => l.studentId));
  }, [activeStudentId, props]);

  const dislikedIds = useMemo(() => {
    if (props.mode !== 'seating' || !activeStudentId) return new Set<string>();
    const st = props.studentsById.get(activeStudentId);
    const set = new Set<string>();
    if (st) {
      for (const d of st.dislikes) set.add(d.studentId);
    }
    // Dislike veto is symmetric visually
    for (const [sid, profile] of props.studentsById.entries()) {
      if (profile.dislikes.some((d) => d.studentId === activeStudentId)) {
        set.add(sid);
      }
    }
    return set;
  }, [activeStudentId, props]);

  const maxGridWidth = compact
    ? Math.min(720, cols * 74)
    : Math.min(920, Math.max(420, cols * 82));

  const renderCells = () => {
    const cells: React.ReactNode[] = [];
    for (let dispY = 0; dispY < rows; dispY++) {
      for (let dispX = 0; dispX < cols; dispX++) {
        // Inverse of perspective transform (it is its own inverse!)
        const raw = transformCoordForPerspective(
          dispX,
          dispY,
          nx,
          ny,
          perspective
        );
        const rawKey = `${raw.x}:${raw.y}`;
        const corner = isCornerCell(raw.x, raw.y, nx, ny);
        const wallType = getCellWallType(layout, raw.x, raw.y);
        const tbl = tableByCoord.get(rawKey) ?? null;
        const isDragHover = dragHoverCell === rawKey;

        // Render wall / window / door / board cells
        if (wallType) {
          let cellClasses =
            'bg-slate-600/90 dark:bg-slate-700 border-slate-700/70 dark:border-slate-600';
          let content: React.ReactNode = null;

          if (wallType === 'window') {
            cellClasses =
              'bg-sky-100 dark:bg-sky-900/60 border-sky-400/80 dark:border-sky-500/70';
            content = (
              <div className="flex h-full w-full items-center justify-center">
                <div className="h-[68%] w-[68%] rounded-xs border-2 border-sky-500/80 dark:border-sky-400 bg-sky-200/70 dark:bg-sky-800/60 flex items-center justify-center">
                  <span className="h-full w-px bg-sky-400/70" />
                </div>
              </div>
            );
          } else if (wallType === 'door') {
            cellClasses =
              'bg-amber-100 dark:bg-amber-950/60 border-amber-400/80 dark:border-amber-600/70';
            content = (
              <DoorOpen className="h-4 w-4 text-amber-700 dark:text-amber-300" />
            );
          } else if (wallType === 'board') {
            cellClasses =
              'bg-emerald-900 dark:bg-emerald-950 border-emerald-700 text-emerald-100';
            content = (
              <span className="text-[8px] sm:text-[9px] font-bold uppercase tracking-wider opacity-90">
                Board
              </span>
            );
          }

          cells.push(
            <button
              key={rawKey}
              type="button"
              disabled={props.mode !== 'editor' || corner}
              onPointerDown={() => {
                if (props.mode === 'editor' && !corner) {
                  props.onCellClick(raw.x, raw.y);
                }
              }}
              onPointerEnter={() => {
                if (props.mode === 'editor' && !corner) {
                  props.onCellPointerEnter?.(raw.x, raw.y, pointerDown);
                }
              }}
              title={
                corner
                  ? 'Corner wall'
                  : wallType === 'wall'
                    ? 'Wall'
                    : wallType === 'window'
                      ? 'Window'
                      : wallType === 'door'
                        ? 'Door'
                        : 'Board'
              }
              className={`relative aspect-square w-full border flex items-center justify-center select-none transition-colors ${cellClasses} ${
                props.mode === 'editor' && !corner
                  ? 'cursor-pointer hover:brightness-110'
                  : 'cursor-default'
              }`}
            >
              {content}
            </button>
          );
          continue;
        }

        // Interior open floor cell (optionally holding a 1x1 table)
        const isTeacher = tbl?.kind === 'teacher';
        const effRot = tbl
          ? transformRotationForPerspective(tbl.rotation, perspective)
          : (0 as TableRotation);

        const isSelectedEditor =
          props.mode === 'editor' && tbl !== null && props.selectedTableId === tbl.id;

        const assignedStudentId =
          props.mode === 'seating' && tbl && tbl.kind === 'student'
            ? props.assignments[tbl.id] ?? null
            : null;
        const assignedStudent =
          props.mode === 'seating' && assignedStudentId
            ? props.studentsById.get(assignedStudentId) ?? null
            : null;
        const isPinned =
          props.mode === 'seating' &&
          tbl !== null &&
          assignedStudentId !== null &&
          props.pinnedTables[assignedStudentId] === tbl.id;
        const diag =
          props.mode === 'seating' && assignedStudentId && props.summary
            ? props.summary.diagnostics[assignedStudentId]
            : undefined;
        const hasHardViolation = Boolean(diag && !diag.hardMet);

        const isSelectedStudent =
          props.mode === 'seating' &&
          assignedStudentId !== null &&
          props.selectedStudentId === assignedStudentId;
        const isLikedHighlight =
          props.mode === 'seating' &&
          assignedStudentId !== null &&
          activeStudentId !== null &&
          assignedStudentId !== activeStudentId &&
          likedIds.has(assignedStudentId) &&
          !dislikedIds.has(assignedStudentId);
        const isDislikedHighlight =
          props.mode === 'seating' &&
          assignedStudentId !== null &&
          activeStudentId !== null &&
          assignedStudentId !== activeStudentId &&
          dislikedIds.has(assignedStudentId);

        const tableSurfaceClasses = isTeacher
          ? 'bg-indigo-100 dark:bg-indigo-950/90 border-indigo-500 text-indigo-950 dark:text-indigo-100'
          : hasHardViolation
            ? 'bg-rose-50 dark:bg-rose-950/70 border-rose-500 text-rose-900 dark:text-rose-100 ring-1 ring-rose-500/40'
            : isSelectedStudent
              ? 'bg-indigo-50 dark:bg-indigo-950/70 border-indigo-500 ring-2 ring-indigo-500/50 text-slate-900 dark:text-slate-100'
              : isDislikedHighlight
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-400 ring-2 ring-rose-400/50 text-rose-900 dark:text-rose-100'
                : isLikedHighlight
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 ring-2 ring-emerald-400/50 text-emerald-900 dark:text-emerald-100'
                  : isSelectedEditor
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-500 ring-2 ring-indigo-500/50 text-slate-900 dark:text-slate-100'
                    : assignedStudent
                      ? 'bg-white dark:bg-slate-800 border-slate-400 dark:border-slate-500 text-slate-900 dark:text-slate-100 shadow-xs'
                      : tbl
                        ? 'bg-amber-50/90 dark:bg-slate-800/80 border-amber-400/80 dark:border-slate-500 text-slate-500 dark:text-slate-400'
                        : '';

        cells.push(
          <div
            key={rawKey}
            onPointerDown={() => {
              if (props.mode === 'editor') {
                props.onCellClick(raw.x, raw.y);
              }
            }}
            onPointerEnter={() => {
              if (props.mode === 'editor') {
                props.onCellPointerEnter?.(raw.x, raw.y, pointerDown);
              }
            }}
            onDragOver={(e) => {
              if (props.mode === 'editor' && !tbl) {
                e.preventDefault();
                if (dragHoverCell !== rawKey) setDragHoverCell(rawKey);
              } else if (props.mode === 'seating' && tbl && tbl.kind === 'student') {
                e.preventDefault();
                if (dragHoverCell !== rawKey) setDragHoverCell(rawKey);
              }
            }}
            onDragLeave={() => {
              if (dragHoverCell === rawKey) setDragHoverCell(null);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragHoverCell(null);
              try {
                const payload = JSON.parse(
                  e.dataTransfer.getData('application/json')
                ) as
                  | { type: 'table'; tableId: string }
                  | { type: 'student'; studentId: string };
                if (props.mode === 'editor' && payload.type === 'table' && !tbl) {
                  props.onMoveTable(payload.tableId, raw.x, raw.y);
                } else if (
                  props.mode === 'seating' &&
                  payload.type === 'student' &&
                  tbl &&
                  tbl.kind === 'student'
                ) {
                  props.onDropStudentOnTable?.(payload.studentId, tbl.id);
                }
              } catch {
                // ignore
              }
            }}
            className={`relative aspect-square w-full border border-slate-200/80 dark:border-slate-800/90 transition-colors select-none ${
              isDragHover
                ? 'bg-indigo-100/70 dark:bg-indigo-900/40 ring-2 ring-inset ring-indigo-500/60'
                : 'bg-slate-50/60 dark:bg-slate-900/70'
            } ${props.mode === 'editor' ? 'cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800/50' : ''}`}
          >
            {tbl && (
              <>
                {/* Chair side indicator showing facing direction */}
                <span
                  aria-hidden="true"
                  style={getChairStyle(effRot, isTeacher)}
                  className="pointer-events-none absolute rounded-full transition-all"
                />

                {/* Rectangular 1x1 table surface */}
                <div
                  role={props.mode === 'seating' || props.mode === 'editor' ? 'button' : undefined}
                  draggable={
                    (props.mode === 'editor') ||
                    (props.mode === 'seating' && tbl.kind === 'student' && assignedStudent !== null)
                  }
                  onDragStart={(e) => {
                    e.stopPropagation();
                    if (props.mode === 'editor') {
                      e.dataTransfer.setData(
                        'application/json',
                        JSON.stringify({ type: 'table', tableId: tbl.id })
                      );
                      e.dataTransfer.effectAllowed = 'move';
                    } else if (props.mode === 'seating' && assignedStudentId) {
                      e.dataTransfer.setData(
                        'application/json',
                        JSON.stringify({
                          type: 'student',
                          studentId: assignedStudentId,
                        })
                      );
                      e.dataTransfer.effectAllowed = 'move';
                    }
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (props.mode === 'editor') {
                      if (props.selectedTableId === tbl.id) {
                        props.onRotateTable(tbl.id);
                      } else {
                        props.onSelectTable(tbl.id);
                      }
                    } else if (props.mode === 'seating' && tbl.kind === 'student') {
                      // Click-to-swap support (especially useful on mobile/touch)
                      if (
                        props.selectedStudentId &&
                        props.selectedStudentId !== assignedStudentId
                      ) {
                        props.onDropStudentOnTable?.(
                          props.selectedStudentId,
                          tbl.id
                        );
                        props.onSelectStudent?.(null);
                      } else if (assignedStudentId) {
                        props.onSelectStudent?.(
                          props.selectedStudentId === assignedStudentId
                            ? null
                            : assignedStudentId
                        );
                      }
                    }
                  }}
                  onMouseEnter={() => {
                    if (props.mode === 'seating' && assignedStudentId) {
                      props.onHoverStudent?.(assignedStudentId);
                    }
                  }}
                  onMouseLeave={() => {
                    if (props.mode === 'seating') {
                      props.onHoverStudent?.(null);
                    }
                  }}
                  style={getTableRectStyle(effRot)}
                  className={`group absolute flex flex-col items-center justify-center rounded-md border px-0.5 text-center transition-all cursor-pointer ${tableSurfaceClasses}`}
                >
                  {isTeacher ? (
                    <div className="flex flex-col items-center justify-center min-w-0 max-w-full leading-none px-0.5">
                      <User className="h-3 w-3 shrink-0 opacity-80" />
                      <span className="mt-0.5 truncate max-w-full text-[8px] sm:text-[9px] font-bold">
                        {props.mode === 'seating' && props.teacher
                          ? abbreviateName(props.teacher.name)
                          : 'Teacher'}
                      </span>
                    </div>
                  ) : props.mode === 'seating' ? (
                    assignedStudent ? (
                      <>
                        <span className="line-clamp-2 break-words text-[8px] sm:text-[10px] font-semibold leading-tight px-0.5">
                          {compact
                            ? abbreviateName(assignedStudent.name)
                            : assignedStudent.name}
                        </span>
                        {/* Pin button on hover or when pinned */}
                        {props.onTogglePin && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              props.onTogglePin?.(assignedStudent.id, tbl.id);
                            }}
                            title={
                              isPinned
                                ? 'Unpin student from this seat'
                                : 'Pin student to this seat across weeks'
                            }
                            className={`absolute -top-1.5 -right-1.5 rounded-full p-0.5 shadow-xs transition-opacity ${
                              isPinned
                                ? 'opacity-100 bg-indigo-600 text-white'
                                : 'opacity-0 group-hover:opacity-100 bg-white dark:bg-slate-700 text-slate-500 border border-slate-300 dark:border-slate-600'
                            }`}
                          >
                            {isPinned ? (
                              <Lock className="h-2.5 w-2.5" />
                            ) : (
                              <LockOpen className="h-2.5 w-2.5" />
                            )}
                          </button>
                        )}
                        {hasHardViolation && (
                          <span
                            title={diag?.unmetNotes.join(', ')}
                            className="absolute -bottom-1.5 -right-1.5 rounded-full bg-rose-600 p-0.5 text-white shadow-xs"
                          >
                            <AlertTriangle className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-[8px] sm:text-[9px] text-slate-400 dark:text-slate-500">
                        Empty
                      </span>
                    )
                  ) : (
                    <span className="flex items-center justify-center text-slate-400 dark:text-slate-500">
                      <RotateCw className="h-2.5 w-2.5 opacity-0 group-hover:opacity-80 transition-opacity" />
                    </span>
                  )}
                </div>
              </>
            )}
          </div>
        );
      }
    }
    return cells;
  };

  return (
    <div
      className="flex flex-col items-center gap-1.5 w-full"
      onPointerDown={() => setPointerDown(true)}
      onPointerUp={() => setPointerDown(false)}
      onPointerLeave={() => setPointerDown(false)}
    >
      {effectiveFront === 'top' && (
        <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
          Front Wall
        </span>
      )}

      <div className="flex items-center gap-1.5 w-full justify-center">
        {effectiveFront === 'left' && (
          <span className="[writing-mode:vertical-rl] rotate-180 text-[10px] font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400 shrink-0">
            Front Wall
          </span>
        )}

        <div
          className="grid w-full rounded-xl overflow-hidden border border-slate-300 dark:border-slate-700 shadow-sm bg-slate-200 dark:bg-slate-800"
          style={{
            maxWidth: `${maxGridWidth}px`,
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          }}
        >
          {renderCells()}
        </div>

        {effectiveFront === 'right' && (
          <span className="[writing-mode:vertical-rl] text-[10px] font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400 shrink-0">
            Front Wall
          </span>
        )}
      </div>

      {effectiveFront === 'bottom' && (
        <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
          Front Wall
        </span>
      )}
    </div>
  );
}
