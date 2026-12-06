/* Folio · notify.js — daily reading reminders.
   1) While Folio is open (or in the background on Android), it checks every minute.
   2) If installed on Android Chrome, it also asks Chrome for background checks a few times a day.
   The service worker reads a tiny status note written here, so it knows if today is logged. */
import { shouldRemind, toDateStr } from './core.js';

const META_CACHE = 'folio-meta';
const META_FILE = '__folio_reminder.json';
const SYNC_TAG = 'folio-reminder';

export const supported = () => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
export const permission = () => (supported() ? Notification.permission : 'unsupported');
export const backgroundSupported = () => 'serviceWorker' in navigator && 'PeriodicSyncManager' in window;

async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(() => resolve(null), 4000)),
    ]);
  } catch {
    return null;
  }
}

const metaUrl = (reg) => new URL(META_FILE, reg ? reg.scope : document.baseURI).href;

async function readMeta(reg) {
  try {
    const cache = await caches.open(META_CACHE);
    const res = await cache.match(metaUrl(reg));
    return res ? await res.json() : {};
  } catch {
    return {};
  }
}

async function writeMeta(reg, meta) {
  try {
    const cache = await caches.open(META_CACHE);
    await cache.put(metaUrl(reg), new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
  } catch {
    /* storage unavailable — reminders simply won't fire in the background */
  }
}

/** Keep the service worker's status note in sync with the app. */
export async function syncMeta(meta) {
  if (!('caches' in window)) return;
  const reg = await registration();
  const prev = await readMeta(reg);
  await writeMeta(reg, { ...meta, lastNotified: prev.lastNotified ?? null });
}

async function registerPeriodic() {
  const reg = await registration();
  if (!reg || !('periodicSync' in reg)) return false;
  try {
    const status = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (status.state !== 'granted') return false;
    await reg.periodicSync.register(SYNC_TAG, { minInterval: 4 * 60 * 60 * 1000 });
    return true;
  } catch {
    return false;
  }
}

/** Ask for permission (only when the user turns reminders on). */
export async function enable() {
  if (!supported()) return { permission: 'unsupported', periodic: false };
  let p = Notification.permission;
  if (p === 'default') {
    try { p = await Notification.requestPermission(); } catch { p = 'denied'; }
  }
  const periodic = p === 'granted' ? await registerPeriodic() : false;
  return { permission: p, periodic };
}

export async function refreshPeriodic() {
  if (supported() && Notification.permission === 'granted') return registerPeriodic();
  return false;
}

export async function disable() {
  const reg = await registration();
  try {
    if (reg && 'periodicSync' in reg) await reg.periodicSync.unregister(SYNC_TAG);
  } catch {
    /* nothing to undo */
  }
}

export async function show(title, body) {
  if (!supported() || Notification.permission !== 'granted') return false;
  const reg = await registration();
  if (!reg) return false;
  try {
    await reg.showNotification(title, {
      body,
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: 'folio-reminder',
      renotify: true,
      vibrate: [80, 40, 80],
    });
    return true;
  } catch {
    return false;
  }
}

export function test() {
  return show('Folio', 'Reminders are working. See you at reading time! 📖');
}

let checking = false;

/** Called every minute by the app; notifies at most once per day. */
export async function maybeNotify(meta) {
  if (checking || !supported() || Notification.permission !== 'granted') return;
  checking = true;
  try {
    const reg = await registration();
    const prev = await readMeta(reg);
    const now = new Date();
    if (shouldRemind({ ...meta, now, lastNotified: prev.lastNotified ?? null })) {
      const body = meta.activeCount === 1
        ? 'Your book is waiting. Log where you stop today.'
        : `${meta.activeCount} books are waiting. Log where you stop today.`;
      const ok = await show('Folio · Time to read', body);
      if (ok) await writeMeta(reg, { ...meta, lastNotified: toDateStr(now) });
    }
  } finally {
    checking = false;
  }
}
