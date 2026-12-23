/**
 * GPS route for walks and runs (like Strava): the path is recorded while the session runs,
 * also with the screen off, and drawn in green on a street map.
 *
 *   Android  a foreground location service with its own notification ("Recording your
 *            route") — this needs only the "while using the app" location permission.
 *   iPhone   background location updates (blue pill in the status bar), also with
 *            "while using the app".
 *
 * Points are kept in AsyncStorage so the background task and the app see the same route,
 * as segments (a new one after every pause): [[ [lat, lng, t, altitude?], … ], …]. The times
 * and heights are used for the kilometre splits / rests (cardioAnalysis.js); the route saved
 * with the activity keeps only the positions.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

let Location = null;
let TaskManager = null;
try {
  Location = require('expo-location');
  TaskManager = require('expo-task-manager');
} catch {
  Location = null;
}

export const ROUTE_TASK = 'fitsera-route-task';
const KEY = 'fitsera_route_v1';
const HERE_KEY = 'fitsera_last_here_v1';
const MAX_ACCURACY_M = 35; // ignore fixes worse than this
const MIN_STEP_M = 4; // and points closer than this to the last one
const MAX_SPEED = { walk: 12, run: 12, cycle: 25 }; // m/s: faster jumps are GPS glitches (43 / 90 km/h)
const MODE_KEY = 'fitsera_route_mode_v1';
let mode = 'walk';
// Saved routes and shares stay light: a long run is simplified harder until it fits.
const MAX_SAVED_POINTS = 4000;

let segments = null;
let watchSub = null;
const listeners = new Set();

export const routeAvailable = () => Boolean(Location);

export function onRouteChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const emit = () => listeners.forEach((fn) => fn(segments || []));

/* ------------------------------------------------------------------- maths */

const R = 6371000;
const rad = (d) => (d * Math.PI) / 180;
export function metersBetween(a, b) {
  const dLat = rad(b[0] - a[0]);
  const dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function routeMeters(segs) {
  let m = 0;
  for (const seg of segs || []) for (let i = 1; i < seg.length; i++) m += metersBetween(seg[i - 1], seg[i]);
  return m;
}

/** Fewer points for saving / sharing (Douglas–Peucker, ~3 m tolerance). */
export function simplify(points, tolerance = 3) {
  if (points.length < 3) return points;
  const sq = (x) => x * x;
  // Local metres around the first point are close enough for a run.
  const lat0 = rad(points[0][0]);
  const xy = (p) => [rad(p[1]) * R * Math.cos(lat0), rad(p[0]) * R];
  const distToSeg = (p, a, b) => {
    const [px, py] = xy(p);
    const [ax, ay] = xy(a);
    const [bx, by] = xy(b);
    const l2 = sq(bx - ax) + sq(by - ay);
    let t = l2 ? ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.sqrt(sq(px - (ax + t * (bx - ax))) + sq(py - (ay + t * (by - ay))));
  };
  const keep = new Array(points.length).fill(false);
  keep[0] = keep[points.length - 1] = true;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let max = 0;
    let idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = distToSeg(points[i], points[s], points[e]);
      if (d > max) {
        max = d;
        idx = i;
      }
    }
    if (max > tolerance && idx > 0) {
      keep[idx] = true;
      stack.push([s, idx], [idx, e]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/**
 * Compact route for saving with the workout: segments of [lat, lng] (5 decimals ≈ 1 m).
 * A long route is simplified harder (still within a few metres) so the whole route is
 * always kept, never cut off at a point limit.
 */
export function compactRoute(segs, maxPoints = MAX_SAVED_POINTS) {
  const clean = (segs || []).filter((seg) => Array.isArray(seg) && seg.length > 1);
  let tolerance = 3;
  let out = [];
  for (let i = 0; i < 8; i++) {
    out = clean
      .map((seg) => simplify(seg, tolerance).map((p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]))
      .filter((seg) => seg.length > 1);
    if (out.reduce((n, seg) => n + seg.length, 0) <= maxPoints) break;
    tolerance *= 1.8;
  }
  return out;
}

/* ----------------------------------------------------------------- storage */

async function load() {
  if (segments) return segments;
  try {
    segments = JSON.parse((await AsyncStorage.getItem(KEY)) || '[]');
  } catch {
    segments = [];
  }
  return segments;
}
const persist = () => AsyncStorage.setItem(KEY, JSON.stringify(segments || [])).catch(() => {});

/** Add GPS fixes (from the background task or the foreground watcher). */
async function addFixes(locations) {
  const segs = await load();
  if (!segs.length) segs.push([]);
  const seg = segs[segs.length - 1];
  let changed = false;
  for (const l of locations || []) {
    const c = l?.coords;
    if (!c || (c.accuracy != null && c.accuracy > MAX_ACCURACY_M)) continue;
    const p = [c.latitude, c.longitude, l.timestamp || Date.now()];
    // Height only when the phone trusts it (for the climb in the activity details).
    if (Number.isFinite(c.altitude) && (c.altitudeAccuracy == null || c.altitudeAccuracy < 20)) p.push(Math.round(c.altitude));
    const last = seg[seg.length - 1];
    if (last) {
      const d = metersBetween(last, p);
      const dt = Math.max(1, (p[2] - last[2]) / 1000);
      if (d < MIN_STEP_M || d / dt > (MAX_SPEED[mode] || MAX_SPEED.walk)) continue;
    }
    seg.push(p);
    rememberHere(p[0], p[1]);
    changed = true;
  }
  if (changed) {
    await persist();
    emit();
  }
}

// The background task must be defined when the JS bundle loads (App.jsx imports this file).
if (TaskManager && !TaskManager.isTaskDefined?.(ROUTE_TASK)) {
  try {
    TaskManager.defineTask(ROUTE_TASK, async ({ data, error }) => {
      if (error || !data?.locations) return;
      segments = null; // the app may have changed the file meanwhile
      await loadMode();
      await addFixes(data.locations);
    });
  } catch {
    // Task manager unavailable (Expo Go).
  }
}

/* ----------------------------------------------------------------- control */

/** Ask for location. Returns true when a route can be recorded. */
export async function askLocation() {
  if (!Location) return false;
  try {
    const cur = await Location.getForegroundPermissionsAsync();
    if (cur.status === 'granted') return true;
    const res = await Location.requestForegroundPermissionsAsync();
    return res.status === 'granted';
  } catch {
    return false;
  }
}

async function startUpdates() {
  const options = {
    accuracy: Location.Accuracy.BestForNavigation,
    activityType: Location.ActivityType?.Fitness,
    distanceInterval: 5,
    timeInterval: 3000,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Recording your route',
      notificationBody: 'Fitsera is drawing your route on the map.',
      notificationColor: '#7A9A12',
      killServiceOnDestroy: false,
    },
  };
  try {
    if (await Location.hasStartedLocationUpdatesAsync(ROUTE_TASK).catch(() => false)) return true;
    await Location.startLocationUpdatesAsync(ROUTE_TASK, options);
    return true;
  } catch (e) {
    // No background mode (e.g. a dev build without it): record while the app is open.
    console.log('[Route] background updates unavailable:', e?.message);
    try {
      watchSub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 5, timeInterval: 3000 },
        (l) => addFixes([l]),
      );
      return true;
    } catch {
      return false;
    }
  }
}

async function stopUpdates() {
  watchSub?.remove?.();
  watchSub = null;
  if (!Location) return;
  try {
    if (await Location.hasStartedLocationUpdatesAsync(ROUTE_TASK)) await Location.stopLocationUpdatesAsync(ROUTE_TASK);
  } catch {
    // Already stopped.
  }
}

/** Walk / run / ride: how fast a real move can be (restored for the background task). */
async function setMode(kind) {
  mode = MAX_SPEED[kind] ? kind : 'walk';
  await AsyncStorage.setItem(MODE_KEY, mode).catch(() => {});
}
async function loadMode() {
  const m = await AsyncStorage.getItem(MODE_KEY).catch(() => null);
  if (m && MAX_SPEED[m]) mode = m;
}
loadMode();

/** Start a new route. Returns false if location isn't allowed (the session runs without a map). */
export async function startRoute(kind = 'walk') {
  await setMode(kind);
  segments = [[]];
  await persist();
  emit();
  if (!(await askLocation())) return false;
  // A first fix straight away so the map can centre on the person.
  Location.getLastKnownPositionAsync?.()
    .then((l) => l && addFixes([{ ...l, timestamp: Date.now() }]))
    .catch(() => {});
  return startUpdates();
}

export async function pauseRoute() {
  await stopUpdates();
}

/** After a pause: a new segment, so the line doesn't jump across where they walked unrecorded. */
export async function resumeRoute() {
  const segs = await load();
  if (!segs.length || segs[segs.length - 1].length) segs.push([]);
  await persist();
  if (await askLocation()) await startUpdates();
}

/** Pick up recording after the app restarted mid-session. */
export async function restoreRoute(paused) {
  await load();
  emit();
  if (!paused && (await askLocation())) await startUpdates();
}

/** Stop and hand back the recorded route (and forget it). */
export async function finishRoute() {
  await stopUpdates();
  const segs = await load();
  segments = null;
  await AsyncStorage.removeItem(KEY).catch(() => {});
  emit();
  return segs;
}

export async function currentRoute() {
  return load();
}

/**
 * Follow where the person is while a screen is open (before a walk / run starts): the last
 * known spot straight away, then live fixes. cb([lat, lng, accuracyM]) — null if location
 * isn't allowed. Returns a function that stops it.
 */
export function watchHere(cb) {
  let stopped = false;
  let sub = null;
  (async () => {
    if (!Location || !(await askLocation())) {
      if (!stopped) cb(null);
      return;
    }
    const send = (l) => {
      if (!l?.coords) return;
      rememberHere(l.coords.latitude, l.coords.longitude);
      if (!stopped) cb([l.coords.latitude, l.coords.longitude, l.coords.accuracy || null]);
    };
    Location.getLastKnownPositionAsync().then(send).catch(() => {});
    try {
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 3, timeInterval: 2000 },
        send,
      );
      if (stopped) sub.remove();
    } catch {
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).then(send).catch(() => {});
    }
  })();
  return () => {
    stopped = true;
    sub?.remove?.();
  };
}

/* ------------------------------------------- last known spot (map opening) */

let here = null;
let hereSavedAt = 0;
function rememberHere(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
  here = [lat, lng];
  // Written at most every 30 s; it only has to be roughly right.
  if (Date.now() - hereSavedAt < 30000) return;
  hereSavedAt = Date.now();
  AsyncStorage.setItem(HERE_KEY, JSON.stringify(here)).catch(() => {});
}

/** The last place the phone was seen, [lat, lng] or null: maps open there (their city). */
export async function lastHere() {
  if (here) return here;
  try {
    const p = JSON.parse((await AsyncStorage.getItem(HERE_KEY)) || 'null');
    if (Array.isArray(p) && p.length === 2) here = p;
  } catch {
    // Nothing saved yet.
  }
  if (!here && Location) {
    // Only if location is already allowed: no prompt just for opening a map.
    try {
      const perm = await Location.getForegroundPermissionsAsync();
      if (perm.status === 'granted') {
        const l = await Location.getLastKnownPositionAsync();
        if (l?.coords) rememberHere(l.coords.latitude, l.coords.longitude);
      }
    } catch {
      // Unknown: the map starts zoomed out.
    }
  }
  return here;
}

/** Where the person is now (for centring the map before any route exists). */
export async function hereNow() {
  if (!Location || !(await askLocation())) return null;
  try {
    const l =
      (await Location.getLastKnownPositionAsync()) ||
      (await Location.getCurrentPositionAsync({ accuracy: Platform.OS === 'ios' ? Location.Accuracy.Balanced : Location.Accuracy.High }));
    if (l) rememberHere(l.coords.latitude, l.coords.longitude);
    return l ? [l.coords.latitude, l.coords.longitude] : null;
  } catch {
    return null;
  }
}
