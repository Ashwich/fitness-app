import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Button,
  Card,
  Field,
  Icon,
  ListCard,
  ListRow,
  Pill,
  Screen,
  Segmented,
  Stepper,
  Switch,
  TopBar,
  Txt,
  WeekBars,
  useKeyboardPad,
} from '../../components/ui';
import { colors, radii } from '../../theme/opengym';
import {
  addWaterIntake,
  areRemindersEnabled,
  getTodayWaterIntake,
  getWaterGoal,
  getWeeklyWaterIntake,
  setWaterGoal,
  setupWaterReminders,
} from '../../services/waterIntakeService';
import { markDayActive, todayISO } from '../../services/activityCalendarService';
import { GLASS_SIZES, drinkSizes, onWaterLiveChange } from '../../services/waterLive';
import { getReminderPrefs, updateReminderPrefs, WATER_INTERVALS } from '../../services/notificationService';
import { lastSevenDayLetters } from '../../utils/profileTargets';

const TUBE_H = 240;

export default function HydrationScreen({ navigation }) {
  const [litres, setLitres] = useState(0);
  const [goal, setGoal] = useState(3);
  const [week, setWeek] = useState([]);
  const [reminders, setReminders] = useState(false);
  const [every, setEvery] = useState(3);
  const [log, setLog] = useState([]);
  const [glassMl, setGlassMl] = useState(250);
  const [customOpen, setCustomOpen] = useState(false);
  const goalTimer = useRef(null);
  const glassTimer = useRef(null);

  const load = useCallback(async () => {
    const [l, g, w, r] = await Promise.all([
      getTodayWaterIntake().catch(() => 0),
      getWaterGoal().catch(() => 3),
      getWeeklyWaterIntake().catch(() => ({})),
      areRemindersEnabled().catch(() => false),
    ]);
    getReminderPrefs()
      .then((p) => {
        setEvery(Number(p.waterEveryHours) || 3);
        setGlassMl(drinkSizes(p).glassMl);
      })
      .catch(() => {});
    setLitres(l || 0);
    setGoal(g || 3);
    setWeek(Object.values(w || {}));
    setReminders(!!r);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useEffect(
    () => () => {
      clearTimeout(goalTimer.current);
      clearTimeout(glassTimer.current);
    },
    [],
  );
  // Glasses logged from the water notification / lock screen.
  useEffect(() => onWaterLiveChange(load), [load]);

  const add = async (l) => {
    const total = await addWaterIntake(l);
    setLitres(total);
    setLog((x) => [...x, l]);
    setWeek((w) => (w.length ? [...w.slice(0, -1), total] : [total]));
    markDayActive(todayISO(), 1).catch(() => {});
  };

  const undo = async () => {
    if (!log.length) return;
    const last = log[log.length - 1];
    const total = await addWaterIntake(-Math.min(last, litres));
    setLitres(Math.max(0, total));
    setLog((x) => x.slice(0, -1));
    setWeek((w) => (w.length ? [...w.slice(0, -1), Math.max(0, total)] : w));
  };

  const changeGoal = (delta) => {
    const next = Math.round(Math.min(6, Math.max(1, goal + delta)) * 100) / 100;
    setGoal(next);
    clearTimeout(goalTimer.current);
    goalTimer.current = setTimeout(() => setWaterGoal(next), 600);
  };

  const toggleReminders = async (on) => {
    setReminders(on);
    try {
      await setupWaterReminders(on);
      if (on && !(await areRemindersEnabled())) {
        setReminders(false);
        Alert.alert('Notifications are off', 'Allow notifications for Fitsera in Settings to get water reminders.');
      }
    } catch {
      setReminders(!on);
    }
  };

  // Their usual glass: the first Drink button on reminders and the first quick add here.
  const changeGlass = (delta) => {
    const next = Math.min(GLASS_SIZES.max, Math.max(GLASS_SIZES.min, glassMl + delta));
    setGlassMl(next);
    clearTimeout(glassTimer.current);
    glassTimer.current = setTimeout(() => updateReminderPrefs({ waterGlassMl: next }).catch(() => {}), 600);
  };

  const changeEvery = async (h) => {
    setEvery(h);
    await updateReminderPrefs({ waterEveryHours: h }).catch(() => {});
  };

  const ratio = goal ? Math.min(1, litres / goal) : 0;
  const pct = goal ? Math.round((litres / goal) * 100) : 0;
  const avg = week.length ? week.reduce((t, v) => t + v, 0) / week.length : 0;
  const weekMax = Math.max(goal, ...week, 0.1);
  const goalLabel = String(Math.round(goal * 100) / 100);

  return (
    <Screen
      header={
        <TopBar
          icon="close"
          backLabel="Close"
          onBack={() => navigation.goBack()}
          title="Water"
          right={
            <Pressable
              onPress={undo}
              disabled={!log.length}
              accessibilityRole="button"
              style={({ pressed }) => [styles.undo, (pressed || !log.length) && { opacity: 0.5 }]}
            >
              <Txt style={styles.undoText}>Undo</Txt>
            </Pressable>
          }
        />
      }
    >
      <Card padding={24} style={styles.hero}>
        <View style={{ gap: 8, paddingBottom: 4, flexShrink: 1 }}>
          <Txt style={styles.caption}>Today</Txt>
          <Txt style={styles.display}>
            {litres.toFixed(1)}
            <Txt style={styles.displayUnit}> L</Txt>
          </Txt>
          <Txt style={styles.caption}>of {goalLabel} L goal</Txt>
          <Pill style={{ marginTop: 8 }}>{`${pct}%`}</Pill>
        </View>
        <View style={styles.tube} accessible accessibilityLabel={`${pct}% of daily water goal`}>
          <View style={[styles.tubeFill, { height: Math.round(TUBE_H * ratio) }]} />
        </View>
      </Card>

      <View style={styles.quick} accessibilityLabel="Quick add">
        {[
          [drinkSizes({ waterGlassMl: glassMl }).glassMl, null],
          [drinkSizes({ waterGlassMl: glassMl }).altMl, null],
          [null, 'Custom'],
        ].map(([ml, custom], i) => {
          const ink = i === 2;
          const label = custom || (ml >= 1000 ? `${ml / 1000} L` : `${ml} ml`);
          return (
            <Pressable
              key={`${i}-${label}`}
              onPress={() => (custom ? setCustomOpen(true) : add(ml / 1000))}
              accessibilityRole="button"
              accessibilityLabel={custom ? 'Add a custom amount' : `Add ${label}`}
              style={({ pressed }) => [styles.quickBtn, ink && { backgroundColor: colors.ink }, pressed && { opacity: 0.8 }]}
            >
              <Icon name={custom ? 'edit' : 'plus'} size={20} strokeWidth={2} color={ink ? colors.onInk : colors.label} />
              <Txt style={[styles.quickLabel, ink && { color: colors.onInk }]}>{label}</Txt>
            </Pressable>
          );
        })}
      </View>

      <CustomAmountSheet
        visible={customOpen}
        onClose={() => setCustomOpen(false)}
        onAdd={(ml) => {
          setCustomOpen(false);
          add(ml / 1000);
        }}
      />

      <ListCard>
        <ListRow
          title="Water reminders"
          subtitle={reminders ? `Every ${every} hours, 9 am – 7 pm · stop once you hit your goal` : 'Off'}
          right={<Switch value={reminders} onChange={toggleReminders} label="Water reminders" />}
        />
        {reminders ? (
          <ListRow
            title="How often"
            right={
              <Segmented
                inset
                value={every}
                onChange={changeEvery}
                options={WATER_INTERVALS.map((h) => ({ value: h, label: `${h}h` }))}
              />
            }
          />
        ) : null}
        <ListRow
          title="My glass"
          subtitle="First Drink button on reminders"
          right={
            <Stepper
              label="glass size"
              value={`${glassMl} ml`}
              minWidth={72}
              onDecrease={() => changeGlass(-GLASS_SIZES.step)}
              onIncrease={() => changeGlass(GLASS_SIZES.step)}
            />
          }
        />
        <ListRow
          title="Daily goal"
          subtitle="litres per day"
          last
          right={
            <Stepper
              label="water goal"
              value={goalLabel}
              minWidth={48}
              onDecrease={() => changeGoal(-0.25)}
              onIncrease={() => changeGoal(0.25)}
            />
          }
        />
      </ListCard>

      <Card style={{ gap: 16 }}>
        <View style={styles.weekHead}>
          <Txt style={styles.weekTitle}>This week</Txt>
          <Txt style={styles.meta}>avg {avg.toFixed(1)} L</Txt>
        </View>
        <WeekBars values={(week.length ? week : [0, 0, 0, 0, 0, 0, litres]).map((v) => v / weekMax)} labels={lastSevenDayLetters()} />
      </Card>

      <Button title="Done" variant="secondary" onPress={() => navigation.goBack()} />
    </Screen>
  );
}

/** Type any amount: "300" (ml) or "0.75" (litres). */
function CustomAmountSheet({ visible, onClose, onAdd }) {
  // Android: keep the sheet (and what's typed) above the keyboard.
  const kbPad = useKeyboardPad();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (visible) {
      setText('');
      setError('');
    }
  }, [visible]);
  const submit = () => {
    const v = parseFloat(text.replace(',', '.'));
    const ml = Math.round(v > 0 && v <= 5 ? v * 1000 : v);
    if (!(ml >= 10 && ml <= 3000)) {
      setError('Enter between 10 and 3000 ml');
      return;
    }
    onAdd(ml);
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={{ flex: 1, paddingBottom: kbPad.pad }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        onLayout={kbPad.onLayout}
      >
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <Txt style={styles.sheetTitle}>How much did you drink?</Txt>
          <Field
            label="Amount (ml)"
            value={text}
            onChangeText={(t) => {
              setText(t.replace(/[^0-9.,]/g, ''));
              setError('');
            }}
            keyboardType="decimal-pad"
            placeholder="300"
            autoFocus
            returnKeyType="done"
            onSubmitEditing={submit}
            error={error}
          />
          <View style={styles.chips}>
            {[150, 200, 330, 750].map((ml) => (
              <Pressable key={ml} onPress={() => onAdd(ml)} style={styles.chip} accessibilityRole="button">
                <Txt style={styles.chipText}>{`${ml} ml`}</Txt>
              </Pressable>
            ))}
          </View>
          <Button title="Add" onPress={submit} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  undo: { height: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: colors.surface, justifyContent: 'center' },
  undoText: { fontSize: 14, fontWeight: '600' },
  hero: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  caption: { fontSize: 14, color: colors.label2 },
  display: { fontSize: 64, fontWeight: '600', letterSpacing: -2.5, lineHeight: 70, includeFontPadding: false },
  displayUnit: { fontSize: 22, fontWeight: '500', color: colors.label2, letterSpacing: 0 },
  tube: { width: 96, height: TUBE_H, borderRadius: 48, backgroundColor: colors.surface3, overflow: 'hidden', justifyContent: 'flex-end' },
  tubeFill: { backgroundColor: colors.ink },
  quick: { flexDirection: 'row', gap: 10 },
  quickBtn: {
    flex: 1,
    height: 88,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  quickLabel: { fontSize: 15, fontWeight: '600' },
  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: { backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 36, gap: 12 },
  sheetTitle: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  chips: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: colors.surface, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '600' },
  weekHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  weekTitle: { fontSize: 16, fontWeight: '600' },
  meta: { fontSize: 13, color: colors.label2 },
});
