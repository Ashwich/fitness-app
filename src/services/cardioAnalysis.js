/**
 * Detailed look at a walk / run / ride from its GPS points, worked out once when it's
 * finished (the saved route keeps only positions, not times):
 *
 *   splits     each kilometre: how long it took, of which moving, and its pace
 *   moving     time actually moving vs. resting (stood still, waited at a signal)
 *   stops      each rest of 20 s or more: where, and for how long
 *   paused     time the session was paused with the Pause button
 *   best       fastest and slowest whole kilometre, top speed, climb
 *
 * The tracker only keeps a new point after moving 4 m, so standing still shows up as a gap
 * between two points that are close together. Segments are the parts between pauses; the
 * time between segments is paused time and never counts.
 *
 * Points: [lat, lng, t(ms), altitude?]
 */
import { metersBetween } from './routeTracker';

const REST_SPEED = { walk: 0.45, run: 0.6, cycle: 1.2 }; // m/s: slower than this is resting
const MIN_STOP_SEC = 20;

const round = (n, d = 0) => {
  const f = 10 ** d;
  return Math.round((Number(n) || 0) * f) / f;
};

/**
 * @param segs      [[ [lat, lng, t, alt?], … ], …] as recorded (with times)
 * @param kind      'walk' | 'run' | 'cycle'
 * @param activeSec time the session ran (pauses excluded)
 * @param totalSec  time from start to finish (pauses included)
 */
export function analyzeRoute(segs, { kind = 'walk', activeSec = 0, totalSec = 0 } = {}) {
  const restSpeed = REST_SPEED[kind] || REST_SPEED.walk;
  const splits = [];
  const stops = [];
  let dist = 0; // metres so far
  let movingMs = 0;
  let restMs = 0;
  let splitStartT = null;
  let splitMoveMs = 0;
  let splitRestMs = 0;
  let nextKm = 1000;
  let maxSpeed = 0; // m/s, over ~3 points so one jumpy fix doesn't count
  let climb = 0;
  let lastAlt = null;

  const valid = (segs || []).filter((s) => Array.isArray(s) && s.length > 1 && s.every((p) => Number.isFinite(p?.[2])));
  if (!valid.length) return null;

  let splitPausedMs = 0; // paused time inside the current kilometre
  let prevEnd = null;
  for (const seg of valid) {
    if (splitStartT == null) splitStartT = seg[0][2];
    // A new segment after a pause: the split clock skips the paused time.
    if (prevEnd != null) splitPausedMs += Math.max(0, seg[0][2] - prevEnd);
    prevEnd = seg[seg.length - 1][2];
    for (let i = 1; i < seg.length; i++) {
      const a = seg[i - 1];
      const b = seg[i];
      const d = metersBetween(a, b);
      const dtMs = Math.max(0, b[2] - a[2]);
      const speed = dtMs > 0 ? d / (dtMs / 1000) : 0;
      const resting = dtMs / 1000 >= MIN_STOP_SEC && speed < restSpeed;
      // A rest is the gap minus the time a slow walk over that distance would take.
      const moveMs = resting ? Math.min(dtMs, (d / Math.max(restSpeed * 2, 0.9)) * 1000) : dtMs;
      const thisRest = dtMs - moveMs;
      if (resting && thisRest >= MIN_STOP_SEC * 1000) {
        stops.push({ lat: round(a[0], 5), lng: round(a[1], 5), at: a[2], sec: Math.round(thisRest / 1000), km: round(dist / 1000, 2) });
      }
      movingMs += moveMs;
      restMs += thisRest;

      if (i >= 3) {
        const c = seg[i - 3];
        const dd = metersBetween(c, seg[i - 2]) + metersBetween(seg[i - 2], a) + d;
        const tt = (b[2] - c[2]) / 1000;
        if (tt > 2) maxSpeed = Math.max(maxSpeed, dd / tt);
      }
      const alt = Number(b[3]);
      if (b.length > 3 && Number.isFinite(alt)) {
        // Small wobbles in GPS height aren't hills.
        if (lastAlt == null) lastAlt = alt;
        else if (alt - lastAlt > 3) {
          climb += alt - lastAlt;
          lastAlt = alt;
        } else if (lastAlt - alt > 3) lastAlt = alt;
      }

      // Kilometre boundaries inside this step: its time is shared out by distance.
      let used = 0; // metres of this step already in earlier splits
      while (d > 0 && dist + d >= nextKm) {
        const part = nextKm - (dist + used);
        const frac = part / d;
        const tAt = a[2] + dtMs * ((used + part) / d);
        splitMoveMs += moveMs * frac;
        splitRestMs += thisRest * frac;
        const sec = Math.round((tAt - splitStartT - splitPausedMs) / 1000);
        splits.push(closeSplit(splits.length + 1, splitMoveMs, splitRestMs, 1000, sec));
        splitStartT = tAt;
        splitPausedMs = 0;
        splitMoveMs = 0;
        splitRestMs = 0;
        used += part;
        nextKm += 1000;
      }
      const left = d > 0 ? (d - used) / d : 1;
      splitMoveMs += moveMs * left;
      splitRestMs += thisRest * left;
      dist += d;
    }
  }

  // The last, partial kilometre (only if it's long enough to say something).
  const partM = dist - (nextKm - 1000);
  if (partM >= 100) {
    splits.push(closeSplit(splits.length + 1, splitMoveMs, splitRestMs, partM, null));
  }

  const whole = splits.filter((s) => !s.partial);
  const byPace = whole.slice().sort((x, y) => x.paceSec - y.paceSec);
  const movingSec = Math.round(movingMs / 1000);
  const restSec = Math.max(0, Math.round(restMs / 1000));
  const pausedSec = Math.max(0, Math.round((totalSec || 0) - (activeSec || 0)));
  const km = dist / 1000;
  return {
    v: 1,
    km: round(km, 2),
    movingSec,
    restSec,
    pausedSec,
    // Pace over moving time only (what you held while actually going).
    movingPaceSec: km > 0.05 ? Math.round(movingSec / km) : null,
    avgKmh: movingSec > 0 ? round(km / (movingSec / 3600), 1) : 0,
    maxKmh: round(Math.min(maxSpeed * 3.6, kind === 'cycle' ? 80 : 30), 1),
    climbM: Math.round(climb),
    splits,
    fastest: byPace[0]?.n || null,
    slowest: byPace.length > 1 ? byPace[byPace.length - 1].n : null,
    stops: stops.slice(0, 60),
  };
}

/** One split. `sec` is clock time for the kilometre (rest included); pace is per km. */
function closeSplit(n, moveMs, restMs, meters, sec) {
  const moveSec = Math.round(moveMs / 1000);
  const restSec = Math.round(restMs / 1000);
  const total = sec != null ? Math.max(sec, moveSec) : moveSec + restSec;
  const perKm = meters > 0 ? Math.round(total / (meters / 1000)) : null;
  return {
    n,
    m: Math.round(meters),
    partial: meters < 1000,
    sec: total,
    moveSec,
    restSec,
    paceSec: perKm,
  };
}

/** "5:42" for seconds per km. */
export const paceText = (sec) =>
  sec && Number.isFinite(sec) ? `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')}` : '—';

/** "1 h 5 min", "4 min 20 s", "35 s". */
export function durationText(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h) return `${h} h ${m} min`;
  if (m) return `${m} min${s % 60 ? ` ${s % 60} s` : ''}`;
  return `${s} s`;
}
