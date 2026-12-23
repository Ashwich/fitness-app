/**
 * One read-only interface over the phone's health store:
 *   - Android: Health Connect (Samsung Health, NoiseFit, boAt Crest, Whoop, Fitbit,
 *     Garmin, Zepp, Google Fit … all sync into it)
 *   - iOS: Apple Health / HealthKit (Apple Watch plus the same companion apps)
 *
 * Fitsera never talks to a watch directly. Each brand's own app writes into the store
 * and we read from there, so every brand that syncs works without brand-specific code.
 *
 * Every getter resolves to `null` (or an empty list) when the store is unavailable, the
 * user hasn't granted that metric, or no device has written it — never throws.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import { toLocalISODate } from '../utils/date';

const isExpoGo =
  Constants.executionEnvironment === 'storeClient' || Constants.appOwnership === 'expo';

const IOS_CONNECTED_KEY = 'fitsera_healthkit_connected_v2';
const HC_PLAY_STORE =
  'market://details?id=com.google.android.apps.healthdata&url=healthconnect%3A%2F%2Fonboarding';

/* ------------------------------------------------------------ native modules */

import { runPrompt } from './promptQueue';

let HC = null; // react-native-health-connect
let HK = null; // react-native-health (AppleHealthKit)
try {
  if (!isExpoGo && Platform.OS === 'android') HC = require('react-native-health-connect');
  if (!isExpoGo && Platform.OS === 'ios') {
    const mod = require('react-native-health');
    const lib = mod.default || mod;
    // react-native-health builds its export with Object.assign({}, NativeModules.AppleHealthKit),
    // but under the New Architecture native module methods are lazy getters, not own
    // enumerable props — so the copy has no methods and initHealthKit is undefined.
    // Talk to the native module directly and keep only the JS constants from the lib.
    const native = require('react-native').NativeModules.AppleHealthKit;
    if (native) {
      HK = new Proxy(
        { Constants: lib.Constants },
        { get: (t, k) => (k in t ? t[k] : native[k]) },
      );
    }
  }
} catch (e) {
  console.log('[HealthStore] native module unavailable:', e?.message);
}

export const STORE_NAME = Platform.OS === 'ios' ? 'Apple Health' : 'Health Connect';

/** Metrics we read. Keys are the app's own names; values map to each platform. */
const HC_READ = [
  'Steps',
  'Distance',
  'ActiveCaloriesBurned',
  'HeartRate',
  'RestingHeartRate',
  'HeartRateVariabilityRmssd',
  'OxygenSaturation',
  'SleepSession',
  'ExerciseSession',
];

const hkPermissions = () => {
  const P = HK?.Constants?.Permissions || {};
  return [
    P.StepCount,
    P.DistanceWalkingRunning,
    P.ActiveEnergyBurned,
    P.HeartRate,
    P.RestingHeartRate,
    P.HeartRateVariability,
    P.OxygenSaturation,
    P.SleepAnalysis,
    P.Workout,
  ].filter(Boolean);
};

/* ------------------------------------------------------------------ status */

let hcInitialized = false;
let hcGranted = new Set(); // record types the user allowed
let hkInitialized = false;

const ensureHc = async () => {
  if (!HC) return false;
  if (hcInitialized) return true;
  try {
    const status = await HC.getSdkStatus();
    if (status !== HC.SdkAvailabilityStatus.SDK_AVAILABLE) return false;
    hcInitialized = await HC.initialize();
    return hcInitialized;
  } catch (e) {
    console.log('[HealthStore] Health Connect init failed:', e?.message);
    return false;
  }
};

const refreshHcGrants = async () => {
  try {
    const granted = await HC.getGrantedPermissions();
    hcGranted = new Set(
      (granted || []).filter((p) => p?.accessType === 'read').map((p) => p.recordType),
    );
  } catch {
    hcGranted = new Set();
  }
  return hcGranted;
};

const initHk = (perms) =>
  new Promise((resolve) => {
    if (typeof HK?.initHealthKit !== 'function') {
      console.log('[HealthStore] AppleHealthKit native module missing initHealthKit');
      return resolve(false);
    }
    try {
      HK.initHealthKit({ permissions: { read: perms, write: [] } }, (err) => {
        if (err) console.log('[HealthStore] initHealthKit error:', err);
        resolve(!err);
      });
    } catch (e) {
      console.log('[HealthStore] initHealthKit threw:', e?.message);
      resolve(false);
    }
  });

/**
 * Where the health store stands on this device.
 * state: 'expo-go' | 'unsupported' | 'install' | 'update' | 'disconnected' | 'connected'
 */
export async function getStatus() {
  if (isExpoGo) return { state: 'expo-go', store: STORE_NAME };
  if (Platform.OS === 'android') {
    if (!HC) return { state: 'unsupported', store: STORE_NAME };
    let sdk;
    try {
      sdk = await HC.getSdkStatus();
    } catch {
      return { state: 'unsupported', store: STORE_NAME };
    }
    if (sdk === HC.SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
      return { state: 'update', store: STORE_NAME };
    }
    if (sdk !== HC.SdkAvailabilityStatus.SDK_AVAILABLE) return { state: 'install', store: STORE_NAME };
    if (!(await ensureHc())) return { state: 'unsupported', store: STORE_NAME };
    const granted = await refreshHcGrants();
    return {
      state: granted.size ? 'connected' : 'disconnected',
      store: STORE_NAME,
      granted: [...granted],
      missing: HC_READ.filter((t) => !granted.has(t)),
    };
  }
  if (Platform.OS === 'ios') {
    if (!HK) return { state: 'unsupported', store: STORE_NAME };
    // HealthKit never reveals read grants; we remember that the sheet was shown.
    const asked = (await AsyncStorage.getItem(IOS_CONNECTED_KEY).catch(() => null)) === '1';
    if (asked && !hkInitialized) hkInitialized = await initHk(hkPermissions());
    return { state: asked && hkInitialized ? 'connected' : 'disconnected', store: STORE_NAME };
  }
  return { state: 'unsupported', store: STORE_NAME };
}

export async function isConnected() {
  return (await getStatus()).state === 'connected';
}

/** Ask for every metric. Shows the Health Connect / Apple Health permission sheet. */
export async function connect() {
  if (Platform.OS === 'android') {
    if (!(await ensureHc())) return false;
    try {
      await runPrompt(() => HC.requestPermission(HC_READ.map((recordType) => ({ accessType: 'read', recordType }))));
    } catch (e) {
      console.log('[HealthStore] permission request failed:', e?.message);
    }
    return (await refreshHcGrants()).size > 0;
  }
  if (Platform.OS === 'ios' && HK) {
    // One permission sheet at a time (see promptQueue.js); no answer → not connected.
    hkInitialized = await runPrompt(() => initHk(hkPermissions())).catch(() => false);
    if (hkInitialized) await AsyncStorage.setItem(IOS_CONNECTED_KEY, '1').catch(() => {});
    return hkInitialized;
  }
  return false;
}

/** Open the store so the user can change which apps share / which metrics Fitsera reads. */
export function openStoreSettings() {
  if (Platform.OS === 'android' && HC) {
    try {
      HC.openHealthConnectSettings();
      return;
    } catch {
      /* fall through */
    }
  }
  if (Platform.OS === 'ios') {
    Linking.openURL('x-apple-health://').catch(() => Linking.openSettings());
    return;
  }
  Linking.openSettings();
}

export function openInstallPage() {
  Linking.openURL(HC_PLAY_STORE).catch(() =>
    Linking.openURL('https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata'),
  );
}

/* ----------------------------------------------------------------- helpers */

const startOfDay = (d = new Date()) => {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
};
const daysAgo = (n) => {
  const d = startOfDay();
  d.setDate(d.getDate() - n);
  return d;
};
const between = (start, end = new Date()) => ({
  operator: 'between',
  startTime: start.toISOString(),
  endTime: end.toISOString(),
});
const can = (type) => Platform.OS === 'ios' ? hkInitialized : hcGranted.has(type);
const avg = (xs) => (xs.length ? xs.reduce((t, v) => t + v, 0) / xs.length : null);
const hk = (method, options) =>
  new Promise((resolve) => {
    if (typeof HK?.[method] !== 'function') return resolve(null);
    try {
      HK[method](options, (err, res) => resolve(err ? null : res));
    } catch {
      resolve(null);
    }
  });

/** Read every page of a Health Connect record type (capped to stay snappy). */
const hcReadAll = async (recordType, start, end = new Date(), maxPages = 10) => {
  if (!can(recordType)) return [];
  const out = [];
  let pageToken;
  try {
    for (let i = 0; i < maxPages; i += 1) {
      const res = await HC.readRecords(recordType, {
        timeRangeFilter: between(start, end),
        pageSize: 1000,
        ascendingOrder: true,
        ...(pageToken ? { pageToken } : {}),
      });
      out.push(...(res?.records || []));
      pageToken = res?.pageToken;
      if (!pageToken) break;
    }
  } catch (e) {
    console.log(`[HealthStore] read ${recordType} failed:`, e?.message);
  }
  return out;
};

const hcAggregate = async (recordType, start, end = new Date()) => {
  if (!can(recordType)) return null;
  try {
    return await HC.aggregateRecord({ recordType, timeRangeFilter: between(start, end) });
  } catch (e) {
    console.log(`[HealthStore] aggregate ${recordType} failed:`, e?.message);
    return null;
  }
};

/* ----------------------------------------------------------- data sources */

const BRANDS = [
  [/noise/i, 'Noise'],
  [/boat|crest/i, 'boAt'],
  [/whoop/i, 'Whoop'],
  [/shealth|samsung/i, 'Samsung Health'],
  [/fitbit/i, 'Fitbit'],
  [/garmin/i, 'Garmin'],
  [/huami|zepp|amazfit/i, 'Amazfit / Zepp'],
  [/xiaomi|mi.?fit/i, 'Xiaomi'],
  [/fireboltt|fire.?boltt/i, 'Fire-Boltt'],
  [/oneplus|ohealth/i, 'OnePlus'],
  [/realme/i, 'realme'],
  [/huawei/i, 'Huawei'],
  [/oura/i, 'Oura'],
  [/polar/i, 'Polar'],
  [/apps\.fitness/i, 'Google Fit'],
  [/watch/i, 'Apple Watch'],
  [/iphone/i, 'iPhone'],
  [/com\.fitsera/i, 'Fitsera'],
];

/** Friendly name for a Health Connect package or HealthKit source name. */
export function sourceLabel(origin) {
  if (!origin) return 'Unknown app';
  const hit = BRANDS.find(([re]) => re.test(origin));
  return hit ? hit[1] : origin;
}

/** Apps/devices that wrote any data in the last `days` days. */
export async function getDataSources(days = 7) {
  if (!(await isConnected())) return [];
  const seen = new Map();
  const add = (origin, metric) => {
    if (!origin) return;
    const label = sourceLabel(origin);
    const entry = seen.get(label) || { label, origin, metrics: new Set() };
    entry.metrics.add(metric);
    seen.set(label, entry);
  };
  const start = daysAgo(days);

  if (Platform.OS === 'android') {
    const checks = [
      ['Steps', 'Steps'],
      ['HeartRate', 'Heart rate'],
      ['OxygenSaturation', 'SpO2'],
      ['SleepSession', 'Sleep'],
      ['ExerciseSession', 'Workouts'],
      ['RestingHeartRate', 'Resting HR'],
      ['HeartRateVariabilityRmssd', 'HRV'],
    ];
    await Promise.all(
      checks.map(async ([type, metric]) => {
        const agg = ['Steps', 'HeartRate', 'RestingHeartRate'].includes(type)
          ? await hcAggregate(type, start)
          : null;
        if (agg?.dataOrigins?.length) agg.dataOrigins.forEach((o) => add(o, metric));
        else (await hcReadAll(type, start, new Date(), 1)).forEach((r) => add(r?.metadata?.dataOrigin, metric));
      }),
    );
  } else {
    const opts = { startDate: start.toISOString(), endDate: new Date().toISOString(), limit: 500 };
    const [st, hr, ox, sl, wk] = await Promise.all([
      hk('getSamples', { ...opts, type: 'StepCount' }),
      hk('getHeartRateSamples', opts),
      hk('getOxygenSaturationSamples', opts),
      hk('getSleepSamples', opts),
      hk('getAnchoredWorkouts', { ...opts, type: 'Workout' }),
    ]);
    (st || []).forEach((s) => add(s.sourceName, 'Steps'));
    (hr || []).forEach((s) => add(s.sourceName, 'Heart rate'));
    (ox || []).forEach((s) => add(s.sourceName, 'SpO2'));
    (sl || []).forEach((s) => add(s.sourceName, 'Sleep'));
    (wk?.data || []).forEach((s) => add(s.sourceName, 'Workouts'));
  }
  return [...seen.values()]
    .filter((s) => s.label !== 'Fitsera')
    .map((s) => ({ ...s, metrics: [...s.metrics] }));
}

/* ------------------------------------------------------------------ steps */

/** Today's steps, de-duplicated by the store across phone + watch. null if unknown. */
export async function getTodayStepsFromStore() {
  if (!(await isConnected())) return null;
  if (Platform.OS === 'android') {
    const agg = await hcAggregate('Steps', startOfDay());
    return agg ? Math.round(agg.COUNT_TOTAL || 0) : null;
  }
  const res = await hk('getStepCount', { date: new Date().toISOString(), includeManuallyAdded: true });
  return res ? Math.round(res.value || 0) : null;
}

/** Steps on any calendar day (today included). null if unknown. */
export async function getStepsForDay(day = new Date()) {
  if (!(await isConnected())) return null;
  const start = startOfDay(day);
  const end = new Date(Math.min(Date.now(), start.getTime() + 86400000));
  if (Platform.OS === 'android') {
    const agg = await hcAggregate('Steps', start, end);
    return agg ? Math.round(agg.COUNT_TOTAL || 0) : null;
  }
  const noon = new Date(start.getTime() + 12 * 3600000);
  const res = await hk('getStepCount', { date: noon.toISOString(), includeManuallyAdded: true });
  return res ? Math.round(res.value || 0) : null;
}

/** { 'YYYY-MM-DD': steps } for the last `days` days (oldest first), or null. */
export async function getDailySteps(days = 30) {
  if (!(await isConnected())) return null;
  const start = daysAgo(days - 1);
  const out = {};
  for (let i = days - 1; i >= 0; i -= 1) out[toLocalISODate(daysAgo(i))] = 0;

  if (Platform.OS === 'android') {
    if (!can('Steps')) return null;
    try {
      const groups = await HC.aggregateGroupByPeriod({
        recordType: 'Steps',
        timeRangeFilter: between(start),
        timeRangeSlicer: { period: 'DAYS', length: 1 },
      });
      (groups || []).forEach((g) => {
        // startTime is the local midnight of that bucket.
        const key = toLocalISODate(new Date(g.startTime));
        if (key in out) out[key] = Math.round(g.result?.COUNT_TOTAL || 0);
      });
      return out;
    } catch (e) {
      console.log('[HealthStore] daily steps failed:', e?.message);
      return null;
    }
  }
  const res = await hk('getDailyStepCountSamples', {
    startDate: start.toISOString(),
    endDate: new Date().toISOString(),
    period: 1440,
    includeManuallyAdded: true,
  });
  if (!res) return null;
  res.forEach((s) => {
    const key = toLocalISODate(new Date(s.startDate));
    if (key in out) out[key] += Math.round(s.value || 0);
  });
  return out;
}

/** Real active calories and distance for a day (default today), if a device recorded them. */
export async function getTodayActivity(day = new Date()) {
  if (!(await isConnected())) return { activeKcal: null, distanceM: null };
  const start = startOfDay(day);
  const end = new Date(Math.min(Date.now(), start.getTime() + 86400000));
  if (Platform.OS === 'android') {
    const [cal, dist] = await Promise.all([
      hcAggregate('ActiveCaloriesBurned', start, end),
      hcAggregate('Distance', start, end),
    ]);
    const kcal = cal?.ACTIVE_CALORIES_TOTAL?.inKilocalories;
    const m = dist?.DISTANCE?.inMeters;
    return { activeKcal: kcal > 0 ? Math.round(kcal) : null, distanceM: m > 0 ? m : null };
  }
  const opts = { startDate: start.toISOString(), endDate: end.toISOString() };
  const noon = new Date(start.getTime() + 12 * 3600000);
  const [cal, dist] = await Promise.all([
    hk('getActiveEnergyBurned', { ...opts, period: 1440 }),
    hk('getDistanceWalkingRunning', { date: noon.toISOString(), unit: 'meter' }),
  ]);
  const kcal = (cal || []).reduce((t, s) => t + (s.value || 0), 0);
  const m = dist?.value;
  return { activeKcal: kcal > 0 ? Math.round(kcal) : null, distanceM: m > 0 ? m : null };
}

/* -------------------------------------------------------------- heart rate */

/** All heart-rate readings in a window as [{ t: ms, bpm, source }], oldest first. */
const heartRateSamples = async (start, end = new Date(), limit = 5000) => {
  if (Platform.OS === 'android') {
    const recs = await hcReadAll('HeartRate', start, end);
    const out = [];
    recs.forEach((r) =>
      (r.samples || []).forEach((s) =>
        out.push({ t: Date.parse(s.time), bpm: s.beatsPerMinute, source: r.metadata?.dataOrigin }),
      ),
    );
    return out.sort((a, b) => a.t - b.t);
  }
  const res = await hk('getHeartRateSamples', {
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    ascending: true,
    limit,
  });
  return (res || []).map((s) => ({ t: Date.parse(s.startDate), bpm: s.value, source: s.sourceName }));
};

/**
 * Heart rate for one calendar day.
 * { latest: {bpm, t, source}, min, max, avg, series: [{t, bpm}] (5-min buckets) } or null.
 */
export async function getHeartRateDay(day = new Date()) {
  if (!(await isConnected())) return null;
  const start = startOfDay(day);
  const end = new Date(Math.min(Date.now(), start.getTime() + 86400000));
  const samples = (await heartRateSamples(start, end)).filter((s) => s.bpm > 0 && s.bpm < 260);
  if (!samples.length) return null;
  const bpms = samples.map((s) => s.bpm);
  const bucketMs = 5 * 60000;
  const buckets = new Map();
  samples.forEach((s) => {
    const k = Math.floor(s.t / bucketMs) * bucketMs;
    const b = buckets.get(k) || [];
    b.push(s.bpm);
    buckets.set(k, b);
  });
  const last = samples[samples.length - 1];
  return {
    latest: { bpm: Math.round(last.bpm), t: last.t, source: sourceLabel(last.source) },
    min: Math.round(Math.min(...bpms)),
    max: Math.round(Math.max(...bpms)),
    avg: Math.round(avg(bpms)),
    count: samples.length,
    series: [...buckets.entries()].map(([t, b]) => ({ t, bpm: Math.round(avg(b)) })),
  };
}

/* ------------------------------------------------- daily vitals (RHR, HRV, SpO2) */

/** Group [{t, v, source}] into { 'YYYY-MM-DD': avg } plus the latest reading. */
const summariseDaily = (points, days, round = 0) => {
  const daily = {};
  for (let i = days - 1; i >= 0; i -= 1) daily[toLocalISODate(daysAgo(i))] = null;
  const groups = {};
  points.forEach((p) => {
    const key = toLocalISODate(new Date(p.t));
    if (key in daily) (groups[key] = groups[key] || []).push(p.v);
  });
  const f = 10 ** round;
  Object.entries(groups).forEach(([k, vs]) => {
    daily[k] = Math.round(avg(vs) * f) / f;
  });
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const last = sorted[sorted.length - 1];
  return {
    daily,
    latest: last ? { value: Math.round(last.v * f) / f, t: last.t, source: sourceLabel(last.source) } : null,
  };
};

const instantPoints = async (hcType, hcField, hkMethod, start, mapHk = (v) => v, end = new Date()) => {
  if (Platform.OS === 'android') {
    const recs = await hcReadAll(hcType, start, end);
    return recs.map((r) => ({ t: Date.parse(r.time), v: r[hcField], source: r.metadata?.dataOrigin }));
  }
  const res = await hk(hkMethod, {
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    ascending: true,
    limit: 20000,
  });
  return (res || []).map((s) => ({ t: Date.parse(s.startDate), v: mapHk(s.value), source: s.sourceName }));
};

/** Resting heart rate: { latest, daily } over the last `days` days, or null. */
export async function getRestingHeartRate(days = 7) {
  if (!(await isConnected())) return null;
  const pts = await instantPoints(
    'RestingHeartRate',
    'beatsPerMinute',
    'getRestingHeartRateSamples',
    daysAgo(days - 1),
  );
  return pts.length ? summariseDaily(pts.filter((p) => p.v > 0), days) : null;
}

/** HRV (RMSSD on Android, SDNN on Apple Health) in milliseconds. */
export async function getHrv(days = 7) {
  if (!(await isConnected())) return null;
  const pts = await instantPoints(
    'HeartRateVariabilityRmssd',
    'heartRateVariabilityMillis',
    'getHeartRateVariabilitySamples',
    daysAgo(days - 1),
    (v) => (v < 1 ? v * 1000 : v), // HealthKit reports seconds by default
  );
  return pts.length ? summariseDaily(pts.filter((p) => p.v > 0), days) : null;
}

/** Blood oxygen (SpO2) as a percentage. */
export async function getSpO2(days = 7) {
  if (!(await isConnected())) return null;
  const pts = await instantPoints(
    'OxygenSaturation',
    'percentage',
    'getOxygenSaturationSamples',
    daysAgo(days - 1),
    (v) => (v <= 1 ? v * 100 : v), // HealthKit reports a 0–1 fraction
  );
  return pts.length ? summariseDaily(pts.filter((p) => p.v >= 50 && p.v <= 100), days) : null;
}

/* ------------------------------------------------------------------ sleep */

// Health Connect SleepStageType → our buckets
const HC_STAGE = { 0: 'asleep', 1: 'awake', 2: 'asleep', 3: 'awake', 4: 'light', 5: 'deep', 6: 'rem' };
const HK_STAGE = { INBED: 'inbed', ASLEEP: 'asleep', CORE: 'light', DEEP: 'deep', REM: 'rem', AWAKE: 'awake' };

/** Total minutes covered by possibly-overlapping [start, end] intervals. */
const unionMinutes = (intervals) => {
  const xs = [...intervals].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cur = null;
  xs.forEach(([s, e]) => {
    if (!cur || s > cur[1]) {
      if (cur) total += cur[1] - cur[0];
      cur = [s, e];
    } else cur[1] = Math.max(cur[1], e);
  });
  if (cur) total += cur[1] - cur[0];
  return Math.round(total / 60000);
};

/**
 * Sleep per night (keyed by the morning you woke up), newest first:
 * [{ date, asleepMin, deepMin, lightMin, remMin, awakeMin, start, end, source }]
 * Overlapping data from several apps (e.g. phone + watch) is merged, not double-counted.
 */
export async function getSleep(nights = 7) {
  if (!(await isConnected())) return [];
  const start = daysAgo(nights);
  start.setHours(12); // the evening before the first night
  return (await sleepNights(start, new Date())).slice(0, nights);
}

/** Every night whose sleep falls between `start` and `end`, newest first. */
async function sleepNights(start, end) {
  const segs = []; // { s, e, stage, source }

  if (Platform.OS === 'android') {
    const sessions = await hcReadAll('SleepSession', start, end);
    sessions.forEach((r) => {
      const source = r.metadata?.dataOrigin;
      const s0 = Date.parse(r.startTime);
      const e0 = Date.parse(r.endTime);
      if (r.stages?.length) {
        r.stages.forEach((st) =>
          segs.push({ s: Date.parse(st.startTime), e: Date.parse(st.endTime), stage: HC_STAGE[st.stage] || 'asleep', source }),
        );
      } else {
        segs.push({ s: s0, e: e0, stage: 'asleep', source });
      }
    });
  } else {
    const res = await hk('getSleepSamples', {
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      limit: 20000,
    });
    (res || []).forEach((x) =>
      segs.push({
        s: Date.parse(x.startDate),
        e: Date.parse(x.endDate),
        stage: HK_STAGE[x.value] || 'asleep',
        source: x.sourceName,
      }),
    );
  }

  // Night key: the date of (end + 6h) — so 11pm segments count toward the next morning.
  const nightsMap = {};
  segs.forEach((g) => {
    if (!(g.e > g.s)) return;
    const key = toLocalISODate(new Date(g.e + 6 * 3600000));
    (nightsMap[key] = nightsMap[key] || []).push(g);
  });

  return Object.entries(nightsMap)
    .map(([date, list]) => {
      const by = (stages) => list.filter((g) => stages.includes(g.stage)).map((g) => [g.s, g.e]);
      const asleep = by(['asleep', 'light', 'deep', 'rem']);
      // Apple "In bed" only counts when nothing recorded actual sleep.
      const asleepMin = unionMinutes(asleep.length ? asleep : by(['inbed']));
      const sources = [...new Set(list.map((g) => sourceLabel(g.source)))];
      return {
        date,
        asleepMin,
        deepMin: unionMinutes(by(['deep'])),
        lightMin: unionMinutes(by(['light'])),
        remMin: unionMinutes(by(['rem'])),
        awakeMin: unionMinutes(by(['awake'])),
        start: Math.min(...list.map((g) => g.s)),
        end: Math.max(...list.map((g) => g.e)),
        source: sources.join(', '),
      };
    })
    .filter((n) => n.asleepMin > 0)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** The night that ended on the morning of `day` (null if none recorded). */
export async function getSleepNight(day = new Date()) {
  if (!(await isConnected())) return null;
  const start = startOfDay(day);
  start.setDate(start.getDate() - 1);
  start.setHours(12);
  const end = new Date(Math.min(Date.now(), start.getTime() + 24 * 3600000));
  const key = toLocalISODate(day);
  return (await sleepNights(start, end)).find((n) => n.date === key) || null;
}

/* --------------------------------------------------------------- workouts */

const EXERCISE_RENAMES = {
  OTHER_WORKOUT: 'Workout',
  BIKING: 'Cycling',
  BIKING_STATIONARY: 'Stationary bike',
  HIGH_INTENSITY_INTERVAL_TRAINING: 'HIIT',
  RUNNING_TREADMILL: 'Treadmill run',
  SOCCER: 'Football',
  FOOTBALL_AMERICAN: 'American football',
  SWIMMING_POOL: 'Pool swim',
  SWIMMING_OPEN_WATER: 'Open-water swim',
};

/** "STRENGTH_TRAINING" → "Strength training", from the library's ExerciseType table. */
const exerciseName = (code) => {
  const key = Object.keys(HC?.ExerciseType || {}).find((k) => HC.ExerciseType[k] === code);
  if (!key) return 'Workout';
  if (EXERCISE_RENAMES[key]) return EXERCISE_RENAMES[key];
  const words = key.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/**
 * Workouts recorded by any app in the last `days` days, newest first:
 * [{ id, name, start, end, durationMin, kcal, distanceM, avgHr, maxHr, source }]
 */
export async function getWorkouts(days = 14) {
  if (!(await isConnected())) return [];
  const start = daysAgo(days - 1);

  if (Platform.OS === 'android') {
    const sessions = (await hcReadAll('ExerciseSession', start)).slice(-30);
    const rows = await Promise.all(
      sessions.map(async (r) => {
        const s = new Date(r.startTime);
        const e = new Date(r.endTime);
        const [hr, cal, dist] = await Promise.all([
          hcAggregate('HeartRate', s, e),
          hcAggregate('ActiveCaloriesBurned', s, e),
          hcAggregate('Distance', s, e),
        ]);
        return {
          id: r.metadata?.id || r.startTime,
          name: r.title || exerciseName(r.exerciseType),
          start: s.getTime(),
          end: e.getTime(),
          durationMin: Math.round((e - s) / 60000),
          kcal: cal?.ACTIVE_CALORIES_TOTAL?.inKilocalories > 0 ? Math.round(cal.ACTIVE_CALORIES_TOTAL.inKilocalories) : null,
          distanceM: dist?.DISTANCE?.inMeters > 0 ? dist.DISTANCE.inMeters : null,
          avgHr: hr?.BPM_AVG ? Math.round(hr.BPM_AVG) : null,
          maxHr: hr?.BPM_MAX ? Math.round(hr.BPM_MAX) : null,
          source: sourceLabel(r.metadata?.dataOrigin),
        };
      }),
    );
    return rows.sort((a, b) => b.start - a.start);
  }

  const res = await hk('getAnchoredWorkouts', {
    startDate: start.toISOString(),
    endDate: new Date().toISOString(),
    type: 'Workout',
  });
  const list = (res?.data || []).slice(-30);
  const hr = list.length ? await heartRateSamples(new Date(Math.min(...list.map((w) => Date.parse(w.start))))) : [];
  return list
    .map((w) => {
      const s = Date.parse(w.start);
      const e = Date.parse(w.end);
      const inside = hr.filter((x) => x.t >= s && x.t <= e).map((x) => x.bpm);
      return {
        id: w.id,
        name: w.activityName || 'Workout',
        start: s,
        end: e,
        durationMin: Math.round((e - s) / 60000),
        kcal: w.calories > 0 ? Math.round(w.calories) : null,
        distanceM: w.distance > 0 ? w.distance * 1609.344 : null, // library returns miles
        avgHr: inside.length ? Math.round(avg(inside)) : null,
        maxHr: inside.length ? Math.round(Math.max(...inside)) : null,
        source: sourceLabel(w.sourceName),
      };
    })
    .sort((a, b) => b.start - a.start);
}

/* ------------------------------------------------------- history by range */

const dayKeys = (start, end) => {
  const out = [];
  const d = startOfDay(start);
  while (d < end) {
    out.push(toLocalISODate(d));
    d.setDate(d.getDate() + 1);
  }
  return out;
};

/** [{ date, value }]: the average of each day's readings (null when there were none). */
const averageByDay = (points, start, end, round = 0) => {
  const groups = {};
  points.forEach((p) => {
    if (p.v == null || Number.isNaN(p.v)) return;
    const k = toLocalISODate(new Date(p.t));
    (groups[k] = groups[k] || []).push(p.v);
  });
  const f = 10 ** round;
  return dayKeys(start, end).map((date) => ({
    date,
    value: groups[date]?.length ? Math.round(avg(groups[date]) * f) / f : null,
  }));
};

/** Daily heart-rate average. Android lets Health Connect do the maths; iOS buckets raw samples. */
async function heartRateByDay(start, end) {
  if (Platform.OS === 'android') {
    if (!can('HeartRate')) return [];
    try {
      const groups = await HC.aggregateGroupByPeriod({
        recordType: 'HeartRate',
        timeRangeFilter: between(start, end),
        timeRangeSlicer: { period: 'DAYS', length: 1 },
      });
      return (groups || [])
        .filter((g) => g.result?.BPM_AVG > 0)
        .map((g) => ({ date: toLocalISODate(new Date(g.startTime)), value: Math.round(g.result.BPM_AVG) }));
    } catch (e) {
      console.log('[HealthStore] heart rate by day failed:', e?.message);
    }
  }
  const samples = (await heartRateSamples(start, end, 100000)).filter((x) => x.bpm > 0 && x.bpm < 260);
  return averageByDay(samples.map((x) => ({ t: x.t, v: x.bpm })), start, end);
}

/** Daily step totals between two dates, or null if the store can't say. */
async function stepsByDay(start, end) {
  if (Platform.OS === 'android') {
    if (!can('Steps')) return null;
    try {
      const groups = await HC.aggregateGroupByPeriod({
        recordType: 'Steps',
        timeRangeFilter: between(start, end),
        timeRangeSlicer: { period: 'DAYS', length: 1 },
      });
      return (groups || []).map((g) => ({
        date: toLocalISODate(new Date(g.startTime)),
        value: Math.round(g.result?.COUNT_TOTAL || 0) || null,
      }));
    } catch (e) {
      console.log('[HealthStore] steps by day failed:', e?.message);
      return null;
    }
  }
  const res = await hk('getDailyStepCountSamples', {
    startDate: start.toISOString(),
    endDate: end.toISOString(),
    period: 1440,
    includeManuallyAdded: true,
  });
  if (!res) return null;
  const out = {};
  res.forEach((x) => {
    const key = toLocalISODate(new Date(x.startDate));
    out[key] = (out[key] || 0) + Math.round(x.value || 0);
  });
  return Object.entries(out).map(([date, value]) => ({ date, value: value || null }));
}

/**
 * One value per calendar day in [start, end) for a metric:
 * heartRate, restingHr, hrv, spo2 (daily averages), sleep (minutes asleep), steps (daily total).
 * Returns [{ date: 'YYYY-MM-DD', value | null }], or null when the store isn't connected.
 */
export async function getDailyMetric(metric, start, end) {
  if (!(await isConnected())) return null;
  const to = new Date(Math.min(end.getTime(), Date.now()));
  // Every day in the period gets a slot; days with no data (or in the future) stay null.
  const pad = (list) => {
    const have = Object.fromEntries((list || []).map((x) => [x.date, x.value]));
    return dayKeys(start, end).map((date) => ({ date, value: have[date] ?? null }));
  };
  if (to <= start) return pad([]);

  switch (metric) {
    case 'heartRate':
      return pad(await heartRateByDay(start, to));
    case 'restingHr': {
      const pts = await instantPoints('RestingHeartRate', 'beatsPerMinute', 'getRestingHeartRateSamples', start, undefined, to);
      return pad(averageByDay(pts.filter((p) => p.v > 0), start, to));
    }
    case 'hrv': {
      const pts = await instantPoints(
        'HeartRateVariabilityRmssd',
        'heartRateVariabilityMillis',
        'getHeartRateVariabilitySamples',
        start,
        (v) => (v < 1 ? v * 1000 : v),
        to,
      );
      return pad(averageByDay(pts.filter((p) => p.v > 0), start, to));
    }
    case 'spo2': {
      const pts = await instantPoints(
        'OxygenSaturation',
        'percentage',
        'getOxygenSaturationSamples',
        start,
        (v) => (v <= 1 ? v * 100 : v),
        to,
      );
      return pad(averageByDay(pts.filter((p) => p.v >= 50 && p.v <= 100), start, to));
    }
    case 'sleep': {
      const from = new Date(start);
      from.setDate(from.getDate() - 1);
      from.setHours(12); // the evening before the first morning
      const nights = await sleepNights(from, to);
      return pad(nights.map((n) => ({ date: n.date, value: n.asleepMin })));
    }
    case 'steps': {
      const list = await stepsByDay(start, to);
      return list ? pad(list) : null;
    }
    default:
      return null;
  }
}
