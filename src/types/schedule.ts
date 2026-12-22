export type AppView = 'timetable' | 'exams' | 'classroom';

export type DateFormatId = 'eu' | 'us' | 'iso';
export type TimeFormatId = '24h' | '12h';
export type WeekStartId = 'monday' | 'sunday';
export type CreditUnitId = 'ECTS' | 'Credits' | 'CP' | 'LP';
export type PdfPaperSizeId = 'a4' | 'letter';
export type ThemePreference = 'light' | 'dark' | 'system';

export interface PrepThresholds {
  tightMaxDays: number;
  comfortableMinDays: number;
}

export interface AppSettings {
  dateFormat: DateFormatId;
  timeFormat: TimeFormatId;
  weekStartsOn: WeekStartId;
  creditUnit: CreditUnitId;
  pdfPaperSize: PdfPaperSizeId;
  theme: ThemePreference;
  prepThresholds: PrepThresholds;
}

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Monday ... 6 = Sunday

export type ModuleColorId =
  | 'indigo'
  | 'blue'
  | 'sky'
  | 'teal'
  | 'emerald'
  | 'lime'
  | 'amber'
  | 'orange'
  | 'rose'
  | 'pink'
  | 'purple'
  | 'slate';

export type EventKind =
  | 'lecture'
  | 'exercise'
  | 'tutorial'
  | 'lab'
  | 'seminar'
  | 'other';

export interface TimeSlot {
  id: string;
  label: string;
  startMinutes: number; // minutes from midnight (0..1440)
  endMinutes: number;
}

export interface ExamEntry {
  id: string;
  date: string; // "YYYY-MM-DD"
  label: string; // e.g. "Final Exam", "Midterm", "Oral Exam", "Retake"
  startTime?: string; // optional "HH:MM"
  durationMinutes?: number; // optional minutes, e.g. 90, 120
  location?: string; // optional room/hall
  notes?: string; // optional
}

export interface ModuleItem {
  id: string;
  name: string;
  shortCode: string;
  color: ModuleColorId;
  visible: boolean;
  credits?: number;
  description?: string;
  exams?: ExamEntry[];
  classId?: string;
}

export interface ScheduleEvent {
  id: string;
  moduleId: string | null; // null = standalone custom event
  title: string; // custom title or defaults to module name
  kind: EventKind;
  day: DayOfWeek;
  startMinutes: number; // minutes from midnight (0..1440)
  endMinutes: number;
  slotId: string | null; // matches TimeSlot.id when aligned to a slot
  location: string;
  notes: string;
  customColor?: ModuleColorId; // used when moduleId is null
}

export interface Schedule {
  id: string;
  name: string;
  subtitle: string; // e.g. "Winter Semester 2026/27"
  activeDays: DayOfWeek[]; // e.g. [0, 1, 2, 3, 4]
  timeSlots: TimeSlot[]; // sorted by startMinutes
  modules: ModuleItem[];
  events: ScheduleEvent[];
  createdAt: string;
  updatedAt: string;
}

export type QuickPlaceState = {
  moduleId: string;
  kind: EventKind;
  defaultLocation: string;
} | null;
