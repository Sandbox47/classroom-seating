import { useState } from 'react';
import { BookOpen, GraduationCap, LayoutGrid, Users } from 'lucide-react';
import type {
  SchoolClassInput,
  StudentInput,
  TeacherInput,
} from '../../hooks/useSchedules';
import type {
  Classroom,
  ClassroomPlannerState,
  SchoolClass,
  StudentProfile,
  TeacherProfile,
  WeeklySeatingPlan,
} from '../../types/classroom';
import type { AppSettings, Schedule } from '../../types/schedule';
import type { ClassroomPresetId } from '../../utils/classroomPresets';
import { ClassesTab } from './ClassesTab';
import { ClassroomEditorTab } from './ClassroomEditorTab';
import { StudentsTab } from './StudentsTab';
import { TeachersTab } from './TeachersTab';

export type ClassroomSubTab = 'classes' | 'rooms' | 'students' | 'teachers';

interface ClassroomWorkspaceProps {
  schedule: Schedule;
  settings: AppSettings;
  planner: ClassroomPlannerState;
  initialSubTab?: ClassroomSubTab;
  focusClassId?: string | null;
  focusDateIso?: string | null;
  onAddTeacher: (input: TeacherInput) => TeacherProfile;
  onUpdateTeacher: (id: string, patch: Partial<TeacherInput>) => void;
  onDeleteTeacher: (id: string) => void;
  onAddStudent: (input: StudentInput) => StudentProfile;
  onAddStudentsBatch: (names: string[], enrollClassId?: string | null) => StudentProfile[];
  onUpdateStudent: (id: string, patch: Partial<StudentInput>) => void;
  onDeleteStudent: (id: string) => void;
  onAddClassroom: (
    presetId: ClassroomPresetId,
    nx: number,
    ny: number,
    name?: string
  ) => Classroom;
  onUpdateClassroom: (id: string, updater: (room: Classroom) => Classroom) => void;
  onResizeClassroom: (id: string, nx: number, ny: number) => void;
  onApplyPreset: (id: string, presetId: ClassroomPresetId) => void;
  onDuplicateClassroom: (id: string) => Classroom | null;
  onDeleteClassroom: (id: string) => void;
  onAddClass: (input: SchoolClassInput) => SchoolClass | null;
  onUpdateClass: (id: string, input: SchoolClassInput) => void;
  onDeleteClass: (id: string) => void;
  onTogglePin: (classId: string, studentId: string, tableId: string | null) => void;
  onGeneratePlan: (
    classId: string,
    isoDate: string,
    varietyWeight: number,
    seed?: number
  ) => WeeklySeatingPlan | null;
  onSwapStudent: (
    planId: string,
    sourceStudentId: string,
    targetTableId: string | null
  ) => void;
  onDeletePlan: (planId: string) => void;
  onNotify: (msg: string) => void;
}

const SUB_TABS: Array<{
  id: ClassroomSubTab;
  label: string;
  icon: typeof BookOpen;
}> = [
  { id: 'classes', label: 'Classes & Seating', icon: BookOpen },
  { id: 'rooms', label: 'Classrooms', icon: LayoutGrid },
  { id: 'students', label: 'Students', icon: Users },
  { id: 'teachers', label: 'Teachers', icon: GraduationCap },
];

export function ClassroomWorkspace(props: ClassroomWorkspaceProps) {
  const [subTab, setSubTab] = useState<ClassroomSubTab>(
    props.initialSubTab ?? 'classes'
  );

  const scheduleClassCount = props.planner.classes.filter(
    (c) => c.scheduleId === props.schedule.id
  ).length;

  const badgeCount = (id: ClassroomSubTab) => {
    switch (id) {
      case 'classes':
        return scheduleClassCount;
      case 'rooms':
        return props.planner.classrooms.length;
      case 'students':
        return props.planner.students.length;
      case 'teachers':
        return props.planner.teachers.length;
    }
  };

  return (
    <div className="p-3 sm:p-5">
      <div className="mx-auto max-w-[1440px] space-y-4">
        {/* Sub-tab bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 shadow-2xs">
            {SUB_TABS.map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0 text-[10px] tabular-nums ${
                      active
                        ? 'bg-white/20 dark:bg-black/15'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {badgeCount(tab.id)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Active tab content */}
        {subTab === 'classes' && (
          <ClassesTab
            schedule={props.schedule}
            settings={props.settings}
            teachers={props.planner.teachers}
            students={props.planner.students}
            classrooms={props.planner.classrooms}
            classes={props.planner.classes}
            seatingPlans={props.planner.seatingPlans}
            focusClassId={props.focusClassId}
            focusDateIso={props.focusDateIso}
            onAddClass={props.onAddClass}
            onUpdateClass={props.onUpdateClass}
            onDeleteClass={props.onDeleteClass}
            onTogglePin={props.onTogglePin}
            onGeneratePlan={props.onGeneratePlan}
            onSwapStudent={props.onSwapStudent}
            onDeletePlan={props.onDeletePlan}
            onAddStudentsBatch={props.onAddStudentsBatch}
            onNotify={props.onNotify}
          />
        )}

        {subTab === 'rooms' && (
          <ClassroomEditorTab
            classrooms={props.planner.classrooms}
            onAddClassroom={props.onAddClassroom}
            onUpdateClassroom={props.onUpdateClassroom}
            onResizeClassroom={props.onResizeClassroom}
            onApplyPreset={props.onApplyPreset}
            onDuplicateClassroom={props.onDuplicateClassroom}
            onDeleteClassroom={props.onDeleteClassroom}
            onNotify={props.onNotify}
          />
        )}

        {subTab === 'students' && (
          <StudentsTab
            students={props.planner.students}
            classes={props.planner.classes}
            onAddStudent={props.onAddStudent}
            onAddStudentsBatch={props.onAddStudentsBatch}
            onUpdateStudent={props.onUpdateStudent}
            onDeleteStudent={props.onDeleteStudent}
            onNotify={props.onNotify}
          />
        )}

        {subTab === 'teachers' && (
          <TeachersTab
            teachers={props.planner.teachers}
            classes={props.planner.classes}
            onAddTeacher={props.onAddTeacher}
            onUpdateTeacher={props.onUpdateTeacher}
            onDeleteTeacher={props.onDeleteTeacher}
            onNotify={props.onNotify}
          />
        )}
      </div>
    </div>
  );
}
