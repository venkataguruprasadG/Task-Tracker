export type RepeatType = 'daily' | 'custom' | 'once';

export type CustomRepeatMode = 'interval' | 'weekdays';

export type TimerMode = 'stopwatch' | 'target';

export type ViewTab =
  | 'today'
  | 'calendar'
  | 'projects'
  | 'timetable'
  | 'revisions'
  | 'analytics'
  | 'history';

export type LeetCodeDifficulty = 'Easy' | 'Medium' | 'Hard';

export interface StudyTask {
  id: string;
  title: string;
  category: string;
  repeat: RepeatType;
  customRepeatMode?: CustomRepeatMode; // 'interval' (e.g. alternate/every N days) or 'weekdays'
  intervalDays?: number; // Default 2 (alternate days) when customRepeatMode === 'interval'
  daysOfWeek?: number[]; // 0=Sun..6=Sat when customRepeatMode === 'weekdays'
  paused?: boolean; // True when taking a break from this habit
  pausedSince?: string; // YYYY-MM-DD when break started
  color?: string; // Unique hex color for repeating habits; one-time tasks use default neutral color
  targetMinutes: number; // e.g., 30, 45, 60 (flexible — sessions can extend beyond this)
  startDate: string; // YYYY-MM-DD when habit tracking begins
  carryOverMissed: boolean; // If true, missed scheduled days appear as "Due from Yesterday"
  completedDates: string[]; // YYYY-MM-DD dates when marked complete
  skippedDates: string[]; // YYYY-MM-DD dates explicitly skipped/dismissed
  createdAt: string;
  archived?: boolean;
  source?: 'manual' | 'timetable' | 'project'; // 'timetable' for Sem II subjects, 'project' for individual project workspaces
  courseCode?: string; // e.g. '26CS632' for timetable subjects
  projectId?: string; // Links to ProjectItem.id when source === 'project'
  flexible?: boolean; // True for flexible anytime projects (never creates missed/overdue days)
  classTopics?: Record<string, string>; // YYYY-MM-DD -> topic taught in class (or notes/topics revised) on that day
  scheduledDates?: string[]; // Explicit YYYY-MM-DD dates generated when user marks a class Attended, Missed, or Cancelled
  dateModes?: Record<string, TimetableTaskDateMode>; // YYYY-MM-DD -> 'learn' (attended), 'catchup' (missed), or 'revise' (cancelled)
}

export type TimetableTaskDateMode = 'learn' | 'revise' | 'catchup';

export type AttendanceStatus = 'attended' | 'absent' | 'cancelled';

export interface AttendanceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  slotId: string; // TimetableSlot.id or manual-<id>
  subjectCode: string; // TimetableSubject.code
  status: AttendanceStatus;
  updatedAt: string; // ISO timestamp
  cancellationRangeId?: string; // Set on derived records generated from a ClassCancellationRange
  skipAutoTask?: boolean; // True when a cancellation range opted out of auto-creating revision tasks
}

export interface SubjectTopicItem {
  id: string;
  title: string;
  completed: boolean;
}

export interface TimetableSubject {
  code: string; // e.g. '26CS632'
  name: string; // e.g. 'Distributed Systems'
  shortName: string; // Compact label for timetable grid cells
  faculty?: string;
  labAssist?: string;
  color: string; // Unique hex color per subject
  autoCreateTasks: boolean; // Automatically generate "Learn today's topic & make notes" task when attended
  defaultTargetMinutes: number; // Default 30m review target (flexible to extend)
  plannedTopics?: number; // Total planned semester topics for progress tracking
  syllabusTopics?: SubjectTopicItem[]; // Optional named syllabus topic checklist
}

export interface TimetableSlot {
  id: string;
  dayOfWeek: number; // 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
  startSlot: number; // 2..10 matching college slot numbers
  endSlot: number; // >= startSlot (e.g. 4..5 for 2-slot lab)
  subjectCode: string; // Links to TimetableSubject.code or 'MENTORING'
  label?: string; // Optional override for non-subject entries (e.g. Mentoring)
  room?: string;
  isLab?: boolean;
}

export interface TimetableOverride {
  id: string;
  title: string; // e.g. "Saturday follows Tuesday's timetable" or "Moved DBMS Slot 2 → Slot 8"
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
  mode: 'replace_days' | 'patch_slots';
  overrideKind?: 'day_schedule' | 'move_slot' | 'swap_slots' | 'patch_slots' | 'replace_days';
  sourceDayOfWeek?: number; // 1..6 when copying another weekday's timetable; -1 for Holiday / No classes
  slots: TimetableSlot[];
  cancelledBaseSlotIds?: string[]; // Optional base slot IDs cancelled/vacated during this temporary range
  affectedWeekdays?: number[]; // Weekdays replaced when mode === 'replace_days'
  createdAt: string;
}

export interface ClassCancellationRange {
  id: string;
  subjectCode: string; // Specific TimetableSubject.code or 'ALL' for all classes (holiday/break)
  slotId?: string; // Optional specific weekly slot ID; omit to cancel all slots of that subject
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
  reason?: string; // e.g. "Faculty on leave", "Conference week"
  autoCreateRevisionTask: boolean; // Auto-generate "Revise previous topics" task on each cancelled class day
  createdAt: string;
}

export interface TimetableConfig {
  semesterLabel: string;
  advisor: string;
  semesterStartDate?: string; // YYYY-MM-DD when semester classes begin (e.g. Nov 30)
  subjects: TimetableSubject[];
  slots: TimetableSlot[];
  overrides?: TimetableOverride[];
  cancellationRanges?: ClassCancellationRange[];
}

export interface ParsedTimetableSubject {
  code: string;
  name: string;
  shortName?: string;
  faculty?: string;
}

export interface ParsedTimetableSlot {
  dayOfWeek: number; // 1=Mon..6=Sat
  startSlot: number; // 2..10
  endSlot: number; // 2..10
  subjectCode: string;
  label?: string;
  room?: string;
  isLab?: boolean;
}

export interface ParsedRemovedSlot {
  dayOfWeek: number;
  startSlot: number;
  endSlot: number;
  subjectCode?: string;
}

export interface ParsedTimetableResponse {
  summary: string;
  detectedScope: 'permanent' | 'temporary';
  suggestedStartDate?: string;
  suggestedEndDate?: string;
  isPartialUpdate: boolean;
  affectedWeekdays: number[];
  subjects: ParsedTimetableSubject[];
  slots: ParsedTimetableSlot[];
  removedSlots: ParsedRemovedSlot[];
}

export interface StudySession {
  id: string;
  taskId: string;
  taskTitle: string;
  category: string;
  date: string; // YYYY-MM-DD when the study actually happened (for honest daily analytics)
  forDate?: string; // YYYY-MM-DD obligation date if catching up a missed day (defaults to date)
  revisionProblemId?: string; // Set if session was a LeetCode spaced-repetition revision
  projectChecklistItemId?: string; // Set if session was focused on a specific project checklist task
  durationSeconds: number;
  note?: string;
  loggedAt: string; // ISO timestamp
}

export interface ActiveTimerState {
  taskId: string;
  forDate: string; // YYYY-MM-DD obligation date being worked on (today or a missed previous day)
  revisionProblemId?: string; // Optional LeetCode problem ID when timing a revision
  projectChecklistItemId?: string; // Optional ProjectChecklistItem.id when timing a project checklist task
  mode: TimerMode;
  isRunning: boolean;
  accumulatedSeconds: number;
  startedAt: number | null; // epoch ms when last resumed
}

export type ProjectScheduleType = 'flexible' | 'daily' | 'custom';
export type ProjectStatus = 'active' | 'paused' | 'completed';

export interface ProjectChecklistItem {
  id: string;
  title: string;
  targetMinutes: number; // Flexible target (e.g. 30m) — can extend beyond target with notification
  completed: boolean;
  completedDate?: string; // YYYY-MM-DD
  createdAt: string;
}

export interface ProjectItem {
  id: string;
  name: string; // Unique project label (e.g. "Product Storefront", "ML Recommender")
  description?: string;
  color: string; // Unique hex color per project
  scheduleType: ProjectScheduleType;
  customRepeatMode?: CustomRepeatMode; // 'interval' (e.g. once in 2 days) or 'weekdays'
  intervalDays?: number; // Default 2 when customRepeatMode === 'interval'
  daysOfWeek?: number[]; // 0=Sun..6=Sat when customRepeatMode === 'weekdays'
  carryOverMissed?: boolean; // Optional for daily/custom; always false for flexible
  defaultTargetMinutes: number; // Default focus target per session (e.g. 30, 45, 60)
  status: ProjectStatus;
  startDate: string; // YYYY-MM-DD
  checklist: ProjectChecklistItem[]; // Completely optional focusable checklist tasks
  createdAt: string;
}

export interface LeetCodeReviewRecord {
  date: string; // YYYY-MM-DD
  solvedSolo: boolean; // true = solved completely on own (no AI), false = used AI / hints
  previousIntervalDays: number;
  nextIntervalDays: number;
  note?: string;
}

export interface LeetCodeProblem {
  id: string;
  problemNumber: string; // e.g. "121", "53"
  title?: string; // Optional name e.g. "Best Time to Buy and Sell Stock"
  difficulty: LeetCodeDifficulty;
  solvedDate: string; // YYYY-MM-DD when initially solved
  intervalDays: number; // Starts at 3; expands on solo solve, shrinks if AI/hints used
  nextReviewDate: string; // YYYY-MM-DD when next revision task appears
  soloStreak: number; // Consecutive independent solves without AI
  reviewHistory: LeetCodeReviewRecord[];
  note?: string;
  createdAt: string;
}

export interface ReminderSettings {
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  dailyReminderEnabled: boolean;
  dailyReminderTime: string; // HH:MM 24h format e.g. "20:00"
  lastDailyReminderDate?: string; // YYYY-MM-DD so daily reminder fires once per day
}

export type DeadlineType = 'exam' | 'assignment' | 'lab' | 'quiz' | 'other';

export interface DeadlineItem {
  id: string;
  title: string;
  type: DeadlineType;
  dueDate: string; // YYYY-MM-DD
  subjectCode?: string; // Optional link to TimetableSubject.code
  projectId?: string; // Optional link to ProjectItem.id
  notes?: string; // Optional syllabus, room, or submission details
  completed: boolean;
  completedDate?: string; // YYYY-MM-DD
  createdAt: string;
}


