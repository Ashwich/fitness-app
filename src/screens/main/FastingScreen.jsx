import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import {
  Button,
  Card,
  ListCard,
  ListRow,
  Screen,
  Section,
  StatTile,
  Switch,
  TopBar,
  Txt,
} from '../../components/ui';
import { TimeSheet } from '../../components/ui/DateField';
import { colors, radii } from '../../theme/opengym';
import {
  FASTING_PLANS,
  deleteFast,
  endFast,
  fastingStats,
  getFasting,
  hm,
  hoursOf,
  moveFastStart,
  onFastingChange,
  planById,
  reached,
  setFastingPlan,
  setFastingReminder,
  stageFor,
  startFast,
} from '../../services/fastingService';

const RING = 230;
const R = 98;
const STROKE = 16;
const CIRC = 2 * Math.PI * R;

const timeOf = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayOf = (ms) => {
  const d = new Date(ms);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
};

function FastRing({ hours, target }) {
  const p = Math.min(1, hours / target);
  const mid = RING / 2;
  return (
    <View style={{ width: RING, height: RING }}>
      <Svg width={RING} height={RING} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <G rotation={-90} origin={`${mid}, ${mid}`}>
          <Circle cx={mid} cy={mid} r={R} stroke={colors.surface3} strokeWidth={STROKE} fill="none" />
          <Circle
            cx={mid}
            cy={mid}
            r={R}
            stroke={p >= 1 ? colors.lime : colors.ink}
            strokeWidth={STROKE}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${Math.max(0.001, p * CIRC)} ${CIRC}`}
          />
        </G>
      </Svg>
      <View style={styles.ringCenter}>
        <Txt style={styles.eyebrow}>{p >= 1 ? 'Goal reached' : 'Fasting'}</Txt>
        <Txt style={styles.ringValue}>{hm(hours)}</Txt>
        <Txt style={styles.ringSub}>
          {p >= 1 ? `${hm(hours - target)} past your ${target} h goal` : `${hm(target - hours)} to go`}
        </Txt>
      </View>
    </View>
  );
}

/**
 * Intermittent fasting: choose a plan, start/end the fast, see what's happening in the body,
 * and keep a streak. A reminder fires when the fast reaches its goal.
 */
export default function FastingScreen({ navigation }) {
  const [state, setState] = useState(null);
  const [, tick] = useState(0);
  const [editStart, setEditStart] = useState(false);

  useEffect(() => {
    getFasting().then(setState);
    const off = onFastingChange(setState);
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => {
      off();
      clearInterval(t);
    };
  }, []);

  if (!state) return <Screen header={<TopBar onBack={() => navigation.goBack()} title="Fasting" />} />;

  const plan = planById(state.planId);
  const active = state.active;
  const hours = active ? hoursOf(active) : 0;
  const stage = stageFor(hours);
  const stats = fastingStats(state);

  const end = () => {
    const short = hours < active.targetH - 0.25;
    Alert.alert(
      short ? 'End your fast early?' : 'End your fast?',
      short
        ? `You've fasted ${hm(hours)} of ${active.targetH} h. It will still be saved.`
        : `Great work — ${hm(hours)} fasted. Your eating window starts now.`,
      [
        { text: 'Keep fasting', style: 'cancel' },
        { text: 'End fast', onPress: () => endFast() },
      ],
    );
  };

  // "I finished eating at …": pick a time today (or yesterday if that time hasn't come yet).
  const setStartTime = (h, m) => {
    const d = new Date();
    d.setHours(h, m, 0, 0);
    if (d.getTime() > Date.now()) d.setDate(d.getDate() - 1);
    if (active) moveFastStart(d.getTime());
    else startFast(d.getTime());
  };

  return (
    <Screen header={<TopBar onBack={() => navigation.goBack()} title="Intermittent fasting" />}>
      <View style={styles.hero}>
        {active ? (
          <>
            <FastRing hours={hours} target={active.targetH} />
            <View style={styles.heroMeta}>
              <View style={styles.heroCell}>
                <Txt style={styles.heroValue}>{timeOf(active.start)}</Txt>
                <Txt style={styles.meta12}>started {dayOf(active.start).toLowerCase()}</Txt>
              </View>
              <View style={[styles.heroCell, styles.heroMid]}>
                <Txt style={styles.heroValue}>{timeOf(active.start + active.targetH * 3600000)}</Txt>
                <Txt style={styles.meta12}>goal ({active.targetH} h)</Txt>
              </View>
              <View style={styles.heroCell}>
                <Txt style={styles.heroValue}>{plan.label}</Txt>
                <Txt style={styles.meta12}>plan</Txt>
              </View>
            </View>
          </>
        ) : (
          <View style={styles.idle}>
            <Txt style={styles.eyebrow}>Eating window</Txt>
            <Txt style={styles.idleTitle}>{plan.label}</Txt>
            <Txt style={[styles.meta, { textAlign: 'center' }]}>
              Fast {plan.fastH} h, eat within {24 - plan.fastH} h. Start the timer when you finish your last meal.
            </Txt>
          </View>
        )}
      </View>

      <View style={styles.actions}>
        {active ? (
          <Button title="End fast" icon="check" style={{ flex: 1 }} onPress={end} />
        ) : (
          <Button title="Start fasting now" icon="plus" style={{ flex: 1 }} onPress={() => startFast()} />
        )}
        <Button
          title={active ? 'Edit start' : 'I ate earlier'}
          variant="secondary"
          icon="edit"
          style={{ flex: 1 }}
          onPress={() => setEditStart(true)}
        />
      </View>

      {active ? (
        <Card padding={18} style={{ gap: 6, backgroundColor: colors.purpleSoft }}>
          <Txt style={[styles.tipTitle, { color: colors.purple }]}>
            {stage.title} · from {stage.fromH} h
          </Txt>
          <Txt style={styles.tipText}>{stage.text}</Txt>
        </Card>
      ) : null}

      <View style={styles.tiles}>
        <StatTile label="Streak" value={stats.streak} unit={stats.streak === 1 ? 'day' : 'days'} />
        <StatTile label="Avg (7 days)" value={stats.avgHours ? hm(stats.avgHours) : '—'} />
        <StatTile label="Longest" value={stats.longest ? hm(stats.longest) : '—'} />
      </View>

      <Section title="Plan">
        <View style={styles.plans}>
          {FASTING_PLANS.map((p) => {
            const on = p.id === plan.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => setFastingPlan(p.id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                style={({ pressed }) => [styles.plan, on && styles.planOn, pressed && { opacity: 0.85 }]}
              >
                <Txt style={[styles.planLabel, on && { color: colors.onInk }]}>{p.label}</Txt>
                <Txt style={[styles.planLevel, on && { color: colors.inkMuted }]}>{p.level}</Txt>
              </Pressable>
            );
          })}
        </View>
        <Txt style={styles.foot}>{plan.note}</Txt>
      </Section>

      {state.history.length ? (
        <Section title="Recent fasts">
          <ListCard>
            {state.history.slice(0, 10).map((f, i, arr) => (
              <ListRow
                key={f.start}
                left={<View style={[styles.dot, { backgroundColor: reached(f) ? colors.lime : colors.surface3 }]} />}
                title={`${hm(hoursOf(f))}${reached(f) ? '' : ` of ${f.targetH} h`}`}
                subtitle={`${dayOf(f.start)} ${timeOf(f.start)} → ${dayOf(f.end) === dayOf(f.start) ? '' : `${dayOf(f.end)} `}${timeOf(f.end)}`}
                last={i === arr.length - 1}
                onPress={() =>
                  Alert.alert('Delete this fast?', 'It will be removed from your history.', [
                    { text: 'Cancel', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => deleteFast(f.start) },
                  ])
                }
              />
            ))}
          </ListCard>
        </Section>
      ) : null}

      <Section title="Tips">
        <Card style={{ gap: 10 }}>
          {[
            'Water, black coffee and plain tea are fine while fasting.',
            'Fasting works by helping you eat less overall — the calories you eat in your window still count.',
            'Hit your protein in the eating window to keep your muscle.',
            'Train hard on days you can eat soon after, or keep heavy sessions in your eating window.',
          ].map((t) => (
            <View key={t} style={styles.tipRow}>
              <View style={styles.tipDot} />
              <Txt style={styles.tipLine}>{t}</Txt>
            </View>
          ))}
        </Card>
      </Section>

      <Section title="Settings">
        <ListCard>
          <ListRow
            title="Tell me when my fast is done"
            right={
              <Switch value={state.remind !== false} onChange={setFastingReminder} label="Fast complete reminder" />
            }
            last
          />
        </ListCard>
        <Txt style={styles.foot}>
          Not for pregnancy or breastfeeding, under 18s, a history of eating disorders, or diabetes on medication —
          ask your doctor first.
        </Txt>
      </Section>

      <TimeSheet
        visible={editStart}
        title="When did you finish eating?"
        hour={new Date(active?.start || Date.now()).getHours()}
        minute={new Date(active?.start || Date.now()).getMinutes()}
        onClose={() => setEditStart(false)}
        onSet={setStartTime}
      />
    </Screen>
  );
}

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
  ringCenter: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 2 },
  eyebrow: { fontSize: 13, fontWeight: '600', color: colors.label2, textTransform: 'uppercase', letterSpacing: 0.6 },
  ringValue: { fontSize: 40, lineHeight: 46, fontWeight: '600', letterSpacing: -1.2, includeFontPadding: false },
  ringSub: { fontSize: 14, color: colors.label2, textAlign: 'center', paddingHorizontal: 30 },
  idle: { alignItems: 'center', gap: 6, paddingVertical: 16 },
  idleTitle: { fontSize: 48, lineHeight: 54, fontWeight: '600', letterSpacing: -1.4 },
  heroMeta: { alignSelf: 'stretch', flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.sep, paddingTop: 16 },
  heroCell: { flex: 1, alignItems: 'center', gap: 2 },
  heroMid: { borderLeftWidth: 1, borderRightWidth: 1, borderColor: colors.sep },
  heroValue: { fontSize: 15, fontWeight: '600' },
  actions: { flexDirection: 'row', gap: 10 },
  tiles: { flexDirection: 'row', gap: 10 },
  tipTitle: { fontSize: 13, fontWeight: '700' },
  tipText: { fontSize: 14, lineHeight: 20 },
  meta: { fontSize: 13, color: colors.label2 },
  meta12: { fontSize: 12, color: colors.label2 },
  foot: { fontSize: 12, color: colors.label3, marginHorizontal: 4, marginTop: 8, lineHeight: 17 },
  plans: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  plan: { width: '31.6%', paddingVertical: 12, borderRadius: 16, backgroundColor: colors.surface, alignItems: 'center', gap: 2 },
  planOn: { backgroundColor: colors.ink },
  planLabel: { fontSize: 17, fontWeight: '700' },
  planLevel: { fontSize: 11, color: colors.label2 },
  dot: { width: 10, height: 10, borderRadius: 5, marginLeft: 4 },
  tipRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  tipDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.ink, marginTop: 7 },
  tipLine: { flex: 1, fontSize: 14, lineHeight: 20 },
});
