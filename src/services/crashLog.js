import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, Platform } from 'react-native';

/**
 * Remembers a JavaScript error that closed the app, and shows it once on the next launch so
 * a tester can screenshot it (release builds give no other clue). Native crashes aren't
 * caught here — those are in TestFlight / Play Console crash reports.
 */

const KEY = 'fitsera_last_crash_v1';

export function describeError(error) {
  const msg = String(error?.message || error || 'Unknown error');
  const stack = String(error?.stack || '')
    .split('\n')
    .slice(0, 6)
    .join('\n');
  return `${msg}${stack ? `\n\n${stack}` : ''}`;
}

export function recordCrash(error, where = 'app') {
  const entry = {
    at: Date.now(),
    where,
    os: `${Platform.OS} ${Platform.Version}`,
    text: describeError(error).slice(0, 1500),
  };
  return AsyncStorage.setItem(KEY, JSON.stringify(entry)).catch(() => {});
}

/** Catch fatal JS errors (outside rendering) before the app closes. Call once at startup. */
export function installCrashHandler() {
  const EU = global.ErrorUtils;
  if (!EU?.getGlobalHandler) return;
  const previous = EU.getGlobalHandler();
  EU.setGlobalHandler((error, isFatal) => {
    if (isFatal) recordCrash(error, 'fatal');
    previous?.(error, isFatal);
  });
}

/** On launch: if the app closed because of an error last time, show it once. */
export async function showLastCrash() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return;
    await AsyncStorage.removeItem(KEY);
    const c = JSON.parse(raw);
    if (!c?.text || Date.now() - c.at > 3 * 24 * 3600 * 1000) return;
    Alert.alert(
      'Fitsera closed unexpectedly',
      `Sorry about that. Please send a screenshot of this to the Fitsera team.\n\n${c.os} · ${new Date(c.at).toLocaleString()}\n\n${c.text}`,
    );
  } catch {
    // Nothing saved.
  }
}
