/* Automatic checks for saving, loading and recovering data. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/core.js';
import { createStore, STORAGE_KEY, BACKUP_KEY } from '../js/storage.js';

function memBackend() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
    map: m,
  };
}

const TODAY = '2026-12-06';
const sampleState = (title = 'Meditations') => {
  let b = C.createBook({ title, totalPages: 300, dailyTarget: 20, startDate: '2026-12-01' }, { today: TODAY, id: 'b1', now: 1000 });
  b = C.logPage(b, '2026-12-01', 20, { today: TODAY, now: 2000 });
  return { ...C.defaultState(), books: [b] };
};

test('fresh start returns an empty library', () => {
  const r = createStore(memBackend()).load();
  assert.equal(r.fresh, true);
  assert.deepEqual(r.state, C.defaultState());
});

test('save then load returns exactly the same data', () => {
  const store = createStore(memBackend());
  const state = sampleState();
  assert.equal(store.save(state), true);
  const r = store.load();
  assert.equal(r.error, undefined);
  assert.deepEqual(r.state, state);
});

test('damaged data is kept aside and the previous save is recovered', () => {
  const mem = memBackend();
  const store = createStore(mem);
  const a = sampleState('First');
  const b = sampleState('Second');
  store.save(a);
  store.save(b);
  assert.ok(mem.getItem(BACKUP_KEY));
  mem.setItem(STORAGE_KEY, '{broken json');
  const r = store.load();
  assert.equal(r.recovered, true);
  assert.deepEqual(r.state, a);
  assert.ok([...mem.map.keys()].some((k) => k.startsWith('folio.corrupt.')));
});

test('damaged data with no backup starts empty but reports it', () => {
  const mem = memBackend();
  mem.setItem(STORAGE_KEY, 'not json at all');
  const r = createStore(mem).load();
  assert.equal(r.error, 'corrupt');
  assert.deepEqual(r.state, C.defaultState());
});

test('full storage makes save return false instead of crashing', () => {
  const backend = {
    getItem: () => null,
    setItem: () => { throw new Error('QuotaExceededError'); },
  };
  assert.equal(createStore(backend).save(sampleState()), false);
});

test('blocked storage loads safely', () => {
  const backend = {
    getItem: () => { throw new Error('SecurityError'); },
    setItem: () => { throw new Error('SecurityError'); },
  };
  const store = createStore(backend);
  const r = store.load();
  assert.equal(r.error, 'unavailable');
  assert.deepEqual(r.state, C.defaultState());
  assert.equal(store.save(sampleState()), false);
});

test('no storage at all is handled', () => {
  const store = createStore(null);
  assert.equal(store.load().error, 'unavailable');
  assert.equal(store.save(sampleState()), false);
});
