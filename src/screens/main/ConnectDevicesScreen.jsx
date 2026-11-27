import { useCallback, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Heading,
  Icon,
  IconTile,
  ListCard,
  ListRow,
  Screen,
  Section,
  TopBar,
  Txt,
} from '../../components/ui';
import { HealthConnectCard, useHealthStatus } from '../../components/health/HealthConnectCard';
import { colors } from '../../theme/opengym';
import { STORE_NAME, getDataSources } from '../../services/healthStore';

const ios = Platform.OS === 'ios';

/**
 * How to make each brand's companion app sync into the phone's health store.
 * Menu names move between app versions, so the steps describe where to look.
 */
const BRANDS = [
  {
    name: 'Noise',
    app: 'NoiseFit',
    steps: [
      'Open the NoiseFit app and make sure your watch is paired.',
      `Go to Profile → Connected apps (or Third-party apps).`,
      `Turn on ${STORE_NAME} and allow every data type.`,
    ],
  },
  {
    name: 'boAt',
    app: 'boAt Crest',
    steps: [
      'Open the boAt Crest app and make sure your watch is paired.',
      'Go to Profile → Settings → Third-party apps (or Connected apps).',
      `Turn on ${STORE_NAME} and allow every data type.`,
    ],
  },
  {
    name: 'Samsung Galaxy Watch',
    app: 'Samsung Health',
    steps: ios
      ? ['Galaxy Watch only syncs with Android phones, so it can’t share data on an iPhone.']
      : [
          'Open Samsung Health and tap the ⋮ menu → Settings.',
          'Tap Health Connect and turn sharing on.',
          'Allow Samsung Health to write heart rate, sleep, SpO2, exercise and steps.',
        ],
  },
  {
    name: 'Whoop',
    app: 'Whoop',
    steps: [
      'Open the Whoop app → More → App Settings → Integrations.',
      `Connect ${STORE_NAME} and allow every data type.`,
    ],
  },
  ...(ios
    ? [
        {
          name: 'Apple Watch',
          app: 'Apple Health',
          steps: ['Nothing to do — Apple Watch saves to Apple Health automatically. Just connect Apple Health above.'],
        },
      ]
    : []),
  {
    name: 'Fitbit / Pixel Watch',
    app: 'Fitbit',
    steps: ios
      ? ['Fitbit doesn’t sync to Apple Health on iPhone yet, so its data can’t reach Fitsera.']
      : [
          'Open the Fitbit app → your profile → App settings.',
          'Tap Health Connect, turn it on and allow every data type.',
        ],
  },
  {
    name: 'Garmin',
    app: 'Garmin Connect',
    steps: [
      'Open Garmin Connect → More → Settings → Connected apps.',
      `Choose ${STORE_NAME}, connect it and allow every data type.`,
    ],
  },
  {
    name: 'Amazfit',
    app: 'Zepp',
    steps: [
      'Open the Zepp app → Profile → Add accounts.',
      `Choose ${STORE_NAME} and allow every data type.`,
    ],
  },
  {
    name: 'Other watches',
    app: 'your watch’s app',
    steps: [
      `Fire-Boltt, Xiaomi, OnePlus, realme and most other brands can sync too.`,
      `In your watch’s app, look for “${STORE_NAME}”${ios ? '' : ' or “Google Fit”'} under Settings, Profile or Connected apps and turn it on.`,
    ],
  },
];

function BrandRow({ brand, open, onToggle, last }) {
  return (
    <View style={[styles.brand, !last && styles.brandBorder]}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={({ pressed }) => [styles.brandHead, pressed && { opacity: 0.7 }]}
      >
        <View style={{ flex: 1 }}>
          <Txt style={styles.brandName}>{brand.name}</Txt>
          <Txt style={styles.brandApp}>Syncs through {brand.app}</Txt>
        </View>
        <View style={{ transform: [{ rotate: open ? '90deg' : '0deg' }] }}>
          <Icon name="chevron" size={18} color={colors.label3} strokeWidth={2} />
        </View>
      </Pressable>
      {open ? (
        <View style={styles.steps}>
          {brand.steps.map((s, i) => (
            <View key={i} style={styles.step}>
              <View style={styles.stepNum}>
                <Txt style={styles.stepNumText}>{i + 1}</Txt>
              </View>
              <Txt style={styles.stepText}>{s}</Txt>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export default function ConnectDevicesScreen({ navigation }) {
  const [status, refresh] = useHealthStatus();
  const [sources, setSources] = useState(null);
  const [open, setOpen] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (status?.state === 'connected') getDataSources(7).then(setSources).catch(() => setSources([]));
    }, [status?.state]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    const s = await refresh();
    if (s?.state === 'connected') setSources(await getDataSources(7).catch(() => []));
    setRefreshing(false);
  };

  return (
    <Screen header={<TopBar onBack={() => navigation.goBack()} />} refreshing={refreshing} onRefresh={onRefresh}>
      <Heading
        title="Watch & health data"
        subtitle={`Fitsera reads your watch data from ${STORE_NAME}. Turn on syncing in your watch's app, then connect ${STORE_NAME} here.`}
      />

      <HealthConnectCard status={status} onChange={refresh} showConnected />

      {status?.state === 'connected' ? (
        <Section title="Sending data (last 7 days)">
          {sources?.length ? (
            <ListCard>
              {sources.map((s, i) => (
                <ListRow
                  key={s.label}
                  left={<IconTile name="watch" />}
                  title={s.label}
                  subtitle={s.metrics.join(' · ')}
                  last={i === sources.length - 1}
                />
              ))}
            </ListCard>
          ) : (
            <ListCard>
              <ListRow
                title={sources ? 'No watch data yet' : 'Checking…'}
                subtitle={sources ? 'Turn on syncing in your watch’s app using the steps below, then pull to refresh.' : null}
                last
              />
            </ListCard>
          )}
        </Section>
      ) : null}

      <Section title="Set up your watch">
        <View style={styles.brands}>
          {BRANDS.map((b, i) => (
            <BrandRow
              key={b.name}
              brand={b}
              open={open === b.name}
              onToggle={() => setOpen(open === b.name ? null : b.name)}
              last={i === BRANDS.length - 1}
            />
          ))}
        </View>
      </Section>

      <Txt style={styles.note}>
        Which metrics arrive depends on your watch. Most send steps, heart rate and sleep; SpO2, HRV and workouts depend on the model.
      </Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  brands: { backgroundColor: colors.surface, borderRadius: 20, overflow: 'hidden' },
  brand: { paddingHorizontal: 16 },
  brandBorder: { borderBottomWidth: 1, borderBottomColor: colors.sep },
  brandHead: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, gap: 12 },
  brandName: { fontSize: 15, fontWeight: '600' },
  brandApp: { fontSize: 13, color: colors.label2, marginTop: 2 },
  steps: { gap: 10, paddingBottom: 16 },
  step: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontSize: 12, fontWeight: '700' },
  stepText: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.label },
  note: { fontSize: 12, lineHeight: 17, color: colors.label3, textAlign: 'center', paddingHorizontal: 16 },
});
