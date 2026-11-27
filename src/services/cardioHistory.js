import AsyncStorage from '@react-native-async-storage/async-storage';
import { getWorkoutHistory } from './workoutLogService';

/**
 * Every finished walk / run with its route, kept on the phone, so old activities can be
 * opened again on the map and shared or saved as an image.
 * Entry: { id, kind, label, startedAt, elapsedSec, steps, km, kcal, paceSec, route }
 */

const KEY = 'fitsera_cardio_history_v1';
const MAX = 500;

let cache = null;
const listeners = new Set();

export function onCardioHistoryChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function write(list) {
  cache = list.slice(0, MAX);
  await AsyncStorage.setItem(KEY, JSON.stringify(cache)).catch(() => {});
  listeners.forEach((fn) => fn(cache));
  return cache;
}

/** Newest first. The first time, walks / runs already in the workout log are brought in. */
export async function getCardioHistory() {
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
  const old = (await getWorkoutHistory().catch(() => []))
    .filter((w) => w?.cardio)
    .map((w, i) => {
      const c = w.cardio;
      const startedAt = new Date(`${w.date}T12:00:00`).getTime() - i;
      return {
        id: `old_${startedAt}`,
        kind: c.kind || 'walk',
        label: w.dayName || (c.kind === 'run' ? 'Run' : 'Walk'),
        startedAt,
        elapsedSec: c.seconds || (w.durationMin || 0) * 60,
        steps: c.steps || 0,
        km: c.km || 0,
        kcal: c.kcal || w.kcal || 0,
        paceSec: c.km > 0.2 && c.seconds ? Math.round(c.seconds / c.km) : null,
        route: c.route || [],
      };
    });
  return write(old);
}

export async function addCardio(activity) {
  if (!activity) return null;
  const entry = {
    id: `c_${activity.startedAt || Date.now()}`,
    kind: activity.kind || 'walk',
    label: activity.label || (activity.kind === 'run' ? 'Run' : 'Walk'),
    startedAt: activity.startedAt || Date.now(),
    elapsedSec: activity.elapsedSec || 0,
    steps: activity.steps || 0,
    km: activity.km || 0,
    kcal: activity.kcal || 0,
    paceSec: activity.paceSec || null,
    route: activity.route || [],
  };
  const list = (await getCardioHistory()).filter((x) => x.id !== entry.id);
  await write([entry, ...list]);
  return entry;
}

export async function deleteCardio(id) {
  const list = await getCardioHistory();
  return write(list.filter((x) => x.id !== id));
}

export async function getCardio(id) {
  return (await getCardioHistory()).find((x) => x.id === id) || null;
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
