/**
 * Active calories (what a walk or run burns on top of resting), so they can be added to a
 * daily calorie target that already includes the resting burn.
 *
 * Walk / run: MET for the actual average speed from the Compendium of Physical Activities,
 * minus 1 MET of resting. Standing still (no distance) burns nothing extra.
 * Steps (daily total): ACSM's net walking cost, 0.5 kcal per kg per km, over the stride.
 */

// [km/h, MET] — walking up to ~7 km/h, running above.
const WALK = [
  [0, 1.0],
  [2.0, 2.0],
  [3.2, 2.8],
  [4.0, 3.0],
  [4.8, 3.5],
  [5.6, 4.3],
  [6.4, 5.0],
  [7.2, 7.0],
];
const RUN = [
  [6.4, 6.0],
  [8.0, 8.3],
  [9.7, 9.8],
  [10.8, 10.5],
  [11.3, 11.0],
  [12.1, 11.5],
  [12.9, 11.8],
  [13.8, 12.3],
  [14.5, 12.8],
  [16.1, 14.5],
  [17.7, 16.0],
  [19.3, 19.0],
];

function interpolate(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i += 1) {
    const [x1, y1] = table[i];
    if (x <= x1) {
      const [x0, y0] = table[i - 1];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return table[table.length - 1][1];
}

/** MET for moving at `kmh` (walking below 7.2 km/h, running above). */
export function metForSpeed(kmh) {
  if (!(kmh > 0)) return 1;
  return kmh < 7.2 ? interpolate(WALK, kmh) : interpolate(RUN, kmh);
}

/** Active kcal for covering `km` in `sec` seconds of moving time. */
export function activeKcal({ km, sec, kg }) {
  const hours = (Number(sec) || 0) / 3600;
  const dist = Number(km) || 0;
  if (hours <= 0 || dist <= 0) return 0;
  // Cap the speed so a GPS jump can't turn a walk into a sprint.
  const kmh = Math.min(dist / hours, 20);
  const weight = Number(kg) || 70;
  return Math.max(0, metForSpeed(kmh) - 1) * weight * hours;
}

/** Walking stride in metres from height (≈ 41% of height); 0.7 m when unknown. */
export const strideM = (heightCm) => (Number(heightCm) > 100 ? (Number(heightCm) / 100) * 0.414 : 0.7);

/** Active kcal for a number of everyday steps (walking). */
export function stepKcal(steps, kg, heightCm) {
  const km = ((Number(steps) || 0) * strideM(heightCm)) / 1000;
  return 0.5 * (Number(kg) || 70) * km;
}

// Cycling [km/h, MET] (Compendium of Physical Activities, leisure to racing).
const CYCLE = [
  [0, 1.0],
  [8, 3.5],
  [14, 5.8],
  [17.5, 6.8],
  [20.5, 8.0],
  [24, 10.0],
  [28, 12.0],
  [32, 15.8],
];

/** Active kcal for riding `km` in `sec` seconds of moving time. */
export function cycleKcal({ km, sec, kg }) {
  const hours = (Number(sec) || 0) / 3600;
  const dist = Number(km) || 0;
  if (hours <= 0 || dist <= 0) return 0;
  const kmh = Math.min(dist / hours, 45);
  return Math.max(0, interpolate(CYCLE, kmh) - 1) * (Number(kg) || 70) * hours;
}
