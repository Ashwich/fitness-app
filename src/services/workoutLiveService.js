/**
 * "Workout in progress" notification: log sets from the notification shade without
 * unlocking into the app, like a delivery-status or music notification.
 *
 *   ✓ Set done      logs the current set with the numbers already filled in
 *   Weight × reps   type e.g. "60x10" (or just "10" for reps) and it logs the set
 *   Next exercise   moves on
 *
 * Android keeps it pinned (ongoing) until the workout ends.
 *
 * Android (native module): a styled notification with −/+ weight, −/+ reps, ✓ and next,
 * like the iPhone one. The plain notification below is only a fallback for older builds.
 *
 * iPhone (iOS 17+): a Live Activity instead, on the lock screen and in the Dynamic Island,
 * with −/+ weight, −/+ reps, ✓ set done and next-exercise buttons
 * (native code in targets/workout-live and modules/workout-live-activity). Sets logged there
 * are saved natively and picked up by pullLiveActivity() when the app opens.
 *
 * Buttons work while the app is open or in the background. If the phone has fully closed
 * the app, a tap opens it instead (an OS limit for notification actions).
 */
import { Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import { loadActiveSession, saveActiveSession } from './workoutLogService';
import LiveActivity from '../../modules/workout-live-activity';

const CATEGORY = 'workout-live';
const NOTIF_ID = 'fitsera-workout-live';
// v2 (default importance, silent): visible on the lock screen on every phone; same id the
// native workout notification uses.
const CHANNEL = 'workout-live-v2';

let N = null;
if (!isRunningInExpoGo()) {
  try {
    N = require('expo-notifications');
  } catch {
    N = null;
  }
}

const listeners = new Set();
/** TrainScreen subscribes so a set logged from the notification shows up on screen. */
export function onLiveSessionChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let ready = false;
let nativeSub = null;
export async function setupWorkoutNotifications() {
  // Android notification buttons log sets natively; pull them in as soon as they happen.
  if (!nativeSub && Platform.OS === 'android' && LiveActivity?.addListener) {
    try {
      nativeSub = LiveActivity.addListener('onChange', async () => {
        const merged = await pullLiveActivity().catch(() => null);
        if (merged) listeners.forEach((fn) => fn(merged));
      });
    } catch {
      nativeSub = null;
    }
  }
  if (!N || ready) return;
  ready = true;
  try {
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync(CHANNEL, {
        name: 'Workout in progress',
        importance: N.AndroidImportance.DEFAULT,
        sound: null,
        enableVibrate: false,
        showBadge: false,
      });
      await N.deleteNotificationChannelAsync?.('workout-live').catch(() => {});
    }
    await N.setNotificationCategoryAsync(CATEGORY, [
      { identifier: 'done', buttonTitle: '✓ Set done', options: { opensAppToForeground: false } },
      {
        identifier: 'log',
        buttonTitle: 'Weight × reps',
        textInput: { submitButtonTitle: 'Log', placeholder: 'e.g. 60x10' },
        options: { opensAppToForeground: false },
      },
      { identifier: 'next', buttonTitle: 'Next exercise', options: { opensAppToForeground: false } },
    ]);
    N.addNotificationResponseReceivedListener((res) => {
      if (res?.notification?.request?.content?.data?.kind !== CATEGORY) return;
      handleAction(res.actionIdentifier, res.userText).catch((e) =>
        console.log('[WorkoutLive] action failed:', e?.message),
      );
    });
  } catch (e) {
    console.log('[WorkoutLive] setup failed:', e?.message);
  }
}

/** Where the lifter is: first unfinished exercise, and its first unticked set. */
function position(session) {
  const names = session.names || [];
  const done = new Set(session.done || []);
  const ex = names.findIndex((_, i) => !done.has(i));
  if (ex < 0) return null;
  const sets = session.sets?.[ex] || [];
  const set = sets.findIndex((s) => !s.done);
  return { ex, set: set < 0 ? sets.length : set, sets };
}

/** "60x10", "60 × 10", "60*10" → weight + reps; a lone number is reps. */
export function parseSetText(t) {
  const s = String(t || '').trim().replace(',', '.');
  const pair = s.match(/(\d+(?:\.\d+)?)\s*(?:kg|lb)?\s*[x×*]\s*(\d+)/i);
  if (pair) return { weight: pair[1], reps: pair[2] };
  const one = s.match(/^(\d+)$/);
  return one ? { reps: one[1] } : null;
}

async function handleAction(action, userText) {
  const session = await loadActiveSession();
  if (!session) {
    await clearWorkoutNotification();
    return;
  }
  const pos = position(session);
  if (!pos) return;
  const sets = { ...(session.sets || {}) };
  const list = (sets[pos.ex] || []).slice();
  const done = new Set(session.done || []);

  if (action === 'done' || action === 'log') {
    const typed = action === 'log' ? parseSetText(userText) : {};
    if (action === 'log' && !typed) return;
    const prev = list[pos.set] || list[pos.set - 1] || {};
    list[pos.set] = { weight: prev.weight ?? '', reps: prev.reps ?? '', ...typed, done: true };
    sets[pos.ex] = list;
    if (list.every((s) => s.done)) done.add(pos.ex);
  } else if (action === 'next') {
    sets[pos.ex] = list.map((s) => (s.reps || s.weight ? { ...s, done: true } : s));
    done.add(pos.ex);
  } else {
    return; // a plain tap just opens the app
  }

  const next = { ...session, sets, done: [...done] };
  await saveActiveSession(next);
  await showWorkoutNotification(next, { now: true });
  listeners.forEach((fn) => fn(next));
}

/* ------------------------------------------------------- iOS Live Activity */

const liveActivityOn = () => {
  try {
    return Boolean(LiveActivity?.isSupported?.());
  } catch {
    return false;
  }
};

/** Session → the plain JSON the Swift side reads (strings only, sets as an array). */
const toLive = (session, dirty = false) => ({
  startedAt: session.startedAt || Date.now(),
  unit: session.unit || 'kg',
  names: session.names || [],
  sets: (session.names || []).map((_, i) =>
    (session.sets?.[i] || []).map((st) => ({
      weight: String(st.weight ?? ''),
      reps: String(st.reps ?? ''),
      done: Boolean(st.done),
    })),
  ),
  done: [...(session.done || [])],
  dirty,
});

/**
 * Sets logged on the lock screen since the app last looked: merge them into the saved session.
 * Returns the updated session, or null when there was nothing new.
 */
export async function pullLiveActivity() {
  if (!LiveActivity) return null;
  let live;
  try {
    live = JSON.parse(LiveActivity.getState() || 'null');
  } catch {
    return null;
  }
  if (!live?.dirty) return null;
  const session = await loadActiveSession();
  if (!session || session.startedAt !== live.startedAt) return null;
  const sets = {};
  (live.sets || []).forEach((list, i) => {
    sets[i] = list;
  });
  const next = { ...session, sets, done: live.done || [] };
  await saveActiveSession(next);
  await LiveActivity.sync(JSON.stringify(toLive(next)), true).catch(() => {});
  return next;
}

async function syncLiveActivity(session) {
  const res = await LiveActivity.sync(JSON.stringify(toLive(session)), false).catch(() => null);
  if (res === 'dirty') {
    // The lock screen got there first; take its sets, then tell the screen.
    const merged = await pullLiveActivity();
    if (merged) listeners.forEach((fn) => fn(merged));
  }
}

let timer = null;
/** Post or refresh the notification. Debounced, since typing in the app updates the session. */
export function showWorkoutNotification(session, { now = false } = {}) {
  if (!session) return Promise.resolve();
  if (liveActivityOn()) {
    clearTimeout(timer);
    if (now) return syncLiveActivity(session);
    timer = setTimeout(() => syncLiveActivity(session), 500);
    return Promise.resolve();
  }
  if (!N) return Promise.resolve();
  clearTimeout(timer);
  const post = async () => {
    const pos = position(session);
    const total = (session.names || []).length;
    const doneCount = (session.done || []).length;
    const unit = session.unit || 'kg';
    let title = 'All exercises done 💪';
    let body = 'Open Fitsera to finish your workout';
    if (pos) {
      const cur = pos.sets[pos.set] || pos.sets[pos.set - 1] || {};
      const count = Math.max(pos.sets.length, pos.set + 1);
      title = `${session.names[pos.ex]} · Set ${pos.set + 1} of ${count}`;
      body = `${cur.weight || 0} ${unit} × ${cur.reps || 0} reps · ${doneCount}/${total} exercises done`;
    }
    try {
      await N.scheduleNotificationAsync({
        identifier: NOTIF_ID,
        content: {
          title,
          body,
          data: { kind: CATEGORY },
          categoryIdentifier: CATEGORY,
          sticky: true,
          autoDismiss: false,
          sound: false,
          priority: 'low',
          interruptionLevel: 'passive',
        },
        trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
      });
    } catch (e) {
      console.log('[WorkoutLive] show failed:', e?.message);
    }
  };
  if (now) return post();
  timer = setTimeout(post, 800);
  return Promise.resolve();
}

export async function clearWorkoutNotification() {
  clearTimeout(timer);
  if (LiveActivity) await LiveActivity.end().catch(() => {});
  if (!N) return;
  await N.dismissNotificationAsync(NOTIF_ID).catch(() => {});
}
