import React, { useMemo, useState } from 'react';
import {
  Calculator,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  Check,
  ChevronDown,
  ChevronUp,
  Edit2,
  Eye,
  Minus,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AttendanceRecord,
  AttendanceStatus,
  ClassCancellationRange,
  StudyTask,
  SubjectTopicItem,
  TimetableConfig,
  TimetableOverride,
  TimetableSlot,
  TimetableSubject,
} from '../types/study';
import {
  ALL_TIMETABLE_DAYS,
  calculateOverallAttendance,
  calculateSemesterScheduledStats,
  calculateSubjectAttendance,
  calculateSubjectTopicProgress,
  countAffectedClassesInRange,
  DAY_NAMES_FULL,
  formatSlotTimeRange,
  getDefaultPlannedTopics,
  getDefaultSemesterStartDate,
  getDefaultTimetableConfig,
  getSlotsForWeekdayWithOverride,
  getSubjectWeekdays,
  getTimetableTaskId,
  SUBJECT_COLOR_SWATCHES,
  SubjectTopicProgress,
  TIMETABLE_DAYS,
  TIMETABLE_PERIODS,
} from '../utils/timetable';
import {
  formatMinutesCompact,
  formatMonthDay,
  formatReadableDate,
  generateId,
  getDateKey,
} from '../utils/storage';
import { TimetableUploadModal } from '../components/TimetableUploadModal';
import { TemporaryOverrideModal } from '../components/TemporaryOverrideModal';
import { CancellationRangeModal } from '../components/CancellationRangeModal';

interface TimetableViewProps {
  timetable: TimetableConfig;
  tasks: StudyTask[];
  attendanceRecords: AttendanceRecord[];
  onUpdateTimetable: (
    next: TimetableConfig,
    toastInfo?: { title: string; body?: string }
  ) => void;
  onAddManualAttendance: (subjectCode: string, status: AttendanceStatus) => void;
  onUndoLastAttendance: (subjectCode: string) => void;
  onSaveCancellationRange: (range: ClassCancellationRange) => void;
  onDeleteCancellationRange: (rangeId: string) => void;
  onOpenCalendarOnDate: (dateKey: string) => void;
}

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const TARGET_OPTIONS = [15, 20, 30, 45, 60, 90];

// Ordered grid columns including the two fixed breaks
type GridColumn =
  | { kind: 'slot'; slot: number; label: string; time: string }
  | { kind: 'break'; id: string; label: string; time: string };

const GRID_COLUMNS: GridColumn[] = [
  { kind: 'slot', slot: 2, label: 'Slot 2', time: '8:50–9:40' },
  { kind: 'slot', slot: 3, label: 'Slot 3', time: '9:40–10:30' },
  { kind: 'break', id: 'interval', label: 'Break', time: '10:30–10:45' },
  { kind: 'slot', slot: 4, label: 'Slot 4', time: '10:45–11:35' },
  { kind: 'slot', slot: 5, label: 'Slot 5', time: '11:35–12:25' },
  { kind: 'slot', slot: 6, label: 'Slot 6', time: '12:25–1:15' },
  { kind: 'break', id: 'lunch', label: 'Lunch', time: '1:15–2:05' },
  { kind: 'slot', slot: 8, label: 'Slot 8', time: '2:05–2:55' },
  { kind: 'slot', slot: 9, label: 'Slot 9', time: '2:55–3:45' },
  { kind: 'slot', slot: 10, label: 'Slot 10', time: '3:45–4:35' },
];

export const TimetableView: React.FC<TimetableViewProps> = ({
  timetable,
  tasks,
  attendanceRecords,
  onUpdateTimetable,
  onAddManualAttendance,
  onUndoLastAttendance,
  onSaveCancellationRange,
  onDeleteCancellationRange,
  onOpenCalendarOnDate,
}) => {
  const todayWeekday = new Date().getDay(); // 0=Sun..6=Sat
  const todayKey = getDateKey();
  const semesterStartDate = timetable.semesterStartDate || getDefaultSemesterStartDate(todayKey);

  const [colorPickerSubjectCode, setColorPickerSubjectCode] = useState<string | null>(null);
  const [expandedTopicsSubjectCode, setExpandedTopicsSubjectCode] = useState<string | null>(null);
  const [simulatingSubjectCode, setSimulatingSubjectCode] = useState<string | null>(null);
  const [simMissCount, setSimMissCount] = useState<number>(1);
  const [simAttendCount, setSimAttendCount] = useState<number>(0);
  const [newTopicDraft, setNewTopicDraft] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  // Upload, temporary schedule change & cancelled range modals + preview state
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [tempModalOpen, setTempModalOpen] = useState(false);
  const [cancelRangeModalOpen, setCancelRangeModalOpen] = useState(false);
  const [editingCancelRange, setEditingCancelRange] = useState<ClassCancellationRange | null>(null);
  const [previewOverrideId, setPreviewOverrideId] = useState<string | null>(null);

  // Slot editor modal state
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [slotDay, setSlotDay] = useState<number>(1);
  const [slotStart, setSlotStart] = useState<number>(2);
  const [slotEnd, setSlotEnd] = useState<number>(2);
  const [slotSubjectCode, setSlotSubjectCode] = useState<string>(
    timetable.subjects[0]?.code || '26CS632'
  );
  const [slotCustomLabel, setSlotCustomLabel] = useState<string>('');
  const [slotRoom, setSlotRoom] = useState<string>('');
  const [slotIsLab, setSlotIsLab] = useState<boolean>(false);

  // New subject modal state
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [newSubCode, setNewSubCode] = useState('');
  const [newSubName, setNewSubName] = useState('');
  const [newSubShortName, setNewSubShortName] = useState('');
  const [newSubFaculty, setNewSubFaculty] = useState('');
  const [newSubColor, setNewSubColor] = useState(SUBJECT_COLOR_SWATCHES[0].hex);
  const [newSubTarget, setNewSubTarget] = useState(30);
  const [newSubPlannedTopics, setNewSubPlannedTopics] = useState(24);
  const [newSubAuto, setNewSubAuto] = useState(true);

  const subjectByCode = useMemo(() => {
    const map = new Map<string, TimetableSubject>();
    for (const s of timetable.subjects) {
      map.set(s.code, s);
    }
    return map;
  }, [timetable.subjects]);

  const subjectTaskMap = useMemo(() => {
    const map = new Map<string, StudyTask>();
    for (const t of tasks) {
      if (t.source === 'timetable' && t.courseCode) {
        map.set(t.courseCode, t);
      }
    }
    // Fallback by deterministic task ID
    for (const s of timetable.subjects) {
      if (!map.has(s.code)) {
        const matched = tasks.find((t) => t.id === getTimetableTaskId(s.code));
        if (matched) map.set(s.code, matched);
      }
    }
    return map;
  }, [tasks, timetable.subjects]);

  const autoEnabledCount = useMemo(
    () => timetable.subjects.filter((s) => s.autoCreateTasks).length,
    [timetable.subjects]
  );

  const overallAttendance = useMemo(
    () => calculateOverallAttendance(attendanceRecords),
    [attendanceRecords]
  );

  const semesterStats = useMemo(
    () => calculateSemesterScheduledStats(timetable, attendanceRecords, todayKey),
    [timetable, attendanceRecords, todayKey]
  );

  const subjectAttendanceMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateSubjectAttendance>>();
    for (const s of timetable.subjects) {
      map.set(s.code, calculateSubjectAttendance(s.code, attendanceRecords));
    }
    return map;
  }, [timetable.subjects, attendanceRecords]);

  const subjectTopicProgressMap = useMemo(() => {
    const map = new Map<string, SubjectTopicProgress>();
    for (const s of timetable.subjects) {
      map.set(s.code, calculateSubjectTopicProgress(s, subjectTaskMap.get(s.code)));
    }
    return map;
  }, [timetable.subjects, subjectTaskMap]);

  const overallTopicProgress = useMemo(() => {
    let completed = 0;
    let planned = 0;
    for (const s of timetable.subjects) {
      const prog = subjectTopicProgressMap.get(s.code);
      if (!prog) continue;
      completed += prog.completedTopics;
      planned += prog.totalPlannedTopics;
    }
    const percentage = planned > 0 ? Math.min(100, Math.round((completed / planned) * 100)) : 0;
    return { completed, planned, percentage };
  }, [timetable.subjects, subjectTopicProgressMap]);

  const subjectsBelow75Count = useMemo(() => {
    let count = 0;
    for (const s of timetable.subjects) {
      const stats = subjectAttendanceMap.get(s.code);
      if (stats && stats.conducted > 0 && !stats.isSafe) count += 1;
    }
    return count;
  }, [timetable.subjects, subjectAttendanceMap]);

  const sortedOverrides = useMemo(() => {
    return [...(timetable.overrides || [])].sort((a, b) => {
      // Active today first, then upcoming, then ended
      const aActive = a.startDate <= todayKey && todayKey <= a.endDate ? 0 : a.startDate > todayKey ? 1 : 2;
      const bActive = b.startDate <= todayKey && todayKey <= b.endDate ? 0 : b.startDate > todayKey ? 1 : 2;
      if (aActive !== bActive) return aActive - bActive;
      return b.startDate.localeCompare(a.startDate);
    });
  }, [timetable.overrides, todayKey]);

  const sortedCancellationRanges = useMemo(() => {
    return [...(timetable.cancellationRanges || [])].sort((a, b) => {
      const aActive = a.startDate <= todayKey && todayKey <= a.endDate ? 0 : a.startDate > todayKey ? 1 : 2;
      const bActive = b.startDate <= todayKey && todayKey <= b.endDate ? 0 : b.startDate > todayKey ? 1 : 2;
      if (aActive !== bActive) return aActive - bActive;
      return b.startDate.localeCompare(a.startDate);
    });
  }, [timetable.cancellationRanges, todayKey]);

  const previewOverride = useMemo(
    () => sortedOverrides.find((ov) => ov.id === previewOverrideId) || null,
    [sortedOverrides, previewOverrideId]
  );

  const visibleGridDays = useMemo(() => {
    const hasSaturday =
      timetable.slots.some((s) => s.dayOfWeek === 6) ||
      Boolean(previewOverride?.slots.some((s) => s.dayOfWeek === 6)) ||
      Boolean(previewOverride?.affectedWeekdays?.includes(6));
    const hasSunday =
      Boolean(previewOverride?.slots.some((s) => s.dayOfWeek === 0)) ||
      Boolean(previewOverride?.affectedWeekdays?.includes(0));
    const base = hasSaturday ? ALL_TIMETABLE_DAYS : TIMETABLE_DAYS;
    return hasSunday
      ? [...base, { dayOfWeek: 0, name: 'Sunday', short: 'Sun' }]
      : base;
  }, [timetable.slots, previewOverride]);

  const handleSaveTemporaryOverride = (override: TimetableOverride) => {
    const next: TimetableConfig = {
      ...timetable,
      overrides: [...(timetable.overrides || []), override],
    };
    onUpdateTimetable(next, {
      title: `Temporary change saved · ${override.title}`,
      body: `Active ${formatReadableDate(override.startDate)}${
        override.endDate !== override.startDate ? ` – ${formatReadableDate(override.endDate)}` : ''
      }. Automatically reverts afterward.`,
    });
    setPreviewOverrideId(override.id);
  };

  const handleDeleteOverride = (overrideId: string) => {
    const target = sortedOverrides.find((o) => o.id === overrideId);
    if (previewOverrideId === overrideId) {
      setPreviewOverrideId(null);
    }
    onUpdateTimetable(
      {
        ...timetable,
        overrides: (timetable.overrides || []).filter((o) => o.id !== overrideId),
      },
      target
        ? {
            title: `Removed temporary change · ${target.title}`,
            body: 'Schedule reverted to your permanent timetable.',
          }
        : undefined
    );
  };

  const openNewSlotModal = (dayOfWeek: number = 1, startSlot: number = 2) => {
    setEditingSlotId(null);
    setSlotDay(dayOfWeek);
    setSlotStart(startSlot);
    setSlotEnd(startSlot);
    setSlotSubjectCode(timetable.subjects[0]?.code || 'MENTORING');
    setSlotCustomLabel('');
    setSlotRoom('');
    setSlotIsLab(false);
    setSlotModalOpen(true);
  };

  const openEditSlotModal = (slot: TimetableSlot) => {
    setEditingSlotId(slot.id);
    setSlotDay(slot.dayOfWeek);
    setSlotStart(slot.startSlot);
    setSlotEnd(slot.endSlot);
    setSlotSubjectCode(slot.subjectCode);
    setSlotCustomLabel(slot.label || '');
    setSlotRoom(slot.room || '');
    setSlotIsLab(Boolean(slot.isLab));
    setSlotModalOpen(true);
  };

  const handleSaveSlot = (e: React.FormEvent) => {
    e.preventDefault();
    const validEnd = Math.max(slotStart, slotEnd);
    // Keep endSlot within same block (don't span across interval or lunch breaks)
    const blockEndCap = slotStart <= 3 ? 3 : slotStart <= 6 ? 6 : 10;
    const clampedEnd = Math.min(validEnd, blockEndCap);

    const updatedSlot: TimetableSlot = {
      id: editingSlotId || generateId(),
      dayOfWeek: slotDay,
      startSlot: slotStart,
      endSlot: clampedEnd,
      subjectCode: slotSubjectCode,
      label: slotSubjectCode === 'MENTORING' ? slotCustomLabel.trim() || 'Mentoring' : undefined,
      room: slotRoom.trim() || undefined,
      isLab: slotIsLab,
    };

    // Remove overlapping slots on same day (other than the one being edited)
    const filteredSlots = timetable.slots.filter((s) => {
      if (s.id === editingSlotId) return false;
      if (s.dayOfWeek !== slotDay) return true;
      return s.endSlot < slotStart || s.startSlot > clampedEnd;
    });

    onUpdateTimetable({
      ...timetable,
      slots: [...filteredSlots, updatedSlot],
    });
    setSlotModalOpen(false);
  };

  const handleDeleteSlot = () => {
    if (!editingSlotId) return;
    onUpdateTimetable({
      ...timetable,
      slots: timetable.slots.filter((s) => s.id !== editingSlotId),
    });
    setSlotModalOpen(false);
  };

  const updateSubject = (code: string, patch: Partial<TimetableSubject>) => {
    onUpdateTimetable({
      ...timetable,
      subjects: timetable.subjects.map((s) => (s.code === code ? { ...s, ...patch } : s)),
    });
  };

  const handleSetPlannedTopics = (subject: TimetableSubject, nextValue: number) => {
    const clamped = Math.max(1, Math.min(200, Math.round(nextValue) || 1));
    updateSubject(subject.code, { plannedTopics: clamped });
  };

  const handleAddSyllabusTopic = (subject: TimetableSubject, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    const existingTopics = subject.syllabusTopics || [];
    const newItem: SubjectTopicItem = {
      id: generateId(),
      title: trimmed,
      completed: false,
    };
    const nextTopics = [...existingTopics, newItem];
    const currentPlanned = subject.plannedTopics ?? getDefaultPlannedTopics(subject.code);
    updateSubject(subject.code, {
      syllabusTopics: nextTopics,
      plannedTopics: Math.max(currentPlanned, nextTopics.length),
    });
    setNewTopicDraft('');
  };

  const handleToggleSyllabusTopic = (subject: TimetableSubject, topicId: string) => {
    const existingTopics = subject.syllabusTopics || [];
    updateSubject(subject.code, {
      syllabusTopics: existingTopics.map((item) =>
        item.id === topicId ? { ...item, completed: !item.completed } : item
      ),
    });
  };

  const handleDeleteSyllabusTopic = (subject: TimetableSubject, topicId: string) => {
    const existingTopics = subject.syllabusTopics || [];
    updateSubject(subject.code, {
      syllabusTopics: existingTopics.filter((item) => item.id !== topicId),
    });
  };

  const handleAddSubject = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = newSubCode.trim().toUpperCase();
    const cleanName = newSubName.trim();
    if (!cleanCode || !cleanName) return;
    if (timetable.subjects.some((s) => s.code.toUpperCase() === cleanCode)) return;

    const added: TimetableSubject = {
      code: cleanCode,
      name: cleanName,
      shortName: newSubShortName.trim() || cleanName.slice(0, 18),
      faculty: newSubFaculty.trim() || undefined,
      color: newSubColor,
      autoCreateTasks: newSubAuto,
      defaultTargetMinutes: Math.max(5, Number(newSubTarget) || 30),
      plannedTopics: Math.max(1, Math.min(200, Number(newSubPlannedTopics) || 24)),
      syllabusTopics: [],
    };

    onUpdateTimetable({
      ...timetable,
      subjects: [...timetable.subjects, added],
    });

    setNewSubCode('');
    setNewSubName('');
    setNewSubShortName('');
    setNewSubFaculty('');
    setNewSubTarget(30);
    setNewSubPlannedTopics(24);
    setNewSubAuto(true);
    setSubjectModalOpen(false);
  };

  const handleDeleteSubject = (code: string) => {
    onUpdateTimetable({
      ...timetable,
      subjects: timetable.subjects.filter((s) => s.code !== code),
      slots: timetable.slots.filter((sl) => sl.subjectCode !== code),
    });
  };

  // Valid end-slot options within the same continuous block (no crossing breaks)
  const validEndPeriods = useMemo(() => {
    const cap = slotStart <= 3 ? 3 : slotStart <= 6 ? 6 : 10;
    return TIMETABLE_PERIODS.filter((p) => p.slot >= slotStart && p.slot <= cap);
  }, [slotStart]);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Sem II Timetable
          </h1>
          <div className="flex items-center gap-2 text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 flex-wrap">
            <span>{timetable.semesterLabel}</span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
              ·
            </span>
            <span>Advisor: {timetable.advisor}</span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
              ·
            </span>
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span className="text-slate-500 dark:text-slate-400">Starts</span>
              <input
                type="date"
                value={semesterStartDate}
                max={todayKey}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  if (!nextDate) return;
                  onUpdateTimetable(
                    {
                      ...timetable,
                      semesterStartDate: nextDate,
                    },
                    {
                      title: `Semester start updated · ${formatReadableDate(nextDate)}`,
                      body: 'Total scheduled classes and unmarked attendance counts recalculated.',
                    }
                  );
                }}
                aria-label="Semester start date"
                className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-0.5 text-xs font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => setUploadModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-teal-700 hover:bg-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Timetable</span>
          </button>

          <button
            type="button"
            onClick={() => setTempModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#141923] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="Follow another weekday's timetable (e.g. working Saturday) or move/swap a slot"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Day / Slot Change</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingCancelRange(null);
              setCancelRangeModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#141923] hover:bg-indigo-50 dark:hover:bg-indigo-500/15 border border-slate-200 dark:border-slate-700 text-slate-700 hover:text-indigo-700 dark:text-slate-200 dark:hover:text-indigo-300 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <CalendarOff className="w-3.5 h-3.5" />
            <span>Cancel Range</span>
          </button>

          <button
            type="button"
            onClick={() => openNewSlotModal(todayWeekday >= 1 && todayWeekday <= 5 ? todayWeekday : 1, 2)}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#141923] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Slot</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const used = new Set(timetable.subjects.map((s) => s.color.toLowerCase()));
              const nextColor =
                SUBJECT_COLOR_SWATCHES.find((c) => !used.has(c.hex.toLowerCase()))?.hex ||
                SUBJECT_COLOR_SWATCHES[0].hex;
              setNewSubColor(nextColor);
              setSubjectModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#141923] hover:bg-slate-50 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Subject</span>
          </button>
        </div>
      </div>

      {/* Live 75% Semester Attendance & Topic Progress Overview Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Overall Attendance
          </div>
          <div
            className={`text-2xl font-semibold font-mono tabular-nums ${
              overallAttendance.percentage === null
                ? 'text-slate-900 dark:text-slate-100'
                : overallAttendance.isSafe
                ? 'text-teal-700 dark:text-teal-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {overallAttendance.percentage !== null ? `${overallAttendance.percentage}%` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            75% minimum requirement
          </div>
        </div>

        <div className="p-5 space-y-1 border-t sm:border-t-0 sm:border-l border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Classes Attended
          </div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {overallAttendance.attended}{' '}
            <span className="text-sm font-normal text-slate-400 dark:text-slate-500">
              / {overallAttendance.conducted}
            </span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {overallAttendance.absent} missed
            {overallAttendance.cancelled > 0 ? ` · ${overallAttendance.cancelled} cancelled` : ''}
            {semesterStats.totalScheduled > 0
              ? ` · ${semesterStats.totalScheduled} scheduled since ${formatMonthDay(semesterStartDate)}`
              : ''}
          </div>
          {semesterStats.unmarkedCount > 0 && semesterStats.unmarkedDates.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenCalendarOnDate(semesterStats.unmarkedDates[0])}
              className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline cursor-pointer text-left"
            >
              {semesterStats.unmarkedCount} unmarked · Review in Calendar →
            </button>
          )}
        </div>

        <div className="p-5 space-y-1 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            75% Safety Guard
          </div>
          <div
            className={`text-2xl font-semibold font-mono tabular-nums ${
              overallAttendance.conducted === 0
                ? 'text-slate-900 dark:text-slate-100'
                : overallAttendance.isSafe
                ? overallAttendance.safeToMiss > 0
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-900 dark:text-slate-100'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {overallAttendance.conducted === 0
              ? 'Ready'
              : overallAttendance.isSafe
              ? overallAttendance.safeToMiss > 0
                ? `Skip ${overallAttendance.safeToMiss}`
                : '0 skips'
              : `Need ${overallAttendance.neededFor75}`}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {overallAttendance.conducted === 0
              ? 'Mark classes Attended on Today to start'
              : subjectsBelow75Count === 0
              ? overallAttendance.isSafe
                ? overallAttendance.safeToMiss > 0
                  ? `Safe to miss ${overallAttendance.safeToMiss} overall · All subjects ≥ 75%`
                  : 'Right on 75% edge · All subjects ≥ 75%'
                : 'All subjects ≥ 75%'
              : `${subjectsBelow75Count} ${subjectsBelow75Count === 1 ? 'subject' : 'subjects'} below 75%`}
          </div>
        </div>

        <div className="p-5 space-y-1.5 border-t sm:border-l lg:border-t-0 border-slate-200 dark:border-slate-800">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Semester Topics
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {overallTopicProgress.percentage}%
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {overallTopicProgress.completed} / {overallTopicProgress.planned}
            </span>
          </div>
          <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-teal-600 dark:bg-teal-400 rounded-full transition-all duration-300"
              style={{ width: `${overallTopicProgress.percentage}%` }}
            />
          </div>
        </div>
      </section>

      {/* Cancelled Class Date Ranges Panel */}
      {sortedCancellationRanges.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarOff className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Cancelled Class Ranges
              </h2>
              <span className="text-xs font-mono tabular-nums text-indigo-700 dark:text-indigo-400 font-medium">
                {sortedCancellationRanges.length}
              </span>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Excluded from attendance &amp; auto-generates Revise previous topics tasks as each day arrives
            </span>
          </div>

          <div className="bg-white dark:bg-[#141923] border border-indigo-200 dark:border-indigo-500/30 rounded-2xl divide-y divide-indigo-100 dark:divide-slate-800/80 overflow-hidden">
            {sortedCancellationRanges.map((range) => {
              const isActiveNow = range.startDate <= todayKey && todayKey <= range.endDate;
              const isEnded = range.endDate < todayKey;
              const subj =
                range.subjectCode === 'ALL' ? null : subjectByCode.get(range.subjectCode) || null;
              const specificSlot = range.slotId
                ? timetable.slots.find((s) => s.id === range.slotId)
                : null;
              const impact = countAffectedClassesInRange(range, timetable);

              return (
                <div
                  key={range.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className="mt-1.5 w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: subj?.color || '#4F46E5' }}
                    />
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {range.subjectCode === 'ALL'
                            ? 'All Classes'
                            : `${range.subjectCode} · ${subj?.name || range.subjectCode}`}
                        </span>
                        {specificSlot && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                              {WEEKDAY_SHORT[specificSlot.dayOfWeek]}{' '}
                              {formatSlotTimeRange(specificSlot.startSlot, specificSlot.endSlot)}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span
                          className={`text-xs font-medium ${
                            isActiveNow
                              ? 'text-indigo-700 dark:text-indigo-400'
                              : isEnded
                              ? 'text-slate-400 dark:text-slate-500'
                              : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {isActiveNow ? 'Active Today' : isEnded ? 'Completed' : 'Upcoming'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                        <span className="font-mono tabular-nums">
                          {formatReadableDate(range.startDate)}
                          {range.endDate !== range.startDate
                            ? ` – ${formatReadableDate(range.endDate)}`
                            : ' (1 day)'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {impact.totalSlots}{' '}
                          {impact.totalSlots === 1 ? 'class affected' : 'classes affected'}
                        </span>
                        {range.reason && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span>{range.reason}</span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                          ·
                        </span>
                        <span
                          className={
                            range.autoCreateRevisionTask
                              ? 'text-indigo-700 dark:text-indigo-400 font-medium'
                              : ''
                          }
                        >
                          {range.autoCreateRevisionTask
                            ? 'Auto-revise task: On'
                            : 'Attendance only'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pl-5.5 sm:pl-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCancelRange(range);
                        setCancelRangeModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-indigo-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteCancellationRange(range.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      title="Remove cancelled class range"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Temporary Timetable Overrides Panel (shown when any temporary changes exist) */}
      {sortedOverrides.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Temporary Schedule Changes
              </h2>
              <span className="text-xs font-mono tabular-nums text-amber-700 dark:text-amber-400 font-medium">
                {sortedOverrides.length}
              </span>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Automatically applied on Today during these dates, then reverts to permanent schedule
            </span>
          </div>

          <div className="bg-white dark:bg-[#141923] border border-amber-200 dark:border-amber-500/30 rounded-2xl divide-y divide-amber-100 dark:divide-slate-800/80 overflow-hidden">
            {sortedOverrides.map((ov) => {
              const isActiveNow = ov.startDate <= todayKey && todayKey <= ov.endDate;
              const isEnded = ov.endDate < todayKey;
              const isPreviewing = previewOverrideId === ov.id;
              const cancelledCount = ov.cancelledBaseSlotIds?.length || 0;

              return (
                <div
                  key={ov.id}
                  className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isPreviewing ? 'bg-amber-50/50 dark:bg-amber-950/20' : ''
                  }`}
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {ov.title}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          isActiveNow
                            ? 'text-teal-700 dark:text-teal-400'
                            : isEnded
                            ? 'text-slate-400 dark:text-slate-500'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {isActiveNow ? 'Active Today' : isEnded ? 'Completed' : 'Upcoming'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap font-mono tabular-nums">
                      <span>
                        {formatReadableDate(ov.startDate)}
                        {ov.endDate !== ov.startDate
                          ? ` – ${formatReadableDate(ov.endDate)}`
                          : ' (1 day)'}
                      </span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                        ·
                      </span>
                      <span className="font-sans">
                        {ov.overrideKind === 'day_schedule'
                          ? ov.sourceDayOfWeek === -1
                            ? 'Holiday · No classes'
                            : `Follows ${
                                DAY_NAMES_FULL[ov.sourceDayOfWeek ?? 1] || 'weekday'
                              }'s timetable · ${ov.slots.length} ${
                                ov.slots.length === 1 ? 'class' : 'classes'
                              }`
                          : ov.overrideKind === 'swap_slots'
                          ? 'Swapped 2 time slots'
                          : ov.overrideKind === 'move_slot'
                          ? 'Moved class to another time slot'
                          : ov.mode === 'replace_days'
                          ? `Replaces ${ov.slots.length} ${ov.slots.length === 1 ? 'slot' : 'slots'}`
                          : `${ov.slots.length} ${ov.slots.length === 1 ? 'slot swap' : 'slot swaps'}${
                              cancelledCount > 0 ? `, ${cancelledCount} cancelled` : ''
                            }`}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewOverrideId(isPreviewing ? null : ov.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        isPreviewing
                          ? 'bg-amber-600 border-amber-600 text-white'
                          : 'bg-white dark:bg-[#0D1117] border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-amber-300'
                      }`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isPreviewing ? 'Previewing' : 'Preview on Grid'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteOverride(ov.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      title="Remove temporary change and revert to permanent schedule"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Weekly Timetable Grid */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <CalendarDays className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {previewOverride
                ? `Previewing: ${previewOverride.title}`
                : 'Weekly Class Schedule (Permanent)'}
            </h2>
            {previewOverride && (
              <button
                type="button"
                onClick={() => setPreviewOverrideId(null)}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
              >
                Back to Permanent Grid
              </button>
            )}
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {previewOverride
              ? 'Highlighted cells show temporary changes for those dates'
              : 'Click any class cell to edit permanently, or an empty slot to add a class'}
          </span>
        </div>

        <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[880px] text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0D1117]/70">
                  <th className="py-3 px-3.5 text-xs font-semibold text-slate-600 dark:text-slate-300 w-28">
                    Day
                  </th>
                  {GRID_COLUMNS.map((col) =>
                    col.kind === 'break' ? (
                      <th
                        key={col.id}
                        className="py-3 px-1.5 text-center text-[10px] font-medium text-slate-400 dark:text-slate-500 w-10 border-x border-slate-100 dark:border-slate-800/80"
                      >
                        <div>{col.label}</div>
                      </th>
                    ) : (
                      <th
                        key={col.slot}
                        className="py-2.5 px-2 text-center border-r border-slate-100 dark:border-slate-800/80 last:border-r-0"
                      >
                        <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          {col.label}
                        </div>
                        <div className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500 mt-0.5 whitespace-nowrap">
                          {col.time}
                        </div>
                      </th>
                    )
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {visibleGridDays.map((day) => {
                  const isToday = day.dayOfWeek === todayWeekday;
                  const { slots: daySlots, overriddenSlotIds } = getSlotsForWeekdayWithOverride(
                    day.dayOfWeek,
                    timetable,
                    previewOverride
                  );

                  // Build cells while skipping slots covered by a previous colSpan
                  const cells: React.ReactNode[] = [];
                  let skipUntilSlot = -1;

                  for (const col of GRID_COLUMNS) {
                    if (col.kind === 'break') {
                      cells.push(
                        <td
                          key={`${day.dayOfWeek}-${col.id}`}
                          className="bg-slate-50/70 dark:bg-[#0D1117]/50 border-x border-slate-100 dark:border-slate-800/80 text-center align-middle"
                        >
                          <span className="text-[10px] text-slate-300 dark:text-slate-700 select-none">
                            ·
                          </span>
                        </td>
                      );
                      continue;
                    }

                    if (col.slot <= skipUntilSlot) {
                      continue;
                    }

                    const matched = daySlots.find((s) => s.startSlot === col.slot);
                    if (matched) {
                      const span = Math.max(1, matched.endSlot - matched.startSlot + 1);
                      skipUntilSlot = matched.endSlot;
                      const subj = subjectByCode.get(matched.subjectCode);
                      const cellColor = subj?.color || '#64748B';
                      const isTempCell = overriddenSlotIds.has(matched.id);

                      cells.push(
                        <td
                          key={matched.id}
                          colSpan={span}
                          className="p-1.5 align-top border-r border-slate-100 dark:border-slate-800/80 last:border-r-0"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (!previewOverride) openEditSlotModal(matched);
                            }}
                            className={`w-full h-full min-h-[70px] rounded-xl p-2.5 text-left transition-opacity flex flex-col justify-between gap-1 ${
                              previewOverride ? 'cursor-default' : 'hover:opacity-90 cursor-pointer'
                            }`}
                            style={{
                              backgroundColor: `${cellColor}14`,
                              border: isTempCell
                                ? `1.5px dashed ${cellColor}`
                                : `1px solid ${cellColor}42`,
                            }}
                            title={
                              previewOverride
                                ? `${subj?.name || matched.label || matched.subjectCode} (${formatSlotTimeRange(
                                    matched.startSlot,
                                    matched.endSlot
                                  )})${isTempCell ? ' · Temporary change' : ''}`
                                : `Edit ${subj?.name || matched.label || matched.subjectCode} (${formatSlotTimeRange(
                                    matched.startSlot,
                                    matched.endSlot
                                  )})`
                            }
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: cellColor }}
                                />
                                <span
                                  className="text-[11px] font-mono tabular-nums font-semibold truncate"
                                  style={{ color: cellColor }}
                                >
                                  {matched.subjectCode === 'MENTORING'
                                    ? 'Mentoring'
                                    : matched.subjectCode}
                                </span>
                                {matched.isLab && (
                                  <span className="text-[10px] font-medium text-slate-600 dark:text-slate-300 shrink-0">
                                    · Lab
                                  </span>
                                )}
                              </div>
                              <div className="text-xs font-medium text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                                {subj?.shortName || matched.label || matched.subjectCode}
                              </div>
                            </div>

                            {matched.room && (
                              <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                                {matched.room}
                              </div>
                            )}
                          </button>
                        </td>
                      );
                    } else {
                      cells.push(
                        <td
                          key={`${day.dayOfWeek}-empty-${col.slot}`}
                          className="p-1.5 align-middle border-r border-slate-100 dark:border-slate-800/80 last:border-r-0"
                        >
                          <button
                            type="button"
                            onClick={() => openNewSlotModal(day.dayOfWeek, col.slot)}
                            className="w-full min-h-[70px] rounded-xl border border-transparent hover:border-dashed hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors cursor-pointer flex items-center justify-center group"
                            aria-label={`Add class on ${day.name} Slot ${col.slot}`}
                            title={`Add class on ${day.name} (${col.time})`}
                          >
                            <Plus className="w-3.5 h-3.5 text-slate-300 dark:text-slate-700 opacity-0 group-hover:opacity-100 transition-opacity" />
                          </button>
                        </td>
                      );
                    }
                  }

                  return (
                    <tr
                      key={day.dayOfWeek}
                      className={
                        isToday ? 'bg-teal-50/35 dark:bg-teal-950/15' : undefined
                      }
                    >
                      <td className="py-3 px-3.5 align-middle border-r border-slate-100 dark:border-slate-800/80">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {day.name}
                        </div>
                        {isToday && (
                          <div className="text-[11px] font-medium text-teal-700 dark:text-teal-400 mt-0.5">
                            Today
                          </div>
                        )}
                      </td>
                      {cells}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Subjects, Unique Colors & Auto-Task Sync Settings */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Subjects, Attendance &amp; Topic Progress
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {autoEnabledCount} of {timetable.subjects.length} subjects auto-generate tasks
              (Attended: learn topic · Missed: collect notes · Cancelled: revise). Click any ring to plan syllabus topics.
            </p>
          </div>

          <div className="shrink-0">
            {confirmReset ? (
              <div className="inline-flex items-center gap-1.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Restore original Sem II?</span>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateTimetable(getDefaultTimetableConfig());
                    setConfirmReset(false);
                  }}
                  className="px-2.5 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded-md font-medium cursor-pointer"
                >
                  Restore
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset default timetable</span>
              </button>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800/80 overflow-hidden">
          {timetable.subjects.map((subj) => {
            const weekdays = getSubjectWeekdays(subj.code, timetable.slots);
            const weekdayText =
              weekdays.length > 0
                ? weekdays.map((d) => WEEKDAY_SHORT[d]).join(', ')
                : 'No slots assigned';
            const isPickingColor = colorPickerSubjectCode === subj.code;
            const isTopicsExpanded = expandedTopicsSubjectCode === subj.code;
            const isSimulating = simulatingSubjectCode === subj.code;
            const stats = subjectAttendanceMap.get(subj.code);
            const pctValue = stats?.percentage ?? 0;
            const subjTask = subjectTaskMap.get(subj.code);
            const topicProg =
              subjectTopicProgressMap.get(subj.code) ||
              calculateSubjectTopicProgress(subj, subjTask);
            const ringRadius = 15;
            const ringCircumference = 2 * Math.PI * ringRadius;
            const ringOffset = ringCircumference * (1 - topicProg.percentage / 100);
            const syllabusList = subj.syllabusTopics || [];
            const completedClassDates = [
              ...(subjTask?.completedDates || []).filter(
                (d) => subjTask?.dateModes?.[d] !== 'revise'
              ),
            ].sort((a, b) => b.localeCompare(a));

            return (
              <div key={subj.code} className="px-5 py-4 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    {/* Clickable Subject Color Dot */}
                    <button
                      type="button"
                      onClick={() =>
                        setColorPickerSubjectCode(isPickingColor ? null : subj.code)
                      }
                      className="mt-1 w-5 h-5 rounded-full shrink-0 ring-2 ring-offset-2 ring-slate-200 dark:ring-slate-700 dark:ring-offset-[#141923] hover:scale-105 transition-transform cursor-pointer"
                      style={{ backgroundColor: subj.color }}
                      title={`Change color for ${subj.name}`}
                      aria-label={`Change color for ${subj.name}`}
                    />

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono tabular-nums font-semibold text-slate-500 dark:text-slate-400">
                            {subj.code}
                          </span>
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {subj.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap mt-0.5">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            {weekdayText}
                          </span>
                          {subj.faculty && (
                            <>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-600"
                              >
                                ·
                              </span>
                              <span>{subj.faculty}</span>
                            </>
                          )}
                          {subj.labAssist && (
                            <>
                              <span
                                aria-hidden="true"
                                className="text-slate-300 dark:text-slate-600"
                              >
                                ·
                              </span>
                              <span>Lab: {subj.labAssist}</span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Live Subject Attendance Bar & 75% Guard */}
                      {stats && (
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5">
                          {stats.conducted > 0 && stats.percentage !== null ? (
                            <>
                              <div className="w-24 h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden shrink-0">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    stats.isSafe
                                      ? 'bg-teal-600 dark:bg-teal-400'
                                      : 'bg-amber-500 dark:bg-amber-400'
                                  }`}
                                  style={{ width: `${Math.min(100, pctValue)}%` }}
                                />
                              </div>
                              <span
                                className={`text-xs font-mono tabular-nums font-semibold ${
                                  stats.isSafe
                                    ? 'text-teal-700 dark:text-teal-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {stats.percentage}% ({stats.attended}/{stats.conducted})
                              </span>
                              <span
                                className={`text-xs font-medium ${
                                  stats.isSafe
                                    ? stats.safeToMiss > 0
                                      ? 'text-teal-700 dark:text-teal-400'
                                      : 'text-slate-600 dark:text-slate-300'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {stats.isSafe
                                  ? stats.safeToMiss > 0
                                    ? `Can skip ${stats.safeToMiss} more ${stats.safeToMiss === 1 ? 'class' : 'classes'}`
                                    : '0 skips left (75% edge)'
                                  : `Attend next ${stats.neededFor75} ${stats.neededFor75 === 1 ? 'class' : 'classes'} for 75%`}
                              </span>
                              {stats.cancelled > 0 && (
                                <span className="text-xs font-mono tabular-nums text-indigo-700 dark:text-indigo-400">
                                  · {stats.cancelled} cancelled
                                </span>
                              )}
                            </>
                          ) : stats.cancelled > 0 ? (
                            <span className="text-xs text-indigo-700 dark:text-indigo-400 font-medium">
                              {stats.cancelled} cancelled (excluded from 75%)
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-500">
                              No attendance logged yet
                            </span>
                          )}

                          {(() => {
                            const subjSched = semesterStats.bySubject[subj.code];
                            if (!subjSched || subjSched.scheduled === 0) return null;
                            return (
                              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                · {subjSched.scheduled} scheduled
                                {subjSched.unmarked > 0 && (
                                  <>
                                    {' · '}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onOpenCalendarOnDate(
                                          semesterStats.unmarkedDates[0] || semesterStartDate
                                        )
                                      }
                                      className="text-amber-700 dark:text-amber-400 font-medium hover:underline cursor-pointer"
                                    >
                                      {subjSched.unmarked} unmarked
                                    </button>
                                  </>
                                )}
                              </span>
                            );
                          })()}

                          <div className="inline-flex items-center gap-1 text-[11px]">
                            <button
                              type="button"
                              onClick={() => onAddManualAttendance(subj.code, 'attended')}
                              className="px-2 py-0.5 rounded bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-600 hover:text-teal-800 dark:text-slate-300 dark:hover:text-teal-300 font-medium transition-colors cursor-pointer whitespace-nowrap"
                              title="Log an extra attended class for today"
                            >
                              + Present
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddManualAttendance(subj.code, 'absent')}
                              className="px-2 py-0.5 rounded bg-slate-100 hover:bg-amber-50 dark:bg-slate-800 dark:hover:bg-amber-500/15 text-slate-600 hover:text-amber-800 dark:text-slate-300 dark:hover:text-amber-300 font-medium transition-colors cursor-pointer whitespace-nowrap"
                              title="Log a missed class (updates attendance & creates Collect notes & catch up task)"
                            >
                              + Missed
                            </button>
                            <button
                              type="button"
                              onClick={() => onAddManualAttendance(subj.code, 'cancelled')}
                              className="px-2 py-0.5 rounded bg-slate-100 hover:bg-indigo-50 dark:bg-slate-800 dark:hover:bg-indigo-500/15 text-slate-600 hover:text-indigo-700 dark:text-slate-300 dark:hover:text-indigo-300 font-medium transition-colors cursor-pointer whitespace-nowrap"
                              title="Log a cancelled class (excluded from attendance & creates Revise previous topics task)"
                            >
                              + Cancelled
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (isSimulating) {
                                  setSimulatingSubjectCode(null);
                                } else {
                                  setSimulatingSubjectCode(subj.code);
                                  setSimMissCount(1);
                                  setSimAttendCount(0);
                                }
                              }}
                              aria-expanded={isSimulating}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                isSimulating
                                  ? 'bg-teal-700 dark:bg-teal-600 text-white'
                                  : 'bg-slate-100 hover:bg-teal-50 dark:bg-slate-800 dark:hover:bg-teal-500/15 text-slate-600 hover:text-teal-800 dark:text-slate-300 dark:hover:text-teal-300'
                              }`}
                              title="Simulate missing or attending future classes without changing saved attendance"
                            >
                              <Calculator className="w-3 h-3" />
                              <span>What-If</span>
                            </button>
                            {stats.conducted + stats.cancelled > 0 && (
                              <button
                                type="button"
                                onClick={() => onUndoLastAttendance(subj.code)}
                                className="px-1.5 py-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
                                title="Undo last attendance entry for this subject"
                              >
                                Undo
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Compact Per-Subject Topic Progress Ring + Readout */}
                  <div className="pl-8 lg:pl-0 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setNewTopicDraft('');
                        setExpandedTopicsSubjectCode(isTopicsExpanded ? null : subj.code);
                      }}
                      aria-expanded={isTopicsExpanded}
                      title={`Manage planned topics for ${subj.name} (${topicProg.completedTopics} of ${topicProg.totalPlannedTopics} completed)`}
                      className={`group flex items-center gap-3 px-2.5 py-1.5 -mx-2.5 lg:mx-0 rounded-xl transition-colors cursor-pointer text-left ${
                        isTopicsExpanded
                          ? 'bg-slate-100/90 dark:bg-slate-800/70'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="relative w-10 h-10 shrink-0 flex items-center justify-center">
                        <svg
                          viewBox="0 0 38 38"
                          className="w-10 h-10 -rotate-90"
                          aria-hidden="true"
                        >
                          <circle
                            cx="19"
                            cy="19"
                            r={ringRadius}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="3.5"
                            className="text-slate-100 dark:text-slate-800"
                          />
                          <circle
                            cx="19"
                            cy="19"
                            r={ringRadius}
                            fill="none"
                            stroke={subj.color}
                            strokeWidth="3.5"
                            strokeLinecap="round"
                            strokeDasharray={ringCircumference}
                            strokeDashoffset={ringOffset}
                            className="transition-[stroke-dashoffset] duration-300 ease-out"
                          />
                        </svg>
                        <span className="absolute text-[10px] font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-100">
                          {topicProg.percentage}%
                        </span>
                      </div>

                      <div className="min-w-[116px]">
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {topicProg.completedTopics}/{topicProg.totalPlannedTopics}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">topics</span>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          <span className="truncate">
                            {topicProg.remainingTopics === 0
                              ? 'All done'
                              : `${topicProg.remainingTopics} left`}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-0.5 font-medium text-slate-600 dark:text-slate-300 group-hover:text-teal-700 dark:group-hover:text-teal-400 transition-colors whitespace-nowrap">
                            <span>{isTopicsExpanded ? 'Hide' : 'Plan'}</span>
                            {isTopicsExpanded ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </span>
                        </div>
                      </div>
                    </button>
                  </div>

                  {/* Controls: Review Target, Auto-Task Switch, Delete */}
                  <div className="flex items-center gap-2.5 pl-8 lg:pl-0 flex-wrap shrink-0">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>Target</span>
                      <select
                        aria-label={`Daily review target for ${subj.name}`}
                        value={subj.defaultTargetMinutes}
                        onChange={(e) =>
                          updateSubject(subj.code, {
                            defaultTargetMinutes: Number(e.target.value),
                          })
                        }
                        className="bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-xs font-mono tabular-nums text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
                      >
                        {TARGET_OPTIONS.map((m) => (
                          <option key={m} value={m}>
                            {formatMinutesCompact(m)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        updateSubject(subj.code, { autoCreateTasks: !subj.autoCreateTasks })
                      }
                      aria-pressed={subj.autoCreateTasks}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                        subj.autoCreateTasks
                          ? 'bg-teal-50 dark:bg-teal-500/15 border-teal-200 dark:border-teal-500/35 text-teal-800 dark:text-teal-300'
                          : 'bg-slate-50 dark:bg-[#0D1117] border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                      }`}
                    >
                      {subj.autoCreateTasks ? 'Auto-Task: On' : 'Auto-Task: Off'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteSubject(subj.code)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors cursor-pointer"
                      title={`Remove ${subj.name}`}
                      aria-label={`Remove ${subj.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Inline What-If Attendance Simulator (Preview Only) */}
                {isSimulating && stats && (() => {
                  const projAttended = stats.attended + simAttendCount;
                  const projConducted = stats.conducted + simMissCount + simAttendCount;
                  const projPct =
                    projConducted > 0 ? Math.round((projAttended / projConducted) * 100) : null;
                  const projIsSafe =
                    projConducted === 0 ? true : projAttended * 4 >= projConducted * 3;
                  const projSafeToMiss = projIsSafe
                    ? Math.max(0, Math.floor((4 * projAttended - 3 * projConducted) / 3))
                    : 0;
                  const projNeededFor75 = projIsSafe
                    ? 0
                    : Math.max(1, 3 * projConducted - 4 * projAttended);

                  return (
                    <div className="pl-8 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                      <div className="bg-slate-50/90 dark:bg-[#0D1117] border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs">
                            <Calculator className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              What-If Planner
                            </span>
                            <span className="text-slate-400 dark:text-slate-500">
                              Preview only · does not modify records
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs">
                            {(simMissCount !== 0 || simAttendCount !== 0) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSimMissCount(0);
                                  setSimAttendCount(0);
                                }}
                                className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
                              >
                                Reset
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setSimulatingSubjectCode(null)}
                              className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                              aria-label="Close What-If planner"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-4">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="text-slate-600 dark:text-slate-300 font-medium">
                                If I miss
                              </span>
                              <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#141923] overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => setSimMissCount((c) => Math.max(0, c - 1))}
                                  disabled={simMissCount === 0}
                                  className="px-2 py-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 disabled:opacity-40 cursor-pointer"
                                  aria-label="Decrease simulated missed classes"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="px-2.5 py-1 text-xs font-mono tabular-nums font-semibold text-amber-700 dark:text-amber-400 min-w-[28px] text-center">
                                  {simMissCount}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSimMissCount((c) => Math.min(30, c + 1))}
                                  className="px-2 py-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
                                  aria-label="Increase simulated missed classes"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 text-xs">
                              <span className="text-slate-600 dark:text-slate-300 font-medium">
                                If I attend
                              </span>
                              <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-[#141923] overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() => setSimAttendCount((c) => Math.max(0, c - 1))}
                                  disabled={simAttendCount === 0}
                                  className="px-2 py-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 disabled:opacity-40 cursor-pointer"
                                  aria-label="Decrease simulated attended classes"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="px-2.5 py-1 text-xs font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400 min-w-[28px] text-center">
                                  {simAttendCount}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setSimAttendCount((c) => Math.min(30, c + 1))}
                                  className="px-2 py-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
                                  aria-label="Increase simulated attended classes"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="text-slate-500 dark:text-slate-400">Projected:</span>
                            <span
                              className={`font-mono tabular-nums font-semibold ${
                                projPct === null
                                  ? 'text-slate-500 dark:text-slate-400'
                                  : projIsSafe
                                  ? 'text-teal-700 dark:text-teal-400'
                                  : 'text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {projPct !== null
                                ? `${projPct}% (${projAttended}/${projConducted})`
                                : '—'}
                            </span>
                            {projConducted > 0 && (
                              <>
                                <span
                                  aria-hidden="true"
                                  className="text-slate-300 dark:text-slate-600"
                                >
                                  ·
                                </span>
                                <span
                                  className={`font-medium ${
                                    projIsSafe
                                      ? 'text-teal-700 dark:text-teal-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {projIsSafe
                                    ? projSafeToMiss > 0
                                      ? `Safe · can still skip ${projSafeToMiss} more`
                                      : 'Safe · right on 75% (0 skips left)'
                                    : `Below 75% · need ${projNeededFor75} straight ${
                                        projNeededFor75 === 1 ? 'class' : 'classes'
                                      } to recover`}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Expandable Inline Topic Progress & Planned Syllabus Drawer */}
                {isTopicsExpanded && (
                  <div className="pl-8 pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex-1 max-w-md space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700 dark:text-slate-300">
                            Semester Topic Progress
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {topicProg.completedTopics} / {topicProg.totalPlannedTopics} completed (
                            {topicProg.percentage}%)
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${topicProg.percentage}%`,
                              backgroundColor: subj.color,
                            }}
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          Planned topics
                        </span>
                        <div className="inline-flex items-center border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-[#0D1117] overflow-hidden">
                          <button
                            type="button"
                            onClick={() =>
                              handleSetPlannedTopics(
                                subj,
                                (subj.plannedTopics ?? getDefaultPlannedTopics(subj.code)) - 1
                              )
                            }
                            aria-label={`Decrease planned topics for ${subj.name}`}
                            className="px-2 py-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            max={200}
                            aria-label={`Total planned topics for ${subj.name}`}
                            value={subj.plannedTopics ?? getDefaultPlannedTopics(subj.code)}
                            onChange={(e) =>
                              handleSetPlannedTopics(subj, Number(e.target.value))
                            }
                            className="w-12 text-center bg-transparent text-xs font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleSetPlannedTopics(
                                subj,
                                (subj.plannedTopics ?? getDefaultPlannedTopics(subj.code)) + 1
                              )
                            }
                            aria-label={`Increase planned topics for ${subj.name}`}
                            className="px-2 py-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Add Planned Syllabus Topic Input */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleAddSyllabusTopic(subj, newTopicDraft);
                      }}
                      className="flex items-center gap-2 max-w-lg"
                    >
                      <input
                        type="text"
                        value={newTopicDraft}
                        onChange={(e) => setNewTopicDraft(e.target.value)}
                        placeholder={`Add planned ${subj.shortName} topic (e.g. Unit 1 overview)...`}
                        className="flex-1 bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
                      />
                      <button
                        type="submit"
                        disabled={!newTopicDraft.trim()}
                        className="px-3 py-1.5 bg-teal-700 hover:bg-teal-600 disabled:opacity-40 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Add Topic
                      </button>
                    </form>

                    {/* Planned Syllabus Checklist + Synced Completed Class Topics */}
                    {syllabusList.length > 0 || completedClassDates.length > 0 ? (
                      <div className="space-y-1.5 pt-0.5">
                        {syllabusList.map((topic) => (
                          <div
                            key={topic.id}
                            className="group flex items-center justify-between gap-2 py-1 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleSyllabusTopic(subj, topic.id)}
                              className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                            >
                              <span
                                className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border transition-colors ${
                                  topic.completed
                                    ? 'border-transparent text-white'
                                    : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-[#0D1117]'
                                }`}
                                style={
                                  topic.completed ? { backgroundColor: subj.color } : undefined
                                }
                              >
                                {topic.completed && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </span>
                              <span
                                className={
                                  topic.completed
                                    ? 'line-through text-slate-400 dark:text-slate-500 truncate'
                                    : 'text-slate-800 dark:text-slate-200 truncate'
                                }
                              >
                                {topic.title}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteSyllabusTopic(subj, topic.id)}
                              aria-label={`Delete topic ${topic.title}`}
                              className="p-1 text-slate-300 dark:text-slate-600 hover:text-rose-600 dark:hover:text-rose-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer shrink-0"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}

                        {completedClassDates.length > 0 && (
                          <div className="pt-1 space-y-1">
                            <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                              Completed from attended classes ({completedClassDates.length})
                            </div>
                            {completedClassDates.slice(0, 5).map((dateKey) => {
                              const loggedTopic = subjTask?.classTopics?.[dateKey];
                              return (
                                <div
                                  key={dateKey}
                                  className="flex items-center gap-2.5 py-0.5 text-xs text-slate-500 dark:text-slate-400"
                                >
                                  <span
                                    className="w-4 h-4 rounded flex items-center justify-center shrink-0 text-white"
                                    style={{ backgroundColor: subj.color }}
                                  >
                                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                                  </span>
                                  <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                                    {formatReadableDate(dateKey)}
                                  </span>
                                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                    ·
                                  </span>
                                  <span className="truncate">
                                    {loggedTopic || 'Class topic & notes completed'}
                                  </span>
                                </div>
                              );
                            })}
                            {completedClassDates.length > 5 && (
                              <div className="text-[11px] text-slate-400 dark:text-slate-500 pl-6">
                                +{completedClassDates.length - 5} earlier completed class topics
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 dark:text-slate-500">
                        Completed class tasks from Today automatically count toward progress, or add
                        planned syllabus topics above.
                        {topicProg.inProgressClassTopics > 0
                          ? ` (${topicProg.inProgressClassTopics} attended ${
                              topicProg.inProgressClassTopics === 1 ? 'class topic' : 'class topics'
                            } currently open on Today.)`
                          : ''}
                      </p>
                    )}
                  </div>
                )}

                {/* Inline Subject Color Picker */}
                {isPickingColor && (
                  <div className="pl-8 pt-2 flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
                      Subject color:
                    </span>
                    {SUBJECT_COLOR_SWATCHES.map((sw) => {
                      const active = subj.color.toLowerCase() === sw.hex.toLowerCase();
                      return (
                        <button
                          key={sw.hex}
                          type="button"
                          onClick={() => {
                            updateSubject(subj.code, { color: sw.hex });
                            setColorPickerSubjectCode(null);
                          }}
                          style={{ backgroundColor: sw.hex }}
                          title={sw.name}
                          aria-label={`Set ${subj.name} color to ${sw.name}`}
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
                      title="Pick custom color"
                      className="w-6 h-6 rounded-full border border-dashed border-slate-300 dark:border-slate-600 flex items-center justify-center text-[10px] font-mono text-slate-500 dark:text-slate-400 cursor-pointer relative overflow-hidden"
                    >
                      <span>+</span>
                      <input
                        type="color"
                        value={subj.color}
                        onChange={(e) => updateSubject(subj.code, { color: e.target.value })}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                        aria-label={`Custom color for ${subj.name}`}
                      />
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Add / Edit Timetable Slot Modal */}
      {slotModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 dark:bg-black/70 backdrop-blur-[2px]"
          onClick={() => setSlotModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {editingSlotId ? 'Edit Class Slot' : 'Add Class Slot'}
              </h3>
              <button
                type="button"
                onClick={() => setSlotModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="Close slot modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveSlot} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Day
                  </label>
                  <select
                    value={slotDay}
                    onChange={(e) => setSlotDay(Number(e.target.value))}
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                  >
                    {TIMETABLE_DAYS.map((d) => (
                      <option key={d.dayOfWeek} value={d.dayOfWeek}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Start Slot
                  </label>
                  <select
                    value={slotStart}
                    onChange={(e) => {
                      const nextStart = Number(e.target.value);
                      setSlotStart(nextStart);
                      const cap = nextStart <= 3 ? 3 : nextStart <= 6 ? 6 : 10;
                      if (slotEnd < nextStart || slotEnd > cap) {
                        setSlotEnd(nextStart);
                      }
                    }}
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                  >
                    {TIMETABLE_PERIODS.map((p) => (
                      <option key={p.slot} value={p.slot}>
                        {p.label} ({p.start})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    End Slot
                  </label>
                  <select
                    value={slotEnd}
                    onChange={(e) => setSlotEnd(Number(e.target.value))}
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                  >
                    {validEndPeriods.map((p) => (
                      <option key={p.slot} value={p.slot}>
                        {p.label} ({p.end})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Subject
                </label>
                <select
                  value={slotSubjectCode}
                  onChange={(e) => setSlotSubjectCode(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                >
                  {timetable.subjects.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                  <option value="MENTORING">Mentoring / Advising</option>
                </select>
              </div>

              {slotSubjectCode === 'MENTORING' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Session Label
                  </label>
                  <input
                    type="text"
                    value={slotCustomLabel}
                    onChange={(e) => setSlotCustomLabel(e.target.value)}
                    placeholder="e.g. Mentoring"
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Room / Venue
                  </label>
                  <input
                    type="text"
                    value={slotRoom}
                    onChange={(e) => setSlotRoom(e.target.value)}
                    placeholder="e.g. ABIII - A103"
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>

                <label className="flex items-center gap-2.5 pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slotIsLab}
                    onChange={(e) => setSlotIsLab(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 accent-teal-600"
                  />
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Component Lab Session
                  </span>
                </label>
              </div>

              <div className="pt-2 flex items-center justify-between gap-2">
                {editingSlotId ? (
                  <button
                    type="button"
                    onClick={handleDeleteSlot}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove Slot</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSlotModalOpen(false)}
                    className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white text-xs font-medium rounded-lg cursor-pointer"
                  >
                    Save Slot
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Subject Modal */}
      {subjectModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/45 dark:bg-black/70 backdrop-blur-[2px]"
          onClick={() => setSubjectModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Add Semester Subject
              </h3>
              <button
                type="button"
                onClick={() => setSubjectModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
                aria-label="Close subject modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSubject} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Course Code
                  </label>
                  <input
                    type="text"
                    required
                    value={newSubCode}
                    onChange={(e) => setNewSubCode(e.target.value)}
                    placeholder="26CS740"
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono uppercase text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Subject Name
                  </label>
                  <input
                    type="text"
                    required
                    value={newSubName}
                    onChange={(e) => setNewSubName(e.target.value)}
                    placeholder="e.g. Cloud Computing"
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Short Grid Label
                  </label>
                  <input
                    type="text"
                    value={newSubShortName}
                    onChange={(e) => setNewSubShortName(e.target.value)}
                    placeholder="e.g. Cloud Comp"
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Faculty (optional)
                  </label>
                  <input
                    type="text"
                    value={newSubFaculty}
                    onChange={(e) => setNewSubFaculty(e.target.value)}
                    placeholder="Dr. ..."
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Unique Subject Color
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  {SUBJECT_COLOR_SWATCHES.map((sw) => {
                    const active = newSubColor.toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        onClick={() => setNewSubColor(sw.hex)}
                        style={{ backgroundColor: sw.hex }}
                        className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer ${
                          active
                            ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-[#141923]'
                            : ''
                        }`}
                        title={sw.name}
                      >
                        {active && <Check className="w-3 h-3 text-white stroke-[2.75]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Planned Semester Topics
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={newSubPlannedTopics}
                    onChange={(e) => setNewSubPlannedTopics(Number(e.target.value))}
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Daily Review Target
                  </label>
                  <select
                    value={newSubTarget}
                    onChange={(e) => setNewSubTarget(Number(e.target.value))}
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  >
                    {TARGET_OPTIONS.map((m) => (
                      <option key={m} value={m}>
                        {formatMinutesCompact(m)}/day
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={newSubAuto}
                  onChange={(e) => setNewSubAuto(e.target.checked)}
                  className="rounded border-slate-300 accent-teal-600"
                />
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Auto-create daily review tasks when attended
                </span>
              </label>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSubjectModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white text-xs font-medium rounded-lg cursor-pointer"
                >
                  Add Subject
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upload Timetable (Image / PDF / Excel / CSV / Text) Modal */}
      <TimetableUploadModal
        open={uploadModalOpen}
        timetable={timetable}
        onClose={() => setUploadModalOpen(false)}
        onApply={(nextConfig, toastInfo) => onUpdateTimetable(nextConfig, toastInfo)}
      />

      {/* Quick Temporary Schedule Change Modal */}
      <TemporaryOverrideModal
        open={tempModalOpen}
        timetable={timetable}
        onClose={() => setTempModalOpen(false)}
        onSaveOverride={handleSaveTemporaryOverride}
      />

      {/* Cancel Class Date Range Modal */}
      <CancellationRangeModal
        open={cancelRangeModalOpen}
        timetable={timetable}
        initialRange={editingCancelRange}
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
