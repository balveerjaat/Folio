/* Automatic checks for every rule in core.js. GitHub runs these before each deploy. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core.js';

const TODAY = '2026-12-06';
const mk = (over = {}) => C.createBook(
  { title: 'Meditations', author: 'Marcus Aurelius', totalPages: 300, startPage: 0, dailyTarget: 20, startDate: '2026-12-01', ...over },
  { today: TODAY, id: 'book-1', now: 1000 },
);
const log = (b, d, p, today = TODAY) => C.logPage(b, d, p, { today, now: 2000 });

test('dates: validation', () => {
  assert.equal(C.isValidDateStr('2028-02-29'), true);
  assert.equal(C.isValidDateStr('2027-02-29'), false);
  assert.equal(C.isValidDateStr('2026-13-01'), false);
  assert.equal(C.isValidDateStr('2026-12-00'), false);
  assert.equal(C.isValidDateStr('2026-1-01'), false);
  assert.equal(C.isValidDateStr(20261201), false);
  assert.equal(C.isValidDateStr(''), false);
});

test('dates: arithmetic across months, years and leap days', () => {
  assert.equal(C.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(C.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(C.addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(C.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(C.daysBetween('2026-01-01', '2026-12-31'), 364);
  assert.equal(C.weekday('2026-12-06'), 0);
  assert.equal(C.weekday('2026-12-01'), 2);
  assert.equal(C.toDateStr(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.throws(() => C.dayIndex('nope'), C.ValidationError);
});

test('helpers: toInt, pctOf, escapeHtml', () => {
  assert.equal(C.toInt(' 12 '), 12);
  assert.equal(C.toInt('12.5'), null);
  assert.equal(C.toInt('-3'), null);
  assert.equal(C.toInt(7), 7);
  assert.equal(C.toInt(7.5), null);
  assert.equal(C.toInt(''), null);
  assert.equal(C.toInt(null), null);
  assert.equal(C.pctOf(299, 300), 99);
  assert.equal(C.pctOf(300, 300), 100);
  assert.equal(C.pctOf(0, 300), 0);
  assert.equal(C.pctOf(3, 1000), 0);
  assert.equal(C.escapeHtml(`<img src=x onerror="a('b')">&`), '&lt;img src=x onerror=&quot;a(&#39;b&#39;)&quot;&gt;&amp;');
  assert.equal(C.escapeHtml(null), '');
});

test('createBook: cleans input and applies defaults', () => {
  const b = C.createBook({ title: '  The   Odyssey ', totalPages: '500', dailyTarget: '25' }, { today: TODAY, id: 'x1', now: 5 });
  assert.equal(b.title, 'The Odyssey');
  assert.equal(b.author, '');
  assert.equal(b.totalPages, 500);
  assert.equal(b.startPage, 0);
  assert.equal(b.dailyTarget, 25);
  assert.equal(b.startDate, TODAY);
  assert.equal(b.status, 'reading');
  assert.equal(b.finishedDate, null);
  assert.deepEqual(b.logs, {});
  assert.equal(b.color, C.SPINE_COLORS[0]);
  assert.equal(C.currentPage(b), 0);
});

test('createBook: rejects bad input', () => {
  const base = { title: 'X', totalPages: 100, dailyTarget: 10 };
  const bad = [
    { ...base, title: '   ' },
    { ...base, totalPages: 0 },
    { ...base, totalPages: 20001 },
    { ...base, totalPages: '12.5' },
    { ...base, totalPages: 'abc' },
    { ...base, startPage: 100 },
    { ...base, startPage: -1 },
    { ...base, dailyTarget: 0 },
    { ...base, dailyTarget: 101 },
    { ...base, startDate: '2026-12-07' },
    { ...base, startDate: '2026-02-30' },
  ];
  for (const input of bad) {
    assert.throws(() => C.createBook(input, { today: TODAY, id: 'x' }), C.ValidationError, JSON.stringify(input));
  }
  assert.throws(() => C.createBook(base, { today: TODAY, id: 'bad id' }), Error);
});

test('logPage: records a day and replaces it when logged again', () => {
  let b = mk();
  b = log(b, '2026-12-01', 20);
  assert.equal(C.currentPage(b), 20);
  b = log(b, '2026-12-01', 25);
  assert.deepEqual(b.logs, { '2026-12-01': 25 });
  assert.equal(C.pagesReadOn(b, '2026-12-01'), 25);
  b = log(b, '2026-12-02', 45);
  assert.equal(C.pagesReadOn(b, '2026-12-02'), 20);
  assert.equal(C.pagesReadOn(b, '2026-12-03'), 0);
});

test('logPage: rejects impossible entries', () => {
  const b = log(mk(), '2026-12-01', 25);
  assert.throws(() => log(b, '2026-12-02', 24), C.ValidationError);
  assert.throws(() => log(b, '2026-12-02', 301), C.ValidationError);
  assert.throws(() => log(b, '2026-12-07', 30), C.ValidationError);
  assert.throws(() => log(b, '2026-11-30', 30), C.ValidationError);
  assert.throws(() => log(b, '2026-12-02', 'abc'), C.ValidationError);
  assert.throws(() => log(b, '2026-12-02', 30.5), C.ValidationError);
  assert.throws(() => log(b, 'yesterday', 30), C.ValidationError);
});

test('logPage: backfilling a missed day stays between its neighbours', () => {
  let b = log(log(mk(), '2026-12-01', 25), '2026-12-03', 60);
  b = log(b, '2026-12-02', 40);
  assert.equal(C.pagesReadOn(b, '2026-12-03'), 20);
  assert.throws(() => log(b, '2026-12-02', 61), C.ValidationError);
  assert.throws(() => log(b, '2026-12-02', 24), C.ValidationError);
  assert.equal(C.pageBefore(b, '2026-12-02'), 25);
  assert.equal(C.pageLimitAfter(b, '2026-12-02'), 60);
  assert.equal(C.pageLimitAfter(b, '2026-12-03'), 300);
});

test('finishing: last page marks finished; removing it un-finishes', () => {
  let b = log(mk(), '2026-12-04', 300);
  assert.equal(b.status, 'finished');
  assert.equal(b.finishedDate, '2026-12-04');
  b = log(b, '2026-12-05', 300);
  assert.equal(b.finishedDate, '2026-12-04');
  b = C.removeLog(b, '2026-12-04');
  assert.equal(b.status, 'finished');
  assert.equal(b.finishedDate, '2026-12-05');
  b = C.removeLog(b, '2026-12-05');
  assert.equal(b.status, 'reading');
  assert.equal(b.finishedDate, null);
  assert.equal(C.currentPage(b), 0);
});

test('pause: logging resumes a paused book; finished books cannot pause', () => {
  let b = C.setPaused(mk(), true);
  assert.equal(b.status, 'paused');
  b = log(b, TODAY, 10);
  assert.equal(b.status, 'reading');
  const fin = log(mk(), TODAY, 300);
  assert.equal(C.setPaused(fin, true).status, 'finished');
});

test('updateBook: protects logged history', () => {
  const b = log(log(mk(), '2026-12-02', 40), '2026-12-03', 60);
  const up = (patch) => C.updateBook(b, { ...b, ...patch }, { today: TODAY, now: 3000 });
  assert.throws(() => up({ totalPages: 59 }), C.ValidationError);
  assert.throws(() => up({ startPage: 41 }), C.ValidationError);
  assert.throws(() => up({ startDate: '2026-12-03' }), C.ValidationError);
  const shrunk = up({ totalPages: 60 });
  assert.equal(shrunk.status, 'finished');
  assert.equal(shrunk.finishedDate, '2026-12-03');
  const renamed = up({ title: 'Meditations (Hays)', dailyTarget: 30 });
  assert.equal(renamed.title, 'Meditations (Hays)');
  assert.equal(renamed.dailyTarget, 30);
  assert.deepEqual(renamed.logs, b.logs);
});

test('plans: expected page, planned finish, plan summary', () => {
  const b = mk();
  assert.equal(C.expectedPage(b, '2026-11-30'), 0);
  assert.equal(C.expectedPage(b, '2026-12-01'), 20);
  assert.equal(C.expectedPage(b, '2026-12-20'), 300);
  assert.equal(C.plannedFinishDate(b), '2026-12-15');
  const f = C.validateBookInput({ title: 'A', totalPages: 300, dailyTarget: 20, startDate: TODAY }, TODAY);
  assert.deepEqual(C.planSummary(f), { days: 15, finishDate: '2026-12-20' });
  const g = C.validateBookInput({ title: 'A', totalPages: 301, startPage: 1, dailyTarget: 7 }, TODAY);
  assert.deepEqual(C.planSummary(g), { days: 43, finishDate: '2027-01-17' });
});

test('insights: goals, pace and projections', () => {
  const opts = { today: '2026-12-03' };
  let b = C.createBook({ title: 'Plan', totalPages: 100, dailyTarget: 10, startDate: '2026-12-01' }, { today: '2026-12-03', id: 'p1', now: 0 });
  b = C.logPage(b, '2026-12-01', 10, opts);
  b = C.logPage(b, '2026-12-02', 25, opts);
  let i = C.bookInsights(b, '2026-12-03');
  assert.equal(i.cur, 25);
  assert.equal(i.remaining, 75);
  assert.equal(i.pct, 25);
  assert.equal(i.loggedToday, false);
  assert.equal(i.goalPage, 35);
  assert.equal(i.goalLeft, 10);
  assert.equal(i.goalMet, false);
  assert.equal(i.planDiff, 5);
  assert.equal(i.avgPerDay, 12.5);
  assert.equal(i.finishAtTarget, '2026-12-10');
  assert.equal(i.finishAtPace, '2026-12-08');

  b = C.logPage(b, '2026-12-03', 40, opts);
  i = C.bookInsights(b, '2026-12-03');
  assert.equal(i.loggedToday, true);
  assert.equal(i.readToday, 15);
  assert.equal(i.goalMet, true);
  assert.equal(i.goalLeft, 0);
  assert.equal(i.planDiff, 10);
  assert.equal(i.finishAtTarget, '2026-12-09');
  assert.equal(i.finishAtPace, '2026-12-08');

  const fresh = C.bookInsights(mk({ startDate: TODAY }), TODAY);
  assert.equal(fresh.planDiff, 0);
  assert.equal(fresh.daysElapsed, 0);

  const done = C.bookInsights(log(mk(), '2026-12-04', 300), TODAY);
  assert.equal(done.daysElapsed, 4);
  assert.equal(done.avgPerDay, 75);
  assert.equal(done.finishAtTarget, null);
});

test('stats: daily totals across books and streaks', () => {
  let a = C.createBook({ title: 'A', totalPages: 100, dailyTarget: 10, startDate: '2026-12-01' }, { today: TODAY, id: 'a', now: 0 });
  let b = C.createBook({ title: 'B', totalPages: 200, startPage: 50, dailyTarget: 10, startDate: '2026-12-01' }, { today: TODAY, id: 'b', now: 0 });
  a = log(log(a, '2026-12-01', 10), '2026-12-02', 30);
  b = log(b, '2026-12-02', 60);
  assert.deepEqual(C.dailyTotals([a, b]), { '2026-12-01': 10, '2026-12-02': 30 });

  const t = { '2026-12-01': 10, '2026-12-02': 5, '2026-12-04': 3, '2026-12-05': 0 };
  assert.deepEqual(C.computeStreaks(t, '2026-12-05'), { current: 1, longest: 2, readToday: false });
  assert.deepEqual(C.computeStreaks(t, '2026-12-03'), { current: 2, longest: 2, readToday: false });
  assert.deepEqual(C.computeStreaks(t, '2026-12-04'), { current: 1, longest: 2, readToday: true });
  assert.deepEqual(C.computeStreaks(t, '2026-12-07'), { current: 0, longest: 2, readToday: false });
  assert.deepEqual(C.computeStreaks({}, TODAY), { current: 0, longest: 0, readToday: false });
});

test('stats: last N days, heatmap grid, overall summary', () => {
  assert.deepEqual(C.lastNDays({ '2026-12-06': 4 }, TODAY, 3), [
    { date: '2026-12-04', pages: 0 },
    { date: '2026-12-05', pages: 0 },
    { date: '2026-12-06', pages: 4 },
  ]);
  const w = C.heatmapWeeks({ '2026-12-06': 4 }, TODAY, 20);
  assert.equal(w.length, 20);
  assert.ok(w.every((col) => col.length === 7));
  assert.ok(w.every((col) => C.weekday(col[0].date) === 0));
  assert.equal(w[19][0].date, TODAY);
  assert.equal(w[19][0].pages, 4);
  assert.equal(w[19][0].future, false);
  assert.equal(w[19][1].future, true);
  assert.equal(w[0][0].date, C.addDays(TODAY, -133));

  const a = log(log(mk(), '2026-12-05', 30), '2026-12-06', 300);
  const s = C.overallStats([a], TODAY);
  assert.equal(s.totalPages, 300);
  assert.equal(s.finishedCount, 1);
  assert.equal(s.finishedThisYear, 1);
  assert.equal(s.completionRate, 100);
  assert.equal(s.streaks.current, 2);
  assert.deepEqual(s.best, { date: '2026-12-06', pages: 270 });
  assert.equal(s.dailyTargetSum, 0);
  assert.equal(s.activeDays30, 2);
});

test('sanitizeState: repairs damaged data without losing good data', () => {
  assert.deepEqual(C.sanitizeState(null, TODAY), C.defaultState());
  assert.deepEqual(C.sanitizeState('junk', TODAY), C.defaultState());
  const raw = {
    settings: { theme: 'day', reminderEnabled: true, reminderTime: '25:00', lastBackup: 'x' },
    books: [
      null, 7,
      { id: 'no-title', totalPages: 10 },
      { id: 'bad id!', title: 'X', totalPages: 10 },
      {
        id: 'ok', title: '  Good  ', totalPages: 100, startPage: 0, dailyTarget: 10, startDate: '2026-12-02',
        status: 'finished', color: 'red',
        logs: { '2026-12-01': 10, '2026-12-02': 5, '2026-12-03': 20, bad: 4, '2026-12-04': 200, '2026-12-05': '30' },
      },
      { id: 'ok', title: 'Duplicate', totalPages: 50 },
    ],
  };
  const s = C.sanitizeState(raw, TODAY);
  assert.equal(s.settings.theme, 'day');
  assert.equal(s.settings.reminderEnabled, true);
  assert.equal(s.settings.reminderTime, '21:00');
  assert.equal(s.settings.lastBackup, null);
  assert.equal(s.books.length, 1);
  const b = s.books[0];
  assert.equal(b.title, 'Good');
  assert.deepEqual(b.logs, { '2026-12-01': 10, '2026-12-03': 20 });
  assert.equal(b.startDate, '2026-12-01');
  assert.equal(b.status, 'reading');
  assert.equal(b.color, C.SPINE_COLORS[0]);

  const s2 = C.sanitizeState({ books: [{ id: 'f', title: 'F', totalPages: 50, dailyTarget: 5, startDate: '2026-12-01', logs: { '2026-12-03': 50 } }] }, TODAY);
  assert.equal(s2.books[0].status, 'finished');
  assert.equal(s2.books[0].finishedDate, '2026-12-03');

  const good = { ...C.defaultState(), books: [log(log(mk(), '2026-12-01', 20), '2026-12-02', 45)] };
  assert.deepEqual(C.sanitizeState(JSON.parse(JSON.stringify(good)), TODAY), good);
});

test('reminders: meta and timing rules', () => {
  const a = mk();
  const b2 = C.createBook({ title: 'Two', totalPages: 50, dailyTarget: 5, startDate: TODAY }, { today: TODAY, id: 'two', now: 0 });
  const st = { ...C.defaultState(), books: [log(a, TODAY, 10), b2] };
  assert.deepEqual(C.reminderMeta(st, TODAY), { enabled: false, time: '21:00', activeCount: 2, completeDate: null });
  const st2 = { ...st, books: [log(a, TODAY, 10), C.logPage(b2, TODAY, 5, { today: TODAY })] };
  assert.equal(C.reminderMeta(st2, TODAY).completeDate, TODAY);

  const base = { enabled: true, time: '21:00', activeCount: 1, completeDate: null, lastNotified: null };
  assert.equal(C.shouldRemind({ ...base, now: new Date(2026, 11, 6, 21, 5) }), true);
  assert.equal(C.shouldRemind({ ...base, now: new Date(2026, 11, 6, 20, 59) }), false);
  assert.equal(C.shouldRemind({ ...base, completeDate: '2026-12-06', now: new Date(2026, 11, 6, 22, 0) }), false);
  assert.equal(C.shouldRemind({ ...base, lastNotified: '2026-12-06', now: new Date(2026, 11, 6, 22, 0) }), false);
  assert.equal(C.shouldRemind({ ...base, lastNotified: '2026-12-05', now: new Date(2026, 11, 6, 22, 0) }), true);
  assert.equal(C.shouldRemind({ ...base, enabled: false, now: new Date(2026, 11, 6, 22, 0) }), false);
  assert.equal(C.shouldRemind({ ...base, activeCount: 0, now: new Date(2026, 11, 6, 22, 0) }), false);
});

test('calendar: .ics file and Google Calendar link', () => {
  const ics = C.buildIcs({
    time: '07:30', startDate: TODAY, appUrl: 'https://example.github.io/folio/',
    now: new Date(Date.UTC(2026, 11, 6, 1, 2, 3)),
  });
  assert.match(ics, /DTSTART:20261206T073000\r\n/);
  assert.match(ics, /DTSTAMP:20261206T010203Z\r\n/);
  assert.match(ics, /RRULE:FREQ=DAILY\r\n/);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.split('\r\n').join('').includes('\n'), false);
  const enc = new TextEncoder();
  for (const line of ics.split('\r\n')) assert.ok(enc.encode(line).length <= 75, line);

  const u = new URL(C.googleCalendarUrl({ time: '23:50', startDate: TODAY, appUrl: 'https://e.x/folio/', timeZone: 'Asia/Kolkata' }));
  assert.equal(u.hostname, 'calendar.google.com');
  assert.equal(u.searchParams.get('recur'), 'RRULE:FREQ=DAILY');
  assert.equal(u.searchParams.get('dates'), '20261206T235000/20261207T000500');
  assert.equal(u.searchParams.get('ctz'), 'Asia/Kolkata');
});

/* Fuzz test: thousands of random actions must never break the rules. */
function rng(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function checkInvariants(b, today) {
  const dates = C.sortedLogDates(b);
  let prev = b.startPage;
  for (const d of dates) {
    assert.ok(C.isValidDateStr(d));
    assert.ok(d >= b.startDate && d <= today, `date ${d} out of range`);
    assert.ok(Number.isInteger(b.logs[d]));
    assert.ok(b.logs[d] >= prev, 'pages must never go backwards');
    assert.ok(b.logs[d] <= b.totalPages);
    prev = b.logs[d];
  }
  const cur = C.currentPage(b);
  const sum = dates.reduce((acc, d) => acc + C.pagesReadOn(b, d), 0);
  assert.equal(sum, cur - b.startPage);
  if (cur === b.totalPages) {
    assert.equal(b.status, 'finished');
    assert.equal(b.finishedDate, dates.find((d) => b.logs[d] === b.totalPages));
  } else {
    assert.notEqual(b.status, 'finished');
    assert.equal(b.finishedDate, null);
  }
  assert.deepEqual(C.sanitizeState({ books: [b] }, today).books[0], b);
}

test('fuzz: random logging, deleting and pausing never corrupts a book', () => {
  const r = rng(42);
  for (let run = 0; run < 200; run += 1) {
    const total = 1 + Math.floor(r() * 500);
    let book = C.createBook({
      title: 'T',
      totalPages: total,
      startPage: Math.floor(r() * total),
      dailyTarget: 1 + Math.floor(r() * Math.min(50, total)),
      startDate: '2026-11-01',
    }, { today: TODAY, id: `b${run}`, now: 0 });
    for (let op = 0; op < 60; op += 1) {
      const date = C.addDays('2026-10-25', Math.floor(r() * 45));
      const page = Math.floor(r() * (total + 20)) - 10;
      const pick = r();
      try {
        if (pick < 0.7) book = C.logPage(book, date, page, { today: TODAY, now: 0 });
        else if (pick < 0.9) book = C.removeLog(book, date, { now: 0 });
        else book = C.setPaused(book, r() < 0.5, 0);
      } catch (e) {
        assert.ok(e instanceof C.ValidationError, e.message);
      }
      checkInvariants(book, TODAY);
    }
  }
});
