import { useMemo, useState } from 'react';
import { FlatList, Image, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Icon, RoundButton, Txt } from '../ui';
import { colors, FONT_FAMILY } from '../../theme/opengym';
import { EXDB, imgSrc } from '../../data/exercises';

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

/** Muscle filters, matched against the catalogue's target muscle / body part. */
export const MUSCLES = [
  { id: 'chest', label: 'Chest', tg: ['pectorals'], bp: ['chest'] },
  { id: 'back', label: 'Back', tg: ['lats', 'upper back', 'traps', 'spine'], bp: ['back'] },
  { id: 'shoulders', label: 'Shoulders', tg: ['delts'], bp: ['shoulders'] },
  { id: 'biceps', label: 'Biceps', tg: ['biceps'] },
  { id: 'triceps', label: 'Triceps', tg: ['triceps'] },
  { id: 'legs', label: 'Legs', tg: ['quads', 'hamstrings', 'adductors', 'abductors'], bp: ['upper legs'] },
  { id: 'glutes', label: 'Glutes', tg: ['glutes'] },
  { id: 'calves', label: 'Calves', tg: ['calves'], bp: ['lower legs'] },
  { id: 'abs', label: 'Abs', tg: ['abs', 'serratus anterior'], bp: ['waist'] },
  { id: 'forearms', label: 'Forearms', tg: ['forearms'], bp: ['lower arms'] },
  { id: 'cardio', label: 'Cardio', tg: ['cardiovascular system'], bp: ['cardio'] },
];

const EQUIPMENT = [
  { id: 'any', label: 'Any equipment' },
  { id: 'body weight', label: 'Body weight' },
  { id: 'dumbbell', label: 'Dumbbell' },
  { id: 'barbell', label: 'Barbell', also: ['olympic barbell', 'ez barbell', 'trap bar', 'smith machine'] },
  { id: 'machine', label: 'Machine', also: ['leverage machine', 'sled machine', 'smith machine', 'assisted'] },
  { id: 'cable', label: 'Cable', also: ['rope'] },
  { id: 'band', label: 'Band', also: ['resistance band'] },
  { id: 'kettlebell', label: 'Kettlebell' },
];

// Common gym words → catalogue words, so "bench" or "lat pulldown" find what people mean.
const ALIASES = {
  bench: 'bench press',
  pecs: 'pectorals',
  lat: 'lats',
  shoulder: 'delts',
  quad: 'quads',
  hammy: 'hamstrings',
  bicep: 'biceps',
  tricep: 'triceps',
  ab: 'abs',
  core: 'abs',
  db: 'dumbbell',
  bb: 'barbell',
  rdl: 'romanian deadlift',
  ohp: 'overhead press',
};

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

const matchesMuscle = (e, m) => !m || m.tg?.includes(e.tg) || m.bp?.includes(e.bp);
const matchesEquipment = (e, id) => {
  if (!id || id === 'any') return true;
  const eq = EQUIPMENT.find((x) => x.id === id);
  return e.eq === id || (eq?.also || []).includes(e.eq) || (id === 'machine' && /machine/.test(e.eq || ''));
};

/** Ranked catalogue search: whole-name and word-start matches first, short names before long. */
export function searchExercises(query, { muscle, equipment } = {}) {
  const m = MUSCLES.find((x) => x.id === muscle);
  const terms = norm(query)
    .split(' ')
    .filter(Boolean)
    .map((t) => ALIASES[t] || t);
  const out = [];
  for (const e of EXDB) {
    if (!matchesMuscle(e, m) || !matchesEquipment(e, equipment)) continue;
    const name = norm(e.n);
    const hay = `${name} ${e.tg || ''} ${e.bp || ''} ${e.eq || ''} ${(e.sm || []).join(' ')}`;
    if (terms.length && !terms.every((t) => hay.includes(t))) continue;
    let s = 0;
    const q = terms.join(' ');
    if (q && name === q) s += 100;
    if (q && name.startsWith(q)) s += 40;
    if (q && name.includes(q)) s += 25;
    terms.forEach((t) => {
      if (name.split(' ').some((w) => w.startsWith(t))) s += 10;
    });
    // Everyday staples (barbell / dumbbell / body weight) before odd variations.
    if (['barbell', 'dumbbell', 'body weight', 'cable', 'leverage machine'].includes(e.eq)) s += 4;
    s -= name.length / 12;
    out.push([s, e]);
  }
  return out.sort((a, b) => b[0] - a[0]).map(([, e]) => e);
}

function Chip({ label, on, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.8 }]}
    >
      <Txt style={[styles.chipText, on && { color: colors.onInk }]}>{label}</Txt>
    </Pressable>
  );
}

/**
 * Find exercises by name, muscle or equipment and add one or several at once.
 * onAdd(catalogueExercises[]).
 */
export default function ExercisePicker({ visible, onClose, onAdd, title = 'Add exercises', initialMuscle = null }) {
  const [q, setQ] = useState('');
  const [muscle, setMuscle] = useState(initialMuscle);
  const [equipment, setEquipment] = useState('any');
  const [picked, setPicked] = useState([]);

  const results = useMemo(() => searchExercises(q, { muscle, equipment }).slice(0, 80), [q, muscle, equipment]);
  const isPicked = (e) => picked.some((p) => p.id === e.id);
  const toggle = (e) => setPicked((xs) => (xs.some((p) => p.id === e.id) ? xs.filter((p) => p.id !== e.id) : [...xs, e]));

  const close = () => {
    setPicked([]);
    setQ('');
    onClose();
  };
  const add = () => {
    onAdd(picked);
    setPicked([]);
    setQ('');
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top', 'bottom']}>
        <View style={styles.head}>
          <RoundButton icon="close" label="Close" onPress={close} />
          <Txt style={styles.title}>{title}</Txt>
          <View style={{ width: 44 }} />
        </View>
        <View style={styles.search}>
          <Icon name="search" size={18} color={colors.label2} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search: bench press, squat, lats…"
            placeholderTextColor={colors.label3}
            style={styles.searchInput}
            returnKeyType="search"
            autoCorrect={false}
          />
          {q ? (
            <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityLabel="Clear search">
              <Icon name="close" size={16} color={colors.label2} />
            </Pressable>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
          <Chip label="All muscles" on={!muscle} onPress={() => setMuscle(null)} />
          {MUSCLES.map((m) => (
            <Chip key={m.id} label={m.label} on={muscle === m.id} onPress={() => setMuscle(muscle === m.id ? null : m.id)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll} contentContainerStyle={styles.chips}>
          {EQUIPMENT.map((e) => (
            <Chip key={e.id} label={e.label} on={equipment === e.id} onPress={() => setEquipment(e.id)} />
          ))}
        </ScrollView>
        <FlatList
          data={results}
          keyExtractor={(e) => e.id}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={14}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 120 }}
          ListEmptyComponent={
            <Txt style={styles.empty}>No exercises match. Try another word, or clear the filters.</Txt>
          }
          renderItem={({ item, index }) => {
            const on = isPicked(item);
            const img = imgSrc(item);
            return (
              <Pressable
                onPress={() => toggle(item)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={({ pressed }) => [styles.row, index < results.length - 1 && styles.rowBorder, pressed && { opacity: 0.6 }]}
              >
                {img ? (
                  <Image source={{ uri: img }} style={styles.thumb} />
                ) : (
                  <View style={[styles.thumb, { alignItems: 'center', justifyContent: 'center' }]}>
                    <Icon name="train" size={20} color={colors.label3} />
                  </View>
                )}
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt style={styles.name}>{cap(item.n)}</Txt>
                  <Txt style={styles.meta}>{[cap(item.tg), cap(item.eq)].filter(Boolean).join(' · ')}</Txt>
                </View>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on ? <Icon name="check" size={14} color={colors.onLime} strokeWidth={2.4} /> : <Icon name="plus" size={14} strokeWidth={2} />}
                </View>
              </Pressable>
            );
          }}
        />
        {picked.length ? (
          <View style={styles.footer}>
            <Button title={`Add ${picked.length} exercise${picked.length === 1 ? '' : 's'}`} onPress={add} />
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 10 },
  title: { fontSize: 16, fontWeight: '600' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 10,
    paddingHorizontal: 14,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, fontSize: 16, color: colors.label, fontFamily: FONT_FAMILY },
  chipScroll: { flexGrow: 0, marginBottom: 8 },
  chips: { paddingHorizontal: 20, gap: 8 },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: colors.surface, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.ink },
  chipText: { fontSize: 13, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.sep },
  thumb: { width: 52, height: 52, borderRadius: 12, backgroundColor: colors.surface },
  name: { fontSize: 15, fontWeight: '600' },
  meta: { fontSize: 13, color: colors.label2 },
  check: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.lime },
  empty: { textAlign: 'center', color: colors.label2, marginTop: 40, fontSize: 14 },
  footer: { position: 'absolute', left: 20, right: 20, bottom: 24 },
});
