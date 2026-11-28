import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Linking, Platform } from 'react-native';

let StoreReview = null;
try {
  StoreReview = require('expo-store-review');
} catch {
  StoreReview = null;
}

/**
 * Rating Fitsera. "Rate Fitsera" in Settings opens the store's review page. After a few
 * finished workouts / walks the app asks once in a while (at most 3 times, 60 days apart,
 * never again after they rate).
 */

const KEY = 'fitsera_rate_v1'; // { wins, asked, lastAskedAt, rated }
const WINS_BEFORE_ASK = 3;
const GAP_MS = 60 * 24 * 3600 * 1000;
const FRESH = { wins: 0, asked: 0, lastAskedAt: 0, rated: false };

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

/** Call after something went well (finished a workout / walk). Asks only now and then. */
export async function maybeAskForRating() {
  const s = await getState();
  const next = { ...s, wins: (s.wins || 0) + 1 };
  const due =
    !s.rated && next.wins >= WINS_BEFORE_ASK && (s.asked || 0) < 3 && Date.now() - (s.lastAskedAt || 0) > GAP_MS;
  if (!due) {
    await setState(next);
    return;
  }
  const asked = { ...next, asked: (s.asked || 0) + 1, lastAskedAt: Date.now() };
  await setState(asked);
  Alert.alert('Enjoying Fitsera?', 'A quick rating helps other people find the app.', [
    { text: 'Not now', style: 'cancel' },
    {
      text: 'Rate Fitsera',
      onPress: async () => {
        await setState({ ...asked, rated: true });
        nativeReview();
      },
    },
  ]);
}
