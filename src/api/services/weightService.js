import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '../client';

/**
 * Body-weight history: [{ date: 'YYYY-MM-DD', weightKg }], oldest first.
 * Saved on the server (so it survives reinstalls) and cached for offline use.
 */
const CACHE_KEY = 'fitsera_weight_log_v1';

const unwrap = (res) => {
  const d = res?.data;
  return d && typeof d === 'object' && 'data' in d ? d.data : d;
};
const sortByDate = (list) => [...list].sort((a, b) => (a.date < b.date ? -1 : 1));

async function readCache() {
  try {
    return JSON.parse((await AsyncStorage.getItem(CACHE_KEY)) || '[]');
  } catch {
    return [];
  }
}
const writeCache = (list) => AsyncStorage.setItem(CACHE_KEY, JSON.stringify(list)).catch(() => {});

export async function getWeightLog() {
  try {
    const list = unwrap(await apiClient.get('/weight/logs', { params: { days: 3650 } }));
    if (Array.isArray(list)) {
      const clean = sortByDate(list.filter((x) => x?.date && x.weightKg > 0));
      writeCache(clean);
      return clean;
    }
  } catch (e) {
    console.log('[Weight] load failed, using cache:', e?.message);
  }
  return readCache();
}

export async function logWeight(date, weightKg) {
  const kg = Math.round(Number(weightKg) * 10) / 10;
  await apiClient.put('/weight/logs', { date, weightKg: kg });
  const list = (await readCache()).filter((x) => x.date !== date);
  const next = sortByDate([...list, { date, weightKg: kg }]);
  writeCache(next);
  return next;
}

export async function deleteWeight(date) {
  await apiClient.delete(`/weight/logs/${date}`);
  const next = (await readCache()).filter((x) => x.date !== date);
  writeCache(next);
  return next;
}

/** Reading on `date`, or the latest one before it. */
export const weightOn = (list, date) => {
  let hit = null;
  for (const x of list || []) {
    if (x.date <= date) hit = x;
    else break;
  }
  return hit;
};
