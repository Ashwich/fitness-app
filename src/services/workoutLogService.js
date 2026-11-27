/**
 * Per-set workout logging, kept on the device.
 *  - the in-progress session is saved after every change, so closing the app mid-workout
 *    doesn't lose what was lifted
 *  - finished workouts go into a history list, used for "last time" hints
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const ACTIVE_KEY = 'fitsera_workout_active_v1';
const HISTORY_KEY = 'fitsera_workout_history_v1';
const MAX_HISTORY = 200;

export const exerciseKey = (ex) =>
  String(ex?.exerciseId || ex?.id || ex?.catalogName || ex?.name || '').toLowerCase();

/** Session shape: { day, startedAt, done: number[], sets: { [index]: [{ weight, reps, done }] } } */
export async function saveActiveSession(session) {
  try {
    if (!session) await AsyncStorage.removeItem(ACTIVE_KEY);
    else await AsyncStorage.setItem(ACTIVE_KEY, JSON.stringify(session));
  } catch {
    /* non-fatal */
  }
}

export async function loadActiveSession() {
  try {
    const raw = await AsyncStorage.getItem(ACTIVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    // Don't resurrect a session from a previous day.
    if (s?.startedAt && Date.now() - s.startedAt > 12 * 3600 * 1000) {
      await AsyncStorage.removeItem(ACTIVE_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

export async function getWorkoutHistory() {
  try {
    const raw = await AsyncStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/** Store a finished workout: { date, dayName, planName, durationMin, exercises: [{ key, name, done, sets }] } */
export async function saveWorkoutLog(entry) {
  const history = await getWorkoutHistory();
  history.unshift(entry);
  await AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(0, MAX_HISTORY))).catch(() => {});
}

/** { [exerciseKey]: sets[] } from the most recent workout that logged each exercise. */
export async function getLastSetsMap() {
  const history = await getWorkoutHistory();
  const out = {};
  for (const w of history) {
    for (const ex of w.exercises || []) {
      const logged = (ex.sets || []).filter((s) => s.weight || s.reps);
      if (ex.key && !out[ex.key] && logged.length) out[ex.key] = logged;
    }
  }
  return out;
}

/** Total weight × reps across completed sets. */
export const volumeOf = (sets = []) =>
  sets.reduce((t, s) => t + (s.done ? (Number(s.weight) || 0) * (Number(s.reps) || 0) : 0), 0);

/** Calories from workouts logged on 'YYYY-MM-DD'. */
export async function workoutKcalOn(iso) {
  const history = await getWorkoutHistory();
  return history.filter((w) => w.date === iso).reduce((t, w) => t + (Number(w.kcal) || 0), 0);
}
