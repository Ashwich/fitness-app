import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Svg, { Circle, G } from 'react-native-svg';
import {
  Button,
  Card,
  IconTile,
  ListCard,
  ListRow,
  ProgressBar,
  RoundButton,
  Screen,
  Section,
  StatTile,
  Stepper,
  Switch,
  TopBar,
  Txt,
} from '../../components/ui';
import { colors, radii } from '../../theme/opengym';
import { DateField } from '../../components/ui/DateField';
import { toLocalISODate } from '../../utils/date';
import { MONTHS_LONG } from '../../services/activityCalendarService';
import {
  FLOWS,
  MOODS,
  SYMPTOMS,
  addPeriod,
  averages,
  deletePeriod,
  editPeriod,
  cycleOn,
  cyclesOf,
  diffDays,
  endPeriodOn,
  getPeriodSettings,
  isPeriodFlow,
  makeDayKind,
  periodsOf,
  saveDayLog,
  savePeriodSettings,
  startPeriodOn,
  symptomCounts,
} from '../../services/periodTrackingService';

const PINK = colors.pink;
const PINK_SOFT = colors.pinkSoft;
const FERTILE = '#D9CBF5';

const toDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
export const shortDate = (iso) => toDate(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const longDate = (iso) => toDate(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** One line on what the phase means for training — this is a fitness app. */
const PHASE_TIPS = {
  Period: 'Energy can dip. Gentle cardio, mobility and lighter sessions are a good fit — rest if you need it.',
  Follicular: 'Energy and strength are rising. A good time to push heavier lifts and harder intervals.',
  'Fertile window': 'Often your strongest days. Go for personal bests, but warm up well.',
  Ovulation: 'Peak energy for many people. Great day for a high-intensity session.',
  Luteal: 'You may feel warmer and hungrier. Keep the volume, ease intensity, and prioritise sleep.',
  Late: 'Your period is later than predicted. Stress, sleep and training load can all shift a cycle.',
};

/** Countdown line under the ring. */
function nextLine(c) {
  if (!c) return '';
  if (c.onPeriod) return `Period · day ${diffDays(c.lastStart, toLocalISODate()) + 1}`;
  if (c.late > 0) return `Period ${plural(c.late, 'day')} late`;
  if (c.daysUntilNext === 0) return 'Period expected today';
  return `Period in ${plural(c.daysUntilNext, 'day')}`;
}

/* --------------------------------------------------------------- ring */

const RING = 220;
const R = 96;
const STROKE = 14;
const CIRC = 2 * Math.PI * R;

function CycleRing({ c }) {
  const C = c.cycle;
  const unit = CIRC / C;
  const ovDay = diffDays(c.lastStart, c.ovulation) + 1;
  const fertileFrom = Math.max(c.period + 1, ovDay - 5);
  const segs = [
    [1, c.period, PINK],
    [c.period + 1, fertileFrom - 1, colors.surface3],
    [fertileFrom, ovDay - 1, FERTILE],
    [ovDay, ovDay, colors.purple],
    [ovDay + 1, ovDay + 1, FERTILE],
    [ovDay + 2, C, colors.surface3],
  ].filter(([a, b]) => b >= a);
  const day = Math.min(c.day, C);
  const phi = ((day - 0.5) / C) * 2 * Math.PI;
  const mid = RING / 2;
  const mx = mid + R * Math.sin(phi);
  const my = mid - R * Math.cos(phi);

  return (
    <View style={{ width: RING, height: RING }}>
      <Svg width={RING} height={RING} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <G rotation={-90} origin={`${mid}, ${mid}`}>
          {segs.map(([a, b, color], i) => (
            <Circle
              key={i}
              cx={mid}
              cy={mid}
              r={R}
              fill="none"
              stroke={color}
              strokeWidth={STROKE}
              strokeDasharray={`${Math.max(1, (b - a + 1) * unit - 3)} ${CIRC}`}
              strokeDashoffset={-((a - 1) * unit + 1.5)}
            />
          ))}
        </G>
        <Circle cx={mx} cy={my} r={11} fill={colors.ink} stroke={colors.surface} strokeWidth={4} />
      </Svg>
      <View style={styles.ringCenter}>
        <Txt style={styles.ringEyebrow}>{c.phase}</Txt>
        <Txt style={styles.ringValue}>Day {c.day}</Txt>
        <Txt style={styles.ringSub}>{nextLine(c)}</Txt>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------ calendar */

const KIND_STYLE = {
  period: { backgroundColor: PINK },
  spotting: { backgroundColor: PINK_SOFT },
  predicted: { borderWidth: 1.5, borderColor: PINK, borderStyle: 'dashed' },
  fertile: { backgroundColor: '#EFE8FC' },
  ovulation: { backgroundColor: FERTILE, borderWidth: 1.5, borderColor: colors.purple },
};

function CycleCalendar({ state, onPickDay }) {
  const now = new Date();
  const today = toLocalISODate(now);
  const [cursor, setCursor] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const kindOf = useMemo(() => makeDayKind(state), [state]);
  const first = new Date(cursor.y, cursor.m, 1, 12);
  const lead = (first.getDay() + 6) % 7;
  const daysIn = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const cells = [];
  let periodDays = 0;
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= daysIn; d++) {
    const iso = toLocalISODate(new Date(cursor.y, cursor.m, d, 12));
    const kind = kindOf(iso);
    if (kind === 'period') periodDays += 1;
    const log = state.logs[iso];
    cells.push({ d, iso, kind, noted: !!(log?.symptoms?.length || log?.mood), today: iso === today, future: iso > today });
  }
  const monthsAhead = (cursor.y - now.getFullYear()) * 12 + cursor.m - now.getMonth();
  const shift = (delta) =>
    setCursor(({ y, m }) => {
      const t = new Date(y, m + delta, 1);
      return { y: t.getFullYear(), m: t.getMonth() };
    });

  return (
    <Card style={{ gap: 14 }}>
      <View style={styles.cardHead}>
        <RoundButton icon="back" label="Previous month" bg={colors.surface2} onPress={() => shift(-1)} />
        <View style={{ alignItems: 'center', gap: 2 }}>
          <Txt style={styles.cardTitle}>
            {MONTHS_LONG[cursor.m]} {cursor.y}
          </Txt>
          <Txt style={styles.meta12}>{periodDays ? `${plural(periodDays, 'period day')} logged` : 'Tap a day to log'}</Txt>
        </View>
        <RoundButton
          icon="chevron"
          label="Next month"
          bg={colors.surface2}
          disabled={monthsAhead >= 3}
          onPress={() => monthsAhead < 3 && shift(1)}
        />
      </View>
      <View style={styles.weekdays}>
        {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((l, i) => (
          <Txt key={i} style={[styles.meta12, styles.weekday]}>
            {l}
          </Txt>
        ))}
      </View>
      <View style={styles.days}>
        {cells.map((c, i) => (
          <View key={i} style={styles.dayCell}>
            {c ? (
              <Pressable
                onPress={() => !c.future && onPickDay(c.iso)}
                disabled={c.future}
                accessibilityRole="button"
                accessibilityLabel={`${longDate(c.iso)}${c.kind ? `, ${c.kind}` : ''}`}
                style={({ pressed }) => [
                  styles.day,
                  c.kind && KIND_STYLE[c.kind],
                  c.today && styles.dayToday,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Txt
                  style={[
                    styles.dayText,
                    c.kind === 'period' && { color: colors.onInk, fontWeight: '600' },
                    c.kind === 'spotting' && { color: PINK, fontWeight: '600' },
                    c.kind === 'ovulation' && { color: colors.purple, fontWeight: '700' },
                    c.today && { fontWeight: '700' },
                    c.future && !c.kind && { color: colors.label4 },
                  ]}
                >
                  {c.d}
                </Txt>
                {c.noted ? (
                  <View style={[styles.noteDot, c.kind === 'period' && { backgroundColor: colors.onInk }]} />
                ) : null}
              </Pressable>
            ) : null}
          </View>
        ))}
      </View>
      <View style={styles.legend}>
        {[
          ['Period', { backgroundColor: PINK }],
          ['Predicted', { borderWidth: 1.5, borderColor: PINK, borderStyle: 'dashed' }],
          ['Fertile', { backgroundColor: FERTILE }],
          ['Ovulation', { backgroundColor: colors.purple }],
        ].map(([label, swatch]) => (
          <View key={label} style={styles.legendItem}>
            <View style={[styles.swatch, swatch]} />
            <Txt style={styles.meta12}>{label}</Txt>
          </View>
        ))}
      </View>
    </Card>
  );
}

/* -------------------------------------------------------------- charts */

/** One bar per recent cycle: pink part is the period, ink the rest. */
function CycleHistory({ cycles, avg }) {
  const recent = cycles.slice(-6).reverse();
  if (!recent.length) {
    return (
      <Card style={{ gap: 6 }}>
        <Txt style={styles.cardTitle}>Cycle history</Txt>
        <Txt style={styles.meta}>Log two periods and your cycle lengths will appear here.</Txt>
      </Card>
    );
  }
  const max = Math.max(...recent.map((c) => c.length), avg);
  const lengths = recent.map((c) => c.length);
  const spread = Math.max(...lengths) - Math.min(...lengths);
  const regular = spread <= 7;
  return (
    <Card style={{ gap: 14 }}>
      <View style={styles.cardHead}>
        <Txt style={styles.cardTitle}>Cycle history</Txt>
        <View style={[styles.badge, { backgroundColor: regular ? colors.lime : colors.orangeSoft }]}>
          <Txt style={[styles.badgeText, !regular && { color: colors.orange }]}>
            {recent.length < 2 ? 'Tracking' : regular ? 'Regular' : 'Irregular'}
          </Txt>
        </View>
      </View>
      {recent.map((c) => (
        <View key={c.start} style={{ gap: 6 }}>
          <View style={styles.cardHead}>
            <Txt style={styles.meta}>{shortDate(c.start)}</Txt>
            <Txt style={styles.barValue}>
              {c.length} days <Txt style={styles.meta12}>· {c.periodLength}d period</Txt>
            </Txt>
          </View>
          <View style={styles.histTrack}>
            <View style={[styles.histBar, { width: `${(c.length / max) * 100}%` }]}>
              <View style={{ flex: c.periodLength, backgroundColor: PINK }} />
              <View style={{ flex: Math.max(0, c.length - c.periodLength), backgroundColor: colors.ink }} />
            </View>
          </View>
        </View>
      ))}
      <Txt style={styles.meta12}>
        {recent.length < 2
          ? 'More cycles make the averages and predictions more accurate.'
          : `Your cycle length varies by ${plural(spread, 'day')} across the last ${recent.length} cycles.`}
      </Txt>
    </Card>
  );
}

function SymptomChart({ counts }) {
  if (!counts.length) return null;
  const top = counts.slice(0, 6);
  const max = top[0].count;
  return (
    <Card style={{ gap: 14 }}>
      <View style={styles.cardHead}>
        <Txt style={styles.cardTitle}>Common symptoms</Txt>
        <Txt style={styles.meta12}>Last 90 days</Txt>
      </View>
      {top.map((s) => (
        <View key={s.name} style={{ gap: 6 }}>
          <View style={styles.cardHead}>
            <Txt style={styles.rowTitle}>{s.name}</Txt>
            <Txt style={styles.meta}>{plural(s.count, 'day')}</Txt>
          </View>
          <ProgressBar value={s.count / max} height={8} fill={PINK} track={PINK_SOFT} />
        </View>
      ))}
    </Card>
  );
}

/* ----------------------------------------------------------- day sheet */

const Chip = ({ label, on, onPress }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityState={{ selected: on }}
    style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.8 }]}
  >
    <Txt style={[styles.chipText, on && { color: colors.onInk }]}>{label}</Txt>
  </Pressable>
);

function DaySheet({ iso, log, onClose, onSave }) {
  const [flow, setFlow] = useState('none');
  const [symptoms, setSymptoms] = useState([]);
  const [mood, setMood] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!iso) return;
    setFlow(log?.flow || 'none');
    setSymptoms(log?.symptoms || []);
    setMood(log?.mood || null);
  }, [iso, log]);

  const toggle = (s) => setSymptoms((xs) => (xs.includes(s) ? xs.filter((x) => x !== s) : [...xs, s]));
  const save = async () => {
    setBusy(true);
    try {
      await onSave(iso, { flow, symptoms, mood });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={!!iso} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <Txt style={styles.sheetTitle}>{iso ? longDate(iso) : ''}</Txt>
        <ScrollView contentContainerStyle={{ gap: 18 }} showsVerticalScrollIndicator={false}>
          <View style={styles.sheetGroup}>
            <Txt style={styles.sectionTitle}>Flow</Txt>
            <View style={styles.chips}>
              {FLOWS.map((f) => (
                <Chip key={f.value} label={f.label} on={flow === f.value} onPress={() => setFlow(f.value)} />
              ))}
            </View>
          </View>
          <View style={styles.sheetGroup}>
            <Txt style={styles.sectionTitle}>Symptoms</Txt>
            <View style={styles.chips}>
              {SYMPTOMS.map((s) => (
                <Chip key={s} label={s} on={symptoms.includes(s)} onPress={() => toggle(s)} />
              ))}
            </View>
          </View>
          <View style={styles.sheetGroup}>
            <Txt style={styles.sectionTitle}>Mood</Txt>
            <View style={styles.chips}>
              {MOODS.map((m) => (
                <Chip key={m} label={m} on={mood === m} onPress={() => setMood(mood === m ? null : m)} />
              ))}
            </View>
          </View>
        </ScrollView>
        <Button title="Save" onPress={save} loading={busy} />
      </View>
    </Modal>
  );
}

/* -------------------------------------------------------- period sheet */

const addDaysIso = (iso, n) => {
  const d = toDate(iso);
  d.setDate(d.getDate() + n);
  return toLocalISODate(d);
};

/**
 * Add a period by its dates, or change / delete one already logged. Irregular periods can
 * come twice in a month or skip one, so any dates are fine.
 */
function PeriodSheet({ edit, open, periods, typicalLength, onClose, onSave, onDelete }) {
  const today = toLocalISODate();
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStart(edit ? edit.start : today);
    setEnd(edit ? edit.end : today);
  }, [open, edit, today]);

  const length = diffDays(start, end) + 1;
  const overlaps = periods.find((p) => (!edit || p.start !== edit.start) && p.start <= end && start <= p.end);
  const save = async () => {
    setBusy(true);
    try {
      await onSave(start, end);
    } finally {
      setBusy(false);
    }
  };
  const pickStart = (d) => {
    const iso = toLocalISODate(d);
    setStart(iso);
    if (!edit) {
      // New period: assume the usual length, never past today.
      const guess = addDaysIso(iso, Math.max(0, typicalLength - 1));
      setEnd(guess > today ? today : guess);
    } else if (end < iso) {
      setEnd(iso);
    }
  };

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <Txt style={styles.sheetTitle}>{edit ? 'Edit period' : 'Add a period'}</Txt>
        <Txt style={[styles.meta, { textAlign: 'center' }]}>
          {edit
            ? 'Change the dates if they were off, or delete it.'
            : 'For an earlier period, or a second one in the same month. Irregular cycles are common.'}
        </Txt>
        <DateField label="Started on" value={toDate(start)} maximumDate={new Date()} onChange={pickStart} />
        <DateField
          label="Ended on"
          value={toDate(end)}
          minimumDate={toDate(start)}
          maximumDate={new Date()}
          onChange={(d) => setEnd(toLocalISODate(d))}
        />
        <Txt style={styles.meta12}>
          {length > 0 ? plural(length, 'day') : 'The end date must be on or after the start date.'}
          {length > 10 ? ' · that is long, check the dates (spotting days can be logged from the calendar)' : ''}
          {overlaps ? ` · joins your period of ${shortDate(overlaps.start)}` : ''}
        </Txt>
        <Button title={edit ? 'Save dates' : 'Add period'} onPress={save} loading={busy} disabled={length < 1} />
        {edit ? (
          <Button
            title="Delete this period"
            variant="secondary"
            onPress={() =>
              Alert.alert('Delete this period?', `${shortDate(edit.start)} – ${shortDate(edit.end)} will be removed.`, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: onDelete },
              ])
            }
          />
        ) : null}
      </View>
    </Modal>
  );
}

/* --------------------------------------------------------------- screen */

export default function PeriodTrackingScreen({ navigation }) {
  const [state, setState] = useState(null);
  const [picked, setPicked] = useState(null);
  const [periodSheet, setPeriodSheet] = useState(null); // { edit: period | null }
  const [showAll, setShowAll] = useState(false);
  const today = toLocalISODate();

  useFocusEffect(
    useCallback(() => {
      getPeriodSettings()
        .then(setState)
        .catch(() => {});
    }, []),
  );

  const run = async (fn) => {
    try {
      setState(await fn());
    } catch {
      Alert.alert('Could not save', 'Please try again.');
    }
  };

  if (!state) {
    return <Screen header={<TopBar onBack={() => navigation.goBack()} title="Cycle" />} />;
  }

  const c = cycleOn(state, today);
  const avg = averages(state);
  const cycles = cyclesOf(state);
  const periods = periodsOf(state);
  const counts = symptomCounts(state);
  const todayLog = state.logs[today];
  const inPeriod = !!c?.onPeriod || isPeriodFlow(todayLog?.flow);

  const setTypical = (patch) => run(() => savePeriodSettings(patch));

  return (
    <Screen header={<TopBar onBack={() => navigation.goBack()} title="Cycle" />}>
      {!state.enabled ? (
        <Card style={{ gap: 14, alignItems: 'center' }}>
          <IconTile name="cycle" size={56} bg={PINK_SOFT} color={PINK} />
          <Txt style={[styles.cardTitle, { textAlign: 'center' }]}>Track your cycle</Txt>
          <Txt style={[styles.meta, { textAlign: 'center' }]}>
            See where you are in your cycle, when your next period is due and how it shapes your training. Stored
            only on this phone.
          </Txt>
          <Button title="Turn on cycle tracking" style={{ alignSelf: 'stretch' }} onPress={() => setTypical({ enabled: true })} />
        </Card>
      ) : (
        <>
          <View style={styles.hero}>
            {c ? (
              <CycleRing c={c} />
            ) : (
              <View style={[styles.emptyRing]}>
                <Txt style={styles.ringEyebrow}>No period logged</Txt>
                <Txt style={[styles.ringSub, { textAlign: 'center' }]}>Log your last period to see{'\n'}your cycle and predictions</Txt>
              </View>
            )}
            {c ? (
              <View style={styles.heroMeta}>
                <View style={styles.heroCell}>
                  <Txt style={styles.heroValue}>
                    {c.late > 0
                      ? shortDate(today)
                      : c.irregular && c.nextEarliest !== c.nextLatest
                        ? `${shortDate(c.nextEarliest)}–${shortDate(c.nextLatest)}`
                        : shortDate(c.nextStart)}
                  </Txt>
                  <Txt style={styles.meta12}>{c.irregular ? 'next period, likely' : 'next period'}</Txt>
                </View>
                <View style={[styles.heroCell, styles.heroMid]}>
                  <Txt style={styles.heroValue}>
                    {shortDate(c.fertileStart)}–{toDate(c.fertileEnd).getDate()}
                  </Txt>
                  <Txt style={styles.meta12}>fertile window</Txt>
                </View>
                <View style={styles.heroCell}>
                  <Txt style={styles.heroValue}>{shortDate(c.ovulation)}</Txt>
                  <Txt style={styles.meta12}>ovulation</Txt>
                </View>
              </View>
            ) : null}
          </View>

          <View style={styles.actions}>
            {inPeriod ? (
              <Button title="Period ended" icon="check" style={{ flex: 1 }} onPress={() => run(() => endPeriodOn(today))} />
            ) : (
              <Button title="Period started" icon="plus" style={{ flex: 1 }} onPress={() => run(() => startPeriodOn(today))} />
            )}
            <Button title={todayLog ? 'Edit log' : 'Log day'} variant="secondary" icon="edit" style={{ flex: 1 }} onPress={() => setPicked(today)} />
          </View>
          <Button
            title="Add a period with dates"
            variant="secondary"
            icon="calendar"
            onPress={() => setPeriodSheet({ edit: null })}
          />

          {c && PHASE_TIPS[c.phase] ? (
            <Card padding={18} style={{ gap: 8, backgroundColor: c.phase === 'Period' ? PINK_SOFT : colors.purpleSoft }}>
              <Txt style={[styles.tipTitle, { color: c.phase === 'Period' ? PINK : colors.purple }]}>
                {c.phase} · training tip
              </Txt>
              <Txt style={styles.tipText}>{PHASE_TIPS[c.phase]}</Txt>
            </Card>
          ) : null}

          <View style={styles.tiles}>
            <StatTile label="Avg cycle" value={avg.cycle} unit="days" />
            <StatTile label="Avg period" value={avg.period} unit="days" />
            <StatTile label="Logged" value={periods.length} unit={periods.length === 1 ? 'period' : 'periods'} />
          </View>

          <CycleCalendar state={state} onPickDay={setPicked} />
          <CycleHistory cycles={cycles} avg={avg.cycle} />
          <SymptomChart counts={counts} />

          {periods.length ? (
            <Section title="Past periods">
              <ListCard>
                {[...periods]
                  .reverse()
                  .slice(0, showAll ? periods.length : 6)
                  .map((p, i, arr) => {
                    const prev = periods[periods.length - 2 - i];
                    const gap = prev ? diffDays(prev.start, p.start) : null;
                    return (
                      <ListRow
                        key={p.start}
                        left={<View style={styles.pinkDot} />}
                        title={`${shortDate(p.start)} – ${shortDate(p.end)}`}
                        subtitle={`${plural(p.length, 'day')}${gap ? ` · ${gap} days after the last one` : ''}`}
                        chevron
                        onPress={() => setPeriodSheet({ edit: p })}
                        last={i === arr.length - 1 && periods.length <= 6}
                      />
                    );
                  })}
                {periods.length > 6 ? (
                  <ListRow
                    title={showAll ? 'Show fewer' : `Show all ${periods.length}`}
                    onPress={() => setShowAll((v) => !v)}
                    last
                  />
                ) : null}
              </ListCard>
              <Txt style={styles.foot}>Tap a period to change its dates or delete it.</Txt>
            </Section>
          ) : null}
        </>
      )}

      <Section title="Settings">
        <ListCard>
          <ListRow
            title="Cycle tracking"
            subtitle="Private — stays on this phone"
            right={<Switch value={state.enabled} onChange={(enabled) => setTypical({ enabled })} label="Cycle tracking" />}
            last={!state.enabled}
          />
          {state.enabled ? (
            <>
              <ListRow
                title="My periods are irregular"
                subtitle="Shows a likely window instead of one day"
                right={
                  <Switch value={!!state.irregular} onChange={(irregular) => setTypical({ irregular })} label="Irregular periods" />
                }
              />
              <ListRow
                title="Typical cycle"
                subtitle={avg.fromLogs ? 'Your logs are used now' : 'Used until you log 2 periods'}
                right={
                  <Stepper
                    value={`${state.cycleLengthDays}d`}
                    minWidth={44}
                    label="cycle length"
                    onDecrease={() => setTypical({ cycleLengthDays: Math.max(15, state.cycleLengthDays - 1) })}
                    onIncrease={() => setTypical({ cycleLengthDays: Math.min(45, state.cycleLengthDays + 1) })}
                  />
                }
              />
              <ListRow
                title="Typical period"
                right={
                  <Stepper
                    value={`${state.periodLengthDays}d`}
                    minWidth={44}
                    label="period length"
                    onDecrease={() => setTypical({ periodLengthDays: Math.max(1, state.periodLengthDays - 1) })}
                    onIncrease={() => setTypical({ periodLengthDays: Math.min(10, state.periodLengthDays + 1) })}
                  />
                }
                last
              />
            </>
          ) : null}
        </ListCard>
        <Txt style={styles.foot}>Predictions are estimates, not medical advice or contraception.</Txt>
      </Section>

      <PeriodSheet
        open={!!periodSheet}
        edit={periodSheet?.edit || null}
        periods={periods}
        typicalLength={avg.period}
        onClose={() => setPeriodSheet(null)}
        onSave={async (start, end) => {
          const edit = periodSheet?.edit;
          await run(() => (edit ? editPeriod(edit.start, edit.end, start, end) : addPeriod(start, end)));
          setPeriodSheet(null);
        }}
        onDelete={async () => {
          const edit = periodSheet?.edit;
          if (edit) await run(() => deletePeriod(edit.start, edit.end));
          setPeriodSheet(null);
        }}
      />

      <DaySheet
        iso={picked}
        log={picked ? state.logs[picked] : null}
        onClose={() => setPicked(null)}
        onSave={async (iso, patch) => {
          await run(() => saveDayLog(iso, patch));
          setPicked(null);
        }}
      />
    </Screen>
  );
}

/* --------------------------------------------------------------- styles */

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    gap: 20,
    paddingTop: 24,
    paddingHorizontal: 20,
    paddingBottom: 20,
    borderRadius: radii.xl,
    backgroundColor: colors.surface,
  },
  ringCenter: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 36 },
  ringEyebrow: { fontSize: 13, fontWeight: '600', color: PINK, textTransform: 'uppercase', letterSpacing: 0.6 },
  ringValue: { fontSize: 44, lineHeight: 50, fontWeight: '600', letterSpacing: -1.4, includeFontPadding: false },
  ringSub: { fontSize: 14, color: colors.label2, textAlign: 'center' },
  emptyRing: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderWidth: STROKE,
    borderColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroMeta: { alignSelf: 'stretch', flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.sep, paddingTop: 16 },
  heroCell: { flex: 1, alignItems: 'center', gap: 2 },
  heroMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.sep },
  heroValue: { fontSize: 15, fontWeight: '600' },

  tipTitle: { fontSize: 13, fontWeight: '700' },
  tipText: { fontSize: 14, lineHeight: 20, color: colors.label },
  tiles: { flexDirection: 'row', gap: 10 },
  actions: { flexDirection: 'row', gap: 10 },

  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 16, fontWeight: '600' },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  meta: { fontSize: 13, color: colors.label2 },
  meta12: { fontSize: 12, color: colors.label2 },
  foot: { fontSize: 12, color: colors.label3, marginHorizontal: 4 },
  barValue: { fontSize: 14, fontWeight: '600' },
  badge: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: radii.pill },
  badgeText: { fontSize: 12, fontWeight: '600', color: colors.onLime },
  histTrack: { height: 10, borderRadius: 5, backgroundColor: colors.surface2, overflow: 'hidden' },
  histBar: { height: 10, borderRadius: 5, overflow: 'hidden', flexDirection: 'row' },

  weekdays: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center' },
  days: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6 },
  dayCell: { width: `${100 / 7}%`, alignItems: 'center' },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  dayToday: { borderWidth: 2, borderColor: colors.ink, borderStyle: 'solid' },
  dayText: { fontSize: 14, fontWeight: '500' },
  noteDot: { position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.label3 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 14, rowGap: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  pinkDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: PINK, marginLeft: 4 },

  backdrop: { flex: 1, backgroundColor: colors.overlay },
  sheet: {
    maxHeight: '82%',
    backgroundColor: colors.bg,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 36,
    gap: 16,
  },
  sheetTitle: { fontSize: 17, fontWeight: '600', textAlign: 'center' },
  sheetGroup: { gap: 10 },
  sectionTitle: { marginHorizontal: 4, fontSize: 13, fontWeight: '600', color: colors.label2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { height: 38, paddingHorizontal: 14, borderRadius: radii.pill, backgroundColor: colors.surface, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.ink },
  chipText: { fontSize: 14, fontWeight: '600' },
});
