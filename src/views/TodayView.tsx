import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Coffee,
  Edit2,
  Flag,
  Flame,
  FolderKanban,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  ActiveTimerState,
  AttendanceRecord,
  AttendanceStatus,
  ClassCancellationRange,
  DeadlineItem,
  LeetCodeProblem,
  ProjectChecklistItem,
  ProjectItem,
  StudySession,
  StudyTask,
  TimerMode,
  TimetableConfig,
  TimetableOverride,
  TimetableSlot,
} from '../types/study';
import {
  allocateSessionSeconds,
  calculateStreak,
  calculateTaskStreak,
  formatDueFromLabel,
  formatMinutesCompact,
  formatMonthDay,
  formatReadableDate,
  formatScheduleLabel,
  formatSecondsHuman,
  getDateKey,
  getDaysDifference,
  getMissedDatesForTask,
  getNextRevisionInterval,
  getNextScheduledDate,
  getOffsetDateKey,
  getTaskColor,
  getWeekdayOfDateKey,
  isLeetCodeTask,
  isRecurringTask,
  isTaskScheduledOnDate,
} from '../utils/storage';
import { FocusTimerCard } from '../components/FocusTimerCard';
import {
  DailyProgressTaskItem,
  DailyProgressWidget,
} from '../components/DailyProgressWidget';
import { CancellationRangeModal } from '../components/CancellationRangeModal';
import { ScheduleOverrideModalTab } from '../components/TemporaryOverrideModal';
import {
  calculateOverallAttendance,
  calculateSemesterScheduledStats,
  calculateSubjectAttendance,
  clampEndSlotForSpan,
  createMoveOrSwapSlotOverride,
  formatClassSlotsSummary,
  formatSlotTimeRange,
  getActiveCancellationRangesForDate,
  getDayTimetableSlots,
  getDefaultSemesterStartDate,
  getEffectiveSlotsForDate,
  getEffectiveSlotsForSubjectOnDay,
  getMatchingCancellationRange,
  getSlotBlockEndCap,
  TIMETABLE_PERIODS,
} from '../utils/timetable';
import {
  formatProjectScheduleLabel,
  getNextProjectScheduledDate,
  getProjectTaskId,
  isProjectScheduledOnDate,
  isProjectSession,
  isProjectTaskId,
} from '../utils/projects';
import { DEADLINE_TYPE_META, getDeadlineCountdown } from '../utils/deadlines';

interface TodayViewProps {
  tasks: StudyTask[];
  projects: ProjectItem[];
  deadlines: DeadlineItem[];
  sessions: StudySession[];
  leetcodeProblems: LeetCodeProblem[];
  timetable: TimetableConfig;
  attendanceRecords: AttendanceRecord[];
  selectedTaskId: string;
  selectedForDate: string;
  activeRevisionProblem: LeetCodeProblem | null;
  activeProjectChecklistItem: { project: ProjectItem; item: ProjectChecklistItem } | null;
  onSelectTask: (taskId: string, forDate?: string) => void;
  onSelectRevisionProblem: (problem: LeetCodeProblem) => void;
  onClearRevisionFocus: () => void;
  onClearProjectChecklistFocus: () => void;
  timer: ActiveTimerState | null;
  elapsedSeconds: number;
  timerMode: TimerMode;
  onChangeMode: (mode: TimerMode) => void;
  onStartTimer: (
    taskId: string,
    forDate: string,
    revisionProblemId?: string,
    projectChecklistItemId?: string
  ) => void;
  onPauseTimer: () => void;
  onResumeTimer: () => void;
  onResetTimer: () => void;
  onFinishTimer: (note: string, revisionOutcome?: 'solo' | 'assisted') => void;
  onToggleCompleteDate: (taskId: string, dateKey: string) => void;
  onTogglePauseTask: (taskId: string) => void;
  onSkipMissedDates: (taskId: string, dateKeys: string[]) => void;
  onMarkClassAttendance: (
    dateKey: string,
    slotId: string,
    subjectCode: string,
    status: AttendanceStatus | null
  ) => void;
  onMarkAllDayStatus: (
    dateKey: string,
    slotsToMark: { slotId: string; subjectCode: string }[],
    status: AttendanceStatus
  ) => void;
  onSaveTimetableOverride: (override: TimetableOverride) => void;
  onDeleteTimetableOverride: (overrideId: string) => void;
  onOpenScheduleChange: (options?: {
    dateKey?: string;
    tab?: ScheduleOverrideModalTab;
    sourceSlotId?: string;
  }) => void;
  onSaveCancellationRange: (range: ClassCancellationRange) => void;
  onDeleteCancellationRange: (rangeId: string) => void;
  onUpdateClassTopic: (taskId: string, dateKey: string, topic: string) => void;
  onReviewProblem: (problemId: string, solvedSolo: boolean) => void;
  onOpenNewTask: () => void;
  onOpenEditTask: (task: StudyTask) => void;
  onDeleteTask: (taskId: string) => void;
  onOpenManualLog: (taskId: string, forDate?: string, projectChecklistItemId?: string) => void;
  onOpenTimetable: () => void;
  onOpenCalendarOnDate: (dateKey: string) => void;
  onOpenNewProject: () => void;
  onOpenProjects: () => void;
  onFocusProject: (projectId: string, checklistItemId?: string) => void;
  onOpenManualLogProject: (projectId: string, checklistItemId?: string) => void;
  onAddChecklistItem: (
    projectId: string,
    title: string,
    targetMinutes: number,
    startFocusImmediately?: boolean
  ) => void;
  onToggleChecklistItem: (projectId: string, itemId: string) => void;
  onOpenNewDeadline: (defaultDate?: string) => void;
  onOpenEditDeadline: (item: DeadlineItem) => void;
  onToggleDeadlineComplete: (deadlineId: string) => void;
  onDeleteDeadline: (deadlineId: string) => void;
  onEnterMiniMode: () => void;
  isElectron: boolean;
}

const PROJECT_TARGET_OPTIONS = [15, 20, 30, 45, 60, 90, 120];

export const TodayView: React.FC<TodayViewProps> = ({
  tasks,
  projects,
  deadlines,
  sessions,
  leetcodeProblems,
  timetable,
  attendanceRecords,
  selectedTaskId,
  selectedForDate,
  activeRevisionProblem,
  activeProjectChecklistItem,
  onSelectTask,
  onSelectRevisionProblem,
  onClearRevisionFocus,
  onClearProjectChecklistFocus,
  timer,
  elapsedSeconds,
  timerMode,
  onChangeMode,
  onStartTimer,
  onPauseTimer,
  onResumeTimer,
  onResetTimer,
  onFinishTimer,
  onToggleCompleteDate,
  onTogglePauseTask,
  onSkipMissedDates,
  onMarkClassAttendance,
  onMarkAllDayStatus,
  onSaveTimetableOverride,
  onDeleteTimetableOverride,
  onOpenScheduleChange,
  onSaveCancellationRange,
  onDeleteCancellationRange,
  onUpdateClassTopic,
  onReviewProblem,
  onOpenNewTask,
  onOpenEditTask,
  onDeleteTask,
  onOpenManualLog,
  onOpenTimetable,
  onOpenCalendarOnDate,
  onOpenNewProject,
  onOpenProjects,
  onFocusProject,
  onOpenManualLogProject,
  onAddChecklistItem,
  onToggleChecklistItem,
  onOpenNewDeadline,
  onOpenEditDeadline,
  onToggleDeadlineComplete,
  onDeleteDeadline,
  onEnterMiniMode,
  isElectron,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmSkipTaskId, setConfirmSkipTaskId] = useState<string | null>(null);
  const [showCompletedDeadlines, setShowCompletedDeadlines] = useState(false);
  const [editingTopicTaskId, setEditingTopicTaskId] = useState<string | null>(null);
  const [topicDraft, setTopicDraft] = useState<string>('');
  const [quickAddProjectId, setQuickAddProjectId] = useState<string | null>(null);
  const [quickChecklistTitle, setQuickChecklistTitle] = useState<string>('');
  const [quickChecklistTarget, setQuickChecklistTarget] = useState<number>(30);
  const [swappingSlotId, setSwappingSlotId] = useState<string | null>(null);
  const [swapSubjectCode, setSwapSubjectCode] = useState<string>('');
  const [swapStartSlot, setSwapStartSlot] = useState<number>(2);
  const [swapEndSlot, setSwapEndSlot] = useState<number>(2);
  const [swapWithOccupied, setSwapWithOccupied] = useState<boolean>(true);
  const [swapEndDate, setSwapEndDate] = useState<string>('');
  const [cancelRangeModalOpen, setCancelRangeModalOpen] = useState(false);
  const [editingCancelRange, setEditingCancelRange] = useState<ClassCancellationRange | null>(null);
  const [cancelRangeDefaultSubject, setCancelRangeDefaultSubject] = useState<string | undefined>(
    undefined
  );
  const todayKey = getDateKey();
  const [checkInDateKey, setCheckInDateKey] = useState<string>(todayKey);

  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  // Logged seconds per (taskId + obligationDate)
  const secondsByTaskAndForDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      if (s.revisionProblemId) continue;
      const targetDate = s.forDate || s.date;
      const key = `${s.taskId}__${targetDate}`;
      map.set(key, (map.get(key) || 0) + s.durationSeconds);
    }
    return map;
  }, [sessions]);

  const todaySessions = useMemo(
    () =>
      sessions
        .filter((s) => s.date === todayKey)
        .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt)),
    [sessions, todayKey]
  );

  const deadlineSubjectByCode = useMemo(
    () => new Map(timetable.subjects.map((s) => [s.code, s])),
    [timetable.subjects]
  );

  const deadlineProjectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const openDeadlines = useMemo(
    () =>
      deadlines
        .filter((d) => !d.completed)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title)),
    [deadlines]
  );

  const completedDeadlines = useMemo(
    () =>
      deadlines
        .filter((d) => d.completed)
        .sort((a, b) => (b.completedDate || b.dueDate).localeCompare(a.completedDate || a.dueDate)),
    [deadlines]
  );

  const projectTaskIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const p of projects) set.add(getProjectTaskId(p.id));
    for (const t of tasks) {
      if (t.source === 'project') set.add(t.id);
    }
    return set;
  }, [projects, tasks]);

  const {
    todayLearningSeconds,
    todayProjectSeconds,
    totalTodayLoggedSeconds,
    projectsWorkedTodayCount,
  } = useMemo(() => {
    let learningSecs = 0;
    let projectSecs = 0;
    const workedProjIds = new Set<string>();

    for (const s of todaySessions) {
      if (isProjectSession(s, projectTaskIdSet)) {
        projectSecs += s.durationSeconds;
        workedProjIds.add(s.taskId);
      } else {
        learningSecs += s.durationSeconds;
      }
    }

    if (timer && elapsedSeconds > 0) {
      const isLiveProject =
        !timer.revisionProblemId &&
        (Boolean(timer.projectChecklistItemId) ||
          isProjectTaskId(timer.taskId) ||
          projectTaskIdSet.has(timer.taskId));
      if (isLiveProject) {
        projectSecs += elapsedSeconds;
        workedProjIds.add(timer.taskId);
      } else {
        learningSecs += elapsedSeconds;
      }
    }

    return {
      todayLearningSeconds: learningSecs,
      todayProjectSeconds: projectSecs,
      totalTodayLoggedSeconds: learningSecs + projectSecs,
      projectsWorkedTodayCount: workedProjIds.size,
    };
  }, [todaySessions, projectTaskIdSet, timer, elapsedSeconds]);

  // Missed carryover items grouped by task (one row per task showing how many days are due)
  const missedCarryoverGroups = useMemo(() => {
    const groups: { task: StudyTask; missedDates: string[] }[] = [];
    for (const task of tasks) {
      const missedDates = getMissedDatesForTask(task, todayKey);
      if (missedDates.length > 0) {
        groups.push({ task, missedDates });
      }
    }
    return groups.sort((a, b) => {
      const cmp = b.missedDates[0].localeCompare(a.missedDates[0]);
      return cmp !== 0 ? cmp : b.missedDates.length - a.missedDates.length;
    });
  }, [tasks, todayKey]);

  const totalMissedCarryoverDays = useMemo(
    () => missedCarryoverGroups.reduce((sum, g) => sum + g.missedDates.length, 0),
    [missedCarryoverGroups]
  );

  const missedDaysCountByTask = useMemo(() => {
    const map = new Map<string, number>();
    for (const group of missedCarryoverGroups) {
      map.set(group.task.id, group.missedDates.length);
    }
    return map;
  }, [missedCarryoverGroups]);

  // LeetCode problems due for revision today or overdue
  const dueRevisions = useMemo(() => {
    return leetcodeProblems
      .filter((p) => p.nextReviewDate <= todayKey)
      .sort((a, b) => a.nextReviewDate.localeCompare(b.nextReviewDate));
  }, [leetcodeProblems, todayKey]);

  // Problems solved today (shown quietly under Daily LeetCode Problem)
  const solvedTodayProblems = useMemo(
    () => leetcodeProblems.filter((p) => p.solvedDate === todayKey),
    [leetcodeProblems, todayKey]
  );

  // Overall study streak
  const overallStreak = useMemo(() => {
    const activeDates = new Set<string>();
    for (const s of sessions) {
      if (s.durationSeconds >= 60) activeDates.add(s.date);
    }
    for (const t of tasks) {
      for (const d of t.completedDates) activeDates.add(d);
    }
    return calculateStreak(activeDates);
  }, [sessions, tasks]);

  const taskStreakMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tasks) {
      const dates = new Set<string>(t.completedDates);
      for (const s of sessions) {
        if (s.taskId === t.id && s.durationSeconds >= 60) {
          dates.add(s.forDate || s.date);
        }
      }
      map.set(t.id, calculateTaskStreak(t, dates));
    }
    return map;
  }, [tasks, sessions]);

  const scheduledTodayHabits = useMemo(
    () =>
      tasks.filter(
        (t) => !t.archived && isRecurringTask(t) && isTaskScheduledOnDate(t, todayKey)
      ),
    [tasks, todayKey]
  );

  const scheduledTodayClassTasks = useMemo(() => {
    return scheduledTodayHabits
      .filter((t) => t.source === 'timetable')
      .sort((a, b) => {
        const aSlots = getEffectiveSlotsForSubjectOnDay(
          a.courseCode || a.category,
          todayKey,
          timetable
        );
        const bSlots = getEffectiveSlotsForSubjectOnDay(
          b.courseCode || b.category,
          todayKey,
          timetable
        );
        const aStart = aSlots[0]?.startSlot ?? 99;
        const bStart = bSlots[0]?.startSlot ?? 99;
        return aStart - bStart;
      });
  }, [scheduledTodayHabits, todayKey, timetable]);

  const scheduledTodayPersonalHabits = useMemo(
    () =>
      scheduledTodayHabits.filter((t) => t.source !== 'timetable' && t.source !== 'project'),
    [scheduledTodayHabits]
  );

  // Show manual habits that are off today or paused, plus any explicitly paused timetable subjects
  const offOrPausedHabits = useMemo(
    () =>
      tasks.filter(
        (t) =>
          !t.archived &&
          t.source !== 'project' &&
          isRecurringTask(t) &&
          !isTaskScheduledOnDate(t, todayKey) &&
          (t.source !== 'timetable' || Boolean(t.paused))
      ),
    [tasks, todayKey]
  );

  // Active personal/side projects shown in the dedicated Projects section on Today
  const activeProjects = useMemo(() => {
    return projects
      .filter((p) => p.status === 'active')
      .sort((a, b) => {
        const aSched = isProjectScheduledOnDate(a, todayKey) ? 0 : a.scheduleType === 'flexible' ? 1 : 2;
        const bSched = isProjectScheduledOnDate(b, todayKey) ? 0 : b.scheduleType === 'flexible' ? 1 : 2;
        if (aSched !== bSched) return aSched - bSched;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [projects, todayKey]);

  const projectTodayStats = useMemo(() => {
    const todaySecsByProject = new Map<string, number>();
    const totalSecsByChecklistId = new Map<string, number>();
    const taskIdToProjectId = new Map<string, string>();

    for (const p of projects) {
      taskIdToProjectId.set(getProjectTaskId(p.id), p.id);
    }

    for (const s of sessions) {
      if (s.projectChecklistItemId) {
        totalSecsByChecklistId.set(
          s.projectChecklistItemId,
          (totalSecsByChecklistId.get(s.projectChecklistItemId) || 0) + s.durationSeconds
        );
      }
      const projId = taskIdToProjectId.get(s.taskId);
      if (projId && s.date === todayKey) {
        todaySecsByProject.set(projId, (todaySecsByProject.get(projId) || 0) + s.durationSeconds);
      }
    }

    return { todaySecsByProject, totalSecsByChecklistId };
  }, [projects, sessions, todayKey]);

  const hasAnyActiveTimetableSubjects = useMemo(
    () => timetable.subjects.some((s) => s.autoCreateTasks),
    [timetable.subjects]
  );

  // Class attendance check-in data (for Today or optional Yesterday catch-up)
  const subjectByCode = useMemo(() => {
    const map = new Map(timetable.subjects.map((s) => [s.code, s]));
    return map;
  }, [timetable.subjects]);

  const checkInEffective = useMemo(
    () => getEffectiveSlotsForDate(checkInDateKey, timetable),
    [checkInDateKey, timetable]
  );
  const checkInSlots = checkInEffective.slots;
  const checkInActiveOverrides = checkInEffective.activeOverrides;

  const checkInActiveCancelRanges = useMemo(
    () => getActiveCancellationRangesForDate(checkInDateKey, timetable),
    [checkInDateKey, timetable]
  );

  const attendanceRecordByDateAndSlot = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of attendanceRecords) {
      map.set(`${r.date}__${r.slotId}`, r);
    }
    return map;
  }, [attendanceRecords]);

  const todayTimetableSlots = useMemo(
    () => getEffectiveSlotsForDate(todayKey, timetable).slots,
    [todayKey, timetable]
  );

  const mondayPreviewSlots = useMemo(
    () => getDayTimetableSlots(1, timetable.slots),
    [timetable.slots]
  );

  const yesterdayKey = getOffsetDateKey(-1);
  const yesterdayHasClasses = useMemo(
    () => getEffectiveSlotsForDate(yesterdayKey, timetable).slots.length > 0,
    [yesterdayKey, timetable]
  );

  const attendanceByDateAndSlot = useMemo(() => {
    const map = new Map<string, AttendanceStatus>();
    for (const r of attendanceRecords) {
      map.set(`${r.date}__${r.slotId}`, r.status);
    }
    return map;
  }, [attendanceRecords]);

  const overallAttendance = useMemo(
    () => calculateOverallAttendance(attendanceRecords),
    [attendanceRecords]
  );

  const subjectAttendanceMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateSubjectAttendance>>();
    for (const s of timetable.subjects) {
      map.set(s.code, calculateSubjectAttendance(s.code, attendanceRecords));
    }
    return map;
  }, [timetable.subjects, attendanceRecords]);

  const semesterStartDate = timetable.semesterStartDate || getDefaultSemesterStartDate(todayKey);

  const semesterStats = useMemo(
    () => calculateSemesterScheduledStats(timetable, attendanceRecords, todayKey),
    [timetable, attendanceRecords, todayKey]
  );

  const pastUnmarkedDates = useMemo(
    () => semesterStats.unmarkedDates.filter((d) => d < todayKey),
    [semesterStats.unmarkedDates, todayKey]
  );

  const unmarkedTrackableCheckInSlots = useMemo(() => {
    return checkInSlots.filter(
      (slot) =>
        subjectByCode.has(slot.subjectCode) &&
        !attendanceByDateAndSlot.has(`${checkInDateKey}__${slot.id}`)
    );
  }, [checkInSlots, subjectByCode, attendanceByDateAndSlot, checkInDateKey]);

  const oneTimeTasks = useMemo(
    () => tasks.filter((t) => t.repeat === 'once' && !t.archived),
    [tasks]
  );

  const scheduledTodayLearningHabits = useMemo(
    () => scheduledTodayHabits.filter((t) => t.source !== 'project'),
    [scheduledTodayHabits]
  );

  const scheduledTodayProjectTasks = useMemo(
    () => scheduledTodayHabits.filter((t) => t.source === 'project'),
    [scheduledTodayHabits]
  );

  const learningDailyTargetMinutes = useMemo(
    () => scheduledTodayLearningHabits.reduce((sum, t) => sum + t.targetMinutes, 0),
    [scheduledTodayLearningHabits]
  );

  const projectDailyTargetMinutes = useMemo(
    () => scheduledTodayProjectTasks.reduce((sum, t) => sum + t.targetMinutes, 0),
    [scheduledTodayProjectTasks]
  );

  const dailyCompletedCount = useMemo(
    () => scheduledTodayLearningHabits.filter((t) => t.completedDates.includes(todayKey)).length,
    [scheduledTodayLearningHabits, todayKey]
  );

  // Live waterfall allocation preview for currently running/paused timer
  const liveAllocations = useMemo(() => {
    if (!timer || timer.revisionProblemId || elapsedSeconds <= 0) return [];
    const activeTask = tasks.find((t) => t.id === timer.taskId);
    if (!activeTask) return [];
    return allocateSessionSeconds(
      activeTask,
      elapsedSeconds,
      todayKey,
      timer.forDate,
      sessions
    );
  }, [timer, elapsedSeconds, tasks, todayKey, sessions]);

  const liveSecondsByTaskAndForDate = useMemo(() => {
    const map = new Map<string, number>();
    if (!timer || timer.revisionProblemId) return map;
    for (const alloc of liveAllocations) {
      const key = `${timer.taskId}__${alloc.forDate}`;
      map.set(key, (map.get(key) || 0) + alloc.seconds);
    }
    return map;
  }, [timer, liveAllocations]);

  const liveOverflowBannerText = useMemo(() => {
    const overflowAllocs = liveAllocations.filter((a) => a.isOverflow);
    if (overflowAllocs.length === 0) return null;
    const dueOverflows = overflowAllocs.filter((a) => a.forDate < todayKey);
    const todayOverflow = overflowAllocs.find((a) => a.forDate === todayKey);

    if (dueOverflows.length > 0) {
      const totalDueSecs = dueOverflows.reduce((sum, a) => sum + a.seconds, 0);
      const label =
        dueOverflows.length === 1
          ? formatDueFromLabel(dueOverflows[0].forDate, todayKey)
          : `${dueOverflows.length} missed due days`;
      return `Extra time (+${formatSecondsHuman(totalDueSecs)}) will automatically apply to ${label} when saved.`;
    }
    if (todayOverflow) {
      return `All due days filled — extra time (+${formatSecondsHuman(todayOverflow.seconds)}) will apply to Today when saved.`;
    }
    return null;
  }, [liveAllocations, todayKey]);

  const dailyProgressItems = useMemo<DailyProgressTaskItem[]>(() => {
    const activeOneTimeForToday = oneTimeTasks.filter(
      (t) => t.completedDates.length === 0 || t.completedDates.includes(todayKey)
    );
    const todaysLearningTasks = [...scheduledTodayLearningHabits, ...activeOneTimeForToday];

    return todaysLearningTasks.map((task, idx) => {
      const savedSecs = secondsByTaskAndForDate.get(`${task.id}__${todayKey}`) || 0;
      const liveSecs = liveSecondsByTaskAndForDate.get(`${task.id}__${todayKey}`) || 0;
      const isRunningThis =
        timer !== null &&
        !timer.revisionProblemId &&
        timer.taskId === task.id &&
        timer.forDate === todayKey &&
        timer.isRunning;

      return {
        id: task.id,
        title: task.title,
        category: task.category,
        color: getTaskColor(task, idx),
        targetMinutes: task.targetMinutes,
        doneSeconds: savedSecs + liveSecs,
        isCompleted: task.completedDates.includes(todayKey),
        isActive: isRunningThis,
      };
    });
  }, [
    scheduledTodayLearningHabits,
    oneTimeTasks,
    todayKey,
    secondsByTaskAndForDate,
    liveSecondsByTaskAndForDate,
    timer,
  ]);

  const selectedLoggedSeconds = useMemo(() => {
    if (activeRevisionProblem) return 0;
    if (activeProjectChecklistItem) {
      return projectTodayStats.totalSecsByChecklistId.get(activeProjectChecklistItem.item.id) || 0;
    }
    return secondsByTaskAndForDate.get(`${selectedTaskId}__${selectedForDate || todayKey}`) || 0;
  }, [
    activeRevisionProblem,
    activeProjectChecklistItem,
    projectTodayStats,
    secondsByTaskAndForDate,
    selectedTaskId,
    selectedForDate,
    todayKey,
  ]);

  const renderTaskRow = (task: StudyTask) => {
    const isDoneToday = task.completedDates.includes(todayKey);
    const savedSecs = secondsByTaskAndForDate.get(`${task.id}__${todayKey}`) || 0;
    const liveSecs = liveSecondsByTaskAndForDate.get(`${task.id}__${todayKey}`) || 0;
    const totalSecs = savedSecs + liveSecs;
    const targetSecs = task.targetMinutes * 60;
    const pct = Math.min(100, Math.round((totalSecs / targetSecs) * 100));
    const extraMins = totalSecs > targetSecs ? Math.floor((totalSecs - targetSecs) / 60) : 0;
    const isRunningThis =
      timer !== null &&
      !timer.revisionProblemId &&
      timer.taskId === task.id &&
      timer.forDate === todayKey &&
      timer.isRunning;
    const streak = taskStreakMap.get(task.id) || 0;
    const missedCountForThis = missedDaysCountByTask.get(task.id) || 0;
    const isLc = isLeetCodeTask(task);
    const isTimetable = task.source === 'timetable';
    const todayDateMode = isTimetable ? task.dateModes?.[todayKey] || 'learn' : null;
    const isReviseToday = todayDateMode === 'revise';
    const isCatchupToday = todayDateMode === 'catchup';
    const taskColor = getTaskColor(task);
    const todaySlots = isTimetable
      ? getEffectiveSlotsForSubjectOnDay(task.courseCode || task.category, todayKey, timetable)
      : [];
    const todaySlotSummary = isTimetable ? formatClassSlotsSummary(todaySlots) : '';
    const todayClassTopic = task.classTopics?.[todayKey] || '';
    const isEditingTopic = editingTopicTaskId === task.id;
    const recentPreviousTopics: string[] = (() => {
      if (!isReviseToday) return [];
      const seen = new Set<string>();
      const list: string[] = [];
      if (task.classTopics) {
        const pastEntries = Object.entries(task.classTopics)
          .filter(([d, text]) => d < todayKey && Boolean(text && text.trim()))
          .sort((a, b) => b[0].localeCompare(a[0]));
        for (const [, text] of pastEntries) {
          const clean = text.trim();
          const key = clean.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            list.push(clean);
          }
          if (list.length >= 3) return list;
        }
      }
      const subj = subjectByCode.get(task.courseCode || task.category);
      if (subj?.syllabusTopics) {
        for (let i = subj.syllabusTopics.length - 1; i >= 0; i -= 1) {
          const item = subj.syllabusTopics[i];
          if (!item.completed || !item.title.trim()) continue;
          const clean = item.title.trim();
          const key = clean.toLowerCase();
          if (!seen.has(key)) {
            seen.add(key);
            list.push(clean);
          }
          if (list.length >= 3) break;
        }
      }
      return list;
    })();

    return (
      <div
        key={task.id}
        className={`px-5 py-4 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          isRunningThis
            ? 'bg-teal-50/60 dark:bg-teal-950/20'
            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/35'
        }`}
      >
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => onToggleCompleteDate(task.id, todayKey)}
            className="mt-0.5 text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer shrink-0"
            aria-label={
              isDoneToday
                ? `Unmark ${task.title}`
                : isLc
                ? `Complete ${task.title} and log LeetCode problem number`
                : `Mark ${task.title} complete for today`
            }
          >
            {isDoneToday ? (
              <CheckCircle2 className="w-5 h-5 text-teal-600 dark:text-teal-400" />
            ) : (
              <Circle className="w-5 h-5" />
            )}
          </button>

          <div className="min-w-0 flex-1 space-y-2">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: taskColor }}
                  title={
                    isTimetable
                      ? 'Subject color'
                      : isRecurringTask(task)
                      ? 'Habit line color'
                      : 'Default one-time color'
                  }
                />
                {isTimetable && task.courseCode && (
                  <span
                    className="text-xs font-mono tabular-nums font-semibold"
                    style={{ color: taskColor }}
                  >
                    {task.courseCode}
                  </span>
                )}
                <span
                  className={`text-sm font-medium ${
                    isDoneToday
                      ? 'line-through text-slate-400 dark:text-slate-500'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {task.title}
                </span>
                {isRunningThis && (
                  <span className="text-xs font-mono text-teal-700 dark:text-teal-400 font-medium">
                    · Active
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex-wrap">
                {isTimetable ? (
                  <>
                    {isCatchupToday ? (
                      <span className="font-medium text-amber-700 dark:text-amber-400">
                        Collect notes &amp; catch up · Missed class
                      </span>
                    ) : isReviseToday ? (
                      <span className="font-medium text-indigo-700 dark:text-indigo-400">
                        Revise previous topics · Class cancelled
                      </span>
                    ) : (
                      <span className="font-medium text-teal-700 dark:text-teal-400">
                        Learn today&apos;s topic &amp; make notes
                      </span>
                    )}
                    {todaySlotSummary && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {todaySlotSummary}
                        </span>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <span>{task.category}</span>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1">
                      {isRecurringTask(task) && <Repeat className="w-3 h-3" />}
                      <span>{formatScheduleLabel(task)}</span>
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                  ·
                </span>
                <span className="font-mono tabular-nums">
                  Target {formatMinutesCompact(task.targetMinutes)}
                </span>
                {isRecurringTask(task) && streak > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                      ·
                    </span>
                    <span className="text-amber-600 dark:text-amber-400 font-medium tabular-nums">
                      {streak} streak
                    </span>
                  </>
                )}
                {isLc && solvedTodayProblems.length > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                      ·
                    </span>
                    <span className="font-mono tabular-nums text-teal-700 dark:text-teal-400 font-medium">
                      Logged {solvedTodayProblems.map((p) => `#${p.problemNumber}`).join(', ')}
                    </span>
                  </>
                )}
                {missedCountForThis > 0 && (
                  <>
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                      ·
                    </span>
                    <span className="text-amber-700 dark:text-amber-400 font-medium">
                      {missedCountForThis} {missedCountForThis === 1 ? 'day' : 'days'} due above
                    </span>
                  </>
                )}
              </div>

              {/* Inline Class Topic Capture (or Previous Topics Revision Prompt) for Timetable Subjects */}
              {isTimetable && (
                <div className="mt-1.5 space-y-1">
                  {isReviseToday && recentPreviousTopics.length > 0 && (
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      <span className="text-slate-400 dark:text-slate-500">Suggested to revise: </span>
                      <span className="font-medium">{recentPreviousTopics.join(' · ')}</span>
                    </div>
                  )}
                  {isEditingTopic ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        onUpdateClassTopic(task.id, todayKey, topicDraft.trim());
                        setEditingTopicTaskId(null);
                      }}
                      className="flex items-center gap-1.5 max-w-md"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={topicDraft}
                        onChange={(e) => setTopicDraft(e.target.value)}
                        placeholder={
                          isCatchupToday
                            ? 'What topics were taught in the missed class? (notes to collect)'
                            : isReviseToday
                            ? 'Which previous topics did you revise?'
                            : "What topic was taught in today's class?"
                        }
                        className="flex-1 bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1 bg-teal-700 hover:bg-teal-600 text-white text-[11px] font-medium rounded-md cursor-pointer shrink-0"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingTopicTaskId(null)}
                        className="px-2 py-1 text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer shrink-0"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : todayClassTopic ? (
                    <button
                      type="button"
                      onClick={() => {
                        setTopicDraft(todayClassTopic);
                        setEditingTopicTaskId(task.id);
                      }}
                      className="text-xs text-slate-700 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 transition-colors cursor-pointer text-left"
                      title={
                        isCatchupToday
                          ? 'Click to edit missed class topics / notes to collect'
                          : isReviseToday
                          ? 'Click to edit revised topics'
                          : "Click to edit today's class topic"
                      }
                    >
                      <span className="text-slate-400 dark:text-slate-500">
                        {isCatchupToday
                          ? 'Missed class topics: '
                          : isReviseToday
                          ? 'Revised: '
                          : "Today's topic: "}
                      </span>
                      <span className="font-medium">{todayClassTopic}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setTopicDraft('');
                        setEditingTopicTaskId(task.id);
                      }}
                      className="text-[11px] text-slate-400 dark:text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 transition-colors cursor-pointer"
                    >
                      {isCatchupToday
                        ? '+ Note topics taught & notes to collect'
                        : isReviseToday
                        ? '+ Note topics revised today'
                        : "+ Note topic taught in today's class"}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Subtle Inline Progress */}
            <div className="flex items-center gap-3 max-w-sm">
              <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{ width: `${pct}%`, backgroundColor: taskColor }}
                />
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                {formatMinutesCompact(totalSecs / 60)}
                {extraMins > 0
                  ? ` (+${formatMinutesCompact(extraMins)})`
                  : ` / ${formatMinutesCompact(task.targetMinutes)}`}
              </span>
            </div>
          </div>
        </div>

        {/* Row Actions */}
        <div className="flex items-center gap-1.5 shrink-0 pl-8 sm:pl-0">
          <button
            type="button"
            onClick={() => {
              onClearRevisionFocus();
              onClearProjectChecklistFocus();
              onSelectTask(task.id, todayKey);
              if (!isRunningThis) onStartTimer(task.id, todayKey);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-800 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>{isRunningThis ? 'Running' : 'Focus'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenManualLog(task.id, todayKey)}
            className="px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            title="Log minutes manually"
          >
            + Log
          </button>

          {isRecurringTask(task) && (
            <button
              type="button"
              onClick={() => onTogglePauseTask(task.id)}
              className="p-1.5 text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
              title="Take a break (pause habit)"
              aria-label={`Pause ${task.title}`}
            >
              <Pause className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onOpenEditTask(task)}
            className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            title="Edit task"
            aria-label={`Edit ${task.title}`}
          >
            <Edit2 className="w-3.5 h-3.5" />
          </button>

          {!isTimetable && (
            confirmDeleteId === task.id ? (
              <div className="flex items-center gap-1 pl-1">
                <button
                  type="button"
                  onClick={() => {
                    onDeleteTask(task.id);
                    setConfirmDeleteId(null);
                  }}
                  className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-medium rounded cursor-pointer"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="px-2 py-1 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] rounded cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(task.id)}
                className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                title="Delete task"
                aria-label={`Delete ${task.title}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Page Greeting & Date */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {todayFormatted}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Show up daily, run the timer, and revise LeetCode problems independently.
          </p>
        </div>
      </div>

      {/* Daily Learning Progress Widget (with separated Projects Today readout) */}
      <DailyProgressWidget
        items={dailyProgressItems}
        projectTodaySeconds={todayProjectSeconds}
        projectTargetMinutes={projectDailyTargetMinutes}
        hasProjects={activeProjects.length > 0}
        onSelectTask={(taskId) => {
          onClearRevisionFocus();
          onClearProjectChecklistFocus();
          onSelectTask(taskId, todayKey);
        }}
      />

      {/* Primary Focal Anchor: Study Timer */}
      <FocusTimerCard
        tasks={tasks.filter((t) => !t.archived)}
        selectedTaskId={selectedTaskId}
        selectedForDate={selectedForDate}
        activeRevisionProblem={activeRevisionProblem}
        activeProjectChecklistItem={activeProjectChecklistItem}
        onSelectTask={onSelectTask}
        onClearRevisionFocus={onClearRevisionFocus}
        onClearProjectChecklistFocus={onClearProjectChecklistFocus}
        timer={timer}
        elapsedSeconds={elapsedSeconds}
        loggedSecondsForSelection={selectedLoggedSeconds}
        timerMode={timerMode}
        onChangeMode={onChangeMode}
        onStart={onStartTimer}
        onPause={onPauseTimer}
        onResume={onResumeTimer}
        onReset={onResetTimer}
        onFinishAndSave={onFinishTimer}
        onOpenManualLog={onOpenManualLog}
        onEnterMiniMode={onEnterMiniMode}
        isElectron={isElectron}
        overflowBannerText={liveOverflowBannerText}
      />

      {/* Clean 4-Stat Daily Summary Strip (Separated Learning vs Projects Time) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y lg:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
            <span>Learning Today</span>
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatSecondsHuman(todayLearningSeconds)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {learningDailyTargetMinutes > 0
              ? `Target ${formatMinutesCompact(learningDailyTargetMinutes)}`
              : 'Classes, habits & revisions'}
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <FolderKanban className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Projects Today</span>
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatSecondsHuman(todayProjectSeconds)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {projectDailyTargetMinutes > 0
              ? `Target ${formatMinutesCompact(projectDailyTargetMinutes)}${
                  todayLearningSeconds > 0 && todayProjectSeconds > 0
                    ? ` · All ${formatSecondsHuman(totalTodayLoggedSeconds)}`
                    : ''
                }`
              : projectsWorkedTodayCount > 0
              ? `${projectsWorkedTodayCount} ${
                  projectsWorkedTodayCount === 1 ? 'project' : 'projects'
                } · All ${formatSecondsHuman(totalTodayLoggedSeconds)}`
              : activeProjects.length > 0
              ? `${activeProjects.length} active ${
                  activeProjects.length === 1 ? 'project' : 'projects'
                }`
              : 'No projects logged today'}
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>Daily Streak</span>
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {overallStreak.current}{' '}
            <span className="text-sm font-sans font-normal text-slate-500 dark:text-slate-400">
              {overallStreak.current === 1 ? 'day' : 'days'}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Best streak {overallStreak.best}d
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Study Tasks Today
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {dailyCompletedCount}{' '}
            <span className="text-sm font-normal text-slate-400 dark:text-slate-500">
              / {scheduledTodayLearningHabits.length}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {dueRevisions.length > 0 ? (
              <span className="text-teal-700 dark:text-teal-400 font-medium">
                {dueRevisions.length} LeetCode {dueRevisions.length === 1 ? 'revision' : 'revisions'} due
              </span>
            ) : totalMissedCarryoverDays > 0 ? (
              <span className="text-amber-700 dark:text-amber-400 font-medium">
                {totalMissedCarryoverDays} carryover {totalMissedCarryoverDays === 1 ? 'day' : 'days'} from earlier
              </span>
            ) : (
              'All caught up'
            )}
          </div>
        </div>
      </section>

      {/* Upcoming Exams, Assignments & Deadlines */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Exams &amp; Deadlines
            </h2>
            {openDeadlines.length > 0 && (
              <span className="text-xs font-mono tabular-nums text-rose-700 dark:text-rose-400 font-medium">
                {openDeadlines.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {completedDeadlines.length > 0 && (
              <button
                type="button"
                onClick={() => setShowCompletedDeadlines((prev) => !prev)}
                className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded-lg transition-colors cursor-pointer"
              >
                {showCompletedDeadlines
                  ? 'Hide completed'
                  : `Completed (${completedDeadlines.length})`}
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenNewDeadline()}
              className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[#141923] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Deadline</span>
            </button>
          </div>
        </div>

        {openDeadlines.length > 0 ? (
          <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
            {openDeadlines.map((item) => {
              const typeMeta = DEADLINE_TYPE_META[item.type];
              const countdown = getDeadlineCountdown(item.dueDate, todayKey);
              const linkedSubject = item.subjectCode
                ? deadlineSubjectByCode.get(item.subjectCode)
                : undefined;
              const linkedProject = item.projectId
                ? deadlineProjectById.get(item.projectId)
                : undefined;
              const dotColor = linkedSubject?.color || linkedProject?.color || typeMeta.color;

              const countdownColorClass =
                countdown.urgency === 'overdue' || countdown.urgency === 'today'
                  ? 'text-rose-700 dark:text-rose-400 font-semibold'
                  : countdown.urgency === 'soon'
                  ? 'text-amber-700 dark:text-amber-400 font-semibold'
                  : 'text-slate-600 dark:text-slate-300 font-medium';

              return (
                <div
                  key={item.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onToggleDeadlineComplete(item.id)}
                      className="mt-0.5 text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer shrink-0"
                      aria-label={`Mark ${item.title} complete`}
                      title="Mark completed"
                    >
                      <Circle className="w-4.5 h-4.5" />
                    </button>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: dotColor }}
                        />
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {item.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap pl-4">
                        <span className={`font-medium ${typeMeta.textClass}`}>
                          {typeMeta.label}
                        </span>
                        {linkedSubject && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                              {linkedSubject.code}
                            </span>
                            <span className="truncate">{linkedSubject.shortName}</span>
                          </>
                        )}
                        {!linkedSubject && linkedProject && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="text-indigo-700 dark:text-indigo-400 font-medium truncate">
                              {linkedProject.name}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {formatReadableDate(item.dueDate)}
                        </span>
                        {item.notes && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="truncate">{item.notes}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pl-7 sm:pl-0 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenCalendarOnDate(item.dueDate)}
                      className={`text-xs font-mono tabular-nums hover:underline cursor-pointer whitespace-nowrap ${countdownColorClass}`}
                      title={`View ${formatReadableDate(item.dueDate)} in Calendar`}
                    >
                      {countdown.label}
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenEditDeadline(item)}
                      className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                      aria-label={`Edit ${item.title}`}
                      title="Edit deadline"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteDeadline(item.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                      aria-label={`Delete ${item.title}`}
                      title="Delete deadline"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              Track upcoming exams, assignments, quizzes, and lab submissions — linked to your subjects and calendar.
            </span>
            <button
              type="button"
              onClick={() => onOpenNewDeadline()}
              className="font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              + Add first deadline
            </button>
          </div>
        )}

        {showCompletedDeadlines && completedDeadlines.length > 0 && (
          <div className="bg-slate-50/80 dark:bg-[#10151E] border border-slate-200/80 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
            {completedDeadlines.map((item) => {
              const typeMeta = DEADLINE_TYPE_META[item.type];
              return (
                <div
                  key={item.id}
                  className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onToggleDeadlineComplete(item.id)}
                      className="text-teal-600 dark:text-teal-400 hover:text-slate-500 transition-colors cursor-pointer shrink-0"
                      aria-label={`Reopen ${item.title}`}
                    >
                      <CheckCircle2 className="w-4 h-4" />
                    </button>
                    <span className="line-through text-slate-400 dark:text-slate-500 truncate">
                      {item.title}
                    </span>
                    <span className="text-slate-400 dark:text-slate-500 shrink-0">
                      · {typeMeta.shortLabel} · {formatMonthDay(item.dueDate)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteDeadline(item.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                    aria-label={`Delete ${item.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* LeetCode Revisions Due Today (Spaced Repetition) */}
      {dueRevisions.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                LeetCode Revisions Due
              </h2>
              <span className="text-xs font-mono tabular-nums text-teal-700 dark:text-teal-400 font-medium">
                {dueRevisions.length}
              </span>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Solve completely on your own to extend the cycle
            </span>
          </div>

          <div className="bg-white dark:bg-[#141923] border border-teal-200 dark:border-teal-500/35 rounded-2xl divide-y divide-teal-100 dark:divide-slate-800/80 overflow-hidden">
            {dueRevisions.map((problem) => {
              const overdueDays = getDaysDifference(problem.nextReviewDate, todayKey);
              const nextSolo = getNextRevisionInterval(problem.intervalDays, true);
              const nextAssisted = getNextRevisionInterval(problem.intervalDays, false);
              const isTimingThis =
                timer !== null && timer.revisionProblemId === problem.id && timer.isRunning;

              return (
                <div
                  key={problem.id}
                  className={`px-5 py-4 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                    isTimingThis
                      ? 'bg-teal-50/70 dark:bg-teal-950/25'
                      : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono tabular-nums text-sm font-semibold text-teal-700 dark:text-teal-400">
                        LC #{problem.problemNumber}
                      </span>
                      {problem.title && (
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {problem.title}
                        </span>
                      )}
                      {isTimingThis && (
                        <span className="text-xs font-mono text-teal-700 dark:text-teal-400 font-medium">
                          · Active
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Revise this problem and solve completely on your own.
                    </p>

                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                      <span className={overdueDays > 0 ? 'text-amber-700 dark:text-amber-400 font-medium' : ''}>
                        {overdueDays > 0 ? `Overdue ${overdueDays}d` : 'Due Today'}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span>{problem.difficulty}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        Current cycle {problem.intervalDays}d
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="font-mono tabular-nums">
                        {problem.reviewHistory.length} previous{' '}
                        {problem.reviewHistory.length === 1 ? 'review' : 'reviews'}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectRevisionProblem(problem)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{isTimingThis ? 'Running' : 'Focus'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onReviewProblem(problem.id, true)}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-700 hover:bg-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      title={`Solved on your own without AI — moves next revision to ${nextSolo} days`}
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Solved Solo (→ {nextSolo}d)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onReviewProblem(problem.id, false)}
                      className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      title={`Used AI or hints — shrinks repetition cycle to ${nextAssisted} day${nextAssisted === 1 ? '' : 's'}`}
                    >
                      Used AI / Hints (→ {nextAssisted}d)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Carryover / Missed From Previous Days (Grouped: 1 row per task) */}
      {missedCarryoverGroups.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Due From Previous Days
              </h2>
              <span className="text-xs font-mono tabular-nums text-amber-700 dark:text-amber-400 font-medium">
                {missedCarryoverGroups.length}
              </span>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {totalMissedCarryoverDays} missed {totalMissedCarryoverDays === 1 ? 'day' : 'days'} total
            </span>
          </div>

          <div className="bg-white dark:bg-[#141923] border border-amber-200 dark:border-amber-500/30 rounded-2xl divide-y divide-amber-100 dark:divide-slate-800/80 overflow-hidden">
            {missedCarryoverGroups.map(({ task, missedDates }) => {
              const dueDaysCount = missedDates.length;
              const taskColor = getTaskColor(task);

              // Target the currently running missed date if active on this task, otherwise the most recent missed date
              const activeMissedDate =
                timer !== null &&
                !timer.revisionProblemId &&
                timer.taskId === task.id &&
                missedDates.includes(timer.forDate)
                  ? timer.forDate
                  : missedDates[0];

              const savedSecs = missedDates.reduce(
                (sum, d) => sum + (secondsByTaskAndForDate.get(`${task.id}__${d}`) || 0),
                0
              );
              const liveSecs = missedDates.reduce(
                (sum, d) => sum + (liveSecondsByTaskAndForDate.get(`${task.id}__${d}`) || 0),
                0
              );
              const totalSecs = savedSecs + liveSecs;
              const totalTargetMinutes = task.targetMinutes * dueDaysCount;
              const totalTargetSecs = totalTargetMinutes * 60;
              const pct = Math.min(100, Math.round((totalSecs / totalTargetSecs) * 100));

              const isRunningThis =
                timer !== null &&
                !timer.revisionProblemId &&
                timer.taskId === task.id &&
                missedDates.includes(timer.forDate) &&
                timer.isRunning;

              const isReceivingOverflow =
                liveSecs > 0 &&
                timer !== null &&
                !timer.revisionProblemId &&
                timer.taskId === task.id &&
                !missedDates.includes(timer.forDate);

              const dueLabel =
                dueDaysCount === 1
                  ? formatDueFromLabel(missedDates[0], todayKey)
                  : `Due from ${dueDaysCount} days`;

              // When skipping 1 day from a multi-day backlog, prefer skipping the oldest untouched day
              const dayToSkipOne =
                [...missedDates]
                  .reverse()
                  .find((d) => (secondsByTaskAndForDate.get(`${task.id}__${d}`) || 0) === 0) ||
                missedDates[missedDates.length - 1];

              return (
                <div
                  key={task.id}
                  className={`px-5 py-4 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isRunningThis || isReceivingOverflow
                      ? 'bg-amber-50/70 dark:bg-amber-950/20'
                      : 'hover:bg-amber-50/40 dark:hover:bg-slate-800/35'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onToggleCompleteDate(task.id, activeMissedDate)}
                      className="mt-0.5 text-amber-500 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer shrink-0"
                      title={
                        dueDaysCount === 1
                          ? `Mark ${task.title} complete for ${formatReadableDate(activeMissedDate)}`
                          : `Mark 1 due day complete (${formatReadableDate(activeMissedDate)})`
                      }
                      aria-label={
                        dueDaysCount === 1
                          ? `Mark ${task.title} complete for ${formatReadableDate(activeMissedDate)}`
                          : `Mark 1 due day of ${task.title} complete`
                      }
                    >
                      <Circle className="w-5 h-5" />
                    </button>

                    <div className="min-w-0 flex-1 space-y-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: taskColor }}
                          />
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {task.title}
                          </span>
                          {isRunningThis && (
                            <span className="text-xs font-mono text-amber-700 dark:text-amber-400 font-medium">
                              · Active
                            </span>
                          )}
                          {isReceivingOverflow && (
                            <span className="text-xs font-mono text-teal-700 dark:text-teal-400 font-medium">
                              · Filling from extra time
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-xs mt-0.5 flex-wrap">
                          <span className="font-medium text-amber-700 dark:text-amber-400">
                            {dueLabel}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">{task.category}</span>
                          {task.source === 'timetable' &&
                            (() => {
                              const catchupCount = missedDates.filter(
                                (d) => task.dateModes?.[d] === 'catchup'
                              ).length;
                              const reviseCount = missedDates.filter(
                                (d) => task.dateModes?.[d] === 'revise'
                              ).length;
                              if (catchupCount === 0 && reviseCount === 0) return null;
                              return (
                                <>
                                  {catchupCount > 0 && (
                                    <>
                                      <span
                                        aria-hidden="true"
                                        className="text-slate-300 dark:text-slate-600"
                                      >
                                        ·
                                      </span>
                                      <span className="font-medium text-amber-700 dark:text-amber-400">
                                        {catchupCount === missedDates.length
                                          ? 'Collect notes & catch up (missed class)'
                                          : `Includes ${catchupCount} missed-class ${
                                              catchupCount === 1 ? 'catch-up' : 'catch-ups'
                                            }`}
                                      </span>
                                    </>
                                  )}
                                  {reviseCount > 0 && (
                                    <>
                                      <span
                                        aria-hidden="true"
                                        className="text-slate-300 dark:text-slate-600"
                                      >
                                        ·
                                      </span>
                                      <span className="font-medium text-indigo-700 dark:text-indigo-400">
                                        {reviseCount === missedDates.length
                                          ? 'Revise previous topics (class cancelled)'
                                          : `Includes ${reviseCount} cancelled-class ${
                                              reviseCount === 1 ? 'revision' : 'revisions'
                                            }`}
                                      </span>
                                    </>
                                  )}
                                </>
                              );
                            })()}
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {dueDaysCount === 1
                              ? `Target ${formatMinutesCompact(task.targetMinutes)}`
                              : `Target ${formatMinutesCompact(totalTargetMinutes)} (${dueDaysCount} × ${formatMinutesCompact(task.targetMinutes)})`}
                          </span>
                        </div>

                        {task.classTopics &&
                          (() => {
                            const topics = missedDates
                              .map((d) => task.classTopics?.[d])
                              .filter((t): t is string => Boolean(t && t.trim()));
                            if (topics.length === 0) return null;
                            return (
                              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                                <span className="text-slate-400 dark:text-slate-500">
                                  Missed {topics.length === 1 ? 'topic' : 'topics'}:{' '}
                                </span>
                                <span className="font-medium">{topics.join(' · ')}</span>
                              </p>
                            );
                          })()}
                      </div>

                      {totalSecs > 0 && (
                        <div className="flex items-center gap-3 max-w-sm">
                          <div className="flex-1 h-1.5 bg-amber-100 dark:bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-amber-500 dark:bg-amber-400 rounded-full transition-all duration-300"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                            {formatMinutesCompact(totalSecs / 60)} /{' '}
                            {formatMinutesCompact(totalTargetMinutes)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pl-8 sm:pl-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => {
                        onClearRevisionFocus();
                        onSelectTask(task.id, activeMissedDate);
                        if (!isRunningThis) onStartTimer(task.id, activeMissedDate);
                      }}
                      className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>{isRunningThis ? 'Running' : 'Focus'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenManualLog(task.id, activeMissedDate)}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      + Log
                    </button>

                    {dueDaysCount === 1 ? (
                      <button
                        type="button"
                        onClick={() => onSkipMissedDates(task.id, missedDates)}
                        className="px-2 py-1.5 text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg transition-colors cursor-pointer"
                        title="Skip this missed day"
                      >
                        Skip
                      </button>
                    ) : confirmSkipTaskId === task.id ? (
                      <div className="flex items-center gap-1 pl-1">
                        <button
                          type="button"
                          onClick={() => {
                            onSkipMissedDates(task.id, [dayToSkipOne]);
                            setConfirmSkipTaskId(null);
                          }}
                          className="px-2 py-1 bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-100 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap"
                        >
                          Skip 1d
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onSkipMissedDates(task.id, missedDates);
                            setConfirmSkipTaskId(null);
                          }}
                          className="px-2 py-1 bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-medium rounded cursor-pointer whitespace-nowrap"
                        >
                          Skip all ({dueDaysCount}d)
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmSkipTaskId(null)}
                          className="px-2 py-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 text-[11px] rounded cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmSkipTaskId(task.id)}
                        className="px-2 py-1.5 text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg transition-colors cursor-pointer"
                        title={`Skip 1 or all ${dueDaysCount} missed days`}
                      >
                        Skip
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Today's Classes & Attendance Check-In */}
      {timetable.slots.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <CalendarDays className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {checkInDateKey === todayKey
                  ? "Today's Classes & Attendance"
                  : `${formatReadableDate(checkInDateKey)}'s Classes & Attendance`}
              </h2>
              {overallAttendance.percentage !== null && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span
                    className={`text-xs font-mono tabular-nums font-medium ${
                      overallAttendance.isSafe
                        ? 'text-teal-700 dark:text-teal-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    Overall {overallAttendance.percentage}% ({overallAttendance.attended}/
                    {overallAttendance.conducted})
                  </span>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span
                    className={`text-xs font-medium ${
                      overallAttendance.isSafe
                        ? overallAttendance.safeToMiss > 0
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-slate-600 dark:text-slate-300'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {overallAttendance.isSafe
                      ? overallAttendance.safeToMiss > 0
                        ? `Safe to miss ${overallAttendance.safeToMiss}`
                        : '0 skips left'
                      : `Need ${overallAttendance.neededFor75} for 75%`}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setCheckInDateKey(todayKey)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    checkInDateKey === todayKey
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  Today
                </button>
                {yesterdayHasClasses && (
                  <button
                    type="button"
                    onClick={() => setCheckInDateKey(yesterdayKey)}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      checkInDateKey === yesterdayKey
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Yesterday
                  </button>
                )}
                <input
                  type="date"
                  min={semesterStartDate}
                  max={todayKey}
                  value={checkInDateKey}
                  onChange={(e) => {
                    if (e.target.value) setCheckInDateKey(e.target.value);
                  }}
                  aria-label="Pick check-in date"
                  title={`Jump to any date since ${formatMonthDay(semesterStartDate)}`}
                  className="bg-transparent px-2 py-0.5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-200 focus:outline-none cursor-pointer"
                />
              </div>

              {unmarkedTrackableCheckInSlots.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onMarkAllDayStatus(
                        checkInDateKey,
                        unmarkedTrackableCheckInSlots.map((s) => ({
                          slotId: s.id,
                          subjectCode: s.subjectCode,
                        })),
                        'attended'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/15 dark:hover:bg-teal-500/25 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-500/35 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Attended All</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onMarkAllDayStatus(
                        checkInDateKey,
                        unmarkedTrackableCheckInSlots.map((s) => ({
                          slotId: s.id,
                          subjectCode: s.subjectCode,
                        })),
                        'absent'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/35 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    title="Mark all unmarked classes on this day as Missed (creates catch-up tasks)"
                  >
                    <span>Missed All</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() =>
                  onOpenScheduleChange({
                    dateKey: checkInDateKey,
                    tab: checkInSlots.length === 0 ? 'follow_day' : 'move_slot',
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[#141923] hover:bg-teal-50 dark:hover:bg-teal-500/15 text-slate-700 hover:text-teal-700 dark:text-slate-300 dark:hover:text-teal-300 border border-slate-200 dark:border-slate-700 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                title="Follow another day's timetable (e.g. Saturday follows Tuesday) or move/swap a slot"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>Day / Slot</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setEditingCancelRange(null);
                  setCancelRangeDefaultSubject(undefined);
                  setCancelRangeModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[#141923] hover:bg-indigo-50 dark:hover:bg-indigo-500/15 text-slate-700 hover:text-indigo-700 dark:text-slate-300 dark:hover:text-indigo-300 border border-slate-200 dark:border-slate-700 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                title="Cancel a subject or all classes across a date range"
              >
                <CalendarOff className="w-3.5 h-3.5" />
                <span>Cancel Range</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenCalendarOnDate(checkInDateKey)}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer whitespace-nowrap"
              >
                Calendar
              </button>

              <button
                type="button"
                onClick={onOpenTimetable}
                className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:underline cursor-pointer whitespace-nowrap"
              >
                Full Timetable
              </button>
            </div>
          </div>

          {pastUnmarkedDates.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 bg-amber-50/75 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/30 rounded-xl text-xs text-amber-900 dark:text-amber-200">
              <div className="flex items-center gap-2 flex-wrap">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  Unmarked past classes since{' '}
                  <span className="font-medium">{formatMonthDay(semesterStartDate)}</span> (
                  <span className="font-mono tabular-nums font-semibold">
                    {semesterStats.markedCount}/{semesterStats.totalScheduled}
                  </span>{' '}
                  marked)
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {pastUnmarkedDates.slice(0, 2).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setCheckInDateKey(d)}
                    className={`px-2 py-0.5 rounded font-medium cursor-pointer whitespace-nowrap ${
                      checkInDateKey === d
                        ? 'bg-amber-600 text-white'
                        : 'bg-white dark:bg-[#141923] border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70'
                    }`}
                  >
                    Mark {formatReadableDate(d)}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onOpenCalendarOnDate(pastUnmarkedDates[0])}
                  className="font-medium underline hover:opacity-80 whitespace-nowrap cursor-pointer"
                >
                  Open Calendar
                </button>
              </div>
            </div>
          )}

          {checkInActiveOverrides.length > 0 && (
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-500/30 rounded-xl text-xs text-amber-900 dark:text-amber-300">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold">Temporary schedule active</span>
                <span aria-hidden="true" className="text-amber-400 dark:text-amber-600">
                  ·
                </span>
                <span>
                  {checkInActiveOverrides
                    .map(
                      (ov) =>
                        `${ov.title} (${formatReadableDate(ov.startDate)}${
                          ov.endDate !== ov.startDate ? ` – ${formatReadableDate(ov.endDate)}` : ''
                        })`
                    )
                    .join(', ')}
                </span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onDeleteTimetableOverride(
                      checkInActiveOverrides[checkInActiveOverrides.length - 1].id
                    )
                  }
                  className="font-medium text-amber-800 dark:text-amber-300 hover:underline whitespace-nowrap cursor-pointer"
                  title="Revert this temporary schedule change"
                >
                  Revert
                </button>
                <button
                  type="button"
                  onClick={onOpenTimetable}
                  className="font-medium underline hover:opacity-80 whitespace-nowrap cursor-pointer"
                >
                  Manage
                </button>
              </div>
            </div>
          )}

          {checkInActiveCancelRanges.length > 0 && (
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200 dark:border-indigo-500/30 rounded-xl text-xs text-indigo-900 dark:text-indigo-200">
              <div className="flex items-center gap-2 flex-wrap">
                <CalendarOff className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="font-semibold">Cancelled class range active</span>
                <span aria-hidden="true" className="text-indigo-400 dark:text-indigo-600">
                  ·
                </span>
                <span>
                  {checkInActiveCancelRanges
                    .map((r) => {
                      const subjLabel =
                        r.subjectCode === 'ALL'
                          ? 'All Classes'
                          : subjectByCode.get(r.subjectCode)?.shortName || r.subjectCode;
                      const rangeDates =
                        r.startDate === r.endDate
                          ? formatReadableDate(r.startDate)
                          : `${formatReadableDate(r.startDate)} – ${formatReadableDate(r.endDate)}`;
                      return `${subjLabel} (${rangeDates}${r.reason ? ` · ${r.reason}` : ''})`;
                    })
                    .join(', ')}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingCancelRange(checkInActiveCancelRanges[0]);
                  setCancelRangeDefaultSubject(undefined);
                  setCancelRangeModalOpen(true);
                }}
                className="font-medium underline hover:opacity-80 whitespace-nowrap cursor-pointer shrink-0"
              >
                Edit Range
              </button>
            </div>
          )}

          {checkInSlots.length > 0 ? (
            <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
              {checkInSlots.map((slot) => {
                const subj = subjectByCode.get(slot.subjectCode);
                const attRec = attendanceRecordByDateAndSlot.get(`${checkInDateKey}__${slot.id}`);
                const status = attRec?.status || null;
                const matchingRange = getMatchingCancellationRange(checkInDateKey, slot, timetable);
                const isAutoRangeCancelled =
                  status === 'cancelled' && Boolean(attRec?.cancellationRangeId && matchingRange);
                const stats = subj ? subjectAttendanceMap.get(subj.code) : undefined;
                const slotColor = subj?.color || '#64748B';
                const timeRange = formatSlotTimeRange(slot.startSlot, slot.endSlot);
                const isSwapping = swappingSlotId === slot.id;

                return (
                  <div
                    key={slot.id}
                    className={`px-5 py-3.5 space-y-3 transition-colors ${
                      status === 'attended'
                        ? 'bg-teal-50/35 dark:bg-teal-950/15'
                        : status === 'absent'
                        ? 'bg-amber-50/35 dark:bg-amber-950/10'
                        : status === 'cancelled'
                        ? 'bg-indigo-50/35 dark:bg-indigo-950/15'
                        : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span
                        className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: slotColor }}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {timeRange}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span
                            className="text-xs font-mono tabular-nums font-semibold"
                            style={{ color: slotColor }}
                          >
                            {slot.subjectCode === 'MENTORING' ? 'Mentoring' : slot.subjectCode}
                          </span>
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {subj?.name || slot.label || slot.subjectCode}
                          </span>
                          {slot.isLab && (
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                              · Lab
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                          {slot.room && <span>{slot.room}</span>}
                          {subj && stats && (
                            <>
                              {slot.room && (
                                <span
                                  aria-hidden="true"
                                  className="text-slate-300 dark:text-slate-600"
                                >
                                  ·
                                </span>
                              )}
                              {stats.conducted > 0 && stats.percentage !== null ? (
                                <>
                                  <span
                                    className={`font-mono tabular-nums font-medium ${
                                      stats.isSafe
                                        ? 'text-teal-700 dark:text-teal-400'
                                        : 'text-amber-700 dark:text-amber-400'
                                    }`}
                                  >
                                    Attendance {stats.percentage}% ({stats.attended}/
                                    {stats.conducted})
                                  </span>
                                  <span
                                    aria-hidden="true"
                                    className="text-slate-300 dark:text-slate-600"
                                  >
                                    ·
                                  </span>
                                  <span className="font-mono tabular-nums">
                                    {stats.isSafe
                                      ? stats.safeToMiss > 0
                                        ? `Safe to miss ${stats.safeToMiss}`
                                        : 'On 75% safe line'
                                      : `Need ${stats.neededFor75} for 75%`}
                                  </span>
                                  {stats.cancelled > 0 && (
                                    <>
                                      <span
                                        aria-hidden="true"
                                        className="text-slate-300 dark:text-slate-600"
                                      >
                                        ·
                                      </span>
                                      <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                                        {stats.cancelled} cancelled
                                      </span>
                                    </>
                                  )}
                                </>
                              ) : stats.cancelled > 0 ? (
                                <span className="text-indigo-700 dark:text-indigo-400 font-medium">
                                  {stats.cancelled} cancelled · excluded from attendance
                                </span>
                              ) : (
                                <span>
                                  Mark Attended, Missed (collect notes), or Cancelled (revise)
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {subj ? (
                      <div className="flex items-center gap-1.5 pl-5.5 sm:pl-0 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            onMarkClassAttendance(
                              checkInDateKey,
                              slot.id,
                              subj.code,
                              status === 'attended' ? null : 'attended'
                            )
                          }
                          aria-pressed={status === 'attended'}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                            status === 'attended'
                              ? 'bg-teal-700 dark:bg-teal-600 border-teal-700 dark:border-teal-600 text-white'
                              : 'bg-white dark:bg-[#0D1117] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-teal-300 hover:text-teal-800 dark:hover:text-teal-300'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Attended</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onMarkClassAttendance(
                              checkInDateKey,
                              slot.id,
                              subj.code,
                              status === 'absent' ? null : 'absent'
                            )
                          }
                          aria-pressed={status === 'absent'}
                          title="Class missed — updates attendance & creates a Collect notes & catch up task"
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                            status === 'absent'
                              ? 'bg-amber-600 dark:bg-amber-600 border-amber-600 text-white'
                              : 'bg-white dark:bg-[#0D1117] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-amber-300 hover:text-amber-800 dark:hover:text-amber-300'
                          }`}
                        >
                          Missed
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (isAutoRangeCancelled && matchingRange) {
                              setEditingCancelRange(matchingRange);
                              setCancelRangeDefaultSubject(undefined);
                              setCancelRangeModalOpen(true);
                            } else {
                              onMarkClassAttendance(
                                checkInDateKey,
                                slot.id,
                                subj.code,
                                status === 'cancelled' ? null : 'cancelled'
                              );
                            }
                          }}
                          aria-pressed={status === 'cancelled'}
                          title={
                            isAutoRangeCancelled && matchingRange
                              ? `Auto-cancelled by range (${formatReadableDate(matchingRange.startDate)} – ${formatReadableDate(matchingRange.endDate)}) — click to edit range or mark Attended/Missed to override today`
                              : 'Class cancelled — excluded from attendance & creates a Revise previous topics task'
                          }
                          className={`px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                            status === 'cancelled'
                              ? 'bg-indigo-600 dark:bg-indigo-600 border-indigo-600 text-white'
                              : 'bg-white dark:bg-[#0D1117] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-indigo-300 hover:text-indigo-700 dark:hover:text-indigo-300'
                          }`}
                        >
                          Cancelled
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (isSwapping) {
                              setSwappingSlotId(null);
                            } else {
                              setSwapSubjectCode(subj.code);
                              setSwapStartSlot(slot.startSlot);
                              setSwapEndSlot(slot.endSlot);
                              setSwapWithOccupied(true);
                              setSwapEndDate(checkInDateKey);
                              setSwappingSlotId(slot.id);
                            }
                          }}
                          title="Move this class to another time slot or swap its subject"
                          aria-label={`Move or swap ${subj.name} slot`}
                          className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                            isSwapping
                              ? 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-900 dark:text-white'
                              : 'bg-white dark:bg-[#0D1117] border-slate-200 dark:border-slate-700 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                          }`}
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400 dark:text-slate-500 pl-5.5 sm:pl-0 shrink-0">
                        Advising
                      </span>
                    )}
                    </div>

                    {/* Inline Range Context / Quick Multi-Day Prompt for Cancelled Classes */}
                    {subj && status === 'cancelled' && !isSwapping && (
                      <div className="pl-5.5 flex items-center justify-between gap-2 flex-wrap text-xs">
                        {isAutoRangeCancelled && matchingRange ? (
                          <>
                            <span className="text-indigo-700 dark:text-indigo-300">
                              Auto-cancelled ({formatReadableDate(matchingRange.startDate)}
                              {matchingRange.endDate !== matchingRange.startDate
                                ? ` – ${formatReadableDate(matchingRange.endDate)}`
                                : ''}
                              {matchingRange.reason ? ` · ${matchingRange.reason}` : ''}) · Mark
                              Attended if held today
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCancelRange(matchingRange);
                                setCancelRangeDefaultSubject(undefined);
                                setCancelRangeModalOpen(true);
                              }}
                              className="font-medium text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
                            >
                              Edit range
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="text-slate-500 dark:text-slate-400">
                              Cancelled for multiple days?
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCancelRange(null);
                                setCancelRangeDefaultSubject(subj.code);
                                setCancelRangeModalOpen(true);
                              }}
                              className="font-medium text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer whitespace-nowrap"
                            >
                              Set cancelled date range →
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {/* Inline Quick Move Slot / Swap Subject Panel */}
                    {isSwapping && subj && (() => {
                      const span = Math.max(1, slot.endSlot - slot.startSlot + 1);
                      const validEnds = TIMETABLE_PERIODS.filter(
                        (p) => p.slot >= swapStartSlot && p.slot <= getSlotBlockEndCap(swapStartSlot)
                      );
                      const isSameSlot =
                        swapStartSlot === slot.startSlot && swapEndSlot === slot.endSlot;
                      const occupying = isSameSlot
                        ? []
                        : checkInSlots.filter(
                            (other) =>
                              other.id !== slot.id &&
                              other.startSlot <= swapEndSlot &&
                              swapStartSlot <= other.endSlot
                          );
                      const canSwapTwo = occupying.length === 1;

                      return (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!swapSubjectCode) return;
                            const override = createMoveOrSwapSlotOverride({
                              startDate: checkInDateKey,
                              endDate: swapEndDate || checkInDateKey,
                              sourceSlot: slot,
                              targetStartSlot: swapStartSlot,
                              targetEndSlot: swapEndSlot,
                              targetSubjectCode: swapSubjectCode,
                              swapWithOccupied: canSwapTwo && swapWithOccupied,
                              config: timetable,
                            });
                            onSaveTimetableOverride(override);
                            setSwappingSlotId(null);
                          }}
                          className="pl-5.5 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 space-y-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-slate-500 dark:text-slate-400 font-medium">
                              Move / Change:
                            </span>
                            <select
                              value={swapStartSlot}
                              onChange={(e) => {
                                const nextStart = Number(e.target.value);
                                setSwapStartSlot(nextStart);
                                setSwapEndSlot(clampEndSlotForSpan(nextStart, span));
                              }}
                              aria-label="Target start slot"
                              className="bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                            >
                              {TIMETABLE_PERIODS.map((p) => {
                                const occ = checkInSlots.find(
                                  (other) =>
                                    other.id !== slot.id &&
                                    p.slot >= other.startSlot &&
                                    p.slot <= other.endSlot
                                );
                                return (
                                  <option key={p.slot} value={p.slot}>
                                    {p.label} ({p.start})
                                    {occ
                                      ? ` · ${
                                          subjectByCode.get(occ.subjectCode)?.shortName ||
                                          occ.subjectCode
                                        }`
                                      : ' · free'}
                                  </option>
                                );
                              })}
                            </select>

                            {validEnds.length > 1 && (
                              <select
                                value={swapEndSlot}
                                onChange={(e) => setSwapEndSlot(Number(e.target.value))}
                                aria-label="Target end slot"
                                className="bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                              >
                                {validEnds.map((p) => (
                                  <option key={p.slot} value={p.slot}>
                                    to {p.label} ({p.end})
                                  </option>
                                ))}
                              </select>
                            )}

                            <select
                              value={swapSubjectCode}
                              onChange={(e) => setSwapSubjectCode(e.target.value)}
                              aria-label="Subject"
                              className="bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                            >
                              {timetable.subjects.map((s) => (
                                <option key={s.code} value={s.code}>
                                  {s.code} — {s.shortName}
                                </option>
                              ))}
                            </select>

                            <label className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                              <span>Until</span>
                              <input
                                type="date"
                                min={checkInDateKey}
                                value={swapEndDate}
                                onChange={(e) => setSwapEndDate(e.target.value)}
                                className="bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                              />
                            </label>

                            <button
                              type="submit"
                              className="px-3 py-1.5 bg-teal-700 hover:bg-teal-600 text-white font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {canSwapTwo && swapWithOccupied
                                ? 'Swap Slots'
                                : isSameSlot
                                ? 'Apply Change'
                                : 'Move Slot'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setSwappingSlotId(null)}
                              className="px-2 py-1.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>

                          {canSwapTwo && (
                            <label className="inline-flex items-center gap-1.5 text-amber-800 dark:text-amber-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={swapWithOccupied}
                                onChange={(e) => setSwapWithOccupied(e.target.checked)}
                                className="rounded accent-teal-600"
                              />
                              <span>
                                Swap places with{' '}
                                <span className="font-semibold">
                                  {subjectByCode.get(occupying[0].subjectCode)?.shortName ||
                                    occupying[0].subjectCode}
                                </span>{' '}
                                (moves it to {formatSlotTimeRange(slot.startSlot, slot.endSlot)})
                              </span>
                            </label>
                          )}
                        </form>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl px-5 py-4 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {checkInDateKey === todayKey
                    ? 'No college classes scheduled today. Attendance check-in unlocks automatically Monday–Friday.'
                    : `No college classes scheduled on ${formatReadableDate(checkInDateKey)}.`}
                </span>
                <div className="flex items-center gap-3 flex-wrap self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() =>
                      onOpenScheduleChange({ dateKey: checkInDateKey, tab: 'follow_day' })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/15 dark:hover:bg-teal-500/25 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-500/35 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>Follow another day&apos;s timetable</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenTimetable}
                    className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    Open Timetable
                  </button>
                </div>
              </div>
              {mondayPreviewSlots.length > 0 && (
                <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-slate-600 dark:text-slate-300">
                    Next up (Monday):
                  </span>
                  {mondayPreviewSlots.map((slot, idx) => {
                    const subj = subjectByCode.get(slot.subjectCode);
                    return (
                      <React.Fragment key={slot.id}>
                        {idx > 0 && (
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: subj?.color || '#64748B' }}
                          />
                          <span>
                            {subj?.shortName || slot.label}
                            {slot.isLab ? ' Lab' : ''}
                          </span>
                        </span>
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Today's Class Topics (Generated Immediately When You Mark Classes Attended) */}
      {hasAnyActiveTimetableSubjects &&
        (scheduledTodayClassTasks.length > 0 || todayTimetableSlots.length > 0) && (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Today&apos;s Class Topics
                </h2>
                {scheduledTodayClassTasks.length > 0 && (
                  <span className="text-xs font-mono tabular-nums text-teal-700 dark:text-teal-400 font-medium">
                    {scheduledTodayClassTasks.length}
                  </span>
                )}
              </div>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Attended: learn · Missed: collect notes · Cancelled: revise (30m default)
              </span>
            </div>

            {scheduledTodayClassTasks.length > 0 ? (
              <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
                {scheduledTodayClassTasks.map(renderTaskRow)}
              </div>
            ) : (
              <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                Select <span className="font-medium text-slate-700 dark:text-slate-300">Attended</span> to learn today&apos;s topic,{' '}
                <span className="font-medium text-amber-700 dark:text-amber-400">Missed</span> to collect notes &amp; catch up, or{' '}
                <span className="font-medium text-indigo-700 dark:text-indigo-400">Cancelled</span> to revise previous topics.
              </div>
            )}
          </section>
        )}

      {/* Scheduled Habits (Today) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Daily Habits &amp; Routine
          </h2>
          <button
            type="button"
            onClick={onOpenNewTask}
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add task</span>
          </button>
        </div>

        {scheduledTodayPersonalHabits.length === 0 ? (
          <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No personal habits scheduled for today
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Add a daily or custom-day habit, or resume a paused habit below.
            </p>
            <button
              type="button"
              onClick={onOpenNewTask}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white text-xs font-medium rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Habit</span>
            </button>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
            {scheduledTodayPersonalHabits.map(renderTaskRow)}
          </div>
        )}
      </section>

      {/* Projects (Individual Labels, Flexible or Scheduled, Optional Checklist Tasks) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Projects
            </h2>
            {activeProjects.length > 0 && (
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {activeProjects.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs">
            <button
              type="button"
              onClick={onOpenNewProject}
              className="inline-flex items-center gap-1 font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New project</span>
            </button>
            <button
              type="button"
              onClick={onOpenProjects}
              className="font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
            >
              Manage all
            </button>
          </div>
        </div>

        {activeProjects.length === 0 ? (
          <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Track each personal project under its own label and color — work flexibly anytime or
              every few days, with optional focusable checklist tasks.
            </div>
            <button
              type="button"
              onClick={onOpenNewProject}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-800 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Project</span>
            </button>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
            {activeProjects.map((project) => {
              const projTaskId = getProjectTaskId(project.id);
              const scheduledToday = isProjectScheduledOnDate(project, todayKey);
              const nextDate = !scheduledToday
                ? getNextProjectScheduledDate(project, todayKey)
                : null;
              const todaySecs = projectTodayStats.todaySecsByProject.get(project.id) || 0;
              const isDirectlyRunning =
                timer !== null &&
                timer.taskId === projTaskId &&
                !timer.projectChecklistItemId &&
                !timer.revisionProblemId &&
                timer.isRunning;
              const openChecklist = project.checklist.filter((c) => !c.completed);
              const isQuickAdding = quickAddProjectId === project.id;

              return (
                <div key={project.id} className="px-5 py-4 space-y-3">
                  {/* Project Main Row */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <span
                        className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: project.color }}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {project.name}
                          </span>
                          {scheduledToday && (
                            <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                              · Scheduled today
                            </span>
                          )}
                          {isDirectlyRunning && (
                            <span className="text-xs font-mono text-teal-700 dark:text-teal-400 font-medium">
                              · Running
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                          <span>{formatProjectScheduleLabel(project)}</span>
                          {nextDate && (
                            <>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-600"
                              >
                                ·
                              </span>
                              <span>Next {formatReadableDate(nextDate)}</span>
                            </>
                          )}
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">
                            Target {formatMinutesCompact(project.defaultTargetMinutes)}
                          </span>
                          {todaySecs > 0 && (
                            <>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-600"
                              >
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-teal-700 dark:text-teal-400 font-medium">
                                {formatSecondsHuman(todaySecs)} today
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 pl-5.5 sm:pl-0 flex-wrap">
                      <button
                        type="button"
                        onClick={() => onFocusProject(project.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-800 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>{isDirectlyRunning ? 'Running' : 'Focus'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onOpenManualLogProject(project.id)}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        + Log
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (isQuickAdding) {
                            setQuickAddProjectId(null);
                          } else {
                            setQuickAddProjectId(project.id);
                            setQuickChecklistTitle('');
                            setQuickChecklistTarget(project.defaultTargetMinutes || 30);
                          }
                        }}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        title="Create an optional focusable checklist task on the spot"
                      >
                        + Task
                      </button>
                    </div>
                  </div>

                  {/* Open Optional Checklist Tasks inside this project */}
                  {openChecklist.length > 0 && (
                    <div className="pl-5.5 space-y-1.5">
                      {openChecklist.map((item) => {
                        const savedSecs =
                          projectTodayStats.totalSecsByChecklistId.get(item.id) || 0;
                        const isRunningItem =
                          timer !== null &&
                          timer.taskId === projTaskId &&
                          timer.projectChecklistItemId === item.id &&
                          timer.isRunning;
                        const liveSecs =
                          timer !== null &&
                          timer.taskId === projTaskId &&
                          timer.projectChecklistItemId === item.id
                            ? elapsedSeconds
                            : 0;
                        const totalSecs = savedSecs + liveSecs;
                        const targetSecs = Math.max(60, item.targetMinutes * 60);
                        const pct = Math.min(100, Math.round((totalSecs / targetSecs) * 100));
                        const extraMins =
                          totalSecs > targetSecs
                            ? Math.floor((totalSecs - targetSecs) / 60)
                            : 0;

                        return (
                          <div
                            key={item.id}
                            className={`px-3.5 py-2.5 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                              isRunningItem
                                ? 'bg-teal-50/60 dark:bg-teal-950/20 border-teal-200 dark:border-teal-500/35'
                                : 'bg-slate-50/75 dark:bg-[#0D1117]/60 border-slate-200/75 dark:border-slate-800'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <button
                                type="button"
                                onClick={() => onToggleChecklistItem(project.id, item.id)}
                                className="mt-0.5 text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer shrink-0"
                                aria-label={`Mark ${item.title} complete`}
                              >
                                <Circle className="w-4 h-4" />
                              </button>
                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200">
                                    {item.title}
                                  </span>
                                  {isRunningItem && (
                                    <span className="text-[11px] font-mono text-teal-700 dark:text-teal-400 font-medium">
                                      · Active
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-2.5 max-w-xs">
                                  <div className="flex-1 h-1 bg-slate-200/80 dark:bg-slate-800 rounded-full overflow-hidden">
                                    <div
                                      className="h-full rounded-full transition-all duration-300"
                                      style={{ width: `${pct}%`, backgroundColor: project.color }}
                                    />
                                  </div>
                                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                    {formatMinutesCompact(totalSecs / 60)}
                                    {extraMins > 0
                                      ? ` (+${formatMinutesCompact(extraMins)})`
                                      : ` / ${formatMinutesCompact(item.targetMinutes)}`}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0 pl-6.5 sm:pl-0">
                              <button
                                type="button"
                                onClick={() => onFocusProject(project.id, item.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-white dark:bg-[#141923] hover:bg-teal-50 dark:hover:bg-teal-500/15 border border-slate-200 dark:border-slate-700 text-slate-800 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <Play className="w-3 h-3 fill-current" />
                                <span>{isRunningItem ? 'Running' : 'Focus'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenManualLogProject(project.id, item.id)}
                                className="px-2 py-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                              >
                                + Log
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* On-the-spot Checklist Task Creator */}
                  {isQuickAdding && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const clean = quickChecklistTitle.trim();
                        if (!clean) return;
                        onAddChecklistItem(project.id, clean, quickChecklistTarget, false);
                        setQuickChecklistTitle('');
                        setQuickAddProjectId(null);
                      }}
                      className="pl-5.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={quickChecklistTitle}
                        onChange={(e) => setQuickChecklistTitle(e.target.value)}
                        placeholder="Task on the spot (e.g. Design product page frontend only)..."
                        className="flex-1 bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          aria-label="Target minutes"
                          value={quickChecklistTarget}
                          onChange={(e) => setQuickChecklistTarget(Number(e.target.value))}
                          className="bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
                        >
                          {PROJECT_TARGET_OPTIONS.map((m) => (
                            <option key={m} value={m}>
                              {formatMinutesCompact(m)}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          disabled={!quickChecklistTitle.trim()}
                          className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-800 dark:text-slate-200 text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          Add
                        </button>
                        <button
                          type="button"
                          disabled={!quickChecklistTitle.trim()}
                          onClick={() => {
                            const clean = quickChecklistTitle.trim();
                            if (!clean) return;
                            onAddChecklistItem(project.id, clean, quickChecklistTarget, true);
                            setQuickChecklistTitle('');
                            setQuickAddProjectId(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-xs font-medium rounded-lg cursor-pointer whitespace-nowrap"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Add &amp; Focus</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* One-Time Tasks */}
      {oneTimeTasks.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            One-Time Tasks
          </h2>
          <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
            {oneTimeTasks.map(renderTaskRow)}
          </div>
        </section>
      )}

      {/* Off Today & On Break Habits */}
      {offOrPausedHabits.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Coffee className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
              <h2 className="text-base font-semibold text-slate-700 dark:text-slate-300">
                Off Today &amp; On Break
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
                {offOrPausedHabits.length}
              </span>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Not counted in today&apos;s targets
            </span>
          </div>

          <div className="bg-white/75 dark:bg-[#141923]/75 border border-slate-200/80 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
            {offOrPausedHabits.map((task) => {
              const taskColor = getTaskColor(task);
              const nextDate = !task.paused ? getNextScheduledDate(task, todayKey) : null;

              return (
                <div
                  key={task.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 opacity-75"
                        style={{ backgroundColor: taskColor }}
                      />
                      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                        {task.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap pl-4.5">
                      <span>{formatScheduleLabel(task)}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      {task.paused ? (
                        <span className="text-amber-700 dark:text-amber-400 font-medium">
                          On break
                          {task.pausedSince ? ` since ${formatReadableDate(task.pausedSince)}` : ''}
                        </span>
                      ) : (
                        <span>
                          Off today{nextDate ? ` · Next ${formatReadableDate(nextDate)}` : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pl-4.5 sm:pl-0">
                    {task.paused ? (
                      <button
                        type="button"
                        onClick={() => onTogglePauseTask(task.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/15 dark:hover:bg-teal-500/25 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-500/30 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Resume Habit</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onClearRevisionFocus();
                          onSelectTask(task.id, todayKey);
                          onStartTimer(task.id, todayKey);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Bonus Session</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenEditTask(task)}
                      className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                      title="Edit schedule"
                      aria-label={`Edit ${task.title}`}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Today's Logged Sessions */}
      {todaySessions.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Logged Today
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {todaySessions.length} {todaySessions.length === 1 ? 'session' : 'sessions'}
            </span>
          </div>

          <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
            {todaySessions.map((session) => (
              <div
                key={session.id}
                className="px-5 py-3.5 flex items-center justify-between gap-4 text-sm"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {session.taskTitle}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2 mt-0.5 flex-wrap">
                    <span>{session.category}</span>
                    {session.forDate && session.forDate !== session.date && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span className="text-amber-700 dark:text-amber-400">
                          Catch-up for {formatReadableDate(session.forDate)}
                        </span>
                      </>
                    )}
                    {session.note && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span className="truncate">{session.note}</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 font-mono tabular-nums text-xs font-medium text-teal-700 dark:text-teal-400 shrink-0">
                  <Clock className="w-3.5 h-3.5" />
                  <span>{formatSecondsHuman(session.durationSeconds)}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {/* Cancel Class Date Range Modal */}
      <CancellationRangeModal
        open={cancelRangeModalOpen}
        timetable={timetable}
        initialRange={editingCancelRange}
        defaultSubjectCode={cancelRangeDefaultSubject}
        defaultDateKey={checkInDateKey}
        onClose={() => {
          setCancelRangeModalOpen(false);
          setEditingCancelRange(null);
        }}
        onSave={onSaveCancellationRange}
        onDelete={onDeleteCancellationRange}
      />
    </div>
  );
};
