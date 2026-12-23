import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '../api/client';
import { getCardioHistory, syncCardio } from './cardioHistory';
import { getStepsGoal, getStepsHistory, getTodaySteps } from './healthService';
import { getHealthHistory } from './healthHistory';
import { toLocalISODate } from '../utils/date';

/**
 * Badges:
 *   steps   steps in a single day (the day's step count, or that day's walks / runs added
 *           up, whichever is higher)
 *   goal    days the daily step goal was hit: once (earned again every goal day), and in a row
 *   race    a single walk / run of 5 km, 10 km, a half marathon, a marathon, or a distance
 *           goal you set; earned again every time
 *   ride    a single bike ride of 10, 50 or 100 km; earned again every time
 *
 * Days count from the first time the app ran for the account (`since`), so step history the
 * phone already had never earns a badge. That first day counts in full: steps taken earlier
 * the same day count too (people install the app and expect today's walk to count).
 * Earned badges are kept per account on this phone and on the account (server), so a
 * reinstall or a new phone keeps them. Repeat counts come from the saved days and the
 * walk / run / ride history, which are both synced to the account.
 *
 * Screens call requestBadgeCheck(); <BadgeCelebration /> (which knows who is signed in)
 * runs the check and plays the animation for anything new. A badge stays "to celebrate"
 * until the animation was closed, so one that couldn't be shown (another popup was open)
 * is shown at the next check.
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
  [3, 'teal', '3 days in a row'],
  [7, 'sky', 'Full week'],
  [10, 'coral', '10 days strong'],
  [15, 'rose', '15-day streak'],
  [30, 'sky', 'One month'],
  [60, 'teal', 'Two months'],
  [120, 'violet', '120 days'],
  [180, 'gold', 'Half a year'],
  [260, 'emerald', '260 days'],
  [365, 'legend', 'Full year'],
];

// Single walk / run distance (km), repeatable. Ids must match the server's /^[a-z]+-\d+$/.
export const RACES = [
  { id: 'run-5', km: 5, tone: 'bronze', title: '5K finisher', big: '5K' },
  { id: 'run-10', km: 10, tone: 'silver', title: '10K finisher', big: '10K' },
  { id: 'run-21', km: 21.0975, tone: 'gold', title: 'Half marathon', big: '21.1' },
  { id: 'run-42', km: 42.195, tone: 'legend', title: 'Marathon', big: '42.2' },
];
const RIDES = [
  [10, 'sky', '10 km ride'],
  [50, 'violet', '50 km ride'],
  [100, 'legend', 'Century ride'],
];
// GPS loses a little on corners: within 1% of the distance counts.
const reachedKm = (km, goal) => Number(km) >= goal * 0.99;

export const BADGES = [
  {
    id: 'goal-1',
    group: 'goal',
    repeat: true,
    goal: 1,
    big: '✓',
    small: 'GOAL',
    title: 'Goal crusher',
    text: 'Hit your daily step goal. Earned again every day you hit it.',
    colors: P.emerald,
  },
  ...STEP_GOALS.map(([goal, tone, title]) => ({
    id: `steps-${goal}`,
    group: 'steps',
    goal,
    big: k(goal),
    small: 'STEPS',
    title,
    text: `Walk ${goal.toLocaleString('en-IN')} steps in a single day: your day's total steps, or your walks and runs that day added up.`,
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
  ...RACES.map((r) => ({
    id: r.id,
    group: 'race',
    repeat: true,
    goal: r.km,
    big: r.big,
    small: 'KM',
    title: r.title,
    text: `Walk or run ${r.km === 21.0975 ? '21.1' : r.km === 42.195 ? '42.2' : r.km} km in one go. Earned again every time you do it.`,
    colors: P[r.tone],
  })),
  {
    id: 'custom-1',
    group: 'race',
    repeat: true,
    goal: 1,
    big: '★',
    small: 'GOAL',
    title: 'Distance goal',
    text: 'Set your own distance before a walk or run and finish it. Earned again every time.',
    colors: P.coral,
  },
  ...RIDES.map(([km, tone, title]) => ({
    id: `ride-${km}`,
    group: 'ride',
    repeat: true,
    goal: km,
    big: String(km),
    small: 'KM RIDE',
    title,
    text: `Cycle ${km} km in one ride. Earned again every time.`,
    colors: P[tone],
  })),
];

// v2: badges count only what happens after the app is first used on this phone (see `since`).
const KEY = (userId) => `fitsera_badges_v2:${userId}`;
const LAST_USER_KEY = 'fitsera_badges_last_user';
const EMPTY = {
  since: null,
  sinceAt: 0,
  base: 0,
  earned: {},
  days: {},
  best: 0,
  current: 0,
  walked: 0,
  bestDay: 0,
  counts: {}, // repeatable badge → times earned
  goal: 10000,
  celebrate: [], // ids earned but not celebrated yet
};
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Steps of one walk / run; older ones saved without steps (no step sensor) count by distance. */
const stepsOf = (a) => {
  if (a?.kind === 'cycle') return 0;
  const n = Number(a?.steps) || 0;
  if (n > 0) return n;
  const km = Number(a?.km) || 0;
  return km > 0 ? Math.round((km * 1000) / (a?.kind === 'run' ? 1.0 : 0.75)) : 0;
};

/**
 * What the step badges are measured by: the most steps in a single day, where a day is the
 * higher of the phone's step count and that day's walks / runs added together.
 */
const stepValue = (s) => Number(s.bestDay) || 0;

/**
 * The account the badges belong to. At launch the signed-in user can take a moment to load
 * (or fail to load offline); fall back to the last account seen on this phone so earned
 * badges never look like they disappeared.
 */
async function resolveUser(userId) {
  if (userId) {
    AsyncStorage.setItem(LAST_USER_KEY, String(userId)).catch(() => {});
    return String(userId);
  }
  return (await AsyncStorage.getItem(LAST_USER_KEY).catch(() => null)) || null;
}

async function load(uid) {
  if (!uid) return { ...EMPTY };
  try {
    return { ...EMPTY, ...JSON.parse((await AsyncStorage.getItem(KEY(uid))) || '{}') };
  } catch {
    return { ...EMPTY };
  }
}
const save = (uid, s) => (uid ? AsyncStorage.setItem(KEY(uid), JSON.stringify(s)).catch(() => {}) : Promise.resolve());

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

/** How far along a badge is: { value, done }. Repeatable ones also have `count`. */
function valueOf(b, s) {
  if (b.group === 'steps') return { value: stepValue(s), done: stepValue(s) >= b.goal };
  if (b.group === 'streak') return { value: s.best, done: s.best >= b.goal };
  const count = Number(s.counts?.[b.id]) || 0;
  const best = Number(s.longest?.[b.group]) || 0;
  // Progress towards a distance badge not earned yet: the longest single walk / run / ride.
  const value = b.group === 'race' || b.group === 'ride' ? (b.id === 'custom-1' ? count : best) : count;
  return { value, count, done: count > 0 };
}

/** Saved state with each badge's progress: [{ ...badge, earnedAt, value, progress, count }]. */
export async function getBadges(userId) {
  const s = await load(await resolveUser(userId));
  return {
    // A badge the saved data qualifies for always shows as earned, even if its earned
    // record was lost; the next check stores it.
    list: BADGES.map((b) => {
      const { value, count, done } = valueOf(b, s);
      const earnedAt = s.earned[b.id] || (done ? Date.now() : null);
      return { ...b, earnedAt, value, count, progress: Math.min(1, value / b.goal) };
    }),
    goal: s.goal,
    since: s.since,
    walked: s.walked,
    bestDay: s.bestDay || 0,
    best: s.best,
    current: s.current,
  };
}

/* ------------------------------------------------------------ account copy */

const unwrap = (res) => {
  const d = res?.data;
  return d && typeof d === 'object' && 'data' in d ? d.data : d;
};
const pulled = new Set(); // accounts read from the server this session
const pushed = {}; // uid → last payload sent

/** Fold the account's saved badges into `s` (same rules as the server's merge). */
function mergeInto(s, r) {
  if (!r || !ISO_RE.test(String(r.since || ''))) return;
  if (!s.since || !ISO_RE.test(s.since) || r.since < s.since) {
    s.since = r.since;
    s.sinceAt = Number(r.sinceAt) || 0;
    s.base = Number(r.base) || 0;
  }
  Object.entries(r.earned || {}).forEach(([id, at]) => {
    const t = Number(at);
    if (t > 0) s.earned[id] = s.earned[id] ? Math.min(s.earned[id], t) : t;
  });
  Object.entries(r.days || {}).forEach(([iso, n]) => {
    if (ISO_RE.test(iso) && Number(n) > (s.days[iso] || 0)) s.days[iso] = Number(n);
  });
  s.best = Math.max(Number(s.best) || 0, Number(r.best) || 0);
  s.bestDay = Math.max(Number(s.bestDay) || 0, Number(r.bestDay) || 0);
}

async function pullAccount(uid, s) {
  if (pulled.has(uid)) return;
  try {
    mergeInto(s, unwrap(await apiClient.get('/badges/state', { timeout: 10000 })));
    pulled.add(uid);
  } catch {
    // Offline: try again next check.
  }
}

async function pushAccount(uid, s) {
  if (!s.since) return;
  const body = {
    since: s.since,
    sinceAt: s.sinceAt || 0,
    base: s.base || 0,
    earned: s.earned,
    best: s.best || 0,
    bestDay: s.bestDay || 0,
    days: s.days,
  };
  const json = JSON.stringify(body);
  if (pushed[uid] === json) return;
  try {
    await apiClient.put('/badges/state', body, { timeout: 10000 });
    pushed[uid] = json;
  } catch {
    // Offline: sent with the next check.
  }
}

let checking = null;

/** Recount and record newly earned badges. Returns the new ones (highest first). */
export function checkBadges(userId) {
  if (!userId) return Promise.resolve([]);
  if (!checking) {
    checking = run(String(userId)).finally(() => {
      checking = null;
    });
  }
  return checking;
}

/** Whole days from `since` to today, inclusive. */
const daysSince = (since) =>
  Math.max(1, Math.round((new Date(`${toLocalISODate()}T12:00:00`) - new Date(`${since}T12:00:00`)) / 86400000) + 1);

async function run(uid) {
  await resolveUser(uid);
  const s = await load(uid);
  const today = toLocalISODate();
  // After a reinstall / on a new phone, carry on from what the account has.
  await pullAccount(uid, s);

  const fresh0 = !s.since || !ISO_RE.test(s.since);
  const span = fresh0 ? 1 : Math.min(400, daysSince(s.since));

  const [history, server, local, goal, todaySteps] = await Promise.all([
    syncCardio()
      .catch(() => {})
      .then(() => getCardioHistory())
      .catch(() => []),
    span > 30 ? getHealthHistory(span + 1).catch(() => []) : Promise.resolve([]),
    getStepsHistory(span).catch(() => ({})),
    getStepsGoal().catch(() => 10000),
    getTodaySteps().catch(() => 0),
  ]);

  // Only days from the first time Fitsera ran for this account count: step history Apple
  // Health / Health Connect already had never earns a badge. That first day counts in full.
  if (fresh0) {
    s.since = today;
    s.sinceAt = Date.now();
    s.base = 0;
    s.days = {};
    s.earned = {};
    s.best = 0;
    s.current = 0;
    s.bestDay = 0;
    s.counts = {};
    s.celebrate = [];
    await save(uid, s);
  }
  // Older versions took the steps done before the app was first opened off the first day
  // ("base"), so people who installed mid-day and then walked 5K never got the badge. The
  // first day now counts in full.
  s.base = 0;
  const counts = (iso) => ISO_RE.test(iso) && iso >= s.since && iso <= today;

  const merge = (iso, n) => {
    if (!counts(iso)) return;
    const v = Math.round(Number(n) || 0);
    if (v > 0 && v > (s.days[iso] || 0)) s.days[iso] = v;
  };

  // Daily step totals from the phone / watch, and the account's saved days.
  merge(today, todaySteps);
  Object.entries(local || {}).forEach(([iso, n]) => merge(iso, n));
  (server || []).forEach((d) => d?.date && merge(String(d.date).slice(0, 10), d.steps));

  // Walks and runs recorded in Fitsera on the same day add up; a day counts the higher of
  // that and the phone's step count.
  const perDay = {};
  let walked = 0;
  (history || []).forEach((a) => {
    const t = a?.startedAt ? new Date(a.startedAt) : null;
    if (!t || Number.isNaN(t.getTime())) return;
    const iso = toLocalISODate(t);
    if (!counts(iso)) return;
    const n = stepsOf(a);
    walked += n;
    perDay[iso] = (perDay[iso] || 0) + n;
  });
  Object.entries(perDay).forEach(([iso, n]) => {
    // Walks on the first day were all after install: they count in full.
    if (n > (s.days[iso] || 0)) s.days[iso] = n;
  });
  s.walked = walked;

  // Drop anything outside the counted window (bad keys, days before `since`).
  Object.keys(s.days).forEach((iso) => !counts(iso) && delete s.days[iso]);

  const stepGoal = Number(goal) > 0 ? Number(goal) : 10000;
  s.goal = stepGoal;
  const st = streaksOf(s.days, stepGoal);
  s.current = st.current;
  s.best = Math.max(Number(s.best) || 0, st.best);
  s.bestDay = Math.max(Number(s.bestDay) || 0, 0, ...Object.values(s.days).map((n) => Number(n) || 0));

  // Repeatable badges: how many times each was earned, from the saved days and activities.
  const prevCounts = { ...(s.counts || {}) };
  const tally = {};
  tally['goal-1'] = Object.values(s.days).filter((n) => Number(n) >= stepGoal).length;
  const longest = { race: 0, ride: 0 };
  (history || []).forEach((a) => {
    const km = Number(a?.km) || 0;
    if (a?.kind === 'cycle') {
      longest.ride = Math.max(longest.ride, km);
      RIDES.forEach(([d]) => {
        if (reachedKm(km, d)) tally[`ride-${d}`] = (tally[`ride-${d}`] || 0) + 1;
      });
      return;
    }
    longest.race = Math.max(longest.race, km);
    RACES.forEach((r) => {
      if (reachedKm(km, r.km)) tally[r.id] = (tally[r.id] || 0) + 1;
    });
    if (a?.race?.custom && a?.race?.reached) tally['custom-1'] = (tally['custom-1'] || 0) + 1;
  });
  s.counts = tally;
  s.longest = longest;

  const fresh = [];
  const now = Date.now();
  for (const b of BADGES) {
    const { done, count } = valueOf(b, s);
    if (!done) continue;
    const first = !s.earned[b.id];
    // Repeatable: earned again when the count goes up (not on the first check after an
    // update, which only fills in the counts).
    const again = b.repeat && !first && prevCounts[b.id] != null && count > prevCounts[b.id];
    if (first) s.earned[b.id] = now;
    if (first || again) fresh.push(b.id);
  }
  s.celebrate = [...new Set([...(s.celebrate || []), ...fresh])].filter((id) => BADGES.some((b) => b.id === id));
  // Saved before anyone is told about a new badge, so it is there after the app is closed.
  await save(uid, s);
  pushAccount(uid, s);
  return pendingList(s);
}

const GROUP_ORDER = ['race', 'ride', 'steps', 'goal', 'streak'];
/** Badges waiting to be celebrated, best first, with how many times each was earned. */
function pendingList(s) {
  return (s.celebrate || [])
    .map((id) => BADGES.find((b) => b.id === id))
    .filter(Boolean)
    .map((b) => ({ ...b, count: Number(s.counts?.[b.id]) || 0 }))
    .sort((a, b) =>
      a.group === b.group ? b.goal - a.goal : GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group),
    );
}

/** The celebration was seen: don't show these again. */
export async function markCelebrated(userId, ids) {
  const uid = await resolveUser(userId);
  if (!uid) return;
  const s = await load(uid);
  const seen = new Set(ids || []);
  s.celebrate = (s.celebrate || []).filter((id) => !seen.has(id));
  await save(uid, s);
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
