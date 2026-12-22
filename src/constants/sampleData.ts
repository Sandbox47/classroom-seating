import {
  createDefaultStudentPreferences,
  type Classroom,
  type ClassroomPlannerState,
  type SchoolClass,
  type StudentProfile,
  type TeacherProfile,
} from '../types/classroom';
import type { Schedule } from '../types/schedule';
import { buildClassroomFromPreset } from '../utils/classroomPresets';
import { generateWeeklySeatingPlan } from '../utils/seatingOptimizer';
import { getIsoMonday, getTodayIsoDate } from '../utils/weekDates';
import { TIME_SLOT_PRESETS } from './presets';

export function createSampleSchedules(): Schedule[] {
  const now = new Date().toISOString();
  const germanSlots = TIME_SLOT_PRESETS[0].buildSlots();
  const hourlySlots = TIME_SLOT_PRESETS[1].buildSlots();

  return [
    {
      id: 'sched-ws26',
      name: 'WS 2026/27 — Computer Science',
      subtitle: 'B.Sc. Semester 3 · Main Timetable',
      activeDays: [0, 1, 2, 3, 4],
      timeSlots: germanSlots,
      modules: [
        {
          id: 'mod-algo',
          name: 'Algorithms & Data Structures',
          shortCode: 'CS201',
          color: 'indigo',
          visible: true,
          credits: 6,
          exams: [
            {
              id: 'exam-algo-mid',
              date: '2027-01-18',
              label: 'Midterm',
              startTime: '10:00',
              durationMinutes: 60,
              location: 'Audimax H1',
            },
            {
              id: 'exam-algo-fin',
              date: '2027-02-08',
              label: 'Final Exam',
              startTime: '09:00',
              durationMinutes: 120,
              location: 'Audimax H1',
            },
          ],
        },
        {
          id: 'mod-linalg',
          name: 'Linear Algebra II',
          shortCode: 'MA104',
          color: 'teal',
          visible: true,
          credits: 6,
          exams: [
            {
              id: 'exam-linalg-fin',
              date: '2027-02-15',
              label: 'Final Exam',
              startTime: '10:00',
              durationMinutes: 90,
              location: 'MW 0001',
            },
          ],
        },
        {
          id: 'mod-os',
          name: 'Operating Systems',
          shortCode: 'CS210',
          color: 'amber',
          visible: true,
          credits: 5,
          exams: [
            {
              id: 'exam-os-fin',
              date: '2027-02-18',
              label: 'Written Exam',
              startTime: '14:00',
              durationMinutes: 90,
              location: 'HS 2',
            },
          ],
        },
        {
          id: 'mod-ml',
          name: 'Machine Learning Seminar',
          shortCode: 'CS340',
          color: 'purple',
          visible: true,
          credits: 4,
          exams: [
            {
              id: 'exam-ml-oral',
              date: '2027-02-19',
              label: 'Oral Exam',
              startTime: '11:00',
              durationMinutes: 30,
              location: 'Room 01.11',
            },
          ],
        },
      ],
      events: [
        // Algorithms & Data Structures: 2 lectures + 1 exercise group
        {
          id: 'evt-algo-1',
          moduleId: 'mod-algo',
          title: 'Algorithms & Data Structures',
          kind: 'lecture',
          day: 0,
          startMinutes: 8 * 60 + 15,
          endMinutes: 9 * 60 + 45,
          slotId: 'slot-1',
          location: 'Audimax H1',
          notes: 'Weekly main lecture',
        },
        {
          id: 'evt-algo-2',
          moduleId: 'mod-algo',
          title: 'Algorithms & Data Structures',
          kind: 'lecture',
          day: 2,
          startMinutes: 8 * 60 + 15,
          endMinutes: 9 * 60 + 45,
          slotId: 'slot-1',
          location: 'Audimax H1',
          notes: '',
        },
        {
          id: 'evt-algo-ex',
          moduleId: 'mod-algo',
          title: 'Algorithms & Data Structures',
          kind: 'exercise',
          day: 3,
          startMinutes: 10 * 60 + 15,
          endMinutes: 11 * 60 + 45,
          slotId: 'slot-2',
          location: 'MI 02.07.023',
          notes: 'Group B',
        },

        // Linear Algebra II: 2 lectures + 1 tutorial
        {
          id: 'evt-la-1',
          moduleId: 'mod-linalg',
          title: 'Linear Algebra II',
          kind: 'lecture',
          day: 1,
          startMinutes: 10 * 60 + 15,
          endMinutes: 11 * 60 + 45,
          slotId: 'slot-2',
          location: 'MW 0001',
          notes: '',
        },
        {
          id: 'evt-la-2',
          moduleId: 'mod-linalg',
          title: 'Linear Algebra II',
          kind: 'lecture',
          day: 4,
          startMinutes: 10 * 60 + 15,
          endMinutes: 11 * 60 + 45,
          slotId: 'slot-2',
          location: 'MW 0001',
          notes: '',
        },
        {
          id: 'evt-la-tut',
          moduleId: 'mod-linalg',
          title: 'Linear Algebra II',
          kind: 'tutorial',
          day: 2,
          startMinutes: 14 * 60 + 15,
          endMinutes: 15 * 60 + 45,
          slotId: 'slot-4',
          location: 'MI 00.08.038',
          notes: 'Problem set review',
        },

        // Operating Systems: 1 lecture + 1 custom non-slot lab
        {
          id: 'evt-os-1',
          moduleId: 'mod-os',
          title: 'Operating Systems',
          kind: 'lecture',
          day: 0,
          startMinutes: 12 * 60 + 15,
          endMinutes: 13 * 60 + 45,
          slotId: 'slot-3',
          location: 'HS 2',
          notes: '',
        },
        {
          id: 'evt-os-lab',
          moduleId: 'mod-os',
          title: 'Operating Systems Lab',
          kind: 'lab',
          day: 3,
          startMinutes: 13 * 60,
          endMinutes: 15 * 60 + 15,
          slotId: null,
          location: 'Pool Room 3.12',
          notes: 'Custom block outside regular 90-min slots',
        },

        // Machine Learning Seminar: overlaps Linear Algebra II on Tue 10:15-11:45
        {
          id: 'evt-ml-1',
          moduleId: 'mod-ml',
          title: 'Machine Learning Seminar',
          kind: 'seminar',
          day: 1,
          startMinutes: 10 * 60 + 15,
          endMinutes: 11 * 60 + 45,
          slotId: 'slot-2',
          location: 'Room 01.11',
          notes: 'Overlaps Linear Algebra — toggle module to compare options',
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'sched-ss27',
      name: 'SS 2027 — Draft',
      subtitle: 'Next Semester Planning',
      activeDays: [0, 1, 2, 3, 4],
      timeSlots: hourlySlots.slice(0, 8),
      modules: [
        {
          id: 'mod-db',
          name: 'Database Systems',
          shortCode: 'CS240',
          color: 'sky',
          visible: true,
          credits: 6,
        },
        {
          id: 'mod-se',
          name: 'Software Engineering',
          shortCode: 'CS260',
          color: 'emerald',
          visible: true,
          credits: 6,
        },
      ],
      events: [
        {
          id: 'evt-db-1',
          moduleId: 'mod-db',
          title: 'Database Systems',
          kind: 'lecture',
          day: 0,
          startMinutes: 9 * 60,
          endMinutes: 10 * 60,
          slotId: 'slot-h-2',
          location: 'Room B102',
          notes: '',
        },
        {
          id: 'evt-se-1',
          moduleId: 'mod-se',
          title: 'Software Engineering',
          kind: 'lecture',
          day: 2,
          startMinutes: 11 * 60,
          endMinutes: 12 * 60,
          slotId: 'slot-h-4',
          location: 'Room A204',
          notes: '',
        },
      ],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createSampleSchoolDemo(): {
  schedule: Schedule;
  classroomPlanner: ClassroomPlannerState;
} {
  const now = new Date().toISOString();
  const germanSlots = TIME_SLOT_PRESETS[0].buildSlots();
  const scheduleId = 'sched-lang-demo';

  const room101: Classroom = {
    id: 'room-101',
    ...buildClassroomFromPreset('rows', 6, 5, 'Room 101'),
  };
  const room204: Classroom = {
    id: 'room-204',
    ...buildClassroomFromPreset('u-shape', 6, 5, 'Room 204'),
  };

  const teachers: TeacherProfile[] = [
    { id: 't-mueller', name: 'Frau Müller', shortCode: 'MUE', notes: 'A2 & Conversation' },
    { id: 't-weber', name: 'Herr Weber', shortCode: 'WEB', notes: 'B1 Intensive' },
  ];

  const basePrefs = () => createDefaultStudentPreferences();
  const students: StudentProfile[] = [
    {
      id: 'st-anna',
      name: 'Anna Becker',
      preferences: {
        ...basePrefs(),
        windowPreference: 'near',
        windowPriority: 'hard',
        maxFrontDistance: 3,
        maxFrontPriority: 'high',
      },
      likes: [{ studentId: 'st-ben', priority: 'low' }],
      dislikes: [{ studentId: 'st-felix', priority: 'hard' }],
    },
    {
      id: 'st-ben',
      name: 'Ben Hoffmann',
      preferences: { ...basePrefs(), maxFrontDistance: 3, maxFrontPriority: 'low' },
      likes: [{ studentId: 'st-anna', priority: 'high' }],
      dislikes: [],
    },
    {
      id: 'st-clara',
      name: 'Clara Neumann',
      preferences: { ...basePrefs(), windowPreference: 'near', windowPriority: 'high' },
      likes: [],
      dislikes: [],
    },
    {
      id: 'st-david',
      name: 'David Klein',
      preferences: { ...basePrefs(), minFrontDistance: 3, minFrontPriority: 'low' },
      likes: [{ studentId: 'st-eva', priority: 'high' }],
      dislikes: [],
    },
    {
      id: 'st-eva',
      name: 'Eva Richter',
      preferences: {
        ...basePrefs(),
        preferredOrientation: 'horizontal',
        orientationPriority: 'low',
      },
      likes: [{ studentId: 'st-david', priority: 'low' }],
      dislikes: [],
    },
    {
      id: 'st-felix',
      name: 'Felix Schäfer',
      preferences: { ...basePrefs(), windowPreference: 'away', windowPriority: 'low' },
      likes: [],
      dislikes: [],
    },
    {
      id: 'st-greta',
      name: 'Greta Wolf',
      preferences: { ...basePrefs(), maxFrontDistance: 2, maxFrontPriority: 'hard' },
      likes: [],
      dislikes: [],
    },
    {
      id: 'st-henrik',
      name: 'Henrik Braun',
      preferences: { ...basePrefs() },
      likes: [],
      dislikes: [],
    },
    {
      id: 'st-ines',
      name: 'Ines Krüger',
      preferences: { ...basePrefs() },
      likes: [{ studentId: 'st-jonas', priority: 'low' }],
      dislikes: [],
    },
    {
      id: 'st-jonas',
      name: 'Jonas Hartmann',
      preferences: { ...basePrefs() },
      likes: [],
      dislikes: [],
    },
  ];

  const a2Class: SchoolClass = {
    id: 'cls-de-a2',
    scheduleId,
    moduleId: 'mod-de-a2',
    name: 'German: A2',
    shortCode: 'DE-A2',
    color: 'emerald',
    teacherId: 't-mueller',
    classroomId: 'room-101',
    studentIds: [
      'st-anna',
      'st-ben',
      'st-clara',
      'st-david',
      'st-eva',
      'st-felix',
      'st-greta',
      'st-henrik',
    ],
    pinnedTables: {},
    notes: 'Morning language course — rotate desk partners weekly',
  };

  const b1Class: SchoolClass = {
    id: 'cls-de-b1',
    scheduleId,
    moduleId: 'mod-de-b1',
    name: 'German: B1',
    shortCode: 'DE-B1',
    color: 'blue',
    teacherId: 't-weber',
    classroomId: 'room-204',
    studentIds: ['st-ines', 'st-jonas'],
    pinnedTables: {},
    notes: 'Parallel B1 session in Room 204 (no conflict with A2!)',
  };

  const currentMonday = getIsoMonday(getTodayIsoDate());
  const a2Plan = generateWeeklySeatingPlan({
    schoolClass: a2Class,
    classroom: room101,
    students,
    weekStartDate: currentMonday,
    varietyWeight: 50,
    previousPlans: [],
    seed: 42,
  });

  const schedule: Schedule = {
    id: scheduleId,
    name: 'Language School — Classroom Demo',
    subtitle: 'German A2 & B1 · Weekly Seating Plans',
    activeDays: [0, 1, 2, 3, 4],
    timeSlots: germanSlots,
    modules: [
      {
        id: 'mod-de-a2',
        classId: a2Class.id,
        name: a2Class.name,
        shortCode: a2Class.shortCode,
        color: a2Class.color,
        visible: true,
        description: a2Class.notes,
        exams: [],
      },
      {
        id: 'mod-de-b1',
        classId: b1Class.id,
        name: b1Class.name,
        shortCode: b1Class.shortCode,
        color: b1Class.color,
        visible: true,
        description: b1Class.notes,
        exams: [],
      },
    ],
    events: [
      {
        id: 'evt-de-a2-mon',
        moduleId: 'mod-de-a2',
        title: 'German: A2',
        kind: 'seminar',
        day: 0,
        startMinutes: 8 * 60 + 15,
        endMinutes: 9 * 60 + 45,
        slotId: 'slot-1',
        location: 'Room 101',
        notes: '',
      },
      {
        id: 'evt-de-a2-wed',
        moduleId: 'mod-de-a2',
        title: 'German: A2',
        kind: 'seminar',
        day: 2,
        startMinutes: 8 * 60 + 15,
        endMinutes: 9 * 60 + 45,
        slotId: 'slot-1',
        location: 'Room 101',
        notes: '',
      },
      {
        id: 'evt-de-a2-thu',
        moduleId: 'mod-de-a2',
        title: 'German: A2',
        kind: 'seminar',
        day: 3,
        startMinutes: 10 * 60 + 15,
        endMinutes: 11 * 60 + 45,
        slotId: 'slot-2',
        location: 'Room 101',
        notes: '',
      },
      {
        id: 'evt-de-b1-mon',
        moduleId: 'mod-de-b1',
        title: 'German: B1',
        kind: 'seminar',
        day: 0,
        startMinutes: 8 * 60 + 15,
        endMinutes: 9 * 60 + 45,
        slotId: 'slot-1',
        location: 'Room 204',
        notes: '',
      },
      {
        id: 'evt-de-b1-wed',
        moduleId: 'mod-de-b1',
        title: 'German: B1',
        kind: 'seminar',
        day: 2,
        startMinutes: 10 * 60 + 15,
        endMinutes: 11 * 60 + 45,
        slotId: 'slot-2',
        location: 'Room 204',
        notes: '',
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  return {
    schedule,
    classroomPlanner: {
      teachers,
      students,
      classrooms: [room101, room204],
      classes: [a2Class, b1Class],
      seatingPlans: [a2Plan],
    },
  };
}
