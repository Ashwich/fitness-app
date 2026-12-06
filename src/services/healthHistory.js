import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '../api/client';
import { toLocalISODate } from '../utils/date';
import {
  getDailyMetric,
  getDailySteps,
  getHeartRateDay,
  getHrv,
  getRestingHeartRate,
  getSleep,
  getSpO2,
  isConnected,
} from './healthStore';

/**
 * Wearable history saved to the user's Fitsera account: one summary per day (heart rate,
 * sleep, SpO2, HRV, steps). Synced from Apple Health / Health Connect when the app opens,
 * so old data still shows after the watch is disconnected or the phone is changed.
 */
const LAST_SYNC_KEY = 'fitsera_health_sync_at_v1';
const CACHE_KEY = 'fitsera_health_history_v1';
const SYNC_EVERY_MS = 3 * 3600 * 1000;

const unwrap = (res) => {
  const d = res?.data;
  return d && typeof d === 'object' && 'data' in d ? d.data : d;
};
const hhmm = (ms) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const daysAgo = (n) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() - n);
  return d;
};

/** Daily summaries from the phone's health store for the last `days` days. */
async function readFromDevice(days) {
  const [steps, rhr, hrv, spo2, sleep] = await Promise.all([
    getDailySteps(days).catch(() => null),
    getRestingHeartRate(days).catch(() => null),
    getHrv(days).catch(() => null),
    getSpO2(days).catch(() => null),
    getSleep(days).catch(() => []),
  ]);
  const byDate = {};
  const put = (date, patch) => {
    byDate[date] = { ...(byDate[date] || { date }), ...patch };
  };
  Object.entries(steps || {}).forEach(([date, n]) => n > 0 && put(date, { steps: n }));
  Object.entries(rhr?.daily || {}).forEach(([date, v]) => v != null && put(date, { restingHr: v }));
  Object.entries(hrv?.daily || {}).forEach(([date, v]) => v != null && put(date, { hrv: v }));
  Object.entries(spo2?.daily || {}).forEach(([date, v]) => v != null && put(date, { spo2: v }));
  (sleep || []).forEach((n) =>
    put(n.date, {
      sleepMin: n.asleepMin,
      deepMin: n.deepMin || undefined,
      remMin: n.remMin || undefined,
      lightMin: n.lightMin || undefined,
      awakeMin: n.awakeMin || undefined,
      bedtime: n.start ? hhmm(n.start) : undefined,
      wakeTime: n.end ? hhmm(n.end) : undefined,
      sources: n.source ? n.source.split(', ') : undefined,
    }),
  );
  // Average heart rate for every day sent (so days the app wasn't opened are saved too).
  const tomorrow = daysAgo(-1);
  tomorrow.setHours(0, 0, 0, 0);
  const hrStart = daysAgo(days - 1);
  hrStart.setHours(0, 0, 0, 0);
  const avgHr = await getDailyMetric('heartRate', hrStart, tomorrow).catch(() => null);
  (avgHr || []).forEach((d) => d.value != null && put(d.date, { avgHr: d.value }));
  // Lowest / highest for the last few days (reading every sample is slow).
  for (let i = 0; i < Math.min(days, 3); i += 1) {
    const day = daysAgo(i);
    const hr = await getHeartRateDay(day).catch(() => null);
    if (hr) put(toLocalISODate(day), { avgHr: hr.avg, minHr: hr.min, maxHr: hr.max });
  }
  return Object.values(byDate);
}

/** Push recent days to the server (at most every few hours unless `force`). */
export async function syncHealthHistory({ force = false, days } = {}) {
  try {
    if (!(await isConnected())) return false;
    const last = Number(await AsyncStorage.getItem(LAST_SYNC_KEY)) || 0;
    if (!force && Date.now() - last < SYNC_EVERY_MS) return false;
    // First sync sends a month; after that a week covers late watch syncs.
    const list = await readFromDevice(days || (last ? 7 : 30));
    if (list.length) await apiClient.put('/health/daily', { days: list });
    await AsyncStorage.setItem(LAST_SYNC_KEY, String(Date.now()));
    return true;
  } catch (e) {
    console.log('[HealthHistory] sync failed:', e?.message);
    return false;
  }
}

/** Saved days from the account, oldest first (cached for offline). */
export async function getHealthHistory(days = 90) {
  try {
    const list = unwrap(await apiClient.get('/health/daily', { params: { days } }));
    if (Array.isArray(list)) {
      AsyncStorage.setItem(CACHE_KEY, JSON.stringify(list)).catch(() => {});
      return list;
    }
  } catch {
    // offline
  }
  try {
    return JSON.parse((await AsyncStorage.getItem(CACHE_KEY)) || '[]');
  } catch {
    return [];
  }
}

const SAVED_FIELD = {
  heartRate: 'avgHr',
  restingHr: 'restingHr',
  hrv: 'hrv',
  spo2: 'spo2',
  sleep: 'sleepMin',
  steps: 'steps',
};
let savedCache = { at: 0, days: 0, list: [] };

/**
 * A metric's saved values from the account between two dates: { 'YYYY-MM-DD': value }.
 * Fills the history pages for days the phone no longer has (Health Connect only shares
 * about 30 days back, a watch was disconnected, a new phone...).
 */
export async function getSavedMetric(metric, start) {
  const field = SAVED_FIELD[metric];
  if (!field) return {};
  const days = Math.min(730, Math.max(1, Math.ceil((Date.now() - start.getTime()) / 86400000) + 1));
  // Switching between week / month / year shouldn't refetch every time.
  if (!(savedCache.days >= days && Date.now() - savedCache.at < 60000)) {
    savedCache = { at: Date.now(), days, list: await getHealthHistory(days) };
  }
  const out = {};
  (savedCache.list || []).forEach((d) => {
    const v = Number(d?.[field]);
    if (d?.date && Number.isFinite(v) && v > 0) out[String(d.date).slice(0, 10)] = v;
  });
  return out;
}

/** The newest saved value of a field: { value, date } or null. */
export function latestOf(history, field) {
  for (let i = (history || []).length - 1; i >= 0; i -= 1) {
    if (history[i][field] != null) return { value: history[i][field], date: history[i].date };
  }
  return null;
}

/* ---------------------------------------------------------------- insights */

const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const minutesOfDay = (t) => {
  if (!t) return null;
  const [h, m] = t.split(':').map(Number);
  // Bedtimes after midnight count as late, not early (00:30 → 24:30).
  return (h < 12 ? h + 24 : h) * 60 + m;
};
const hm = (min) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, '0')}m`;

/**
 * Plain-language insights from the saved history plus goal and training:
 * [{ id, tone: 'good' | 'warn' | 'info', title, text }], most important first.
 * `goal` is the profile's primary goal; `workouts` the number of workouts in the last 7 days.
 */
export function healthInsights(history, { goal, age, workouts = 0, stepGoal = 8000 } = {}) {
  const days = history || [];
  const last7 = days.slice(-7);
  const prev = days.slice(-35, -7);
  const out = [];

  // Sleep amount
  const sleeps = last7.map((d) => d.sleepMin).filter((v) => v > 120);
  const sleepAvg = avg(sleeps);
  if (sleeps.length >= 3) {
    const need = age && age < 18 ? 8 * 60 : 7 * 60;
    const training = ['muscle_gain', 'weight_gain', 'performance', 'recomp'].includes(goal) || workouts >= 4;
    if (sleepAvg < need) {
      const short = need - sleepAvg;
      out.push({
        id: 'sleep-short',
        tone: 'warn',
        title: `You need more sleep — about ${hm(short)} a night`,
        text: `You averaged ${hm(sleepAvg)} over the last ${sleeps.length} nights. ${
          training
            ? 'Muscle is built while you sleep: short nights slow recovery and strength gains.'
            : goal === 'weight_loss' || goal === 'get_lean'
              ? 'Short sleep raises hunger hormones and makes fat loss harder.'
              : 'Adults do best with 7–9 hours.'
        } Try going to bed ${Math.round(short / 15) * 15 || 15} minutes earlier.`,
      });
    } else {
      out.push({
        id: 'sleep-good',
        tone: 'good',
        title: 'Your sleep is on track',
        text: `${hm(sleepAvg)} a night on average this week — in the healthy 7–9 hour range.`,
      });
    }
  }

  // Sleep consistency
  const beds = last7.map((d) => minutesOfDay(d.bedtime)).filter((v) => v != null);
  if (beds.length >= 4) {
    const spread = Math.max(...beds) - Math.min(...beds);
    if (spread > 90) {
      out.push({
        id: 'sleep-regular',
        tone: 'warn',
        title: 'Your bedtime moves around a lot',
        text: `It varied by ${hm(spread)} this week. A steady bedtime (even on weekends) improves sleep quality more than extra hours on Sunday.`,
      });
    }
  }

  // Deep sleep share
  const deepShare = last7
    .filter((d) => d.deepMin && d.sleepMin > 180)
    .map((d) => d.deepMin / d.sleepMin);
  if (deepShare.length >= 3 && avg(deepShare) < 0.1) {
    out.push({
      id: 'deep-low',
      tone: 'info',
      title: 'Little deep sleep',
      text: 'Deep sleep was under 10% of your night. Late caffeine, alcohol, heavy late meals and a warm room all reduce it.',
    });
  }

  // Resting heart rate trend (fatigue / stress / illness signal)
  const rhrNow = avg(last7.map((d) => d.restingHr).filter(Boolean));
  const rhrBase = avg(prev.map((d) => d.restingHr).filter(Boolean));
  if (rhrNow && rhrBase && rhrNow - rhrBase >= 5) {
    out.push({
      id: 'rhr-up',
      tone: 'warn',
      title: 'Resting heart rate is up',
      text: `${Math.round(rhrNow)} bpm this week vs ${Math.round(rhrBase)} before. That often means poor recovery, stress, dehydration or a coming cold — take an easier day and sleep more.`,
    });
  } else if (rhrNow && rhrBase && rhrBase - rhrNow >= 3) {
    out.push({
      id: 'rhr-down',
      tone: 'good',
      title: 'Your heart is getting fitter',
      text: `Resting heart rate dropped from ${Math.round(rhrBase)} to ${Math.round(rhrNow)} bpm — a sign your fitness is improving.`,
    });
  }

  // HRV drop (stress / recovery) — the closest thing to a "stress" reading health stores share
  const hrvNow = avg(last7.slice(-3).map((d) => d.hrv).filter(Boolean));
  const hrvBase = avg(days.slice(-30, -3).map((d) => d.hrv).filter(Boolean));
  if (hrvNow && hrvBase && hrvNow < hrvBase * 0.85) {
    out.push({
      id: 'hrv-low',
      tone: 'warn',
      title: 'Body under stress',
      text: `Your HRV (${Math.round(hrvNow)} ms) is well below your usual ${Math.round(hrvBase)} ms — your body is still recovering. Go lighter in training today and prioritise sleep.`,
    });
  }

  // Blood oxygen
  const spo2 = avg(last7.map((d) => d.spo2).filter(Boolean));
  if (spo2 && spo2 < 94) {
    out.push({
      id: 'spo2-low',
      tone: 'warn',
      title: 'Blood oxygen reads low',
      text: `Your watch averaged ${Math.round(spo2)}% this week (normal is 95–100%). Wrist readings can be off, but if you also feel breathless or tired, check with a doctor.`,
    });
  }

  // Steps
  const steps = avg(last7.map((d) => d.steps).filter((v) => v > 0));
  if (steps && steps < stepGoal * 0.7) {
    out.push({
      id: 'steps-low',
      tone: 'info',
      title: 'Move a bit more between workouts',
      text: `You averaged ${Math.round(steps).toLocaleString('en-IN')} steps a day. A 15-minute walk after meals adds ~2,000 steps and helps blood sugar.`,
    });
  }

  // Training vs sleep
  if (workouts >= 5 && sleepAvg && sleepAvg < 7 * 60) {
    out.push({
      id: 'overreach',
      tone: 'warn',
      title: 'Lots of training, not much sleep',
      text: `${workouts} workouts this week on ${hm(sleepAvg)} of sleep. Add a rest day or sleep more to avoid burning out.`,
    });
  }

  if (!out.length) {
    out.push({
      id: 'more-data',
      tone: 'info',
      title: 'Insights are on the way',
      text: 'Wear your watch to bed for a few nights. Sleep, heart rate and recovery insights appear here after 3+ days of data.',
    });
  }
  const order = { warn: 0, info: 1, good: 2 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}
