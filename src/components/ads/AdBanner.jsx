import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../theme/opengym';
import { ADS_ENABLED, BANNER_UNIT } from '../../config/ads';
import { AdBelowContext } from './adLayout';

// Missing in Expo Go and in builds made before ads were added: then no banner shows.
let Ads = null;
try {
  Ads = require('react-native-google-mobile-ads');
} catch {
  Ads = null;
}

let starting = null;
let started = false;

/**
 * Ask for ad consent where the law needs it (EEA / UK: Google's consent form, set up in
 * AdMob → Privacy & messaging), then start the ads SDK. Once per app run.
 */
export function startAds() {
  if (!Ads || !ADS_ENABLED) return Promise.resolve(false);
  if (!starting) {
    starting = (async () => {
      try {
        // After the permission prompts, never on top of one (see promptQueue.js).
        await require('../../services/promptQueue')
          .runPrompt(() => Ads.AdsConsent.gatherConsent())
          .catch(() => null);
      } catch {
        // Consent is only required in some regions; ads still start.
      }
      try {
        await Ads.default().initialize();
      } catch {
        // The banner loads anyway; the SDK starts itself on the first request.
      }
      started = true;
      return true;
    })();
  }
  return starting;
}

/**
 * Does this person need a way to change their ad consent (EEA / UK)? AdMob requires a
 * "privacy choices" entry in the app for them; elsewhere it isn't shown.
 */
export async function adPrivacyChoicesNeeded() {
  if (!Ads || !ADS_ENABLED) return false;
  try {
    await startAds();
    const info = await Ads.AdsConsent.getConsentInfo();
    return info?.privacyOptionsRequirementStatus === Ads.AdsConsentPrivacyOptionsRequirementStatus.REQUIRED;
  } catch {
    return false;
  }
}

/** Google's form to change or withdraw ad consent. */
export async function showAdPrivacyChoices() {
  if (!Ads) return;
  try {
    await Ads.AdsConsent.showPrivacyOptionsForm();
  } catch {
    // Form not available right now.
  }
}

const unitId = () => {
  if (!Ads) return null;
  // Google's test ads while developing, so real ads are never clicked by us.
  if (__DEV__) return Ads.TestIds.BANNER || Ads.TestIds.ADAPTIVE_BANNER;
  return BANNER_UNIT;
};

/**
 * Standard 320 × 50 banner, centred at the bottom (kept small on purpose).
 * It takes no space at all until an ad has actually loaded: while loading, or when there
 * is no ad (no fill / offline), nothing shows and the screen looks as if there were no
 * banner. The ad view loads out of sight and only moves into the layout once it has an ad.
 * `bottomInset`: it sits at the very bottom of the screen, so it keeps clear of the home
 * indicator / nav buttons itself (the screen above gives that space back once it shows).
 */
export default function AdBanner({ bottomInset = false, onShownChange }) {
  const insets = useSafeAreaInsets();
  const [ready, setReady] = useState(started);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const retry = useRef(null);

  useEffect(() => {
    if (!ready) startAds().then((ok) => ok && setReady(true));
    return () => clearTimeout(retry.current);
  }, [ready]);

  useEffect(() => {
    onShownChange?.(loaded);
  }, [loaded, onShownChange]);

  const unit = unitId();
  const show = Boolean(Ads && ADS_ENABLED && unit && ready && !failed);
  if (!show) return null;
  return (
    <View
      style={loaded ? [styles.wrap, bottomInset && { paddingBottom: insets.bottom }] : styles.hidden}
      pointerEvents={loaded ? 'auto' : 'none'}
    >
      <Ads.BannerAd
        key={attempt}
        unitId={unit}
        // The standard 320 × 50 banner: the smallest size, so it doesn't eat into the screen.
        size={Ads.BannerAdSize.BANNER}
        onAdLoaded={() => setLoaded(true)}
        onAdFailedToLoad={() => {
          // No ad right now (no fill / offline): take no space, and try again in a minute.
          setLoaded(false);
          setFailed(true);
          clearTimeout(retry.current);
          retry.current = setTimeout(() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }, 60000);
        }}
      />
    </View>
  );
}

/** A stack screen with the banner under it. */
export function WithAdBanner({ children }) {
  // Only while an ad shows does the banner take over the bottom safe-area space.
  const [shown, setShown] = useState(false);
  if (!Ads || !ADS_ENABLED) return children;
  return (
    <View style={styles.screen}>
      <AdBelowContext.Provider value={shown}>
        <View style={styles.screen}>{children}</View>
      </AdBelowContext.Provider>
      <AdBanner bottomInset onShownChange={setShown} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  wrap: { alignItems: 'center', backgroundColor: colors.bg },
  // Loading: laid out off-screen (the ad view still loads) so it takes no space.
  hidden: { position: 'absolute', left: 0, right: 0, top: 10000, opacity: 0 },
});
