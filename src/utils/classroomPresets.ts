import type {
  Classroom,
  ClassroomTable,
  TableRotation,
  WallTile,
} from '../types/classroom';
import { clampRoomDim } from './classroomGeometry';
import { createId } from './id';

export type ClassroomPresetId = 'rows' | 'u-shape' | 'pods' | 'exam';

export interface ClassroomPresetMeta {
  id: ClassroomPresetId;
  label: string;
  description: string;
}

export const CLASSROOM_PRESETS: ClassroomPresetMeta[] = [
  {
    id: 'rows',
    label: 'Paired Rows',
    description: 'Classic rows grouped in pairs with aisle walkways',
  },
  {
    id: 'u-shape',
    label: 'U-Shape',
    description: 'Horseshoe layout ideal for discussion and language classes',
  },
  {
    id: 'pods',
    label: 'Group Pods',
    description: '2×2 collaborative desk islands with walkways',
  },
  {
    id: 'exam',
    label: 'Exam Spaced',
    description: 'Isolated single desks with no direct neighbors',
  },
];

function buildPerimeterFeatures(nx: number, ny: number): WallTile[] {
  const tiles: WallTile[] = [];

  // Board centered on top wall (y = 0)
  const boardSpan = nx >= 6 ? 4 : Math.max(1, nx - 2);
  const boardStart = Math.max(1, Math.floor((nx - boardSpan) / 2) + 1);
  for (let x = boardStart; x < Math.min(nx + 1, boardStart + boardSpan); x++) {
    tiles.push({ x, y: 0, type: 'board' });
  }

  // Windows along left wall (x = 0)
  for (let y = 1; y <= ny; y++) {
    tiles.push({ x: 0, y, type: 'window' });
  }

  // Door on right wall near front
  tiles.push({ x: nx + 1, y: 1, type: 'door' });

  return tiles;
}

function addTableIfFree(
  tables: ClassroomTable[],
  occupied: Set<string>,
  kind: 'student' | 'teacher',
  x: number,
  y: number,
  nx: number,
  ny: number,
  rotation: TableRotation
): void {
  if (x < 1 || x > nx || y < 1 || y > ny) return;
  const key = `${x}:${y}`;
  if (occupied.has(key)) return;
  occupied.add(key);
  tables.push({
    id: createId(kind === 'teacher' ? 'tdesk' : 'tbl'),
    kind,
    x,
    y,
    rotation,
  });
}

export function buildClassroomFromPreset(
  presetId: ClassroomPresetId,
  rawNx: number,
  rawNy: number,
  name?: string
): Omit<Classroom, 'id'> {
  const nx = clampRoomDim(rawNx);
  const ny = clampRoomDim(rawNy);
  const wallTiles = buildPerimeterFeatures(nx, ny);
  const tables: ClassroomTable[] = [];
  const occupied = new Set<string>();

  // Teacher desk centered at row 1 facing students
  const teacherX = Math.max(1, Math.ceil(nx / 2));
  addTableIfFree(tables, occupied, 'teacher', teacherX, 1, nx, ny, 180);

  if (presetId === 'rows') {
    const startRow = ny >= 3 ? 2 : 1;
    for (let y = startRow; y <= ny; y++) {
      for (let x = 1; x <= nx; x++) {
        // Leave aisle every 3rd column when room is wider than 2 cells
        if (nx > 2 && (x - 1) % 3 === 2) continue;
        addTableIfFree(tables, occupied, 'student', x, y, nx, ny, 0);
      }
    }
    // If very small 2x2 room and row 2 filled, ensure teacher wasn't crowded
    if (ny === 2) {
      for (let x = 1; x <= nx; x++) {
        addTableIfFree(tables, occupied, 'student', x, 2, nx, ny, 0);
      }
    }
  } else if (presetId === 'u-shape') {
    const startY = ny >= 3 ? 2 : 1;
    // Left wing facing right (90)
    for (let y = startY; y < ny; y++) {
      addTableIfFree(tables, occupied, 'student', 1, y, nx, ny, 90);
    }
    // Right wing facing left (270)
    if (nx >= 2) {
      for (let y = startY; y < ny; y++) {
        addTableIfFree(tables, occupied, 'student', nx, y, nx, ny, 270);
      }
    }
    // Back row facing front (0)
    for (let x = 1; x <= nx; x++) {
      addTableIfFree(tables, occupied, 'student', x, ny, nx, ny, 0);
    }
    // Large rooms get an inner U / row for useful density
    if (nx >= 7 && ny >= 6) {
      const innerLeft = 3;
      const innerRight = nx - 2;
      const innerBottom = ny - 2;
      for (let y = 3; y < innerBottom; y++) {
        addTableIfFree(tables, occupied, 'student', innerLeft, y, nx, ny, 90);
        if (innerRight > innerLeft) {
          addTableIfFree(tables, occupied, 'student', innerRight, y, nx, ny, 270);
        }
      }
      for (let x = innerLeft; x <= innerRight; x++) {
        addTableIfFree(tables, occupied, 'student', x, innerBottom, nx, ny, 0);
      }
    }
  } else if (presetId === 'pods') {
    const startY = ny >= 3 ? 2 : 1;
    for (let py = startY; py <= ny; py += 3) {
      for (let px = 1; px <= nx; px += 3) {
        // 2x2 pod clipped to room interior
        addTableIfFree(tables, occupied, 'student', px, py, nx, ny, 180);
        addTableIfFree(tables, occupied, 'student', px + 1, py, nx, ny, 180);
        addTableIfFree(tables, occupied, 'student', px, py + 1, nx, ny, 0);
        addTableIfFree(tables, occupied, 'student', px + 1, py + 1, nx, ny, 0);
      }
    }
    // Fallback for tiny rooms if no student desks placed yet
    if (tables.filter((t) => t.kind === 'student').length === 0) {
      for (let y = 1; y <= ny; y++) {
        for (let x = 1; x <= nx; x++) {
          addTableIfFree(tables, occupied, 'student', x, y, nx, ny, 0);
        }
      }
    }
  } else if (presetId === 'exam') {
    const startY = ny >= 3 ? 2 : 1;
    for (let y = startY; y <= ny; y++) {
      for (let x = 1; x <= nx; x += 2) {
        addTableIfFree(tables, occupied, 'student', x, y, nx, ny, 0);
      }
    }
    if (ny === 2 && tables.filter((t) => t.kind === 'student').length === 0) {
      for (let x = 1; x <= nx; x += 2) {
        addTableIfFree(tables, occupied, 'student', x, 2, nx, ny, 0);
      }
    }
  }

  const presetMeta = CLASSROOM_PRESETS.find((p) => p.id === presetId);

  return {
    name: name?.trim() || `${presetMeta?.label ?? 'Room'} (${nx}×${ny})`,
    nx,
    ny,
    frontWall: 'top',
    wallTiles,
    tables,
  };
}
