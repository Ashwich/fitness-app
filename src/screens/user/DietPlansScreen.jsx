import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Button, Card, Heading, Icon, Loading, Pill, Screen, Section, TopBar, Txt } from '../../components/ui';
import { DietChoiceList, macroLine, MealList } from '../../components/setup/PlanChoices';
import { colors } from '../../theme/opengym';
import { getActiveDiet, getSuggestedDiets } from '../../api/services/dietService';
import { fetchProfile, upsertProfile } from '../../api/services/profileService';
import { normalizeMeals, planTotals, suggestDiets } from '../../data/dietLibrary';
import { calorieGoalsOf, fmt, primaryGoalOf } from '../../utils/profileTargets';
import { getReadableError } from '../../utils/apiError';
import { applySuggestedDiet, canQuickLog, logMealToday } from './dietState';

/** One-tap "Add" for a plan meal; falls back to the diary when foods have no calories. */
export function MealLogButton({ meal, onOpenDiary }) {
  const [state, setState] = useState('idle'); // idle | busy | done
  if (!canQuickLog(meal)) {
    return (
      <Pressable onPress={() => onOpenDiary(meal.key)} accessibilityRole="button" hitSlop={6} style={styles.logBtn}>
        <Txt style={styles.logText}>Log</Txt>
      </Pressable>
    );
  }
  const add = async () => {
    setState('busy');
    try {
      await logMealToday(meal);
      setState('done');
    } catch (e) {
      setState('idle');
      Alert.alert('Could not add', getReadableError(e));
    }
  };
  return (
    <Pressable
      onPress={state === 'idle' ? add : undefined}
      accessibilityRole="button"
      accessibilityLabel={state === 'done' ? `${meal.label} added to today` : `Add ${meal.label.toLowerCase()} to today`}
      hitSlop={6}
      style={[styles.logBtn, state === 'done' && { backgroundColor: colors.lime }]}
    >
      {state === 'busy' ? (
        <ActivityIndicator size="small" color={colors.label} />
      ) : state === 'done' ? (
        <View style={styles.logInner}>
          <Icon name="check" size={14} strokeWidth={2.25} />
          <Txt style={styles.logText}>Added</Txt>
        </View>
      ) : (
        <View style={styles.logInner}>
          <Icon name="plus" size={14} strokeWidth={2.25} />
          <Txt style={styles.logText}>Add</Txt>
        </View>
      )}
    </Pressable>
  );
}

function PlanCard({ eyebrow, plan, onOpenDiary, goals, onUseTargets }) {
  const meals = normalizeMeals(plan.meals);
  const totals = planTotals(meals);
  const t = plan.targets;
  const targetsInUse =
    t && goals && Number(goals.calories) === Number(t.calories) && (!t.protein || Number(goals.protein) === Number(t.protein));
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ gap: 6 }}>
        <Pill tone="ink">{plan.trainerName ? `From ${plan.trainerName}` : eyebrow}</Pill>
        <Txt style={styles.planTitle}>{plan.title || 'Your diet'}</Txt>
        {totals.calories ? <Txt style={styles.planMeta}>{macroLine(totals)}</Txt> : null}
        {plan.description && (totals.calories || plan.trainerName) ? (
          <Txt style={styles.notes}>{plan.description}</Txt>
        ) : !totals.calories && plan.description ? (
          <Txt style={styles.planMeta}>{plan.description}</Txt>
        ) : null}
      </View>
      {t?.calories ? (
        <View style={styles.targets}>
          <Txt style={styles.targetsTitle}>Daily targets from your trainer</Txt>
          <Txt style={styles.planMeta}>
            {[
              `${fmt(t.calories)} kcal`,
              t.protein ? `${t.protein} g protein` : null,
              t.carbs ? `${t.carbs} g carbs` : null,
              t.fat ? `${t.fat} g fat` : null,
              t.waterMl ? `${t.waterMl / 1000} L water` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Txt>
          {onUseTargets ? (
            targetsInUse ? (
              <Txt style={styles.inUse}>These are your targets now.</Txt>
            ) : (
              <Button title="Use these as my targets" variant="secondary" height={44} onPress={() => onUseTargets(t)} />
            )
          ) : null}
        </View>
      ) : null}
      {meals.length ? (
        <>
          <Txt style={styles.hint}>Tap Add to log a meal to today’s diary.</Txt>
          <MealList meals={meals} renderMealAction={(m) => <MealLogButton meal={m} onOpenDiary={onOpenDiary} />} />
        </>
      ) : null}
    </Card>
  );
}

/** Trainer diet, your active plan, suggestions sized to your target, or build your own. */
export default function DietPlansScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [active, setActive] = useState(null);
  const [trainer, setTrainer] = useState(null);
  const [applying, setApplying] = useState(null);

  const load = useCallback(async () => {
    const [p, a, s] = await Promise.all([
      fetchProfile().catch(() => null),
      getActiveDiet().catch(() => null),
      getSuggestedDiets().catch(() => null),
    ]);
    setProfile(p);
    setActive(a?.source !== 'TRAINER' ? a?.plan || null : null);
    setTrainer(s?.trainerPlan || (a?.source === 'TRAINER' ? a.plan : null));
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const kcal = calorieGoalsOf(profile).calories;
  const suggestions = useMemo(
    () =>
      suggestDiets({
        dietType: profile?.dietType,
        primaryGoal: primaryGoalOf(profile),
        calories: kcal || 2000,
      }),
    [profile, kcal],
  );
  const activeId = suggestions.find((s) => s.name === active?.title)?.id || null;

  const openDiary = (meal) => navigation.navigate('NutritionDiaryScreen', { addMeal: meal });

  // The trainer's calories and macros become the member's goals (Eat, Today, rings).
  const applyTrainerTargets = async (t) => {
    try {
      const cur = calorieGoalsOf(profile);
      await upsertProfile({
        calorieGoals: {
          dailyCalories: t.calories,
          protein: t.protein || cur.protein,
          carbs: t.carbs || cur.carbs,
          fat: t.fat || cur.fat,
        },
        ...(t.waterMl ? { waterGoalMl: t.waterMl } : {}),
      });
      await load();
    } catch (e) {
      Alert.alert('Could not update targets', getReadableError(e));
    }
  };

  const use = async (id) => {
    if (id === activeId || applying) return;
    const plan = suggestions.find((s) => s.id === id);
    setApplying(id);
    try {
      await applySuggestedDiet(plan);
      await load();
    } catch (e) {
      Alert.alert('Could not save plan', getReadableError(e));
    } finally {
      setApplying(null);
    }
  };

  return (
    <Screen header={<TopBar onBack={() => navigation.goBack()} title="Plans" />}>
      <Heading
        title="Diet plans"
        subtitle={kcal ? `Sized to your ${fmt(kcal)} kcal daily target.` : 'Pick a plan or build your own.'}
      />
      {loading ? <Loading /> : null}

      {!loading && trainer ? (
        <PlanCard
          eyebrow="From your trainer"
          plan={trainer}
          onOpenDiary={openDiary}
          goals={calorieGoalsOf(profile)}
          onUseTargets={applyTrainerTargets}
        />
      ) : null}
      {!loading && active ? <PlanCard eyebrow="Your plan" plan={active} onOpenDiary={openDiary} /> : null}

      {!loading ? (
        <Section title={active || trainer ? 'Switch plan' : 'Suggested for you'}>
          <Txt style={styles.hint}>Tap a plan to use it. {applying ? 'Saving…' : ''}</Txt>
          <DietChoiceList plans={suggestions} value={applying || activeId} onChange={use} />
        </Section>
      ) : null}

      {!loading ? (
        <Button
          title="Create my own diet"
          variant="secondary"
          icon="edit"
          onPress={() => navigation.navigate('CustomDiet')}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  planTitle: { fontSize: 20, lineHeight: 26, fontWeight: '600' },
  planMeta: { fontSize: 13, color: colors.label2, lineHeight: 18 },
  hint: { fontSize: 13, color: colors.label2, lineHeight: 18, paddingHorizontal: 4 },
  logBtn: {
    minWidth: 64,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logInner: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  logText: { fontSize: 13, fontWeight: '600' },
  notes: { fontSize: 14, lineHeight: 20, color: colors.label, backgroundColor: colors.surface2, borderRadius: 12, padding: 12 },
  targets: { gap: 8, padding: 14, borderRadius: 16, backgroundColor: colors.lime },
  targetsTitle: { fontSize: 14, fontWeight: '700', color: colors.onLime },
  inUse: { fontSize: 13, fontWeight: '600', color: colors.onLime },
});
