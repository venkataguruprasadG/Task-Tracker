import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  DeadlineItem,
  DeadlineType,
  ProjectItem,
  TimetableSubject,
} from '../types/study';
import { DEADLINE_TYPE_META } from '../utils/deadlines';
import { addDaysToDateKey, getDateKey } from '../utils/storage';

interface DeadlineModalProps {
  isOpen: boolean;
  editingDeadline: DeadlineItem | null;
  defaultDueDate?: string;
  subjects: TimetableSubject[];
  projects: ProjectItem[];
  onClose: () => void;
  onSave: (data: {
    title: string;
    type: DeadlineType;
    dueDate: string;
    subjectCode?: string;
    projectId?: string;
    notes?: string;
  }) => void;
}

const DEADLINE_TYPES: DeadlineType[] = ['exam', 'assignment', 'lab', 'quiz', 'other'];

export const DeadlineModal: React.FC<DeadlineModalProps> = ({
  isOpen,
  editingDeadline,
  defaultDueDate,
  subjects,
  projects,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState('');
  const [type, setType] = useState<DeadlineType>('exam');
  const [dueDate, setDueDate] = useState(() => defaultDueDate || addDaysToDateKey(getDateKey(), 3));
  const [linkValue, setLinkValue] = useState<string>('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingDeadline) {
      setTitle(editingDeadline.title);
      setType(editingDeadline.type);
      setDueDate(editingDeadline.dueDate);
      if (editingDeadline.subjectCode) {
        setLinkValue(`subj:${editingDeadline.subjectCode}`);
      } else if (editingDeadline.projectId) {
        setLinkValue(`proj:${editingDeadline.projectId}`);
      } else {
        setLinkValue('');
      }
      setNotes(editingDeadline.notes || '');
    } else {
      setTitle('');
      setType('exam');
      setDueDate(defaultDueDate || addDaysToDateKey(getDateKey(), 3));
      setLinkValue('');
      setNotes('');
    }
  }, [isOpen, editingDeadline, defaultDueDate]);

  if (!isOpen) return null;

  const activeProjects = projects.filter((p) => p.status !== 'completed');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || !dueDate) return;

    const subjectCode = linkValue.startsWith('subj:') ? linkValue.slice(5) : undefined;
    const projectId = linkValue.startsWith('proj:') ? linkValue.slice(5) : undefined;

    onSave({
      title: cleanTitle,
      type,
      dueDate,
      subjectCode,
      projectId,
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  const todayKey = getDateKey();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="deadline-modal-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <h2
            id="deadline-modal-title"
            className="text-base font-semibold text-slate-900 dark:text-slate-100"
          >
            {editingDeadline ? 'Edit Exam or Deadline' : 'Add Exam or Deadline'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Title */}
          <div className="space-y-1.5">
            <label
              htmlFor="deadline-title"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Title
            </label>
            <input
              id="deadline-title"
              type="text"
              autoFocus
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Distributed Systems Mid-Sem, DBMS Lab Record"
              className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
            />
          </div>

          {/* Type Selector */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Type
            </span>
            <div className="grid grid-cols-5 p-1 bg-slate-100 dark:bg-[#0D1117] border border-slate-200/80 dark:border-slate-800 rounded-lg text-xs">
              {DEADLINE_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={`py-1.5 px-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                    type === t
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  {DEADLINE_TYPE_META[t].shortLabel}
                </button>
              ))}
            </div>
          </div>

          {/* Due Date + Quick Presets */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="deadline-date"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Due / Exam Date
              </label>
              <div className="flex items-center gap-1.5 text-[11px]">
                {[
                  { label: 'Today', offset: 0 },
                  { label: 'Tomorrow', offset: 1 },
                  { label: '+3d', offset: 3 },
                  { label: '+7d', offset: 7 },
                ].map((preset) => {
                  const target = addDaysToDateKey(todayKey, preset.offset);
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setDueDate(target)}
                      className={`px-2 py-0.5 rounded font-medium transition-colors cursor-pointer ${
                        dueDate === target
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <input
              id="deadline-date"
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
            />
          </div>

          {/* Optional Subject or Project Link */}
          <div className="space-y-1.5">
            <label
              htmlFor="deadline-link"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Link to Subject or Project{' '}
              <span className="font-normal text-slate-400 dark:text-slate-500">(optional)</span>
            </label>
            <select
              id="deadline-link"
              value={linkValue}
              onChange={(e) => setLinkValue(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500 cursor-pointer"
            >
              <option value="">General / Unlinked</option>
              {subjects.length > 0 && (
                <optgroup label="Semester Subjects">
                  {subjects.map((s) => (
                    <option key={s.code} value={`subj:${s.code}`}>
                      {s.code} · {s.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {activeProjects.length > 0 && (
                <optgroup label="Projects">
                  {activeProjects.map((p) => (
                    <option key={p.id} value={`proj:${p.id}`}>
                      Project · {p.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          {/* Optional Notes / Syllabus */}
          <div className="space-y-1.5">
            <label
              htmlFor="deadline-notes"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Notes / Syllabus{' '}
              <span className="font-normal text-slate-400 dark:text-slate-500">(optional)</span>
            </label>
            <input
              id="deadline-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Units 1–3, Hall A203, submit PDF on portal"
              className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-teal-500"
            />
          </div>

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-teal-700 hover:bg-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {editingDeadline ? 'Save Changes' : 'Add Deadline'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
