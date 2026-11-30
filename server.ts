import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI, Type } from '@google/genai';
import ExcelJS from 'exceljs';

const PORT = Number(process.env.PORT) || 3000;
const MAX_DECODED_BYTES = 12 * 1024 * 1024; // 12 MB
const MAX_TEXT_LENGTH = 200_000;

const ALLOWED_BINARY_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

const EXCEL_MIMES = new Set([
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
]);

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function clampString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidDateKey(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
}

function clampSlotNumber(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 2;
  if (n === 7) return 6; // Slot 7 is Lunch Break
  return Math.max(2, Math.min(10, n));
}

function clampWeekday(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(6, n));
}

function normalizeCellValue(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val).trim();
  }
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  if (typeof val === 'object') {
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text || '').join('').trim();
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text.trim();
    }
    if ('result' in val && val.result !== undefined && val.result !== null) {
      return String(val.result).trim();
    }
  }
  return '';
}

async function extractExcelText(buffer: Buffer): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const lines: string[] = [];

  workbook.eachSheet((sheet) => {
    lines.push(`=== Sheet: ${sheet.name} ===`);
    sheet.eachRow((row, rowNumber) => {
      if (lines.length > 400) return;
      const cells: string[] = [];
      row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
        if (colNumber > 20) return;
        const text = normalizeCellValue(cell.value).replace(/\s+/g, ' ');
        cells.push(text);
      });
      if (cells.some((c) => c.length > 0)) {
        lines.push(`Row ${rowNumber}: ${cells.join(' | ')}`);
      }
    });
  });

  return lines.join('\n').slice(0, MAX_TEXT_LENGTH);
}

interface ParseTimetableRequestBody {
  fileName?: string;
  mimeType?: string;
  base64Data?: string;
  textContent?: string;
  userNote?: string;
  todayKey?: string;
  currentTimetable?: {
    subjects?: Array<{
      code: string;
      name: string;
      shortName?: string;
      faculty?: string;
    }>;
    slots?: Array<{
      dayOfWeek: number;
      startSlot: number;
      endSlot: number;
      subjectCode: string;
      label?: string;
      room?: string;
      isLab?: boolean;
    }>;
  };
}

function buildTimetablePrompt(body: ParseTimetableRequestBody): string {
  const todayKey = isValidDateKey(body.todayKey) ? body.todayKey : new Date().toISOString().slice(0, 10);
  const userNote = clampString(body.userNote, 500);
  const currentSubjects = Array.isArray(body.currentTimetable?.subjects)
    ? body.currentTimetable.subjects.slice(0, 30).map((s) => ({
        code: clampString(s.code, 24),
        name: clampString(s.name, 100),
        shortName: clampString(s.shortName, 40),
        faculty: clampString(s.faculty, 80),
      }))
    : [];
  const currentSlots = Array.isArray(body.currentTimetable?.slots)
    ? body.currentTimetable.slots.slice(0, 80).map((sl) => ({
        dayOfWeek: clampWeekday(sl.dayOfWeek),
        startSlot: clampSlotNumber(sl.startSlot),
        endSlot: clampSlotNumber(sl.endSlot),
        subjectCode: clampString(sl.subjectCode, 24),
        label: clampString(sl.label, 60),
        room: clampString(sl.room, 40),
        isLab: Boolean(sl.isLab),
      }))
    : [];

  return [
    'You are an expert academic timetable parser. Extract the timetable or schedule changes from the uploaded file/content and compare against the student’s current timetable.',
    `Today's date is ${todayKey}.`,
    '',
    'College Slot Time Mapping (use these exact slot numbers 2..10; note Slot 7 is Lunch Break so NEVER use slot 7, and never span a single slot across Interval Break 3->4 or Lunch Break 6->8):',
    '- Slot 2: 8:50 am - 9:40 am',
    '- Slot 3: 9:40 am - 10:30 am',
    '- (Interval Break: 10:30 am - 10:45 am)',
    '- Slot 4: 10:45 am - 11:35 am',
    '- Slot 5: 11:35 am - 12:25 pm',
    '- Slot 6: 12:25 pm - 1:15 pm',
    '- (Lunch Break: 1:15 pm - 2:05 pm)',
    '- Slot 8: 2:05 pm - 2:55 pm',
    '- Slot 9: 2:55 pm - 3:45 pm',
    '- Slot 10: 3:45 pm - 4:35 pm',
    'If a class time falls near Slot 1 (8:00-8:50 am), map it to Slot 2. If a class spans multiple consecutive slots within the same block (e.g., 10:45-12:25 = Slots 4 to 5), set startSlot=4 and endSlot=5.',
    '',
    'Day of week mapping: 1=Monday, 2=Tuesday, 3=Wednesday, 4=Thursday, 5=Friday, 6=Saturday.',
    '',
    'Current Subjects (ALWAYS reuse the exact existing subjectCode whenever a class matches an existing subject by code, short name, or course name, e.g., "CIR" -> "26CDS611", "IAM" -> "26CUL500", "Distributed Systems" -> "26CS632", "DBMS" -> "26CS636", "SE/Agile/DevOps" -> "26CS631", "Deep Learning" -> "26CS738", "IoT" -> "26CS739", "Mentoring" -> "MENTORING"):',
    JSON.stringify(currentSubjects),
    '',
    'Current Weekly Slots (for identifying what changed):',
    JSON.stringify(currentSlots),
    userNote ? `\nAdditional note from the student: "${userNote}"` : '',
    '',
    'Rules:',
    '1. If the uploaded content shows a full weekly timetable (Mon–Fri or Mon–Sat), set isPartialUpdate=false and list EVERY class slot present in the new timetable.',
    '2. If the uploaded content is only a partial notice/message/change for specific day(s) or slot(s) (e.g., "Tomorrow Slot 3 is Deep Learning" or "Only Tuesday changed"), set isPartialUpdate=true, list the affected weekdays in affectedWeekdays, list the new/changed slots in slots, and list any explicitly cancelled slots in removedSlots.',
    '3. If the uploaded content specifies a temporary duration or specific dates (e.g., "valid from Dec 1 to Dec 5", "for this week", "tomorrow only"), set detectedScope="temporary" and fill suggestedStartDate and suggestedEndDate in YYYY-MM-DD format. Otherwise set detectedScope="permanent".',
    '4. For any brand-new subject not in Current Subjects, include it in subjects with a clean uppercase course code (or concise code like "NEW101" if no code is printed), full name, shortName (<= 18 chars), and faculty if visible.',
    '5. Set isLab=true if the cell mentions "Lab", "LAB", or "Component Lab".',
    '6. Keep summary concise (1-2 sentences) describing the key differences compared to the current timetable.',
  ].join('\n');
}

const TIMETABLE_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: {
      type: Type.STRING,
      description: 'Concise 1-2 sentence summary of the extracted timetable and key changes detected.',
    },
    detectedScope: {
      type: Type.STRING,
      description: 'Either "permanent" or "temporary" based on whether the file specifies temporary dates.',
    },
    suggestedStartDate: {
      type: Type.STRING,
      description: 'Optional YYYY-MM-DD start date if temporary dates are mentioned, otherwise empty string.',
    },
    suggestedEndDate: {
      type: Type.STRING,
      description: 'Optional YYYY-MM-DD end date if temporary dates are mentioned, otherwise empty string.',
    },
    isPartialUpdate: {
      type: Type.BOOLEAN,
      description: 'True if the uploaded file only describes changes for specific slots/days rather than a complete weekly schedule.',
    },
    affectedWeekdays: {
      type: Type.ARRAY,
      items: { type: Type.INTEGER },
      description: 'Weekdays (1=Mon..6=Sat) covered by this timetable or partial update.',
    },
    subjects: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          code: { type: Type.STRING },
          name: { type: Type.STRING },
          shortName: { type: Type.STRING },
          faculty: { type: Type.STRING },
        },
        required: ['code', 'name'],
      },
      description: 'Any new or updated subjects found in the uploaded timetable.',
    },
    slots: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          dayOfWeek: { type: Type.INTEGER },
          startSlot: { type: Type.INTEGER },
          endSlot: { type: Type.INTEGER },
          subjectCode: { type: Type.STRING },
          label: { type: Type.STRING },
          room: { type: Type.STRING },
          isLab: { type: Type.BOOLEAN },
        },
        required: ['dayOfWeek', 'startSlot', 'endSlot', 'subjectCode'],
      },
      description: 'Extracted class slots.',
    },
    removedSlots: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          dayOfWeek: { type: Type.INTEGER },
          startSlot: { type: Type.INTEGER },
          endSlot: { type: Type.INTEGER },
          subjectCode: { type: Type.STRING },
        },
        required: ['dayOfWeek', 'startSlot', 'endSlot'],
      },
      description: 'Slots explicitly cancelled or removed in a partial change notice.',
    },
  },
  required: ['summary', 'detectedScope', 'isPartialUpdate', 'affectedWeekdays', 'subjects', 'slots', 'removedSlots'],
};

function sanitizeParsedResponse(raw: unknown) {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const detectedScope = obj.detectedScope === 'temporary' ? 'temporary' : 'permanent';
  const suggestedStartDate = isValidDateKey(obj.suggestedStartDate)
    ? obj.suggestedStartDate.trim()
    : undefined;
  const suggestedEndDate = isValidDateKey(obj.suggestedEndDate)
    ? obj.suggestedEndDate.trim()
    : undefined;

  const rawSubjects = Array.isArray(obj.subjects) ? obj.subjects : [];
  const subjects = rawSubjects
    .slice(0, 40)
    .map((item) => {
      const s = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const code = clampString(s.code, 24).toUpperCase();
      const name = clampString(s.name, 120);
      if (!code || !name) return null;
      return {
        code,
        name,
        shortName: clampString(s.shortName, 24) || name.slice(0, 18),
        faculty: clampString(s.faculty, 80) || undefined,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const rawSlots = Array.isArray(obj.slots) ? obj.slots : [];
  const slots = rawSlots
    .slice(0, 120)
    .map((item) => {
      const sl = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const subjectCode = clampString(sl.subjectCode, 24).toUpperCase();
      if (!subjectCode) return null;
      const startSlot = clampSlotNumber(sl.startSlot);
      const rawEnd = clampSlotNumber(sl.endSlot);
      const blockCap = startSlot <= 3 ? 3 : startSlot <= 6 ? 6 : 10;
      const endSlot = Math.min(blockCap, Math.max(startSlot, rawEnd));
      return {
        dayOfWeek: clampWeekday(sl.dayOfWeek),
        startSlot,
        endSlot,
        subjectCode,
        label: clampString(sl.label, 60) || undefined,
        room: clampString(sl.room, 40) || undefined,
        isLab: Boolean(sl.isLab),
      };
    })
    .filter((sl): sl is NonNullable<typeof sl> => sl !== null);

  const rawRemoved = Array.isArray(obj.removedSlots) ? obj.removedSlots : [];
  const removedSlots = rawRemoved
    .slice(0, 60)
    .map((item) => {
      const rm = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const startSlot = clampSlotNumber(rm.startSlot);
      const blockCap = startSlot <= 3 ? 3 : startSlot <= 6 ? 6 : 10;
      const endSlot = Math.min(blockCap, Math.max(startSlot, clampSlotNumber(rm.endSlot)));
      return {
        dayOfWeek: clampWeekday(rm.dayOfWeek),
        startSlot,
        endSlot,
        subjectCode: clampString(rm.subjectCode, 24).toUpperCase() || undefined,
      };
    });

  const rawWeekdays = Array.isArray(obj.affectedWeekdays) ? obj.affectedWeekdays : [];
  const weekdaySet = new Set<number>(rawWeekdays.map(clampWeekday));
  for (const sl of slots) weekdaySet.add(sl.dayOfWeek);
  for (const rm of removedSlots) weekdaySet.add(rm.dayOfWeek);

  return {
    summary:
      clampString(obj.summary, 400) ||
      `Extracted ${slots.length} class ${slots.length === 1 ? 'slot' : 'slots'} from the uploaded timetable.`,
    detectedScope,
    suggestedStartDate,
    suggestedEndDate,
    isPartialUpdate: Boolean(obj.isPartialUpdate),
    affectedWeekdays: Array.from(weekdaySet).sort((a, b) => a - b),
    subjects,
    slots,
    removedSlots,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '18mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/timetable/parse', async (req, res) => {
    try {
      const body = (req.body || {}) as ParseTimetableRequestBody;
      const fileName = clampString(body.fileName, 160);
      const lowerName = fileName.toLowerCase();
      const rawMime = clampString(body.mimeType, 120).toLowerCase();
      const base64Data = typeof body.base64Data === 'string' ? body.base64Data.trim() : '';
      const textContent = typeof body.textContent === 'string' ? body.textContent.trim() : '';

      if (!base64Data && !textContent) {
        res.status(400).json({ error: 'Please upload a timetable file or paste timetable text.' });
        return;
      }

      if (textContent.length > MAX_TEXT_LENGTH) {
        res.status(413).json({ error: 'Uploaded text content is too large (max 200 KB).' });
        return;
      }

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      const promptText = buildTimetablePrompt(body);

      if (base64Data) {
        const cleanedBase64 = base64Data.includes(',')
          ? base64Data.slice(base64Data.indexOf(',') + 1)
          : base64Data;
        const buffer = Buffer.from(cleanedBase64, 'base64');
        if (buffer.length === 0) {
          res.status(400).json({ error: 'Uploaded file appears to be empty.' });
          return;
        }
        if (buffer.length > MAX_DECODED_BYTES) {
          res.status(413).json({ error: 'Uploaded file exceeds the 12 MB limit.' });
          return;
        }

        const isExcel =
          EXCEL_MIMES.has(rawMime) || lowerName.endsWith('.xlsx');
        const normalizedMime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

        if (isExcel) {
          if (lowerName.endsWith('.xls') && !lowerName.endsWith('.xlsx')) {
            res.status(400).json({
              error: 'Legacy .xls files are not supported directly. Please save as .xlsx, .csv, PDF, or screenshot.',
            });
            return;
          }
          const excelText = await extractExcelText(buffer);
          if (!excelText.trim()) {
            res.status(400).json({ error: 'Could not read any rows from that Excel workbook.' });
            return;
          }
          parts.push({
            text: `${promptText}\n\nUploaded Excel File (${fileName || 'timetable.xlsx'}):\n${excelText}`,
          });
        } else if (ALLOWED_BINARY_MIMES.has(normalizedMime)) {
          parts.push({
            inlineData: {
              mimeType: normalizedMime,
              data: cleanedBase64,
            },
          });
          parts.push({ text: promptText });
        } else {
          // Treat any other small uploaded document (CSV, TSV, TXT, JSON, HTML, MD) as UTF-8 text
          const decodedText = buffer.toString('utf8').slice(0, MAX_TEXT_LENGTH);
          if (!decodedText.trim()) {
            res.status(400).json({
              error: 'Unsupported or unreadable file format. Try an image (PNG/JPG), PDF, Excel (.xlsx), CSV, or text file.',
            });
            return;
          }
          parts.push({
            text: `${promptText}\n\nUploaded File (${fileName || 'timetable.txt'}):\n${decodedText}`,
          });
        }
      } else {
        parts.push({
          text: `${promptText}\n\nUploaded Timetable Content:\n${textContent}`,
        });
      }

      const ai = createGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          responseMimeType: 'application/json',
          responseSchema: TIMETABLE_RESPONSE_SCHEMA,
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Could not extract timetable details from the uploaded file.' });
        return;
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        res.status(502).json({ error: 'Received an unexpected format while reading the timetable. Please try again.' });
        return;
      }

      const sanitized = sanitizeParsedResponse(parsedJson);
      res.json(sanitized);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to analyze timetable.';
      if (message === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'Timetable AI extraction requires a Gemini API key in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Please check your Gemini API key in Settings > Secrets.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'Rate limit reached. Please wait a moment and try uploading again.',
        });
        return;
      }
      res.status(500).json({
        error: 'Unable to read the timetable file right now. Please try a clearer screenshot, PDF, Excel, or CSV file.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(import.meta.dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Daily Study server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
