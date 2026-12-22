import type {
  AdjacencyKind,
  Classroom,
  ClassroomPerspective,
  ClassroomTable,
  LayoutSnapshot,
  TableAttributes,
  TableRotation,
  WallSide,
  WallTile,
  WallTileType,
} from '../types/classroom';

export const MIN_ROOM_DIM = 2;
export const MAX_ROOM_DIM = 20;

export function clampRoomDim(value: number): number {
  if (!Number.isFinite(value)) return MIN_ROOM_DIM;
  return Math.min(MAX_ROOM_DIM, Math.max(MIN_ROOM_DIM, Math.round(value)));
}

export function isPerimeterCell(
  x: number,
  y: number,
  nx: number,
  ny: number
): boolean {
  return x === 0 || y === 0 || x === nx + 1 || y === ny + 1;
}

export function isCornerCell(
  x: number,
  y: number,
  nx: number,
  ny: number
): boolean {
  return (x === 0 || x === nx + 1) && (y === 0 || y === ny + 1);
}

export function isInteriorCell(
  x: number,
  y: number,
  nx: number,
  ny: number
): boolean {
  return x >= 1 && x <= nx && y >= 1 && y <= ny;
}

export function getCellWallType(
  layout: Pick<Classroom | LayoutSnapshot, 'nx' | 'ny' | 'wallTiles'>,
  x: number,
  y: number
): WallTileType | null {
  if (isCornerCell(x, y, layout.nx, layout.ny)) {
    return 'wall';
  }
  const explicit = layout.wallTiles.find((t) => t.x === x && t.y === y);
  if (explicit) {
    return explicit.type;
  }
  if (isPerimeterCell(x, y, layout.nx, layout.ny)) {
    return 'wall';
  }
  return null;
}

export function setCellWallType(
  classroom: Classroom,
  x: number,
  y: number,
  type: WallTileType | null
): Classroom {
  if (isCornerCell(x, y, classroom.nx, classroom.ny)) {
    return classroom;
  }
  const isPerim = isPerimeterCell(x, y, classroom.nx, classroom.ny);
  const filtered = classroom.wallTiles.filter((t) => !(t.x === x && t.y === y));

  if (isPerim) {
    const nextType = type ?? 'wall';
    if (nextType === 'wall') {
      return { ...classroom, wallTiles: filtered };
    }
    return {
      ...classroom,
      wallTiles: [...filtered, { x, y, type: nextType }],
    };
  }

  // Interior cell
  if (!isInteriorCell(x, y, classroom.nx, classroom.ny)) {
    return classroom;
  }
  if (type === null) {
    return { ...classroom, wallTiles: filtered };
  }
  // Remove any table occupying that interior cell when placing an interior wall/obstacle
  const tables = classroom.tables.filter((t) => !(t.x === x && t.y === y));
  return {
    ...classroom,
    wallTiles: [...filtered, { x, y, type }],
    tables,
  };
}

export function getTableOrientation(
  rotation: TableRotation
): 'horizontal' | 'vertical' {
  return rotation === 0 || rotation === 180 ? 'horizontal' : 'vertical';
}

export function rotateTableClockwise(rotation: TableRotation): TableRotation {
  return ((rotation + 90) % 360) as TableRotation;
}

export function getFacingVector(rotation: TableRotation): {
  dx: number;
  dy: number;
} {
  switch (rotation) {
    case 0:
      return { dx: 0, dy: -1 };
    case 90:
      return { dx: 1, dy: 0 };
    case 180:
      return { dx: 0, dy: 1 };
    case 270:
      return { dx: -1, dy: 0 };
  }
}

export function computeDistanceFromFront(
  x: number,
  y: number,
  nx: number,
  ny: number,
  frontWall: WallSide
): number {
  switch (frontWall) {
    case 'top':
      return y;
    case 'bottom':
      return ny + 1 - y;
    case 'left':
      return x;
    case 'right':
      return nx + 1 - x;
  }
}

export function computeTableAttributes(
  table: Pick<ClassroomTable, 'x' | 'y' | 'rotation'>,
  layout: Pick<Classroom | LayoutSnapshot, 'nx' | 'ny' | 'frontWall' | 'wallTiles'>
): TableAttributes {
  const orientation = getTableOrientation(table.rotation);
  const distanceFromFront = computeDistanceFromFront(
    table.x,
    table.y,
    layout.nx,
    layout.ny,
    layout.frontWall
  );

  let nearestWindowDistance: number | null = null;
  for (const tile of layout.wallTiles) {
    if (tile.type !== 'window') continue;
    const d = Math.hypot(table.x - tile.x, table.y - tile.y);
    if (nearestWindowDistance === null || d < nearestWindowDistance) {
      nearestWindowDistance = d;
    }
  }

  return {
    orientation,
    distanceFromFront,
    nearestWindowDistance,
    nextToWindow: nearestWindowDistance !== null && nearestWindowDistance < 1.5,
  };
}

export function classifyTableAdjacency(
  a: Pick<ClassroomTable, 'x' | 'y' | 'rotation'>,
  b: Pick<ClassroomTable, 'x' | 'y' | 'rotation'>
): AdjacencyKind {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;

  if (distSq === 0 || distSq > 2) return 'none';

  if (distSq === 1) {
    const orientA = getTableOrientation(a.rotation);
    const orientB = getTableOrientation(b.rotation);

    // Side-by-side along the width axis
    if (
      (dy === 0 && orientA === 'horizontal' && orientB === 'horizontal') ||
      (dx === 0 && orientA === 'vertical' && orientB === 'vertical')
    ) {
      return 'direct';
    }

    const faceA = getFacingVector(a.rotation);
    const faceB = getFacingVector(b.rotation);
    const aFacesB = a.x + faceA.dx === b.x && a.y + faceA.dy === b.y;
    const bFacesA = b.x + faceB.dx === a.x && b.y + faceB.dy === a.y;

    // Directly facing each other across table fronts
    if (aFacesB && bFacesA) {
      return 'direct';
    }

    // Perpendicular corner where one faces into the other
    if (orientA !== orientB && (aFacesB || bFacesA)) {
      return 'direct';
    }

    return 'nearby';
  }

  // distSq === 2 (diagonal)
  return 'nearby';
}

export interface ClassroomResizePreview {
  clippedStudentTables: number;
  teacherDeskClipped: boolean;
  clippedInteriorWalls: number;
}

export function previewClassroomResize(
  classroom: Classroom,
  newNx: number,
  newNy: number
): ClassroomResizePreview {
  const targetNx = clampRoomDim(newNx);
  const targetNy = clampRoomDim(newNy);

  let clippedStudentTables = 0;
  let teacherDeskClipped = false;
  for (const t of classroom.tables) {
    if (!isInteriorCell(t.x, t.y, targetNx, targetNy)) {
      if (t.kind === 'teacher') {
        teacherDeskClipped = true;
      } else {
        clippedStudentTables += 1;
      }
    }
  }

  let clippedInteriorWalls = 0;
  for (const tile of classroom.wallTiles) {
    const wasPerim = isPerimeterCell(tile.x, tile.y, classroom.nx, classroom.ny);
    if (!wasPerim && !isInteriorCell(tile.x, tile.y, targetNx, targetNy)) {
      clippedInteriorWalls += 1;
    }
  }

  return {
    clippedStudentTables,
    teacherDeskClipped,
    clippedInteriorWalls,
  };
}

export function applyClassroomResize(
  classroom: Classroom,
  newNx: number,
  newNy: number
): Classroom {
  const oldNx = classroom.nx;
  const oldNy = classroom.ny;
  const targetNx = clampRoomDim(newNx);
  const targetNy = clampRoomDim(newNy);

  const nextWallTiles: WallTile[] = [];
  const seenKeys = new Set<string>();

  const pushTile = (tile: WallTile) => {
    if (isCornerCell(tile.x, tile.y, targetNx, targetNy)) return;
    if (tile.x < 0 || tile.x > targetNx + 1 || tile.y < 0 || tile.y > targetNy + 1) {
      return;
    }
    const key = `${tile.x}:${tile.y}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    nextWallTiles.push(tile);
  };

  for (const tile of classroom.wallTiles) {
    const isTop = tile.y === 0;
    const isBottom = tile.y === oldNy + 1;
    const isLeft = tile.x === 0;
    const isRight = tile.x === oldNx + 1;

    if (isCornerCell(tile.x, tile.y, oldNx, oldNy)) {
      continue;
    }

    if (isRight) {
      if (tile.y >= 1 && tile.y <= targetNy) {
        pushTile({ x: targetNx + 1, y: tile.y, type: tile.type });
      }
      continue;
    }

    if (isBottom) {
      if (tile.x >= 1 && tile.x <= targetNx) {
        pushTile({ x: tile.x, y: targetNy + 1, type: tile.type });
      }
      continue;
    }

    if (isTop) {
      if (tile.x >= 1 && tile.x <= targetNx) {
        pushTile({ x: tile.x, y: 0, type: tile.type });
      }
      continue;
    }

    if (isLeft) {
      if (tile.y >= 1 && tile.y <= targetNy) {
        pushTile({ x: 0, y: tile.y, type: tile.type });
      }
      continue;
    }

    // Interior wall/obstacle
    if (isInteriorCell(tile.x, tile.y, targetNx, targetNy)) {
      pushTile({ ...tile });
    }
  }

  const nextTables = classroom.tables.filter((t) =>
    isInteriorCell(t.x, t.y, targetNx, targetNy)
  );

  return {
    ...classroom,
    nx: targetNx,
    ny: targetNy,
    wallTiles: nextWallTiles,
    tables: nextTables,
  };
}

export function createLayoutSnapshot(classroom: Classroom): LayoutSnapshot {
  return {
    nx: classroom.nx,
    ny: classroom.ny,
    frontWall: classroom.frontWall,
    wallTiles: classroom.wallTiles.map((t) => ({ ...t })),
    tables: classroom.tables.map((t) => ({ ...t })),
  };
}

export function transformCoordForPerspective(
  x: number,
  y: number,
  nx: number,
  ny: number,
  perspective: ClassroomPerspective
): { x: number; y: number } {
  if (perspective === 'teacher-pov') {
    return {
      x: nx + 1 - x,
      y: ny + 1 - y,
    };
  }
  return { x, y };
}

export function transformRotationForPerspective(
  rotation: TableRotation,
  perspective: ClassroomPerspective
): TableRotation {
  if (perspective === 'teacher-pov') {
    return ((rotation + 180) % 360) as TableRotation;
  }
  return rotation;
}

export function getEffectiveFrontWallForPerspective(
  frontWall: WallSide,
  perspective: ClassroomPerspective
): WallSide {
  if (perspective !== 'teacher-pov') return frontWall;
  switch (frontWall) {
    case 'top':
      return 'bottom';
    case 'bottom':
      return 'top';
    case 'left':
      return 'right';
    case 'right':
      return 'left';
  }
}

export function countStudentSeats(
  layout: Pick<Classroom | LayoutSnapshot, 'tables'>
): number {
  return layout.tables.filter((t) => t.kind === 'student').length;
}
