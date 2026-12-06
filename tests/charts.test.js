/* Automatic checks that every chart draws cleanly (no broken numbers). */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core.js';
import { ring, barChart, burnupChart, heatmapSvg, candleSvg, sealSvg } from '../js/charts.js';

const TODAY = '2026-12-06';
const clean = (svg) => {
  assert.equal(typeof svg, 'string');
  assert.ok(svg.startsWith('<svg'), 'should be an SVG');
  assert.ok(!/NaN|Infinity|undefined/.test(svg), svg.slice(0, 300));
  return svg;
};
const book = (over = {}) => C.createBook(
  { title: 'Chart Book', totalPages: 300, dailyTarget: 20, startDate: '2026-12-01', ...over },
  { today: TODAY, id: 'c1', now: 0 },
);

test('ring clamps and handles bad input', () => {
  assert.match(clean(ring(150)), /stroke-dashoffset="0"/);
  assert.ok(!clean(ring('x')).includes('ring-fill'));
  assert.ok(!clean(ring(-20)).includes('ring-fill'));
  clean(ring(42.5, { sub: '120 / 300' }));
});

test('bar chart: empty, all zeros, escaping and goal highlighting', () => {
  clean(barChart([]));
  clean(barChart([{ label: 'M', value: 0 }, { label: 'T', value: 0 }], { target: 0 }));
  const svg = clean(barChart([{ label: '<b>', value: 12 }, { label: 'T', value: 30 }], { target: 20 }));
  assert.ok(svg.includes('&lt;b&gt;'));
  assert.ok(!svg.includes('<b>'));
  assert.ok(svg.includes('class="bar met"'));
  assert.ok(svg.includes('goal 20'));
});

test('progress chart: new, in progress, finished and very long books', () => {
  clean(burnupChart(book(), TODAY));
  clean(burnupChart(book({ startDate: TODAY }), TODAY));
  let b = C.logPage(book(), '2026-12-02', 50, { today: TODAY });
  b = C.logPage(b, '2026-12-04', 90, { today: TODAY });
  const svg = clean(burnupChart(b, TODAY));
  assert.ok(svg.includes('line-idle'));
  const fin = C.logPage(book(), '2026-12-03', 300, { today: TODAY });
  assert.ok(!clean(burnupChart(fin, TODAY)).includes('line-idle'));
  clean(burnupChart(book({ totalPages: 20000, dailyTarget: 1 }), TODAY));
  clean(burnupChart(book({ totalPages: 1, dailyTarget: 1 }), TODAY));
});

test('heatmap draws every day of 20 weeks', () => {
  const empty = clean(heatmapSvg(C.heatmapWeeks({}, TODAY, 20)));
  assert.equal((empty.match(/<rect class="hm /g) || []).length, 140);
  const busy = clean(heatmapSvg(C.heatmapWeeks({ '2026-12-06': 40, '2026-12-01': 10 }, TODAY, 20)));
  assert.ok(busy.includes('hm l4'));
});

test('candle and wax seal', () => {
  const out = clean(candleSvg(0));
  assert.ok(out.includes('smoke'));
  assert.ok(!out.includes('class="flame"'));
  assert.ok(clean(candleSvg(10)).includes('class="flame"'));
  clean(candleSvg(500));
  assert.ok(clean(sealSvg(40)).includes('seal-wax'));
});
