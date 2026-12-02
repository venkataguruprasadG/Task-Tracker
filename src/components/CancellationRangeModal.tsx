import React, { useEffect, useMemo, useState } from 'react';
import { CalendarOff, Trash2, X } from 'lucide-react';
import { ClassCancellationRange, TimetableConfig } from '../types/study';
import {
  ALL_TIMETABLE_DAYS,
  countAffectedClassesInRange,
  formatSlotTimeRange,
} from '../utils/timetable';
import { addDaysToDateKey, formatReadableDate, generateId, getDateKey } from '../utils/storage';

interface CancellationRangeModalProps {
  open: boolean;
  timetable: TimetableConfig;
  initialRange?: ClassCancellationRange | null;
  defaultSubjectCode?: string;
  defaultDateKey?: string;
  onClose: () => void;
  onSave: (range: ClassCancellationRange) => void;
  onDelete?: (rangeId: string) => void;
}

export const CancellationRangeModal: React.FC<CancellationRangeModalProps> = ({
  open,
  timetable,
  initialRange,
  defaultSubjectCode,
  defaultDateKey,
  onClose,
  onSave,
  onDelete,
}) => {
  const todayKey = defaultDateKey || getDateKey();
  const [subjectCode, setSubjectCode] = useState<string>(
    defaultSubjectCode || timetable.subjects[0]?.code || 'ALL'
  );
  const [slotId, setSlotId] = useState<string>('');
  const [startDate, setStartDate] = useState<string>(todayKey);
  const [endDate, setEndDate] = useState<string>(addDaysToDateKey(todayKey, 3));
  const [reason, setReason] = useState<string>('');
  const [autoCreateRevisionTask, setAutoCreateRevisionTask] = useState<boolean>(true);

  useEffect(() => {
    if (!open) return;
    if (initialRange) {
      setSubjectCode(initialRange.subjectCode);
      setSlotId(initialRange.slotId || '');
      setStartDate(initialRange.startDate);
      setEndDate(initialRange.endDate);
      setReason(initialRange.reason || '');
      setAutoCreateRevisionTask(initialRange.autoCreateRevisionTask);
    } else {
      const baseDate = defaultDateKey || getDateKey();
      setSubjectCode(defaultSubjectCode || timetable.subjects[0]?.code || 'ALL');
      setSlotId('');
      setStartDate(baseDate);
      setEndDate(addDaysToDateKey(baseDate, 3));
      setReason('');
      setAutoCreateRevisionTask(true);
    }
  }, [open, initialRange, defaultSubjectCode, defaultDateKey, timetable.subjects]);

  const subjectSlots = useMemo(() => {
    if (subjectCode === 'ALL') return [];
    return timetable.slots
      .filter((s) => s.subjectCode === subjectCode)
      .sort((a, b) => (a.dayOfWeek !== b.dayOfWeek ? a.dayOfWeek - b.dayOfWeek : a.startSlot - b.startSlot));
  }, [subjectCode, timetable.slots]);

  // Clear slotId if user switches to another subject where that slot doesn't exist
  useEffect(() => {
    if (slotId && !subjectSlots.some((s) => s.id === slotId)) {
      setSlotId('');
    }
  }, [slotId, subjectSlots]);

  const validEndDate = endDate >= startDate ? endDate : startDate;

  const impact = useMemo(
    () =>
      countAffectedClassesInRange(
        {
          subjectCode,
          slotId: slotId || undefined,
          startDate,
          endDate: validEndDate,
        },
        timetable
      ),
    [subjectCode, slotId, startDate, validEndDate, timetable]
  );

  const selectedSubject = useMemo(
    () => timetable.subjects.find((s) => s.code === subjectCode) || null,
    [timetable.subjects, subjectCode]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !validEndDate) return;

    const payload: ClassCancellationRange = {
      id: initialRange?.id || generateId(),
      subjectCode,
      slotId: subjectCode !== 'ALL' && slotId ? slotId : undefined,
      startDate,
      endDate: validEndDate,
      reason: reason.trim() || undefined,
      autoCreateRevisionTask,
      createdAt: initialRange?.createdAt || new Date().toISOString(),
    };

    onSave(payload);
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-black/75 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <CalendarOff className="w-4 h-4 text-indigo-600 dark:text-indigo-400 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {initialRange ? 'Edit Cancelled Class Range' : 'Cancel Class for Date Range'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Auto-marks scheduled classes cancelled (excluded from attendance) across these dates.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            aria-label="Close cancelled class range modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
          {/* Subject / Scope */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Class / Subject Cancelled
            </label>
            <select
              value={subjectCode}
              onChange={(e) => setSubjectCode(e.target.value)}
              className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
            >
              <option value="ALL">All Classes (College Holiday / Break)</option>
              {timetable.subjects.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>

          {/* Optional Specific Weekly Slot */}
          {subjectCode !== 'ALL' && subjectSlots.length > 1 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Which Weekly Slots
              </label>
              <select
                value={slotId}
                onChange={(e) => setSlotId(e.target.value)}
                className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
              >
                <option value="">All weekly {selectedSubject?.shortName || subjectCode} classes ({subjectSlots.length} slots/week)</option>
                {subjectSlots.map((sl) => {
                  const dayName =
                    ALL_TIMETABLE_DAYS.find((d) => d.dayOfWeek === sl.dayOfWeek)?.name || `Day ${sl.dayOfWeek}`;
                  return (
                    <option key={sl.id} value={sl.id}>
                      Only {dayName} · {formatSlotTimeRange(sl.startSlot, sl.endSlot)}
                      {sl.isLab ? ' (Lab)' : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          {/* Date Range + Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Cancelled From – To
              </label>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    const d = getDateKey();
                    setStartDate(d);
                    setEndDate(d);
                  }}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const s = getDateKey();
                    setStartDate(s);
                    setEndDate(addDaysToDateKey(s, 3));
                  }}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Next 3 days
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const s = getDateKey();
                    setStartDate(s);
                    setEndDate(addDaysToDateKey(s, 6));
                  }}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  1 Week
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const s = getDateKey();
                    setStartDate(s);
                    setEndDate(addDaysToDateKey(s, 13));
                  }}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  2 Weeks
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">From Date</span>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (endDate < e.target.value) setEndDate(e.target.value);
                  }}
                  className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">To Date</span>
                <input
                  type="date"
                  required
                  min={startDate}
                  value={validEndDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Live Impact Preview */}
          <div className="px-3.5 py-2.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/80 dark:border-indigo-500/30 text-xs space-y-1">
            {impact.totalSlots > 0 ? (
              <>
                <div className="font-medium text-indigo-900 dark:text-indigo-200 font-mono tabular-nums">
                  {impact.totalSlots} scheduled {impact.totalSlots === 1 ? 'class' : 'classes'} across{' '}
                  {impact.dates.length} {impact.dates.length === 1 ? 'day' : 'days'} will be marked cancelled
                </div>
                <div className="text-indigo-700/90 dark:text-indigo-300/90">
                  Dates:{' '}
                  {impact.dates
                    .slice(0, 6)
                    .map((d) => formatReadableDate(d))
                    .join(', ')}
                  {impact.dates.length > 6 ? ` +${impact.dates.length - 6} more` : ''}
                </div>
              </>
            ) : (
              <div className="text-indigo-800 dark:text-indigo-300">
                No scheduled classes match this subject between {formatReadableDate(startDate)} and{' '}
                {formatReadableDate(validEndDate)}.
              </div>
            )}
          </div>

          {/* Optional Reason */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Reason (optional)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Faculty on leave, Conference, College holiday"
              className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
          </div>

          {/* Auto-Create Revision Task Option */}
          <label className="flex items-start gap-2.5 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={autoCreateRevisionTask}
              onChange={(e) => setAutoCreateRevisionTask(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 accent-indigo-600"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                Auto-create &ldquo;Revise previous topics&rdquo; tasks
              </span>
              <span className="block text-slate-500 dark:text-slate-400 mt-0.5">
                Automatically adds a 30m revision task on each affected class day as it arrives (attendance stays excluded).
              </span>
            </span>
          </label>

          <div className="pt-2 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              {initialRange && onDelete && (
                <button
                  type="button"
                  onClick={() => {
                    onDelete(initialRange.id);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove Range</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
              >
                {initialRange ? 'Update Range' : 'Save Cancelled Range'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
