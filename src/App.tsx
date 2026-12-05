import { useEffect, useMemo, useRef, useState } from 'react';
import { Bell, X } from 'lucide-react';
import {
  ActiveTimerState,
  AttendanceRecord,
  AttendanceStatus,
  ClassCancellationRange,
  CustomRepeatMode,
  DeadlineItem,
  DeadlineType,
  LeetCodeDifficulty,
  LeetCodeProblem,
  ProjectChecklistItem,
  ProjectItem,
  ProjectScheduleType,
  ProjectStatus,
  ReminderSettings,
  RepeatType,
  StudySession,
  StudyTask,
  TimerMode,
  TimetableConfig,
  TimetableOverride,
  TimetableSlot,
  ViewTab,
} from './types/study';
import {
  addDaysToDateKey,
  allocateSessionSeconds,
  formatClock,
  formatDueFromLabel,
  formatReadableDate,
  formatSecondsHuman,
  generateId,
  getDateKey,
  getDaysDifference,
  getElapsedTimerSeconds,
  getNextRevisionInterval,
  isLeetCodeTask,
  isRecurringTask,
  isTaskScheduledOnDate,
  loadActiveTimer,
  loadLeetCodeProblems,
  loadReminderSettings,
  loadSessions,
  loadTasks,
  loadTheme,
  ONE_TIME_DEFAULT_COLOR,
  saveActiveTimer,
  saveLeetCodeProblems,
  saveReminderSettings,
  saveSessions,
  saveTasks,
  saveTheme,
} from './utils/storage';
import { playTargetCompleteChime, sendDesktopNotification } from './utils/sound';
import { TopNav } from './components/TopNav';
import { TaskModal } from './components/TaskModal';
import { ProjectModal } from './components/ProjectModal';
import { DeadlineModal } from './components/DeadlineModal';
import {
  ScheduleOverrideModalTab,
  TemporaryOverrideModal,
} from './components/TemporaryOverrideModal';
import { ManualLogModal } from './components/ManualLogModal';
import { LeetCodeLogModal } from './components/LeetCodeLogModal';
import { ReminderSettingsModal } from './components/ReminderSettingsModal';
import { MiniTimerBar } from './components/MiniTimerBar';
import { TodayView } from './views/TodayView';
import { CalendarView } from './views/CalendarView';
import { ProjectsView } from './views/ProjectsView';
import { TimetableView } from './views/TimetableView';
import { RevisionsView } from './views/RevisionsView';
import { AnalyticsView } from './views/AnalyticsView';
import { HistoryView } from './views/HistoryView';
import {
  calculateSubjectAttendance,
  countAffectedClassesInRange,
  getEffectiveAttendanceRecords,
  loadAttendanceRecords,
  loadTimetableConfig,
  reconcileTodayAttendanceAfterTimetableChange,
  saveAttendanceRecords,
  saveTimetableConfig,
  syncTimetableTasks,
} from './utils/timetable';
import {
  getProjectTaskId,
  loadProjects,
  saveProjects,
  syncProjectTasks,
} from './utils/projects';
import { loadDeadlines, saveDeadlines } from './utils/deadlines';

export default function App() {
  const [timetable, setTimetable] = useState<TimetableConfig>(() => loadTimetableConfig());
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>(() =>
    loadAttendanceRecords()
  );
  const [projects, setProjects] = useState<ProjectItem[]>(() => loadProjects());
  const [deadlines, setDeadlines] = useState<DeadlineItem[]>(() => loadDeadlines());
  const [tasks, setTasks] = useState<StudyTask[]>(() => {
    const initialTimetable = loadTimetableConfig();
    const initialAttendance = loadAttendanceRecords();
    const initialProjects = loadProjects();
    const todayKey = getDateKey();
    const effective = getEffectiveAttendanceRecords(initialAttendance, initialTimetable, todayKey);
    const syncedTimetable = syncTimetableTasks(loadTasks(), initialTimetable, effective, todayKey);
    return syncProjectTasks(syncedTimetable, initialProjects);
  });
  const [sessions, setSessions] = useState<StudySession[]>(() => loadSessions());
  const [leetcodeProblems, setLeetcodeProblems] = useState<LeetCodeProblem[]>(() =>
    loadLeetCodeProblems()
  );
  const [timer, setTimer] = useState<ActiveTimerState | null>(() => loadActiveTimer());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [timerMode, setTimerMode] = useState<TimerMode>('stopwatch');
  const [activeTab, setActiveTab] = useState<ViewTab>('today');
  const [calendarSelectedDate, setCalendarSelectedDate] = useState<string>(() => getDateKey());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());

  const [selectedTaskId, setSelectedTaskId] = useState<string>(() => {
    const savedTimer = loadActiveTimer();
    if (savedTimer?.taskId) return savedTimer.taskId;
    const initialTasks = loadTasks();
    return initialTasks[0]?.id || '';
  });

  const [selectedForDate, setSelectedForDate] = useState<string>(() => {
    const savedTimer = loadActiveTimer();
    return savedTimer?.forDate || getDateKey();
  });

  const [selectedRevisionProblemId, setSelectedRevisionProblemId] = useState<string | null>(() => {
    const savedTimer = loadActiveTimer();
    return savedTimer?.revisionProblemId || null;
  });

  const [selectedChecklistItemId, setSelectedChecklistItemId] = useState<string | null>(() => {
    const savedTimer = loadActiveTimer();
    return savedTimer?.projectChecklistItemId || null;
  });

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<StudyTask | null>(null);

  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<ProjectItem | null>(null);

  const [deadlineModalOpen, setDeadlineModalOpen] = useState(false);
  const [editingDeadline, setEditingDeadline] = useState<DeadlineItem | null>(null);
  const [deadlineDefaultDate, setDeadlineDefaultDate] = useState<string | undefined>(undefined);

  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleModalDateKey, setScheduleModalDateKey] = useState<string | undefined>(undefined);
  const [scheduleModalTab, setScheduleModalTab] = useState<ScheduleOverrideModalTab | undefined>(
    undefined
  );
  const [scheduleModalSourceSlotId, setScheduleModalSourceSlotId] = useState<string | undefined>(
    undefined
  );

  const [manualLogOpen, setManualLogOpen] = useState(false);
  const [manualLogTaskId, setManualLogTaskId] = useState('');
  const [manualLogForDate, setManualLogForDate] = useState<string | undefined>(undefined);
  const [manualLogChecklistItemId, setManualLogChecklistItemId] = useState<string | null>(null);

  // LeetCode Problem Number prompt (opens when completing a LeetCode task or clicking Add Problem #)
  const [lcModalOpen, setLcModalOpen] = useState(false);
  const [lcModalTaskId, setLcModalTaskId] = useState<string | null>(null);
  const [lcModalDateKey, setLcModalDateKey] = useState<string>(getDateKey());
  const [pendingLcPrompts, setPendingLcPrompts] = useState<
    { taskId: string; dateKey: string }[]
  >([]);

  // Reminders, sound chime & notification toast
  const [reminderSettings, setReminderSettings] = useState<ReminderSettings>(() =>
    loadReminderSettings()
  );
  const [reminderModalOpen, setReminderModalOpen] = useState(false);
  const [toastBanner, setToastBanner] = useState<{
    id: number;
    title: string;
    body?: string;
  } | null>(null);

  // Mini Focus Mode (Electron always-on-top compact window + Web floating mini bar)
  const isElectron = Boolean(typeof window !== 'undefined' && window.electronAPI?.isElectron);
  const [electronMiniActive, setElectronMiniActive] = useState(false);
  const [webFloatingMiniOpen, setWebFloatingMiniOpen] = useState(false);
  const [floatingDismissed, setFloatingDismissed] = useState(false);

  const chimedKeysRef = useRef<Set<string>>(new Set());
  const prevTotalSecondsRef = useRef<number>(0);

  const showToast = (title: string, body?: string) => {
    const id = Date.now();
    setToastBanner({ id, title, body });
    window.setTimeout(() => {
      setToastBanner((current) => (current?.id === id ? null : current));
    }, 6500);
  };

  // Apply light / dark class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveTheme(theme);
  }, [theme]);

  // Persist data
  useEffect(() => {
    saveTasks(tasks);
  }, [tasks]);

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveLeetCodeProblems(leetcodeProblems);
  }, [leetcodeProblems]);

  useEffect(() => {
    saveActiveTimer(timer);
  }, [timer]);

  useEffect(() => {
    saveReminderSettings(reminderSettings);
  }, [reminderSettings]);

  useEffect(() => {
    saveTimetableConfig(timetable);
  }, [timetable]);

  useEffect(() => {
    saveAttendanceRecords(attendanceRecords);
  }, [attendanceRecords]);

  useEffect(() => {
    saveProjects(projects);
  }, [projects]);

  useEffect(() => {
    saveDeadlines(deadlines);
  }, [deadlines]);

  // Keep selectedTaskId valid
  useEffect(() => {
    if (!tasks.some((t) => t.id === selectedTaskId)) {
      setSelectedTaskId(tasks[0]?.id || '');
      setSelectedForDate(getDateKey());
    }
  }, [tasks, selectedTaskId]);

  // Live 1-second timestamp tick while timer is running
  useEffect(() => {
    if (!timer?.isRunning) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timer?.isRunning]);

  const elapsedSeconds = getElapsedTimerSeconds(timer, nowMs);

  const activeRevisionProblem = useMemo(
    () => leetcodeProblems.find((p) => p.id === selectedRevisionProblemId) || null,
    [leetcodeProblems, selectedRevisionProblemId]
  );

  const findProjectChecklistItem = (
    itemId: string | null | undefined
  ): { project: ProjectItem; item: ProjectChecklistItem } | null => {
    if (!itemId) return null;
    for (const project of projects) {
      const item = project.checklist.find((c) => c.id === itemId);
      if (item) return { project, item };
    }
    return null;
  };

  const activeProjectChecklistItem = useMemo(
    () => (activeRevisionProblem ? null : findProjectChecklistItem(selectedChecklistItemId)),
    [projects, selectedChecklistItemId, activeRevisionProblem]
  );

  const currentTodayKey = getDateKey();
  const effectiveAttendanceRecords = useMemo(
    () => getEffectiveAttendanceRecords(attendanceRecords, timetable, currentTodayKey),
    [attendanceRecords, timetable, currentTodayKey]
  );

  const dueRevisionsCount = useMemo(() => {
    const today = getDateKey();
    return leetcodeProblems.filter((p) => p.nextReviewDate <= today).length;
  }, [leetcodeProblems]);

  // Sync browser tab title while timer runs
  useEffect(() => {
    if (timer?.isRunning) {
      if (timer.revisionProblemId) {
        const revProb = leetcodeProblems.find((p) => p.id === timer.revisionProblemId);
        document.title = `${formatClock(elapsedSeconds)} · Revise LC #${revProb?.problemNumber || ''}`;
      } else if (timer.projectChecklistItemId) {
        const found = findProjectChecklistItem(timer.projectChecklistItemId);
        document.title = found
          ? `${formatClock(elapsedSeconds)} · ${found.project.name} · ${found.item.title}`
          : `${formatClock(elapsedSeconds)} · Daily Study`;
      } else {
        const activeTask = tasks.find((t) => t.id === timer.taskId);
        document.title = `${formatClock(elapsedSeconds)} · ${activeTask?.title || 'Daily Study'}`;
      }
    } else {
      document.title = 'Daily Study — Academic Task Tracker';
    }
  }, [
    timer?.isRunning,
    timer?.taskId,
    timer?.revisionProblemId,
    timer?.projectChecklistItemId,
    elapsedSeconds,
    tasks,
    projects,
    leetcodeProblems,
  ]);

  // Re-show floating bar when switching tabs with an active timer
  useEffect(() => {
    setFloatingDismissed(false);
  }, [activeTab]);

  // Target completion sound chime & desktop notification (fires once when crossing target)
  const loggedSecondsForActiveSelection = useMemo(() => {
    if (timer?.revisionProblemId || activeRevisionProblem) return 0;
    const activeChecklistId =
      timer?.projectChecklistItemId || (!timer ? selectedChecklistItemId : null);
    if (activeChecklistId) {
      return sessions
        .filter((s) => s.projectChecklistItemId === activeChecklistId)
        .reduce((sum, s) => sum + s.durationSeconds, 0);
    }
    const activeId = timer?.taskId || selectedTaskId;
    const activeDate = timer?.forDate || selectedForDate || getDateKey();
    return sessions
      .filter(
        (s) =>
          !s.revisionProblemId && s.taskId === activeId && (s.forDate || s.date) === activeDate
      )
      .reduce((sum, s) => sum + s.durationSeconds, 0);
  }, [
    sessions,
    timer,
    selectedTaskId,
    selectedForDate,
    activeRevisionProblem,
    selectedChecklistItemId,
  ]);

  useEffect(() => {
    if (!timer?.isRunning || timer.revisionProblemId) {
      prevTotalSecondsRef.current = 0;
      return;
    }

    let targetMinutes = 0;
    let label = '';
    let key = '';

    if (timer.projectChecklistItemId) {
      const found = findProjectChecklistItem(timer.projectChecklistItemId);
      if (!found) return;
      targetMinutes = found.item.targetMinutes;
      label = `${found.project.name} · ${found.item.title}`;
      key = `chk__${found.item.id}`;
    } else {
      const activeTask = tasks.find((t) => t.id === timer.taskId);
      if (!activeTask) return;
      targetMinutes = activeTask.targetMinutes;
      label = activeTask.title;
      key = `${timer.taskId}__${timer.forDate}`;
    }

    const targetSeconds = Math.max(60, targetMinutes * 60);
    const currentTotal = loggedSecondsForActiveSelection + elapsedSeconds;

    if (
      prevTotalSecondsRef.current > 0 &&
      prevTotalSecondsRef.current < targetSeconds &&
      currentTotal >= targetSeconds &&
      !chimedKeysRef.current.has(key)
    ) {
      chimedKeysRef.current.add(key);
      if (reminderSettings.soundEnabled) {
        playTargetCompleteChime();
      }
      const msg = `${label} hit its ${targetMinutes}m target — keep going for extra time or save whenever ready.`;
      if (reminderSettings.notificationsEnabled) {
        sendDesktopNotification('Target Reached · Daily Study', msg);
      }
      showToast(`Target reached · ${label}`, 'Timer continues counting extra study time.');
    }

    prevTotalSecondsRef.current = currentTotal;
  }, [
    timer?.isRunning,
    timer?.taskId,
    timer?.forDate,
    timer?.revisionProblemId,
    timer?.projectChecklistItemId,
    elapsedSeconds,
    loggedSecondsForActiveSelection,
    tasks,
    projects,
    reminderSettings.soundEnabled,
    reminderSettings.notificationsEnabled,
  ]);

  // Daily unfinished-task reminder clock check (runs every 30 seconds)
  useEffect(() => {
    if (!reminderSettings.dailyReminderEnabled) return;

    const checkDailyReminder = () => {
      const todayKey = getDateKey();
      if (reminderSettings.lastDailyReminderDate === todayKey) return;

      const now = new Date();
      const nowHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}`;

      if (nowHHMM < reminderSettings.dailyReminderTime) return;

      const pendingDaily = tasks.filter(
        (t) =>
          isRecurringTask(t) &&
          isTaskScheduledOnDate(t, todayKey) &&
          !t.completedDates.includes(todayKey)
      ).length;
      const pendingRevisions = leetcodeProblems.filter(
        (p) => p.nextReviewDate <= todayKey
      ).length;

      if (pendingDaily === 0 && pendingRevisions === 0) return;

      const parts: string[] = [];
      if (pendingDaily > 0) {
        parts.push(`${pendingDaily} daily ${pendingDaily === 1 ? 'task' : 'tasks'}`);
      }
      if (pendingRevisions > 0) {
        parts.push(
          `${pendingRevisions} LeetCode ${pendingRevisions === 1 ? 'revision' : 'revisions'}`
        );
      }
      const body = `Still open today: ${parts.join(' and ')}.`;

      if (reminderSettings.soundEnabled) {
        playTargetCompleteChime();
      }
      if (reminderSettings.notificationsEnabled) {
        sendDesktopNotification('Daily Study Reminder', body);
      }
      showToast('Daily Study Reminder', body);

      setReminderSettings((prev) => ({
        ...prev,
        lastDailyReminderDate: todayKey,
      }));
    };

    checkDailyReminder();
    const id = window.setInterval(checkDailyReminder, 30000);
    return () => window.clearInterval(id);
  }, [
    reminderSettings.dailyReminderEnabled,
    reminderSettings.dailyReminderTime,
    reminderSettings.lastDailyReminderDate,
    reminderSettings.soundEnabled,
    reminderSettings.notificationsEnabled,
    tasks,
    leetcodeProblems,
  ]);

  const handleEnterMiniMode = async () => {
    if (isElectron && window.electronAPI) {
      const active = await window.electronAPI.setMiniMode(true);
      setElectronMiniActive(active);
    } else {
      setWebFloatingMiniOpen(true);
      setFloatingDismissed(false);
    }
  };

  const handleExitMiniMode = async () => {
    if (isElectron && window.electronAPI && electronMiniActive) {
      await window.electronAPI.setMiniMode(false);
      setElectronMiniActive(false);
    }
    setWebFloatingMiniOpen(false);
    setActiveTab('today');
  };

  const markTaskDatesComplete = (taskId: string, dateKeys: string[]) => {
    if (dateKeys.length === 0) return;
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const completedSet = new Set(t.completedDates);
        for (const key of dateKeys) completedSet.add(key);
        const dateKeySet = new Set(dateKeys);
        return {
          ...t,
          completedDates: Array.from(completedSet),
          skippedDates: (t.skippedDates || []).filter((d) => !dateKeySet.has(d)),
        };
      })
    );
  };

  const markTaskDateComplete = (taskId: string, dateKey: string) => {
    markTaskDatesComplete(taskId, [dateKey]);
  };

  const enqueueLeetCodePrompts = (prompts: { taskId: string; dateKey: string }[]) => {
    if (prompts.length === 0) return;
    if (!lcModalOpen) {
      const [first, ...rest] = prompts;
      setLcModalTaskId(first.taskId);
      setLcModalDateKey(first.dateKey);
      setLcModalOpen(true);
      if (rest.length > 0) {
        setPendingLcPrompts((prev) => [...prev, ...rest]);
      }
    } else {
      setPendingLcPrompts((prev) => [...prev, ...prompts]);
    }
  };

  const handleReviewProblem = (problemId: string, solvedSolo: boolean, note?: string) => {
    const todayKey = getDateKey();
    setLeetcodeProblems((prev) =>
      prev.map((p) => {
        if (p.id !== problemId) return p;
        const nextInterval = getNextRevisionInterval(p.intervalDays, solvedSolo);
        const nextDate = addDaysToDateKey(todayKey, nextInterval);
        return {
          ...p,
          intervalDays: nextInterval,
          nextReviewDate: nextDate,
          soloStreak: solvedSolo ? p.soloStreak + 1 : 0,
          reviewHistory: [
            ...p.reviewHistory,
            {
              date: todayKey,
              solvedSolo,
              previousIntervalDays: p.intervalDays,
              nextIntervalDays: nextInterval,
              note: note || undefined,
            },
          ],
        };
      })
    );

    if (selectedRevisionProblemId === problemId) {
      setSelectedRevisionProblemId(null);
    }
  };

  const recordSession = (
    taskId: string,
    durationSeconds: number,
    studyDateKey: string,
    forDateKey: string,
    note?: string,
    revisionProblemId?: string,
    projectChecklistItemId?: string
  ) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task || durationSeconds <= 0) return;

    const revProblem = revisionProblemId
      ? leetcodeProblems.find((p) => p.id === revisionProblemId)
      : null;

    // Revision sessions always log directly without affecting daily/carryover allocations
    if (revProblem) {
      const newSession: StudySession = {
        id: generateId(),
        taskId: task.id,
        taskTitle: `Revise LC #${revProblem.problemNumber}${revProblem.title ? ` · ${revProblem.title}` : ''}`,
        category: 'LeetCode Revision',
        date: studyDateKey,
        revisionProblemId: revProblem.id,
        durationSeconds,
        note: note || undefined,
        loggedAt: new Date().toISOString(),
      };
      setSessions((prev) => [newSession, ...prev]);
      return;
    }

    // Optional project checklist task session: logs under project's label & color and tracks checklist progress
    if (projectChecklistItemId) {
      const found = findProjectChecklistItem(projectChecklistItemId);
      if (found) {
        const { project, item } = found;
        const newSession: StudySession = {
          id: generateId(),
          taskId: task.id,
          taskTitle: `${project.name} · ${item.title}`,
          category: project.name,
          date: studyDateKey,
          projectChecklistItemId: item.id,
          durationSeconds,
          note: note || undefined,
          loggedAt: new Date().toISOString(),
        };
        setSessions((prev) => [newSession, ...prev]);

        const priorChecklistSecs = sessions
          .filter((s) => s.projectChecklistItemId === item.id)
          .reduce((sum, s) => sum + s.durationSeconds, 0);
        const totalChecklistSecs = priorChecklistSecs + durationSeconds;

        if (!item.completed && totalChecklistSecs >= item.targetMinutes * 60) {
          setProjects((prev) =>
            prev.map((p) =>
              p.id !== project.id
                ? p
                : {
                    ...p,
                    checklist: p.checklist.map((c) =>
                      c.id === item.id
                        ? { ...c, completed: true, completedDate: studyDateKey }
                        : c
                    ),
                  }
            )
          );
          showToast(
            `Checklist done · ${item.title}`,
            `${project.name} · ${formatSecondsHuman(totalChecklistSecs)} logged`
          );
        }

        // Also credit scheduled non-flexible project completion for that day if project target met
        if (!task.flexible && isTaskScheduledOnDate(task, forDateKey)) {
          const priorProjDaySecs = sessions
            .filter(
              (s) =>
                !s.revisionProblemId &&
                s.taskId === task.id &&
                (s.forDate || s.date) === forDateKey
            )
            .reduce((sum, s) => sum + s.durationSeconds, 0);
          if (priorProjDaySecs + durationSeconds >= task.targetMinutes * 60) {
            markTaskDateComplete(task.id, forDateKey);
          }
        }
        return;
      }
    }

    // Waterfall allocation: fill primary day up to target -> spill extra into remaining due days -> leftover back to primary
    const allocations = allocateSessionSeconds(
      task,
      durationSeconds,
      studyDateKey,
      forDateKey,
      sessions
    );

    if (allocations.length === 0) return;

    const nowIso = new Date().toISOString();
    const createdSessions: StudySession[] = allocations.map((alloc) => {
      const dateMode = task.source === 'timetable' ? task.dateModes?.[alloc.forDate] : undefined;
      const resolvedTitle =
        dateMode === 'revise'
          ? `${task.title} · Revise Previous Topics`
          : dateMode === 'catchup'
          ? `${task.title} · Collect Notes & Catch Up`
          : task.title;
      return {
        id: generateId(),
        taskId: task.id,
        taskTitle: resolvedTitle,
        category: task.category,
        date: studyDateKey,
        forDate: alloc.forDate !== studyDateKey ? alloc.forDate : undefined,
        durationSeconds: alloc.seconds,
        note: note || undefined,
        loggedAt: nowIso,
      };
    });

    setSessions((prev) => [...createdSessions, ...prev]);

    const datesCompletedNow = allocations
      .filter((a) => a.completesDate)
      .map((a) => a.forDate);

    if (datesCompletedNow.length > 0) {
      if (isLeetCodeTask(task)) {
        enqueueLeetCodePrompts(
          datesCompletedNow.map((dateKey) => ({ taskId: task.id, dateKey }))
        );
      } else {
        markTaskDatesComplete(task.id, datesCompletedNow);
      }
    }

    // Friendly confirmation when extra time automatically flowed into due days or today
    const overflowAllocs = allocations.filter((a) => a.isOverflow);
    if (overflowAllocs.length > 0) {
      const dueOverflows = overflowAllocs.filter((a) => a.forDate < studyDateKey);
      const todayOverflow = overflowAllocs.find((a) => a.forDate === studyDateKey);
      const primaryAlloc = allocations.find((a) => !a.isOverflow);

      if (dueOverflows.length > 0) {
        const totalDueSeconds = dueOverflows.reduce((sum, a) => sum + a.seconds, 0);
        const clearedDueCount = dueOverflows.filter((a) => a.completesDate).length;
        const dueSummary =
          dueOverflows.length === 1
            ? formatDueFromLabel(dueOverflows[0].forDate, studyDateKey)
            : `${dueOverflows.length} due days`;

        const title =
          clearedDueCount > 0
            ? `Cleared ${
                clearedDueCount === 1 && dueOverflows.length === 1
                  ? dueSummary
                  : `${clearedDueCount} due ${clearedDueCount === 1 ? 'day' : 'days'}`
              }`
            : `Extra time applied to ${dueSummary}`;

        const parts = [`${formatSecondsHuman(totalDueSeconds)} allocated to ${dueSummary}`];
        if (todayOverflow && todayOverflow.seconds > 0) {
          parts.push(`${formatSecondsHuman(todayOverflow.seconds)} applied to Today`);
        } else if (primaryAlloc && primaryAlloc.seconds > 0) {
          parts.push(
            `${formatSecondsHuman(primaryAlloc.seconds)} on ${formatReadableDate(primaryAlloc.forDate)}`
          );
        }
        showToast(title, parts.join(' · '));
      } else if (todayOverflow) {
        showToast(
          'Due day cleared · Extra applied to Today',
          `${formatSecondsHuman(todayOverflow.seconds)} credited to Today's work`
        );
      }
    }
  };

  const handleSelectTask = (taskId: string, forDate?: string) => {
    setSelectedRevisionProblemId(null);
    setSelectedChecklistItemId(null);
    setSelectedTaskId(taskId);
    setSelectedForDate(forDate || getDateKey());
  };

  const handleSelectRevisionProblem = (problem: LeetCodeProblem) => {
    const lcTask = tasks.find((t) => isLeetCodeTask(t)) || tasks[0];
    if (!lcTask) return;
    setSelectedRevisionProblemId(problem.id);
    setSelectedChecklistItemId(null);
    setSelectedTaskId(lcTask.id);
    setSelectedForDate(getDateKey());
    setActiveTab('today');
    handleStartTimer(lcTask.id, getDateKey(), problem.id);
  };

  const handleStartTimer = (
    taskId: string,
    forDate: string,
    revisionProblemId?: string,
    projectChecklistItemId?: string
  ) => {
    setSelectedTaskId(taskId);
    setSelectedForDate(forDate);
    setSelectedRevisionProblemId(revisionProblemId || null);
    setSelectedChecklistItemId(revisionProblemId ? null : projectChecklistItemId || null);
    const now = Date.now();

    if (
      timer &&
      (timer.taskId !== taskId ||
        timer.forDate !== forDate ||
        (timer.revisionProblemId || undefined) !== (revisionProblemId || undefined) ||
        (timer.projectChecklistItemId || undefined) !== (projectChecklistItemId || undefined))
    ) {
      const prevElapsed = getElapsedTimerSeconds(timer, now);
      if (prevElapsed >= 10) {
        recordSession(
          timer.taskId,
          prevElapsed,
          getDateKey(),
          timer.forDate,
          undefined,
          timer.revisionProblemId,
          timer.projectChecklistItemId
        );
      }
    }

    const isSameSelection =
      timer &&
      timer.taskId === taskId &&
      timer.forDate === forDate &&
      (timer.revisionProblemId || undefined) === (revisionProblemId || undefined) &&
      (timer.projectChecklistItemId || undefined) === (projectChecklistItemId || undefined);

    setTimer({
      taskId,
      forDate,
      revisionProblemId,
      projectChecklistItemId: revisionProblemId ? undefined : projectChecklistItemId,
      mode: timerMode,
      isRunning: true,
      accumulatedSeconds: isSameSelection ? getElapsedTimerSeconds(timer, now) : 0,
      startedAt: now,
    });
    setNowMs(now);
  };

  const handlePauseTimer = () => {
    if (!timer || !timer.isRunning) return;
    const now = Date.now();
    const total = getElapsedTimerSeconds(timer, now);
    setTimer({
      ...timer,
      isRunning: false,
      accumulatedSeconds: total,
      startedAt: null,
    });
    setNowMs(now);
  };

  const handleResumeTimer = () => {
    if (!timer || timer.isRunning) return;
    const now = Date.now();
    setTimer({
      ...timer,
      isRunning: true,
      startedAt: now,
    });
    setNowMs(now);
  };

  const handleResetTimer = () => {
    setTimer(null);
  };

  const handleFinishTimer = (note: string, revisionOutcome?: 'solo' | 'assisted') => {
    if (!timer) return;
    const finalSeconds = getElapsedTimerSeconds(timer, Date.now());
    const finishedForDate = timer.forDate;
    const finishedRevisionId = timer.revisionProblemId;
    const finishedChecklistId = timer.projectChecklistItemId;
    const todayKey = getDateKey();

    if (finalSeconds > 0) {
      recordSession(
        timer.taskId,
        finalSeconds,
        todayKey,
        finishedForDate,
        note,
        finishedRevisionId,
        finishedChecklistId
      );
    }

    if (finishedRevisionId && revisionOutcome) {
      handleReviewProblem(finishedRevisionId, revisionOutcome === 'solo', note);
    }

    setTimer(null);
    if (finishedForDate !== todayKey) {
      setSelectedForDate(todayKey);
    }
  };

  const collectSkippedBreakDays = (
    existingSkipped: string[],
    pausedSince: string | undefined,
    todayKey: string
  ): string[] => {
    if (!pausedSince || pausedSince >= todayKey) return existingSkipped;
    const set = new Set(existingSkipped);
    const totalDays = Math.min(90, getDaysDifference(pausedSince, todayKey));
    for (let i = 0; i < totalDays; i += 1) {
      set.add(addDaysToDateKey(pausedSince, i));
    }
    return Array.from(set);
  };

  // Task CRUD
  const handleSaveTask = (data: {
    title: string;
    category: string;
    repeat: RepeatType;
    customRepeatMode?: CustomRepeatMode;
    intervalDays?: number;
    daysOfWeek?: number[];
    paused: boolean;
    color: string;
    targetMinutes: number;
    carryOverMissed: boolean;
    startDate: string;
  }) => {
    const todayKey = getDateKey();
    const isHabit = data.repeat === 'daily' || data.repeat === 'custom';
    const resolvedColor = isHabit ? data.color : ONE_TIME_DEFAULT_COLOR;

    if (editingTask) {
      const wasPaused = Boolean(editingTask.paused);
      const nextPaused = isHabit ? data.paused : false;
      const nextSkipped =
        wasPaused && !nextPaused
          ? collectSkippedBreakDays(editingTask.skippedDates || [], editingTask.pausedSince, todayKey)
          : editingTask.skippedDates || [];

      if (!wasPaused && nextPaused && timer?.taskId === editingTask.id && !timer.revisionProblemId) {
        setTimer(null);
      }

      setTasks((prev) =>
        prev.map((t) =>
          t.id === editingTask.id
            ? {
                ...t,
                title: data.title,
                category: data.category,
                repeat: data.repeat,
                customRepeatMode: data.repeat === 'custom' ? data.customRepeatMode : undefined,
                intervalDays: data.repeat === 'custom' ? data.intervalDays : undefined,
                daysOfWeek: data.repeat === 'custom' ? data.daysOfWeek : undefined,
                paused: nextPaused,
                pausedSince: nextPaused ? editingTask.pausedSince || todayKey : undefined,
                skippedDates: nextSkipped,
                color: resolvedColor,
                targetMinutes: data.targetMinutes,
                carryOverMissed: data.carryOverMissed,
                startDate: data.startDate,
              }
            : t
        )
      );

      // Keep Timetable subject color & default target synced when editing a timetable task
      if (editingTask.source === 'timetable' && editingTask.courseCode) {
        setTimetable((prev) => ({
          ...prev,
          subjects: prev.subjects.map((s) =>
            s.code === editingTask.courseCode
              ? {
                  ...s,
                  name: data.title,
                  color: resolvedColor,
                  defaultTargetMinutes: data.targetMinutes,
                }
              : s
          ),
        }));
      }

      setEditingTask(null);
    } else {
      const newTask: StudyTask = {
        id: generateId(),
        title: data.title,
        category: data.category,
        repeat: data.repeat,
        customRepeatMode: data.repeat === 'custom' ? data.customRepeatMode : undefined,
        intervalDays: data.repeat === 'custom' ? data.intervalDays : undefined,
        daysOfWeek: data.repeat === 'custom' ? data.daysOfWeek : undefined,
        paused: false,
        color: resolvedColor,
        targetMinutes: data.targetMinutes,
        startDate: data.startDate || todayKey,
        carryOverMissed: data.carryOverMissed,
        completedDates: [],
        skippedDates: [],
        createdAt: new Date().toISOString(),
      };
      setTasks((prev) => [newTask, ...prev]);
      if (!timer?.isRunning) {
        setSelectedRevisionProblemId(null);
        setSelectedTaskId(newTask.id);
        setSelectedForDate(todayKey);
      }
    }
  };

  const handleTogglePauseTask = (taskId: string) => {
    const todayKey = getDateKey();
    const target = tasks.find((t) => t.id === taskId);
    if (!target || !isRecurringTask(target)) return;

    const nextPaused = !target.paused;
    if (nextPaused && timer?.taskId === taskId && !timer.revisionProblemId) {
      setTimer(null);
    }

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        if (nextPaused) {
          return {
            ...t,
            paused: true,
            pausedSince: todayKey,
          };
        }
        return {
          ...t,
          paused: false,
          pausedSince: undefined,
          skippedDates: collectSkippedBreakDays(t.skippedDates || [], t.pausedSince, todayKey),
        };
      })
    );

    showToast(
      nextPaused ? `Paused · ${target.title}` : `Resumed · ${target.title}`,
      nextPaused
        ? 'Taking a break — no missed days will build up while paused.'
        : 'Back on schedule from today.'
    );
  };

  // Clicking checkbox on a task (intercepts LeetCode tasks when checking complete to ask for problem #)
  const handleToggleCompleteDate = (taskId: string, dateKey: string) => {
    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;

    const alreadyCompleted = task.completedDates.includes(dateKey);
    if (!alreadyCompleted && isLeetCodeTask(task)) {
      setLcModalTaskId(task.id);
      setLcModalDateKey(dateKey);
      setLcModalOpen(true);
      return;
    }

    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const exists = t.completedDates.includes(dateKey);
        return {
          ...t,
          completedDates: exists
            ? t.completedDates.filter((d) => d !== dateKey)
            : [...t.completedDates, dateKey],
          skippedDates: (t.skippedDates || []).filter((d) => d !== dateKey),
        };
      })
    );

    if (selectedTaskId === taskId && selectedForDate === dateKey && dateKey !== getDateKey()) {
      setSelectedForDate(getDateKey());
    }
  };

  // Save submitted LeetCode problem number + schedule 3-day revision + mark task date complete
  const handleSaveLeetCodeProblem = (data: {
    problemNumber: string;
    title: string;
    difficulty: LeetCodeDifficulty;
    note: string;
    solvedDate: string;
  }) => {
    const firstReviewDate = addDaysToDateKey(data.solvedDate, 3);

    setLeetcodeProblems((prev) => {
      // If same problem number already exists, update its metadata & reset next review if earlier
      const existing = prev.find(
        (p) => p.problemNumber.toLowerCase() === data.problemNumber.toLowerCase()
      );
      if (existing) {
        return prev.map((p) =>
          p.id === existing.id
            ? {
                ...p,
                title: data.title || p.title,
                difficulty: data.difficulty,
                note: data.note || p.note,
                solvedDate: data.solvedDate,
                intervalDays: 3,
                nextReviewDate: firstReviewDate,
              }
            : p
        );
      }

      const newProblem: LeetCodeProblem = {
        id: generateId(),
        problemNumber: data.problemNumber,
        title: data.title || undefined,
        difficulty: data.difficulty,
        solvedDate: data.solvedDate,
        intervalDays: 3,
        nextReviewDate: firstReviewDate,
        soloStreak: 0,
        reviewHistory: [],
        note: data.note || undefined,
        createdAt: new Date().toISOString(),
      };
      return [newProblem, ...prev];
    });

    if (lcModalTaskId) {
      markTaskDateComplete(lcModalTaskId, lcModalDateKey);
      if (
        selectedTaskId === lcModalTaskId &&
        selectedForDate === lcModalDateKey &&
        lcModalDateKey !== getDateKey()
      ) {
        setSelectedForDate(getDateKey());
      }
    }
  };

  const handleDeleteLeetCodeProblem = (problemId: string) => {
    if (timer?.revisionProblemId === problemId) {
      setTimer(null);
    }
    if (selectedRevisionProblemId === problemId) {
      setSelectedRevisionProblemId(null);
    }
    setLeetcodeProblems((prev) => prev.filter((p) => p.id !== problemId));
  };

  const handleSkipMissedDates = (taskId: string, dateKeys: string[]) => {
    if (dateKeys.length === 0) return;
    const skipSet = new Set(dateKeys);
    if (timer?.taskId === taskId && !timer.revisionProblemId && skipSet.has(timer.forDate)) {
      setTimer(null);
    }
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const merged = new Set([...(t.skippedDates || []), ...dateKeys]);
        return { ...t, skippedDates: Array.from(merged) };
      })
    );
    if (selectedTaskId === taskId && skipSet.has(selectedForDate)) {
      setSelectedForDate(getDateKey());
    }
  };

  const handleUpdateTimetable = (
    next: TimetableConfig,
    toastInfo?: { title: string; body?: string }
  ) => {
    const todayKey = getDateKey();
    const reconciledAttendance = reconcileTodayAttendanceAfterTimetableChange(
      attendanceRecords,
      timetable,
      next,
      todayKey
    );
    const effective = getEffectiveAttendanceRecords(reconciledAttendance, next, todayKey);
    setTimetable(next);
    if (reconciledAttendance !== attendanceRecords) {
      setAttendanceRecords(reconciledAttendance);
    }
    setTasks((prev) => syncTimetableTasks(prev, next, effective, todayKey));
    if (toastInfo) {
      showToast(toastInfo.title, toastInfo.body);
    }
  };

  const handleSaveCancellationRange = (range: ClassCancellationRange) => {
    const todayKey = getDateKey();
    const existing = timetable.cancellationRanges || [];
    const isEditing = existing.some((r) => r.id === range.id);
    const nextRanges = isEditing
      ? existing.map((r) => (r.id === range.id ? range : r))
      : [...existing, range];

    const nextConfig: TimetableConfig = {
      ...timetable,
      cancellationRanges: nextRanges,
    };

    const effective = getEffectiveAttendanceRecords(attendanceRecords, nextConfig, todayKey);
    setTimetable(nextConfig);
    setTasks((prev) => syncTimetableTasks(prev, nextConfig, effective, todayKey));

    const subj = timetable.subjects.find((s) => s.code === range.subjectCode);
    const label = range.subjectCode === 'ALL' ? 'All Classes' : subj?.shortName || range.subjectCode;
    const impact = countAffectedClassesInRange(range, nextConfig);
    const dateRangeText =
      range.startDate === range.endDate
        ? formatReadableDate(range.startDate)
        : `${formatReadableDate(range.startDate)} – ${formatReadableDate(range.endDate)}`;
    const countPart =
      impact.totalSlots > 0
        ? ` (${impact.totalSlots} ${impact.totalSlots === 1 ? 'class' : 'classes'})`
        : '';

    showToast(
      `${isEditing ? 'Updated' : 'Saved'} cancelled range · ${label}`,
      `${dateRangeText}${countPart}${
        range.autoCreateRevisionTask
          ? ' · Auto-creates Revise previous topics tasks'
          : ' · Excluded from attendance'
      }`
    );
  };

  const handleDeleteCancellationRange = (rangeId: string) => {
    const todayKey = getDateKey();
    const target = (timetable.cancellationRanges || []).find((r) => r.id === rangeId);
    const nextConfig: TimetableConfig = {
      ...timetable,
      cancellationRanges: (timetable.cancellationRanges || []).filter((r) => r.id !== rangeId),
    };
    const effective = getEffectiveAttendanceRecords(attendanceRecords, nextConfig, todayKey);
    setTimetable(nextConfig);
    setTasks((prev) => syncTimetableTasks(prev, nextConfig, effective, todayKey));

    if (target) {
      const subj = timetable.subjects.find((s) => s.code === target.subjectCode);
      const label =
        target.subjectCode === 'ALL' ? 'All Classes' : subj?.shortName || target.subjectCode;
      showToast(
        `Removed cancelled range · ${label}`,
        'Schedule, attendance, and auto-tasks updated.'
      );
    }
  };

  const handleOpenScheduleChange = (options?: {
    dateKey?: string;
    tab?: ScheduleOverrideModalTab;
    sourceSlotId?: string;
  }) => {
    setScheduleModalDateKey(options?.dateKey);
    setScheduleModalTab(options?.tab);
    setScheduleModalSourceSlotId(options?.sourceSlotId);
    setScheduleModalOpen(true);
  };

  const handleSaveTimetableOverride = (override: TimetableOverride) => {
    const todayKey = getDateKey();
    const nextConfig: TimetableConfig = {
      ...timetable,
      overrides: [...(timetable.overrides || []), override],
    };

    // Migrate already-marked attendance on startDate cleanly when a slot is moved or swapped
    let nextRecords = attendanceRecords;
    let migrated = false;
    if (
      (override.overrideKind === 'move_slot' ||
        override.overrideKind === 'swap_slots' ||
        override.overrideKind === 'patch_slots') &&
      Array.isArray(override.cancelledBaseSlotIds) &&
      override.cancelledBaseSlotIds.length > 0 &&
      override.slots.length > 0
    ) {
      const slotMigrationMap = new Map<string, TimetableSlot>();
      override.cancelledBaseSlotIds.forEach((oldId, idx) => {
        const replacement = override.slots[idx];
        if (replacement) {
          slotMigrationMap.set(oldId, replacement);
        }
      });

      if (slotMigrationMap.size > 0) {
        nextRecords = attendanceRecords.map((rec) => {
          if (rec.date === override.startDate && slotMigrationMap.has(rec.slotId)) {
            const targetSlot = slotMigrationMap.get(rec.slotId)!;
            if (targetSlot.subjectCode === 'MENTORING') return rec;
            migrated = true;
            return {
              ...rec,
              id: `${rec.date}__${targetSlot.id}`,
              slotId: targetSlot.id,
              subjectCode: targetSlot.subjectCode,
              updatedAt: new Date().toISOString(),
            };
          }
          return rec;
        });
      }
    }

    const reconciled = reconcileTodayAttendanceAfterTimetableChange(
      nextRecords,
      timetable,
      nextConfig,
      todayKey
    );
    const effective = getEffectiveAttendanceRecords(reconciled, nextConfig, todayKey);

    setTimetable(nextConfig);
    if (migrated || reconciled !== attendanceRecords) {
      setAttendanceRecords(reconciled);
    }
    setTasks((prev) => syncTimetableTasks(prev, nextConfig, effective, todayKey));

    showToast(
      override.title,
      override.endDate === override.startDate
        ? `Applied for ${formatReadableDate(override.startDate)} — schedule & attendance updated.`
        : `Active ${formatReadableDate(override.startDate)} – ${formatReadableDate(override.endDate)}, then reverts automatically.`
    );
  };

  const handleDeleteTimetableOverride = (overrideId: string) => {
    const target = (timetable.overrides || []).find((ov) => ov.id === overrideId);
    const todayKey = getDateKey();
    const nextConfig: TimetableConfig = {
      ...timetable,
      overrides: (timetable.overrides || []).filter((ov) => ov.id !== overrideId),
    };
    const reconciled = reconcileTodayAttendanceAfterTimetableChange(
      attendanceRecords,
      timetable,
      nextConfig,
      todayKey
    );
    const effective = getEffectiveAttendanceRecords(reconciled, nextConfig, todayKey);

    setTimetable(nextConfig);
    if (reconciled !== attendanceRecords) {
      setAttendanceRecords(reconciled);
    }
    setTasks((prev) => syncTimetableTasks(prev, nextConfig, effective, todayKey));

    if (target) {
      showToast('Reverted schedule change', `Removed "${target.title}".`);
    }
  };

  const handleMarkClassAttendance = (
    dateKey: string,
    slotId: string,
    subjectCode: string,
    status: AttendanceStatus | null
  ) => {
    const todayKey = getDateKey();
    const nowIso = new Date().toISOString();

    const filtered = attendanceRecords.filter(
      (r) => !(r.date === dateKey && r.slotId === slotId)
    );
    const nextRecords: AttendanceRecord[] =
      status === null
        ? filtered
        : [
            ...filtered,
            {
              id: `${dateKey}__${slotId}`,
              date: dateKey,
              slotId,
              subjectCode,
              status,
              updatedAt: nowIso,
            },
          ];

    const effective = getEffectiveAttendanceRecords(nextRecords, timetable, todayKey);
    setAttendanceRecords(nextRecords);
    setTasks((prev) => syncTimetableTasks(prev, timetable, effective, todayKey));

    const subject = timetable.subjects.find((s) => s.code === subjectCode);
    if (!subject) return;

    const stats = calculateSubjectAttendance(subjectCode, effective);
    if (status === 'attended') {
      const pctText =
        stats.percentage !== null ? `${stats.percentage}% (${stats.attended}/${stats.conducted})` : '';
      const taskNote = subject.autoCreateTasks
        ? dateKey === todayKey
          ? `Task ready: Learn today's topic & make notes (${subject.defaultTargetMinutes}m)`
          : `Added to Due From Previous Days (${subject.defaultTargetMinutes}m)`
        : 'Attendance updated';
      showToast(
        `Attended · ${subject.shortName}${pctText ? ` · ${pctText}` : ''}`,
        taskNote
      );
    } else if (status === 'absent') {
      const pctText =
        stats.percentage !== null ? `${stats.percentage}% (${stats.attended}/${stats.conducted})` : '';
      const parts: string[] = [];
      if (!stats.isSafe && stats.percentage !== null) {
        parts.push(
          `Attend next ${stats.neededFor75} ${stats.neededFor75 === 1 ? 'class' : 'classes'} for 75%`
        );
      }
      if (subject.autoCreateTasks) {
        parts.push(
          dateKey === todayKey
            ? `Task ready: Collect notes & catch up (${subject.defaultTargetMinutes}m)`
            : `Collect notes & catch up added to Due From Previous Days (${subject.defaultTargetMinutes}m)`
        );
      }
      showToast(
        `Missed · ${subject.shortName}${pctText ? ` · ${pctText}` : ''}`,
        parts.join(' · ') || 'Attendance updated'
      );
    } else if (status === 'cancelled') {
      const taskNote = subject.autoCreateTasks
        ? dateKey === todayKey
          ? `Excluded from attendance · Task ready: Revise previous topics (${subject.defaultTargetMinutes}m)`
          : `Excluded from attendance · Revise previous topics added to Due From Previous Days (${subject.defaultTargetMinutes}m)`
        : `Excluded from attendance (${stats.cancelled} cancelled total)`;
      showToast(`Cancelled · ${subject.shortName}`, taskNote);
    }
  };

  const handleMarkAllDayStatus = (
    dateKey: string,
    slotsToMark: { slotId: string; subjectCode: string }[],
    status: AttendanceStatus
  ) => {
    if (slotsToMark.length === 0) return;
    const todayKey = getDateKey();
    const nowIso = new Date().toISOString();
    const targetSlotIds = new Set(slotsToMark.map((s) => s.slotId));

    const kept = attendanceRecords.filter(
      (r) => !(r.date === dateKey && targetSlotIds.has(r.slotId))
    );
    const added: AttendanceRecord[] = slotsToMark.map((s) => ({
      id: `${dateKey}__${s.slotId}`,
      date: dateKey,
      slotId: s.slotId,
      subjectCode: s.subjectCode,
      status,
      updatedAt: nowIso,
    }));

    const nextRecords = [...kept, ...added];
    const effective = getEffectiveAttendanceRecords(nextRecords, timetable, todayKey);
    setAttendanceRecords(nextRecords);
    setTasks((prev) => syncTimetableTasks(prev, timetable, effective, todayKey));

    const noun = slotsToMark.length === 1 ? 'class' : 'classes';
    if (status === 'attended') {
      showToast(
        `Marked ${slotsToMark.length} ${noun} attended`,
        dateKey === todayKey
          ? 'Topic & notes tasks (30m) generated and attendance updated.'
          : 'Attendance updated and class tasks added to Due From Previous Days.'
      );
    } else if (status === 'absent') {
      showToast(
        `Marked ${slotsToMark.length} ${noun} missed`,
        dateKey === todayKey
          ? 'Attendance updated and Collect notes & catch up tasks created.'
          : 'Attendance updated and Collect notes & catch up tasks added to Due From Previous Days.'
      );
    } else {
      showToast(
        `Marked ${slotsToMark.length} ${noun} cancelled`,
        'Excluded from attendance and Revise previous topics tasks created.'
      );
    }
  };

  const handleOpenCalendarOnDate = (dateKey: string) => {
    setCalendarSelectedDate(dateKey);
    setActiveTab('calendar');
  };

  const handleFocusTaskFromCalendar = (taskId: string, dateKey: string) => {
    setSelectedRevisionProblemId(null);
    setSelectedChecklistItemId(null);
    setSelectedTaskId(taskId);
    setSelectedForDate(dateKey);
    setActiveTab('today');
    handleStartTimer(taskId, dateKey);
  };

  // Project CRUD & Optional Checklist Task Handlers
  const handleSaveProject = (data: {
    name: string;
    description: string;
    color: string;
    scheduleType: ProjectScheduleType;
    customRepeatMode?: CustomRepeatMode;
    intervalDays?: number;
    daysOfWeek?: number[];
    carryOverMissed: boolean;
    defaultTargetMinutes: number;
    status: ProjectStatus;
    startDate: string;
  }) => {
    let nextProjects: ProjectItem[];
    if (editingProject) {
      nextProjects = projects.map((p) =>
        p.id === editingProject.id
          ? {
              ...p,
              name: data.name,
              description: data.description || undefined,
              color: data.color,
              scheduleType: data.scheduleType,
              customRepeatMode: data.customRepeatMode,
              intervalDays: data.intervalDays,
              daysOfWeek: data.daysOfWeek,
              carryOverMissed: data.carryOverMissed,
              defaultTargetMinutes: data.defaultTargetMinutes,
              status: data.status,
              startDate: data.startDate,
            }
          : p
      );
      setEditingProject(null);
      showToast(`Updated project · ${data.name}`);
    } else {
      const newProject: ProjectItem = {
        id: generateId(),
        name: data.name,
        description: data.description || undefined,
        color: data.color,
        scheduleType: data.scheduleType,
        customRepeatMode: data.customRepeatMode,
        intervalDays: data.intervalDays,
        daysOfWeek: data.daysOfWeek,
        carryOverMissed: data.carryOverMissed,
        defaultTargetMinutes: data.defaultTargetMinutes,
        status: 'active',
        startDate: data.startDate || getDateKey(),
        checklist: [],
        createdAt: new Date().toISOString(),
      };
      nextProjects = [newProject, ...projects];
      showToast(`Created project · ${data.name}`, 'Ready to focus directly or add checklist tasks.');
    }

    setProjects(nextProjects);
    setTasks((prev) => syncProjectTasks(prev, nextProjects));
  };

  const handleUpdateProjectStatus = (projectId: string, status: ProjectStatus) => {
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    if (status !== 'active' && timer?.taskId === getProjectTaskId(projectId)) {
      setTimer(null);
    }
    const nextProjects = projects.map((p) => (p.id === projectId ? { ...p, status } : p));
    setProjects(nextProjects);
    setTasks((prev) => syncProjectTasks(prev, nextProjects));
    showToast(
      status === 'active'
        ? `Resumed · ${target.name}`
        : status === 'paused'
        ? `Paused · ${target.name}`
        : `Completed · ${target.name}`
    );
  };

  const handleDeleteProject = (projectId: string) => {
    const projTaskId = getProjectTaskId(projectId);
    if (timer?.taskId === projTaskId) {
      setTimer(null);
    }
    if (selectedTaskId === projTaskId) {
      setSelectedChecklistItemId(null);
    }
    const nextProjects = projects.filter((p) => p.id !== projectId);
    setProjects(nextProjects);
    setTasks((prev) => syncProjectTasks(prev, nextProjects));
  };

  const handleFocusProject = (projectId: string, checklistItemId?: string) => {
    const projTaskId = getProjectTaskId(projectId);
    const todayKey = getDateKey();
    setSelectedRevisionProblemId(null);
    setSelectedTaskId(projTaskId);
    setSelectedForDate(todayKey);
    setSelectedChecklistItemId(checklistItemId || null);
    setActiveTab('today');
    handleStartTimer(projTaskId, todayKey, undefined, checklistItemId);
  };

  const handleOpenManualLogProject = (projectId: string, checklistItemId?: string) => {
    setManualLogTaskId(getProjectTaskId(projectId));
    setManualLogForDate(undefined);
    setManualLogChecklistItemId(checklistItemId || null);
    setManualLogOpen(true);
  };

  const handleAddChecklistItem = (
    projectId: string,
    title: string,
    targetMinutes: number,
    startFocusImmediately?: boolean
  ) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) return;
    const newItemId = generateId();
    const newItem: ProjectChecklistItem = {
      id: newItemId,
      title: cleanTitle,
      targetMinutes: Math.max(5, Math.min(720, targetMinutes || 30)),
      completed: false,
      createdAt: new Date().toISOString(),
    };
    const nextProjects = projects.map((p) =>
      p.id === projectId ? { ...p, checklist: [...p.checklist, newItem] } : p
    );
    setProjects(nextProjects);
    setTasks((prev) => syncProjectTasks(prev, nextProjects));

    if (startFocusImmediately) {
      handleFocusProject(projectId, newItemId);
    }
  };

  const handleToggleChecklistItem = (projectId: string, itemId: string) => {
    const todayKey = getDateKey();
    setProjects((prev) =>
      prev.map((p) =>
        p.id !== projectId
          ? p
          : {
              ...p,
              checklist: p.checklist.map((c) =>
                c.id !== itemId
                  ? c
                  : {
                      ...c,
                      completed: !c.completed,
                      completedDate: !c.completed ? todayKey : undefined,
                    }
              ),
            }
      )
    );
  };

  const handleUpdateChecklistItemTarget = (
    projectId: string,
    itemId: string,
    targetMinutes: number
  ) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.id !== projectId
          ? p
          : {
              ...p,
              checklist: p.checklist.map((c) =>
                c.id === itemId
                  ? { ...c, targetMinutes: Math.max(5, Math.min(720, targetMinutes || 30)) }
                  : c
              ),
            }
      )
    );
  };

  const handleDeleteChecklistItem = (projectId: string, itemId: string) => {
    if (timer?.projectChecklistItemId === itemId) {
      setTimer(null);
    }
    if (selectedChecklistItemId === itemId) {
      setSelectedChecklistItemId(null);
    }
    setProjects((prev) =>
      prev.map((p) =>
        p.id !== projectId
          ? p
          : {
              ...p,
              checklist: p.checklist.filter((c) => c.id !== itemId),
            }
      )
    );
  };

  const handleUpdateSemesterStartDate = (startDate: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return;
    handleUpdateTimetable(
      {
        ...timetable,
        semesterStartDate: startDate,
      },
      {
        title: `Semester start updated · ${formatReadableDate(startDate)}`,
        body: 'Total scheduled classes and unmarked attendance counts recalculated.',
      }
    );
  };

  const handleAddManualAttendance = (subjectCode: string, status: AttendanceStatus) => {
    const todayKey = getDateKey();
    const record: AttendanceRecord = {
      id: generateId(),
      date: todayKey,
      slotId: `manual-${generateId()}`,
      subjectCode,
      status,
      updatedAt: new Date().toISOString(),
    };
    const nextRecords = [...attendanceRecords, record];
    const effective = getEffectiveAttendanceRecords(nextRecords, timetable, todayKey);
    setAttendanceRecords(nextRecords);
    setTasks((prev) => syncTimetableTasks(prev, timetable, effective, todayKey));

    const subject = timetable.subjects.find((s) => s.code === subjectCode);
    if (subject && status === 'cancelled') {
      showToast(
        `Cancelled · ${subject.shortName}`,
        subject.autoCreateTasks
          ? `Excluded from attendance · Task ready: Revise previous topics (${subject.defaultTargetMinutes}m)`
          : 'Excluded from attendance'
      );
    } else if (subject && status === 'absent' && subject.autoCreateTasks) {
      showToast(
        `Missed · ${subject.shortName}`,
        `Task ready: Collect notes & catch up (${subject.defaultTargetMinutes}m)`
      );
    }
  };

  const handleUndoLastSubjectAttendance = (subjectCode: string) => {
    const todayKey = getDateKey();
    let lastIdx = -1;
    for (let i = attendanceRecords.length - 1; i >= 0; i -= 1) {
      if (attendanceRecords[i].subjectCode === subjectCode) {
        lastIdx = i;
        break;
      }
    }
    if (lastIdx === -1) return;
    const nextRecords = attendanceRecords.filter((_, idx) => idx !== lastIdx);
    const effective = getEffectiveAttendanceRecords(nextRecords, timetable, todayKey);
    setAttendanceRecords(nextRecords);
    setTasks((prev) => syncTimetableTasks(prev, timetable, effective, todayKey));
  };

  const handleUpdateClassTopic = (taskId: string, dateKey: string, topic: string) => {
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        const nextTopics = { ...(t.classTopics || {}) };
        if (topic) {
          nextTopics[dateKey] = topic;
        } else {
          delete nextTopics[dateKey];
        }
        return { ...t, classTopics: nextTopics };
      })
    );
  };

  const handleDeleteTask = (taskId: string) => {
    if (timer?.taskId === taskId) {
      setTimer(null);
    }
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  };

  const handleManualLog = (data: {
    taskId: string;
    minutes: number;
    date: string;
    forDate: string;
    note: string;
    projectChecklistItemId?: string;
  }) => {
    recordSession(
      data.taskId,
      data.minutes * 60,
      data.date,
      data.forDate,
      data.note,
      undefined,
      data.projectChecklistItemId
    );
  };

  const handleDeleteSession = (sessionId: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
  };

  const handleOpenNewDeadline = (defaultDate?: string) => {
    setEditingDeadline(null);
    setDeadlineDefaultDate(defaultDate);
    setDeadlineModalOpen(true);
  };

  const handleOpenEditDeadline = (item: DeadlineItem) => {
    setEditingDeadline(item);
    setDeadlineDefaultDate(item.dueDate);
    setDeadlineModalOpen(true);
  };

  const handleSaveDeadline = (data: {
    title: string;
    type: DeadlineType;
    dueDate: string;
    subjectCode?: string;
    projectId?: string;
    notes?: string;
  }) => {
    if (editingDeadline) {
      setDeadlines((prev) =>
        prev.map((d) =>
          d.id === editingDeadline.id
            ? {
                ...d,
                title: data.title,
                type: data.type,
                dueDate: data.dueDate,
                subjectCode: data.subjectCode,
                projectId: data.projectId,
                notes: data.notes,
              }
            : d
        )
      );
      showToast('Deadline updated', `${data.title} · ${formatReadableDate(data.dueDate)}`);
    } else {
      const next: DeadlineItem = {
        id: `dl-${generateId()}`,
        title: data.title,
        type: data.type,
        dueDate: data.dueDate,
        subjectCode: data.subjectCode,
        projectId: data.projectId,
        notes: data.notes,
        completed: false,
        createdAt: new Date().toISOString(),
      };
      setDeadlines((prev) => [...prev, next]);
      showToast('Deadline added', `${data.title} · ${formatReadableDate(data.dueDate)}`);
    }
    setEditingDeadline(null);
    setDeadlineDefaultDate(undefined);
  };

  const handleToggleDeadlineComplete = (deadlineId: string) => {
    const todayKey = getDateKey();
    setDeadlines((prev) =>
      prev.map((d) =>
        d.id === deadlineId
          ? {
              ...d,
              completed: !d.completed,
              completedDate: !d.completed ? todayKey : undefined,
            }
          : d
      )
    );
  };

  const handleDeleteDeadline = (deadlineId: string) => {
    setDeadlines((prev) => prev.filter((d) => d.id !== deadlineId));
  };

  const handleExportBackup = () => {
    const payload = JSON.stringify(
      {
        version: 7,
        tasks,
        projects,
        deadlines,
        sessions,
        leetcodeProblems,
        timetable,
        attendanceRecords,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `daily-study-backup-${getDateKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (jsonText: string): boolean => {
    try {
      const parsed = JSON.parse(jsonText);
      if (Array.isArray(parsed.tasks) && Array.isArray(parsed.sessions)) {
        const importedTimetable: TimetableConfig =
          parsed.timetable &&
          Array.isArray(parsed.timetable.subjects) &&
          Array.isArray(parsed.timetable.slots)
            ? parsed.timetable
            : timetable;
        const importedAttendance: AttendanceRecord[] = Array.isArray(parsed.attendanceRecords)
          ? parsed.attendanceRecords
          : attendanceRecords;
        const importedProjects: ProjectItem[] = Array.isArray(parsed.projects)
          ? parsed.projects
          : projects;
        const todayKey = getDateKey();
        const effective = getEffectiveAttendanceRecords(
          importedAttendance,
          importedTimetable,
          todayKey
        );
        setTimetable(importedTimetable);
        setAttendanceRecords(importedAttendance);
        setProjects(importedProjects);
        if (Array.isArray(parsed.deadlines)) {
          setDeadlines(parsed.deadlines);
        }
        setTasks(
          syncProjectTasks(
            syncTimetableTasks(parsed.tasks, importedTimetable, effective, todayKey),
            importedProjects
          )
        );
        setSessions(parsed.sessions);
        if (Array.isArray(parsed.leetcodeProblems)) {
          setLeetcodeProblems(parsed.leetcodeProblems);
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  const lcModalContextLabel = lcModalTaskId
    ? `Completing Daily LeetCode Problem (${formatReadableDate(lcModalDateKey)})`
    : 'Add a solved problem directly to your spaced repetition queue';

  const activeMiniTask =
    tasks.find((t) => t.id === (timer?.taskId || selectedTaskId)) || tasks[0] || null;
  const activeMiniRevision =
    (timer?.revisionProblemId
      ? leetcodeProblems.find((p) => p.id === timer.revisionProblemId)
      : activeRevisionProblem) || null;
  const activeMiniChecklist =
    !activeMiniRevision
      ? findProjectChecklistItem(timer?.projectChecklistItemId || selectedChecklistItemId)
      : null;

  const manualLogChecklistObj = useMemo(() => {
    const found = findProjectChecklistItem(manualLogChecklistItemId);
    return found ? { projectName: found.project.name, item: found.item } : null;
  }, [projects, manualLogChecklistItemId]);

  const handleMiniStart = () => {
    if (!activeMiniTask) return;
    handleStartTimer(
      activeMiniTask.id,
      selectedForDate || getDateKey(),
      activeMiniRevision?.id,
      activeMiniChecklist?.item.id
    );
  };

  const handleMiniQuickFinish = () => {
    if (!timer) return;
    // If finishing a revision, expand to full window so user can pick Solo vs Used AI
    if (timer.revisionProblemId) {
      handleExitMiniMode();
      handlePauseTimer();
      showToast('Revision paused', 'Record Solved Solo or Used AI / Hints in the timer card.');
      return;
    }
    handleFinishTimer('');
  };

  if (electronMiniActive) {
    return (
      <MiniTimerBar
        variant="window"
        task={activeMiniTask}
        revisionProblem={activeMiniRevision}
        projectChecklistItem={activeMiniChecklist}
        timer={timer}
        elapsedSeconds={elapsedSeconds}
        loggedSecondsForSelection={loggedSecondsForActiveSelection}
        timerMode={timerMode}
        onStart={handleMiniStart}
        onPause={handlePauseTimer}
        onResume={handleResumeTimer}
        onFinishQuick={handleMiniQuickFinish}
        onExpand={handleExitMiniMode}
      />
    );
  }

  const showFloatingMini =
    webFloatingMiniOpen ||
    (Boolean(timer) && activeTab !== 'today' && !floatingDismissed);

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#0D1117] text-slate-900 dark:text-slate-100 transition-colors">
      <TopNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenNewTask={() => {
          setEditingTask(null);
          setTaskModalOpen(true);
        }}
        onOpenReminders={() => setReminderModalOpen(true)}
        hasRemindersActive={
          reminderSettings.dailyReminderEnabled || reminderSettings.notificationsEnabled
        }
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        isTimerRunning={Boolean(timer?.isRunning)}
        timerSeconds={elapsedSeconds}
        dueRevisionsCount={dueRevisionsCount}
      />

      <main className="pb-20">
        {activeTab === 'today' && (
          <TodayView
            tasks={tasks}
            projects={projects}
            deadlines={deadlines}
            sessions={sessions}
            leetcodeProblems={leetcodeProblems}
            timetable={timetable}
            attendanceRecords={effectiveAttendanceRecords}
            selectedTaskId={selectedTaskId}
            selectedForDate={selectedForDate}
            activeRevisionProblem={activeRevisionProblem}
            activeProjectChecklistItem={activeProjectChecklistItem}
            onSelectTask={handleSelectTask}
            onSelectRevisionProblem={handleSelectRevisionProblem}
            onClearRevisionFocus={() => setSelectedRevisionProblemId(null)}
            onClearProjectChecklistFocus={() => setSelectedChecklistItemId(null)}
            timer={timer}
            elapsedSeconds={elapsedSeconds}
            timerMode={timerMode}
            onChangeMode={setTimerMode}
            onStartTimer={handleStartTimer}
            onPauseTimer={handlePauseTimer}
            onResumeTimer={handleResumeTimer}
            onResetTimer={handleResetTimer}
            onFinishTimer={handleFinishTimer}
            onToggleCompleteDate={handleToggleCompleteDate}
            onTogglePauseTask={handleTogglePauseTask}
            onSkipMissedDates={handleSkipMissedDates}
            onMarkClassAttendance={handleMarkClassAttendance}
            onMarkAllDayStatus={handleMarkAllDayStatus}
            onSaveTimetableOverride={handleSaveTimetableOverride}
            onDeleteTimetableOverride={handleDeleteTimetableOverride}
            onOpenScheduleChange={handleOpenScheduleChange}
            onSaveCancellationRange={handleSaveCancellationRange}
            onDeleteCancellationRange={handleDeleteCancellationRange}
            onUpdateClassTopic={handleUpdateClassTopic}
            onReviewProblem={handleReviewProblem}
            onOpenNewTask={() => {
              setEditingTask(null);
              setTaskModalOpen(true);
            }}
            onOpenEditTask={(task) => {
              setEditingTask(task);
              setTaskModalOpen(true);
            }}
            onDeleteTask={handleDeleteTask}
            onOpenManualLog={(taskId, forDate, checklistItemId) => {
              setManualLogTaskId(taskId);
              setManualLogForDate(forDate);
              setManualLogChecklistItemId(checklistItemId || null);
              setManualLogOpen(true);
            }}
            onOpenTimetable={() => setActiveTab('timetable')}
            onOpenCalendarOnDate={handleOpenCalendarOnDate}
            onOpenNewProject={() => {
              setEditingProject(null);
              setProjectModalOpen(true);
            }}
            onOpenProjects={() => setActiveTab('projects')}
            onFocusProject={handleFocusProject}
            onOpenManualLogProject={handleOpenManualLogProject}
            onAddChecklistItem={handleAddChecklistItem}
            onToggleChecklistItem={handleToggleChecklistItem}
            onOpenNewDeadline={handleOpenNewDeadline}
            onOpenEditDeadline={handleOpenEditDeadline}
            onToggleDeadlineComplete={handleToggleDeadlineComplete}
            onDeleteDeadline={handleDeleteDeadline}
            onEnterMiniMode={handleEnterMiniMode}
            isElectron={isElectron}
          />
        )}

        {activeTab === 'calendar' && (
          <CalendarView
            tasks={tasks}
            projects={projects}
            deadlines={deadlines}
            sessions={sessions}
            leetcodeProblems={leetcodeProblems}
            timetable={timetable}
            attendanceRecords={effectiveAttendanceRecords}
            selectedDate={calendarSelectedDate}
            onSelectDate={setCalendarSelectedDate}
            onMarkClassAttendance={handleMarkClassAttendance}
            onMarkAllDayStatus={handleMarkAllDayStatus}
            onToggleCompleteDate={handleToggleCompleteDate}
            onFocusTaskOnDate={handleFocusTaskFromCalendar}
            onFocusProject={handleFocusProject}
            onSelectRevisionProblem={handleSelectRevisionProblem}
            onOpenManualLog={(taskId, forDate) => {
              setManualLogTaskId(taskId);
              setManualLogForDate(forDate);
              setManualLogChecklistItemId(null);
              setManualLogOpen(true);
            }}
            onUpdateClassTopic={handleUpdateClassTopic}
            onUpdateSemesterStartDate={handleUpdateSemesterStartDate}
            onOpenTimetable={() => setActiveTab('timetable')}
            onOpenScheduleChange={handleOpenScheduleChange}
            onDeleteTimetableOverride={handleDeleteTimetableOverride}
            onOpenNewDeadline={handleOpenNewDeadline}
            onOpenEditDeadline={handleOpenEditDeadline}
            onToggleDeadlineComplete={handleToggleDeadlineComplete}
            onDeleteDeadline={handleDeleteDeadline}
          />
        )}

        {activeTab === 'projects' && (
          <ProjectsView
            projects={projects}
            sessions={sessions}
            timer={timer}
            elapsedSeconds={elapsedSeconds}
            onOpenNewProject={() => {
              setEditingProject(null);
              setProjectModalOpen(true);
            }}
            onOpenEditProject={(project) => {
              setEditingProject(project);
              setProjectModalOpen(true);
            }}
            onUpdateProjectStatus={handleUpdateProjectStatus}
            onDeleteProject={handleDeleteProject}
            onFocusProject={handleFocusProject}
            onOpenManualLogProject={handleOpenManualLogProject}
            onAddChecklistItem={handleAddChecklistItem}
            onToggleChecklistItem={handleToggleChecklistItem}
            onUpdateChecklistItemTarget={handleUpdateChecklistItemTarget}
            onDeleteChecklistItem={handleDeleteChecklistItem}
          />
        )}

        {activeTab === 'timetable' && (
          <TimetableView
            timetable={timetable}
            tasks={tasks}
            attendanceRecords={effectiveAttendanceRecords}
            onUpdateTimetable={handleUpdateTimetable}
            onAddManualAttendance={handleAddManualAttendance}
            onUndoLastAttendance={handleUndoLastSubjectAttendance}
            onSaveCancellationRange={handleSaveCancellationRange}
            onDeleteCancellationRange={handleDeleteCancellationRange}
            onOpenCalendarOnDate={handleOpenCalendarOnDate}
          />
        )}

        {activeTab === 'revisions' && (
          <RevisionsView
            problems={leetcodeProblems}
            onOpenAddProblem={() => {
              setLcModalTaskId(null);
              setLcModalDateKey(getDateKey());
              setLcModalOpen(true);
            }}
            onStartRevisionFocus={handleSelectRevisionProblem}
            onReviewProblem={handleReviewProblem}
            onDeleteProblem={handleDeleteLeetCodeProblem}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView
            tasks={tasks}
            sessions={sessions}
            leetcodeProblems={leetcodeProblems}
            theme={theme}
            onOpenManualLog={(taskId) => {
              setManualLogTaskId(taskId);
              setManualLogForDate(undefined);
              setManualLogChecklistItemId(null);
              setManualLogOpen(true);
            }}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            tasks={tasks}
            sessions={sessions}
            onDeleteSession={handleDeleteSession}
            onOpenManualLog={(taskId) => {
              setManualLogTaskId(taskId);
              setManualLogForDate(undefined);
              setManualLogChecklistItemId(null);
              setManualLogOpen(true);
            }}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
          />
        )}
      </main>

      {/* Floating Compact Mini Focus Timer (Web mode or active timer on non-Today tabs) */}
      {showFloatingMini && (
        <MiniTimerBar
          variant="floating"
          task={activeMiniTask}
          revisionProblem={activeMiniRevision}
          projectChecklistItem={activeMiniChecklist}
          timer={timer}
          elapsedSeconds={elapsedSeconds}
          loggedSecondsForSelection={loggedSecondsForActiveSelection}
          timerMode={timerMode}
          onStart={handleMiniStart}
          onPause={handlePauseTimer}
          onResume={handleResumeTimer}
          onFinishQuick={handleMiniQuickFinish}
          onExpand={handleExitMiniMode}
          onCloseFloating={() => {
            setWebFloatingMiniOpen(false);
            setFloatingDismissed(true);
          }}
        />
      )}

      {/* Calm In-App Notification Toast */}
      {toastBanner && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-50 max-w-sm bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-xl shadow-xl px-4 py-3 flex items-start gap-3 border border-slate-800 dark:border-slate-200"
        >
          <Bell className="w-4 h-4 text-teal-400 dark:text-teal-600 mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-xs font-semibold">{toastBanner.title}</div>
            {toastBanner.body && (
              <div className="text-xs text-slate-300 dark:text-slate-600">{toastBanner.body}</div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setToastBanner(null)}
            className="p-0.5 text-slate-400 hover:text-white dark:hover:text-slate-900 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <TaskModal
        isOpen={taskModalOpen}
        editingTask={editingTask}
        existingTasks={tasks}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTask(null);
        }}
        onSave={handleSaveTask}
      />

      <ProjectModal
        isOpen={projectModalOpen}
        editingProject={editingProject}
        existingProjects={projects}
        onClose={() => {
          setProjectModalOpen(false);
          setEditingProject(null);
        }}
        onSave={handleSaveProject}
      />

      <DeadlineModal
        isOpen={deadlineModalOpen}
        editingDeadline={editingDeadline}
        defaultDueDate={deadlineDefaultDate}
        subjects={timetable.subjects}
        projects={projects}
        onClose={() => {
          setDeadlineModalOpen(false);
          setEditingDeadline(null);
          setDeadlineDefaultDate(undefined);
        }}
        onSave={handleSaveDeadline}
      />

      <TemporaryOverrideModal
        open={scheduleModalOpen}
        timetable={timetable}
        initialDateKey={scheduleModalDateKey}
        initialTab={scheduleModalTab}
        initialSourceSlotId={scheduleModalSourceSlotId}
        onClose={() => {
          setScheduleModalOpen(false);
          setScheduleModalDateKey(undefined);
          setScheduleModalTab(undefined);
          setScheduleModalSourceSlotId(undefined);
        }}
        onSaveOverride={handleSaveTimetableOverride}
      />

      <ManualLogModal
        isOpen={manualLogOpen}
        tasks={tasks}
        defaultTaskId={manualLogTaskId || selectedTaskId}
        defaultForDate={manualLogForDate}
        defaultChecklistItem={manualLogChecklistObj}
        onClose={() => {
          setManualLogOpen(false);
          setManualLogForDate(undefined);
          setManualLogChecklistItemId(null);
        }}
        onLog={handleManualLog}
      />

      <LeetCodeLogModal
        isOpen={lcModalOpen}
        contextLabel={lcModalContextLabel}
        solvedDateKey={lcModalDateKey}
        onClose={() => {
          if (pendingLcPrompts.length > 0) {
            const [next, ...rest] = pendingLcPrompts;
            setPendingLcPrompts(rest);
            setLcModalTaskId(next.taskId);
            setLcModalDateKey(next.dateKey);
            setLcModalOpen(true);
          } else {
            setLcModalOpen(false);
            setLcModalTaskId(null);
          }
        }}
        onSubmit={handleSaveLeetCodeProblem}
      />

      <ReminderSettingsModal
        isOpen={reminderModalOpen}
        settings={reminderSettings}
        onUpdate={setReminderSettings}
        onClose={() => setReminderModalOpen(false)}
        onTriggerTestToast={(msg) => showToast('Reminder Alert', msg)}
      />
    </div>
  );
}
