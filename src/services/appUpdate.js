import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Platform } from 'react-native';
import { apiClient } from '../api/client';

let Application = null;
try {
  Application = require('expo-application');
} catch {
  Application = null;
}

/**
 * New-version check. Super admin sets the latest and minimum build per platform (Android
 * versionCode, iOS build number) and the update link; this compares them with the build
 * that is running. "Later" hides the prompt for that version for a day; below the minimum
 * there is no "Later".
 */

const SNOOZE_KEY = 'fitsera_update_snooze_v1'; // { build, until }
const SNOOZE_MS = 24 * 3600 * 1000;

export const currentBuild = () => Number(Application?.nativeBuildVersion) || 0;
export const currentVersion = () => Application?.nativeApplicationVersion || '';

const unwrap = (res) => {
  const d = res?.data;
  return d && typeof d === 'object' && 'data' in d ? d.data : d;
};

/** null when up to date, else { latest, required, url, notes }. */
export async function checkForUpdate({ ignoreSnooze = false } = {}) {
  const build = currentBuild();
  if (!build) return null; // Expo Go / dev
  const info = unwrap(await apiClient.get('/app/version', { params: { platform: Platform.OS }, timeout: 8000 }));
  const latest = Number(info?.latest) || 0;
  if (!latest || build >= latest) return null;
  const required = build < (Number(info?.minimum) || 0);
  if (!required && !ignoreSnooze) {
    try {
      const s = JSON.parse((await AsyncStorage.getItem(SNOOZE_KEY)) || 'null');
      if (s && s.build === latest && s.until > Date.now()) return null;
    } catch {
      // Show it.
    }
  }
  return { latest, required, url: info?.url || storeUrl(), notes: info?.notes || '' };
}

export const snoozeUpdate = (latest) =>
  AsyncStorage.setItem(SNOOZE_KEY, JSON.stringify({ build: latest, until: Date.now() + SNOOZE_MS })).catch(() => {});

export function storeUrl() {
  return Platform.OS === 'ios'
    ? 'https://apps.apple.com/app/id6815134371'
    : 'https://play.google.com/store/apps/details?id=com.fitsera.app';
}

/** Open the update link; the Play Store app when the link is the Play listing. */
export async function openUpdate(url) {
  const target = url || storeUrl();
  if (Platform.OS === 'android' && /play\.google\.com\/store\/apps\/details/.test(target)) {
    const id = (target.match(/[?&]id=([\w.]+)/) || [])[1] || 'com.fitsera.app';
    try {
      await Linking.openURL(`market://details?id=${id}`);
      return;
    } catch {
      // No Play Store app: open the web page.
    }
  }
  await Linking.openURL(target).catch(() => {});
}
