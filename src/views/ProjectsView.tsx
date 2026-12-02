import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Edit2,
  FolderKanban,
  ListChecks,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  ActiveTimerState,
  ProjectItem,
  ProjectStatus,
  StudySession,
} from '../types/study';
import {
  formatMinutesCompact,
  formatReadableDate,
  formatSecondsHuman,
  getDateKey,
  getOffsetDateKey,
} from '../utils/storage';
import {
  formatProjectScheduleLabel,
  getNextProjectScheduledDate,
  getProjectTaskId,
  isProjectScheduledOnDate,
} from '../utils/projects';

interface ProjectsViewProps {
  projects: ProjectItem[];
  sessions: StudySession[];
  timer: ActiveTimerState | null;
  elapsedSeconds: number;
  onOpenNewProject: () => void;
  onOpenEditProject: (project: ProjectItem) => void;
  onUpdateProjectStatus: (projectId: string, status: ProjectStatus) => void;
  onDeleteProject: (projectId: string) => void;
  onFocusProject: (projectId: string, checklistItemId?: string) => void;
  onOpenManualLogProject: (projectId: string, checklistItemId?: string) => void;
  onAddChecklistItem: (
    projectId: string,
    title: string,
    targetMinutes: number,
    startFocusImmediately?: boolean
  ) => void;
  onToggleChecklistItem: (projectId: string, itemId: string) => void;
  onUpdateChecklistItemTarget: (projectId: string, itemId: string, targetMinutes: number) => void;
  onDeleteChecklistItem: (projectId: string, itemId: string) => void;
}

const TARGET_OPTIONS = [15, 20, 30, 45, 60, 90, 120];

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  sessions,
  timer,
  elapsedSeconds,
  onOpenNewProject,
  onOpenEditProject,
  onUpdateProjectStatus,
  onDeleteProject,
  onFocusProject,
  onOpenManualLogProject,
  onAddChecklistItem,
  onToggleChecklistItem,
  onUpdateChecklistItemTarget,
  onDeleteChecklistItem,
}) => {
  const todayKey = getDateKey();
  const weekStartKey = getOffsetDateKey(-6);

  const [statusFilter, setStatusFilter] = useState<'active' | 'paused' | 'completed' | 'all'>(
    'active'
  );
  const [openAdderProjectId, setOpenAdderProjectId] = useState<string | null>(null);
  const [draftTitleByProject, setDraftTitleByProject] = useState<Record<string, string>>({});
  const [draftTargetByProject, setDraftTargetByProject] = useState<Record<string, number>>({});
  const [showCompletedByProject, setShowCompletedByProject] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const projectStatsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        totalSeconds: number;
        weekSeconds: number;
        todaySeconds: number;
        lastWorkedDate: string | null;
        lastNote: string | null;
        secondsByChecklistId: Map<string, number>;
      }
    >();

    for (const p of projects) {
      map.set(p.id, {
        totalSeconds: 0,
        weekSeconds: 0,
        todaySeconds: 0,
        lastWorkedDate: null,
        lastNote: null,
        secondsByChecklistId: new Map(),
      });
    }

    const taskIdToProjectId = new Map<string, string>();
    for (const p of projects) {
      taskIdToProjectId.set(getProjectTaskId(p.id), p.id);
    }

    const sortedSessions = [...sessions].sort((a, b) => b.loggedAt.localeCompare(a.loggedAt));

    for (const s of sortedSessions) {
      const projId = taskIdToProjectId.get(s.taskId);
      if (!projId) continue;
      const bucket = map.get(projId);
      if (!bucket) continue;

      bucket.totalSeconds += s.durationSeconds;
      if (s.date >= weekStartKey) {
        bucket.weekSeconds += s.durationSeconds;
      }
      if (s.date === todayKey) {
        bucket.todaySeconds += s.durationSeconds;
      }
      if (!bucket.lastWorkedDate || s.date > bucket.lastWorkedDate) {
        bucket.lastWorkedDate = s.date;
      }
      if (!bucket.lastNote && s.note) {
        bucket.lastNote = s.note;
      }
      if (s.projectChecklistItemId) {
        bucket.secondsByChecklistId.set(
          s.projectChecklistItemId,
          (bucket.secondsByChecklistId.get(s.projectChecklistItemId) || 0) + s.durationSeconds
        );
      }
    }

    return map;
  }, [projects, sessions, weekStartKey, todayKey]);

  const counts = useMemo(() => {
    let active = 0;
    let paused = 0;
    let completed = 0;
    let openChecklistTasks = 0;
    for (const p of projects) {
      if (p.status === 'active') {
        active += 1;
        openChecklistTasks += p.checklist.filter((c) => !c.completed).length;
      } else if (p.status === 'paused') {
        paused += 1;
      } else {
        completed += 1;
      }
    }
    return { active, paused, completed, openChecklistTasks };
  }, [projects]);

  const summaryTotals = useMemo(() => {
    let weekSeconds = 0;
    let allTimeSeconds = 0;
    let topProjectName: string | null = null;
    let topProjectWeekSeconds = 0;

    for (const p of projects) {
      const st = projectStatsMap.get(p.id);
      if (!st) continue;
      weekSeconds += st.weekSeconds;
      allTimeSeconds += st.totalSeconds;
      if (st.weekSeconds > topProjectWeekSeconds) {
        topProjectWeekSeconds = st.weekSeconds;
        topProjectName = p.name;
      }
    }

    return { weekSeconds, allTimeSeconds, topProjectName, topProjectWeekSeconds };
  }, [projects, projectStatsMap]);

  const visibleProjects = useMemo(() => {
    const filtered =
      statusFilter === 'all' ? projects : projects.filter((p) => p.status === statusFilter);

    return [...filtered].sort((a, b) => {
      const aSched = isProjectScheduledOnDate(a, todayKey) ? 0 : 1;
      const bSched = isProjectScheduledOnDate(b, todayKey) ? 0 : 1;
      if (aSched !== bSched) return aSched - bSched;
      const aLast = projectStatsMap.get(a.id)?.lastWorkedDate || '';
      const bLast = projectStatsMap.get(b.id)?.lastWorkedDate || '';
      if (aLast !== bLast) return bLast.localeCompare(aLast);
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [projects, statusFilter, todayKey, projectStatsMap]);

  const handleSubmitChecklist = (
    project: ProjectItem,
    startFocusImmediately: boolean
  ) => {
    const title = (draftTitleByProject[project.id] || '').trim();
    if (!title) return;
    const targetMins =
      draftTargetByProject[project.id] || project.defaultTargetMinutes || 30;
    onAddChecklistItem(project.id, title, targetMins, startFocusImmediately);
    setDraftTitleByProject((prev) => ({ ...prev, [project.id]: '' }));
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Projects
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Track each project under its own label and color — work continuously, every few days, or anytime.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewProject}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>New Project</span>
        </button>
      </div>

      {/* 3-Stat Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Active Projects
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {counts.active}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {counts.paused} paused · {counts.completed} completed
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Project Time (7d)
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatSecondsHuman(summaryTotals.weekSeconds)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {formatSecondsHuman(summaryTotals.allTimeSeconds)} total invested
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {summaryTotals.topProjectName ? 'Most Active (7d)' : 'Open Checklist Tasks'}
          </div>
          <div className="text-lg sm:text-xl font-semibold text-slate-900 dark:text-slate-100 truncate">
            {summaryTotals.topProjectName || counts.openChecklistTasks}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {summaryTotals.topProjectName
              ? `${formatSecondsHuman(summaryTotals.topProjectWeekSeconds)} this week · ${counts.openChecklistTasks} open steps`
              : 'Optional focusable steps across active projects'}
          </div>
        </div>
      </section>

      {/* Filter Bar */}
      {projects.length > 0 && (
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
            {(
              [
                { id: 'active', label: `Active (${counts.active})` },
                { id: 'paused', label: `Paused (${counts.paused})` },
                { id: 'completed', label: `Completed (${counts.completed})` },
                { id: 'all', label: `All (${projects.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-500 dark:text-slate-400">
            Focus on any project directly, or add optional checklist tasks and focus them individually.
          </span>
        </div>
      )}

      {/* Empty State */}
      {projects.length === 0 ? (
        <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-xl bg-teal-50 dark:bg-teal-500/15 flex items-center justify-center text-teal-700 dark:text-teal-400">
            <FolderKanban className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              No projects created yet
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Create separate labels for each project you build (like a frontend app, ML model, or
              portfolio). Work flexibly anytime or once every 2 days, and optionally add checklist
              tasks with their own Focus timer and target notification.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewProject}
            className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Your First Project</span>
          </button>
        </div>
      ) : visibleProjects.length === 0 ? (
        <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          No {statusFilter} projects right now.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleProjects.map((project) => {
            const taskId = getProjectTaskId(project.id);
            const stats = projectStatsMap.get(project.id);
            const scheduledToday = isProjectScheduledOnDate(project, todayKey);
            const nextScheduled =
              !scheduledToday && project.status === 'active'
                ? getNextProjectScheduledDate(project, todayKey)
                : null;

            const isProjectDirectlyRunning =
              timer !== null &&
              timer.taskId === taskId &&
              !timer.projectChecklistItemId &&
              !timer.revisionProblemId &&
              timer.isRunning;

            const openChecklist = project.checklist.filter((c) => !c.completed);
            const completedChecklist = project.checklist.filter((c) => c.completed);
            const showCompleted = Boolean(showCompletedByProject[project.id]);
            const showAdder =
              openAdderProjectId === project.id || openChecklist.length > 0;
            const draftTitle = draftTitleByProject[project.id] || '';
            const draftTarget =
              draftTargetByProject[project.id] ?? project.defaultTargetMinutes ?? 30;

            return (
              <article
                key={project.id}
                className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden"
              >
                {/* Project Header Row */}
                <div
                  className={`px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                    isProjectDirectlyRunning ? 'bg-teal-50/50 dark:bg-teal-950/20' : ''
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <span
                      className="mt-1.5 w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: project.color }}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {project.name}
                        </h2>
                        {scheduledToday && (
                          <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                            · Scheduled today
                          </span>
                        )}
                        {project.status === 'paused' && (
                          <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                            · Paused
                          </span>
                        )}
                        {project.status === 'completed' && (
                          <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                            · Completed
                          </span>
                        )}
                        {isProjectDirectlyRunning && (
                          <span className="text-xs font-mono text-teal-700 dark:text-teal-400 font-medium">
                            · Running
                          </span>
                        )}
                      </div>

                      {project.description && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {project.description}
                        </p>
                      )}

                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {formatProjectScheduleLabel(project)}
                        </span>
                        {nextScheduled && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span>Next {formatReadableDate(nextScheduled)}</span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          Target {formatMinutesCompact(project.defaultTargetMinutes)}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span className="font-mono tabular-nums font-medium text-slate-700 dark:text-slate-300">
                          {formatSecondsHuman(stats?.totalSeconds || 0)} total
                        </span>
                        {(stats?.todaySeconds || 0) > 0 && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-teal-700 dark:text-teal-400 font-medium">
                              {formatSecondsHuman(stats?.todaySeconds || 0)} today
                            </span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span>
                          {stats?.lastWorkedDate
                            ? stats.lastWorkedDate === todayKey
                              ? 'Worked today'
                              : `Last worked ${formatReadableDate(stats.lastWorkedDate)}`
                            : 'Not started yet'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Direct Project Actions */}
                  <div className="flex items-center gap-1.5 flex-wrap shrink-0 pl-6.5 lg:pl-0">
                    {project.status === 'active' && (
                      <>
                        <button
                          type="button"
                          onClick={() => onFocusProject(project.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-teal-700 hover:bg-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          title="Start focus timer directly on this project"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>{isProjectDirectlyRunning ? 'Running' : 'Focus'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenManualLogProject(project.id)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          + Log
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setOpenAdderProjectId(
                              openAdderProjectId === project.id ? null : project.id
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-teal-700 dark:hover:text-teal-400 border border-slate-200 dark:border-slate-700 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          title="Add an optional focusable checklist task"
                        >
                          <ListChecks className="w-3.5 h-3.5" />
                          <span>Checklist</span>
                        </button>
                      </>
                    )}

                    {project.status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => onUpdateProjectStatus(project.id, 'paused')}
                        className="p-1.5 text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                        title="Pause project"
                        aria-label={`Pause ${project.name}`}
                      >
                        <Pause className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onUpdateProjectStatus(project.id, 'active')}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 bg-teal-50 dark:bg-teal-500/15 rounded-lg hover:bg-teal-100 dark:hover:bg-teal-500/25 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Resume</span>
                      </button>
                    )}

                    {project.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => onUpdateProjectStatus(project.id, 'completed')}
                        className="p-1.5 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                        title="Mark project completed"
                        aria-label={`Mark ${project.name} completed`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenEditProject(project)}
                      className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                      title="Edit project"
                      aria-label={`Edit ${project.name}`}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    {confirmDeleteId === project.id ? (
                      <div className="flex items-center gap-1 pl-1">
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProject(project.id);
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
                        onClick={() => setConfirmDeleteId(project.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                        title="Delete project"
                        aria-label={`Delete ${project.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Optional Checklist Tasks Section */}
                {(project.checklist.length > 0 || showAdder) && (
                  <div className="border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-[#0D1117]/40 px-5 py-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300 font-medium">
                        <ListChecks className="w-3.5 h-3.5 text-slate-400" />
                        <span>Checklist Tasks (Optional)</span>
                        {project.checklist.length > 0 && (
                          <span className="font-mono tabular-nums text-slate-400 dark:text-slate-500">
                            {completedChecklist.length}/{project.checklist.length} done
                          </span>
                        )}
                      </div>

                      {completedChecklist.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setShowCompletedByProject((prev) => ({
                              ...prev,
                              [project.id]: !prev[project.id],
                            }))
                          }
                          className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                        >
                          <span>
                            {showCompleted
                              ? 'Hide completed'
                              : `Show ${completedChecklist.length} completed`}
                          </span>
                          {showCompleted ? (
                            <ChevronUp className="w-3 h-3" />
                          ) : (
                            <ChevronDown className="w-3 h-3" />
                          )}
                        </button>
                      )}
                    </div>

                    {/* Open Checklist Items (Each acts as a full focusable task) */}
                    {openChecklist.length > 0 && (
                      <div className="bg-white dark:bg-[#141923] border border-slate-200/80 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
                        {openChecklist.map((item) => {
                          const savedSecs = stats?.secondsByChecklistId.get(item.id) || 0;
                          const isRunningItem =
                            timer !== null &&
                            timer.taskId === taskId &&
                            timer.projectChecklistItemId === item.id &&
                            timer.isRunning;
                          const liveSecs =
                            timer !== null &&
                            timer.taskId === taskId &&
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
                              className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                                isRunningItem ? 'bg-teal-50/55 dark:bg-teal-950/20' : ''
                              }`}
                            >
                              <div className="flex items-start gap-3 min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => onToggleChecklistItem(project.id, item.id)}
                                  className="mt-0.5 text-slate-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors cursor-pointer shrink-0"
                                  aria-label={`Mark ${item.title} complete`}
                                >
                                  <Circle className="w-4.5 h-4.5" />
                                </button>

                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                                      {item.title}
                                    </span>
                                    {isRunningItem && (
                                      <span className="text-xs font-mono text-teal-700 dark:text-teal-400 font-medium">
                                        · Active
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-3 max-w-sm">
                                    <div className="flex-1 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                      <div
                                        className="h-full rounded-full transition-all duration-300"
                                        style={{
                                          width: `${pct}%`,
                                          backgroundColor: project.color,
                                        }}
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

                              <div className="flex items-center gap-1.5 shrink-0 pl-7 sm:pl-0 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => onFocusProject(project.id, item.id)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-800 hover:text-teal-800 dark:text-slate-200 dark:hover:text-teal-300 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  <Play className="w-3 h-3 fill-current" />
                                  <span>{isRunningItem ? 'Running' : 'Focus'}</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onOpenManualLogProject(project.id, item.id)}
                                  className="px-2.5 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  + Log
                                </button>

                                <select
                                  aria-label={`Target minutes for ${item.title}`}
                                  value={
                                    TARGET_OPTIONS.includes(item.targetMinutes)
                                      ? item.targetMinutes
                                      : 30
                                  }
                                  onChange={(e) =>
                                    onUpdateChecklistItemTarget(
                                      project.id,
                                      item.id,
                                      Number(e.target.value)
                                    )
                                  }
                                  className="bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300 focus:outline-none cursor-pointer"
                                  title="Target time (notifies when reached & counts extra time)"
                                >
                                  {TARGET_OPTIONS.map((m) => (
                                    <option key={m} value={m}>
                                      {formatMinutesCompact(m)}
                                    </option>
                                  ))}
                                </select>

                                <button
                                  type="button"
                                  onClick={() => onDeleteChecklistItem(project.id, item.id)}
                                  className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                                  aria-label={`Delete ${item.title}`}
                                  title="Remove checklist task"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Completed Checklist Items (collapsible) */}
                    {showCompleted && completedChecklist.length > 0 && (
                      <div className="space-y-1 pt-1">
                        {completedChecklist.map((item) => {
                          const savedSecs = stats?.secondsByChecklistId.get(item.id) || 0;
                          return (
                            <div
                              key={item.id}
                              className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => onToggleChecklistItem(project.id, item.id)}
                                  className="text-teal-600 dark:text-teal-400 hover:opacity-80 cursor-pointer shrink-0"
                                  aria-label={`Reopen ${item.title}`}
                                >
                                  <CheckCircle2 className="w-4 h-4" />
                                </button>
                                <span className="line-through truncate">{item.title}</span>
                                {savedSecs > 0 && (
                                  <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                                    · {formatSecondsHuman(savedSecs)}
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => onDeleteChecklistItem(project.id, item.id)}
                                className="p-1 text-slate-300 dark:text-slate-600 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer shrink-0"
                                aria-label={`Delete ${item.title}`}
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* On-the-spot Checklist Task Creator (Add OR Add & Focus right away) */}
                    {project.status === 'active' && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleSubmitChecklist(project, false);
                        }}
                        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                      >
                        <input
                          type="text"
                          value={draftTitle}
                          onChange={(e) =>
                            setDraftTitleByProject((prev) => ({
                              ...prev,
                              [project.id]: e.target.value,
                            }))
                          }
                          placeholder="Add a checklist task (e.g. Design product page frontend only)..."
                          className="flex-1 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
                        />

                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            aria-label={`New checklist task target for ${project.name}`}
                            value={draftTarget}
                            onChange={(e) =>
                              setDraftTargetByProject((prev) => ({
                                ...prev,
                                [project.id]: Number(e.target.value),
                              }))
                            }
                            className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 focus:outline-none cursor-pointer"
                          >
                            {TARGET_OPTIONS.map((m) => (
                              <option key={m} value={m}>
                                {formatMinutesCompact(m)}
                              </option>
                            ))}
                          </select>

                          <button
                            type="submit"
                            disabled={!draftTitle.trim()}
                            className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-40 text-slate-800 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Add
                          </button>

                          <button
                            type="button"
                            disabled={!draftTitle.trim()}
                            onClick={() => handleSubmitChecklist(project, true)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                            title="Create this checklist task and start focusing on it immediately"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>Add &amp; Focus</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                {/* Quiet Last Session Note Footer */}
                {stats?.lastNote && (
                  <div className="px-5 py-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <Clock className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">
                      <span className="text-slate-400 dark:text-slate-500">Last note: </span>
                      {stats.lastNote}
                    </span>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
