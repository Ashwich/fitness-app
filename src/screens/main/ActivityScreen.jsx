import { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Button,
  ListCard,
  ListRow,
  Pill,
  Screen,
  Section,
  Stepper,
  TopBar,
  Txt,
} from '../../components/ui';
import HistoryCard from '../../components/charts/HistoryCard';
import CardioRow from '../../components/home/CardioRow';
import { colors } from '../../theme/opengym';
import {
  getCalorieBurnGoal,
  getStepsGoal,
  getStepsRange,
  getTodaySteps,
  setCalorieBurnGoal,
  setStepsGoal,
} from '../../services/healthService';
import { fmt } from '../../utils/profileTargets';

export default function ActivityScreen({ navigation }) {
  const [steps, setSteps] = useState(0);
  const [goal, setGoal] = useState(10000);
  const [kcal, setKcal] = useState(400);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [s, g, k] = await Promise.all([
          getTodaySteps().catch(() => 0),
          getStepsGoal().catch(() => 10000),
          getCalorieBurnGoal().catch(() => 400),
        ]);
        setSteps(s || 0);
        setGoal(g || 10000);
        setKcal(k || 400);
        setReloadKey((n) => n + 1);
        setDirty(false);
      })();
    }, []),
  );

  const pct = goal ? Math.min(100, Math.round((steps / goal) * 100)) : 0;
  const toGo = steps >= goal ? 'Goal reached' : `${fmt(goal - steps)} to go`;

  const save = async () => {
    setSaving(true);
    await Promise.all([setStepsGoal(goal), setCalorieBurnGoal(kcal)]);
    setSaving(false);
    setDirty(false);
    Alert.alert('Goals saved', 'Your daily goals are updated.');
  };

  return (
    <Screen header={<TopBar onBack={() => navigation.goBack()} title="Activity" />}>
      <View style={styles.hero}>
        <Txt style={styles.caption}>Steps today</Txt>
        <Txt style={styles.display}>{fmt(steps)}</Txt>
        <View style={styles.heroMeta}>
          <Pill>{`${pct}%`}</Pill>
          <Txt style={styles.caption}>
            {toGo} · goal {fmt(goal)}
          </Txt>
        </View>
      </View>

      <CardioRow navigation={navigation} />

      <HistoryCard
        load={getStepsRange}
        reloadKey={reloadKey}
        format={fmt}
        goal={goal}
        stats={[
          ['Total', 'total'],
          ['Daily average', 'avg'],
        ]}
      />

      <Section title="Daily goals">
        <ListCard>
          <ListRow
            title="Steps"
            subtitle="per day"
            right={
              <Stepper
                label="step goal"
                value={fmt(goal)}
                onDecrease={() => {
                  setGoal(Math.max(1000, goal - 500));
                  setDirty(true);
                }}
                onIncrease={() => {
                  setGoal(Math.min(30000, goal + 500));
                  setDirty(true);
                }}
              />
            }
          />
          <ListRow
            title="Active burn"
            subtitle="kcal per day"
            last
            right={
              <Stepper
                label="calorie goal"
                value={kcal}
                onDecrease={() => {
                  setKcal(Math.max(50, kcal - 50));
                  setDirty(true);
                }}
                onIncrease={() => {
                  setKcal(Math.min(2000, kcal + 50));
                  setDirty(true);
                }}
              />
            }
          />
        </ListCard>
      </Section>

      <Button title="Save goals" onPress={save} loading={saving} disabled={!dirty} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 6, paddingHorizontal: 4, paddingTop: 8 },
  caption: { fontSize: 14, color: colors.label2 },
  display: { fontSize: 64, fontWeight: '600', letterSpacing: -2.5, lineHeight: 70, includeFontPadding: false },
  heroMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
});
