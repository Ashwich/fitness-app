import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCardioHistory } from './cardioHistory';
import { getStepsGoal, getStepsHistory } from './healthService';
import { getHealthHistory } from './healthHistory';
import { toLocalISODate } from '../utils/date';

/**
 * Badges: total steps across walks / runs recorded in the app, and days in a row the
 * daily step goal was hit. Earned badges are kept per account on this phone; both kinds
 * can be worked out again from synced data (walk / run history and the server's daily
 * health summaries), so a reinstall earns them back.
 *
 * Screens call requestBadgeCheck(); <BadgeCelebration /> (which knows who is signed in)
 * runs the check and plays the animation for anything new.
 */

const k = (n) => (n >= 1000 ? `${n / 1000}K` : String(n));

// Medal colours, light → dark (gradient), plus the text colour on top.
const P = {
  bronze: ['#F3C18F', '#B8702F', '#3A2310'],
  silver: ['#F1F3F5', '#9AA3AC', '#1F252B'],
  gold: ['#FFE48A', '#D99A00', '#3A2A00'],
  emerald: ['#9BE7B6', '#0E8F4E', '#06301A'],
  sky: ['#A9D8FF', '#2563EB', '#0B2457'],
  violet: ['#D7C2FF', '#7C3AED', '#24104A'],
  coral: ['#FFC2A8', '#EA580C', '#3F1604'],
  rose: ['#FFB8C9', '#DB2777', '#45081F'],
  teal: ['#9CF0E4', '#0F9488', '#062F2B'],
  legend: ['#3A3A3A', '#0B0B0B', '#D4F25A'],
};

const STEP_GOALS = [
  [5000, 'bronze', 'First 5K'],
  [10000, 'silver', 'First 10K'],
  [20000, 'gold', '20K club'],
  [50000, 'emerald', '50K strider'],
  [100000, 'legend', '100K legend'],
];
const STREAK_GOALS = [
  [10, 'coral', '10 days strong'],
  [15, 'rose', '15-day streak'],
  [30, 'sky', 'One month'],
  [60, 'teal', 'Two months'],
  [120, 'violet', '120 days'],
  [180, 'gold', 'Half a year'],
  [260, 'emerald', '260 days'],
  [365, 'legend', 'Full year'],
];

export const BADGES = [
  ...STEP_GOALS.map(([goal, tone, title]) => ({
    id: `steps-${goal}`,
    group: 'steps',
    goal,
    big: k(goal),
    small: 'STEPS',
    title,
    text: `Walk or run ${goal.toLocaleString('en-IN')} steps in total with Fitsera.`,
    colors: P[tone],
  })),
  ...STREAK_GOALS.map(([goal, tone, title]) => ({
    id: `streak-${goal}`,
    group: 'streak',
    goal,
    big: String(goal),
    small: 'DAYS',
    title,
    text: `Hit your daily step goal ${goal} days in a row.`,
    colors: P[tone],
  })),
];

const KEY = (userId) => `fitsera_badges_v1:${userId || 'me'}`;
const EMPTY = { earned: {}, days: {}, best: 0, current: 0, walked: 0 };

async function load(userId) {
  try {
    return { ...EMPTY, ...JSON.parse((await AsyncStorage.getItem(KEY(userId))) || '{}') };
  } catch {
    return { ...EMPTY };
  }
}
const save = (userId, s) => AsyncStorage.setItem(KEY(userId), JSON.stringify(s)).catch(() => {});

/** Longest run of goal days, and the run ending today (or yesterday, if today isn't done yet). */
export function streaksOf(days, goal) {
  const met = (iso) => (days[iso] || 0) >= goal;
  const keys = Object.keys(days).filter(met).sort();
  let best = 0;
  let run = 0;
  let prev = null;
  for (const iso of keys) {
    const d = new Date(`${iso}T12:00:00`);
    run = prev && Math.round((d - prev) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  if (!met(toLocalISODate(d))) d.setDate(d.getDate() - 1);
  let current = 0;
  while (met(toLocalISODate(d)) && current < 1000) {
    current += 1;
    d.setDate(d.getDate() - 1);
  }
  return { best, current };
}

/** Saved state with each badge's progress: [{ ...badge, earnedAt, value, progress }]. */
export async function getBadges(userId) {
  const s = await load(userId);
  return {
    list: BADGES.map((b) => {
      const value = b.group === 'steps' ? s.walked : s.best;
      return { ...b, earnedAt: s.earned[b.id] || null, value, progress: Math.min(1, value / b.goal) };
    }),
    walked: s.walked,
    best: s.best,
    current: s.current,
  };
}

let checking = null;
let lastStreakCheck = 0;

/**
 * Recount and record newly earned badges. Returns the new ones (highest first).
 * The step-history read is skipped if it ran in the last minute, unless `force`.
 */
export function checkBadges(userId, { force = false } = {}) {
  if (!checking) {
    checking = run(userId, force).finally(() => {
      checking = null;
    });
  }
  return checking;
}

async function run(userId, force) {
  const s = await load(userId);

  // Walk / run steps (all synced activities).
  const history = await getCardioHistory().catch(() => []);
  s.walked = (history || []).reduce((n, a) => n + (Number(a.steps) || 0), 0);

  // Daily steps: server history (up to 2 years) + this phone (30 days) + what we kept.
  if (force || Date.now() - lastStreakCheck > 60000) {
    lastStreakCheck = Date.now();
    const [server, local, goal] = await Promise.all([
      getHealthHistory(400).catch(() => []),
      getStepsHistory(30).catch(() => ({})),
      getStepsGoal().catch(() => 10000),
    ]);
    const merge = (iso, n) => {
      if (n > 0 && n > (s.days[iso] || 0)) s.days[iso] = Math.round(n);
    };
    (server || []).forEach((d) => d?.date && merge(String(d.date).slice(0, 10), Number(d.steps) || 0));
    Object.entries(local || {}).forEach(([iso, n]) => merge(iso, Number(n) || 0));
    // Keep about 13 months.
    const cutoff = toLocalISODate(new Date(Date.now() - 400 * 86400000));
    Object.keys(s.days).forEach((iso) => iso < cutoff && delete s.days[iso]);
    const st = streaksOf(s.days, goal || 10000);
    s.current = st.current;
    s.best = Math.max(s.best, st.best);
  }

  const fresh = [];
  const now = Date.now();
  for (const b of BADGES) {
    const value = b.group === 'steps' ? s.walked : s.best;
    if (value >= b.goal && !s.earned[b.id]) {
      s.earned[b.id] = now;
      fresh.push(b);
    }
  }
  await save(userId, s);
  // Highest first within each group, steps before streaks.
  return fresh.sort((a, b) => (a.group === b.group ? b.goal - a.goal : a.group === 'steps' ? -1 : 1));
}

/* ------------------------------------------------- "check now" from any screen */

const listeners = new Set();
/** Ask the celebration host to check for new badges (e.g. after a walk is saved). */
export function requestBadgeCheck(opts = {}) {
  listeners.forEach((fn) => fn(opts));
}
export function onBadgeCheckRequest(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const changeListeners = new Set();
export function onBadgesChange(fn) {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}
export function emitBadgesChange() {
  changeListeners.forEach((fn) => fn());
}
