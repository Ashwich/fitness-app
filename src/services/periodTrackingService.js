import AsyncStorage from '@react-native-async-storage/async-storage';
import { toLocalISODate } from '../utils/date';

/**
 * Cycle tracking, private to this device.
 *
 * State: { enabled, cycleLengthDays, periodLengthDays, logs: { 'YYYY-MM-DD': { flow, symptoms, mood } } }
 * A day is a period day when its flow is light / medium / heavy. Periods are runs of such
 * days; cycle lengths, averages and predictions are all derived from those runs, falling
 * back to the typical lengths the user set until two periods have been logged.
 */
const KEY = 'fitsera_period_tracking';

export const FLOWS = [
  { value: 'none', label: 'None' },
  { value: 'spotting', label: 'Spotting' },
  { value: 'light', label: 'Light' },
  { value: 'medium', label: 'Medium' },
  { value: 'heavy', label: 'Heavy' },
];
export const SYMPTOMS = ['Cramps', 'Headache', 'Bloating', 'Fatigue', 'Acne', 'Tender breasts', 'Back pain', 'Cravings', 'Nausea', 'Insomnia'];
export const MOODS = ['Happy', 'Calm', 'Energetic', 'Sensitive', 'Irritable', 'Sad', 'Anxious'];

const PERIOD_FLOWS = new Set(['light', 'medium', 'heavy']);
const MAX_GAP = 2; // a missed day inside a period doesn't split it

const defaultState = {
  enabled: false,
  cycleLengthDays: 28,
  periodLengthDays: 5,
  irregular: false, // "my periods are irregular": predict a window, not a single day
  logs: {},
};

/* ----------------------------------------------------------- date helpers */

const toDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
export const addDays = (iso, n) => {
  const d = toDate(iso);
  d.setDate(d.getDate() + n);
  return toLocalISODate(d);
};
export const diffDays = (a, b) => Math.round((toDate(b) - toDate(a)) / 86400000); // b − a
const isIso = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/* ---------------------------------------------------------------- storage */

export async function getPeriodSettings() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return { ...defaultState, logs: {} };
    const saved = JSON.parse(raw);
    const state = { ...defaultState, ...saved, logs: { ...(saved.logs || {}) } };
    // Older versions stored only the last start date: turn it into logged period days.
    if (isIso(saved.lastPeriodStart) && !Object.keys(state.logs).length) {
      const today = toLocalISODate();
      for (let i = 0; i < (Number(state.periodLengthDays) || 5); i++) {
        const iso = addDays(saved.lastPeriodStart, i);
        if (iso > today) break;
        state.logs[iso] = { flow: 'medium' };
      }
    }
    delete state.lastPeriodStart;
    return state;
  } catch {
    return { ...defaultState, logs: {} };
  }
}

export async function savePeriodSettings(patch) {
  const current = await getPeriodSettings();
  const next = { ...current, ...patch, logs: patch.logs || current.logs };
  delete next.lastPeriodStart;
  await AsyncStorage.setItem(KEY, JSON.stringify(next));
  return next;
}

/** Merge into one day's log; an empty log is removed. */
export async function saveDayLog(iso, patch) {
  const state = await getPeriodSettings();
  const merged = { ...(state.logs[iso] || {}), ...patch };
  if (merged.flow === 'none') delete merged.flow;
  if (!merged.symptoms?.length) delete merged.symptoms;
  if (!merged.mood) delete merged.mood;
  const logs = { ...state.logs };
  if (Object.keys(merged).length) logs[iso] = merged;
  else delete logs[iso];
  return savePeriodSettings({ enabled: true, logs });
}

/** Mark a period starting on `iso`: fills the typical length (up to today) with medium flow. */
export async function startPeriodOn(iso) {
  const state = await getPeriodSettings();
  const today = toLocalISODate();
  const len = averages(state).period;
  const logs = { ...state.logs };
  for (let i = 0; i < len; i++) {
    const d = addDays(iso, i);
    if (d > today) break;
    if (!PERIOD_FLOWS.has(logs[d]?.flow)) logs[d] = { ...(logs[d] || {}), flow: 'medium' };
  }
  return savePeriodSettings({ enabled: true, logs });
}

/** End the period containing `iso` on that day: clears flow logged after it. */
export async function endPeriodOn(iso) {
  const state = await getPeriodSettings();
  const run = periodsOf(state).find((p) => p.start <= iso && iso <= p.end);
  if (!run) return state;
  const logs = { ...state.logs };
  for (let d = addDays(iso, 1); d <= run.end; d = addDays(d, 1)) {
    if (!logs[d]) continue;
    const { flow, ...rest } = logs[d];
    if (Object.keys(rest).length) logs[d] = rest;
    else delete logs[d];
  }
  return savePeriodSettings({ logs });
}

/** Clear period flow on start..end (other notes on those days stay). */
function clearFlow(logs, start, end) {
  for (let d = start; d <= end; d = addDays(d, 1)) {
    if (!logs[d] || !PERIOD_FLOWS.has(logs[d].flow)) continue;
    const { flow, ...rest } = logs[d];
    if (Object.keys(rest).length) logs[d] = rest;
    else delete logs[d];
  }
}

/**
 * Log a whole period by its dates — for an earlier one, or a second period in the same month.
 * Days already logged with a flow keep it.
 */
export async function addPeriod(start, end) {
  const state = await getPeriodSettings();
  const today = toLocalISODate();
  const last = end && end >= start ? end : start;
  const logs = { ...state.logs };
  for (let d = start; d <= last && d <= today; d = addDays(d, 1)) {
    if (!PERIOD_FLOWS.has(logs[d]?.flow)) logs[d] = { ...(logs[d] || {}), flow: 'medium' };
  }
  return savePeriodSettings({ enabled: true, logs });
}

/** Move a logged period to new dates (flows on days that stay in the period are kept). */
export async function editPeriod(oldStart, oldEnd, start, end) {
  const state = await getPeriodSettings();
  const kept = {};
  for (let d = oldStart; d <= oldEnd; d = addDays(d, 1)) {
    if (PERIOD_FLOWS.has(state.logs[d]?.flow)) kept[d] = state.logs[d].flow;
  }
  const logs = { ...state.logs };
  clearFlow(logs, oldStart, oldEnd);
  const today = toLocalISODate();
  const last = end && end >= start ? end : start;
  for (let d = start; d <= last && d <= today; d = addDays(d, 1)) {
    logs[d] = { ...(logs[d] || {}), flow: kept[d] || 'medium' };
  }
  return savePeriodSettings({ logs });
}

export async function deletePeriod(start, end) {
  const state = await getPeriodSettings();
  const logs = { ...state.logs };
  clearFlow(logs, start, end);
  return savePeriodSettings({ logs });
}

/* -------------------------------------------------------------- analysis */

export const isPeriodFlow = (flow) => PERIOD_FLOWS.has(flow);

/** Logged periods, oldest first: [{ start, end, length }]. */
export function periodsOf(state) {
  const days = Object.keys(state?.logs || {})
    .filter((d) => PERIOD_FLOWS.has(state.logs[d]?.flow))
    .sort();
  const runs = [];
  for (const d of days) {
    const last = runs[runs.length - 1];
    if (last && diffDays(last.end, d) <= MAX_GAP) last.end = d;
    else runs.push({ start: d, end: d });
  }
  return runs.map((r) => ({ ...r, length: diffDays(r.start, r.end) + 1 }));
}

/** Completed cycles, oldest first: [{ start, length, periodLength }]. */
export function cyclesOf(state) {
  const p = periodsOf(state);
  const out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const length = diffDays(p[i].start, p[i + 1].start);
    if (length >= 10 && length <= 90) out.push({ start: p[i].start, length, periodLength: p[i].length });
  }
  return out;
}

const mean = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
// The middle value: one very short or very long cycle doesn't drag the prediction around.
const median = (xs) => {
  if (!xs.length) return null;
  const v = [...xs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return Math.round(v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2);
};

/** Average cycle / period length from the last 6 logged cycles, or the typical values. */
export function averages(state) {
  const cycles = cyclesOf(state).slice(-6);
  // A period that ran into yesterday or today may still be going, so it doesn't count yet.
  const yesterday = addDays(toLocalISODate(), -1);
  const done = periodsOf(state)
    .filter((p) => p.end < yesterday)
    .slice(-6);
  const lengths = cycles.map((c) => c.length);
  const spread = lengths.length >= 2 ? Math.max(...lengths) - Math.min(...lengths) : 0;
  const irregular = !!state?.irregular || spread > 7;
  const cycle = (irregular ? median(lengths) : mean(lengths)) || Number(state?.cycleLengthDays) || 28;
  return {
    cycle,
    period: Math.min(10, mean(done.map((p) => p.length)) || Number(state?.periodLengthDays) || 5),
    fromLogs: cycles.length > 0,
    irregular,
    // How early / late the next one may come (from the shortest and longest recent cycles).
    shortest: lengths.length ? Math.min(...lengths) : cycle - (irregular ? 7 : 2),
    longest: lengths.length ? Math.max(...lengths) : cycle + (irregular ? 7 : 2),
  };
}

/** Days in the cycle where ovulation is expected (1-based), for a given cycle length. */
const ovulationDay = (cycle, period) => Math.max(period + 2, cycle - 14);

export function phaseOf(day, cycle, period) {
  if (day == null) return null;
  const ov = ovulationDay(cycle, period);
  if (day <= period) return 'Period';
  if (day > cycle) return 'Late';
  if (day === ov) return 'Ovulation';
  if (day >= ov - 5 && day <= ov + 1) return 'Fertile window';
  if (day < ov) return 'Follicular';
  return 'Luteal';
}

/**
 * Where `iso` sits in the cycle: day number, phase, last and next period, fertile window.
 * Returns null when no period has been logged on or before that day.
 */
export function cycleOn(state, iso = toLocalISODate()) {
  const { cycle, period, irregular, shortest, longest } = averages(state);
  const runs = periodsOf(state).filter((p) => p.start <= iso);
  const last = runs[runs.length - 1];
  if (!last) return null;
  const day = diffDays(last.start, iso) + 1;
  const loggedToday = PERIOD_FLOWS.has(state.logs[iso]?.flow);
  const onPeriod = loggedToday || (iso <= last.end && iso >= last.start);
  const nextStart = addDays(last.start, cycle);
  const ov = addDays(last.start, ovulationDay(cycle, period) - 1);
  return {
    day,
    cycle,
    period,
    onPeriod,
    phase: onPeriod ? 'Period' : phaseOf(Math.max(day, period + 1), cycle, period),
    lastStart: last.start,
    lastEnd: last.end,
    nextStart,
    daysUntilNext: diffDays(iso, nextStart),
    late: Math.max(0, diffDays(nextStart, iso)),
    ovulation: ov,
    fertileStart: addDays(ov, -5),
    fertileEnd: addDays(ov, 1),
    irregular,
    // For irregular cycles: the window the next period is likely to start in.
    nextEarliest: addDays(last.start, Math.min(cycle, shortest)),
    nextLatest: addDays(last.start, Math.max(cycle, longest)),
  };
}

/**
 * What to draw on a calendar day: 'period' | 'spotting' | 'predicted' | 'ovulation' | 'fertile' | null.
 * Predictions cover the current and the next three cycles.
 */
export function makeDayKind(state) {
  const today = toLocalISODate();
  const now = cycleOn(state, today);
  const { cycle, period } = averages(state);
  const lastEnd = now?.lastEnd;
  // A late period is predicted from today.
  const firstNext = now ? (now.late > 0 ? today : now.nextStart) : null;
  return (iso) => {
    const flow = state?.logs?.[iso]?.flow;
    if (PERIOD_FLOWS.has(flow)) return 'period';
    if (flow === 'spotting') return 'spotting';
    if (!now || iso <= lastEnd) return null;
    for (let k = -1; k < 4; k++) {
      const start = k < 0 ? now.lastStart : addDays(firstNext, k * cycle);
      if (k >= 0 && iso >= start && iso <= addDays(start, period - 1) && iso >= today) return 'predicted';
      const ov = addDays(start, ovulationDay(cycle, period) - 1);
      if (iso === ov) return 'ovulation';
      if (iso >= addDays(ov, -5) && iso <= addDays(ov, 1)) return 'fertile';
    }
    return null;
  };
}

/** How often each symptom was logged across the last `days` days, most common first. */
export function symptomCounts(state, days = 90) {
  const from = addDays(toLocalISODate(), -days);
  const counts = {};
  for (const [iso, log] of Object.entries(state?.logs || {})) {
    if (iso < from) continue;
    for (const s of log.symptoms || []) counts[s] = (counts[s] || 0) + 1;
  }
  return Object.entries(counts)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

/* ------------------------------------------------- older API (kept working) */

export function predictNextPeriod(state) {
  return cycleOn(state)?.nextStart || null;
}

export function dayInCycle(state, today = new Date()) {
  return cycleOn(state, toLocalISODate(today))?.day ?? null;
}

export function isPeriodDay(state, today = new Date()) {
  return !!cycleOn(state, toLocalISODate(today))?.onPeriod;
}
