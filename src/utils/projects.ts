import { ProjectChecklistItem, ProjectItem, StudyTask } from '../types/study';
import {
  addDaysToDateKey,
  getDateKey,
  getDaysDifference,
  getWeekdayOfDateKey,
  HABIT_COLOR_PALETTE,
} from './storage';

const PROJECTS_KEY = 'daily_study_projects_v1';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const PROJECT_COLOR_SWATCHES: { name: string; hex: string }[] = [
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Teal', hex: '#0F766E' },
  { name: 'Blue', hex: '#2563EB' },
  { name: 'Orange', hex: '#EA580C' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Emerald', hex: '#059669' },
  { name: 'Rose', hex: '#E11D48' },
  { name: 'Cyan', hex: '#0891B2' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Pink', hex: '#DB2777' },
  { name: 'Green', hex: '#16A34A' },
  { name: 'Gold', hex: '#CA8A04' },
];

export function getProjectTaskId(projectId: string): string {
  return `project-task-${projectId}`;
}

export function isProjectTaskId(taskId: string): boolean {
  return taskId.startsWith('project-task-');
}

export function isProjectSession(
  session: { taskId: string; projectChecklistItemId?: string },
  projectTaskIdSet?: Set<string>
): boolean {
  if (session.projectChecklistItemId) return true;
  if (isProjectTaskId(session.taskId)) return true;
  if (projectTaskIdSet && projectTaskIdSet.has(session.taskId)) return true;
  return false;
}

export function pickNextProjectColor(
  existingProjects: ProjectItem[],
  excludeProjectId?: string
): string {
  const used = new Set(
    existingProjects
      .filter((p) => p.id !== excludeProjectId && p.color)
      .map((p) => p.color.toLowerCase())
  );
  const free = PROJECT_COLOR_SWATCHES.find((c) => !used.has(c.hex.toLowerCase()));
  if (free) return free.hex;
  return HABIT_COLOR_PALETTE[existingProjects.length % HABIT_COLOR_PALETTE.length].hex;
}

function normalizeChecklistItem(raw: Partial<ProjectChecklistItem>, fallbackTarget: number): ProjectChecklistItem {
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `chk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : 'Untitled step',
    targetMinutes: Math.max(5, Math.min(720, Number(raw.targetMinutes) || fallbackTarget || 30)),
    completed: Boolean(raw.completed),
    completedDate: typeof raw.completedDate === 'string' ? raw.completedDate : undefined,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

function normalizeProject(raw: Partial<ProjectItem>, idx: number): ProjectItem {
  const todayKey = getDateKey();
  const scheduleType: ProjectItem['scheduleType'] =
    raw.scheduleType === 'daily' || raw.scheduleType === 'custom' ? raw.scheduleType : 'flexible';
  const customRepeatMode =
    scheduleType === 'custom'
      ? raw.customRepeatMode === 'weekdays'
        ? 'weekdays'
        : 'interval'
      : undefined;
  const defaultTarget = Math.max(5, Math.min(720, Number(raw.defaultTargetMinutes) || 45));
  const color =
    raw.color && /^#[0-9a-fA-F]{6}$/.test(raw.color)
      ? raw.color
      : PROJECT_COLOR_SWATCHES[idx % PROJECT_COLOR_SWATCHES.length].hex;
  const status: ProjectItem['status'] =
    raw.status === 'paused' || raw.status === 'completed' ? raw.status : 'active';

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `proj-${Date.now()}-${idx}`,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Untitled Project',
    description: typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim() : undefined,
    color,
    scheduleType,
    customRepeatMode,
    intervalDays:
      scheduleType === 'custom' && customRepeatMode === 'interval'
        ? Math.max(2, Math.min(30, Number(raw.intervalDays) || 2))
        : undefined,
    daysOfWeek:
      scheduleType === 'custom' && customRepeatMode === 'weekdays'
        ? Array.isArray(raw.daysOfWeek) && raw.daysOfWeek.length > 0
          ? raw.daysOfWeek
          : [1, 3, 5]
        : undefined,
    carryOverMissed: scheduleType === 'flexible' ? false : Boolean(raw.carryOverMissed),
    defaultTargetMinutes: defaultTarget,
    status,
    startDate:
      typeof raw.startDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.startDate)
        ? raw.startDate
        : todayKey,
    checklist: Array.isArray(raw.checklist)
      ? raw.checklist.map((item) => normalizeChecklistItem(item, defaultTarget))
      : [],
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : new Date().toISOString(),
  };
}

export function loadProjects(): ProjectItem[] {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item, idx) => normalizeProject(item, idx));
  } catch {
    return [];
  }
}

export function saveProjects(projects: ProjectItem[]): void {
  try {
    localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
  } catch {
    // ignore storage quota errors
  }
}

export function isProjectScheduledOnDate(project: ProjectItem, dateKey: string): boolean {
  if (project.status !== 'active') return false;
  if (project.scheduleType === 'flexible') return false;
  if (dateKey < project.startDate) return false;

  if (project.scheduleType === 'daily') return true;

  if (project.customRepeatMode === 'weekdays') {
    const days =
      project.daysOfWeek && project.daysOfWeek.length > 0 ? project.daysOfWeek : [1, 3, 5];
    return days.includes(getWeekdayOfDateKey(dateKey));
  }

  const interval = Math.max(2, Number(project.intervalDays) || 2);
  const diff = getDaysDifference(project.startDate, dateKey);
  return diff >= 0 && diff % interval === 0;
}

export function getNextProjectScheduledDate(
  project: ProjectItem,
  fromDateKey: string = getDateKey()
): string | null {
  if (project.status !== 'active' || project.scheduleType === 'flexible') return null;
  for (let offset = 1; offset <= 31; offset += 1) {
    const candidate = addDaysToDateKey(fromDateKey, offset);
    if (isProjectScheduledOnDate(project, candidate)) return candidate;
  }
  return null;
}

export function formatProjectScheduleLabel(project: ProjectItem): string {
  if (project.scheduleType === 'flexible') return 'Flexible (Anytime)';
  if (project.scheduleType === 'daily') return 'Every day';

  if (project.customRepeatMode === 'weekdays') {
    const days = [...(project.daysOfWeek || [])].sort((a, b) => a - b);
    if (days.length === 0 || days.length === 7) return 'Every day';
    return days.map((d) => WEEKDAY_SHORT[d]).join(', ');
  }

  const interval = Math.max(2, Number(project.intervalDays) || 2);
  return interval === 2 ? 'Once in 2 days' : `Every ${interval} days`;
}

/**
 * Synchronizes every ProjectItem into a paired StudyTask (source: 'project')
 * so Focus Timer, Mini Timer, Manual Log, Analytics, Calendar, and History
 * work identically under each project's own unique label and color.
 */
export function syncProjectTasks(existingTasks: StudyTask[], projects: ProjectItem[]): StudyTask[] {
  const existingById = new Map<string, StudyTask>();
  for (const t of existingTasks) {
    existingById.set(t.id, t);
  }

  const activeProjectTaskIds = new Set<string>();
  const syncedProjectTasks: StudyTask[] = [];
  const todayKey = getDateKey();

  for (const project of projects) {
    const taskId = getProjectTaskId(project.id);
    activeProjectTaskIds.add(taskId);
    const existing = existingById.get(taskId);

    const repeat: StudyTask['repeat'] = project.scheduleType === 'daily' ? 'daily' : 'custom';
    const isFlexible = project.scheduleType === 'flexible';

    syncedProjectTasks.push({
      id: taskId,
      title: project.name,
      category: project.name,
      repeat,
      customRepeatMode: project.scheduleType === 'custom' ? project.customRepeatMode : undefined,
      intervalDays:
        project.scheduleType === 'custom' && project.customRepeatMode === 'interval'
          ? project.intervalDays || 2
          : undefined,
      daysOfWeek:
        project.scheduleType === 'custom' && project.customRepeatMode === 'weekdays'
          ? project.daysOfWeek || [1, 3, 5]
          : undefined,
      paused: project.status === 'paused',
      pausedSince:
        project.status === 'paused' ? existing?.pausedSince || todayKey : undefined,
      color: project.color,
      targetMinutes: Math.max(5, project.defaultTargetMinutes || 45),
      startDate: project.startDate || todayKey,
      carryOverMissed: isFlexible ? false : Boolean(project.carryOverMissed),
      completedDates: existing?.completedDates || [],
      skippedDates: existing?.skippedDates || [],
      createdAt: existing?.createdAt || project.createdAt,
      archived: project.status === 'completed',
      source: 'project',
      projectId: project.id,
      flexible: isFlexible,
    });
  }

  // Keep all non-project tasks intact; archive removed project tasks so session history & analytics remain intact
  const remaining = existingTasks
    .filter((t) => !activeProjectTaskIds.has(t.id))
    .map((t) => (t.source === 'project' ? { ...t, archived: true } : t));

  return [...remaining, ...syncedProjectTasks];
}
