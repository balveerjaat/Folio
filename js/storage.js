/* Folio · storage.js
   Saves to Chrome's localStorage on this device. Keeps the previous good save as a
   backup copy, recovers from damaged data, and never crashes if storage is blocked. */
import { sanitizeState, defaultState, toDateStr } from './core.js';

export const STORAGE_KEY = 'folio.state.v1';
export const BACKUP_KEY = 'folio.state.v1.backup';

function defaultBackend() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

export function createStore(backend = defaultBackend()) {
  function load() {
    if (!backend) return { state: defaultState(), error: 'unavailable' };
    let raw;
    try { raw = backend.getItem(STORAGE_KEY); } catch { return { state: defaultState(), error: 'unavailable' }; }
    if (raw === null || raw === undefined) return { state: defaultState(), fresh: true };
    try {
      return { state: sanitizeState(JSON.parse(raw), toDateStr()) };
    } catch {
      // Keep the damaged text so nothing is ever silently lost, then try the backup copy.
      try { backend.setItem(`folio.corrupt.${Date.now()}`, raw); } catch { /* storage full */ }
      try {
        const bak = backend.getItem(BACKUP_KEY);
        if (bak) return { state: sanitizeState(JSON.parse(bak), toDateStr()), recovered: true };
      } catch { /* backup also unreadable */ }
      return { state: defaultState(), error: 'corrupt' };
    }
  }

  function save(state) {
    if (!backend) return false;
    let json;
    try { json = JSON.stringify(state); } catch { return false; }
    try {
      const prev = backend.getItem(STORAGE_KEY);
      if (prev && prev !== json) backend.setItem(BACKUP_KEY, prev);
    } catch { /* the backup copy is best-effort */ }
    try {
      backend.setItem(STORAGE_KEY, json);
      return true;
    } catch {
      return false;
    }
  }

  return { load, save };
}
