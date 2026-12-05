import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Edit2,
  Flag,
  FolderKanban,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  DeadlineItem,
  LeetCodeProblem,
  ProjectItem,
  StudySession,
  StudyTask,
  TimetableConfig,
} from '../types/study';
import {
  addDaysToDateKey,
  formatMinutesCompact,
  formatMonthDay,
  formatReadableDate,
  formatScheduleLabel,
  formatSecondsHuman,
  getDateKey,
  getDaysDifference,
  getTaskColor,
  isRecurringTask,
  isTaskScheduledOnDate,
} from '../utils/storage';
import {
  calculateSemesterScheduledStats,
  calculateSubjectAttendance,
  formatSlotTimeRange,
  getActiveCancellationRangesForDate,
  getDefaultSemesterStartDate,
  getEffectiveSlotsForDate,
  getMatchingCancellationRange,
} from '../utils/timetable';
import {
  formatProjectScheduleLabel,
  getProjectTaskId,
  isProjectScheduledOnDate,
  isProjectSession,
} from '../utils/projects';
import { DEADLINE_TYPE_META, getDeadlineCountdown } from '../utils/deadlines';
import { ScheduleOverrideModalTab } from '../components/TemporaryOverrideModal';

interface CalendarViewProps {
  tasks: StudyTask[];
  projects: ProjectItem[];
  deadlines: DeadlineItem[];
  sessions: StudySession[];
  leetcodeProblems: LeetCodeProblem[];
  timetable: TimetableConfig;
  attendanceRecords: AttendanceRecord[];
  selectedDate: string;
  onSelectDate: (dateKey: string) => void;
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
  onToggleCompleteDate: (taskId: string, dateKey: string) => void;
  onFocusTaskOnDate: (taskId: string, dateKey: string) => void;
  onFocusProject: (projectId: string, checklistItemId?: string) => void;
  onSelectRevisionProblem: (problem: LeetCodeProblem) => void;
  onOpenManualLog: (taskId: string, forDate?: string) => void;
  onUpdateClassTopic: (taskId: string, dateKey: string, topic: string) => void;
  onUpdateSemesterStartDate: (startDate: string) => void;
  onOpenTimetable: () => void;
  onOpenScheduleChange: (options?: {
    dateKey?: string;
    tab?: ScheduleOverrideModalTab;
    sourceSlotId?: string;
  }) => void;
  onDeleteTimetableOverride: (overrideId: string) => void;
  onOpenNewDeadline: (defaultDate?: string) => void;
  onOpenEditDeadline: (item: DeadlineItem) => void;
  onToggleDeadlineComplete: (deadlineId: string) => void;
  onDeleteDeadline: (deadlineId: string) => void;
}

type TaskPanelFilter = 'all' | 'classes' | 'habits' | 'revisions';
type LogPanelFilter = 'all' | 'learning' | 'projects';
type SlotBarState = 'attended' | 'absent' | 'cancelled' | 'unmarked' | 'upcoming';

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function parseDateParts(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.split('-').map(Number);
  return {
    year: y || new Date().getFullYear(),
    month: (m || 1) - 1,
    day: d || 1,
  };
}

function buildMonthGridDates(
  year: number,
  month: number
): { dateKey: string; inMonth: boolean; isWeekend: boolean }[] {
  const firstOfMonth = new Date(year, month, 1);
  // Monday = 0 ... Sunday = 6
  const startWeekdayMon = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = startWeekdayMon + daysInMonth > 35 ? 42 : 35;

  const cells: { dateKey: string; inMonth: boolean; isWeekend: boolean }[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const cellDate = new Date(year, month, 1 - startWeekdayMon + i);
    const dayOfWeek = cellDate.getDay();
    cells.push({
      dateKey: getDateKey(cellDate),
      inMonth: cellDate.getMonth() === month,
      isWeekend: dayOfWeek === 0 || dayOfWeek === 6,
    });
  }
  return cells;
}

function formatDateHeadingParts(dateKey: string): {
  dayPadded: string;
  weekday: string;
  monthYear: string;
} {
  const { year, month, day } = parseDateParts(dateKey);
  const dt = new Date(year, month, day);
  return {
    dayPadded: String(day).padStart(2, '0'),
    weekday: dt.toLocaleDateString('en-US', { weekday: 'long' }),
    monthYear: dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
  };
}

function formatRelativeDayTag(dateKey: string, todayKey: string): string {
  const diff = getDaysDifference(dateKey, todayKey);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff === -1) return 'Tomorrow';
  if (diff > 1) return `${diff} days ago`;
  return `In ${Math.abs(diff)} days`;
}

export const CalendarView: React.FC<CalendarViewProps> = ({
  tasks,
  projects,
  deadlines,
  sessions,
  leetcodeProblems,
  timetable,
  attendanceRecords,
  selectedDate,
  onSelectDate,
  onMarkClassAttendance,
  onMarkAllDayStatus,
  onToggleCompleteDate,
  onFocusTaskOnDate,
  onFocusProject,
  onSelectRevisionProblem,
  onOpenManualLog,
  onUpdateClassTopic,
  onUpdateSemesterStartDate,
  onOpenTimetable,
  onOpenScheduleChange,
  onDeleteTimetableOverride,
  onOpenNewDeadline,
  onOpenEditDeadline,
  onToggleDeadlineComplete,
  onDeleteDeadline,
}) => {
  const todayKey = getDateKey();
  const semesterStartDate = timetable.semesterStartDate || getDefaultSemesterStartDate(todayKey);

  const initialParts = parseDateParts(selectedDate);
  const [viewYear, setViewYear] = useState<number>(initialParts.year);
  const [viewMonth, setViewMonth] = useState<number>(initialParts.month);
  const [taskFilter, setTaskFilter] = useState<TaskPanelFilter>('all');
  const [logFilter, setLogFilter] = useState<LogPanelFilter>('all');
  const [editingTopicTaskId, setEditingTopicTaskId] = useState<string | null>(null);
  const [topicDraft, setTopicDraft] = useState<string>('');

  // Keep visible month synced whenever selectedDate changes externally
  useEffect(() => {
    const { year, month } = parseDateParts(selectedDate);
    setViewYear(year);
    setViewMonth(month);
    setEditingTopicTaskId(null);
  }, [selectedDate]);

  const monthHeading = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewYear, viewMonth]);

  const shortMonthName = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
      month: 'short',
    });
  }, [viewYear, viewMonth]);

  const viewMonthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  const gridCells = useMemo(
    () => buildMonthGridDates(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const subjectByCode = useMemo(
    () => new Map(timetable.subjects.map((s) => [s.code, s])),
    [timetable.subjects]
  );

  const projectTaskIdSet = useMemo(() => {
    const set = new Set<string>();
    for (const p of projects) set.add(getProjectTaskId(p.id));
    for (const t of tasks) {
      if (t.source === 'project') set.add(t.id);
    }
    return set;
  }, [projects, tasks]);

  const attendanceByDateAndSlot = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const r of attendanceRecords) {
      map.set(`${r.date}__${r.slotId}`, r);
    }
    return map;
  }, [attendanceRecords]);

  const subjectAttendanceMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateSubjectAttendance>>();
    for (const s of timetable.subjects) {
      map.set(s.code, calculateSubjectAttendance(s.code, attendanceRecords));
    }
    return map;
  }, [timetable.subjects, attendanceRecords]);

  const semesterStats = useMemo(
    () => calculateSemesterScheduledStats(timetable, attendanceRecords, todayKey),
    [timetable, attendanceRecords, todayKey]
  );

  // Study seconds logged by calendar date (split between learning and projects)
  const loggedSplitByDate = useMemo(() => {
    const map = new Map<string, { total: number; learning: number; projects: number }>();
    for (const s of sessions) {
      const entry = map.get(s.date) || { total: 0, learning: 0, projects: 0 };
      entry.total += s.durationSeconds;
      if (isProjectSession(s, projectTaskIdSet)) {
        entry.projects += s.durationSeconds;
      } else {
        entry.learning += s.durationSeconds;
      }
      map.set(s.date, entry);
    }
    return map;
  }, [sessions, projectTaskIdSet]);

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

  // LeetCode revision counts per due date
  const revisionsDueByDate = useMemo(() => {
    const map = new Map<string, LeetCodeProblem[]>();
    for (const p of leetcodeProblems) {
      const list = map.get(p.nextReviewDate) || [];
      list.push(p);
      map.set(p.nextReviewDate, list);
    }
    return map;
  }, [leetcodeProblems]);

  const projectById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  // Exams & Deadlines grouped by due date
  const deadlinesByDate = useMemo(() => {
    const map = new Map<string, DeadlineItem[]>();
    for (const d of deadlines) {
      const list = map.get(d.dueDate) || [];
      list.push(d);
      map.set(d.dueDate, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => Number(a.completed) - Number(b.completed) || a.title.localeCompare(b.title));
    }
    return map;
  }, [deadlines]);

  // Monthly overview metrics for the currently displayed month
  const monthSummary = useMemo(() => {
    let totalStudiedSeconds = 0;
    let learningSeconds = 0;
    let projectSeconds = 0;
    const activeStudyDates = new Set<string>();
    for (const s of sessions) {
      if (s.date.startsWith(viewMonthPrefix)) {
        totalStudiedSeconds += s.durationSeconds;
        if (isProjectSession(s, projectTaskIdSet)) {
          projectSeconds += s.durationSeconds;
        } else {
          learningSeconds += s.durationSeconds;
        }
        if (s.durationSeconds >= 60) activeStudyDates.add(s.date);
      }
    }

    let attended = 0;
    let absent = 0;
    let cancelled = 0;
    for (const r of attendanceRecords) {
      if (!r.date.startsWith(viewMonthPrefix)) continue;
      if (r.status === 'attended') attended += 1;
      else if (r.status === 'absent') absent += 1;
      else if (r.status === 'cancelled') cancelled += 1;
    }
    const conducted = attended + absent;
    const attendancePct = conducted > 0 ? Math.round((attended / conducted) * 100) : null;

    let completedTasksCount = 0;
    for (const t of tasks) {
      if (t.archived) continue;
      for (const d of t.completedDates) {
        if (d.startsWith(viewMonthPrefix)) completedTasksCount += 1;
      }
    }

    return {
      totalStudiedSeconds,
      learningSeconds,
      projectSeconds,
      activeStudyDays: activeStudyDates.size,
      attended,
      conducted,
      cancelled,
      attendancePct,
      completedTasksCount,
    };
  }, [sessions, attendanceRecords, tasks, viewMonthPrefix, projectTaskIdSet]);

  // Precompute metadata for every visible cell in the current month grid
  const cellMetaMap = useMemo(() => {
    const map = new Map<
      string,
      {
        trackableSlotsCount: number;
        unmarkedCount: number;
        attendedCount: number;
        absentCount: number;
        cancelledCount: number;
        slotBars: SlotBarState[];
        hasCancelRange: boolean;
        hasOverride: boolean;
        loggedSeconds: number;
        learningSeconds: number;
        projectSeconds: number;
        revisionsDueCount: number;
        openDeadlinesCount: number;
        deadlinePreviewLabel: string;
        deadlineTitles: string;
      }
    >();

    for (const cell of gridCells) {
      const d = cell.dateKey;
      const { slots, activeOverrides } = getEffectiveSlotsForDate(d, timetable);
      const trackableSlots = slots.filter((sl) => subjectByCode.has(sl.subjectCode));
      const slotBars: SlotBarState[] = [];

      let unmarkedCount = 0;
      let attendedCount = 0;
      let absentCount = 0;
      let cancelledCount = 0;

      const isWithinSemesterPastOrToday = d >= semesterStartDate && d <= todayKey;
      const isFutureDay = d > todayKey;

      for (const sl of trackableSlots) {
        const rec = attendanceByDateAndSlot.get(`${d}__${sl.id}`);
        if (rec) {
          if (rec.status === 'attended') {
            attendedCount += 1;
            slotBars.push('attended');
          } else if (rec.status === 'absent') {
            absentCount += 1;
            slotBars.push('absent');
          } else if (rec.status === 'cancelled') {
            cancelledCount += 1;
            slotBars.push('cancelled');
          }
        } else if (isWithinSemesterPastOrToday) {
          unmarkedCount += 1;
          slotBars.push('unmarked');
        } else if (isFutureDay && d >= semesterStartDate) {
          const matchingRange = getMatchingCancellationRange(d, sl, timetable);
          slotBars.push(matchingRange ? 'cancelled' : 'upcoming');
        }
      }

      const activeRanges = getActiveCancellationRangesForDate(d, timetable);
      const daySplit = loggedSplitByDate.get(d);
      const dayOpenDeadlines = (deadlinesByDate.get(d) || []).filter((item) => !item.completed);
      const deadlinePreviewLabel =
        dayOpenDeadlines.length === 1
          ? DEADLINE_TYPE_META[dayOpenDeadlines[0].type].shortLabel
          : dayOpenDeadlines.length > 1
          ? `${dayOpenDeadlines.length} due`
          : '';
      const deadlineTitles = dayOpenDeadlines
        .map((item) => `${DEADLINE_TYPE_META[item.type].label}: ${item.title}`)
        .join(' · ');

      map.set(d, {
        trackableSlotsCount: trackableSlots.length,
        unmarkedCount,
        attendedCount,
        absentCount,
        cancelledCount,
        slotBars,
        hasCancelRange: activeRanges.length > 0,
        hasOverride: activeOverrides.length > 0,
        loggedSeconds: daySplit?.total || 0,
        learningSeconds: daySplit?.learning || 0,
        projectSeconds: daySplit?.projects || 0,
        revisionsDueCount: (revisionsDueByDate.get(d) || []).length,
        openDeadlinesCount: dayOpenDeadlines.length,
        deadlinePreviewLabel,
        deadlineTitles,
      });
    }

    return map;
  }, [
    gridCells,
    timetable,
    subjectByCode,
    semesterStartDate,
    todayKey,
    attendanceByDateAndSlot,
    loggedSplitByDate,
    revisionsDueByDate,
    deadlinesByDate,
  ]);

  // Selected day inspector data
  const isSelectedFuture = selectedDate > todayKey;
  const isSelectedBeforeSemester = selectedDate < semesterStartDate;
  const selectedDateHeading = useMemo(
    () => formatDateHeadingParts(selectedDate),
    [selectedDate]
  );

  const selectedDayEffective = useMemo(
    () => getEffectiveSlotsForDate(selectedDate, timetable),
    [selectedDate, timetable]
  );
  const selectedDaySlots = selectedDayEffective.slots;
  const selectedDayOverrides = selectedDayEffective.activeOverrides;

  const selectedDayCancelRanges = useMemo(
    () => getActiveCancellationRangesForDate(selectedDate, timetable),
    [selectedDate, timetable]
  );

  const unmarkedSelectedSlots = useMemo(() => {
    if (isSelectedFuture) return [];
    return selectedDaySlots.filter(
      (slot) =>
        subjectByCode.has(slot.subjectCode) &&
        !attendanceByDateAndSlot.has(`${selectedDate}__${slot.id}`)
    );
  }, [isSelectedFuture, selectedDaySlots, subjectByCode, attendanceByDateAndSlot, selectedDate]);

  // Class study tasks generated for selectedDate
  const selectedDayClassTasks = useMemo(() => {
    return tasks
      .filter(
        (t) =>
          !t.archived &&
          t.source === 'timetable' &&
          Array.isArray(t.scheduledDates) &&
          t.scheduledDates.includes(selectedDate)
      )
      .sort((a, b) => {
        const aSlot = selectedDaySlots.find((s) => s.subjectCode === (a.courseCode || a.category));
        const bSlot = selectedDaySlots.find((s) => s.subjectCode === (b.courseCode || b.category));
        return (aSlot?.startSlot ?? 99) - (bSlot?.startSlot ?? 99);
      });
  }, [tasks, selectedDate, selectedDaySlots]);

  // Repeating manual habits scheduled on selectedDate
  const selectedDayManualHabits = useMemo(() => {
    return tasks.filter(
      (t) =>
        !t.archived &&
        t.source !== 'timetable' &&
        t.source !== 'project' &&
        isRecurringTask(t) &&
        isTaskScheduledOnDate(t, selectedDate)
    );
  }, [tasks, selectedDate]);

  // Projects scheduled on selectedDate or worked on selectedDate
  const selectedDayProjects = useMemo(() => {
    const workedTaskIds = new Set<string>();
    for (const s of sessions) {
      if (s.date === selectedDate || s.forDate === selectedDate) {
        workedTaskIds.add(s.taskId);
      }
    }
    return projects.filter((p) => {
      const projTaskId = getProjectTaskId(p.id);
      if (workedTaskIds.has(projTaskId)) return true;
      return p.status === 'active' && isProjectScheduledOnDate(p, selectedDate);
    });
  }, [projects, sessions, selectedDate]);

  // One-time tasks relevant to selectedDate
  const selectedDayOneTimeTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (t.archived || t.repeat !== 'once') return false;
      if (t.completedDates.includes(selectedDate)) return true;
      return selectedDate === todayKey && t.completedDates.length === 0;
    });
  }, [tasks, selectedDate, todayKey]);

  // LeetCode revisions due on selectedDate
  const selectedDayRevisions = useMemo(() => {
    if (selectedDate === todayKey) {
      return leetcodeProblems
        .filter((p) => p.nextReviewDate <= todayKey)
        .sort((a, b) => a.nextReviewDate.localeCompare(b.nextReviewDate));
    }
    return (revisionsDueByDate.get(selectedDate) || []).sort((a, b) =>
      a.problemNumber.localeCompare(b.problemNumber)
    );
  }, [leetcodeProblems, revisionsDueByDate, selectedDate, todayKey]);

  // Exams & Deadlines due on selectedDate
  const selectedDayDeadlines = useMemo(
    () => deadlinesByDate.get(selectedDate) || [],
    [deadlinesByDate, selectedDate]
  );

  // Sessions logged on selectedDate (or explicitly credited to selectedDate)
  const selectedDaySessions = useMemo(() => {
    return sessions
      .filter((s) => s.date === selectedDate || s.forDate === selectedDate)
      .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
  }, [sessions, selectedDate]);

  const selectedDayTimeSplit = useMemo(() => {
    let learning = 0;
    let project = 0;
    for (const s of selectedDaySessions) {
      if (isProjectSession(s, projectTaskIdSet)) {
        project += s.durationSeconds;
      } else {
        learning += s.durationSeconds;
      }
    }
    const total = learning + project;
    return {
      learning,
      project,
      total,
      learningPct: total > 0 ? Math.round((learning / total) * 100) : 0,
      projectPct: total > 0 ? Math.round((project / total) * 100) : 0,
    };
  }, [selectedDaySessions, projectTaskIdSet]);

  const visibleSessions = useMemo(() => {
    if (logFilter === 'learning') {
      return selectedDaySessions.filter((s) => !isProjectSession(s, projectTaskIdSet));
    }
    if (logFilter === 'projects') {
      return selectedDaySessions.filter((s) => isProjectSession(s, projectTaskIdSet));
    }
    return selectedDaySessions;
  }, [selectedDaySessions, logFilter, projectTaskIdSet]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToday = () => {
    const { year, month } = parseDateParts(todayKey);
    setViewYear(year);
    setViewMonth(month);
    onSelectDate(todayKey);
  };

  const handleStepDay = (delta: number) => {
    onSelectDate(addDaysToDateKey(selectedDate, delta));
  };

  const habitsAndProjectsCount =
    selectedDayManualHabits.length +
    selectedDayProjects.length +
    selectedDayOneTimeTasks.length;

  const totalTasksOnSelectedDate =
    selectedDayClassTasks.length + habitsAndProjectsCount + selectedDayRevisions.length;

  const showClassTasks = taskFilter === 'all' || taskFilter === 'classes';
  const showHabitsAndProjects = taskFilter === 'all' || taskFilter === 'habits';
  const showRevisions = taskFilter === 'all' || taskFilter === 'revisions';

  const visibleTaskItemsCount =
    (showClassTasks ? selectedDayClassTasks.length : 0) +
    (showHabitsAndProjects ? habitsAndProjectsCount : 0) +
    (showRevisions ? selectedDayRevisions.length : 0);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Calendar
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Select any date to mark class attendance, inspect daily tasks, and track learning vs. project hours.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <label className="inline-flex items-center gap-2 px-3 py-2 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-600 dark:text-slate-300">
            <span className="font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Semester start
            </span>
            <input
              type="date"
              value={semesterStartDate}
              max={todayKey}
              onChange={(e) => {
                if (e.target.value) onUpdateSemesterStartDate(e.target.value);
              }}
              aria-label="Semester start date"
              className="bg-transparent font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 focus:outline-none cursor-pointer"
            />
          </label>

          <button
            type="button"
            onClick={onOpenTimetable}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 hover:border-teal-300 dark:hover:border-teal-500/40 hover:text-teal-700 dark:hover:text-teal-400 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Full Timetable
          </button>
        </div>
      </div>

      {/* 4-Column Monthly Overview Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y lg:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Logged ({shortMonthName})
          </div>
          <div className="text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatSecondsHuman(monthSummary.totalStudiedSeconds)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Learn {formatSecondsHuman(monthSummary.learningSeconds)} · Proj{' '}
            {formatSecondsHuman(monthSummary.projectSeconds)}
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Attendance ({shortMonthName})
          </div>
          <div
            className={`text-xl sm:text-2xl font-semibold font-mono tabular-nums ${
              monthSummary.attendancePct === null
                ? 'text-slate-400 dark:text-slate-500'
                : monthSummary.attendancePct >= 75
                ? 'text-teal-700 dark:text-teal-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {monthSummary.attendancePct !== null ? `${monthSummary.attendancePct}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {monthSummary.conducted > 0
              ? `${monthSummary.attended}/${monthSummary.conducted} attended${
                  monthSummary.cancelled > 0 ? ` · ${monthSummary.cancelled} cancelled` : ''
                }`
              : monthSummary.cancelled > 0
              ? `${monthSummary.cancelled} cancelled`
              : 'No classes marked yet'}
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tasks Done ({shortMonthName})
          </div>
          <div className="text-xl sm:text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {monthSummary.completedTasksCount}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {monthSummary.activeStudyDays} active{' '}
            {monthSummary.activeStudyDays === 1 ? 'day' : 'days'}
          </div>
        </div>

        <div className="p-4 sm:p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pending Check-Ins
          </div>
          <div
            className={`text-xl sm:text-2xl font-semibold font-mono tabular-nums ${
              semesterStats.unmarkedCount > 0
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-teal-700 dark:text-teal-400'
            }`}
          >
            {semesterStats.unmarkedCount}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {semesterStats.unmarkedCount > 0 && semesterStats.unmarkedDates[0] ? (
              <button
                type="button"
                onClick={() => onSelectDate(semesterStats.unmarkedDates[0])}
                className="font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
              >
                Jump to {formatReadableDate(semesterStats.unmarkedDates[0])} →
              </button>
            ) : (
              <span>All caught up since {formatMonthDay(semesterStartDate)}</span>
            )}
          </div>
        </div>
      </section>

      {/* Slim Unmarked Dates Quick-Jump Strip */}
      {semesterStats.unmarkedDates.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-2.5 bg-amber-50/75 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-500/30 rounded-xl text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <span className="font-mono tabular-nums font-semibold">
                {semesterStats.unmarkedCount}
              </span>{' '}
              unmarked {semesterStats.unmarkedCount === 1 ? 'class' : 'classes'} across{' '}
              <span className="font-mono tabular-nums font-medium">
                {semesterStats.unmarkedDates.length}
              </span>{' '}
              {semesterStats.unmarkedDates.length === 1 ? 'day' : 'days'} since{' '}
              {formatMonthDay(semesterStartDate)} (
              <span className="font-mono tabular-nums">
                {semesterStats.markedCount}/{semesterStats.totalScheduled}
              </span>{' '}
              marked)
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap pl-6 sm:pl-0 shrink-0">
            {semesterStats.unmarkedDates.slice(0, 4).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onSelectDate(d)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  selectedDate === d
                    ? 'bg-amber-600 text-white'
                    : 'bg-white dark:bg-[#141923] border border-amber-300/90 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-900/30'
                }`}
              >
                {formatReadableDate(d)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Row 1: Equal-Height Side-by-Side — Month Calendar (Left) + Selected Day Classes (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Spacious Month Calendar Matrix */}
        <section className="lg:col-span-7 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
          {/* Month Controls Bar */}
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {monthHeading}
            </h2>

            <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-[#0D1117] border border-slate-200/80 dark:border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleJumpToday}
                className="px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                Today
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                className="p-1.5 rounded-md text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-[#10151E] shrink-0">
            {WEEKDAY_HEADERS.map((day, idx) => (
              <div
                key={day}
                className={`py-2.5 text-center text-xs font-medium ${
                  idx >= 5
                    ? 'text-slate-400 dark:text-slate-500'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {day}
              </div>
            ))}
          </div>

          {/* Crisp Hairline Matrix Grid */}
          <div className="grid grid-cols-7 gap-px bg-slate-200/75 dark:bg-slate-800/80 flex-1">
            {gridCells.map((cell) => {
              const d = cell.dateKey;
              const dayNum = Number(d.slice(8, 10));
              const isToday = d === todayKey;
              const isSelected = d === selectedDate;
              const isStart = d === semesterStartDate;
              const meta = cellMetaMap.get(d);
              const showClassBars =
                Boolean(meta && meta.slotBars.length > 0 && d >= semesterStartDate);

              let cellBg = 'bg-white dark:bg-[#141923] hover:bg-slate-50/90 dark:hover:bg-[#1A2130]';
              if (isSelected) {
                cellBg = 'bg-teal-50/75 dark:bg-teal-950/35';
              } else if (!cell.inMonth) {
                cellBg =
                  'bg-slate-50/85 dark:bg-[#0E121A] hover:bg-slate-100/70 dark:hover:bg-[#141923]';
              } else if (cell.isWeekend) {
                cellBg =
                  'bg-slate-50/45 dark:bg-[#111620] hover:bg-slate-50 dark:hover:bg-[#181F2C]';
              }

              let classSubLabel = '';
              if (meta && showClassBars) {
                if (meta.unmarkedCount > 0) {
                  classSubLabel = `${meta.unmarkedCount} unmarked`;
                } else if (d > todayKey) {
                  classSubLabel = `${meta.trackableSlotsCount} ${
                    meta.trackableSlotsCount === 1 ? 'class' : 'classes'
                  }`;
                } else if (
                  meta.cancelledCount > 0 &&
                  meta.attendedCount === 0 &&
                  meta.absentCount === 0
                ) {
                  classSubLabel = 'Cancelled';
                } else if (meta.attendedCount + meta.absentCount > 0) {
                  classSubLabel = `${meta.attendedCount}/${
                    meta.attendedCount + meta.absentCount
                  } attended`;
                }
              }

              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSelectDate(d)}
                  className={`relative min-h-[82px] sm:min-h-[94px] p-2 sm:p-2.5 text-left flex flex-col justify-between transition-colors cursor-pointer focus-visible:z-20 ${cellBg} ${
                    isSelected
                      ? 'ring-2 ring-inset ring-teal-600 dark:ring-teal-400 z-10'
                      : ''
                  }`}
                >
                  {/* Top Row: Day Number + Actionable Cue */}
                  <div className="flex items-start justify-between gap-1">
                    <span
                      className={`text-xs sm:text-[13px] font-mono tabular-nums leading-none inline-flex items-center justify-center ${
                        isToday
                          ? 'w-6 h-6 -ml-0.5 -mt-0.5 rounded-md bg-teal-700 dark:bg-teal-500 text-white font-semibold'
                          : !cell.inMonth
                          ? 'text-slate-300 dark:text-slate-600'
                          : isSelected
                          ? 'text-teal-900 dark:text-teal-200 font-semibold'
                          : 'text-slate-700 dark:text-slate-200 font-medium'
                      }`}
                    >
                      {dayNum}
                    </span>

                    <div className="flex items-center gap-1 shrink-0">
                      {isStart && (
                        <span className="text-[10px] font-medium text-teal-700 dark:text-teal-400 leading-none">
                          Start
                        </span>
                      )}
                      {!isStart && meta && meta.unmarkedCount > 0 && (
                        <span
                          className="w-2 h-2 rounded-full bg-amber-500 dark:bg-amber-400"
                          title={`${meta.unmarkedCount} unmarked ${
                            meta.unmarkedCount === 1 ? 'class' : 'classes'
                          }`}
                        />
                      )}
                      {meta && meta.hasCancelRange && !meta.unmarkedCount && (
                        <span
                          className="w-2 h-2 rounded-full bg-indigo-500 dark:bg-indigo-400"
                          title="Cancelled class range active"
                        />
                      )}
                    </div>
                  </div>

                  {/* Middle: Segmented Class Attendance Bar */}
                  <div className="my-1 space-y-1">
                    {showClassBars && meta && (
                      <>
                        <div
                          className={`flex items-center gap-0.5 w-full ${
                            !cell.inMonth ? 'opacity-45' : ''
                          }`}
                          aria-hidden="true"
                        >
                          {meta.slotBars.map((barState, idx) => (
                            <span
                              key={`${d}-b-${idx}`}
                              className={`h-1.5 flex-1 rounded-full ${
                                barState === 'attended'
                                  ? 'bg-teal-600 dark:bg-teal-400'
                                  : barState === 'absent'
                                  ? 'bg-amber-500 dark:bg-amber-400'
                                  : barState === 'cancelled'
                                  ? 'bg-indigo-500 dark:bg-indigo-400'
                                  : barState === 'unmarked'
                                  ? 'bg-amber-300/80 dark:bg-amber-500/35'
                                  : 'bg-slate-200 dark:bg-slate-700/80'
                              }`}
                            />
                          ))}
                        </div>
                        {classSubLabel && (
                          <div
                            className={`hidden sm:block text-[10px] leading-tight truncate ${
                              meta.unmarkedCount > 0
                                ? 'text-amber-700 dark:text-amber-400 font-medium'
                                : meta.absentCount > 0 && meta.attendedCount === 0
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                            } ${!cell.inMonth ? 'opacity-50' : ''}`}
                          >
                            {classSubLabel}
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Bottom Row: Logged Time, Deadlines & Revisions */}
                  <div className="min-h-[14px] flex items-end justify-between gap-1">
                    {meta && meta.loggedSeconds > 0 ? (
                      <span
                        className="text-[11px] font-mono tabular-nums font-medium text-teal-700 dark:text-teal-400 leading-none"
                        title={`Learning ${formatMinutesCompact(
                          meta.learningSeconds / 60
                        )} · Projects ${formatMinutesCompact(meta.projectSeconds / 60)}`}
                      >
                        {formatMinutesCompact(meta.loggedSeconds / 60)}
                      </span>
                    ) : (
                      <span />
                    )}

                    <div className="flex items-center gap-1.5 shrink-0">
                      {meta && meta.openDeadlinesCount > 0 && (
                        <span
                          className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-700 dark:text-rose-400 leading-none"
                          title={meta.deadlineTitles}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 dark:bg-rose-400 shrink-0" />
                          <span className="hidden sm:inline">{meta.deadlinePreviewLabel}</span>
                          <span className="sm:hidden font-mono">{meta.openDeadlinesCount}d</span>
                        </span>
                      )}
                      {meta && meta.revisionsDueCount > 0 && (
                        <span
                          className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 leading-none"
                          title={`${meta.revisionsDueCount} LeetCode revision(s) due`}
                        >
                          {meta.revisionsDueCount}r
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Clean Unboxed Bar Legend */}
          <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#10151E] flex items-center justify-between gap-4 flex-wrap text-xs text-slate-500 dark:text-slate-400 shrink-0">
            <div className="flex items-center gap-4 flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-1.5 rounded-full bg-teal-600 dark:bg-teal-400" />
                <span>Attended</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-1.5 rounded-full bg-amber-500 dark:bg-amber-400" />
                <span>Missed</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400" />
                <span>Cancelled</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                <span>Scheduled</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-rose-500 dark:bg-rose-400" />
                <span>Deadline</span>
              </span>
            </div>

            <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
              Nr = LC revisions due
            </span>
          </div>
        </section>

        {/* Right: Equal-Height Selected Date + Classes & Attendance Panel (Never Overhangs Calendar) */}
        <section className="lg:col-span-5 lg:h-0 lg:min-h-full bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
          {/* Editorial Date Header (Fixed at Top of Panel) */}
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 space-y-3 shrink-0">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-baseline gap-3 min-w-0">
                <span className="text-3xl font-bold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100 leading-none shrink-0">
                  {selectedDateHeading.dayPadded}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs flex-wrap">
                    <span className="font-medium text-teal-700 dark:text-teal-400">
                      {formatRelativeDayTag(selectedDate, todayKey)}
                    </span>
                    {selectedDate === semesterStartDate && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          Semester Start
                        </span>
                      </>
                    )}
                    {isSelectedBeforeSemester && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-400 dark:text-slate-500">
                          Before Sem Start
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {selectedDateHeading.weekday}, {selectedDateHeading.monthYear}
                  </h2>
                </div>
              </div>

              {/* Day-by-Day Stepper */}
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-[#0D1117] border border-slate-200/80 dark:border-slate-800 rounded-lg shrink-0">
                <button
                  type="button"
                  onClick={() => handleStepDay(-1)}
                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  aria-label="Previous day"
                  title="Previous day"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStepDay(1)}
                  className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  aria-label="Next day"
                  title="Next day"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Clean Inline Day Summary Line (Separated Learning vs Projects) */}
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap font-mono tabular-nums">
              <span>
                {selectedDaySlots.length}{' '}
                <span className="font-sans">
                  {selectedDaySlots.length === 1 ? 'class' : 'classes'}
                </span>
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                ·
              </span>
              <span>
                {totalTasksOnSelectedDate}{' '}
                <span className="font-sans">
                  {totalTasksOnSelectedDate === 1 ? 'task' : 'tasks'}
                </span>
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                ·
              </span>
              <span
                className={
                  selectedDayTimeSplit.learning > 0
                    ? 'text-teal-700 dark:text-teal-400 font-medium'
                    : ''
                }
              >
                Learn {formatSecondsHuman(selectedDayTimeSplit.learning)}
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                ·
              </span>
              <span
                className={
                  selectedDayTimeSplit.project > 0
                    ? 'text-indigo-700 dark:text-indigo-400 font-medium'
                    : ''
                }
              >
                Proj {formatSecondsHuman(selectedDayTimeSplit.project)}
              </span>
              {selectedDayDeadlines.length > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                    ·
                  </span>
                  <span className="text-rose-700 dark:text-rose-400 font-medium">
                    {selectedDayDeadlines.length}{' '}
                    <span className="font-sans">due</span>
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Classes & Attendance Subheader */}
          <div className="px-5 py-2.5 bg-slate-50/70 dark:bg-[#10151E] border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap shrink-0">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isSelectedFuture ? 'Scheduled Classes' : 'Classes & Attendance'}
              </h3>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {!isSelectedFuture && unmarkedSelectedSlots.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onMarkAllDayStatus(
                        selectedDate,
                        unmarkedSelectedSlots.map((s) => ({
                          slotId: s.id,
                          subjectCode: s.subjectCode,
                        })),
                        'attended'
                      )
                    }
                    className="inline-flex items-center gap-1 px-2 py-1 bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/15 dark:hover:bg-teal-500/25 text-teal-800 dark:text-teal-300 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3 h-3" />
                    <span>Attended All</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onMarkAllDayStatus(
                        selectedDate,
                        unmarkedSelectedSlots.map((s) => ({
                          slotId: s.id,
                          subjectCode: s.subjectCode,
                        })),
                        'absent'
                      )
                    }
                    className="px-2 py-1 bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Missed All
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() =>
                  onOpenScheduleChange({
                    dateKey: selectedDate,
                    tab: selectedDaySlots.length === 0 ? 'follow_day' : 'move_slot',
                  })
                }
                className="inline-flex items-center gap-1 px-2 py-1 bg-white dark:bg-[#141923] hover:bg-teal-50 dark:hover:bg-teal-500/15 border border-slate-200 dark:border-slate-700 text-slate-700 hover:text-teal-700 dark:text-slate-300 dark:hover:text-teal-300 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
                title="Follow another day's timetable or move/swap a slot on this date"
              >
                <CalendarClock className="w-3 h-3" />
                <span>Day / Slot</span>
              </button>
            </div>
          </div>

          {/* Scrollable Classes List (Settles Neatly Inside Equal Height) */}
          <div className="flex-1 min-h-0 overflow-y-auto">
            {(selectedDayOverrides.length > 0 || selectedDayCancelRanges.length > 0) && (
              <div className="px-5 py-2.5 bg-slate-50/40 dark:bg-[#0D1117]/40 border-b border-slate-100 dark:border-slate-800/80 space-y-1.5 text-xs">
                {selectedDayOverrides.map((ov) => (
                  <div
                    key={ov.id}
                    className="flex items-center justify-between gap-2 text-amber-800 dark:text-amber-300"
                  >
                    <span className="min-w-0 truncate">
                      Schedule change: <span className="font-medium">{ov.title}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onDeleteTimetableOverride(ov.id)}
                      className="text-[11px] font-medium underline hover:opacity-80 shrink-0 cursor-pointer"
                      title="Revert this temporary schedule change"
                    >
                      Revert
                    </button>
                  </div>
                ))}
                {selectedDayCancelRanges.map((r) => {
                  const label =
                    r.subjectCode === 'ALL'
                      ? 'All Classes'
                      : subjectByCode.get(r.subjectCode)?.shortName || r.subjectCode;
                  return (
                    <div
                      key={r.id}
                      className="flex items-center gap-1.5 text-indigo-800 dark:text-indigo-300"
                    >
                      <CalendarOff className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Cancelled range: <span className="font-medium">{label}</span>
                        {r.reason ? ` · ${r.reason}` : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {selectedDaySlots.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {selectedDaySlots.map((slot) => {
                  const subj = subjectByCode.get(slot.subjectCode);
                  const attRec = attendanceByDateAndSlot.get(`${selectedDate}__${slot.id}`);
                  const status = attRec?.status || null;
                  const matchingRange = getMatchingCancellationRange(
                    selectedDate,
                    slot,
                    timetable
                  );
                  const stats = subj ? subjectAttendanceMap.get(subj.code) : undefined;
                  const slotColor = subj?.color || '#64748B';
                  const timeRange = formatSlotTimeRange(slot.startSlot, slot.endSlot);

                  return (
                    <div
                      key={slot.id}
                      className={`px-5 py-3 space-y-2 transition-colors ${
                        status === 'attended'
                          ? 'bg-teal-50/30 dark:bg-teal-950/15'
                          : status === 'absent'
                          ? 'bg-amber-50/30 dark:bg-amber-950/10'
                          : status === 'cancelled' || (isSelectedFuture && matchingRange)
                          ? 'bg-indigo-50/30 dark:bg-indigo-950/15'
                          : ''
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: slotColor }}
                            />
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {timeRange}
                            </span>
                            <span
                              aria-hidden="true"
                              className="text-slate-300 dark:text-slate-600"
                            >
                              ·
                            </span>
                            <span
                              className="font-mono tabular-nums font-semibold"
                              style={{ color: slotColor }}
                            >
                              {slot.subjectCode === 'MENTORING'
                                ? 'Mentoring'
                                : slot.subjectCode}
                            </span>
                            {slot.isLab && (
                              <span className="text-slate-500 dark:text-slate-400">· Lab</span>
                            )}
                          </div>

                          {subj && stats && stats.conducted > 0 && stats.percentage !== null && (
                            <span
                              className={`text-[11px] font-mono tabular-nums font-medium shrink-0 ${
                                stats.isSafe
                                  ? 'text-teal-700 dark:text-teal-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                              title={
                                stats.isSafe
                                  ? stats.safeToMiss > 0
                                    ? `Safe to miss ${stats.safeToMiss} more ${
                                        stats.safeToMiss === 1 ? 'class' : 'classes'
                                      } and stay ≥ 75%`
                                    : 'Right on 75% safe threshold (0 skips left)'
                                  : `Attend next ${stats.neededFor75} consecutive ${
                                      stats.neededFor75 === 1 ? 'class' : 'classes'
                                    } to reach 75%`
                              }
                            >
                              {stats.percentage}% ({stats.attended}/{stats.conducted})
                              {' · '}
                              {stats.isSafe
                                ? stats.safeToMiss > 0
                                  ? `Skip ${stats.safeToMiss}`
                                  : '0 skips'
                                : `Need ${stats.neededFor75}`}
                            </span>
                          )}
                        </div>

                        <div className="flex items-baseline justify-between gap-2 pl-3.5">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {subj?.name || slot.label || slot.subjectCode}
                          </span>
                          {slot.room && (
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                              {slot.room}
                            </span>
                          )}
                        </div>

                        {isSelectedFuture && matchingRange && (
                          <div className="text-xs text-indigo-700 dark:text-indigo-400 font-medium pl-3.5">
                            Cancelled by range
                          </div>
                        )}
                      </div>

                      <div className="pl-3.5 flex items-center justify-between gap-2 flex-wrap">
                        {!isSelectedFuture && subj ? (
                          <div className="inline-flex items-center p-0.5 bg-slate-100/90 dark:bg-[#0D1117] border border-slate-200/80 dark:border-slate-800 rounded-lg">
                            <button
                              type="button"
                              onClick={() =>
                                onMarkClassAttendance(
                                  selectedDate,
                                  slot.id,
                                  subj.code,
                                  status === 'attended' ? null : 'attended'
                                )
                              }
                              aria-pressed={status === 'attended'}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                                status === 'attended'
                                  ? 'bg-teal-700 dark:bg-teal-600 text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-teal-800 dark:hover:text-teal-300'
                              }`}
                            >
                              <Check className="w-3 h-3" />
                              <span>Attended</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                onMarkClassAttendance(
                                  selectedDate,
                                  slot.id,
                                  subj.code,
                                  status === 'absent' ? null : 'absent'
                                )
                              }
                              aria-pressed={status === 'absent'}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                                status === 'absent'
                                  ? 'bg-amber-600 text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-amber-800 dark:hover:text-amber-300'
                              }`}
                            >
                              Missed
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                onMarkClassAttendance(
                                  selectedDate,
                                  slot.id,
                                  subj.code,
                                  status === 'cancelled' ? null : 'cancelled'
                                )
                              }
                              aria-pressed={status === 'cancelled'}
                              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                                status === 'cancelled'
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-600 dark:text-slate-400 hover:text-indigo-700 dark:hover:text-indigo-300'
                              }`}
                            >
                              Cancelled
                            </button>
                          </div>
                        ) : (
                          <span />
                        )}

                        {subj && (
                          <button
                            type="button"
                            onClick={() =>
                              onOpenScheduleChange({
                                dateKey: selectedDate,
                                tab: 'move_slot',
                                sourceSlotId: slot.id,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                            title="Move this class to another time slot or swap it"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            <span>Move / Swap</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="h-full min-h-[180px] px-6 py-8 flex flex-col items-center justify-center text-center space-y-2.5">
                <CalendarDays className="w-5 h-5 text-slate-300 dark:text-slate-600" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    No college classes scheduled
                  </p>
                  <p className="text-xs text-slate-400 dark:text-slate-500 max-w-xs">
                    Working Saturday or swapped day order? Load another weekday&apos;s timetable for this date.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onOpenScheduleChange({
                      dateKey: selectedDate,
                      tab: 'follow_day',
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/15 dark:hover:bg-teal-500/25 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-500/35 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>Follow another day&apos;s timetable</span>
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Row 2: Side-by-Side Equal Panels — Tasks & Habits (Left) + Study & Project Logs (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left: Tasks, Habits, Projects & Revisions for Selected Date */}
        <section className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 space-y-3 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <BookOpen className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  Tasks &amp; Deadlines · {formatReadableDate(selectedDate)}
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenNewDeadline(selectedDate)}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-400 bg-rose-50/70 hover:bg-rose-100/80 dark:bg-rose-500/10 dark:hover:bg-rose-500/20 rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  title={`Add an exam or deadline on ${formatReadableDate(selectedDate)}`}
                >
                  <Plus className="w-3 h-3" />
                  <span>Deadline</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-4 p-1 bg-slate-100 dark:bg-[#0D1117] border border-slate-200/80 dark:border-slate-800 rounded-lg text-xs">
              {(
                [
                  { id: 'all', label: `All (${totalTasksOnSelectedDate})` },
                  { id: 'classes', label: `Classes (${selectedDayClassTasks.length})` },
                  { id: 'habits', label: `Habits (${habitsAndProjectsCount})` },
                  { id: 'revisions', label: `LC (${selectedDayRevisions.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTaskFilter(tab.id)}
                  className={`py-1.5 px-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                    taskFilter === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1">
            {/* Exams & Deadlines Due on Selected Date */}
            {selectedDayDeadlines.length > 0 && (
              <div className="border-b border-slate-200/80 dark:border-slate-800 bg-rose-50/30 dark:bg-rose-950/10">
                <div className="px-5 py-2 flex items-center justify-between gap-2 text-[11px] font-medium text-rose-700 dark:text-rose-400 border-b border-rose-100/80 dark:border-rose-500/15">
                  <span className="inline-flex items-center gap-1.5">
                    <Flag className="w-3 h-3" />
                    <span>Exams &amp; Deadlines Due</span>
                  </span>
                  <span className="font-mono tabular-nums">{selectedDayDeadlines.length}</span>
                </div>
                <div className="divide-y divide-rose-100/70 dark:divide-slate-800/80">
                  {selectedDayDeadlines.map((item) => {
                    const typeMeta = DEADLINE_TYPE_META[item.type];
                    const countdown = getDeadlineCountdown(item.dueDate, todayKey);
                    const linkedSubject = item.subjectCode
                      ? subjectByCode.get(item.subjectCode)
                      : undefined;
                    const linkedProject = item.projectId
                      ? projectById.get(item.projectId)
                      : undefined;
                    const dotColor =
                      linkedSubject?.color || linkedProject?.color || typeMeta.color;

                    return (
                      <div
                        key={item.id}
                        className="px-5 py-3 flex items-start justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onToggleDeadlineComplete(item.id)}
                            className="mt-0.5 text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer shrink-0"
                            aria-label={
                              item.completed
                                ? `Reopen ${item.title}`
                                : `Mark ${item.title} complete`
                            }
                          >
                            {item.completed ? (
                              <CheckCircle2 className="w-4.5 h-4.5 text-teal-600 dark:text-teal-400" />
                            ) : (
                              <Circle className="w-4.5 h-4.5" />
                            )}
                          </button>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: dotColor }}
                              />
                              <span
                                className={`text-sm font-medium ${
                                  item.completed
                                    ? 'line-through text-slate-400 dark:text-slate-500'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {item.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap pl-3.5">
                              <span className={`font-medium ${typeMeta.textClass}`}>
                                {typeMeta.label}
                              </span>
                              {linkedSubject && (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="text-slate-300 dark:text-slate-600"
                                  >
                                    ·
                                  </span>
                                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                    {linkedSubject.code}
                                  </span>
                                </>
                              )}
                              {!linkedSubject && linkedProject && (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="text-slate-300 dark:text-slate-600"
                                  >
                                    ·
                                  </span>
                                  <span className="text-indigo-700 dark:text-indigo-400 font-medium truncate">
                                    {linkedProject.name}
                                  </span>
                                </>
                              )}
                              {!item.completed && (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="text-slate-300 dark:text-slate-600"
                                  >
                                    ·
                                  </span>
                                  <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
                                    {countdown.label}
                                  </span>
                                </>
                              )}
                              {item.notes && (
                                <>
                                  <span
                                    aria-hidden="true"
                                    className="text-slate-300 dark:text-slate-600"
                                  >
                                    ·
                                  </span>
                                  <span className="truncate">{item.notes}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenEditDeadline(item)}
                            className="p-1 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded cursor-pointer"
                            aria-label={`Edit ${item.title}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteDeadline(item.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer"
                            aria-label={`Delete ${item.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {visibleTaskItemsCount > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {/* Class Study Tasks */}
                {showClassTasks &&
                  selectedDayClassTasks.map((task) => {
                    const isDone = task.completedDates.includes(selectedDate);
                    const mode = task.dateModes?.[selectedDate] || 'learn';
                    const loggedSecs =
                      secondsByTaskAndForDate.get(`${task.id}__${selectedDate}`) || 0;
                    const taskColor = getTaskColor(task);
                    const classTopic = task.classTopics?.[selectedDate] || '';
                    const isEditingTopic = editingTopicTaskId === task.id;

                    return (
                      <div key={task.id} className="px-5 py-3.5 space-y-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => onToggleCompleteDate(task.id, selectedDate)}
                              className="mt-0.5 text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer shrink-0"
                              aria-label={
                                isDone
                                  ? `Unmark ${task.title}`
                                  : `Mark ${task.title} complete for ${selectedDate}`
                              }
                            >
                              {isDone ? (
                                <CheckCircle2 className="w-4.5 h-4.5 text-teal-600 dark:text-teal-400" />
                              ) : (
                                <Circle className="w-4.5 h-4.5" />
                              )}
                            </button>

                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: taskColor }}
                                />
                                {task.courseCode && (
                                  <span
                                    className="text-[11px] font-mono tabular-nums font-semibold"
                                    style={{ color: taskColor }}
                                  >
                                    {task.courseCode}
                                  </span>
                                )}
                                <span
                                  className={`text-sm font-medium ${
                                    isDone
                                      ? 'line-through text-slate-400 dark:text-slate-500'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {task.title}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5 text-xs flex-wrap">
                                {mode === 'catchup' ? (
                                  <span className="font-medium text-amber-700 dark:text-amber-400">
                                    Collect notes &amp; catch up · Missed class
                                  </span>
                                ) : mode === 'revise' ? (
                                  <span className="font-medium text-indigo-700 dark:text-indigo-400">
                                    Revise previous topics · Class cancelled
                                  </span>
                                ) : (
                                  <span className="font-medium text-teal-700 dark:text-teal-400">
                                    Learn topic &amp; make notes
                                  </span>
                                )}
                                <span
                                  aria-hidden="true"
                                  className="text-slate-300 dark:text-slate-600"
                                >
                                  ·
                                </span>
                                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                  {loggedSecs > 0
                                    ? `${formatMinutesCompact(
                                        loggedSecs / 60
                                      )} / ${formatMinutesCompact(task.targetMinutes)}`
                                    : formatMinutesCompact(task.targetMinutes)}
                                </span>
                              </div>

                              {isEditingTopic ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    onUpdateClassTopic(task.id, selectedDate, topicDraft.trim());
                                    setEditingTopicTaskId(null);
                                  }}
                                  className="flex items-center gap-1.5 pt-1"
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    value={topicDraft}
                                    onChange={(e) => setTopicDraft(e.target.value)}
                                    placeholder={
                                      mode === 'catchup'
                                        ? 'Topics taught in missed class...'
                                        : mode === 'revise'
                                        ? 'Topics revised...'
                                        : 'Topic taught in class...'
                                    }
                                    className="flex-1 bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                                  />
                                  <button
                                    type="submit"
                                    className="px-2 py-1 bg-teal-700 hover:bg-teal-600 text-white text-[11px] font-medium rounded-md cursor-pointer"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingTopicTaskId(null)}
                                    className="px-1.5 py-1 text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </form>
                              ) : classTopic ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTopicDraft(classTopic);
                                    setEditingTopicTaskId(task.id);
                                  }}
                                  className="text-xs text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 cursor-pointer text-left pt-0.5"
                                >
                                  <span className="text-slate-400 dark:text-slate-500">
                                    Topic:{' '}
                                  </span>
                                  <span className="font-medium">{classTopic}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTopicDraft('');
                                    setEditingTopicTaskId(task.id);
                                  }}
                                  className="text-[11px] text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 cursor-pointer pt-0.5"
                                >
                                  {mode === 'catchup'
                                    ? '+ Note missed class topics'
                                    : mode === 'revise'
                                    ? '+ Note topics revised'
                                    : '+ Note topic taught'}
                                </button>
                              )}
                            </div>
                          </div>

                          {!isSelectedFuture && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => onFocusTaskOnDate(task.id, selectedDate)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-700 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                                title="Focus on this task"
                              >
                                <Play className="w-3 h-3 fill-current" />
                                <span>Focus</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenManualLog(task.id, selectedDate)}
                                className="px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                              >
                                + Log
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                {/* Repeating Manual Habits */}
                {showHabitsAndProjects &&
                  selectedDayManualHabits.map((task) => {
                    const isDone = task.completedDates.includes(selectedDate);
                    const loggedSecs =
                      secondsByTaskAndForDate.get(`${task.id}__${selectedDate}`) || 0;
                    const taskColor = getTaskColor(task);

                    return (
                      <div
                        key={task.id}
                        className="px-5 py-3 flex items-start justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          {!isSelectedFuture ? (
                            <button
                              type="button"
                              onClick={() => onToggleCompleteDate(task.id, selectedDate)}
                              className="mt-0.5 text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer shrink-0"
                              aria-label={
                                isDone
                                  ? `Unmark ${task.title}`
                                  : `Mark ${task.title} complete for ${selectedDate}`
                              }
                            >
                              {isDone ? (
                                <CheckCircle2 className="w-4.5 h-4.5 text-teal-600 dark:text-teal-400" />
                              ) : (
                                <Circle className="w-4.5 h-4.5" />
                              )}
                            </button>
                          ) : (
                            <span
                              className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: taskColor }}
                            />
                          )}

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {!isSelectedFuture && (
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: taskColor }}
                                />
                              )}
                              <span
                                className={`text-sm font-medium ${
                                  isDone
                                    ? 'line-through text-slate-400 dark:text-slate-500'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {task.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                              <span className="inline-flex items-center gap-1">
                                <Repeat className="w-3 h-3" />
                                <span>{formatScheduleLabel(task)}</span>
                              </span>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-600"
                              >
                                ·
                              </span>
                              <span className="font-mono tabular-nums">
                                {loggedSecs > 0
                                  ? `${formatMinutesCompact(
                                      loggedSecs / 60
                                    )} / ${formatMinutesCompact(task.targetMinutes)}`
                                  : `Target ${formatMinutesCompact(task.targetMinutes)}`}
                              </span>
                            </div>
                          </div>
                        </div>

                        {!isSelectedFuture && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onFocusTaskOnDate(task.id, selectedDate)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-700 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>Focus</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenManualLog(task.id, selectedDate)}
                              className="px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                            >
                              + Log
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                {/* Projects Scheduled or Worked on Selected Date */}
                {showHabitsAndProjects &&
                  selectedDayProjects.map((project) => {
                    const projTaskId = getProjectTaskId(project.id);
                    const loggedSecs = sessions
                      .filter(
                        (s) =>
                          s.taskId === projTaskId &&
                          (s.date === selectedDate || s.forDate === selectedDate)
                      )
                      .reduce((sum, s) => sum + s.durationSeconds, 0);

                    return (
                      <div
                        key={project.id}
                        className="px-5 py-3 flex items-start justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <FolderKanban
                            className="w-4 h-4 mt-0.5 shrink-0"
                            style={{ color: project.color }}
                          />
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: project.color }}
                              />
                              <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                {project.name}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                              <span className="text-indigo-700 dark:text-indigo-400 font-medium">
                                Project
                              </span>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-600"
                              >
                                ·
                              </span>
                              <span>{formatProjectScheduleLabel(project)}</span>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-600"
                              >
                                ·
                              </span>
                              <span className="font-mono tabular-nums">
                                {loggedSecs > 0
                                  ? `${formatSecondsHuman(loggedSecs)} logged`
                                  : `Target ${formatMinutesCompact(
                                      project.defaultTargetMinutes
                                    )}`}
                              </span>
                            </div>
                          </div>
                        </div>

                        {!isSelectedFuture && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => onFocusProject(project.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-500/15 text-slate-700 hover:text-indigo-800 dark:text-slate-200 dark:hover:text-indigo-300 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>Focus</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenManualLog(projTaskId, selectedDate)}
                              className="px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                            >
                              + Log
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                {/* One-time tasks */}
                {showHabitsAndProjects &&
                  selectedDayOneTimeTasks.map((task) => {
                    const isDone = task.completedDates.includes(selectedDate);
                    return (
                      <div
                        key={task.id}
                        className="px-5 py-3 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => onToggleCompleteDate(task.id, selectedDate)}
                            className="mt-0.5 text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer shrink-0"
                          >
                            {isDone ? (
                              <CheckCircle2 className="w-4.5 h-4.5 text-teal-600 dark:text-teal-400" />
                            ) : (
                              <Circle className="w-4.5 h-4.5" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <div
                              className={`text-sm font-medium ${
                                isDone
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {task.title}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {task.category} · One-time ·{' '}
                              {formatMinutesCompact(task.targetMinutes)}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                {/* LeetCode Revisions Due */}
                {showRevisions &&
                  selectedDayRevisions.map((problem) => (
                    <div
                      key={problem.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 bg-teal-50/20 dark:bg-teal-950/10"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <RotateCcw className="w-4 h-4 text-teal-600 dark:text-teal-400 mt-0.5 shrink-0" />
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono tabular-nums text-xs font-semibold text-teal-700 dark:text-teal-400">
                              LC #{problem.problemNumber}
                            </span>
                            {problem.title && (
                              <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {problem.title}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">
                            Spaced revision · {problem.difficulty} · {problem.intervalDays}d cycle
                          </div>
                        </div>
                      </div>

                      {!isSelectedFuture && (
                        <button
                          type="button"
                          onClick={() => onSelectRevisionProblem(problem)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-700 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>Focus</span>
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            ) : selectedDayDeadlines.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-1">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  No matching tasks for {formatReadableDate(selectedDate)}
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm mx-auto">
                  {!isSelectedFuture && selectedDaySlots.length > 0 && taskFilter !== 'revisions'
                    ? 'Mark classes Attended, Missed, or Cancelled above to auto-generate study tasks.'
                    : 'Switch filter tabs, add a deadline, or pick another date on the calendar.'}
                </p>
              </div>
            ) : null}
          </div>
        </section>

        {/* Right: Learning vs Projects Breakdown & Session Logs for Selected Date */}
        <section className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 space-y-3 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Clock className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  Study &amp; Project Logs
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300 shrink-0">
                {formatSecondsHuman(selectedDayTimeSplit.total)} total
              </span>
            </div>

            {/* Separated Learning vs Projects Day Bar */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 text-xs font-mono tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-400 font-medium">
                  <span className="w-2 h-2 rounded-full bg-teal-600 dark:bg-teal-400" />
                  <span>Learning {formatSecondsHuman(selectedDayTimeSplit.learning)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 font-medium">
                  <span className="w-2 h-2 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                  <span>Projects {formatSecondsHuman(selectedDayTimeSplit.project)}</span>
                </span>
              </div>

              <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                {selectedDayTimeSplit.learning > 0 && (
                  <div
                    className="h-full bg-teal-600 dark:bg-teal-400 transition-all duration-300"
                    style={{ width: `${selectedDayTimeSplit.learningPct}%` }}
                  />
                )}
                {selectedDayTimeSplit.project > 0 && (
                  <div
                    className="h-full bg-indigo-600 dark:bg-indigo-400 transition-all duration-300"
                    style={{ width: `${selectedDayTimeSplit.projectPct}%` }}
                  />
                )}
              </div>
            </div>

            {/* Scope Filter Tabs for Day Sessions */}
            <div className="grid grid-cols-3 p-1 bg-slate-100 dark:bg-[#0D1117] border border-slate-200/80 dark:border-slate-800 rounded-lg text-xs">
              {(
                [
                  { id: 'all', label: `All (${selectedDaySessions.length})` },
                  { id: 'learning', label: 'Learning' },
                  { id: 'projects', label: 'Projects' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setLogFilter(tab.id)}
                  className={`py-1.5 px-2 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                    logFilter === tab.id
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1">
            {visibleSessions.length > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {visibleSessions.map((session) => {
                  const isProj = isProjectSession(session, projectTaskIdSet);
                  return (
                    <div
                      key={session.id}
                      className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isProj
                                ? 'bg-indigo-600 dark:bg-indigo-400'
                                : 'bg-teal-600 dark:bg-teal-400'
                            }`}
                          />
                          <span className="font-medium text-sm text-slate-900 dark:text-slate-100 truncate">
                            {session.taskTitle}
                          </span>
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 truncate pl-3.5">
                          <span
                            className={
                              isProj
                                ? 'text-indigo-700 dark:text-indigo-400 font-medium'
                                : 'text-teal-700 dark:text-teal-400 font-medium'
                            }
                          >
                            {isProj ? 'Project' : 'Learning'}
                          </span>
                          {' · '}
                          {session.forDate && session.forDate !== session.date
                            ? session.date === selectedDate
                              ? `Applied to ${formatMonthDay(session.forDate)}`
                              : `Studied on ${formatMonthDay(session.date)}`
                            : session.category}
                          {session.note ? ` · ${session.note}` : ''}
                        </div>
                      </div>
                      <span
                        className={`font-mono tabular-nums font-medium shrink-0 ${
                          isProj
                            ? 'text-indigo-700 dark:text-indigo-400'
                            : 'text-teal-700 dark:text-teal-400'
                        }`}
                      >
                        {formatSecondsHuman(session.durationSeconds)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="px-6 py-10 text-center space-y-1">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  {selectedDaySessions.length === 0
                    ? `No sessions logged on ${formatReadableDate(selectedDate)}`
                    : `No ${logFilter} sessions on this date`}
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 max-w-sm mx-auto">
                  Start a focus timer or click + Log on any task or project to record time here.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
