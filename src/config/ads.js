import { Platform } from 'react-native';

/**
 * AdMob. The app IDs go into the native projects through the config plugin in
 * app.config.js (ADMOB_ANDROID_APP_ID / ADMOB_IOS_APP_ID there); these are the ad units.
 * AdMob apps are per platform: Android and iOS each have their own app and banner unit.
 */
export const BANNER_UNIT = Platform.select({
  android: 'ca-app-pub-7810835129313859/3369640929',
  ios: 'ca-app-pub-7810835129313859/7968854776',
  default: null,
});

/** Banners on or off for the whole app. */
export const ADS_ENABLED = true;
