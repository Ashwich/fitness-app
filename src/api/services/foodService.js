import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '../client';
import { searchFoodDb } from '../../data/foodDatabase';

/**
 * Food search across several sources, merged and de-duplicated (all values per 100 g):
 *   1. Fitsera's bundled list of common Indian / everyday foods  — instant, offline, curated
 *   2. Fitsera backend (/food/search, then /food/search-external)
 *   3. USDA FoodData Central — lab-measured whole foods
 *   4. Open Food Facts — packaged / branded products (label values)
 * Network sources run in parallel with a timeout; whatever answers in time is used.
 * Results are cached per query, and foods the user logs are kept as "recent foods".
 */

const USDA_KEY = (process.env.EXPO_PUBLIC_USDA_API_KEY || 'DEMO_KEY').trim();
const NET_TIMEOUT_MS = 6000;
const SEARCH_CACHE_KEY = 'fitsera_food_search_cache_v1';
const SEARCH_CACHE_TTL = 7 * 24 * 3600 * 1000;
const SEARCH_CACHE_MAX = 80;
const RECENT_KEY = 'fitsera_recent_foods_v1';
const RECENT_MAX = 40;

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};
const round1 = (v) => Math.round(num(v) * 10) / 10;
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const titleCase = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());

const withTimeout = (promise, ms = NET_TIMEOUT_MS) =>
  Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

const fetchJson = async (url) => {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = setTimeout(() => ctrl?.abort(), NET_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl?.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

/** Make every source look the same: per-100 g numbers + display fields. */
const shape = (food, source) => {
  const id = food.id || food.foodId;
  const name = food.name || food.foodName || 'Food';
  return {
    ...food,
    id,
    foodId: food.foodId || id,
    name,
    foodName: name,
    calories: round1(food.calories),
    protein: round1(food.protein),
    carbs: round1(food.carbs),
    fat: round1(food.fat),
    fiber: round1(food.fiber),
    sugar: round1(food.sugar),
    sodium: round1(food.sodium),
    source: food.source || source,
  };
};

/* ---------------------------------------------------------------- sources */

const unwrapList = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.data)) return data.data;
  return [];
};

async function searchBackend(q) {
  try {
    const db = unwrapList((await apiClient.get('/food/search', { params: { query: q } }))?.data);
    if (db.length) return db.map((f) => shape(f, 'fitsera-db'));
    const ext = unwrapList((await apiClient.post('/food/search-external', { query: q }))?.data);
    return ext.map((f) => shape(f, 'fitsera-db'));
  } catch (e) {
    console.log('[FoodService] backend search failed:', e?.message);
    return [];
  }
}

// USDA nutrient numbers: 208 energy kcal, 203 protein, 205 carbs, 204 fat, 291 fiber, 269 sugar, 307 sodium (mg)
const usdaNutrient = (food, number, nutrientId) => {
  const n = (food.foodNutrients || []).find(
    (x) => String(x.nutrientNumber) === number || x.nutrientId === nutrientId,
  );
  return n ? num(n.value) : 0;
};

async function searchUsda(q) {
  const params = [
    `api_key=${encodeURIComponent(USDA_KEY)}`,
    `query=${encodeURIComponent(q)}`,
    'pageSize=12',
    // Generic foods only (branded entries are covered by Open Food Facts).
    `dataType=${encodeURIComponent('Foundation,SR Legacy,Survey (FNDDS)')}`,
  ].join('&');
  const data = await fetchJson(`https://api.nal.usda.gov/fdc/v1/foods/search?${params}`);
  return (data?.foods || [])
    .map((f) => {
      let kcal = usdaNutrient(f, '208', 1008);
      if (!kcal) kcal = usdaNutrient(f, '957', 2047) || usdaNutrient(f, '958', 2048); // Atwater energy
      return shape(
        {
          id: `usda_${f.fdcId}`,
          name: titleCase(f.description),
          calories: kcal,
          protein: usdaNutrient(f, '203', 1003),
          carbs: usdaNutrient(f, '205', 1005),
          fat: usdaNutrient(f, '204', 1004),
          fiber: usdaNutrient(f, '291', 1079),
          sugar: usdaNutrient(f, '269', 2000),
          sodium: usdaNutrient(f, '307', 1093),
        },
        'usda',
      );
    })
    .filter((f) => f.calories > 0);
}

async function searchOpenFoodFacts(q) {
  const params = [
    `search_terms=${encodeURIComponent(q)}`,
    'search_simple=1',
    'action=process',
    'json=1',
    'page_size=12',
    'sort_by=unique_scans_n',
    'fields=code,product_name,product_name_en,brands,nutriments,serving_quantity,serving_size',
  ].join('&');
  // Products sold in India first; fall back to the worldwide catalogue.
  let data = await fetchJson(`https://in.openfoodfacts.org/cgi/search.pl?${params}`);
  if (!data?.products?.length) data = await fetchJson(`https://world.openfoodfacts.org/cgi/search.pl?${params}`);
  return (data?.products || [])
    .map((p) => {
      const n = p.nutriments || {};
      const kcal = num(n['energy-kcal_100g']) || num(n.energy_100g) / 4.184;
      const name = (p.product_name_en || p.product_name || '').trim();
      const brand = String(p.brands || '').split(',')[0].trim();
      const servingG = num(p.serving_quantity);
      return shape(
        {
          id: `off_${p.code}`,
          name: brand && name && !name.toLowerCase().includes(brand.toLowerCase()) ? `${name} (${brand})` : name,
          brand,
          calories: kcal,
          protein: n.proteins_100g,
          carbs: n.carbohydrates_100g,
          fat: n.fat_100g,
          fiber: n.fiber_100g,
          sugar: n.sugars_100g,
          sodium: num(n.sodium_100g) * 1000,
          serving: servingG > 0 ? { label: p.serving_size || `${servingG} g`, grams: servingG } : undefined,
        },
        'openfoodfacts',
      );
    })
    .filter((f) => f.name && f.calories > 0 && f.calories < 950);
}

/* ------------------------------------------------------------------ cache */

let memCache = null;
const loadCache = async () => {
  if (memCache) return memCache;
  try {
    memCache = JSON.parse((await AsyncStorage.getItem(SEARCH_CACHE_KEY)) || '{}');
  } catch {
    memCache = {};
  }
  return memCache;
};
const saveCache = async () => {
  const entries = Object.entries(memCache || {})
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, SEARCH_CACHE_MAX);
  memCache = Object.fromEntries(entries);
  await AsyncStorage.setItem(SEARCH_CACHE_KEY, JSON.stringify(memCache)).catch(() => {});
};

/* ----------------------------------------------------------------- search */

const dedupe = (lists) => {
  const seen = new Set();
  const out = [];
  for (const list of lists) {
    for (const f of list || []) {
      const key = norm(f.name);
      if (!key || seen.has(key) || seen.has(f.id)) continue;
      seen.add(key);
      seen.add(f.id);
      out.push(f);
    }
  }
  return out;
};

/* -------------------------------------------------------------- ranking */

// Words that describe how a food is prepared, not what it is ("White rice, cooked" is rice).
const DESCRIPTORS = new Set([
  'cooked', 'plain', 'boiled', 'steamed', 'white', 'raw', 'fresh', 'homemade', 'home', 'style',
  'regular', 'normal', 'simple', 'whole', 'basic', 'classic', 'no', 'oil', 'without',
]);
const SOURCE_BONUS = { mine: 30, fitsera: 10, 'fitsera-db': 6, indb: 4, recent: 8, usda: 2, openfoodfacts: 0 };

/**
 * How well a food answers the search. The food the person typed comes first ("rice" →
 * white rice), then dishes where it's the main word (jeera rice), then everything that
 * merely contains it (rice bowl, chicken rice bowl).
 */
function relevance(food, q) {
  const terms = norm(q).split(' ').filter(Boolean);
  if (!terms.length) return 0;
  const phrase = terms.join(' ');
  const name = norm(food.name);
  const words = name.split(' ').filter(Boolean);
  const main = norm(String(food.name || '').split(/[,(]/)[0]).split(' ').filter(Boolean);
  // A describing word only counts as one when something follows it ("white rice", not "egg white").
  const core = main.filter((w, i) => !(DESCRIPTORS.has(w) && i < main.length - 1) || main.length === 1);
  const alternatives = String(food.name || '').split(/[,(]/)[0].split('/').map(norm); // "Chapati / roti"
  const hay = `${name} ${food._search || ''} ${norm(food.brand)}`;
  const matched = terms.filter((t) => words.some((w) => w.startsWith(t)) || hay.includes(t)).length;
  let s = (matched / terms.length) * 20 - (matched < terms.length ? 40 : 0);
  if (name === phrase) s += 120;
  if (core.join(' ') === phrase || alternatives.includes(phrase)) s += 100;
  else if (main.slice(0, terms.length).join(' ') === phrase) s += 34; // "whey protein powder"
  if (core.slice(-terms.length).join(' ') === phrase) s += 40; // it's the head word ("jeera rice")
  if (main[0] === terms[0]) s += 8;
  if (!words.some((w) => w.startsWith(terms[0])) && (food._search || '').includes(terms[0])) s += 25; // alias: roti → chapati
  s -= Math.max(0, core.length - terms.length) * 9; // each extra ingredient makes it less "the" food
  s -= Math.max(0, words.length - main.length) * 1.5;
  if (food.brand && !terms.some((t) => norm(food.brand).includes(t))) s -= 6; // packaged, unless you asked for the brand
  return s + (SOURCE_BONUS[food.source] || 0) + Math.min(10, (food.count || 0) * 2);
}

export function rankFoods(query, list) {
  return list
    .map((f, i) => [relevance(f, query), i, f])
    .sort((a, b) => b[0] - a[0] || a[1] - b[1])
    .map(([, , f]) => f);
}

/** Instant results from the bundled list and the person's own foods (while the network search runs). */
export const searchLocalFoods = (query) => rankFoods(query, dedupe([matchMyFoods(query), searchFoodDb(query, 40)])).slice(0, 15);

/**
 * Search every source. Bundled foods first (they're curated for Indian meals),
 * then the backend, USDA and Open Food Facts.
 */
export const searchFood = async (query) => {
  const q = String(query || '').trim();
  if (!q) return [];
  const key = norm(q);
  await loadMyFoods();
  const local = dedupe([matchMyFoods(q), searchFoodDb(q, 40)]);

  const cache = await loadCache();
  const hit = cache[key];
  if (hit && Date.now() - hit.at < SEARCH_CACHE_TTL && hit.items?.length) {
    return rankFoods(q, dedupe([local, hit.items])).slice(0, 40);
  }

  const [backend, usda, off] = await Promise.all([
    withTimeout(searchBackend(q)),
    withTimeout(searchUsda(q)),
    withTimeout(searchOpenFoodFacts(q)),
  ]);
  const remote = dedupe([backend || [], usda || [], off || []]).slice(0, 30);
  if (remote.length) {
    cache[key] = { at: Date.now(), items: remote };
    saveCache();
  }
  return rankFoods(q, dedupe([local, remote])).slice(0, 40);
};

/* -------------------------------------------------------------- my foods */

/**
 * Foods the person made themselves (their protein roti, their whey with the label's numbers),
 * kept per 100 g like every other food, with the serving they entered. They show first in
 * search and under "My foods".
 */
const MY_FOODS_KEY = 'fitsera_my_foods_v1';
let myFoods = null;

async function loadMyFoods() {
  if (myFoods) return myFoods;
  try {
    myFoods = JSON.parse((await AsyncStorage.getItem(MY_FOODS_KEY)) || '[]');
  } catch {
    myFoods = [];
  }
  return myFoods;
}

function matchMyFoods(query) {
  const terms = norm(query).split(' ').filter(Boolean);
  return (myFoods || []).filter((f) => {
    const hay = `${norm(f.name)} ${f._search || ''}`;
    return terms.every((t) => hay.includes(t));
  });
}

export async function getMyFoods() {
  return [...(await loadMyFoods())];
}

/**
 * Save a food from what's on one serving (the way labels and people think):
 * { name, servingLabel, servingGrams, calories, protein, carbs, fat } per serving.
 */
export async function saveMyFood({ id, name, servingLabel, servingGrams, calories, protein, carbs, fat, basedOn }) {
  const list = await loadMyFoods();
  const grams = num(servingGrams) || 100;
  const per100 = (v) => round1((num(v) * 100) / grams);
  const foodId = id || `my_${Date.now().toString(36)}`;
  const food = {
    ...shape(
      {
        id: foodId,
        name: String(name || '').trim() || 'My food',
        calories: per100(calories),
        protein: per100(protein),
        carbs: per100(carbs),
        fat: per100(fat),
        serving: { label: String(servingLabel || '').trim() || '1 serving', grams },
      },
      'mine',
    ),
    basedOn: basedOn || null,
    _search: `${norm(name)} ${norm(basedOn)}`,
  };
  myFoods = [food, ...list.filter((f) => f.id !== foodId)];
  await AsyncStorage.setItem(MY_FOODS_KEY, JSON.stringify(myFoods)).catch(() => {});
  return food;
}

export async function deleteMyFood(id) {
  const list = await loadMyFoods();
  myFoods = list.filter((f) => f.id !== id);
  await AsyncStorage.setItem(MY_FOODS_KEY, JSON.stringify(myFoods)).catch(() => {});
}

/** Saved foods made from this one (e.g. "My protein roti" for roti). */
export async function myVariantsOf(food) {
  const key = norm(food?.name);
  return (await loadMyFoods()).filter((f) => f.basedOn && norm(f.basedOn) === key);
}

/* ----------------------------------------------------------- recent foods */

/** Foods the user logged before, newest first: [{ ...per-100g food, lastAmount, meals, count, at }] */
export async function getRecentFoods() {
  try {
    return JSON.parse((await AsyncStorage.getItem(RECENT_KEY)) || '[]');
  } catch {
    return [];
  }
}

/** Remember a logged food (per-100 g values) so it can be re-added without searching. */
export async function rememberFood(food, { amount, meal } = {}) {
  if (!food) return;
  const list = await getRecentFoods();
  const key = norm(food.name || food.foodName);
  const prev = list.find((f) => norm(f.name) === key);
  const entry = {
    ...shape(food, food.source || 'recent'),
    lastAmount: num(amount) || prev?.lastAmount || 100,
    meals: [...new Set([meal, ...(prev?.meals || [])].filter(Boolean))],
    count: (prev?.count || 0) + 1,
    at: Date.now(),
  };
  delete entry._search;
  const next = [entry, ...list.filter((f) => norm(f.name) !== key)].slice(0, RECENT_MAX);
  await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
}

export async function forgetRecentFood(name) {
  const list = await getRecentFoods();
  const key = norm(name);
  await AsyncStorage.setItem(RECENT_KEY, JSON.stringify(list.filter((f) => norm(f.name) !== key))).catch(() => {});
}

/* -------------------------------------------------------------- details */

/**
 * Get food details by ID
 * @param {string} foodId - Food ID
 * @returns {Promise<Object>} Food details with nutrition data
 */
export const getFoodById = async (foodId) => {
  try {
    const response = await apiClient.get(`/food/${foodId}`);
    return response.data?.data || response.data;
  } catch (error) {
    console.error('[FoodService] Error fetching food by ID:', error);
    throw error;
  }
};

/**
 * Nutrition for `amount` grams. Uses the per-100 g values when present (no API call).
 */
export const getFoodNutrition = async (foodId, amount, foodData = null) => {
  if (foodData && foodData.calories !== undefined) {
    const ratio = amount / 100;
    return {
      calories: (foodData.calories || 0) * ratio,
      protein: (foodData.protein || 0) * ratio,
      carbs: (foodData.carbs || 0) * ratio,
      fat: (foodData.fat || 0) * ratio,
      fiber: (foodData.fiber || 0) * ratio,
      sugar: (foodData.sugar || 0) * ratio,
      sodium: (foodData.sodium || 0) * ratio,
    };
  }
  const response = await apiClient.post('/food/nutrition', { foodId, amount });
  return response.data?.data || response.data;
};

loadMyFoods();
