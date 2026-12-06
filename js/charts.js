/* Folio · charts.js — hand-drawn SVG infographics (no libraries, works offline). */
import { escapeHtml as esc, dayIndex, fromDayIndex, sortedLogDates, formatDate } from './core.js';

const num = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : 0);

/* Progress ring */
export function ring(pct, { size = 120, stroke = 10, label, sub = '' } = {}) {
  const p = Math.max(0, Math.min(100, Number(pct) || 0));
  const c = size / 2;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const text = label ?? `${Math.round(p)}%`;
  const fs = num(size * (sub ? 0.2 : 0.24));
  return `<svg class="ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${esc(text)}${sub ? `, ${esc(sub)}` : ''}">`
    + `<circle class="ring-track" cx="${c}" cy="${c}" r="${num(r)}" stroke-width="${stroke}" fill="none"/>`
    + (p > 0
      ? `<circle class="ring-fill" cx="${c}" cy="${c}" r="${num(r)}" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${num(circ)}" stroke-dashoffset="${num(circ * (1 - p / 100))}" transform="rotate(-90 ${c} ${c})"/>`
      : '')
    + `<text class="ring-label" x="${c}" y="${num(sub ? c - fs * 0.2 : c)}" font-size="${fs}" text-anchor="middle" dominant-baseline="central">${esc(text)}</text>`
    + (sub ? `<text class="ring-sub" x="${c}" y="${num(c + fs * 0.8)}" font-size="${num(fs * 0.52)}" text-anchor="middle" dominant-baseline="central">${esc(sub)}</text>` : '')
    + '</svg>';
}

/* Daily bars with a dashed goal line */
export function barChart(series, { target = 0, height = 170 } = {}) {
  const W = 340;
  const H = height;
  const L = 10;
  const R = 10;
  const T = 18;
  const B = 24;
  if (!Array.isArray(series) || series.length === 0) return `<svg class="chart" viewBox="0 0 ${W} ${H}"></svg>`;
  const goal = Math.max(0, Number(target) || 0);
  const vals = series.map((s) => Math.max(0, Number(s.value) || 0));
  const max = Math.max(1, goal, ...vals);
  const ih = H - T - B;
  const slot = (W - L - R) / series.length;
  const bw = Math.max(2, slot * 0.62);
  const y = (v) => H - B - (v / max) * ih;
  let out = `<svg class="chart bar-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pages read per day">`;
  out += `<line class="axis" x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}"/>`;
  series.forEach((s, i) => {
    const v = vals[i];
    const x = L + i * slot + (slot - bw) / 2;
    const top = y(v);
    const met = goal > 0 && v >= goal;
    out += `<g><title>${esc(s.title || s.label)}: ${v} pages</title>`;
    if (v > 0) {
      out += `<rect class="bar${met ? ' met' : ''}" x="${num(x)}" y="${num(top)}" width="${num(bw)}" height="${num(Math.max(H - B - top, 2))}" rx="3"/>`;
      if (series.length <= 16) out += `<text class="bar-val" x="${num(x + bw / 2)}" y="${num(top - 4)}" text-anchor="middle">${v}</text>`;
    } else {
      out += `<rect class="bar empty" x="${num(x)}" y="${num(H - B - 2)}" width="${num(bw)}" height="2" rx="1"/>`;
    }
    out += `<text class="bar-label${s.highlight ? ' today' : ''}" x="${num(x + bw / 2)}" y="${H - 8}" text-anchor="middle">${esc(s.label)}</text></g>`;
  });
  if (goal > 0) {
    const gy = num(y(goal));
    out += `<line class="goal-line" x1="${L}" y1="${gy}" x2="${W - R}" y2="${gy}"/>`;
    out += `<text class="goal-tag" x="${W - R}" y="${num(gy - 4)}" text-anchor="end">goal ${goal}</text>`;
  }
  return `${out}</svg>`;
}

/* Your progress vs. the plan, from start to finish */
export function burnupChart(book, today) {
  const W = 340;
  const H = 190;
  const L = 40;
  const R = 14;
  const T = 14;
  const B = 26;
  const total = book.totalPages;
  const x0 = dayIndex(book.startDate) - 1;
  const tIdx = dayIndex(today);
  const dates = sortedLogDates(book);
  const planEnd = x0 + Math.max(1, Math.ceil((total - book.startPage) / book.dailyTarget));
  const finIdx = book.status === 'finished' && book.finishedDate ? dayIndex(book.finishedDate) : null;
  const lastLog = dates.length ? dayIndex(dates[dates.length - 1]) : x0;
  const x1 = Math.max(planEnd, finIdx ?? tIdx, lastLog, x0 + 1);
  const X = (i) => L + ((i - x0) / (x1 - x0)) * (W - L - R);
  const Y = (p) => H - B - (p / total) * (H - T - B);
  const P = (i, p) => `${num(X(i))},${num(Y(p))}`;

  let out = `<svg class="chart burnup" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pages read compared with your plan">`;
  for (const f of [0, 0.5, 1]) {
    const gy = num(Y(total * f));
    out += `<line class="grid" x1="${L}" y1="${gy}" x2="${W - R}" y2="${gy}"/>`;
    out += `<text class="grid-label" x="${L - 6}" y="${gy}" text-anchor="end" dominant-baseline="middle">${Math.round(total * f)}</text>`;
  }
  if (tIdx > x0 && tIdx <= x1) {
    const tx = num(X(tIdx));
    out += `<line class="today-line" x1="${tx}" y1="${T}" x2="${tx}" y2="${H - B}"/>`;
  }
  const plan = [P(x0, book.startPage), P(planEnd, total)];
  if (x1 > planEnd) plan.push(P(x1, total));
  out += `<polyline class="line-plan" points="${plan.join(' ')}"/>`;

  const pts = [[x0, book.startPage], ...dates.map((d) => [dayIndex(d), book.logs[d]])];
  const [lx, lp] = pts[pts.length - 1];
  const line = pts.map(([i, p]) => P(i, p)).join(' ');
  out += `<polygon class="area-actual" points="${line} ${P(lx, 0)} ${P(x0, 0)}"/>`;
  out += `<polyline class="line-actual" points="${line}"/>`;
  if (book.status !== 'finished' && tIdx > lx) out += `<polyline class="line-idle" points="${P(lx, lp)} ${P(tIdx, lp)}"/>`;
  out += `<circle class="dot" cx="${num(X(lx))}" cy="${num(Y(lp))}" r="4"/>`;
  out += `<text class="x-label" x="${L}" y="${H - 8}">${esc(formatDate(fromDayIndex(x0 + 1), 'short'))}</text>`;
  out += `<text class="x-label" x="${W - R}" y="${H - 8}" text-anchor="end">${esc(formatDate(fromDayIndex(x1), 'short'))}</text>`;
  return `${out}</svg>`;
}

/* Reading calendar (GitHub-style heatmap) */
export function heatmapSvg(weeks) {
  const cell = 12;
  const gap = 3;
  const step = cell + gap;
  const top = 14;
  const W = weeks.length * step;
  const H = top + 7 * step;
  let max = 0;
  for (const col of weeks) for (const c of col) if (!c.future && c.pages > max) max = c.pages;
  let out = `<svg class="heatmap" viewBox="0 0 ${W} ${H}" role="img" aria-label="Reading calendar for the last ${weeks.length} weeks">`;
  let prevMonth = null;
  weeks.forEach((col, w) => {
    const month = col[0].date.slice(0, 7);
    if (month !== prevMonth) {
      const roomy = w > 0 || (weeks[2] && weeks[2][0].date.slice(0, 7) === month);
      if (roomy && w < weeks.length - 1) {
        out += `<text class="hm-month" x="${w * step}" y="9">${esc(formatDate(col[0].date, 'month'))}</text>`;
      }
      prevMonth = month;
    }
    col.forEach((c, d) => {
      let level = 'fut';
      if (!c.future) level = c.pages <= 0 ? 'l0' : `l${Math.min(4, Math.max(1, Math.ceil((c.pages / max) * 4)))}`;
      out += `<rect class="hm ${level}" x="${w * step}" y="${top + d * step}" width="${cell}" height="${cell}" rx="3"><title>${esc(formatDate(c.date, 'weekday'))}: ${c.pages} pages</title></rect>`;
    });
  });
  return `${out}</svg>`;
}

/* The streak candle — lit and growing with your streak, smoking when out */
export function candleSvg(streak) {
  const n = Math.max(0, Number(streak) || 0);
  const lit = n > 0;
  const s = num(Math.min(1.6, 0.85 + n / 25));
  const flame = lit
    ? '<path class="flame" d="M32 8 C41 21 43 31 32 44 C21 31 23 21 32 8 Z"/><path class="flame-core" d="M32 24 C36 30 36 36 32 43 C28 36 28 30 32 24 Z"/>'
    : '<path class="smoke" d="M32 40 C28 32 36 28 32 20 C29 14 34 10 32 4" fill="none"/>';
  return `<svg class="candle${lit ? ' lit' : ''}" viewBox="0 0 64 110" aria-hidden="true">`
    + (lit ? '<circle class="candle-glow" cx="32" cy="30" r="28"/>' : '')
    + `<g transform="translate(32 44) scale(${s}) translate(-32 -44)">${flame}</g>`
    + '<line class="wick" x1="32" y1="42" x2="32" y2="50"/>'
    + '<rect class="wax" x="21" y="49" width="22" height="50" rx="3"/>'
    + '<path class="drip" d="M24 49 v10 a2.5 2.5 0 0 0 5 0 v-10 z"/>'
    + '<ellipse class="holder" cx="32" cy="100" rx="26" ry="6"/>'
    + '</svg>';
}

/* Red wax seal for finished books */
export function sealSvg(size = 110, letter = 'F') {
  const pts = [];
  const n = 36;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    const r = i % 2 ? 44 : 48;
    pts.push(`${num(50 + r * Math.cos(a))},${num(50 + r * Math.sin(a))}`);
  }
  return `<svg class="seal" viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true">`
    + `<polygon class="seal-wax" points="${pts.join(' ')}"/>`
    + '<circle class="seal-ring" cx="50" cy="50" r="34" fill="none"/>'
    + '<circle class="seal-ring" cx="50" cy="50" r="29" fill="none"/>'
    + `<text class="seal-text" x="50" y="51" text-anchor="middle" dominant-baseline="central">${esc(letter)}</text>`
    + '</svg>';
}
