import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Armchair,
  Copy,
  DoorOpen,
  Eraser,
  LayoutGrid,
  MousePointer2,
  Plus,
  RotateCw,
  Square,
  Trash2,
  UserSquare2,
  Wind,
} from 'lucide-react';
import type {
  Classroom,
  ClassroomTable,
  WallSide,
  WallTileType,
} from '../../types/classroom';
import {
  MAX_ROOM_DIM,
  MIN_ROOM_DIM,
  clampRoomDim,
  computeTableAttributes,
  countStudentSeats,
  getCellWallType,
  isCornerCell,
  isInteriorCell,
  isPerimeterCell,
  previewClassroomResize,
  rotateTableClockwise,
  setCellWallType,
} from '../../utils/classroomGeometry';
import {
  CLASSROOM_PRESETS,
  type ClassroomPresetId,
} from '../../utils/classroomPresets';
import { createId } from '../../utils/id';
import { RoomGridCanvas } from './RoomGridCanvas';

type EditorTool =
  | 'select'
  | 'student-table'
  | 'teacher-desk'
  | 'erase'
  | 'wall'
  | 'window'
  | 'door'
  | 'board';

interface ClassroomEditorTabProps {
  classrooms: Classroom[];
  onAddClassroom: (
    presetId: ClassroomPresetId,
    nx: number,
    ny: number,
    name?: string
  ) => Classroom;
  onUpdateClassroom: (roomId: string, updater: (room: Classroom) => Classroom) => void;
  onResizeClassroom: (roomId: string, newNx: number, newNy: number) => void;
  onApplyPreset: (roomId: string, presetId: ClassroomPresetId) => void;
  onDuplicateClassroom: (roomId: string) => Classroom | null;
  onDeleteClassroom: (roomId: string) => void;
  onNotify: (msg: string) => void;
}

const TOOL_BUTTONS: Array<{
  id: EditorTool;
  label: string;
  icon: typeof MousePointer2;
  hint: string;
}> = [
  { id: 'select', label: 'Select', icon: MousePointer2, hint: 'Click table to select/rotate, drag to move' },
  { id: 'student-table', label: 'Desk', icon: Armchair, hint: 'Place 1×1 student table' },
  { id: 'teacher-desk', label: 'Teacher', icon: UserSquare2, hint: 'Place 1×1 teacher desk (unique)' },
  { id: 'erase', label: 'Erase', icon: Eraser, hint: 'Clear table or interior wall' },
  { id: 'window', label: 'Window', icon: Wind, hint: 'Paint window wall tile' },
  { id: 'door', label: 'Door', icon: DoorOpen, hint: 'Paint door wall tile' },
  { id: 'board', label: 'Board', icon: LayoutGrid, hint: 'Paint board wall tile' },
  { id: 'wall', label: 'Wall', icon: Square, hint: 'Paint solid wall or interior pillar' },
];

export function ClassroomEditorTab({
  classrooms,
  onAddClassroom,
  onUpdateClassroom,
  onResizeClassroom,
  onApplyPreset,
  onDuplicateClassroom,
  onDeleteClassroom,
  onNotify,
}: ClassroomEditorTabProps) {
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(
    () => classrooms[0]?.id ?? null
  );
  const [tool, setTool] = useState<EditorTool>('select');
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [pendingResize, setPendingResize] = useState<{
    nx: number;
    ny: number;
    clippedStudentTables: number;
    teacherDeskClipped: boolean;
    clippedInteriorWalls: number;
  } | null>(null);

  const [newRoomOpen, setNewRoomOpen] = useState(false);
  const [newRoomName, setNewRoomName] = useState('');
  const [newRoomNx, setNewRoomNx] = useState(6);
  const [newRoomNy, setNewRoomNy] = useState(5);
  const [newRoomPreset, setNewRoomPreset] = useState<ClassroomPresetId>('rows');

  const activeRoom = useMemo(
    () => classrooms.find((r) => r.id === selectedRoomId) ?? classrooms[0] ?? null,
    [classrooms, selectedRoomId]
  );

  const selectedTable = useMemo(() => {
    if (!activeRoom || !selectedTableId) return null;
    return activeRoom.tables.find((t) => t.id === selectedTableId) ?? null;
  }, [activeRoom, selectedTableId]);

  const selectedTableAttrs = useMemo(() => {
    if (!activeRoom || !selectedTable) return null;
    return computeTableAttributes(selectedTable, activeRoom);
  }, [activeRoom, selectedTable]);

  const applyToolAt = (rawX: number, rawY: number, isDragPaint = false) => {
    if (!activeRoom) return;
    if (isCornerCell(rawX, rawY, activeRoom.nx, activeRoom.ny)) return;

    const isPerim = isPerimeterCell(rawX, rawY, activeRoom.nx, activeRoom.ny);
    const isInterior = isInteriorCell(rawX, rawY, activeRoom.nx, activeRoom.ny);

    if (tool === 'select') {
      if (isDragPaint) return;
      const tbl = activeRoom.tables.find((t) => t.x === rawX && t.y === rawY);
      setSelectedTableId(tbl?.id ?? null);
      return;
    }

    if (tool === 'wall' || tool === 'window' || tool === 'door' || tool === 'board') {
      const nextType: WallTileType = tool;
      onUpdateClassroom(activeRoom.id, (room) =>
        setCellWallType(room, rawX, rawY, nextType)
      );
      if (selectedTable && selectedTable.x === rawX && selectedTable.y === rawY) {
        setSelectedTableId(null);
      }
      return;
    }

    if (tool === 'erase') {
      onUpdateClassroom(activeRoom.id, (room) => {
        if (isPerim) {
          return setCellWallType(room, rawX, rawY, 'wall');
        }
        const cleared = setCellWallType(room, rawX, rawY, null);
        return {
          ...cleared,
          tables: cleared.tables.filter((t) => !(t.x === rawX && t.y === rawY)),
        };
      });
      if (selectedTable && selectedTable.x === rawX && selectedTable.y === rawY) {
        setSelectedTableId(null);
      }
      return;
    }

    if (!isInterior) return;
    if (getCellWallType(activeRoom, rawX, rawY) !== null) {
      if (!isDragPaint) onNotify('Clear interior wall tile first');
      return;
    }

    const existing = activeRoom.tables.find((t) => t.x === rawX && t.y === rawY);

    if (tool === 'student-table') {
      if (existing) {
        if (!isDragPaint && existing.kind === 'student') {
          onUpdateClassroom(activeRoom.id, (room) => ({
            ...room,
            tables: room.tables.map((t) =>
              t.id === existing.id
                ? { ...t, rotation: rotateTableClockwise(t.rotation) }
                : t
            ),
          }));
          setSelectedTableId(existing.id);
        }
        return;
      }
      const created: ClassroomTable = {
        id: createId('tbl'),
        kind: 'student',
        x: rawX,
        y: rawY,
        rotation: 0,
      };
      onUpdateClassroom(activeRoom.id, (room) => ({
        ...room,
        tables: [...room.tables, created],
      }));
      setSelectedTableId(created.id);
      return;
    }

    if (tool === 'teacher-desk') {
      if (isDragPaint) return;
      if (existing && existing.kind === 'teacher') {
        onUpdateClassroom(activeRoom.id, (room) => ({
          ...room,
          tables: room.tables.map((t) =>
            t.id === existing.id
              ? { ...t, rotation: rotateTableClockwise(t.rotation) }
              : t
          ),
        }));
        setSelectedTableId(existing.id);
        return;
      }
      const created: ClassroomTable = {
        id: createId('tdesk'),
        kind: 'teacher',
        x: rawX,
        y: rawY,
        rotation: 180,
      };
      onUpdateClassroom(activeRoom.id, (room) => ({
        ...room,
        tables: [
          ...room.tables.filter((t) => t.kind !== 'teacher' && !(t.x === rawX && t.y === rawY)),
          created,
        ],
      }));
      setSelectedTableId(created.id);
    }
  };

  const requestResize = (newNx: number, newNy: number) => {
    if (!activeRoom) return;
    const clampedNx = clampRoomDim(newNx);
    const clampedNy = clampRoomDim(newNy);
    if (clampedNx === activeRoom.nx && clampedNy === activeRoom.ny) return;

    const preview = previewClassroomResize(activeRoom, clampedNx, clampedNy);
    if (
      preview.clippedStudentTables > 0 ||
      preview.teacherDeskClipped ||
      preview.clippedInteriorWalls > 0
    ) {
      setPendingResize({ nx: clampedNx, ny: clampedNy, ...preview });
      return;
    }
    onResizeClassroom(activeRoom.id, clampedNx, clampedNy);
    onNotify(`Resized room to ${clampedNx}×${clampedNy}`);
  };

  const handleCreateRoom = () => {
    const created = onAddClassroom(
      newRoomPreset,
      newRoomNx,
      newRoomNy,
      newRoomName.trim() || undefined
    );
    setSelectedRoomId(created.id);
    setSelectedTableId(null);
    setNewRoomOpen(false);
    setNewRoomName('');
    onNotify(`Created "${created.name}"`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-4 items-start">
      {/* Left: Classroom List */}
      <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-3.5 py-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Classrooms ({classrooms.length})
          </h3>
          <button
            type="button"
            onClick={() => setNewRoomOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-slate-100 px-2.5 py-1 text-xs font-semibold text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200"
          >
            <Plus className="h-3.5 w-3.5" />
            New
          </button>
        </div>

        <div className="p-2 space-y-1 max-h-[520px] overflow-y-auto">
          {classrooms.length === 0 ? (
            <p className="p-3 text-center text-xs text-slate-400">
              Create your first classroom to place tables and windows.
            </p>
          ) : (
            classrooms.map((room) => {
              const seats = countStudentSeats(room);
              const isSelected = room.id === activeRoom?.id;
              return (
                <div
                  key={room.id}
                  onClick={() => {
                    setSelectedRoomId(room.id);
                    setSelectedTableId(null);
                  }}
                  className={`group flex items-center justify-between gap-2 rounded-xl border px-3 py-2 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {room.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {room.nx}×{room.ny} · {seats} seat{seats === 1 ? '' : 's'}
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const copy = onDuplicateClassroom(room.id);
                        if (copy) {
                          setSelectedRoomId(copy.id);
                          onNotify(`Duplicated "${copy.name}"`);
                        }
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-700 dark:hover:text-slate-200"
                      title="Duplicate room"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteClassroom(room.id);
                        if (selectedRoomId === room.id) setSelectedRoomId(null);
                        onNotify(`Deleted "${room.name}"`);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-600"
                      title="Delete room"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Right: Visual Grid Editor */}
      {activeRoom ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs p-4 space-y-4">
          {/* Room Meta & Resize Controls */}
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Room Name
                </label>
                <input
                  type="text"
                  value={activeRoom.name}
                  onChange={(e) =>
                    onUpdateClassroom(activeRoom.id, (r) => ({
                      ...r,
                      name: e.target.value,
                    }))
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100 w-44"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Width (nx)
                </label>
                <input
                  type="number"
                  min={MIN_ROOM_DIM}
                  max={MAX_ROOM_DIM}
                  value={activeRoom.nx}
                  onChange={(e) => requestResize(Number(e.target.value), activeRoom.ny)}
                  className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Depth (ny)
                </label>
                <input
                  type="number"
                  min={MIN_ROOM_DIM}
                  max={MAX_ROOM_DIM}
                  value={activeRoom.ny}
                  onChange={(e) => requestResize(activeRoom.nx, Number(e.target.value))}
                  className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Front Wall
                </label>
                <select
                  value={activeRoom.frontWall}
                  onChange={(e) =>
                    onUpdateClassroom(activeRoom.id, (r) => ({
                      ...r,
                      frontWall: e.target.value as WallSide,
                    }))
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="top">Top</option>
                  <option value="bottom">Bottom</option>
                  <option value="left">Left</option>
                  <option value="right">Right</option>
                </select>
              </div>
            </div>

            {/* 1-Click Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mr-1">
                Presets:
              </span>
              {CLASSROOM_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  onClick={() => {
                    onApplyPreset(activeRoom.id, preset.id);
                    setSelectedTableId(null);
                    onNotify(`Applied "${preset.label}" layout`);
                  }}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tool Palette */}
          <div className="flex flex-wrap items-center gap-1.5">
            {TOOL_BUTTONS.map((btn) => {
              const Icon = btn.icon;
              const active = tool === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  title={btn.hint}
                  onClick={() => setTool(btn.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{btn.label}</span>
                </button>
              );
            })}
            <span className="ml-auto text-[11px] text-slate-400 tabular-nums">
              {countStudentSeats(activeRoom)} student seats ·{' '}
              {activeRoom.tables.some((t) => t.kind === 'teacher')
                ? 'Teacher desk placed'
                : 'No teacher desk'}
            </span>
          </div>

          {/* Grid Canvas + Selected Table Inspector */}
          <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_230px] gap-4 items-start">
            <div className="flex justify-center rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3 sm:p-4 overflow-x-auto">
              <RoomGridCanvas
                mode="editor"
                layout={activeRoom}
                perspective="front-top"
                selectedTableId={selectedTableId}
                onCellClick={(rx, ry) => applyToolAt(rx, ry, false)}
                onCellPointerEnter={(rx, ry, isDown) => {
                  if (isDown) applyToolAt(rx, ry, true);
                }}
                onSelectTable={(tid) => setSelectedTableId(tid)}
                onMoveTable={(tableId, toX, toY) => {
                  if (getCellWallType(activeRoom, toX, toY) !== null) return;
                  onUpdateClassroom(activeRoom.id, (room) => ({
                    ...room,
                    tables: room.tables.map((t) =>
                      t.id === tableId ? { ...t, x: toX, y: toY } : t
                    ),
                  }));
                }}
                onRotateTable={(tableId) => {
                  onUpdateClassroom(activeRoom.id, (room) => ({
                    ...room,
                    tables: room.tables.map((t) =>
                      t.id === tableId
                        ? { ...t, rotation: rotateTableClockwise(t.rotation) }
                        : t
                    ),
                  }));
                }}
              />
            </div>

            {/* Table Inspector */}
            <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 space-y-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Table Inspector
              </div>
              {selectedTable && selectedTableAttrs ? (
                <>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {selectedTable.kind === 'teacher'
                        ? 'Teacher Desk'
                        : 'Student Table'}
                    </span>
                    <span className="text-[11px] tabular-nums text-slate-400">
                      ({selectedTable.x}, {selectedTable.y})
                    </span>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 px-2.5 py-1.5">
                      <span className="text-slate-500 dark:text-slate-400">
                        Orientation
                      </span>
                      <span className="font-semibold capitalize text-slate-900 dark:text-slate-100">
                        {selectedTableAttrs.orientation}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 px-2.5 py-1.5">
                      <span className="text-slate-500 dark:text-slate-400">
                        Facing
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {selectedTable.rotation}°
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 px-2.5 py-1.5">
                      <span className="text-slate-500 dark:text-slate-400">
                        From Front
                      </span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        Row {selectedTableAttrs.distanceFromFront}
                      </span>
                    </div>
                    <div className="flex items-center justify-between rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700 px-2.5 py-1.5">
                      <span className="text-slate-500 dark:text-slate-400">
                        Window
                      </span>
                      <span
                        className={`font-semibold ${
                          selectedTableAttrs.nextToWindow
                            ? 'text-sky-600 dark:text-sky-400'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {selectedTableAttrs.nearestWindowDistance === null
                          ? 'None'
                          : selectedTableAttrs.nextToWindow
                            ? `Yes (${selectedTableAttrs.nearestWindowDistance.toFixed(1)})`
                            : `No (${selectedTableAttrs.nearestWindowDistance.toFixed(1)})`}
                      </span>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateClassroom(activeRoom.id, (room) => ({
                          ...room,
                          tables: room.tables.map((t) =>
                            t.id === selectedTable.id
                              ? { ...t, rotation: rotateTableClockwise(t.rotation) }
                              : t
                          ),
                        }))
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      Rotate
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateClassroom(activeRoom.id, (room) => ({
                          ...room,
                          tables: room.tables.filter(
                            (t) => t.id !== selectedTable.id
                          ),
                        }));
                        setSelectedTableId(null);
                      }}
                      className="inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-2.5 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-100"
                      title="Remove table"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </>
              ) : (
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Select a table on the grid to inspect its auto-computed orientation, distance from the front wall, and window proximity. Click a selected table again to rotate it 90°, or drag it to move.
                </p>
              )}

              <div className="border-t border-slate-200/80 dark:border-slate-700/80 pt-2.5 text-[10px] text-slate-400 space-y-1">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-sky-200 border border-sky-500" />
                  <span>Window (close = distance &lt; 1.5)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-900 border border-emerald-700" />
                  <span>Board / Front Wall</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-xs bg-amber-100 border border-amber-400" />
                  <span>Door</span>
                </div>
              </div>
            </aside>
          </div>
        </section>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-center">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            No classrooms created yet
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Create a room with an interior nx × ny grid surrounded by a 1-cell wall ring.
          </p>
          <button
            type="button"
            onClick={() => setNewRoomOpen(true)}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Classroom
          </button>
        </div>
      )}

      {/* Resize Warning Confirmation */}
      {pendingResize && activeRoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-3">
            <div className="flex items-center gap-2 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <h3 className="text-sm font-semibold">Shrink Room Warning</h3>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Resizing <strong>{activeRoom.name}</strong> to{' '}
              <strong>
                {pendingResize.nx}×{pendingResize.ny}
              </strong>{' '}
              will remove:
            </p>
            <ul className="list-disc pl-5 text-xs text-slate-700 dark:text-slate-200 space-y-1">
              {pendingResize.clippedStudentTables > 0 && (
                <li>
                  {pendingResize.clippedStudentTables} student table
                  {pendingResize.clippedStudentTables === 1 ? '' : 's'}
                </li>
              )}
              {pendingResize.teacherDeskClipped && <li>The teacher desk</li>}
              {pendingResize.clippedInteriorWalls > 0 && (
                <li>
                  {pendingResize.clippedInteriorWalls} interior wall tile
                  {pendingResize.clippedInteriorWalls === 1 ? '' : 's'}
                </li>
              )}
            </ul>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPendingResize(null)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onResizeClassroom(
                    activeRoom.id,
                    pendingResize.nx,
                    pendingResize.ny
                  );
                  setSelectedTableId(null);
                  setPendingResize(null);
                  onNotify(
                    `Resized room to ${pendingResize.nx}×${pendingResize.ny}`
                  );
                }}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Resize & Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {/* New Classroom Modal */}
      {newRoomOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Create Classroom
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Room Name
                </label>
                <input
                  type="text"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="e.g. Room 102"
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Interior Width (nx)
                  </label>
                  <input
                    type="number"
                    min={MIN_ROOM_DIM}
                    max={MAX_ROOM_DIM}
                    value={newRoomNx}
                    onChange={(e) => setNewRoomNx(clampRoomDim(Number(e.target.value)))}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Interior Depth (ny)
                  </label>
                  <input
                    type="number"
                    min={MIN_ROOM_DIM}
                    max={MAX_ROOM_DIM}
                    value={newRoomNy}
                    onChange={(e) => setNewRoomNy(clampRoomDim(Number(e.target.value)))}
                    className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-400">
                Generates a {newRoomNx + 2}×{newRoomNy + 2} grid with a 1-cell outer wall ring.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                  Starting Layout Preset
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {CLASSROOM_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setNewRoomPreset(preset.id)}
                      className={`rounded-xl border p-2.5 text-left transition-colors ${
                        newRoomPreset === preset.id
                          ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40'
                          : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {preset.label}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {preset.description}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewRoomOpen(false)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateRoom}
                className="rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-white dark:text-slate-900"
              >
                Create Room
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
