import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Card, Icon, IconTile, ListCard, ListRow, RoundButton, Screen, Section, TopBar, Txt } from '../../components/ui';
import { HealthConnectCard, useHealthStatus } from '../../components/health/HealthConnectCard';
import { HeartRateLine, hm } from '../../components/charts/DayCharts';
import { colors } from '../../theme/opengym';
import { getHeartRateDay, getHrv, getRestingHeartRate, getSleep, getSpO2, getWorkouts } from '../../services/healthStore';
import { getHealthHistory, healthInsights, latestOf, syncHealthHistory } from '../../services/healthHistory';
import { fetchProfile } from '../../api/services/profileService';
import { getWorkoutHistory } from '../../services/workoutLogService';
import { ageFromDob, primaryGoalOf } from '../../utils/profileTargets';

const INSIGHT_TINT = { warn: colors.orangeSoft, good: colors.lime, info: colors.blueSoft };
const INSIGHT_INK = { warn: colors.orange, good: colors.onLime, info: colors.blue };
const shortDay = (iso) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

function VitalTile({ icon, label, value, unit, tint, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} history`}
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.8 }]}
    >
      <View style={styles.tileTop}>
        <IconTile name={icon} size={32} bg={tint} color={colors.label} />
        <Icon name="chevron" size={16} color={colors.label3} strokeWidth={2} />
      </View>
      <Txt style={styles.tileLabel}>{label}</Txt>
      <Txt style={styles.tileValue}>
        {value ?? '—'}
        {value != null && unit ? <Txt style={styles.tileUnit}> {unit}</Txt> : null}
      </Txt>
    </Pressable>
  );
}

export default function VitalsScreen({ navigation }) {
  const [status, refreshStatus] = useHealthStatus();
  const [data, setData] = useState(null);
  const [saved, setSaved] = useState({ history: [], insights: [] });
  const [refreshing, setRefreshing] = useState(false);

  // Saved history works without the watch (and after it's disconnected).
  const loadSaved = useCallback(async (sync) => {
    if (sync) await syncHealthHistory({ force: true });
    const [history, profile, workouts] = await Promise.all([
      getHealthHistory(60),
      fetchProfile().catch(() => null),
      getWorkoutHistory().catch(() => []),
    ]);
    const weekAgo = Date.now() - 7 * 86400000;
    const recent = (workouts || []).filter((w) => new Date(w.date || w.at || 0).getTime() >= weekAgo).length;
    setSaved({
      history,
      insights: healthInsights(history, {
        goal: primaryGoalOf(profile),
        age: ageFromDob(profile?.dateOfBirth),
        workouts: recent,
      }),
    });
  }, []);

  const load = useCallback(async () => {
    const [hr, rhr, hrv, spo2, sleep, workouts] = await Promise.all([
      getHeartRateDay().catch(() => null),
      getRestingHeartRate(7).catch(() => null),
      getHrv(7).catch(() => null),
      getSpO2(7).catch(() => null),
      getSleep(2).catch(() => []),
      getWorkouts(14).catch(() => []),
    ]);
    setData({ hr, rhr, hrv, spo2, sleep, workouts });
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (status?.state === 'connected') load();
      loadSaved(status?.state === 'connected').catch(() => {});
    }, [status?.state, load, loadSaved]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    const s = await refreshStatus();
    if (s?.state === 'connected') await load();
    await loadSaved(s?.state === 'connected').catch(() => {});
    setRefreshing(false);
  };

  const open = (metric) => navigation.navigate('Metric', { metric });
  const connected = status?.state === 'connected';
  const { hr, rhr, hrv, spo2, sleep = [], workouts = [] } = data || {};
  const lastNight = sleep[0];
  const h = saved.history;
  // Live value from the watch, else the last one saved to the account.
  const pick = (live, field) => (live != null ? { value: live } : latestOf(h, field));
  const rhrV = pick(rhr?.latest?.value, 'restingHr');
  const spo2V = pick(spo2?.latest?.value, 'spo2');
  const hrvV = pick(hrv?.latest?.value, 'hrv');
  const sleepV = pick(lastNight?.asleepMin, 'sleepMin');
  const from = (v) => (v?.date ? ` · ${shortDay(v.date)}` : '');

  return (
    <Screen
      header={
        <TopBar
          onBack={() => navigation.goBack()}
          title="Vitals"
          right={<RoundButton icon="watch" label="Connected devices" onPress={() => navigation.navigate('ConnectDevices')} />}
        />
      }
      refreshing={refreshing}
      onRefresh={onRefresh}
    >
      <HealthConnectCard status={status} onChange={onRefresh} />

      {saved.insights.length && (connected || h.length) ? (
        <Section title="Insights">
          <View style={{ gap: 10 }}>
            {saved.insights.slice(0, 4).map((i) => (
              <Card key={i.id} padding={16} style={{ gap: 6, backgroundColor: INSIGHT_TINT[i.tone] }}>
                <Txt style={[styles.insightTitle, { color: INSIGHT_INK[i.tone] }]}>{i.title}</Txt>
                <Txt style={styles.insightText}>{i.text}</Txt>
              </Card>
            ))}
          </View>
        </Section>
      ) : null}

      {!connected && h.length ? (
        <Section title="Saved from your watch">
          <View style={styles.grid}>
            <VitalTile icon="heart" label={`Resting HR${from(rhrV)}`} value={rhrV?.value} unit="bpm" tint={colors.redSoft} onPress={() => open('restingHr')} />
            <VitalTile icon="o2" label={`Blood oxygen${from(spo2V)}`} value={spo2V ? Math.round(spo2V.value) : null} unit="%" tint={colors.blueSoft} onPress={() => open('spo2')} />
          </View>
          <View style={[styles.grid, { marginTop: 10 }]}>
            <VitalTile icon="pulse" label={`HRV${from(hrvV)}`} value={hrvV ? Math.round(hrvV.value) : null} unit="ms" tint={colors.purpleSoft} onPress={() => open('hrv')} />
            <VitalTile icon="moon" label={`Sleep${from(sleepV)}`} value={sleepV ? hm(sleepV.value) : null} tint={colors.surface3} onPress={() => open('sleep')} />
          </View>
          <Txt style={styles.savedNote}>Your history is saved to your Fitsera account, so it stays after you disconnect a watch.</Txt>
        </Section>
      ) : null}

      {connected ? (
        <>
          <Card style={{ gap: 14 }} onPress={() => open('heartRate')}>
            <View style={styles.cardHead}>
              <Txt style={styles.caption}>Heart rate</Txt>
              <Icon name="chevron" size={16} color={colors.label3} strokeWidth={2} />
            </View>
            <View style={styles.heroRow}>
              <Txt style={styles.display}>{hr?.latest?.bpm ?? '—'}</Txt>
              <Txt style={styles.displayUnit}>bpm</Txt>
            </View>
            {hr ? <HeartRateLine series={hr.series} min={hr.min} max={hr.max} height={90} /> : null}
          </Card>

          <View style={styles.grid}>
            <VitalTile
              icon="heart"
              label="Resting HR"
              value={rhrV?.value}
              unit="bpm"
              tint={colors.redSoft}
              onPress={() => open('restingHr')}
            />
            <VitalTile
              icon="o2"
              label="Blood oxygen"
              value={spo2V ? Math.round(spo2V.value) : null}
              unit="%"
              tint={colors.blueSoft}
              onPress={() => open('spo2')}
            />
          </View>
          <View style={styles.grid}>
            <VitalTile
              icon="pulse"
              label="HRV"
              value={hrvV ? Math.round(hrvV.value) : null}
              unit="ms"
              tint={colors.purpleSoft}
              onPress={() => open('hrv')}
            />
            <VitalTile
              icon="moon"
              label="Sleep"
              value={sleepV ? hm(sleepV.value) : null}
              tint={colors.surface3}
              onPress={() => open('sleep')}
            />
          </View>

          {workouts.length ? (
            <Section title="Watch workouts">
              <ListCard>
                {workouts.slice(0, 5).map((w, i, arr) => (
                  <ListRow
                    key={w.id}
                    left={<IconTile name={/run|walk|hik|treadmill/i.test(w.name) ? 'flame' : 'train'} />}
                    title={w.name}
                    subtitle={[
                      new Date(w.start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
                      hm(w.durationMin),
                    ].join(' · ')}
                    value={w.kcal ? `${w.kcal} kcal` : ''}
                    last={i === arr.length - 1}
                  />
                ))}
              </ListCard>
            </Section>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  caption: { fontSize: 14, color: colors.label2 },
  display: { fontSize: 56, fontWeight: '600', letterSpacing: -2.2, lineHeight: 62, includeFontPadding: false },
  displayUnit: { fontSize: 18, color: colors.label2, marginBottom: 9 },
  grid: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, gap: 4, padding: 16, borderRadius: 20, backgroundColor: colors.surface },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tileLabel: { fontSize: 13, color: colors.label2, marginTop: 8 },
  tileValue: { fontSize: 24, fontWeight: '600' },
  insightTitle: { fontSize: 15, fontWeight: '700' },
  insightText: { fontSize: 14, lineHeight: 20, color: colors.label },
  savedNote: { fontSize: 12, color: colors.label3, marginTop: 8, marginHorizontal: 4 },
  tileUnit: { fontSize: 13, fontWeight: '400', color: colors.label2 },
});
