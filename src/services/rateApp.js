import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Linking, Platform } from 'react-native';

let StoreReview = null;
try {
  StoreReview = require('expo-store-review');
} catch {
  StoreReview = null;
}

/**
 * Rating Fitsera. "Rate Fitsera" in Settings opens the store's review page. The app also
 * asks with a popup (<RatePrompt />): after a few days of using it, or after a few finished
 * workouts / walks. At most 3 times, 60 days apart, never again after they rate.
 */

const KEY = 'fitsera_rate_v1'; // { wins, asked, lastAskedAt, rated, useDays: ['YYYY-MM-DD'] }
const WINS_BEFORE_ASK = 3;
const DAYS_BEFORE_ASK = 3;
const GAP_MS = 60 * 24 * 3600 * 1000;
const FRESH = { wins: 0, asked: 0, lastAskedAt: 0, rated: false, useDays: [] };

const promptListeners = new Set();
/** <RatePrompt /> listens here to show the popup. */
export function onRatePrompt(fn) {
  promptListeners.add(fn);
  return () => promptListeners.delete(fn);
}

async function getState() {
  try {
    return JSON.parse((await AsyncStorage.getItem(KEY)) || 'null') || { ...FRESH };
  } catch {
    return { ...FRESH };
  }
}
const setState = (s) => AsyncStorage.setItem(KEY, JSON.stringify(s)).catch(() => {});

const reviewUrl = () =>
  Platform.OS === 'ios'
    ? 'itms-apps://apps.apple.com/app/id6815134371?action=write-review'
    : 'market://details?id=com.fitsera.app';
const reviewWebUrl = () =>
  Platform.OS === 'ios'
    ? 'https://apps.apple.com/app/id6815134371?action=write-review'
    : 'https://play.google.com/store/apps/details?id=com.fitsera.app&showAllReviews=true';

/** Store review page (Settings → Rate Fitsera). */
export async function rateApp() {
  const s = await getState();
  await setState({ ...s, rated: true });
  try {
    await Linking.openURL(reviewUrl());
  } catch {
    await Linking.openURL(reviewWebUrl()).catch(() => {});
  }
}

/** The store's own rating card inside the app; falls back to the review page. */
async function nativeReview() {
  try {
    if (StoreReview && (await StoreReview.isAvailableAsync()) && (await StoreReview.hasAction())) {
      await StoreReview.requestReview();
      return;
    }
  } catch {
    // Fall back.
  }
  await rateApp();
}

const isDue = (s) => !s.rated && (s.asked || 0) < 3 && Date.now() - (s.lastAskedAt || 0) > GAP_MS;

/** Show the popup (or the plain alert if the popup isn't mounted) and note the ask. */
async function ask(s) {
  const asked = { ...s, asked: (s.asked || 0) + 1, lastAskedAt: Date.now() };
  await setState(asked);
  if (promptListeners.size) {
    promptListeners.forEach((fn) => fn());
    return;
  }
  Alert.alert('Enjoying Fitsera?', 'A quick rating helps other people find the app.', [
    { text: 'Not now', style: 'cancel' },
    { text: 'Rate Fitsera', onPress: () => rateNow() },
  ]);
}

/** "Rate" tapped on the popup: the store's own rating card (or its review page). */
export async function rateNow() {
  const s = await getState();
  await setState({ ...s, rated: true });
  await nativeReview();
}

/** Call after something went well (finished a workout / walk). Asks only now and then. */
export async function maybeAskForRating() {
  const s = await getState();
  const next = { ...s, wins: (s.wins || 0) + 1 };
  if (next.wins >= WINS_BEFORE_ASK && isDue(next)) return ask(next);
  await setState(next);
}

/**
 * Call when the app is opened / comes back. Counts the days Fitsera was used; from the
 * third day it asks (once in a while, see above).
 */
export async function noteAppUse() {
  const s = await getState();
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const days = Array.isArray(s.useDays) ? s.useDays : [];
  const next = days.includes(today) ? s : { ...s, useDays: [...days, today].slice(-30) };
  if (next.useDays?.length >= DAYS_BEFORE_ASK && isDue(next)) return ask(next);
  if (next !== s) await setState(next);
}
