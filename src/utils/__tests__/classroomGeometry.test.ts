import { describe, expect, it } from 'vitest';
import type { Classroom } from '../../types/classroom';
import {
  applyClassroomResize,
  classifyTableAdjacency,
  computeDistanceFromFront,
  computeTableAttributes,
  countStudentSeats,
  getCellWallType,
  isCornerCell,
  isPerimeterCell,
  previewClassroomResize,
  transformCoordForPerspective,
  transformRotationForPerspective,
} from '../classroomGeometry';
import { buildClassroomFromPreset } from '../classroomPresets';

describe('classroomGeometry', () => {
  it('models perimeter and corner cells on (nx+2)x(ny+2) grid', () => {
    expect(isPerimeterCell(0, 2, 6, 5)).toBe(true);
    expect(isPerimeterCell(7, 2, 6, 5)).toBe(true);
    expect(isPerimeterCell(3, 0, 6, 5)).toBe(true);
    expect(isPerimeterCell(3, 6, 6, 5)).toBe(true);
    expect(isPerimeterCell(1, 1, 6, 5)).toBe(false);
    expect(isCornerCell(0, 0, 6, 5)).toBe(true);
    expect(isCornerCell(7, 6, 6, 5)).toBe(true);
    expect(isCornerCell(1, 0, 6, 5)).toBe(false);
  });

  it('computes orientation, front distance for all 4 walls, and window proximity (<1.5)', () => {
    const room: Classroom = {
      id: 'r1',
      name: 'Room',
      nx: 6,
      ny: 5,
      frontWall: 'top',
      wallTiles: [{ x: 0, y: 2, type: 'window' }],
      tables: [],
    };

    const nearWin = computeTableAttributes({ x: 1, y: 2, rotation: 0 }, room);
    expect(nearWin.orientation).toBe('horizontal');
    expect(nearWin.distanceFromFront).toBe(2);
    expect(nearWin.nearestWindowDistance).toBeCloseTo(1, 5);
    expect(nearWin.nextToWindow).toBe(true);

    const diagWin = computeTableAttributes({ x: 1, y: 3, rotation: 90 }, room);
    expect(diagWin.orientation).toBe('vertical');
    expect(diagWin.nearestWindowDistance).toBeCloseTo(Math.SQRT2, 5);
    expect(diagWin.nextToWindow).toBe(true);

    const farWin = computeTableAttributes({ x: 2, y: 2, rotation: 180 }, room);
    expect(farWin.nearestWindowDistance).toBeCloseTo(2, 5);
    expect(farWin.nextToWindow).toBe(false);

    expect(computeDistanceFromFront(1, 2, 6, 5, 'top')).toBe(2);
    expect(computeDistanceFromFront(1, 2, 6, 5, 'bottom')).toBe(4);
    expect(computeDistanceFromFront(1, 2, 6, 5, 'left')).toBe(1);
    expect(computeDistanceFromFront(1, 2, 6, 5, 'right')).toBe(6);
  });

  it('classifies direct vs nearby vs none adjacency using table orientation and facing', () => {
    // Side-by-side horizontal desks -> direct
    expect(
      classifyTableAdjacency(
        { x: 1, y: 2, rotation: 0 },
        { x: 2, y: 2, rotation: 0 }
      )
    ).toBe('direct');

    // Front-to-back horizontal desks -> nearby (not direct)
    expect(
      classifyTableAdjacency(
        { x: 1, y: 2, rotation: 0 },
        { x: 1, y: 3, rotation: 0 }
      )
    ).toBe('nearby');

    // Face-to-face across pod -> direct
    expect(
      classifyTableAdjacency(
        { x: 1, y: 2, rotation: 180 },
        { x: 1, y: 3, rotation: 0 }
      )
    ).toBe('direct');

    // Side-by-side vertical desks along y -> direct
    expect(
      classifyTableAdjacency(
        { x: 1, y: 2, rotation: 90 },
        { x: 1, y: 3, rotation: 90 }
      )
    ).toBe('direct');

    // Diagonal -> nearby
    expect(
      classifyTableAdjacency(
        { x: 1, y: 2, rotation: 0 },
        { x: 2, y: 3, rotation: 0 }
      )
    ).toBe('nearby');

    // Distance 2 horizontal -> none
    expect(
      classifyTableAdjacency(
        { x: 1, y: 2, rotation: 0 },
        { x: 3, y: 2, rotation: 0 }
      )
    ).toBe('none');
  });

  it('shifts right and bottom wall tiles outward when resizing and previews clipped tables', () => {
    const room: Classroom = {
      id: 'r1',
      name: 'Room',
      nx: 6,
      ny: 5,
      frontWall: 'top',
      wallTiles: [
        { x: 7, y: 2, type: 'door' }, // right wall
        { x: 3, y: 6, type: 'window' }, // bottom wall
        { x: 2, y: 0, type: 'board' }, // top wall
      ],
      tables: [
        { id: 't1', kind: 'teacher', x: 6, y: 1, rotation: 180 },
        { id: 's1', kind: 'student', x: 6, y: 5, rotation: 0 },
        { id: 's2', kind: 'student', x: 2, y: 2, rotation: 0 },
      ],
    };

    const grown = applyClassroomResize(room, 8, 7);
    expect(getCellWallType(grown, 9, 2)).toBe('door');
    expect(getCellWallType(grown, 3, 8)).toBe('window');
    expect(getCellWallType(grown, 2, 0)).toBe('board');
    expect(grown.tables).toHaveLength(3);

    const preview = previewClassroomResize(room, 4, 4);
    expect(preview.clippedStudentTables).toBe(1);
    expect(preview.teacherDeskClipped).toBe(true);

    const shrunk = applyClassroomResize(room, 4, 4);
    expect(shrunk.tables.map((t) => t.id)).toEqual(['s2']);
    expect(getCellWallType(shrunk, 5, 2)).toBe('door');
    expect(getCellWallType(shrunk, 3, 5)).toBe('window');
  });

  it('flips coordinates and rotations 180 deg in teacher-pov perspective', () => {
    expect(transformCoordForPerspective(1, 2, 6, 5, 'teacher-pov')).toEqual({
      x: 6,
      y: 4,
    });
    expect(transformRotationForPerspective(0, 'teacher-pov')).toBe(180);
    expect(transformRotationForPerspective(90, 'teacher-pov')).toBe(270);
  });

  it('generates parametric presets cleanly across small, medium, and large rooms', () => {
    const presetIds = ['rows', 'u-shape', 'pods', 'exam'] as const;
    for (const presetId of presetIds) {
      for (const [nx, ny] of [
        [2, 2],
        [6, 5],
        [10, 8],
      ]) {
        const room = { id: 'p', ...buildClassroomFromPreset(presetId, nx, ny) };
        expect(countStudentSeats(room)).toBeGreaterThan(0);
        expect(room.tables.filter((t) => t.kind === 'teacher')).toHaveLength(1);
        for (const t of room.tables) {
          expect(t.x).toBeGreaterThanOrEqual(1);
          expect(t.x).toBeLessThanOrEqual(nx);
          expect(t.y).toBeGreaterThanOrEqual(1);
          expect(t.y).toBeLessThanOrEqual(ny);
        }
        if (presetId === 'exam') {
          const students = room.tables.filter((t) => t.kind === 'student');
          for (let i = 0; i < students.length; i++) {
            for (let j = i + 1; j < students.length; j++) {
              expect(classifyTableAdjacency(students[i], students[j])).not.toBe('direct');
            }
          }
        }
      }
    }
  });
});
