import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Button, Card, Heading, IconTile, ListCard, ListRow, Screen, Section, TopBar, Txt } from '../../components/ui';
import { colors } from '../../theme/opengym';
import { ProgramChoiceList } from '../../components/setup/PlanChoices';
import { fetchProfile } from '../../api/services/profileService';
import { getProgram, rankPrograms } from '../../data/workoutPrograms';
import { primaryGoalOf } from '../../utils/profileTargets';
import { applyProgram, getMyPrograms } from './trainState';

/** Choose a different training program (gym, home, fat loss, mobility…). */
export default function ProgramsScreen({ navigation, route }) {
  const [profile, setProfile] = useState(null);
  const [filter, setFilter] = useState('all');
  const [picked, setPicked] = useState(null);
  const [saving, setSaving] = useState(false);
  const [mine, setMine] = useState([]);
  const fromTrainer = route?.params?.trainerPlan;

  useEffect(() => {
    fetchProfile().then(setProfile).catch(() => {});
  }, []);
  useFocusEffect(
    useCallback(() => {
      getMyPrograms().then(setMine);
    }, []),
  );

  const applyMine = async (p) => {
    setSaving(true);
    const saved = await applyProgram({ id: p.id, name: p.name, days: p.days });
    setSaving(false);
    if (!saved) Alert.alert('Saved on this phone', 'We couldn’t reach Fitsera, so this program is saved on this phone for now.');
    navigation.goBack();
  };

  const programs = useMemo(
    () => rankPrograms({ primaryGoal: primaryGoalOf(profile), workoutsPerWeek: profile?.workoutsPerWeek }),
    [profile],
  );

  const use = async () => {
    const p = getProgram(picked);
    if (!p) return;
    setSaving(true);
    const saved = await applyProgram(p);
    setSaving(false);
    if (!saved) {
      Alert.alert('Saved on this phone', 'We couldn’t reach Fitsera, so this program is saved on this phone for now.');
    }
    navigation.goBack();
  };

  return (
    <Screen
      header={<TopBar onBack={() => navigation.goBack()} title="Programs" />}
      footer={
        <Button
          title={picked ? `Use ${getProgram(picked)?.name}` : 'Pick a program'}
          disabled={!picked}
          loading={saving}
          onPress={use}
        />
      }
    >
      <Heading
        title="Training programs"
        subtitle={
          fromTrainer
            ? 'Your trainer’s plan stays first on Train. A program you pick here is used if they remove it.'
            : 'Ranked for your goal and how often you train. Tap one to see the exercises.'
        }
      />
      <Card tone="lime" padding={18} style={{ gap: 6 }} onPress={() => navigation.navigate('WorkoutBuilder')}>
        <Txt style={styles.buildTitle}>Build my own program</Txt>
        <Txt style={styles.buildText}>
          Train two muscles a day, or any split you like: name each day and search 1,300+ exercises to add.
        </Txt>
        <View style={styles.buildRow}>
          <Txt style={styles.buildLink}>Start from scratch →</Txt>
          <Txt style={styles.buildLink} onPress={() => navigation.navigate('WorkoutBuilder', { copyCurrent: true })}>
            Copy my current plan →
          </Txt>
        </View>
      </Card>

      {mine.length ? (
        <Section title="My programs">
          <ListCard>
            {mine.map((p, i) => (
              <ListRow
                key={p.id}
                left={<IconTile name="edit" />}
                title={p.name}
                subtitle={`${p.days.length} day${p.days.length === 1 ? '' : 's'} · ${p.days.map((d) => d.name).join(', ')}`}
                last={i === mine.length - 1}
                onPress={() =>
                  Alert.alert(p.name, 'Use it as your plan, or change it?', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Edit', onPress: () => navigation.navigate('WorkoutBuilder', { program: p }) },
                    { text: 'Use program', onPress: () => applyMine(p) },
                  ])
                }
              />
            ))}
          </ListCard>
        </Section>
      ) : null}

      <ProgramChoiceList
        programs={programs}
        value={picked}
        onChange={setPicked}
        filter={filter}
        onFilter={setFilter}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  buildTitle: { fontSize: 16, fontWeight: '700', color: colors.onLime },
  buildText: { fontSize: 14, lineHeight: 20, color: colors.onLime },
  buildRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  buildLink: { fontSize: 14, fontWeight: '700', color: colors.onLime },
});
