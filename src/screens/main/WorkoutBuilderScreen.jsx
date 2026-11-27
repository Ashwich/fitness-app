import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Button, Icon, RoundButton, Screen, Section, TopBar, Txt } from '../../components/ui';
import ExercisePicker, { MUSCLES } from '../../components/workout/ExercisePicker';
import { colors, FONT_FAMILY, radii } from '../../theme/opengym';
import { getExerciseById, imgSrc } from '../../data/exercises';
import { applyProgram, deleteMyProgram, loadPlan, saveMyProgram } from './trainState';

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

/** Day ideas: tapping one names the day and opens the picker on its first muscle. */
const DAY_IDEAS = [
  { name: 'Chest + Triceps', muscle: 'chest' },
  { name: 'Back + Biceps', muscle: 'back' },
  { name: 'Shoulders + Abs', muscle: 'shoulders' },
  { name: 'Legs', muscle: 'legs' },
  { name: 'Chest + Back', muscle: 'chest' },
  { name: 'Arms', muscle: 'biceps' },
  { name: 'Full body', muscle: null },
  { name: 'Cardio + Core', muscle: 'cardio' },
];

const fromCatalog = (c) => ({ exerciseId: c.id, name: c.n, sets: 3, reps: 10 });

/** Plan days → the builder's simple shape (works for built-in, trainer and saved plans). */
const toBuilderDays = (days) =>
  (days || []).map((d, i) => ({
    name: d.name || d.title || `Day ${i + 1}`,
    exercises: (d.exercises || [])
      .map((e) => {
        const id = e.exerciseId || e.id;
        const c = getExerciseById(id);
        return id ? { exerciseId: id, name: c?.n || e.catalogName || e.name, sets: Number(e.sets) || 3, reps: Number(e.reps) || 10, ...(e.unit ? { unit: e.unit } : {}) } : null;
      })
      .filter(Boolean),
  }));

function Mini({ value, onChange, label, max = 50 }) {
  return (
    <View style={styles.mini}>
      <Pressable accessibilityLabel={`Fewer ${label}`} hitSlop={6} onPress={() => onChange(Math.max(1, value - 1))} style={styles.miniBtn}>
        <Icon name="minus" size={14} strokeWidth={2} />
      </Pressable>
      <Txt style={styles.miniVal}>{value}</Txt>
      <Pressable accessibilityLabel={`More ${label}`} hitSlop={6} onPress={() => onChange(Math.min(max, value + 1))} style={styles.miniBtn}>
        <Icon name="plus" size={14} strokeWidth={2} />
      </Pressable>
    </View>
  );
}

/**
 * Build your own training program: name the days the way you train ("Chest + Back"),
 * search the exercise library and add exercises with sets and reps. Saved to My programs
 * and made your active plan.
 * Params: { program } to edit a saved one, or { copyCurrent: true } to start from today's plan.
 */
export default function WorkoutBuilderScreen({ navigation, route }) {
  const editing = route?.params?.program || null;
  const [name, setName] = useState(editing?.name || 'My program');
  const [days, setDays] = useState(editing ? toBuilderDays(editing.days) : [{ name: 'Day 1', exercises: [] }]);
  const [day, setDay] = useState(0);
  const [picker, setPicker] = useState(null); // { muscle }
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editing || !route?.params?.copyCurrent) return;
    loadPlan()
      .then(({ plan, days: planDays }) => {
        if (!planDays?.length) return;
        setName(`My ${String(plan?.name || 'program').replace(/^My /i, '')}`);
        setDays(toBuilderDays(planDays));
      })
      .catch(() => {});
  }, [editing, route?.params?.copyCurrent]);

  const current = days[day] || days[0];

  const updateDay = (patch) =>
    setDays((prev) => prev.map((d, i) => (i === day ? { ...d, ...(typeof patch === 'function' ? patch(d) : patch) } : d)));
  const updateEx = (k, patch) =>
    updateDay((d) => ({ exercises: d.exercises.map((e, i) => (i === k ? { ...e, ...patch } : e)) }));
  const moveEx = (k, dir) =>
    updateDay((d) => {
      const ex = d.exercises.slice();
      const j = k + dir;
      if (j < 0 || j >= ex.length) return {};
      [ex[k], ex[j]] = [ex[j], ex[k]];
      return { exercises: ex };
    });
  const removeEx = (k) => updateDay((d) => ({ exercises: d.exercises.filter((_, i) => i !== k) }));

  const addDay = () => {
    if (days.length >= 7) return;
    setDays((prev) => [...prev, { name: `Day ${prev.length + 1}`, exercises: [] }]);
    setDay(days.length);
  };
  const removeDay = () => {
    if (days.length <= 1) return;
    Alert.alert(`Remove ${current.name}?`, 'Its exercises will be removed too.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          setDays((prev) => prev.filter((_, i) => i !== day));
          setDay((d) => Math.max(0, d - 1));
        },
      },
    ]);
  };

  const add = (list) => {
    const have = new Set(current.exercises.map((e) => e.exerciseId));
    updateDay((d) => ({ exercises: [...d.exercises, ...list.filter((c) => !have.has(c.id)).map(fromCatalog)] }));
    setPicker(null);
  };

  const save = async () => {
    const clean = days
      .map((d, i) => ({ name: String(d.name || '').trim() || `Day ${i + 1}`, exercises: d.exercises }))
      .filter((d) => d.exercises.length);
    if (!clean.length) {
      Alert.alert('Add some exercises', 'Each training day needs at least one exercise.');
      return;
    }
    const empty = days.length - clean.length;
    setSaving(true);
    const program = await saveMyProgram({ id: editing?.id, name: name.trim() || 'My program', days: clean });
    const synced = await applyProgram({ id: program.id, name: program.name, days: clean });
    setSaving(false);
    Alert.alert(
      'Program saved',
      `${program.name} is now your plan on Train${empty ? ` (${empty} empty day${empty === 1 ? '' : 's'} left out)` : ''}.${
        synced ? '' : ' We couldn’t reach Fitsera, so it’s on this phone for now.'
      }`,
      [{ text: 'OK', onPress: () => navigation.navigate('MainTabs', { screen: 'Train' }) }],
    );
  };

  const remove = () =>
    Alert.alert('Delete this program?', 'It will be removed from My programs. Your current plan on Train stays.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteMyProgram(editing.id);
          navigation.goBack();
        },
      },
    ]);

  const total = days.reduce((t, d) => t + d.exercises.length, 0);

  return (
    <Screen
      header={
        <TopBar
          onBack={() => navigation.goBack()}
          title={editing ? 'Edit program' : 'Build my program'}
          right={editing ? <RoundButton icon="trash" label="Delete program" onPress={remove} /> : null}
        />
      }
      footer={<Button title={`Save & use program${total ? ` · ${total} exercises` : ''}`} loading={saving} onPress={save} />}
    >
      <View style={styles.nameBox}>
        <Txt style={styles.label}>Program name</Txt>
        <TextInput
          value={name}
          onChangeText={setName}
          style={styles.nameInput}
          placeholder="My program"
          placeholderTextColor={colors.label3}
          maxLength={40}
        />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {days.map((d, i) => (
          <Pressable
            key={i}
            onPress={() => setDay(i)}
            accessibilityRole="tab"
            accessibilityState={{ selected: i === day }}
            style={[styles.tab, i === day && styles.tabOn]}
          >
            <Txt style={[styles.tabText, i === day && { color: colors.onInk }]} numberOfLines={1}>
              {d.name || `Day ${i + 1}`}
            </Txt>
            <Txt style={[styles.tabCount, i === day && { color: colors.inkMuted }]}>{d.exercises.length}</Txt>
          </Pressable>
        ))}
        {days.length < 7 ? (
          <Pressable onPress={addDay} accessibilityRole="button" accessibilityLabel="Add a day" style={[styles.tab, styles.tabAdd]}>
            <Icon name="plus" size={16} strokeWidth={2} />
            <Txt style={styles.tabText}>Day</Txt>
          </Pressable>
        ) : null}
      </ScrollView>

      <View style={styles.dayBox}>
        <View style={styles.dayHead}>
          <TextInput
            value={current.name}
            onChangeText={(t) => updateDay({ name: t })}
            style={styles.dayInput}
            placeholder="Name this day, e.g. Chest + Back"
            placeholderTextColor={colors.label3}
            maxLength={30}
          />
          {days.length > 1 ? (
            <Pressable onPress={removeDay} hitSlop={8} accessibilityLabel={`Remove ${current.name}`}>
              <Txt style={styles.removeDay}>Remove day</Txt>
            </Pressable>
          ) : null}
        </View>
        {!current.exercises.length ? (
          <View style={{ gap: 10 }}>
            <Txt style={styles.meta}>What do you train on this day?</Txt>
            <View style={styles.ideas}>
              {DAY_IDEAS.map((idea) => (
                <Pressable
                  key={idea.name}
                  onPress={() => {
                    updateDay({ name: idea.name });
                    setPicker({ muscle: idea.muscle });
                  }}
                  style={({ pressed }) => [styles.idea, pressed && { opacity: 0.8 }]}
                >
                  <Txt style={styles.ideaText}>{idea.name}</Txt>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
      </View>

      {current.exercises.length ? (
        <Section title={`${current.exercises.length} exercise${current.exercises.length === 1 ? '' : 's'}`}>
          <View style={styles.list}>
            {current.exercises.map((e, k) => {
              const c = getExerciseById(e.exerciseId);
              const img = imgSrc(c);
              const timed = e.unit === 's';
              return (
                <View key={`${e.exerciseId}-${k}`} style={[styles.item, k < current.exercises.length - 1 && styles.itemBorder]}>
                  <View style={styles.itemTop}>
                    {img ? <Image source={{ uri: img }} style={styles.thumb} /> : <View style={styles.thumb} />}
                    <View style={{ flex: 1, gap: 2 }}>
                      <Txt style={styles.exName} numberOfLines={2}>
                        {cap(c?.n || e.name)}
                      </Txt>
                      <Txt style={styles.meta}>{[cap(c?.tg), cap(c?.eq)].filter(Boolean).join(' · ')}</Txt>
                    </View>
                    <View style={styles.order}>
                      <Pressable onPress={() => moveEx(k, -1)} disabled={k === 0} hitSlop={6} accessibilityLabel="Move up" style={{ opacity: k === 0 ? 0.3 : 1 }}>
                        <View style={{ transform: [{ rotate: '90deg' }] }}>
                          <Icon name="back" size={16} />
                        </View>
                      </Pressable>
                      <Pressable
                        onPress={() => moveEx(k, 1)}
                        disabled={k === current.exercises.length - 1}
                        hitSlop={6}
                        accessibilityLabel="Move down"
                        style={{ opacity: k === current.exercises.length - 1 ? 0.3 : 1 }}
                      >
                        <View style={{ transform: [{ rotate: '-90deg' }] }}>
                          <Icon name="back" size={16} />
                        </View>
                      </Pressable>
                    </View>
                  </View>
                  <View style={styles.itemControls}>
                    <Txt style={styles.ctrlLabel}>Sets</Txt>
                    <Mini value={e.sets} onChange={(v) => updateEx(k, { sets: v })} label="sets" max={10} />
                    <Txt style={styles.ctrlLabel}>{timed ? 'Seconds' : 'Reps'}</Txt>
                    <Mini value={e.reps} onChange={(v) => updateEx(k, { reps: v })} label={timed ? 'seconds' : 'reps'} max={timed ? 600 : 50} />
                    <Pressable onPress={() => removeEx(k)} hitSlop={8} accessibilityLabel={`Remove ${c?.n || e.name}`} style={{ marginLeft: 'auto' }}>
                      <Icon name="close" size={18} color={colors.label2} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        </Section>
      ) : null}

      <Button
        title="Add exercises"
        variant="secondary"
        icon="search"
        onPress={() => {
          const first = String(current.name || '').toLowerCase();
          const guess = MUSCLES.find((m) => first.startsWith(m.label.toLowerCase()) || first.startsWith(m.id));
          setPicker({ muscle: guess?.id || null });
        }}
      />

      <ExercisePicker
        visible={!!picker}
        key={picker ? `p-${picker.muscle}` : 'closed'}
        initialMuscle={picker?.muscle || null}
        title={`Add to ${current.name || 'this day'}`}
        onClose={() => setPicker(null)}
        onAdd={add}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  nameBox: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: 16, gap: 6 },
  label: { fontSize: 13, color: colors.label2 },
  nameInput: { fontSize: 20, fontWeight: '600', color: colors.label, paddingVertical: 4, fontFamily: FONT_FAMILY },
  tabs: { gap: 8, paddingVertical: 2 },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.surface, maxWidth: 200 },
  tabOn: { backgroundColor: colors.ink },
  tabAdd: { backgroundColor: colors.lime },
  tabText: { fontSize: 14, fontWeight: '600', flexShrink: 1 },
  tabCount: { fontSize: 12, color: colors.label2 },
  dayBox: { backgroundColor: colors.surface, borderRadius: radii.xl, padding: 16, gap: 12 },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dayInput: { flex: 1, fontSize: 18, fontWeight: '600', color: colors.label, paddingVertical: 4, fontFamily: FONT_FAMILY },
  removeDay: { fontSize: 13, color: colors.red, fontWeight: '600' },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  idea: { paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: colors.surface2, justifyContent: 'center' },
  ideaText: { fontSize: 13, fontWeight: '600' },
  list: { backgroundColor: colors.surface, borderRadius: radii.xl, paddingHorizontal: 16 },
  item: { paddingVertical: 14, gap: 10 },
  itemBorder: { borderBottomWidth: 1, borderBottomColor: colors.sep },
  itemTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 48, height: 48, borderRadius: 12, backgroundColor: colors.surface2 },
  exName: { fontSize: 15, fontWeight: '600' },
  meta: { fontSize: 13, color: colors.label2 },
  order: { gap: 10, paddingLeft: 4 },
  itemControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ctrlLabel: { fontSize: 12, color: colors.label2 },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.surface2, borderRadius: 12, paddingHorizontal: 6, height: 34 },
  miniBtn: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  miniVal: { minWidth: 24, textAlign: 'center', fontSize: 15, fontWeight: '600' },
});
