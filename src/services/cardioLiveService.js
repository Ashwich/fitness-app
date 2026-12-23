/**
 * Live walk / run tracking: time, steps, distance and calories, shown in the app and in a
 * notification while it runs (like the gym "workout in progress" notification).
 *
 *   Android  pinned notification (native, modules/workout-live-activity CardioLive.kt): the
 *            clock ticks by itself, steps / km / kcal refresh every few seconds, Pause /
 *            Resume work right there and Finish opens the walk screen. A water reminder
 *            during the walk shows inside it (one notification, not two).
 *   iPhone   Live Activity on the lock screen and Dynamic Island; the clock ticks on its own,
 *            steps and calories refresh while the app is open
 *
 * Steps come from the phone's step sensor: on iPhone the system pedometer is asked for the
 * exact count between two times (works after the app was in the background); on Android
 * the live step counter is added up while the session runs.
 */
import { activeKcal, cycleKcal, stepKcal } from '../utils/burn';
import { analyzeRoute } from './cardioAnalysis';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { isRunningInExpoGo } from 'expo';
import { Pedometer } from 'expo-sensors';
import LiveActivity from '../../modules/workout-live-activity';
import { toLocalISODate } from '../utils/date';
import { saveWorkoutLog } from './workoutLogService';
import { addCardio } from './cardioHistory';
import { markDayActive } from './activityCalendarService';
import {
  compactRoute,
  currentRoute,
  finishRoute,
  onRouteChange,
  pauseRoute,
  restoreRoute,
  resumeRoute,
  routeMeters,
  startRoute,
} from './routeTracker';

const KEY = 'fitsera_cardio_active_v1';
const NOTIF_ID = 'fitsera-cardio-live';
const CATEGORY = 'cardio-live';
const CATEGORY_PAUSED = 'cardio-live-paused';
// v2 (default importance, silent): visible on the lock screen on every phone; same id the
// native workout notification uses.
const CHANNEL = 'workout-live-v2';

export const CARDIO_KINDS = {
  walk: { label: 'Walk', icon: 'walk', met: 3.5, perStep: 1, stride: 0.414 },
  run: { label: 'Run', icon: 'run', met: 9.8, perStep: 1.35, stride: 0.65 },
  // Rides have no steps: distance is from GPS only.
  cycle: { label: 'Ride', icon: 'cycle', met: 7.5, perStep: 0, stride: 0, noSteps: true },
};

/** Distance goals to pick before a walk / run (a custom km is also allowed). */
export const RACE_TARGETS = [
  { id: '5k', km: 5, label: '5K' },
  { id: '10k', km: 10, label: '10K' },
  { id: 'half', km: 21.0975, label: 'Half marathon' },
  { id: 'full', km: 42.195, label: 'Marathon' },
];
/** Distance goals for a ride. */
export const RIDE_TARGETS = [
  { id: 'r10', km: 10, label: '10 km' },
  { id: 'r25', km: 25, label: '25 km' },
  { id: 'r50', km: 50, label: '50 km' },
  { id: 'r100', km: 100, label: '100 km' },
];

let N = null;
if (!isRunningInExpoGo()) {
  try {
    N = require('expo-notifications');
  } catch {
    N = null;
  }
}

/* ---------------------------------------------------------------- state */

/**
 * Session: { kind, startedAt, bodyKg, heightCm, paused, segmentStart, activeMs, steps }
 *   activeMs  time from finished (un-paused) segments
 *   steps     steps from finished segments
 *   segmentStart  when the current running segment began (null while paused)
 */
let session = null;
let liveSteps = 0; // steps in the current segment
let pedoSub = null;
let ticker = null;
let notifyTimer = null;
const listeners = new Set();
let gpsMeters = 0; // distance along the GPS route, when there is one
let gpsOn = false;

onRouteChange((segs) => {
  gpsMeters = routeMeters(segs);
});

export function onCardioChange(fn) {
  listeners.add(fn);
  fn(snapshot());
  return () => listeners.delete(fn);
}

const emit = () => {
  const snap = snapshot();
  listeners.forEach((fn) => fn(snap));
};

const save = () => AsyncStorage.setItem(KEY, JSON.stringify(session)).catch(() => {});

/** Numbers for display: { active, kind, paused, elapsedSec, steps, km, kcal, target }. */
export function snapshot() {
  if (!session) return { active: false };
  const k = CARDIO_KINDS[session.kind] || CARDIO_KINDS.walk;
  const running = session.paused ? 0 : Date.now() - (session.segmentStart || Date.now());
  const elapsedSec = Math.max(0, Math.round((session.activeMs + running) / 1000));
  const kg = Number(session.bodyKg) || 70;
  if (k.noSteps) {
    const km = gpsMeters / 1000;
    return withTarget({
      active: true,
      kind: session.kind,
      label: k.label,
      paused: Boolean(session.paused),
      startedAt: session.startedAt,
      elapsedSec,
      steps: 0,
      km: Math.round(km * 100) / 100,
      kcal: Math.round(cycleKcal({ km, sec: elapsedSec, kg })),
      gps: gpsOn,
      paceSec: km > 0.05 ? Math.round(elapsedSec / km) : null,
      kmh: elapsedSec > 0 ? Math.round((km / (elapsedSec / 3600)) * 10) / 10 : 0,
    });
  }
  let steps = Math.max(0, Math.round(session.steps + (session.paused ? 0 : liveSteps)));
  const strideM = session.heightCm ? (Number(session.heightCm) / 100) * k.stride : k.stride * 1.7;
  // The step sensor can miss steps (no permission, or the phone paused it with the screen
  // off); once GPS has a real distance, the steps are never far below what it implies.
  if (gpsMeters > 200) {
    const est = Math.round(gpsMeters / strideM);
    if (steps < est * 0.6) steps = est;
  }
  const stepKm = (steps * strideM) / 1000;
  // The GPS route is the better distance once there is enough of it.
  const km = gpsMeters > 50 ? gpsMeters / 1000 : stepKm;
  // Active calories from how far and how fast you actually went: nothing while standing
  // still, more per minute the faster you move (see utils/burn.js).
  const kcal = activeKcal({ km, sec: elapsedSec, kg });
  return withTarget({
    active: true,
    kind: session.kind,
    label: k.label,
    paused: Boolean(session.paused),
    startedAt: session.startedAt,
    elapsedSec,
    steps,
    km: Math.round(km * 100) / 100,
    kcal: Math.round(kcal),
    gps: gpsOn,
    // min per km, once there is a real distance
    paceSec: km > 0.05 ? Math.round(elapsedSec / km) : null,
  });
}

/** Adds the distance goal and how far along it is. */
function withTarget(snap) {
  const t = session?.target;
  if (!t?.km) return snap;
  return {
    ...snap,
    target: t,
    targetLeftKm: Math.max(0, Math.round((t.km - snap.km) * 100) / 100),
    targetProgress: Math.min(1, snap.km / t.km),
    targetDoneSec: session.targetDoneSec || null,
  };
}

/** The goal distance was just reached: remember when, and say so in a notification. */
async function checkTarget(snap) {
  if (!session?.target?.km || session.targetDoneSec || !snap?.active) return;
  if (snap.km < session.target.km * 0.99) return;
  session.targetDoneSec = snap.elapsedSec;
  await save();
  if (!N) return;
  try {
    await N.scheduleNotificationAsync({
      content: {
        title: `${session.target.label} done in ${clock(snap.elapsedSec)}!`,
        body: 'Goal reached. Keep going or finish to save it and get your badge.',
        data: { kind: 'cardio-goal' },
        sound: true,
      },
      trigger: Platform.OS === 'android' ? { channelId: 'reminders-v2' } : null,
    });
  } catch {
    // The screen shows it too.
  }
}

export const clock = (sec) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
};

/* ---------------------------------------------------------------- steps */

async function stepsBetween(from, to) {
  if (Platform.OS !== 'ios') return null;
  try {
    const r = await Pedometer.getStepCountAsync(new Date(from), new Date(to));
    return r?.steps ?? null;
  } catch {
    return null;
  }
}

async function startSteps() {
  stopSteps();
  liveSteps = 0;
  if (CARDIO_KINDS[session?.kind]?.noSteps) return;
  try {
    if (!(await Pedometer.isAvailableAsync())) return;
    const perm = await Pedometer.getPermissionsAsync().catch(() => null);
    if (perm && perm.status !== 'granted') {
      const asked = await Pedometer.requestPermissionsAsync().catch(() => null);
      if (asked && asked.status !== 'granted') return; // time-based calories instead
    }
  } catch {
    return;
  }
  if (Platform.OS === 'ios') {
    // Count since the segment began, straight from the system (exact after backgrounding).
    pedoSub = Pedometer.watchStepCount(() => {
      refreshIosSteps();
    });
    refreshIosSteps();
  } else {
    pedoSub = Pedometer.watchStepCount(({ steps }) => {
      liveSteps = steps || 0;
    });
  }
}

async function refreshIosSteps() {
  if (!session || session.paused || !session.segmentStart) return;
  const n = await stepsBetween(session.segmentStart, Date.now());
  if (n != null) liveSteps = n;
}

function stopSteps() {
  pedoSub?.remove?.();
  pedoSub = null;
}

/* --------------------------------------------------------- notification */

let opener = null;
/** The navigator registers how to open the walk / run screen from a notification tap. */
export function setCardioOpener(fn) {
  opener = fn;
}

/* Android: Pause / Resume / Finish pressed on the native notification. The press is kept
   natively until read here, so it also works when the app was asleep or closed. */
let nativeSub = null;
function listenNative() {
  if (nativeSub || Platform.OS !== 'android' || !LiveActivity?.addListener) return;
  try {
    nativeSub = LiveActivity.addListener('onCardio', () => {
      takeCardioAction().catch(() => {});
    });
  } catch {
    nativeSub = null;
  }
}

/**
 * Apply button presses from the walk / run notification (Android) or Live Activity
 * (iPhone) that the app hasn't handled yet.
 */
let taking = false;
export async function takeCardioAction() {
  if (taking) return '';
  let raw = '';
  try {
    raw = LiveActivity?.cardioTakeAction?.() || '';
  } catch {
    raw = '';
  }
  if (!raw) return '';
  taking = true;
  try {
    for (const a of raw.split(',')) {
      if (a === 'pause') await pauseCardio();
      else if (a === 'resume') await resumeCardio();
      // Finish is confirmed on the walk / run screen (the screen may still be mounting).
      else if (a === 'open' || a === 'finish') setTimeout(() => opener?.(), 350);
      else if (a === 'water' && session) {
        // Water logged from the Live Activity: into the water log, and the row stays away
        // until the next reminder.
        session.waterAckAt = Date.now();
        await save();
        require('./waterLive').syncWaterLive();
        await postNotification();
      }
    }
  } finally {
    taking = false;
  }
  return raw;
}

let ready = false;
async function setupNotifications() {
  listenNative();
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
    const finish = { identifier: 'finish', buttonTitle: 'Finish', options: { opensAppToForeground: true } };
    await N.setNotificationCategoryAsync(CATEGORY, [
      { identifier: 'pause', buttonTitle: 'Pause', options: { opensAppToForeground: false } },
      finish,
    ]);
    await N.setNotificationCategoryAsync(CATEGORY_PAUSED, [
      { identifier: 'resume', buttonTitle: 'Resume', options: { opensAppToForeground: false } },
      finish,
    ]);
    N.addNotificationResponseReceivedListener((res) => {
      if (res?.notification?.request?.content?.data?.kind !== CATEGORY) return;
      const a = res.actionIdentifier;
      if (a === 'pause') pauseCardio();
      else if (a === 'resume') resumeCardio();
      // 'Finish' or a tap opens the app on the walk / run screen, where it's confirmed.
      else opener?.();
    });
  } catch (e) {
    console.log('[Cardio] notification setup failed:', e?.message);
  }
}

// Set when the native notification / Live Activity couldn't start (Live Activities
// turned off for Fitsera, or notifications not allowed): the plain notification is used.
let liveFailed = false;
const liveActivityOn = () => {
  if (liveFailed) return false;
  try {
    return Boolean(LiveActivity?.cardioStart && LiveActivity?.isSupported?.());
  } catch {
    return false;
  }
};

const litresText = (ml) => String(Math.round(ml / 10) / 100);

/**
 * iPhone: is a water reminder due during this walk? (Android works this out natively.) A
 * reminder time passed since the walk started, or since water was last logged from it,
 * and today's goal isn't met yet. Shown in the walk's Live Activity with Drink buttons.
 */
async function waterForLive() {
  if (Platform.OS !== 'ios' || !session) return {};
  try {
    const notif = require('./notificationService');
    const prefs = await notif.getReminderPrefs();
    const sizes = require('./waterLive').drinkSizes(prefs);
    if (!(prefs.enabled && prefs.water && prefs.waterBottle !== false)) return { ...sizes, waterDue: false, waterText: '' };
    const every = Math.max(2, Number(prefs.waterEveryHours) || 3);
    const now = Date.now();
    let last = 0;
    for (let h = 9; h <= 19; h += every) {
      const d = new Date();
      d.setHours(h, 0, 0, 0);
      if (d.getTime() <= now) last = d.getTime();
    }
    const { getTodayWaterIntake, getWaterGoal } = require('./waterIntakeService');
    const [l, g] = await Promise.all([getTodayWaterIntake(), getWaterGoal()]);
    const ml = Math.round((Number(l) || 0) * 1000);
    const goalMl = Math.round((Number(g) || 3) * 1000);
    const since = Math.max(session.startedAt || 0, session.waterAckAt || 0);
    return {
      ...sizes,
      waterDue: last > since && ml < goalMl,
      waterText: `${litresText(ml)} of ${litresText(goalMl)} L today`,
    };
  } catch {
    return {};
  }
}

const toLive = (snap, water = {}) =>
  JSON.stringify({
    kind: snap.label,
    // The lock screen clock runs from here, shifted so paused time doesn't count.
    timerStart: Date.now() - snap.elapsedSec * 1000,
    elapsedSec: snap.elapsedSec,
    steps: snap.steps,
    km: snap.km.toFixed(2),
    kcal: snap.kcal,
    paused: snap.paused,
    ...water,
  });

async function postNotification() {
  const snap = snapshot();
  if (!snap.active) return;
  if (liveActivityOn()) {
    const res = await LiveActivity.cardioUpdate(toLive(snap, await waterForLive())).catch(() => null);
    // A button pressed on the lock screen comes first; the next refresh shows it.
    if (res === 'pending') takeCardioAction().catch(() => {});
    return;
  }
  if (!N) return;
  const title = `${snap.label} ${snap.paused ? 'paused' : 'in progress'} · ${clock(snap.elapsedSec)}`;
  const body = `${snap.steps.toLocaleString('en-IN')} steps · ${snap.km.toFixed(2)} km · ${snap.kcal} kcal`;
  try {
    await N.scheduleNotificationAsync({
      identifier: NOTIF_ID,
      content: {
        title,
        body,
        data: { kind: CATEGORY },
        categoryIdentifier: snap.paused ? CATEGORY_PAUSED : CATEGORY,
        sticky: true,
        autoDismiss: false,
        sound: false,
        priority: 'low',
        interruptionLevel: 'passive',
      },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL } : null,
    });
  } catch (e) {
    console.log('[Cardio] notification failed:', e?.message);
  }
}

async function clearNotification() {
  if (LiveActivity?.cardioEnd) await LiveActivity.cardioEnd().catch(() => {});
  if (N) await N.dismissNotificationAsync(NOTIF_ID).catch(() => {});
}

function startLoops() {
  stopLoops();
  ticker = setInterval(() => {
    if (Platform.OS === 'ios') {
      refreshIosSteps();
      // Pause / Resume / Drink pressed on the lock screen (the app runs in the background
      // during a walk, for the route).
      takeCardioAction().catch(() => {});
    }
    emit();
    if (session?.target && !session.targetDoneSec) checkTarget(snapshot()).catch(() => {});
  }, 1000);
  // Android shows the clock in the notification text, so refresh it often. The iPhone
  // Live Activity ticks by itself; only steps / calories need pushing.
  notifyTimer = setInterval(postNotification, Platform.OS === 'android' ? 5000 : 15000);
}

function stopLoops() {
  clearInterval(ticker);
  clearInterval(notifyTimer);
  ticker = null;
  notifyTimer = null;
}

/* -------------------------------------------------------------- actions */

/**
 * target  optional distance goal { km, label, custom } (5K, half marathon, your own km…)
 */
export async function startCardio(kind, { bodyKg, heightCm, target } = {}) {
  if (session) return snapshot();
  await setupNotifications();
  // The live notification needs notifications allowed (Android 13+ asks for it).
  try {
    await require('./notificationService').requestPermission();
  } catch {
    // Still tracks in the app.
  }
  session = {
    kind: CARDIO_KINDS[kind] ? kind : 'walk',
    startedAt: Date.now(),
    segmentStart: Date.now(),
    bodyKg: Number(bodyKg) || 70,
    heightCm: Number(heightCm) || null,
    paused: false,
    activeMs: 0,
    steps: 0,
    target:
      Number(target?.km) > 0
        ? { km: Number(target.km), label: String(target.label || `${target.km} km`), custom: Boolean(target.custom) }
        : null,
    targetDoneSec: null,
  };
  await save();
  await startSteps();
  gpsMeters = 0;
  startRoute(session.kind)
    .then((ok) => {
      gpsOn = ok;
      emit();
    })
    .catch(() => {});
  startLoops();
  const snap = snapshot();
  liveFailed = false;
  if (liveActivityOn()) {
    const res = await LiveActivity.cardioStart(toLive(snap)).catch(() => null);
    // Couldn't show it: fall back to a plain notification so there is always one.
    if (res !== 'ok') {
      liveFailed = true;
      await postNotification();
    }
  } else {
    await postNotification();
  }
  emit();
  return snap;
}

/** Close the running segment into the totals. */
async function closeSegment() {
  if (!session || session.paused) return;
  if (Platform.OS === 'ios') await refreshIosSteps();
  session.activeMs += Date.now() - (session.segmentStart || Date.now());
  session.steps += liveSteps;
  liveSteps = 0;
  session.segmentStart = null;
}

export async function pauseCardio() {
  if (!session || session.paused) return;
  await closeSegment();
  session.paused = true;
  stopSteps();
  pauseRoute().catch(() => {});
  await save();
  emit();
  await postNotification();
}

export async function resumeCardio() {
  if (!session || !session.paused) return;
  session.paused = false;
  session.segmentStart = Date.now();
  await save();
  await startSteps();
  resumeRoute().catch(() => {});
  emit();
  await postNotification();
}

/** Stop, save to the workout history (counts for the streak and today's burn). */
export async function finishCardio() {
  if (!session) return null;
  await closeSegment();
  session.paused = true;
  const snap = snapshot();
  const kind = session.kind;
  const bodyKg = session.bodyKg;
  const heightCm = session.heightCm;
  const target = session.target;
  const targetDoneSec = session.targetDoneSec;
  const startedAt = session.startedAt;
  stopSteps();
  stopLoops();
  session = null;
  const raw = await finishRoute().catch(() => []);
  const route = compactRoute(raw);
  gpsMeters = 0;
  gpsOn = false;
  snap.route = route;
  // Kilometre splits, rests and pauses, from the points with their times.
  try {
    snap.analysis = analyzeRoute(raw, {
      kind,
      activeSec: snap.elapsedSec,
      totalSec: Math.round((Date.now() - (startedAt || Date.now())) / 1000),
    });
  } catch {
    snap.analysis = null;
  }
  if (target) {
    const reached = snap.km >= target.km * 0.99;
    snap.race = { ...target, reached, finishSec: reached ? targetDoneSec || snap.elapsedSec : null };
  }
  await AsyncStorage.removeItem(KEY).catch(() => {});
  await clearNotification();
  emit();
  if (snap.elapsedSec >= 60 || snap.steps >= 100) {
    // Steps already count towards the day's burn, so only the extra a run burns over
    // walking those steps goes in as workout calories.
    const walkKcal = stepKcal(snap.steps, bodyKg, heightCm);
    const date = toLocalISODate(new Date(snap.startedAt));
    await saveWorkoutLog({
      date,
      dayName: snap.label,
      planName: 'Cardio',
      durationMin: Math.max(1, Math.round(snap.elapsedSec / 60)),
      kcal: Math.max(0, Math.round(snap.kcal - (snap.steps ? walkKcal : 0))),
      cardio: { kind, steps: snap.steps, km: snap.km, kcal: snap.kcal, seconds: snap.elapsedSec, route, race: snap.race || null },
      exercises: [],
    });
    markDayActive(date, 2).catch(() => {});
    // Kept with its route so it can be opened, shared or saved again later.
    await addCardio({ ...snap, kind }).catch(() => {});
  }
  return snap;
}

export async function discardCardio() {
  stopSteps();
  stopLoops();
  session = null;
  await finishRoute().catch(() => {});
  gpsMeters = 0;
  gpsOn = false;
  await AsyncStorage.removeItem(KEY).catch(() => {});
  await clearNotification();
  emit();
}

/**
 * Pick up a session that was running when the app was closed. iPhone recovers the steps
 * from the system pedometer; on Android steps taken while the app was closed are lost.
 */
let restoring = null;
export function restoreCardio() {
  if (!restoring) restoring = doRestore().finally(() => (restoring = null));
  return restoring;
}

async function doRestore() {
  listenNative();
  if (session) {
    await takeCardioAction().catch(() => {});
    return snapshot();
  }
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return snapshot();
    const saved = JSON.parse(raw);
    if (!saved?.startedAt || Date.now() - saved.startedAt > 12 * 3600 * 1000) {
      await AsyncStorage.removeItem(KEY);
      return snapshot();
    }
    session = saved;
    gpsMeters = routeMeters(await currentRoute().catch(() => []));
    restoreRoute(session.paused)
      .then(() => {
        gpsOn = true;
        emit();
      })
      .catch(() => {});
    await setupNotifications();
    if (!session.paused) {
      if (Platform.OS === 'android' && !CARDIO_KINDS[session.kind]?.noSteps) {
        // The old counter is gone; start a fresh segment so nothing is double counted.
        session.activeMs += Date.now() - (session.segmentStart || Date.now());
        session.segmentStart = Date.now();
        await save();
      }
      await startSteps();
      startLoops();
    }
    await postNotification();
    emit();
    // A Pause / Resume / Finish pressed while the app was closed.
    await takeCardioAction();
  } catch {
    /* nothing to restore */
  }
  return snapshot();
}
