import { useEffect, useState } from 'react';
import { AppState, Modal, Platform, StyleSheet, View } from 'react-native';
import { Button, Txt } from './ui';
import { colors } from '../theme/opengym';
import { noteAppUse, onRatePrompt, rateNow } from '../services/rateApp';

const STORE = Platform.OS === 'ios' ? 'the App Store' : 'Google Play';

/**
 * "Enjoying Fitsera?" popup asking for a store rating. When it shows is decided in
 * services/rateApp.js (a few days of use, or a few finished workouts / walks; rarely).
 * The check waits a little after the app opens, so it never lands on top of the launch.
 */
export default function RatePrompt() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const off = onRatePrompt(() => setOpen(true));
    let t = setTimeout(() => noteAppUse().catch(() => {}), 45000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      clearTimeout(t);
      t = setTimeout(() => noteAppUse().catch(() => {}), 20000);
    });
    return () => {
      off();
      clearTimeout(t);
      sub.remove();
    };
  }, []);

  if (!open) return null;
  const close = () => setOpen(false);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Txt style={styles.stars} accessibilityLabel="Five stars">
            ★★★★★
          </Txt>
          <Txt style={styles.title}>Enjoying Fitsera?</Txt>
          <Txt style={styles.text}>
            A quick rating on {STORE} helps other people find the app, and helps us keep making it better.
          </Txt>
          <Button
            title="Rate Fitsera"
            onPress={() => {
              close();
              rateNow().catch(() => {});
            }}
          />
          <Button title="Not now" variant="ghost" onPress={close} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 380, backgroundColor: colors.bg, borderRadius: 24, padding: 24, gap: 12 },
  stars: { fontSize: 34, letterSpacing: 4, color: '#F5B400', textAlign: 'center' },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  text: { fontSize: 15, color: colors.label2, textAlign: 'center', lineHeight: 21 },
});
