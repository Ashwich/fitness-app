import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '../api/client';
import { getWorkoutHistory } from './workoutLogService';

/**
 * Every finished walk / run with its route. Saved to the account on the server (so it
 * survives a reinstall or a new phone) and cached on the phone so it opens instantly and
 * works offline; changes made offline go up on the next sync.
 * Entry: { id, kind, label, startedAt, elapsedSec, steps, km, kcal, paceSec, route, analysis, race, synced }
 *   kind      'walk' | 'run' | 'cycle'
 *   analysis  kilometre splits, moving / rest / paused time, stops (see cardioAnalysis.js)
 *   race      the distance goal set for it: { km, label, custom, reached, finishSec }
 */

const KEY = 'fitsera_cardio_history_v1';
// { owner: userId, lastPull: serverTime ms, deletes: [id] }
const META_KEY = 'fitsera_cardio_sync_v1';
const MAX = 1000;

let cache = null;
let meta = null;
const listeners = new Set();

export function onCardioHistoryChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const sortNewest = (list) => list.slice().sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));

async function write(list) {
  cache = sortNewest(list).slice(0, MAX);
  await AsyncStorage.setItem(KEY, JSON.stringify(cache)).catch(() => {});
  listeners.forEach((fn) => fn(cache));
  return cache;
}

async function getMeta() {
  if (meta) return meta;
  try {
    meta = JSON.parse((await AsyncStorage.getItem(META_KEY)) || 'null') || {};
  } catch {
    meta = {};
  }
  meta.deletes = meta.deletes || [];
  return meta;
}
const saveMeta = () => AsyncStorage.setItem(META_KEY, JSON.stringify(meta)).catch(() => {});

async function load() {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      cache = JSON.parse(raw) || [];
      return cache;
    }
  } catch {
    // Start fresh.
  }
  // First run: bring in walks / runs already in the on-phone workout log.
  const old = (await getWorkoutHistory().catch(() => []))
    .filter((w) => w?.cardio)
    .map((w, i) => {
      const c = w.cardio;
      const startedAt = new Date(`${w.date}T12:00:00`).getTime() - i;
      return {
        id: `old_${startedAt}`,
        kind: c.kind || 'walk',
        label: w.dayName || ({ run: 'Run', cycle: 'Ride' }[c.kind] || 'Walk'),
        startedAt,
        elapsedSec: c.seconds || (w.durationMin || 0) * 60,
        steps: c.steps || 0,
        km: c.km || 0,
        kcal: c.kcal || w.kcal || 0,
        paceSec: c.km > 0.2 && c.seconds ? Math.round(c.seconds / c.km) : null,
        route: c.route || [],
        synced: false,
      };
    });
  return write(old);
}

/** Newest first, from the phone; a sync with the server runs in the background. */
export async function getCardioHistory() {
  const list = await load();
  syncCardio().catch(() => {});
  return list;
}

export async function addCardio(activity) {
  if (!activity) return null;
  const entry = {
    id: `c_${activity.startedAt || Date.now()}`,
    kind: activity.kind || 'walk',
    label: activity.label || ({ run: 'Run', cycle: 'Ride' }[activity.kind] || 'Walk'),
    startedAt: activity.startedAt || Date.now(),
    elapsedSec: activity.elapsedSec || 0,
    steps: activity.steps || 0,
    km: activity.km || 0,
    kcal: activity.kcal || 0,
    paceSec: activity.paceSec || null,
    route: activity.route || [],
    analysis: activity.analysis || null,
    race: activity.race || null,
    synced: false,
  };
  const list = (await load()).filter((x) => x.id !== entry.id);
  await write([entry, ...list]);
  syncCardio().catch(() => {});
  return entry;
}

export async function deleteCardio(id) {
  const list = await load();
  const m = await getMeta();
  if (!m.deletes.includes(id)) m.deletes.push(id);
  await saveMeta();
  await write(list.filter((x) => x.id !== id));
  syncCardio().catch(() => {});
  return cache;
}

export async function getCardio(id) {
  return (await load()).find((x) => x.id === id) || null;
}

/* ------------------------------------------------------------------- sync */

const unwrap = (res) => {
  const d = res?.data;
  return d && typeof d === 'object' && 'data' in d ? d.data : d;
};
const upload = ({ synced, ...a }) => a;

let syncing = null;
let lastSyncAt = 0;

/**
 * Pull what changed on the server (other phone, reinstall), then send what this phone has
 * that the server doesn't, then pending deletes. Safe to call often.
 */
export function syncCardio({ force = false } = {}) {
  if (syncing) return syncing;
  if (!force && Date.now() - lastSyncAt < 20000) return Promise.resolve(cache);
  syncing = doSync()
    .then((r) => {
      lastSyncAt = Date.now();
      return r;
    })
    .finally(() => {
      syncing = null;
    });
  return syncing;
}

async function doSync() {
  let list = await load();
  const m = await getMeta();

  // Pull. Another account on this phone: start from that account's own history.
  const first = unwrap(await apiClient.get('/cardio/activities', { params: m.lastPull ? { since: m.lastPull } : {} }));
  let pulled = first;
  if (m.owner && first?.userId && m.owner !== first.userId) {
    list = [];
    m.deletes = [];
    pulled = unwrap(await apiClient.get('/cardio/activities'));
  }
  if (pulled?.userId) m.owner = pulled.userId;
  const byId = new Map(list.map((a) => [a.id, a]));
  for (const item of pulled?.items || []) {
    if (item.deleted) {
      byId.delete(item.id);
    } else if (!m.deletes.includes(item.id)) {
      const { updatedAt, ...rest } = item;
      byId.set(item.id, { ...keepLocal(byId.get(item.id), rest), synced: true });
    }
  }
  if (pulled?.serverTime) m.lastPull = pulled.serverTime - 5000;
  await saveMeta();
  list = await write([...byId.values()]);

  // Push what the server doesn't have yet, a few at a time (routes can be big).
  const pending = list.filter((a) => !a.synced);
  for (let i = 0; i < pending.length; i += 10) {
    const batch = pending.slice(i, i + 10);
    const out = unwrap(await apiClient.put('/cardio/activities', { items: batch.map(upload) }));
    const ok = new Set(out?.saved || batch.map((a) => a.id));
    list = list.map((a) => (ok.has(a.id) ? { ...a, synced: true } : a));
  }
  if (pending.length) list = await write(list);

  // Deletes made on this phone.
  for (const id of [...m.deletes]) {
    await apiClient.delete(`/cardio/activities/${encodeURIComponent(id)}`);
    m.deletes = m.deletes.filter((x) => x !== id);
    await saveMeta();
  }
  return list;
}

const points = (route) => (route || []).reduce((n, seg) => n + (seg?.length || 0), 0);

/**
 * What the phone knows that an older server doesn't keep: the ride kind, the splits /
 * rests, the distance goal, and the full route (older servers cut long routes short).
 */
function keepLocal(mine, server) {
  if (!mine) return server;
  const out = { ...server };
  if (mine.kind === 'cycle' && server.kind !== 'cycle') {
    out.kind = 'cycle';
    out.label = mine.label;
  }
  if (!server.analysis && mine.analysis) out.analysis = mine.analysis;
  if (!server.race && mine.race) out.race = mine.race;
  if (points(mine.route) > points(server.route)) out.route = mine.route;
  return out;
}

/** Totals for a list: { count, km, kcal, sec, steps }. */
export const cardioTotals = (list) =>
  (list || []).reduce(
    (t, a) => ({
      count: t.count + 1,
      km: t.km + (a.km || 0),
      kcal: t.kcal + (a.kcal || 0),
      sec: t.sec + (a.elapsedSec || 0),
      steps: t.steps + (a.steps || 0),
    }),
    { count: 0, km: 0, kcal: 0, sec: 0, steps: 0 },
  );
