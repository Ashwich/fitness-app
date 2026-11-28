import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Button,
  Icon,
  Loading,
  PageTitle,
  Pill,
  RoundButton,
  Screen,
  Segmented,
  Txt,
  useKeyboardVisible,
} from '../../components/ui';
import ExerciseDetailModal from '../../components/workout/ExerciseDetailModal';
import ExercisePicker from '../../components/workout/ExercisePicker';
import { colors, FONT_FAMILY, radii } from '../../theme/opengym';
import { enrichWorkoutDays } from '../../data/exercises';
import { repsText } from '../../components/setup/PlanChoices';
import { updateWorkout } from '../../api/services/workoutService';
import { fetchProfile } from '../../api/services/profileService';
import { exerciseKcal, workoutKcal } from '../../services/workoutCalories';
import {
  clearWorkoutNotification,
  onLiveSessionChange,
  pullLiveActivity,
  showWorkoutNotification,
} from '../../services/workoutLiveService';
import { markDayActive, todayISO } from '../../services/activityCalendarService';
import { getReadableError } from '../../utils/apiError';
import { useUnits } from '../../services/unitsService';
import {
  exerciseKey,
  getLastSetsMap,
  loadActiveSession,
  saveActiveSession,
  saveWorkoutLog,
  volumeOf,
} from '../../services/workoutLogService';
import {
  advanceDay,
  dayTab,
  dayTitle,
  daySubtitle,
  getNextDayIndex,
  loadPlan,
} from './trainState';
import { maybeAskForRating } from '../../services/rateApp';

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');
const exMeta = (ex) => [cap(ex.target || ex.bodyPart), cap(ex.equipment)].filter(Boolean).join(' · ');
const exName = (ex) => cap(ex.catalogName || ex.name || 'Exercise');

export default function TrainScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [plan, setPlan] = useState(null);
  const [days, setDays] = useState([]);
  const [day, setDay] = useState(0);
  const [nextDay, setNextDay] = useState(0);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  // { day, startedAt, unit, done: Set<index>, sets: { [index]: [{ weight, reps, done }] } }
  const [session, setSession] = useState(null);
  const [expanded, setExpanded] = useState(null); // exercise index whose set log is open
  const [lastSets, setLastSets] = useState({});
  const units = useUnits();
  const weightUnit = units === 'imperial' ? 'lb' : 'kg';
  const keyboard = useKeyboardVisible();
  const restored = useRef(false);
  const [detail, setDetail] = useState(null);
  const [adding, setAdding] = useState(false);
  const [bodyKg, setBodyKg] = useState(70);

  const load = useCallback(async () => {
    const res = await loadPlan();
    setPlan(res.plan);
    setDays(res.days);
    const n = await getNextDayIndex(res.days.length);
    setNextDay(n);
    setDay((d) => (session ? d : n));
    getLastSetsMap().then(setLastSets).catch(() => {});
    fetchProfile()
      .then((p) => Number(p?.weightKg) > 0 && setBodyKg(Number(p.weightKg)))
      .catch(() => {});
    // Pick an unfinished workout back up (app closed or crashed mid-session).
    if (!restored.current) {
      restored.current = true;
      // Sets ticked on the iPhone lock screen while the app was closed come in first.
      await pullLiveActivity().catch(() => null);
      const active = await loadActiveSession();
      if (active && res.days[active.day]) {
        setDay(active.day);
        setSession({ ...active, done: new Set(active.done || []) });
        const firstOpen = (res.days[active.day].exercises || []).findIndex((_, i) => !(active.done || []).includes(i));
        setExpanded(firstOpen >= 0 ? firstOpen : null);
      }
    }
    setLoading(false);
  }, [session]);

  // Save the session after every change so nothing logged is lost, and mirror it
  // in the notification shade so sets can be logged from there.
  useEffect(() => {
    if (!restored.current) return;
    if (!session) {
      saveActiveSession(null);
      clearWorkoutNotification();
      return;
    }
    const names = (days[session.day]?.exercises || []).map(exName);
    const plain = { ...session, done: [...session.done], names };
    saveActiveSession(plain);
    showWorkoutNotification(plain);
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sets logged from the notification (or while the app was in the background).
  useEffect(() => {
    const apply = (s) =>
      s && setSession((cur) => (cur && cur.startedAt === s.startedAt ? { ...cur, ...s, done: new Set(s.done || []) } : cur));
    const off = onLiveSessionChange(apply);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        pullLiveActivity()
          .catch(() => null)
          .then((s) => s || loadActiveSession())
          .then(apply)
          .catch(() => {});
      }
    });
    return () => {
      off();
      sub.remove();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!editing && !session) load();
    }, [load, editing, session]),
  );

  const current = days[day];
  const exercises = current?.exercises || [];

  const patchExercise = (i, patch) => {
    setDays((prev) => {
      const next = prev.slice();
      const ex = next[day].exercises.slice();
      ex[i] = { ...ex[i], ...patch };
      next[day] = { ...next[day], exercises: ex };
      return next;
    });
    setDirty(true);
  };

  const removeExercise = (i) => {
    setDays((prev) => {
      const next = prev.slice();
      next[day] = { ...next[day], exercises: next[day].exercises.filter((_, k) => k !== i) };
      return next;
    });
    setDirty(true);
  };

  const addExercises = (list) => {
    const [enriched] = enrichWorkoutDays([{ exercises: list.map((c) => ({ id: c.id, name: c.n, sets: 3, reps: 10 })) }]);
    setDays((prev) => {
      const next = prev.slice();
      next[day] = { ...next[day], exercises: [...(next[day].exercises || []), ...enriched.exercises] };
      return next;
    });
    setDirty(true);
    setAdding(false);
  };

  const saveEdits = async () => {
    if (!dirty) {
      setEditing(false);
      return;
    }
    setSaving(true);
    const payload = days.map((d) => ({
      name: d.name,
      exercises: (d.exercises || []).map((e) => ({
        id: e.exerciseId || e.id,
        exerciseId: e.exerciseId || e.id,
        name: e.catalogName || e.name,
        sets: Number(e.sets) || 3,
        reps: Number(e.reps) || 10,
        ...(e.unit ? { unit: e.unit } : {}),
      })),
    }));
    try {
      if (plan?.id) {
        await updateWorkout(plan.id, payload);
      } else {
        await AsyncStorage.setItem('fitsera_pending_starter_workout', JSON.stringify(payload));
      }
      setDirty(false);
      setEditing(false);
    } catch (e) {
      Alert.alert('Could not save', getReadableError(e));
    } finally {
      setSaving(false);
    }
  };

  const startOrFinish = () => {
    if (!session) {
      setEditing(false);
      const sets = {};
      exercises.forEach((ex, i) => {
        const prev = lastSets[exerciseKey(ex)] || [];
        const count = Math.max(1, Number(ex.sets) || 3);
        sets[i] = Array.from({ length: count }, (_, k) => ({
          weight: prev[k]?.weight ?? prev[prev.length - 1]?.weight ?? '',
          reps: String(prev[k]?.reps ?? (Number(ex.reps) || '')),
          done: false,
        }));
      });
      setSession({ day, startedAt: Date.now(), done: new Set(), sets, unit: weightUnit });
      setExpanded(0);
      return;
    }
    const doneCount = session.done.size;
    const finish = async () => {
      const dayExercises = days[session.day]?.exercises || [];
      const kcal = workoutKcal({
        exercises: dayExercises,
        setsByIndex: session.sets,
        bodyKg,
        unit: session.unit || weightUnit,
        durationSec: (Date.now() - (session.startedAt || Date.now())) / 1000,
      });
      await saveWorkoutLog({
        kcal,
        date: todayISO(),
        finishedAt: Date.now(),
        durationMin: Math.round((Date.now() - (session.startedAt || Date.now())) / 60000),
        dayName: dayTitle(days[session.day], session.day),
        planName: plan?.name || '',
        unit: session.unit || weightUnit,
        exercises: dayExercises.map((ex, i) => ({
          key: exerciseKey(ex),
          name: exName(ex),
          done: session.done.has(i),
          sets: (session.sets?.[i] || []).filter((st) => st.done),
        })),
      });
      getLastSetsMap().then(setLastSets).catch(() => {});
      setExpanded(null);
      await markDayActive(todayISO(), 3).catch(() => {});
      setTimeout(() => maybeAskForRating(), 2500);
      await advanceDay(session.day, days.length);
      setNextDay((session.day + 1) % Math.max(1, days.length));
      setSession(null);
      Alert.alert(
        'Workout logged',
        kcal > 0 ? `About ${kcal} kcal burned. It's added to today's calories burned.` : 'Nice work. Today is marked active.',
      );
    };
    if (doneCount < exercises.length) {
      Alert.alert(
        'Finish workout?',
        `You've ticked ${doneCount} of ${exercises.length} exercises.`,
        [
          { text: 'Keep going', style: 'cancel' },
          { text: 'Finish', onPress: finish },
        ],
      );
    } else {
      finish();
    }
  };

  /** Mark one exercise complete (or reopen it). Completing jumps to the next open one. */
  const toggleDone = (i) => {
    if (!session) return;
    const finishing = !session.done.has(i);
    setSession((s) => {
      const done = new Set(s.done);
      if (done.has(i)) done.delete(i);
      else done.add(i);
      // Completing an exercise ticks the sets that already have numbers in them.
      const sets = { ...s.sets };
      if (finishing && sets[i]) sets[i] = sets[i].map((st) => (st.reps || st.weight ? { ...st, done: true } : st));
      return { ...s, done, sets };
    });
    if (finishing) {
      const next = exercises.findIndex((_, k) => k !== i && !session.done.has(k));
      setExpanded(next >= 0 ? next : null);
    } else setExpanded(i);
  };

  /** Update one exercise's sets; ticking the last set completes the exercise. */
  const updateSets = (i, nextSets) => {
    const allDone = nextSets.length > 0 && nextSets.every((st) => st.done);
    const wasDone = session?.done.has(i);
    setSession((s) => {
      const sets = { ...s.sets, [i]: nextSets };
      const done = new Set(s.done);
      if (allDone) done.add(i);
      else done.delete(i);
      return { ...s, sets, done };
    });
    if (allDone && !wasDone) {
      const next = exercises.findIndex((_, k) => k !== i && !session.done.has(k));
      setTimeout(() => setExpanded(next >= 0 ? next : null), 250);
    }
  };

  if (loading) {
    return (
      <Screen scroll={false}>
        <Loading />
      </Screen>
    );
  }

  const tabs = days.map((d, i) => ({ value: i, label: dayTab(d, i) }));
  const sessionHere = session && session.day === day;
  const liveKcal = session
    ? workoutKcal({
        exercises: days[session.day]?.exercises || [],
        setsByIndex: session.sets,
        bodyKg,
        unit: session.unit || weightUnit,
        durationSec: (Date.now() - (session.startedAt || Date.now())) / 1000,
      })
    : 0;

  return (
    <View style={{ flex: 1 }}>
      <Screen contentStyle={{ paddingBottom: 100 }}>
        <PageTitle
          eyebrow={
            plan?.source === 'TRAINER'
              ? plan?.trainerName
                ? `From ${plan.trainerName}`
                : 'From your trainer'
              : plan?.name || 'Your plan'
          }
          title="Train"
          action={
            editing ? (
              <Button title="Done" height={44} style={{ paddingHorizontal: 18, borderRadius: 22 }} loading={saving} onPress={saveEdits} />
            ) : (
              <RoundButton icon="edit" label="Edit program" onPress={() => !session && setEditing(true)} disabled={!!session} />
            )
          }
        />

        {!editing && !session ? (
          <Pressable
            onPress={() => navigation.navigate('Programs', { trainerPlan: plan?.source === 'TRAINER' })}
            accessibilityRole="button"
            accessibilityLabel="Change program"
            style={({ pressed }) => [styles.program, pressed && { opacity: 0.7 }]}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Txt style={styles.programLabel}>Program</Txt>
              <Txt style={styles.programName} numberOfLines={1}>
                {plan?.name || 'Your plan'}
              </Txt>
            </View>
            <View style={styles.changePill}>
              <Txt style={styles.changeText}>Change</Txt>
            </View>
          </Pressable>
        ) : null}

        {!editing && !session && plan?.source === 'TRAINER' && plan?.notes ? (
          <View style={styles.trainerNotes}>
            <Txt style={styles.trainerNotesTitle}>Notes from your trainer</Txt>
            <Txt style={styles.trainerNotesText}>{plan.notes}</Txt>
          </View>
        ) : null}

        {tabs.length > 1 ? (
          <Segmented
            options={tabs}
            value={day}
            onChange={(v) => !session && setDay(v)}
            size="lg"
            stretch
          />
        ) : null}

        <View style={styles.dayHead}>
          <View style={{ flex: 1, gap: 2 }}>
            <Txt style={styles.dayTitle}>{dayTitle(current, day)}</Txt>
            <Txt style={styles.daySub}>{daySubtitle(current)}</Txt>
          </View>
          {day === nextDay ? <Pill>Today</Pill> : null}
        </View>

        <View style={styles.list}>
          {exercises.length === 0 ? (
            <Txt style={[styles.daySub, { paddingVertical: 18 }]}>No exercises yet — add one below.</Txt>
          ) : null}
          {exercises.map((ex, i) => {
            const done = sessionHere && session.done.has(i);
            const open = sessionHere && expanded === i;
            const logged = sessionHere ? session.sets?.[i] || [] : [];
            const loggedDone = logged.filter((st) => st.done).length;
            return (
              <View key={`${ex.exerciseId || ex.name}-${i}`} style={i < exercises.length - 1 && styles.itemBorder}>
              <View style={styles.item}>
                <Pressable
                  onPress={() => (sessionHere ? toggleDone(i) : setDetail(ex))}
                  accessibilityRole={sessionHere ? 'checkbox' : 'button'}
                  accessibilityState={sessionHere ? { checked: !!done } : undefined}
                  accessibilityLabel={sessionHere ? `Mark ${exName(ex)} done` : `${exName(ex)} details`}
                  style={[styles.num, done && { backgroundColor: colors.lime }]}
                >
                  {done ? <Icon name="check" size={18} strokeWidth={2.25} /> : <Txt style={styles.numText}>{i + 1}</Txt>}
                </Pressable>
                <Pressable
                  style={{ flex: 1, minWidth: 0, gap: 2 }}
                  onPress={() => (sessionHere ? setExpanded(open ? null : i) : setDetail(ex))}
                  accessibilityRole="button"
                  accessibilityState={sessionHere ? { expanded: open } : undefined}
                >
                  <Txt style={[styles.exName, done && styles.exDone]} numberOfLines={1}>
                    {exName(ex)}
                  </Txt>
                  <Txt style={styles.exMeta} numberOfLines={ex.note ? 3 : 1}>
                    {ex.note ? [exMeta(ex), `Tip: ${ex.note}`].filter(Boolean).join(" · ") : exMeta(ex)}
                  </Txt>
                </Pressable>
                {editing ? (
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <View style={styles.editRow}>
                      <MiniStep label="sets" value={ex.sets} onChange={(v) => patchExercise(i, { sets: v })} />
                      <Txt style={styles.times}>×</Txt>
                      <MiniStep label="reps" value={ex.reps} onChange={(v) => patchExercise(i, { reps: v })} />
                    </View>
                    <Pressable onPress={() => removeExercise(i)} accessibilityRole="button" hitSlop={8}>
                      <Txt style={styles.remove}>Remove</Txt>
                    </Pressable>
                  </View>
                ) : sessionHere ? (
                  <Pressable onPress={() => setExpanded(open ? null : i)} hitSlop={8} accessibilityRole="button">
                    <Txt style={styles.setCountText}>
                      {loggedDone}/{logged.length} sets {open ? '▴' : '▾'}
                    </Txt>
                  </Pressable>
                ) : (
                  <Txt style={styles.setsReps}>
                    {ex.sets}
                    <Txt style={styles.times}> × </Txt>
                    {repsText(ex)}
                  </Txt>
                )}
              </View>
              {open ? (
                <SetLogger
                  sets={logged}
                  unit={session.unit || weightUnit}
                  last={lastSets[exerciseKey(ex)]}
                  kcal={exerciseKcal(logged, ex, bodyKg, session.unit || weightUnit)}
                  done={done}
                  onChange={(next) => updateSets(i, next)}
                  onToggleDone={() => toggleDone(i)}
                  onInfo={() => setDetail(ex)}
                />
              ) : null}
              </View>
            );
          })}
        </View>

        {!session ? (
          <Button title="Add exercise" variant="dashed" icon="plus" height={48} onPress={() => setAdding(true)} />
        ) : null}
      </Screen>

      {!editing && !keyboard && exercises.length > 0 ? (
        <View style={styles.cta}>
          <Button
            title={
              sessionHere
                ? `Finish · ${session.done.size}/${exercises.length}${liveKcal ? ` · ${liveKcal} kcal` : ''}`
                : 'Start workout'
            }
            icon={sessionHere ? 'check' : 'play'}
            onPress={() => {
              if (session && !sessionHere) setDay(session.day);
              else startOrFinish();
            }}
          />
        </View>
      ) : null}

      <ExerciseDetailModal visible={!!detail} exercise={detail} onClose={() => setDetail(null)} />
      <ExercisePicker visible={adding} onClose={() => setAdding(false)} onAdd={addExercises} />
    </View>
  );
}

/** Set-by-set log for one exercise: weight x reps, tick each set, or complete the whole exercise. */
function SetLogger({ sets, unit, last, kcal, done, onChange, onToggleDone, onInfo }) {
  const patch = (k, p) => onChange(sets.map((st, j) => (j === k ? { ...st, ...p } : st)));
  const addSet = () => {
    const prev = sets[sets.length - 1] || {};
    onChange([...sets, { weight: prev.weight ?? '', reps: prev.reps ?? '', done: false }]);
  };
  const removeSet = () => sets.length > 1 && onChange(sets.slice(0, -1));
  const lastText = last?.length ? last.map((st) => `${st.weight || 0}×${st.reps || 0}`).join(', ') : null;
  const vol = volumeOf(sets);

  return (
    <View style={styles.logger}>
      <View style={styles.logHead}>
        <Txt style={[styles.logCol, { width: 36 }]}>Set</Txt>
        <Txt style={[styles.logCol, { flex: 1, textAlign: 'center' }]}>{unit}</Txt>
        <Txt style={[styles.logCol, { flex: 1, textAlign: 'center' }]}>Reps</Txt>
        <View style={{ width: 40 }} />
      </View>
      {sets.map((st, k) => (
        <View key={k} style={[styles.logRow, st.done && styles.logRowDone]}>
          <Txt style={styles.setNum}>{k + 1}</Txt>
          <TextInput
            value={String(st.weight ?? '')}
            onChangeText={(t) => patch(k, { weight: t.replace(',', '.').replace(/[^0-9.]/g, '') })}
            keyboardType="decimal-pad"
            placeholder="0"
            placeholderTextColor={colors.label3}
            style={styles.logInput}
            selectTextOnFocus
            accessibilityLabel={`Set ${k + 1} weight in ${unit}`}
          />
          <TextInput
            value={String(st.reps ?? '')}
            onChangeText={(t) => patch(k, { reps: t.replace(/\D/g, '') })}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={colors.label3}
            style={styles.logInput}
            selectTextOnFocus
            accessibilityLabel={`Set ${k + 1} reps`}
          />
          <Pressable
            onPress={() => patch(k, { done: !st.done })}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: !!st.done }}
            accessibilityLabel={`Set ${k + 1} done`}
            hitSlop={6}
            style={[styles.setCheck, st.done && { backgroundColor: colors.lime }]}
          >
            <Icon name="check" size={16} strokeWidth={2.25} color={st.done ? colors.ink : colors.label3} />
          </Pressable>
        </View>
      ))}
      <View style={styles.logTools}>
        <Pressable onPress={addSet} hitSlop={6} accessibilityRole="button">
          <Txt style={styles.logLink}>+ Add set</Txt>
        </Pressable>
        {sets.length > 1 ? (
          <Pressable onPress={removeSet} hitSlop={6} accessibilityRole="button">
            <Txt style={[styles.logLink, { color: colors.label2 }]}>Remove set</Txt>
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }} />
        <Pressable onPress={onInfo} hitSlop={6} accessibilityRole="button">
          <Txt style={[styles.logLink, { color: colors.label2 }]}>How to</Txt>
        </Pressable>
      </View>
      {lastText ? <Txt style={styles.lastTime}>Last time: {lastText}</Txt> : null}
      {vol || kcal ? (
        <Txt style={styles.lastTime}>
          {[vol ? `Volume: ${Math.round(vol)} ${unit}` : null, kcal ? `≈ ${Math.round(kcal)} kcal` : null]
            .filter(Boolean)
            .join(' · ')}
        </Txt>
      ) : null}
      <Button
        title={done ? 'Completed · tap to reopen' : 'Mark exercise complete'}
        variant={done ? 'secondary' : 'lime'}
        icon="check"
        height={44}
        onPress={onToggleDone}
      />
    </View>
  );
}

function MiniStep({ value, onChange, label }) {
  const n = Number(value) || 0;
  return (
    <View style={styles.mini}>
      <Pressable accessibilityLabel={`Fewer ${label}`} hitSlop={6} onPress={() => onChange(Math.max(1, n - 1))} style={styles.miniBtn}>
        <Icon name="minus" size={14} strokeWidth={2} />
      </Pressable>
      <Txt style={styles.miniVal}>{n}</Txt>
      <Pressable accessibilityLabel={`More ${label}`} hitSlop={6} onPress={() => onChange(Math.min(50, n + 1))} style={styles.miniBtn}>
        <Icon name="plus" size={14} strokeWidth={2} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  trainerNotes: { gap: 4, padding: 14, borderRadius: 16, backgroundColor: colors.lime },
  trainerNotesTitle: { fontSize: 13, fontWeight: '700', color: colors.onLime },
  trainerNotesText: { fontSize: 14, lineHeight: 20, color: colors.onLime },
  dayHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  dayTitle: { fontSize: 20, fontWeight: '600' },
  daySub: { fontSize: 14, color: colors.label2 },
  list: { backgroundColor: colors.surface, borderRadius: radii.card, paddingHorizontal: 18, paddingVertical: 4 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16 },
  itemBorder: { borderBottomWidth: 1, borderBottomColor: colors.sep },
  num: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: { fontSize: 14, fontWeight: '600' },
  exName: { fontSize: 15, fontWeight: '600' },
  exDone: { color: colors.label3, textDecorationLine: 'line-through' },
  exMeta: { fontSize: 13, color: colors.label2 },
  setsReps: { fontSize: 15, fontWeight: '600' },
  times: { color: colors.label3, fontWeight: '500' },
  editRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  remove: { fontSize: 12, fontWeight: '600', color: colors.red },
  mini: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface2, borderRadius: 10 },
  miniBtn: { width: 26, height: 30, alignItems: 'center', justifyContent: 'center' },
  miniVal: { minWidth: 20, textAlign: 'center', fontSize: 14, fontWeight: '600' },
  program: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radii.card,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  programLabel: { fontSize: 12, color: colors.label2 },
  programName: { fontSize: 15, fontWeight: '600' },
  changePill: { height: 32, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.lime, justifyContent: 'center' },
  changeText: { fontSize: 13, fontWeight: '600', color: colors.onLime },
  cta: { position: 'absolute', left: 20, right: 20, bottom: 16 },
  setCountText: { fontSize: 13, fontWeight: '600', color: colors.label2 },
  logger: { gap: 8, paddingBottom: 16, paddingLeft: 50 },
  logHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logCol: { fontSize: 11, fontWeight: '600', color: colors.label3, textTransform: 'uppercase', letterSpacing: 0.4 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logRowDone: { opacity: 0.75 },
  setNum: { width: 36, fontSize: 14, fontWeight: '600', color: colors.label2 },
  logInput: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.surface2,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '600',
    color: colors.label,
    fontFamily: FONT_FAMILY,
  },
  setCheck: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logTools: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingTop: 2 },
  logLink: { fontSize: 13, fontWeight: '600', color: colors.label },
  lastTime: { fontSize: 12, color: colors.label2 },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 20, paddingBottom: 12 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 12,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
  },
  searchInput: { flex: 1, fontSize: 16, color: colors.label, fontFamily: FONT_FAMILY },
  result: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, backgroundColor: colors.bg },
});
