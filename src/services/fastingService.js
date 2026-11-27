import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

/**
 * Intermittent fasting: a plan (16:8 and friends), the fast running now, and past fasts.
 * Kept on the phone. A "fast complete" reminder is scheduled with the other reminders
 * (notificationService asks fastingReminders() whenever it re-plans).
 */
const KEY = 'fitsera_fasting_v1';
const HISTORY_MAX = 120;

export const FASTING_PLANS = [
  { id: '12:12', fastH: 12, label: '12:12', level: 'Beginner', note: 'Overnight fast. An easy first step.' },
  { id: '14:10', fastH: 14, label: '14:10', level: 'Beginner', note: 'Skip late-night snacks, eat a little later.' },
  { id: '16:8', fastH: 16, label: '16:8', level: 'Most popular', note: 'Eat within 8 hours, e.g. 12 pm – 8 pm.' },
  { id: '18:6', fastH: 18, label: '18:6', level: 'Intermediate', note: 'Two meals in a 6-hour window.' },
  { id: '20:4', fastH: 20, label: '20:4', level: 'Advanced', note: 'One big meal and a snack.' },
  { id: 'omad', fastH: 23, label: 'OMAD', level: 'Advanced', note: 'One meal a day. Not for beginners.' },
];

export const planById = (id) => FASTING_PLANS.find((p) => p.id === id) || FASTING_PLANS[2];

/**
 * What tends to happen during a fast (hours since the last meal). Rough, individual
 * timings vary; worded so it doesn't promise more than the evidence does.
 */
export const FAST_STAGES = [
  { fromH: 0, title: 'Digesting', text: 'Your last meal is being digested and used for energy.' },
  { fromH: 4, title: 'Blood sugar settles', text: 'Insulin drops back to its resting level.' },
  { fromH: 12, title: 'Using stored fat', text: 'With glycogen running low, your body leans more on fat.' },
  { fromH: 16, title: 'Deeper fat burning', text: 'More fat is used for fuel. Keep sipping water.' },
  { fromH: 20, title: 'Long fast', text: 'Break it gently: protein, vegetables, not a feast.' },
];

const empty = { planId: '16:8', active: null, history: [], remind: true };

let cache = null;
const listeners = new Set();

export async function getFasting() {
  if (cache) return cache;
  try {
    cache = { ...empty, ...JSON.parse((await AsyncStorage.getItem(KEY)) || '{}') };
  } catch {
    cache = { ...empty };
  }
  return cache;
}

async function save(next) {
  cache = next;
  await AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  listeners.forEach((fn) => fn(next));
  try {
    require('./notificationService').remindersChanged();
  } catch {
    // Reminders unavailable (Expo Go).
  }
  return next;
}

export function onFastingChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function setFastingPlan(planId) {
  const s = await getFasting();
  const plan = planById(planId);
  // A fast in progress keeps running, aiming at the new plan's length.
  return save({ ...s, planId: plan.id, active: s.active ? { ...s.active, targetH: plan.fastH } : null });
}

export async function setFastingReminder(remind) {
  return save({ ...(await getFasting()), remind: !!remind });
}

/** Start a fast now, or at `startAt` (ms) if they forgot to tap when they finished eating. */
export async function startFast(startAt = Date.now()) {
  const s = await getFasting();
  const plan = planById(s.planId);
  return save({ ...s, active: { start: Math.min(startAt, Date.now()), targetH: plan.fastH } });
}

export async function moveFastStart(startAt) {
  const s = await getFasting();
  if (!s.active) return s;
  return save({ ...s, active: { ...s.active, start: Math.min(startAt, Date.now()) } });
}

/** End the fast (it's saved even if it was short of the goal). */
export async function endFast(endAt = Date.now()) {
  const s = await getFasting();
  if (!s.active) return s;
  const done = { start: s.active.start, end: Math.max(endAt, s.active.start), targetH: s.active.targetH };
  const keep = done.end - done.start >= 30 * 60 * 1000; // a mistaken tap isn't history
  return save({
    ...s,
    active: null,
    history: keep ? [done, ...s.history].slice(0, HISTORY_MAX) : s.history,
  });
}

export async function deleteFast(start) {
  const s = await getFasting();
  return save({ ...s, history: s.history.filter((f) => f.start !== start) });
}

/* ---------------------------------------------------------------- numbers */

export const hoursOf = (f) => ((f.end || Date.now()) - f.start) / 3600000;
export const reached = (f) => hoursOf(f) >= f.targetH - 0.25;

export function stageFor(hours) {
  let stage = FAST_STAGES[0];
  for (const s of FAST_STAGES) if (hours >= s.fromH) stage = s;
  return stage;
}

const dayKey = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

/** Streak of days (by end date) with a completed fast, ending today or yesterday. */
export function fastingStats(state) {
  const history = state?.history || [];
  const doneDays = new Set(history.filter(reached).map((f) => dayKey(f.end)));
  let streak = 0;
  const d = new Date();
  if (!doneDays.has(dayKey(d.getTime()))) d.setDate(d.getDate() - 1);
  while (doneDays.has(dayKey(d.getTime()))) {
    streak += 1;
    d.setDate(d.getDate() - 1);
  }
  const week = history.filter((f) => Date.now() - f.end < 7 * 86400000);
  const avg = week.length ? week.reduce((t, f) => t + hoursOf(f), 0) / week.length : 0;
  const longest = history.reduce((m, f) => Math.max(m, hoursOf(f)), 0);
  return { streak, avgHours: avg, longest, weekCount: week.length, weekDone: week.filter(reached).length };
}

export const hm = (hours) => {
  const total = Math.max(0, Math.round(hours * 60));
  const h = Math.floor(total / 60);
  const m = total % 60;
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
};

/** Should we suggest fasting to this person? (fat loss goals, never tried it) */
export const suggestFastingFor = (primaryGoal, state) =>
  ['weight_loss', 'get_lean'].includes(primaryGoal) && !(state?.active || state?.history?.length);

/* -------------------------------------------------------------- reminders */

/** Scheduled items for notificationService: "fast complete" when the active fast hits its goal. */
export async function fastingReminders(channelId) {
  const s = await getFasting();
  if (!s.active || !s.remind) return [];
  const at = s.active.start + s.active.targetH * 3600000;
  if (at <= Date.now() + 60000) return [];
  const plan = FASTING_PLANS.find((p) => p.fastH === s.active.targetH);
  return [
    {
      identifier: 'fitsera-fast-done',
      content: {
        title: 'Fast complete',
        body: `${s.active.targetH} hours done${plan ? ` (${plan.label})` : ''}. Your eating window is open — break it with protein.`,
        data: { kind: 'fasting', screen: 'Fasting' },
      },
      trigger: { type: 'date', date: new Date(at), ...(Platform.OS === 'android' && channelId ? { channelId } : {}) },
    },
  ];
}
