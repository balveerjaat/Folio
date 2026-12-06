/* Folio · app.js — wires everything together: saving, screens, buttons, dial, learnings, reminders. */
import * as C from './core.js';
import { createStore, STORAGE_KEY } from './storage.js';
import * as V from './views.js';
import * as Rem from './notify.js';

const store = createStore();
const boot = store.load();
let state = boot.state;
let today = C.toDateStr();
let shelfTab = 'reading';
let learnQuery = '';
let deferredInstall = null;
let lastRouteKey = '';
let sheetCleanup = null;
let sheetGuard = null;
let toastTimer = 0;

const $ = (sel, root = document) => root.querySelector(sel);
const view = $('#view');
const sheet = $('#sheet');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------------------------- State ---------------------------- */
function commit(next) {
  state = next;
  if (!store.save(state)) toast('Couldn’t save in this browser — storage may be full. Export a backup from Settings.', 'error', 7000);
  render();
  Rem.syncMeta(C.reminderMeta(state, C.toDateStr())).catch(() => {});
}
const findBook = (id) => state.books.find((b) => b.id === id) || null;
const replaceBook = (book) => ({ ...state, books: state.books.map((b) => (b.id === book.id ? book : b)) });
const saveSettings = (patch) => commit({ ...state, settings: { ...state.settings, ...patch } });

function uid() {
  try {
    if (globalThis.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch { /* fall through */ }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function requestPersist() {
  try {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch { /* not supported */ }
}

const appUrl = () => new URL('./', location.href).href;
function tz() {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; }
}
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

function applyTheme() {
  const t = state.settings.theme === 'day' ? 'day' : 'candle';
  document.documentElement.dataset.theme = t;
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'day' ? '#eee3cb' : '#0c0f17');
}

/* ---------------------------- Routing & rendering ---------------------------- */
const ROUTES = ['today', 'shelf', 'learnings', 'insights', 'settings'];

function route() {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, arg] = h.split('/');
  if (name === 'book' && arg) {
    try { return { name: 'book', id: decodeURIComponent(arg) }; } catch { return { name: 'shelf' }; }
  }
  if (ROUTES.includes(name)) return { name };
  return { name: 'today' };
}

function go(hash) {
  if (location.hash === hash) render();
  else location.hash = hash;
}

function render() {
  today = C.toDateStr();
  applyTheme();
  const r = route();
  const key = r.name + (r.id || '');
  const tabName = r.name === 'book' ? 'shelf' : r.name;
  document.querySelectorAll('.tab').forEach((t) => {
    if (t.dataset.route === tabName) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  });
  const dateEl = $('#today-date');
  if (dateEl) dateEl.textContent = C.formatDate(today, 'long');

  let html;
  try {
    if (r.name === 'shelf') html = V.renderShelf(state, today, { shelfTab });
    else if (r.name === 'learnings') html = V.renderLearnings(state, today, { query: learnQuery });
    else if (r.name === 'insights') html = V.renderInsights(state, today);
    else if (r.name === 'settings') {
      html = V.renderSettings(state, today, {
        canInstall: Boolean(deferredInstall),
        standalone: isStandalone(),
        permission: Rem.permission(),
        bgSupported: Rem.backgroundSupported(),
        appUrl: appUrl(),
        timeZone: tz(),
      });
    } else if (r.name === 'book') {
      const b = findBook(r.id);
      html = b ? V.renderBook(b, today) : V.renderMissing();
    } else html = V.renderToday(state, today, { canInstall: Boolean(deferredInstall) });
  } catch (err) {
    console.error(err);
    html = `<section class="card empty"><h2>Something went wrong</h2><p class="muted">${C.escapeHtml(err.message)}</p><p class="muted">Your data is safe. Try reloading the page.</p></section>`;
  }
  view.innerHTML = html;
  $('#fab').hidden = !(r.name === 'today' || r.name === 'shelf');
  if (key !== lastRouteKey) {
    window.scrollTo(0, 0);
    lastRouteKey = key;
  }
}

/* ---------------------------- Toast ---------------------------- */
function toast(msg, kind = 'info', ms = 3200) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.className = 'toast'; }, ms);
}

/* ---------------------------- Bottom sheet ---------------------------- */
function openSheet(html, mount) {
  if (sheet.open) closeSheet();
  sheetGuard = null;
  sheet.innerHTML = `<div class="sheet-inner">${html}</div>`;
  sheet.showModal();
  sheetCleanup = mount ? mount(sheet) || null : null;
}

function closeSheet() {
  if (sheetCleanup) {
    try { sheetCleanup(); } catch { /* ignore */ }
    sheetCleanup = null;
  }
  sheetGuard = null;
  if (sheet.open) sheet.close();
}

// Tapping outside closes the sheet — unless you have unsaved writing in it.
sheet.addEventListener('click', (e) => {
  if (e.target !== sheet) return;
  if (sheetGuard && sheetGuard()) return;
  closeSheet();
});
sheet.addEventListener('cancel', (e) => {
  if (sheetGuard && sheetGuard()) e.preventDefault();
});
sheet.addEventListener('close', () => {
  if (!sheet.open && sheetCleanup) {
    try { sheetCleanup(); } catch { /* ignore */ }
    sheetCleanup = null;
  }
  if (!sheet.open) sheetGuard = null;
});

function confirmSheet(opts) {
  openSheet(V.confirmHtml(opts), (root) => {
    const yes = root.querySelector('#confirm-yes');
    yes.addEventListener('click', () => { closeSheet(); opts.onConfirm(); }, { once: true });
    yes.focus();
  });
}

/* ---------------------------- Add / edit book ---------------------------- */
function openBookForm(book) {
  const editing = Boolean(book);
  const v = book || {
    title: '', author: '', totalPages: '', startPage: '', dailyTarget: '',
    startDate: today, color: C.SPINE_COLORS[state.books.length % C.SPINE_COLORS.length],
  };
  openSheet(V.bookFormHtml(v, editing, today), (root) => {
    const form = root.querySelector('#book-form');
    const err = root.querySelector('#bf-error');
    const preview = root.querySelector('#bf-preview');
    const data = () => {
      const d = Object.fromEntries(new FormData(form));
      if (!d.color) d.color = v.color;
      return d;
    };
    const paintPreview = () => {
      try {
        const f = C.validateBookInput(data(), C.toDateStr());
        const p = C.planSummary(f);
        preview.innerHTML = `At <strong>${f.dailyTarget}</strong> pages a day you’ll finish in <strong>${C.plural(p.days, 'day')}</strong> — around <strong>${C.escapeHtml(C.formatDate(p.finishDate, 'weekday'))}</strong>.`;
      } catch {
        preview.textContent = '';
      }
    };
    form.addEventListener('input', () => { err.textContent = ''; paintPreview(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const now = C.toDateStr();
      try {
        if (editing) {
          const current = findBook(book.id);
          if (!current) throw new C.ValidationError('This book no longer exists.');
          const nb = C.updateBook(current, data(), { today: now });
          closeSheet();
          commit(replaceBook(nb));
          toast('Saved.');
          if (current.status !== 'finished' && nb.status === 'finished') celebrate(nb);
        } else {
          const nb = C.createBook(data(), { today: now, id: uid() });
          closeSheet();
          commit({ ...state, books: [...state.books, nb] });
          requestPersist();
          toast('On your desk. Happy reading!');
          go('#/today');
        }
      } catch (ex) {
        if (ex instanceof C.ValidationError) err.textContent = ex.message;
        else { console.error(ex); err.textContent = 'Something went wrong. Please try again.'; }
      }
    });
    paintPreview();
  });
}

/* ---------------------------- Learnings ---------------------------- */
function openNoteForm(bookId, noteId) {
  const book = findBook(bookId);
  if (!book) return;
  const note = noteId ? (book.notes || []).find((n) => n.id === noteId) || null : null;
  if (noteId && !note) { toast('That learning no longer exists.', 'error'); return; }

  openSheet(V.noteFormHtml(book, note), (root) => {
    const form = root.querySelector('#note-form');
    const ta = root.querySelector('#note-text');
    const err = root.querySelector('#note-error');
    const startText = ta.value;
    const startPage = form.elements.page.value;
    const grow = () => {
      ta.style.height = 'auto';
      ta.style.height = `${Math.min(ta.scrollHeight + 2, Math.round(window.innerHeight * 0.55))}px`;
    };
    // Unsaved writing is protected from accidental taps outside the sheet.
    sheetGuard = () => ta.value !== startText || form.elements.page.value !== startPage;

    form.addEventListener('input', () => { err.textContent = ''; grow(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const current = findBook(bookId);
      if (!current) { closeSheet(); toast('This book no longer exists.', 'error'); return; }
      const input = { text: ta.value, page: form.elements.page.value };
      try {
        const nb = note
          ? C.updateNote(current, note.id, input)
          : C.addNote(current, input, { id: uid(), today: C.toDateStr() });
        closeSheet();
        commit(replaceBook(nb));
        requestPersist();
        toast(note ? 'Learning updated.' : 'Learning saved. ✍️');
      } catch (ex) {
        if (ex instanceof C.ValidationError) err.textContent = ex.message;
        else { console.error(ex); err.textContent = 'Something went wrong. Please try again.'; }
      }
    });
    grow();
    ta.focus();
    if (note) ta.setSelectionRange(ta.value.length, ta.value.length);
  });
}

/* ---------------------------- The page dial ---------------------------- */
function mountWheel(host, min, max, initial, onChange) {
  const ITEM = 44;
  const list = document.createElement('div');
  list.className = 'wheel-list';
  list.tabIndex = 0;
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Page you stopped at');
  const frag = document.createDocumentFragment();
  for (let v = min; v <= max; v += 1) {
    const item = document.createElement('div');
    item.className = 'wheel-item';
    item.textContent = String(v);
    item.dataset.v = String(v);
    item.setAttribute('role', 'option');
    frag.append(item);
  }
  list.append(frag);
  host.append(list);

  const clamp = (v) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)));
  let current = clamp(initial);
  let marked = null;
  const mark = () => {
    const node = list.children[current - min] || null;
    if (marked && marked !== node) { marked.classList.remove('sel'); marked.setAttribute('aria-selected', 'false'); }
    if (node) { node.classList.add('sel'); node.setAttribute('aria-selected', 'true'); }
    marked = node;
  };
  const fromScroll = () => {
    const v = clamp(min + Math.round(list.scrollTop / ITEM));
    if (v !== current) { current = v; mark(); onChange(v); }
  };
  let raf = 0;
  list.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; fromScroll(); });
  }, { passive: true });

  const api = {
    get value() { return current; },
    set(v) {
      current = clamp(v);
      list.scrollTop = (current - min) * ITEM;
      mark();
      onChange(current);
    },
    sync() {
      if (list.clientHeight > 0) fromScroll();
      return current;
    },
  };
  list.addEventListener('click', (e) => {
    const it = e.target.closest('.wheel-item');
    if (it) api.set(Number(it.dataset.v));
  });
  list.addEventListener('keydown', (e) => {
    const step = { ArrowUp: -1, ArrowDown: 1, PageUp: -10, PageDown: 10 }[e.key];
    if (step) { e.preventDefault(); api.set(current + step); }
    else if (e.key === 'Home') { e.preventDefault(); api.set(min); }
    else if (e.key === 'End') { e.preventDefault(); api.set(max); }
  });
  list.scrollTop = (current - min) * ITEM;
  mark();
  return api;
}

/* ---------------------------- Log pages ---------------------------- */
function openLogSheet(id, presetDate) {
  const b0 = findBook(id);
  if (!b0) return;
  const now = C.toDateStr();
  let date = C.isValidDateStr(presetDate) ? presetDate : now;
  if (date > now) date = now;
  if (date < b0.startDate) date = b0.startDate;

  openSheet(V.logSheetHtml(b0, date, now), (root) => {
    const wheelHost = root.querySelector('#dial-wheel');
    const input = root.querySelector('#log-input');
    const summary = root.querySelector('#log-summary');
    const err = root.querySelector('#log-error');
    const dateInput = root.querySelector('#log-date');
    let wheel = null;
    let min = 0;
    let max = 0;
    let existing = null;

    const paint = (v) => {
      const b = findBook(id);
      if (!b) return;
      const read = v - min;
      const goal = b.dailyTarget;
      const pct = Math.min(100, Math.round((read / goal) * 100));
      const when = date === now ? 'today' : `on ${C.formatDate(date, 'weekday')}`;
      let note;
      if (v >= b.totalPages) note = '<span class="ok">This finishes the book! 🎉</span>';
      else if (read >= goal) note = '<span class="ok">Daily goal reached ✓</span>';
      else note = `${C.plural(goal - read, 'page')} short of the goal`;
      summary.innerHTML = `<div class="sum-line"><strong>${C.plural(read, 'page')}</strong> ${C.escapeHtml(when)} · ${note}</div>
        <span class="meter"><span style="width:${pct}%"></span></span>
        <div class="muted small">${C.pctOf(v, b.totalPages)}% of the book${existing !== null ? ` · replaces the saved entry (p. ${existing})` : ''}</div>`;
    };
    const onPick = (v) => { input.value = String(v); err.textContent = ''; paint(v); };

    const build = () => {
      const b = findBook(id);
      if (!b) { closeSheet(); return; }
      min = C.pageBefore(b, date);
      max = C.pageLimitAfter(b, date);
      existing = C.hasLog(b, date) ? b.logs[date] : null;
      const initial = existing !== null ? existing : min;
      wheelHost.textContent = '';
      wheel = mountWheel(wheelHost, min, max, initial, onPick);
      onPick(wheel.value);
      requestAnimationFrame(() => { if (wheel) wheel.set(wheel.value); });
      root.querySelectorAll('[data-day]').forEach((x) => x.classList.toggle('on', x.dataset.day === date));
      dateInput.value = date;
    };

    const setDate = (d) => {
      const b = findBook(id);
      if (!b) return;
      if (!C.isValidDateStr(d) || d > now || d < b.startDate) {
        err.textContent = `Pick a day between ${C.formatDate(b.startDate)} and today.`;
        dateInput.value = date;
        return;
      }
      date = d;
      err.textContent = '';
      build();
    };

    root.querySelectorAll('[data-day]').forEach((x) => x.addEventListener('click', () => setDate(x.dataset.day)));
    dateInput.addEventListener('change', () => setDate(dateInput.value));
    root.querySelectorAll('[data-step]').forEach((x) => x.addEventListener('click', () => {
      if (wheel) wheel.set(wheel.value + Number(x.dataset.step));
    }));
    root.querySelector('[data-goal]').addEventListener('click', () => {
      const b = findBook(id);
      if (b && wheel) wheel.set(min + b.dailyTarget);
    });
    input.addEventListener('change', () => {
      const p = C.toInt(input.value);
      if (p === null || !wheel) { input.value = wheel ? String(wheel.value) : ''; return; }
      wheel.set(p);
      if (p < min || p > max) err.textContent = `Choose a page from ${min} to ${max}.`;
    });

    root.querySelector('#log-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const before = findBook(id);
      if (!before || !wheel) { closeSheet(); return; }
      let v = wheel.sync();
      const typed = C.toInt(input.value);
      if (typed !== null && typed !== v) v = typed;
      try {
        const nb = C.logPage(before, date, v, { today: C.toDateStr() });
        const read = v - C.pageBefore(nb, date);
        closeSheet();
        commit(replaceBook(nb));
        if (nb.status === 'finished' && before.status !== 'finished') {
          celebrate(nb);
        } else {
          const st = C.computeStreaks(C.dailyTotals(state.books), C.toDateStr());
          toast(read > 0
            ? `Saved · ${C.plural(read, 'page')}${st.current > 1 ? ` · ${st.current}-day streak 🔥` : ''}`
            : 'Saved. Tomorrow is a fresh page.');
        }
      } catch (ex) {
        if (ex instanceof C.ValidationError) err.textContent = ex.message;
        else { console.error(ex); err.textContent = 'Something went wrong. Please try again.'; }
      }
    });

    build();
  });
}

/* ---------------------------- Celebration ---------------------------- */
function celebrate(book) {
  const el = $('#celebrate');
  el.innerHTML = V.celebrateHtml(book, C.toDateStr(), !reducedMotion);
  el.hidden = false;
  const btn = el.querySelector('button');
  if (btn) btn.focus();
}
function closeCelebrate() {
  const el = $('#celebrate');
  el.hidden = true;
  el.innerHTML = '';
}

/* ---------------------------- Backup ---------------------------- */
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function exportData() {
  const data = { app: 'Folio', exportedAt: new Date().toISOString(), ...state };
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `folio-backup-${today}.json`);
  saveSettings({ lastBackup: C.toDateStr() });
  toast('Backup saved to your downloads.');
}

async function importFile(file) {
  if (!file) return;
  if (file.size > 50000000) { toast('That file is too large to be a Folio backup.', 'error'); return; }
  let parsed;
  try { parsed = JSON.parse(await file.text()); } catch { toast('That file isn’t a valid backup.', 'error'); return; }
  if (!parsed || !Array.isArray(parsed.books)) { toast('That doesn’t look like a Folio backup.', 'error'); return; }
  const clean = C.sanitizeState(parsed, C.toDateStr());
  clean.settings = { ...clean.settings, reminderEnabled: state.settings.reminderEnabled };
  const skipped = parsed.books.length - clean.books.length;
  const notes = C.allNotes(clean.books).length;
  confirmSheet({
    title: 'Restore this backup?',
    body: `It has ${C.plural(clean.books.length, 'book')} and ${C.plural(notes, 'learning')}${skipped > 0 ? ` (${C.plural(skipped, 'damaged entry', 'damaged entries')} will be skipped)` : ''}. This replaces everything currently in Folio on this device.`,
    confirm: 'Restore',
    danger: true,
    onConfirm: () => { commit(clean); toast('Backup restored.'); go('#/today'); },
  });
}

/* ---------------------------- Reminders ---------------------------- */
async function setReminder(on) {
  if (!on) {
    saveSettings({ reminderEnabled: false });
    Rem.disable();
    toast('Reminders off.');
    return;
  }
  const res = await Rem.enable();
  if (res.permission !== 'granted') {
    saveSettings({ reminderEnabled: false });
    toast(res.permission === 'unsupported'
      ? 'This browser can’t show notifications — use the calendar option instead.'
      : 'Notifications weren’t allowed. You can still add a calendar reminder.', 'error', 6000);
    return;
  }
  saveSettings({ reminderEnabled: true });
  toast(`Reminders on for ${state.settings.reminderTime}. For a guaranteed alarm, add it to your calendar too.`, 'info', 5000);
  reminderTick();
}

function reminderTick() {
  if (state.settings.reminderEnabled) Rem.maybeNotify(C.reminderMeta(state, C.toDateStr())).catch(() => {});
}

/* ---------------------------- Events ---------------------------- */
document.addEventListener('click', (e) => {
  if (e.target && e.target.id === 'celebrate') { closeCelebrate(); return; }
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const { action, id, date, note } = el.dataset;
  switch (action) {
    case 'new-book': openBookForm(); break;
    case 'open-book': go(`#/book/${encodeURIComponent(id)}`); break;
    case 'log': openLogSheet(id, date); break;
    case 'edit-book': { const b = findBook(id); if (b) openBookForm(b); break; }
    case 'pause':
    case 'resume': {
      const b = findBook(id);
      if (!b) break;
      commit(replaceBook(C.setPaused(b, action === 'pause')));
      toast(action === 'pause' ? 'Paused. It’ll wait for you on the shelf.' : 'Welcome back! It’s on your desk.');
      break;
    }
    case 'delete-book': {
      const b = findBook(id);
      if (!b) break;
      const n = Object.keys(b.logs).length;
      const k = (b.notes || []).length;
      confirmSheet({
        title: 'Delete this book?',
        body: `“${b.title}”, its ${C.plural(n, 'log entry', 'log entries')} and ${C.plural(k, 'learning')} will be removed from this device. This can’t be undone.`,
        confirm: 'Delete',
        danger: true,
        onConfirm: () => { commit({ ...state, books: state.books.filter((x) => x.id !== id) }); toast('Book removed.'); go('#/shelf'); },
      });
      break;
    }
    case 'delete-log': {
      const b = findBook(id);
      if (!b || !C.hasLog(b, date)) break;
      confirmSheet({
        title: 'Remove this entry?',
        body: `The entry for ${C.formatDate(date, 'long')} will be removed. Other days stay as they are.`,
        confirm: 'Remove',
        danger: true,
        onConfirm: () => {
          const fresh = findBook(id);
          if (fresh) { commit(replaceBook(C.removeLog(fresh, date))); toast('Entry removed.'); }
        },
      });
      break;
    }
    case 'add-note': openNoteForm(id, null); break;
    case 'edit-note': openNoteForm(id, note); break;
    case 'delete-note': {
      const b = findBook(id);
      if (!b || !(b.notes || []).some((n) => n.id === note)) break;
      confirmSheet({
        title: 'Delete this learning?',
        body: 'It will be removed from this book. This can’t be undone.',
        confirm: 'Delete',
        danger: true,
        onConfirm: () => {
          const fresh = findBook(id);
          if (fresh) { commit(replaceBook(C.removeNote(fresh, note))); toast('Learning deleted.'); }
        },
      });
      break;
    }
    case 'expand-note': {
      const card = el.closest('.note');
      if (card) {
        card.classList.toggle('open');
        el.textContent = card.classList.contains('open') ? 'Show less' : 'Show more';
      }
      break;
    }
    case 'shelf-tab': shelfTab = el.dataset.tab || 'reading'; render(); break;
    case 'close-sheet': closeSheet(); break;
    case 'close-celebrate': closeCelebrate(); break;
    case 'toggle-theme': saveSettings({ theme: state.settings.theme === 'day' ? 'candle' : 'day' }); break;
    case 'export': exportData(); break;
    case 'reset':
      confirmSheet({
        title: 'Erase everything?',
        body: 'Every book, log and learning on this device will be deleted. Export a backup first if you might want them back.',
        confirm: 'Erase all',
        danger: true,
        onConfirm: () => {
          const fresh = C.defaultState();
          fresh.settings.theme = state.settings.theme;
          Rem.disable();
          learnQuery = '';
          commit(fresh);
          toast('All data erased.');
          go('#/today');
        },
      });
      break;
    case 'reminder-test':
      Rem.test().then((ok) => toast(ok ? 'Test sent — check your notifications.' : 'Couldn’t show a notification. Check Chrome’s site settings.', ok ? 'info' : 'error'));
      break;
    case 'download-ics': {
      const ics = C.buildIcs({ time: state.settings.reminderTime, startDate: C.toDateStr(), appUrl: appUrl() });
      downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), 'folio-daily-reading.ics');
      toast('Open the downloaded file to add the daily reminder to your calendar.', 'info', 5000);
      break;
    }
    case 'install':
      if (deferredInstall) {
        deferredInstall.prompt();
        deferredInstall.userChoice.catch(() => {}).finally(() => { deferredInstall = null; render(); });
      }
      break;
    default: break;
  }
});

// Live search on the Learnings tab — updates results only, so the keyboard stays open.
document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'learn-search') {
    learnQuery = e.target.value;
    const box = $('#learn-results');
    if (box) box.innerHTML = V.learningsResults(state, learnQuery);
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'rem-enabled') setReminder(t.checked);
  else if (t.id === 'rem-time') {
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(t.value)) {
      saveSettings({ reminderTime: t.value });
      toast(`Reminder time set to ${t.value}.`);
    }
  } else if (t.name === 'theme' && t.type === 'radio') {
    saveSettings({ theme: t.value === 'day' ? 'day' : 'candle' });
  } else if (t.id === 'import-file') {
    const f = t.files && t.files[0];
    t.value = '';
    importFile(f);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#celebrate').hidden) closeCelebrate();
});

window.addEventListener('hashchange', render);
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY || e.key === null) { state = store.load().state; render(); }
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (C.toDateStr() !== today) render();
    reminderTick();
  }
});
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstall = e;
  render();
});
window.addEventListener('appinstalled', () => {
  deferredInstall = null;
  render();
  toast('Folio installed. Find it on your home screen.');
});

/* ---------------------------- Start ---------------------------- */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker not registered', err));
}

render();

if (boot.recovered) toast('Your data was restored from the last backup copy.', 'info', 6000);
else if (boot.error === 'corrupt') toast('Saved data was damaged and couldn’t be read. A copy was kept.', 'error', 8000);
else if (boot.error === 'unavailable') toast('This browser is blocking storage — your data won’t be saved.', 'error', 8000);

Rem.syncMeta(C.reminderMeta(state, today)).catch(() => {});
if (state.settings.reminderEnabled) Rem.refreshPeriodic().catch(() => {});
reminderTick();
setInterval(() => {
  if (C.toDateStr() !== today) render();
  reminderTick();
}, 60 * 1000);
