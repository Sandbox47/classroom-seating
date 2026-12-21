import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readDataFile, writeDataFile } from '../fileStore.mjs';

describe('server/fileStore', () => {
  it('round-trips classroomPlanner alongside schedules and settings', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'schedulus-store-'));
    const dataFile = path.join(tmpDir, 'schedulus-data.json');
    try {
      writeDataFile(dataFile, {
        activeScheduleId: 's1',
        schedules: [{ id: 's1', name: 'Demo', activeDays: [0], timeSlots: [], modules: [], events: [] }],
        settings: { theme: 'dark' },
        classroomPlanner: {
          teachers: [{ id: 't1', name: 'Frau Müller' }],
          students: [{ id: 'st1', name: 'Anna Becker' }],
          classrooms: [{ id: 'r1', name: 'Room 101', nx: 6, ny: 5, frontWall: 'top', wallTiles: [], tables: [] }],
          classes: [{ id: 'c1', scheduleId: 's1', moduleId: 'm1', name: 'German: A2' }],
          seatingPlans: [{ id: 'p1', classId: 'c1', weekStartDate: '2026-12-21', assignments: {}, layoutSnapshot: { nx: 6, ny: 5, frontWall: 'top', wallTiles: [], tables: [] } }],
        },
      });
      const loaded = readDataFile(dataFile);
      expect(loaded.exists).toBe(true);
      expect(loaded.data?.classroomPlanner?.teachers).toHaveLength(1);
      expect(loaded.data?.classroomPlanner?.students).toHaveLength(1);
      expect(loaded.data?.classroomPlanner?.classrooms).toHaveLength(1);
      expect(loaded.data?.classroomPlanner?.classes).toHaveLength(1);
      expect(loaded.data?.classroomPlanner?.seatingPlans).toHaveLength(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
