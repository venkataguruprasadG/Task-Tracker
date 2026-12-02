import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  CalendarOff,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  FolderKanban,
  Play,
  Repeat,
  RotateCcw,
} from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  LeetCodeProblem,
  ProjectItem,
  StudySession,
  StudyTask,
  TimetableConfig,
} from '../types/study';
import {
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
} from '../utils/projects';

interface CalendarViewProps {
  tasks: StudyTask[];
  projects: ProjectItem[];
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
}

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function parseDateParts(dateKey: string): { year: number; month: number; day: number } {
  const [y, m, d] = dateKey.split('-').map(Number);
  return {
    year: y || new Date().getFullYear(),
    month: (m || 1) - 1,
    day: d || 1,
  };
}

function buildMonthGridDates(year: number, month: number): { dateKey: string; inMonth: boolean }[] {
  const firstOfMonth = new Date(year, month, 1);
  // Monday = 0 ... Sunday = 6
  const startWeekdayMon = (firstOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const totalCells = startWeekdayMon + daysInMonth > 35 ? 42 : 35;

  const cells: { dateKey: string; inMonth: boolean }[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const cellDate = new Date(year, month, 1 - startWeekdayMon + i);
    cells.push({
      dateKey: getDateKey(cellDate),
      inMonth: cellDate.getMonth() === month,
    });
  }
  return cells;
}

function formatFullDateHeading(dateKey: string): string {
  const { year, month, day } = parseDateParts(dateKey);
  return new Date(year, month, day).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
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
}) => {
  const todayKey = getDateKey();
  const semesterStartDate = timetable.semesterStartDate || getDefaultSemesterStartDate(todayKey);

  const initialParts = parseDateParts(selectedDate);
  const [viewYear, setViewYear] = useState<number>(initialParts.year);
  const [viewMonth, setViewMonth] = useState<number>(initialParts.month);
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

  const gridCells = useMemo(
    () => buildMonthGridDates(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const subjectByCode = useMemo(
    () => new Map(timetable.subjects.map((s) => [s.code, s])),
    [timetable.subjects]
  );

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

  // Study seconds logged by calendar date (actual study date)
  const loggedSecondsByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      map.set(s.date, (map.get(s.date) || 0) + s.durationSeconds);
    }
    return map;
  }, [sessions]);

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
        subjectColors: string[];
        hasCancelRange: boolean;
        hasOverride: boolean;
        loggedSeconds: number;
        revisionsDueCount: number;
        hasCompletedTasks: boolean;
      }
    >();

    for (const cell of gridCells) {
      const d = cell.dateKey;
      const { slots, activeOverrides } = getEffectiveSlotsForDate(d, timetable);
      const trackableSlots = slots.filter((sl) => subjectByCode.has(sl.subjectCode));
      const seenColors = new Set<string>();
      const subjectColors: string[] = [];

      let unmarkedCount = 0;
      let attendedCount = 0;
      let absentCount = 0;
      let cancelledCount = 0;

      const isWithinSemesterPastOrToday = d >= semesterStartDate && d <= todayKey;

      for (const sl of trackableSlots) {
        const color = subjectByCode.get(sl.subjectCode)?.color || '#64748B';
        if (!seenColors.has(color)) {
          seenColors.add(color);
          subjectColors.push(color);
        }

        const rec = attendanceByDateAndSlot.get(`${d}__${sl.id}`);
        if (rec) {
          if (rec.status === 'attended') attendedCount += 1;
          else if (rec.status === 'absent') absentCount += 1;
          else if (rec.status === 'cancelled') cancelledCount += 1;
        } else if (isWithinSemesterPastOrToday) {
          unmarkedCount += 1;
        }
      }

      const activeRanges = getActiveCancellationRangesForDate(d, timetable);
      const hasCompletedTasks = tasks.some(
        (t) => !t.archived && t.completedDates.includes(d)
      );

      map.set(d, {
        trackableSlotsCount: trackableSlots.length,
        unmarkedCount,
        attendedCount,
        absentCount,
        cancelledCount,
        subjectColors,
        hasCancelRange: activeRanges.length > 0,
        hasOverride: activeOverrides.length > 0,
        loggedSeconds: loggedSecondsByDate.get(d) || 0,
        revisionsDueCount: (revisionsDueByDate.get(d) || []).length,
        hasCompletedTasks,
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
    tasks,
    loggedSecondsByDate,
    revisionsDueByDate,
  ]);

  // Selected day inspector data
  const isSelectedFuture = selectedDate > todayKey;
  const isSelectedBeforeSemester = selectedDate < semesterStartDate;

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

  // One-time tasks relevant to selectedDate (completed on selectedDate, or open when viewing today)
  const selectedDayOneTimeTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (t.archived || t.repeat !== 'once') return false;
      if (t.completedDates.includes(selectedDate)) return true;
      return selectedDate === todayKey && t.completedDates.length === 0;
    });
  }, [tasks, selectedDate, todayKey]);

  // LeetCode revisions due on selectedDate (include overdue when viewing Today)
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

  // Sessions logged on selectedDate (or explicitly credited to selectedDate)
  const selectedDaySessions = useMemo(() => {
    return sessions
      .filter((s) => s.date === selectedDate || s.forDate === selectedDate)
      .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));
  }, [sessions, selectedDate]);

  const selectedDayLoggedSeconds = loggedSecondsByDate.get(selectedDate) || 0;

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

  const totalTasksOnSelectedDate =
    selectedDayClassTasks.length +
    selectedDayManualHabits.length +
    selectedDayProjects.length +
    selectedDayOneTimeTasks.length +
    selectedDayRevisions.length;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Calendar
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Open any date to view scheduled classes, mark past attendance, and check daily tasks.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-lg text-xs text-slate-600 dark:text-slate-300">
            <span className="font-medium text-slate-500 dark:text-slate-400">Semester start</span>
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
            className="px-3 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/10 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Full Timetable
          </button>
        </div>
      </div>

      {/* Unmarked Past Classes Banner */}
      {semesterStats.unmarkedCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-500/35 rounded-xl text-xs">
          <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
            <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <span className="font-semibold font-mono tabular-nums">
                {semesterStats.unmarkedCount}
              </span>{' '}
              unmarked {semesterStats.unmarkedCount === 1 ? 'class' : 'classes'} across{' '}
              <span className="font-mono tabular-nums font-medium">
                {semesterStats.unmarkedDates.length}
              </span>{' '}
              {semesterStats.unmarkedDates.length === 1 ? 'day' : 'days'} since{' '}
              <span className="font-medium">{formatMonthDay(semesterStartDate)}</span> (
              <span className="font-mono tabular-nums">
                {semesterStats.markedCount}/{semesterStats.totalScheduled}
              </span>{' '}
              scheduled marked).
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0 pl-6.5 sm:pl-0">
            {semesterStats.unmarkedDates.slice(0, 3).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onSelectDate(d)}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  selectedDate === d
                    ? 'bg-amber-600 text-white'
                    : 'bg-white dark:bg-[#141923] border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 dark:hover:bg-amber-900/30'
                }`}
              >
                {formatReadableDate(d)}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main 2-Column Calendar + Day Inspector Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Month Calendar Grid */}
        <section className="lg:col-span-7 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {/* Month Controls */}
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {monthHeading}
              </h2>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleJumpToday}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0D1117]/50">
            {WEEKDAY_HEADERS.map((day) => (
              <div
                key={day}
                className="py-2 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400"
              >
                {day}
              </div>
            ))}
          </div>

          {/* Day Cells */}
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800/80">
            {gridCells.map((cell) => {
              const d = cell.dateKey;
              const dayNum = Number(d.slice(8, 10));
              const isToday = d === todayKey;
              const isSelected = d === selectedDate;
              const isStart = d === semesterStartDate;
              const meta = cellMetaMap.get(d);
              const showClassDots =
                meta && meta.subjectColors.length > 0 && d >= semesterStartDate;

              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => onSelectDate(d)}
                  className={`relative min-h-[78px] sm:min-h-[88px] p-2 text-left flex flex-col justify-between transition-colors cursor-pointer focus:outline-none ${
                    isSelected
                      ? 'bg-teal-50/85 dark:bg-teal-950/35 ring-1 ring-inset ring-teal-500 dark:ring-teal-400 z-10'
                      : !cell.inMonth
                      ? 'bg-slate-50/40 dark:bg-[#0D1117]/30 hover:bg-slate-50 dark:hover:bg-slate-800/30'
                      : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/30'
                  }`}
                >
                  {/* Top row: Day number + status cue */}
                  <div className="flex items-start justify-between gap-1">
                    <span
                      className={`text-xs font-mono tabular-nums leading-none ${
                        isToday
                          ? 'px-1.5 py-0.5 -ml-1 -mt-0.5 rounded bg-teal-700 dark:bg-teal-500 text-white font-semibold'
                          : !cell.inMonth
                          ? 'text-slate-300 dark:text-slate-600'
                          : isSelected
                          ? 'text-teal-900 dark:text-teal-200 font-semibold'
                          : 'text-slate-700 dark:text-slate-300 font-medium'
                      }`}
                    >
                      {dayNum}
                    </span>

                    <div className="flex items-center gap-1 shrink-0">
                      {meta && meta.unmarkedCount > 0 && (
                        <span
                          className="text-[10px] font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400"
                          title={`${meta.unmarkedCount} unmarked ${meta.unmarkedCount === 1 ? 'class' : 'classes'}`}
                        >
                          {meta.unmarkedCount}!
                        </span>
                      )}
                      {meta && meta.hasCancelRange && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-indigo-500 dark:bg-indigo-400"
                          title="Cancelled class range active"
                        />
                      )}
                      {meta && meta.revisionsDueCount > 0 && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-teal-500 dark:bg-teal-400"
                          title={`${meta.revisionsDueCount} LeetCode revision(s) due`}
                        />
                      )}
                    </div>
                  </div>

                  {/* Middle: Semester start label or subject dots */}
                  <div className="space-y-1">
                    {isStart && (
                      <div className="text-[9px] font-semibold uppercase tracking-wide text-teal-700 dark:text-teal-400 leading-none">
                        Sem Start
                      </div>
                    )}

                    {showClassDots && (
                      <div className="flex items-center gap-1 flex-wrap">
                        {meta.subjectColors.slice(0, 5).map((color, idx) => (
                          <span
                            key={`${d}-c-${idx}`}
                            className={`w-1.5 h-1.5 rounded-full ${
                              !cell.inMonth ? 'opacity-45' : ''
                            }`}
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Bottom: Logged study time or attendance summary */}
                  <div className="min-h-[14px] flex items-end justify-between gap-1">
                    {meta && meta.loggedSeconds > 0 ? (
                      <span className="text-[10px] font-mono tabular-nums font-medium text-teal-700 dark:text-teal-400 leading-none">
                        {formatMinutesCompact(meta.loggedSeconds / 60)}
                      </span>
                    ) : meta &&
                      d >= semesterStartDate &&
                      d <= todayKey &&
                      meta.trackableSlotsCount > 0 &&
                      meta.unmarkedCount === 0 ? (
                      <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500 leading-none">
                        {meta.attendedCount > 0
                          ? `${meta.attendedCount}P`
                          : ''}
                        {meta.absentCount > 0
                          ? `${meta.attendedCount > 0 ? ' ' : ''}${meta.absentCount}M`
                          : ''}
                        {meta.cancelledCount > 0 && meta.attendedCount === 0 && meta.absentCount === 0
                          ? `${meta.cancelledCount}C`
                          : ''}
                      </span>
                    ) : (
                      <span />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Compact Legend */}
          <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-[#0D1117]/40 flex items-center gap-4 flex-wrap text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="font-mono font-semibold text-amber-700 dark:text-amber-400">N!</span>
              <span>Unmarked classes</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-teal-600 dark:bg-teal-400" />
              <span>Subject / Revision</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-indigo-500 dark:bg-indigo-400" />
              <span>Cancelled range</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono">
              <span className="text-slate-600 dark:text-slate-300">P/M/C</span>
              <span className="font-sans">Attended / Missed / Cancelled</span>
            </span>
          </div>
        </section>

        {/* Right: Selected Day Inspector */}
        <section className="lg:col-span-5 space-y-4 lg:sticky lg:top-20">
          {/* Selected Day Header Card */}
          <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                    {formatRelativeDayTag(selectedDate, todayKey)}
                  </span>
                  {selectedDate === semesterStartDate && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        Semester Start Date
                      </span>
                    </>
                  )}
                  {isSelectedBeforeSemester && (
                    <>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="text-xs text-slate-400 dark:text-slate-500">
                        Before Sem Start ({formatMonthDay(semesterStartDate)})
                      </span>
                    </>
                  )}
                </div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatFullDateHeading(selectedDate)}
                </h2>
              </div>

              {selectedDayLoggedSeconds > 0 && (
                <div className="text-right shrink-0">
                  <div className="text-[11px] text-slate-400 dark:text-slate-500">Studied</div>
                  <div className="text-sm font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                    {formatSecondsHuman(selectedDayLoggedSeconds)}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Selected Day Classes & Attendance */}
          <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {isSelectedFuture ? 'Scheduled Classes' : 'Classes & Attendance'}
                </h3>
                {selectedDaySlots.length > 0 && (
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {selectedDaySlots.length}
                  </span>
                )}
              </div>

              {!isSelectedFuture && unmarkedSelectedSlots.length > 0 && (
                <div className="flex items-center gap-1.5">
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
                    className="inline-flex items-center gap-1 px-2 py-1 bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/15 dark:hover:bg-teal-500/25 text-teal-800 dark:text-teal-300 border border-teal-200 dark:border-teal-500/35 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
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
                    className="inline-flex items-center gap-1 px-2 py-1 bg-amber-50 hover:bg-amber-100 dark:bg-amber-500/15 dark:hover:bg-amber-500/25 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/35 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Missed All</span>
                  </button>
                </div>
              )}
            </div>

            {(selectedDayOverrides.length > 0 || selectedDayCancelRanges.length > 0) && (
              <div className="px-5 py-2.5 bg-slate-50/70 dark:bg-[#0D1117]/60 border-b border-slate-100 dark:border-slate-800 space-y-1 text-xs">
                {selectedDayOverrides.map((ov) => (
                  <div key={ov.id} className="text-amber-800 dark:text-amber-300">
                    Temporary override: <span className="font-medium">{ov.title}</span>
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
                      className={`px-5 py-3 space-y-2.5 transition-colors ${
                        status === 'attended'
                          ? 'bg-teal-50/35 dark:bg-teal-950/15'
                          : status === 'absent'
                          ? 'bg-amber-50/35 dark:bg-amber-950/10'
                          : status === 'cancelled' || (isSelectedFuture && matchingRange)
                          ? 'bg-indigo-50/35 dark:bg-indigo-950/15'
                          : ''
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: slotColor }}
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {timeRange}
                            </span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span
                              className="text-[11px] font-mono tabular-nums font-semibold"
                              style={{ color: slotColor }}
                            >
                              {slot.subjectCode === 'MENTORING' ? 'Mentoring' : slot.subjectCode}
                            </span>
                            {slot.isLab && (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                · Lab
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {subj?.name || slot.label || slot.subjectCode}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 flex-wrap">
                            {slot.room && <span>{slot.room}</span>}
                            {subj && stats && stats.conducted > 0 && stats.percentage !== null && (
                              <>
                                {slot.room && (
                                  <span
                                    aria-hidden="true"
                                    className="text-slate-300 dark:text-slate-600"
                                  >
                                    ·
                                  </span>
                                )}
                                <span
                                  className={`font-mono tabular-nums font-medium ${
                                    stats.isSafe
                                      ? 'text-teal-700 dark:text-teal-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {stats.percentage}% ({stats.attended}/{stats.conducted})
                                </span>
                              </>
                            )}
                            {isSelectedFuture && matchingRange && (
                              <>
                                <span
                                  aria-hidden="true"
                                  className="text-slate-300 dark:text-slate-600"
                                >
                                  ·
                                </span>
                                <span className="text-indigo-700 dark:text-indigo-400 font-medium">
                                  Cancelled by range
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {!isSelectedFuture && subj && (
                        <div className="flex items-center gap-1.5 pl-5">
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
                            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                              status === 'attended'
                                ? 'bg-teal-700 dark:bg-teal-600 border-teal-700 dark:border-teal-600 text-white'
                                : 'bg-white dark:bg-[#0D1117] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-teal-300 hover:text-teal-800 dark:hover:text-teal-300'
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
                            className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                              status === 'absent'
                                ? 'bg-amber-600 border-amber-600 text-white'
                                : 'bg-white dark:bg-[#0D1117] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-amber-300 hover:text-amber-800 dark:hover:text-amber-300'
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
                            className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                              status === 'cancelled'
                                ? 'bg-indigo-600 border-indigo-600 text-white'
                                : 'bg-white dark:bg-[#0D1117] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-indigo-300 hover:text-indigo-700 dark:hover:text-indigo-300'
                            }`}
                          >
                            Cancelled
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                No college classes scheduled on this day.
              </div>
            )}
          </div>

          {/* Selected Day Tasks (Class Tasks + Habits + LeetCode Revisions + One-time) */}
          <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Tasks for {formatReadableDate(selectedDate)}
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {totalTasksOnSelectedDate}
                </span>
              </div>
              {isSelectedFuture && (
                <span className="text-[11px] text-slate-400 dark:text-slate-500">Planned</span>
              )}
            </div>

            {totalTasksOnSelectedDate > 0 ? (
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {/* 1. Timetable Class Study Tasks */}
                {selectedDayClassTasks.map((task) => {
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
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {loggedSecs > 0
                                  ? `${formatMinutesCompact(loggedSecs / 60)} / ${formatMinutesCompact(
                                      task.targetMinutes
                                    )}`
                                  : formatMinutesCompact(task.targetMinutes)}
                              </span>
                            </div>

                            {/* Inline topic capture */}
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
                                  className="flex-1 bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-md px-2 py-1 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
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
                                <span className="text-slate-400 dark:text-slate-500">Topic: </span>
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
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-700 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                              title="Focus on this task"
                            >
                              <Play className="w-3 h-3 fill-current" />
                              <span>Focus</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenManualLog(task.id, selectedDate)}
                              className="px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                            >
                              + Log
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* 2. Daily & Custom Repeating Habits */}
                {selectedDayManualHabits.map((task) => {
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
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="font-mono tabular-nums">
                              {loggedSecs > 0
                                ? `${formatMinutesCompact(loggedSecs / 60)} / ${formatMinutesCompact(
                                    task.targetMinutes
                                  )}`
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
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-700 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Focus</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenManualLog(task.id, selectedDate)}
                            className="px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                          >
                            + Log
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* 2b. Projects Scheduled or Worked on Selected Date */}
                {selectedDayProjects.map((project) => {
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
                            <span>Project · {formatProjectScheduleLabel(project)}</span>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="font-mono tabular-nums">
                              {loggedSecs > 0
                                ? `${formatSecondsHuman(loggedSecs)} logged`
                                : `Target ${formatMinutesCompact(project.defaultTargetMinutes)}`}
                            </span>
                          </div>
                        </div>
                      </div>

                      {!isSelectedFuture && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => onFocusProject(project.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-700 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Focus</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenManualLog(projTaskId, selectedDate)}
                            className="px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                          >
                            + Log
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* 3. One-time tasks */}
                {selectedDayOneTimeTasks.map((task) => {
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
                            {task.category} · One-time · {formatMinutesCompact(task.targetMinutes)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* 4. LeetCode Revisions Due */}
                {selectedDayRevisions.map((problem) => (
                  <div
                    key={problem.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 bg-teal-50/25 dark:bg-teal-950/10"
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
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-700 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer shrink-0"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Focus</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                {!isSelectedFuture && selectedDaySlots.length > 0
                  ? 'No study tasks generated yet for this day. Mark classes Attended, Missed, or Cancelled above to auto-generate class tasks.'
                  : 'No tasks scheduled for this date.'}
              </div>
            )}
          </div>

          {/* Logged Study Sessions for Selected Date */}
          {selectedDaySessions.length > 0 && (
            <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Study Sessions
                  </h3>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {selectedDaySessions.length}
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {selectedDaySessions.map((session) => (
                  <div
                    key={session.id}
                    className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {session.taskTitle}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 truncate">
                        {session.forDate && session.forDate !== session.date
                          ? session.date === selectedDate
                            ? `Applied to ${formatMonthDay(session.forDate)}`
                            : `Studied on ${formatMonthDay(session.date)}`
                          : session.category}
                        {session.note ? ` · ${session.note}` : ''}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums font-medium text-teal-700 dark:text-teal-400 shrink-0">
                      {formatSecondsHuman(session.durationSeconds)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
