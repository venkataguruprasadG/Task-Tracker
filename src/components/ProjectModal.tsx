import React, { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import {
  CustomRepeatMode,
  ProjectItem,
  ProjectScheduleType,
  ProjectStatus,
} from '../types/study';
import { getDateKey } from '../utils/storage';
import { pickNextProjectColor, PROJECT_COLOR_SWATCHES } from '../utils/projects';

interface ProjectModalProps {
  isOpen: boolean;
  editingProject: ProjectItem | null;
  existingProjects: ProjectItem[];
  onClose: () => void;
  onSave: (data: {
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
  }) => void;
}

const TARGET_PRESETS = [15, 30, 45, 60, 90, 120];
const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];

export const ProjectModal: React.FC<ProjectModalProps> = ({
  isOpen,
  editingProject,
  existingProjects,
  onClose,
  onSave,
}) => {
  const todayKey = getDateKey();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState(PROJECT_COLOR_SWATCHES[0].hex);
  const [scheduleType, setScheduleType] = useState<ProjectScheduleType>('flexible');
  const [customRepeatMode, setCustomRepeatMode] = useState<CustomRepeatMode>('interval');
  const [intervalDays, setIntervalDays] = useState(2);
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 3, 5]);
  const [carryOverMissed, setCarryOverMissed] = useState(false);
  const [defaultTargetMinutes, setDefaultTargetMinutes] = useState(30);
  const [status, setStatus] = useState<ProjectStatus>('active');
  const [startDate, setStartDate] = useState(todayKey);

  useEffect(() => {
    if (!isOpen) return;
    if (editingProject) {
      setName(editingProject.name);
      setDescription(editingProject.description || '');
      setColor(editingProject.color);
      setScheduleType(editingProject.scheduleType);
      setCustomRepeatMode(editingProject.customRepeatMode || 'interval');
      setIntervalDays(editingProject.intervalDays || 2);
      setDaysOfWeek(
        editingProject.daysOfWeek && editingProject.daysOfWeek.length > 0
          ? editingProject.daysOfWeek
          : [1, 3, 5]
      );
      setCarryOverMissed(Boolean(editingProject.carryOverMissed));
      setDefaultTargetMinutes(editingProject.defaultTargetMinutes || 30);
      setStatus(editingProject.status);
      setStartDate(editingProject.startDate || todayKey);
    } else {
      setName('');
      setDescription('');
      setColor(pickNextProjectColor(existingProjects));
      setScheduleType('flexible');
      setCustomRepeatMode('interval');
      setIntervalDays(2);
      setDaysOfWeek([1, 3, 5]);
      setCarryOverMissed(false);
      setDefaultTargetMinutes(30);
      setStatus('active');
      setStartDate(todayKey);
    }
  }, [isOpen, editingProject, existingProjects, todayKey]);

  if (!isOpen) return null;

  const toggleWeekday = (day: number) => {
    setDaysOfWeek((prev) => {
      if (prev.includes(day)) {
        if (prev.length === 1) return prev;
        return prev.filter((d) => d !== day);
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;

    onSave({
      name: cleanName,
      description: description.trim(),
      color,
      scheduleType,
      customRepeatMode: scheduleType === 'custom' ? customRepeatMode : undefined,
      intervalDays:
        scheduleType === 'custom' && customRepeatMode === 'interval'
          ? Math.max(2, Math.min(30, Number(intervalDays) || 2))
          : undefined,
      daysOfWeek:
        scheduleType === 'custom' && customRepeatMode === 'weekdays' ? daysOfWeek : undefined,
      carryOverMissed: scheduleType === 'flexible' ? false : carryOverMissed,
      defaultTargetMinutes: Math.max(5, Math.min(720, Number(defaultTargetMinutes) || 30)),
      status,
      startDate: startDate || todayKey,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 dark:bg-black/70 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl"
      >
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between sticky top-0 bg-white dark:bg-[#141923] z-10">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {editingProject ? 'Edit Project' : 'New Project'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Give this project its own label, color, and flexible or scheduled rhythm.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            aria-label="Close project modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {/* Project Name / Label */}
          <div className="space-y-1.5">
            <label
              htmlFor="project-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Project Label / Name
            </label>
            <input
              id="project-name"
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Product Storefront, ML Recommender, Portfolio Site"
              className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
            />
          </div>

          {/* Optional Description */}
          <div className="space-y-1.5">
            <label
              htmlFor="project-desc"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Short Note (optional)
            </label>
            <input
              id="project-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. React frontend + REST API backend"
              className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
            />
          </div>

          {/* Unique Project Color */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">Project Color</span>
              <span className="font-mono text-slate-400 dark:text-slate-500 uppercase">{color}</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {PROJECT_COLOR_SWATCHES.map((sw) => {
                const active = color.toLowerCase() === sw.hex.toLowerCase();
                return (
                  <button
                    key={sw.hex}
                    type="button"
                    onClick={() => setColor(sw.hex)}
                    style={{ backgroundColor: sw.hex }}
                    title={sw.name}
                    aria-label={`Select ${sw.name}`}
                    className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                      active
                        ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-[#141923] scale-105'
                        : 'hover:scale-105'
                    }`}
                  >
                    {active && <Check className="w-3 h-3 text-white stroke-[2.75]" />}
                  </button>
                );
              })}

              <label
                title="Custom project color"
                className="w-6 h-6 rounded-full border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-[10px] font-mono text-slate-500 dark:text-slate-400 cursor-pointer relative overflow-hidden"
              >
                <span>+</span>
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                  aria-label="Custom project color"
                />
              </label>
            </div>
          </div>

          {/* Schedule Style */}
          <div className="space-y-2.5">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Work Rhythm
            </span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'flexible', label: 'Flexible', sub: 'Anytime, no overdue' },
                  { id: 'custom', label: 'Every N / Days', sub: 'e.g. once in 2 days' },
                  { id: 'daily', label: 'Daily', sub: 'Every single day' },
                ] as const
              ).map((opt) => {
                const active = scheduleType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setScheduleType(opt.id)}
                    className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-50 dark:bg-teal-500/15 border-teal-300 dark:border-teal-500/40 text-teal-900 dark:text-teal-200'
                        : 'bg-slate-50/70 dark:bg-[#0D1117] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold">{opt.label}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {opt.sub}
                    </div>
                  </button>
                );
              })}
            </div>

            {scheduleType === 'custom' && (
              <div className="p-3.5 bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
                <div className="inline-flex items-center p-0.5 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-700 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setCustomRepeatMode('interval')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                      customRepeatMode === 'interval'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Every N Days
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomRepeatMode('weekdays')}
                    className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                      customRepeatMode === 'weekdays'
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Specific Weekdays
                  </button>
                </div>

                {customRepeatMode === 'interval' ? (
                  <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                    <span>Work once every</span>
                    <input
                      type="number"
                      min={2}
                      max={30}
                      value={intervalDays}
                      onChange={(e) => setIntervalDays(Number(e.target.value))}
                      className="w-16 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-center font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                    <span>days (e.g. 2 = alternate days)</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {WEEKDAYS.map((w) => {
                      const selected = daysOfWeek.includes(w.day);
                      return (
                        <button
                          key={w.day}
                          type="button"
                          onClick={() => toggleWeekday(w.day)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                            selected
                              ? 'bg-teal-700 border-teal-700 text-white'
                              : 'bg-white dark:bg-[#141923] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {w.label}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {scheduleType !== 'flexible' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={carryOverMissed}
                    onChange={(e) => setCarryOverMissed(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 accent-teal-600"
                  />
                  <span>Carry over missed scheduled days as due</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span>Start</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono tabular-nums text-slate-800 dark:text-slate-200 focus:outline-none"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Default Session Target */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="project-target-mins"
                className="font-medium text-slate-700 dark:text-slate-300"
              >
                Default Focus Target (minutes)
              </label>
              <span className="text-slate-400 dark:text-slate-500">
                Notifies at target · counts extra time
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {TARGET_PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setDefaultTargetMinutes(m)}
                  className={`px-3 py-1.5 text-xs font-mono tabular-nums font-medium rounded-lg border transition-colors cursor-pointer ${
                    defaultTargetMinutes === m
                      ? 'bg-teal-50 dark:bg-teal-500/15 border-teal-300 dark:border-teal-500/40 text-teal-800 dark:text-teal-300'
                      : 'bg-white dark:bg-[#0D1117] border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  {m >= 60 ? `${m / 60}h` : `${m}m`}
                </button>
              ))}
              <input
                id="project-target-mins"
                type="number"
                min={5}
                max={720}
                value={defaultTargetMinutes}
                onChange={(e) => setDefaultTargetMinutes(Number(e.target.value))}
                className="w-20 bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-center text-slate-900 dark:text-slate-100 focus:outline-none"
              />
            </div>
          </div>

          {/* Status selector when editing */}
          {editingProject && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Project Status
              </span>
              <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
                {(['active', 'paused', 'completed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatus(st)}
                    className={`px-3 py-1 rounded-md font-medium capitalize transition-colors cursor-pointer ${
                      status === st
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Footer Actions */}
          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-teal-700 hover:bg-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
            >
              {editingProject ? 'Save Changes' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
