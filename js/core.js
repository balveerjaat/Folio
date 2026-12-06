/* Folio · core.js
   Pure logic: no screen, no storage. Every rule about books, pages, dates, learnings
   and stats lives here so it can be tested automatically (see the tests folder). */

export const APP_VERSION = '1.1.0';
export const SCHEMA_VERSION = 1;
export const MAX_PAGES = 20000;
export const MAX_TARGET = 2000;
export const DEFAULT_REMINDER_TIME = '21:00';
export const SPINE_COLORS = ['#8c2f2b', '#1f3a5f', '#2e5e3e', '#5a3a72', '#a06a1c', '#215a58', '#6e2b4f', '#4a4038'];

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

const DAY_MS = 86400000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const pad = (n) => String(n).padStart(2, '0');

export const hasLog = (book, date) => Object.prototype.hasOwnProperty.call(book.logs, date);

/* ------------------------------------------------------------------ */
/* Dates — always local calendar days ("YYYY-MM-DD"), never UTC drift  */
/* ------------------------------------------------------------------ */
export function toDateStr(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function isValidDateStr(s) {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1970 || y > 2999 || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function dayIndex(s) {
  if (!isValidDateStr(s)) throw new ValidationError(`Invalid date: ${s}`);
  const [y, mo, d] = s.split('-').map(Number);
  return Math.round(Date.UTC(y, mo - 1, d) / DAY_MS);
}

export function fromDayIndex(i) {
  const d = new Date(i * DAY_MS);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export const addDays = (s, n) => fromDayIndex(dayIndex(s) + n);
export const daysBetween = (a, b) => dayIndex(b) - dayIndex(a);
export const weekday = (s) => new Date(dayIndex(s) * DAY_MS).getUTCDay(); // 0 = Sunday

const DATE_STYLES = {
  short: { day: 'numeric', month: 'short' },
  medium: { day: 'numeric', month: 'short', year: 'numeric' },
  long: { weekday: 'long', day: 'numeric', month: 'long' },
  weekday: { weekday: 'short', day: 'numeric', month: 'short' },
  month: { month: 'short' },
};

export function formatDate(s, style = 'medium') {
  try {
    const opts = DATE_STYLES[style] || DATE_STYLES.medium;
    return new Date(dayIndex(s) * DAY_MS).toLocaleDateString(undefined, { ...opts, timeZone: 'UTC' });
  } catch {
    return String(s);
  }
}

export function parseTime(t) {
  const m = TIME_RE.exec(typeof t === 'string' ? t : '');
  return m ? [Number(m[1]), Number(m[2])] : [21, 0];
}

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */
export function plural(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function toInt(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : null;
  if (typeof v === 'string' && /^\s*\d{1,7}\s*$/.test(v)) return Number(v.trim());
  return null;
}

export function cleanText(v, max = 200) {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** For learnings: keeps paragraphs and line breaks, removes invisible control characters. No length limit. */
export function cleanMultiline(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

/* ------------------------------------------------------------------ */
/* Reading a book's log                                                */
/* A log maps a day to the page you stopped at that day.               */
/* startPage = last page already read before you began tracking.       */
/* ------------------------------------------------------------------ */
export function sortedLogDates(book) {
  return Object.keys(book.logs).sort();
}

export function currentPage(book) {
  const dates = sortedLogDates(book);
  return dates.length ? book.logs[dates[dates.length - 1]] : book.startPage;
}

/** Page reached at the end of the last logged day BEFORE `date`. */
export function pageBefore(book, date) {
  let p = book.startPage;
  for (const d of sortedLogDates(book)) {
    if (d < date) p = book.logs[d];
    else break;
  }
  return p;
}

function nextLimit(book, date) {
  for (const d of sortedLogDates(book)) {
    if (d > date) return { page: book.logs[d], date: d };
  }
  return { page: book.totalPages, date: null };
}

/** Highest page allowed for `date` (a later logged day, or the end of the book). */
export const pageLimitAfter = (book, date) => nextLimit(book, date).page;

export function pagesReadOn(book, date) {
  return hasLog(book, date) ? book.logs[date] - pageBefore(book, date) : 0;
}

export function pctOf(page, total) {
  if (!(total > 0)) return 0;
  if (page >= total) return 100;
  return Math.max(0, Math.min(99, Math.floor((page / total) * 100)));
}

export const displayPct = (book) => pctOf(currentPage(book), book.totalPages);

export function recomputeStatus(book) {
  if (currentPage(book) >= book.totalPages) {
    const first = sortedLogDates(book).find((d) => book.logs[d] >= book.totalPages) || null;
    return { ...book, status: 'finished', finishedDate: first };
  }
  return { ...book, status: book.status === 'finished' ? 'reading' : book.status, finishedDate: null };
}

/* ------------------------------------------------------------------ */
/* Creating and changing books                                         */
/* ------------------------------------------------------------------ */
export function validateBookInput(input = {}, today) {
  const title = cleanText(input.title, 200);
  if (!title) throw new ValidationError('Please enter the book’s title.');
  const author = cleanText(input.author, 120);

  const totalPages = toInt(input.totalPages);
  if (totalPages === null || totalPages < 1 || totalPages > MAX_PAGES) {
    throw new ValidationError(`Total pages must be a whole number from 1 to ${MAX_PAGES}.`);
  }

  const rawStart = input.startPage;
  const startPage = rawStart === undefined || rawStart === null || String(rawStart).trim() === '' ? 0 : toInt(rawStart);
  if (startPage === null || startPage < 0 || startPage >= totalPages) {
    throw new ValidationError(`“Pages already read” must be from 0 to ${totalPages - 1}.`);
  }

  const maxTarget = Math.min(MAX_TARGET, totalPages);
  const dailyTarget = toInt(input.dailyTarget);
  if (dailyTarget === null || dailyTarget < 1 || dailyTarget > maxTarget) {
    throw new ValidationError(`Daily goal must be from 1 to ${maxTarget} pages.`);
  }

  const startDate = input.startDate === undefined || input.startDate === null || input.startDate === '' ? today : input.startDate;
  if (!isValidDateStr(startDate)) throw new ValidationError('Please choose a valid start date.');
  if (startDate > today) throw new ValidationError('The start date can’t be in the future.');

  const color = typeof input.color === 'string' && HEX_RE.test(input.color) ? input.color.toLowerCase() : SPINE_COLORS[0];
  return { title, author, totalPages, startPage, dailyTarget, startDate, color };
}

export function createBook(input, { today, id, now = Date.now() }) {
  if (typeof id !== 'string' || !ID_RE.test(id)) throw new Error('createBook needs a valid id');
  const fields = validateBookInput(input, today);
  return { id, ...fields, status: 'reading', finishedDate: null, logs: {}, notes: [], createdAt: now, updatedAt: now };
}

export function updateBook(book, input, { today, now = Date.now() }) {
  const f = validateBookInput(input, today);
  const dates = sortedLogDates(book);
  if (dates.length) {
    const first = dates[0];
    const maxLogged = book.logs[dates[dates.length - 1]];
    if (f.startDate > first) {
      throw new ValidationError(`The start date can’t be after your first logged day (${formatDate(first)}).`);
    }
    if (f.startPage > book.logs[first]) {
      throw new ValidationError(`“Pages already read” can’t be more than page ${book.logs[first]}, which you logged on ${formatDate(first)}.`);
    }
    if (f.totalPages < maxLogged) {
      throw new ValidationError(`Total pages can’t be less than page ${maxLogged}, which you’ve already logged.`);
    }
  }
  const notes = (book.notes || []).map((n) => (n.page !== null && n.page > f.totalPages ? { ...n, page: null } : n));
  return recomputeStatus({ ...book, ...f, notes, updatedAt: now });
}

export function setPaused(book, paused, now = Date.now()) {
  if (book.status === 'finished') return book;
  return { ...book, status: paused ? 'paused' : 'reading', updatedAt: now };
}

/** Record the page you stopped at on `date`. Re-logging a day replaces it. */
export function logPage(book, date, page, { today, now = Date.now() }) {
  if (!isValidDateStr(date)) throw new ValidationError('Please choose a valid date.');
  if (date > today) throw new ValidationError('You can’t log a day that hasn’t happened yet.');
  if (date < book.startDate) {
    throw new ValidationError(`You started this book on ${formatDate(book.startDate)}. Pick that day or later.`);
  }
  const p = toInt(page);
  if (p === null) throw new ValidationError('Please choose a page number.');
  const min = pageBefore(book, date);
  const limit = nextLimit(book, date);
  if (p < min) throw new ValidationError(`You had already reached page ${min} before this day. Pick ${min} or later.`);
  if (p > limit.page) {
    throw new ValidationError(limit.date
      ? `You logged page ${limit.page} on ${formatDate(limit.date)}, so this day can’t go past it.`
      : `This book only has ${limit.page} pages.`);
  }
  const next = {
    ...book,
    logs: { ...book.logs, [date]: p },
    status: book.status === 'paused' ? 'reading' : book.status,
    updatedAt: now,
  };
  return recomputeStatus(next);
}

export function removeLog(book, date, { now = Date.now() } = {}) {
  if (!hasLog(book, date)) return book;
  const logs = { ...book.logs };
  delete logs[date];
  return recomputeStatus({ ...book, logs, updatedAt: now });
}

/* ------------------------------------------------------------------ */
/* Learnings (notes) — unlimited text, optional page number            */
/* ------------------------------------------------------------------ */
function validateNoteInput(input = {}, book) {
  const text = cleanMultiline(input.text);
  if (!text) throw new ValidationError('Write your learning first.');
  const raw = input.page;
  const blank = raw === undefined || raw === null || String(raw).trim() === '';
  const page = blank ? null : toInt(raw);
  if (!blank && (page === null || page < 1 || page > book.totalPages)) {
    throw new ValidationError(`Page must be from 1 to ${book.totalPages}, or left empty.`);
  }
  return { text, page };
}

export function addNote(book, input, { id, today, now = Date.now() }) {
  if (typeof id !== 'string' || !ID_RE.test(id)) throw new Error('addNote needs a valid id');
  const f = validateNoteInput(input, book);
  const note = { id, text: f.text, page: f.page, date: today, createdAt: now, updatedAt: now };
  return { ...book, notes: [...(book.notes || []), note], updatedAt: now };
}

export function updateNote(book, noteId, input, { now = Date.now() } = {}) {
  const notes = book.notes || [];
  if (!notes.some((n) => n.id === noteId)) throw new ValidationError('This learning no longer exists.');
  const f = validateNoteInput(input, book);
  return {
    ...book,
    notes: notes.map((n) => (n.id === noteId ? { ...n, text: f.text, page: f.page, updatedAt: now } : n)),
    updatedAt: now,
  };
}

export function removeNote(book, noteId, { now = Date.now() } = {}) {
  const notes = book.notes || [];
  if (!notes.some((n) => n.id === noteId)) return book;
  return { ...book, notes: notes.filter((n) => n.id !== noteId), updatedAt: now };
}

const byNewest = (a, b) => (b.createdAt - a.createdAt) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

export function notesNewestFirst(book) {
  return [...(book.notes || [])].sort(byNewest);
}

export function allNotes(books) {
  const out = [];
  for (const book of books) for (const note of book.notes || []) out.push({ book, note });
  return out.sort((x, y) => byNewest(x.note, y.note));
}

export function searchWords(query) {
  return typeof query === 'string' ? query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 10) : [];
}

/** Every word must appear in the learning, the book title or the author (any order, any case). */
export function searchNotes(books, query) {
  const words = searchWords(query);
  const all = allNotes(books);
  if (!words.length) return all;
  return all.filter(({ book, note }) => {
    const hay = `${note.text}\n${book.title}\n${book.author}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/* ------------------------------------------------------------------ */
/* Plans, pace and projections                                         */
/* ------------------------------------------------------------------ */
/** Page you'd reach by the end of `date` if you hit the daily goal every day. */
export function expectedPage(book, date) {
  if (date < book.startDate) return book.startPage;
  const n = daysBetween(book.startDate, date) + 1;
  return Math.min(book.totalPages, book.startPage + book.dailyTarget * n);
}

export function planSummary(f) {
  const days = Math.max(1, Math.ceil((f.totalPages - f.startPage) / f.dailyTarget));
  return { days, finishDate: addDays(f.startDate, days - 1) };
}

export const plannedFinishDate = (book) => planSummary(book).finishDate;

function projectFinish(today, remaining, perDay, loggedToday) {
  if (remaining <= 0 || !(perDay > 0)) return null;
  const days = Math.ceil(remaining / perDay - 1e-9);
  if (days > 36500) return null;
  return addDays(today, days - (loggedToday ? 0 : 1));
}

export function bookInsights(book, today) {
  const cur = currentPage(book);
  const total = book.totalPages;
  const remaining = Math.max(0, total - cur);
  const finished = book.status === 'finished';
  const loggedToday = hasLog(book, today);
  const readToday = pagesReadOn(book, today);
  const startOfToday = pageBefore(book, today);
  const goalPage = Math.min(total, startOfToday + book.dailyTarget);
  const goalLeft = Math.max(0, goalPage - cur);
  const expected = expectedPage(book, loggedToday ? today : addDays(today, -1));
  const endDate = finished && book.finishedDate ? book.finishedDate : today;
  const daysElapsed = finished
    ? Math.max(1, daysBetween(book.startDate, endDate) + 1)
    : Math.max(0, daysBetween(book.startDate, today) + (loggedToday ? 1 : 0));
  const avgPerDay = daysElapsed > 0 ? (cur - book.startPage) / daysElapsed : 0;
  return {
    cur, total, remaining,
    pct: pctOf(cur, total),
    loggedToday, readToday,
    goalPage, goalLeft, goalMet: cur >= goalPage,
    expected, planDiff: cur - expected,
    daysElapsed,
    dayNumber: Math.max(1, daysBetween(book.startDate, endDate) + 1),
    avgPerDay,
    finishAtTarget: finished ? null : projectFinish(today, remaining, book.dailyTarget, loggedToday),
    finishAtPace: finished ? null : projectFinish(today, remaining, avgPerDay, loggedToday),
  };
}

/* ------------------------------------------------------------------ */
/* Stats across all books                                              */
/* ------------------------------------------------------------------ */
export function dailyTotals(books) {
  const totals = {};
  for (const b of books) {
    let prev = b.startPage;
    for (const d of sortedLogDates(b)) {
      totals[d] = (totals[d] || 0) + (b.logs[d] - prev);
      prev = b.logs[d];
    }
  }
  return totals;
}

export function computeStreaks(totals, today) {
  const readToday = (totals[today] || 0) > 0;
  let current = 0;
  let d = readToday ? today : addDays(today, -1);
  while ((totals[d] || 0) > 0) {
    current += 1;
    d = addDays(d, -1);
  }
  const days = Object.keys(totals).filter((k) => totals[k] > 0 && isValidDateStr(k)).sort();
  let longest = 0;
  let run = 0;
  let prevIdx = null;
  for (const k of days) {
    const i = dayIndex(k);
    run = prevIdx !== null && i === prevIdx + 1 ? run + 1 : 1;
    prevIdx = i;
    if (run > longest) longest = run;
  }
  return { current, longest: Math.max(longest, current), readToday };
}

export function lastNDays(totals, today, n) {
  const out = [];
  for (let k = n - 1; k >= 0; k -= 1) {
    const date = addDays(today, -k);
    out.push({ date, pages: totals[date] || 0 });
  }
  return out;
}

export function overallStats(books, today) {
  const totals = dailyTotals(books);
  let totalPages = 0;
  let best = null;
  for (const [date, pages] of Object.entries(totals)) {
    totalPages += pages;
    if (pages > 0 && (!best || pages > best.pages)) best = { date, pages };
  }
  const finished = books.filter((b) => b.status === 'finished');
  const reading = books.filter((b) => b.status === 'reading');
  const year = today.slice(0, 4);
  const last30 = lastNDays(totals, today, 30);
  const sum30 = last30.reduce((a, x) => a + x.pages, 0);
  return {
    totals, totalPages, best,
    startedCount: books.length,
    readingCount: reading.length,
    finishedCount: finished.length,
    finishedThisYear: finished.filter((b) => (b.finishedDate || '').startsWith(year)).length,
    completionRate: books.length ? Math.round((finished.length / books.length) * 100) : 0,
    sum30,
    avg30: sum30 / 30,
    activeDays30: last30.filter((x) => x.pages > 0).length,
    dailyTargetSum: reading.reduce((a, b) => a + b.dailyTarget, 0),
    streaks: computeStreaks(totals, today),
  };
}

/** Columns of 7 days (Sunday → Saturday), oldest week first, ending with this week. */
export function heatmapWeeks(totals, today, weeks = 20) {
  const tIdx = dayIndex(today);
  const start = tIdx - weekday(today) - 7 * (weeks - 1);
  const cols = [];
  for (let w = 0; w < weeks; w += 1) {
    const col = [];
    for (let d = 0; d < 7; d += 1) {
      const i = start + w * 7 + d;
      const date = fromDayIndex(i);
      col.push({ date, pages: totals[date] || 0, future: i > tIdx });
    }
    cols.push(col);
  }
  return cols;
}

/* ------------------------------------------------------------------ */
/* Saved state — repairs anything damaged or hand-edited               */
/* ------------------------------------------------------------------ */
export function defaultSettings() {
  return { theme: 'candle', reminderEnabled: false, reminderTime: DEFAULT_REMINDER_TIME, lastBackup: null };
}

export function defaultState() {
  return { version: SCHEMA_VERSION, books: [], settings: defaultSettings() };
}

function sanitizeNotes(raw, totalPages, today) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const n of raw) {
    if (!n || typeof n !== 'object') continue;
    const id = typeof n.id === 'string' && ID_RE.test(n.id) ? n.id : null;
    const text = cleanMultiline(n.text);
    if (!id || !text || seen.has(id)) continue;
    seen.add(id);
    const createdAt = Number.isFinite(n.createdAt) ? n.createdAt : 0;
    out.push({
      id,
      text,
      page: Number.isInteger(n.page) && n.page >= 1 && n.page <= totalPages ? n.page : null,
      date: isValidDateStr(n.date) ? n.date : today,
      createdAt,
      updatedAt: Number.isFinite(n.updatedAt) ? n.updatedAt : createdAt,
    });
  }
  return out;
}

function sanitizeBook(b, today) {
  if (!b || typeof b !== 'object') return null;
  const id = typeof b.id === 'string' && ID_RE.test(b.id) ? b.id : null;
  const title = cleanText(b.title, 200);
  const totalPages = Number.isInteger(b.totalPages) && b.totalPages >= 1 && b.totalPages <= MAX_PAGES ? b.totalPages : null;
  if (!id || !title || !totalPages) return null;

  const startPage = Number.isInteger(b.startPage) && b.startPage >= 0 && b.startPage < totalPages ? b.startPage : 0;
  const dailyTarget = Number.isInteger(b.dailyTarget) && b.dailyTarget >= 1
    ? Math.min(b.dailyTarget, MAX_TARGET, totalPages)
    : Math.min(10, totalPages);

  const rawLogs = b.logs && typeof b.logs === 'object' && !Array.isArray(b.logs) ? b.logs : {};
  const logs = {};
  let last = startPage;
  for (const d of Object.keys(rawLogs).filter(isValidDateStr).sort()) {
    const v = rawLogs[d];
    if (Number.isInteger(v) && v >= last && v <= totalPages) {
      logs[d] = v;
      last = v;
    }
  }
  const firstLog = Object.keys(logs).sort()[0];
  let startDate = isValidDateStr(b.startDate) ? b.startDate : (firstLog || today);
  if (firstLog && firstLog < startDate) startDate = firstLog; // never lose a logged day

  const createdAt = Number.isFinite(b.createdAt) ? b.createdAt : Date.now();
  return recomputeStatus({
    id,
    title,
    author: cleanText(b.author, 120),
    totalPages,
    startPage,
    dailyTarget,
    startDate,
    status: b.status === 'paused' ? 'paused' : 'reading',
    finishedDate: null,
    color: typeof b.color === 'string' && HEX_RE.test(b.color) ? b.color : SPINE_COLORS[0],
    logs,
    notes: sanitizeNotes(b.notes, totalPages, today),
    createdAt,
    updatedAt: Number.isFinite(b.updatedAt) ? b.updatedAt : createdAt,
  });
}

export function sanitizeState(raw, today = toDateStr()) {
  const out = defaultState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  if (s.theme === 'day') out.settings.theme = 'day';
  out.settings.reminderEnabled = s.reminderEnabled === true;
  if (typeof s.reminderTime === 'string' && TIME_RE.test(s.reminderTime)) out.settings.reminderTime = s.reminderTime;
  if (isValidDateStr(s.lastBackup)) out.settings.lastBackup = s.lastBackup;
  const seen = new Set();
  for (const b of Array.isArray(raw.books) ? raw.books : []) {
    const clean = sanitizeBook(b, today);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      out.books.push(clean);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Reminders                                                           */
/* ------------------------------------------------------------------ */
export function reminderMeta(state, today) {
  const active = state.books.filter((b) => b.status === 'reading');
  return {
    enabled: state.settings.reminderEnabled === true,
    time: parseTime(state.settings.reminderTime).map((n) => pad(n)).join(':'),
    activeCount: active.length,
    completeDate: active.length > 0 && active.every((b) => hasLog(b, today)) ? today : null,
  };
}

export function shouldRemind({ enabled, time, now, completeDate, activeCount, lastNotified }) {
  if (!enabled || !(activeCount > 0)) return false;
  const today = toDateStr(now);
  if (completeDate === today || lastNotified === today) return false;
  const [hh, mm] = parseTime(time);
  return now.getHours() * 60 + now.getMinutes() >= hh * 60 + mm;
}

function icsEscape(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function foldIcsLine(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts = [];
  let cur = '';
  let bytes = 0;
  let limit = 75;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > limit) {
      parts.push(cur);
      cur = '';
      bytes = 0;
      limit = 74; // continuation lines start with a space
    }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

/** A calendar file with a daily repeating alarm at `time` (your phone's own time zone). */
export function buildIcs({ time = DEFAULT_REMINDER_TIME, startDate, appUrl = '', now = new Date() }) {
  const [hh, mm] = parseTime(time);
  const ds = startDate.replace(/-/g, '');
  const t = `${pad(hh)}${pad(mm)}00`;
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Folio//Reading Reminder//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:folio-daily-reading-${ds}${t}@folio.app`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${ds}T${t}`,
    'DURATION:PT15M',
    'RRULE:FREQ=DAILY',
    `SUMMARY:${icsEscape('Folio · Log today’s reading')}`,
    `DESCRIPTION:${icsEscape(`Open Folio and record the page you stopped at today.${appUrl ? ` ${appUrl}` : ''}`)}`,
    appUrl ? `URL:${appUrl}` : null,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape('Time to read')}`,
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

export function googleCalendarUrl({ time = DEFAULT_REMINDER_TIME, startDate, appUrl = '', timeZone = '' }) {
  const [hh, mm] = parseTime(time);
  const ds = startDate.replace(/-/g, '');
  const endTotal = hh * 60 + mm + 15;
  const endDate = (endTotal >= 1440 ? addDays(startDate, 1) : startDate).replace(/-/g, '');
  const em = endTotal % 1440;
  const start = `${ds}T${pad(hh)}${pad(mm)}00`;
  const end = `${endDate}T${pad(Math.floor(em / 60))}${pad(em % 60)}00`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: 'Folio · Log today’s reading',
    details: `Open Folio and record the page you stopped at today.${appUrl ? `\n${appUrl}` : ''}`,
    dates: `${start}/${end}`,
    recur: 'RRULE:FREQ=DAILY',
  });
  if (timeZone) params.set('ctz', timeZone);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
