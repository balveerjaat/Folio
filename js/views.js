/* Folio · views.js — builds the HTML for every screen. No saving or clicking logic here. */
import * as C from './core.js';
import { ring, barChart, burnupChart, heatmapSvg, candleSvg, sealSvg } from './charts.js';

const esc = C.escapeHtml;
const WEEK_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const EMPTY_ART = '<svg viewBox="0 0 120 80" aria-hidden="true">'
  + '<path class="bm-page" d="M14 22 Q37 14 60 24 V70 Q37 60 14 66 Z"/>'
  + '<path class="bm-page" d="M106 22 Q83 14 60 24 V70 Q83 60 106 66 Z"/>'
  + '<path class="bm-ribbon" d="M56 18 h8 v56 l-4 -4 l-4 4 z"/>'
  + '<path class="spark" d="M24 8 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 z"/>'
  + '<path class="spark" d="M98 4 l1.5 3.5 l3.5 1.5 l-3.5 1.5 l-1.5 3.5 l-1.5 -3.5 l-3.5 -1.5 l3.5 -1.5 z"/>'
  + '</svg>';

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Burning the midnight oil';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function needsBackupNudge(state, today) {
  const hasData = state.books.some((b) => Object.keys(b.logs).length > 0 || (b.notes || []).length > 0);
  if (!hasData) return false;
  const last = state.settings.lastBackup;
  return !last || C.daysBetween(last, today) >= 14;
}

export function planChip(b, i) {
  if (b.status === 'finished') return '<span class="chip chip-gold">Finished</span>';
  if (b.status === 'paused') return '<span class="chip">Paused</span>';
  if (!Object.keys(b.logs).length && i.daysElapsed === 0) return '<span class="chip">Fresh start</span>';
  if (i.planDiff > 0) return `<span class="chip chip-ok">${C.plural(i.planDiff, 'page')} ahead</span>`;
  if (i.planDiff < 0) return `<span class="chip chip-warn">${C.plural(-i.planDiff, 'page')} behind</span>`;
  return '<span class="chip chip-ok">On plan</span>';
}

/* ---------------------------- Learnings (shared) ---------------------------- */
function highlight(text, words) {
  if (!words || !words.length) return esc(text);
  const pattern = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const re = new RegExp(`(${pattern})`, 'gi');
  return String(text).split(re).map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
}

const isLong = (t) => t.length > 320 || t.split('\n').length > 6;

function noteCard({ book, note }, { showBook = false, words = [] } = {}) {
  const long = isLong(note.text);
  const meta = [note.page ? `p. ${note.page}` : '', C.formatDate(note.date)].filter(Boolean).join(' · ');
  const bid = esc(book.id);
  const nid = esc(note.id);
  return `<article class="note${long ? ' long' : ''}" style="--spine:${esc(book.color)}">
    ${showBook ? `<button class="note-book" data-action="open-book" data-id="${bid}"><span class="note-book-dot"></span>${highlight(book.title, words)}</button>` : ''}
    <div class="note-text">${highlight(note.text, words)}</div>
    ${long ? '<button class="note-more" data-action="expand-note">Show more</button>' : ''}
    <div class="note-meta">
      <span>${esc(meta)}</span>
      <span class="note-actions">
        <button class="icon-btn sm" data-action="edit-note" data-id="${bid}" data-note="${nid}" aria-label="Edit learning">✎</button>
        <button class="icon-btn sm" data-action="delete-note" data-id="${bid}" data-note="${nid}" aria-label="Delete learning">×</button>
      </span>
    </div>
  </article>`;
}

/* ---------------------------- Desk (home) ---------------------------- */
function renderBookCard(b, today) {
  const i = C.bookInsights(b, today);
  const id = esc(b.id);
  let goalText;
  if (i.remaining === 0) goalText = '<span class="ok">Finished!</span>';
  else if (i.loggedToday && i.goalMet) goalText = `<span class="ok">✓ Goal met</span> · ${C.plural(i.readToday, 'page')} today`;
  else if (i.loggedToday) goalText = `${C.plural(i.readToday, 'page')} today · <strong>${i.goalLeft}</strong> more to p. ${i.goalPage}`;
  else goalText = `Today: read to <strong>p. ${i.goalPage}</strong> <span class="muted">(${C.plural(i.goalLeft, 'page')})</span>`;
  return `<article class="book-card card" style="--spine:${esc(b.color)}">
    <span class="ribbon" aria-hidden="true"></span>
    <button class="book-card-main" data-action="open-book" data-id="${id}">
      <span class="book-card-ring">${ring(i.pct, { size: 78, stroke: 7 })}</span>
      <span class="book-card-body">
        <span class="book-title">${esc(b.title)}</span>
        ${b.author ? `<span class="book-author">${esc(b.author)}</span>` : ''}
        <span class="book-pages">Page <strong>${i.cur}</strong> of ${i.total}</span>
        ${planChip(b, i)}
      </span>
    </button>
    <div class="goal-row">
      <p class="goal-text">${goalText}</p>
      <button class="btn ${i.loggedToday ? 'btn-ghost' : 'btn-gold'}" data-action="log" data-id="${id}">${i.loggedToday ? 'Update' : 'Log pages'}</button>
    </div>
  </article>`;
}

function renderEmptyDesk(state) {
  const paused = state.books.filter((b) => b.status === 'paused').length;
  const msg = paused
    ? `${C.plural(paused, 'paused book')} waiting in your Library — or start something new.`
    : 'What are you reading next? Add it and set a gentle daily goal.';
  return `<section class="card empty">${EMPTY_ART}<h2>Your desk is clear</h2><p class="muted">${esc(msg)}</p><button class="btn btn-gold" data-action="new-book">Start a book</button></section>`;
}

export function renderToday(state, today, ui = {}) {
  const s = C.overallStats(state.books, today);
  const st = s.streaks;
  const reading = state.books.filter((b) => b.status === 'reading');
  const pagesToday = s.totals[today] || 0;
  const goal = s.dailyTargetSum;
  const pctToday = goal > 0 ? Math.min(100, Math.round((pagesToday / goal) * 100)) : 0;
  let line;
  if (!state.books.length) line = 'Add the book you’re reading and set a daily page goal.';
  else if (st.readToday) line = `${C.plural(pagesToday, 'page')} read today. The flame is safe.`;
  else if (st.current > 0) line = 'Read today to keep the flame alive.';
  else line = 'Log a reading session to light your candle.';

  const banners = [];
  if (ui.canInstall) banners.push('<div class="banner"><span>Install Folio on this device for one-tap access.</span><button class="btn btn-gold btn-sm" data-action="install">Install</button></div>');
  if (needsBackupNudge(state, today)) banners.push('<div class="banner"><span>Your reading history lives only in this browser. Save a backup.</span><button class="btn btn-ghost btn-sm" data-action="export">Back up</button></div>');

  return `
  <section class="hero card">
    <div class="hero-candle">${candleSvg(st.current)}</div>
    <div class="hero-text">
      <p class="eyebrow">${esc(greeting())}</p>
      <h1 class="hero-title">${st.current ? `${st.current}-day streak` : 'Light the candle'}</h1>
      <p class="muted">${esc(line)}</p>
      ${goal > 0 ? `<span class="meter" role="img" aria-label="${pagesToday} of ${goal} pages today"><span style="width:${pctToday}%"></span></span>
      <p class="meter-cap"><strong>${pagesToday}</strong> / ${goal} pages today${st.longest ? ` · best streak ${st.longest}` : ''}</p>` : ''}
    </div>
  </section>
  ${banners.join('')}
  <div class="section-head"><h2>On your desk</h2>${reading.length ? `<span class="count">${reading.length}</span>` : ''}</div>
  ${reading.length ? reading.map((b) => renderBookCard(b, today)).join('') : renderEmptyDesk(state)}`;
}

/* ---------------------------- Library ---------------------------- */
function spine(b) {
  const pct = C.displayPct(b);
  const h = Math.round(110 + Math.min(50, b.totalPages / 14));
  const w = Math.round(30 + Math.min(16, b.totalPages / 60));
  return `<button class="spine" style="--h:${h}px;--w:${w}px;--c:${esc(b.color)};--fill:${pct}%" data-action="open-book" data-id="${esc(b.id)}" aria-label="${esc(b.title)}, ${pct}%"><span class="spine-title">${esc(b.title)}</span></button>`;
}

function renderBookcase(list) {
  const rows = [];
  for (let i = 0; i < list.length; i += 6) rows.push(list.slice(i, i + 6));
  return `<div class="bookcase card">${rows.map((row) => `<div class="shelf-row">${row.map(spine).join('')}</div><div class="plank"></div>`).join('')}</div>`;
}

function renderShelfRow(b, today) {
  const cur = C.currentPage(b);
  let meta;
  if (b.status === 'finished') {
    const i = C.bookInsights(b, today);
    meta = `Finished ${C.formatDate(b.finishedDate)} · ${C.plural(i.daysElapsed, 'day')}`;
  } else if (b.status === 'paused') {
    meta = `Paused at p. ${cur} of ${b.totalPages}`;
  } else {
    meta = `p. ${cur} of ${b.totalPages}`;
  }
  const n = (b.notes || []).length;
  if (n) meta += ` · ${C.plural(n, 'learning')}`;
  return `<button class="row card" data-action="open-book" data-id="${esc(b.id)}" style="--spine:${esc(b.color)}">
    <span class="row-spine"></span>
    <span class="row-body"><span class="row-title">${esc(b.title)}</span><span class="row-meta">${b.author ? `${esc(b.author)} · ` : ''}${esc(meta)}</span></span>
    <span class="row-pct">${C.displayPct(b)}%</span>
  </button>`;
}

const EMPTY_SHELF = {
  reading: 'Nothing on the go. Start a book and it will stand here.',
  paused: 'No paused books. Pause one from its page whenever life gets busy.',
  finished: 'Your finished books will be sealed and shelved here.',
};

export function renderShelf(state, today, ui = {}) {
  const tab = ['reading', 'paused', 'finished'].includes(ui.shelfTab) ? ui.shelfTab : 'reading';
  const counts = { reading: 0, paused: 0, finished: 0 };
  state.books.forEach((b) => { counts[b.status] += 1; });
  let list = state.books.filter((b) => b.status === tab);
  if (tab === 'finished') list = [...list].sort((a, b) => (b.finishedDate || '').localeCompare(a.finishedDate || ''));
  const tabs = [['reading', 'Reading'], ['paused', 'Paused'], ['finished', 'Finished']];
  return `<div class="section-head"><h1>Library</h1><span class="count">${state.books.length}</span></div>
  <div class="segmented" role="tablist">${tabs.map(([k, label]) => `<button role="tab" aria-selected="${k === tab}" class="seg${k === tab ? ' on' : ''}" data-action="shelf-tab" data-tab="${k}">${label} <span>${counts[k]}</span></button>`).join('')}</div>
  ${list.length
    ? `${renderBookcase(list)}<div class="list">${list.map((b) => renderShelfRow(b, today)).join('')}</div>`
    : `<section class="card empty"><p class="muted">${EMPTY_SHELF[tab]}</p>${tab === 'reading' ? '<button class="btn btn-gold" data-action="new-book">Start a book</button>' : ''}</section>`}`;
}

/* ---------------------------- Book page ---------------------------- */
export function renderBook(b, today) {
  const i = C.bookInsights(b, today);
  const fin = b.status === 'finished';
  const id = esc(b.id);
  const rows = [];
  let prev = b.startPage;
  for (const d of C.sortedLogDates(b)) {
    rows.push({ d, from: prev, to: b.logs[d] });
    prev = b.logs[d];
  }
  rows.reverse();
  const notes = C.notesNewestFirst(b);
  const stat = (label, value, sub = '') => `<div class="stat"><span class="stat-label">${label}</span><span class="stat-value">${value}</span>${sub ? `<span class="stat-sub">${sub}</span>` : ''}</div>`;
  const when = (d) => (d ? esc(C.formatDate(d, 'weekday')) : '—');
  const pauseBtn = b.status === 'paused'
    ? `<button class="btn btn-ghost" data-action="resume" data-id="${id}">Resume</button>`
    : `<button class="btn btn-ghost" data-action="pause" data-id="${id}">Pause</button>`;

  return `
  <a class="back" href="#/shelf">‹ Library</a>
  <section class="detail-hero card" style="--spine:${esc(b.color)}">
    <span class="ribbon" aria-hidden="true"></span>
    <div class="detail-ring">${ring(i.pct, { size: 132, stroke: 11, sub: `${i.cur} / ${i.total}` })}</div>
    <div class="detail-head">
      <p class="eyebrow">Ex libris</p>
      <h1 class="detail-title">${esc(b.title)}</h1>
      ${b.author ? `<p class="detail-author">by ${esc(b.author)}</p>` : ''}
      ${planChip(b, i)}
    </div>
  </section>
  ${fin ? `<section class="card finished-card">${sealSvg(84)}<div><h2>Finis.</h2><p>Finished on ${esc(C.formatDate(b.finishedDate, 'long'))} after ${C.plural(i.daysElapsed, 'day')} — about ${Math.round(i.avgPerDay)} pages a day.</p></div></section>` : ''}
  <div class="actions">
    ${fin ? '' : `<button class="btn btn-gold" data-action="log" data-id="${id}">${i.loggedToday ? 'Update today' : 'Log pages'}</button>`}
    <button class="btn btn-ghost" data-action="edit-book" data-id="${id}">Edit</button>
    ${fin ? '' : pauseBtn}
    <button class="btn btn-ghost btn-danger-text" data-action="delete-book" data-id="${id}">Delete</button>
  </div>
  <section class="stats-grid">
    ${stat('Pages left', i.remaining)}
    ${stat('Daily goal', b.dailyTarget, 'pages')}
    ${stat('Your pace', i.avgPerDay > 0 ? i.avgPerDay.toFixed(1) : '—', 'pages / day')}
    ${stat(fin ? 'Took' : 'Reading day', fin ? C.plural(i.daysElapsed, 'day') : `#${i.dayNumber}`)}
    ${fin ? '' : stat('Finish at goal', when(i.finishAtTarget))}
    ${fin ? '' : stat('Finish at your pace', when(i.finishAtPace))}
  </section>
  <section class="card learn-card">
    <div class="card-head"><h2>Learnings</h2><span class="count">${notes.length}</span></div>
    ${notes.length
      ? notes.map((n) => noteCard({ book: b, note: n })).join('')
      : '<p class="muted">What stayed with you? Capture an idea, a quote or a lesson while it’s fresh.</p>'}
    <button class="btn btn-gold btn-sm" data-action="add-note" data-id="${id}">+ Add learning</button>
  </section>
  <section class="card chart-card">
    <div class="card-head"><h2>Progress vs plan</h2><span class="legend"><i class="lg-actual"></i>You<i class="lg-plan"></i>Plan</span></div>
    ${burnupChart(b, today)}
    <p class="muted small">Started ${esc(C.formatDate(b.startDate))}${b.startPage ? ` at page ${b.startPage}` : ''} · plan ends ${esc(C.formatDate(C.plannedFinishDate(b)))}</p>
  </section>
  <section class="card">
    <div class="card-head"><h2>Reading log</h2><span class="count">${rows.length}</span></div>
    ${rows.length ? `<ol class="log-list">${rows.map((r) => `<li class="log-row">
        <div><span class="log-date">${esc(C.formatDate(r.d, 'weekday'))}</span><span class="log-range">p. ${r.from} → ${r.to}</span></div>
        <span class="log-delta${r.to - r.from >= b.dailyTarget ? ' met' : ''}">+${r.to - r.from}</span>
        <button class="icon-btn sm" data-action="log" data-id="${id}" data-date="${r.d}" aria-label="Edit ${r.d}">✎</button>
        <button class="icon-btn sm" data-action="delete-log" data-id="${id}" data-date="${r.d}" aria-label="Delete ${r.d}">×</button>
      </li>`).join('')}</ol>` : '<p class="muted">No entries yet. Tap “Log pages” after today’s reading.</p>'}
  </section>`;
}

export function renderMissing() {
  return '<section class="card empty"><h2>Not on the shelf</h2><p class="muted">This book isn’t here anymore.</p><a class="btn btn-gold" href="#/shelf">Back to Library</a></section>';
}

/* ---------------------------- Learnings tab ---------------------------- */
export function learningsResults(state, query) {
  const all = C.allNotes(state.books);
  if (!all.length) {
    return `<section class="card empty">${EMPTY_ART}<h2>No learnings yet</h2><p class="muted">Open any book and tap <strong>+ Add learning</strong> to save an idea, a quote or a lesson.</p><a class="btn btn-gold" href="#/shelf">Go to Library</a></section>`;
  }
  const words = C.searchWords(query);
  const hits = C.searchNotes(state.books, query);
  if (!hits.length) {
    return `<section class="card empty"><p class="muted">Nothing matches “${esc(String(query).trim())}”.</p></section>`;
  }
  return `${words.length ? `<p class="muted small result-count">${hits.length} of ${all.length}</p>` : ''}${hits.map((h) => noteCard(h, { showBook: true, words })).join('')}`;
}

export function renderLearnings(state, today, ui = {}) {
  const total = C.allNotes(state.books).length;
  const q = typeof ui.query === 'string' ? ui.query : '';
  return `<div class="section-head"><h1>Learnings</h1><span class="count">${total}</span></div>
  ${total ? `<label class="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input type="search" id="learn-search" placeholder="Search learnings, books, authors…" value="${esc(q)}" autocomplete="off" enterkeyhint="search" aria-label="Search learnings"></label>` : ''}
  <div id="learn-results">${learningsResults(state, q)}</div>`;
}

/* ---------------------------- Insights ---------------------------- */
function progressRow(b) {
  const pct = C.displayPct(b);
  return `<button class="prog" data-action="open-book" data-id="${esc(b.id)}"><span class="prog-top"><span>${esc(b.title)}${b.status === 'paused' ? ' <em class="muted">(paused)</em>' : ''}</span><span>${pct}%</span></span><span class="meter"><span style="width:${pct}%"></span></span></button>`;
}

function finishedRow(b, today) {
  const i = C.bookInsights(b, today);
  return `<button class="fin-row" data-action="open-book" data-id="${esc(b.id)}">${sealSvg(40)}<span class="row-body"><span class="row-title">${esc(b.title)}</span><span class="row-meta">${esc(C.formatDate(b.finishedDate))} · ${C.plural(i.daysElapsed, 'day')} · ~${Math.round(i.avgPerDay)} pages/day</span></span></button>`;
}

export function renderInsights(state, today) {
  if (!state.books.length) {
    return `<div class="section-head"><h1>Insights</h1></div><section class="card empty">${EMPTY_ART}<p class="muted">Your charts appear here once you start logging.</p><button class="btn btn-gold" data-action="new-book">Start a book</button></section>`;
  }
  const s = C.overallStats(state.books, today);
  const series = C.lastNDays(s.totals, today, 14).map((d) => ({
    label: WEEK_LETTERS[C.weekday(d.date)],
    title: C.formatDate(d.date, 'weekday'),
    value: d.pages,
    highlight: d.date === today,
  }));
  const tile = (value, label, sub = '') => `<div class="tile"><span class="tile-value">${value}</span><span class="tile-label">${label}</span>${sub ? `<span class="tile-sub">${sub}</span>` : ''}</div>`;
  const consistency = Math.round((s.activeDays30 / 30) * 100);
  const learnings = C.allNotes(state.books).length;
  const active = state.books.filter((b) => b.status !== 'finished');
  const finished = state.books.filter((b) => b.status === 'finished')
    .sort((a, b) => (b.finishedDate || '').localeCompare(a.finishedDate || ''));
  return `
  <div class="section-head"><h1>Insights</h1></div>
  <section class="tiles">
    ${tile(s.streaks.current, 'day streak', `best ${s.streaks.longest}`)}
    ${tile(`${consistency}%`, 'consistency', `${s.activeDays30} of last 30 days`)}
    ${tile(s.totalPages.toLocaleString(), 'pages read')}
    ${tile(s.finishedCount, s.finishedCount === 1 ? 'book finished' : 'books finished', `${s.finishedThisYear} this year`)}
    ${tile(s.avg30.toFixed(1), 'pages / day', 'last 30 days')}
    ${tile(learnings, learnings === 1 ? 'learning saved' : 'learnings saved')}
  </section>
  <section class="card chart-card"><div class="card-head"><h2>Last 14 days</h2></div>${barChart(series, { target: s.dailyTargetSum })}</section>
  <section class="card chart-card">
    <div class="card-head"><h2>Reading calendar</h2><span class="muted small">20 weeks</span></div>
    <div class="heatmap-wrap">${heatmapSvg(C.heatmapWeeks(s.totals, today, 20))}</div>
    <div class="hm-legend">less <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i> more</div>
  </section>
  ${active.length ? `<section class="card"><div class="card-head"><h2>In progress</h2></div>${active.map(progressRow).join('')}</section>` : ''}
  <section class="card"><div class="card-head"><h2>Finished</h2><span class="count">${finished.length}</span></div>${finished.length ? finished.map((b) => finishedRow(b, today)).join('') : '<p class="muted">Your first wax seal is waiting.</p>'}</section>
  <section class="card"><div class="card-head"><h2>Follow-through</h2></div><p>You’ve finished <strong>${s.finishedCount}</strong> of the <strong>${s.startedCount}</strong> books you started (${s.completionRate}%).${s.best ? ` Your best day was ${esc(C.formatDate(s.best.date))} with ${C.plural(s.best.pages, 'page')}.` : ''}</p></section>`;
}

/* ---------------------------- Settings ---------------------------- */
export function renderSettings(state, today, ui = {}) {
  const set = state.settings;
  const perm = ui.permission || 'unsupported';
  const gcal = C.googleCalendarUrl({ time: set.reminderTime, startDate: today, appUrl: ui.appUrl || '', timeZone: ui.timeZone || '' });
  const permText = {
    granted: 'Notifications are allowed.',
    denied: 'Notifications are blocked for this site — allow them in Chrome’s site settings.',
    unsupported: 'This browser can’t show notifications.',
  }[perm] || 'Chrome will ask for permission when you turn this on.';
  const bgText = ui.bgSupported
    ? 'When Folio is installed, Chrome also checks a few times a day in the background and nudges you if today isn’t logged — Chrome decides the exact timing.'
    : 'In this browser, reminders appear while Folio is open.';
  let install = '';
  if (!ui.standalone) {
    install = `<section class="card"><div class="card-head"><h2>Install</h2></div>${ui.canInstall
      ? '<p class="muted small">Add Folio to your home screen — it opens full-screen and works offline.</p><button class="btn btn-gold btn-sm" data-action="install">Install Folio</button>'
      : '<p class="muted small">In Chrome, open the ⋮ menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>'}</section>`;
  }
  return `
  <div class="section-head"><h1>Settings</h1></div>
  <section class="card">
    <div class="card-head"><h2>Daily reminder</h2></div>
    <label class="switch-row"><span><strong>Remind me to read</strong><span class="muted small block">${esc(permText)}</span></span>
      <input type="checkbox" id="rem-enabled" class="switch" ${set.reminderEnabled ? 'checked' : ''} ${perm === 'unsupported' ? 'disabled' : ''}></label>
    <label class="field-row"><span>Reminder time</span><input type="time" id="rem-time" value="${esc(set.reminderTime)}"></label>
    <div class="btn-row"><button class="btn btn-ghost btn-sm" data-action="reminder-test" ${perm !== 'granted' ? 'disabled' : ''}>Send a test</button></div>
    <p class="muted small">${bgText} For an alarm at the exact minute every day, add it to your calendar too:</p>
    <div class="btn-row">
      <a class="btn btn-gold btn-sm" href="${esc(gcal)}" target="_blank" rel="noopener">Add to Google Calendar</a>
      <button class="btn btn-ghost btn-sm" data-action="download-ics">Download .ics</button>
    </div>
  </section>
  <section class="card">
    <div class="card-head"><h2>Appearance</h2></div>
    <div class="theme-pick">
      <label class="theme-opt"><input type="radio" name="theme" value="candle" ${set.theme !== 'day' ? 'checked' : ''}><span class="swatch sw-candle"></span><span>Candlelight</span></label>
      <label class="theme-opt"><input type="radio" name="theme" value="day" ${set.theme === 'day' ? 'checked' : ''}><span class="swatch sw-day"></span><span>Parchment</span></label>
    </div>
  </section>
  <section class="card">
    <div class="card-head"><h2>Your data</h2></div>
    <p class="muted small">Everything — books, logs and learnings — is stored privately in Chrome on this device. Nothing is sent anywhere. Your phone and laptop keep separate copies — use a backup file to move between them.</p>
    <p class="small">${set.lastBackup ? `Last backup: ${esc(C.formatDate(set.lastBackup))}` : 'No backup yet.'}</p>
    <div class="btn-row">
      <button class="btn btn-gold btn-sm" data-action="export">Export backup</button>
      <label class="btn btn-ghost btn-sm" for="import-file">Restore backup</label>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
    </div>
  </section>
  ${install}
  <section class="card danger">
    <div class="card-head"><h2>Start over</h2></div>
    <p class="muted small">Delete every book, log and learning on this device. Export a backup first if you might want them back.</p>
    <button class="btn btn-danger btn-sm" data-action="reset">Erase all data</button>
  </section>
  <p class="about">Folio ${C.APP_VERSION} · made for finishing books ❦</p>`;
}

/* ---------------------------- Sheets & overlays ---------------------------- */
export function bookFormHtml(v, editing, today) {
  return `<form id="book-form" class="form" novalidate>
    <h2 class="sheet-title">${editing ? 'Edit book' : 'Start a new book'}</h2>
    <p class="sheet-sub">${editing ? 'Changes keep your reading log and learnings intact.' : 'A few details and a daily goal — that’s all.'}</p>
    <label class="field"><span>Title</span><input name="title" maxlength="200" autocomplete="off" value="${esc(v.title)}" ${editing ? '' : 'autofocus'}></label>
    <label class="field"><span>Author <em>optional</em></span><input name="author" maxlength="120" autocomplete="off" value="${esc(v.author)}"></label>
    <div class="field-grid">
      <label class="field"><span>Total pages</span><input name="totalPages" inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="e.g. 320" value="${esc(v.totalPages)}"></label>
      <label class="field"><span>Daily goal</span><input name="dailyTarget" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="pages / day" value="${esc(v.dailyTarget)}"></label>
    </div>
    <div class="field-grid">
      <label class="field"><span>Pages already read</span><input name="startPage" inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="0" value="${esc(v.startPage)}"></label>
      <label class="field"><span>Started on</span><input type="date" name="startDate" max="${today}" value="${esc(v.startDate)}"></label>
    </div>
    <fieldset class="colors"><legend>Spine colour</legend>${C.SPINE_COLORS.map((c) => `<label class="color-dot" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === v.color ? 'checked' : ''} aria-label="Colour ${c}"><span></span></label>`).join('')}</fieldset>
    <p class="plan-preview" id="bf-preview"></p>
    <p class="form-error" id="bf-error" role="alert"></p>
    <div class="sheet-actions">
      <button type="button" class="btn btn-ghost" data-action="close-sheet">Cancel</button>
      <button type="submit" class="btn btn-gold">${editing ? 'Save changes' : 'Add to desk'}</button>
    </div>
  </form>`;
}

export function noteFormHtml(book, note) {
  return `<form id="note-form" class="form" novalidate>
    <h2 class="sheet-title">${note ? 'Edit learning' : 'New learning'}</h2>
    <p class="sheet-sub">${esc(book.title)}</p>
    <label class="field"><span>What did you learn?</span>
      <textarea id="note-text" name="text" rows="8" placeholder="An idea, a quote, a lesson — write as much as you like.">${esc(note ? note.text : '')}</textarea>
    </label>
    <label class="field field-page"><span>Page <em>optional</em></span>
      <input name="page" inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="e.g. 42" value="${note && note.page ? note.page : ''}">
    </label>
    <p class="form-error" id="note-error" role="alert"></p>
    <div class="sheet-actions">
      <button type="button" class="btn btn-ghost" data-action="close-sheet">Cancel</button>
      <button type="submit" class="btn btn-gold">${note ? 'Save changes' : 'Save learning'}</button>
    </div>
  </form>`;
}

export function logSheetHtml(book, date, today) {
  const yest = C.addDays(today, -1);
  return `<form id="log-form" class="form" novalidate>
    <h2 class="sheet-title">Where did you stop?</h2>
    <p class="sheet-sub">${esc(book.title)}</p>
    <div class="date-row">
      <button type="button" class="chip-btn" data-day="${today}">Today</button>
      <button type="button" class="chip-btn" data-day="${yest}" ${yest < book.startDate ? 'disabled' : ''}>Yesterday</button>
      <input type="date" id="log-date" class="date-input" min="${book.startDate}" max="${today}" value="${date}" aria-label="Pick a day">
    </div>
    <div class="dial">
      <div class="dial-band" aria-hidden="true"></div>
      <div class="dial-wheel" id="dial-wheel"></div>
      <span class="dial-caption">page</span>
    </div>
    <div class="dial-controls">
      <button type="button" class="icon-btn" data-step="-1" aria-label="One page back">−</button>
      <input id="log-input" class="dial-input" inputmode="numeric" pattern="[0-9]*" aria-label="Page number">
      <button type="button" class="icon-btn" data-step="1" aria-label="One page forward">+</button>
      <button type="button" class="chip-btn" data-goal>Goal</button>
    </div>
    <div class="log-summary" id="log-summary" aria-live="polite"></div>
    <p class="form-error" id="log-error" role="alert"></p>
    <div class="sheet-actions">
      <button type="button" class="btn btn-ghost" data-action="close-sheet">Cancel</button>
      <button type="submit" class="btn btn-gold">Save</button>
    </div>
  </form>`;
}

export function confirmHtml({ title, body, confirm = 'Confirm', danger = false }) {
  return `<h2 class="sheet-title">${esc(title)}</h2><p class="sheet-body">${esc(body)}</p>
  <div class="sheet-actions">
    <button type="button" class="btn btn-ghost" data-action="close-sheet">Cancel</button>
    <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-gold'}" id="confirm-yes">${esc(confirm)}</button>
  </div>`;
}

export function celebrateHtml(book, today, withConfetti) {
  const i = C.bookInsights(book, today);
  let bits = '';
  if (withConfetti) {
    for (let k = 0; k < 40; k += 1) {
      bits += `<i class="confetti" style="--x:${(Math.random() * 100).toFixed(1)}%;--d:${(Math.random() * 0.8).toFixed(2)}s;--t:${(2.2 + Math.random() * 1.6).toFixed(2)}s;--r:${Math.round(Math.random() * 360)}deg"></i>`;
    }
  }
  return `<div class="confetti-layer" aria-hidden="true">${bits}</div>
  <div class="celebrate-card" role="alertdialog" aria-labelledby="cel-title">
    ${sealSvg(120)}
    <h2 id="cel-title">Finis.</h2>
    <p>You finished <em>${esc(book.title)}</em> in ${C.plural(i.daysElapsed, 'day')}.</p>
    <p class="muted small">Another one for the shelf. Don’t forget to note what you learned.</p>
    <button class="btn btn-gold" data-action="close-celebrate">Shelve it</button>
  </div>`;
}
