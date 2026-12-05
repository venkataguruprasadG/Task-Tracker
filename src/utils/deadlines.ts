import { DeadlineItem, DeadlineType } from '../types/study';
import { getDateKey, getDaysDifference } from './storage';

const DEADLINES_KEY = 'daily_study_deadlines_v1';

export const DEADLINE_TYPE_META: Record<
  DeadlineType,
  { label: string; shortLabel: string; color: string; textClass: string }
> = {
  exam: {
    label: 'Exam',
    shortLabel: 'Exam',
    color: '#E11D48',
    textClass: 'text-rose-700 dark:text-rose-400',
  },
  assignment: {
    label: 'Assignment',
    shortLabel: 'Assign',
    color: '#4F46E5',
    textClass: 'text-indigo-700 dark:text-indigo-400',
  },
  lab: {
    label: 'Lab Record',
    shortLabel: 'Lab',
    color: '#0F766E',
    textClass: 'text-teal-700 dark:text-teal-400',
  },
  quiz: {
    label: 'Quiz / Test',
    shortLabel: 'Quiz',
    color: '#D97706',
    textClass: 'text-amber-700 dark:text-amber-400',
  },
  other: {
    label: 'Deadline',
    shortLabel: 'Due',
    color: '#64748B',
    textClass: 'text-slate-600 dark:text-slate-400',
  },
};

function normalizeDeadline(raw: Partial<DeadlineItem>, idx: number): DeadlineItem {
  const todayKey = getDateKey();
  const validTypes: DeadlineType[] = ['exam', 'assignment', 'lab', 'quiz', 'other'];
  const type: DeadlineType = validTypes.includes(raw.type as DeadlineType)
    ? (raw.type as DeadlineType)
    : 'assignment';
  const dueDate =
    typeof raw.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.dueDate)
      ? raw.dueDate
      : todayKey;

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `dl-${Date.now()}-${idx}`,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Untitled deadline',
    type,
    dueDate,
    subjectCode: typeof raw.subjectCode === 'string' && raw.subjectCode.trim() ? raw.subjectCode.trim() : undefined,
    projectId: typeof raw.projectId === 'string' && raw.projectId.trim() ? raw.projectId.trim() : undefined,
    notes: typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim() : undefined,
    completed: Boolean(raw.completed),
    completedDate: typeof raw.completedDate === 'string' ? raw.completedDate : undefined,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

export function loadDeadlines(): DeadlineItem[] {
  try {
    const raw = localStorage.getItem(DEADLINES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item, idx) => normalizeDeadline(item, idx));
  } catch {
    return [];
  }
}

export function saveDeadlines(deadlines: DeadlineItem[]): void {
  try {
    localStorage.setItem(DEADLINES_KEY, JSON.stringify(deadlines));
  } catch {
    // ignore storage quota errors
  }
}

export function getDeadlineCountdown(
  dueDate: string,
  todayKey: string = getDateKey()
): {
  daysUntil: number;
  label: string;
  urgency: 'overdue' | 'today' | 'soon' | 'upcoming';
} {
  // getDaysDifference(from, to) = to - from
  const daysUntil = getDaysDifference(todayKey, dueDate);
  if (daysUntil < 0) {
    const overdue = Math.abs(daysUntil);
    return {
      daysUntil,
      label: overdue === 1 ? '1d overdue' : `${overdue}d overdue`,
      urgency: 'overdue',
    };
  }
  if (daysUntil === 0) {
    return { daysUntil: 0, label: 'Due today', urgency: 'today' };
  }
  if (daysUntil === 1) {
    return { daysUntil: 1, label: 'Tomorrow', urgency: 'soon' };
  }
  if (daysUntil <= 3) {
    return { daysUntil, label: `In ${daysUntil} days`, urgency: 'soon' };
  }
  return { daysUntil, label: `In ${daysUntil} days`, urgency: 'upcoming' };
}
