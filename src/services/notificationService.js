/**
 * Local reminders (water, meal logging, workout). Everything is scheduled on-device,
 * so it works without a push server.
 *
 * Why reminders weren't arriving before:
 *   - triggers were `{ hour, minute, repeats }` with no `type`; current expo-notifications
 *     rejects untyped triggers, so nothing was ever scheduled
 *   - no Android notification channel was created
 *   - granting permission didn't schedule anything unless the water toggle was flipped
 *
 * Now: once the user has granted permission, `syncReminders()` (called on app start
 * and whenever a setting changes) makes sure each enabled reminder is scheduled.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isRunningInExpoGo } from 'expo';
import { Alert, Linking, Platform } from 'react-native';

const PREFS_KEY = 'fitsera_reminder_prefs_v1';
const LEGACY_WATER_KEY = 'fitsera_water_reminders';
// v2: Android never raises the importance of an existing channel, so a fresh id makes
// sure reminders pop up (heads-up) for people who installed an older build.
const CHANNEL_ID = 'reminders-v2';
const OLD_CHANNELS = ['reminders'];
const POPUP_ASKED_KEY = 'fitsera_popup_notifs_asked';
const ID_PREFIX = 'fitsera-';

let N = null;
if (!isRunningInExpoGo()) {
  try {
    N = require('expo-notifications');
    N.setNotificationHandler({
      handleNotification: async (n) => {
        // The live workout notification updates often; never pop it over the app.
        const kind = n?.request?.content?.data?.kind;
        const live = kind === 'workout-live' || kind === 'cardio-live';
        return {
          shouldShowAlert: !live,
          shouldShowBanner: !live,
          shouldShowList: true,
          shouldPlaySound: !live,
          shouldSetBadge: false,
        };
      },
    });
  } catch (e) {
    console.log('[Notifications] module unavailable:', e?.message);
    N = null;
  }
}

export const notificationsAvailable = () => Boolean(N);

const DEFAULT_PREFS = {
  enabled: true, // master switch
  water: true,
  waterEveryHours: 3,
  // Drink buttons on the water reminder, to log without opening the app (see waterLive.js).
  waterBottle: true,
  // The usual glass in ml (the first Drink button and the quick add in Hydration).
  waterGlassMl: 250,
  meals: true,
  workout: true,
  workoutHour: 18,
  workoutMinute: 0,
};

/** How often water reminders can come, for the picker in Settings / Hydration. */
export const WATER_INTERVALS = [2, 3, 4];

export async function getReminderPrefs() {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (raw) return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
    // Carry over the old water toggle so nobody is surprised.
    const legacy = await AsyncStorage.getItem(LEGACY_WATER_KEY);
    if (legacy === 'false') return { ...DEFAULT_PREFS, water: false };
  } catch {
    /* fall through */
  }
  return { ...DEFAULT_PREFS };
}

async function saveReminderPrefs(prefs) {
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs)).catch(() => {});
}

async function ensureChannel() {
  if (Platform.OS !== 'android' || !N) return;
  await N.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Reminders',
    description: 'Water, meal and workout reminders',
    importance: N.AndroidImportance.MAX, // heads-up ("floating") notifications
    sound: 'default',
    vibrationPattern: [0, 200, 120, 200],
    lockscreenVisibility: N.AndroidNotificationVisibility?.PUBLIC,
    enableVibrate: true,
  });
  for (const id of OLD_CHANNELS) await N.deleteNotificationChannelAsync?.(id).catch(() => {});
}

/** Android: open the system screen for our reminders channel (pop-up / floating switch). */
export async function openPopupSettings() {
  if (Platform.OS !== 'android') return Linking.openSettings();
  const pkg = 'com.fitsera.app';
  try {
    await Linking.sendIntent('android.settings.CHANNEL_NOTIFICATION_SETTINGS', [
      { key: 'android.provider.extra.APP_PACKAGE', value: pkg },
      { key: 'android.provider.extra.CHANNEL_ID', value: CHANNEL_ID },
    ]);
  } catch {
    try {
      await Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [
        { key: 'android.provider.extra.APP_PACKAGE', value: pkg },
      ]);
    } catch {
      await Linking.openSettings().catch(() => {});
    }
  }
}

/**
 * Once, after notifications are allowed on Android: many phones (Xiaomi, Oppo, Vivo,
 * Realme…) keep "floating" / pop-up notifications off until the user turns them on,
 * and there's no permission prompt for it — so explain and open the right screen.
 */
export async function askForPopupsOnce() {
  if (Platform.OS !== 'android' || !N) return;
  try {
    if (await AsyncStorage.getItem(POPUP_ASKED_KEY)) return;
    await AsyncStorage.setItem(POPUP_ASKED_KEY, '1');
  } catch {
    return;
  }
  Alert.alert(
    'Turn on pop-up reminders',
    'So reminders show on top of your screen, turn on "Floating notifications" (or "Pop on screen") for Fitsera reminders.',
    [
      { text: 'Not now', style: 'cancel' },
      { text: 'Open settings', onPress: () => openPopupSettings() },
    ],
  );
}

/** Current permission without prompting. */
export async function hasPermission() {
  if (!N) return false;
  try {
    const { status } = await N.getPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

/** Prompt (if the OS still allows prompting). Returns true when granted. */
export async function requestPermission() {
  if (!N) return false;
  try {
    await ensureChannel(); // Android 13 shows the prompt only after a channel exists
    const current = await N.getPermissionsAsync();
    if (current.status === 'granted') return true;
    if (!current.canAskAgain) return false;
    const { status } = await require('./promptQueue').runPrompt(() =>
      N.requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: false },
      }),
    );
    return status === 'granted';
  } catch (e) {
    console.log('[Notifications] permission request failed:', e?.message);
    return false;
  }
}

const daily = (hour, minute = 0) => ({
  type: N.SchedulableTriggerInputTypes.DAILY,
  hour,
  minute,
  ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
});

const at = (date) => ({
  type: N.SchedulableTriggerInputTypes.DATE,
  date,
  ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
});

// Meal and water reminders are one-off alarms for the next few days (not repeating), so
// today's can be skipped once the meal is logged or the water goal is met. They are
// re-planned every time the app opens or something is logged. iOS allows 64 pending.
const DAYS_AHEAD = 5;

const MEALS = [
  // [diary meal key, id, hour, minute, title, body]
  ['breakfast', 'breakfast', 9, 30, 'Log your breakfast', 'Your recent foods are one tap away.'],
  ['brunch', 'lunch', 13, 30, 'Log your lunch', 'Keep today’s calories and protein accurate.'],
  ['dinner', 'dinner', 21, 0, 'Log your dinner', 'Finish today’s food diary before bed.'],
];

const dayAt = (offset, hour, minute) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  d.setHours(hour, minute, 0, 0);
  return d;
};

/** What's already done today: { meals: Set<'breakfast'|'brunch'|'dinner'>, waterDone: bool }. */
async function todayStatus() {
  const meals = new Set();
  let waterDone = false;
  let waterMl = 0;
  let goalMl = 3000;
  try {
    const { getDiaryEntry } = require('../api/services/diaryService');
    const { toLocalISODate } = require('../utils/date');
    const entry = await getDiaryEntry(toLocalISODate()).catch(() => null);
    for (const [key] of MEALS) {
      let items = entry?.[key];
      if (typeof items === 'string') {
        try {
          items = JSON.parse(items);
        } catch {
          items = [];
        }
      }
      if (Array.isArray(items) && items.length) meals.add(key);
    }
  } catch {
    /* unknown → remind as usual */
  }
  try {
    const { getTodayWaterIntake, getWaterGoal } = require('./waterIntakeService');
    const [drunk, goal] = await Promise.all([getTodayWaterIntake(), getWaterGoal()]);
    waterDone = Number(goal) > 0 && Number(drunk) >= Number(goal);
    waterMl = Math.round((Number(drunk) || 0) * 1000);
    goalMl = Math.round((Number(goal) || 3) * 1000);
  } catch {
    /* remind as usual */
  }
  return { meals, waterDone, waterMl, goalMl };
}

// Drink buttons on iPhone water reminders: log water without opening the app (handled
// natively in modules/workout-live-activity/ios/WaterReminderAction.swift).
//   fitsera.water.drink         the usual glass
//   fitsera.water.drink.<ml>    a second amount
//   fitsera.water.custom        "Other amount": they type the ml
// v2: the category's buttons changed (iOS caches a category by id).
const WATER_CATEGORY = 'fitsera-water-v2';
const WATER_DRINK_ACTION = 'fitsera.water.drink';
const WATER_CUSTOM_ACTION = 'fitsera.water.custom';

const bottleOn = (prefs) => {
  if (prefs.waterBottle === false) return false;
  try {
    return require('./waterLive').waterLiveSupported();
  } catch {
    return false;
  }
};

/**
 * iPhone: the bottle picture on a water reminder, filled to the level it will be at (today:
 * what's drunk so far; later days: empty). Drawn natively (WaterBottleImage.swift); the left
 * square is the banner's thumbnail. [] on builds without it.
 */
function bottleAttachment(ml, goalMl, prefs) {
  try {
    const Native = require('../../modules/workout-live-activity').default;
    if (typeof Native?.waterBottleImage !== 'function') return [];
    const { glassMl } = require('./waterLive').drinkSizes(prefs);
    const url = Native.waterBottleImage(Math.round(ml), Math.round(goalMl), glassMl);
    return url
      ? [{ identifier: 'bottle', url, typeHint: 'public.png', thumbnailClipArea: { x: 0, y: 0, width: 0.5, height: 1 } }]
      : [];
  } catch {
    return [];
  }
}

/** Water reminder times (ms) for the next few days: every few hours from 9:00 to 19:00. */
export function waterReminderTimes(prefs, waterDoneToday = false) {
  const out = [];
  const now = Date.now() + 60 * 1000;
  const every = Math.max(2, Number(prefs.waterEveryHours) || 3);
  for (let day = 0; day < DAYS_AHEAD; day++) {
    if (day === 0 && waterDoneToday) continue;
    for (let h = 9; h <= 19; h += every) {
      const when = dayAt(day, h, 0);
      if (when.getTime() > now) out.push(when.getTime());
    }
  }
  return out;
}

function plan(prefs, status) {
  const out = [];
  const now = Date.now() + 60 * 1000;
  // Android with the water bottle: it pops up itself at these times, so no extra reminder.
  const nativeWater = Platform.OS === 'android' && bottleOn(prefs);
  const drinkButton = Platform.OS === 'ios' && bottleOn(prefs);
  for (let day = 0; day < DAYS_AHEAD; day++) {
    if (prefs.water && !nativeWater && !(day === 0 && status.waterDone)) {
      const every = Math.max(2, Number(prefs.waterEveryHours) || 3);
      for (let h = 9; h <= 19; h += every) {
        const when = dayAt(day, h, 0);
        if (when.getTime() <= now) continue;
        out.push({
          identifier: `${ID_PREFIX}water-${day}-${h}`,
          content: {
            title: 'Time for some water 💧',
            body: drinkButton
              ? 'Hold or swipe down to log how much you drank.'
              : 'A glass now keeps you on track for your daily goal.',
            ...(drinkButton ? { categoryIdentifier: WATER_CATEGORY } : {}),
            ...(Platform.OS === 'ios'
              ? { attachments: bottleAttachment(day === 0 ? status.waterMl || 0 : 0, status.goalMl || 3000, prefs) }
              : {}),
          },
          trigger: at(when),
        });
      }
    }
    if (prefs.meals) {
      for (const [key, id, h, m, title, body] of MEALS) {
        if (day === 0 && status.meals.has(key)) continue; // already logged today
        const when = dayAt(day, h, m);
        if (when.getTime() <= now) continue;
        out.push({ identifier: `${ID_PREFIX}meal-${id}-${day}`, content: { title, body }, trigger: at(when) });
      }
    }
  }
  if (prefs.workout) {
    out.push({
      identifier: `${ID_PREFIX}workout`,
      content: { title: 'Workout time 💪', body: 'Your next session is ready in Train.' },
      trigger: daily(Number(prefs.workoutHour ?? 18), Number(prefs.workoutMinute) || 0),
    });
  }
  return out;
}

async function cancelOurs() {
  const scheduled = await N.getAllScheduledNotificationsAsync().catch(() => []);
  await Promise.all(
    (scheduled || [])
      // Old builds scheduled water reminders with random ids — clear anything untagged too.
      .map((n) => n.identifier)
      .map((id) => N.cancelScheduledNotificationAsync(id).catch(() => {})),
  );
}

/**
 * Make the scheduled reminders match the saved preferences.
 * `prompt`: ask for permission if it hasn't been decided yet.
 * Returns { granted, scheduled }.
 */
export async function syncReminders({ prompt = false } = {}) {
  if (!N) return { granted: false, scheduled: 0 };
  try {
    await ensureChannel();
    const prefs = await getReminderPrefs();
    const granted = prompt && prefs.enabled ? await requestPermission() : await hasPermission();
    await cancelOurs();
    if (!granted || !prefs.enabled) return { granted, scheduled: 0 };
    if (prompt) askForPopupsOnce();
    if (Platform.OS === 'ios' && bottleOn(prefs)) {
      const { glassMl, altMl } = require('./waterLive').drinkSizes(prefs);
      await N.setNotificationCategoryAsync(WATER_CATEGORY, [
        { identifier: WATER_DRINK_ACTION, buttonTitle: `Drink ${glassMl} ml 💧`, options: { opensAppToForeground: false } },
        { identifier: `${WATER_DRINK_ACTION}.${altMl}`, buttonTitle: `Drink ${altMl} ml`, options: { opensAppToForeground: false } },
        {
          identifier: WATER_CUSTOM_ACTION,
          buttonTitle: 'Other amount…',
          textInput: { submitButtonTitle: 'Log', placeholder: 'ml, e.g. 300' },
          options: { opensAppToForeground: false },
        },
      ]).catch(() => {});
    }
    const items = plan(prefs, await todayStatus());
    // Other features' alarms are planned here too (re-planning cancels everything first).
    try {
      items.push(...(await require('./fastingService').fastingReminders(CHANNEL_ID)));
    } catch {
      // Fasting reminder is optional.
    }
    for (const item of items) {
      await N.scheduleNotificationAsync({
        identifier: item.identifier,
        content: { ...item.content, sound: 'default' },
        trigger: item.trigger,
      });
    }
    // Android: the water bottle's own reminder times follow the same settings.
    try {
      require('./waterLive').syncWaterLive();
    } catch {
      // Older build without the bottle.
    }
    return { granted, scheduled: items.length };
  } catch (e) {
    console.log('[Notifications] sync failed:', e?.message);
    return { granted: false, scheduled: 0 };
  }
}

let resyncTimer = null;
/**
 * Something was logged (food, water): re-plan so today's reminder for it is dropped.
 * Debounced, and never prompts for permission.
 */
export function remindersChanged() {
  if (!N) return;
  clearTimeout(resyncTimer);
  resyncTimer = setTimeout(() => {
    syncReminders().catch(() => {});
  }, 1500);
}

/** Update preferences, then reschedule. Turning something on prompts for permission. */
export async function updateReminderPrefs(patch) {
  const prefs = { ...(await getReminderPrefs()), ...patch };
  await saveReminderPrefs(prefs);
  const turningOn = Object.entries(patch).some(([, v]) => v === true);
  return syncReminders({ prompt: turningOn });
}
