import {
  AttendanceRecord,
  ClassCancellationRange,
  ParsedTimetableResponse,
  StudyTask,
  TimetableConfig,
  TimetableOverride,
  TimetableSlot,
  TimetableSubject,
  TimetableTaskDateMode,
} from '../types/study';
import { addDaysToDateKey, generateId, getDateKey, getWeekdayOfDateKey } from './storage';

const TIMETABLE_KEY = 'daily_study_timetable_v1';
const ATTENDANCE_KEY = 'daily_study_attendance_v1';

export interface TimetablePeriodDef {
  slot: number;
  label: string;
  start: string;
  end: string;
}

export const TIMETABLE_PERIODS: TimetablePeriodDef[] = [
  { slot: 2, label: 'Slot 2', start: '8:50', end: '9:40' },
  { slot: 3, label: 'Slot 3', start: '9:40', end: '10:30' },
  { slot: 4, label: 'Slot 4', start: '10:45', end: '11:35' },
  { slot: 5, label: 'Slot 5', start: '11:35', end: '12:25' },
  { slot: 6, label: 'Slot 6', start: '12:25', end: '1:15' },
  { slot: 8, label: 'Slot 8', start: '2:05', end: '2:55' },
  { slot: 9, label: 'Slot 9', start: '2:55', end: '3:45' },
  { slot: 10, label: 'Slot 10', start: '3:45', end: '4:35' },
];

export const TIMETABLE_DAYS: { dayOfWeek: number; name: string; short: string }[] = [
  { dayOfWeek: 1, name: 'Monday', short: 'Mon' },
  { dayOfWeek: 2, name: 'Tuesday', short: 'Tue' },
  { dayOfWeek: 3, name: 'Wednesday', short: 'Wed' },
  { dayOfWeek: 4, name: 'Thursday', short: 'Thu' },
  { dayOfWeek: 5, name: 'Friday', short: 'Fri' },
];

export const ALL_TIMETABLE_DAYS: { dayOfWeek: number; name: string; short: string }[] = [
  ...TIMETABLE_DAYS,
  { dayOfWeek: 6, name: 'Saturday', short: 'Sat' },
];

export const DAY_NAMES_FULL = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Finds the next calendar date (including `fromDateKey`) matching `targetWeekday` (0=Sun..6=Sat).
 */
export function getNextWeekdayDateKey(
  targetWeekday: number,
  fromDateKey: string = getDateKey()
): string {
  const current = getWeekdayOfDateKey(fromDateKey);
  const delta = (targetWeekday - current + 7) % 7;
  return addDaysToDateKey(fromDateKey, delta);
}

/**
 * Returns the maximum end slot allowed within the same unbroken block (before interval/lunch/day end).
 */
export function getSlotBlockEndCap(startSlot: number): number {
  if (startSlot <= 3) return 3;
  if (startSlot <= 6) return 6;
  return 10;
}

/**
 * Clamps a desired span (number of contiguous periods) starting at `startSlot` so it stays
 * inside valid college periods without crossing breaks.
 */
export function clampEndSlotForSpan(startSlot: number, desiredSpan: number): number {
  const cap = getSlotBlockEndCap(startSlot);
  const rawEnd = startSlot + Math.max(1, desiredSpan) - 1;
  return Math.min(cap, Math.max(startSlot, rawEnd));
}

export const SUBJECT_COLOR_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Orange', hex: '#EA580C' },
  { name: 'Cyan', hex: '#0891B2' },
  { name: 'Magenta', hex: '#DB2777' },
  { name: 'Green', hex: '#16A34A' },
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Gold', hex: '#CA8A04' },
  { name: 'Rose', hex: '#E11D48' },
  { name: 'Teal', hex: '#0F766E' },
  { name: 'Blue', hex: '#2563EB' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Slate', hex: '#64748B' },
];

export function getTimetableTaskId(courseCode: string): string {
  const slug = courseCode.toLowerCase().replace(/[^a-z0-9]/g, '');
  return `timetable-task-${slug}`;
}

const DEFAULT_PLANNED_TOPICS_BY_CODE: Record<string, number> = {
  '26CS632': 30,
  '26CS636': 30,
  '26CS631': 30,
  '26CS738': 24,
  '26CS739': 24,
  '26CDS611': 15,
  '26CUL500': 12,
};

export function getDefaultPlannedTopics(courseCode: string): number {
  return DEFAULT_PLANNED_TOPICS_BY_CODE[courseCode.toUpperCase()] ?? 24;
}

export function getDefaultSemesterStartDate(todayKey: string = getDateKey()): string {
  const year = Number(todayKey.slice(0, 4)) || new Date().getFullYear();
  const nov30 = `${year}-11-30`;
  if (nov30 <= todayKey) return nov30;
  return `${year - 1}-11-30`;
}

export function getDefaultTimetableConfig(): TimetableConfig {
  const subjects: TimetableSubject[] = [
    {
      code: '26CS632',
      name: 'Distributed Systems',
      shortName: 'Distributed Sys',
      faculty: 'Dr. Thangavelu S.',
      labAssist: 'Dr. M Prathilothamai',
      color: '#EA580C',
      autoCreateTasks: true,
      defaultTargetMinutes: 30,
      plannedTopics: 30,
      syllabusTopics: [],
    },
    {
      code: '26CS636',
      name: 'Modern Database Management Systems',
      shortName: 'Modern DBMS',
      faculty: 'Dr. Suchithra M.',
      labAssist: 'Dr. P Malathi',
      color: '#0891B2',
      autoCreateTasks: true,
      defaultTargetMinutes: 30,
      plannedTopics: 30,
      syllabusTopics: [],
    },
    {
      code: '26CS631',
      name: 'Software Engineering with Agile and DevOps',
      shortName: 'SE Agile & DevOps',
      faculty: 'Dr. Senthilkumar T. / Prof. Srinivasan Desikan',
      color: '#DB2777',
      autoCreateTasks: true,
      defaultTargetMinutes: 30,
      plannedTopics: 30,
      syllabusTopics: [],
    },
    {
      code: '26CS738',
      name: 'Deep Learning',
      shortName: 'Deep Learning',
      faculty: 'Dr. Anbazhagan M',
      labAssist: 'Dr. Raghesh Krishnan K',
      color: '#16A34A',
      autoCreateTasks: true,
      defaultTargetMinutes: 30,
      plannedTopics: 24,
      syllabusTopics: [],
    },
    {
      code: '26CS739',
      name: 'Internet of Things',
      shortName: 'Internet of Things',
      faculty: 'Mr. Sumesh A.K.',
      labAssist: 'Dr. R Gowtham',
      color: '#4F46E5',
      autoCreateTasks: true,
      defaultTargetMinutes: 30,
      plannedTopics: 24,
      syllabusTopics: [],
    },
    {
      code: '26CDS611',
      name: 'Career Development Skills II (CIR)',
      shortName: 'CIR Skills II',
      faculty: 'CIR',
      color: '#CA8A04',
      autoCreateTasks: true,
      defaultTargetMinutes: 30,
      plannedTopics: 15,
      syllabusTopics: [],
    },
    {
      code: '26CUL500',
      name: 'Integrated Amrita Meditation Technique',
      shortName: 'IAM Technique',
      faculty: 'Dr. J. Govindarajan',
      color: '#64748B',
      autoCreateTasks: false,
      defaultTargetMinutes: 20,
      plannedTopics: 12,
      syllabusTopics: [],
    },
  ];

  const slots: TimetableSlot[] = [
    // Monday (1)
    {
      id: 'mon-s3-26cs632',
      dayOfWeek: 1,
      startSlot: 3,
      endSlot: 3,
      subjectCode: '26CS632',
      room: 'ABIII - A103',
    },
    {
      id: 'mon-s4-5-26cs738-lab',
      dayOfWeek: 1,
      startSlot: 4,
      endSlot: 5,
      subjectCode: '26CS738',
      room: 'ABIII - A103',
      isLab: true,
    },
    {
      id: 'mon-s6-26cs636',
      dayOfWeek: 1,
      startSlot: 6,
      endSlot: 6,
      subjectCode: '26CS636',
      room: 'ABIII - A103',
    },
    {
      id: 'mon-s8-26cs738',
      dayOfWeek: 1,
      startSlot: 8,
      endSlot: 8,
      subjectCode: '26CS738',
      room: 'ABIII - A102',
    },

    // Tuesday (2)
    {
      id: 'tue-s2-3-26cs632-lab',
      dayOfWeek: 2,
      startSlot: 2,
      endSlot: 3,
      subjectCode: '26CS632',
      room: 'ABIII - C402',
      isLab: true,
    },
    {
      id: 'tue-s4-26cs631',
      dayOfWeek: 2,
      startSlot: 4,
      endSlot: 4,
      subjectCode: '26CS631',
      room: 'ABIII - C103',
    },
    {
      id: 'tue-s5-26cs739',
      dayOfWeek: 2,
      startSlot: 5,
      endSlot: 5,
      subjectCode: '26CS739',
      room: 'ABIII - C103',
    },
    {
      id: 'tue-s9-10-26cul500',
      dayOfWeek: 2,
      startSlot: 9,
      endSlot: 10,
      subjectCode: '26CUL500',
      room: 'AB - 1',
    },

    // Wednesday (3)
    {
      id: 'wed-s2-26cs631',
      dayOfWeek: 3,
      startSlot: 2,
      endSlot: 2,
      subjectCode: '26CS631',
      room: 'ABII - A203',
    },
    {
      id: 'wed-s3-26cs632',
      dayOfWeek: 3,
      startSlot: 3,
      endSlot: 3,
      subjectCode: '26CS632',
      room: 'ABIII - A203',
    },
    {
      id: 'wed-s4-6-26cds611',
      dayOfWeek: 3,
      startSlot: 4,
      endSlot: 6,
      subjectCode: '26CDS611',
      room: 'A203',
    },
    {
      id: 'wed-s8-9-26cs739',
      dayOfWeek: 3,
      startSlot: 8,
      endSlot: 9,
      subjectCode: '26CS739',
      room: 'ABIII - A205',
      isLab: true,
    },

    // Thursday (4)
    {
      id: 'thu-s2-26cs632',
      dayOfWeek: 4,
      startSlot: 2,
      endSlot: 2,
      subjectCode: '26CS632',
      room: 'ABIII - A203',
    },
    {
      id: 'thu-s3-26cs636',
      dayOfWeek: 4,
      startSlot: 3,
      endSlot: 3,
      subjectCode: '26CS636',
      room: 'ABIII - A203',
    },
    {
      id: 'thu-s4-5-26cs631-lab',
      dayOfWeek: 4,
      startSlot: 4,
      endSlot: 5,
      subjectCode: '26CS631',
      room: 'ABIII - A203',
      isLab: true,
    },
    {
      id: 'thu-s8-9-26cs636-lab',
      dayOfWeek: 4,
      startSlot: 8,
      endSlot: 9,
      subjectCode: '26CS636',
      room: 'ABIII - A203',
      isLab: true,
    },
    {
      id: 'thu-s10-mentoring',
      dayOfWeek: 4,
      startSlot: 10,
      endSlot: 10,
      subjectCode: 'MENTORING',
      label: 'Mentoring',
      room: 'Dr. Raghesh Krishnan K',
    },

    // Friday (5)
    {
      id: 'fri-s2-26cs738',
      dayOfWeek: 5,
      startSlot: 2,
      endSlot: 2,
      subjectCode: '26CS738',
      room: 'ABIII - F 301',
    },
    {
      id: 'fri-s3-26cs636',
      dayOfWeek: 5,
      startSlot: 3,
      endSlot: 3,
      subjectCode: '26CS636',
      room: 'ABIII - F301',
    },
    {
      id: 'fri-s5-26cs631',
      dayOfWeek: 5,
      startSlot: 5,
      endSlot: 5,
      subjectCode: '26CS631',
      room: 'ABIII - F301',
    },
    {
      id: 'fri-s6-26cs739',
      dayOfWeek: 5,
      startSlot: 6,
      endSlot: 6,
      subjectCode: '26CS739',
      room: 'ABIII - F301',
    },
  ];

  return {
    semesterLabel: 'Semester II · M.Tech CSE (Section A)',
    advisor: 'Dr. Raghesh Krishnan K',
    semesterStartDate: getDefaultSemesterStartDate(),
    subjects,
    slots,
    overrides: [],
    cancellationRanges: [],
  };
}

export function loadTimetableConfig(): TimetableConfig {
  try {
    const raw = localStorage.getItem(TIMETABLE_KEY);
    if (!raw) {
      const defaults = getDefaultTimetableConfig();
      localStorage.setItem(TIMETABLE_KEY, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(raw) as Partial<TimetableConfig>;
    if (!Array.isArray(parsed.subjects) || !Array.isArray(parsed.slots)) {
      return getDefaultTimetableConfig();
    }
    const validStartDate =
      typeof parsed.semesterStartDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.semesterStartDate)
        ? parsed.semesterStartDate
        : getDefaultSemesterStartDate();
    return {
      semesterLabel: parsed.semesterLabel || 'Semester II · M.Tech CSE (Section A)',
      advisor: parsed.advisor || 'Dr. Raghesh Krishnan K',
      semesterStartDate: validStartDate,
      subjects: parsed.subjects.map((subj) => ({
        ...subj,
        plannedTopics:
          typeof subj.plannedTopics === 'number' && subj.plannedTopics > 0
            ? Math.round(subj.plannedTopics)
            : getDefaultPlannedTopics(subj.code),
        syllabusTopics: Array.isArray(subj.syllabusTopics) ? subj.syllabusTopics : [],
      })),
      slots: parsed.slots,
      overrides: Array.isArray(parsed.overrides) ? parsed.overrides : [],
      cancellationRanges: Array.isArray(parsed.cancellationRanges) ? parsed.cancellationRanges : [],
    };
  } catch {
    return getDefaultTimetableConfig();
  }
}

export function saveTimetableConfig(config: TimetableConfig): void {
  try {
    localStorage.setItem(TIMETABLE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function loadAttendanceRecords(): AttendanceRecord[] {
  try {
    const raw = localStorage.getItem(ATTENDANCE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAttendanceRecords(records: AttendanceRecord[]): void {
  try {
    localStorage.setItem(ATTENDANCE_KEY, JSON.stringify(records));
  } catch {
    // ignore storage quota errors
  }
}

export interface SubjectAttendanceStats {
  attended: number;
  absent: number;
  cancelled: number;
  conducted: number; // attended + absent (cancelled classes do not count against you)
  percentage: number | null; // exact 1-decimal percentage e.g. 75, 83.3, or null if 0 conducted
  isSafe: boolean; // true when conducted === 0 or attended / conducted >= 0.75
  safeToMiss: number; // max consecutive future classes you can miss while staying >= 75%
  neededFor75: number; // consecutive future classes needed to reach >= 75%
}

export function calculateSubjectAttendance(
  subjectCode: string,
  records: AttendanceRecord[]
): SubjectAttendanceStats {
  let attended = 0;
  let absent = 0;
  let cancelled = 0;

  for (const r of records) {
    if (r.subjectCode !== subjectCode) continue;
    if (r.status === 'attended') attended += 1;
    else if (r.status === 'absent') absent += 1;
    else if (r.status === 'cancelled') cancelled += 1;
  }

  const conducted = attended + absent;
  if (conducted === 0) {
    return {
      attended: 0,
      absent: 0,
      cancelled,
      conducted: 0,
      percentage: null,
      isSafe: true,
      safeToMiss: 0,
      neededFor75: 0,
    };
  }

  const ratio = attended / conducted;
  const percentage = Math.round(ratio * 1000) / 10;
  const isSafe = ratio >= 0.75;
  const safeToMiss = isSafe ? Math.max(0, Math.floor((4 * attended - 3 * conducted) / 3)) : 0;
  const neededFor75 = isSafe ? 0 : Math.max(1, 3 * conducted - 4 * attended);

  return {
    attended,
    absent,
    cancelled,
    conducted,
    percentage,
    isSafe,
    safeToMiss,
    neededFor75,
  };
}

export function calculateOverallAttendance(records: AttendanceRecord[]): SubjectAttendanceStats {
  let attended = 0;
  let absent = 0;
  let cancelled = 0;

  for (const r of records) {
    if (r.status === 'attended') attended += 1;
    else if (r.status === 'absent') absent += 1;
    else if (r.status === 'cancelled') cancelled += 1;
  }

  const conducted = attended + absent;
  if (conducted === 0) {
    return {
      attended: 0,
      absent: 0,
      cancelled,
      conducted: 0,
      percentage: null,
      isSafe: true,
      safeToMiss: 0,
      neededFor75: 0,
    };
  }

  const ratio = attended / conducted;
  const percentage = Math.round(ratio * 1000) / 10;
  const isSafe = ratio >= 0.75;
  const safeToMiss = isSafe ? Math.max(0, Math.floor((4 * attended - 3 * conducted) / 3)) : 0;
  const neededFor75 = isSafe ? 0 : Math.max(1, 3 * conducted - 4 * attended);

  return {
    attended,
    absent,
    cancelled,
    conducted,
    percentage,
    isSafe,
    safeToMiss,
    neededFor75,
  };
}

export interface SubjectTopicProgress {
  completedFromClasses: number;
  completedFromSyllabus: number;
  completedTopics: number;
  totalPlannedTopics: number;
  remainingTopics: number;
  percentage: number; // 0..100 integer
  inProgressClassTopics: number;
}

export function calculateSubjectTopicProgress(
  subject: TimetableSubject,
  task?: StudyTask
): SubjectTopicProgress {
  const configuredPlanned = Math.max(
    1,
    typeof subject.plannedTopics === 'number' && subject.plannedTopics > 0
      ? Math.round(subject.plannedTopics)
      : getDefaultPlannedTopics(subject.code)
  );
  const syllabusTopics = Array.isArray(subject.syllabusTopics) ? subject.syllabusTopics : [];
  const completedFromSyllabus = syllabusTopics.filter((t) => t.completed).length;

  const completedDates = task?.completedDates || [];
  const skippedSet = new Set(task?.skippedDates || []);
  const completedSet = new Set(completedDates);
  const dateModes = task?.dateModes || {};
  const completedFromClasses = completedDates.filter((d) => dateModes[d] !== 'revise').length;

  const scheduledDates = task?.scheduledDates || [];
  const inProgressClassTopics = scheduledDates.filter(
    (d) => dateModes[d] !== 'revise' && !completedSet.has(d) && !skippedSet.has(d)
  ).length;

  const completedTopics = completedFromSyllabus + completedFromClasses;
  const totalPlannedTopics = Math.max(
    configuredPlanned,
    syllabusTopics.length + completedFromClasses,
    completedTopics
  );
  const remainingTopics = Math.max(0, totalPlannedTopics - completedTopics);
  const percentage =
    totalPlannedTopics > 0
      ? Math.min(100, Math.round((completedTopics / totalPlannedTopics) * 100))
      : 0;

  return {
    completedFromClasses,
    completedFromSyllabus,
    completedTopics,
    totalPlannedTopics,
    remainingTopics,
    percentage,
    inProgressClassTopics,
  };
}

export function getDayTimetableSlots(
  dayOfWeek: number,
  slots: TimetableSlot[]
): TimetableSlot[] {
  return slots
    .filter((s) => s.dayOfWeek === dayOfWeek)
    .sort((a, b) => a.startSlot - b.startSlot);
}

function slotsOverlap(a: { startSlot: number; endSlot: number }, b: { startSlot: number; endSlot: number }): boolean {
  return a.startSlot <= b.endSlot && b.startSlot <= a.endSlot;
}

function applyOverrideToDaySlots(
  baseSlots: TimetableSlot[],
  dayOfWeek: number,
  override: TimetableOverride
): TimetableSlot[] {
  const overrideDaySlots = override.slots.filter((s) => s.dayOfWeek === dayOfWeek);
  const cancelledIds = new Set(override.cancelledBaseSlotIds || []);

  if (override.mode === 'replace_days') {
    const explicitWeekdays =
      Array.isArray(override.affectedWeekdays) && override.affectedWeekdays.length > 0
        ? new Set(override.affectedWeekdays)
        : new Set(override.slots.map((s) => s.dayOfWeek));
    if (!explicitWeekdays.has(dayOfWeek)) {
      return baseSlots;
    }
    return [...overrideDaySlots].sort((a, b) => a.startSlot - b.startSlot);
  }

  // patch_slots mode: remove explicitly cancelled slots + any slot overlapped by a patched slot
  let current = baseSlots.filter((s) => !cancelledIds.has(s.id));
  for (const patchSlot of overrideDaySlots) {
    current = current.filter((s) => !slotsOverlap(s, patchSlot));
    current.push(patchSlot);
  }
  return current.sort((a, b) => a.startSlot - b.startSlot);
}

/**
 * Resolves the effective class slots for a specific calendar date (YYYY-MM-DD),
 * layering any active temporary overrides on top of the permanent weekly schedule.
 */
export function getEffectiveSlotsForDate(
  dateKey: string,
  config: TimetableConfig
): { slots: TimetableSlot[]; activeOverrides: TimetableOverride[] } {
  const dayOfWeek = getWeekdayOfDateKey(dateKey);
  let resolved = getDayTimetableSlots(dayOfWeek, config.slots);

  const activeOverrides = (config.overrides || [])
    .filter((ov) => ov.startDate <= dateKey && dateKey <= ov.endDate)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  for (const ov of activeOverrides) {
    resolved = applyOverrideToDaySlots(resolved, dayOfWeek, ov);
  }

  return { slots: resolved, activeOverrides };
}

/**
 * Builds a TimetableOverride that makes `startDate`..`endDate` follow another weekday's
 * permanent timetable (e.g., Saturday follows Tuesday's timetable), or clears classes when
 * `sourceDayOfWeek === -1` (Holiday / No Classes).
 */
export function createFollowDayOverride(params: {
  startDate: string;
  endDate?: string;
  sourceDayOfWeek: number; // 1..6 or -1 for Holiday / No classes
  config: TimetableConfig;
  customTitle?: string;
}): TimetableOverride {
  const startDate = params.startDate;
  const endDate =
    params.endDate && params.endDate >= startDate ? params.endDate : startDate;
  const overrideId = generateId();

  // Collect all unique weekdays covered by [startDate..endDate] (capped at 7 consecutive days)
  const affectedWeekdaysSet = new Set<number>();
  for (let offset = 0; offset < 7; offset += 1) {
    const d = addDaysToDateKey(startDate, offset);
    if (d > endDate) break;
    affectedWeekdaysSet.add(getWeekdayOfDateKey(d));
  }
  const affectedWeekdays = Array.from(affectedWeekdaysSet).sort((a, b) => a - b);

  const sourceSlots =
    params.sourceDayOfWeek >= 0
      ? getDayTimetableSlots(params.sourceDayOfWeek, params.config.slots)
      : [];

  const clonedSlots: TimetableSlot[] = [];
  for (const targetWd of affectedWeekdays) {
    for (const src of sourceSlots) {
      clonedSlots.push({
        ...src,
        id: `ov-day-${overrideId}-d${targetWd}-${src.id}`,
        dayOfWeek: targetWd,
      });
    }
  }

  const targetDayName =
    affectedWeekdays.length === 1
      ? DAY_NAMES_FULL[affectedWeekdays[0]] || 'Day'
      : 'Selected dates';
  const sourceDayName =
    params.sourceDayOfWeek >= 0
      ? DAY_NAMES_FULL[params.sourceDayOfWeek] || 'Weekday'
      : 'No Classes';

  const defaultTitle =
    params.sourceDayOfWeek === -1
      ? `${targetDayName} · No classes (Holiday)`
      : `${targetDayName} follows ${sourceDayName}'s timetable`;

  return {
    id: overrideId,
    title: params.customTitle?.trim() || defaultTitle,
    startDate,
    endDate,
    mode: 'replace_days',
    overrideKind: 'day_schedule',
    sourceDayOfWeek: params.sourceDayOfWeek,
    slots: clonedSlots,
    affectedWeekdays,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Builds a TimetableOverride that moves a specific class slot to a new time slot on
 * `startDate`..`endDate` (optionally changing its subject/room, and optionally swapping places
 * with any class currently occupying the target slot).
 */
export function createMoveOrSwapSlotOverride(params: {
  startDate: string;
  endDate?: string;
  sourceSlot: TimetableSlot;
  targetStartSlot: number;
  targetEndSlot: number;
  targetSubjectCode?: string;
  targetRoom?: string;
  targetIsLab?: boolean;
  swapWithOccupied?: boolean;
  config: TimetableConfig;
  customTitle?: string;
}): TimetableOverride {
  const startDate = params.startDate;
  const endDate =
    params.endDate && params.endDate >= startDate ? params.endDate : startDate;
  const overrideId = generateId();
  const targetDayOfWeek = getWeekdayOfDateKey(startDate);
  const cap = getSlotBlockEndCap(params.targetStartSlot);
  const clampedTargetEnd = Math.min(cap, Math.max(params.targetStartSlot, params.targetEndSlot));

  const nextSubjectCode = params.targetSubjectCode || params.sourceSlot.subjectCode;
  const nextRoom =
    params.targetRoom !== undefined ? params.targetRoom.trim() || undefined : params.sourceSlot.room;
  const nextIsLab =
    params.targetIsLab !== undefined ? params.targetIsLab : Boolean(params.sourceSlot.isLab);

  const isSameTimeRange =
    params.targetStartSlot === params.sourceSlot.startSlot &&
    clampedTargetEnd === params.sourceSlot.endSlot;

  const { slots: effectiveSlotsOnDate } = getEffectiveSlotsForDate(startDate, params.config);
  const occupyingSlots = isSameTimeRange
    ? []
    : effectiveSlotsOnDate.filter(
        (sl) =>
          sl.id !== params.sourceSlot.id &&
          slotsOverlap(sl, { startSlot: params.targetStartSlot, endSlot: clampedTargetEnd })
      );

  const movedSlot: TimetableSlot = {
    id: `ov-mv-${overrideId}-main`,
    dayOfWeek: targetDayOfWeek,
    startSlot: params.targetStartSlot,
    endSlot: clampedTargetEnd,
    subjectCode: nextSubjectCode,
    label: nextSubjectCode === params.sourceSlot.subjectCode ? params.sourceSlot.label : undefined,
    room: nextRoom,
    isLab: nextIsLab,
  };

  const overrideSlots: TimetableSlot[] = [movedSlot];
  const cancelledIds: string[] = [params.sourceSlot.id];

  let didSwap = false;
  if (params.swapWithOccupied && occupyingSlots.length === 1) {
    const other = occupyingSlots[0];
    const otherSpan = Math.max(1, other.endSlot - other.startSlot + 1);
    const swappedEnd = clampEndSlotForSpan(params.sourceSlot.startSlot, otherSpan);

    // Ensure the swapped-back slot does not collide with movedSlot itself
    if (
      !slotsOverlap(
        { startSlot: params.sourceSlot.startSlot, endSlot: swappedEnd },
        { startSlot: movedSlot.startSlot, endSlot: movedSlot.endSlot }
      )
    ) {
      cancelledIds.push(other.id);
      overrideSlots.push({
        ...other,
        id: `ov-mv-${overrideId}-swap`,
        dayOfWeek: targetDayOfWeek,
        startSlot: params.sourceSlot.startSlot,
        endSlot: swappedEnd,
      });
      didSwap = true;
    }
  }

  const subjectByCode = new Map(params.config.subjects.map((s) => [s.code, s]));
  const movedName =
    subjectByCode.get(nextSubjectCode)?.shortName ||
    movedSlot.label ||
    nextSubjectCode;

  let defaultTitle = '';
  if (didSwap && occupyingSlots.length === 1) {
    const otherName =
      subjectByCode.get(occupyingSlots[0].subjectCode)?.shortName ||
      occupyingSlots[0].label ||
      occupyingSlots[0].subjectCode;
    defaultTitle = `Swapped ${movedName} & ${otherName} (${formatSlotTimeRange(
      params.sourceSlot.startSlot,
      params.sourceSlot.endSlot
    )} ↔ ${formatSlotTimeRange(movedSlot.startSlot, movedSlot.endSlot)})`;
  } else if (isSameTimeRange) {
    defaultTitle = `${movedName} swap (${formatSlotTimeRange(
      movedSlot.startSlot,
      movedSlot.endSlot
    )})`;
  } else {
    defaultTitle = `Moved ${movedName} (${formatSlotTimeRange(
      params.sourceSlot.startSlot,
      params.sourceSlot.endSlot
    )} → ${formatSlotTimeRange(movedSlot.startSlot, movedSlot.endSlot)})`;
  }

  return {
    id: overrideId,
    title: params.customTitle?.trim() || defaultTitle,
    startDate,
    endDate,
    mode: 'patch_slots',
    overrideKind: didSwap ? 'swap_slots' : isSameTimeRange ? 'patch_slots' : 'move_slot',
    slots: overrideSlots,
    cancelledBaseSlotIds: cancelledIds,
    affectedWeekdays: [targetDayOfWeek],
    createdAt: new Date().toISOString(),
  };
}

export function getEffectiveSlotsForSubjectOnDay(
  subjectCode: string,
  dateKey: string,
  config: TimetableConfig
): TimetableSlot[] {
  const { slots } = getEffectiveSlotsForDate(dateKey, config);
  return slots
    .filter((s) => s.subjectCode === subjectCode)
    .sort((a, b) => a.startSlot - b.startSlot);
}

const MAX_CANCELLATION_RANGE_DAYS = 180;

export function matchesCancellationRange(
  dateKey: string,
  slot: TimetableSlot,
  range: ClassCancellationRange
): boolean {
  if (slot.subjectCode === 'MENTORING') return false;
  if (dateKey < range.startDate || dateKey > range.endDate) return false;
  if (range.subjectCode !== 'ALL' && slot.subjectCode !== range.subjectCode) return false;
  if (range.slotId && slot.id !== range.slotId) return false;
  return true;
}

export function getMatchingCancellationRange(
  dateKey: string,
  slot: TimetableSlot,
  config: TimetableConfig
): ClassCancellationRange | null {
  const ranges = config.cancellationRanges || [];
  for (let i = ranges.length - 1; i >= 0; i -= 1) {
    if (matchesCancellationRange(dateKey, slot, ranges[i])) {
      return ranges[i];
    }
  }
  return null;
}

export function getActiveCancellationRangesForDate(
  dateKey: string,
  config: TimetableConfig
): ClassCancellationRange[] {
  const ranges = config.cancellationRanges || [];
  if (ranges.length === 0) return [];
  const { slots } = getEffectiveSlotsForDate(dateKey, config);
  return ranges.filter(
    (r) =>
      dateKey >= r.startDate &&
      dateKey <= r.endDate &&
      slots.some((sl) => matchesCancellationRange(dateKey, sl, r))
  );
}

export function countAffectedClassesInRange(
  range: Pick<ClassCancellationRange, 'subjectCode' | 'slotId' | 'startDate' | 'endDate'>,
  config: TimetableConfig
): { totalSlots: number; dates: string[] } {
  if (!range.startDate || !range.endDate || range.endDate < range.startDate) {
    return { totalSlots: 0, dates: [] };
  }
  const pseudoRange: ClassCancellationRange = {
    id: 'preview',
    subjectCode: range.subjectCode,
    slotId: range.slotId,
    startDate: range.startDate,
    endDate: range.endDate,
    autoCreateRevisionTask: true,
    createdAt: '',
  };
  let totalSlots = 0;
  const dates: string[] = [];

  for (let offset = 0; offset < MAX_CANCELLATION_RANGE_DAYS; offset += 1) {
    const d = addDaysToDateKey(range.startDate, offset);
    if (d > range.endDate) break;
    const { slots } = getEffectiveSlotsForDate(d, config);
    const matched = slots.filter((sl) => matchesCancellationRange(d, sl, pseudoRange));
    if (matched.length > 0) {
      totalSlots += matched.length;
      dates.push(d);
    }
  }

  return { totalSlots, dates };
}

/**
 * Merges explicit manual attendance records with auto-derived 'cancelled' records
 * from active/past ClassCancellationRanges up to `upToDateKey` (default today).
 * Any explicit manual attendance entry for a (date, slotId) always takes precedence.
 */
export function getEffectiveAttendanceRecords(
  manualRecords: AttendanceRecord[],
  config: TimetableConfig,
  upToDateKey: string = getDateKey()
): AttendanceRecord[] {
  const ranges = config.cancellationRanges || [];
  if (ranges.length === 0) return manualRecords;

  const subjectCodes = new Set(config.subjects.map((s) => s.code));
  const manualKeySet = new Set(manualRecords.map((r) => `${r.date}__${r.slotId}`));
  const derivedByKey = new Map<string, AttendanceRecord>();

  const semesterStart = config.semesterStartDate;

  for (const range of ranges) {
    if (!range.startDate || !range.endDate || range.startDate > upToDateKey) continue;
    const clampedStart =
      semesterStart && range.startDate < semesterStart ? semesterStart : range.startDate;
    const clampedEnd = range.endDate < upToDateKey ? range.endDate : upToDateKey;
    if (clampedEnd < clampedStart) continue;

    for (let offset = 0; offset < MAX_CANCELLATION_RANGE_DAYS; offset += 1) {
      const d = addDaysToDateKey(clampedStart, offset);
      if (d > clampedEnd) break;
      const { slots } = getEffectiveSlotsForDate(d, config);

      for (const slot of slots) {
        if (!subjectCodes.has(slot.subjectCode)) continue;
        if (!matchesCancellationRange(d, slot, range)) continue;

        const key = `${d}__${slot.id}`;
        if (manualKeySet.has(key)) continue;

        const existingDerived = derivedByKey.get(key);
        // If multiple ranges overlap the same slot, enable revision task if any matching range requests it
        const skipAutoTask = existingDerived
          ? Boolean(existingDerived.skipAutoTask) && !range.autoCreateRevisionTask
          : !range.autoCreateRevisionTask;

        derivedByKey.set(key, {
          id: `range-${range.id}__${key}`,
          date: d,
          slotId: slot.id,
          subjectCode: slot.subjectCode,
          status: 'cancelled',
          updatedAt: range.createdAt,
          cancellationRangeId: range.id,
          skipAutoTask,
        });
      }
    }
  }

  if (derivedByKey.size === 0) return manualRecords;
  return [...manualRecords, ...Array.from(derivedByKey.values())];
}

export interface SemesterScheduledStats {
  startDate: string;
  totalScheduled: number;
  markedCount: number;
  unmarkedCount: number;
  unmarkedDates: string[]; // Sorted oldest -> newest (YYYY-MM-DD)
  bySubject: Record<string, { scheduled: number; marked: number; unmarked: number }>;
}

const MAX_SEMESTER_SCAN_DAYS = 240;

/**
 * Counts every scheduled class from `config.semesterStartDate` up through `upToDateKey`
 * (respecting temporary timetable overrides) and identifies which slots/days still have
 * unmarked attendance so students can easily mark past classes Attended, Missed, or Cancelled.
 */
export function calculateSemesterScheduledStats(
  config: TimetableConfig,
  effectiveRecords: AttendanceRecord[],
  upToDateKey: string = getDateKey()
): SemesterScheduledStats {
  const startDate = config.semesterStartDate || getDefaultSemesterStartDate(upToDateKey);
  const bySubject: Record<string, { scheduled: number; marked: number; unmarked: number }> = {};
  for (const s of config.subjects) {
    bySubject[s.code] = { scheduled: 0, marked: 0, unmarked: 0 };
  }

  if (startDate > upToDateKey) {
    return {
      startDate,
      totalScheduled: 0,
      markedCount: 0,
      unmarkedCount: 0,
      unmarkedDates: [],
      bySubject,
    };
  }

  const subjectCodeSet = new Set(config.subjects.map((s) => s.code));
  const markedKeySet = new Set(effectiveRecords.map((r) => `${r.date}__${r.slotId}`));

  let totalScheduled = 0;
  let markedCount = 0;
  let unmarkedCount = 0;
  const unmarkedDates: string[] = [];

  for (let offset = 0; offset < MAX_SEMESTER_SCAN_DAYS; offset += 1) {
    const d = addDaysToDateKey(startDate, offset);
    if (d > upToDateKey) break;

    const { slots } = getEffectiveSlotsForDate(d, config);
    let dayHasUnmarked = false;

    for (const slot of slots) {
      if (!subjectCodeSet.has(slot.subjectCode)) continue;
      totalScheduled += 1;
      const bucket = bySubject[slot.subjectCode] || { scheduled: 0, marked: 0, unmarked: 0 };
      bucket.scheduled += 1;

      if (markedKeySet.has(`${d}__${slot.id}`)) {
        markedCount += 1;
        bucket.marked += 1;
      } else {
        unmarkedCount += 1;
        bucket.unmarked += 1;
        dayHasUnmarked = true;
      }
      bySubject[slot.subjectCode] = bucket;
    }

    if (dayHasUnmarked) {
      unmarkedDates.push(d);
    }
  }

  return {
    startDate,
    totalScheduled,
    markedCount,
    unmarkedCount,
    unmarkedDates,
    bySubject,
  };
}

/**
 * Computes how a given weekday looks when previewing a specific temporary override
 * (or viewing the base permanent schedule when previewOverride is null).
 */
export function getSlotsForWeekdayWithOverride(
  dayOfWeek: number,
  config: TimetableConfig,
  previewOverride: TimetableOverride | null
): { slots: TimetableSlot[]; overriddenSlotIds: Set<string> } {
  const base = getDayTimetableSlots(dayOfWeek, config.slots);
  if (!previewOverride) {
    return { slots: base, overriddenSlotIds: new Set() };
  }
  const resolved = applyOverrideToDaySlots(base, dayOfWeek, previewOverride);
  const baseKeySet = new Set(
    base.map(
      (s) => `${s.startSlot}-${s.endSlot}-${s.subjectCode}-${s.room || ''}-${Boolean(s.isLab)}`
    )
  );
  const overriddenSlotIds = new Set<string>();
  for (const s of resolved) {
    const key = `${s.startSlot}-${s.endSlot}-${s.subjectCode}-${s.room || ''}-${Boolean(s.isLab)}`;
    if (!baseKeySet.has(key)) {
      overriddenSlotIds.add(s.id);
    }
  }
  return { slots: resolved, overriddenSlotIds };
}

export function getSubjectWeekdays(subjectCode: string, slots: TimetableSlot[]): number[] {
  const days = new Set<number>();
  for (const s of slots) {
    if (s.subjectCode === subjectCode) {
      days.add(s.dayOfWeek);
    }
  }
  return Array.from(days).sort((a, b) => a - b);
}

export function getSlotsForSubjectOnDay(
  subjectCode: string,
  dayOfWeek: number,
  slots: TimetableSlot[]
): TimetableSlot[] {
  return slots
    .filter((s) => s.subjectCode === subjectCode && s.dayOfWeek === dayOfWeek)
    .sort((a, b) => a.startSlot - b.startSlot);
}

export function formatSlotTimeRange(startSlot: number, endSlot: number): string {
  const startDef = TIMETABLE_PERIODS.find((p) => p.slot === startSlot);
  const endDef = TIMETABLE_PERIODS.find((p) => p.slot === endSlot);
  if (!startDef || !endDef) return `Slot ${startSlot}`;
  return `${startDef.start}–${endDef.end}`;
}

export function formatClassSlotsSummary(slotsForDay: TimetableSlot[]): string {
  if (slotsForDay.length === 0) return '';
  return slotsForDay
    .map((s) => {
      const time = formatSlotTimeRange(s.startSlot, s.endSlot);
      const prefix = s.isLab ? 'Lab ' : '';
      return `${prefix}${time}${s.room ? ` (${s.room})` : ''}`;
    })
    .join(' · ');
}

/**
 * Synchronizes timetable subjects + attendance records into StudyTask items.
 * - Preserves all manual tasks (NxtWave, LeetCode, C++, DSA, custom tasks).
 * - Creates or updates one StudyTask per timetable subject with its unique color and default target (30m).
 * - Populates `scheduledDates` and `dateModes`:
 *   - 'attended'  -> 'learn' ("Learn today's topic & make notes")
 *   - 'absent'    -> 'catchup' ("Collect notes & catch up on missed class")
 *   - 'cancelled' -> 'revise' ("Revise previous topics")
 *   Priority on the same subject/date if multiple slots have different statuses: catchup > learn > revise.
 */
export function syncTimetableTasks(
  existingTasks: StudyTask[],
  config: TimetableConfig,
  attendanceRecords: AttendanceRecord[],
  todayKey: string = getDateKey()
): StudyTask[] {
  const taskMap = new Map<string, StudyTask>();
  for (const t of existingTasks) {
    taskMap.set(t.id, t);
  }

  const modePriority: Record<TimetableTaskDateMode, number> = {
    revise: 1,
    learn: 2,
    catchup: 3,
  };

  // Group scheduled dates and modes ('learn' | 'catchup' | 'revise') by subjectCode
  const dateModeBySubject = new Map<string, Map<string, TimetableTaskDateMode>>();
  for (const rec of attendanceRecords) {
    if (rec.status !== 'attended' && rec.status !== 'absent' && rec.status !== 'cancelled') continue;
    if (rec.status === 'cancelled' && rec.skipAutoTask) continue;
    let map = dateModeBySubject.get(rec.subjectCode);
    if (!map) {
      map = new Map<string, TimetableTaskDateMode>();
      dateModeBySubject.set(rec.subjectCode, map);
    }
    const incomingMode: TimetableTaskDateMode =
      rec.status === 'absent' ? 'catchup' : rec.status === 'attended' ? 'learn' : 'revise';
    const currentMode = map.get(rec.date);
    if (!currentMode || modePriority[incomingMode] > modePriority[currentMode]) {
      map.set(rec.date, incomingMode);
    }
  }

  const activeSubjectTaskIds = new Set<string>();
  const syncedTimetableTasks: StudyTask[] = [];
  const nowIso = new Date().toISOString();

  for (const subject of config.subjects) {
    const taskId = getTimetableTaskId(subject.code);
    const daysOfWeek = getSubjectWeekdays(subject.code, config.slots);
    const subjectDateModesMap = dateModeBySubject.get(subject.code) || new Map<string, TimetableTaskDateMode>();
    const activeDatesFromAttendance = Array.from(subjectDateModesMap.keys()).sort();
    const shouldBeActive = subject.autoCreateTasks;
    const existing = taskMap.get(taskId);

    const earliestDate =
      activeDatesFromAttendance.length > 0 &&
      (!existing?.startDate || activeDatesFromAttendance[0] < existing.startDate)
        ? activeDatesFromAttendance[0]
        : existing?.startDate || todayKey;

    const mergedDateModes: Record<string, TimetableTaskDateMode> = {};
    // Preserve mode for already-completed historical dates so history/progress stays consistent
    if (existing?.completedDates && existing.dateModes) {
      for (const completedDate of existing.completedDates) {
        if (existing.dateModes[completedDate]) {
          mergedDateModes[completedDate] = existing.dateModes[completedDate];
        }
      }
    }
    for (const [dateKey, mode] of subjectDateModesMap.entries()) {
      mergedDateModes[dateKey] = mode;
    }

    if (existing) {
      activeSubjectTaskIds.add(taskId);
      // Keep any date already marked completed so history is never lost, plus all attended/cancelled dates
      const scheduledSet = new Set<string>([
        ...activeDatesFromAttendance,
        ...(existing.completedDates || []),
      ]);
      syncedTimetableTasks.push({
        ...existing,
        title: subject.name,
        category: subject.code,
        repeat: 'custom',
        customRepeatMode: 'weekdays',
        daysOfWeek: daysOfWeek.length > 0 ? daysOfWeek : existing.daysOfWeek || [1],
        color: subject.color,
        targetMinutes: Math.max(5, subject.defaultTargetMinutes || existing.targetMinutes || 30),
        startDate: earliestDate,
        carryOverMissed: true,
        source: 'timetable',
        courseCode: subject.code,
        scheduledDates: Array.from(scheduledSet).sort(),
        dateModes: mergedDateModes,
        archived: !shouldBeActive,
      });
    } else if (shouldBeActive) {
      activeSubjectTaskIds.add(taskId);
      syncedTimetableTasks.push({
        id: taskId,
        title: subject.name,
        category: subject.code,
        repeat: 'custom',
        customRepeatMode: 'weekdays',
        daysOfWeek: daysOfWeek.length > 0 ? daysOfWeek : [1],
        paused: false,
        color: subject.color,
        targetMinutes: Math.max(5, subject.defaultTargetMinutes || 30),
        startDate: earliestDate,
        carryOverMissed: true,
        completedDates: [],
        skippedDates: [],
        createdAt: nowIso,
        archived: false,
        source: 'timetable',
        courseCode: subject.code,
        classTopics: {},
        scheduledDates: activeDatesFromAttendance,
        dateModes: mergedDateModes,
      });
    }
  }

  // Keep all manual tasks intact, plus archive any removed timetable tasks (preserving session history)
  const remainingTasks = existingTasks
    .filter((t) => !activeSubjectTaskIds.has(t.id))
    .map((t) => (t.source === 'timetable' ? { ...t, archived: true } : t));

  return [...remainingTasks, ...syncedTimetableTasks];
}

export interface TimetableSlotDiffItem {
  kind: 'added' | 'changed' | 'removed';
  dayOfWeek: number;
  startSlot: number;
  endSlot: number;
  before?: TimetableSlot;
  after?: TimetableSlot;
}

export interface TimetableDiffResult {
  added: TimetableSlotDiffItem[];
  changed: TimetableSlotDiffItem[];
  removed: TimetableSlotDiffItem[];
  totalChanges: number;
  newSubjects: TimetableSubject[];
  mergedSubjects: TimetableSubject[];
  nextPermanentSlots: TimetableSlot[];
  overrideSlots: TimetableSlot[];
  cancelledBaseSlotIds: string[];
  affectedWeekdays: number[];
}

function normalizeSlotIdentity(slot: {
  dayOfWeek: number;
  startSlot: number;
  endSlot: number;
  subjectCode: string;
  room?: string;
  isLab?: boolean;
}): string {
  return [
    slot.dayOfWeek,
    slot.startSlot,
    slot.endSlot,
    slot.subjectCode.toUpperCase(),
    (slot.room || '').trim().toLowerCase(),
    Boolean(slot.isLab) ? '1' : '0',
  ].join('|');
}

function buildStableSlotId(
  prefix: string,
  slot: { dayOfWeek: number; startSlot: number; endSlot: number; subjectCode: string; isLab?: boolean }
): string {
  const slug = slot.subjectCode.toLowerCase().replace(/[^a-z0-9]/g, '') || 'slot';
  return `${prefix}-d${slot.dayOfWeek}-s${slot.startSlot}-${slot.endSlot}-${slug}${slot.isLab ? '-lab' : ''}`;
}

export function computeTimetableDiff(
  current: TimetableConfig,
  parsed: ParsedTimetableResponse,
  options: { partialUpdate: boolean }
): TimetableDiffResult {
  // 1. Merge subjects (preserve existing colors, targets, plannedTopics, syllabusTopics)
  const existingByCode = new Map<string, TimetableSubject>();
  for (const s of current.subjects) {
    existingByCode.set(s.code.toUpperCase(), s);
  }

  const usedColors = new Set(current.subjects.map((s) => s.color.toLowerCase()));
  const pickUnusedColor = (): string => {
    const candidate = SUBJECT_COLOR_SWATCHES.find((c) => !usedColors.has(c.hex.toLowerCase()));
    const chosen = candidate ? candidate.hex : SUBJECT_COLOR_SWATCHES[usedColors.size % SUBJECT_COLOR_SWATCHES.length].hex;
    usedColors.add(chosen.toLowerCase());
    return chosen;
  };

  const newSubjects: TimetableSubject[] = [];
  const mergedSubjects = [...current.subjects];

  const ensureSubject = (codeRaw: string, name?: string, shortName?: string, faculty?: string) => {
    const code = codeRaw.trim().toUpperCase();
    if (!code || code === 'MENTORING') return;
    if (existingByCode.has(code)) return;
    const displayName = (name || code).trim();
    const created: TimetableSubject = {
      code,
      name: displayName,
      shortName: (shortName || displayName).trim().slice(0, 18),
      faculty: faculty?.trim() || undefined,
      color: pickUnusedColor(),
      autoCreateTasks: true,
      defaultTargetMinutes: 30,
      plannedTopics: getDefaultPlannedTopics(code),
      syllabusTopics: [],
    };
    existingByCode.set(code, created);
    newSubjects.push(created);
    mergedSubjects.push(created);
  };

  for (const s of parsed.subjects) {
    ensureSubject(s.code, s.name, s.shortName, s.faculty);
  }
  for (const sl of parsed.slots) {
    ensureSubject(sl.subjectCode, sl.label || sl.subjectCode);
  }

  // 2. Build incoming TimetableSlot objects
  const incomingSlots: TimetableSlot[] = parsed.slots.map((sl) => {
    const existingExact = current.slots.find(
      (cs) =>
        cs.dayOfWeek === sl.dayOfWeek &&
        cs.startSlot === sl.startSlot &&
        cs.endSlot === sl.endSlot &&
        cs.subjectCode.toUpperCase() === sl.subjectCode.toUpperCase() &&
        Boolean(cs.isLab) === Boolean(sl.isLab)
    );
    return {
      id: existingExact?.id || buildStableSlotId('upd', sl),
      dayOfWeek: sl.dayOfWeek,
      startSlot: sl.startSlot,
      endSlot: sl.endSlot,
      subjectCode: sl.subjectCode.toUpperCase(),
      label: sl.label || existingExact?.label,
      room: sl.room ?? existingExact?.room,
      isLab: Boolean(sl.isLab),
    };
  });

  const affectedWeekdaysSet = new Set<number>(
    parsed.affectedWeekdays.length > 0
      ? parsed.affectedWeekdays
      : Array.from(new Set([...incomingSlots.map((s) => s.dayOfWeek), ...parsed.removedSlots.map((r) => r.dayOfWeek)]))
  );

  // 3. Construct the resulting full slot list (for permanent mode) and cancelled base IDs (for patch mode)
  const cancelledBaseSlotIds: string[] = [];
  let nextPermanentSlots: TimetableSlot[];

  if (options.partialUpdate) {
    // Start with all current slots, remove explicitly cancelled ones + overlapped ones, then insert incomingSlots
    const removedList = parsed.removedSlots || [];
    const kept = current.slots.filter((baseSlot) => {
      const explicitlyCancelled = removedList.some(
        (rm) =>
          rm.dayOfWeek === baseSlot.dayOfWeek &&
          slotsOverlap(baseSlot, rm) &&
          (!rm.subjectCode || rm.subjectCode.toUpperCase() === baseSlot.subjectCode.toUpperCase())
      );
      if (explicitlyCancelled) {
        cancelledBaseSlotIds.push(baseSlot.id);
        return false;
      }
      const overlappedByIncoming = incomingSlots.some(
        (inc) => inc.dayOfWeek === baseSlot.dayOfWeek && slotsOverlap(baseSlot, inc)
      );
      return !overlappedByIncoming;
    });
    nextPermanentSlots = [...kept, ...incomingSlots];
  } else {
    // Full weekly replacement across Mon–Fri (plus Sat if present)
    nextPermanentSlots = [...incomingSlots];
  }

  // Sort deterministically
  nextPermanentSlots.sort((a, b) =>
    a.dayOfWeek !== b.dayOfWeek ? a.dayOfWeek - b.dayOfWeek : a.startSlot - b.startSlot
  );

  // 4. Compute exact human-readable Added / Changed / Removed diffs day by day
  const added: TimetableSlotDiffItem[] = [];
  const changed: TimetableSlotDiffItem[] = [];
  const removed: TimetableSlotDiffItem[] = [];

  const daysToCompare = [1, 2, 3, 4, 5, 6];
  for (const day of daysToCompare) {
    const beforeDay = current.slots.filter((s) => s.dayOfWeek === day);
    const afterDay = nextPermanentSlots.filter((s) => s.dayOfWeek === day);

    const matchedBeforeIds = new Set<string>();
    const matchedAfterIds = new Set<string>();

    // Pass 1: exact matches (unchanged)
    for (const a of afterDay) {
      const exact = beforeDay.find(
        (b) => !matchedBeforeIds.has(b.id) && normalizeSlotIdentity(b) === normalizeSlotIdentity(a)
      );
      if (exact) {
        matchedBeforeIds.add(exact.id);
        matchedAfterIds.add(a.id);
      }
    }

    // Pass 2: overlapping slots (changed subject, room, duration, or lab flag)
    for (const a of afterDay) {
      if (matchedAfterIds.has(a.id)) continue;
      const overlapped = beforeDay.find(
        (b) => !matchedBeforeIds.has(b.id) && slotsOverlap(b, a)
      );
      if (overlapped) {
        matchedBeforeIds.add(overlapped.id);
        matchedAfterIds.add(a.id);
        changed.push({
          kind: 'changed',
          dayOfWeek: day,
          startSlot: a.startSlot,
          endSlot: a.endSlot,
          before: overlapped,
          after: a,
        });
      }
    }

    // Pass 3: remaining after slots are added
    for (const a of afterDay) {
      if (matchedAfterIds.has(a.id)) continue;
      added.push({
        kind: 'added',
        dayOfWeek: day,
        startSlot: a.startSlot,
        endSlot: a.endSlot,
        after: a,
      });
    }

    // Pass 4: remaining before slots are removed
    for (const b of beforeDay) {
      if (matchedBeforeIds.has(b.id)) continue;
      removed.push({
        kind: 'removed',
        dayOfWeek: day,
        startSlot: b.startSlot,
        endSlot: b.endSlot,
        before: b,
      });
    }
  }

  return {
    added,
    changed,
    removed,
    totalChanges: added.length + changed.length + removed.length,
    newSubjects,
    mergedSubjects,
    nextPermanentSlots,
    overrideSlots: incomingSlots.map((sl) => ({
      ...sl,
      id: `ov-${generateId()}`,
    })),
    cancelledBaseSlotIds,
    affectedWeekdays: Array.from(affectedWeekdaysSet).sort((a, b) => a - b),
  };
}

export function applyParsedTimetableUpdate(
  current: TimetableConfig,
  parsed: ParsedTimetableResponse,
  options: {
    scope: 'permanent' | 'temporary';
    partialUpdate: boolean;
    startDate?: string;
    endDate?: string;
    title?: string;
  }
): { nextConfig: TimetableConfig; diff: TimetableDiffResult } {
  const diff = computeTimetableDiff(current, parsed, { partialUpdate: options.partialUpdate });

  if (options.scope === 'permanent') {
    return {
      diff,
      nextConfig: {
        ...current,
        subjects: diff.mergedSubjects,
        slots: diff.nextPermanentSlots,
      },
    };
  }

  const today = getDateKey();
  const startDate = options.startDate || today;
  const endDate = options.endDate && options.endDate >= startDate ? options.endDate : startDate;
  const override: TimetableOverride = {
    id: generateId(),
    title: options.title?.trim() || 'Temporary Timetable Change',
    startDate,
    endDate,
    mode: options.partialUpdate ? 'patch_slots' : 'replace_days',
    slots: diff.overrideSlots,
    cancelledBaseSlotIds: options.partialUpdate ? diff.cancelledBaseSlotIds : undefined,
    affectedWeekdays: options.partialUpdate
      ? diff.affectedWeekdays
      : [1, 2, 3, 4, 5, ...(diff.overrideSlots.some((s) => s.dayOfWeek === 6) ? [6] : [])],
    createdAt: new Date().toISOString(),
  };

  return {
    diff,
    nextConfig: {
      ...current,
      subjects: diff.mergedSubjects,
      overrides: [...(current.overrides || []), override],
    },
  };
}

/**
 * When today's timetable changes (temporary or permanent), reconciles any attendance
 * records already logged on `todayKey` so swapped slots cleanly carry their attendance
 * to the replacement subject (and auto-generated tasks update immediately) without
 * ever altering historical attendance on past days.
 */
export function reconcileTodayAttendanceAfterTimetableChange(
  records: AttendanceRecord[],
  prevConfig: TimetableConfig,
  nextConfig: TimetableConfig,
  todayKey: string
): AttendanceRecord[] {
  const prevEffective = getEffectiveSlotsForDate(todayKey, prevConfig).slots;
  const nextEffective = getEffectiveSlotsForDate(todayKey, nextConfig).slots;

  const prevById = new Map(prevEffective.map((s) => [s.id, s]));
  const nextById = new Map(nextEffective.map((s) => [s.id, s]));

  let changed = false;
  const updated: AttendanceRecord[] = [];

  for (const rec of records) {
    if (rec.date !== todayKey || rec.slotId.startsWith('manual-')) {
      updated.push(rec);
      continue;
    }

    // If the exact slot ID still exists on today's effective timetable, sync subjectCode if edited
    const exactNext = nextById.get(rec.slotId);
    if (exactNext) {
      if (exactNext.subjectCode !== rec.subjectCode && exactNext.subjectCode !== 'MENTORING') {
        changed = true;
        updated.push({
          ...rec,
          subjectCode: exactNext.subjectCode,
          updatedAt: new Date().toISOString(),
        });
      } else {
        updated.push(rec);
      }
      continue;
    }

    // Otherwise check if an overlapping slot replaced this slot on today's timetable
    const oldSlot = prevById.get(rec.slotId);
    if (!oldSlot) {
      updated.push(rec);
      continue;
    }

    const replacement = nextEffective.find(
      (ns) => ns.subjectCode !== 'MENTORING' && slotsOverlap(oldSlot, ns)
    );
    if (replacement) {
      changed = true;
      updated.push({
        ...rec,
        id: `${todayKey}__${replacement.id}`,
        slotId: replacement.id,
        subjectCode: replacement.subjectCode,
        updatedAt: new Date().toISOString(),
      });
    } else {
      // Slot was removed/cancelled for today; drop today's stale check-in for that removed slot
      changed = true;
    }
  }

  return changed ? updated : records;
}
