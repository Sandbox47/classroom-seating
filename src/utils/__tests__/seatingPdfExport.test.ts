import { describe, expect, it } from 'vitest';
import { createSampleSchoolDemo } from '../../constants/sampleData';
import { buildSeatingPlanPdf } from '../seatingPdfExport';

describe('seatingPdfExport', () => {
  it('generates valid vector PDFs for both standard and teacher perspectives', () => {
    const demo = createSampleSchoolDemo();
    const cls = demo.classroomPlanner.classes[0];
    const room = demo.classroomPlanner.classrooms.find(
      (r) => r.id === cls.classroomId
    )!;
    const teacher = demo.classroomPlanner.teachers.find(
      (t) => t.id === cls.teacherId
    )!;
    const plan = demo.classroomPlanner.seatingPlans[0];
    const studentsById = new Map(
      demo.classroomPlanner.students.map((s) => [s.id, s])
    );

    const docStandard = buildSeatingPlanPdf({
      plan,
      schoolClass: cls,
      classroom: room,
      teacher,
      studentsById,
      perspective: 'front-top',
    });
    expect(docStandard.output('arraybuffer').byteLength).toBeGreaterThan(1000);

    const docTeacher = buildSeatingPlanPdf({
      plan,
      schoolClass: cls,
      classroom: room,
      teacher,
      studentsById,
      perspective: 'teacher-pov',
      targetDateIso: '2026-12-23',
    });
    expect(docTeacher.output('arraybuffer').byteLength).toBeGreaterThan(1000);
  });
});
