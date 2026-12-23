import AsyncStorage from '@react-native-async-storage/async-storage';
import { getActiveDiet } from '../api/services/dietService';
import { getActiveWorkout } from '../api/services/workoutService';
import { fetchProfile, upsertProfile } from '../api/services/profileService';
import { calorieGoalsOf } from '../utils/profileTargets';

/**
 * Notifications from the member's trainer: a diet plan or a training plan they sent. The
 * plans come from the account (the trainer sends them from the gym app / website), so
 * this works without push: each time the app opens or comes back, it looks for a plan it
 * hasn't seen yet.
 *
 *   inbox      everything received, newest first (kept on this phone, per account)
 *   unread     not opened from the bell yet (the dot on the bell)
 *   popped     already shown as the "new plan from your trainer" popup (shown once)
 *
 * Entry: { id, kind: 'diet' | 'workout', planId, title, trainerName, at, targets? }
 */

const KEY = (uid) => `fitsera_trainer_inbox_v1:${uid}`;
const MAX = 40;

let userId = null;
let state = null;
const listeners = new Set();

export function onInboxChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const emit = () => listeners.forEach((fn) => fn(snapshotInbox()));

async function load(uid) {
  if (state && userId === uid) return state;
  userId = uid;
  try {
    state = { items: [], read: [], popped: [], ...JSON.parse((await AsyncStorage.getItem(KEY(uid))) || '{}') };
  } catch {
    state = { items: [], read: [], popped: [] };
  }
  return state;
}
const persist = () => (userId ? AsyncStorage.setItem(KEY(userId), JSON.stringify(state)).catch(() => {}) : null);

export function snapshotInbox() {
  const items = state?.items || [];
  const read = new Set(state?.read || []);
  return {
    items: items.map((x) => ({ ...x, unread: !read.has(x.id) })),
    unread: items.filter((x) => !read.has(x.id)).length,
  };
}

const at = (plan) => {
  const t = new Date(plan?.createdAt || plan?.updatedAt || plan?.startDate || Date.now()).getTime();
  return Number.isFinite(t) ? t : Date.now();
};

/** The trainer's current diet and training plans as inbox entries. */
async function fetchTrainerPlans() {
  const [diet, workout] = await Promise.all([
    getActiveDiet().catch(() => null),
    getActiveWorkout().catch(() => null),
  ]);
  const out = [];
  const d = diet?.source === 'TRAINER' ? diet.plan : null;
  if (d?.id) {
    out.push({
      id: `diet:${d.id}`,
      kind: 'diet',
      planId: d.id,
      title: d.title || 'Diet plan',
      trainerName: d.trainerName || null,
      at: at(d),
      targets: d.targets || null,
    });
  }
  const w = (workout?.source || workout?.plan?.source) === 'TRAINER' ? workout.plan : null;
  if (w?.id) {
    out.push({
      id: `workout:${w.id}`,
      kind: 'workout',
      planId: w.id,
      title: w.name || 'Training plan',
      trainerName: w.trainerName || null,
      at: at(w),
      days: Array.isArray(w.days) ? w.days.length : 0,
      notes: w.notes || null,
    });
  }
  return out;
}

let checking = null;
/**
 * Look for new plans from the trainer. Returns the ones not shown as a popup yet.
 * The very first check on a phone shows a plan only if it was sent in the last 3 days
 * (an old plan the member has been using for months isn't news).
 */
export function checkTrainerInbox(uid) {
  if (!uid) return Promise.resolve([]);
  if (!checking) {
    checking = (async () => {
      const s = await load(String(uid));
      const first = !s.checkedAt;
      const plans = await fetchTrainerPlans();
      for (const p of plans) {
        if (s.items.some((x) => x.id === p.id)) continue;
        s.items.unshift(p);
        if (first && Date.now() - p.at > 3 * 86400000) {
          // Already known before this version: in the list, but not "new".
          s.read.push(p.id);
          s.popped.push(p.id);
        }
      }
      s.items = s.items.sort((a, b) => b.at - a.at).slice(0, MAX);
      const keep = new Set(s.items.map((x) => x.id));
      s.read = s.read.filter((id) => keep.has(id));
      s.popped = s.popped.filter((id) => keep.has(id));
      s.checkedAt = Date.now();
      // Which plans are still the current ones (an older one was replaced).
      const current = new Set(plans.map((p) => p.id));
      s.items = s.items.map((x) => ({ ...x, current: current.has(x.id) }));
      await persist();
      emit();
      return s.items.filter((x) => x.current && !s.popped.includes(x.id));
    })().finally(() => {
      checking = null;
    });
  }
  return checking;
}

export async function markPopped(uid, ids) {
  const s = await load(String(uid));
  s.popped = [...new Set([...s.popped, ...ids])];
  await persist();
}

export async function markRead(uid, ids) {
  const s = await load(String(uid));
  s.read = [...new Set([...s.read, ...(ids || s.items.map((x) => x.id))])];
  await persist();
  emit();
}

/** Signed out / other account: forget the cached copy. */
export function resetInbox() {
  state = null;
  userId = null;
}

/**
 * Make the trainer's diet the member's daily targets (calories, macros, water) for Today,
 * Eat and the rings. Returns false when the plan has no targets.
 */
export async function applyTrainerDietTargets(targets) {
  if (!targets || !(Number(targets.calories) > 0)) return false;
  const profile = await fetchProfile().catch(() => null);
  const cur = calorieGoalsOf(profile);
  await upsertProfile({
    calorieGoals: {
      dailyCalories: targets.calories,
      protein: targets.protein || cur.protein,
      carbs: targets.carbs || cur.carbs,
      fat: targets.fat || cur.fat,
    },
    ...(targets.waterMl ? { waterGoalMl: targets.waterMl } : {}),
  });
  return true;
}
