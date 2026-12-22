import type { ModuleColorId } from './schedule';

export type ConstraintPriority = 'off' | 'low' | 'high' | 'hard';
export type SocialPriority = 'low' | 'high' | 'hard';

export interface SocialRule {
  studentId: string;
  priority: SocialPriority;
}

export interface TeacherProfile {
  id: string;
  name: string;
  shortCode?: string;
  notes?: string;
}

export interface StudentPreferences {
  windowPreference: 'near' | 'away';
  windowPriority: ConstraintPriority;
  minFrontDistance?: number;
  minFrontPriority: ConstraintPriority;
  maxFrontDistance?: number;
  maxFrontPriority: ConstraintPriority;
  preferredOrientation: 'horizontal' | 'vertical';
  orientationPriority: ConstraintPriority;
}

export interface StudentProfile {
  id: string;
  name: string;
  notes?: string;
  preferences: StudentPreferences;
  likes: SocialRule[];
  dislikes: SocialRule[];
}

export type WallSide = 'top' | 'bottom' | 'left' | 'right';
export type WallTileType = 'wall' | 'window' | 'door' | 'board';

export interface WallTile {
  x: number;
  y: number;
  type: WallTileType;
}

/**
 * 0: Horizontal rectangle, chair at bottom, student faces North (0, -1).
 * 90: Vertical rectangle, chair at left, student faces East (+1, 0).
 * 180: Horizontal rectangle, chair at top, student faces South (0, +1).
 * 270: Vertical rectangle, chair at right, student faces West (-1, 0).
 */
export type TableRotation = 0 | 90 | 180 | 270;

export type ClassroomPerspective = 'front-top' | 'teacher-pov';

export interface ClassroomTable {
  id: string;
  kind: 'student' | 'teacher';
  x: number; // 1..nx
  y: number; // 1..ny
  rotation: TableRotation;
}

export interface Classroom {
  id: string;
  name: string;
  nx: number;
  ny: number;
  frontWall: WallSide;
  wallTiles: WallTile[];
  tables: ClassroomTable[];
}

export interface TableAttributes {
  orientation: 'horizontal' | 'vertical';
  distanceFromFront: number;
  nearestWindowDistance: number | null;
  nextToWindow: boolean;
}

export type AdjacencyKind = 'none' | 'nearby' | 'direct';

export interface SchoolClass {
  id: string;
  scheduleId: string;
  moduleId: string;
  name: string;
  shortCode: string;
  color: ModuleColorId;
  teacherId: string | null;
  studentIds: string[];
  classroomId: string | null;
  pinnedTables?: Record<string, string>; // studentId -> tableId
  notes?: string;
}

export interface LayoutSnapshot {
  nx: number;
  ny: number;
  frontWall: WallSide;
  wallTiles: WallTile[];
  tables: ClassroomTable[];
}

export interface StudentSeatingDiagnostic {
  studentId: string;
  tableId: string | null;
  hardMet: boolean;
  metNotes: string[];
  unmetNotes: string[];
  movedCells: number | null;
  hasNewDirectPartners: boolean;
}

export interface SeatingPlanSummary {
  preferenceScorePct: number;
  noveltyScorePct: number;
  hardViolationCount: number;
  hardViolations: string[];
  changedSeatsCount: number;
  newPartnersCount: number;
  unseatedStudentIds: string[];
  diagnostics: Record<string, StudentSeatingDiagnostic>;
}

export interface WeeklySeatingPlan {
  id: string;
  classId: string;
  weekStartDate: string; // ISO Monday YYYY-MM-DD
  varietyWeight: number; // 0..100
  assignments: Record<string, string>; // tableId -> studentId
  teacherId: string | null;
  teacherTableId: string | null;
  layoutSnapshot: LayoutSnapshot;
  summary: SeatingPlanSummary;
  createdAt: string;
  updatedAt: string;
}

export interface ClassroomPlannerState {
  teachers: TeacherProfile[];
  students: StudentProfile[];
  classrooms: Classroom[];
  classes: SchoolClass[];
  seatingPlans: WeeklySeatingPlan[];
}

export interface ClassroomScheduleBundle {
  classes: SchoolClass[];
  seatingPlans: WeeklySeatingPlan[];
  teachers: TeacherProfile[];
  students: StudentProfile[];
  classrooms: Classroom[];
}

export interface DuplicateScheduleOptions {
  name?: string;
  subtitle?: string;
  copyClasses: boolean;
  keepStudentRosters: boolean;
}

export function createDefaultStudentPreferences(): StudentPreferences {
  return {
    windowPreference: 'near',
    windowPriority: 'off',
    minFrontDistance: 1,
    minFrontPriority: 'off',
    maxFrontDistance: 3,
    maxFrontPriority: 'off',
    preferredOrientation: 'horizontal',
    orientationPriority: 'off',
  };
}
