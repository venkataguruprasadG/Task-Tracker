import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, ArrowRight, CalendarDays, Plus, Trash2, X } from 'lucide-react';
import { TimetableConfig, TimetableOverride, TimetableSlot } from '../types/study';
import {
  ALL_TIMETABLE_DAYS,
  clampEndSlotForSpan,
  createFollowDayOverride,
  createMoveOrSwapSlotOverride,
  DAY_NAMES_FULL,
  formatSlotTimeRange,
  getDayTimetableSlots,
  getEffectiveSlotsForDate,
  getNextWeekdayDateKey,
  getSlotBlockEndCap,
  TIMETABLE_DAYS,
  TIMETABLE_PERIODS,
} from '../utils/timetable';
import {
  addDaysToDateKey,
  formatReadableDate,
  generateId,
  getDateKey,
  getWeekdayOfDateKey,
} from '../utils/storage';

export type ScheduleOverrideModalTab = 'follow_day' | 'move_slot' | 'patch_slot';

interface TemporaryOverrideModalProps {
  open: boolean;
  timetable: TimetableConfig;
  initialDateKey?: string;
  initialTab?: ScheduleOverrideModalTab;
  initialSourceSlotId?: string;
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

function slotsOverlapSimple(
  a: { startSlot: number; endSlot: number },
  b: { startSlot: number; endSlot: number }
): boolean {
  return a.startSlot <= b.endSlot && b.startSlot <= a.endSlot;
}

export const TemporaryOverrideModal: React.FC<TemporaryOverrideModalProps> = ({
  open,
  timetable,
  initialDateKey,
  initialTab,
  initialSourceSlotId,
  onClose,
  onSaveOverride,
}) => {
  const todayKey = getDateKey();
  const baseDateInit = initialDateKey || todayKey;
  const defaultWeekday = (() => {
    const d = getWeekdayOfDateKey(baseDateInit);
    return d >= 1 && d <= 6 ? d : 1;
  })();

  const [activeTab, setActiveTab] = useState<ScheduleOverrideModalTab>('follow_day');

  // Shared date / label state
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(baseDateInit);
  const [endDate, setEndDate] = useState(baseDateInit);

  // Tab 1: Follow Another Day (e.g., Saturday follows Tuesday's timetable)
  const [sourceDayOfWeek, setSourceDayOfWeek] = useState<number>(2); // Default Tuesday

  // Tab 2: Move / Swap a Specific Slot
  const [moveSourceSlotId, setMoveSourceSlotId] = useState<string>('');
  const [moveTargetStart, setMoveTargetStart] = useState<number>(2);
  const [moveTargetEnd, setMoveTargetEnd] = useState<number>(2);
  const [moveSubjectCode, setMoveSubjectCode] = useState<string>(
    timetable.subjects[0]?.code || '26CS632'
  );
  const [moveRoom, setMoveRoom] = useState<string>('');
  const [moveIsLab, setMoveIsLab] = useState<boolean>(false);
  const [swapWithOccupied, setSwapWithOccupied] = useState<boolean>(true);

  // Tab 3: Custom Add / Cancel Slot patches
  const [patches, setPatches] = useState<DraftPatchItem[]>([]);
  const [changeKind, setChangeKind] = useState<'replace' | 'cancel'>('replace');
  const [dayOfWeek, setDayOfWeek] = useState<number>(defaultWeekday);
  const [startSlot, setStartSlot] = useState<number>(2);
  const [endSlot, setEndSlot] = useState<number>(2);
  const [subjectCode, setSubjectCode] = useState<string>(
    timetable.subjects[0]?.code || '26CS632'
  );
  const [room, setRoom] = useState('');
  const [isLab, setIsLab] = useState(false);
  const [cancelSlotId, setCancelSlotId] = useState<string>('');

  const subjectByCode = useMemo(
    () => new Map(timetable.subjects.map((s) => [s.code, s])),
    [timetable.subjects]
  );

  // Effective slots on `startDate` (includes any earlier day-order override so you can move a slot on a working Saturday too!)
  const effectiveSlotsOnStartDate = useMemo(
    () => getEffectiveSlotsForDate(startDate, timetable).slots,
    [startDate, timetable]
  );

  // Initialize modal state cleanly on open
  useEffect(() => {
    if (!open) return;
    const baseDate = initialDateKey || getDateKey();
    const wd = getWeekdayOfDateKey(baseDate);
    const effSlots = getEffectiveSlotsForDate(baseDate, timetable).slots;

    const resolvedTab: ScheduleOverrideModalTab =
      initialTab ||
      (initialSourceSlotId
        ? 'move_slot'
        : effSlots.length === 0
        ? 'follow_day'
        : 'move_slot');

    setActiveTab(resolvedTab);
    setTitle('');
    setStartDate(baseDate);
    setEndDate(baseDate);

    // Pick a sensible default source day (different from the target date's weekday if Mon-Fri)
    setSourceDayOfWeek(wd === 2 ? 1 : 2);

    // Initialize Move / Swap Slot fields
    const pickedSlot =
      (initialSourceSlotId && effSlots.find((s) => s.id === initialSourceSlotId)) ||
      effSlots[0] ||
      null;
    if (pickedSlot) {
      setMoveSourceSlotId(pickedSlot.id);
      const span = Math.max(1, pickedSlot.endSlot - pickedSlot.startSlot + 1);
      // Suggest a different open slot on the same day if possible, else keep current slot
      const freeStart =
        TIMETABLE_PERIODS.find((p) => {
          if (p.slot === pickedSlot.startSlot) return false;
          const candidateEnd = clampEndSlotForSpan(p.slot, span);
          if (candidateEnd - p.slot + 1 !== span) return false;
          return !effSlots.some((s) =>
            slotsOverlapSimple(s, { startSlot: p.slot, endSlot: candidateEnd })
          );
        })?.slot ?? pickedSlot.startSlot;
      const suggestedEnd = clampEndSlotForSpan(freeStart, span);
      setMoveTargetStart(freeStart);
      setMoveTargetEnd(suggestedEnd);
      setMoveSubjectCode(pickedSlot.subjectCode);
      setMoveRoom(pickedSlot.room || '');
      setMoveIsLab(Boolean(pickedSlot.isLab));
      setSwapWithOccupied(true);
    } else {
      setMoveSourceSlotId('');
      setMoveTargetStart(2);
      setMoveTargetEnd(2);
      setMoveSubjectCode(timetable.subjects[0]?.code || '26CS632');
      setMoveRoom('');
      setMoveIsLab(false);
      setSwapWithOccupied(true);
    }

    // Initialize Custom Patch fields
    setPatches([]);
    setChangeKind('replace');
    setDayOfWeek(wd >= 1 && wd <= 6 ? wd : 1);
    setStartSlot(2);
    setEndSlot(2);
    setSubjectCode(timetable.subjects[0]?.code || '26CS632');
    setRoom('');
    setIsLab(false);
    setCancelSlotId('');
  }, [open, initialDateKey, initialTab, initialSourceSlotId, timetable]);

  // Keep moveSourceSlotId valid whenever startDate changes
  useEffect(() => {
    if (!open) return;
    if (effectiveSlotsOnStartDate.length === 0) {
      setMoveSourceSlotId('');
      return;
    }
    const existing = effectiveSlotsOnStartDate.find((s) => s.id === moveSourceSlotId);
    if (!existing) {
      const first = effectiveSlotsOnStartDate[0];
      setMoveSourceSlotId(first.id);
      setMoveTargetStart(first.startSlot);
      setMoveTargetEnd(first.endSlot);
      setMoveSubjectCode(first.subjectCode);
      setMoveRoom(first.room || '');
      setMoveIsLab(Boolean(first.isLab));
    }
  }, [open, effectiveSlotsOnStartDate, moveSourceSlotId]);

  const selectedMoveSlot = useMemo(
    () => effectiveSlotsOnStartDate.find((s) => s.id === moveSourceSlotId) || null,
    [effectiveSlotsOnStartDate, moveSourceSlotId]
  );

  const handleSelectMoveSlot = (slotId: string) => {
    setMoveSourceSlotId(slotId);
    const sl = effectiveSlotsOnStartDate.find((s) => s.id === slotId);
    if (!sl) return;
    const span = Math.max(1, sl.endSlot - sl.startSlot + 1);
    const freeStart =
      TIMETABLE_PERIODS.find((p) => {
        if (p.slot === sl.startSlot) return false;
        const candidateEnd = clampEndSlotForSpan(p.slot, span);
        if (candidateEnd - p.slot + 1 !== span) return false;
        return !effectiveSlotsOnStartDate.some((other) =>
          slotsOverlapSimple(other, { startSlot: p.slot, endSlot: candidateEnd })
        );
      })?.slot ?? sl.startSlot;
    setMoveTargetStart(freeStart);
    setMoveTargetEnd(clampEndSlotForSpan(freeStart, span));
    setMoveSubjectCode(sl.subjectCode);
    setMoveRoom(sl.room || '');
    setMoveIsLab(Boolean(sl.isLab));
  };

  const validMoveEndPeriods = useMemo(() => {
    const cap = getSlotBlockEndCap(moveTargetStart);
    return TIMETABLE_PERIODS.filter((p) => p.slot >= moveTargetStart && p.slot <= cap);
  }, [moveTargetStart]);

  const occupyingMoveSlots = useMemo(() => {
    if (!selectedMoveSlot) return [];
    const isSame =
      moveTargetStart === selectedMoveSlot.startSlot &&
      moveTargetEnd === selectedMoveSlot.endSlot;
    if (isSame) return [];
    return effectiveSlotsOnStartDate.filter(
      (sl) =>
        sl.id !== selectedMoveSlot.id &&
        slotsOverlapSimple(sl, { startSlot: moveTargetStart, endSlot: moveTargetEnd })
    );
  }, [selectedMoveSlot, effectiveSlotsOnStartDate, moveTargetStart, moveTargetEnd]);

  const canSwapWithOccupying = useMemo(() => {
    if (!selectedMoveSlot || occupyingMoveSlots.length !== 1) return false;
    const other = occupyingMoveSlots[0];
    const otherSpan = Math.max(1, other.endSlot - other.startSlot + 1);
    const swappedEnd = clampEndSlotForSpan(selectedMoveSlot.startSlot, otherSpan);
    return !slotsOverlapSimple(
      { startSlot: selectedMoveSlot.startSlot, endSlot: swappedEnd },
      { startSlot: moveTargetStart, endSlot: moveTargetEnd }
    );
  }, [selectedMoveSlot, occupyingMoveSlots, moveTargetStart, moveTargetEnd]);

  // Tab 1 preview: slots from sourceDayOfWeek
  const followDayPreviewSlots = useMemo(
    () =>
      sourceDayOfWeek >= 0 ? getDayTimetableSlots(sourceDayOfWeek, timetable.slots) : [],
    [sourceDayOfWeek, timetable.slots]
  );

  // Tab 3 helpers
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
    const cap = getSlotBlockEndCap(startSlot);
    return TIMETABLE_PERIODS.filter((p) => p.slot >= startSlot && p.slot <= cap);
  }, [startSlot]);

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

    const cap = getSlotBlockEndCap(startSlot);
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
    const validEnd = endDate >= startDate ? endDate : startDate;

    if (activeTab === 'follow_day') {
      const override = createFollowDayOverride({
        startDate,
        endDate: validEnd,
        sourceDayOfWeek,
        config: timetable,
        customTitle: title,
      });
      onSaveOverride(override);
      onClose();
      return;
    }

    if (activeTab === 'move_slot') {
      if (!selectedMoveSlot) return;
      const override = createMoveOrSwapSlotOverride({
        startDate,
        endDate: validEnd,
        sourceSlot: selectedMoveSlot,
        targetStartSlot: moveTargetStart,
        targetEndSlot: moveTargetEnd,
        targetSubjectCode: moveSubjectCode,
        targetRoom: moveRoom,
        targetIsLab: moveIsLab,
        swapWithOccupied: canSwapWithOccupying && swapWithOccupied,
        config: timetable,
        customTitle: title,
      });
      onSaveOverride(override);
      onClose();
      return;
    }

    // Tab 3: Custom patch_slot
    const effectivePatches = [...patches];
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
        const cap = getSlotBlockEndCap(startSlot);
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

    const override: TimetableOverride = {
      id: generateId(),
      title: title.trim() || 'Temporary Schedule Change',
      startDate,
      endDate: validEnd,
      mode: 'patch_slots',
      overrideKind: 'patch_slots',
      slots,
      cancelledBaseSlotIds: cancelledBaseSlotIds.length > 0 ? cancelledBaseSlotIds : undefined,
      affectedWeekdays: Array.from(new Set(effectivePatches.map((p) => p.dayOfWeek))).sort(),
      createdAt: new Date().toISOString(),
    };

    onSaveOverride(override);
    onClose();
  };

  if (!open) return null;

  const targetDateWeekdayName = DAY_NAMES_FULL[getWeekdayOfDateKey(startDate)] || 'Selected Day';
  const nextSaturdayKey = getNextWeekdayDateKey(6, todayKey);
  const canSubmit = activeTab !== 'move_slot' || Boolean(selectedMoveSlot);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 dark:bg-black/75 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Schedule Change &amp; Day Order
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Follow another day&apos;s timetable, move or swap a slot, or add a one-off class.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            aria-label="Close schedule change modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Mode Segmented Tab Switcher */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-3 p-1 bg-slate-100 dark:bg-[#0D1117] border border-slate-200/80 dark:border-slate-800 rounded-xl text-xs">
            {(
              [
                { id: 'follow_day', label: 'Follow Another Day' },
                { id: 'move_slot', label: 'Move / Swap Slot' },
                { id: 'patch_slot', label: 'Add / Cancel Slot' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-2 px-2 rounded-lg font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                  activeTab === tab.id
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 pt-4 overflow-y-auto space-y-4 flex-1">
          {/* Date Selection + Quick Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {activeTab === 'follow_day' ? 'Target Date' : 'Active Dates'}
              </label>
              <div className="flex items-center gap-1.5 text-[11px] flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setStartDate(todayKey);
                    setEndDate(todayKey);
                    const wd = getWeekdayOfDateKey(todayKey);
                    if (wd >= 1 && wd <= 6) setDayOfWeek(wd);
                  }}
                  className={`px-2 py-0.5 rounded font-medium cursor-pointer transition-colors ${
                    startDate === todayKey && endDate === todayKey
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = addDaysToDateKey(todayKey, 1);
                    setStartDate(d);
                    setEndDate(d);
                    const wd = getWeekdayOfDateKey(d);
                    if (wd >= 1 && wd <= 6) setDayOfWeek(wd);
                  }}
                  className={`px-2 py-0.5 rounded font-medium cursor-pointer transition-colors ${
                    startDate === addDaysToDateKey(todayKey, 1) && endDate === startDate
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  Tomorrow
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStartDate(nextSaturdayKey);
                    setEndDate(nextSaturdayKey);
                    setDayOfWeek(6);
                  }}
                  className={`px-2 py-0.5 rounded font-medium cursor-pointer transition-colors ${
                    startDate === nextSaturdayKey && endDate === nextSaturdayKey
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  This Saturday ({formatReadableDate(nextSaturdayKey)})
                </button>
                {activeTab !== 'follow_day' && (
                  <button
                    type="button"
                    onClick={() => {
                      setStartDate(todayKey);
                      setEndDate(addDaysToDateKey(todayKey, 6));
                    }}
                    className="px-2 py-0.5 rounded font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    1 Week
                  </button>
                )}
              </div>
            </div>

            <div
              className={`grid grid-cols-1 gap-3 ${
                activeTab === 'follow_day' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
              }`}
            >
              <div className="space-y-1">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  {activeTab === 'follow_day'
                    ? `Date (${targetDateWeekdayName})`
                    : `From (${targetDateWeekdayName})`}
                </span>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setStartDate(next);
                    if (activeTab === 'follow_day' || endDate < next) {
                      setEndDate(next);
                    }
                    const wd = getWeekdayOfDateKey(next);
                    if (wd >= 1 && wd <= 6) setDayOfWeek(wd);
                  }}
                  className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                />
              </div>

              {activeTab !== 'follow_day' && (
                <div className="space-y-1">
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">To</span>
                  <input
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                  />
                </div>
              )}

              <div className="space-y-1">
                <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                  Label (optional)
                </span>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    activeTab === 'follow_day'
                      ? 'Auto-named from day order'
                      : activeTab === 'move_slot'
                      ? 'Auto-named from slot move'
                      : 'e.g. Faculty swap'
                  }
                  className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                />
              </div>
            </div>
          </div>

          {/* MODE 1: FOLLOW ANOTHER DAY'S TIMETABLE */}
          {activeTab === 'follow_day' && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Which day&apos;s timetable should{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {targetDateWeekdayName} ({formatReadableDate(startDate)})
                  </span>{' '}
                  follow?
                </span>

                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {TIMETABLE_DAYS.map((d) => {
                    const count = getDayTimetableSlots(d.dayOfWeek, timetable.slots).length;
                    const isPicked = sourceDayOfWeek === d.dayOfWeek;
                    return (
                      <button
                        key={d.dayOfWeek}
                        type="button"
                        onClick={() => setSourceDayOfWeek(d.dayOfWeek)}
                        className={`px-2 py-2 rounded-lg border text-center transition-colors cursor-pointer ${
                          isPicked
                            ? 'bg-teal-700 dark:bg-teal-600 border-teal-700 dark:border-teal-600 text-white'
                            : 'bg-slate-50 dark:bg-[#0D1117] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-teal-400'
                        }`}
                      >
                        <div className="text-xs font-semibold">{d.short}</div>
                        <div
                          className={`text-[10px] font-mono tabular-nums mt-0.5 ${
                            isPicked ? 'text-teal-100' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {count} {count === 1 ? 'cls' : 'cls'}
                        </div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setSourceDayOfWeek(-1)}
                    className={`px-2 py-2 rounded-lg border text-center transition-colors cursor-pointer ${
                      sourceDayOfWeek === -1
                        ? 'bg-slate-800 dark:bg-slate-200 border-slate-800 dark:border-slate-200 text-white dark:text-slate-900'
                        : 'bg-slate-50 dark:bg-[#0D1117] border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-400'
                    }`}
                  >
                    <div className="text-xs font-semibold">Off</div>
                    <div
                      className={`text-[10px] mt-0.5 ${
                        sourceDayOfWeek === -1
                          ? 'text-slate-300 dark:text-slate-600'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      Holiday
                    </div>
                  </button>
                </div>
              </div>

              {/* Live Preview of Classes for That Day */}
              <div className="bg-slate-50/90 dark:bg-[#0D1117] border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                    <CalendarDays className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    <span>
                      {sourceDayOfWeek === -1
                        ? `No classes on ${formatReadableDate(startDate)}`
                        : `Preview · ${DAY_NAMES_FULL[sourceDayOfWeek]}'s classes on ${formatReadableDate(startDate)}`}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {followDayPreviewSlots.length}{' '}
                    {followDayPreviewSlots.length === 1 ? 'class' : 'classes'}
                  </span>
                </div>

                {followDayPreviewSlots.length > 0 ? (
                  <div className="divide-y divide-slate-200/60 dark:divide-slate-800/80">
                    {followDayPreviewSlots.map((sl) => {
                      const subj = subjectByCode.get(sl.subjectCode);
                      return (
                        <div
                          key={sl.id}
                          className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: subj?.color || '#64748B' }}
                            />
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                              {formatSlotTimeRange(sl.startSlot, sl.endSlot)}
                            </span>
                            <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                              {subj?.name || sl.label || sl.subjectCode}
                            </span>
                            {sl.isLab && (
                              <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                                · Lab
                              </span>
                            )}
                          </div>
                          {sl.room && (
                            <span className="text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                              {sl.room}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="px-3.5 py-3 text-xs text-slate-500 dark:text-slate-400">
                    {sourceDayOfWeek === -1
                      ? 'All regular classes on this date will be cleared (no unmarked attendance warnings).'
                      : 'No classes are configured on that weekday in your permanent timetable.'}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MODE 2: MOVE OR SWAP A SPECIFIC SLOT TO ANOTHER TIME SLOT */}
          {activeTab === 'move_slot' && (
            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3.5">
              {effectiveSlotsOnStartDate.length === 0 ? (
                <div className="bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 text-xs">
                  <p className="font-medium text-slate-700 dark:text-slate-200">
                    No classes are currently scheduled on {targetDateWeekdayName} (
                    {formatReadableDate(startDate)}).
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    If this day follows another weekday&apos;s timetable (like a working Saturday),
                    switch to{' '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('follow_day')}
                      className="font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      Follow Another Day
                    </button>{' '}
                    first, or use{' '}
                    <button
                      type="button"
                      onClick={() => setActiveTab('patch_slot')}
                      className="font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      Add / Cancel Slot
                    </button>{' '}
                    to add a single extra class.
                  </p>
                </div>
              ) : (
                <>
                  {/* Step 1: Pick Existing Class Slot */}
                  <div className="space-y-1">
                    <label
                      htmlFor="move-source-slot"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Class to Move or Change
                    </label>
                    <select
                      id="move-source-slot"
                      value={moveSourceSlotId}
                      onChange={(e) => handleSelectMoveSlot(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500 cursor-pointer"
                    >
                      {effectiveSlotsOnStartDate.map((sl) => {
                        const subj = subjectByCode.get(sl.subjectCode);
                        const slotTag =
                          sl.startSlot === sl.endSlot
                            ? `Slot ${sl.startSlot}`
                            : `Slots ${sl.startSlot}–${sl.endSlot}`;
                        return (
                          <option key={sl.id} value={sl.id}>
                            {slotTag} ({formatSlotTimeRange(sl.startSlot, sl.endSlot)}) ·{' '}
                            {subj?.shortName || sl.label || sl.subjectCode}
                            {sl.isLab ? ' Lab' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* Step 2: New Time Slot (Start & End) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="move-target-start"
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Move to Start Slot
                      </label>
                      <select
                        id="move-target-start"
                        value={moveTargetStart}
                        onChange={(e) => {
                          const nextStart = Number(e.target.value);
                          const currentSpan = selectedMoveSlot
                            ? Math.max(1, selectedMoveSlot.endSlot - selectedMoveSlot.startSlot + 1)
                            : 1;
                          setMoveTargetStart(nextStart);
                          setMoveTargetEnd(clampEndSlotForSpan(nextStart, currentSpan));
                        }}
                        className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500 cursor-pointer"
                      >
                        {TIMETABLE_PERIODS.map((p) => {
                          const occupying = effectiveSlotsOnStartDate.find(
                            (sl) =>
                              sl.id !== moveSourceSlotId &&
                              p.slot >= sl.startSlot &&
                              p.slot <= sl.endSlot
                          );
                          const occLabel = occupying
                            ? ` · has ${
                                subjectByCode.get(occupying.subjectCode)?.shortName ||
                                occupying.label ||
                                occupying.subjectCode
                              }`
                            : ' · free';
                          return (
                            <option key={p.slot} value={p.slot}>
                              {p.label} ({p.start}–{p.end}){occLabel}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="move-target-end"
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        End Slot
                      </label>
                      <select
                        id="move-target-end"
                        value={moveTargetEnd}
                        onChange={(e) => setMoveTargetEnd(Number(e.target.value))}
                        className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500 cursor-pointer"
                      >
                        {validMoveEndPeriods.map((p) => (
                          <option key={p.slot} value={p.slot}>
                            {p.label} (ends {p.end})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Optional Subject & Room Override */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label
                        htmlFor="move-subject"
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Subject (keep or change)
                      </label>
                      <select
                        id="move-subject"
                        value={moveSubjectCode}
                        onChange={(e) => setMoveSubjectCode(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500 cursor-pointer"
                      >
                        {timetable.subjects.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.code} — {s.shortName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor="move-room"
                        className="block text-[11px] font-medium text-slate-600 dark:text-slate-400"
                      >
                        Room (optional)
                      </label>
                      <input
                        id="move-room"
                        type="text"
                        value={moveRoom}
                        onChange={(e) => setMoveRoom(e.target.value)}
                        placeholder="Keep existing or enter new room"
                        className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-500"
                      />
                    </div>
                  </div>

                  {/* Occupied Target Slot Conflict Resolver */}
                  {occupyingMoveSlots.length > 0 && (
                    <div className="px-3.5 py-2.5 bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-500/30 rounded-xl space-y-2 text-xs">
                      <div className="text-amber-900 dark:text-amber-200">
                        Target slot already has{' '}
                        <span className="font-semibold">
                          {occupyingMoveSlots
                            .map(
                              (sl) =>
                                `${
                                  subjectByCode.get(sl.subjectCode)?.shortName ||
                                  sl.label ||
                                  sl.subjectCode
                                } (${formatSlotTimeRange(sl.startSlot, sl.endSlot)})`
                            )
                            .join(', ')}
                        </span>
                        .
                      </div>
                      {canSwapWithOccupying ? (
                        <div className="flex items-center gap-3 flex-wrap">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-800 dark:text-slate-200 font-medium">
                            <input
                              type="radio"
                              name="occupied-action"
                              checked={swapWithOccupied}
                              onChange={() => setSwapWithOccupied(true)}
                              className="accent-teal-600"
                            />
                            <span>Swap the two slots</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-400">
                            <input
                              type="radio"
                              name="occupied-action"
                              checked={!swapWithOccupied}
                              onChange={() => setSwapWithOccupied(false)}
                              className="accent-teal-600"
                            />
                            <span>Replace that slot</span>
                          </label>
                        </div>
                      ) : (
                        <div className="text-[11px] text-amber-800 dark:text-amber-300">
                          Moving here will replace the overlapping class(es) at that time.
                        </div>
                      )}
                    </div>
                  )}

                  {/* Crisp Live Summary Banner */}
                  {selectedMoveSlot && (
                    <div className="px-3.5 py-2.5 bg-slate-50/90 dark:bg-[#0D1117] border border-slate-200/80 dark:border-slate-800 rounded-xl flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 flex-wrap">
                      {canSwapWithOccupying && swapWithOccupied && occupyingMoveSlots.length === 1 ? (
                        <>
                          <ArrowLeftRight className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                          <span>
                            Swap{' '}
                            <span className="font-semibold">
                              {subjectByCode.get(moveSubjectCode)?.shortName || moveSubjectCode}
                            </span>{' '}
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              ({formatSlotTimeRange(selectedMoveSlot.startSlot, selectedMoveSlot.endSlot)})
                            </span>{' '}
                            with{' '}
                            <span className="font-semibold">
                              {subjectByCode.get(occupyingMoveSlots[0].subjectCode)?.shortName ||
                                occupyingMoveSlots[0].subjectCode}
                            </span>{' '}
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              ({formatSlotTimeRange(moveTargetStart, moveTargetEnd)})
                            </span>
                          </span>
                        </>
                      ) : (
                        <>
                          <ArrowRight className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                          <span>
                            <span className="font-semibold">
                              {subjectByCode.get(moveSubjectCode)?.shortName || moveSubjectCode}
                            </span>
                            {': '}
                            <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              Slot {selectedMoveSlot.startSlot}
                              {selectedMoveSlot.endSlot !== selectedMoveSlot.startSlot
                                ? `–${selectedMoveSlot.endSlot}`
                                : ''}{' '}
                              ({formatSlotTimeRange(selectedMoveSlot.startSlot, selectedMoveSlot.endSlot)})
                            </span>{' '}
                            →{' '}
                            <span className="font-mono tabular-nums font-medium text-teal-700 dark:text-teal-400">
                              Slot {moveTargetStart}
                              {moveTargetEnd !== moveTargetStart ? `–${moveTargetEnd}` : ''} (
                              {formatSlotTimeRange(moveTargetStart, moveTargetEnd)})
                            </span>
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* MODE 3: CUSTOM ADD / CANCEL SLOT */}
          {activeTab === 'patch_slot' && (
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
                    Add / Replace Slot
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
                          const cap = getSlotBlockEndCap(next);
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
                        Subject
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
                            onClick={() =>
                              setPatches((prev) => prev.filter((item) => item.id !== p.id))
                            }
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
            </div>
          )}

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="px-4 py-2 bg-teal-700 hover:bg-teal-600 disabled:opacity-45 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {activeTab === 'follow_day'
                ? 'Apply Day Schedule'
                : activeTab === 'move_slot'
                ? canSwapWithOccupying && swapWithOccupied && occupyingMoveSlots.length === 1
                  ? 'Apply Slot Swap'
                  : 'Apply Slot Move'
                : 'Save Temporary Change'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
