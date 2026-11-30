import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import {
  ParsedTimetableResponse,
  TimetableConfig,
  TimetableSlot,
  TimetableSubject,
} from '../types/study';
import {
  applyParsedTimetableUpdate,
  computeTimetableDiff,
  formatSlotTimeRange,
} from '../utils/timetable';
import { addDaysToDateKey, formatReadableDate, getDateKey } from '../utils/storage';

interface TimetableUploadModalProps {
  open: boolean;
  timetable: TimetableConfig;
  onClose: () => void;
  onApply: (
    nextConfig: TimetableConfig,
    toastInfo: { title: string; body?: string }
  ) => void;
}

const WEEKDAY_NAMES: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      resolve(res);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read text file.'));
    reader.readAsText(file);
  });
}

function tryParseDirectTimetableJson(text: string): ParsedTimetableResponse | null {
  try {
    const raw = JSON.parse(text);
    const candidate = raw?.timetable?.slots ? raw.timetable : raw;
    if (!Array.isArray(candidate?.slots)) return null;

    const subjects = Array.isArray(candidate.subjects)
      ? candidate.subjects
          .filter((s: unknown) => s && typeof s === 'object' && 'code' in s && 'name' in s)
          .map((s: Record<string, unknown>) => ({
            code: String(s.code).trim().toUpperCase(),
            name: String(s.name).trim(),
            shortName: s.shortName ? String(s.shortName).trim() : undefined,
            faculty: s.faculty ? String(s.faculty).trim() : undefined,
          }))
      : [];

    const slots = candidate.slots
      .filter((sl: unknown) => sl && typeof sl === 'object' && 'dayOfWeek' in sl && 'startSlot' in sl && 'subjectCode' in sl)
      .map((sl: Record<string, unknown>) => ({
        dayOfWeek: Number(sl.dayOfWeek),
        startSlot: Number(sl.startSlot),
        endSlot: Number(sl.endSlot ?? sl.startSlot),
        subjectCode: String(sl.subjectCode).trim().toUpperCase(),
        label: sl.label ? String(sl.label).trim() : undefined,
        room: sl.room ? String(sl.room).trim() : undefined,
        isLab: Boolean(sl.isLab),
      }));

    if (slots.length === 0) return null;

    return {
      summary: `Loaded ${slots.length} timetable slots directly from JSON file.`,
      detectedScope: 'permanent',
      isPartialUpdate: false,
      affectedWeekdays: Array.from(
        new Set<number>(slots.map((s: { dayOfWeek: number }) => s.dayOfWeek))
      ).sort((a, b) => a - b),
      subjects,
      slots,
      removedSlots: [],
    };
  } catch {
    return null;
  }
}

export const TimetableUploadModal: React.FC<TimetableUploadModalProps> = ({
  open,
  timetable,
  onClose,
  onApply,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const todayKey = getDateKey();

  const [inputMode, setInputMode] = useState<'file' | 'text'>('file');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [userNote, setUserNote] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<ParsedTimetableResponse | null>(null);

  // Review & Apply controls
  const [applyScope, setApplyScope] = useState<'permanent' | 'temporary'>('permanent');
  const [partialUpdate, setPartialUpdate] = useState<boolean>(false);
  const [tempStartDate, setTempStartDate] = useState<string>(todayKey);
  const [tempEndDate, setTempEndDate] = useState<string>(addDaysToDateKey(todayKey, 3));
  const [tempTitle, setTempTitle] = useState<string>('');

  // Reset modal state on close
  useEffect(() => {
    if (!open) {
      setSelectedFile(null);
      if (previewImageUrl) URL.revokeObjectURL(previewImageUrl);
      setPreviewImageUrl(null);
      setPastedText('');
      setUserNote('');
      setErrorMsg(null);
      setAnalyzing(false);
      setParsedResult(null);
      setApplyScope('permanent');
      setPartialUpdate(false);
      setTempStartDate(getDateKey());
      setTempEndDate(addDaysToDateKey(getDateKey(), 3));
      setTempTitle('');
    }
  }, [open]);

  // Support Ctrl+V pasting screenshots directly when modal is open on file mode
  useEffect(() => {
    if (!open || parsedResult) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleFilePicked(file);
            setInputMode('file');
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [open, parsedResult]);

  const handleFilePicked = (file: File) => {
    if (previewImageUrl) URL.revokeObjectURL(previewImageUrl);
    setSelectedFile(file);
    setErrorMsg(null);
    if (file.type.startsWith('image/')) {
      setPreviewImageUrl(URL.createObjectURL(file));
    } else {
      setPreviewImageUrl(null);
    }
  };

  const handleAnalyze = async () => {
    setErrorMsg(null);
    if (inputMode === 'file' && !selectedFile) {
      setErrorMsg('Please select or drop a timetable image, PDF, Excel, CSV, or text file.');
      return;
    }
    if (inputMode === 'text' && !pastedText.trim()) {
      setErrorMsg('Please paste your updated timetable or schedule change message.');
      return;
    }

    setAnalyzing(true);
    try {
      let payload: Record<string, unknown> = {
        userNote: userNote.trim() || undefined,
        todayKey,
        currentTimetable: {
          subjects: timetable.subjects.map((s) => ({
            code: s.code,
            name: s.name,
            shortName: s.shortName,
            faculty: s.faculty,
          })),
          slots: timetable.slots.map((sl) => ({
            dayOfWeek: sl.dayOfWeek,
            startSlot: sl.startSlot,
            endSlot: sl.endSlot,
            subjectCode: sl.subjectCode,
            label: sl.label,
            room: sl.room,
            isLab: sl.isLab,
          })),
        },
      };

      if (inputMode === 'file' && selectedFile) {
        const lowerName = selectedFile.name.toLowerCase();
        // Fast local path for direct Timetable JSON files
        if (lowerName.endsWith('.json') || selectedFile.type === 'application/json') {
          const text = await readFileAsText(selectedFile);
          const direct = tryParseDirectTimetableJson(text);
          if (direct) {
            populateReviewState(direct, selectedFile.name);
            setAnalyzing(false);
            return;
          }
          payload = { ...payload, fileName: selectedFile.name, mimeType: 'text/plain', textContent: text };
        } else if (
          lowerName.endsWith('.csv') ||
          lowerName.endsWith('.tsv') ||
          lowerName.endsWith('.txt') ||
          lowerName.endsWith('.md') ||
          selectedFile.type.startsWith('text/')
        ) {
          const text = await readFileAsText(selectedFile);
          payload = { ...payload, fileName: selectedFile.name, mimeType: selectedFile.type || 'text/plain', textContent: text };
        } else {
          const base64Data = await readFileAsBase64(selectedFile);
          payload = {
            ...payload,
            fileName: selectedFile.name,
            mimeType: selectedFile.type || 'application/octet-stream',
            base64Data,
          };
        }
      } else {
        payload = {
          ...payload,
          fileName: 'pasted-timetable.txt',
          mimeType: 'text/plain',
          textContent: pastedText.trim(),
        };
      }

      const response = await fetch('/api/timetable/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          typeof data?.error === 'string'
            ? data.error
            : 'Could not read timetable file. Please try again.'
        );
      }

      populateReviewState(data as ParsedTimetableResponse, selectedFile?.name);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to analyze timetable right now. Please try again.';
      setErrorMsg(msg);
    } finally {
      setAnalyzing(false);
    }
  };

  const populateReviewState = (result: ParsedTimetableResponse, fileName?: string) => {
    setParsedResult(result);
    setApplyScope(result.detectedScope === 'temporary' ? 'temporary' : 'permanent');
    setPartialUpdate(Boolean(result.isPartialUpdate));
    const start = result.suggestedStartDate || todayKey;
    const end =
      result.suggestedEndDate && result.suggestedEndDate >= start
        ? result.suggestedEndDate
        : addDaysToDateKey(start, 3);
    setTempStartDate(start);
    setTempEndDate(end);
    setTempTitle(
      fileName
        ? `Uploaded: ${fileName.replace(/\.[^.]+$/, '').slice(0, 32)}`
        : 'Temporary Timetable Update'
    );
  };

  const diffPreview = useMemo(() => {
    if (!parsedResult) return null;
    return computeTimetableDiff(timetable, parsedResult, { partialUpdate });
  }, [timetable, parsedResult, partialUpdate]);

  const subjectLookup = useMemo(() => {
    const map = new Map<string, TimetableSubject>();
    const list = diffPreview?.mergedSubjects || timetable.subjects;
    for (const s of list) {
      map.set(s.code.toUpperCase(), s);
    }
    return map;
  }, [diffPreview, timetable.subjects]);

  const formatSlotBrief = (slot?: TimetableSlot) => {
    if (!slot) return 'Empty';
    const subj = subjectLookup.get(slot.subjectCode.toUpperCase());
    const name = subj?.shortName || slot.label || slot.subjectCode;
    return `${name}${slot.isLab ? ' Lab' : ''}${slot.room ? ` (${slot.room})` : ''}`;
  };

  const handleConfirmApply = () => {
    if (!parsedResult) return;
    const { nextConfig, diff } = applyParsedTimetableUpdate(timetable, parsedResult, {
      scope: applyScope,
      partialUpdate,
      startDate: tempStartDate,
      endDate: tempEndDate >= tempStartDate ? tempEndDate : tempStartDate,
      title: tempTitle.trim() || 'Temporary Timetable Change',
    });

    const changeCount = diff.totalChanges;
    const title =
      applyScope === 'permanent'
        ? `Permanent timetable updated (${changeCount} ${changeCount === 1 ? 'change' : 'changes'})`
        : `Temporary timetable active (${formatReadableDate(tempStartDate)} – ${formatReadableDate(
            tempEndDate >= tempStartDate ? tempEndDate : tempStartDate
          )})`;

    const body =
      applyScope === 'permanent'
        ? 'Your weekly schedule and future auto-generated class tasks now use the updated timetable.'
        : 'Today’s check-in and auto-generated class tasks will use this schedule during those dates, then automatically revert.';

    onApply(nextConfig, { title, body });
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
        className="w-full max-w-2xl max-h-[90vh] bg-white dark:bg-[#141923] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {parsedResult ? 'Review Detected Timetable Changes' : 'Upload New Timetable'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {parsedResult
                ? 'Verify what changed, then apply permanently or temporarily for specific dates.'
                : 'Upload an image, screenshot, PDF, Excel (.xlsx), CSV, or paste a schedule notice.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            aria-label="Close upload modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {!parsedResult ? (
            <>
              {/* Input Mode Toggle */}
              <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setInputMode('file');
                    setErrorMsg(null);
                  }}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    inputMode === 'file'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Upload Image / File
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInputMode('text');
                    setErrorMsg(null);
                  }}
                  className={`px-3 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    inputMode === 'text'
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Paste Notice / Text
                </button>
              </div>

              {inputMode === 'file' ? (
                <div className="space-y-3">
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      const file = e.dataTransfer.files?.[0];
                      if (file) handleFilePicked(file);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-xl p-6 text-center transition-colors cursor-pointer ${
                      isDragging
                        ? 'border-teal-500 bg-teal-50/60 dark:bg-teal-950/20'
                        : 'border-slate-200 dark:border-slate-700 hover:border-teal-400 dark:hover:border-teal-600 bg-slate-50/70 dark:bg-[#0D1117]/70'
                    }`}
                  >
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*,.pdf,.xlsx,.csv,.tsv,.txt,.json"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleFilePicked(file);
                        e.target.value = '';
                      }}
                    />

                    {selectedFile ? (
                      <div className="space-y-3">
                        {previewImageUrl ? (
                          <img
                            src={previewImageUrl}
                            alt="Uploaded timetable preview"
                            className="max-h-48 mx-auto rounded-lg border border-slate-200 dark:border-slate-700 object-contain"
                          />
                        ) : (
                          <div className="w-11 h-11 mx-auto rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-400 flex items-center justify-center">
                            {selectedFile.name.toLowerCase().endsWith('.xlsx') ||
                            selectedFile.name.toLowerCase().endsWith('.csv') ? (
                              <FileSpreadsheet className="w-5 h-5" />
                            ) : (
                              <FileText className="w-5 h-5" />
                            )}
                          </div>
                        )}
                        <div>
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {selectedFile.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                            {(selectedFile.size / 1024).toFixed(1)} KB · Click to choose another file
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2 py-2">
                        <div className="w-10 h-10 mx-auto rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center text-teal-700 dark:text-teal-400">
                          <Upload className="w-4 h-4" />
                        </div>
                        <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          Drop your timetable here, click to browse, or press Ctrl+V to paste a screenshot
                        </div>
                        <div className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                          <span className="inline-flex items-center gap-1">
                            <ImageIcon className="w-3.5 h-3.5" />
                            PNG / JPG / Screenshot
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>PDF</span>
                          <span aria-hidden="true">·</span>
                          <span>Excel (.xlsx)</span>
                          <span aria-hidden="true">·</span>
                          <span>CSV / TXT / JSON</span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Timetable or Schedule Change Message
                  </label>
                  <textarea
                    rows={5}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Example: From Dec 1 to Dec 4, Monday Slot 3 is Deep Learning in ABIII-A102 instead of Distributed Systems, and Tuesday Slot 4 is cancelled."
                    className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
                  />
                </div>
              )}

              {/* Optional Context Hint */}
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Optional note (dates or hint)
                </label>
                <input
                  type="text"
                  value={userNote}
                  onChange={(e) => setUserNote(e.target.value)}
                  placeholder="e.g. Temporary for this week only, or Permanent revised Sem II timetable"
                  className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
                />
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 rounded-xl px-3.5 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </>
          ) : (
            /* Step 2: Review Detected Changes */
            <>
              {/* AI Summary */}
              <div className="space-y-1">
                <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                  Summary of Uploaded Timetable
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                  {parsedResult.summary}
                </p>
              </div>

              {/* Scope & Update Mode Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    How should this change apply?
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
                    <button
                      type="button"
                      onClick={() => setApplyScope('permanent')}
                      className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        applyScope === 'permanent'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Permanent
                    </button>
                    <button
                      type="button"
                      onClick={() => setApplyScope('temporary')}
                      className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        applyScope === 'temporary'
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Temporary (Dates)
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Update Coverage
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 rounded-lg text-xs">
                    <button
                      type="button"
                      onClick={() => setPartialUpdate(false)}
                      className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        !partialUpdate
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Full Week
                    </button>
                    <button
                      type="button"
                      onClick={() => setPartialUpdate(true)}
                      className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        partialUpdate
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      Changed Slots Only
                    </button>
                  </div>
                </div>
              </div>

              {/* Temporary Date Range Inputs */}
              {applyScope === 'temporary' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      From Date
                    </label>
                    <input
                      type="date"
                      value={tempStartDate}
                      onChange={(e) => {
                        setTempStartDate(e.target.value);
                        if (tempEndDate < e.target.value) setTempEndDate(e.target.value);
                      }}
                      className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      To Date
                    </label>
                    <input
                      type="date"
                      min={tempStartDate}
                      value={tempEndDate}
                      onChange={(e) => setTempEndDate(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Label
                    </label>
                    <input
                      type="text"
                      value={tempTitle}
                      onChange={(e) => setTempTitle(e.target.value)}
                      placeholder="e.g. Revised Week"
                      className="w-full bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Detected Diff List */}
              {diffPreview && (
                <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Detected Changes ({diffPreview.totalChanges})
                    </span>
                    <div className="flex items-center gap-2 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      <span>{diffPreview.changed.length} changed</span>
                      <span aria-hidden="true">·</span>
                      <span>{diffPreview.added.length} added</span>
                      <span aria-hidden="true">·</span>
                      <span>{diffPreview.removed.length} removed</span>
                    </div>
                  </div>

                  {diffPreview.newSubjects.length > 0 && (
                    <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                      <span className="font-medium text-teal-700 dark:text-teal-400">
                        New subjects detected:{' '}
                      </span>
                      {diffPreview.newSubjects.map((ns, idx) => (
                        <React.Fragment key={ns.code}>
                          {idx > 0 && <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>}
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full inline-block"
                              style={{ backgroundColor: ns.color }}
                            />
                            <span className="font-mono font-semibold">{ns.code}</span>
                            <span>{ns.name}</span>
                          </span>
                        </React.Fragment>
                      ))}
                    </div>
                  )}

                  {diffPreview.totalChanges === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                      No differences found — the uploaded timetable matches your current weekly schedule.
                    </p>
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800/80 max-h-60 overflow-y-auto">
                      {[...diffPreview.changed, ...diffPreview.added, ...diffPreview.removed].map(
                        (item, idx) => {
                          const afterSubj = item.after
                            ? subjectLookup.get(item.after.subjectCode.toUpperCase())
                            : undefined;
                          const beforeSubj = item.before
                            ? subjectLookup.get(item.before.subjectCode.toUpperCase())
                            : undefined;

                          return (
                            <div
                              key={`${item.kind}-${item.dayOfWeek}-${item.startSlot}-${idx}`}
                              className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-2 font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                                <span
                                  className={`font-sans font-semibold ${
                                    item.kind === 'changed'
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : item.kind === 'added'
                                      ? 'text-teal-700 dark:text-teal-400'
                                      : 'text-rose-700 dark:text-rose-400'
                                  }`}
                                >
                                  {item.kind === 'changed'
                                    ? 'Changed'
                                    : item.kind === 'added'
                                    ? 'Added'
                                    : 'Removed'}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-slate-700 dark:text-slate-300">
                                  {WEEKDAY_NAMES[item.dayOfWeek] || `Day ${item.dayOfWeek}`}
                                </span>
                                <span>{formatSlotTimeRange(item.startSlot, item.endSlot)}</span>
                              </div>

                              <div className="flex items-center gap-2 flex-wrap min-w-0">
                                {item.before && (
                                  <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400 line-through">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: beforeSubj?.color || '#64748B' }}
                                    />
                                    <span>{formatSlotBrief(item.before)}</span>
                                  </span>
                                )}
                                {item.before && item.after && (
                                  <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                                )}
                                {item.after && (
                                  <span className="inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100">
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: afterSubj?.color || '#64748B' }}
                                    />
                                    <span>{formatSlotBrief(item.after)}</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        }
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-slate-50/50 dark:bg-[#0D1117]/40">
          {parsedResult ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setParsedResult(null);
                  setErrorMsg(null);
                }}
                className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                Upload Different File
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmApply}
                  disabled={diffPreview?.totalChanges === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-600 disabled:opacity-45 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {applyScope === 'permanent'
                      ? 'Apply Permanent Change'
                      : 'Apply Temporary Schedule'}
                  </span>
                </button>
              </div>
            </>
          ) : (
            <>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Past attendance &amp; study logs are always preserved.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={analyzing}
                  className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={analyzing || (inputMode === 'file' ? !selectedFile : !pastedText.trim())}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 hover:bg-teal-600 disabled:opacity-45 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  {analyzing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Detecting Changes...</span>
                    </>
                  ) : (
                    <span>Detect Changes</span>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
