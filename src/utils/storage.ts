import {
  ActiveTimerState,
  LeetCodeProblem,
  ReminderSettings,
  StudySession,
  StudyTask,
} from '../types/study';

const TASKS_KEY = 'daily_study_tasks_v1';
const SESSIONS_KEY = 'daily_study_sessions_v1';
const TIMER_KEY = 'daily_study_active_timer_v1';
const THEME_KEY = 'daily_study_theme_v1';
const REMINDER_SETTINGS_KEY = 'daily_study_reminder_settings_v1';
const LEETCODE_PROBLEMS_KEY = 'daily_study_leetcode_problems_v1';
const LEETCODE_MIGRATION_KEY = 'daily_study_migrated_leetcode_v1';
const CPP_DSA_MIGRATION_KEY = 'daily_study_migrated_cpp_dsa_v1';

export const ONE_TIME_DEFAULT_COLOR = '#64748B';

export const HABIT_COLOR_PALETTE: { name: string; hex: string }[] = [
  { name: 'Teal', hex: '#0F766E' },
  { name: 'Blue', hex: '#2563EB' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Rose', hex: '#E11D48' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Green', hex: '#16A34A' },
  { name: 'Orange', hex: '#EA580C' },
  { name: 'Cyan', hex: '#0891B2' },
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Pink', hex: '#DB2777' },
  { name: 'Gold', hex: '#CA8A04' },
];

export function isRecurringTask(task: Pick<StudyTask, 'repeat'>): boolean {
  return task.repeat === 'daily' || task.repeat === 'custom';
}

export function getTaskColor(task: StudyTask, fallbackIndex: number = 0): string {
  if (task.repeat === 'once') return ONE_TIME_DEFAULT_COLOR;
  if (task.color && /^#[0-9a-fA-F]{6}$/.test(task.color)) {
    return task.color;
  }
  return HABIT_COLOR_PALETTE[fallbackIndex % HABIT_COLOR_PALETTE.length].hex;
}

export function pickNextUniqueHabitColor(
  existingTasks: StudyTask[],
  excludeTaskId?: string
): string {
  const used = new Set(
    existingTasks
      .filter((t) => isRecurringTask(t) && t.id !== excludeTaskId && t.color)
      .map((t) => t.color!.toLowerCase())
  );
  const free = HABIT_COLOR_PALETTE.find((c) => !used.has(c.hex.toLowerCase()));
  if (free) return free.hex;
  return HABIT_COLOR_PALETTE[existingTasks.length % HABIT_COLOR_PALETTE.length].hex;
}

export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getOffsetDateKey(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return getDateKey(d);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return getDateKey(date);
}

export function getDaysDifference(fromDateKey: string, toDateKey: string): number {
  const [y1, m1, d1] = fromDateKey.split('-').map(Number);
  const [y2, m2, d2] = toDateKey.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

export function formatReadableDate(dateKey: string): string {
  const today = getDateKey();
  const yesterday = getOffsetDateKey(-1);
  const tomorrow = getOffsetDateKey(1);
  if (dateKey === today) return 'Today';
  if (dateKey === yesterday) return 'Yesterday';
  if (dateKey === tomorrow) return 'Tomorrow';
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDueFromLabel(missedDateKey: string, todayKey: string = getDateKey()): string {
  const diff = getDaysDifference(missedDateKey, todayKey);
  if (diff === 1) return 'Due from Yesterday';
  if (diff > 1) return `Due from ${diff} days ago · ${formatMonthDay(missedDateKey)}`;
  return `Due ${formatMonthDay(missedDateKey)}`;
}

export function formatShortDay(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', { weekday: 'short' });
}

export function formatMonthDay(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatMinutesCompact(totalMinutes: number): string {
  const rounded = Math.round(totalMinutes);
  if (rounded <= 0) return '0m';
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}

export function formatSecondsHuman(totalSeconds: number): string {
  if (totalSeconds < 60) {
    return totalSeconds === 0 ? '0m' : `${Math.round(totalSeconds)}s`;
  }
  return formatMinutesCompact(totalSeconds / 60);
}

export function getElapsedTimerSeconds(timer: ActiveTimerState | null, nowMs: number = Date.now()): number {
  if (!timer) return 0;
  if (!timer.isRunning || timer.startedAt === null) {
    return timer.accumulatedSeconds;
  }
  const delta = Math.max(0, Math.floor((nowMs - timer.startedAt) / 1000));
  return timer.accumulatedSeconds + delta;
}

export function isLeetCodeTask(task: StudyTask | null | undefined): boolean {
  if (!task) return false;
  return (
    task.id === 'task-leetcode-daily' ||
    task.category.toLowerCase().includes('leetcode') ||
    task.title.toLowerCase().includes('leetcode')
  );
}

/**
 * Adaptive spaced repetition cycle for LeetCode problems:
 * Starts at 3 days.
 * - Solved completely on your own (no AI): expands cycle (1 -> 2 -> 3 -> 7 -> 14 -> 30 -> 60 days)
 * - Needed AI / hints: shrinks cycle (60 -> 14, 30 -> 7, 14 -> 3, 7 -> 2, 3 -> 1, 2 -> 1, 1 -> 1 day)
 */
const INTERVAL_LADDER = [1, 2, 3, 7, 14, 30, 60];

export function getNextRevisionInterval(currentIntervalDays: number, solvedSolo: boolean): number {
  let idx = INTERVAL_LADDER.findIndex((d) => d >= currentIntervalDays);
  if (idx === -1) idx = INTERVAL_LADDER.length - 1;

  if (solvedSolo) {
    const nextIdx = Math.min(INTERVAL_LADDER.length - 1, idx + 1);
    return INTERVAL_LADDER[nextIdx];
  } else {
    // Shrink repetition cycle when AI or hints were needed
    if (currentIntervalDays >= 30) return 7;
    if (currentIntervalDays >= 14) return 3;
    if (currentIntervalDays >= 7) return 2;
    return 1;
  }
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function getWeekdayOfDateKey(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

export function isTaskScheduledOnDate(
  task: StudyTask,
  dateKey: string = getDateKey(),
  options?: { ignorePaused?: boolean }
): boolean {
  if (task.archived) return false;
  if (!options?.ignorePaused && task.paused) return false;
  if (task.flexible) return false;
  if (task.repeat === 'once') return true;

  // Timetable class-topic tasks are generated strictly for dates the user marked Attended
  if (task.source === 'timetable') {
    return Array.isArray(task.scheduledDates) && task.scheduledDates.includes(dateKey);
  }

  const startKey = task.startDate || task.createdAt.slice(0, 10) || dateKey;
  if (dateKey < startKey) return false;

  if (task.repeat === 'daily') return true;

  // Custom repetition schedule
  if (task.customRepeatMode === 'weekdays') {
    const days = task.daysOfWeek && task.daysOfWeek.length > 0 ? task.daysOfWeek : [1, 3, 5];
    return days.includes(getWeekdayOfDateKey(dateKey));
  }

  // Default custom mode: every N days (e.g. 2 = alternate days)
  const interval = Math.max(2, Number(task.intervalDays) || 2);
  const diff = getDaysDifference(startKey, dateKey);
  return diff >= 0 && diff % interval === 0;
}

export function getNextScheduledDate(
  task: StudyTask,
  todayKey: string = getDateKey()
): string | null {
  if (!isRecurringTask(task)) return null;
  for (let offset = 1; offset <= 31; offset += 1) {
    const candidate = addDaysToDateKey(todayKey, offset);
    if (isTaskScheduledOnDate(task, candidate, { ignorePaused: true })) {
      return candidate;
    }
  }
  return null;
}

export function formatScheduleLabel(task: StudyTask): string {
  if (task.repeat === 'once') return 'One-time';
  if (task.repeat === 'daily') return 'Every day';

  if (task.customRepeatMode === 'weekdays') {
    const days = [...(task.daysOfWeek || [])].sort((a, b) => a - b);
    if (days.length === 0 || days.length === 7) return 'Every day';
    return days.map((d) => WEEKDAY_SHORT[d]).join(', ');
  }

  const interval = Math.max(2, Number(task.intervalDays) || 2);
  return interval === 2 ? 'Alternate days' : `Every ${interval} days`;
}

export function getMissedDatesForTask(
  task: StudyTask,
  todayKey: string = getDateKey(),
  maxLookbackDays: number = 14
): string[] {
  if (
    !isRecurringTask(task) ||
    task.archived ||
    task.paused ||
    task.flexible ||
    task.carryOverMissed === false
  ) {
    return [];
  }

  const completedSet = new Set(task.completedDates || []);
  const skippedSet = new Set(task.skippedDates || []);

  // For timetable tasks, carry over every attended class date (< today) not yet completed or skipped
  if (task.source === 'timetable') {
    return (task.scheduledDates || [])
      .filter((d) => d < todayKey && !completedSet.has(d) && !skippedSet.has(d))
      .sort((a, b) => b.localeCompare(a));
  }

  const startKey = task.startDate || task.createdAt.slice(0, 10) || todayKey;
  if (startKey >= todayKey) return [];

  const missed: string[] = [];

  for (let offset = 1; offset <= maxLookbackDays; offset += 1) {
    const checkKey = getOffsetDateKey(-offset);
    if (checkKey < startKey) break;
    if (!isTaskScheduledOnDate(task, checkKey, { ignorePaused: true })) continue;
    if (!completedSet.has(checkKey) && !skippedSet.has(checkKey)) {
      missed.push(checkKey);
    }
  }

  return missed;
}

export interface SessionAllocation {
  forDate: string;
  seconds: number;
  isOverflow: boolean;
  completesDate: boolean;
}

/**
 * Waterfall allocator for logged/live study time:
 * 1. Fills primaryForDateKey up to task.targetMinutes (unless already complete).
 * 2. Spills any extra time beyond target into remaining missed due days (newest-first)
 *    up to each due day's target.
 * 3. If no due days remain (or all due days are now completely filled), allocates all remaining extra
 *    time to studyDateKey (Today's work).
 */
export function allocateSessionSeconds(
  task: StudyTask,
  durationSeconds: number,
  studyDateKey: string,
  primaryForDateKey: string,
  existingSessions: StudySession[]
): SessionAllocation[] {
  if (durationSeconds <= 0) return [];

  const targetSeconds = Math.max(60, task.targetMinutes * 60);
  const completedSet = new Set(task.completedDates || []);

  const loggedByForDate = new Map<string, number>();
  for (const s of existingSessions) {
    if (s.revisionProblemId || s.taskId !== task.id) continue;
    const key = s.forDate || s.date;
    loggedByForDate.set(key, (loggedByForDate.get(key) || 0) + s.durationSeconds);
  }

  const getLogged = (dateKey: string) => loggedByForDate.get(dateKey) || 0;

  const missedDates = isRecurringTask(task)
    ? getMissedDatesForTask(task, studyDateKey).filter((d) => d !== primaryForDateKey)
    : [];

  // Fast path: non-recurring task OR working on Today with no missed due days
  if (!isRecurringTask(task) || (missedDates.length === 0 && primaryForDateKey === studyDateKey)) {
    const already = getLogged(primaryForDateKey);
    return [
      {
        forDate: primaryForDateKey,
        seconds: durationSeconds,
        isOverflow: false,
        completesDate:
          !completedSet.has(primaryForDateKey) && already + durationSeconds >= targetSeconds,
      },
    ];
  }

  let remaining = durationSeconds;
  let primarySeconds = 0;
  let primaryCompletes = false;

  // Step 1: Fill primaryForDateKey up to its target (if not already completed/met)
  const alreadyPrimary = getLogged(primaryForDateKey);
  const neededPrimary = completedSet.has(primaryForDateKey)
    ? 0
    : Math.max(0, targetSeconds - alreadyPrimary);

  if (neededPrimary > 0 && remaining > 0) {
    const take = Math.min(remaining, neededPrimary);
    primarySeconds += take;
    remaining -= take;
    if (alreadyPrimary + primarySeconds >= targetSeconds) {
      primaryCompletes = true;
    }
  }

  // Step 2: Spill extra time into remaining due days up to each due day's target
  const dueAllocations: SessionAllocation[] = [];
  for (const dueDate of missedDates) {
    if (remaining <= 0) break;
    const alreadyDue = getLogged(dueDate);
    const neededDue = Math.max(0, targetSeconds - alreadyDue);
    if (neededDue <= 0) continue;

    const take = Math.min(remaining, neededDue);
    remaining -= take;
    dueAllocations.push({
      forDate: dueDate,
      seconds: take,
      isOverflow: true,
      completesDate: !completedSet.has(dueDate) && alreadyDue + take >= targetSeconds,
    });
  }

  // Step 3: All due days are now full — any leftover extra time goes to studyDateKey (Today)
  let overflowTodayAllocation: SessionAllocation | null = null;
  if (remaining > 0) {
    if (primaryForDateKey === studyDateKey) {
      primarySeconds += remaining;
      if (!completedSet.has(primaryForDateKey) && alreadyPrimary + primarySeconds >= targetSeconds) {
        primaryCompletes = true;
      }
    } else {
      const alreadyToday = getLogged(studyDateKey);
      overflowTodayAllocation = {
        forDate: studyDateKey,
        seconds: remaining,
        isOverflow: true,
        completesDate: !completedSet.has(studyDateKey) && alreadyToday + remaining >= targetSeconds,
      };
    }
    remaining = 0;
  }

  const result: SessionAllocation[] = [];
  if (primarySeconds > 0) {
    result.push({
      forDate: primaryForDateKey,
      seconds: primarySeconds,
      isOverflow: false,
      completesDate: primaryCompletes,
    });
  }
  result.push(...dueAllocations);
  if (overflowTodayAllocation) {
    result.push(overflowTodayAllocation);
  }

  return result;
}

export function calculateStreak(activeDates: Set<string>): { current: number; best: number } {
  if (activeDates.size === 0) return { current: 0, best: 0 };

  const today = getDateKey();
  const yesterday = getOffsetDateKey(-1);
  let current = 0;

  if (activeDates.has(today) || activeDates.has(yesterday)) {
    let offset = activeDates.has(today) ? 0 : -1;
    while (activeDates.has(getOffsetDateKey(offset))) {
      current += 1;
      offset -= 1;
    }
  }

  const sorted = Array.from(activeDates).sort();
  let best = 0;
  let run = 0;
  let prevTime: number | null = null;

  for (const key of sorted) {
    const [y, m, d] = key.split('-').map(Number);
    const curTime = Date.UTC(y, m - 1, d);
    if (prevTime !== null && curTime - prevTime === 86400000) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > best) best = run;
    prevTime = curTime;
  }

  return { current, best };
}

export function calculateTaskStreak(task: StudyTask, activeDates: Set<string>): number {
  if (activeDates.size === 0) return 0;
  if (task.repeat === 'daily') return calculateStreak(activeDates).current;
  if (task.repeat !== 'custom') return 0;

  const today = getDateKey();
  const startKey = task.startDate || task.createdAt.slice(0, 10) || today;
  let streak = 0;

  // Walk backward through scheduled days only (off-days don't break custom streaks)
  for (let offset = 0; offset <= 120; offset += 1) {
    const key = getOffsetDateKey(-offset);
    if (key < startKey) break;
    if (!isTaskScheduledOnDate(task, key, { ignorePaused: true })) continue;

    if (activeDates.has(key)) {
      streak += 1;
    } else if (offset === 0) {
      // Today hasn't been completed yet — allow streak from previous scheduled day
      continue;
    } else {
      break;
    }
  }

  return streak;
}

export function getDefaultTasks(): StudyTask[] {
  const today = getDateKey();
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'task-nxtwave-daily',
      title: 'NxtWave Daily Learning',
      category: 'NxtWave',
      repeat: 'daily',
      color: '#0F766E',
      targetMinutes: 60,
      startDate: today,
      carryOverMissed: true,
      completedDates: [],
      skippedDates: [],
      createdAt: nowIso,
    },
    {
      id: 'task-leetcode-daily',
      title: 'Daily LeetCode Problem',
      category: 'LeetCode',
      repeat: 'daily',
      color: '#2563EB',
      targetMinutes: 45,
      startDate: today,
      carryOverMissed: true,
      completedDates: [],
      skippedDates: [],
      createdAt: nowIso,
    },
    {
      id: 'task-cpp-daily',
      title: 'C++ Daily Topic',
      category: 'C++',
      repeat: 'daily',
      color: '#7C3AED',
      targetMinutes: 45,
      startDate: today,
      carryOverMissed: true,
      completedDates: [],
      skippedDates: [],
      createdAt: nowIso,
    },
    {
      id: 'task-dsa-daily',
      title: 'DSA Daily Topic',
      category: 'DSA',
      repeat: 'daily',
      color: '#D97706',
      targetMinutes: 45,
      startDate: today,
      carryOverMissed: true,
      completedDates: [],
      skippedDates: [],
      createdAt: nowIso,
    },
  ];
}

function normalizeTask(raw: Partial<StudyTask>, fallbackColorIndex: number = 0): StudyTask {
  const today = getDateKey();
  const created = raw.createdAt || new Date().toISOString();
  const repeat: StudyTask['repeat'] =
    raw.repeat === 'once' ? 'once' : raw.repeat === 'custom' ? 'custom' : 'daily';

  let color = ONE_TIME_DEFAULT_COLOR;
  if (repeat !== 'once') {
    if (raw.color && /^#[0-9a-fA-F]{6}$/.test(raw.color)) {
      color = raw.color;
    } else if (raw.id === 'task-nxtwave-daily') {
      color = '#0F766E';
    } else if (raw.id === 'task-leetcode-daily') {
      color = '#2563EB';
    } else if (raw.id === 'task-cpp-daily') {
      color = '#7C3AED';
    } else if (raw.id === 'task-dsa-daily') {
      color = '#D97706';
    } else {
      color = HABIT_COLOR_PALETTE[fallbackColorIndex % HABIT_COLOR_PALETTE.length].hex;
    }
  }

  const customRepeatMode =
    repeat === 'custom'
      ? raw.customRepeatMode === 'weekdays'
        ? 'weekdays'
        : 'interval'
      : undefined;

  return {
    id: raw.id || generateId(),
    title: raw.title || 'Untitled Task',
    category: raw.category || 'General',
    repeat,
    customRepeatMode,
    intervalDays:
      repeat === 'custom' && customRepeatMode === 'interval'
        ? Math.max(2, Number(raw.intervalDays) || 2)
        : undefined,
    daysOfWeek:
      repeat === 'custom' && customRepeatMode === 'weekdays'
        ? Array.isArray(raw.daysOfWeek) && raw.daysOfWeek.length > 0
          ? raw.daysOfWeek
          : [1, 3, 5]
        : undefined,
    paused: Boolean(raw.paused),
    pausedSince: raw.paused ? raw.pausedSince : undefined,
    color,
    targetMinutes: Math.max(5, Number(raw.targetMinutes) || 45),
    startDate: raw.startDate || created.slice(0, 10) || today,
    carryOverMissed: raw.carryOverMissed !== undefined ? raw.carryOverMissed : true,
    completedDates: Array.isArray(raw.completedDates) ? raw.completedDates : [],
    skippedDates: Array.isArray(raw.skippedDates) ? raw.skippedDates : [],
    createdAt: created,
    archived: raw.archived,
    source:
      raw.source === 'timetable'
        ? 'timetable'
        : raw.source === 'project'
        ? 'project'
        : 'manual',
    courseCode: typeof raw.courseCode === 'string' ? raw.courseCode : undefined,
    projectId: typeof raw.projectId === 'string' ? raw.projectId : undefined,
    flexible: Boolean(raw.flexible),
    classTopics:
      raw.classTopics && typeof raw.classTopics === 'object' ? raw.classTopics : undefined,
    scheduledDates: Array.isArray(raw.scheduledDates) ? raw.scheduledDates : undefined,
    dateModes:
      raw.dateModes && typeof raw.dateModes === 'object' ? raw.dateModes : undefined,
  };
}

export function loadTasks(): StudyTask[] {
  try {
    const raw = localStorage.getItem(TASKS_KEY);
    if (!raw) {
      const defaults = getDefaultTasks();
      localStorage.setItem(TASKS_KEY, JSON.stringify(defaults));
      localStorage.setItem(LEETCODE_MIGRATION_KEY, '1');
      localStorage.setItem(CPP_DSA_MIGRATION_KEY, '1');
      return defaults;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return getDefaultTasks();

    const normalized = parsed.map((item, idx) => normalizeTask(item, idx));
    let didMutate = parsed.some(
      (item: Partial<StudyTask>) => item.repeat !== 'once' && !item.color
    );

    if (!localStorage.getItem(LEETCODE_MIGRATION_KEY)) {
      const hasLeetCode = normalized.some(
        (t) =>
          t.id === 'task-leetcode-daily' ||
          t.title.toLowerCase().includes('leetcode')
      );
      if (!hasLeetCode) {
        normalized.push({
          id: 'task-leetcode-daily',
          title: 'Daily LeetCode Problem',
          category: 'LeetCode',
          repeat: 'daily',
          color: '#2563EB',
          targetMinutes: 45,
          startDate: getDateKey(),
          carryOverMissed: true,
          completedDates: [],
          skippedDates: [],
          createdAt: new Date().toISOString(),
        });
        didMutate = true;
      }
      localStorage.setItem(LEETCODE_MIGRATION_KEY, '1');
    }

    if (!localStorage.getItem(CPP_DSA_MIGRATION_KEY)) {
      const today = getDateKey();
      const nowIso = new Date().toISOString();

      const hasCpp = normalized.some(
        (t) =>
          t.id === 'task-cpp-daily' ||
          t.title.toLowerCase().includes('c++') ||
          t.category.toLowerCase() === 'c++'
      );
      if (!hasCpp) {
        normalized.push({
          id: 'task-cpp-daily',
          title: 'C++ Daily Topic',
          category: 'C++',
          repeat: 'daily',
          color: '#7C3AED',
          targetMinutes: 45,
          startDate: today,
          carryOverMissed: true,
          completedDates: [],
          skippedDates: [],
          createdAt: nowIso,
        });
        didMutate = true;
      }

      const hasDsa = normalized.some(
        (t) =>
          t.id === 'task-dsa-daily' ||
          /\bdsa\b/i.test(t.title) ||
          t.category.toLowerCase() === 'dsa'
      );
      if (!hasDsa) {
        normalized.push({
          id: 'task-dsa-daily',
          title: 'DSA Daily Topic',
          category: 'DSA',
          repeat: 'daily',
          color: '#D97706',
          targetMinutes: 45,
          startDate: today,
          carryOverMissed: true,
          completedDates: [],
          skippedDates: [],
          createdAt: nowIso,
        });
        didMutate = true;
      }

      localStorage.setItem(CPP_DSA_MIGRATION_KEY, '1');
    }

    if (didMutate) {
      localStorage.setItem(TASKS_KEY, JSON.stringify(normalized));
    }

    return normalized;
  } catch {
    return getDefaultTasks();
  }
}

export function saveTasks(tasks: StudyTask[]): void {
  localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
}

export function loadSessions(): StudySession[] {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSessions(sessions: StudySession[]): void {
  localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
}

export function loadLeetCodeProblems(): LeetCodeProblem[] {
  try {
    const raw = localStorage.getItem(LEETCODE_PROBLEMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLeetCodeProblems(problems: LeetCodeProblem[]): void {
  localStorage.setItem(LEETCODE_PROBLEMS_KEY, JSON.stringify(problems));
}

export function loadActiveTimer(): ActiveTimerState | null {
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ActiveTimerState>;
    if (!parsed.taskId) return null;
    return {
      taskId: parsed.taskId,
      forDate: parsed.forDate || getDateKey(),
      revisionProblemId: parsed.revisionProblemId,
      projectChecklistItemId: parsed.projectChecklistItemId,
      mode: parsed.mode === 'target' ? 'target' : 'stopwatch',
      isRunning: Boolean(parsed.isRunning),
      accumulatedSeconds: Number(parsed.accumulatedSeconds) || 0,
      startedAt: parsed.startedAt ?? null,
    };
  } catch {
    return null;
  }
}

export function saveActiveTimer(timer: ActiveTimerState | null): void {
  if (!timer) {
    localStorage.removeItem(TIMER_KEY);
  } else {
    localStorage.setItem(TIMER_KEY, JSON.stringify(timer));
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function getDefaultReminderSettings(): ReminderSettings {
  return {
    soundEnabled: true,
    notificationsEnabled: false,
    dailyReminderEnabled: false,
    dailyReminderTime: '20:00',
  };
}

export function loadReminderSettings(): ReminderSettings {
  try {
    const raw = localStorage.getItem(REMINDER_SETTINGS_KEY);
    if (!raw) return getDefaultReminderSettings();
    const parsed = JSON.parse(raw) as Partial<ReminderSettings>;
    return {
      soundEnabled: parsed.soundEnabled !== undefined ? Boolean(parsed.soundEnabled) : true,
      notificationsEnabled: Boolean(parsed.notificationsEnabled),
      dailyReminderEnabled: Boolean(parsed.dailyReminderEnabled),
      dailyReminderTime:
        typeof parsed.dailyReminderTime === 'string' && /^\d{2}:\d{2}$/.test(parsed.dailyReminderTime)
          ? parsed.dailyReminderTime
          : '20:00',
      lastDailyReminderDate: parsed.lastDailyReminderDate,
    };
  } catch {
    return getDefaultReminderSettings();
  }
}

export function saveReminderSettings(settings: ReminderSettings): void {
  try {
    localStorage.setItem(REMINDER_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

