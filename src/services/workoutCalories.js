/**
 * Calories burned lifting, from what was actually logged.
 *
 * Per set:
 *   - effort: net MET of the movement × body weight × time under load (≈3.5 s a rep).
 *     Big compound lifts (squats, deadlifts, rows…) cost more than isolation work.
 *   - work:   the load moved, weight × reps × ~0.5 m × g, at ~25% muscle efficiency.
 * Plus rest between sets at light effort (capped, so leaving the app open doesn't count).
 *
 * These are active calories (resting burn excluded), so they add on top of steps.
 * It's an estimate; a watch worn during the workout will be more accurate.
 */

const SEC_PER_REP = 3.5;
const REST_NET_MET = 1.5;
const MAX_REST_PER_SET_SEC = 180;
const LB = 0.453592;

const text = (ex) =>
  `${ex?.target || ''} ${ex?.bodyPart || ''} ${ex?.catalogName || ''} ${ex?.name || ''}`.toLowerCase();

/** Net MET (above resting) for an exercise. */
export function metOf(ex) {
  const t = text(ex);
  if (/cardio|burpee|jump|mountain climber|skipping|jog|run|sprint|cycl|bike|rowing machine|battle rope|kettlebell swing/.test(t)) return 7;
  if (/squat|deadlift|lunge|leg press|clean|snatch|thrust|step.?up|upper legs|quad|glute|hamstring|lats|back|traps/.test(t)) return 5;
  if (/chest|pector|bench|shoulder|delt|press|pull|row|dip|push.?up/.test(t)) return 4;
  return 2.5; // arms, abs, calves and other isolation work
}

const kgOf = (weight, unit) => {
  const w = Number(String(weight ?? '').replace(',', '.')) || 0;
  return unit === 'lb' ? w * LB : w;
};

/** Calories for one set; 0 when it has no reps. */
export function setKcal(set, ex, bodyKg = 70, unit = 'kg') {
  const reps = Number(set?.reps) || 0;
  if (!reps) return 0;
  const effort = (metOf(ex) * bodyKg * reps * SEC_PER_REP) / 3600;
  const work = (kgOf(set.weight, unit) * reps * 0.5 * 9.81) / 4184 / 0.25;
  return effort + work;
}

/** Calories for an exercise's completed sets. */
export const exerciseKcal = (sets = [], ex, bodyKg, unit) =>
  sets.reduce((t, s) => t + (s.done ? setKcal(s, ex, bodyKg, unit) : 0), 0);

/**
 * Whole workout: every completed set, plus the rest in between.
 * `exercises` is the day's list; `setsByIndex` is { [i]: sets[] }.
 */
export function workoutKcal({ exercises = [], setsByIndex = {}, bodyKg = 70, unit = 'kg', durationSec = 0 }) {
  let total = 0;
  let activeSec = 0;
  let doneSets = 0;
  exercises.forEach((ex, i) => {
    (setsByIndex[i] || []).forEach((s) => {
      if (!s.done) return;
      total += setKcal(s, ex, bodyKg, unit);
      activeSec += (Number(s.reps) || 0) * SEC_PER_REP;
      doneSets += 1;
    });
  });
  const restSec = Math.min(Math.max(0, durationSec - activeSec), doneSets * MAX_REST_PER_SET_SEC);
  total += (REST_NET_MET * bodyKg * restSec) / 3600;
  return Math.round(total);
}
