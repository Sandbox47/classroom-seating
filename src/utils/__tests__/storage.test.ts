import { describe, expect, it } from 'vitest';
import {
  createSampleSchedules,
  createSampleSchoolDemo,
} from '../../constants/sampleData';
import {
  buildClassroomBundleForSchedule,
  mergePersistedStates,
  parseImportedData,
} from '../storage';

describe('portable storage and migration helpers', () => {
  it('merges persisted states non-destructively and picks newer updatedAt on shared IDs', () => {
    const [s1, s2] = createSampleSchedules();
    const olderS1 = {
      ...s1,
      name: 'Older Title',
      updatedAt: '2026-12-01T10:00:00.000Z',
    };
    const newerS1 = {
      ...s1,
      name: 'User Edited Title',
      updatedAt: '2026-12-10T00:00:00.000Z',
    };
    const extraS3 = {
      ...s2,
      id: 'sched-extra',
      name: 'Extra USB Schedule',
    };

    const merged = mergePersistedStates(
      { schedules: [newerS1], activeScheduleId: newerS1.id },
      { schedules: [olderS1, extraS3], activeScheduleId: extraS3.id }
    );

    expect(merged.schedules).toHaveLength(2);
    expect(merged.schedules.find((s) => s.id === s1.id)?.name).toBe(
      'User Edited Title'
    );
    expect(merged.schedules.some((s) => s.id === 'sched-extra')).toBe(true);
    expect(merged.activeScheduleId).toBe(newerS1.id);
  });

  it('parses both full workspace schedulus-data.json and single-schedule .schedulus.json', () => {
    const [s1, s2] = createSampleSchedules();
    const workspaceRaw = JSON.stringify({
      version: 1,
      exportedAt: '2026-12-10T00:00:00.000Z',
      activeScheduleId: s2.id,
      schedules: [s1, s2],
    });

    const parsedWs = parseImportedData(workspaceRaw);
    expect(parsedWs.kind).toBe('workspace');
    if (parsedWs.kind === 'workspace') {
      expect(parsedWs.state.schedules).toHaveLength(2);
      expect(parsedWs.state.activeScheduleId).toBe(s2.id);
    }

    const singleRaw = JSON.stringify({
      ...s1,
      modules: s1.modules.map((m, i) =>
        i === 0 ? { ...m, description: 'Oral exam by appointment.' } : m
      ),
    });
    const parsedSingle = parseImportedData(singleRaw);
    expect(parsedSingle.kind).toBe('single');
    if (parsedSingle.kind === 'single') {
      expect(parsedSingle.schedule.name).toContain('(Imported)');
      expect(parsedSingle.schedule.modules[0].description).toBe(
        'Oral exam by appointment.'
      );
    }
  });

  it('round-trips classroomPlanner in workspace JSON and single-schedule bundle', () => {
    const demo = createSampleSchoolDemo();
    const wsRaw = JSON.stringify({
      version: 1,
      exportedAt: '2026-12-21T00:00:00.000Z',
      activeScheduleId: demo.schedule.id,
      schedules: [demo.schedule],
      classroomPlanner: demo.classroomPlanner,
    });
    const parsedWs = parseImportedData(wsRaw);
    expect(parsedWs.kind).toBe('workspace');
    if (parsedWs.kind === 'workspace') {
      expect(parsedWs.state.classroomPlanner?.classes).toHaveLength(2);
      expect(parsedWs.state.classroomPlanner?.seatingPlans).toHaveLength(1);
    }

    const bundle = buildClassroomBundleForSchedule(
      demo.schedule.id,
      demo.classroomPlanner
    );
    expect(bundle).toBeDefined();
    const singleParsed = parseImportedData(
      JSON.stringify({ ...demo.schedule, classroomBundle: bundle })
    );
    expect(singleParsed.kind).toBe('single');
    if (singleParsed.kind === 'single') {
      expect(singleParsed.bundle?.classes).toHaveLength(2);
      expect(singleParsed.bundle?.seatingPlans).toHaveLength(1);
    }
  });
});
