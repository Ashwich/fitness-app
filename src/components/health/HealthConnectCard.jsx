import { useCallback, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Button, Card, Icon, Txt } from '../ui';
import { colors } from '../../theme/opengym';
import {
  STORE_NAME,
  connect,
  getStatus,
  openInstallPage,
  openStoreSettings,
} from '../../services/healthStore';

/** Health-store connection status, refreshed on focus and when the app returns to foreground. */
export function useHealthStatus() {
  const [status, setStatus] = useState(null);
  const refresh = useCallback(async () => {
    const s = await getStatus().catch(() => ({ state: 'unsupported', store: STORE_NAME }));
    setStatus(s);
    return s;
  }, []);
  useFocusEffect(
    useCallback(() => {
      refresh();
      // Users often grant access inside Health Connect itself and come back.
      const sub = AppState.addEventListener('change', (st) => st === 'active' && refresh());
      return () => sub.remove();
    }, [refresh]),
  );
  return [status, refresh, setStatus];
}

const COPY = {
  'expo-go': {
    title: 'Needs the Fitsera app build',
    body: `${STORE_NAME} can't be reached from Expo Go. Install a development or store build to sync your watch.`,
  },
  unsupported: {
    title: `${STORE_NAME} isn't available`,
    body: 'This phone can’t share health data with apps. Steps will come from the phone’s own sensor.',
  },
  install: {
    title: 'Install Health Connect',
    body: 'Health Connect is Google’s health hub. Your watch app syncs into it and Fitsera reads from it.',
    cta: 'Get Health Connect',
  },
  update: {
    title: 'Update Health Connect',
    body: 'A newer version of Health Connect is needed before Fitsera can read your watch data.',
    cta: 'Update Health Connect',
  },
  disconnected: {
    title: 'Connect your watch',
    body: `Let Fitsera read heart rate, SpO2, sleep, workouts and steps from ${STORE_NAME}. Works with Noise, boAt, Samsung, Whoop, Apple Watch, Fitbit, Garmin and more.`,
    cta: `Connect ${STORE_NAME}`,
  },
};

/**
 * Shows what's needed to get health data flowing. Renders nothing once connected
 * (unless `showConnected`), so it can sit at the top of any screen.
 */
export function HealthConnectCard({ status, onChange, onDismiss, showConnected = false, compact = false }) {
  const [busy, setBusy] = useState(false);
  if (!status) return null;

  if (status.state === 'connected') {
    if (!showConnected) return null;
    const missing = status.missing?.length || 0;
    return (
      <Card style={styles.card}>
        <View style={styles.head}>
          <View style={[styles.dot, { backgroundColor: colors.lime }]}>
            <Icon name="check" size={16} color={colors.ink} strokeWidth={2.25} />
          </View>
          <View style={{ flex: 1 }}>
            <Txt style={styles.title}>Connected to {status.store}</Txt>
            <Txt style={styles.body}>
              {missing
                ? `${missing} metric${missing === 1 ? ' is' : 's are'} switched off. Turn ${missing === 1 ? 'it' : 'them'} on to see everything.`
                : 'Fitsera reads new data every time you open the app.'}
            </Txt>
          </View>
        </View>
        <Button
          title={missing ? 'Allow all metrics' : `Manage in ${status.store}`}
          variant="secondary"
          height={48}
          style={{ backgroundColor: colors.surface2 }}
          onPress={async () => {
            if (missing) {
              setBusy(true);
              try {
                await connect();
              } finally {
                setBusy(false);
              }
              onChange?.();
            } else openStoreSettings();
          }}
          loading={busy}
        />
      </Card>
    );
  }

  const copy = COPY[status.state] || COPY.unsupported;
  const act = async () => {
    if (status.state === 'install' || status.state === 'update') return openInstallPage();
    setBusy(true);
    try {
      await connect();
    } catch (e) {
      console.log('[HealthConnectCard] connect failed:', e?.message);
    } finally {
      setBusy(false);
    }
    onChange?.();
  };

  return (
    <Card tone="ink" style={styles.card}>
      <View style={styles.head}>
        <View style={[styles.dot, { backgroundColor: colors.inkTrack }]}>
          <Icon name="watch" size={18} color={colors.lime} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt style={[styles.title, { color: colors.onInk }]}>{copy.title}</Txt>
          {!compact || !copy.cta ? <Txt style={[styles.body, { color: colors.inkMuted }]}>{copy.body}</Txt> : null}
        </View>
        {onDismiss ? (
          <Pressable
            onPress={onDismiss}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Hide this card"
            style={styles.close}
          >
            <Icon name="close" size={16} color={colors.inkMuted} />
          </Pressable>
        ) : null}
      </View>
      {copy.cta ? (
        busy ? (
          <ActivityIndicator color={colors.lime} />
        ) : (
          <Button title={copy.cta} variant="lime" onPress={act} height={48} />
        )
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16 },
  head: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  close: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '600' },
  body: { fontSize: 13, lineHeight: 18, color: colors.label2, marginTop: 2 },
});
