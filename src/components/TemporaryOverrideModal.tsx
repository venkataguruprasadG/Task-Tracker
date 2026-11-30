import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { TimetableConfig, TimetableOverride, TimetableSlot } from '../types/study';
import {
  ALL_TIMETABLE_DAYS,
  formatSlotTimeRange,
  getDayTimetableSlots,
  TIMETABLE_PERIODS,
} from '../utils/timetable';
import { addDaysToDateKey, generateId, getDateKey, getWeekdayOfDateKey } from '../utils/storage';

interface TemporaryOverrideModalProps {
  open: boolean;
  timetable: TimetableConfig;
  initialDateKey?: string;
  onClose: () => void;
  onSaveOverride: (override: TimetableOverride) => void;
}

interface DraftPatchItem {
  id: string;
  kind: 'replace' | 'cancel';
  dayOfWeek: number;
  startSlot: number;
  endSlot: number;
  subjectCode: string;
  room: string;
  isLab: boolean;
  cancelledBaseSlotId?: string;
}

export const TemporaryOverrideModal: React.FC<TemporaryOverrideModalProps> = ({
  open,
  timetable,
  initialDateKey,
  onClose,
  onSaveOverride,
}) => {
  const todayKey = initialDateKey || getDateKey();
  const defaultWeekday = (() => {
    const d = getWeekdayOfDateKey(todayKey);
    return d >= 1 && d <= 6 ? d : 1;
  })();

  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(todayKey);
  const [endDate, setEndDate] = useState(todayKey);
  const [patches, setPatches] = useState<DraftPatchItem[]>([]);

  // Current builder inputs
  const [changeKind, setChangeKind] = useState<'replace' | 'cancel'>('replace');
  const [dayOfWeek, setDayOfWeek] = useState<number>(defaultWeekday);
  const [startSlot, setStartSlot] = useState<number>(2);
  const [endSlot, setEndSlot] = useState<number>(2);
  const [subjectCode, setSubjectCode] = useState<string>(timetable.subjects[0]?.code || '26CS632');
  const [room, setRoom] = useState('');
  const [isLab, setIsLab] = useState(false);
  const [cancelSlotId, setCancelSlotId] = useState<string>('');

  useEffect(() => {
    if (open) {
      const baseDate = initialDateKey || getDateKey();
      const wd = getWeekdayOfDateKey(baseDate);
      setTitle('');
      setStartDate(baseDate);
      setEndDate(baseDate);
      setPatches([]);
      setChangeKind('replace');
      setDayOfWeek(wd >= 1 && wd <= 6 ? wd : 1);
      setStartSlot(2);
      setEndSlot(2);
      setSubjectCode(timetable.subjects[0]?.code || '26CS632');
      setRoom('');
      setIsLab(false);
      setCancelSlotId('');
    }
  }, [open, initialDateKey, timetable.subjects]);

  const baseSlotsForDay = useMemo(
    () => getDayTimetableSlots(dayOfWeek, timetable.slots),
    [dayOfWeek, timetable.slots]
  );

  useEffect(() => {
    if (changeKind === 'cancel') {
      setCancelSlotId(baseSlotsForDay[0]?.id || '');
    }
  }, [changeKind, baseSlotsForDay]);

  const validEndPeriods = useMemo(() => {
    const cap = startSlot <= 3 ? 3 : startSlot <= 6 ? 6 : 10;
    return TIMETABLE_PERIODS.filter((p) => p.slot >= startSlot && p.slot <= cap);
  }, [startSlot]);

  const subjectByCode = useMemo(
    () => new Map(timetable.subjects.map((s) => [s.code, s])),
    [timetable.subjects]
  );

  const handleAddPatchToList = () => {
    if (changeKind === 'cancel') {
      const target = baseSlotsForDay.find((s) => s.id === cancelSlotId);
      if (!target) return;
      setPatches((prev) => [
        ...prev,
        {
          id: generateId(),
          kind: 'cancel',
          dayOfWeek: target.dayOfWeek,
          startSlot: target.startSlot,
          endSlot: target.endSlot,
          subjectCode: target.subjectCode,
          room: target.room || '',
          isLab: Boolean(target.isLab),
          cancelledBaseSlotId: target.id,
        },
      ]);
      return;
    }

    const cap = startSlot <= 3 ? 3 : startSlot <= 6 ? 6 : 10;
    const clampedEnd = Math.min(cap, Math.max(startSlot, endSlot));
    setPatches((prev) => [
      ...prev,
      {
        id: generateId(),
        kind: 'replace',
        dayOfWeek,
        startSlot,
        endSlot: clampedEnd,
        subjectCode,
        room: room.trim(),
        isLab,
      },
    ]);
    setRoom('');
    setIsLab(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const effectivePatches = [...patches];

    // If user didn't click "+ Add change" yet, include the current form row automatically
    if (effectivePatches.length === 0) {
      if (changeKind === 'cancel') {
        const target = baseSlotsForDay.find((s) => s.id === cancelSlotId);
        if (target) {
          effectivePatches.push({
            id: generateId(),
            kind: 'cancel',
            dayOfWeek: target.dayOfWeek,
            startSlot: target.startSlot,
            endSlot: target.endSlot,
            subjectCode: target.subjectCode,
            room: target.room || '',
            isLab: Boolean(target.isLab),
            cancelledBaseSlotId: target.id,
          });
        }
      } else {
        const cap = startSlot <= 3 ? 3 : startSlot <= 6 ? 6 : 10;
        effectivePatches.push({
          id: generateId(),
          kind: 'replace',
          dayOfWeek,
          startSlot,
          endSlot: Math.min(cap, Math.max(startSlot, endSlot)),
          subjectCode,
          room: room.trim(),
          isLab,
        });
      }
    }

    if (effectivePatches.length === 0) return;

    const slots: TimetableSlot[] = effectivePatches
      .filter((p) => p.kind === 'replace')
      .map((p) => ({
        id: `ov-${generateId()}`,
        dayOfWeek: p.dayOfWeek,
        startSlot: p.startSlot,
        endSlot: p.endSlot,
        subjectCode: p.subjectCode,
        room: p.room || undefined,
        isLab: p.isLab,
      }));

    const cancelledBaseSlotIds = effectivePatches
      .filter((p) => p.kind === 'cancel' && p.cancelledBaseSlotId)
      .map((p) => p.cancelledBaseSlotId as string);

    const validEnd = endDate >= startDate ? endDate : startDate;
    const override: TimetableOverride = {
      id: generateId(),
      title: title.trim() || 'Temporary Schedule Change',
      startDate,
      endDate: validEnd,
      mode: 'patch_slots',
      slots,
      cancelledBaseSlotIds: cancelledBaseSlotIds.length > 0 ? cancelledBaseSlotIds : undefined,
      affectedWeekdays: Array.from(new Set(effectivePatches.map((p) => p.dayOfWeek))).sort(),
      createdAt: new Date().toISOString(),
    };

    onSaveOverride(override);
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
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Add Temporary Timetable Change
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Applies only for the selected dates, then reverts to your permanent timetable.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            aria-label="Close temporary change modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4 flex-1">
          {/* Date Range + Quick Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Active Dates
              </label>
              <div className="flex items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    const d = getDateKey();
                    setStartDate(d);
                    setEndDate(d);
                    const wd = getWeekdayOfDateKey(d);
                    if (wd >= 1 && wd <= 6) setDayOfWeek(wd);
                  }}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = addDaysToDateKey(getDateKey(), 1);
                    setStartDate(d);
                    setEndDate(d);
                    const wd = getWeekdayOfDateKey(d);
                    if (wd >= 1 && wd <= 6) setDayOfWeek(wd);
                  }}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Tomorrow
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
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">From</span>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (endDate < e.target.value) setEndDate(e.target.value);
                    const wd = getWeekdayOfDateKey(e.target.value);
                    if (wd >= 1 && wd <= 6) setDayOfWeek(wd);
                  }}
                  className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">To</span>
                <input
                  type="date"
                  required
                  min={startDate}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">Label</span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Faculty swap"
                  className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Slot Change Builder */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Slot Change
              </span>
              <div className="inline-flex items-center p-0.5 bg-slate-100 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 rounded-lg text-[11px]">
                <button
                  type="button"
                  onClick={() => setChangeKind('replace')}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                    changeKind === 'replace'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Swap / Add Class
                </button>
                <button
                  type="button"
                  onClick={() => setChangeKind('cancel')}
                  className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                    changeKind === 'cancel'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Cancel Slot
                </button>
              </div>
            </div>

            {changeKind === 'replace' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Day
                    </label>
                    <select
                      value={dayOfWeek}
                      onChange={(e) => setDayOfWeek(Number(e.target.value))}
                      className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {ALL_TIMETABLE_DAYS.map((d) => (
                        <option key={d.dayOfWeek} value={d.dayOfWeek}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Start Slot
                    </label>
                    <select
                      value={startSlot}
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        setStartSlot(next);
                        const cap = next <= 3 ? 3 : next <= 6 ? 6 : 10;
                        if (endSlot < next || endSlot > cap) setEndSlot(next);
                      }}
                      className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                    >
                      {TIMETABLE_PERIODS.map((p) => (
                        <option key={p.slot} value={p.slot}>
                          {p.label} ({p.start})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                      End Slot
                    </label>
                    <select
                      value={endSlot}
                      onChange={(e) => setEndSlot(Number(e.target.value))}
                      className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                    >
                      {validEndPeriods.map((p) => (
                        <option key={p.slot} value={p.slot}>
                          {p.label} ({p.end})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Replacement Subject
                    </label>
                    <select
                      value={subjectCode}
                      onChange={(e) => setSubjectCode(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {timetable.subjects.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.code} — {s.shortName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Room (optional)
                    </label>
                    <input
                      type="text"
                      value={room}
                      onChange={(e) => setRoom(e.target.value)}
                      placeholder="e.g. ABIII - A203"
                      className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={isLab}
                      onChange={(e) => setIsLab(e.target.checked)}
                      className="rounded border-slate-300 accent-teal-600"
                    />
                    <span>Lab session</span>
                  </label>

                  <button
                    type="button"
                    onClick={handleAddPatchToList}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/15 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Queue another slot</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Day
                    </label>
                    <select
                      value={dayOfWeek}
                      onChange={(e) => setDayOfWeek(Number(e.target.value))}
                      className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {ALL_TIMETABLE_DAYS.map((d) => (
                        <option key={d.dayOfWeek} value={d.dayOfWeek}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Class to Cancel
                    </label>
                    <select
                      value={cancelSlotId}
                      onChange={(e) => setCancelSlotId(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {baseSlotsForDay.length === 0 ? (
                        <option value="">No classes on this day</option>
                      ) : (
                        baseSlotsForDay.map((s) => {
                          const subj = subjectByCode.get(s.subjectCode);
                          return (
                            <option key={s.id} value={s.id}>
                              {formatSlotTimeRange(s.startSlot, s.endSlot)} ·{' '}
                              {subj?.shortName || s.label || s.subjectCode}
                            </option>
                          );
                        })
                      )}
                    </select>
                  </div>
                </div>

                {baseSlotsForDay.length > 0 && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleAddPatchToList}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-500/15 rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Queue cancellation</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Queued Changes List */}
          {patches.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Queued Changes ({patches.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800 rounded-xl">
                {patches.map((p) => {
                  const subj = subjectByCode.get(p.subjectCode);
                  const dayName =
                    ALL_TIMETABLE_DAYS.find((d) => d.dayOfWeek === p.dayOfWeek)?.short || '';
                  return (
                    <div
                      key={p.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={
                            p.kind === 'cancel'
                              ? 'text-rose-600 dark:text-rose-400 font-medium'
                              : 'text-teal-700 dark:text-teal-400 font-medium'
                          }
                        >
                          {p.kind === 'cancel' ? 'Cancel' : 'Set'}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {dayName} {formatSlotTimeRange(p.startSlot, p.endSlot)}
                        </span>
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {subj?.shortName || p.subjectCode}
                          {p.isLab ? ' Lab' : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPatches((prev) => prev.filter((item) => item.id !== p.id))}
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        aria-label="Remove queued change"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white text-xs font-medium rounded-lg cursor-pointer"
            >
              Save Temporary Change
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
