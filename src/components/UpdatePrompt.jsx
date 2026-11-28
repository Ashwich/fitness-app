import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Modal, StyleSheet, View } from 'react-native';
import { Button, Icon, Txt } from './ui';
import { colors } from '../theme/opengym';
import { checkForUpdate, currentVersion, openUpdate, snoozeUpdate } from '../services/appUpdate';

const RECHECK_MS = 6 * 3600 * 1000;

/**
 * "Update available" card when a newer Fitsera build is out (set in super admin). Checked
 * at launch and when the app comes back after a few hours. A required update can't be
 * closed.
 */
export default function UpdatePrompt() {
  const [update, setUpdate] = useState(null);
  const lastCheck = useRef(0);

  const check = useCallback(async () => {
    lastCheck.current = Date.now();
    try {
      setUpdate(await checkForUpdate());
    } catch {
      // Offline: try next time.
    }
  }, []);

  useEffect(() => {
    check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && Date.now() - lastCheck.current > RECHECK_MS) check();
    });
    return () => sub.remove();
  }, [check]);

  if (!update) return null;
  const later = () => {
    snoozeUpdate(update.latest);
    setUpdate(null);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={update.required ? () => {} : later}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.icon}>
            <Icon name="bell" size={26} />
          </View>
          <Txt style={styles.title}>{update.required ? 'Please update Fitsera' : 'New version available'}</Txt>
          <Txt style={styles.text}>
            {update.notes ||
              (update.required
                ? 'This version is no longer supported. Update to keep using Fitsera.'
                : 'Update for the latest features and fixes.')}
          </Txt>
          {currentVersion() ? <Txt style={styles.meta}>You have {currentVersion()}</Txt> : null}
          <Button title="Update now" onPress={() => openUpdate(update.url)} />
          {!update.required ? <Button title="Later" variant="ghost" onPress={later} /> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 380, backgroundColor: colors.bg, borderRadius: 24, padding: 24, gap: 12 },
  icon: {
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center' },
  text: { fontSize: 15, color: colors.label2, textAlign: 'center', lineHeight: 21 },
  meta: { fontSize: 12, color: colors.label3, textAlign: 'center' },
});
