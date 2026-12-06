import { Platform } from 'react-native';
import Native from '../../modules/workout-live-activity';
import { toLocalISODate } from '../utils/date';

/**
 * Logging water from the reminder, without opening Fitsera. It only shows when a water
 * reminder is due (never just because the app was opened):
 *  - Android: the reminder is a card with the bottle filling up and buttons for the usual
 *    glass, a second amount, and "Other amount" to type any amount. During a walk / run it
 *    joins the walk notification instead of showing a second one.
 *  - iPhone: the reminder notification has the same buttons (hold or swipe down on it).
 *
 * Drinks logged there wait in native storage; every sync takes them into the app's water
 * log first, then sends today's total and the drink sizes over. The native side (modules/
 * workout-live-activity) only exists in builds made after this was added.
 */

export const DEFAULT_GLASS_ML = 250;
export const GLASS_SIZES = { min: 50, max: 1000, step: 50 };

/** The two Drink buttons: the person's usual glass, and a second amount (a bottle, or less). */
export function drinkSizes(prefs) {
  const glass = Math.min(GLASS_SIZES.max, Math.max(GLASS_SIZES.min, Number(prefs?.waterGlassMl) || DEFAULT_GLASS_ML));
  return { glassMl: glass, altMl: glass < 500 ? 500 : 250 };
}

export const waterLiveSupported = () => typeof Native?.waterSync === 'function';

const listeners = new Set();
/** Called after glasses logged outside the app were added (screens refresh their numbers). */
export function onWaterLiveChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

let nativeSub = null;
function listen() {
  if (nativeSub || !Native?.addListener) return;
  try {
    nativeSub = Native.addListener('onWater', () => {
      syncWaterLive().catch(() => {});
    });
  } catch {
    nativeSub = null;
  }
}

/** Is the bottle wanted? (Settings → Reminders → Water bottle; on by default.) */
export async function waterBottleOn() {
  const { getReminderPrefs } = require('./notificationService');
  const prefs = await getReminderPrefs();
  return prefs.waterBottle !== false;
}

/** Add glasses logged outside the app to the water log. Returns true if any were added. */
async function takeDrinks() {
  let list = [];
  try {
    list = JSON.parse(Native.waterTakeDrinks?.() || '[]');
  } catch {
    list = [];
  }
  if (!Array.isArray(list) || !list.length) return false;
  const { addWaterForDate } = require('./waterIntakeService');
  const byDate = {};
  for (const d of list) {
    if (d?.date && d.ml > 0) byDate[d.date] = (byDate[d.date] || 0) + d.ml;
  }
  for (const [date, ml] of Object.entries(byDate)) await addWaterForDate(date, ml / 1000);
  return true;
}

let running = null;
let again = false;

/** Take outside glasses into the log, then show / refresh (or remove) the bottle. */
export function syncWaterLive() {
  if (!waterLiveSupported()) return Promise.resolve(false);
  listen();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await run();
      } while (again);
      return true;
    } catch (e) {
      console.log('[WaterLive] sync failed:', e?.message);
      return false;
    } finally {
      running = null;
    }
  })();
  return running;
}

async function run() {
  const took = await takeDrinks();
  if (took) {
    listeners.forEach((fn) => fn());
    // Goal may be met now → today's remaining water reminders get dropped.
    require('./notificationService').remindersChanged();
  }
  const notif = require('./notificationService');
  const prefs = await notif.getReminderPrefs();
  if (prefs.waterBottle === false) {
    await Native.waterEnd?.();
    return;
  }
  const { getTodayWaterIntake, getWaterGoal } = require('./waterIntakeService');
  const [litres, goal] = await Promise.all([getTodayWaterIntake(), getWaterGoal()]);
  const ml = Math.round((Number(litres) || 0) * 1000);
  const goalMl = Math.round((Number(goal) || 3) * 1000);
  // Android pops the bottle up itself at reminder times (instead of a separate reminder).
  const remindAt =
    Platform.OS === 'android' && prefs.enabled && prefs.water && (await notif.hasPermission())
      ? notif.waterReminderTimes(prefs, ml >= goalMl)
      : [];
  await Native.waterSync(JSON.stringify({ date: toLocalISODate(), ml, goalMl, ...drinkSizes(prefs), remindAt }));
}
